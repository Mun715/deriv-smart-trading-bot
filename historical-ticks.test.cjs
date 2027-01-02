const test = require("node:test");
const assert = require("node:assert/strict");
const { fetchHistoricalTicks, ticksToCsv, validateRequest } = require("./historical-ticks.js");

class FakeWebSocket {
  static batches = [];
  constructor(url) {
    this.url = url;
    this.sent = [];
    FakeWebSocket.last = this;
    queueMicrotask(() => this.onopen?.());
  }
  send(raw) {
    const request = JSON.parse(raw);
    this.sent.push(request);
    const batch = FakeWebSocket.batches.shift();
    queueMicrotask(() => this.onmessage?.({
      data: JSON.stringify({
        msg_type: "history",
        req_id: request.req_id,
        history: batch
      })
    }));
  }
  close() { this.closed = true; }
}

test("request validation rejects invalid symbols and tick counts", () => {
  assert.throws(() => validateRequest("R_10;bad", 100), /symbol/);
  assert.throws(() => validateRequest("R_10", 99), /between 100 and 5000/);
});

test("fetches and sorts a historical batch from the public API", async () => {
  FakeWebSocket.batches = [
    {
      times: [1800000002, 1800000000, 1800000001],
      prices: [102, 100, 101]
    },
    { times: [], prices: [] }
  ];
  const ticks = await fetchHistoricalTicks({
    symbol: "R_10", maxTicks: 100, WebSocketImpl: FakeWebSocket
  });
  assert.deepEqual(ticks.map(t => t.price), [100, 101, 102]);
  assert.equal(FakeWebSocket.last.url.startsWith("wss://"), true);
  assert.equal(FakeWebSocket.last.closed, true);
});

test("paginates backwards and removes overlapping timestamps", async () => {
  FakeWebSocket.batches = [
    { times: [1800000002, 1800000003], prices: [102, 103] },
    { times: [1800000000, 1800000001, 1800000002], prices: [100, 101, 102] },
    { times: [], prices: [] }
  ];
  const ticks = await fetchHistoricalTicks({
    symbol: "R_10", maxTicks: 100, WebSocketImpl: FakeWebSocket
  });
  assert.deepEqual(ticks.map(t => t.price), [100, 101, 102, 103]);
  assert.equal(FakeWebSocket.last.sent.length, 2);
});

test("rejects incomplete history responses", async () => {
  FakeWebSocket.batches = [{ times: [1800000000], prices: [] }];
  await assert.rejects(fetchHistoricalTicks({
    symbol: "R_10", maxTicks: 100, WebSocketImpl: FakeWebSocket
  }), /incomplete/);
});

test("CSV export writes chronological ISO timestamp and price columns", () => {
  const csv = ticksToCsv([
    { timestamp: 1800000000000, price: 100 },
    { timestamp: 1800000001000, price: 101 }
  ]);
  assert.match(csv, /^timestamp,price\n/);
  assert.match(csv, /,101$/);
});

test("CSV export rejects unordered data", () => {
  assert.throws(() => ticksToCsv([
    { timestamp: 1800000001000, price: 100 },
    { timestamp: 1800000000000, price: 101 }
  ]), /strictly chronological/);
});
