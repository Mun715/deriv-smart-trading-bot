
"use strict";

// Deriv Smart Trading Bot
// Public market scanner + paper simulator only.
// No real orders are sent by this prototype.

const $ = (id) => document.getElementById(id);

let socket = null;
let scanning = false;
let paperEnabled = false;
let emergencyStopped = false;

let prices = [];
let latestPrice = null;
let previousSignal = "WAIT";
let paperBalance = 10;
let paperPnL = 0;
let dailyLoss = 0;
let consecutiveLosses = 0;
let paperTradeOpen = false;
let tradeEntryPrice = null;
let tradeDirection = null;

function log(message) {
  const li = document.createElement("li");
  li.textContent = new Date().toLocaleTimeString() + " — " + message;
  $("log").prepend(li);
}

function status(message) {
  $("marketStatus").textContent = message;
}

function stopScanner() {
  scanning = false;
  if (socket) {
    try {
      socket.send(JSON.stringify({ forget_all: "ticks" }));
      socket.close();
    } catch (e) {}
    socket = null;
  }
  status("Scanner stopped");
}

function startScanner() {
  stopScanner();

  const appId = $("appId").value.trim();
  const symbol = $("symbol").value;

  if (!appId) {
    status("Please enter your Deriv App ID");
    return;
  }

  scanning = true;
  prices = [];
  latestPrice = null;
  previousSignal = "WAIT";

  status("Connecting to Deriv market data...");

  socket = new WebSocket(
    "wss://ws.derivws.com/websockets/v3?app_id=" +
    encodeURIComponent(appId)
  );

  socket.onopen = () => {
    if (!scanning) return;
    status("Connected. Subscribing to prices...");
    socket.send(JSON.stringify({
      ticks: symbol,
      subscribe: 1
    }));
  };

  socket.onmessage = (event) => {
    let data;

    try {
      data = JSON.parse(event.data);
    } catch (e) {
      return;
    }

    if (data.error) {
      status("Deriv error: " + data.error.message);
      log("API error: " + data.error.message);
      stopScanner();
      return;
    }

    if (!data.tick) return;

    latestPrice = Number(data.tick.quote);
    prices.push(latestPrice);

    if (prices.length > 30) {
      prices.shift();
    }

    $("price").textContent = latestPrice.toFixed(4);

    updateSignal();
    managePaperTrade();

    status("Scanning " + symbol + " — live prices received");
  };

  socket.onerror = () => {
    status("Connection error. Scanner stopped.");
    log("Connection error");
  };

  socket.onclose = () => {
    if (scanning) {
      scanning = false;
      status("Connection closed. Start scan again.");
      log("Market data disconnected");
    }
  };
}

function updateSignal() {
  if (prices.length < 12) {
    $("trend").textContent = "Collecting data";
    $("signal").textContent = "WAIT";
    return;
  }

  const recent = prices.slice(-6);
  const earlier = prices.slice(-12, -6);

  const recentAvg =
    recent.reduce((a, b) => a + b, 0) / recent.length;

  const earlierAvg =
    earlier.reduce((a, b) => a + b, 0) / earlier.length;

  let signal = "WAIT";
  let trend = "SIDEWAYS";

  if (recentAvg > earlierAvg) {
    trend = "UP";
    signal = "UP";
  } else if (recentAvg < earlierAvg) {
    trend = "DOWN";
    signal = "DOWN";
  }

  $("trend").textContent = trend;
  $("signal").textContent = signal;

  if (signal !== previousSignal && signal !== "WAIT") {
    log("Scanner signal: " + signal);
    previousSignal = signal;
  }
}

function enablePaperTrading() {
  const startingBalance = Number($("balance").value);
  const stake = Number($("stake").value);
  const dailyLimit = Number($("dailyLimit").value);
  const lossLimit = Number($("lossesLimit").value);

  if (
    startingBalance <= 0 ||
    stake <= 0 ||
    dailyLimit <= 0 ||
    lossLimit < 1
  ) {
    $("riskStatus").textContent = "Check your risk settings.";
    return;
  }

  paperBalance = startingBalance;
  paperPnL = 0;
  dailyLoss = 0;
  consecutiveLosses = 0;
  paperEnabled = true;
  emergencyStopped = false;

  $("pnl").textContent = "Paper P/L: $0.00";
  $("riskStatus").textContent =
    "Paper simulator enabled. No real trades.";

  log("Paper simulator enabled");
}

function managePaperTrade() {
  if (!paperEnabled || emergencyStopped || latestPrice === null) {
    return;
  }

  const dailyLimit = Number($("dailyLimit").value);
  const stake = Number($("stake").value);
  const lossLimit = Number($("lossesLimit").value);

  if (dailyLoss >= dailyLimit) {
    paperEnabled = false;
    $("riskStatus").textContent = "Daily paper loss limit reached. STOP.";
    log("Daily loss limit reached");
    return;
  }

  if (consecutiveLosses >= lossLimit) {
    paperEnabled = false;
    $("riskStatus").textContent = "Loss streak limit reached. STOP.";
    log("Consecutive loss limit reached");
    return;
  }

  if (paperTradeOpen) {
    const movement = latestPrice - tradeEntryPrice;

    if (
      (tradeDirection === "UP" && movement > 0) ||
      (tradeDirection === "DOWN" && movement < 0)
    ) {
      paperPnL += stake;
      paperBalance += stake;
      consecutiveLosses = 0;
      log("Paper result: simulated win +$" + stake.toFixed(2));
    } else if (movement !== 0) {
      paperPnL -= stake;
      paperBalance -= stake;
      dailyLoss += stake;
      consecutiveLosses++;
      log("Paper result: simulated loss -$" + stake.toFixed(2));
    } else {
      return;
    }

    paperTradeOpen = false;
    tradeEntryPrice = null;
    tradeDirection = null;

    $("pnl").textContent = "Paper P/L: $" + paperPnL.toFixed(2);
    $("riskStatus").textContent =
      "Paper balance: $" + paperBalance.toFixed(2);

    if (paperBalance <= 0 || dailyLoss >= dailyLimit) {
      paperEnabled = false;
      $("riskStatus").textContent = "Paper stop triggered.";
      log("Paper simulator stopped by loss limit");
    }

    return;
  }

  const signal = $("signal").textContent;

  if (signal === "UP" || signal === "DOWN") {
    paperTradeOpen = true;
    tradeEntryPrice = latestPrice;
    tradeDirection = signal;
    log("Paper trade started: " + signal);
  }
}

$("scan").addEventListener("click", startScanner);
$("stop").addEventListener("click", stopScanner);

$("paper").addEventListener("click", enablePaperTrading);

$("halt").addEventListener("click", () => {
  emergencyStopped = true;
  paperEnabled = false;
  paperTradeOpen = false;
  stopScanner();

  $("riskStatus").textContent = "EMERGENCY STOP ACTIVE";
  log("Emergency stop pressed");
});

$("login").addEventListener("click", () => {
  alert(
    "Deriv OAuth login is not connected yet. " +
    "This prototype does not authorize or place real trades."
  );
});

log("Dashboard loaded. Real trading is disabled.");
