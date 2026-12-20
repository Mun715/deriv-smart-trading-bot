// Shared paper-trading calculation.
// Simulation only — never places real trades.

function calculatePaperOutcome(direction, entryPrice, exitPrice, stake) {
  if (
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(exitPrice) ||
    !Number.isFinite(stake) ||
    stake <= 0 ||
    (direction !== "UP" && direction !== "DOWN")
  ) {
    return null;
  }

  const won =
    (direction === "UP" && exitPrice > entryPrice) ||
    (direction === "DOWN" && exitPrice < entryPrice);

  const breakeven = exitPrice === entryPrice;

  return {
    won: won,
    status: won ? "WIN" : breakeven ? "BREAKEVEN" : "LOSS",
    profitOrLoss: won ? stake : breakeven ? 0 : -stake
  };
}

function calculatePaperSafety(stake, afterTrade, state) {
  if (state.paperEmergencyStop) {
    return "Emergency stop is ON.";
  }

  if (Number(state.protectionSettings?.emergency_stop) === 1) {
    return "Emergency stop is ON.";
  }

  if (!state.protectionSettings) {
    return "Protection settings are not loaded.";
  }

  const settings = state.protectionSettings;

  const limits = [
    Number(settings.max_risk_pct),
    Number(settings.max_daily_loss_pct),
    Number(settings.max_consecutive_losses),
    Number(settings.max_trades_per_day)
  ];

  if (limits.some(value => !Number.isFinite(value) || value <= 0)) {
    return "Protection settings are invalid.";
  }

  if (!Number.isFinite(stake) || stake <= 0) {
    return "Invalid simulated stake.";
  }

  if (state.paperBalance <= 0) {
    return "Paper balance is exhausted.";
  }

  if (stake > state.paperBalance) {
    return "Simulated stake exceeds available balance.";
  }

  const maxRisk =
    state.paperBalance * Number(settings.max_risk_pct) / 100;

  if (!afterTrade && stake > maxRisk) {
    return "Simulated stake exceeds maximum risk.";
  }

  const maxDailyLoss =
    state.paperStartingBalance *
    Number(settings.max_daily_loss_pct) / 100;

  if (
    (afterTrade ? state.paperDailyLoss : state.paperDailyLoss + stake) >=
    maxDailyLoss
  ) {
    return "Daily loss limit reached.";
  }

  if (
    state.paperConsecutiveLosses >=
    Number(settings.max_consecutive_losses)
  ) {
    return "Consecutive loss limit reached.";
  }

  if (
    state.paperTradesToday >=
    Number(settings.max_trades_per_day)
  ) {
    return "Daily trade limit reached.";
  }

  return null;
}
function serializePaperState(state) {
  return JSON.stringify(state);
}

function restorePaperTradeHistory(history, historyEl) {
  if (!historyEl || !Array.isArray(history)) {
    return false;
  }

  historyEl.innerHTML = "";

  history.slice(0, 50).forEach(entry => {
    if (typeof entry !== "string") return;

    const item = document.createElement("li");
    item.textContent = entry;
    historyEl.appendChild(item);
  });

  if (historyEl.children.length === 0) {
    historyEl.textContent = "No completed paper trades yet";
  }

  return true;
}
