import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { buildDeptCrew } from "./deptCrew";
import { catToDept } from "./deptClassify";
import { labourRateFor, vendorRateFrom, LABOUR_RATES_KEY, labourRatesIn } from "./labourRates";

// Labour Rates price the Manpower plan (owner 2026-12-30: "unka rate aayega hmare jo new table banaya hai uske according"):
// a split shift's in-house heads at the crew type's In-house rate, its vendor heads at the picked vendor's rate; a side the table
// has no rate for, and every shift nobody split, stays at the crew's own (Dihari Timings) rate. IMS Dept Ops and Deal Check's
// P&L both read buildDeptCrew, so both move together.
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
const build = (deptOps, labourRates) => buildDeptCrew({ sel: sel(deptOps), dept: "Structure", settings: { dihariSchemes, labourRates }, inventory: [], flowerPatterns: [], catToDept: (c) => catToDept(c, {}) });
// D1's shift: 3 in-house + 1 vendor
const split = (s) => ({ Structure: { mpWinSplit: { Labours: { [D1]: { w1: { vendor: 1, ...s } } } } } });
const BASE = 2 * 4 * 700;

describe("Labour Rates price the split shifts", () => {
  it("no Labour Rates: the crew costs as before; in-house at the crew's rate", () => {
    const c = build(split({ vendorName: "Raju", vendorId: null }), null);
    expect(c.mpCost).toBe(BASE);
    expect(c.mpInHouseCost).toBe(3 * 700);
  });

  it("in-house heads at the type's In-house rate; the vendor with no rate stays at the crew's rate", () => {
    const c = build(split({ vendorName: "Raju", vendorId: null }), { types: { Labours: { inHouse: 900 } } });
    expect(c.mpInHouseCost).toBe(3 * 900);
    expect(c.mpCost).toBe(BASE + 3 * (900 - 700));
    const r = c.mpRows[0];
    expect(c.lineBaseCost(r)).toBe(BASE);
    expect(c.lineRateAdj(r)).toBe(600);
    expect(c.splitRates(r, r.schedule[0], "w1")).toEqual({ inHouse: 900, vendor: 700, inHouseSet: true, vendorSet: false, vendorFrom: null });
  });

  it("the picked vendor at its rate - by Ops id, or by the name it was saved under", () => {
    const byId = build(split({ vendorName: "Saddik Labour", vendorId: 470 }), { types: { Labours: { inHouse: 900, rates: { "ops:470": 650 } } } });
    expect(byId.mpCost).toBe(BASE + 3 * 200 + 1 * (650 - 700));
    expect(byId.mpInHouseCost).toBe(2700);
    const byName = build(split({ vendorName: "  raju  thekedar ", vendorId: null }), { types: { Labours: { rates: { "own:x1": 800 }, names: { "own:x1": "Raju Thekedar" } } } });
    expect(byName.mpCost).toBe(BASE + 100);
  });

  it("a shift nobody split, and another type's In-house rate, change nothing", () => {
    expect(build({}, { types: { Labours: { inHouse: 900, rates: { "ops:1": 500 } } } }).mpCost).toBe(BASE);
    expect(build(split({ vendorId: 999 }), { types: { Carpenters: { inHouse: 2000, rates: { "ops:470": 3000 } } } }).mpCost).toBe(BASE);
  });

  it("a vendor not in the shift's table is priced from the table they are in, and IMS is told which (owner 2026-12-30)", () => {
    const c = build(split({ vendorName: "Saddik Carpenter Vendor", vendorId: 470 }), { types: { Carpenters: { inHouse: 2000, rates: { "ops:470": 750 } } } });
    expect(c.mpCost).toBe(BASE + 1 * (750 - 700));
    const r = c.mpRows[0];
    expect(c.splitRates(r, r.schedule[0], "w1")).toEqual({ inHouse: 700, vendor: 750, inHouseSet: false, vendorSet: true, vendorFrom: "Carpenters" });
  });

  it("a settings value stored as JSON text still prices", () => {
    expect(build(split({ vendorId: null }), JSON.stringify({ types: { Labours: { inHouse: 800 } } })).mpCost).toBe(BASE + 300);
  });
});

describe("labourRateFor", () => {
  const data = { types: { Labours: { inHouse: 0, rates: { "ops:7": 650, "ops:name:pintu": 600, "own:a": 820 }, names: { "own:a": "Ajay Crew" } } } };
  it("0 is a real rate; blank is null", () => {
    expect(labourRateFor(data, "Labours", "inHouse")).toBe(0);
    expect(labourRateFor({ types: { Labours: {} } }, "Labours", "inHouse")).toBeNull();
    expect(labourRateFor(data, "Painters", "inHouse")).toBeNull();
  });
  it("vendor by id, then by name", () => {
    expect(labourRateFor(data, "Labours", "vendor", { vendorId: 7 })).toBe(650);
    expect(labourRateFor(data, "Labours", "vendor", { vendorId: 99, vendorName: "Pintu" })).toBe(600);
    expect(labourRateFor(data, "Labours", "vendor", { vendorName: "ajay crew" })).toBe(820);
    expect(labourRateFor(data, "Labours", "vendor", { vendorName: "Nobody" })).toBeNull();
    expect(labourRateFor(data, "Labours", "vendor", {})).toBeNull();
  });
  it("a vendor not in the shift's own table takes their rate from another table they are in (owner 2026-12-30)", () => {
    const d = { types: {
      Labours: { inHouse: 500, rates: { "ops:1": 600 }, names: { "ops:1": "Satpal Labour Vendor" } },
      Flowerists: { inHouse: 800, rates: { "ops:9": 1100 }, names: { "ops:9": "Pintu Florist Vendor" } },
      "Fabric Bangali": { inHouse: 450, rates: { "ops:5": 650 }, names: { "ops:5": "Sunil Kumar Bangali Vendor" } },
      Painters: { inHouse: 600, rates: { "ops:9": 900 }, names: { "ops:9": "Pintu Florist Vendor" } },
    } };
    // Pintu Florist on a Labours shift: the Florists rate (the first table they are in), by id or by name
    expect(vendorRateFrom(d, "Labours", { vendorId: 9 })).toEqual({ rate: 1100, type: "Flowerists", fallback: true });
    expect(labourRateFor(d, "Labours", "vendor", { vendorName: "pintu florist vendor" })).toBe(1100);
    // Sunil Kumar Bangali on a Truss Labour shift, with no Truss Labour table at all
    expect(labourRateFor(d, "Truss Labour", "vendor", { vendorId: 5 })).toBe(650);
    // the shift's own table still wins
    expect(vendorRateFrom(d, "Painters", { vendorId: 9 })).toEqual({ rate: 900, type: "Painters", fallback: false });
    expect(vendorRateFrom(d, "Labours", { vendorId: 1 })).toEqual({ rate: 600, type: "Labours", fallback: false });
    // in no table: no rate (the crew's own rate stays); the in-house side never borrows
    expect(labourRateFor(d, "Labours", "vendor", { vendorName: "Puran Singh Labour Vendor" })).toBeNull();
    expect(labourRateFor(d, "Truss Labour", "inHouse")).toBeNull();
  });
});

describe("wiring", () => {
  it("Deal Check passes Labour Rates into the crew build, and Studio loads them", () => {
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toContain("[LABOUR_RATES_KEY]: dealCheckData?.labourRates || null");
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("labourRates: labourRatesIn(s) ?? null");
  });
  it("localhost keeps its own rates row, so test rates never price the live site (owner 2026-12-30)", () => {
    // vitest runs in mode "test": the live key
    expect(LABOUR_RATES_KEY).toBe("labourRates");
    expect(labourRatesIn({ labourRates: { types: {} }, labourRatesDev: { x: 1 } })).toEqual({ types: {} });
    const lib = readFileSync(new URL("./labourRates.js", import.meta.url), "utf8");
    expect(lib).toContain('import.meta.env?.MODE === "development" ? "labourRatesDev" : "labourRates"');
    const crew = readFileSync(new URL("./deptCrew.js", import.meta.url), "utf8");
    expect(crew).toContain("labourRatesOf(labourRatesIn(settings))");
  });
  it("IMS shows the split's rates and counts dihari from the crew's own rate", () => {
    const ims = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ims).toContain("const sr = splitRates(r, d, id);");
    expect(ims).toContain("{sr.vendorFrom ? ` (${sr.vendorFrom} rate)` : \"\"}");
    expect(ims).toContain("const actDihari = rate > 0 ? Math.round(baseCost / rate) : 0;");
    expect(ims).toContain("Labour Rates on split shifts");
    // a shift nobody split is vendor crew at the crew's rate - its box says so; an all in-house split shows as split
    expect(ims).toContain("if (!sp.saved) return <span");
    expect(ims).toContain("const sp = sp0.saved ? sp0 : { ...sp0, inHouse: 0, vendor: sp0.total };");
    // pressing split on an unsplit shift saves it all in-house (owner 2026-12-30); a vendor count saves with no vendor named, and the
    // name box and the shift's pill read red until one is picked
    expect(ims).toContain("if (!splitOpen[splitKey] && !sp.saved");
    expect(ims).toContain("setSplit(r.type, d.date, id, { vendor: 0 }); setSplitOpen(");
    expect(ims).toContain("const noVendor = sp.saved && sp.vendor > 0 && !String(sp.vendorName || \"\").trim();");
    expect(ims).toContain('noVendor ? "bg-rose-50 ring-2 ring-rose-400"');
    expect(ims).toContain('placeholder="Vendor name (required)"');
    expect(ims).toContain("setSplit(r.type, d.date, id, { clear: true })");
    // unsplit closes the box, and an unsplit shift seen in the box is never marked "Vendor not picked"
    expect(ims).toContain("setSplit(r.type, d.date, id, { clear: true }); setSplitOpen(o => ({ ...o, [splitKey]: false }));");
    expect(ims).toContain('const named = !sp0.saved || !!String(sp.vendorName || "").trim();');
    expect(ims).toContain('{sp.vendor > 0 ? `${sp.vendor}v` : sp.saved ? "in-house" : "split"}');
  });
  it("effSplit says whether a split is saved", () => {
    const c = build(split({ vendorId: null }), null);
    const r = c.mpRows[0];
    expect(c.effSplit(r, r.schedule[0], "w1")).toMatchObject({ total: 4, vendor: 1, inHouse: 3, saved: true });
    expect(c.effSplit(r, r.schedule[1], "w1")).toMatchObject({ total: 4, vendor: 0, inHouse: 4, saved: false });
  });
});

describe("P&L Manpower line's Actual cell", () => {
  it("shows IMS Planning's crew, with its In-house and Vendor parts under it (owner 2026-12-30)", () => {
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toContain("{r.actualInHouse != null && r.actual != null ? (");
    expect(dc).toContain("🏠 {fmt(r.actualInHouse)}</span>");
    expect(dc).toContain("👷 {fmt(r.actualVendor)}</span>");
    expect(dc).not.toContain("r.actualOps");
    expect(dc).not.toContain("r.plannedInHouse");
  });
});
