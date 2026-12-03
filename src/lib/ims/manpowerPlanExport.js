// ═══ Monthly manpower requirement — cross-event aggregation for ONE department ═══
// Owner ask (2026-12-01): a department head needs to book contract labour a month ahead instead of
// function-by-function. Nothing here recomputes manpower from scratch — every sold event already
// carries a day-wise crew schedule (Deal Check → Sync planning → event_orders.manpowerDetail), read
// the exact same way DepartmentOpsTab.jsx's own Manpower panel already does, via buildEventCrewByDept
// (deptCrew.js). This file only buckets that existing per-event, per-day data by REAL calendar date,
// across every sold event whose schedule touches the visible range.
import { buildEventCrewByDept } from "./deptCrew";
import { isLiveEventOrder } from "./helpers";
import { venueCalendarColor } from "./fixedVenues";

const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// pickMonth is {y, m} with m 0-indexed (new Date().getMonth()) — the exact shape DepartmentOpsTab.jsx's
// own "Today ‹ December 2026 ›" calendar nav already keeps in state. Read it from there, never derive
// a separate "today's month" here, so this always follows whatever the calendar is showing.
export function monthRange({ y, m }) {
  const from = `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const lastDay = new Date(y, m + 1, 0).getDate();
  const to = `${y}-${String(m + 1).padStart(2, "0")}-${String(lastDay).padStart(2, "0")}`;
  return { from, to };
}

// A schedule day's real calendar date. Most days ARE their own date; a back-to-back-functions
// dismantle day is keyed "${date}:btwdismantle" (never a real date — DealCheckOverlay.jsx's dayList
// builder) because the day after `afterDate` is already that event's own next function day. Its
// crew still needs booking on that real day, so it lands there too.
function scheduleDayDate(d) {
  if (typeof d?.date === "string" && d.date.includes(":btwdismantle")) {
    return d.afterDate ? addDays(d.afterDate, 1) : null;
  }
  return d?.date || null;
}

// Same shape as DepartmentOpsTab.jsx's own fnForDate: falls back to the first function when `date`
// isn't itself one of this event's function dates (every −1 setup / dismantle day, which have no
// function of their own). Known, accepted imperfection (QA agent flagged 2026-12-01), inherited
// from that same house convention: a multi-venue deal's setup/dismantle day is filtered by
// function 1's venue, which can be the wrong one of the deal's several venues. Real enough to note,
// rare enough (and already accepted everywhere else this convention is used) not to special-case.
const fnForDate = (eo, date) => {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  return fns.find((f) => String(f?.date || "").slice(0, 10) === date) || fns[0] || null;
};

// A function date (not a remapped btwdismantle one) is what the venue-legend filter resolves
// against — the same per-date venue lookup the calendar picker's own pickByDate already uses, so
// "Pushpanjali only" means the same thing here as it does on screen.
function passesVenueFilter(eo, functionDate, settings, venueFilter) {
  // one code, or several (the legend picks several at once since 2026-12-03); none = every venue
  const codes = Array.isArray(venueFilter) ? venueFilter : venueFilter ? [venueFilter] : [];
  if (!codes.length) return true;
  const code = venueCalendarColor(settings, fnForDate(eo, functionDate)?.venue || eo.venue || "").code;
  return codes.includes(code);
}

// Does any of this event's own function dates plausibly touch the range, once a −1 setup day
// (before) and a dismantle day (after) are accounted for? Pure pre-filter so events months away
// are never run through buildEventCrewByDept, and never show up in `skipped` for a department they
// were never going to contribute to anyway.
// Known, accepted gap (QA agent flagged 2026-12-01): an event whose function dates sit in the
// months on EITHER SIDE of the visible one, with only a long retained "gap" phase running through
// it (no setup/dismantle/function day of its own actually in or near this month), would be dropped
// here before its gap days are ever looked at. Real multi-month gaps between a venue's own
// functions are rare enough that this is accepted for v1, same way DepartmentOpsTab.jsx's own
// fnForDate (just below) accepts an imperfect venue fallback for the same two phases.
function overlapsRange(eo, from, to) {
  const lo = addDays(from, -2), hi = addDays(to, 1);
  return (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).some((f) => {
    const d = String(f?.date || "").slice(0, 10);
    return d && d >= lo && d <= hi;
  });
}

/**
 * @param {object[]} orders - every event_orders row (sold + pending + cancelled — filtered here)
 * @param {{y:number,m:number}} pickMonth - same shape as DepartmentOpsTab's own calendar-nav state
 * @param {string} dept - one of lib/ims/deptClassify's DEPTS
 * @param {string|null} venueFilter - the active venue-legend code, or null for every venue
 * Returns:
 *   days[date][type] = count (summed across every event that needs that type that day — different
 *     events' crews are different people, genuinely needed at once, so days add; a single event's
 *     own colliding schedule entries for the same real date — the btwdismantle case — do not: the
 *     larger of the two wins, since that is the same crew, not two).
 *   typeTotals[type] = sum of days[*][type] across the whole range (a month-total column).
 *   peak[type] = { date, count } — this type's busiest single day in the range.
 *   events[] = one row per (event, schedule day, type) that landed in range — the paper trail each
 *     number in `days` can be traced back to.
 *   skipped[] = sold events overlapping the range with no day-wise plan at all for this department
 *     (never synced, or sold before Deal Check started saving one) — never silently shown as zero.
 */
export function buildManpowerPlan({ orders, pickMonth, dept, settings, inventory, flowerPatterns, venueFilter = null }) {
  const { from, to } = monthRange(pickMonth);
  const perEventDay = {}; // eo.id -> date -> type -> count (max within one event, see scheduleDayDate)
  const events = [];
  const skipped = [];

  (orders || [])
    .filter((eo) => isLiveEventOrder(eo) && overlapsRange(eo, from, to))
    .forEach((eo) => {
      const label = { id: eo.id, client: eo.clientName || "Event" };
      let crew;
      try {
        crew = buildEventCrewByDept({ sel: eo, settings, inventory, flowerPatterns }).find((x) => x.dept === dept)?.crew;
      } catch {
        // A malformed/legacy event_orders row must never take down the whole export — one event's
        // crew failing to build is exactly what "no day-wise plan" already means to a reader (QA
        // agent catch, 2026-12-01: an old-shape manpowerDetail could throw inside buildDeptCrew).
        skipped.push(label);
        return;
      }
      if (!crew) return; // buildEventCrewByDept always returns one entry per DEPTS; defensive only
      // ── WHAT COUNTS AS "SKIPPED" (QA agent catch, 2026-12-01) ──
      // Only a genuine "this needs a resync" case, never "this department legitimately has zero
      // crew here" — the three cases below are ALL normal and must contribute silently, not flood
      // the list: (a) !hasMpSnapshot alone is event-wide, not per-department, so it's the right
      // signal for "Deal Check never synced this event at all"; (b) a department with none of its
      // own primary manpower types (Furniture/Fabric — pooled into Structure since 2026-11-07,
      // deptCrew.js's DEPT_MP) legitimately has an empty mpRows on every event, synced or not;
      // (c) a department whose only row is Supervisors (excluded above) is the same "nothing of
      // OUR own to show" case, not a sync gap.
      if (!crew.hasMpSnapshot) { skipped.push(label); return; } // never synced at all
      if (!crew.mpRows.length) return; // synced; this department simply has none of its own crew types
      const nonSupRows = crew.mpRows.filter((r) => r.type !== "Supervisors");
      if (!nonSupRows.length) return; // only Supervisors here — excluded by design, not a gap
      const anyDayWise = nonSupRows.some((r) => Array.isArray(r.schedule) && r.schedule.length > 0);
      if (!anyDayWise) { skipped.push(label); return; } // synced, but no day-wise detail at all — needs a resync

      nonSupRows.forEach((r) => {
        if (!Array.isArray(r.schedule)) return;
        r.schedule.forEach((d) => {
          try {
            const date = scheduleDayDate(d);
            if (!date || date < from || date > to) return;
            const fnDate = d.phase === "dismantle" && typeof d.date === "string" && d.date.includes(":btwdismantle") ? d.afterDate : d.date;
            if (!passesVenueFilter(eo, fnDate, settings, venueFilter)) return;
            const winOverridden = !!(crew.mpWinCount[r.type] && crew.mpWinCount[r.type][d.date] && Object.keys(crew.mpWinCount[r.type][d.date]).length);
            const idsRaw = crew.effWinIds(r, d);
            const ids = Array.isArray(idsRaw) ? idsRaw : []; // a malformed mpWin override must never crash the whole export
            const count = winOverridden
              ? Math.max(0, ...ids.map((id) => Number(crew.effShift(r, d, id)) || 0))
              : Math.round(crew.effDay(r, d));
            if (!(count > 0)) return;
            const byDate = (perEventDay[eo.id] = perEventDay[eo.id] || {});
            const byType = (byDate[date] = byDate[date] || {});
            byType[r.type] = Math.max(byType[r.type] || 0, count);
            events.push({ id: eo.id, client: eo.clientName || "Event", date, type: r.type, phase: d.phase, count });
          } catch {
            // one malformed schedule day must never drop the whole event's remaining days
          }
        });
      });
    });

  const days = {};
  const typeTotals = {};
  const peak = {};
  Object.values(perEventDay).forEach((byDate) => {
    Object.entries(byDate).forEach(([date, byType]) => {
      Object.entries(byType).forEach(([type, count]) => {
        days[date] = days[date] || {};
        days[date][type] = (days[date][type] || 0) + count;
      });
    });
  });
  Object.entries(days).forEach(([date, byType]) => {
    Object.entries(byType).forEach(([type, count]) => {
      typeTotals[type] = (typeTotals[type] || 0) + count;
      if (!peak[type] || count > peak[type].count) peak[type] = { date, count };
    });
  });

  return { range: { from, to }, days, typeTotals, peak, events, skipped };
}
