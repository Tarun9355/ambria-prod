// Deal Check → P&L → Project cost breakdown: each cost line's Planned / Actual, and the "how" under it (owner 2026-12-22: "how
// button dedo isme taaki breakdown dikh jaye kese cost aayi kya add hua hai, kuch bhi confusing ni hona chaiye").
// Where each line's figures come from (owner 2026-12-28, P&L note):
//   Inventory rental, Truss, Fabric, Production   planned = Build                actual = IMS Planning (rental with late changes)
//   Florals, Buying, Transport, Power / genset    planned = IMS Planning         actual = Ambria Ops bills (mandi, Purchase,
//                                                                                          Conveyance & Cartage, Rental Genset)
//   Manpower · in-house                           planned = Planning's own staff actual = the same (Ops has no bills for them)
//   Manpower · vendor                             planned = Planning's vendor crew actual = Casual Labour paid through Ops
//   On-site expenses                              planned = typed in IMS Dept Ops actual = those + the other Ops bills
// A line whose Ops bill is not logged yet reads "—" and the total uses its planned figure, so a missing bill never looks like a
// saving ("Actual blank, total uses planned").
// Pure: plCostLines(ctx) gives the breakdown's rows; plCostHow(key, ctx) the "how" for one of them, split by department with the
// SAME rule (plDeptLine), plus the Ops bills behind it.
import { isMandiExpense, isConveyanceExpense, isGensetExpense, isPurchaseExpense } from "../ims/opsExpenses";

export const PL_LINES = [
  ["rental", "📦", "Inventory rental"], ["truss", "🏗️", "Truss"], ["fabric", "🧵", "Fabric / draping"], ["production", "🏭", "Production"],
  ["florals", "🌸", "Florals (mandi)"], ["buying", "🛒", "Buying"], ["transport", "🚚", "Transport"], ["power", "⚡", "Power / genset"],
  ["mpInHouse", "🏠", "Manpower · in-house"], ["mpVendor", "👷", "Manpower · vendor"], ["expenses", "🧾", "On-site expenses"],
];
const BUILD_LINES = new Set(["rental", "truss", "fabric", "production"]);
// the Ops bill that is each line's actual, and the one department it lands on (where the plan carries it)
const OPS_LINE = { florals: ["mandi", "Floral"], transport: ["conveyance", "Transport"], power: ["genset", "Lighting"] };
// what IMS's Inventory blocked tile counts besides the rental, and the line each sits on here
const INV_HELD = [["truss", "truss (Truss line)"], ["fabric", "Liza / curtains (Fabric line)"], ["production", "production (Production line)"], ["buying", "bought items (Buying line)"]];
const NO_BILL = "no Ops bill yet - planned used in the total";

const num = (v) => Number(v) || 0;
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
const toItems = (rows, homeDept) => rows.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, homeDept ?? e?.department) , amount: num(e?.amount) }))
  .filter((i) => i.amount > 0);

// One line, one department: { planned, actual (null = no Ops bill yet), forTotal (what the total counts), note }.
// plDept = Build's split (artificial flowers already under rental); plActual = deptActual as IMS Planning has it;
// ops = the deal's Ops bill totals { mandi, conveyance, genset }.
export function plDeptLine(key, d, { plDept = {}, plActual = {}, ops = {}, fmt = (n) => String(n) } = {}) {
  const b = plDept[d] || {};
  const a = plActual[d];
  if (BUILD_LINES.has(key)) {
    const planned = num(b[key]);
    const actual = a ? num(a[key]) : planned;
    let note = "";
    if (key === "rental") {
      const late = num(a?.lateChargesTotal);
      const held = INV_HELD.map(([h, label]) => [num(a?.[h] ?? b[h]), label]).filter(([v]) => v > 0);
      note = [late > 0 ? `+ ${fmt(late)} changed in the last 48 hours` : "",
        held.length ? `IMS Inventory blocked ${fmt(actual + held.reduce((t, [v]) => t + v, 0))}: + ${held.map(([v, label]) => `${fmt(v)} ${label}`).join(", ")}` : ""].filter(Boolean).join(" · ");
    }
    if (!note && Math.round(actual) === Math.round(planned) && planned > 0) note = "IMS has the same as Build";
    return { planned, actual, forTotal: actual, note };
  }
  if (OPS_LINE[key]) {
    const [opsKey, home] = OPS_LINE[key];
    const planned = num(b[key]);
    const bill = d === home ? num(ops[opsKey]) : 0;
    const actual = bill > 0 ? bill : null;
    return { planned, actual, forTotal: actual ?? planned, note: actual == null ? (planned > 0 ? NO_BILL : "") : "Ops bills" };
  }
  if (key === "buying") {
    const planned = num(b.buying);
    const bill = num(a?.purchaseTotal);
    const actual = bill > 0 ? bill : null;
    return { planned, actual, forTotal: actual ?? planned, note: actual == null ? (planned > 0 ? NO_BILL : "") : "Ops Purchase bills" };
  }
  if (key === "mpInHouse") {
    const v = num(a?.crewInHouse);
    return { planned: v, actual: v, forTotal: v, note: v > 0 ? "our own staff, as split in Planning" : "" };
  }
  if (key === "mpVendor") {
    const crew = a ? num(a.crewManpower ?? a.manpower) : num(b.manpower);
    const planned = Math.max(0, crew - num(a?.crewInHouse));
    const paid = num(a?.casualLabour);
    const actual = paid > 0 ? paid : null;
    return { planned, actual, forTotal: actual ?? planned, note: actual == null ? (planned > 0 ? NO_BILL : "") : "Casual Labour paid through Ops" };
  }
  if (key === "expenses") {
    const typed = num(a?.typedExpenseTotal);
    const opsBills = Math.max(0, num(a?.expenseTotal) - typed - num(a?.purchaseTotal));
    const actual = typed + opsBills;
    return { planned: typed, actual, forTotal: actual, note: [typed > 0 ? `${fmt(typed)} typed in IMS` : "", opsBills > 0 ? `${fmt(opsBills)} Ops bills` : ""].filter(Boolean).join(" + ") };
  }
  return { planned: 0, actual: 0, forTotal: 0, note: "" };
}

// The breakdown's rows: [{ key, icon, label, planned, actual (null = nothing logged on any department), forTotal, delta }].
// delta = forTotal - planned, so a department with no bill yet adds nothing to it.
export function plCostLines(ctx = {}) {
  const depts = ctx.depts || [];
  return PL_LINES.map(([key, icon, label]) => {
    let planned = 0, forTotal = 0, logged = false;
    depts.forEach((d) => {
      const r = plDeptLine(key, d, ctx);
      planned += r.planned; forTotal += r.forTotal;
      if (r.actual != null && r.actual > 0) logged = true;
    });
    return { key, icon, label, planned, actual: logged ? forTotal : null, forTotal, delta: forTotal - planned };
  }).filter((r) => r.planned > 0 || r.forTotal > 0);
}

export function plCostHow(key, ctx = {}) {
  const { depts = [], plActual = {}, opsRows = [], artificial = 0, fmt = (n) => String(n) } = ctx;
  const deptRows = depts.map((d) => {
    const r = plDeptLine(key, d, ctx);
    return { d, planned: r.planned, actual: r.actual, delta: r.actual == null ? 0 : r.actual - r.planned, note: r.note };
  }).filter((r) => r.planned > 0 || (r.actual || 0) > 0);

  let lines = [];
  let items = [];
  let itemsTitle = "";
  const billLines = (what, rows, label) => rows.length
    ? [`Actual: the ${what} bills logged in Ambria Ops (${rows.length} bill${rows.length === 1 ? "" : "s"}). They replace the plan; it is not added on top.`]
    : [`No ${label} bill in Ambria Ops yet - Actual stays blank and the total uses the planned figure.`];

  if (key === "rental") {
    lines = [
      "Planned: the inventory rental this deal books, as Build has it.",
      "Actual: as IMS Planning has it - the same rental, plus items removed, cut or swapped out in the 48 hours before an event (from 28 Dec 2026). That stock was already held for the deal, so it is still billed.",
      "IMS's Inventory blocked tile also counts a department's truss, Liza / curtains, production and bought items; here they have their own lines.",
      ...(artificial > 0 ? [`Includes the artificial flowers (${fmt(artificial)}) from our own stock, planned and actual - they are counted here, not under Florals.`] : []),
    ];
  } else if (BUILD_LINES.has(key)) {
    lines = ["Planned: as Build has it. Actual: as IMS Planning has it - nothing is logged against it after the event."];
  } else if (key === "florals") {
    const rows = opsRows.filter(isMandiExpense);
    lines = ["Planned: the real flowers the deal carries in IMS Planning.", ...billLines("mandi", rows, "mandi"),
      ...(artificial > 0 ? [`Artificial flowers (${fmt(artificial)}) come from our own stock: they are under Inventory rental, not here.`] : [])];
    items = toItems(rows, "Floral"); itemsTitle = "Mandi bills from Ops";
  } else if (key === "buying") {
    const rows = depts.flatMap((d) => plActual[d]?.purchaseRows || []);
    lines = ["Planned: the items bought for this deal, as IMS Planning has them.", ...billLines("Purchase", rows, "Purchase")];
    items = toItems(rows); itemsTitle = "Purchase bills from Ops";
  } else if (key === "transport") {
    const rows = opsRows.filter(isConveyanceExpense);
    lines = ["Planned: the trucks in IMS Planning (the trips sent, once they have left).", ...billLines("vehicle (Conveyance & Cartage, Rental Transport)", rows, "vehicle"),
      "Police expenses are not in this line - they are under On-site expenses."];
    items = toItems(rows, "Transport"); itemsTitle = "Vehicle bills from Ops";
  } else if (key === "power") {
    const rows = opsRows.filter(isGensetExpense);
    lines = ["Planned: the genset in IMS Planning.", ...billLines("Rental Genset", rows, "genset")];
    items = toItems(rows, "Lighting"); itemsTitle = "Genset bills from Ops";
  } else if (key === "mpInHouse") {
    lines = [
      "Our own staff: the in-house count of each shift split into In-house / Vendor in IMS Planning → Dept Ops → Manpower plan, at the in-house price per dihari (Admin → Settings → Dihari Timings → In-house labour).",
      "Ops has no bills for our own staff, so Actual is the same as Planned.",
    ];
  } else if (key === "mpVendor") {
    const rows = depts.flatMap((d) => (plActual[d]?.casualRows || []).map((e) => ({ ...e, department: e?.department || d })));
    lines = [
      "Planned: the crew in IMS Planning → Dept Ops (shift counts, days, rates) less our own staff - a shift nobody split counts as vendor crew.",
      rows.length ? "Actual: the Casual Labour paid through Ambria Ops, department by department." : "No Casual Labour paid through Ambria Ops yet - Actual stays blank and the total uses the planned crew.",
    ];
    items = toItems(rows); itemsTitle = "Casual Labour paid through Ops";
  } else if (key === "expenses") {
    lines = [
      "Planned: the expenses typed in IMS Dept Ops.",
      "Actual: those plus the other Ambria Ops bills (food, police, repairs, miscellaneous...) - mandi, Purchase, vehicles, genset and Casual Labour have their own lines above.",
    ];
    const all = depts.flatMap((d) => {
      const a = plActual[d];
      const purchases = new Set(a?.purchaseRows || []);
      return (a?.expenses || []).filter((e) => !purchases.has(e) && !isPurchaseExpense(e)).map((e) => ({ ...e, department: e?.department || d }));
    });
    items = toItems(all); itemsTitle = "Expenses";
  }

  const itemsTotal = items.reduce((s, i) => s + i.amount, 0);
  return { lines, depts: deptRows, items, itemsTitle, itemsTotal };
}
