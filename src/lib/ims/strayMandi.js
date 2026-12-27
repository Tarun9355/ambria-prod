// Flower buying logged on a booking for a date that is no longer on it (owner 2026-12-27, mehak 27th Dec: the 5 Dec Reception's
// ₹1,06,697 list stayed on the 27 Dec booking after the 5 Dec event was split off, archived and still counted in its Actual cost,
// and nothing on screen said so). IMS keeps an archived or no-longer-matching list on purpose - it is real money - so this only
// names the lists whose date is not ANY date of the booking now, for Dept Ops to show a warning.
//
// strayMandiLists(deptData, functionsDetail) -> [{ source: "archived" | "fn", date, label, venue, total }]
// Totals are worked out the way Dept Ops' own mandi total is (a reused row counts its amount, any other row qty x price).
// A booking with no function dates yet is not judged (nothing to compare with).
const rowsTotal = (rows) => (Array.isArray(rows) ? rows : []).reduce((s, r) => s + (r?.reuse ? (Number(r.amount) || 0) : (Number(r?.qty) || 0) * (Number(r?.price) || 0)), 0);
const day = (v) => String(v || "").slice(0, 10);

export function strayMandiLists(deptData, functionsDetail) {
  const dates = new Set((Array.isArray(functionsDetail) ? functionsDetail : []).map((f) => day(f?.date)).filter(Boolean));
  if (!dates.size || !deptData) return [];
  const out = [];
  const take = (source, meta, rows, extra = {}) => {
    const date = day(meta?.date), total = rowsTotal(rows);
    if (date && !dates.has(date) && total > 0) out.push({ source, date, label: meta?.label || "", venue: meta?.venue || "", total, ...extra });
  };
  (Array.isArray(deptData.mandiLinesArchived) ? deptData.mandiLinesArchived : []).forEach((a) => take("archived", a?.meta, a?.rows));
  const byFn = deptData.mandiLinesByFn && typeof deptData.mandiLinesByFn === "object" ? deptData.mandiLinesByFn : {};
  const meta = deptData.mandiLinesByFnMeta && typeof deptData.mandiLinesByFnMeta === "object" ? deptData.mandiLinesByFnMeta : {};
  Object.entries(byFn).forEach(([k, rows]) => take("fn", meta[k], rows, { fnIdx: k }));
  return out;
}
