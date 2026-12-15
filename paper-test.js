
// Standalone paper trading tests
// No API connection. No real trades.

function simulateFiveTicks(direction, entryPrice, ticks, stake) {
  if (ticks.length < 5) {
    return {
      status: "WAIT",
      ticksHeld: ticks.length
    };
  }

  const exitPrice = ticks[4];

  const won =
    (direction === "UP" && exitPrice > entryPrice) ||
    (direction === "DOWN" && exitPrice < entryPrice);

  return {
    status: "COMPLETE",
    result: won ? "WIN" : "LOSS",
    profitOrLoss: won ? stake : -stake,
    ticksHeld: 5
  };
}

function checkMockSafety(stake, emergencyStop) {
  if (emergencyStop) return "BLOCKED";
  if (!Number.isFinite(stake) || stake <= 0) return "INVALID";
  return "ALLOWED";
}

const tests = [
  {
    name: "Four ticks",
    passed: simulateFiveTicks("UP", 100, [100.1, 100.2, 100.3, 100.4], 0.05).status === "WAIT"
  },
  {
    name: "Five ticks",
    passed: simulateFiveTicks("UP", 100, [100.1, 100.2, 100.3, 100.4, 101], 0.05).result === "WIN"
  },
  {
    name: "UP loss",
    passed: simulateFiveTicks("UP", 100, [99.9, 99.8, 99.7, 99.6, 99], 0.05).result === "LOSS"
  },
  {
    name: "Emergency Stop",
    passed: checkMockSafety(0.05, true) === "BLOCKED"
  },
  {
    name: "Invalid stake",
    passed: checkMockSafety(0, false) === "INVALID"
  }
];
function calculatePaperBalance(balance, stake, won) {
  return won ? balance + stake : balance - stake;
}

function checkDailyLoss(dailyLoss, limit) {
  return dailyLoss >= limit ? "BLOCKED" : "ALLOWED";
}

function checkConsecutiveLosses(losses, limit) {
  return losses >= limit ? "BLOCKED" : "ALLOWED";
}

function checkDailyTrades(trades, limit) {
  return trades >= limit ? "BLOCKED" : "ALLOWED";
}

const extraTests = [
  {
    name: "Winning balance",
    passed: calculatePaperBalance(10, 0.05, true) === 10.05
  },
  {
    name: "Losing balance",
    passed: calculatePaperBalance(10, 0.05, false) === 9.95
  },
  {
    name: "Daily loss limit",
    passed: checkDailyLoss(2, 2) === "BLOCKED"
  },
  {
    name: "Consecutive loss limit",
    passed: checkConsecutiveLosses(3, 3) === "BLOCKED"
  },
  {
    name: "Daily trade limit",
    passed: checkDailyTrades(5, 5) === "BLOCKED"
  }
];

tests.push(...extraTests);
function isValidSavedState(state) {
  return (
    Number.isFinite(state.balance) &&
    state.balance >= 0 &&
    Number.isFinite(state.startingBalance) &&
    state.startingBalance > 0 &&
    Number.isFinite(state.dailyLoss) &&
    state.dailyLoss >= 0 &&
    Number.isFinite(state.consecutiveLosses) &&
    state.consecutiveLosses >= 0 &&
    Number.isFinite(state.tradesToday) &&
    state.tradesToday >= 0
  );
}

const validationTests = [
  {
    name: "Reject negative balance",
    passed: !isValidSavedState({
      balance: -1, startingBalance: 10,
      dailyLoss: 0, consecutiveLosses: 0, tradesToday: 0
    })
  },
  {
    name: "Reject negative daily loss",
    passed: !isValidSavedState({
      balance: 10, startingBalance: 10,
      dailyLoss: -1, consecutiveLosses: 0, tradesToday: 0
    })
  },
  {
    name: "Reject negative loss count",
    passed: !isValidSavedState({
      balance: 10, startingBalance: 10,
      dailyLoss: 0, consecutiveLosses: -1, tradesToday: 0
    })
  },
  {
    name: "Reject negative trade count",
    passed: !isValidSavedState({
      balance: 10, startingBalance: 10,
      dailyLoss: 0, consecutiveLosses: 0, tradesToday: -1
    })
  },
  {
    name: "Accept valid saved state",
    passed: isValidSavedState({
      balance: 10, startingBalance: 10,
      dailyLoss: 0, consecutiveLosses: 0, tradesToday: 0
    })
  }
];

tests.push(...validationTests);

console.log("PAPER TRADING TESTS");

[...tests].forEach((test, index) => {
  console.log(
    "Test " + (index + 1) + ": " +
    test.name + " — " +
    (test.passed ? "PASS" : "FAIL")
  );
});

