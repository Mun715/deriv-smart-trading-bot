const test = require("node:test");
const assert = require("node:assert/strict");
const { findOverlaps, addWindow, validateWindow } = require("./dataset-audit.js");

const first = {
  symbol: "R_10",
  start: Date.parse("2027-01-02T12:39:50.000Z"),
  end: Date.parse("2027-01-02T15:26:28.000Z")
};
const second = {
  symbol: "R_10",
  start: Date.parse("2027-01-02T12:48:58.000Z"),
  end: Date.parse("2027-01-02T15:35:36.000Z")
};

test("detects overlap between the two previously reported R_10 windows", () => {
  assert.equal(findOverlaps(second, [first]).length, 1);
});

test("detects partial and boundary-touching overlap", () => {
  assert.equal(findOverlaps({
    symbol: "R_10", start: first.end, end: first.end + 1000
  }, [first]).length, 1);
});

test("does not report a later non-overlapping window", () => {
  assert.equal(findOverlaps({
    symbol: "R_10", start: second.end + 1000, end: second.end + 5000
  }, [first, second]).length, 0);
});

test("does not compare different symbols as overlapping", () => {
  assert.equal(findOverlaps({ ...second, symbol: "R_25" }, [first]).length, 0);
});

test("adds a window once and retains only the configured history limit", () => {
  const once = addWindow([first], second);
  const twice = addWindow(once, second);
  assert.equal(once.length, 2);
  assert.equal(twice.length, 2);
  assert.equal(addWindow([first, second], {
    symbol: "R_50", start: 1, end: 2
  }, 2).length, 2);
});

test("rejects invalid dataset windows", () => {
  assert.throws(() => validateWindow({
    symbol: "R_10", start: 20, end: 10
  }), /Invalid dataset window/);
});
