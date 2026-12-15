
// Standalone paper calculation test
// No API connection and no real trades.

function testPaperResult(direction, entryPrice, exitPrice, stake) {
  const won =
    (direction === "UP" && exitPrice > entryPrice) ||
    (direction === "DOWN" && exitPrice < entryPrice);

  return {
    direction,
    entryPrice,
    exitPrice,
    stake,
    result: won ? "WIN" : "LOSS",
    profitOrLoss: won ? stake : -stake
  };
}

const tests = [
  testPaperResult("UP", 100, 101, 0.05),
  testPaperResult("DOWN", 100, 99, 0.05),
  testPaperResult("UP", 100, 99, 0.05),
  testPaperResult("DOWN", 100, 101, 0.05)
];

console.log("PAPER CALCULATION TESTS");

tests.forEach((test, index) => {
  console.log("Test", index + 1, test);
});
