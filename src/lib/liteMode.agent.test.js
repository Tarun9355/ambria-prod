import { describe, it, expect, vi, afterEach } from "vitest";
import { isLiteNetwork, installLiteMode } from "./liteMode.js";

afterEach(() => { vi.unstubAllGlobals(); });

describe("liteMode", () => {
  it("is off when the browser reports no connection info (Safari / Firefox) or a fast one", () => {
    vi.stubGlobal("navigator", {});
    expect(isLiteNetwork()).toBe(false);
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: false } });
    expect(isLiteNetwork()).toBe(false);
  });

  it("is on for Save-Data and for 3g or slower", () => {
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: true } });
    expect(isLiteNetwork()).toBe(true);
    for (const t of ["slow-2g", "2g", "3g"]) {
      vi.stubGlobal("navigator", { connection: { effectiveType: t, saveData: false } });
      expect(isLiteNetwork()).toBe(true);
    }
  });

  it("sets data-lite on <html>, follows the connection when it changes, and unhooks on cleanup", () => {
    const attrs = new Set();
    vi.stubGlobal("document", { documentElement: { setAttribute: (k) => attrs.add(k), removeAttribute: (k) => attrs.delete(k) } });
    const listeners = [];
    const conn = { effectiveType: "3g", saveData: false, addEventListener: (_e, fn) => listeners.push(fn), removeEventListener: (_e, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); } };
    vi.stubGlobal("navigator", { connection: conn });
    const off = installLiteMode();
    expect(attrs.has("data-lite")).toBe(true);
    conn.effectiveType = "4g"; listeners.forEach((fn) => fn());
    expect(attrs.has("data-lite")).toBe(false);
    off();
    expect(listeners.length).toBe(0);
  });
});
