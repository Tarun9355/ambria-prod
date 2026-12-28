import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildDeptCrew } from "./deptCrew";
import { catToDept } from "./deptClassify";
import { inHouseRateOf, mpInHouseDelta, deptMpReconciled, aggregateEventManpower, windowHours, inHouseDihariMult } from "./helpers";

// Owner 2026-12-28: Dihari Timings gets an In-house labour set - our own staff's price per dihari for each labour type
// (settings.inHouseDihari). The Manpower plan bills the in-house count of a shift's saved In-house / Vendor split at that price.
const D1 = "2026-12-30", D2 = "2026-12-31";
const labours = {
  type: "Labours", count: 4, rate: 700, cost: 5600, shared: false,
  schedule: [
    { date: D1, phase: "event", count: 4, windows: 1, windowIds: ["w1"] },
    { date: D2, phase: "event", count: 4, windows: 1, windowIds: ["w1"] },
  ],
};
const sel = (deptOps = {}) => ({
  id: "E1",
  functionsDetail: [{ date: D1, shift: "evening", type: "Wedding" }, { date: D2, shift: "evening", type: "Reception" }],
  manpowerDetail: { Structure: [labours] },
  deptOps,
});
const dihariSchemes = { Labours: { rate: 700, windows: [{ id: "w1", label: "9 AM - 6 PM" }] } };
const build = (s, inHouseDihari) => buildDeptCrew({ sel: s, dept: "Structure", settings: { dihariSchemes, inHouseDihari }, inventory: [], flowerPatterns: [], catToDept: (c) => catToDept(c, {}) });
// D1's shift split 3 in-house + 1 vendor
const split = { Labours: { [D1]: { w1: { vendor: 1, vendorName: "Raju", vendorId: null } } } };

describe("in-house crew at its own price", () => {
  it("a saved split bills its in-house count at the in-house price, the vendor count at the line's rate", () => {
    const base = build(sel()).mpCost;
    expect(base).toBe(2 * 4 * 700);
    const c = build(sel({ Structure: { mpWinSplit: split } }), { Labours: { rate: 500 } });
    expect(c.mpCost).toBe(base + 3 * (500 - 700)); // 3 in-house on D1 at 500 instead of 700
    expect(c.inHouseRate("Labours")).toBe(500);
  });

  it("mpInHouseCost: the in-house part of the crew for Deal Check's Manpower · in-house row (vendor = the rest)", () => {
    const c = build(sel({ Structure: { mpWinSplit: split } }), { Labours: { rate: 500 } });
    expect(c.mpInHouseCost).toBe(3 * 500);
    expect(build(sel({ Structure: { mpWinSplit: split } }), {}).mpInHouseCost).toBe(3 * 700); // no in-house price: at the line's rate
    expect(build(sel(), { Labours: { rate: 500 } }).mpInHouseCost).toBe(0); // nobody split: all vendor
  });

  it("nothing changes without an in-house price, or on shifts nobody split", () => {
    const base = build(sel()).mpCost;
    expect(build(sel({ Structure: { mpWinSplit: split } }), {}).mpCost).toBe(base);
    expect(build(sel(), { Labours: { rate: 500 } }).mpCost).toBe(base); // no split saved: whole crew stays at the vendor price
  });

  it("in-house timings: one dihari per in-house window the split shift's hours touch (owner 2026-12-28)", () => {
    expect(windowHours("9 AM – 6 PM")).toEqual({ s: 9, e: 18 });
    expect(windowHours("6PM-2AM")).toEqual({ s: 18, e: 26 });
    expect(windowHours("12 AM-9 AM")).toEqual({ s: 0, e: 9 });
    expect(windowHours("Full day")).toEqual({ s: 0, e: 24 });
    expect(windowHours("morning")).toBe(null);
    const vendor = { Labours: { rate: 700, windows: [{ id: "w1", label: "9 AM - 6 PM" }, { id: "w2", label: "6 PM - 2 AM" }, { id: "w3", label: "evening" }] } };
    const ih = { Labours: { rate: 500, windows: [{ id: "h1", label: "9 AM – 5 PM" }, { id: "h2", label: "5 PM – 11 PM" }] } };
    expect(inHouseDihariMult(ih, vendor, "Labours", "w1")).toBe(2); // 9-6 touches 9-5 and 5-11
    expect(inHouseDihariMult(ih, vendor, "Labours", "w2")).toBe(1); // 6 PM-2 AM touches only 5-11
    expect(inHouseDihariMult(ih, vendor, "Labours", "w3")).toBe(1); // unreadable hours: 1
    expect(inHouseDihariMult({ Labours: { rate: 500 } }, vendor, "Labours", "w1")).toBe(1); // no own timings: the vendor's, 1 each
    expect(inHouseDihariMult({ Labours: { windows: [{ id: "x", label: "2 AM - 9 AM" }] } }, vendor, "Labours", "w1")).toBe(1); // touches none: still 1
    // ends touching (6 PM / 6 PM) do not count as overlap
    expect(inHouseDihariMult({ Labours: { windows: [{ id: "a", label: "6 PM - 11 PM" }, { id: "b", label: "9 AM - 6 PM" }] } }, vendor, "Labours", "w1")).toBe(1);
  });

  it("the crew bills those in-house dihari: 3 in-house on a 9 AM-6 PM shift over two in-house windows = 6 dihari at the in-house price", () => {
    const schemes = { Labours: { rate: 700, windows: [{ id: "w1", label: "9 AM - 6 PM" }] } };
    const ih = { Labours: { rate: 500, windows: [{ id: "h1", label: "9 AM – 5 PM" }, { id: "h2", label: "5 PM – 11 PM" }] } };
    const s = sel({ Structure: { mpWinSplit: split } });
    const c = buildDeptCrew({ sel: s, dept: "Structure", settings: { dihariSchemes: schemes, inHouseDihari: ih }, inventory: [], flowerPatterns: [], catToDept: (x) => catToDept(x, {}) });
    expect(c.inHouseMult("Labours", "w1")).toBe(2);
    expect(c.mpCost).toBe(2 * 4 * 700 + 3 * (500 * 2 - 700));
    expect(c.mpInHouseCost).toBe(3 * 500 * 2);
    expect(deptMpReconciled([labours], { mpWinSplit: split }, D1, {}, ih, schemes) - deptMpReconciled([labours], { mpWinSplit: split }, D1, {})).toBe(3 * (1000 - 700));
  });

  it("a price of 0 is a real price (salaried staff); blank is not set", () => {
    expect(inHouseRateOf({ Labours: { rate: 0 } }, "Labours")).toBe(0);
    expect(inHouseRateOf({ Labours: { rate: "" } }, "Labours")).toBe(null);
    expect(inHouseRateOf({}, "Labours")).toBe(null);
    expect(inHouseRateOf(null, "Labours")).toBe(null);
  });

  it("a split left on a shift no longer worked is not billed", () => {
    const r = { type: "Labours", rate: 700, schedule: [{ date: D1 }] };
    const sp = { Labours: { [D1]: { w2: { vendor: 0 } } } };
    expect(mpInHouseDelta(r, sp, 500, () => 4, () => ["w1"])).toBe(0);
    expect(mpInHouseDelta(r, sp, 500, () => 4, () => ["w2"])).toBe(4 * -200);
  });

  it("Deal Check's fallback and the Whole event manpower panel price it the same way", () => {
    const dd = { mpWinSplit: split };
    const ih = { Labours: { rate: 500 } };
    expect(deptMpReconciled([labours], dd, D1, {}, ih) - deptMpReconciled([labours], dd, D1, {})).toBe(-600);
    const agg = aggregateEventManpower({ Structure: [labours] }, { Structure: dd }, D1, {}, ih);
    const aggBase = aggregateEventManpower({ Structure: [labours] }, { Structure: dd }, D1, {});
    expect(agg.total - aggBase.total).toBe(-600);
  });

  it("wired through: Dihari Timings tab, Planning's split hint, Deal Check's crew settings", () => {
    const panel = readFileSync(new URL("../../pages/ims/DihariTimingsPanel.jsx", import.meta.url), "utf8");
    expect(panel).toContain("🏠 In-house labour");
    expect(panel).toContain("inHouseDihari");
    const admin = readFileSync(new URL("../../pages/ims/AdminSettingsTab.jsx", import.meta.url), "utf8");
    expect(admin).toMatch(/<DihariTimingsPanel settings=\{settings\} setSettings=\{canEdit \? setSettings : null\} \/>/);
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toContain("inHouseDihari: dealCheckData?.inHouseDihari || {}");
    const studio = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(studio).toMatch(/inHouseDihari: \(s\.inHouseDihari && typeof s\.inHouseDihari === "object"\)/);
  });
});
