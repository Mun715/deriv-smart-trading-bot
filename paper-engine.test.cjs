
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const source = fs.readFileSync("./paper-engine.js", "utf8");
const sandbox = { window: {} };

vm.runInNewContext(source, sandbox);

const engine = sandbox;

function makeState(overrides = {}) {
  return {
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 0,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    ...overrides
  };
}

function makeProtection(overrides = {}) {
  return {
    emergency_stop: 0,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5,
    ...overrides
  };
}

function makeSafetyState(overrides = {}) {
  return {
    paperEmergencyStop: false,
    protectionSettings: makeProtection(),
    paperBalance: 10,
    paperStartingBalance: 10,
    paperDailyLoss: 0,
    paperConsecutiveLosses: 0,
    paperTradesToday: 0,
    dailyLimit: 1,
    ...overrides
  };
}

test("paper engine loads successfully", () => {
  assert.equal(typeof engine.processPaperTradeTick, "function");
});

test("trade remains open before five ticks", () => {
  const result = engine.processPaperTradeTick(makeState(), 100.1);

  assert.equal(result.completed, false);
  assert.equal(result.state.ticksHeld, 1);
});

test("trade completes after five ticks", () => {
  let state = makeState();
  let result;

  for (let i = 0; i < 5; i++) {
    result = engine.processPaperTradeTick(state, 101);
    assert.ok(result);
    state = result.state;
  }

  assert.equal(result.completed, true);
  assert.equal(state.openTrade, null);
  assert.equal(state.ticksHeld, 0);
});

test("winning UP trade increases balance", () => {
  let state = makeState();

  for (let i = 0; i < 5; i++) {
    state = engine.processPaperTradeTick(state, 101).state;
  }

  assert.equal(state.balance, 10.05);
});

test("losing UP trade increases daily loss", () => {
  let state = makeState();

  for (let i = 0; i < 5; i++) {
    state = engine.processPaperTradeTick(state, 99).state;
  }

  assert.equal(state.dailyLoss, 0.05);
  assert.equal(state.consecutiveLosses, 1);
});

test("fractional consecutive losses are rejected", () => {
  const result = engine.processPaperTradeTick(
    makeState({ consecutiveLosses: 1.5 }),
    100
  );

  assert.equal(result, null);
});

test("fractional daily trade counts are rejected", () => {
  const result = engine.processPaperTradeTick(
    makeState({ tradesToday: 1.5 }),
    100
  );

  assert.equal(result, null);
});

test("invalid trade state is rejected", () => {
  const result = engine.processPaperTradeTick(
    makeState({ balance: -1 }),
    100
  );

  assert.equal(result, null);
});

test("state restoration rejects fractional counters", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 1.5,
      tradesToday: 1,
      tradeHistory: [],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.equal(result, null);
});

test("paper trade history preserves newest-first order after restoration", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 2,
      tradeHistory: [
        "WIN | UP | Entry: 100 | Exit: 101",
        "LOSS | DOWN | Entry: 102 | Exit: 103"
      ],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.equal(result.tradeHistory[0], "WIN | UP | Entry: 100 | Exit: 101");
  assert.equal(result.tradeHistory[1], "LOSS | DOWN | Entry: 102 | Exit: 103");
});

test("new day resets daily counters", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 9.95,
      startingBalance: 10,
      dailyLoss: 0.05,
      consecutiveLosses: 1,
      tradesToday: 2,
      tradeHistory: [],
      date: "2026-12-24"
    },
    "2026-12-25"
  );

  assert.equal(result.dailyLoss, 0);
  assert.equal(result.consecutiveLosses, 0);
  assert.equal(result.tradesToday, 0);
});

test("zero exit price is rejected", () => {
  assert.equal(
    engine.calculatePaperOutcome("UP", 100, 0, 0.05),
    null
  );
});

test("negative exit price is rejected", () => {
  assert.equal(
    engine.calculatePaperOutcome("UP", 100, -1, 0.05),
    null
  );
});

test("fifth tick returns a completed winning outcome", () => {
  let state = makeState();
  let result;

  for (let i = 0; i < 5; i++) {
    result = engine.processPaperTradeTick(state, 101);
    state = result.state;
  }

  assert.equal(result.completed, true);
  assert.equal(result.outcome.status, "WIN");
  assert.equal(result.outcome.profitOrLoss, 0.05);
});

test("unfinished trade is preserved when serialized and restored", () => {
  const original = {
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 1,
    ticksHeld: 2,
    openTrade: {
      direction: "UP",
      entryPrice: 100,
      stake: 0.05
    },
    tradeHistory: [],
    date: "2026-12-25"
  };

  const saved = engine.serializePaperState(original);
  const restored = engine.preparePaperStateRestore(
    JSON.parse(saved),
    "2026-12-25"
  );

  assert.deepEqual(
    JSON.parse(JSON.stringify(restored.openTrade)),
    original.openTrade
  );
  assert.equal(restored.ticksHeld, 2);
});

test("restored trade resumes from its saved tick count", () => {
  const restored = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 2,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      },
      tradeHistory: [],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.ok(restored);

  const result = engine.processPaperTradeTick(restored, 101);

  assert.ok(result);
  assert.equal(result.state.ticksHeld, 3);
  assert.equal(result.completed, false);
});

test("restored trade completes after its remaining ticks", () => {
  let state = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 3,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      },
      tradeHistory: [],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.ok(state);

  let result;

  for (let i = 0; i < 2; i++) {
    result = engine.processPaperTradeTick(state, 101);
    assert.ok(result);
    state = result.state;
  }

  assert.equal(result.completed, true);
  assert.equal(result.outcome.status, "WIN");
  assert.equal(state.balance, 10.05);
});

test("invalid unfinished trade is rejected during restoration", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 2,
      openTrade: {
        direction: "INVALID",
        entryPrice: 100,
        stake: 0.05
      },
      tradeHistory: [],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.equal(result, null);
});

test("invalid saved tick count is rejected during restoration", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 1,
      ticksHeld: 5,
      openTrade: {
        direction: "UP",
        entryPrice: 100,
        stake: 0.05
      },
      tradeHistory: [],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.equal(result, null);
});

test("emergency stop ON blocks paper trading", () => {
  const result = engine.calculatePaperSafety(
    0.05,
    false,
    makeSafetyState({ paperEmergencyStop: true })
  );

  assert.equal(result, "Emergency stop is ON.");
});

test("invalid emergency stop setting blocks paper trading", () => {
  const result = engine.calculatePaperSafety(
    0.05,
    false,
    makeSafetyState({
      protectionSettings: makeProtection({ emergency_stop: 2 })
    })
  );

  assert.notEqual(result, null);
});

test("stake above maximum risk is blocked", () => {
  const result = engine.calculatePaperSafety(
    0.06,
    false,
    makeSafetyState()
  );

  assert.equal(result, "Simulated stake exceeds maximum risk.");
});

test("daily loss limit is enforced", () => {
  const result = engine.calculatePaperSafety(
    0.05,
    false,
    makeSafetyState({ paperDailyLoss: 0.15 })
  );

  assert.equal(result, "Daily loss limit reached.");
});

test("consecutive loss limit is enforced", () => {
  const result = engine.calculatePaperSafety(
    0.05,
    false,
    makeSafetyState({ paperConsecutiveLosses: 3 })
  );

  assert.equal(result, "Consecutive loss limit reached.");
});

test("daily trade limit is enforced", () => {
  const result = engine.calculatePaperSafety(
    0.05,
    false,
    makeSafetyState({ paperTradesToday: 5 })
  );

  assert.equal(result, "Daily trade limit reached.");
});

test("breakeven trade does not increase daily or consecutive losses", () => {
  let state = makeState({
    consecutiveLosses: 1,
    dailyLoss: 0.05
  });

  for (let i = 0; i < 5; i++) {
    state = engine.processPaperTradeTick(state, 100).state;
  }

  assert.equal(state.balance, 10);
  assert.equal(state.dailyLoss, 0.05);
  assert.equal(state.consecutiveLosses, 1);
});

test("Startup validator blocks local emergency stop", () => {
  const settings = {
    emergency_stop: 0,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  };

  assert.equal(
    engine.validatePaperStartupProtection(true, settings),
    "Emergency stop is ON."
  );
});

test("Startup validator blocks invalid local emergency stop", () => {
  const settings = {
    emergency_stop: 0,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  };

  assert.equal(
    engine.validatePaperStartupProtection(undefined, settings),
    "Emergency stop setting is invalid."
  );

  assert.equal(
    engine.validatePaperStartupProtection(null, settings),
    "Emergency stop setting is invalid."
  );
});

test("Startup validator blocks backend emergency stop", () => {
  const settings = {
    emergency_stop: 1,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  };

  assert.equal(
    engine.validatePaperStartupProtection(false, settings),
    "Emergency stop is ON."
  );
});

test("Startup validator rejects invalid emergency stop", () => {
  const settings = {
    emergency_stop: 2,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  };

  assert.equal(
    engine.validatePaperStartupProtection(false, settings),
    "Protection settings are invalid."
  );
});

test("Startup validator rejects missing settings", () => {
  assert.equal(
    engine.validatePaperStartupProtection(false, null),
    "Protection settings are not loaded."
  );

  assert.equal(
    engine.validatePaperStartupProtection(false, undefined),
    "Protection settings are not loaded."
  );
});

test("Startup validator rejects invalid protection limits", () => {
  const invalidValues = [0, -1, "invalid", null];

  for (const value of invalidValues) {
    const settings = {
      emergency_stop: 0,
      max_risk_pct: value,
      max_daily_loss_pct: 2,
      max_consecutive_losses: 3,
      max_trades_per_day: 5
    };

    assert.equal(
      engine.validatePaperStartupProtection(false, settings),
      "Protection limits are invalid."
    );
  }
});

test("Startup validator accepts valid settings when emergency stop is OFF", () => {
  const settings = {
    emergency_stop: 0,
    max_risk_pct: 0.5,
    max_daily_loss_pct: 2,
    max_consecutive_losses: 3,
    max_trades_per_day: 5
  };

  assert.equal(
    engine.validatePaperStartupProtection(false, settings),
    null
  );
});

// Saved paper-trade recovery tests

test("Resume blocks when local emergency stop is ON", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: true,
    protectionSettings: { emergency_stop: 0, max_risk_pct: 0.5 },
    paperBalance: 10,
    openTrade: { direction: "UP", entryPrice: 100, stake: 0.05 },
    ticksHeld: 0
  });

  assert.equal(result, "Emergency stop is ON.");
});

test("Resume blocks when backend emergency stop is ON", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: false,
    protectionSettings: { emergency_stop: 1, max_risk_pct: 0.5 },
    paperBalance: 10,
    openTrade: { direction: "UP", entryPrice: 100, stake: 0.05 },
    ticksHeld: 0
  });

  assert.equal(result, "Emergency stop is ON.");
});

test("Resume blocks invalid emergency stop settings", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: false,
    protectionSettings: { emergency_stop: 2, max_risk_pct: 0.5 },
    paperBalance: 10,
    openTrade: { direction: "UP", entryPrice: 100, stake: 0.05 },
    ticksHeld: 0
  });

  assert.equal(result, "Protection settings are invalid.");
});

test("Resume blocks when protection settings are missing", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: false,
    protectionSettings: null,
    paperBalance: 10,
    openTrade: { direction: "UP", entryPrice: 100, stake: 0.05 },
    ticksHeld: 0
  });

  assert.equal(result, "Protection settings are not loaded.");
});

test("Resume blocks when there is no unfinished trade", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: false,
    protectionSettings: { emergency_stop: 0, max_risk_pct: 0.5 },
    paperBalance: 10,
    openTrade: null,
    ticksHeld: 0
  });

  assert.equal(result, "No unfinished paper trade to resume.");
});

test("Resume accepts a valid unfinished paper trade", () => {
  const result = engine.canResumePaperTrading({
    paperEmergencyStop: false,
    protectionSettings: { emergency_stop: 0, max_risk_pct: 0.5 },
    paperBalance: 10,
    openTrade: { direction: "UP", entryPrice: 100, stake: 0.05 },
    ticksHeld: 0
  });

  assert.equal(result, null);
});

test("corrupted paper trade history entries are ignored", () => {
  const result = engine.preparePaperStateRestore(
    {
      balance: 10,
      startingBalance: 10,
      dailyLoss: 0,
      consecutiveLosses: 0,
      tradesToday: 2,
      tradeHistory: [
        "WIN | UP | Entry: 100 | Exit: 101",
        null,
        123,
        {},
        "LOSS | DOWN | Entry: 102 | Exit: 103"
      ],
      date: "2026-12-25"
    },
    "2026-12-25"
  );

  assert.deepEqual(result.tradeHistory, [
    "WIN | UP | Entry: 100 | Exit: 101",
    "LOSS | DOWN | Entry: 102 | Exit: 103"
  ]);
});

test("missing trade history restores as an empty list", () => {
  const result = engine.preparePaperStateRestore({
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    date: "2026-12-25"
  }, "2026-12-25");

  assert.equal(result.tradeHistory.length, 0);
});

test("null trade history restores as an empty list", () => {
  const result = engine.preparePaperStateRestore({
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    tradeHistory: null,
    date: "2026-12-25"
  }, "2026-12-25");

  assert.equal(result.tradeHistory.length, 0);
});

test("non-array trade history restores as an empty list", () => {
  const result = engine.preparePaperStateRestore({
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    tradeHistory: "invalid history",
    date: "2026-12-25"
  }, "2026-12-25");
  
  assert.equal(result.tradeHistory.length, 0);
});

test("empty trade history restores safely", () => {
  const result = engine.preparePaperStateRestore({
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    tradeHistory: [],
    date: "2026-12-25"
  }, "2026-12-25");

  assert.deepEqual(result.tradeHistory, []);
});

test("trade history is limited to the newest 50 entries", () => {
  const history = Array.from(
    { length: 60 },
    (_, index) => "Trade " + index
  );

  const result = engine.preparePaperStateRestore({
    balance: 10,
    startingBalance: 10,
    dailyLoss: 0,
    consecutiveLosses: 0,
    tradesToday: 0,
    tradeHistory: history,
    date: "2026-12-25"
  }, "2026-12-25");

  assert.equal(result.tradeHistory.length, 50);
  assert.equal(result.tradeHistory[0], "Trade 0");
  assert.equal(result.tradeHistory[49], "Trade 49");
});

test("NaN market price is rejected", () => {
  const result = engine.processPaperTradeTick(makeState(), NaN);
  assert.equal(result, null);
});

test("infinite market price is rejected", () => {
  const result = engine.processPaperTradeTick(makeState(), Infinity);
  assert.equal(result, null);
});

test("zero market price is rejected", () => {
  const result = engine.processPaperTradeTick(makeState(), 0);
  assert.equal(result, null);
});

test("negative market price is rejected", () => {
  const result = engine.processPaperTradeTick(makeState(), -100);
  assert.equal(result, null);
});

test("invalid saved entry price is rejected", () => {
  const state = makeState();
  state.openTrade.entryPrice = 0;

  const result = engine.processPaperTradeTick(state, 100.1);

  assert.equal(result, null);
});

test("unfinished trade counts toward the new day's trade limit", () => {
  const state = makeState();

  state.date = "2026-12-28";
  state.tradesToday = 3;
  state.openTrade = {
    direction: "UP",
    entryPrice: 100,
    stake: 0.05
  };
  state.ticksHeld = 2;

  const restored = engine.preparePaperStateRestore(
    state,
    "2026-12-29"
  );

  assert.equal(restored.tradesToday, 1);
  assert.equal(restored.ticksHeld, 2);
  assert.deepEqual(restored.openTrade, state.openTrade);
});

test("market data is fresh before 60 seconds", () => {
  const result = engine.window.isMarketDataStale(
    100000,
    159999
  );

  assert.equal(result, false);
});

test("market data is stale at 60 seconds", () => {
  const result = engine.window.isMarketDataStale(
    100000,
    160000
  );

  assert.equal(result, true);
});

test("invalid market timestamps are treated as stale", () => {
  const result = engine.window.isMarketDataStale(
    0,
    160000
  );

  assert.equal(result, true);
});

