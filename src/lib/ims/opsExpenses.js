// ─── Ambria Ops expenses (real on-site spend) ─────────────────────────────────
// Proxied through a Supabase Edge Function (supabase/functions/ops-expenses) that holds
// OPS_EXPENSES_URL/OPS_EXPENSES_KEY and calls the separate Ambria Ops app's own expense-read
// endpoint server-side (its CORS and shared secret never reach the browser).
//
// The two apps share a join key for free: both independently store the same raw LMS entry number
// — Ambria IMS as client_ledger.lmsLeadId (carried onto event_orders as `lmsLeadId`), Ambria Ops
// as events.contract_no — so no new column or form field was needed on either side. Callers should
// use `fetchOpsExpensesFor(opsContractNosFor(eo), dept)` (lib/studio/lmsRelink.js), not a bare
// `eo.lmsLeadId` with the singular `fetchOpsExpenses`: for a deal linked via an LMS VENUE contract
// (in-house venues only), the deal's own lmsLeadId AND its auto-resolved sibling decor contract can
// each independently carry real expenses in Ambria Ops — querying only one silently drops the
// other's rows (confirmed live, 2026-12-15). A plain decor-linked deal (the majority) only ever has
// the one target either way.
//
// contract_no is NOT globally unique on Ops' side: each LMS department (Venue/Catering/Decor/
// Entertainment) numbers its own contracts independently, so the bare digits can collide across
// departments and match an unrelated guest's contract. Every call MUST carry the LMS department the
// number actually belongs to (opsContractNosFor's `lmsDept`) — the ops-expenses function used to
// hardcode `lms_department=Decor` for every call, which silently queried a venue contract's number
// as if it were a decor one (same bug class as the collision above, just guaranteed instead of
// occasional for every venue-linked deal) and never found the real venue-event expenses it existed
// to surface (regression review, 2026-12-15).

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;
const OPS_EXPENSES_FN_URL = `${SUPABASE_URL}/functions/v1/ops-expenses`;

// Real expenses logged in Ambria Ops for one booked deal, optionally scoped to one department.
// contractNo is an LMS entry number (event_orders'/client_ledger's `lmsLeadId`, or the auto-
// resolved decor sibling) — a deal never synced from an LMS lead has none, and this simply returns
// []. lmsDept ("Venue"|"Catering"|"Decor"|"Entertainment") says which of Ops' own 4 independently-
// numbered LMS sequences contractNo came from — required to disambiguate a number that collides
// across sequences; defaults to "Decor" server-side when omitted, matching every caller's contract
// before this file grew lmsDept-awareness. Returns [{department, amount, date, loggedBy, category,
// remarks, ...}], or [] on any failure — this is a nice-to-have alongside the manual expense rows,
// not a blocking dependency, so it never throws.
// `label` no longer exists (breaking change on the Ops side) — it's now `category` (resolved
// sub-type name) and `remarks` (raw free-text, null if none typed), unmerged. The endpoint also
// passes through the full expense/expense-allocation record (allocationId, expenseId, vendor,
// approval/payment trail, receipt paths, etc.) — only category/remarks are consumed here so far.
// Departments never asked of Ambria Ops. Empty since 2026-12-19: Ops now returns every Decor allocation outside the 7 build
// prefixes (ADD-Miscellaneous, ADD-Food, ADD-Conveyance, ...) as department "Others", and its department filter is an exact
// match, so asking for "Others" returns only those rows, never the whole contract. (ADD-Conveyance & Cartage still counts under
// Transport - opsExpenseHome below.)
export const OPS_NO_CATEGORY = new Set([]);
// Entertainment never reaches Decor (owner 2026-12-21: "entertainment ka data nahi aana chaiye isme"). Ops' endpoint also sends
// the Decor-department lines it finds on a sibling contract of the same guest/date/venue - for Kamal (00342) that brought in
// 14 lines (₹47,700) entered on his ENTERTAINMENT contract 00313. Ops is adding eventLmsDepartment (the department of the
// contract the line's own event belongs to) to every row (Ops reply 2026-12-21); until it arrives this cannot tell, so those
// lines still show. Venue siblings stay: an in-house function's decor costs are often entered on its Venue contract
// (00589 / 00543). AEE-* sub-types are Entertainment expense types whatever department or contract they sit on.
export const isEntertainmentLine = (e) =>
  /entertainment/i.test(String(e?.eventLmsDepartment || "")) || /^\s*AEE\b/i.test(String(e?.expenseSubTypeName || ""));
// opts.onFail: called when the request fails (this still returns [] - callers that show figures use it to say some Ops rows
// did not load, instead of silently showing the plan; QA S-4 2026-12-23).
export async function fetchOpsExpenses(contractNo, lmsDept, department, opts = {}) {
  if (!contractNo || OPS_NO_CATEGORY.has(department)) return [];
  try {
    const url = new URL(OPS_EXPENSES_FN_URL);
    url.searchParams.set("contract_no", String(contractNo));
    if (lmsDept) url.searchParams.set("lms_department", lmsDept);
    if (department) url.searchParams.set("department", department);
    const r = await fetch(url.toString(), { headers: { Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY } });
    if (!r.ok) { opts.onFail?.(); return []; }
    const data = await r.json();
    if (!Array.isArray(data)) { opts.onFail?.(); return []; }
    return data.filter((e) => !isEntertainmentLine(e));
  } catch {
    opts.onFail?.();
    return [];
  }
}

// Same thing, but for every Ops contract TARGET this deal might have expenses under (see
// lib/studio/lmsRelink.js's opsContractNosFor) — a venue-linked deal's own lmsLeadId (queried under
// its real LMS department, Venue) AND its auto-resolved decor sibling (always Decor), merged.
// Ambria Ops' join turned out not to be decor-only: a venue booking's own event can carry real
// expenses directly, with no guarantee a given cost doesn't ALSO (or instead) land on the sibling
// decor contract — querying only one silently drops the other's rows. `contractTargets` is an array
// of `{no, lmsDept}` (opsContractNosFor's own shape) — a bare string is no longer enough to query
// safely, since contract_no collides across Ops' own LMS departments without one.
// Deduped on `allocationId` (the actual unique key Ops' endpoint returns — NOT `expenseId`: one
// expense split across several allocations legitimately produces one row per split, and deduping by
// expenseId would under-count real money); a row with neither is kept as-is.
// The last non-empty answer per (contract targets, department), kept for the session so going back to a department shows its
// Ops rows at once while they refresh (owner report 2026-12-16: the Actuals figure jumped ₹200 -> ₹1,400 on switching
// Transport -> Lighting). An empty answer is not kept: it may be a failed call (fetchOpsExpenses never throws).
const opsCache = new Map();
export const opsExpensesKey = (contractTargets, department) =>
  JSON.stringify([(Array.isArray(contractTargets) ? contractTargets : [contractTargets]).filter((t) => t && t.no).map((t) => [String(t.no), t.lmsDept || ""]), department || ""]);
export const peekOpsExpenses = (contractTargets, department) => opsCache.get(opsExpensesKey(contractTargets, department)) || null;

export async function fetchOpsExpensesFor(contractTargets, department, opts = {}) {
  const targets = (Array.isArray(contractTargets) ? contractTargets : [contractTargets])
    .filter((t) => t && t.no);
  if (!targets.length) return [];
  const lists = await Promise.all(targets.map((t) => fetchOpsExpenses(t.no, t.lmsDept, department, opts)));
  const seen = new Set();
  const out = [];
  for (const row of lists.flat()) {
    const key = row?.allocationId != null ? `alloc:${row.allocationId}` : null;
    if (key) { if (seen.has(key)) continue; seen.add(key); }
    out.push(row);
  }
  if (out.length) opsCache.set(opsExpensesKey(targets, department), out);
  return out;
}

// ─── Where an Ops expense counts (owner rules 2026-12-18) ─────────────────────
// Ambria Ops tags each expense with the department that logged it. Two kinds belong to one
// department whoever logged them:
// - Conveyance & Cartage → Transport ("Conveyance ko Transport mein daalna hai" - yes).
// - Flower mandi → Floral, and it IS the Floral mandi actual: the mandi spend comes from Ops,
//   not from IMS Dept Ops' mandi lines ("mandi ka kharcha ... ops se"). It used to be counted
//   twice in Deal Check's P&L: once as realMandi (IMS mandi lines) and again as an on-site expense.
export const CONVEYANCE_DEPT = "Transport";
export const MANDI_DEPT = "Floral";
// Rental Transport is a vehicle bill too (owner 2026-12-23, QA S-3: Simran's ₹400 is the auto-allocated rest of truck bill 6746, the
// other ₹35,100 of which is Conveyance & Cartage) - it counts on the Transport line, not as an on-site expense.
export const isConveyanceExpense = (e) => /conveyance|cartage|rental transport/i.test(String(e?.category || ""));
export const isMandiExpense = (e) => !isConveyanceExpense(e) && /mandi/i.test(String(e?.category || ""));
// Rental Genset rows are the Power / genset actual in Deal Check (QA, P&L Defect - Kamal, 2026-12-21): they replace the planned
// genset cost and are never also an on-site expense - the same rule as conveyance for Transport. They stay in the department
// that logged them (Lighting), so IMS Dept Ops and the "Actually spent" card are unchanged.
export const isGensetExpense = (e) => /genset/i.test(String(e?.category || ""));
// Casual Labour rows (labour paid through Ops) count in Deal Check's P&L on their department's Manpower line, not as an on-site
// expense (owner 2026-12-27: "casual labor uss dept ki manpower mai daaldo"). Added to the crew there, so the total cost is
// unchanged. Food and every other category stay on-site expenses ("food expense on site mai hi rehne do").
// Ops "Purchase" / "Purchase Expense" bills: the Buying line's actual in Deal Check's P&L (owner 2026-12-28: "buying ... ims
// planning vs ops"), not an on-site expense there.
export const isPurchaseExpense = (e) => !isConveyanceExpense(e) && !isMandiExpense(e) && /\bpurchase\b/i.test(String(e?.category || ""));
export const isCasualLabourExpense = (e) => /casual\s*labou?r/i.test(String(e?.category || ""));
// Ops commission bills ("Commission On Decor"): Deal Check's P&L Commission line, which then takes Ops' figure instead of the deal's
// own commission (owner 2026-12-28: "if ops se commission aara hai toh hmari app wala nhi dikhana sirf ops wala dikhega") - never
// an on-site expense there.
export const isCommissionExpense = (e) => /\bcommission\b/i.test(String(e?.category || ""));
// Food and Miscellaneous bills (crew meals, police and the like on site) are not the cost of the department that paid for them:
// they count under Others, whoever logged them (owner 2026-12-27: "food expenses others mai jana chaiye na yahan thodi, dept ka
// part thodi hai"; then of Miscellaneous Expenses: "ye bhi toh others mai jayega").
export const FOOD_DEPT = "Others";
export const isFoodExpense = (e) => !isConveyanceExpense(e) && !isMandiExpense(e) && /\b(food|miscellaneous)\b/i.test(String(e?.category || ""));
export const opsExpenseHome = (e, loggedDept) => (isConveyanceExpense(e) ? CONVEYANCE_DEPT : isMandiExpense(e) ? MANDI_DEPT : isFoodExpense(e) ? FOOD_DEPT : loggedDept);
// Rows tagged with the department they were fetched under → `department` is where they count,
// `loggedDept` keeps who logged them (shown as "logged by …" when it differs).
export const rehomeOpsExpenses = (rows) => (Array.isArray(rows) ? rows : []).map((r) => {
  const loggedDept = r?.loggedDept || r?.department || "";
  return { ...r, loggedDept, department: opsExpenseHome(r, loggedDept) };
});
const HOME_DEPTS = new Set([CONVEYANCE_DEPT, MANDI_DEPT, FOOD_DEPT]);
// The departments whose rows can land in `dept`: its own, plus every department for the homes (Transport, Floral, Others).
const sourceDeptsFor = (dept, allDepts) => (HOME_DEPTS.has(dept) ? (allDepts || []).filter((d) => !OPS_NO_CATEGORY.has(d)) : [dept]);
const homedFor = (dept, lists) => {
  const seen = new Set();
  const out = [];
  for (const row of rehomeOpsExpenses(lists.flat())) {
    if (row.department !== dept) continue;
    const key = row?.allocationId != null ? `alloc:${row.allocationId}` : null;
    if (key) { if (seen.has(key)) continue; seen.add(key); }
    out.push(row);
  }
  return out;
};
// One department's Ops expenses after the rules above (IMS Dept Ops shows one department at a time).
export async function fetchOpsExpensesHomed(contractTargets, dept, allDepts) {
  const src = sourceDeptsFor(dept, allDepts);
  if (!src.includes(dept)) src.push(dept);
  const lists = await Promise.all(src.map((d) => fetchOpsExpensesFor(contractTargets, d).then((rows) => rows.map((r) => ({ ...r, department: d })))));
  return homedFor(dept, lists);
}
// Same from the session cache; null when nothing for it has been seen yet.
export function peekOpsExpensesHomed(contractTargets, dept, allDepts) {
  const src = sourceDeptsFor(dept, allDepts);
  if (!src.includes(dept)) src.push(dept);
  const peeks = src.map((d) => [d, peekOpsExpenses(contractTargets, d)]);
  if (peeks.every(([, rows]) => !rows)) return null;
  return homedFor(dept, peeks.map(([d, rows]) => (rows || []).map((r) => ({ ...r, department: d }))));
}
