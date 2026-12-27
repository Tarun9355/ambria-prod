import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildDeptCrew, addMpPatch, setMpPatch, IN_HOUSE_LABOUR, DEPT_MP } from "./deptCrew";
import { catToDept } from "./deptClassify";
import { computePeopleRaw } from "../studio/manpowerCount";

// Owner 2026-12-27: "isme ek inhouse labor ke liye button bna do usko daba ke inhouse ke labor ka
// price khud daal sake" - one In-house Labour type with its own price (Dihari Timings), added to a
// booking by hand from the Manpower plan.
const D1 = "2026-12-30";
const sel = (deptOps = {}) => ({
  id: "E1",
  functionsDetail: [{ date: D1, shift: "evening", type: "Wedding" }],
  manpowerDetail: {
    Floral: [
      { type: "Flowerists", count: 3, rate: 600, cost: 1800, shared: false, schedule: null },
      { type: "Labours", count: 4, rate: 500, cost: 2000, shared: false, schedule: null },
    ],
  },
  deptOps,
});
const settings = { dihariSchemes: { Labours: { rate: 500, windows: [] }, [IN_HOUSE_LABOUR]: { rate: 650, windows: [{ id: "m", label: "9 AM – 5 PM" }] } } };
const build = (s, dept = "Floral") => buildDeptCrew({ sel: s, dept, settings, inventory: [], flowerPatterns: [], catToDept: (c) => catToDept(c, {}) });
const write = (s, dept, patch) => ({ ...s, deptOps: { ...s.deptOps, [dept]: { ...(s.deptOps[dept] || {}), ...patch } } });

describe("In-house labour", () => {
  it("+ In-house labour adds a line of that type at the Dihari Timings price", () => {
    const c0 = build(sel());
    const patch = addMpPatch(c0, IN_HOUSE_LABOUR);
    expect(patch.mpExtra).toEqual([{ type: IN_HOUSE_LABOUR, count: "", rate: 650 }]);
  });

  it("shows even where the plan already has Labours, and costs head-count x its price", () => {
    const s1 = write(sel(), "Floral", addMpPatch(build(sel()), IN_HOUSE_LABOUR));
    const c1 = build(s1);
    const row = c1.mpRows.find((r) => r.type === IN_HOUSE_LABOUR);
    expect(row && row._addedExtra).toBe(true);
    const s2 = write(s1, "Floral", setMpPatch(c1, c1.mpRows.indexOf(row), "count", "3"));
    const c2 = build(s2);
    expect(c2.mpCost - build(sel()).mpCost).toBe(3 * 650);
  });

  it("+ Add crew type still adds Labours", () => {
    expect(addMpPatch(build(sel(), "Lighting")).mpExtra[0]).toMatchObject({ type: "Labours", rate: 500 });
  });

  it("Studio never plans it on its own and no department lists it", () => {
    expect(computePeopleRaw({ zones: {} }, IN_HOUSE_LABOUR, { labourTiers: {} })).toBe(0);
    expect(Object.values(DEPT_MP).flat()).not.toContain(IN_HOUSE_LABOUR);
  });

  it("Dihari Timings has the button, created at ₹0 so the price is typed in", () => {
    const src = readFileSync(new URL("../../pages/ims/DihariTimingsPanel.jsx", import.meta.url), "utf8");
    expect(src).toMatch(/upsertType\(IN_HOUSE_LABOUR, \{\s*dihari_rate: 0/);
    expect(src).toContain("+ In-house labour");
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toContain("addMp(IN_HOUSE_LABOUR)");
  });
});
