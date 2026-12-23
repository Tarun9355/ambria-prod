import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("react-dom", () => ({ flushSync: (fn) => fn() }));
import { withViewTransition } from "./viewTransition.js";

const mkRoot = () => { const cls = new Set(); return { cls, documentElement: { classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c) }, hasAttribute: () => false } }; };
afterEach(() => { vi.unstubAllGlobals(); });

describe("withViewTransition", () => {
  it("just runs the update straight away when the browser has no View Transitions", () => {
    vi.stubGlobal("document", { documentElement: { classList: { add() {}, remove() {} }, hasAttribute: () => false } });
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("runs the update inside the transition, marks <html> while it runs and clears it after", async () => {
    const d = mkRoot();
    let cb; let finish;
    d.startViewTransition = (fn) => { cb = fn; return { finished: new Promise((r) => { finish = r; }) }; };
    vi.stubGlobal("document", d);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const update = vi.fn();
    withViewTransition(update, "vt-x");
    expect(d.cls.has("vt-x")).toBe(true);
    expect(update).not.toHaveBeenCalled();
    cb();
    expect(update).toHaveBeenCalledTimes(1);
    finish(); await Promise.resolve(); await Promise.resolve();
    expect(d.cls.has("vt-x")).toBe(false);
  });

  it("skips the transition (plain update) under reduced motion", () => {
    const d = mkRoot(); d.startViewTransition = vi.fn();
    vi.stubGlobal("document", d);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(d.startViewTransition).not.toHaveBeenCalled();
  });

  it("falls back to a plain update if starting the transition throws", () => {
    const d = mkRoot(); d.startViewTransition = () => { throw new Error("boom"); };
    vi.stubGlobal("document", d);
    vi.stubGlobal("window", { matchMedia: () => ({ matches: false }) });
    const update = vi.fn();
    withViewTransition(update);
    expect(update).toHaveBeenCalledTimes(1);
    expect(d.cls.size).toBe(0);
  });
});
