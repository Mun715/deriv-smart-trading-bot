const test = require("node:test");
const assert = require("node:assert/strict");
const { parseTickCsv, validateTicks, runBacktest, runWalkForward } = require("./backtest-engine.js");

function makeTicks(count = 180) {
  const ticks = [];
  let price = 1000;
  for (let i = 0; i < count; i++) {
    // Deterministic alternating trend blocks; no random or future-dependent values.
    const block = Math.floor(i / 30) % 2;
    price += block === 0 ? 0.8 : -0.65;
    ticks.push({ timestamp: 1_800_000_000_000 + i * 1000, price });
  }
  return ticks;
}

test("CSV parser reads timestamp,price rows", () => {
  const ticks = parseTickCsv("timestamp,price\n1800000000000,100.5\n1800000001000,100.8");
  assert.equal(ticks.length, 2);
  assert.equal(ticks[1].price, 100.8);
});

test("CSV parser accepts ISO timestamps", () => {
  const ticks = parseTickCsv("timestamp,price\n2027-01-01T00:00:00Z,100\n2027-01-01T00:00:01Z,101");
  assert.equal(ticks[0].timestamp, Date.parse("2027-01-01T00:00:00Z"));
});

test("CSV parser rejects wrong headers and malformed rows", () => {
  assert.throws(() => parseTickCsv("time,value\n1,100"), /header/);
  assert.throws(() => parseTickCsv("timestamp,price\n1,100,extra"), /row/);
});

test("CSV parser rejects invalid price or timestamp", () => {
  assert.throws(() => parseTickCsv("timestamp,price\n1800000000000,0"), /Invalid/);
  assert.throws(() => parseTickCsv("timestamp,price\nno-time,100"), /Invalid/);
});

test("tick validation rejects duplicate or out-of-order timestamps", () => {
  assert.throws(() => validateTicks([
    { timestamp: 1000, price: 10 },
    { timestamp: 1000, price: 11 }
  ]), /strictly increasing/);
  assert.throws(() => validateTicks([
    { timestamp: 2000, price: 10 },
    { timestamp: 1000, price: 11 }
  ]), /strictly increasing/);
});

test("tick validation rejects non-positive prices", () => {
  assert.throws(() => validateTicks([
    { timestamp: 1000, price: 10 },
    { timestamp: 2000, price: -1 }
  ]), /positive prices/);
});

test("backtest returns explicit research disclaimer and structured metrics", () => {
  const result = runBacktest(makeTicks());
  assert.match(result.disclaimer, /not monetary P\/L/);
  assert.equal(result.observations, 180);
  assert.ok(Number.isFinite(result.summary.netR));
  assert.ok(Number.isFinite(result.summary.maxDrawdownR));
});

test("backtest enters on the tick after the signal window", () => {
  const ticks = makeTicks(60);
  const result = runBacktest(ticks, { windowSize: 24 });
  for (const trade of result.trades) {
    assert.ok(trade.entryTimestamp > ticks[23].timestamp);
    assert.ok(trade.exitTimestamp > trade.entryTimestamp);
  }
});

test("backtest does not force-close incomplete final position", () => {
  const ticks = makeTicks(25);
  const result = runBacktest(ticks, { windowSize: 24, maxTicks: 5 });
  assert.equal(result.trades.length, 0);
});

test("backtest rejects invalid configuration", () => {
  assert.throws(() => runBacktest(makeTicks(), { windowSize: 3 }), /Invalid backtest/);
});

test("walk-forward split is chronological and reports separate samples", () => {
  const ticks = makeTicks(200);
  const result = runWalkForward(ticks);
  assert.equal(result.split.trainingObservations, 140);
  assert.equal(result.split.testingObservations, 60);
  assert.ok(result.split.testingStart > result.split.trainingEnd);
  assert.equal(result.training.observations, 140);
  assert.equal(result.outOfSample.observations, 60);
});

test("walk-forward rejects invalid split fractions", () => {
  assert.throws(() => runWalkForward(makeTicks(), { trainingFraction: 0.2 }), /between 0.5 and 0.9/);
});


test("strategy comparison uses one chronological split and includes a no-trade control", () => {
  const ticks = makeTicks(200);
  const report = require("./backtest-engine.js").runStrategyComparison(ticks, [
    { name: "Current trend baseline" },
    { name: "Stricter confirmation", strategy: { minEfficiency: 0.8 } }
  ]);

  assert.equal(report.candidateCount, 2);
  assert.equal(report.split.trainingObservations, 140);
  assert.equal(report.split.testingObservations, 60);
  assert.equal(report.noTradeBaseline.training.trades, 0);
  assert.equal(report.noTradeBaseline.outOfSample.netR, 0);
  assert.equal(report.candidates.length, 2);
  assert.ok(Number.isFinite(report.candidates[0].outOfSample.netR));

  // The deterministic trend-block fixture produces fewer training trades when
  // the stricter minEfficiency threshold is actually passed into evaluateMarket.
  assert.ok(
    report.candidates[1].training.trades < report.candidates[0].training.trades,
    "minEfficiency: 0.8 must change the candidate's evaluated signals"
  );
  assert.match(report.selectionWarning, /fresh future data/);
});

test("strategy comparison rejects missing, duplicate, or excessive candidate lists", () => {
  const { runStrategyComparison } = require("./backtest-engine.js");
  const ticks = makeTicks(80);
  assert.throws(() => runStrategyComparison(ticks, []), /between 1 and 20/);
  assert.throws(() => runStrategyComparison(ticks, [{ name: "same" }, { name: "same" }]), /unique/);
  assert.throws(() => runStrategyComparison(ticks, [{ name: " " }]), /non-empty name/);
});
