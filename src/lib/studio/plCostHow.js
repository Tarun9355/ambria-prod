// Deal Check → P&L → Project cost breakdown: the "how" under each cost line (owner 2026-12-22: "how button dedo isme taaki
// breakdown dikh jaye kese cost aayi kya add hua hai, kuch bhi confusing ni hona chaiye").
// Pure: given one cost line's key and the same rollup the breakdown itself reads, returns
//   { lines: [plain-English sentences: where planned and actual come from],
//     depts: [{ d, planned, actual, note }]   - the line split by department, the SAME rule the row's own total uses,
//     items: [{ label, sub, amount }], itemsTitle, itemsTotal - the Ops bills / expenses behind the actual }.
import { BILL_LINES, crewDelta } from "./plBills";

const SAME_AS_PLAN = new Set(["truss", "fabric", "buying", "production"]);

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

export function plCostHow(key, { depts = [], plDept = {}, plActual = {}, bills = {}, artificial = 0, fmt = (n) => String(n) } = {}) {
  // Planned: Planning's figure for the line. Actual: the bills paid on it (lib/studio/plBills) - the same money IMS Planning's
  // Dept Ops "Actual cost" counts (owner 2026-12-27); a line nothing is paid for shows "—".
  const billLine = BILL_LINES.includes(key);
  const deptRows = depts.map((d) => {
    const b = bills[d];
    const planned = key === "expenses" ? 0 : (Number(plDept[d]?.[key]) || 0);
    const actual = billLine ? (Number(b?.[key]) || 0) : 0;
    let note = "";
    if (key === "rental") {
      const late = Number(plActual[d]?.lateChargesTotal) || 0;
      note = late > 0 ? `${fmt(late)} changed in the last 48 hours - on Inventory blocked, not a bill` : (planned > 0 ? "nothing paid" : "");
    } else if (key === "florals" && actual > 0) {
      note = (Number(b?.mandiList) || 0) > 0 ? "mandi list in IMS" : "mandi bills from Ops";
    } else if (key === "manpower" && actual > 0) {
      note = actual > planned ? "paid more than the planned crew" : "dihari paid through Ops";
    } else if (!(actual > 0) && planned > 0) {
      note = "nothing paid";
    }
    // Same rule as the line's own Δ (plLineTotals): only where something is paid; a mandi / vehicle / genset bill against its
    // plan (the crew's dihari against the planned crew), other expenses all extra.
    const delta = !(actual > 0) ? 0 : key === "manpower" ? crewDelta(planned, actual) : (key === "florals" || key === "transport" || key === "power") ? actual - planned : actual;
    return { d, planned, actual, delta, note };
  }).filter((r) => r.planned > 0 || r.actual > 0);

  const plannedAll = deptRows.reduce((s, r) => s + r.planned, 0);
  const billRows = billLine ? depts.flatMap((d) => (bills[d]?.rows?.[key] || []).map((e) => ({ ...e, department: e?.department || d }))) : [];
  const toItemsAll = (rows) => rows.map((e) => ({ label: opsItemLabel(e), sub: opsItemSub(e, e.department), amount: Number(e?.amount) || 0 })).filter((i) => i.amount > 0);
  const nBills = (n) => `${n} bill${n === 1 ? "" : "s"}`;
  let lines = [];
  let items = [];
  let itemsTitle = "";

  if (key === "rental") {
    const anyLate = depts.some((d) => (Number(plActual[d]?.lateChargesTotal) || 0) > 0);
    lines = [
      "Planned: the inventory rental this deal books, as IMS Planning has it.",
      "Actual: nothing - rental is our own stock, not a bill. IMS Planning's Actual cost leaves it out too.",
      ...(anyLate ? ["Items removed, cut or swapped out in the 48 hours before the event are listed below; IMS adds them on its Inventory blocked tile."] : []),
      // the artificial flowers are our own stock and sit here, not under Florals (QA RC-299, 2026-12-24)
      ...(artificial > 0 ? [`Includes the artificial flowers (${fmt(artificial)}) from our own stock - they are counted here, not under Florals.`] : []),
    ];
  } else if (SAME_AS_PLAN.has(key)) {
    lines = ["Planned: as IMS Planning has it.", "Actual: nothing is paid out for this per event, so it shows —, as in IMS Planning's Actual cost."];
  } else if (key === "florals") {
    const list = depts.reduce((s, d) => s + (Number(bills[d]?.mandiList) || 0), 0);
    if (billRows.length) {
      lines = [`Actual: the real mandi bills logged in Ambria Ops (${nBills(billRows.length)}).`, `Planned florals: ${fmt(plannedAll)}. Δ is the bills minus the plan.`];
      items = toItemsAll(billRows);
      itemsTitle = "Mandi bills from Ops";
    } else if (list > 0) {
      lines = ["Actual: the mandi list typed in IMS Dept Ops (Ops has no mandi bill for this deal yet).", `Planned florals: ${fmt(plannedAll)}. Δ is the list minus the plan.`];
    } else {
      lines = ["No mandi bill logged yet - nothing paid, so the actual shows —."];
    }
    if (artificial > 0) lines.push(`Artificial flowers (${fmt(artificial)}) come from our own stock: they are under Inventory rental, and not a bill.`);
  } else if (key === "transport") {
    if (billRows.length) {
      lines = [
        `Actual: the vehicle bills from Ambria Ops (Conveyance & Cartage, Rental Transport) - every department's, counted once here (${nBills(billRows.length)}).`,
        `Planned trucks: ${fmt(plannedAll)}. Δ is the bills minus the plan.`,
        "Police expenses are not in this line - they are under On-site expenses.",
      ];
      items = toItemsAll(billRows);
      itemsTitle = "Vehicle bills from Ops";
    } else {
      lines = ["No vehicle bill from Ops yet - nothing paid, so the actual shows —."];
    }
  } else if (key === "power") {
    if (billRows.length) {
      lines = [`Actual: the Rental Genset bills from Ambria Ops (${nBills(billRows.length)}).`, `Planned genset: ${fmt(plannedAll)}. Δ is the bills minus the plan.`];
      items = toItemsAll(billRows);
      itemsTitle = "Genset bills from Ops";
    } else {
      lines = ["No genset bill from Ops yet - nothing paid, so the actual shows —."];
    }
  } else if (key === "manpower") {
    lines = [
      "Planned: the crew as IMS Planning → Dept Ops works it out - what each department head set there (shift counts, days, rates) and Planning's own crew per shift.",
      "Actual: the crew's dihari paid through Ambria Ops (Casual Labour), on the department that logged it.",
      "Δ is what was paid minus the planned crew, for each department that paid something; one with nothing paid shows —.",
      "Net profitability still counts the planned crew in full, so dihari not logged in Ops yet is not left out.",
      "Food and other site costs stay under On-site expenses.",
    ];
    items = toItemsAll(billRows);
    itemsTitle = "Crew dihari paid through Ops";
  } else if (key === "expenses") {
    lines = [
      "Real spend logged after the event: Ambria Ops bills (except mandi, vehicles, genset and casual labour, which have their own lines above) and expenses typed in IMS Dept Ops.",
      "Nothing is planned for these, so all of it is extra.",
    ];
    items = toItemsAll(billRows);
    itemsTitle = "Expenses";
  }

  const itemsTotal = items.reduce((s, i) => s + i.amount, 0);
  return { lines, depts: deptRows, items, itemsTitle, itemsTotal };
}
