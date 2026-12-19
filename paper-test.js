window.tests = [];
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

  const outcome = calculatePaperOutcome(
  direction,
  entryPrice,
  exitPrice,
  stake
);

  return {
    status: "COMPLETE",
    result: outcome.won ? "WIN" : "LOSS",
profitOrLoss: outcome.profitOrLoss,
    ticksHeld: 5
  };
}

function checkMockSafety(stake, emergencyStop, balance) {
  if (emergencyStop) return "BLOCKED";
  if (!Number.isFinite(stake) || stake <= 0) return "INVALID";
  if (stake > balance) return "INSUFFICIENT_BALANCE";
  return "ALLOWED";
}
const basicTests = [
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
window.tests.push(...basicTests);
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
    name: "Daily loss below limit",
    passed: checkDailyLoss(1.99, 2) === "ALLOWED"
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

window.tests.push(...extraTests);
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

window.tests.push(...validationTests);
// Isolated test version of loadPaperState.
// Uses fake data only. Does not access browser storage.

function testLoadPaperState(savedText, today) {
  try {
    if (!savedText) return null;

    const state = JSON.parse(savedText);

    if (
      !Number.isFinite(state.balance) ||
      state.balance < 0 ||
      !Number.isFinite(state.startingBalance) ||
      state.startingBalance <= 0 ||
      !Number.isFinite(state.dailyLoss) ||
      state.dailyLoss < 0 ||
      !Number.isFinite(state.consecutiveLosses) ||
      state.consecutiveLosses < 0 ||
      !Number.isFinite(state.tradesToday) ||
      state.tradesToday < 0
    ) {
      return null;
    }

    const result = {
      balance: state.balance,
      startingBalance: state.startingBalance,
      dailyLoss: state.dailyLoss,
      consecutiveLosses: state.consecutiveLosses,
      tradesToday: state.tradesToday,
      date: state.date,
      paperTrading: false,
      openTrade: null,
      ticksHeld: 0
    };

    if (state.date !== today) {
      result.dailyLoss = 0;
      result.consecutiveLosses = 0;
      result.tradesToday = 0;
      result.date = today;
    }

    return result;
  } catch (error) {
    return null;
  }
}
const restoreTests = [
  {
    name: "Restore current saved session",
    passed: testLoadPaperState(
      JSON.stringify({
        balance: 9.95,
        startingBalance: 10,
        dailyLoss: 0.05,
        consecutiveLosses: 1,
        tradesToday: 2,
        date: "TODAY"
      }),
      "TODAY"
    )?.balance === 9.95
  },
  {
    name: "Reset counters for new day",
    passed: (() => {
      const result = testLoadPaperState(
        JSON.stringify({
          balance: 9,
          startingBalance: 10,
          dailyLoss: 1,
          consecutiveLosses: 3,
          tradesToday: 5,
          date: "YESTERDAY"
        }),
        "TODAY"
      );
      return result !== null &&
        result.dailyLoss === 0 &&
        result.consecutiveLosses === 0 &&
        result.tradesToday === 0;
    })()
  },
  {
    name: "Reject invalid saved JSON",
    passed: testLoadPaperState("{invalid", "TODAY") === null
  },
  {
    name: "Reject empty saved data",
    passed: testLoadPaperState("", "TODAY") === null
  },
  {
    name: "Stop trading after restore",
    passed: testLoadPaperState(
      JSON.stringify({
        balance: 10,
        startingBalance: 10,
        dailyLoss: 0,
        consecutiveLosses: 0,
        tradesToday: 0,
        date: "TODAY"
      }),
      "TODAY"
    )?.paperTrading === false
  }
];
window.tests.push({
  name: "Stake cannot exceed available balance",
  passed:
    checkMockSafety(12, false, 10) ===
    "INSUFFICIENT_BALANCE"
});
window.tests.push(...restoreTests);
console.log("PAPER TRADING TESTS");

[...window.tests].forEach((test, index) => {
  console.log(
    "Test " + (index + 1) + ": " +
    test.name + " — " +
    (test.passed ? "PASS" : "FAIL")
  );
});

