// A weight as people read it: whole kilos, rounded UP (owner ask 2026-12-03: "12.2 hai toh 13") - a kilo short is a kilo short on
// site, so 12.2 kg is issued and shown as 13. Two decimals are settled first, so a sum like 12.000000001 stays 12. Earlier
// (2026-11-13) this rounded to the nearest kilo, 61.09 -> 61. Only kilos: a recipe's 0.75 bundle or 2.5 bunches is a real amount and
// keeps its decimals. Display only - every sum, check and saved figure keeps the exact number.
export const roundKg = (v) => {
  const n = Math.round((Number(v) || 0) * 100) / 100;
  return n > 0 ? Math.ceil(n) : 0;
};

// A quantity in its unit as shown: kilos rounded up, anything else as it is.
export const qtyShown = (q, unit) => (String(unit || "").trim().toLowerCase() === "kg" ? roundKg(q) : q);
