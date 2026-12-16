// Shared paper-trading calculation.
// Simulation only — never places real trades.

function calculatePaperOutcome(direction, entryPrice, exitPrice, stake) {
  if (
    !Number.isFinite(entryPrice) ||
    !Number.isFinite(exitPrice) ||
    !Number.isFinite(stake) ||
    stake <= 0
  ) {
    return null;
  }

  const won =
    (direction === "UP" && exitPrice > entryPrice) ||
    (direction === "DOWN" && exitPrice < entryPrice);

  return {
    won: won,
    profitOrLoss: won ? stake : -stake
  };
}
console.log("PAPER ENGINE LOADED");
