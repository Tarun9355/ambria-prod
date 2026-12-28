import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { plCostHow, opsItemLabel, plFoldInvHeld } from "./plCostHow";

const fmt = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

// Kamal 00342 shapes (live, 2026-12-22): Ops rows are already homed (conveyance -> Transport, mandi -> Floral).
const ops = [
  { department: "Floral", loggedDept: "Floral", category: "Real Flower Mandi", description: "mandi", amount: 22800, date: "2026-11-30", loggedBy: "Ompal Sharma" },
  { department: "Floral", loggedDept: "Floral", category: "Real Flower Mandi", description: "guldavari from local farm", amount: 5000, date: "2026-12-02", loggedBy: "Ompal Sharma" },
  { department: "Transport", loggedDept: "Furniture", category: "Conveyance & Cartage", description: "6 gadi", amount: 11000, date: "2026-12-03", loggedBy: "Rajkumar (ADD)" },
  { department: "Transport", loggedDept: "Floral", category: "Conveyance & Cartage", description: "auto", amount: 700, date: "2026-11-30", loggedBy: "Ompal Sharma" },
  { department: "Lighting", loggedDept: "Lighting", category: "Rental Genset", description: "from SK genset", amount: 25125, date: "2026-12-07", loggedBy: "Ompal Sharma" },
  { department: "Tenting", loggedDept: "Tenting", category: "Casual Labour Expenses", description: "truss labour", amount: 14600, date: "2026-12-18", loggedBy: "Ompal Sharma" },
];
const plDept = {
  Floral: { rental: 93284, florals: 134640, manpower: 20860, transport: 0, power: 0 },
  Tenting: { rental: 81645, truss: 21057, manpower: 45750 },
  Transport: { transport: 176000 },
  Lighting: { rental: 61780, power: 22000, manpower: 10200 },
  Fabric: { rental: 52120 },
};
const plActual = {
  Floral: { hasActuals: true, rental: 93284, florals: 27800, manpower: 29860, lateChargesTotal: 0, expenses: [], expenseTotal: 0 },
  // Casual Labour sits on the Manpower line (owner 2026-12-27), food stays an on-site expense
  // Casual Labour is the crew's own dihari (owner 2026-12-27: "double count mat karo"): manpower = the larger of crew and dihari paid
  Tenting: { hasActuals: true, rental: 81645 + 30000, truss: 21057, manpower: 84300, crewManpower: 84300, casualLabour: 14600, casualOver: 0, casualRows: [ops[5]], lateChargesTotal: 30000,
    expenses: [{ department: "Tenting", loggedDept: "Tenting", category: "Food Expenses", description: "kaara farm expenese by sanjay", amount: 3402, date: "2026-12-08", loggedBy: "Ompal Sharma" }], expenseTotal: 3402 },
  Transport: { hasActuals: true, transport: 11700, expenses: [], expenseTotal: 0 },
  Lighting: { hasActuals: true, rental: 61780, power: 25125, manpower: 10200, expenses: [], expenseTotal: 0 },
  Fabric: { hasActuals: false, rental: 52120 },
};
const ctx = { depts: ["Floral", "Tenting", "Transport", "Lighting", "Fabric"], plDept, plActual, opsRows: ops, artificial: 53981, mandiSource: "ops", fmt };

describe("P&L cost line 'how'", () => {
  it("florals: lists the Ops mandi bills, says they replace the plan and that artificial is not counted", () => {
    const h = plCostHow("florals", ctx);
    expect(h.items.map((i) => i.amount)).toEqual([22800, 5000]);
    expect(h.itemsTotal).toBe(27800);
    expect(h.depts.find((r) => r.d === "Floral").actual).toBe(27800); // bills add up to the line's actual
    expect(h.lines.join(" ")).toMatch(/replace the planned florals \(₹1,34,640\)/);
    expect(h.lines.join(" ")).toMatch(/Artificial flowers \(₹53,981\).*under Inventory rental/);
  });

  it("transport: every department's vehicle bills, with who logged them; police is pointed to On-site expenses", () => {
    const h = plCostHow("transport", ctx);
    expect(h.itemsTotal).toBe(11700);
    expect(h.items[0].sub).toContain("logged by Furniture");
    expect(h.items[1].label).toBe("Conveyance & Cartage"); // "auto" only repeats the category
    expect(h.lines.join(" ")).toMatch(/Police expenses are not in this line/);
  });

  it("power: the genset bills", () => {
    const h = plCostHow("power", ctx);
    expect(h.itemsTotal).toBe(25125);
    expect(h.depts).toEqual([{ d: "Lighting", planned: 22000, actual: 25125, note: "" }]);
  });

  it("manpower: Build's crew planned, Planning's crew actual; the Ops dihari is part of that crew, listed bill by bill (owner 2026-12-27)", () => {
    const h = plCostHow("manpower", ctx);
    expect(h.depts.find((r) => r.d === "Tenting")).toEqual({ d: "Tenting", planned: 45750, actual: 84300, note: "crew as in Planning · ₹14,600 of it paid through Ops" });
    expect(h.depts.find((r) => r.d === "Lighting").note).toBe("crew same as Build");
    const over = plCostHow("manpower", { ...ctx, plActual: { ...plActual, Tenting: { ...plActual.Tenting, crewManpower: 10000, manpower: 14600, casualOver: 4600 } } });
    expect(over.depts.find((r) => r.d === "Tenting")).toMatchObject({ actual: 14600, note: "crew as in Planning · + ₹4,600 dihari paid beyond it" });
    expect(h.lines.join(" ")).toMatch(/Planned: the crew in the Studio Build plan/);
    expect(h.lines.join(" ")).toMatch(/Casual Labour paid through Ambria Ops is that crew's dihari, so it is not added again/);
    expect(h.itemsTitle).toBe("Crew dihari paid through Ops");
    expect(h.items).toEqual([{ label: "truss labour (Casual Labour Expenses)", sub: "Tenting · 18 Dec · Ompal Sharma", amount: 14600 }]);
  });

  it("rental: late changes named per department; a department with nothing logged uses its plan", () => {
    const h = plCostHow("rental", ctx);
    expect(h.depts.find((r) => r.d === "Tenting").note).toBe("+ ₹30,000 changed in the last 48 hours");
    // Folded as the P&L does (owner 2026-12-28: "idhar bhi count pura dikhao na total mai"): the line is IMS's Inventory blocked
    const f = plCostHow("rental", { ...ctx, plDept: plFoldInvHeld(plDept), plActual: plFoldInvHeld(plActual) });
    expect(f.depts.find((r) => r.d === "Tenting")).toEqual({ d: "Tenting", planned: 81645 + 21057, actual: 111645 + 21057, note: "₹81,645 rental + ₹21,057 truss + ₹30,000 changed in the last 48 hours" });
    // Simran's Structure: rental 57,625 + bought items 4,650 = IMS's 62,275, planned and actual
    const sim = plCostHow("rental", { ...ctx, depts: ["Structure"], plDept: plFoldInvHeld({ Structure: { rental: 57625, buying: 4650 } }), plActual: plFoldInvHeld({ Structure: { hasActuals: true, rental: 57625, buying: 4650, lateChargesTotal: 0 } }) });
    expect(sim.depts[0]).toEqual({ d: "Structure", planned: 62275, actual: 62275, note: "₹57,625 rental + ₹4,650 bought items" });
    expect(h.depts.find((r) => r.d === "Fabric")).toEqual({ d: "Fabric", planned: 52120, actual: 52120, note: "nothing logged yet - same as Build" });
  });

  it("folding moves truss / fabric / production / buying into rental and leaves every total as it was", () => {
    const pa = { Structure: { hasActuals: true, rental: 57625, buying: 4650, truss: 0, total: 96765 }, Fabric: { rental: 9595, fabric: 44981, total: 54576 }, X: null };
    const f = plFoldInvHeld(pa);
    expect(f.Structure).toMatchObject({ rental: 62275, rentalOwn: 57625, buying: 0, truss: 0, total: 96765, invHeld: { truss: 0, fabric: 0, production: 0, buying: 4650 } });
    expect(f.Fabric).toMatchObject({ rental: 54576, fabric: 0, total: 54576 });
    expect(f.X).toBe(null);
    expect(pa.Structure.rental).toBe(57625); // the input is not changed
  });

  it("truss is never logged after the event: IMS has Build's figure", () => {
    const h = plCostHow("truss", ctx);
    expect(h.lines[0]).toMatch(/IMS has the same figure as Build/);
    expect(h.depts).toEqual([{ d: "Tenting", planned: 21057, actual: 21057, note: "same as plan" }]);
  });

  it("on-site expenses: every logged expense with its department - food here, casual labour not (it is under Manpower)", () => {
    const h = plCostHow("expenses", ctx);
    expect(h.items).toEqual([{ label: "kaara farm expenese by sanjay (Food Expenses)", sub: "Tenting · 8 Dec · Ompal Sharma", amount: 3402 }]);
    expect(h.depts.find((r) => r.d === "Tenting").actual).toBe(3402);
    expect(h.lines.join(" ")).toMatch(/genset and casual labour, which have their own lines above/);
  });

  it("no Ops bill yet: says the plan is used", () => {
    expect(plCostHow("transport", { ...ctx, opsRows: [] }).lines[0]).toMatch(/planned trucks are used/);
    expect(plCostHow("florals", { ...ctx, opsRows: [], mandiSource: null }).lines[0]).toMatch(/planned florals are used/);
  });

  it("labels: a description that only repeats the category falls back to the category", () => {
    expect(opsItemLabel({ category: "Real Flower Mandi", description: "mandi" })).toBe("Real Flower Mandi");
    expect(opsItemLabel({ label: "Tea for crew" })).toBe("Tea for crew");
  });

  it("manpower: a department with nothing logged still bills its Planning crew (the line adds up to the Project cost footer)", () => {
    const pa = { ...plActual, Fabric: { hasActuals: false, rental: 52120, manpower: 6000 } };
    const pd = { ...plDept, Fabric: { rental: 52120, manpower: 4000 } };
    const h = plCostHow("manpower", { ...ctx, plDept: pd, plActual: pa });
    const fab = h.depts.find((r) => r.d === "Fabric");
    expect(fab.actual).toBe(6000);
    expect(fab.note).toBe("crew as in Planning");
    const same = plCostHow("manpower", { ...ctx, plDept: pd, plActual: { ...pa, Fabric: { hasActuals: false, manpower: 4000 } } });
    expect(same.depts.find((r) => r.d === "Fabric").note).toBe("crew same as Build");
  });

  it("Deal Check's breakdown: Build planned, IMS Planning's figures actual on every line (owner 2026-12-27)", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8");
    expect(dc).toContain("const plBase = dcCostRollup.dept || {};");
    expect(dc).toContain("rows.forEach(({ d }) => { planned += plDept[d]?.[k] || 0; actual += plActual[d]?.[k] || 0; });");
    expect(dc).toContain("const totActual = rows.reduce((s, r) => s + (r.actual?.total ?? r.planned), 0);");
    expect(dc).toContain('label: "Actual cost · as IMS has it"');
    expect(dc).toContain(".filter((r) => r.planned > 0 || r.actual?.hasActuals || (r.actual?.manpower || 0) > 0);");
  });

  it("Deal Check wires a how chip into every breakdown line", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8");
    expect(dc).toContain("const howKey = `pl:how:${r.key}`;");
    expect(dc).toContain("{howOpen && <PLCostHow fmt={fmt} how={plCostHow(r.key, {");
  });
});
