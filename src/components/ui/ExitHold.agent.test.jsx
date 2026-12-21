import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// ExitHold run for real on a tiny fake hook runtime (same approach as NumField.agent.test.jsx): a surface that goes
// back to null stays mounted for `ms` with closing=true, then goes - and never replays a stale value on re-open.
const rt = vi.hoisted(() => ({ hooks: [], idx: 0, dirty: false, pending: [], props: null, out: null }));
vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal();
  const useState = (init) => {
    const i = rt.idx++;
    if (rt.hooks[i] === undefined) rt.hooks[i] = { v: typeof init === "function" ? init() : init };
    const h = rt.hooks[i];
    if (!h.set) h.set = (nv) => { const val = typeof nv === "function" ? nv(h.v) : nv; if (!Object.is(val, h.v)) { h.v = val; rt.dirty = true; } };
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
import ExitHold from "./ExitHold.jsx";

const commitEffects = () => {
  const run = rt.pending; rt.pending = [];
  run.forEach(({ h }) => { if (h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } });
  run.forEach((e) => { e.h.deps = e.deps; e.h.ran = true; const c = e.fn(); if (typeof c === "function") e.h.cleanup = c; });
};
const settle = () => {
  let n = 0;
  do {
    rt.dirty = false; rt.idx = 0;
    rt.out = ExitHold({ ...rt.props, children: (held, closing) => ({ held, closing }) });
    commitEffects();
    if (++n > 50) throw new Error("loop");
  } while (rt.dirty);
};
const setValue = (value) => { rt.props = { ...rt.props, value }; settle(); };

beforeEach(() => { vi.useFakeTimers(); rt.hooks = []; rt.idx = 0; rt.dirty = false; rt.pending = []; });
afterEach(() => { vi.useRealTimers(); });

describe("ExitHold", () => {
  it("closed from the start renders nothing and is not closing", () => {
    rt.props = { value: null }; settle();
    expect(rt.out).toEqual({ held: null, closing: false });
  });

  it("while open it passes the value straight through", () => {
    rt.props = { value: null }; settle();
    setValue({ k: "stage" });
    expect(rt.out).toEqual({ held: { k: "stage" }, closing: false });
  });

  it("after closing it keeps the LAST value for ms with closing=true, then drops it", () => {
    rt.props = { value: null }; settle();
    const v = { k: "stage", idx: 2 };
    setValue(v);
    setValue(null);
    expect(rt.out.held).toBe(v);
    expect(rt.out.closing).toBe(true);
    vi.advanceTimersByTime(139); settle();
    expect(rt.out.closing).toBe(true);
    vi.advanceTimersByTime(2); settle();
    expect(rt.out).toEqual({ held: null, closing: false });
  });

  it("re-opening during the exit shows the new value at once, not the old one, and cancels the removal", () => {
    rt.props = { value: null }; settle();
    setValue({ id: 1 });
    setValue(null);
    vi.advanceTimersByTime(60);
    setValue({ id: 2 });
    expect(rt.out).toEqual({ held: { id: 2 }, closing: false });
    vi.advanceTimersByTime(500); settle();
    expect(rt.out).toEqual({ held: { id: 2 }, closing: false });
  });

  it("after the exit finished, a later open then close starts a fresh exit", () => {
    rt.props = { value: null }; settle();
    setValue({ id: 1 }); setValue(null);
    vi.advanceTimersByTime(200); settle();
    expect(rt.out.held).toBe(null);
    const b = { id: 3 };
    setValue(b);
    expect(rt.out).toEqual({ held: b, closing: false });
    setValue(null);
    expect(rt.out.held).toBe(b);
    expect(rt.out.closing).toBe(true);
  });

  it("switching straight from one value to another never reports closing", () => {
    rt.props = { value: null }; settle();
    setValue({ id: 1 });
    setValue({ id: 2 });
    expect(rt.out).toEqual({ held: { id: 2 }, closing: false });
  });
});
