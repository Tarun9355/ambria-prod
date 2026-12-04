// ═══ A punch-in and its punch-out, as ONE row ═══ (owner ask 2026-12-04: "isme in out ek hi sath dikhao double entry mt kro, log mai
// in out ek hi sath likhdo") The day's attendance log showed "raja · In 09:37" and "raja · Out 09:38" as two separate lines. Each
// person's punches are paired in time order: an In with the next Out after it is one session. An In with no Out yet is "still in"; an
// Out with no In before it (punched in the day before, or the In was deleted) stands on its own. Newest session first.
// Every punch stays its own row in the database - this only changes how the log reads.

const ms = (p) => { const t = Date.parse(p?.at || ""); return Number.isFinite(t) ? t : 0; };

/** rows: punch rows ({ id, user_id, user_name, type: "in"|"out", at, ... }) -> [{ key, user_id, user_name, in, out, at }] */
export function pairPunches(rows) {
  const byUser = new Map();
  (rows || []).forEach((r) => {
    if (!r) return;
    const k = r.user_id ?? `name:${r.user_name || ""}`;
    if (!byUser.has(k)) byUser.set(k, []);
    byUser.get(k).push(r);
  });
  const out = [];
  byUser.forEach((list) => {
    let open = null;
    [...list].sort((a, b) => ms(a) - ms(b)).forEach((p) => {
      if (p.type === "in") {
        if (open) out.push({ in: open, out: null }); // two Ins in a row: the first never got its Out
        open = p;
      } else {
        out.push({ in: open, out: p });
        open = null;
      }
    });
    if (open) out.push({ in: open, out: null });
  });
  return out
    .map((s) => {
      const p = s.in || s.out;
      return { ...s, key: `${s.in?.id ?? "-"}|${s.out?.id ?? "-"}`, user_id: p.user_id, user_name: p.user_name, at: Math.max(ms(s.in), ms(s.out)) };
    })
    .sort((a, b) => b.at - a.at);
}

/** Minutes between a session's In and Out (null when either is missing). */
export const sessionMinutes = (s) => (s?.in && s?.out ? Math.max(0, Math.round((ms(s.out) - ms(s.in)) / 60000)) : null);

/** "1h 05m" / "12m" */
export const fmtMinutes = (m) => (m == null ? "" : m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`);
