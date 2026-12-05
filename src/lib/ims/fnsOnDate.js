// Every session (shift) a client has on one date, for a calendar chip: "Lunch / Night". The Dept Ops / Site month grids
// showed only the first function's shift (owner ask 2026-12-05: "pure events dikha do ... / krke"; then "bas lunch dinner
// dikhao, function name rehne do" - shifts only, each once). No function on that date (an old single-date event): the
// first function's shift, else the event's own.
export function fnsLabelForDate(eo, date) {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  const onDay = fns.filter((f) => String(f?.date || "").slice(0, 10) === date);
  const list = onDay.length ? onDay : fns.slice(0, 1);
  const seen = new Set();
  const shifts = [];
  list.forEach((f) => {
    const s = String(f?.shift || "").trim();
    if (s && !seen.has(s.toLowerCase())) { seen.add(s.toLowerCase()); shifts.push(s); }
  });
  return shifts.length ? shifts.join(" / ") : String(eo?.shift || "").trim();
}
