
const WS_URL = "wss://api.derivws.com/trading/v1/options/ws/public";

let socket = null;
let reconnectTimer = null;
let pingTimer = null;
let retryDelay = 3000;
let scanning = false;
let stopped = false;
let connected = false;
let lastPrice = null;
let prices = [];
let paperBalance = 10;
let paperStake = 0.35;
let paperTrades = 0;
let paperWins = 0;
let paperLosses = 0;
let dailyLoss = 0;
let maxDailyLoss = 2;
let lastSignal = "WAIT";
let symbol = "1HZ100V";

const $ = id => document.getElementById(id);

function log(message) {
  const el = $("status");
  if (el) el.textContent = message;
  console.log(message);
}

function getSymbol() {
  const select = $("market");
  if (!select) return symbol;

  const value = select.value;

  const mapping = {
    R_10: "1HZ10V",
    R_25: "1HZ25V",
    R_50: "1HZ50V",
    R_75: "1HZ75V",
    R_100: "1HZ100V"
  };

  return mapping[value] || value || symbol;
}

function updateDisplay() {
  const priceEl = $("price");
  const signalEl = $("signal");
  const balanceEl = $("balance");
  const tradesEl = $("trades");

  if (priceEl && lastPrice !== null) {
    priceEl.textContent = lastPrice;
  }

  if (signalEl) signalEl.textContent = lastSignal;
  if (balanceEl) balanceEl.textContent = paperBalance.toFixed(2);

  if (tradesEl) {
    tradesEl.textContent =
      `${paperTrades} trades | ${paperWins} wins | ${paperLosses} losses`;
  }
}

function connect() {
  stopped = false;
  scanning = true;

  if (socket && socket.readyState === WebSocket.OPEN) {
    log("Already connected. Scanning...");
    return;
  }

  clearTimeout(reconnectTimer);
  clearInterval(pingTimer);

  log("Connecting to Deriv public market data...");

  try {
    socket = new WebSocket(WS_URL);
  } catch (error) {
    log("Could not create connection: " + error.message);
    scheduleReconnect();
    return;
  }

  socket.onopen = () => {
    connected = true;
    retryDelay = 3000;

    log("Connected! Checking available markets...");

    socket.send(JSON.stringify({
      active_symbols: "brief",
      req_id: 1
    }));

    socket.send(JSON.stringify({
      ping: 1,
      req_id: 99
    }));

    pingTimer = setInterval(() => {
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ ping: 1 }));
      }
    }, 30000);
  };

  socket.onmessage = event => {
    let data;

    try {
      data = JSON.parse(event.data);
    } catch {
      log("Received unreadable market data.");
      return;
    }

    if (data.error) {
      log("Deriv API error: " + data.error.message);
      return;
    }

    if (data.msg_type === "active_symbols") {
      const available = data.active_symbols || [];

      const selected = getSymbol();

      const found = available.some(item =>
        item.symbol === selected ||
        item.underlying_symbol === selected
      );

      if (found) {
        symbol = selected;
        log("Market found. Starting price scan...");
      } else {
        log("Connected, but market " + selected +
          " was not found. Check market selection.");
      }

      socket.send(JSON.stringify({
        ticks: selected,
        subscribe: 1,
        req_id: 2
      }));

      return;
    }

    if (data.msg_type === "tick" && data.tick) {
      lastPrice = Number(data.tick.quote);

      prices.push(lastPrice);

      if (prices.length > 30) {
        prices.shift();
      }

      analyzeMarket();
      updateDisplay();
    }

    if (data.msg_type === "ping") {
      log("Connection healthy. Scanning " + symbol);
    }
  };

  socket.onerror = () => {
    log("WebSocket network error. Check internet connection.");
  };

  socket.onclose = event => {
    connected = false;
    clearInterval(pingTimer);

    log("Connection closed (code " + event.code +
      ", reason: " + (event.reason || "not provided") + ")");

    if (!stopped) scheduleReconnect();
  };
}

function scheduleReconnect() {
  if (stopped) return;

  clearTimeout(reconnectTimer);

  log("Retrying connection in " +
    Math.round(retryDelay / 1000) + " seconds...");

  reconnectTimer = setTimeout(() => {
    retryDelay = Math.min(retryDelay * 2, 30000);
    connect();
  }, retryDelay);
}

function analyzeMarket() {
  if (prices.length < 8) {
    lastSignal = "SCANNING";
    return;
  }

  const recent = prices.slice(-8);
  const first = recent[0];
  const last = recent[recent.length - 1];

  const rising = last > first;
  const falling = last < first;

  let upCount = 0;
  let downCount = 0;

  for (let i = 1; i < recent.length; i++) {
    if (recent[i] > recent[i - 1]) upCount++;
    if (recent[i] < recent[i - 1]) downCount++;
  }

  if (rising && upCount >= 5) {
    lastSignal = "UP";
  } else if (falling && downCount >= 5) {
    lastSignal = "DOWN";
  } else {
    lastSignal = "WAIT";
  }
}

function startScan() {
  stopped = false;
  connect();
}

function stopScan() {
  stopped = true;
  scanning = false;

  clearTimeout(reconnectTimer);
  clearInterval(pingTimer);

  if (socket) {
    socket.onclose = null;
    socket.close();
    socket = null;
  }

  connected = false;
  log("Scanner stopped.");
}

function paperTrade() {
  if (stopped || !connected) {
    log("Connect and scan first.");
    return;
  }

  if (dailyLoss >= maxDailyLoss) {
    log("Paper trading stopped: daily loss limit reached.");
    return;
  }

  if (lastSignal !== "UP" && lastSignal !== "DOWN") {
    log("No clear signal. Waiting for market...");
    return;
  }

  if (prices.length < 2) return;

  const entry = prices[prices.length - 1];
  const direction = lastSignal;

  log("Paper trade opened: " + direction);

  setTimeout(() => {
    if (stopped || prices.length < 2) return;

    const exit = prices[prices.length - 1];

    const win =
      direction === "UP" ? exit > entry : exit < entry;

    paperTrades++;

    if (win) {
      paperWins++;
      paperBalance += paperStake;
    } else {
      paperLosses++;
      paperBalance -= paperStake;
      dailyLoss += paperStake;
    }

    updateDisplay();

    log(win
      ? "Paper trade won. Balance: " + paperBalance.toFixed(2)
      : "Paper trade lost. Balance: " + paperBalance.toFixed(2));
  }, 5000);
}

function emergencyStop() {
  stopScan();
  log("EMERGENCY STOP: Scanner and paper trading stopped.");
}

window.startScan = startScan;
window.stopScan = stopScan;
window.paperTrade = paperTrade;
window.emergencyStop = emergencyStop;

document.addEventListener("DOMContentLoaded", () => {
  const startBtn = $("startScan");
  const stopBtn = $("stopScan");
  const tradeBtn = $("paperTrade");
  const emergencyBtn = $("emergencyStop");

  if (startBtn) startBtn.addEventListener("click", startScan);
  if (stopBtn) stopBtn.addEventListener("click", stopScan);
  if (tradeBtn) tradeBtn.addEventListener("click", paperTrade);
  if (emergencyBtn) emergencyBtn.addEventListener("click", emergencyStop);

  log("Bot ready. Tap Start Scan.");
  updateDisplay();
});
