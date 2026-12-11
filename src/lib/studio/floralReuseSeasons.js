// Seasonal flower reuse % (owner ask 2026-12-11): flowers carried over from the function right before
// (floralCost.js reuse credit) used to be a flat 80%. In summer flowers wilt and can't be reused, so the
// admin sets the % by month: IMS → Admin → Settings → 🌸 Mandi Prices → "♻️ Flower reuse % by season".
//
// Setting key "floralReuseSeasons": { defaultPct: 80, rules: [{ months: [4, 5, 6], pct: 30 }, ...] }
// - months are 1..12 (Jan = 1); a month belongs to at most one rule (the first one listing it wins)
// - a function's month (its date) picks the rule; a month no rule lists, or no date, uses defaultPct.

export const FLORAL_REUSE_SEASONS_KEY = "floralReuseSeasons";
export const DEFAULT_FLOWER_REUSE_PCT = 80;
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const clampPct = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : null;
};

/** Reads the stored setting (object or JSON string, possibly double-encoded) into a clean shape. */
export function normalizeReuseSeasons(raw) {
  let v = raw;
  for (let i = 0; i < 2 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch { v = null; } }
  const def = clampPct(v?.defaultPct);
  const seen = new Set();
  const rules = (Array.isArray(v?.rules) ? v.rules : []).map((r) => {
    const months = [...new Set((Array.isArray(r?.months) ? r.months : []).map(Number))]
      .filter((m) => Number.isInteger(m) && m >= 1 && m <= 12 && !seen.has(m))
      .sort((a, b) => a - b);
    months.forEach((m) => seen.add(m));
    return { months, pct: clampPct(r?.pct) ?? DEFAULT_FLOWER_REUSE_PCT };
  });
  return { defaultPct: def ?? DEFAULT_FLOWER_REUSE_PCT, rules };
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
  const s = normalizeReuseSeasons(seasons);
  const mo = monthOfDate(date);
  if (mo == null) return s.defaultPct;
  const rule = s.rules.find((r) => r.months.includes(mo));
  return rule ? rule.pct : s.defaultPct;
}

/** "Apr–Jun", "Nov–Feb", "Jan, Mar, May" - runs of consecutive months (Dec→Jan wraps), for labels. */
export function monthsLabel(months) {
  const set = new Set(months || []);
  if (!set.size) return "";
  if (set.size === 12) return "All year";
  // start each run at a month whose previous month is not in the set (so Nov,Dec,Jan,Feb reads "Nov–Feb")
  const prev = (m) => (m === 1 ? 12 : m - 1), next = (m) => (m === 12 ? 1 : m + 1);
  const starts = [...set].filter((m) => !set.has(prev(m))).sort((a, b) => a - b);
  return starts.map((st) => {
    let end = st;
    while (set.has(next(end)) && next(end) !== st) end = next(end);
    return end === st ? MONTH_SHORT[st - 1] : `${MONTH_SHORT[st - 1]}–${MONTH_SHORT[end - 1]}`;
  }).join(", ");
}
