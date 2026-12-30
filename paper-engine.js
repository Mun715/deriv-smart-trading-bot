
// Shared paper-trading calculation.
// Simulation only — never places real trades.

function calculatePaperOutcome(direction, entryPrice, exitPrice, stake) {
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
    !Number.isFinite(exitPrice) ||
    exitPrice <= 0 ||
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
    won,
    status: won ? "WIN" : breakeven ? "BREAKEVEN" : "LOSS",
    profitOrLoss: won ? stake : breakeven ? 0 : -stake
  };
}
function isMarketDataStale(lastTickAt, currentTime, staleAfterMs = 60000) {
  if (
    !Number.isFinite(lastTickAt) ||
    !Number.isFinite(currentTime) ||
    !Number.isFinite(staleAfterMs) ||
    lastTickAt <= 0 ||
    currentTime < lastTickAt ||
    staleAfterMs <= 0
  ) {
    return true;
  }

  return currentTime - lastTickAt >= staleAfterMs;
}

function calculatePaperSafety(stake, afterTrade, state) {
  if (!state || typeof state !== "object") {
    return "Invalid paper trading state.";
  }

  if (state.paperEmergencyStop !== false) {
    return "Paper emergency stop is ON or invalid.";
  }

  if (!state.protectionSettings) {
    return "Protection settings are not loaded.";
  }

  const settings = state.protectionSettings;

  if (
    settings.paper_trading_enabled !== 1 &&
    settings.paper_trading_enabled !== "1"
  ) {
    return "Paper trading has not been authorised.";
  }

  if (
    settings.paper_emergency_stop !== 0 &&
    settings.paper_emergency_stop !== "0"
  ) {
    return "Paper emergency stop is ON.";
  }

  const limits = [
    Number(settings.max_risk_pct),
    Number(settings.max_daily_loss_pct),
    Number(settings.max_consecutive_losses),
    Number(settings.max_trades_per_day)
  ];

  if (limits.some(value => !Number.isFinite(value) || value <= 0)) {
    return "Protection settings are invalid.";
  }

  if (
    !Number.isFinite(state.paperBalance) ||
    state.paperBalance < 0 ||
    !Number.isFinite(state.paperStartingBalance) ||
    state.paperStartingBalance <= 0 ||
    !Number.isFinite(state.paperDailyLoss) ||
    state.paperDailyLoss < 0 ||
    !Number.isInteger(state.paperConsecutiveLosses) ||
    state.paperConsecutiveLosses < 0 ||
    !Number.isInteger(state.paperTradesToday) ||
    state.paperTradesToday < 0
  ) {
    return "Invalid paper trading values.";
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

  const backendDailyLimit =
    state.paperStartingBalance *
    Number(settings.max_daily_loss_pct) / 100;

  const userDailyLimit = Number(state.dailyLimit);

  const maxDailyLoss =
    Number.isFinite(userDailyLimit) && userDailyLimit > 0
      ? Math.min(backendDailyLimit, userDailyLimit)
      : backendDailyLimit;

  if (
    (afterTrade
      ? state.paperDailyLoss
      : state.paperDailyLoss + stake) >= maxDailyLoss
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

function preparePaperStateRestore(state, currentDate) {
  if (
    !state ||
    !Number.isFinite(state.balance) ||
    state.balance < 0 ||
    !Number.isFinite(state.startingBalance) ||
    state.startingBalance <= 0 ||
    !Number.isFinite(state.dailyLoss) ||
    state.dailyLoss < 0 ||
    !Number.isInteger(state.consecutiveLosses) ||
    state.consecutiveLosses < 0 ||
    !Number.isInteger(state.tradesToday) ||
    state.tradesToday < 0
  ) {
    return null;
  }

  const openTrade = state.openTrade ?? null;
  const ticksHeld = state.ticksHeld ?? 0;

  if (openTrade !== null) {
    if (
      typeof openTrade !== "object" ||
      (openTrade.direction !== "UP" &&
        openTrade.direction !== "DOWN") ||
      !Number.isFinite(openTrade.entryPrice) ||
      openTrade.entryPrice <= 0 ||
      !Number.isFinite(openTrade.stake) ||
      openTrade.stake <= 0 ||
      openTrade.stake > state.balance ||
      !Number.isInteger(ticksHeld) ||
      ticksHeld < 0 ||
      ticksHeld >= 5 ||
      state.tradesToday < 1
    ) {
      return null;
    }
  } else if (ticksHeld !== 0) {
    return null;
  }

  const newDay = state.date !== currentDate;

  return {
    balance: state.balance,
    startingBalance: state.startingBalance,
    dailyLoss: newDay ? 0 : state.dailyLoss,
    consecutiveLosses: newDay ? 0 : state.consecutiveLosses,
    tradesToday: newDay
  ? (openTrade ? 1 : 0)
  : state.tradesToday,
    openTrade,
    ticksHeld,
    tradeHistory: Array.isArray(state.tradeHistory)
      ? state.tradeHistory
          .filter(entry => typeof entry === "string")
          .slice(0, 50)
      : [],
    date: currentDate
  };
}

function processPaperTradeTick(state, price) {
  if (
    !state ||
    !state.openTrade ||
    (state.openTrade.direction !== "UP" &&
      state.openTrade.direction !== "DOWN") ||
    !Number.isFinite(state.openTrade.entryPrice) ||
    state.openTrade.entryPrice <= 0 ||
    !Number.isFinite(price) ||
    price <= 0 ||
    !Number.isInteger(state.ticksHeld) ||
    state.ticksHeld < 0 ||
    state.ticksHeld >= 5 ||
    !Number.isFinite(state.balance) ||
    state.balance < 0 ||
    !Number.isFinite(state.openTrade.stake) ||
    state.openTrade.stake <= 0 ||
    state.openTrade.stake > state.balance ||
    !Number.isFinite(state.dailyLoss) ||
    state.dailyLoss < 0 ||
    !Number.isInteger(state.consecutiveLosses) ||
    state.consecutiveLosses < 0 ||
    !Number.isInteger(state.tradesToday) ||
    state.tradesToday < 0
  ) {
    return null;
  }

  const nextState = {
    ...state,
    ticksHeld: state.ticksHeld + 1
  };

  if (nextState.ticksHeld < 5) {
    return {
      state: nextState,
      completed: false,
      outcome: null
    };
  }

  const outcome = calculatePaperOutcome(
    state.openTrade.direction,
    state.openTrade.entryPrice,
    price,
    state.openTrade.stake
  );

  if (!outcome) {
    return null;
  }

  nextState.balance += outcome.profitOrLoss;

  if (outcome.status === "WIN") {
    nextState.consecutiveLosses = 0;
  } else if (outcome.status === "LOSS") {
    nextState.dailyLoss += state.openTrade.stake;
    nextState.consecutiveLosses++;
  }

  nextState.openTrade = null;
  nextState.ticksHeld = 0;

  return {
    state: nextState,
    completed: true,
    outcome
  };
}

// Make engine functions available to the application and tests.
window.calculatePaperOutcome = calculatePaperOutcome;
window.calculatePaperSafety = calculatePaperSafety;
window.serializePaperState = serializePaperState;
window.restorePaperTradeHistory = restorePaperTradeHistory;
window.preparePaperStateRestore = preparePaperStateRestore;
function canResumePaperTrading(state) {
  if (!state || typeof state !== "object") {
    return "Invalid paper trading state.";
  }

  const settings = state.protectionSettings;

  if (!settings || typeof settings !== "object") {
    return "Protection settings are not loaded.";
  }

  if (state.paperEmergencyStop !== false) {
    return "Paper emergency stop is ON or invalid.";
  }

  if (
    settings.paper_trading_enabled !== 1 &&
    settings.paper_trading_enabled !== "1"
  ) {
    return "Paper trading has not been authorised.";
  }

  if (
    settings.paper_emergency_stop !== 0 &&
    settings.paper_emergency_stop !== "0"
  ) {
    return "Paper emergency stop is ON.";
  }

  const limits = [
    settings.max_risk_pct,
    settings.max_daily_loss_pct,
    settings.max_consecutive_losses,
    settings.max_trades_per_day
  ];

  if (
    limits.some(
      value => !Number.isFinite(Number(value)) || Number(value) <= 0
    )
  ) {
    return "Protection limits are invalid.";
  }

  if (!state.openTrade) {
    return "No unfinished paper trade to resume.";
  }

  const trade = state.openTrade;

  if (
    (trade.direction !== "UP" && trade.direction !== "DOWN") ||
    !Number.isFinite(trade.entryPrice) ||
    trade.entryPrice <= 0 ||
    !Number.isFinite(trade.stake) ||
    trade.stake <= 0 ||
    !Number.isFinite(state.paperBalance) ||
    state.paperBalance <= 0 ||
    trade.stake > state.paperBalance ||
    !Number.isInteger(state.ticksHeld) ||
    state.ticksHeld < 0 ||
    state.ticksHeld >= 5
  ) {
    return "Invalid unfinished paper trade.";
  }

  const maxRisk =
    state.paperBalance * Number(settings.max_risk_pct) / 100;

  if (
    !Number.isFinite(maxRisk) ||
    maxRisk <= 0 ||
    trade.stake > maxRisk
  ) {
    return "Simulated stake exceeds maximum risk.";
  }

  return null;
}

function validatePaperStartupProtection(
  paperEmergencyStop,
  protectionSettings
) {
  if (!protectionSettings || typeof protectionSettings !== "object") {
    return "Protection settings are not loaded.";
  }

  if (
    protectionSettings.paper_trading_enabled !== 1 &&
    protectionSettings.paper_trading_enabled !== "1"
  ) {
    return "Paper trading has not been authorised.";
  }

  if (
    protectionSettings.paper_emergency_stop !== 0 &&
    protectionSettings.paper_emergency_stop !== "0"
  ) {
    return "Paper emergency stop is ON.";
  }

  if (paperEmergencyStop !== false) {
    return "Paper emergency stop setting is invalid.";
  }

  const limits = [
    protectionSettings.max_risk_pct,
    protectionSettings.max_daily_loss_pct,
    protectionSettings.max_consecutive_losses,
    protectionSettings.max_trades_per_day
  ];

  if (
    limits.some(
      value => !Number.isFinite(Number(value)) || Number(value) <= 0
    )
  ) {
    return "Protection limits are invalid.";
  }

  return null;
}

window.processPaperTradeTick = processPaperTradeTick;
window.validatePaperStartupProtection = validatePaperStartupProtection;
window.isMarketDataStale = isMarketDataStale;

