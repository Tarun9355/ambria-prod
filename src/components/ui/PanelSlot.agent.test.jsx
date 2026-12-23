import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createElement } from "react";

// PanelSlot run for real on the same tiny fake hook runtime as ExitHold.agent.test.jsx: a panel that closes is kept (as it
// was on its last open render) for `ms`, marked ui-collapse-out and aria-hidden, then removed.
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
import PanelSlot from "./PanelSlot.jsx";

const commitEffects = () => {
  const run = rt.pending; rt.pending = [];
  run.forEach(({ h }) => { if (h.cleanup) { const c = h.cleanup; h.cleanup = undefined; c(); } });
  run.forEach((e) => { e.h.deps = e.deps; e.h.ran = true; const c = e.fn(); if (typeof c === "function") e.h.cleanup = c; });
};
const settle = () => {
  let n = 0;
  do {
    rt.dirty = false; rt.idx = 0;
    rt.out = PanelSlot(rt.props);
    commitEffects();
    if (++n > 50) throw new Error("loop");
  } while (rt.dirty);
};
const panel = (label) => createElement("div", { className: "sec-grid ui-reveal-soft", id: "p" }, label);
const render = (open, label = "truss") => { rt.props = { open, ms: 580, children: open ? panel(label) : false }; settle(); };

beforeEach(() => { vi.useFakeTimers(); rt.hooks = []; rt.idx = 0; rt.dirty = false; rt.pending = []; });
afterEach(() => { vi.useRealTimers(); });

describe("PanelSlot", () => {
  it("closed from the start renders nothing", () => {
    render(false);
    expect(rt.out).toBeNull();
  });

  it("while open it hands back the child untouched (its own reveal animation plays)", () => {
    render(false); render(true);
    expect(rt.out.props.className).toBe("sec-grid ui-reveal-soft");
    expect(rt.out.props.inert).toBeUndefined();
    expect(rt.out.props.children).toBe("truss");
  });

  it("on close it keeps the LAST panel, drops the reveal class, adds ui-collapse-out and makes it inert (no focus, no clicks, hidden from assistive tech)", () => {
    render(false); render(true, "elements"); render(false);
    expect(rt.out).not.toBeNull();
    expect(rt.out.props.children).toBe("elements");
    expect(rt.out.props.className).toBe("sec-grid ui-collapse-out");
    expect(rt.out.props.inert).toBe(true);
    expect(rt.out.props.id).toBe("p");
  });

  it("removes the panel once its exit is over, and not a moment before", () => {
    render(false); render(true); render(false);
    vi.advanceTimersByTime(570); settle();
    expect(rt.out).not.toBeNull();
    vi.advanceTimersByTime(20); settle();
    expect(rt.out).toBeNull();
  });

  it("re-opening during the exit shows the new panel straight away, un-marked", () => {
    render(false); render(true, "truss"); render(false);
    vi.advanceTimersByTime(100); settle();
    render(true, "platform");
    expect(rt.out.props.children).toBe("platform");
    expect(rt.out.props.className).toBe("sec-grid ui-reveal-soft");
  });

  it("with no exit animation (ms 0: touch tablet, slow connection, reduced motion) a closed panel goes at once - no blank hole", () => {
    rt.props = { open: false, ms: 0, children: false }; settle();
    rt.props = { open: true, ms: 0, children: panel("truss") }; settle();
    expect(rt.out).not.toBeNull();
    rt.props = { open: false, ms: 0, children: false }; settle();
    expect(rt.out).toBeNull();
  });

  it("an open slot whose child is falsy renders nothing instead of crashing", () => {
    rt.props = { open: true, ms: 580, children: false }; settle();
    expect(rt.out).toBeNull();
  });
});
