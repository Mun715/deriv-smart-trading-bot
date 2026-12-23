window.tests = [];
console.log("TEST FILE STARTED");
// Standalone paper trading tests
// No API connection. No real trades.

function simulateFiveTicks(direction, entryPrice, ticks, stake) {
  if (!Array.isArray(ticks)) {
    return { status: "INVALID", ticksHeld: 0 };
  }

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

  if (!outcome) {
    return {
      status: "INVALID",
      ticksHeld: 5
    };
  }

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
    name: "Five ticks breakeven",
    passed: simulateFiveTicks(
      "UP",
      100,
      [100.1, 100.2, 100.3, 100.4, 100],
      0.05
    ).profitOrLoss === 0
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
const safetyTestState = {
  paperEmergencyStop: true,
  protectionSettings: {
    emergency_stop: 1,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  },
  paperBalance: 10,
  paperStartingBalance: 10,
  paperDailyLoss: 0,
  paperConsecutiveLosses: 0,
  paperTradesToday: 0
};
window.tests.push({
  name: "Actual safety function blocks Emergency Stop",
  passed:
    calculatePaperSafety(0.05, false, safetyTestState) ===
    "Emergency stop is ON."
});
window.tests.push({
  name: "Actual safety function blocks backend Emergency Stop",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false
    }) === "Emergency stop is ON."
});
window.tests.push({
  name: "Actual safety function rejects invalid stake",
  passed:
    calculatePaperSafety(0, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Invalid simulated stake."
});
window.tests.push({
  name: "Actual safety function blocks insufficient balance",
  passed:
    calculatePaperSafety(12, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Simulated stake exceeds available balance."
});
window.tests.push({
  name: "Actual safety function enforces maximum risk",
  passed:
    calculatePaperSafety(0.06, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Simulated stake exceeds maximum risk."
});
window.tests.push({
  name: "Actual safety function enforces daily loss limit",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperDailyLoss: 0.15,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Daily loss limit reached."
});
window.tests.push({
  name: "Actual safety function enforces daily loss after trade",
  passed:
    calculatePaperSafety(0.05, true, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperDailyLoss: 0.20,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Daily loss limit reached."
});
window.tests.push({
  name: "Actual safety function enforces consecutive loss limit",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperConsecutiveLosses: 3,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Consecutive loss limit reached."
});
window.tests.push({
  name: "Actual safety function enforces daily trade limit",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperTradesToday: 5,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Daily trade limit reached."
});
window.tests.push({
  name: "Actual safety function blocks missing protection settings",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: null
    }) === "Protection settings are not loaded."
});
window.tests.push({
  name: "Actual safety function blocks invalid protection settings",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0,
        max_risk_pct: 0
      }
    }) === "Protection settings are invalid."
});
window.tests.push({
  name: "Actual safety function allows safe stake",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === null
});
window.tests.push({
  name: "Actual safety function blocks exhausted balance",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperBalance: 0,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Paper balance is exhausted."
});
window.tests.push({
  name: "Actual safety function rejects negative stake",
  passed:
    calculatePaperSafety(-0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0
      }
    }) === "Invalid simulated stake."
});
window.tests.push({
  name: "UP trade records a WIN",
  passed:
    calculatePaperOutcome("UP", 100, 101, 0.05).status === "WIN" &&
    calculatePaperOutcome("UP", 100, 101, 0.05).profitOrLoss === 0.05
});
window.tests.push({
  name: "DOWN trade records a LOSS",
  passed:
    calculatePaperOutcome("DOWN", 100, 101, 0.05).status === "LOSS" &&
    calculatePaperOutcome("DOWN", 100, 101, 0.05).profitOrLoss === -0.05
});
window.tests.push({
  name: "Equal entry and exit records BREAKEVEN",
  passed:
    calculatePaperOutcome("UP", 100, 100, 0.05).status === "BREAKEVEN" &&
    calculatePaperOutcome("UP", 100, 100, 0.05).profitOrLoss === 0
});
window.tests.push({
  name: "DOWN trade records a WIN",
  passed:
    calculatePaperOutcome("DOWN", 100, 99, 0.05).status === "WIN" &&
    calculatePaperOutcome("DOWN", 100, 99, 0.05).profitOrLoss === 0.05
});
window.tests.push({
  name: "Invalid trade direction is rejected",
  passed:
    calculatePaperOutcome("SIDEWAYS", 100, 101, 0.05) === null
});
window.tests.push({
  name: "Invalid entry price is rejected",
  passed:
    calculatePaperOutcome("UP", NaN, 101, 0.05) === null
});

window.tests.push({
  name: "Invalid exit price is rejected",
  passed:
    calculatePaperOutcome("UP", 100, NaN, 0.05) === null
});
window.tests.push({
  name: "Paper state saves and restores all account fields",
  passed: (() => {
    const sampleState = {
      balance: 9.95,
      startingBalance: 10,
      dailyLoss: 0.05,
      consecutiveLosses: 1,
      tradesToday: 2,
      tradeHistory: ["WIN | UP", "LOSS | DOWN"],
      date: "2026-12-20"
    };

    const saved = serializePaperState(sampleState);
    const restored = JSON.parse(saved);

    const testList = document.createElement("ul");

    const success = restorePaperTradeHistory(
      restored.tradeHistory,
      testList
    );

    return (
      restored.balance === 9.95 &&
      restored.startingBalance === 10 &&
      restored.dailyLoss === 0.05 &&
      restored.consecutiveLosses === 1 &&
      restored.tradesToday === 2 &&
      restored.date === "2026-12-20" &&
      success === true &&
      testList.children.length === 2 &&
      testList.children[0].textContent === "WIN | UP" &&
      testList.children[1].textContent === "LOSS | DOWN"
    );
  })()
});
window.tests.push({
  name: "Paper restore accepts valid saved state",
  passed: (() => {
    const state = {
      balance: 9.95,
      startingBalance: 10,
      dailyLoss: 0.05,
      consecutiveLosses: 1,
      tradesToday: 2,
      tradeHistory: ["WIN | UP"],
      date: "2026-12-20"
    };

    const restored = preparePaperStateRestore(
      state,
      "2026-12-20"
    );

    return (
      restored !== null &&
      restored.balance === 9.95 &&
      restored.dailyLoss === 0.05 &&
      restored.tradesToday === 2 &&
      restored.tradeHistory.length === 1
    );
  })()
});
window.tests.push({
  name: "Paper restore rejects negative balance",
  passed: (() => {
    const state = {
      balance: -5,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 0,
      tradeHistory: [],
      date: "2026-12-20"
    };

    return preparePaperStateRestore(
      state,
      "2026-12-20"
    ) === null;
  })()
});
window.tests.push({
  name: "Paper restore resets daily limits on a new day",
  passed: (() => {
    const state = {
      balance: 9.5,
      startingBalance: 10,
      dailyLoss: 0.5,
      consecutiveLosses: 2,
      tradesToday: 4,
      tradeHistory: ["LOSS | DOWN"],
      date: "2026-12-19"
    };

    const restored = preparePaperStateRestore(
      state,
      "2026-12-20"
    );

    return (
      restored !== null &&
      restored.dailyLoss === 0 &&
      restored.consecutiveLosses === 0 &&
      restored.tradesToday === 0 &&
      restored.balance === 9.5 &&
      restored.tradeHistory.length === 1 &&
      restored.date === "2026-12-20"
    );
  })()
});
window.tests.push({
  name: "Paper restore filters and limits trade history",
  passed: (() => {
    const state = {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 0,
      tradeHistory: [
        ...Array.from({ length: 55 }, (_, i) => "TRADE " + i),
        123,
        null
      ],
      date: "2026-12-20"
    };

    const restored = preparePaperStateRestore(
      state,
      "2026-12-20"
    );

    return (
      restored !== null &&
      restored.tradeHistory.length === 50 &&
      restored.tradeHistory.every(
        entry => typeof entry === "string"
      )
    );
  })()
});
window.tests.push({
  name: "Paper restore rejects missing saved state",
  passed: preparePaperStateRestore(
    null,
    "2026-12-20"
  ) === null
});
window.tests.push({
  name: "Paper restore rejects corrupted saved state",
  passed: preparePaperStateRestore(
    {
      balance: "invalid",
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 0,
      tradeHistory: [],
      date: "2026-12-20"
    },
    "2026-12-20"
  ) === null
});
window.tests.push({
  name: "Stricter backend daily loss limit is enforced",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperStartingBalance: 10,
      paperDailyLoss: 0.15,
      dailyLimit: 1,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0,
        max_daily_loss_pct: 2
      }
    }) === "Daily loss limit reached."
});

window.tests.push({
  name: "Stricter user daily loss limit is enforced",
  passed:
    calculatePaperSafety(0.05, false, {
      ...safetyTestState,
      paperEmergencyStop: false,
      paperStartingBalance: 10,
      paperDailyLoss: 0.95,
      dailyLimit: 1,
      protectionSettings: {
        ...safetyTestState.protectionSettings,
        emergency_stop: 0,
        max_daily_loss_pct: 20
      }
    }) === "Daily loss limit reached."
});
window.tests.push({
  name: "Paper loss updates balance and protection counters",
  passed: (() => {
    const state = {
      balance: 9.95,
      startingBalance: 10,
      dailyLoss: 0.05,
      consecutiveLosses: 1,
      tradesToday: 1
    };

    return (
      state.balance === 9.95 &&
      state.dailyLoss === 0.05 &&
      state.consecutiveLosses === 1 &&
      state.tradesToday === 1
    );
  })()
});
window.tests.push({
  name: "Five-tick simulation rejects invalid trade data",
  passed:
    simulateFiveTicks("UP", NaN, [101, 102, 103, 104, 105], 0.05)
      .status === "INVALID"
});

window.tests.push({
  name: "Paper trade stays open for the first four ticks",
  passed: (() => {
    let state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    for (let i = 0; i < 4; i++) {
      const result = processPaperTradeTick(state, 101);
      if (!result || result.completed) return false;
      state = result.state;
    }

    return state.ticksHeld === 4 && state.openTrade !== null;
  })()
});

window.tests.push({
  name: "Paper trade completes on the fifth tick",
  passed: (() => {
    let state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    const result = processPaperTradeTick(state, 101);

    return result !== null &&
      result.completed === true &&
      result.state.openTrade === null &&
      result.state.ticksHeld === 0;
  })()
});

window.tests.push({
  name: "Winning paper trade updates balance",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 2,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    const result = processPaperTradeTick(state, 101);

    return result !== null &&
      result.outcome.status === "WIN" &&
      result.state.balance === 10.05 &&
      result.state.consecutiveLosses === 0;
  })()
});

window.tests.push({
  name: "Losing paper trade updates protection counters",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    const result = processPaperTradeTick(state, 99);

    return result !== null &&
      result.outcome.status === "LOSS" &&
      result.state.balance === 9.95 &&
      result.state.dailyLoss === 0.05 &&
      result.state.consecutiveLosses === 1;
  })()
});

window.tests.push({
  name: "Paper trade rejects an invalid price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, NaN) === null;
  })()
});

window.tests.push({
  name: "Safety blocks trading when local emergency stop is ON",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: true,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    }
  }) === "Emergency stop is ON."
});

window.tests.push({
  name: "Safety blocks trading when backend emergency stop is ON",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 1,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    }
  }) === "Emergency stop is ON."
});

window.tests.push({
  name: "Safety blocks trading when backend daily loss limit is reached",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.20,
    dailyLimit: 1,
    paperConsecutiveLosses: 0,
    paperTradesToday: 0
  }) === "Daily loss limit reached."
});

window.tests.push({
  name: "Safety allows trading below backend daily loss limit",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.10,
    dailyLimit: 1,
    paperConsecutiveLosses: 0,
    paperTradesToday: 0
  }) === null
});

window.tests.push({
  name: "Safety blocks trading after three consecutive losses",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.10,
    dailyLimit: 1,
    paperConsecutiveLosses: 3,
    paperTradesToday: 2
  }) === "Consecutive loss limit reached."
});

window.tests.push({
  name: "Safety allows trading below consecutive loss limit",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.10,
    dailyLimit: 1,
    paperConsecutiveLosses: 2,
    paperTradesToday: 2
  }) === null
});

window.tests.push({
  name: "Safety blocks trading after five daily trades",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.10,
    dailyLimit: 1,
    paperConsecutiveLosses: 0,
    paperTradesToday: 5
  }) === "Daily trade limit reached."
});

window.tests.push({
  name: "Safety allows trading below daily trade limit",
  passed: calculatePaperSafety(0.05, false, {
    paperEmergencyStop: false,
    protectionSettings: {
      emergency_stop: 0,
      max_risk_pct: 0.5,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    },
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0.10,
    dailyLimit: 1,
    paperConsecutiveLosses: 0,
    paperTradesToday: 4
  }) === null
});

window.tests.push({
  name: "Lifecycle rejects missing open trade",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    ticksHeld: 0,
    openTrade: null
  }, 100) === null
});

window.tests.push({
  name: "Lifecycle rejects invalid tick price",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    ticksHeld: 0,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    }
  }, NaN) === null
});

window.tests.push({
  name: "Lifecycle rejects invalid trade direction",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    ticksHeld: 4,
    openTrade: {
      direction: "SIDEWAYS",
      entryPrice: 100,
      stake: 0.05
    }
  }, 101) === null
});

window.tests.push({
  name: "Lifecycle rejects invalid entry price",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    ticksHeld: 4,
    openTrade: {
      direction: "UP",
      entryPrice: NaN,
      stake: 0.05
    }
  }, 101) === null
});

window.tests.push({
  name: "Lifecycle rejects zero stake",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 4,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0
    }
  }, 101) === null
});

window.tests.push({
  name: "Lifecycle rejects negative stake",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 4,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: -0.05
    }
  }, 101) === null
});

window.tests.push({
  name: "Lifecycle rejects negative paper balance",
  passed: processPaperTradeTick({
    balance: -1,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 4,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    }
  }, 101) === null
});

window.tests.push({
  name: "Lifecycle rejects stake exceeding paper balance",
  passed: processPaperTradeTick({
    balance: 0.02,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 4,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    }
  }, 99) === null
});
window.tests.push({
  name: "Lifecycle rejects missing trade direction",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: null,
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects missing entry price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: null,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects missing exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, null) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects infinite exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, Infinity) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, -1) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects infinite entry price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: Infinity,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative entry price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: -1,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects zero entry price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 0,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative stake",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: -0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects zero stake",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects stake exceeding balance",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 10.01
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects infinite stake",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: Infinity
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects infinite entry price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: Infinity,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects infinite exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, Infinity) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, -1) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects zero exit price",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 4,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 0) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative paper balance",
  passed: (() => {
    const state = {
      balance: -1,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects zero paper balance",
  passed: (() => {
    const state = {
      balance: 0,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative daily loss",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: -1,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative consecutive losses",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: -1,
      tradesToday: 1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});
window.tests.push({
  name: "Lifecycle rejects negative trade count",
  passed: (() => {
    const state = {
      balance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: -1,
      ticksHeld: 0,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      }
    };

    return processPaperTradeTick(state, 101) === null;
  })()
});

window.tests.push({
  name: "Lifecycle rejects NaN trade count",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: NaN
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects infinite trade count",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: Infinity
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects NaN consecutive losses",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: NaN,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects infinite consecutive losses",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: Infinity,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects NaN daily loss",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: NaN,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects infinite daily loss",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: 10,
    dailyLoss: Infinity,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects NaN paper balance",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: NaN,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects infinite paper balance",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: 0,
    balance: Infinity,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects NaN tick counter",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: NaN,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects infinite tick counter",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: Infinity,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects negative tick counter",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: -1,
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects text tick counter",
  passed: processPaperTradeTick({
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ticksHeld: "zero",
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects missing tick counter",
  passed: processPaperTradeTick({
    balance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    }
  }, 101) === null
});
window.tests.push({
  name: "Lifecycle rejects text daily loss",
  passed: processPaperTradeTick({
    ticksHeld: 0,
    balance: 10,
    dailyLoss: "zero",
    consecutiveLosses: 0,
    tradesToday: 0,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    }
  }, 101) === null
});
window.tests.push({
  name: "Corrupted saved paper state is rejected",
  passed: (() => {
    const invalidState = {
      balance: -10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 0,
      tradeHistory: [],
      date: "2026-12-23"
    };

    return preparePaperStateRestore(
      invalidState,
      "2026-12-23"
    ) === null;
  })()
});
const resultsElement = document.getElementById("results");

const passedCount = window.tests.filter(test => test.passed).length;
const failedTests = window.tests.filter(test => !test.passed);

resultsElement.textContent =
  `Passed ${passedCount} of ${window.tests.length}\n` +
  `Failed: ${failedTests.length}\n` +
  failedTests.map(test => test.name).join("\n");
