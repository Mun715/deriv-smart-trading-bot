(function () {
  const runButton = document.getElementById("runButton");
  const exportButton = document.getElementById("exportButton");
  const status = document.getElementById("status");
  const results = document.getElementById("results");
  const resultIntro = document.getElementById("resultIntro");
  let retrievedTicks = [];

  function metric(label, value) {
    const box = document.createElement("div");
    box.className = "metric";
    const caption = document.createElement("span");
    caption.className = "muted";
    caption.textContent = label;
    const strong = document.createElement("strong");
    strong.textContent = value;
    box.append(caption, strong);
    return box;
  }

  function renderMetrics(targetId, summary) {
    const target = document.getElementById(targetId);
    target.replaceChildren(
      metric("Trades", String(summary.trades)),
      metric("Win rate", summary.winRatePct.toFixed(2) + "%"),
      metric("Net R", summary.netR.toFixed(4)),
      metric("Maximum drawdown", summary.maxDrawdownR.toFixed(4) + " R")
    );
  }

  function renderComparison(report) {
    const tbody = document.getElementById("comparisonRows");
    tbody.replaceChildren();
    const rows = [
      { name: "No-trade control", training: report.noTradeBaseline.training,
        outOfSample: report.noTradeBaseline.outOfSample },
      ...report.candidates
    ];
    rows.forEach(candidate => {
      const row = document.createElement("tr");
      [
        candidate.name,
        String(candidate.training.trades),
        candidate.training.netR.toFixed(4),
        String(candidate.outOfSample.trades),
        candidate.outOfSample.netR.toFixed(4),
        candidate.outOfSample.maxDrawdownR.toFixed(4) + " R"
      ].forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    document.getElementById("comparisonWarning").textContent =
      report.selectionWarning + " Candidates tested: " + report.candidateCount + ".";
  }

  function renderTrades(targetId, trades) {
    const tbody = document.getElementById(targetId);
    tbody.replaceChildren();
    trades.slice(-20).reverse().forEach(trade => {
      const row = document.createElement("tr");
      [
        trade.direction,
        trade.entryPrice.toString(),
        trade.exitPrice.toString(),
        trade.exitReason,
        trade.rMultiple.toFixed(4)
      ].forEach(value => {
        const cell = document.createElement("td");
        cell.textContent = value;
        row.appendChild(cell);
      });
      tbody.appendChild(row);
    });
    if (!trades.length) {
      const row = document.createElement("tr");
      const cell = document.createElement("td");
      cell.colSpan = 5;
      cell.textContent = "No qualifying trades in this sample.";
      row.appendChild(cell);
      tbody.appendChild(row);
    }
  }

  runButton.addEventListener("click", async () => {
    const symbol = document.getElementById("symbol").value;
    const maxTicks = Number(document.getElementById("tickCount").value);
    runButton.disabled = true;
    exportButton.disabled = true;
    results.hidden = true;
    resultIntro.hidden = false;
    resultIntro.textContent = "Retrieving public historical ticks. This may take a little while...";
    status.textContent = "Connecting to Deriv's public market-data service...";
    retrievedTicks = [];

    try {
      retrievedTicks = await DerivHistoricalTicks.fetchHistoricalTicks({
        symbol,
        maxTicks
      });
      if (retrievedTicks.length < 60) {
        throw new Error("Only " + retrievedTicks.length + " ticks were available. At least 60 are needed for a useful split.");
      }
      status.textContent = "Retrieved " + retrievedTicks.length +
        " ordered ticks for " + symbol + ". Running chronological replay...";
      const report = DerivBacktest.runWalkForward(retrievedTicks);
      const comparison = DerivBacktest.runStrategyComparison(retrievedTicks, [
        { name: "Current trend baseline" },
        { name: "Stricter efficiency (0.65)", strategy: { minEfficiency: 0.65 } }
      ]);
      renderComparison(comparison);
      renderMetrics("trainingMetrics", report.training.summary);
      renderMetrics("testMetrics", report.outOfSample.summary);
      renderTrades("trainingTradeRows", report.training.trades);
      renderTrades("testTradeRows", report.outOfSample.trades);
      document.getElementById("splitInfo").textContent =
        "Dataset: " + retrievedTicks.length + " actual ticks for " + symbol +
        ". UTC period: " + new Date(retrievedTicks[0].timestamp).toISOString() +
        " through " + new Date(retrievedTicks[retrievedTicks.length - 1].timestamp).toISOString() +
        ". Training: " + report.split.trainingObservations +
        " ticks. Out-of-sample: " + report.split.testingObservations +
        " ticks. The test period follows the training period chronologically. Save the CSV so this exact sample can be audited.";
      resultIntro.textContent = report.disclaimer;
      results.hidden = false;
      status.textContent = "Backtest completed for " + symbol +
        ". These are research metrics, not a trading recommendation.";
      exportButton.disabled = false;
    } catch (error) {
      status.textContent = "Backtest could not complete: " +
        (error && error.message ? error.message : "Unknown error.");
      resultIntro.textContent = "No results available.";
    } finally {
      runButton.disabled = false;
    }
  });

  exportButton.addEventListener("click", () => {
    try {
      const csv = DerivHistoricalTicks.ticksToCsv(retrievedTicks);
      const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "deriv-" +
        document.getElementById("symbol").value + "-ticks.csv";
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
      status.textContent = "CSV export requested.";
    } catch (error) {
      status.textContent = "CSV export failed: " + error.message;
    }
  });
})();
