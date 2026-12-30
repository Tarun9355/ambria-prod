import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { isCasualLabourExpense, isMandiExpense, isConveyanceExpense, isGensetExpense } from "./opsExpenses.js";

// Owner 2026-12-27 (Deal Check -> P&L, Pradeep Singh & Dil Bahar): "casual labor uss dept ki manpower mai daaldo" and
// "food expense on site mai hi rehne do". An Ops Casual Labour bill counts on its department's Manpower line, added to
// the crew; food and every other category stay on-site expenses. The total cost does not change.
describe("Casual Labour is manpower in the P&L", () => {
  it("spots Casual Labour by category, and nothing else", () => {
    expect(isCasualLabourExpense({ category: "Casual Labour Expenses" })).toBe(true);
    expect(isCasualLabourExpense({ category: "casual labor" })).toBe(true);
    expect(isCasualLabourExpense({ category: "Food Expenses" })).toBe(false);
    expect(isCasualLabourExpense({ category: "Miscellaneous Expenses" })).toBe(false);
    expect(isCasualLabourExpense({ category: "Rental Genset" })).toBe(false);
    expect(isCasualLabourExpense({})).toBe(false);
  });

  // Mirror of DealCheckOverlay's rollup (deptActual): crew + Casual Labour on Manpower, the rest on-site.
  const DEPTS = ["Floral", "Tenting", "Lighting", "Others"];
  const split = (crew, rows) => {
    const isCrewLabour = (e) => isCasualLabourExpense(e) && !isMandiExpense(e) && !isConveyanceExpense(e) && !isGensetExpense(e) && DEPTS.includes(e?.department);
    const out = {};
    DEPTS.forEach((d) => {
      const casual = rows.filter((e) => isCrewLabour(e) && e.department === d).reduce((s, e) => s + e.amount, 0);
      const onSite = rows.filter((e) => e.department === d && !isCrewLabour(e)).reduce((s, e) => s + e.amount, 0);
      out[d] = { manpower: (crew[d] || 0) + casual, onSite, total: (crew[d] || 0) + casual + onSite };
    });
    out.noDeptOnSite = rows.filter((e) => !DEPTS.includes(e.department)).reduce((s, e) => s + e.amount, 0);
    return out;
  };
  // The owner's screenshot rows (16 expenses, ₹86,099): three Casual Labour bills.
  const rows = [
    { department: "Floral", category: "Food Expenses", amount: 4536 },
    { department: "Floral", category: "Casual Labour Expenses", amount: 42400 },
    { department: "Tenting", category: "Food Expenses", amount: 3402 },
    { department: "Tenting", category: "Miscellaneous Expenses", amount: 3500 },
    { department: "Tenting", category: "Casual Labour Expenses", amount: 5754 },
    { department: "Lighting", category: "Casual Labour Expenses", amount: 7000 },
    { department: "Lighting", category: "Food Expenses", amount: 5265 },
    { department: "Others", category: "Food Expenses", amount: 1200 },
    { category: "Casual Labour Expenses", amount: 999 }, // no department: stays on-site
  ];
  it("each Casual Labour bill joins its department's crew; food stays on-site; a department's total is unchanged", () => {
    const s = split({ Floral: 20000, Tenting: 30000, Lighting: 10000 }, rows);
    expect(s.Floral).toEqual({ manpower: 62400, onSite: 4536, total: 66936 });
    expect(s.Tenting).toEqual({ manpower: 35754, onSite: 6902, total: 42656 });
    expect(s.Lighting).toEqual({ manpower: 17000, onSite: 5265, total: 22265 });
    expect(s.Others).toEqual({ manpower: 0, onSite: 1200, total: 1200 });
    expect(s.noDeptOnSite).toBe(999);
    // the same money as before: crew + every row
    const before = 20000 + 30000 + 10000 + rows.reduce((t, e) => t + e.amount, 0);
    expect(s.Floral.total + s.Tenting.total + s.Lighting.total + s.Others.total + s.noDeptOnSite).toBe(before);
  });

  it("Deal Check's rollup is wired this way (source pins)", () => {
    const src = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(src).toMatch(/const isCrewLabour = \(e\) => isCasualLabourExpense\(e\) && !isMandiExpense\(e\) && !isConveyanceExpense\(e\) && !isGensetExpense\(e\) && DEPTS\.includes\(e\?\.department\);/);
    expect(src).toMatch(/isGensetExpense\(e\) \|\| isCrewLabour\(e\) \|\| isCommissionExpense\(e\)\) return; \(opsExpByDept/); // not an on-site expense of its dept
    expect(src).toMatch(/!isGensetExpense\(e\) && !isCrewLabour\(e\) && !isCommissionExpense\(e\)\) actualExpenses \+=/); // nor deal-wide
    // the P&L's rule (owner 2026-12-30): in-house as Planning has it + the Casual Labour paid through Ops - never crew + bills
    // (owner 2026-12-27: "double count mat karo")
    // after the event: vendor = the bills, ₹0 until paid; before it the crew stays as planned
    expect(src).toMatch(/const crewActual = anyFnPassedForPL \? crewInHouse \+ casualLabour : Math\.max\(mpCost, casualLabour\);/);
    expect(src).toMatch(/manpower: crewActual, crewManpower: mpCost, casualLabour, casualOver: crewActual - mpCost/);
    expect(src).toMatch(/effManpower \+ casualOverAll \+ truss/);
    expect(src).not.toMatch(/effManpower \+ opsCasualTotal/);
    expect(src).toMatch(/deptActual\[d\]\.crewManpower : \(p\.manpower/); // income panel keeps the crew only
    expect(src).toMatch(/value: \(mpDelta \? effManpower : manpower\) \+ \(casualOverAll \|\| 0\)/); // GYV breakdown adds up
  });
});

// Owner 2026-12-27: "IMS Dept Ops mai bhi casual labour manpower mai daal do". Shown in the Manpower plan panel; still real spend,
// so Actual cost and Net are unchanged, and the crew figure (part of Total income) is not touched.
describe("IMS Dept Ops shows Casual Labour with Manpower", () => {
  const src = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("splits the Ops rows: Casual Labour for the Manpower panel, the rest for the Actuals list", () => {
    expect(src).toMatch(/const opsCasual = opsExpenses\.filter\(isCasualLabourExpense\);/);
    expect(src).toMatch(/const opsOtherExpenses = opsExpenses\.filter\(\(e\) => !isCasualLabourExpense\(e\)\);/);
    expect(src).toMatch(/\{opsOtherExpenses\.map\(\(ex, i\) => \(/);
    expect(src).not.toMatch(/\{opsExpenses\.map\(\(ex, i\) => \(/);
  });
  it("Actual cost still counts every Ops row (Net unchanged) and the crew figure is not touched", () => {
    expect(src).toMatch(/const opsExpenseTotal = opsExpenses\.reduce\(/);
    expect(src).toMatch(/const actualCost = mandiSpend \+ expenseTotal;/);
    // income keeps the crew alone; only the Manpower total on screen adds the bills (below)
    expect(src).toMatch(/const liveManpower = Math\.round\(mpCost\);/);
    expect(src).not.toMatch(/mpCost \+ opsCasualTotal|opsCasualTotal \+ mpCost/);
  });
  it("the bills are the crew's dihari: the Manpower tile and panel add only what was paid beyond the crew (owner 2026-12-27: 'double count mat karo')", () => {
    expect(src).toMatch(/const mpCasualOver = Math\.max\(0, opsCasualTotal - mpCost\);/);
    expect(src).toMatch(/const mpTotalShown = mpCost \+ mpCasualOver;/);
    expect(src).toMatch(/const mpPanelTotal = mpScoped \? mpShownCost : mpShownCost \+ mpCasualOver;/);
    expect(src).toMatch(/title: "Manpower plan"[^\n]*value: fmt\(mpTotalShown\)/);
    expect(src).toMatch(/\{fmt\(mpPanelTotal\)\}<\/div>/);
    expect(src).not.toMatch(/Not added to the crew total above/);
  });
  it("the Manpower panel lists the bills, the Actuals list keeps one line pointing to it, the PDF names them", () => {
    expect(src).toMatch(/Casual labour paid through Ops · \{opsCasual\.length\}/);
    expect(src).toMatch(/onClick=\{\(\) => setModal\("mp"\)\}/);
    expect(src).toMatch(/Listed under Manpower plan ›/);
    expect(src).toMatch(/Casual labour total \(in actual spend below\)/);
  });
});
