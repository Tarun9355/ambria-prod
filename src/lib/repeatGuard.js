// Is a ♻ Repeat backed by a setup that is actually standing at the venue? (owner ask 2026-11-27, venue audit #2)
// A zone / item marked Repeat is billed at the Repeat discount and loads nothing - it trusts that the setup is already up. That holds only
// when something was set up at the SAME venue just before: an earlier function of this booking there (the same day, earlier in the day,
// or the day before), or another event at that venue on the same day or the day before (back-to-back bookings at a fixed venue).
// Amit Gulati: Exotica on the 27th, Pushpanjali on the 28th marked Repeat - nothing stood at Pushpanjali, so its furniture would never load.
// fns: this booking's functions [{ venue, date, shift }]; others: other live events' functions [{ venue, date }].
// Returns a Set of the indexes (into fns) whose Repeat is backed.
import { venueKey } from "./venueKey.js";

const SHIFT_RANK = { morning: 0, brunch: 1, lunch: 2, sundowner: 3, evening: 4, dinner: 5, night: 6, "late night": 7, latenight: 7 };
const shiftRank = (s) => { const r = SHIFT_RANK[String(s || "").trim().toLowerCase()]; return r == null ? 9 : r; };
const dayOf = (d) => { const t = Date.parse(String(d || "").slice(0, 10)); return Number.isFinite(t) ? Math.round(t / 86400000) : null; };

// What backs each function's Repeat: Map(index -> { fns: [indexes of this booking's earlier functions at the venue], other: bool
// (another booking there just before), unchecked: bool (no venue / date to check) }). Functions with nothing behind them are absent.
export function repeatBackersFns(fns, others = []) {
  const list = Array.isArray(fns) ? fns : [];
  const out = new Map();
  list.forEach((f, i) => {
    const v = venueKey(f?.venue || ""), d = dayOf(f?.date);
    if (!v || d == null) { out.set(i, { fns: [], other: false, unchecked: true }); return; } // no venue or date to check against: not second-guessed
    const fromBooking = [];
    list.forEach((g, j) => {
      if (j === i || venueKey(g?.venue || "") !== v) return;
      const gd = dayOf(g?.date);
      if (gd == null) return;
      if (d - gd === 1) { fromBooking.push(j); return; }
      if (d === gd) { const a = shiftRank(g?.shift), b = shiftRank(f?.shift); if (a < b || (a === b && j < i)) fromBooking.push(j); }
    });
    const fromOther = (others || []).some((g) => {
      if (venueKey(g?.venue || "") !== v) return false;
      const gd = dayOf(g?.date);
      if (gd == null) return false;
      if (d - gd === 1) return true;
      // the same day: only a show earlier in the day leaves a setup standing for ours (unknown shifts are not second-guessed)
      if (d === gd) { const a = shiftRank(g?.shift), b = shiftRank(f?.shift); return a === 9 || b === 9 || a < b; }
      return false;
    });
    if (fromBooking.length || fromOther) out.set(i, { fns: fromBooking, other: fromOther, unchecked: false });
  });
  return out;
}

export function repeatBackedFns(fns, others = []) {
  return new Set(repeatBackersFns(fns, others).keys());
}

// IMS shape: an event order's functions and the other live events' functions.
// Another booking counts as a setup unless it is cancelled - a just-booked (pending) order is a real booking (same rule as liveBlocks).
export const isSetupOrder = (eo) => !!eo && String(eo.status || "").toLowerCase() !== "cancelled";

// Other bookings' functions, for repeatBackedFns: never this order or another order of the same client (a duplicate order of the same
// deal must not back its own Repeat).
export function otherEventFns(eventOrders, { selfId = null, clientId = null } = {}) {
  const others = [];
  (eventOrders || []).forEach((eo) => {
    if (!eo || (selfId && eo.id === selfId) || (clientId && eo.clientId === clientId) || !isSetupOrder(eo)) return;
    const efs = Array.isArray(eo.functionsDetail) && eo.functionsDetail.length ? eo.functionsDetail : [{ venue: eo.venue, date: eo.date, shift: eo.shift }];
    efs.forEach((f) => others.push({ venue: f?.venue || eo.venue, date: f?.date || eo.date, shift: f?.shift || eo.shift }));
  });
  return others;
}

export function repeatBackersOfEvent(sel, eventOrders) {
  const fns = (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).map((f) => ({ venue: f?.venue || sel?.venue, date: f?.date || sel?.date, shift: f?.shift || sel?.shift }));
  return repeatBackersFns(fns, otherEventFns(eventOrders, { selfId: sel?.id, clientId: sel?.clientId }));
}
export function repeatBackedOfEvent(sel, eventOrders) {
  return new Set(repeatBackersOfEvent(sel, eventOrders).keys());
}

// A floor / part counted as standing at the venue: marked Repeat, and its function's Repeat is backed (no backing info: trusted).
export const isStandingPart = (p, repeatBacked = null) => !!p?.repeat && (!repeatBacked || p.fnIdx == null || repeatBacked.has(Number(p.fnIdx)));
