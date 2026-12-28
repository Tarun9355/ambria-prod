import { describe, it, expect, vi, afterEach } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  isConveyanceExpense, isMandiExpense, opsExpenseHome, rehomeOpsExpenses,
  fetchOpsExpensesHomed, peekOpsExpensesHomed, fetchOpsExpenses, isEntertainmentLine, isGensetExpense,
} from "./opsExpenses.js";

// Owner rules 2026-12-18 (P&L Dept Verify, Kamal Guest):
// - "Conveyance ko Transport mein daalna hai" - yes: every Conveyance & Cartage row counts under Transport.
// - "Mandi ka kharcha kahan se lena hai" - "ops se": Ops' flower-mandi rows are the Floral mandi actual, never also an expense.
// Owner 2026-12-21 (P&L Defect - Event Leak, defect 2) - "han": Ops' Conveyance & Cartage rows are the Transport actual and
// replace the planned trucks, never also an expense.

afterEach(() => vi.unstubAllGlobals());
const stubFetch = (byDept) => vi.stubGlobal("fetch", vi.fn(async (url) => {
  const d = new URL(url).searchParams.get("department");
  return { ok: true, json: async () => byDept[d] || [] };
}));
const DEPTS = ["Furniture", "Floral", "Structure", "Tenting", "Transport", "Lighting", "Fabric", "Others"];

describe("which Ops expense counts where", () => {
  it("spots conveyance and mandi by category, any case", () => {
    expect(isConveyanceExpense({ category: "Conveyance & Cartage" })).toBe(true);
    expect(isConveyanceExpense({ category: "cartage" })).toBe(true);
    expect(isConveyanceExpense({ category: "Fuel" })).toBe(false);
    expect(isMandiExpense({ category: "Real Flower Mandi" })).toBe(true);
    expect(isMandiExpense({ category: "Casual Labour" })).toBe(false);
    expect(isMandiExpense({})).toBe(false);
  });

  it("conveyance goes to Transport and mandi to Floral, whoever logged it; the rest stays put", () => {
    expect(opsExpenseHome({ category: "Conveyance & Cartage" }, "Floral")).toBe("Transport");
    expect(opsExpenseHome({ category: "Real Flower Mandi" }, "Fabric")).toBe("Floral");
    expect(opsExpenseHome({ category: "Casual Labour" }, "Lighting")).toBe("Lighting");
  });

  it("food and miscellaneous go to Others, whoever logged it - not the paying department's cost (owner 2026-12-27)", async () => {
    expect(opsExpenseHome({ category: "Food Expenses" }, "Structure")).toBe("Others");
    expect(opsExpenseHome({ category: "Food Expenses" }, "Others")).toBe("Others");
    expect(opsExpenseHome({ category: "Miscellaneous Expenses" }, "Structure")).toBe("Others");
    expect(opsExpenseHome({ category: "Casual Labour Expenses" }, "Structure")).toBe("Structure");
    expect(rehomeOpsExpenses([{ category: "Food Expenses", department: "Structure", amount: 600 }])[0]).toMatchObject({ department: "Others", loggedDept: "Structure" });
  });

  it("rehome keeps who logged it", () => {
    const [a, b] = rehomeOpsExpenses([
      { category: "Conveyance & Cartage", department: "Lighting", amount: 5500 },
      { category: "Casual Labour", department: "Lighting", amount: 900 },
    ]);
    expect(a).toMatchObject({ department: "Transport", loggedDept: "Lighting" });
    expect(b).toMatchObject({ department: "Lighting", loggedDept: "Lighting" });
    expect(rehomeOpsExpenses(null)).toEqual([]);
  });
});

describe("one department's Ops rows in IMS Dept Ops", () => {
  const t = [{ no: "70001", lmsDept: "Decor" }];
  const data = {
    Floral: [
      { allocationId: 11, category: "Real Flower Mandi", amount: 71730 },
      { allocationId: 12, category: "Conveyance & Cartage", amount: 5000 },
    ],
    Lighting: [
      { allocationId: 21, category: "Conveyance & Cartage", amount: 12500 },
      { allocationId: 22, category: "Casual Labour", amount: 900 },
    ],
    Transport: [{ allocationId: 31, category: "Police", amount: 8500 }],
  };

  it("Transport gets its own rows plus every department's conveyance", async () => {
    stubFetch(data);
    const rows = await fetchOpsExpensesHomed(t, "Transport", DEPTS);
    expect(rows.map((r) => r.allocationId).sort()).toEqual([12, 21, 31]);
    expect(rows.find((r) => r.allocationId === 21).loggedDept).toBe("Lighting");
  });

  it("the logging department no longer shows its conveyance", async () => {
    stubFetch(data);
    const rows = await fetchOpsExpensesHomed(t, "Lighting", DEPTS);
    expect(rows.map((r) => r.allocationId)).toEqual([22]);
  });

  it("food and miscellaneous leave the department that paid and shows under Others (owner 2026-12-27)", async () => {
    const food = { Structure: [{ allocationId: 41, category: "Food Expenses", amount: 600 }, { allocationId: 42, category: "Miscellaneous Expenses", amount: 500 }, { allocationId: 43, category: "Casual Labour Expenses", amount: 160 }], Others: [{ allocationId: 51, category: "Police", amount: 300 }] };
    stubFetch(food);
    expect((await fetchOpsExpensesHomed(t, "Structure", DEPTS)).map((r) => r.allocationId)).toEqual([43]);
    stubFetch(food);
    const others = await fetchOpsExpensesHomed(t, "Others", DEPTS);
    expect(others.map((r) => r.allocationId).sort()).toEqual([41, 42, 51]);
    expect(others.find((r) => r.allocationId === 41).loggedDept).toBe("Structure");
  });

  it("Floral keeps its mandi, loses its conveyance", async () => {
    stubFetch(data);
    const rows = await fetchOpsExpensesHomed(t, "Floral", DEPTS);
    expect(rows.map((r) => r.allocationId)).toEqual([11]);
  });

  it("peek gives the same homed rows from the session cache", async () => {
    stubFetch(data);
    await fetchOpsExpensesHomed(t, "Transport", DEPTS);
    expect(peekOpsExpensesHomed(t, "Transport", DEPTS).map((r) => r.allocationId).sort()).toEqual([12, 21, 31]);
    expect(peekOpsExpensesHomed([{ no: "79999", lmsDept: "Decor" }], "Transport", DEPTS)).toBeNull();
  });
});

describe("wired into Deal Check, Studio and IMS", () => {
  const src = (p) => readFileSync(resolve(__dirname, p), "utf8").replace(/\r\n/g, "\n");
  const dc = src("../../pages/studio/dealcheck/DealCheckOverlay.jsx");
  const studio = src("../../pages/studio/StudioApp.jsx");
  const ims = src("../../pages/ims/DepartmentOpsTab.jsx");

  it("Deal Check takes mandi from Ops first and never counts those rows again as an expense", () => {
    expect(dc).toContain("const actualMandi = opsMandiTotal > 0 ? opsMandiTotal : (Number(aDeptOps?.Floral?.realMandi) || 0);");
    expect(dc).toContain("if (!d || isMandiExpense(e) || isConveyanceExpense(e) || isGensetExpense(e) || isCrewLabour(e) || isCommissionExpense(e)) return;"); // + Casual Labour -> Manpower (2026-12-27), commission -> its own line (2026-12-28)
    expect(dc).toContain("if (!isMandiExpense(e) && !isConveyanceExpense(e) && !isGensetExpense(e) && !isCrewLabour(e) && !isCommissionExpense(e)) actualExpenses +=");
  });

  it("Deal Check takes Power from the Ops Rental Genset first, instead of the planned genset plus the same genset as an expense", () => {
    expect(dc).toContain("const effGenset = opsGensetTotal > 0 ? opsGensetTotal : genset;");
    expect(dc).toContain("const powerActual = realPower > 0 ? realPower : planned.power;");
    expect(dc).toContain("transportActual + powerActual + crewActual");
    expect(dc).toContain("power: powerActual,");
    expect(dc).toContain("const baseActual = rentalActualAll + effFlorals + effTransport + effGenset + effManpower");
    expect(dc).toContain('label: "Power", value: dcCostRollup.effGenset,');
    expect(dc).not.toContain("power: planned.power,");
  });

  it("Deal Check takes Transport from Ops conveyance first, instead of the planned trucks plus the same trucks as an expense", () => {
    expect(dc).toContain("const effTransport = opsConveyanceTotal > 0 ? opsConveyanceTotal : transport;");
    expect(dc).toContain("const transportActual = realTransport > 0 ? realTransport : planned.transport;");
    expect(dc).toContain("planned.fabric + transportActual + powerActual");
    expect(dc).toContain("transport: transportActual,");
    expect(dc).toContain("const baseActual = rentalActualAll + effFlorals + effTransport + effGenset");
    expect(dc).toContain('{ icon: "🚚", label: "Transport",  value: effTransport,');
    expect(dc).not.toContain("planned.fabric + planned.transport + planned.power");
  });

  it("Deal Check works out the artificial part of florals and keeps it in rental, actual too", () => {
    // since RC-299 (2026-12-24) the artificial sits in rental; it stays in the actual once mandi is logged (owner 2026-12-27)
    expect(dc).toContain("const art = Math.max(0, Math.min(fl, Number(fc.totalArtificial) || 0));");
    expect(dc).toContain("florals += fl - art; byFn[fi].florals += fl - art; rental += art;");
    expect(dc).toContain("const rentalActualAll = rental;");
    expect(dc).toContain("const florals = realMandi > 0 ? floralsWithMandi(planned.florals) : planned.florals;");
    expect(dc).toContain("const effFlorals = floralsWithMandi(florals);");
  });

  it("Studio homes the Ops rows before Deal Check reads them", () => {
    expect(studio).toContain("setDcOpsExpenses(rehomeOpsExpenses(byDept.flat()));");
  });

  it("IMS Dept Ops shows homed rows and does not add the mandi list on top of Ops mandi", () => {
    expect(ims).toContain("fetchOpsExpensesHomed(contractNos, dept, DEPTS)");
    expect(ims).toContain('const mandiSpend = dept === "Floral" && !(opsMandiTotal > 0) ? mandiGrandTotal : 0;');
  });
});

describe("floral actual sum (Kamal Guest numbers)", () => {
  // Mirror of floralsWithMandi in DealCheckOverlay: once mandi is logged it is the whole Florals actual - the artificial
  // flowers from our own stock are not carried in (owner 2026-12-21: "Artificial hata do", actual = Ops data only).
  const floralsWithMandi = (actualMandi, planned) => (actualMandi > 0 ? actualMandi : planned);
  it("Ops mandi ₹71,730 is the Florals actual; artificial ₹53,981 is not added; planned ₹1,34,640 stands in until mandi", () => {
    expect(floralsWithMandi(71730, 134640)).toBe(71730);
    expect(floralsWithMandi(0, 134640)).toBe(134640);
  });
  it("Deal Check no longer adds the artificial part to the mandi actual", () => {
    const dc = readFileSync(resolve(__dirname, "../../pages/studio/dealcheck/DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");
    expect(dc).toContain("const floralsWithMandi = (plannedFlorals) => (actualMandi > 0 ? actualMandi : plannedFlorals);");
    expect(dc).not.toContain("actualMandi + Math.min(floralsArtificial");
    expect(dc).toContain("(own stock) not counted");
  });
});

describe("transport actual (owner 2026-12-21)", () => {
  // Mirror of DealCheckOverlay: Ops conveyance replaces the planned trucks; other Ops rows stay on-site expenses.
  const rollup = (plannedTrucks, opsRows) => {
    const conv = opsRows.filter(isConveyanceExpense).reduce((s, e) => s + e.amount, 0);
    const transport = conv > 0 ? conv : plannedTrucks;
    const expenses = opsRows.filter((e) => !isConveyanceExpense(e) && !isMandiExpense(e)).reduce((s, e) => s + e.amount, 0);
    return { transport, expenses, total: transport + expenses };
  };
  const rows = [
    { category: "Conveyance & Cartage", amount: 38000 },
    { category: "Conveyance & Cartage", amount: 4500 },
    { category: "Police Expenses", amount: 800 },
    { category: "Real Flower Mandi", amount: 22800 },
  ];
  it("the trucks are counted once: Ops conveyance replaces the planned ₹1,76,000", () => {
    expect(rollup(176000, rows)).toEqual({ transport: 42500, expenses: 800, total: 43300 });
  });
  it("with no Ops conveyance the planned trucks stand in", () => {
    expect(rollup(176000, rows.slice(2))).toEqual({ transport: 176000, expenses: 800, total: 176800 });
  });
});

describe("power actual (QA, P&L Defect - Kamal, 2026-12-21)", () => {
  it("spots a Rental Genset row by category, nothing else", () => {
    expect(isGensetExpense({ category: "Rental Genset" })).toBe(true);
    expect(isGensetExpense({ category: "rental genset" })).toBe(true);
    expect(isGensetExpense({ category: "Casual Labour Expenses" })).toBe(false);
    expect(isGensetExpense({})).toBe(false);
  });
  it("a genset row stays in the department that logged it (IMS Dept Ops is unchanged)", () => {
    expect(opsExpenseHome({ category: "Rental Genset" }, "Lighting")).toBe("Lighting");
  });
  // Mirror of DealCheckOverlay: the Ops genset bill replaces the planned genset; it is not also an on-site expense.
  const rollup = (plannedGenset, opsRows) => {
    const g = opsRows.filter(isGensetExpense).reduce((s, e) => s + e.amount, 0);
    const power = g > 0 ? g : plannedGenset;
    const expenses = opsRows.filter((e) => !isConveyanceExpense(e) && !isMandiExpense(e) && !isGensetExpense(e)).reduce((s, e) => s + e.amount, 0);
    return { power, expenses, total: power + expenses };
  };
  // Kamal's Lighting rows in Ops: Rental Genset ₹25,125 and Casual Labour ₹37,100.
  const kamal = [
    { category: "Rental Genset", amount: 25125 },
    { category: "Casual Labour Expenses", amount: 5600 },
    { category: "Casual Labour Expenses", amount: 12600 },
    { category: "Casual Labour Expenses", amount: 12600 },
    { category: "Casual Labour Expenses", amount: 6300 },
  ];
  it("the genset is counted once: Ops ₹25,125 replaces the planned ₹22,000", () => {
    expect(rollup(22000, kamal)).toEqual({ power: 25125, expenses: 37100, total: 62225 });
  });
  it("with no Ops genset the planned genset stands in", () => {
    expect(rollup(22000, kamal.slice(1))).toEqual({ power: 22000, expenses: 37100, total: 59100 });
  });
});

describe("Entertainment never reaches Decor (owner 2026-12-21)", () => {
  it("spots a line from an Entertainment contract, or an AEE expense type", () => {
    expect(isEntertainmentLine({ eventLmsDepartment: "Entertainment" })).toBe(true);
    expect(isEntertainmentLine({ eventLmsDepartment: "entertainment" })).toBe(true);
    expect(isEntertainmentLine({ expenseSubTypeName: "AEE-Real Flower Mandi" })).toBe(true);
    expect(isEntertainmentLine({ eventLmsDepartment: "Decor" })).toBe(false);
    expect(isEntertainmentLine({ eventLmsDepartment: "Venue" })).toBe(false);
    expect(isEntertainmentLine({ expenseSubTypeName: "FLR-Conveyance & Cartage" })).toBe(false);
    expect(isEntertainmentLine({})).toBe(false);
  });

  it("fetchOpsExpenses drops them; Venue and rows without the field stay", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [
      { allocationId: 1, amount: 38000, eventLmsDepartment: "Entertainment", eventContractNo: "00313" },
      { allocationId: 2, amount: 2000, expenseSubTypeName: "AEE-Real Flower Mandi" },
      { allocationId: 3, amount: 5500, eventLmsDepartment: "Decor" },
      { allocationId: 4, amount: 9000, eventLmsDepartment: "Venue" },
      { allocationId: 5, amount: 800 },
    ] })));
    const rows = await fetchOpsExpenses("00342", "Decor", "Transport");
    expect(rows.map((r) => r.allocationId)).toEqual([3, 4, 5]);
  });
});

describe("Deal Check 'Actually spent' = IMS Planning's Actual cost (owner ask 2026-12-21)", () => {
  const src = (p) => readFileSync(resolve(__dirname, p), "utf8").replace(/\r\n/g, "\n");
  const dc = src("../../pages/studio/dealcheck/DealCheckOverlay.jsx");
  const ims = src("../../pages/ims/DepartmentOpsTab.jsx");
  it("IMS still works Actual cost out as mandi list (no Ops mandi) + typed + Ops rows", () => {
    expect(ims).toContain('const mandiSpend = dept === "Floral" && !(opsMandiTotal > 0) ? mandiGrandTotal : 0;');
    expect(ims).toContain("const actualCost = mandiSpend + expenseTotal;");
    expect(ims).toContain("const expenseTotal = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) + opsExpenseTotal;");
  });
  it("Deal Check adds up the same three parts per department and shows them", () => {
    expect(dc).toContain("const ops = (dcOpsExpenses || []).filter(e => e?.department === d).reduce(");
    expect(dc).toContain("const typed = (Array.isArray(aDeptOps?.[d]?.expenses) ? aDeptOps[d].expenses : []).reduce(");
    expect(dc).toContain('const mandiList = d === "Floral" && !(opsMandiTotal > 0) ? (Number(aDeptOps?.Floral?.realMandi) || 0) : 0;');
    // the "Actually spent · as in Planning" card is gone from the P&L (owner 2026-12-28: "remove this also"); the figures stay in the rollup
    expect(dc).not.toContain("Actually spent · as in Planning");
  });
  // Mirror of both: Kamal's Transport after the Entertainment filter = conveyance ₹55,200 + police ₹800.
  it("Kamal Transport: ₹56,000 on both screens", () => {
    const rows = rehomeOpsExpenses([
      { category: "Conveyance & Cartage", department: "Lighting", amount: 30000 },
      { category: "Conveyance & Cartage", department: "Floral", amount: 25200 },
      { category: "Police Expenses", department: "Transport", amount: 800 },
      { category: "Casual Labour Expenses", department: "Lighting", amount: 5600 },
    ]);
    const spent = (d) => rows.filter((e) => e.department === d).reduce((t, e) => t + e.amount, 0);
    expect(spent("Transport")).toBe(56000);
    expect(spent("Lighting")).toBe(5600);
  });
});

// QA S-3 (2026-12-23, owner "han dono kar do fix"): a Rental Transport bill (e.g. the ₹400 auto_default
// share of expense 6746 "9 Bahar ki gadi") is a vehicle bill too - it counts on the Transport line with
// the Conveyance & Cartage rows, not as an on-site expense of whoever logged it.
describe("Rental Transport is a vehicle bill (QA S-3)", () => {
  it("counts as conveyance and homes to Transport", () => {
    expect(isConveyanceExpense({ category: "Rental Transport" })).toBe(true);
    expect(isConveyanceExpense({ category: "TRN-Rental Transport" })).toBe(true);
    expect(opsExpenseHome({ category: "Rental Transport" }, "Others")).toBe("Transport");
    expect(rehomeOpsExpenses([{ category: "Rental Transport", amount: 400, department: "Others" }])[0])
      .toMatchObject({ department: "Transport", loggedDept: "Others" });
  });
  it("does not pull in genset rentals or other rentals", () => {
    expect(isConveyanceExpense({ category: "Rental Genset" })).toBe(false);
    expect(isConveyanceExpense({ category: "Rental Furniture" })).toBe(false);
    expect(opsExpenseHome({ category: "Rental Genset" }, "Lighting")).toBe("Lighting");
  });
});

// QA S-4 (2026-12-23): a failed Ops request used to return [] silently, so Deal Check showed the plan and
// read as a loss. fetchOpsExpenses now tells the caller through opts.onFail, and Deal Check says so.
describe("fetchOpsExpenses reports a failed request (QA S-4)", () => {
  it("calls onFail on a bad status, a non-list body or a network error - and not on success", async () => {
    const onFail = vi.fn();
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => [] })));
    expect(await fetchOpsExpenses("00581", "Decor", "Floral", { onFail })).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => ({ error: "x" }) })));
    expect(await fetchOpsExpenses("00581", "Decor", "Floral", { onFail })).toEqual([]);
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await fetchOpsExpenses("00581", "Decor", "Floral", { onFail })).toEqual([]);
    expect(onFail).toHaveBeenCalledTimes(3);
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => [{ allocationId: 1, amount: 10 }] })));
    expect(await fetchOpsExpenses("00581", "Decor", "Floral", { onFail })).toHaveLength(1);
    expect(onFail).toHaveBeenCalledTimes(3);
  });
  it("works without opts, as before", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, json: async () => [] })));
    expect(await fetchOpsExpenses("00581", "Decor", "Floral")).toEqual([]);
  });
  it("Studio tracks the status and Deal Check shows it on P&L and GYV with Retry", () => {
    const rd = (p) => readFileSync(resolve(__dirname, p), "utf8").replace(/\r\n/g, "\n");
    const app = rd("../../pages/studio/StudioApp.jsx");
    const dc = rd("../../pages/studio/dealcheck/DealCheckOverlay.jsx");
    const note = rd("../../pages/studio/dealcheck/OpsStatusNote.jsx");
    expect(app).toContain('setDcOpsStatus("loading");');
    expect(app).toContain("fetchOpsExpensesFor(contractNos, d, { onFail: () => { failed += 1; } })");
    expect(app).toContain('setDcOpsStatus(failed ? "partial" : "ok");');
    expect(app).toContain("dcOpsExpenses, dcOpsStatus, refreshDcOpsExpenses,");
    expect(dc).toContain('{(dcActiveTab === "pl" || dcActiveTab === "gyv") && <OpsStatusNote status={dcOpsStatus} onRetry={refreshDcOpsExpenses} />}');
    expect(note).toContain('if (status !== "loading" && status !== "partial") return null;');
  });
});
