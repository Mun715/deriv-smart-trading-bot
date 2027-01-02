(function () {
  const runButton = document.getElementById("runButton");
  const exportButton = document.getElementById("exportButton");
  const status = document.getElementById("status");
  const results = document.getElementById("results");
  const resultIntro = document.getElementById("resultIntro");
  const auditWarning = document.getElementById("auditWarning");
  let retrievedTicks = [];

  // These two windows were reported and saved by the user before overlap
  // detection was added. Keep them as seed history so this browser can
  // identify overlap with the already-tested R_10 samples.
  const knownWindows = [
    { symbol: "R_10", start: Date.parse("2027-01-02T12:39:50.000Z"), end: Date.parse("2027-01-02T15:26:28.000Z") },
    { symbol: "R_10", start: Date.parse("2027-01-02T12:48:58.000Z"), end: Date.parse("2027-01-02T15:35:36.000Z") },
    { symbol: "R_10", start: Date.parse("2027-01-02T13:07:34.000Z"), end: Date.parse("2027-01-02T15:54:12.000Z") }
  ];
  const HISTORY_KEY = "derivBacktestDatasetWindowsV1";

  function loadWindowHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]");
      return knownWindows.concat(Array.isArray(saved) ? saved : []);
    } catch (_) {
      return knownWindows.slice();
    }
  }

  function saveWindowHistory(history) {
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
      return true;
    } catch (_) {
      return false;
    }
  }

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
    auditWarning.hidden = true;
    auditWarning.textContent = "";
    resultIntro.textContent = "Retrieving public historical ticks. This may take a little while...";
    status.textContent = "Connecting to Deriv's public market-data service...";
    retrievedTicks = [];

    try {
      const startAfter = document.getElementById("startAfter").value.trim();
      retrievedTicks = await DerivHistoricalTicks.fetchHistoricalTicks({
        symbol,
        maxTicks,
        startAfter
      });
      if (retrievedTicks.length < 60) {
        throw new Error("Only " + retrievedTicks.length + " ticks were available. At least 60 are needed for a useful split.");
      }

      const window = {
        symbol,
        start: retrievedTicks[0].timestamp,
        end: retrievedTicks[retrievedTicks.length - 1].timestamp
      };
      if (startAfter && window.start <= Date.parse(startAfter)) {
        throw new Error("The returned data did not begin strictly after the requested UTC timestamp. This sample cannot be accepted.");
      }
      const history = loadWindowHistory();
      const overlaps = DerivDatasetAudit.findOverlaps(window, history);
      const updatedHistory = DerivDatasetAudit.addWindow(history, window);
      const historySaved = saveWindowHistory(updatedHistory);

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
        ". UTC period: " + new Date(window.start).toISOString() +
        " through " + new Date(window.end).toISOString() +
        ". Training: " + report.split.trainingObservations +
        " ticks. Out-of-sample: " + report.split.testingObservations +
        " ticks. The test period follows the training period chronologically. Save the CSV so this exact sample can be audited.";

      if (overlaps.length) {
        const matched = overlaps.map(item =>
          item.symbol + " (" + new Date(item.start).toISOString() +
          " through " + new Date(item.end).toISOString() + ")"
        ).join("; ");
        auditWarning.textContent =
          "OVERLAP DETECTED: this " + symbol + " sample overlaps " +
          overlaps.length + " previously recorded dataset window(s): " + matched +
          ". Results are shown for research only, but this run is NOT independent confirmation. Use a window whose first timestamp is later than every prior window's end.";
        auditWarning.hidden = false;
      } else {
        auditWarning.textContent =
          "No overlap found with dataset windows recorded in this browser and the two previously reported R_10 samples. This check only knows saved/reported windows; it cannot detect samples fetched in another browser or on another device.";
        auditWarning.hidden = false;
      }
      if (!historySaved) {
        auditWarning.textContent += " Warning: this browser could not save dataset history, so future overlap checks may not persist.";
      }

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
