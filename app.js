
const PUBLIC_WS = "wss://api.derivws.com/trading/v1/options/ws/public";
const BACKGROUND_SCANNER = "https://deriv-background-scanner.mchikomo715.workers.dev";
const AUTH_FUNCTION = "https://late-snow-3fee.mchikomo715.workers.dev";
let authSocket = null;
let marketSocket = null;
let stopped = true;
let prices = [];
let lastPrice = null;
let marketDataStale = false;
let lastMarketTickAt = 0;
let marketWatchdog = null;
let marketPingTimer = null;

function showStatus(message) {
  const authEl = document.getElementById("authStatus");
  const marketEl = document.getElementById("marketStatus");

  if (authEl) authEl.textContent = message;
  if (marketEl) marketEl.textContent = message;
  const indicatorEl = document.getElementById("scanIndicator");

if (indicatorEl) {
  indicatorEl.textContent = "● " + message;
}

  console.log(message);
}

function showSignal(signal) {
  const signalEl = document.getElementById("signal");
  if (signalEl) signalEl.textContent = signal;

  const trendEl = document.getElementById("trend");
  if (trendEl) {
    if (signal === "UP") trendEl.textContent = "Rising";
    else if (signal === "DOWN") trendEl.textContent = "Falling";
    else trendEl.textContent = "Waiting";
  }
}

// Connect to the demo account using the secure backend
async function connectDeriv() {
  showStatus("Requesting secure Deriv demo connection...");

  try {
    const response = await fetch(AUTH_FUNCTION, {
      method: "POST"
    });

    let result;

    try {
      result = await response.json();
    } catch {
      showStatus("Backend returned an unreadable response.");
      return;
    }

    const socketUrl = result.url || (result.data && result.data.url);

    if (!response.ok || !socketUrl) {
      showStatus("Connection failed: " + (result.error || "No connection URL received"));
      return;
    }
if (result.account_type !== "demo") {
  showStatus("STOP: Demo account not confirmed.");
  return;
}
    
if (!socketUrl.startsWith("wss://api.derivws.com/trading/v1/options/ws/demo?otp=")) {
  showStatus("STOP: Demo connection URL not verified.");
  return;
}
    
    showStatus("Demo account found. Connecting...");

    if (authSocket) {
      authSocket.onclose = null;
      authSocket.close();
    }

    authSocket = new WebSocket(socketUrl);

    authSocket.onopen = () => {
      showStatus("Demo WebSocket opened. Checking balance...");

      authSocket.send(JSON.stringify({
        balance: 1,
        subscribe: 1
      }));
    };

    authSocket.onmessage = event => {
      try {
        const data = JSON.parse(event.data);

        if (data.error) {
          showStatus("Deriv error: " + data.error.message);
          return;
        }

        if (data.msg_type === "balance" && data.balance) {
          showStatus(
            "Demo account connected. Balance: " +
            data.balance.balance + " " +
            data.balance.currency
          );
        }
      } catch (error) {
        console.log("Could not read Deriv message.");
      }
    };

    authSocket.onerror = () => {
      showStatus("Demo WebSocket error. Please try connecting again.");
    };

    authSocket.onclose = () => {
      console.log("Demo connection closed.");
    };

  } catch (error) {
    console.error(error);
    showStatus("Connection failed. Check internet or backend.");
  }
}
function startMarketWatchdog() {
  if (marketWatchdog) return;

  if (lastMarketTickAt === 0) {
    lastMarketTickAt = Date.now();
  }

  marketWatchdog = setInterval(() => {
    if (stopped) {
      clearInterval(marketWatchdog);
      marketWatchdog = null;
      return;
    }

    const stale = window.isMarketDataStale(
  lastMarketTickAt,
  Date.now()
);

    if (stale && !marketDataStale) {
      marketDataStale = true;
      paperTrading = false;

      const alert = document.getElementById("stalePriceAlert");
      if (alert) alert.hidden = false;

      const risk = document.getElementById("riskStatus");
      if (risk) {
        risk.textContent =
          "Paper trading stopped: market prices are stale.";
      }

      showStatus("WARNING: No fresh market prices for 60 seconds.");
    }
  }, 1000);
}
// Start public market price scanner
function startScan() {
  stopped = false;
  startMarketWatchdog();
  if (reconnectTimer) {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
}
  prices = [];
  pendingSignal = "WAIT";
confirmationCount = 0;
  lastPrice = null;

  const priceEl = document.getElementById("price");
  if (priceEl) priceEl.textContent = "_";

  showSignal("SCANNING");
  showStatus("Connecting to public market scanner...");

  if (marketSocket) {
    marketSocket.onclose = null;
    marketSocket.close();
  }

  marketSocket = new WebSocket(PUBLIC_WS);
  const diagnostics = document.getElementById("connectionDiagnostics");

if (diagnostics) {
  diagnostics.textContent =
    "WebSocket created. Waiting for connection...";
}

console.log("WebSocket created:", PUBLIC_WS);

  
marketSocket.onopen = () => {
  const diagnostics = document.getElementById("connectionDiagnostics");

if (diagnostics) {
  diagnostics.textContent =
    "SUCCESS: WebSocket connection opened.";
}
  if (marketPingTimer) {
    clearInterval(marketPingTimer);
  }

  marketPingTimer = setInterval(() => {
    if (
      marketSocket &&
      marketSocket.readyState === WebSocket.OPEN
    ) {
      marketSocket.send(JSON.stringify({ ping: 1 }));
    }
  }, 30000);

  showStatus("Scanner connected. Requesting market symbols...");

  marketSocket.send(JSON.stringify({
    active_symbols: "brief",
    req_id: 1
  }));
};


  marketSocket.onmessage = event => {
    let data;

    try {
      data = JSON.parse(event.data);
    } catch {
      return;
    }

    if (data.error) {
      showStatus("Scanner error: " + data.error.message);
      return;
    }

    if (data.msg_type === "active_symbols") {
      const selectedSymbol = document.getElementById("symbol").value;
      fetch(BACKGROUND_SCANNER + "/start", {
  method: "POST",
  headers: {
    "Content-Type": "application/json"
  },
  body: JSON.stringify({
    symbol: selectedSymbol
  })
})
.then(response => {
  if (!response.ok) {
    throw new Error("Background scanner returned " + response.status);
  }
  return response.json();
})
.then(result => {
  console.log("Background scanner:", result);
})
.catch(error => {
  console.error("Background scanner error:", error);
});
showStatus("Symbols received. Starting " + selectedSymbol + " scan...");

      marketSocket.send(JSON.stringify({
        ticks: selectedSymbol,
        subscribe: 1,
        req_id: 2
      }));
    }

    if (data.msg_type === "tick" && data.tick) {
      lastPrice = Number(data.tick.quote);

if (!Number.isFinite(lastPrice) || lastPrice <= 0) return;

lastMarketTickAt = Date.now();
if (marketDataStale) {
  marketDataStale = false;
  showStatus("Fresh market prices restored. Paper trading remains disabled until manually restarted.");
}

const staleAlert = document.getElementById("stalePriceAlert");
if (staleAlert) staleAlert.hidden = true;

prices.push(lastPrice);
      updatePaperTrade(lastPrice);

      if (prices.length > 20) {
        prices.shift();
      }

      const priceEl = document.getElementById("price");
      if (priceEl) {
        priceEl.textContent = lastPrice.toFixed(2);
      }

      analyze();
    }
  };

  marketSocket.onerror = (event) => {
  console.error("Market WebSocket error:", event);

  const diagnostics = document.getElementById("connectionDiagnostics");

  if (diagnostics) {
    diagnostics.textContent =
  "WebSocket error. Ready state: " +
  marketSocket.readyState +
  ". Waiting for close details...";
  }

  showStatus("Scanner WebSocket error. Waiting for disconnect details...");
};

  
marketSocket.onclose = (event) => {
  console.log("WebSocket close code:", event.code);
console.log("WebSocket close reason:", event.reason);
console.log("Was connection clean:", event.wasClean);
  const diagnostics = document.getElementById("connectionDiagnostics");

if (diagnostics) {
  diagnostics.textContent =
    "Close code: " + event.code +
    " | Reason: " + (event.reason || "Not provided") +
    " | Clean: " + event.wasClean;
}
  if (marketPingTimer) {
    clearInterval(marketPingTimer);
    marketPingTimer = null;
  }

  if (!stopped) {
    showStatus("Scanner disconnected. Reconnecting in 5 seconds...");

    reconnectTimer = setTimeout(() => {
      if (!stopped) {
        startScan();
      }
    }, 5000);
  }
};

}
let pendingSignal = "WAIT";
let lastProcessedSignal = "WAIT";
let confirmationCount = 0;
let reconnectTimer = null;
let marketPingTimer = null;


function analyze() {
  const confirmationEl = document.getElementById("confirmation");
  const confirmationStatusEl =
    document.getElementById("confirmationStatus");
  const marketStatusEl =
    document.getElementById("marketStatusFilter");
  const strengthEl = document.getElementById("strength");

  if (prices.length < 20) {
    pendingSignal = "WAIT";
    lastProcessedSignal = "WAIT";
    confirmationCount = 0;

    if (confirmationEl) confirmationEl.textContent = "0/4";
    if (confirmationStatusEl) {
      confirmationStatusEl.textContent = "Gathering 20 price observations";
    }

    showSignal("SCANNING");

    if (strengthEl) strengthEl.textContent = "Gathering data";
    return;
  }

  const recent = prices.slice(-20);

  let ups = 0;
  let downs = 0;
  let totalMovement = 0;

  for (let i = 1; i < recent.length; i++) {
    const change = recent[i] - recent[i - 1];

    if (change > 0) ups++;
    if (change < 0) downs++;

    totalMovement += Math.abs(change);
  }

  const netMovement = recent[19] - recent[0];

  const firstHalfAverage =
    recent.slice(0, 10).reduce((a, b) => a + b, 0) / 10;

  const secondHalfAverage =
    recent.slice(10, 20).reduce((a, b) => a + b, 0) / 10;

  const trendDirection =
    secondHalfAverage > firstHalfAverage ? "UP" :
    secondHalfAverage < firstHalfAverage ? "DOWN" :
    "SIDEWAYS";

  const strength =
    totalMovement === 0
      ? 0
      : Math.abs(netMovement) / totalMovement;

  const sidewaysMarket = strength < 0.35;

  const marketStatus =
    sidewaysMarket ? "SIDEWAYS" : "MOVING";

  if (marketStatusEl) {
    marketStatusEl.textContent = marketStatus;
  }

  let signal = "WAIT";
  let strengthText = "Weak";

  if (strength >= 0.80) {
    strengthText = "Strong";
  } else if (strength >= 0.65) {
    strengthText = "Moderate";
  }

  // Check the latest five price movements.
  const latestFive = recent.slice(-6);
  let recentUps = 0;
  let recentDowns = 0;

  for (let i = 1; i < latestFive.length; i++) {
    if (latestFive[i] > latestFive[i - 1]) recentUps++;
    if (latestFive[i] < latestFive[i - 1]) recentDowns++;
  }

  const upConditions =
    !sidewaysMarket &&
    trendDirection === "UP" &&
    ups >= 15 &&
    netMovement > 0 &&
    strength >= 0.65 &&
    recentUps >= 4;

  const downConditions =
    !sidewaysMarket &&
    trendDirection === "DOWN" &&
    downs >= 15 &&
    netMovement < 0 &&
    strength >= 0.65 &&
    recentDowns >= 4;

  if (upConditions) {
    signal = "UP";
  } else if (downConditions) {
    signal = "DOWN";
  }

  // Require four consecutive new market observations.
  if (signal === pendingSignal && signal !== "WAIT") {
    confirmationCount = Math.min(confirmationCount + 1, 4);
  } else {
    pendingSignal = signal;
    confirmationCount = signal === "WAIT" ? 0 : 1;
  }

  if (signal === "WAIT") {
    lastProcessedSignal = "WAIT";
  }

  if (signal !== "WAIT" && confirmationCount < 4) {
    signal = "WAIT";
  }

  if (confirmationEl) {
    confirmationEl.textContent = confirmationCount + "/4";
  }

  if (confirmationStatusEl) {
    confirmationStatusEl.textContent =
      confirmationCount >= 4
        ? "SIGNAL CONFIRMED"
        : "Waiting for confirmation";
  }

  showSignal(signal);

  if (
    (signal === "UP" || signal === "DOWN") &&
    confirmationCount >= 4 &&
    signal !== lastProcessedSignal
  ) {
    lastProcessedSignal = signal;
    openPaperTrade(signal, lastPrice);
  }

  if (strengthEl) {
    strengthEl.textContent = strengthText;
  }

  recordSignalHistory(signal, strengthText);
}


function recordSignalHistory(signal, strengthText) {
  const historyEl = document.getElementById("signalHistory");

  if (!historyEl) return;

  const entry = signal + " — " + strengthText;

  if (
    historyEl.firstElementChild &&
    historyEl.firstElementChild.textContent === entry
  ) {
    return;
  }

  if (
    historyEl.children.length === 1 &&
    historyEl.firstElementChild.textContent === "No signals recorded yet"
  ) {
    historyEl.innerHTML = "";
  }

  const item = document.createElement("li");
  item.textContent = entry;

  historyEl.prepend(item);

  while (historyEl.children.length > 10) {
    historyEl.removeChild(historyEl.lastElementChild);
  }
}

// Stop scanner only; no trades are placed
function stopBot() {
  stopped = true;
  fetch(BACKGROUND_SCANNER + "/stop", {
  method: "POST"
})
.then(async response => {
  if (!response.ok) {
    throw new Error("Background scanner stop failed");
  }
  console.log("Background scanner stopped.");
  console.log("Background scanner stop response:", await response.json());
showStatus("Background scanner stop request succeeded.");
})
.catch(error => {
  console.error("Background scanner stop error:", error);
});
  if (reconnectTimer) {
  clearTimeout(reconnectTimer);
  reconnectTimer = null;
}
  if (marketWatchdog) {
  clearInterval(marketWatchdog);
  marketWatchdog = null;
}
  if (marketPingTimer) {
  clearInterval(marketPingTimer);
  marketPingTimer = null;
}

lastMarketTickAt = 0;
marketDataStale = false;

const staleAlert = document.getElementById("stalePriceAlert");
if (staleAlert) staleAlert.hidden = true;
  paperTrading = false;
savePaperState();

  if (marketSocket) {
    marketSocket.onclose = null;
    marketSocket.close();
    marketSocket = null;
  }

  showSignal("STOPPED");
  showStatus("Scanner stopped. Demo connection remains separate.");
}
// Paper trading engine state
let paperTrading = false;
let paperBalance = 0;
let paperStartingBalance = 0;
let paperDailyLoss = 0;
let paperConsecutiveLosses = 0;
let paperTradesToday = 0;
let paperOpenTrade = null;
let paperTicksHeld = 0;
let paperEmergencyStop = false;
let protectionSettings = null;

let paperSafety = null;

function initializePaperSafety() {
  let safetyStorage = null;
  try { safetyStorage = window.localStorage; } catch (_) {}
  try {
    paperSafety = window.createPaperSafety({
      storage: safetyStorage,
      eventTarget: window,
      channelFactory: name =>
        typeof BroadcastChannel === "function" ? new BroadcastChannel(name) : null,
      onStop: reason => {
        paperTrading = false;
        paperEmergencyStop = true;
        stopped = true;
        if (reconnectTimer) {
          clearTimeout(reconnectTimer);
          reconnectTimer = null;
        }
        if (marketSocket) {
          marketSocket.onclose = null;
          try { marketSocket.close(); } catch (_) {}
          marketSocket = null;
        }
        const status = document.getElementById("riskStatus");
        if (status) status.textContent = reason + " Paper trading is disabled.";
        try {
          fetch(BACKGROUND_SCANNER + "/stop", { method: "POST" }).catch(() => {});
        } catch (_) {}
      }
    });
    if (paperSafety.isStopped()) {
      paperEmergencyStop = true;
      paperTrading = false;
    }
  } catch (_) {
    paperSafety = null;
    paperEmergencyStop = true;
    paperTrading = false;
  }
}

function savePaperState() {
  const state = {
    balance: paperBalance,
    startingBalance: paperStartingBalance,
    dailyLoss: paperDailyLoss,
    consecutiveLosses: paperConsecutiveLosses,
    tradesToday: paperTradesToday,
    openTrade: paperOpenTrade,
    ticksHeld: paperTicksHeld,
    tradeHistory: Array.from(
      document.querySelectorAll("#paperTradeHistory li")
    ).map(item => item.textContent),
    date: new Date().toLocaleDateString()
  };

  if (!paperSafety || paperSafety.isStopped()) {
    paperTrading = false;
    paperEmergencyStop = true;
    return false;
  }
  const saved = paperSafety.saveState(serializePaperState(state));
  if (!saved) {
    paperTrading = false;
    paperEmergencyStop = true;
    return false;
  }
  return true;
}


function loadPaperState() {
  try {
    if (!paperSafety) {
      paperEmergencyStop = true;
      paperTrading = false;
      return;
    }
    const saved = paperSafety.readState();
    if (paperSafety.isStopped()) {
      paperEmergencyStop = true;
      paperTrading = false;
      return;
    }

    if (!saved) return;

    const state = JSON.parse(saved);

    const restored = preparePaperStateRestore(
      state,
      new Date().toLocaleDateString()
    );

    if (!restored) return;

    paperBalance = restored.balance;
    paperStartingBalance = restored.startingBalance;
    paperDailyLoss = restored.dailyLoss;
    paperConsecutiveLosses = restored.consecutiveLosses;
    paperTradesToday = restored.tradesToday;

    // Restore an unfinished paper trade safely.
    paperOpenTrade = restored.openTrade || null;
    paperTicksHeld = restored.ticksHeld || 0;
    const recoveryStatus = document.getElementById("paperRecoveryStatus");

if (recoveryStatus) {
  recoveryStatus.textContent = paperOpenTrade
    ? "Unfinished paper trade saved. Waiting for safety validation before resuming."
    : "No unfinished paper trade saved.";
}

    const historyEl = document.getElementById("paperTradeHistory");

    restorePaperTradeHistory(restored.tradeHistory, historyEl);

    if (state.date !== restored.date) {
      savePaperState();
    }

    // Never automatically restart paper trading after a refresh.
    paperTrading = false;

    document.getElementById("pnl").textContent =
      "Paper P/L: $" +
      (paperBalance - paperStartingBalance).toFixed(2);

  } catch (error) {
    console.error("Could not restore paper trading state.");
  }
}

function emergencyStopPaperTrading() {
  paperTrading = false;
  
  
  paperEmergencyStop = true;
  if (paperSafety) paperSafety.latchEmergencyStop("Emergency stop activated.");

  const riskStatus = document.getElementById("riskStatus");
  if (riskStatus) {
    riskStatus.textContent = "EMERGENCY STOP: Paper trading disabled.";
  }

  stopBot();
}
function checkPaperTradeSafety(stake, afterTrade = false) {
  return calculatePaperSafety(stake, afterTrade, {
    paperEmergencyStop: paperEmergencyStop || !paperSafety || paperSafety.isStopped(),
    protectionSettings,
    paperBalance,
    paperStartingBalance,
    paperDailyLoss,
    dailyLimit: Number(document.getElementById("dailyLimit")?.value),
    paperConsecutiveLosses,
    paperTradesToday
  });
}
window.checkPaperTradeSafety = checkPaperTradeSafety;
function openPaperTrade(signal, price) {
  if (!paperTrading || paperOpenTrade) return;
  if (marketDataStale) return;

  if (signal !== "UP" && signal !== "DOWN") return;
  if (!Number.isFinite(price) || price <= 0) return;

  const stake = Number(document.getElementById("stake").value);
  const safetyError = checkPaperTradeSafety(stake);

  if (safetyError) {
    paperTrading = false;
    document.getElementById("riskStatus").textContent =
      "Paper trading stopped: " + safetyError;
    return;
  }

  paperOpenTrade = {
    direction: signal,
    entryPrice: price,
    stake: stake
  };

  paperTicksHeld = 0;
  paperTradesToday++;

  if (!savePaperState()) return;

  document.getElementById("riskStatus").textContent =
    "Simulated " + signal + " trade opened.";
}

function updatePaperTrade(price) {
  if (!paperTrading || !paperOpenTrade) return;
  if (!Number.isFinite(price) || price <= 0) return;

  const direction = paperOpenTrade.direction;
  const entryPrice = paperOpenTrade.entryPrice;
  const stake = paperOpenTrade.stake;

  const result = processPaperTradeTick({
    balance: paperBalance,
    dailyLoss: paperDailyLoss,
    consecutiveLosses: paperConsecutiveLosses,
    tradesToday: paperTradesToday,
    ticksHeld: paperTicksHeld,
    openTrade: paperOpenTrade
  }, price);

  if (!result) {
  paperTrading = false;
  document.getElementById("riskStatus").textContent =
    "Paper trading stopped: invalid trade state.";
  return;
}

  paperTicksHeld = result.state.ticksHeld;

  if (!result.completed) {
    if (!savePaperState()) return;
    return;
}

  const outcome = result.outcome;
  const profitOrLoss = outcome.profitOrLoss;

  paperBalance = result.state.balance;
  paperDailyLoss = result.state.dailyLoss;
  paperConsecutiveLosses = result.state.consecutiveLosses;
  paperOpenTrade = null;
  paperTicksHeld = 0;

  const historyEl = document.getElementById("paperTradeHistory");

  if (historyEl) {
    if (
      historyEl.firstElementChild &&
      historyEl.firstElementChild.textContent ===
      "No completed paper trades yet"
    ) {
      historyEl.innerHTML = "";
    }

    const item = document.createElement("li");

    item.textContent =
      outcome.status +
      " | " + direction +
      " | Entry: " + entryPrice.toFixed(5) +
      " | Exit: " + price.toFixed(5) +
      " | Stake: $" + stake.toFixed(2) +
      " | P/L: " +
      (profitOrLoss >= 0 ? "+" : "") +
      "$" + profitOrLoss.toFixed(2) +
      " | Balance: $" + paperBalance.toFixed(2);

    historyEl.prepend(item);

    while (historyEl.children.length > 50) {
      historyEl.removeChild(historyEl.lastElementChild);
    }
  }

  document.getElementById("pnl").textContent =
    "Paper P/L: $" +
    (paperBalance - paperStartingBalance).toFixed(2);

  if (!savePaperState()) return;

  const safetyError = checkPaperTradeSafety(stake, true);

  if (safetyError) {
    paperTrading = false;
    document.getElementById("riskStatus").textContent =
      "Paper trading stopped: " + safetyError;
  } else {
    document.getElementById("riskStatus").textContent =
      "Paper trade " + outcome.status + ".";
  }
}

function startPaperTrading() {
  const riskStatus = document.getElementById("riskStatus");
  if (!paperSafety || paperSafety.isStopped()) {
    paperEmergencyStop = true;
    paperTrading = false;
    riskStatus.textContent = "STOPPED: Local emergency stop is ON or safety storage is unavailable.";
    return;
  }
  if (marketDataStale) {
    riskStatus.textContent =
      "STOPPED: Waiting for fresh market prices.";
    return;
  }

  const startupProtectionError =
    validatePaperStartupProtection(
      paperEmergencyStop || paperSafety.isStopped(),
      protectionSettings
    );

  if (startupProtectionError) {
    riskStatus.textContent = "STOPPED: " + startupProtectionError;
    return;
  }

  if (paperStartingBalance > 0 || paperOpenTrade) {
    riskStatus.textContent =
      paperOpenTrade
        ? "An unfinished paper trade is saved. It must be reviewed before starting a new session."
        : "A paper session has already started. Do not restart it.";
    return;
  }

  const balance = Number(document.getElementById("balance").value);

  if (!Number.isFinite(balance) || balance <= 0) {
    riskStatus.textContent = "Enter a valid starting balance.";
    return;
  }

  paperBalance = balance;
  paperStartingBalance = balance;
  paperDailyLoss = 0;
  paperConsecutiveLosses = 0;
  paperTradesToday = 0;
  paperOpenTrade = null;
  paperTicksHeld = 0;
  paperTrading = true;

  if (!savePaperState()) {
    riskStatus.textContent = "STOPPED: Paper state could not be saved. Emergency stop is active.";
    return;
  }

  document.getElementById("pnl").textContent = "Paper P/L: $0.00";
  riskStatus.textContent = "Paper trading enabled. Simulation only.";
}
function resumeSavedPaperTrade() {
  const riskStatus = document.getElementById("riskStatus");
  if (!paperSafety || paperSafety.isStopped()) {
    paperEmergencyStop = true;
    paperTrading = false;
    riskStatus.textContent = "RESUME BLOCKED: Local emergency stop is ON or safety storage is unavailable.";
    return;
  }
  if (marketDataStale) {
    riskStatus.textContent =
      "RESUME BLOCKED: Waiting for fresh market prices.";
    return;
  }
  const recoveryStatus = document.getElementById("paperRecoveryStatus");

  if (!protectionSettings) {
    riskStatus.textContent = "STOPPED: Protection settings not loaded.";

    if (recoveryStatus) {
      recoveryStatus.textContent =
        "Resume blocked: protection settings are not loaded.";
    }
    return;
  }

  const result = canResumePaperTrading({
    paperEmergencyStop: paperEmergencyStop || paperSafety.isStopped(),
    protectionSettings,
    paperBalance,
    openTrade: paperOpenTrade,
    ticksHeld: paperTicksHeld
  });

  if (result !== null) {
    riskStatus.textContent = "RESUME BLOCKED: " + result;

    if (recoveryStatus) {
      recoveryStatus.textContent = "Resume blocked: " + result;
    }
    return;
  }

  paperTrading = true;
  riskStatus.textContent =
    "Unfinished paper trade resumed. Simulation only.";

  if (recoveryStatus) {
    recoveryStatus.textContent =
      "Unfinished paper trade resumed. Simulation only.";
  }

  if (!savePaperState()) {
    paperTrading = false;
    riskStatus.textContent = "RESUME BLOCKED: Paper state could not be saved.";
    return;
  }
  startScan();
}

async function loadProtectionSettings() {
  const statusEl = document.getElementById("protectionStatus");

  if (!statusEl) return;

  try {
    const response = await fetch(
      AUTH_FUNCTION + "?action=protection",
      { method: "POST" }
    );

    const result = await response.json();

    if (!response.ok || !result.success) {
      throw new Error("Could not load protection settings.");
    }

    const p = result.protection;

    if (!p || typeof p !== "object") {
      throw new Error("Invalid protection settings.");
    }

    protectionSettings = p;

    // Keep the live emergency stop separate.
    const liveEmergencyStop = Number(p.emergency_stop) === 1;

    // Read the paper-specific emergency stop.
    paperEmergencyStop = Number(p.paper_emergency_stop) === 1 || paperSafety.isStopped();

    if (
      ![0, 1].includes(Number(p.emergency_stop)) ||
      ![0, 1].includes(Number(p.paper_emergency_stop)) ||
      ![0, 1].includes(Number(p.paper_trading_enabled))
    ) {
      throw new Error("Invalid emergency stop or paper permission settings.");
    }

    const emergencyDisplay =
      document.getElementById("emergencyStopDisplay");

    if (emergencyDisplay) {
      emergencyDisplay.innerHTML =
        "Live emergency stop: <b>" +
        (liveEmergencyStop ? "ON" : "OFF") +
        "</b><br>" +
        "Paper emergency stop: <b>" +
        (paperEmergencyStop ? "ON" : "OFF") +
        "</b>";
    }

    if (
      paperEmergencyStop ||
      Number(p.paper_trading_enabled) !== 1
    ) {
      paperTrading = false;
    }

    statusEl.innerHTML =
      "Risk per trade: " + p.max_risk_pct + "%<br>" +
      "Daily loss limit: " + p.max_daily_loss_pct + "%<br>" +
      "Consecutive loss limit: " + p.max_consecutive_losses + "<br>" +
      "Daily trade limit: " + p.max_trades_per_day + "<br>" +
      "Live emergency stop: " + (liveEmergencyStop ? "ON" : "OFF") + "<br>" +
      "Paper emergency stop: " + (paperEmergencyStop ? "ON" : "OFF") + "<br>" +
      "Paper permission: " +
      (Number(p.paper_trading_enabled) === 1 ? "AUTHORISED" : "DISABLED");

  } catch (error) {
    protectionSettings = null;
    paperEmergencyStop = true;
    paperTrading = false;

    statusEl.textContent = "Protection error: " + error.message;

    console.error("Protection loading failed:", error);
  }
}
async function testCapitalProtection() {
  const statusEl = document.getElementById("protectionStatus");
  const riskStatus = document.getElementById("riskStatus");

  if (!statusEl) return;

  try {
    const response = await fetch(
      AUTH_FUNCTION + "?action=test-safety",
      { method: "POST" }
    );

    const result = await response.json();
    const checks = result.checks;

    if (!response.ok || result.success !== true || !checks) {
      paperTrading = false;
      statusEl.textContent += " | Safety tests not verified.";

      if (riskStatus) {
        riskStatus.textContent =
          "Paper trading stopped: safety tests not verified.";
      }
      return;
    }

    const passed = [
      checks.emergencyStop?.reasons?.includes("Emergency stop is ON."),
      checks.dailyLoss?.reasons?.includes("Daily loss limit reached."),
      checks.consecutiveLosses?.reasons?.includes("Consecutive loss limit reached."),
      checks.dailyTrades?.reasons?.includes("Daily trade limit reached."),
      checks.excessiveRisk?.reasons?.includes("Proposed trade risk exceeds the permitted limit.")
    ];

    statusEl.textContent +=
      " | Emergency stop: " + (passed[0] ? "PASSED" : "FAILED") +
      " | Daily loss: " + (passed[1] ? "PASSED" : "FAILED") +
      " | Consecutive losses: " + (passed[2] ? "PASSED" : "FAILED") +
      " | Daily trades: " + (passed[3] ? "PASSED" : "FAILED") +
      " | Risk limit: " + (passed[4] ? "PASSED" : "FAILED");

    if (!passed.every(Boolean)) {
      paperTrading = false;

      if (riskStatus) {
        riskStatus.textContent =
          "Paper trading stopped: one or more safety tests failed.";
      }
    }

  } catch (error) {
    paperTrading = false;
    statusEl.textContent += " | Safety tests could not run.";

    if (riskStatus) {
      riskStatus.textContent =
        "Paper trading stopped: safety tests could not run.";
    }
  }
}


// Attach button actions after page loads
document.addEventListener("DOMContentLoaded", () => {
  const connectButton = document.getElementById("login");
  const scanButton = document.getElementById("scan");
  const stopButton = document.getElementById("stop");
  const emergencyButton = document.getElementById("halt");
  const paperButton = document.getElementById("paper");
  const resumeButton = document.getElementById("resumePaper");
  const symbolSelect = document.getElementById("symbol");
const selectedMarket = document.getElementById("selectedMarket");

if (symbolSelect && selectedMarket) {
  const updateMarketLabel = () => {
    selectedMarket.textContent =
      "Selected market: " +
      symbolSelect.options[symbolSelect.selectedIndex].text;
  };

  symbolSelect.addEventListener("change", updateMarketLabel);
  updateMarketLabel();
}

  if (connectButton) {
    connectButton.addEventListener("click", connectDeriv);
  }

  if (scanButton) {
    scanButton.addEventListener("click", startScan);
  }

  if (stopButton) {
    stopButton.addEventListener("click", stopBot);
  }

  if (emergencyButton) {
    emergencyButton.addEventListener("click", emergencyStopPaperTrading);
  }
  
  if (paperButton) {
    paperButton.addEventListener("click", startPaperTrading);
  }

  if (resumeButton) {
  resumeButton.addEventListener("click", resumeSavedPaperTrade);
}

  initializePaperSafety();
  loadPaperState();

  loadProtectionSettings().then(testCapitalProtection);
});

