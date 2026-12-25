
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

  for (let i = 0; i < 5; i++) {
    const result = engine.processPaperTradeTick(state, 101);
    assert.ok(result);
    state = result.state;
  }

  assert.equal(resultCompleted(state), true);
});

function resultCompleted(state) {
  return state.openTrade === null && state.ticksHeld === 0;
}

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
