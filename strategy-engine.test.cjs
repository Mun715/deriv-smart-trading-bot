const test = require("node:test");
const assert = require("node:assert/strict");
const { evaluateMarket, evaluateExit } = require("./strategy-engine.js");

function rising(count = 24) {
  return Array.from({ length: count }, (_, index) => 100 + index);
}
function falling(count = 24) {
  return Array.from({ length: count }, (_, index) => 200 - index);
}

test("clean rising trend produces an UP research signal", () => {
  const result = evaluateMarket(rising());
  assert.equal(result.signal, "UP");
  assert.ok(result.score >= 75);
});

test("clean falling trend produces a DOWN research signal", () => {
  const result = evaluateMarket(falling());
  assert.equal(result.signal, "DOWN");
});

test("insufficient observations return WAIT", () => {
  assert.equal(evaluateMarket(rising(10)).signal, "WAIT");
});

test("sideways and choppy prices return WAIT", () => {
  const prices = [100,101,100,101,100,101,100,101,100,101,100,101,
    100,101,100,101,100,101,100,101,100,101,100,101];
  assert.equal(evaluateMarket(prices).signal, "WAIT");
});

test("flat prices return WAIT", () => {
  assert.equal(evaluateMarket(Array(24).fill(100)).signal, "WAIT");
});

test("invalid prices fail closed", () => {
  assert.equal(evaluateMarket([...rising(), NaN]).signal, "WAIT");
  assert.equal(evaluateMarket([...rising(), 0]).signal, "WAIT");
});

test("recent reversal prevents a stale trend entry", () => {
  const prices = rising();
  prices[20] = 119;
  prices[21] = 118;
  prices[22] = 117;
  prices[23] = 116;
  assert.equal(evaluateMarket(prices).signal, "WAIT");
});

test("sudden volatility burst is rejected", () => {
  const prices = rising();
  prices[23] = 150;
  const result = evaluateMarket(prices);
  assert.equal(result.signal, "WAIT");
  assert.match(result.reason, /volatility|efficiency|agreement/i);
});

test("exit manager holds while no exit threshold is reached", () => {
  const result = evaluateExit({
    direction: "UP", entryPrice: 100, currentPrice: 100.2,
    ticksHeld: 2, bestFavourableMove: 0.2
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.action, "HOLD");
});

test("exit manager closes a winning UP position at target", () => {
  const result = evaluateExit({
    direction: "UP", entryPrice: 100, currentPrice: 102,
    ticksHeld: 2, bestFavourableMove: 2
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.reason, "TAKE_PROFIT");
});

test("exit manager closes a winning DOWN position at target", () => {
  const result = evaluateExit({
    direction: "DOWN", entryPrice: 100, currentPrice: 98,
    ticksHeld: 2, bestFavourableMove: 2
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.reason, "TAKE_PROFIT");
});

test("exit manager closes on adverse movement", () => {
  const result = evaluateExit({
    direction: "UP", entryPrice: 100, currentPrice: 99,
    ticksHeld: 1
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.reason, "STOP_LOSS");
});

test("exit manager closes after a profit gives back", () => {
  const result = evaluateExit({
    direction: "UP", entryPrice: 100, currentPrice: 100.5,
    ticksHeld: 3, bestFavourableMove: 1.6
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.reason, "MOMENTUM_GIVEBACK");
});

test("exit manager enforces maximum holding period", () => {
  const result = evaluateExit({
    direction: "DOWN", entryPrice: 100, currentPrice: 100.1,
    ticksHeld: 5
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.reason, "MAX_HOLD");
});

test("exit manager blocks when market risk unit is missing", () => {
  const result = evaluateExit({
    direction: "UP", entryPrice: 100, currentPrice: 100.2,
    ticksHeld: 1
  }, { maxTicks: 5 });
  assert.equal(result.action, "BLOCK");
});

test("exit manager blocks invalid positions", () => {
  const result = evaluateExit({
    direction: "SIDEWAYS", entryPrice: 100, currentPrice: 100.2,
    ticksHeld: 1
  }, { riskUnit: 1, maxTicks: 5 });
  assert.equal(result.action, "BLOCK");
});
