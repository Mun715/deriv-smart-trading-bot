const test = require("node:test");
const assert = require("node:assert/strict");
const { createPaperSafety, STOP_KEY, STATE_KEY } = require("./paper-safety.js");

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem(key) { return data.has(key) ? data.get(key) : null; },
    setItem(key, value) { data.set(key, String(value)); },
    data
  };
}

function eventTarget() {
  const listeners = {};
  return {
    addEventListener(name, fn) { listeners[name] = fn; },
    emit(name, event) { if (listeners[name]) listeners[name](event); }
  };
}

test("missing stop key is initialized as OFF", () => {
  const storage = memoryStorage();
  const safety = createPaperSafety({ storage });
  assert.equal(safety.isStopped(), false);
  assert.equal(storage.getItem(STOP_KEY), "0");
});

test("persisted emergency stop remains ON after creating a new instance", () => {
  const storage = memoryStorage();
  const first = createPaperSafety({ storage });
  assert.equal(first.latchEmergencyStop(), true);
  const second = createPaperSafety({ storage });
  assert.equal(second.isStopped(), true);
});

test("invalid emergency stop storage fails closed", () => {
  const storage = memoryStorage({ [STOP_KEY]: "maybe" });
  const safety = createPaperSafety({ storage });
  assert.equal(safety.isStopped(), true);
});

test("unavailable storage fails closed", () => {
  const storage = {
    getItem() { throw new Error("blocked"); },
    setItem() { throw new Error("blocked"); }
  };
  const safety = createPaperSafety({ storage });
  assert.equal(safety.isStopped(), true);
});

test("state write failure latches stop and blocks later writes", () => {
  const storage = memoryStorage();
  const safety = createPaperSafety({ storage });
  storage.setItem = () => { throw new Error("quota"); };
  assert.equal(safety.saveState("{}"), false);
  assert.equal(safety.isStopped(), true);
  assert.equal(safety.saveState("{}"), false);
});

test("saved state is readable when storage works", () => {
  const storage = memoryStorage();
  const safety = createPaperSafety({ storage });
  assert.equal(safety.saveState("{\"balance\":10}"), true);
  assert.equal(safety.readState(), "{\"balance\":10}");
  assert.equal(storage.getItem(STATE_KEY), "{\"balance\":10}");
});

test("storage event from another tab latches local instance", () => {
  const storage = memoryStorage();
  const events = eventTarget();
  const safety = createPaperSafety({ storage, eventTarget: events });
  events.emit("storage", { key: STOP_KEY, newValue: "1" });
  assert.equal(safety.isStopped(), true);
});

test("broadcast stop from another tab latches local instance", () => {
  const storage = memoryStorage();
  let channel;
  const safety = createPaperSafety({
    storage,
    channelFactory: () => (channel = {
      onmessage: null,
      postMessage() {}
    })
  });
  channel.onmessage({ data: { type: "PAPER_STOP" } });
  assert.equal(safety.isStopped(), true);
});

test("removing only the emergency stop key in another tab fails closed", () => {
  const storage = memoryStorage();
  const events = eventTarget();
  const safety = createPaperSafety({ storage, eventTarget: events });
  events.emit("storage", { key: STOP_KEY, oldValue: "0", newValue: null });
  assert.equal(safety.isStopped(), true);
});

test("storage clear event fails closed", () => {
  const storage = memoryStorage();
  const events = eventTarget();
  const safety = createPaperSafety({ storage, eventTarget: events });
  events.emit("storage", { key: null, newValue: null });
  assert.equal(safety.isStopped(), true);
});
