// A truss/platform/batta allocation date-entry's `events` array should never count a cancelled
// event_order's hard hold as real demand — mirrors lib/ims/liveBlocks.js's own reasoning for the
// regular inventory `blocks` table (see that file's header), applied here to truss_allocations /
// platform_allocations / batta_allocations instead. IMS's own promote effects (IMS.jsx) already stop
// writing cancelled orders' holds and opportunistically strip them from any date they're already
// rewriting for another reason, but every READER still needs this filter too — both as the immediate
// fix for holds that already exist on a cancelled order (before any DB backfill/migration 073 runs),
// and as a backstop against any future writer race.
//
// Only "state !== soft" entries are checked against cancelled-event-order ids — a soft (tentative,
// not-yet-sold) hold is never tied to an event_orders row the way a hard one is (see allocPromote.js),
// so it is always kept regardless of any eoId it happens to carry.
//
// NEVER pass a filtered result to a WRITER (setTrussAlloc/setPlatformAlloc/setBattaAlloc/
// allocate*ForDate persisted back to IMS state) — same rule as liveBlocks.js: a writer that persists
// a filtered copy would silently re-derive stockSummary/shortageBorne from an incomplete event list
// for every OTHER reader too. This module is read-only, every time.

import { cancelledEventIds } from "./liveBlocks.js";

const toSet = (eventOrdersOrSet) => (eventOrdersOrSet instanceof Set ? eventOrdersOrSet : cancelledEventIds(eventOrdersOrSet));

// events[] -> the same array minus any non-soft entry whose eoId belongs to a cancelled event_orders
// row. Returns the SAME array reference when nothing was removed, so a memoized caller sees no change.
export function liveAllocEvents(events, eventOrdersOrSet) {
  const list = Array.isArray(events) ? events : [];
  const cancelled = toSet(eventOrdersOrSet);
  if (!cancelled.size || !list.length) return list;
  const kept = list.filter((ev) => !(ev && ev.state !== "soft" && cancelled.has(ev.eoId)));
  return kept.length === list.length ? list : kept;
}

// One allocation date-entry ({events, ...stockSummary/pool fields}) -> the same entry when its events
// are unchanged, else a shallow copy with `events` replaced. Everything else on the entry (stockSummary,
// pool, etc.) is left as stored — this does NOT recompute feasibility; a caller that needs a
// recomputed stockSummary (e.g. a dashboard showing stock bars) must re-run the domain's own
// allocate*ForDate over the live events itself (see StructurePlanningTab.jsx).
export function liveAllocDateEntry(dateEntry, eventOrdersOrSet) {
  if (!dateEntry || !Array.isArray(dateEntry.events)) return dateEntry;
  const ev = liveAllocEvents(dateEntry.events, eventOrdersOrSet);
  return ev === dateEntry.events ? dateEntry : { ...dateEntry, events: ev };
}
