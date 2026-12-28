import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildDeptCrew } from "./deptCrew";
import { catToDept } from "./deptClassify";
import { mpInHouseCost } from "./helpers";

// Deal Check's P&L has a Manpower · in-house row: the in-house count of each shift split into In-house / Vendor in the
// Manpower plan, at the crew's own rate. The separate In-house labour prices / timings tab was removed (owner 2026-12-28:
// "ye hata do nhi chaiye"), so the split never changes what the crew costs.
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
// a stale inHouseDihari settings row still sits in the DB; nothing may read it any more
const staleInHouse = { Labours: { rate: 1, windows: [{ id: "h1", label: "9 AM - 1 PM" }, { id: "h2", label: "1 PM - 6 PM" }] } };
const build = (s) => buildDeptCrew({ sel: s, dept: "Structure", settings: { dihariSchemes, inHouseDihari: staleInHouse }, inventory: [], flowerPatterns: [], catToDept: (c) => catToDept(c, {}) });
// D1's shift split 3 in-house + 1 vendor
const split = { Labours: { [D1]: { w1: { vendor: 1, vendorName: "Raju", vendorId: null } } } };

describe("Manpower · in-house (own staff from the saved splits, at the line's rate)", () => {
  it("the split's in-house count × the line's rate; nobody split = 0 (all vendor)", () => {
    expect(build(sel({ Structure: { mpWinSplit: split } })).mpInHouseCost).toBe(3 * 700);
    expect(build(sel()).mpInHouseCost).toBe(0);
  });

  it("a split never changes the crew's cost (no in-house price any more)", () => {
    const base = build(sel()).mpCost;
    expect(base).toBe(2 * 4 * 700);
    expect(build(sel({ Structure: { mpWinSplit: split } })).mpCost).toBe(base);
  });

  it("a split left on a shift no longer worked is not counted", () => {
    const r = { type: "Labours", rate: 700, schedule: [{ date: D1 }] };
    const sp = { Labours: { [D1]: { w2: { vendor: 1 } } } };
    expect(mpInHouseCost(r, sp, () => 4, () => ["w1"])).toBe(0);
    expect(mpInHouseCost(r, sp, () => 4, () => ["w2"])).toBe(3 * 700);
  });

  it("the In-house labour tab and its settings are gone everywhere", () => {
    const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
    expect(read("../../pages/ims/DihariTimingsPanel.jsx")).not.toMatch(/In-house labour|inHouseDihari/);
    expect(read("../../pages/ims/AdminSettingsTab.jsx")).toContain("<DihariTimingsPanel settings={settings} />");
    for (const p of ["./helpers.js", "./deptCrew.js", "../../pages/ims/DepartmentOpsTab.jsx", "../../pages/studio/dealcheck/DealCheckOverlay.jsx",
      "../../pages/studio/dealcheck/tabs/DCManpowerTab.jsx", "../../pages/studio/StudioApp.jsx"]) {
      expect(read(p), p).not.toContain("inHouseDihari");
    }
  });
});
