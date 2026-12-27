import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { plCostHow, opsItemLabel } from "./plCostHow";
import { plBillsByDept, plLineTotals, billLineOf } from "./plBills";

const fmt = (n) => "₹" + Math.round(n).toLocaleString("en-IN");

// Kamal 00342 shapes (live, 2026-12-22): Ops rows are already homed (conveyance -> Transport, mandi -> Floral).
const ops = [
  { department: "Floral", loggedDept: "Floral", category: "Real Flower Mandi", description: "mandi", amount: 22800, date: "2026-11-30", loggedBy: "Ompal Sharma" },
  { department: "Floral", loggedDept: "Floral", category: "Real Flower Mandi", description: "guldavari from local farm", amount: 5000, date: "2026-12-02", loggedBy: "Ompal Sharma" },
  { department: "Transport", loggedDept: "Furniture", category: "Conveyance & Cartage", description: "6 gadi", amount: 11000, date: "2026-12-03", loggedBy: "Rajkumar (ADD)" },
  { department: "Transport", loggedDept: "Floral", category: "Conveyance & Cartage", description: "auto", amount: 700, date: "2026-11-30", loggedBy: "Ompal Sharma" },
  { department: "Lighting", loggedDept: "Lighting", category: "Rental Genset", description: "from SK genset", amount: 25125, date: "2026-12-07", loggedBy: "Ompal Sharma" },
  { department: "Tenting", loggedDept: "Tenting", category: "Casual Labour Expenses", description: "truss labour", amount: 14600, date: "2026-12-18", loggedBy: "Ompal Sharma" },
  { department: "Tenting", loggedDept: "Tenting", category: "Food Expenses", description: "kaara farm expenese by sanjay", amount: 3402, date: "2026-12-08", loggedBy: "Ompal Sharma" },
];
const DEPTS = ["Floral", "Tenting", "Transport", "Lighting", "Fabric"];
const plDept = {
  Floral: { rental: 93284, florals: 134640, manpower: 20860, transport: 0, power: 0 },
  Tenting: { rental: 81645, truss: 21057, manpower: 45750 },
  Transport: { transport: 176000 },
  Lighting: { rental: 61780, power: 22000, manpower: 10200 },
  Fabric: { rental: 52120 },
};
const plActual = { Tenting: { lateChargesTotal: 30000 } };
const deptOps = { Fabric: { expenses: [{ label: "Tea for crew", amount: 500, date: "2026-12-09" }] } };
const bills = plBillsByDept({ depts: DEPTS, opsRows: ops, deptOps, opsMandiTotal: 27800 });
const ctx = { depts: DEPTS, plDept, plActual, bills, artificial: 53981, fmt };

describe("P&L actual = bills paid, as IMS Planning's Actual cost (owner 2026-12-27)", () => {
  it("each bill lands on its cost line; a department's total is all its Ops rows + typed rows (IMS's Actual cost)", () => {
    expect(billLineOf(ops[0])).toBe("florals");
    expect(billLineOf(ops[2])).toBe("transport");
    expect(billLineOf(ops[4])).toBe("power");
    expect(billLineOf(ops[5])).toBe("manpower");
    expect(billLineOf(ops[6])).toBe("expenses");
    expect(bills.Floral.total).toBe(27800);
    expect(bills.Tenting).toMatchObject({ manpower: 14600, expenses: 3402, total: 18002, logged: true });
    expect(bills.Fabric).toMatchObject({ expenses: 500, total: 500 });
    const sum = DEPTS.reduce((s, d) => s + bills[d].total, 0);
    expect(sum).toBe(ops.reduce((s, e) => s + e.amount, 0) + 500);
  });

  it("Floral's mandi list counts only while Ops has no mandi row (DepartmentOpsTab's mandiSpend)", () => {
    const withList = { Floral: { realMandi: 40000 } };
    expect(plBillsByDept({ depts: ["Floral"], opsRows: [], deptOps: withList, opsMandiTotal: 0 }).Floral).toMatchObject({ florals: 40000, mandiList: 40000, total: 40000 });
    expect(plBillsByDept({ depts: ["Floral"], opsRows: ops.slice(0, 2), deptOps: withList, opsMandiTotal: 27800 }).Floral).toMatchObject({ florals: 27800, mandiList: 0 });
  });

  it("a line nothing is paid for has no actual and no Δ; a bill is set against its plan (dihari against each paying department's crew); expenses are extra", () => {
    expect(plLineTotals("rental", { depts: DEPTS, plDept, bills })).toEqual({ planned: 288829, actual: 0, billed: false, delta: 0 });
    expect(plLineTotals("truss", { depts: DEPTS, plDept, bills })).toEqual({ planned: 21057, actual: 0, billed: false, delta: 0 });
    expect(plLineTotals("florals", { depts: DEPTS, plDept, bills })).toEqual({ planned: 134640, actual: 27800, billed: true, delta: 27800 - 134640 });
    expect(plLineTotals("transport", { depts: DEPTS, plDept, bills }).delta).toBe(11700 - 176000);
    // the crew's dihari set against each paying department's planned crew (owner 2026-12-27: "planned minus paid ni hoga yahan");
    // Floral and Lighting paid nothing here, so only Tenting counts: 14,600 - 45,750
    expect(plLineTotals("manpower", { depts: DEPTS, plDept, bills })).toEqual({ planned: 76810, actual: 14600, billed: true, delta: 14600 - 45750 });
    // Simran 2026-12-27: Lighting over its crew, Fabric with no crew planned, Tenting under
    const sim = plBillsByDept({ depts: ["Lighting", "Fabric", "Tenting"], opsRows: [
      { department: "Lighting", category: "Casual Labour Expenses", amount: 18200 }, { department: "Fabric", category: "Casual Labour Expenses", amount: 57121 },
      { department: "Tenting", category: "Casual Labour Expenses", amount: 22429 }] });
    const simPl = { Lighting: { manpower: 15300 }, Fabric: { manpower: 0 }, Tenting: { manpower: 127700 } };
    expect(plLineTotals("manpower", { depts: ["Lighting", "Fabric", "Tenting"], plDept: simPl, bills: sim }).delta).toBe(2900 + 57121 + (22429 - 127700));
    expect(plLineTotals("expenses", { depts: DEPTS, plDept, bills })).toEqual({ planned: 0, actual: 3902, billed: true, delta: 3902 });
  });
});

describe("P&L cost line 'how'", () => {
  it("florals: lists the Ops mandi bills against the plan; artificial is not a bill", () => {
    const h = plCostHow("florals", ctx);
    expect(h.items.map((i) => i.amount)).toEqual([22800, 5000]);
    expect(h.itemsTotal).toBe(27800);
    expect(h.depts.find((r) => r.d === "Floral")).toMatchObject({ actual: 27800, delta: 27800 - 134640, note: "mandi bills from Ops" });
    expect(h.lines.join(" ")).toMatch(/Planned florals: ₹1,34,640/);
    expect(h.lines.join(" ")).toMatch(/Artificial flowers \(₹53,981\).*not a bill/);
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
    expect(h.depts).toEqual([{ d: "Lighting", planned: 22000, actual: 25125, delta: 3125, note: "" }]);
  });

  it("manpower: planned is Planning's crew, actual the dihari paid through Ops, Δ paid minus planned per paying department", () => {
    const h = plCostHow("manpower", ctx);
    expect(h.depts.find((r) => r.d === "Tenting")).toEqual({ d: "Tenting", planned: 45750, actual: 14600, delta: 14600 - 45750, note: "dihari paid through Ops" });
    const over = plCostHow("manpower", { ...ctx, plDept: { ...plDept, Tenting: { ...plDept.Tenting, manpower: 10000 } } });
    expect(over.depts.find((r) => r.d === "Tenting")).toEqual({ d: "Tenting", planned: 10000, actual: 14600, delta: 4600, note: "paid more than the planned crew" });
    expect(h.depts.find((r) => r.d === "Lighting")).toEqual({ d: "Lighting", planned: 10200, actual: 0, delta: 0, note: "nothing paid" });
    expect(h.lines.join(" ")).toMatch(/Δ is what was paid minus the planned crew/);
    expect(h.itemsTitle).toBe("Crew dihari paid through Ops");
    expect(h.items).toEqual([{ label: "truss labour (Casual Labour Expenses)", sub: "Tenting · 18 Dec · Ompal Sharma", amount: 14600 }]);
  });

  it("rental: nothing paid; late changes are named but not a bill", () => {
    const h = plCostHow("rental", ctx);
    expect(h.depts.find((r) => r.d === "Tenting")).toMatchObject({ actual: 0, note: "₹30,000 changed in the last 48 hours - on Inventory blocked, not a bill" });
    expect(h.depts.find((r) => r.d === "Fabric")).toEqual({ d: "Fabric", planned: 52120, actual: 0, delta: 0, note: "nothing paid" });
    expect(h.lines.join(" ")).toMatch(/rental is our own stock, not a bill/);
  });

  it("truss: nothing is paid out per event", () => {
    const h = plCostHow("truss", ctx);
    expect(h.lines[1]).toMatch(/nothing is paid out for this per event/);
    expect(h.depts).toEqual([{ d: "Tenting", planned: 21057, actual: 0, delta: 0, note: "nothing paid" }]);
  });

  it("on-site expenses: Ops bills and typed rows with their department - food here, casual labour not", () => {
    const h = plCostHow("expenses", ctx);
    expect(h.items).toEqual([
      { label: "kaara farm expenese by sanjay (Food Expenses)", sub: "Tenting · 8 Dec · Ompal Sharma", amount: 3402 },
      { label: "Tea for crew", sub: "Fabric · 9 Dec", amount: 500 },
    ]);
    expect(h.depts.find((r) => r.d === "Tenting").actual).toBe(3402);
    expect(h.lines.join(" ")).toMatch(/genset and casual labour, which have their own lines above/);
  });

  it("no bill yet: says nothing is paid", () => {
    const none = plBillsByDept({ depts: DEPTS, opsRows: [], deptOps: {}, opsMandiTotal: 0 });
    expect(plCostHow("transport", { ...ctx, bills: none }).lines[0]).toMatch(/nothing paid, so the actual shows —/);
    expect(plCostHow("florals", { ...ctx, bills: none }).lines[0]).toMatch(/No mandi bill logged yet/);
  });

  it("labels: a description that only repeats the category falls back to the category", () => {
    expect(opsItemLabel({ category: "Real Flower Mandi", description: "mandi" })).toBe("Real Flower Mandi");
    expect(opsItemLabel({ label: "Tea for crew" })).toBe("Tea for crew");
  });

  it("Deal Check's breakdown reads the bills: Actual column, footer and tiles", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8");
    expect(dc).toContain("const billsByDept = plBillsByDept({ depts: DEPTS, opsRows: dcOpsExpenses || [], deptOps: aDeptOps, opsMandiTotal });");
    expect(dc).toContain("const totActual = plDepts.reduce((s, d) => s + (plBills[d]?.total || 0), 0);");
    expect(dc).toContain("...plLineTotals(k, { depts: plDepts, plDept, bills: plBills })");
    expect(dc).toContain('{r.billed ? fmt(r.actual) : "—"}');
    expect(dc).toContain('label: "Actual · bills paid"');
  });

  it("Deal Check wires a how chip into every breakdown line", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8");
    expect(dc).toContain("const howKey = `pl:how:${r.key}`;");
    expect(dc).toContain("{howOpen && <PLCostHow fmt={fmt} how={plCostHow(r.key, {");
  });
});
