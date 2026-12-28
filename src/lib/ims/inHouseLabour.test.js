import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildDeptCrew } from "./deptCrew";
import { catToDept } from "./deptClassify";
import { inHouseRateOf, mpInHouseDelta, deptMpReconciled, aggregateEventManpower } from "./helpers";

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
