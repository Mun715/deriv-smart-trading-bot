// Historical tick replay for strategy research only.
// Reports price movement in R units, NOT Deriv contract payout or monetary P/L.
// Uses strictly chronological observations and never reads future ticks for entry.

(function (root, factory) {
  const strategy = typeof module === "object" && module.exports
    ? require("./strategy-engine.js")
    : root.DerivStrategy;
  const api = factory(strategy);
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.DerivBacktest = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (strategy) {
  if (!strategy) throw new Error("Strategy engine must load before backtest engine.");
  const { evaluateMarket, evaluateExit } = strategy;

function parseTickCsv(csv) {
  if (typeof csv !== "string" || !csv.trim()) {
    throw new Error("CSV data is empty.");
  }

  const lines = csv.trim().split(/\r?\n/);
  if (lines.length < 2 || lines[0].trim().toLowerCase() !== "timestamp,price") {
    throw new Error("CSV header must be exactly: timestamp,price");
  }

  const ticks = lines.slice(1).map((line, index) => {
    const parts = line.split(",");
    if (parts.length !== 2) {
      throw new Error(`Invalid CSV row ${index + 2}.`);
    }
    const rawTime = parts[0].trim();
    const timestamp = /^\d+(?:\.\d+)?$/.test(rawTime)
      ? Number(rawTime)
      : Date.parse(rawTime);
    const price = Number(parts[1].trim());

    if (!Number.isFinite(timestamp) || timestamp <= 0 ||
        !Number.isFinite(price) || price <= 0) {
      throw new Error(`Invalid timestamp or price on CSV row ${index + 2}.`);
    }
    return { timestamp, price };
  });

  validateTicks(ticks);
  return ticks;
}

function validateTicks(ticks) {
  if (!Array.isArray(ticks) || ticks.length < 2) {
    throw new Error("At least two tick observations are required.");
  }
  let previous = 0;
  for (const tick of ticks) {
    if (!tick || !Number.isFinite(tick.timestamp) || tick.timestamp <= previous ||
        !Number.isFinite(tick.price) || tick.price <= 0) {
      throw new Error("Ticks must have positive prices and strictly increasing timestamps.");
    }
    previous = tick.timestamp;
  }
}

function median(values) {
  const sorted = values.slice().sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2
    ? sorted[mid]
    : (sorted[mid - 1] + sorted[mid]) / 2;
}

function summariseTrades(trades) {
  const wins = trades.filter(trade => trade.rMultiple > 0);
  const losses = trades.filter(trade => trade.rMultiple < 0);
  const netR = trades.reduce((sum, trade) => sum + trade.rMultiple, 0);
  const grossWinR = wins.reduce((sum, trade) => sum + trade.rMultiple, 0);
  const grossLossR = Math.abs(losses.reduce((sum, trade) => sum + trade.rMultiple, 0));

  let equity = 0;
  let peak = 0;
  let maxDrawdownR = 0;
  for (const trade of trades) {
    equity += trade.rMultiple;
    peak = Math.max(peak, equity);
    maxDrawdownR = Math.max(maxDrawdownR, peak - equity);
  }

  return {
    trades: trades.length,
    wins: wins.length,
    losses: losses.length,
    breakeven: trades.length - wins.length - losses.length,
    winRatePct: trades.length ? Number((wins.length / trades.length * 100).toFixed(2)) : 0,
    netR: Number(netR.toFixed(4)),
    averageR: trades.length ? Number((netR / trades.length).toFixed(4)) : 0,
    profitFactorR: grossLossR > 0
      ? Number((grossWinR / grossLossR).toFixed(4))
      : grossWinR > 0 ? null : 0,
    maxDrawdownR: Number(maxDrawdownR.toFixed(4))
  };
}

function runBacktest(ticks, options = {}) {
  validateTicks(ticks);

  const config = {
    ...options,
    windowSize: options.windowSize ?? 24,
    maxTicks: options.maxTicks ?? 5,
    takeProfitUnits: options.takeProfitUnits ?? 2,
    stopLossUnits: options.stopLossUnits ?? 1,
    givebackUnits: options.givebackUnits ?? 1
  };

  if (!Number.isInteger(config.windowSize) || config.windowSize < 8 ||
      !Number.isInteger(config.maxTicks) || config.maxTicks < 1) {
    throw new Error("Invalid backtest window or maximum holding period.");
  }

  const trades = [];
  let index = config.windowSize - 1;

  while (index < ticks.length - 1) {
    const history = ticks.slice(index - config.windowSize + 1, index + 1);
    const prices = history.map(tick => tick.price);
    const signal = evaluateMarket(prices, config.strategy || {});
    if (signal.signal !== "UP" && signal.signal !== "DOWN") {
      index++;
      continue;
    }

    const moves = [];
    for (let i = 1; i < prices.length; i++) moves.push(Math.abs(prices[i] - prices[i - 1]));
    const riskUnit = median(moves);
    if (!Number.isFinite(riskUnit) || riskUnit <= 0) {
      index++;
      continue;
    }

    // Entry occurs on the NEXT observed tick, never on the signal's final tick.
    const entryIndex = index + 1;
    const entry = ticks[entryIndex];
    const position = {
      direction: signal.signal,
      entryPrice: entry.price,
      currentPrice: entry.price,
      ticksHeld: 0,
      bestFavourableMove: 0
    };

    let exit = null;
    let exitIndex = entryIndex;
    for (let j = entryIndex + 1; j < ticks.length; j++) {
      position.currentPrice = ticks[j].price;
      position.ticksHeld++;
      const signedMove = position.direction === "UP"
        ? position.currentPrice - position.entryPrice
        : position.entryPrice - position.currentPrice;
      position.bestFavourableMove = Math.max(position.bestFavourableMove, signedMove);

      const decision = evaluateExit(position, {
        riskUnit,
        maxTicks: config.maxTicks,
        takeProfitUnits: config.takeProfitUnits,
        stopLossUnits: config.stopLossUnits,
        givebackUnits: config.givebackUnits
      });

      if (decision.action === "CLOSE") {
        exit = { ...decision, price: position.currentPrice, timestamp: ticks[j].timestamp };
        exitIndex = j;
        break;
      }
    }

    // Do not force-close an incomplete final position: that would bias results.
    if (!exit) break;

    const signedPriceMove = position.direction === "UP"
      ? exit.price - position.entryPrice
      : position.entryPrice - exit.price;
    trades.push({
      direction: position.direction,
      entryTimestamp: entry.timestamp,
      exitTimestamp: exit.timestamp,
      entryPrice: entry.price,
      exitPrice: exit.price,
      ticksHeld: position.ticksHeld,
      exitReason: exit.reason,
      signedPriceMove: Number(signedPriceMove.toFixed(8)),
      riskUnit: Number(riskUnit.toFixed(8)),
      rMultiple: Number((signedPriceMove / riskUnit).toFixed(4))
    });

    // No overlapping positions in this baseline replay.
    index = exitIndex + 1;
  }

  return {
    disclaimer: "Price-movement research only. Excludes contract payout, spread, fees, slippage and execution delay; not monetary P/L or proof of profitability.",
    observations: ticks.length,
    startTimestamp: ticks[0].timestamp,
    endTimestamp: ticks[ticks.length - 1].timestamp,
    settings: {
      windowSize: config.windowSize,
      maxTicks: config.maxTicks,
      takeProfitUnits: config.takeProfitUnits,
      stopLossUnits: config.stopLossUnits,
      givebackUnits: config.givebackUnits
    },
    summary: summariseTrades(trades),
    trades
  };
}

function runWalkForward(ticks, options = {}) {
  validateTicks(ticks);
  const trainingFraction = options.trainingFraction ?? 0.7;
  if (!Number.isFinite(trainingFraction) ||
      trainingFraction < 0.5 || trainingFraction > 0.9) {
    throw new Error("Training fraction must be between 0.5 and 0.9.");
  }

  const splitIndex = Math.floor(ticks.length * trainingFraction);
  if (splitIndex < 2 || ticks.length - splitIndex < 2) {
    throw new Error("Not enough observations for chronological train/test split.");
  }

  const training = ticks.slice(0, splitIndex);
  const testing = ticks.slice(splitIndex);
  return {
    split: {
      trainingObservations: training.length,
      testingObservations: testing.length,
      trainingEnd: training[training.length - 1].timestamp,
      testingStart: testing[0].timestamp
    },
    training: runBacktest(training, options),
    outOfSample: runBacktest(testing, options)
  };
}


function runStrategyComparison(ticks, candidates, options = {}) {
  validateTicks(ticks);
  if (!Array.isArray(candidates) || candidates.length < 1 || candidates.length > 20) {
    throw new Error("Provide between 1 and 20 named strategy candidates.");
  }

  const names = new Set();
  const results = candidates.map(candidate => {
    if (!candidate || typeof candidate.name !== "string" || !candidate.name.trim()) {
      throw new Error("Every strategy candidate needs a non-empty name.");
    }
    const name = candidate.name.trim();
    if (names.has(name)) throw new Error("Strategy candidate names must be unique.");
    names.add(name);
    const { name: ignoredName, trainingFraction: ignoredSplit, ...candidateOptions } = candidate;
    const report = runWalkForward(ticks, {
      ...options,
      ...candidateOptions,
      trainingFraction: options.trainingFraction ?? 0.7
    });
    return {
      name,
      training: report.training.summary,
      outOfSample: report.outOfSample.summary
    };
  });

  const noTradeSummary = {
    trades: 0, wins: 0, losses: 0, breakeven: 0,
    winRatePct: 0, netR: 0, averageR: 0,
    profitFactorR: 0, maxDrawdownR: 0
  };

  return {
    disclaimer: "Research comparison only. Candidates are run on identical chronological data splits. The no-trade baseline is a zero-exposure control, not a predictive strategy. Results exclude contract payout, spread, fees, slippage and execution delay.",
    observations: ticks.length,
    split: {
      trainingObservations: Math.floor(ticks.length * (options.trainingFraction ?? 0.7)),
      testingObservations: ticks.length - Math.floor(ticks.length * (options.trainingFraction ?? 0.7))
    },
    candidateCount: results.length,
    selectionWarning: "Do not select or tune a candidate using the out-of-sample results and then report that same segment as untouched validation. Record every tested candidate; use fresh future data for confirmation.",
    noTradeBaseline: {
      training: { ...noTradeSummary },
      outOfSample: { ...noTradeSummary }
    },
    candidates: results
  };
}

return { parseTickCsv, validateTicks, runBacktest, runWalkForward, runStrategyComparison };
});
