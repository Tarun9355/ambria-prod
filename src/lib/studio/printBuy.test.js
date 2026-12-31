import { describe, it, expect } from "vitest";
import { printingSalesList, printingSaleFor, printBuyJobs } from "./printBuy";
import { plCostLines, plCostHow, buyingDeptBreakdown } from "./plCostHow";
import { readFileSync } from "fs";
import { resolve } from "path";

const PM = [{ id: "PM1", name: "Vinyl", ratePerSqft: 200 }, { id: "PM2", name: "Sunboard", ratePerSqft: 75 }, { id: "PM3", name: "Fabric", ratePerSqft: 35 }];
const SALES = [{ id: "PS-PM1", name: "Vinyl", ratePerSqft: 50 }, { id: "PS-PM2", name: "Sunboard", ratePerSqft: 45 }];
const fn = (prints, enabled = true) => ({ fnIdx: 0, fnType: "Wedding", zoneConfig: { stage: { prints } }, enabledEls: { stage: enabled } });

describe("Printing Sales list (owner 2026-12-31)", () => {
  it("is the saved list once IMS saved it, else Print Materials' rows and rates", () => {
    expect(printingSalesList(SALES, PM)).toBe(SALES);
    expect(printingSalesList(null, PM)).toEqual([
      { id: "PS-PM1", name: "Vinyl", ratePerSqft: 200 }, { id: "PS-PM2", name: "Sunboard", ratePerSqft: 75 }, { id: "PS-PM3", name: "Fabric", ratePerSqft: 35 }]);
    expect(printingSalesList([], PM)).toEqual([]);
  });
  it("finds a material's row by the id it started from, else by name", () => {
    expect(printingSaleFor("PM1", PM, [{ id: "PS-PM1", name: "Vinyl renamed", ratePerSqft: 60 }]).ratePerSqft).toBe(60);
    expect(printingSaleFor("PM3", PM, [{ id: "PS1767", name: "  fabric ", ratePerSqft: 12 }]).ratePerSqft).toBe(12);
    expect(printingSaleFor("PM3", PM, SALES)).toBeNull();
  });
});

describe("printBuyJobs", () => {
  it("prices each print job at the Printing Sales rate: sqft × qty × rate", () => {
    const jobs = printBuyJobs([fn([{ material: "PM1", areaW: 10, areaD: 8, qty: 2 }, { material: "PM2", areaW: 4, areaD: 3 }])], { printMaterials: PM, printingSales: SALES });
    expect(jobs.map((j) => [j.material, j.sqft, j.qty, j.rate, j.total])).toEqual([["Vinyl", 80, 2, 50, 8000], ["Sunboard", 12, 1, 45, 540]]);
  });
  it("skips a zone that is off and a print with no size; flags a material with no Printing Sales rate", () => {
    expect(printBuyJobs([fn([{ material: "PM1", areaW: 10, areaD: 8 }], false)], { printMaterials: PM, printingSales: SALES })).toEqual([]);
    expect(printBuyJobs([fn([{ material: "PM1", areaW: 0, areaD: 8 }])], { printMaterials: PM, printingSales: SALES })).toEqual([]);
    const [j] = printBuyJobs([fn([{ material: "PM3", areaW: 2, areaD: 2 }])], { printMaterials: PM, printingSales: SALES });
    expect(j).toMatchObject({ noRate: true, rate: 0, total: 0, material: "Fabric" });
  });
  it("uses Print Materials' rates while IMS has no saved Printing Sales list", () => {
    const [j] = printBuyJobs([fn([{ material: "PM1", areaW: 10, areaD: 8 }])], { printMaterials: PM, printingSales: null });
    expect(j.total).toBe(16000);
  });
});

describe("P&L Buying line's department \"how\" (owner 2026-12-31: \"how button add kro\")", () => {
  const fmt = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  // Structure: bought items 8,130 = gift boxes 2,000 + prints 6,130 at the Print Materials rate (one Repeat zone took ₹70 off)
  const printRow = { name: "🖨 Print / signage", qty: 2, unit: 0, total: 6130, sub: "print", prodOrBuy: "buying" };
  const box = { name: "Gift box", qty: 4, unit: 500, total: 2000, sub: "Gifting", prodOrBuy: "buying" };
  const chair = { name: "Gold chair", qty: 10, unit: 300, total: 3000 };
  const jobs = printBuyJobs([fn([{ material: "PM1", areaW: 6, areaD: 3 }, { material: "PM1", areaW: 6, areaD: 3, qty: 1 }, { material: "PM2", areaW: 3, areaD: 2 }])], { printMaterials: PM, printingSales: SALES });
  const ctx = {
    depts: ["Structure"],
    plDept: { Structure: { rental: 3000, buying: 8130 } },
    plActual: { Structure: { rental: 3000, buying: 8130, hasActuals: true } },
    deptInv: { Structure: [chair, box, printRow] },
    print: { jobs }, opsRows: [], fmt,
  };
  it("each print job carries the Print Materials rate beside its Printing Sales figure", () => {
    expect(jobs.map((j) => [j.guestRate, j.guestTotal, j.total])).toEqual([[200, 3600, 900], [200, 3600, 900], [75, 450, 270]]);
  });
  it("groups the department's bought items and print jobs (Planned), squared to its figure", () => {
    const g = buyingDeptBreakdown("Structure", ctx);
    expect(g.map((x) => [x.key, x.total, x.tag])).toEqual([["bought", 2000, "planned"], ["prints", 6130, "planned"]]);
    expect(g[0].items).toEqual([{ label: "Gift box ×4", sub: "Gifting · ₹500 each", amount: 2000 }]);
    expect(g[1].items[0]).toEqual({ label: "Vinyl · 6×3 ft", sub: "Wedding · stage · 18 sqft × ₹200/sqft · Printing Sales ₹900", amount: 3600 });
    const adj = g[1].items.find((i) => i.adjust);
    expect(adj).toMatchObject({ amount: 6130 - 7650 });
    expect(g.reduce((s, x) => s + x.total, 0)).toBe(8130); // = the department's Planned
  });
  it("adds the Ops Purchase bills as the Actual group, and the line's how puts it on the department row", () => {
    const bill = { department: "Structure", category: "Purchase", description: "flex print", amount: 2500, date: "2026-12-20", loggedBy: "Ajay" };
    const c = { ...ctx, plActual: { Structure: { ...ctx.plActual.Structure, purchaseTotal: 2500, purchaseRows: [bill] } } };
    const g = buyingDeptBreakdown("Structure", c);
    expect(g.map((x) => [x.key, x.total, x.tag])).toEqual([["bought", 2000, "planned"], ["prints", 6130, "planned"], ["bills", 2500, "actual"]]);
    const how = plCostHow("buying", c);
    expect(how.depts[0]).toMatchObject({ d: "Structure", planned: 8130, actual: 2500 });
    expect(how.depts[0].breakdown.map((x) => x.key)).toEqual(["bought", "prints", "bills"]);
    expect(plCostLines(c).find((r) => r.key === "buying")).toMatchObject({ planned: 8130, actual: 2500, forTotal: 2500 });
    // the rental leaves them out
    expect(plCostLines(c).find((r) => r.key === "rental")).toMatchObject({ planned: 3000, forTotal: 3000 });
  });
  it("a department with no print jobs squares its bought items alone; the how notes the Printing Sales total for reference", () => {
    const c = { ...ctx, deptInv: { Structure: [box] }, plDept: { Structure: { buying: 2001 } }, plActual: {} };
    const g = buyingDeptBreakdown("Structure", c);
    expect(g.map((x) => [x.key, x.total])).toEqual([["bought", 2001]]);
    expect(g[0].items.at(-1)).toMatchObject({ label: "Rounding", amount: 1, adjust: true });
    expect(plCostHow("buying", ctx).lines[2]).toBe("Same prints at Printing Sales rates: ₹2,070 (not counted)");
  });
  it("the modal takes its title and footer from the line", () => {
    const ui = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/PLCostHow.jsx"), "utf8");
    expect(ui).toContain('<DeptModal title={`${r.d} · ${how.modal?.title || "Inventory rental"}`}');
    expect(ui).toContain("foot={how.modal} />");
    expect(ui).toContain('{g.tag || (g.actualOnly ? "actual only" : "planned + actual")}');
  });
});
