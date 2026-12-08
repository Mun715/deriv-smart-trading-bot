
const PUBLIC_WS = "wss://api.derivws.com/trading/v1/options/ws/public";
const AUTH_FUNCTION = "https://late-snow-3fee.mchikomo715.workers.dev";
let authSocket = null;
let marketSocket = null;
let stopped = true;
let prices = [];
let lastPrice = null;

function showStatus(message) {
  const authEl = document.getElementById("authStatus");
  const marketEl = document.getElementById("marketStatus");

  if (authEl) authEl.textContent = message;
  if (marketEl) marketEl.textContent = message;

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

// Start public market price scanner
function startScan() {
  stopped = false;
  prices = [];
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

  marketSocket.onopen = () => {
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
      showStatus("Symbols received. Starting Volatility 10 scan...");

      marketSocket.send(JSON.stringify({
        ticks: "R_10",
        subscribe: 1,
        req_id: 2
      }));
    }

    if (data.msg_type === "tick" && data.tick) {
      lastPrice = Number(data.tick.quote);
      prices.push(lastPrice);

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

  marketSocket.onerror = () => {
    showStatus("Scanner WebSocket error. Check internet and try again.");
  };

  marketSocket.onclose = () => {
    if (!stopped) {
      showStatus("Scanner connection closed. Tap Start Scan to retry.");
    }
  };
}

// Analyze recent public prices only
function analyze() {
  if (prices.length < 8) {
    showSignal("SCANNING");
    return;
  }

  const recent = prices.slice(-8);

  const rising = recent[7] > recent[0];
  const falling = recent[7] < recent[0];

  let ups = 0;
  let downs = 0;

  for (let i = 1; i < recent.length; i++) {
    if (recent[i] > recent[i - 1]) ups++;
    if (recent[i] < recent[i - 1]) downs++;
  }

  if (rising && ups >= 5) {
    showSignal("UP");
  } else if (falling && downs >= 5) {
    showSignal("DOWN");
  } else {
    showSignal("WAIT");
  }
}

// Stop scanner only; no trades are placed
function stopBot() {
  stopped = true;

  if (marketSocket) {
    marketSocket.onclose = null;
    marketSocket.close();
    marketSocket = null;
  }

  showSignal("STOPPED");
  showStatus("Scanner stopped. Demo connection remains separate.");
}

// Attach button actions after page loads
document.addEventListener("DOMContentLoaded", () => {
  const buttons = document.querySelectorAll("button");

  buttons.forEach(button => {
    const text = button.textContent.trim().toLowerCase();

    if (text.includes("connect deriv")) {
      button.addEventListener("click", connectDeriv);
    }

    if (
      text.includes("start public price scan") ||
      text.includes("start scan")
    ) {
      button.addEventListener("click", startScan);
    }

    if (
      text.includes("emergency stop") ||
      text.includes("stop bot") ||
      text.includes("stop scan")
    ) {
      button.addEventListener("click", stopBot);
    }
  });
});
