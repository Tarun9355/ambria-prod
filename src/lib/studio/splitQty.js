// Split with the salesperson's own quantities (owner ask 2026-12-10: "split qty khud apne hisab se"). The availability picker's
// Split divided an element's qty evenly across the picked items (8 into 2 -> 4 + 4); now each picked item can carry its own qty
// (7 Cane Console + 1 MDF Molding). The quantities must still add up to the element's total, so the booked qty never drifts.

const round2 = (n) => Math.round(n * 100) / 100;

// The qty typed for an item: a positive number (decimals kept to 2 places), else null.
export function splitQtyValue(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  const r = round2(n);
  return r > 0 ? r : null; // rounded first: 0.004 is 0, not a piece
}

// How a custom split stands: { sum, left, valid } - left = total - sum (negative when over). valid only when every picked item
// has a positive qty and they add up to the total.
export function customSplitStatus(total, ids, qtyById) {
  const list = Array.isArray(ids) ? ids : [];
  const qs = list.map((id) => splitQtyValue(qtyById?.[id]));
  const sum = round2(qs.reduce((s, q) => s + (q || 0), 0));
  // the total as the picker shows it (2 places) - the same figure the salesperson is adding up to, on screen and at save
  const left = round2(round2(Number(total) || 0) - sum);
  const valid = list.length >= 2 && qs.every((q) => q != null) && Math.abs(left) < 0.005;
  return { sum, left, valid };
}

// [{ id, qty }] for the custom split, or null when it is not complete (the caller then splits evenly).
export function customSplitAlloc(total, ids, qtyById) {
  if (!qtyById || !customSplitStatus(total, ids, qtyById).valid) return null;
  return ids.map((id) => ({ id, qty: splitQtyValue(qtyById[id]) }));
}
