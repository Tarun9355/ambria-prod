import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// FnDateInput run for real on a tiny fake hook runtime (no jsdom / testing-library in this repo) - same approach as
// src/components/ui/DraftInput.agent.test.jsx. Today is pinned to 2026-12-15.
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
import FnDateInput from "./FnDateInput.jsx";

const commitEffects = () => {
  const run = rt.pending; rt.pending = [];
  run.forEach(({ h }) => { if (h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } });
  run.forEach((e) => { e.h.deps = e.deps; e.h.ran = true; const c = e.fn(); if (typeof c === "function") e.h.cleanup = c; });
};
const settle = () => { let n = 0; do { rt.dirty = false; rt.idx = 0; rt.el = FnDateInput(rt.props); commitEffects(); if (++n > 20) throw new Error("loop"); } while (rt.dirty); };
function mount(props) {
  rt.hooks = []; rt.idx = 0; rt.dirty = false; rt.pending = []; rt.unmounted = false;
  const commits = []; const refused = [];
  rt.props = { onCommit: (v) => { commits.push(v); rt.props = { ...rt.props, value: v }; }, onRefuse: (m) => refused.push(m), ...props };
  settle();
  return {
    commits, refused,
    get shown() { return rt.el.props.value; },
    get el() { return rt.el.props; },
    focus() { rt.el.props.onFocus(); settle(); },
    // a key press, then the value the browser's date box sends for it
    type(v) { rt.el.props.onKeyDown({ key: "1", currentTarget: { blur() {} } }); rt.el.props.onChange({ target: { value: v } }); settle(); },
    // a date picked from the calendar: no key press
    pick(v) { vi.advanceTimersByTime(1000); rt.el.props.onChange({ target: { value: v } }); settle(); },
    blur() { rt.el.props.onBlur(); settle(); },
    unmount() { rt.hooks.forEach((h) => { if (h && h.effect && h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } }); rt.unmounted = true; },
  };
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date(2026, 11, 15, 12, 0, 0)); });
afterEach(() => { vi.useRealTimers(); });

describe("FnDateInput - no back dates, nothing part-typed reaches the deal", () => {
  it("the calendar's earliest day is today", () => {
    expect(mount({ value: "2027-06-02" }).el.min).toBe("2026-12-15");
  });
  it("a future date picked from the calendar is applied at once, and only once", () => {
    const m = mount({ value: "2027-06-02" });
    m.focus(); m.pick("2027-07-10");
    expect(m.commits).toEqual(["2027-07-10"]);
    m.blur();
    expect(m.commits).toEqual(["2027-07-10"]);
  });
  it("typing day / month while the old year is still in the box applies nothing on the way (2027-06-10, 2027-01-10 pass by)", () => {
    const m = mount({ value: "2027-06-02" });
    m.focus();
    for (const v of ["2027-06-10", "2027-01-10", "0002-01-10", "0020-01-10", "0202-01-10", "2025-01-10"]) { m.type(v); expect(m.shown).toBe(v); }
    expect(m.commits).toEqual([]);
    m.blur(); // 2025 is past: refused, back to the saved date
    expect(m.commits).toEqual([]);
    expect(m.refused).toEqual(["Past dates can't be picked - choose today or a later date."]);
    expect(m.shown).toBe("2027-06-02");
  });
  it("a whole future date typed in is applied when the box is left", () => {
    const m = mount({ value: "" });
    m.focus(); m.type("0002-01-10"); m.type("0202-01-10"); m.type("2027-01-10");
    expect(m.commits).toEqual([]);
    m.blur();
    expect(m.commits).toEqual(["2027-01-10"]);
  });
  it("a part-typed year left in the box is refused, not saved", () => {
    const m = mount({ value: "2027-06-02" });
    m.focus(); m.type("0202-06-02"); m.blur();
    expect(m.commits).toEqual([]);
    expect(m.refused.length).toBe(1);
    expect(m.shown).toBe("2027-06-02");
  });
  it("an unfinished box (the browser sends \"\") does not clear the saved date", () => {
    const m = mount({ value: "2027-06-02" });
    m.focus(); m.type(""); m.blur();
    expect(m.commits).toEqual([]);
    expect(m.refused).toEqual([]);
    expect(m.shown).toBe("2027-06-02");
  });
  it("the box goes away while still focused: a whole future date is applied, a past one is not", () => {
    const a = mount({ value: "2027-06-02" }); a.focus(); a.type("2027-08-01"); a.unmount();
    expect(a.commits).toEqual(["2027-08-01"]);
    const b = mount({ value: "2027-06-02" }); b.focus(); b.type("2025-08-01"); b.unmount();
    expect(b.commits).toEqual([]);
  });
  it("today itself is allowed", () => {
    const m = mount({ value: "" });
    m.focus(); m.pick("2026-12-15");
    expect(m.commits).toEqual(["2026-12-15"]);
  });
  it("locked (a booked deal's function that is over): read-only, nothing can be typed", () => {
    const m = mount({ value: "2026-11-30", locked: true });
    expect(m.el.readOnly).toBe(true);
    expect(m.el.onChange).toBeUndefined();
    expect(m.shown).toBe("2026-11-30");
  });
});
