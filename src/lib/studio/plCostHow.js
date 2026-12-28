// Deal Check → P&L → Project cost breakdown: the "how" under each cost line (owner 2026-12-22: "how button dedo isme taaki
// breakdown dikh jaye kese cost aayi kya add hua hai, kuch bhi confusing ni hona chaiye").
// Planned = Build's figure for the line; Actual = what IMS Planning has for it (owner 2026-12-27: "in planned column show the data
// from build and in actuals show the data from ims" - IMS figures on every line): the department's deptActual.
// Pure: given one cost line's key and the same rollup the breakdown itself reads, returns
//   { lines: [plain-English sentences: where planned and actual come from],
//     depts: [{ d, planned, actual, note }]   - the line split by department, the SAME rule the row's own total uses,
//     items: [{ label, sub, amount }], itemsTitle, itemsTotal - the Ops bills / expenses behind the actual }.
import { isMandiExpense, isConveyanceExpense, isGensetExpense } from "../ims/opsExpenses";

const NOT_LOGGED = "nothing logged yet - same as Build";
const SAME_AS_PLAN = new Set(["truss", "fabric", "buying", "production"]);
// what IMS's Inventory blocked tile counts besides the rental; the P&L folds them into the Inventory rental line (invHeld)
const INV_HELD = [["truss", "truss"], ["fabric", "Liza / curtains"], ["production", "production"], ["buying", "bought items"]];

// The P&L's Inventory rental line is IMS's Inventory blocked figure (owner 2026-12-28): each department's truss, fabric,
// production and buying fold into its rental, planned and actual, and keep their parts in invHeld (rentalOwn = the rental alone).
// Totals are unchanged - the amounts only move between lines - so those four have no lines of their own in the breakdown.
export function plFoldInvHeld(byDept = {}) {
  return Object.fromEntries(Object.entries(byDept).map(([d, b]) => {
    if (!b) return [d, b];
    const invHeld = Object.fromEntries(INV_HELD.map(([k]) => [k, Number(b[k]) || 0]));
    const held = INV_HELD.reduce((t, [k]) => t + invHeld[k], 0);
    const own = Number(b.rental) || 0;
    return [d, { ...b, ...Object.fromEntries(INV_HELD.map(([k]) => [k, 0])), rentalOwn: own, invHeld, rental: own + held }];
  }));
}

const fmtDay = (v) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ""));
  if (!m) return "";
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
};

// What the bill was for: Ops' description unless it only repeats the category ("mandi", "auto"), else the category.
export const opsItemLabel = (e) => {
  const desc = String(e?.description || e?.label || "").trim().replace(/\s+/g, " ");
  const cat = String(e?.category || "").trim();
  if (desc && !/^(auto|mandi)$/i.test(desc) && !cat.toLowerCase().includes(desc.toLowerCase())) return cat ? `${desc} (${cat})` : desc;
  return cat || desc || "Expense";
};
const opsItemSub = (e, homeDept) => [
  e?.loggedDept && e.loggedDept !== homeDept ? `logged by ${e.loggedDept}` : (e?.department || ""),
  fmtDay(e?.date),
  e?.loggedBy || "",
].filter(Boolean).join(" · ");
const toItems = (rows, homeDept) => rows.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, homeDept), amount: Number(e?.amount) || 0 }))
  .filter((i) => i.amount > 0);

export function plCostHow(key, { depts = [], plDept = {}, plActual = {}, opsRows = [], artificial = 0, mandiSource = null, fmt = (n) => String(n) } = {}) {
  const deptRows = depts.map((d) => {
    const a = plActual[d];
    if (key === "expenses") {
      const actual = a?.hasActuals ? (Number(a.expenseTotal) || 0) : 0;
      return { d, planned: 0, actual, note: "" };
    }
    const planned = Number(plDept[d]?.[key]) || 0;
    // Crew is Planning's for every department, logged or not (deptActual.manpower) - the same rule as the P&L line.
    const crewLine = key === "manpower" && !!a;
    const actual = a ? (Number(a[key]) || 0) : planned;
    let note = "";
    if (crewLine) {
      // a.manpower = the larger of Planning's crew and the dihari Ops paid (Casual Labour is that crew's dihari, never added on top)
      const crew = Number(a.crewManpower ?? a.manpower) || 0;
      const cas = Number(a.casualLabour) || 0;
      const over = Number(a.casualOver) || 0;
      note = [Math.round(crew) === Math.round(planned) ? (planned > 0 ? "crew same as Build" : "") : "crew as in Planning",
        over > 0 ? `+ ${fmt(over)} dihari paid beyond it` : cas > 0 ? `${fmt(cas)} of it paid through Ops` : ""].filter(Boolean).join(" · ");
    }
    else if (key === "rental") {
      // The line is IMS's Inventory blocked figure (owner 2026-12-28: "idhar bhi count pura dikhao na total mai"): the rental plus
      // the department's truss, Liza / curtains, production and bought items (DepartmentOpsTab income.invInIncome), folded in by
      // Deal Check as invHeld. The note names the parts so the full figure is never a mystery.
      const src = a || plDept[d] || {};
      const held = INV_HELD.map(([h, label]) => [Number(src.invHeld?.[h]) || 0, label]).filter(([v]) => v > 0);
      const late = Number(a?.lateChargesTotal) || 0;
      const own = Number(src.rentalOwn ?? src.rental) || 0;
      note = [held.length ? `${fmt(own - late)} rental + ${held.map(([v, label]) => `${fmt(v)} ${label}`).join(" + ")}` : "",
        late > 0 ? `+ ${fmt(late)} changed in the last 48 hours` : ""].filter(Boolean).join(" ") || (a?.hasActuals ? "no late changes" : (planned > 0 ? NOT_LOGGED : ""));
    }
    else if (!a?.hasActuals) note = planned > 0 ? NOT_LOGGED : "";
    else if (SAME_AS_PLAN.has(key)) note = "same as plan";
    else if (Math.round(actual) === Math.round(planned)) note = "same as plan";
    return { d, planned, actual, note };
  }).filter((r) => r.planned > 0 || r.actual > 0);

  const plannedAll = deptRows.reduce((s, r) => s + r.planned, 0);
  let lines = [];
  let items = [];
  let itemsTitle = "";

  if (key === "rental") {
    lines = [
      "Each department's figure is IMS's Inventory blocked: the inventory rental plus that department's truss, Liza / curtains, production and bought items.",
      "Planned: as Build has it.",
      "Actual: as IMS has it - the same, plus items removed, cut or swapped out in the 48 hours before an event (from 28 Dec 2026). That stock was already held for the deal, so it is still billed.",
      "Each of those items is listed under \"Changed in the 48 hours before the event\" below.",
      // the artificial flowers are our own stock and sit here, not under Florals (QA RC-299, 2026-12-24)
      ...(artificial > 0 ? [`Includes the artificial flowers (${fmt(artificial)}) from our own stock, planned and actual - they are counted here, not under Florals.`] : []),
    ];
  } else if (SAME_AS_PLAN.has(key)) {
    lines = ["IMS has the same figure as Build - nothing is logged against it after the event."];
  } else if (key === "florals") {
    const mandi = opsRows.filter(isMandiExpense);
    if (mandiSource === "ops" && mandi.length) {
      lines = [
        `Actual: the real mandi bills logged in Ambria Ops (${mandi.length} bill${mandi.length === 1 ? "" : "s"}).`,
        `They replace the planned florals (${fmt(plannedAll)}); the plan is not added on top.`,
        ...(artificial > 0 ? [`Artificial flowers (${fmt(artificial)}) come from our own stock: they are under Inventory rental, not here.`] : []),
      ];
      items = toItems(mandi, "Floral");
      itemsTitle = "Mandi bills from Ops";
    } else if (mandiSource === "ims") {
      lines = [
        "Actual: the mandi list typed in IMS Dept Ops (Ops has no mandi bill for this deal yet).",
        `It replaces the planned florals (${fmt(plannedAll)}); the plan is not added on top.`,
        ...(artificial > 0 ? [`Artificial flowers (${fmt(artificial)}) come from our own stock: they are under Inventory rental, not here.`] : []),
      ];
    } else {
      lines = ["No mandi bill logged yet, so the planned florals are used.", ...(artificial > 0 ? ["Real flowers only: the artificial flowers from our own stock are under Inventory rental."] : [])];
    }
  } else if (key === "transport") {
    const conv = opsRows.filter(isConveyanceExpense);
    if (conv.length) {
      lines = [
        `Actual: the vehicle bills from Ambria Ops (Conveyance & Cartage, Rental Transport) - every department's, counted once here (${conv.length} bill${conv.length === 1 ? "" : "s"}).`,
        `They replace the planned trucks (${fmt(plannedAll)}); the plan is not added on top.`,
        "Police expenses are not in this line - they are under On-site expenses.",
      ];
      items = toItems(conv, "Transport");
      itemsTitle = "Vehicle bills from Ops";
    } else {
      lines = ["No vehicle bill from Ops yet, so the planned trucks are used."];
    }
  } else if (key === "power") {
    const gen = opsRows.filter(isGensetExpense);
    if (gen.length) {
      lines = [
        `Actual: the Rental Genset bills from Ambria Ops (${gen.length} bill${gen.length === 1 ? "" : "s"}).`,
        `They replace the planned genset (${fmt(plannedAll)}); the plan is not added on top.`,
      ];
      items = toItems(gen, "Lighting");
      itemsTitle = "Genset bills from Ops";
    } else {
      lines = ["No genset bill from Ops yet, so the planned genset is used."];
    }
  } else if (key === "manpower") {
    lines = [
      "Planned: the crew in the Studio Build plan.",
      "Actual: the crew as IMS Planning → Dept Ops works it out - what each department head set there (shift counts, days, rates) and Planning's own crew per shift.",
      "Casual Labour paid through Ambria Ops is that crew's dihari, so it is not added again - only what was paid beyond a department's crew is.",
    ];
    const cas = depts.flatMap((d) => (plActual[d]?.casualRows || []).map((e) => ({ ...e, department: e?.department || d })));
    items = cas.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, e.department), amount: Number(e?.amount) || 0 })).filter((i) => i.amount > 0);
    itemsTitle = "Crew dihari paid through Ops";
  } else if (key === "expenses") {
    lines = [
      "Real spend logged after the event: Ambria Ops bills (except mandi, vehicles, genset and casual labour, which have their own lines above) and expenses typed in IMS Dept Ops.",
      "Nothing is planned for these, so all of it is added to the cost.",
    ];
    const all = depts.flatMap((d) => (plActual[d]?.hasActuals ? (plActual[d]?.expenses || []) : []).map((e) => ({ ...e, department: e?.department || d })));
    items = all.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, e.department), amount: Number(e?.amount) || 0 })).filter((i) => i.amount > 0);
    itemsTitle = "Expenses";
  }

  const itemsTotal = items.reduce((s, i) => s + i.amount, 0);
  return { lines, depts: deptRows, items, itemsTitle, itemsTotal };
}
