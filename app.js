"use strict";

// Deriv Smart Trading Bot
// Public market scanner + paper simulator only.
// No real-money orders are placed.

const $ = id => document.getElementById(id);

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

let pingTimer = null;
let reconnectTimer = null;
let reconnectAttempts = 0;
let currentSymbol = null;
let connectionGeneration = 0;

function log(message) {
  const li = document.createElement("li");
  li.textContent = new Date().toLocaleTimeString() + " — " + message;
  $("log").prepend(li);
}

function status(message) {
  $("marketStatus").textContent = message;
}

function clearTimers() {
  if (pingTimer) clearInterval(pingTimer);
  if (reconnectTimer) clearTimeout(reconnectTimer);
  pingTimer = null;
  reconnectTimer = null;
}

function stopScanner() {
  scanning = false;
  connectionGeneration++;
  clearTimers();

  if (socket) {
    const oldSocket = socket;
    socket = null;

    oldSocket.onopen = null;
    oldSocket.onmessage = null;
    oldSocket.onerror = null;
    oldSocket.onclose = null;

    if (oldSocket.readyState === WebSocket.OPEN) {
      try {
        oldSocket.send(JSON.stringify({ forget_all: "ticks" }));
        oldSocket.close(1000, "User stopped scanner");
      } catch (e) {}
    } else if (oldSocket.readyState === WebSocket.CONNECTING) {
      try {
        oldSocket.close();
      } catch (e) {}
    }
  }

  status("Scanner stopped");
  log("Scanner stopped by user");
}

function startScanner() {
  stopScanner();

  const appId = $("appId").value.trim();
  currentSymbol = $("symbol").value;

  if (!appId) {
    status("Enter your Deriv App ID first");
    return;
  }

  scanning = true;
  reconnectAttempts = 0;
  prices = [];
  latestPrice = null;
  previousSignal = "WAIT";

  $("price").textContent = "—";
  $("trend").textContent = "Collecting";
  $("signal").textContent = "WAIT";

  connectionGeneration++;
  connectMarket(connectionGeneration);
}

function connectMarket(generation) {
  if (!scanning || generation !== connectionGeneration) return;

  clearTimers();
  status("Connecting to Deriv market data...");

  let newSocket;

  try {
    const appId = $("appId").value.trim();
    const url =
      "wss://ws.derivws.com/websockets/v3?app_id=" +
      encodeURIComponent(appId);

    newSocket = new WebSocket(url);
    socket = newSocket;
  } catch (error) {
    status("Could not create WebSocket: " + error.message);
    scheduleReconnect(generation);
    return;
  }

  newSocket.onopen = () => {
    if (!scanning || generation !== connectionGeneration) {
      newSocket.close();
      return;
    }

    reconnectAttempts = 0;
    status("Connected. Requesting live ticks...");
    log("WebSocket connected");

    try {
      newSocket.send(JSON.stringify({
        ticks: currentSymbol,
        subscribe: 1,
        req_id: 1
      }));

      // Keep connection alive with a ping every 30 seconds.
      pingTimer = setInterval(() => {
        if (
          scanning &&
          generation === connectionGeneration &&
          newSocket.readyState === WebSocket.OPEN
        ) {
          try {
            newSocket.send(JSON.stringify({ ping: 1, req_id: 99 }));
          } catch (error) {
            log("Ping send failed: " + error.message);
          }
        }
      }, 30000);
    } catch (error) {
      status("Subscription failed: " + error.message);
      log("Subscription send failed");
    }
  };

  newSocket.onmessage = event => {
    if (!scanning || generation !== connectionGeneration) return;

    let data;

    try {
      data = JSON.parse(event.data);
    } catch (error) {
      log("Received unreadable server response");
      return;
    }

    if (data.error) {
      const message = data.error.message || "Unknown Deriv API error";
      status("Deriv API error: " + message);
      log("API error: " + message);

      // API errors are shown; avoid an endless retry loop for them.
      stopScanner();
      return;
    }

    if (data.msg_type === "ping") {
      return;
    }

    if (data.tick) {
      latestPrice = Number(data.tick.quote);

      if (!Number.isFinite(latestPrice)) {
        log("Received invalid price");
        return;
      }

      prices.push(latestPrice);

      if (prices.length > 30) {
        prices.shift();
      }

      $("price").textContent = latestPrice.toFixed(4);

      updateSignal();
      managePaperTrade();

      status("Live scan running: " + currentSymbol);
    }
  };

  newSocket.onerror = () => {
    if (!scanning || generation !== connectionGeneration) return;
    status("WebSocket error. Waiting for close details...");
    log("WebSocket network error");
  };

  newSocket.onclose = event => {
    if (generation !== connectionGeneration) return;

    clearTimers();
    socket = null;

    const detail =
      "Connection closed (code " + event.code +
      ", reason: " + (event.reason || "not provided") + ")";

    log(detail);

    if (scanning) {
      status(detail + ". Reconnecting...");
      scheduleReconnect(generation);
    } else {
      status(detail);
    }
  };
}

function scheduleReconnect(generation) {
  if (!scanning || generation !== connectionGeneration) return;

  reconnectAttempts++;

  const delaySeconds = Math.min(
    30,
    Math.pow(2, reconnectAttempts - 1)
  );

  status("Reconnect attempt " + reconnectAttempts +
    " in " + delaySeconds + " seconds...");

  reconnectTimer = setTimeout(() => {
    if (scanning && generation === connectionGeneration) {
      connectMarket(generation);
    }
  }, delaySeconds * 1000);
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
    lossLimit < 1 ||
    stake > startingBalance
  ) {
    $("riskStatus").textContent =
      "Check settings: values must be positive and stake cannot exceed balance.";
    return;
  }

  paperBalance = startingBalance;
  paperPnL = 0;
  dailyLoss = 0;
  consecutiveLosses = 0;
  paperTradeOpen = false;
  paperEnabled = true;
  emergencyStopped = false;

  $("pnl").textContent = "Paper P/L: $0.00";
  $("riskStatus").textContent =
    "Paper simulator enabled. No real orders.";

  log("Paper simulator enabled");
}

function managePaperTrade() {
  if (!paperEnabled || emergencyStopped || latestPrice === null) return;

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

    if (movement === 0) return;

    const won =
      (tradeDirection === "UP" && movement > 0) ||
      (tradeDirection === "DOWN" && movement < 0);

    if (won) {
      paperPnL += stake;
      paperBalance += stake;
      consecutiveLosses = 0;
      log("Paper result: simulated win +$" + stake.toFixed(2));
    } else {
      paperPnL -= stake;
      paperBalance -= stake;
      dailyLoss += stake;
      consecutiveLosses++;
      log("Paper result: simulated loss -$" + stake.toFixed(2));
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
