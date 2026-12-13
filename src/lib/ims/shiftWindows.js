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
// holds from its earliest function's start to its latest function's end - unless the hold carries its own
// window (entry.slot, migration 078): the shifts of only the functions that need that item (owner report
// 2026-12-10). Studio's own checks use each build row's own function (itemDaySlot).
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

// One day's hold window from a list of {venue, shift} pairs: { venue, venues, start, end } in that day's own
// coordinates (start 0..3, end 4..6). venue is the normalised venue when every pair agrees on one, else null;
// venues (only when the pairs span more than one): every pair's normalised venue (the property check below reads them). start/end are null when no
// pair has a known shift (no next-day rule then).
export function slotOfPairs(pairs) {
  const venues = new Set((pairs || []).map((p) => normVenue(venueNameOf(p.venue))));
  const venue = venues.size === 1 ? ([...venues][0] || null) : null;
  const ranks = (pairs || []).map((p) => shiftRank(p.shift)).filter((r) => r != null);
  const many = venues.size > 1 ? { venues: [...venues] } : {}; // only a day across several halls needs the list
  if (!ranks.length) return { venue, ...many, start: null, end: null };
  return { venue, ...many, start: Math.min(...ranks), end: 4 + releaseRank(Math.max(...ranks)) };
}

// Same venue for the next-day rule = the same PROPERTY (owner ask 2026-12-13: Aura, Poolside and Valencia are halls of Exotica - a
// piece moves between them in time, so a Night hold at Aura must not block a Morning booking at Poolside the next day). A hall's
// property comes from settings.venueParents (hall -> property, may be a JSON string); a name with no parent is its own property.
// MIRRORED IN SQL: venue_group_name / event_day_slot (supabase/migrations/081_next_day_rule_same_property.sql).
// Cached on the raw venueParents value (the same string / object gives the same map): Build asks this for every element on every
// keystroke, and re-parsing it each time was the biggest single cost of typing there (perf, 2026-12-13). Treat the map as read-only.
let _pnRaw, _pnMap;
function parentsNorm(settings) {
  const raw = settings?.venueParents || {};
  if (_pnMap && raw === _pnRaw) return _pnMap;
  let p = raw;
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } }
  const out = new Map();
  if (p && typeof p === "object") Object.entries(p).forEach(([k, v]) => { const kk = normVenue(k), vv = normVenue(v); if (kk && vv) out.set(kk, vv); });
  _pnRaw = raw; _pnMap = out;
  return out;
}
export function venueGroupOf(normName, settings) {
  const n = normVenue(normName);
  if (!n) return null;
  return parentsNorm(settings).get(n) || n;
}
// The one property a day's window is at, or null when it spans several (or has no venue).
export function slotGroup(slot, settings) {
  if (!slot) return null;
  const list = Array.isArray(slot.venues) && slot.venues.length ? slot.venues : [slot.venue];
  const map = parentsNorm(settings);
  const groups = new Set(list.map((v) => { const n = normVenue(v); return n ? (map.get(n) || n) : ""; }));
  return groups.size === 1 ? ([...groups][0] || null) : null;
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
// useFn(fn, fnIdx) (optional): only the functions that pass - the ones a given item is really in (owner report
// 2026-12-10: Yastika's 11 Dec had Haldi Morning + Mehendi Night, so an item used only at the Night function was
// held from Morning and read short against another deal's Sundowner the day before). When no function on the
// date passes (the item's function is not known), the whole day of the deal, as before.
export function dealDaySlot(fns, date, useFn) {
  const onDate = [];
  (fns || []).forEach((fn, i) => { if ((fn?.fnDate ?? fn?.date) === date) onDate.push([fn, fn?.fnIdx ?? i]); });
  const picked = typeof useFn === "function" ? onDate.filter(([fn, i]) => useFn(fn, i)) : onDate;
  const pairs = (picked.length ? picked : onDate).map(([fn]) => ({ venue: fn?.fnVenue ?? fn?.venue, shift: fn?.fnShift ?? fn?.shift ?? "" }));
  if (!pairs.length) return { venue: null, start: null, end: null };
  return slotOfPairs(pairs);
}

// Does this function of a Studio deal use the inventory item directly (an enabled zone element with a qty, not FOC)?
export function fnUsesItem(fn, itemId) {
  if (!fn || !itemId) return false;
  const enabled = fn.enabledEls || {};
  return Object.entries(fn.zoneElements || {}).some(([zk, els]) => enabled[zk] && Array.isArray(els)
    && els.some((el) => el && el.invId === itemId && !el.foc && (Number(el.qty) || 0) > 0));
}

// The deal's hold window for ONE item on `date`, as one row of the build sees it: the row's own function (fnIdx)
// when it is on that date - each row's need is checked over its own function's window (another function's row of
// the same item checks its own); without a row, every function that date that uses the item; else the whole day.
// Window data from `fns`; usage from `usageFns` (defaults to fns) - Studio reads windows from its render-fresh
// function list and usage from the full function data.
export function itemDaySlot(fns, date, itemId, fnIdx, usageFns) {
  if (fnIdx != null && (fns || []).some((fn, i) => (fn?.fnIdx ?? i) === fnIdx && (fn?.fnDate ?? fn?.date) === date)) {
    return dealDaySlot(fns, date, (fn, i) => i === fnIdx);
  }
  const use = usageFns || fns;
  return dealDaySlot(fns, date, (fn, i) => fnUsesItem(use?.[i] ?? fn, itemId));
}

// A stored hold's own window: entry.slot = [start, end] in that day's ranks (start 0..3, end 4..6), written by
// Studio for the functions the item is in. null when absent or not a valid window (then the event's whole day).
// MIRRORED IN SQL: block_entry_slot_rank (supabase/migrations/078_item_hold_window.sql).
export function entrySlotRanks(entry) {
  const s = entry?.slot;
  if (!Array.isArray(s) || s.length !== 2) return null;
  const a = s[0], b = s[1];
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 0 || a > 3 || b < 4 || b > 6) return null;
  return [a, b];
}

// A window's [start, end] for storing on a hold, or null when its shift is not known.
export function slotRanks(slot) {
  return slot && slot.start != null && slot.end != null ? [slot.start, slot.end] : null;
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
