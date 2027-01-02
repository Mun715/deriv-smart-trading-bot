// Read-only historical tick downloader for the public Deriv market-data API.
// No account authentication, tokens, demo login, or trading operations are used.

const DEFAULT_ENDPOINT = "wss://api.derivws.com/trading/v1/options/ws/public";

function validateRequest(symbol, maxTicks) {
  if (typeof symbol !== "string" || !/^\w{2,30}$/.test(symbol)) {
    throw new Error("Invalid market symbol.");
  }
  if (!Number.isInteger(maxTicks) || maxTicks < 100 || maxTicks > 5000) {
    throw new Error("Tick count must be an integer between 100 and 5000.");
  }
}

function parseStartAfter(value) {
  if (value === undefined || value === null || value === "") return null;
  const timestamp = typeof value === "number" ? value : Date.parse(value);
  if (!Number.isFinite(timestamp) || timestamp <= 0) {
    throw new Error("Enter a valid UTC timestamp, including its timezone, for the start-after filter.");
  }
  if (typeof value === "string" && !/(Z|[+-]\d{2}:?\d{2})$/i.test(value.trim())) {
    throw new Error("The start-after timestamp must include Z or an explicit UTC offset.");
  }
  return timestamp;
}

function fetchHistoricalTicks(options = {}) {
  const symbol = options.symbol;
  const maxTicks = options.maxTicks ?? 1000;
  const endpoint = options.endpoint ?? DEFAULT_ENDPOINT;
  const WebSocketImpl = options.WebSocketImpl ??
    (typeof WebSocket !== "undefined" ? WebSocket : null);
  const timeoutMs = options.timeoutMs ?? 15000;
  const startAfterMs = parseStartAfter(options.startAfter);

  validateRequest(symbol, maxTicks);
  if (typeof endpoint !== "string" || !endpoint.startsWith("wss://")) {
    return Promise.reject(new Error("A secure WebSocket endpoint is required."));
  }
  if (typeof WebSocketImpl !== "function") {
    return Promise.reject(new Error("WebSocket is not available in this environment."));
  }

  return new Promise((resolve, reject) => {
    let socket;
    let settled = false;
    let requestId = 1;
    let cursor = "latest";
    const byTimestamp = new Map();
    let requestTimer = null;

    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      if (requestTimer) clearTimeout(requestTimer);
      try { socket?.close(); } catch {}
      if (error) reject(error);
      else resolve(result);
    };

    const sendNext = () => {
      if (settled) return;
      if (byTimestamp.size >= maxTicks) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(-maxTicks));
        return;
      }

      const count = Math.min(1000, maxTicks - byTimestamp.size);
      const currentId = requestId++;
      const request = {
        ticks_history: symbol,
        count,
        end: cursor,
        style: "ticks",
        req_id: currentId
      };
      if (startAfterMs !== null) {
        request.start = Math.floor(startAfterMs / 1000) + 1;
      }

      if (requestTimer) clearTimeout(requestTimer);
      requestTimer = setTimeout(
        () => finish(new Error("Timed out waiting for historical tick data.")),
        timeoutMs
      );

      try {
        socket.send(JSON.stringify(request));
      } catch {
        finish(new Error("Could not send historical tick request."));
      }

      socket._expectedRequestId = currentId;
    };

    try {
      socket = new WebSocketImpl(endpoint);
    } catch {
      finish(new Error("Could not open the public market-data connection."));
      return;
    }

    socket.onopen = () => sendNext();

    socket.onmessage = event => {
      if (settled) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }

      if (message.req_id !== socket._expectedRequestId) return;
      if (message.error) {
        finish(new Error(message.error.message || "Historical data request failed."));
        return;
      }
      if (message.msg_type !== "history" || !message.history) return;

      const prices = message.history.prices;
      const times = message.history.times;
      if (!Array.isArray(prices) || !Array.isArray(times) ||
          prices.length !== times.length) {
        finish(new Error("Historical response contained incomplete tick data."));
        return;
      }
      // An empty history page means the public API has no older ticks to return.
      if (prices.length === 0) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp));
        return;
      }

      const previousSize = byTimestamp.size;
      for (let i = 0; i < prices.length; i++) {
        const seconds = Number(times[i]);
        const price = Number(prices[i]);
        if (!Number.isFinite(seconds) || seconds <= 0 ||
            !Number.isFinite(price) || price <= 0) {
          finish(new Error("Historical response contained an invalid tick."));
          return;
        }
        const timestamp = seconds * 1000;
        if (startAfterMs !== null && timestamp <= startAfterMs) continue;
        byTimestamp.set(timestamp, {
          timestamp,
          price
        });
      }

      const eligibleTimes = startAfterMs === null
        ? times.map(Number)
        : times.map(Number).filter(seconds => seconds * 1000 > startAfterMs);
      if (eligibleTimes.length === 0) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp));
        return;
      }

      const oldestSeconds = Math.min(...eligibleTimes);
      const previousCursor = cursor;
      cursor = String(oldestSeconds - 1);
      const lowerBoundSeconds = startAfterMs === null
        ? null
        : Math.floor(startAfterMs / 1000) + 1;
      if (lowerBoundSeconds !== null && Number(cursor) < lowerBoundSeconds) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp));
        return;
      }

      if (byTimestamp.size >= maxTicks) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp)
          .slice(-maxTicks));
        return;
      }

      // Continue through short pages too: the API may return fewer ticks than
      // requested while older pages still exist. Stop only when no progress is
      // possible; the cursor always moves strictly backwards. 
      if (cursor === previousCursor || byTimestamp.size === previousSize) {
        finish(null, Array.from(byTimestamp.values())
          .sort((a, b) => a.timestamp - b.timestamp));
        return;
      }

      sendNext();
    };

    socket.onerror = () => finish(new Error("Public market-data connection failed."));
    socket.onclose = () => {
      if (!settled) finish(new Error("Connection closed before history retrieval completed."));
    };
  });
}

function ticksToCsv(ticks) {
  if (!Array.isArray(ticks) || ticks.length === 0) {
    throw new Error("No tick data is available to export.");
  }
  let previous = 0;
  const lines = ["timestamp,price"];
  for (const tick of ticks) {
    if (!tick || !Number.isFinite(tick.timestamp) ||
        tick.timestamp <= previous || !Number.isFinite(tick.price) ||
        tick.price <= 0) {
      throw new Error("Ticks must be valid and strictly chronological.");
    }
    previous = tick.timestamp;
    lines.push(new Date(tick.timestamp).toISOString() + "," + tick.price);
  }
  return lines.join("\n");
}

const api = { fetchHistoricalTicks, ticksToCsv, validateRequest, parseStartAfter, DEFAULT_ENDPOINT };
if (typeof module === "object" && module.exports) module.exports = api;
if (typeof globalThis !== "undefined") globalThis.DerivHistoricalTicks = api;
