// Seasonal flower reuse % (owner ask 2026-12-11): flowers carried over from the function right before
// (floralCost.js reuse credit) used to be a flat 80%. In summer flowers wilt and can't be reused, so the
// admin sets the % for each month: IMS → Admin → Settings → 🌸 Mandi Prices → "♻️ Flower reuse % by month".
//
// Setting key "floralReuseSeasons": { byMonth: { "1": 80, ..., "12": 80 } } - the % for each month (Jan = "1").
// A month with no number, or no date, uses 80%. (The older { defaultPct, rules: [{ months, pct }] } shape is still read.)

export const FLORAL_REUSE_SEASONS_KEY = "floralReuseSeasons";
export const DEFAULT_FLOWER_REUSE_PCT = 80;
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const clampPct = (v) => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};

/** Reads the stored setting (object or JSON string, possibly double-encoded) into { byMonth: {1..12: pct} } (every month filled). */
export function normalizeReuseSeasons(raw) {
  let v = raw;
  for (let i = 0; i < 2 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch { v = null; } }
  const def = clampPct(v?.defaultPct) ?? DEFAULT_FLOWER_REUSE_PCT;
  const byMonth = {};
  for (let m = 1; m <= 12; m++) byMonth[m] = def;
  (Array.isArray(v?.rules) ? [...v.rules].reverse() : []).forEach((r) => {
    const pct = clampPct(r?.pct) ?? DEFAULT_FLOWER_REUSE_PCT;
    (Array.isArray(r?.months) ? r.months : []).forEach((m) => { if (byMonth[Number(m)] !== undefined) byMonth[Number(m)] = pct; });
  });
  if (v?.byMonth && typeof v.byMonth === "object") {
    for (let m = 1; m <= 12; m++) { const p = clampPct(v.byMonth[m]); if (p !== null) byMonth[m] = p; }
  }
  return { byMonth };
}

/** Month 1..12 of a "YYYY-MM-DD" (or Date-parsable) date, or null. */
export function monthOfDate(date) {
  if (!date) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(date));
  if (m) { const mo = Number(m[2]); return mo >= 1 && mo <= 12 ? mo : null; }
  const d = new Date(date);
  return Number.isNaN(d.getTime()) ? null : d.getMonth() + 1;
}

/** The reuse % (0..100) for a function on `date`. */
export function reusePctForDate(seasons, date) {
  const mo = monthOfDate(date);
  return mo == null ? DEFAULT_FLOWER_REUSE_PCT : normalizeReuseSeasons(seasons).byMonth[mo];
}

/** Months from..to inclusive (1..12), wrapping over the year end: (11, 2) -> [11, 12, 1, 2]. */
export function monthsInRange(from, to) {
  const f = Number(from), t = Number(to);
  if (!(f >= 1 && f <= 12 && t >= 1 && t <= 12)) return [];
  const out = [];
  for (let m = f; ; m = m === 12 ? 1 : m + 1) { out.push(m); if (m === t) break; }
  return out;
}

/** Runs of consecutive months with the same % for a summary: [{ from, to, pct }], Jan..Dec in order. */
export function reuseRuns(byMonth) {
  const runs = [];
  for (let m = 1; m <= 12; m++) {
    const last = runs[runs.length - 1];
    if (last && last.pct === byMonth[m]) last.to = m;
    else runs.push({ from: m, to: m, pct: byMonth[m] });
  }
  return runs;
}
