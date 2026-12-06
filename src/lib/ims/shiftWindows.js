// Next-day shift rule (owner ask 2026-12-06): a piece one deal holds can go to a DIFFERENT deal on the
// next / previous day only when the item has time to move. Shift order Morning < Lunch < Sundowner <
// Dinner; Day 1 (rows) -> Day 2 (columns):
//
//              Morning  Lunch  Sundowner  Dinner
//   Morning      ok      ok       ok        ok
//   Lunch        no      ok       ok        ok
//   Sundowner    no      no       ok        ok
//   Dinner       no      no       ok        ok
//
// Same day stays as before (always competes, except Fixed Venue day/night sharing). Day 3+ never competes.
// Two bookings at the SAME venue never compete across days (the item stays there), and a booking whose shift
// is not known gets no next-day rule (owner answers 2026-12-06).
//
// Model: a booking on day d at shift rank r holds the item over [4d + r, 4d + 4 + release(r)). Two bookings
// compete exactly when those intervals overlap - which gives the table above, keeps every same-day pair
// overlapping, and never lets bookings two days apart overlap. Within a day an event with several functions
// holds from its earliest function's start to its latest function's end.
//
// MIRRORED IN SQL: supabase/migrations/076_adjacent_day_shift_rule.sql (shift_rank / shift_release /
// event_day_slot) - keep both in step (shiftWindows.test.js checks the tables match).
import { normVenue } from "./fixedVenues.js";

const RANK = { morning: 0, brunch: 1, lunch: 1, sundowner: 2, evening: 2, dinner: 3, night: 3, latenight: 3, "late night": 3 };

// Morning 0, Brunch/Lunch 1, Sundowner/Evening 2, Dinner/Night/Late night 3; anything else (blank, unknown) null.
export function shiftRank(shift) {
  const s = String(shift || "").trim().toLowerCase().replace(/^[^a-z]+/, "").trim();
  return Object.prototype.hasOwnProperty.call(RANK, s) ? RANK[s] : null;
}

// When, in the next day's shift ranks, an item used at rank r is free again: Morning -> 0 (any shift),
// Lunch -> 1 (from Lunch), Sundowner and Dinner -> 2 (from Sundowner).
export function releaseRank(r) { return r == null ? null : Math.min(r, 2); }

const venueNameOf = (v) => (typeof v === "string" ? v : (v?.name || ""));

// One day's hold window from a list of {venue, shift} pairs: { venue, start, end } in that day's own
// coordinates (start 0..3, end 4..6). venue is the normalised venue when every pair agrees on one, else null.
// start/end are null when no pair has a known shift (no next-day rule then).
export function slotOfPairs(pairs) {
  const venues = new Set((pairs || []).map((p) => normVenue(venueNameOf(p.venue))));
  const venue = venues.size === 1 ? ([...venues][0] || null) : null;
  const ranks = (pairs || []).map((p) => shiftRank(p.shift)).filter((r) => r != null);
  if (!ranks.length) return { venue, start: null, end: null };
  return { venue, start: Math.min(...ranks), end: 4 + releaseRank(Math.max(...ranks)) };
}

// An event order's hold window on `date`: its functionsDetail rows that date (date/fnDate, venue/fnVenue, shift),
// or the order's own venue/shift when none falls on it - the same resolution blockEntriesWithVenueShift uses.
export function eventDaySlot(eo, date) {
  if (!eo) return { venue: null, start: null, end: null };
  const fd = Array.isArray(eo.functionsDetail) ? eo.functionsDetail : [];
  const matches = fd.filter((f) => (f?.date || f?.fnDate) === date);
  if (!matches.length) return slotOfPairs([{ venue: eo.venue, shift: eo.shift }]);
  return slotOfPairs(matches.map((f) => ({ venue: f.venue || f.fnVenue || eo.venue, shift: f.shift ?? eo.shift })));
}

// This deal's own hold window on `date`, from Studio's function data (fnDate/fnVenue/fnShift, or date/venue/shift).
export function dealDaySlot(fns, date) {
  const pairs = (fns || [])
    .filter((fn) => (fn?.fnDate ?? fn?.date) === date)
    .map((fn) => ({ venue: fn?.fnVenue ?? fn?.venue, shift: fn?.fnShift ?? fn?.shift ?? "" }));
  if (!pairs.length) return { venue: null, start: null, end: null };
  return slotOfPairs(pairs);
}

// "YYYY-MM-DD" +/- n days (UTC arithmetic, so no timezone drift); "" for a blank or unreadable date.
export function shiftDate(date, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ""));
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
  return d.toISOString().slice(0, 10);
}

// The dates whose holds can compete with a booking on any of `dates`: each date and the days either side.
export function withAdjacentDates(dates) {
  const out = new Set();
  (dates || []).forEach((d) => { if (!d) return; out.add(d); const p = shiftDate(d, -1); const n = shiftDate(d, 1); if (p) out.add(p); if (n) out.add(n); });
  return [...out];
}
