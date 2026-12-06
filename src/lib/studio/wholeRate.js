// A Build element's per-unit rate in whole rupees, and its line = that rate × qty (owner call 2026-12-06).
// The date-category multiplier (×0.75 on a Filler date) and the guest-price dial turned a ₹15 rate into ₹11.25, so each
// "+" added ₹11 or ₹12 (10 → ₹113, 11 → ₹124 ...) and the rate on the card never multiplied out to the line. Now the
// per-unit rate is rounded first (₹11.25 → ₹11) and the line is exactly rate × qty.
// A truss-sqft row is left as it is: its line is area × rate, not qty × rate. An empty / zero line is left as it is.
export function wholeRateLine(r, qty) {
  if (!r) return r;
  const q = Number(qty) || 0;
  const line = Number(r.lineCost) || 0;
  if (!(q > 0) || !(line > 0) || r.rc?.unit === "truss_sqft") return r;
  const unitPrice = Math.round(line / q);
  const lineCost = unitPrice * q;
  if (unitPrice === r.unitPrice && lineCost === r.lineCost) return r;
  return { ...r, unitPrice, lineCost };
}
