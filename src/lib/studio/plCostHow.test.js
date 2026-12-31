import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { plCostHow, plCostLines, plDeptLine, opsItemLabel, rentalDeptBreakdown, truckItemsOf } from "./plCostHow";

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
const purchase = { department: "Structure", loggedDept: "Structure", category: "Purchase", description: "rope", amount: 1200, date: "2026-12-08", loggedBy: "Ajay" };
const food = { department: "Tenting", loggedDept: "Tenting", category: "Food Expenses", description: "kaara farm expenese by sanjay", amount: 3402, date: "2026-12-08", loggedBy: "Ompal Sharma" };
const typed = { label: "Tea for crew", amount: 600 };

// Build's split (plDept) and IMS Planning's (plActual = deptActual)
const plDept = {
  Floral: { rental: 93284, florals: 134640, manpower: 20860 },
  Tenting: { rental: 81645, truss: 21057, manpower: 45750 },
  Structure: { rental: 57625, buying: 4650, manpower: 30000 },
  Transport: { transport: 176000 },
  Lighting: { rental: 61780, power: 22000, manpower: 10200 },
  Fabric: { rental: 9595, fabric: 44981 },
};
const plActual = {
  Floral: { hasActuals: true, rental: 93284, florals: 27800, manpower: 29860, crewManpower: 29860, crewInHouse: 0, lateChargesTotal: 0, expenses: [], expenseTotal: 0, typedExpenseTotal: 0 },
  Tenting: { hasActuals: true, rental: 81645 + 30000, truss: 21057, manpower: 84300, crewManpower: 84300, crewInHouse: 4300, casualLabour: 14600, casualRows: [ops[5]], lateChargesTotal: 30000,
    expenses: [typed, food], expenseTotal: 4002, typedExpenseTotal: 600 },
  Structure: { hasActuals: true, rental: 57625, buying: 4650, manpower: 34490, crewManpower: 34490, crewInHouse: 0, purchaseRows: [purchase], purchaseTotal: 1200, expenses: [purchase], expenseTotal: 1200, typedExpenseTotal: 0 },
  Transport: { hasActuals: true, transport: 11700, expenses: [], expenseTotal: 0 },
  Lighting: { hasActuals: true, rental: 61780, power: 25125, manpower: 10200, crewManpower: 10200, crewInHouse: 0, expenses: [], expenseTotal: 0 },
  Fabric: { hasActuals: false, rental: 9595, fabric: 44981 },
};
const depts = ["Floral", "Tenting", "Structure", "Transport", "Lighting", "Fabric"];
const ctx = { depts, plDept, plActual, opsRows: [...ops, purchase, food], artificial: 53981, ops: { mandi: 27800, conveyance: 11700, genset: 25125 }, fmt };
const line = (key, c = ctx) => plCostLines(c).find((r) => r.key === key);

describe("P&L cost lines (owner 2026-12-28 note)", () => {
  it("rental: planned is the inventory rental alone, actual is IMS's Inventory blocked with the add-ons, the parts in the note (owner 2026-12-29)", () => {
    const noBills = { ...ctx, plActual: { ...plActual, Structure: { ...plActual.Structure, purchaseTotal: 0, purchaseRows: [] } } };
    const st = plDeptLine("rental", "Structure", noBills);
    // bought items are on the Buying line now (owner 2026-12-31), not in the rental
    expect(st).toMatchObject({ planned: 57625, actual: 57625 });
    expect(st.note).toBe("IMS has the same as Build");
    expect(plDeptLine("rental", "Fabric", ctx)).toMatchObject({ planned: 9595, actual: 54576, note: "IMS Inventory blocked ₹54,576: ₹9,595 rental + ₹44,981 truss cloth (Liza / curtains)" });
    expect(plDeptLine("rental", "Tenting", ctx).note).toBe("IMS Inventory blocked ₹1,32,702: ₹81,645 rental + ₹21,057 truss steel · + ₹30,000 changed in the last 48 hours");
    // truss / fabric / production have no lines of their own
    expect(plCostLines(ctx).map((r) => r.key)).not.toContain("truss");
  });

  it("items added on trucks at dispatch are in the rental actual, as IMS's Inventory blocked has them (owner 2026-12-28)", () => {
    const tr = { name: "Pearl mala", qty: 12, total: 10800, dept: "Lighting", where: "DL1MV7164 · Raju" };
    const c = { ...ctx, plActual: { ...plActual, Lighting: { ...plActual.Lighting, truckExtras: 10800, truckExtraRows: [tr] } } };
    const li = plDeptLine("rental", "Lighting", c);
    expect(li).toMatchObject({ planned: 61780, actual: 61780 + 10800 });
    expect(li.note).toBe("IMS Inventory blocked ₹72,580: ₹61,780 rental + ₹10,800 added on trucks");
    // the line's "how" no longer lists them - they have their own "added on trucks" button (owner 2026-12-31: "p&l pe chaiye tha")
    const h = plCostHow("rental", c);
    expect(h.items.some((i) => i.label.startsWith("Pearl mala"))).toBe(false);
    expect(h.itemsTitle).toBe(""); // Purchase bills are on the Buying line
    expect(h.lines.join(" ")).toContain('See "added on trucks" beside a department');
    // each department's row carries them for its "added on trucks" button beside its "how" (owner 2026-12-31: "how ke side mai add on truck krke dena tha")
    const lit = h.depts.find((r) => r.d === "Lighting");
    expect(lit.trucks).toEqual([{ label: "Pearl mala ×12", sub: "DL1MV7164 · Raju", amount: 10800 }]);
    expect(h.depts.filter((r) => r.d !== "Lighting").every((r) => r.trucks === undefined)).toBe(true); // no button without items ("ye tabhi aayega jab add on honge")
    expect(truckItemsOf("Lighting", { plActual: { Lighting: { truckExtraRows: [{ ...tr, rate: 900, status: "sent" }] } }, fmt })[0].sub).toBe("₹900 each · DL1MV7164 · Raju · sent");
    expect(plCostHow("florals", c).depts.every((r) => r.trucks === undefined)).toBe(true);
    const ui = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/PLCostHow.jsx"), "utf8");
    // both open in a modal, not a list under the row (owner 2026-12-31: "ye wale how ko click krke modal khulega na ki list niche")
    expect(ui).toContain('onClick={() => setModal({ d: r.d, kind: "trucks" })}');
    expect(ui).toContain('onClick={() => setModal({ d: r.d, kind: "how" })}');
    expect(ui).toContain("<TruckItems d={r.d} items={r.trucks || []} fmt={fmt} />");
    expect(ui).toContain("return createPortal(");
    expect(ui).toContain("{r.trucks?.length > 0 && (() => {");
  });

  it("what IMS's list holds beyond the income (Truss plan edits, ceiling / masking panels) is in the rental actual, not the planned (owner 2026-12-28)", () => {
    // Simran Tenting: ₹80,017 in income, Truss plan edited in IMS -> ₹77,737 in IMS's list
    const simran = { ...ctx, plDept: { ...plDept, Tenting: { rental: 57320, truss: 22697 } },
      plActual: { ...plActual, Tenting: { hasActuals: true, rental: 57320, truss: 22697, lateChargesTotal: 0, trussPlanGap: -2280 } } };
    const te = plDeptLine("rental", "Tenting", simran);
    expect(te).toMatchObject({ planned: 57320, actual: 77737 });
    expect(te.note).toBe("IMS Inventory blocked ₹77,737: ₹57,320 rental + ₹22,697 truss steel − ₹2,280 Truss plan changed in IMS");
    expect(plCostHow("rental", simran).lines.join(" ")).toContain("Truss plan changed in IMS: counted in Actual only");
    // a Custom ceiling panel the list prices but no income head carries (Kamal: ₹5,000 canopy)
    const panelRows = [{ name: "Ceiling Canopy", qty: 1, total: 5000, kind: "ceiling" }];
    const fc = { ...ctx, plActual: { ...plActual, Fabric: { ...plActual.Fabric, panels: 5000, panelRows } } };
    expect(plDeptLine("rental", "Fabric", fc)).toMatchObject({ planned: 9595, actual: 59576, note: "IMS Inventory blocked ₹59,576: ₹9,595 rental + ₹44,981 truss cloth (Liza / curtains) + ₹5,000 custom ceiling / masking panels" });
    const h = plCostHow("rental", fc);
    expect(h.items).toContainEqual({ label: "Ceiling Canopy ×1", sub: "custom ceiling panel · Fabric", amount: 5000 });
    expect(h.lines.join(" ")).toContain("Custom ceiling / masking panels: counted in Actual only");
    expect(plCostHow("rental", ctx).lines.join(" ")).not.toMatch(/Truss plan changed|Custom ceiling/);
  });

  it("the department table has a Total: planned without add-ons, actual with them, as the P&L line counts (owner 2026-12-29)", () => {
    const panelRows = [{ name: "Frill ceiling", qty: 12, total: 1200, kind: "ceiling" }];
    const c = { ...ctx, plActual: { ...plActual, Fabric: { ...plActual.Fabric, panels: 1200, panelRows } } };
    const h = plCostHow("rental", c);
    const line = plCostLines(c).find((r) => r.key === "rental");
    expect(h.deptTotal.planned).toBe(h.depts.reduce((s, r) => s + r.planned, 0));
    expect(h.deptTotal).toEqual({ planned: line.planned, actual: line.forTotal, delta: line.delta });
    expect(h.deptTotal.actual - plCostHow("rental", ctx).deptTotal.actual).toBe(1200);
    expect(h.deptTotal.planned).toBe(plCostHow("rental", ctx).deptTotal.planned);
    // one department: no Total row
    expect(plCostHow("rental", { ...c, depts: ["Fabric"] }).deptTotal).toBeNull();
  });

  it("Buying: Planned = the Buying tab's bought items, Actual = Ops Purchase bills, out of Inventory rental (owner 2026-12-31)", () => {
    // "do column aayenge actual and planned and actual mai aayega ops wala data and planned mai aayega [the Buying pill]"
    expect(line("buying")).toMatchObject({ label: "Buying", planned: 4650, actual: 1200, forTotal: 1200, delta: 1200 - 4650 });
    expect(plDeptLine("rental", "Structure", ctx)).toMatchObject({ planned: 57625, actual: 57625 }); // the bills are not in the rental
    expect(plCostHow("rental", ctx).items).toEqual([]);
    const h = plCostHow("buying", ctx);
    expect(h.items).toEqual([{ label: "rope (Purchase)", sub: "Structure · 8 Dec · Ajay", amount: 1200, bill: true }]);
    expect(h.depts).toEqual([expect.objectContaining({ d: "Structure", planned: 4650, actual: 1200, note: "Ops Purchase bills" })]);
    expect(h.modal).toEqual({ title: "Buying", planned: "bought items + print jobs", actual: "Ops Purchase bills" });
    // no bill yet: Actual blank, the total keeps the planned
    const noBills = { ...ctx, plActual: { ...plActual, Structure: { ...plActual.Structure, purchaseTotal: 0, purchaseRows: [] } } };
    expect(line("buying", noBills)).toMatchObject({ planned: 4650, actual: null, forTotal: 4650, delta: 0 });
    expect(plCostHow("buying", noBills).lines[1]).toBe("No Ops bill yet - the total uses Planned"); // simple (owner 2026-12-31: "han simple kar do")
  });

  it("florals / transport / power: IMS Planning planned, Ops bills actual", () => {
    expect(line("florals")).toMatchObject({ planned: 134640, actual: 27800, delta: 27800 - 134640 });
    expect(line("transport")).toMatchObject({ planned: 176000, actual: 11700 });
    expect(line("power")).toMatchObject({ planned: 22000, actual: 25125, delta: 3125 });
  });

  it("no Ops bill yet: actual blank, the total keeps the planned figure", () => {
    const c = { ...ctx, ops: {}, plActual: { ...plActual, Structure: { ...plActual.Structure, purchaseTotal: 0, purchaseRows: [] } } };
    expect(line("florals", c)).toMatchObject({ planned: 134640, actual: null, forTotal: 134640, delta: 0 });
    expect(plDeptLine("power", "Lighting", c).note).toBe("no Ops bill yet - planned used in the total");
    const h = plCostHow("transport", c);
    expect(h.depts[0]).toMatchObject({ d: "Transport", planned: 176000, actual: null, delta: 0 });
  });

  it("manpower: Planned = Build, Actual = In-house (Planning) + Vendor (Ops Casual Labour, ₹0 until paid) (owner 2026-12-30)", () => {
    const keys = plCostLines(ctx).map((r) => r.key);
    expect(keys).toContain("manpower");
    const v = plCostHow("manpower", ctx);
    expect(v.splitActual).toBe(true);
    // Tenting: Build 45,750; Planning 84,300 = 4,300 own staff + 80,000 vendor; Ops paid 14,600 -> Vendor 14,600 (the real pay)
    const te = v.depts.find((r) => r.d === "Tenting");
    expect(te).toMatchObject({ planned: 45750, actualInHouse: 4300, actualVendor: 14600, vendorFromOps: true, actual: 4300 + 14600, forTotal: 4300 + 14600, delta: 4300 + 14600 - 45750 });
    expect(te.note).toBe("Vendor paid via Ops · Planning ₹80,000");
    // Floral: no Ops bill yet -> Vendor ₹0 (owner 2026-12-30: "agar ops se nahi aaya bill toh zero hona chaiye vendor column mai")
    const fl = v.depts.find((r) => r.d === "Floral");
    expect(fl).toMatchObject({ planned: 20860, actualInHouse: 0, actualVendor: 0, vendorFromOps: false, actual: 0, delta: -20860 });
    expect(fl.note).toBe("No Ops bill yet · Planning ₹29,860");
    const l = line("manpower");
    const build = 20860 + 45750 + 30000 + 10200, vendor = 14600;
    expect(l).toMatchObject({ planned: build, actualInHouse: 4300, actualVendor: vendor, actual: 4300 + vendor, forTotal: 4300 + vendor, delta: 4300 + vendor - build });
    expect(l.actualInHouse + l.actualVendor).toBe(l.actual);
    expect(v.deptTotal).toMatchObject({ planned: build, actualInHouse: 4300, actualVendor: vendor, actual: l.actual, delta: l.delta });
    expect(v.items).toEqual([{ label: "truss labour (Casual Labour Expenses)", sub: "Tenting · 18 Dec · Ompal Sharma", amount: 14600, bill: true }]);
    expect(plCostHow("rental", ctx).splitActual).toBe(false);
    // a department IMS has nothing for keeps Build's figure in the total
    const c = { ...ctx, plActual: { ...plActual, Structure: undefined } };
    expect(plDeptLine("manpower", "Structure", c)).toMatchObject({ planned: 30000, actual: null, forTotal: 30000 });
    // Ops pay on a department with no crew in Planning still counts (Simran's Fabric)
    const f = { ...ctx, plActual: { ...plActual, Fabric: { crewManpower: 0, crewInHouse: 0, casualLabour: 5000 } } };
    expect(plDeptLine("manpower", "Fabric", f)).toMatchObject({ planned: 0, actualVendor: 5000, actual: 5000 });
    expect(plDeptLine("manpower", "Fabric", f).note).toBe("Vendor paid via Ops · Planning had none");
    expect(plCostHow("manpower", f).depts.map((r) => r.d)).toContain("Fabric");
  });

  it("on-site expenses: planned = typed in IMS, actual = those + Ops bills (Purchase is on Buying, not here)", () => {
    expect(line("expenses")).toMatchObject({ planned: 600, actual: 4002, delta: 3402 });
    const h = plCostHow("expenses", ctx);
    // one clean row per bill, grouped by the department that logged it (owner 2026-12-28: "dept wise dikha do")
    expect(h.items).toEqual([{ label: "Tea for crew", note: "", group: "Tenting", amount: 600 }, { label: "Food Expenses", note: "kaara farm expenese by sanjay", group: "Tenting", amount: 3402 }]);
    // Ops' note beside each bill, unless it only repeats the category
    const n = (description) => plCostHow("expenses", { ...ctx, plActual: { ...plActual, Tenting: { ...plActual.Tenting, expenses: [{ ...food, description }] } } }).items[0].note;
    expect(n("auto")).toBe(""); expect(n("food")).toBe(""); expect(n("  ")).toBe(""); expect(n("lunch  for 40 labour")).toBe("lunch for 40 labour");
    expect(h).toMatchObject({ itemsTitle: "On-site expenses logged", compact: true, itemsTotal: 4002 });
    // a food bill Furniture logged (the P&L counts it on Others) is under Furniture; groups follow the department order
    const others = { expenses: [{ ...food, department: "Others", loggedDept: "Furniture", amount: 1000 }, { ...food, department: "Others", loggedDept: "Floral", amount: 41000 }], expenseTotal: 42000, typedExpenseTotal: 0 };
    const moved = plCostHow("expenses", { ...ctx, depts: ["Floral", "Furniture", "Tenting", "Others"], plActual: { ...plActual, Others: others } });
    expect(moved.items.map((i) => `${i.group}: ${i.label} ${i.amount}`)).toEqual(["Floral: Food Expenses 41000", "Furniture: Food Expenses 1000", "Tenting: Tea for crew 600", "Tenting: Food Expenses 3402"]);
    expect(plCostHow("rental", ctx).compact).toBe(false);
    expect(h.depts.find((r) => r.d === "Tenting").note).toBe("₹600 typed in IMS + ₹3,402 Ops bills");
  });

  it("Commission: the deal's own commission until Ops logs a commission bill, then Ops' figure only (owner 2026-12-28)", () => {
    const c = (opsCommission, extraOps = []) => ({ ...ctx, opsRows: [...ctx.opsRows, ...extraOps], commission: { planned: 250000, ops: opsCommission } });
    const none = plCostLines(c(0)).find((r) => r.key === "commission");
    expect(none).toMatchObject({ label: "Commission", planned: 250000, actual: null, forTotal: 250000, delta: 0 });
    expect(plCostHow("commission", c(0)).lines).toEqual(["From Deal Check: the deal's commission as the Commission tab has it (each venue's % from IMS, or the amount set there). No commission bill in Ambria Ops yet - once one is logged, it is used instead."]);
    const bill = { department: "Others", loggedDept: "Others", category: "Commission On Decor", description: "commission", amount: 240000, date: "2026-12-20", loggedBy: "Ajay" };
    const paid = plCostLines(c(240000, [bill])).find((r) => r.key === "commission");
    expect(paid).toMatchObject({ planned: 250000, actual: 240000, forTotal: 240000, delta: -10000 });
    const h = plCostHow("commission", c(240000, [bill]));
    expect(h.items).toEqual([{ label: "Commission On Decor", sub: "Others · 20 Dec · Ajay", amount: 240000, bill: true }]);
    expect(h.depts).toEqual([]);
    expect(h.lines).toEqual(["From Ambria Ops: the commission bill logged there. Deal Check's own commission (₹2,50,000) is not used."]);
    // after On-site expenses, and in the project cost
    const all = plCostLines(c(240000, [bill]));
    const keys = all.map((r) => r.key);
    expect(keys.indexOf("commission")).toBe(keys.indexOf("expenses") + 1); // after On-site expenses (GYV, Buying follow)
    // no commission anywhere: no line
    expect(plCostLines(ctx).map((r) => r.key)).not.toContain("commission");
  });

  it("GYV: the GYV & Buffer tab's GYV fixed (5% of its base cost), no buffer (owner 2026-12-28: \"han gyv tab wala hi dikhao\")", () => {
    // Simran 1 Dec: GYV fixed ₹48,850 = 5% of the tab's base cost ₹9,77,000
    const c = { ...ctx, commission: { planned: 250000, ops: 0 }, gyv: { amount: 48850, base: 977000 } };
    const all = plCostLines(c);
    expect(all.find((r) => r.key === "gyv")).toMatchObject({ label: "GYV", planned: 48850, actual: 48850, forTotal: 48850, delta: 0 });
    expect(all.slice(-3).map((r) => r.key)).toEqual(["commission", "gyv", "buying"]); // Buying under GYV (owner 2026-12-31)
    expect(plCostHow("gyv", c).lines).toEqual(["The GYV & Buffer tab's GYV fixed: 5% of that tab's base cost (₹9,77,000). The 3% buffer is not added here."]);
    expect(plCostLines(ctx).map((r) => r.key)).not.toContain("gyv"); // none given: no line
  });

  it("the total is the sum of the lines; nothing counted twice", () => {
    const all = plCostLines(ctx);
    expect(all.map((r) => r.key)).toEqual(["rental", "florals", "transport", "power", "manpower", "expenses", "buying"]);
    // planned: each department's inventory rental alone; truss / cloth are add-ons in the actual
    expect(line("rental").planned).toBe(93284 + 81645 + 57625 + 61780 + 9595);
  });

  it("how: bills behind the lines and plain words for blank actuals", () => {
    expect(plCostHow("florals", ctx).items.map((i) => i.amount)).toEqual([22800, 5000]);
    expect(plCostHow("power", { ...ctx, opsRows: [] }).lines.join(" ")).toMatch(/No genset bill in Ambria Ops yet - Actual stays blank and the total uses the planned figure/);
    expect(plCostHow("manpower", ctx).lines.join(" ")).toMatch(/Labour Rates/);
  });

  it("labels: a description that only repeats the category falls back to the category", () => {
    expect(opsItemLabel({ category: "Real Flower Mandi", description: "mandi" })).toBe("Real Flower Mandi");
    expect(opsItemLabel({ label: "Tea for crew" })).toBe("Tea for crew");
  });

  it("Deal Check's breakdown reads these lines and totals", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8");
    expect(dc).toContain("const catTotals = plCostLines(plCtx);");
    expect(dc).toContain("const totActual = catTotals.reduce((s, r) => s + r.forTotal, 0);");
    expect(dc).toContain("{r.actual == null ? \"—\" : fmt(r.actual)}");
    expect(dc).toContain("const howKey = `pl:how:${r.key}`;");
    expect(dc).not.toContain("{!single && (");
    expect(dc).toContain("const crewInHouse = (crewSel || mpEdited) ? Math.min(mpCost, planningCrew(d, dd).inHouse) : 0;");
    expect(dc).toContain("da.truckExtras = (da.truckExtras || 0) + (Number(r.total) || 0);");
    // the separate "On-site expenses logged" list is gone (owner 2026-12-28: "on site exp logged hata do") - the line's "how" lists the bills
    expect(dc).not.toContain("On-site expenses logged (");
    // Ops commission bills are the Commission line, never an on-site expense too
    expect(dc).toContain("isCrewLabour(e) || isCommissionExpense(e)) return;");
    expect(dc).toContain("commission: { planned: dcCostRollup.commissionTotal || 0, ops: dcCostRollup.opsCommissionTotal || 0 }");
    // Commission shows one figure (what the total counts); its "how" says only where it comes from (owner 2026-12-28)
    expect(dc).toContain('const single = r.key === "commission" || r.key === "gyv";');
    expect(dc).toContain("print: { jobs: dcCostRollup.printBuy || [] }, fmt };");
    expect(dc).toContain("gyv: { amount: dcCostRollup.gyvFixed || 0, base: dcCostRollup.hasActuals ? (dcCostRollup.baseActual || 0) : (dcCostRollup.base || 0) }");
    expect(dc).toContain("{howOpen && <PLCostHow fmt={fmt} how={plCostHow(r.key, plCtx)} />}");
    expect(dc).toMatch(/gridColumn: "2 \/ span 2"[^\n]*\{fmt\(r\.forTotal\)\}/);
    const how = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/PLCostHow.jsx"), "utf8");
    expect(how).toContain("how.compact");
    expect(dc).toMatch(/const gaps = imsListGapsOf\(\{ sel, inventory: inv,/);
    expect(dc).toContain("Object.entries(gaps).forEach(([d, g]) => { if (deptActual[d]) Object.assign(deptActual[d], g); });");
    const studio = readFileSync(resolve(__dirname, "../../pages/studio/StudioApp.jsx"), "utf8");
    expect(studio).toContain("id: eo.id, deptInventory: (d.deptInventory && typeof d.deptInventory === \"object\") ? d.deptInventory : null, deptIncome:");
    // the Truss pill says it is steel + cloth (owner 2026-12-28), and so does the Truss tab's total
    expect(dc).toContain("steel + ₹${Math.round(truss - trussSteel).toLocaleString(\"en-IN\")} cloth (Liza / masking / curtains)`");
    const tt = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/tabs/DCTrussTab.jsx"), "utf8");
    expect(tt).toContain("= {fmtRs(fnSteel)} steel + {fmtRs(fnCloth)} cloth (Liza / masking / curtains)");
  });
});

// Inventory rental's per-department "how" (owner 2026-12-31: "isme how button dedo jisme breakdown dikhega kahan se kya aara")
describe("rentalDeptBreakdown - the items behind a department's rental figures", () => {
  const fmt = (n) => "₹" + Math.round(n).toLocaleString("en-IN");
  const deptInv = {
    Structure: [
      { name: "Gold chair", qty: 20, rentalQty: 20, unit: 1500, total: 30000, sub: "Chairs" },
      { name: "Round table", qty: 5, unit: 5000, total: 25000, sub: "Tables" },
      { name: "Kit part", qty: 2, unit: 100, total: 200, fromKit: "Lounge kit" },
      { name: "FOC rug", qty: 1, unit: 0, total: 0, foc: true },
      { name: "🖨 Print / signage", qty: 2, unit: 0, total: 4650, sub: "print", prodOrBuy: "buying" },
    ],
    Tenting: [
      { name: "Pillar 10ft", qty: 8, unit: 900, total: 7200, sub: "truss structure" },
      { name: "Platform", qty: 400, qtyUnit: "sqft", unit: 30, total: 12000, sub: "platform structure" },
    ],
    Fabric: [
      { name: "Liza (Old)", qty: 35, unit: 167, total: 5845, sub: "kg · z1" },
      { name: "Ivory curtain", qty: 4, unit: 500, total: 2000, sub: "Curtains", imsId: "I1" },
      { name: "Frill ceiling", qty: 12, unit: 100, total: 1200, customCeilingZone: "z1" },
    ],
  };
  const plDept = { Structure: { rental: 57625, buying: 4650 }, Tenting: { rental: 12000, truss: 7200 }, Fabric: { rental: 2000, fabric: 5845 }, Floral: { rental: 1000 } };

  it("groups the list into the rental (planned) and the add-ons, and squares each list to its figure", () => {
    const g = rentalDeptBreakdown("Structure", { plDept, plActual: { Structure: { rental: 57625, buying: 4650 } }, deptInv, fmt });
    expect(g.map((x) => [x.key, x.total, x.actualOnly])).toEqual([["rental", 57625, false]]); // bought items: the Buying line's own "how"
    const rental = g[0].items;
    expect(rental[0]).toMatchObject({ label: "Gold chair ×20", amount: 30000 });
    expect(rental[0].sub).toContain("₹1,500 each");
    expect(rental.find((i) => i.label.startsWith("Kit part")).sub).toContain("part of Lounge kit");
    expect(rental.some((i) => i.label.startsWith("FOC rug"))).toBe(false); // ₹0 lines are left out
    const adj = rental.find((i) => i.adjust);
    expect(adj.amount).toBe(57625 - 55200); // the list squared to Build's figure
    expect(rental.reduce((s, i) => s + i.amount, 0)).toBe(57625);
  });

  it("truss pieces go to Truss steel and Liza lines to Truss cloth; custom panels come from IMS's list, not Build's", () => {
    const t = rentalDeptBreakdown("Tenting", { plDept, plActual: { Tenting: { rental: 12000, truss: 7200 } }, deptInv, fmt });
    expect(t.map((x) => [x.key, x.total])).toEqual([["rental", 12000], ["truss", 7200]]);
    expect(t[0].items[0].label).toBe("Platform ×400 sqft");
    const f = rentalDeptBreakdown("Fabric", { plDept, plActual: { Fabric: { rental: 2000, fabric: 5845, panelRows: [{ name: "Frill ceiling", qty: 12, total: 1200, kind: "ceiling" }] } }, deptInv, fmt });
    expect(f.map((x) => [x.key, x.total, x.actualOnly])).toEqual([["rental", 2000, false], ["fabric", 5845, true], ["panels", 1200, true]]);
    expect(f[0].items.every((i) => !i.adjust)).toBe(true); // the Build panel row is not in the rental
  });

  it("trucks, a Truss plan edit and 48-hour changes are actual-only groups; bought items and Purchase bills are not here", () => {
    const a = { rental: 57625 + 900, buying: 4650, purchaseTotal: 5000, purchaseRows: [{ category: "Purchase", description: "Flex", amount: 5000 }],
      truckExtras: 800, truckExtraRows: [{ name: "Extra chair", qty: 4, total: 800, dept: "Structure" }], trussPlanGap: -2280, lateChargesTotal: 900,
      lateCharges: [{ name: "Sofa", qty: 1, total: 900, kind: "removed" }] };
    const g = rentalDeptBreakdown("Structure", { plDept, plActual: { Structure: a }, deptInv, fmt });
    expect(g.map((x) => [x.key, x.total])).toEqual([["rental", 57625], ["trucks", 800], ["trussplan", -2280], ["late", 900]]);
    expect(g[3].items[0].sub).toContain("removed");
    // the groups add up to the row's Actual (plDeptLine's: IMS's figure)
    const line = plDeptLine("rental", "Structure", { plDept, plActual: { Structure: a }, fmt });
    expect(g.reduce((s, x) => s + x.total, 0)).toBe(Math.round(line.actual));
  });

  it("Floral lists the artificial flowers in its rental; plCostHow puts the breakdown on rental rows only", () => {
    const g = rentalDeptBreakdown("Floral", { plDept, plActual: {}, deptInv, artificial: 1000, fmt });
    expect(g[0].items).toEqual([{ label: "Artificial flowers / greens", sub: "our own stock", amount: 1000 }]);
    const how = plCostHow("rental", { depts: ["Structure", "Tenting"], plDept, plActual: { Structure: { rental: 57625, buying: 4650 }, Tenting: { rental: 12000, truss: 7200 } }, deptInv, fmt });
    expect(how.depts.every((r) => Array.isArray(r.breakdown))).toBe(true);
    expect(plCostHow("florals", { depts: ["Floral"], plDept: { Floral: { florals: 10 } }, plActual: {}, fmt }).depts[0].breakdown).toBeUndefined();
  });
});
