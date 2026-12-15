import { describe, it, expect, vi } from "vitest";

// NumField run for real on a tiny fake hook runtime (as DraftInput.agent.test.jsx). Covers the 2026-12-15 fix: a
// commitOn="blur" box that goes away while it still has focus (an iPad tap on another step does not blur it) applies
// what was typed instead of dropping it.
const rt = vi.hoisted(() => ({ hooks: [], idx: 0, dirty: false, pending: [], unmounted: false, el: null, props: null }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal();
  const useState = (init) => {
    const i = rt.idx++;
    if (rt.hooks[i] === undefined) rt.hooks[i] = { v: typeof init === "function" ? init() : init };
    const h = rt.hooks[i];
    if (!h.set) h.set = (nv) => { if (rt.unmounted) return; const val = typeof nv === "function" ? nv(h.v) : nv; if (!Object.is(val, h.v)) { h.v = val; rt.dirty = true; } };
    return [h.v, h.set];
  };
  const useRef = (init) => { const i = rt.idx++; if (rt.hooks[i] === undefined) rt.hooks[i] = { v: { current: init } }; return rt.hooks[i].v; };
  const useEffect = (fn, deps) => {
    const i = rt.idx++;
    if (rt.hooks[i] === undefined) rt.hooks[i] = { effect: true, deps: undefined, cleanup: undefined, ran: false };
    const h = rt.hooks[i];
    const changed = !h.ran || !deps || !h.deps || deps.some((d, k) => !Object.is(d, h.deps[k]));
    if (changed) rt.pending.push({ h, fn, deps });
  };
  return { ...actual, useState, useRef, useEffect, default: { ...actual, useState, useRef, useEffect } };
});
vi.mock("react-dom", () => ({ flushSync: (fn) => fn() }));
import NumField from "./NumField.jsx";

const commitEffects = () => {
  const run = rt.pending; rt.pending = [];
  run.forEach(({ h }) => { if (h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } });
  run.forEach((e) => { e.h.deps = e.deps; e.h.ran = true; const c = e.fn(); if (typeof c === "function") e.h.cleanup = c; });
};
const settle = () => { let n = 0; do { rt.dirty = false; rt.idx = 0; rt.el = NumField(rt.props); commitEffects(); if (++n > 50) throw new Error("loop"); } while (rt.dirty); };
function mount(props) {
  rt.hooks = []; rt.idx = 0; rt.dirty = false; rt.pending = []; rt.unmounted = false;
  const commits = [];
  rt.props = { onCommit: (n) => { commits.push(n); }, ...props };
  settle();
  return {
    commits,
    get shown() { return rt.el.props.value; },
    focus() { rt.el.props.onFocus({}); settle(); },
    type(raw) { rt.el.props.onChange({ target: { value: raw } }); settle(); },
    blur() { rt.el.props.onBlur({}); settle(); },
    unmount() { rt.hooks.forEach((h) => { if (h && h.effect && h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } }); rt.unmounted = true; },
  };
}

describe("NumField commitOn=\"blur\"", () => {
  it("nothing is applied while typing; leaving the box applies the number", () => {
    const m = mount({ value: 4, commitOn: "blur" });
    m.focus(); m.type("4"); m.type("40");
    expect(m.commits).toEqual([]);
    m.blur();
    expect(m.commits).toEqual([40]);
  });
  it("the box goes away while still focused: the typed number is applied once", () => {
    const m = mount({ value: 4, commitOn: "blur" });
    m.focus(); m.type("40");
    m.unmount();
    expect(m.commits).toEqual([40]);
  });
  it("goes away after a normal blur: nothing applied twice", () => {
    const m = mount({ value: 4, commitOn: "blur" });
    m.focus(); m.type("40"); m.blur();
    m.unmount();
    expect(m.commits).toEqual([40]);
  });
  it("goes away with the same number, a blank box, or never focused: nothing applied", () => {
    const a = mount({ value: 4, commitOn: "blur" }); a.focus(); a.type("4"); a.unmount(); expect(a.commits).toEqual([]);
    const b = mount({ value: 4, commitOn: "blur" }); b.focus(); b.type(""); b.unmount(); expect(b.commits).toEqual([]);
    const c = mount({ value: 4, commitOn: "blur" }); c.unmount(); expect(c.commits).toEqual([]);
  });
  it("keystroke mode: a cleared box is not turned into 0 or 1 while typing (\"1\" -> \"\" -> \"3\" gives 3, not 13)", () => {
    const m = mount({ value: 1, min: 1, allowDecimal: false });
    m.focus(); m.type(""); expect(m.shown).toBe(""); m.type("3");
    expect(m.commits).toEqual([3]);
    expect(m.shown).toBe("3");
  });
});
