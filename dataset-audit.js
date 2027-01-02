(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.DerivDatasetAudit = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function validateWindow(window) {
    if (!window || typeof window.symbol !== "string" || !window.symbol.trim() ||
        !Number.isFinite(window.start) || !Number.isFinite(window.end) ||
        window.start > window.end) {
      throw new Error("Invalid dataset window.");
    }
    return {
      symbol: window.symbol.trim(),
      start: window.start,
      end: window.end
    };
  }

  function findOverlaps(candidate, history) {
    const current = validateWindow(candidate);
    return (Array.isArray(history) ? history : []).filter(item => {
      try {
        const previous = validateWindow(item);
        return previous.symbol === current.symbol &&
          current.start <= previous.end && current.end >= previous.start;
      } catch (_) {
        return false;
      }
    });
  }

  function addWindow(history, candidate, limit = 100) {
    const current = validateWindow(candidate);
    const entries = Array.isArray(history) ? history.slice() : [];
    const duplicate = entries.some(item => {
      try {
        const prior = validateWindow(item);
        return prior.symbol === current.symbol &&
          prior.start === current.start && prior.end === current.end;
      } catch (_) {
        return false;
      }
    });
    if (!duplicate) entries.push(current);
    return entries.slice(-Math.max(1, limit));
  }

  return { validateWindow, findOverlaps, addWindow };
});
