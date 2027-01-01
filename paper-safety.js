(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  if (root) root.createPaperSafety = api.createPaperSafety;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  const STOP_KEY = "paperEmergencyStopLatch";
  const STATE_KEY = "paperTradingState";

  function createPaperSafety(options = {}) {
    const storage = options.storage;
    const eventTarget = options.eventTarget;
    const channelFactory = options.channelFactory;
    const onStop = typeof options.onStop === "function" ? options.onStop : () => {};
    let stopped = false;
    let channel = null;

    function notifyStop(reason) {
      stopped = true;
      try { onStop(reason); } catch (_) {}
    }

    function latchEmergencyStop(reason = "Emergency stop activated.") {
      stopped = true;
      let persisted = false;
      try {
        if (!storage) throw new Error("Storage unavailable");
        storage.setItem(STOP_KEY, "1");
        persisted = true;
      } catch (_) {
        // The in-memory latch still blocks this page. A later read failure
        // also fails closed rather than silently clearing the stop.
      }
      try { if (channel) channel.postMessage({ type: "PAPER_STOP" }); } catch (_) {}
      try { if (eventTarget && typeof eventTarget.dispatchEvent === "function") {
        // Cross-tab storage events are delivered by the browser automatically.
      } } catch (_) {}
      notifyStop(reason);
      return persisted;
    }

    function isStopped() {
      if (stopped) return true;
      try {
        if (!storage) throw new Error("Storage unavailable");
        const value = storage.getItem(STOP_KEY);
        if (value === "1") {
          notifyStop("Emergency stop is active in another tab.");
          return true;
        }
        if (value === "0") return false;
        if (value === null) {
          storage.setItem(STOP_KEY, "0");
          return false;
        }
        notifyStop("Emergency stop storage is invalid.");
        return true;
      } catch (_) {
        notifyStop("Emergency stop storage is unavailable.");
        return true;
      }
    }

    function saveState(serializedState) {
      if (isStopped()) return false;
      try {
        if (!storage) throw new Error("Storage unavailable");
        storage.setItem(STATE_KEY, serializedState);
        return true;
      } catch (_) {
        latchEmergencyStop("Paper trading stopped: state could not be saved.");
        return false;
      }
    }

    function readState() {
      try {
        if (!storage) throw new Error("Storage unavailable");
        return storage.getItem(STATE_KEY);
      } catch (_) {
        latchEmergencyStop("Paper trading stopped: saved state could not be read.");
        return null;
      }
    }

    function handleStorage(event) {
      if (!event || event.key === STOP_KEY && event.newValue === "1" || event.key === null) {
        notifyStop("Emergency stop activated in another tab or storage changed.");
      }
    }

    if (eventTarget && typeof eventTarget.addEventListener === "function") {
      eventTarget.addEventListener("storage", handleStorage);
    }

    if (typeof channelFactory === "function") {
      try {
        channel = channelFactory("paper-trading-safety");
        if (channel) {
          channel.onmessage = event => {
            if (event && event.data && event.data.type === "PAPER_STOP") {
              notifyStop("Emergency stop activated in another tab.");
            }
          };
        }
      } catch (_) {
        channel = null;
      }
    }

    // Validate storage immediately. Missing key is initialized to OFF;
    // inaccessible or malformed storage is treated as STOPPED.
    isStopped();

    return Object.freeze({
      isStopped,
      latchEmergencyStop,
      saveState,
      readState
    });
  }

  return { createPaperSafety, STOP_KEY, STATE_KEY };
});
