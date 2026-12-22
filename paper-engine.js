// Shared paper-trading calculation.
// Simulation only — never places real trades.

function calculatePaperOutcome(direction, entryPrice, exitPrice, stake) {
  if (
    !Number.isFinite(entryPrice) ||
    entryPrice <= 0 ||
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
  if (!state || typeof state !== "object") {
    return "Invalid paper trading state.";
  }

  if (state.paperEmergencyStop) {
    return "Emergency stop is ON.";
  }

  if (Number(state.protectionSettings?.emergency_stop) === 1) {
    return "Emergency stop is ON.";
  }

  if (!state.protectionSettings) {
    return "Protection settings are not loaded.";
  }

  if (
    !Number.isFinite(state.paperBalance) ||
    state.paperBalance < 0 ||
    !Number.isFinite(state.paperStartingBalance) ||
    state.paperStartingBalance <= 0 ||
    !Number.isFinite(state.paperDailyLoss) ||
    state.paperDailyLoss < 0 ||
    !Number.isInteger(state.paperConsecutiveLosses)
    state.paperConsecutiveLosses < 0 ||
    !Number.isInteger(state.paperTradesToday)
    state.paperTradesToday < 0
  ) {
    return "Invalid paper trading values.";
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

  const backendDailyLimit =
    state.paperStartingBalance *
    Number(settings.max_daily_loss_pct) / 100;

  const userDailyLimit = Number(state.dailyLimit);

  const maxDailyLoss =
    Number.isFinite(userDailyLimit) && userDailyLimit > 0
      ? Math.min(backendDailyLimit, userDailyLimit)
      : backendDailyLimit;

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

  const newDay = state.date !== currentDate;

  return {
    balance: state.balance,
    startingBalance: state.startingBalance,
    dailyLoss: newDay ? 0 : state.dailyLoss,
    consecutiveLosses: newDay ? 0 : state.consecutiveLosses,
    tradesToday: newDay ? 0 : state.tradesToday,
    tradeHistory: Array.isArray(state.tradeHistory)
      ? state.tradeHistory.filter(entry => typeof entry === "string").slice(0, 50)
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
    !Number.isFinite(state.consecutiveLosses) ||
    state.consecutiveLosses < 0 ||
    !Number.isFinite(state.tradesToday) ||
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
    outcome: outcome
  };
}

// Make engine functions available to the paper tests.
window.calculatePaperOutcome = calculatePaperOutcome;
window.calculatePaperSafety = calculatePaperSafety;
window.serializePaperState = serializePaperState;
window.restorePaperTradeHistory = restorePaperTradeHistory;
window.preparePaperStateRestore = preparePaperStateRestore;
window.processPaperTradeTick = processPaperTradeTick;

