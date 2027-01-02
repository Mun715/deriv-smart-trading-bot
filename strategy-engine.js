// Research-only strategy helpers for the Deriv Smart Trading Bot.
// These functions analyse public prices and produce paper-simulation decisions only.
// They do not connect to Deriv trading endpoints or place orders.
//
// Thresholds are conservative starting filters, NOT proven profitable settings.
// They must be calibrated on timestamped historical data and validated out of sample.

(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DerivStrategy = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const DEFAULTS = Object.freeze({
    minObservations: 24,
    minEfficiency: 0.55,
    minTrendAgreement: 0.70,
    minRecentAgreement: 0.75,
    minScore: 75,
    maxVolatilityRatio: 2.5
  });

  function median(values) {
    if (!values.length) return 0;
    const sorted = values.slice().sort((a, b) => a - b);
    const middle = Math.floor(sorted.length / 2);
    return sorted.length % 2
      ? sorted[middle]
      : (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function evaluateMarket(prices, options = {}) {
    const config = { ...DEFAULTS, ...options };
    const wait = (reason, metrics = {}) => ({
      signal: "WAIT",
      score: 0,
      reason,
      metrics
    });

    if (!Array.isArray(prices) || prices.some(
      price => !Number.isFinite(price) || price <= 0
    )) {
      return wait("Invalid or incomplete price observations.");
    }
    if (!Number.isInteger(config.minObservations) ||
        config.minObservations < 8 ||
        prices.length < config.minObservations) {
      return wait("Gathering more price observations.");
    }

    const changes = [];
    for (let i = 1; i < prices.length; i++) {
      changes.push(prices[i] - prices[i - 1]);
    }

    const absoluteChanges = changes.map(Math.abs);
    const totalMovement = absoluteChanges.reduce((sum, value) => sum + value, 0);
    if (!(totalMovement > 0)) return wait("No measurable market movement.");

    const netMovement = prices[prices.length - 1] - prices[0];
    if (netMovement === 0) return wait("No net directional movement.");

    const direction = netMovement > 0 ? "UP" : "DOWN";
    const aligned = value => direction === "UP" ? value > 0 : value < 0;
    const trendAgreement = changes.filter(aligned).length / changes.length;
    const recentChanges = changes.slice(-4);
    const recentAgreement =
      recentChanges.filter(aligned).length / recentChanges.length;
    const efficiency = Math.abs(netMovement) / totalMovement;

    const baselineMove = median(absoluteChanges);
    const recentMove = absoluteChanges.slice(-5)
      .reduce((sum, value) => sum + value, 0) /
      Math.min(5, absoluteChanges.length);
    const volatilityRatio = baselineMove > 0
      ? recentMove / baselineMove
      : Infinity;

    const metrics = {
      observations: prices.length,
      direction,
      efficiency: Number(efficiency.toFixed(3)),
      trendAgreement: Number(trendAgreement.toFixed(3)),
      recentAgreement: Number(recentAgreement.toFixed(3)),
      volatilityRatio: Number.isFinite(volatilityRatio)
        ? Number(volatilityRatio.toFixed(3))
        : null,
      typicalMove: baselineMove
    };

    if (efficiency < config.minEfficiency) {
      return wait("Choppy market: directional efficiency is too low.", metrics);
    }
    if (trendAgreement < config.minTrendAgreement) {
      return wait("Trend agreement is too weak.", metrics);
    }
    if (recentAgreement < config.minRecentAgreement) {
      return wait("Recent price action is no longer confirming the trend.", metrics);
    }
    if (volatilityRatio > config.maxVolatilityRatio) {
      return wait("Abnormal short-term volatility: avoid a late entry.", metrics);
    }

    // Weighted score rewards a clean trend and recent confirmation.
    const score = Math.round(
      efficiency * 40 +
      trendAgreement * 35 +
      recentAgreement * 25
    );
    metrics.score = score;

    if (score < config.minScore) {
      return wait("Signal quality is below the required threshold.", metrics);
    }

    return {
      signal: direction,
      score,
      reason: "Trend, directional efficiency and recent momentum agree.",
      metrics
    };
  }

  // Exit decision only. It does not calculate a contract payout or profit.
  // riskUnit should be calibrated from recent typical price movement.
  function evaluateExit(position, options = {}) {
    if (!position || (position.direction !== "UP" && position.direction !== "DOWN") ||
        !Number.isFinite(position.entryPrice) || position.entryPrice <= 0 ||
        !Number.isFinite(position.currentPrice) || position.currentPrice <= 0 ||
        !Number.isInteger(position.ticksHeld) || position.ticksHeld < 0 ||
        !Number.isInteger(options.maxTicks) || options.maxTicks < 1) {
      return { action: "BLOCK", reason: "Invalid position or exit settings." };
    }

    const riskUnit = options.riskUnit;
    if (!Number.isFinite(riskUnit) || riskUnit <= 0) {
      return { action: "BLOCK", reason: "A valid market-derived risk unit is required." };
    }

    const takeProfitUnits = options.takeProfitUnits ?? 2;
    const stopLossUnits = options.stopLossUnits ?? 1;
    const givebackUnits = options.givebackUnits ?? 1;
    if ([takeProfitUnits, stopLossUnits, givebackUnits].some(
      value => !Number.isFinite(value) || value <= 0
    )) {
      return { action: "BLOCK", reason: "Exit thresholds must be positive numbers." };
    }

    const signedMove = position.direction === "UP"
      ? position.currentPrice - position.entryPrice
      : position.entryPrice - position.currentPrice;
    const bestFavourableMove = Number.isFinite(position.bestFavourableMove)
      ? Math.max(position.bestFavourableMove, signedMove)
      : signedMove;

    if (signedMove <= -riskUnit * stopLossUnits) {
      return { action: "CLOSE", reason: "STOP_LOSS", signedMove, bestFavourableMove };
    }
    if (signedMove >= riskUnit * takeProfitUnits) {
      return { action: "CLOSE", reason: "TAKE_PROFIT", signedMove, bestFavourableMove };
    }
    if (bestFavourableMove - signedMove >= riskUnit * givebackUnits &&
        bestFavourableMove > 0) {
      return { action: "CLOSE", reason: "MOMENTUM_GIVEBACK", signedMove, bestFavourableMove };
    }
    if (position.ticksHeld >= options.maxTicks) {
      return { action: "CLOSE", reason: "MAX_HOLD", signedMove, bestFavourableMove };
    }

    return { action: "HOLD", reason: "Exit conditions not met.", signedMove, bestFavourableMove };
  }

  return Object.freeze({ DEFAULTS, evaluateMarket, evaluateExit });
});
