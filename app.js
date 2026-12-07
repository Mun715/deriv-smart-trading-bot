// Cloudflare deployment test
const AUTH_FUNCTION = "https://late-snow-3fee.mchikomo715.workers.dev";
const PUBLIC_WS = "wss://api.derivws.com/trading/v1/options/ws/public";

let authSocket = null;
let marketSocket = null;
let stopped = false;
let prices = [];
let lastPrice = null;

function showStatus(message) {
  const authEl = document.getElementById("authStatus");
  const marketEl = document.getElementById("marketStatus");

  if (authEl) authEl.textContent = message;
  if (marketEl) marketEl.textContent = message;

  console.log(message);
}

async function connectDeriv() {
  showStatus("Requesting secure Deriv demo connection...");

  try {
    const response = await fetch(AUTH_FUNCTION, {
      method: "POST"
    });

    const result = await response.json();

    if (!response.ok || !result.url) {
      showStatus("Connection failed: " + (result.error || "Unknown error"));
      return;
    }

    showStatus("Demo account found. Connecting...");

    if (authSocket) authSocket.close();

    authSocket = new WebSocket(result.url);

    authSocket.onopen = () => {
      showStatus("Connected to Deriv demo account!");

      authSocket.send(JSON.stringify({
        balance: 1,
        subscribe: 1
      }));
    };

    authSocket.onmessage = event => {
      try {
        const data = JSON.parse(event.data);

        if (data.error) {
          showStatus("Deriv message: " + data.error.message);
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
        console.log("Received message from Deriv.");
      }
    };

    authSocket.onerror = () => {
      showStatus("Demo WebSocket connection error.");
    };

    authSocket.onclose = () => {
      showStatus("Deriv demo connection closed.");
    };

  } catch (error) {
    showStatus("Could not connect. Check your internet.");
  }
}

function analyze() {
  stopped = false;
  prices = [];

  showStatus("Connecting to public market scanner...");

  if (marketSocket) marketSocket.close();

  marketSocket = new WebSocket(PUBLIC_WS);

  marketSocket.onopen = () => {
    showStatus("Scanner connected. Finding markets...");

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
      marketSocket.send(JSON.stringify({
        ticks: "R_10",
        subscribe: 1,
        req_id: 2
      }));

      showStatus("Scanning Volatility 100 Index...");
    }

    if (data.msg_type === "tick" && data.tick) {
      lastPrice = Number(data.tick.quote);
      prices.push(lastPrice);

      if (prices.length > 20) prices.shift();

      const priceEl = document.getElementById("price");
      if (priceEl) priceEl.textContent = lastPrice;

      analyze();
    }
  };

  marketSocket.onerror = () => {
    showStatus("Scanner network error.");
  };

  marketSocket.onclose = () => {
    if (!stopped) {
      showStatus("Scanner connection closed.");
    }
  };
}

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

function showSignal(signal) {
  const el = document.getElementById("signal");
  if (el) el.textContent = signal;
}

function stopBot() {
  stopped = true;

  if (marketSocket) {
    marketSocket.close();
    marketSocket = null;
  }

  if (authSocket) {
    authSocket.close();
    authSocket = null;
  }

  showStatus("Bot stopped. No new trades can be started.");
}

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

    if (text.includes("emergency stop") || text.includes("stop bot")) {
      button.addEventListener("click", stopBot);
    }
  });

  showStatus("Bot ready. Connect your demo account or start scanning.");
});

