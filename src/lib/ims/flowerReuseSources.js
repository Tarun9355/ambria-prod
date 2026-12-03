// ═══ 🔄 Reuse flowers: which deals the "From which deal…" list offers ═══ (owner ask 2026-12-03: "isme bas past 2 din ke event hi
// dikhao aur ek smart search button bhi de do")
// Flowers are reused from a function a day or two before this one - so the list, by default, holds only deals with a function from
// 2 days before THIS function's date up to that same day (newest first). The search box looks across EVERY deal instead: each typed
// word has to match the client's name, a function's date (2026-12-14, 14-12, "14 dec"), its venue or its name.

const DAY = 86400000;
const iso = (d) => String(d || "").slice(0, 10);
const shiftIso = (d, n) => { const t = Date.parse(iso(d) + "T00:00:00Z"); return Number.isFinite(t) ? new Date(t + n * DAY).toISOString().slice(0, 10) : ""; };
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const dateWords = (d) => {
  const s = iso(d); if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return "";
  const [y, m, dd] = s.split("-");
  return `${s} ${dd}-${m} ${dd}/${m} ${Number(dd)} ${MONTHS[Number(m) - 1]} ${y}`;
};

/** The functions of a deal that have flowers: [{ fnIdx, fnLabel, fnVenue, fnDate }]. */
export const reuseFnsOf = (eo) => (Array.isArray(eo?.floralPlan?.byFn) ? eo.floralPlan.byFn : []);

/** Is this date within the 2 days before refDate (refDate itself included)? */
export const inReuseWindow = (date, refDate, days = 2) => {
  const d = iso(date), r = iso(refDate);
  if (!d || !r) return false;
  return d >= shiftIso(r, -days) && d <= r;
};

/**
 * The deals to offer: [{ id, label, date }].
 *  eventOrders, selId (this deal - never offered as "another deal"), refDate (this function's date), query (the search box).
 *  No query: deals with a function in the window. A query: every deal whose words all match (best 30).
 *  keepId: the deal already picked stays in the list, so the dropdown never shows a blank pick.
 */
export function reuseSourceDeals({ eventOrders, selId, refDate, query = "", keepId = "", days = 2, max = 30 }) {
  const words = String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
  const out = [];
  for (const e of eventOrders || []) {
    if (!e || e.id === selId) continue;
    const fns = reuseFnsOf(e);
    if (!fns.length) continue;
    const dates = fns.map((f) => iso(f.fnDate)).filter(Boolean);
    const inWin = dates.filter((d) => inReuseWindow(d, refDate, days));
    const name = e.clientName || e.name || "Event";
    let ok, date;
    if (words.length) {
      const hay = [name, ...fns.map((f) => `${f.fnLabel || ""} ${f.fnVenue || ""} ${dateWords(f.fnDate)}`), dateWords(e.date)].join(" ").toLowerCase();
      ok = words.every((w) => hay.includes(w));
      date = (inWin.sort().pop()) || dates.sort().pop() || iso(e.date);
    } else {
      ok = inWin.length > 0;
      date = inWin.sort().pop() || dates.sort().pop();
    }
    if (ok || e.id === keepId) out.push({ id: e.id, label: `${name} — ${date || "no date"}`, date: date || "", starts: words.length && name.toLowerCase().startsWith(words[0]) ? 0 : 1 });
  }
  out.sort((a, b) => (words.length ? a.starts - b.starts : 0) || (b.date || "").localeCompare(a.date || ""));
  const top = out.slice(0, max);
  const kept = keepId && !top.some((r) => r.id === keepId) ? out.find((r) => r.id === keepId) : null;
  return (kept ? [...top, kept] : top).map(({ starts: _s, ...r }) => r);
}
