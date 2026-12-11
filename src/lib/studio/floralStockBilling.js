// Artificial flowers short in stock -> that part billed at the REAL rate (owner ask 2026-12-10/11: "jo ye real lagenge unka rate real
// flower wala lagega aur baaki artificial ka wahi rahega"). The floral engine (floralCost.js stockShareByEl) gives, per Build element,
// the share (0..1) of its artificial part the stock cannot cover; the guest price then bills
//   realPct + (100 - realPct) x share   at the real rate, the rest at the artificial rate.
// The salesperson's own real % (the slider) is never changed - only what is billed. Booked deals too (owner call 2026-12-11):
// stock running out after booking raises the client price. Deal Check keeps pricing on the slider's % (StudioApp dcPlainPricing).

// { [fnIdx]: { "<zoneKey>|<index>": { self, parts: { "p:<patternId>": share } } } } -> share for one element (or one kit recipe part)
export function stockShareAt(byFn, fnIdx, zoneKey, elIdx, part = null) {
  if (!byFn || fnIdx === null || fnIdx === undefined || zoneKey === null || zoneKey === undefined || elIdx === null || elIdx === undefined) return 0;
  const rec = byFn[fnIdx]?.[`${zoneKey}|${elIdx}`];
  if (!rec) return 0;
  const v = part ? rec.parts?.[part] : rec.self;
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(1, n) : 0;
}

// The real % billed: the slider's real %, plus the stock-short share of the artificial part.
export function stockBilledRealPct(realPct, share) {
  const r = Math.max(0, Math.min(100, Number(realPct) || 0));
  const s = Math.max(0, Math.min(1, Number(share) || 0));
  return r + (100 - r) * s;
}

// The blended flower money for one unit (before the recipe's extra): realPct x realRate + the rest x artRate, with the stock-short
// artificial part billed real. rates.stockDelta (floralPatternUnitRates, per recipe line - exact for a mixed recipe) when there is
// one, else the blended share moves the whole artificial rate by that share.
export function stockBilledUnit(realPct, rates, share) {
  if (!rates) return 0;
  const r = Math.max(0, Math.min(100, Number(realPct) || 0)) / 100;
  const real = Number(rates.realRate) || 0, art = Number(rates.artRate) || 0;
  if (Number.isFinite(rates.stockDelta)) return Math.round(r * real + (1 - r) * (art + rates.stockDelta));
  const b = stockBilledRealPct(realPct, share) / 100;
  return Math.round(b * real + (1 - b) * art);
}

// The per-line split for one element (or kit part): { pid, size, by } or null - floralPatternUnitRates' stockLines.
export function stockLinesAt(byFn, fnIdx, zoneKey, elIdx, part = null) {
  if (!byFn || fnIdx === null || fnIdx === undefined || zoneKey === null || zoneKey === undefined || elIdx === null || elIdx === undefined) return null;
  const rec = byFn[fnIdx]?.[`${zoneKey}|${elIdx}`];
  if (!rec) return null;
  const l = part ? rec.partLines?.[part] : rec.selfLines;
  return l && l.by ? l : null;
}

// Where an element object sits in a function's zones (Build passes the element itself, not its place): { zoneKey, elIdx } or null.
export function locateEl(zoneElements, el) {
  if (!el || !zoneElements) return null;
  for (const [zoneKey, els] of Object.entries(zoneElements)) {
    if (!Array.isArray(els)) continue;
    const i = els.indexOf(el);
    if (i >= 0) return { zoneKey, elIdx: i };
  }
  return null;
}

// Same-content check so a re-run that finds the same shares does not re-render Studio.
export function sameStockShares(a, b) {
  return JSON.stringify(a || {}) === JSON.stringify(b || {});
}
