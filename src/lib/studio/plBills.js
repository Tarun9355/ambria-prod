// Deal Check → P&L: what was actually PAID, per department and per cost line - the same money IMS Planning → Dept Ops counts as
// "Actual cost" (owner 2026-12-27: "planned mai toh wahi aayega jo planning mai hai and actuals mai toh jo planning ke actuals
// mai hai vo aana chaiye na"). IMS's Actual cost is the department's Ambria Ops bills (already homed: Conveyance & Cartage under
// Transport, mandi under Floral), the expense rows typed in Dept Ops, and for Floral the mandi list while Ops has no mandi row.
// Rental, the crew, truss, fabric, production and buying are not paid out per event, so they are not in it.
//
// Each bill goes on the cost line it belongs to: mandi → florals, vehicles → transport, genset → power, Casual Labour →
// manpower, anything else (and every typed expense) → expenses. A department's total is exactly IMS's Actual cost
// (DealCheckOverlay's spentByDept): all its Ops rows + typed rows + the mandi list.
import { isMandiExpense, isConveyanceExpense, isGensetExpense, isCasualLabourExpense } from "../ims/opsExpenses";

export const BILL_LINES = ["florals", "transport", "power", "manpower", "expenses"];

export const billLineOf = (e) => isConveyanceExpense(e) ? "transport"
  : isMandiExpense(e) ? "florals"
  : isGensetExpense(e) ? "power"
  : isCasualLabourExpense(e) ? "manpower"
  : "expenses";

const emptyBucket = () => ({
  florals: 0, transport: 0, power: 0, manpower: 0, expenses: 0, total: 0, mandiList: 0, logged: false,
  rows: { florals: [], transport: [], power: [], manpower: [], expenses: [] },
});

export function plBillsByDept({ depts = [], opsRows = [], deptOps = {}, opsMandiTotal = 0 } = {}) {
  const out = {};
  depts.forEach((d) => { out[d] = emptyBucket(); });
  (opsRows || []).forEach((e) => {
    const b = out[e?.department];
    if (!b) return;
    const amt = Number(e?.amount) || 0;
    const k = billLineOf(e);
    b[k] += amt;
    b.rows[k].push(e);
  });
  depts.forEach((d) => {
    const b = out[d];
    (Array.isArray(deptOps?.[d]?.expenses) ? deptOps[d].expenses : []).forEach((e) => {
      const amt = Number(e?.amount) || 0;
      b.expenses += amt;
      b.rows.expenses.push({ ...e, department: e?.department || d, typed: true });
    });
    if (d === "Floral" && !(opsMandiTotal > 0)) {
      b.mandiList = Number(deptOps?.Floral?.realMandi) || 0;
      b.florals += b.mandiList;
    }
    b.total = BILL_LINES.reduce((s, k) => s + b[k], 0);
    b.logged = BILL_LINES.some((k) => b[k] > 0);
  });
  return out;
}

// One cost line across the given departments: { planned, actual, billed, delta }.
//  - actual: the bills on that line (0 when none; the table shows "—").
//  - delta: only where something is paid. A bill that replaces a plan (mandi, vehicles, genset) is set against that plan; other
//    expenses are on top of the plan (nothing was planned for them), so all of it is extra. Casual Labour is the crew's own dihari
//    paid through Ops (owner 2026-12-27: "double count mat karo"), so it is set against that department's planned crew like any
//    bill against its plan ("planned minus paid ni hoga yahan") - per department, and only for one that paid something (crewDelta).
export const crewDelta = (planned, paid) => ((Number(paid) || 0) > 0 ? (Number(paid) || 0) - (Number(planned) || 0) : 0);
export function plLineTotals(key, { depts = [], plDept = {}, bills = {} } = {}) {
  let planned = 0, actual = 0, over = 0;
  depts.forEach((d) => {
    const p = key === "expenses" ? 0 : (Number(plDept[d]?.[key]) || 0);
    const a = BILL_LINES.includes(key) ? (Number(bills[d]?.[key]) || 0) : 0;
    planned += p; actual += a;
    if (key === "manpower") over += crewDelta(p, a);
  });
  const billed = actual > 0;
  const replacesPlan = key === "florals" || key === "transport" || key === "power";
  const delta = !billed ? 0 : key === "manpower" ? over : replacesPlan ? actual - planned : actual;
  return { planned, actual, billed, delta };
}
