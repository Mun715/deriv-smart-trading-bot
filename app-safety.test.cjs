const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");

const safetySource = fs.readFileSync("./paper-safety.js", "utf8");
const engineSource = fs.readFileSync("./paper-engine.js", "utf8");
const appSource = fs.readFileSync("./app.js", "utf8");

function makeStorage(initial = {}) {
  const values = new Map(Object.entries(initial));
  return {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
    setItem(key, value) { values.set(key, String(value)); },
    values
  };
}

function makeBrowser(storage) {
  const elements = new Map();
  const documentListeners = {};
  const windowListeners = {};
  const fetchCalls = [];

  function element(id) {
    if (!elements.has(id)) {
      const listeners = {};
      elements.set(id, {
        id, value: id === "balance" ? "10" : id === "stake" ? "0.05" : id === "dailyLimit" ? "1" : "",
        textContent: "", innerHTML: "", hidden: false, children: [],
        options: [{ text: "Volatility 10 Index" }], selectedIndex: 0,
        addEventListener(name, fn) { listeners[name] = fn; },
        click(name = "click") { if (listeners[name]) return listeners[name](); },
        prepend(child) { this.children.unshift(child); this.firstElementChild = this.children[0]; },
        appendChild(child) { this.children.push(child); this.firstElementChild ||= child; },
        removeChild(child) { this.children = this.children.filter(x => x !== child); },
        get firstElementChild() { return this.children[0] || null; },
        get lastElementChild() { return this.children[this.children.length - 1] || null; },
        get length() { return this.children.length; }
      });
      elements.get(id).listeners = listeners;
    }
    return elements.get(id);
  }

  const document = {
    addEventListener(name, fn) { documentListeners[name] = fn; },
    getElementById: element,
    querySelectorAll() { return []; },
    createElement() { return { textContent: "", children: [] }; }
  };

  const context = {
    console: { log() {}, error() {}, warn() {} },
    document,
    localStorage: storage,
    fetch: async (url) => {
      fetchCalls.push(String(url));
      if (String(url).includes("action=protection")) {
        return { ok: true, json: async () => ({ success: true, protection: {
          emergency_stop: 1, paper_trading_enabled: 1, paper_emergency_stop: 0,
          max_risk_pct: 0.5, max_daily_loss_pct: 2,
          max_consecutive_losses: 3, max_trades_per_day: 5
        } }) };
      }
      if (String(url).includes("action=test-safety")) {
        const reason = value => ({ reasons: [value] });
        return { ok: true, json: async () => ({ success: true, checks: {
          emergencyStop: reason("Emergency stop is ON."),
          dailyLoss: reason("Daily loss limit reached."),
          consecutiveLosses: reason("Consecutive loss limit reached."),
          dailyTrades: reason("Daily trade limit reached."),
          excessiveRisk: reason("Proposed trade risk exceeds the permitted limit.")
        } }) };
      }
      return { ok: true, json: async () => ({ success: true }) };
    },
    setInterval: () => 1, clearInterval() {}, setTimeout: () => 1, clearTimeout() {},
    Date, Number, Math, JSON, Array, Object, String, Promise, Map, Set,
    BroadcastChannel: undefined,
    WebSocket: function () { throw new Error("Unexpected WebSocket use in this test"); }
  };
  context.window = context;
  context.addEventListener = (name, fn) => { windowListeners[name] = fn; };
  context.dispatchEvent = () => true;
  vm.createContext(context);
  vm.runInContext(safetySource, context);
  vm.runInContext(engineSource, context);
  vm.runInContext(appSource, context);
  documentListeners.DOMContentLoaded();
  return { context, element, fetchCalls, windowListeners };
}

async function settleStartup() {
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
}

test("browser emergency stop survives reload and blocks paper startup", async () => {
  const storage = makeStorage();
  const first = makeBrowser(storage);
  await settleStartup();
  first.element("halt").click();
  assert.equal(storage.getItem("paperEmergencyStopLatch"), "1");

  const second = makeBrowser(storage);
  await settleStartup();
  second.element("paper").click();
  assert.match(second.element("riskStatus").textContent, /STOPPED: Local emergency stop is ON/);
  assert.equal(storage.getItem("paperEmergencyStopLatch"), "1");
});

test("browser storage write failure disables paper startup", async () => {
  const storage = makeStorage();
  const browser = makeBrowser(storage);
  await settleStartup();
  storage.setItem = () => { throw new Error("quota exceeded"); };
  browser.element("paper").click();
  assert.match(browser.element("riskStatus").textContent, /Paper state could not be saved|state could not be saved/);
});

test("browser storage read failure fails closed during boot", async () => {
  const storage = {
    getItem() { throw new Error("storage blocked"); },
    setItem() { throw new Error("storage blocked"); }
  };
  const browser = makeBrowser(storage);
  await settleStartup();
  browser.element("paper").click();
  assert.match(browser.element("riskStatus").textContent, /Local emergency stop is ON|storage is unavailable/);
});

test("browser emergency stop blocks a manual scanner restart", async () => {
  const storage = makeStorage({ paperEmergencyStopLatch: "1" });
  const browser = makeBrowser(storage);
  await settleStartup();
  assert.doesNotThrow(() => browser.element("scan").click());
  assert.match(browser.element("marketStatus").textContent, /Scanner blocked: local emergency stop is ON/);
  assert.equal(browser.fetchCalls.some(url => url.endsWith("/start")), false);
});

test("browser cross-tab emergency stop shuts down the scanner", async () => {
  const storage = makeStorage();
  const browser = makeBrowser(storage);
  await settleStartup();
  browser.windowListeners.storage({
    key: "paperEmergencyStopLatch",
    oldValue: "0",
    newValue: "1"
  });
  assert.ok(browser.fetchCalls.some(url => url.endsWith("/stop")));
  assert.match(browser.element("riskStatus").textContent, /Emergency stop activated in another tab/);
});
