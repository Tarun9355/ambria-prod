// ═══ Event-wide truck/receiving helpers ═══
// `event_orders.data.trucks` is shared by every department on an event (truck.loads[dept] = {
// itemKey: qty }, truck.extra[dept] = { itemKey: qty } for overload/spares) — see
// DepartmentOpsTab.jsx's own "ONE SET OF TRUCKS FOR THE WHOLE EVENT" comment for the full history.
// DepartmentOpsTab.jsx reads this re-keyed down to ONE department's slice (the `trucks` memo there).
// This file instead reads it across EVERY department at once, for the Site Supervisor page, which
// needs a truck's whole manifest (every department's items riding on it), not one department's view.
//
// A truck can make more than one trip (owner ask, 2026-11-23) - loads/extra/custom/status now live
// per trip (`truck.trips[]`), not on the truck itself. tripsOf() is the ONE place that reads a
// truck's trips, shared by this file and DepartmentOpsTab.jsx so there is never a second, divergent
// idea of what a truck's trips are.
//
// It works directly off the stored load keys rather than re-deriving each department's flat item
// list (DepartmentOpsTab.jsx's own `flatDeptItems`/`kitPartOfDept`, which needs that department's
// Deal Check snapshot, fabric grouping, etc.) — a load key already carries enough to look the item
// up in the global inventory list ("inv:<id>", optionally "@<kitname>" for a kit component) or, for
// an item with no inventory id at all (e.g. a folded fabric-colour group, "nm:<name>"), to fall
// back to a readable version of the key's own text. That keeps this file simple and dept-agnostic,
// at the cost of a plainer label for the rare "nm:" item (no photo, title-cased key text).
// platformLoadRows.js itself imports tripsOf FROM this file (its own platformLoadMode) - this is a
// deliberate two-way reference, not an accident: neither side calls the other at module-evaluation
// time (only from inside later function bodies), so it resolves fine under ESM's live bindings.
import { platformPieceLabel } from "./platformLoadRows.js";
import { isLiveEventOrder } from "./helpers.js";
import { normVenue } from "./fixedVenues.js";

export const TRUCK_STATUS = ["loading", "dispatched", "at-site", "returned"];
export const TRUCK_STATUS_LABEL = { loading: "Loading", dispatched: "Dispatched", "at-site": "At site", returned: "Returned" };

const titleCase = (s) => String(s || "").replace(/_+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase());

// A truck saved before trips existed has no `trips` array at all - treated as exactly ONE trip,
// built from its own (now legacy) top-level loads/extra/custom/status, so nothing already loaded or
// dispatched ever needs re-entering. Never mutates `t`; always returns a fresh array.
export function tripsOf(t) {
  if (Array.isArray(t?.trips) && t.trips.length) return t.trips;
  return [{ id: (t?.id || "trip") + "_trip1", status: t?.status || "loading", loads: t?.loads || {}, extra: t?.extra || {}, custom: t?.custom || {} }];
}

// ── WHO DISPATCHED A TRIP, AND ITS SERIAL ── (owner ask 2026-12-05: "dispatch mai serial number daaldo and dispatched by krke naam
// bhi dikhayega kisne kra") A trip that leaves Loading is stamped once, on the trip itself (trip.dispatchedBy / dispatchedAt /
// serial) - so it rides along with the truck in event_orders.data.trucks, no new column. The serial counts the dispatches of ONE
// event, 1, 2, 3 in the order they left. Trips that left before this existed carry no stamp: the Challan History list numbers them
// 1..k by start time, and the first stamped serial continues from there (nextDispatchSerial), so nothing repeats.
export const tripLeft = (tr) => (tr?.status || "loading") !== "loading";

// The serial the next trip to leave on this event takes. `skip`: trip ids to leave out of the count (trips leaving right now).
export function nextDispatchSerial(trucks, skip = null) {
  let legacy = 0, max = 0;
  (Array.isArray(trucks) ? trucks : []).forEach((t) => tripsOf(t).forEach((tr) => {
    if (!tripLeft(tr) || skip?.has(tr.id)) return;
    const s = Number(tr.serial) || 0;
    if (s > 0) max = Math.max(max, s); else legacy += 1;
  }));
  return Math.max(legacy, max) + 1;
}

// `next` = the event's trucks after a change, `prev` = before it. Every trip that went from Loading to any other status in that
// change is stamped with who did it, when, and the next serial; nothing else is touched. Returns `next` itself when no trip left.
// who: { name }  ·  now: ms (a test passes its own)
export function stampDispatches(prev, next, who = {}, now = Date.now()) {
  const list = Array.isArray(next) ? next : [];
  const wasLoading = new Set();
  (Array.isArray(prev) ? prev : []).forEach((t) => tripsOf(t).forEach((tr) => { if (!tripLeft(tr)) wasLoading.add(tr.id); }));
  const leaving = new Set();
  list.forEach((t) => { if (!Array.isArray(t?.trips)) return; t.trips.forEach((tr) => { if (tripLeft(tr) && wasLoading.has(tr.id) && !tr.dispatchedAt) leaving.add(tr.id); }); });
  if (!leaving.size) return next;
  let serial = nextDispatchSerial(list, leaving);
  const by = String(who?.name || "").trim();
  return list.map((t) => (!Array.isArray(t?.trips) || !t.trips.some((tr) => leaving.has(tr.id)) ? t
    : { ...t, trips: t.trips.map((tr) => (leaving.has(tr.id) ? { ...tr, dispatchedBy: by, dispatchedAt: now, serial: serial++ } : tr)) }));
}

// A truck's creation order from its id, for "Truck N" (oldest = Truck 1). Ids are "trk_" + Date.now() in base 36 (8 characters) + 4 random
// ones; older ones were "trk_" + the plain decimal time. Reading the base-36 kind as a decimal number gave NaN -> 0 for every truck, so
// the number followed the list order instead and a truck added later (it goes to the top) took "Truck 1" from the first one (owner report
// 2026-11-27: essentials put on Truck 1 then showed on "Truck 2").
export function truckOrderOf(id) {
  const rest = String(id || "").replace(/^trk_/, "");
  if (/^\d+$/.test(rest)) return Number(rest);
  const ts = parseInt(rest.slice(0, 8), 36);
  return Number.isFinite(ts) ? ts : 0;
}

// Where a trip goes: one function of the booking (trip.fnIdx = its index in functionsDetail), or not set (null - every function).
// Owner ask 2026-11-27 (Amit Gulati, Exotica 27 Nov + Pushpanjali 28 Nov): a truck must say which venue it is for, so each site sees
// only its own trucks arriving.
export const tripFnOf = (trip) => (trip && trip.fnIdx != null && Number.isFinite(Number(trip.fnIdx)) ? Number(trip.fnIdx) : null);
export const fnLabelOf = (fd, i) => [fd?.type || `Function ${i + 1}`, fd?.venue, String(fd?.date || "").slice(0, 10)].filter(Boolean).join(" · ");
// Every trip of THIS truck that belongs to the same calendar day as `referenceTrip` (owner ask,
// 2026-12-02): a truck loaded for several of a day's functions should produce ONE combined,
// multi-page challan — Download PDF and Print challan both walk this list, one page per trip,
// instead of the single trip they used to print alone.
//
// A trip set to "all functions" (fnIdx === null — tripFnOf above) has no single day of its own. It
// already counts for every function on the Site page (trucksForFn never drops it); here it's swept
// into EVERY day's group the same way, labelled "All functions" on its own page, rather than left
// out of a combined challan it's genuinely part of. Clicking print/download directly ON a
// not-set trip has no day to narrow around at all, so it widens all the way out to every trip this
// truck has — the broadest case naturally produces the broadest output.
//
// Same normalisation every other date comparison in this codebase already uses (DepartmentOpsTab.jsx's
// own day-wise manpower code, deptCrew.js) — a date saved with a time part ("…T00:00:00Z") must still
// match a plain "YYYY-MM-DD" one, or a trip silently drops out of its own day's group.
const fnDateOf = (mpFns, fi) => String(mpFns?.[fi]?.date || "").slice(0, 10) || null;

// Trips of ONE truck belonging to `day` (an "all functions" trip — fnIdx === null, no day of its
// own — always counts too, see sameDayTripGroup's own header), in function order.
const sortByFn = (trips) => [...trips].sort((a, b) => {
  const fa = tripFnOf(a), fb = tripFnOf(b);
  if (fa == null && fb == null) return 0;
  if (fa == null) return 1;
  if (fb == null) return -1;
  return fa - fb;
});
function tripsOnDay(allTrips, mpFns, day) {
  if (!day) return [];
  return sortByFn((allTrips || []).filter((tr) => {
    const fi = tripFnOf(tr);
    return fi == null || fnDateOf(mpFns, fi) === day;
  }));
}

// Order: function-scoped trips first, in the SAME order as the function picker ("Goes to:")
// lists them, then "all functions" trips last — a predictable page order, not storage order.
export function sameDayTripGroup(allTrips, referenceTrip, mpFns) {
  const refFi = tripFnOf(referenceTrip);
  if (refFi == null) return sortByFn(allTrips || []);
  const refDate = fnDateOf(mpFns, refFi);
  return refDate ? tripsOnDay(allTrips, mpFns, refDate) : [referenceTrip].filter(Boolean);
}

// A vehicle registration, reduced to just its LAST 4 DIGITS for matching ACROSS events (owner's
// call, 2026-12-02) — loose on purpose: staff type a plate every which way ("DL 1AB 1234",
// "dl1ab1234", "DL-1AB-1234", a state code left off entirely), and the last 4 digits are what
// people actually read off at a glance to confirm "same truck". Fewer than 4 digits on record at
// all (a blank/garbled entry) returns "" — the empty-string guard in crossEventTripsForVehicle
// below then treats it as unmatchable, rather than letting a 1-2 digit key loosely match everything.
const compactVehicle = (v) => {
  const digits = String(v || "").replace(/\D/g, "");
  return digits.length >= 4 ? digits.slice(-4) : "";
};

// Every OTHER sold event's trucks that are physically the SAME truck as `vehicleNumber` (matched by
// the registration's last 4 digits alone — owner's call, 2026-12-02: a driver can be a relief/
// substitute on the same truck, so requiring driver/phone to match too would miss a real match, and
// a full-plate match is stricter than people actually read a plate off as "the same truck"). This is
// what makes "the same truck shared across two completely different booked deals on one day"
// findable — event_orders.data.trucks is per-event, with no id of its own linking "this truck"
// across two different bookings, so the plate (loosely) is the one practical signal there is.
//
// Sold events only (`isLiveEventOrder`) — a pending/negotiating deal's truck plan could still change
// or fall through, so it should never get silently combined onto a confirmed booking's challan.
// Returns one entry per matching event+truck: { eo, truck, trips } — `trips` already day-filtered
// and sorted the same way sameDayTripGroup sorts a single truck's own trips.
export function crossEventTripsForVehicle(eventOrders, vehicleNumber, day, excludeEoId) {
  const norm = compactVehicle(vehicleNumber);
  if (!norm || !day) return [];
  const out = [];
  (eventOrders || []).forEach((eo) => {
    if (!eo || eo.id === excludeEoId) return;
    if (!isLiveEventOrder(eo)) return;
    const mpFns = Array.isArray(eo.functionsDetail) ? eo.functionsDetail : [];
    // Does this OTHER booking have anything on `day` at all? An "all functions" trip (fnIdx ===
    // null) only ever meant "every function of ITS OWN booking" — tripsOnDay below treats it as
    // matching any day unconditionally, which is right WITHIN one event (that's what makes the
    // already-shipped same-booking combining work) but wrong ACROSS events: without this gate, a
    // vendor truck's no-fnIdx trip (every single-function booking's only trip has one, since the
    // "Goes to" picker never even shows with just one function — DepartmentOpsTab.jsx) would match
    // every day on every one of that truck's past and future bookings (QA agent catch, 2026-12-02).
    // A booking with no functionsDetail at all (a legacy shape) falls back to its own plain `.date`.
    const eventHasDay = mpFns.length ? mpFns.some((f) => String(f?.date || "").slice(0, 10) === day) : String(eo?.date || "").slice(0, 10) === day;
    if (!eventHasDay) return;
    const trucks = Array.isArray(eo.trucks) ? eo.trucks : [];
    trucks.forEach((truck) => {
      if (!truck || compactVehicle(truck.vehicle) !== norm) return;
      const trips = tripsOnDay(tripsOf(truck), mpFns, day);
      if (trips.length) out.push({ eo, truck, trips });
    });
  });
  return out;
}

// Day(s) to search OTHER bookings against for a given trip (owner's call, 2026-12-02): a trip scoped
// to one specific function narrows to exactly that function's day. A trip with no function picked
// ("all functions") has no day of its own, but its OWN booking still does — the "Goes to" picker
// never even shows with just one function, so a single-function booking's trip always has no fnIdx
// set despite having an entirely unambiguous day. Resolves every DISTINCT day the booking's own
// functions touch: one (the common case) behaves exactly as if that one day had been picked; more
// than one (the booking's own functions genuinely span different days, still no function chosen for
// this truck) searches EVERY one of them — the truck could plausibly be this booking's truck for any
// of its days, and each day search stays gated by both the shared vehicle and that day's own
// eventHasDay check above.
function candidateCrossSearchDates(trip, ownFns) {
  const fi = tripFnOf(trip);
  if (fi != null) { const d = String(ownFns?.[fi]?.date || "").slice(0, 10); return d ? [d] : []; }
  return [...new Set((ownFns || []).map((f) => String(f?.date || "").slice(0, 10)).filter(Boolean))];
}

// Every cross-booking page for `refTrip`, across every candidate day above — wraps the per-day
// search and its de-duplication (the same other-booking trip can match more than one of this trip's
// own candidate days, e.g. an "all functions" trip in that OTHER booking too) in one place, so Dept
// Ops and the Site tab can never diverge on how several candidate days get combined. Returns
// `{ eo, truck, trip }` tuples, ready for a caller to tag with its own `own: false`.
export function crossEventPagesFor(eventOrders, vehicleNumber, refTrip, ownFns, excludeEoId) {
  const pages = [];
  const seen = new Set();
  candidateCrossSearchDates(refTrip, ownFns).forEach((day) => {
    crossEventTripsForVehicle(eventOrders, vehicleNumber, day, excludeEoId).forEach(({ eo, truck, trips }) => {
      trips.forEach((trip) => {
        const key = eo.id + "|" + truck.id + "|" + trip.id;
        if (seen.has(key)) return;
        seen.add(key);
        pages.push({ eo, truck, trip });
      });
    });
  });
  return pages;
}

// The IST calendar day a trip went out (its dispatch stamp), else the day it was started (trip ids are "trip_" + Date.now() in base
// 36 + 3 random characters). "" when neither is known (a truck from before trips existed).
export function tripDayOf(trip) {
  let ms = Number(trip?.dispatchedAt) || 0;
  if (!ms) {
    const m = /^trip_([0-9a-z]{8})/.exec(String(trip?.id || ""));
    const ts = m ? parseInt(m[1], 36) : 0;
    if (ts > 1.5e12 && ts < 4e12) ms = ts;
  }
  return ms ? new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10) : "";
}

// The function a trip with no "Goes to" was loaded for (owner ask 2026-12-10: "loading from different dates or venues must never get
// mixed up" - Alankrita's truck for Evara Farms showed as arriving at Deewan Palace): the first function on or after the day it went
// out / was started, else the last one. null when that can't be told (no day, or no function has a date).
export function tripAnchorFn(trip, mpFns) {
  const day = tripDayOf(trip);
  if (!day) return null;
  const dated = (mpFns || []).map((f, fi) => ({ fi, d: String(f?.date || "").slice(0, 10) })).filter((x) => x.d).sort((a, b) => a.d.localeCompare(b.d) || a.fi - b.fi);
  if (!dated.length) return null;
  return (dated.find((x) => x.d >= day) || dated[dated.length - 1]).fi;
}

// Does this trip bring things to function `fi`? Its own "Goes to" decides; "All functions" serves every function; a trip with no
// destination serves the functions at the venue of the function it was loaded for (tripAnchorFn) - every function when that can't be
// told, as before. Without mpFns: the old rule (no destination = every function).
export function tripServesFn(trip, fi, mpFns) {
  const own = tripFnOf(trip);
  if (own != null) return own === fi;
  if (trip?.fnAll || !mpFns) return true;
  const a = tripAnchorFn(trip, mpFns);
  if (a == null || !mpFns[a] || !mpFns[fi]) return true;
  return a === fi || normVenue(mpFns[a].venue) === normVenue(mpFns[fi].venue);
}

// The event's trucks with only the trips that go to function `fi` (tripServesFn); a truck with none left is dropped.
export function trucksForFn(trucks, fi, mpFns) {
  if (fi == null || fi === "all") return trucks || [];
  return (trucks || []).map((t) => {
    const trips = tripsOf(t).filter((tr) => tripServesFn(tr, fi, mpFns));
    return trips.length ? { ...t, trips } : null;
  }).filter(Boolean);
}

// A stored load key ("inv:<id>", "inv:<id>@<kitname>", "nm:<name>", or "nm:<name>|<photo>" for an
// item with no inventory id but its own reference photo - Carpet New's colour photo, say, which the
// key carries precisely so two differently-coloured floors of the same material name never share
// one load) → a display label + photo.
export function labelForLoadKey(key, inventory, trussInv) {
  const k = String(key || "");
  if (k.startsWith("plat:")) {
    const r = platformPieceLabel(k, trussInv);
    return r ? { label: r.label, photo: r.photo || "", invId: null } : { label: k, photo: "", invId: null };
  }
  if (k.startsWith("inv:")) {
    const invId = k.slice(4).split("@")[0];
    const item = (inventory || []).find((i) => String(i.id) === invId);
    if (item) return { label: item.name, photo: item.img || (Array.isArray(item.photoUrls) && item.photoUrls[0]) || "", invId };
    return { label: invId, photo: "", invId };
  }
  if (k.startsWith("nm:")) {
    const rest = k.slice(3);
    const sep = rest.indexOf("|");
    const name = sep === -1 ? rest : rest.slice(0, sep);
    const photo = sep === -1 ? "" : rest.slice(sep + 1);
    return { label: titleCase(name), photo, invId: null };
  }
  return { label: k, photo: "", invId: null };
}

// Every truck on the event, each carrying every department's load lines together (tagged by
// department) — what the Site Supervisor needs to see "what's on THIS truck", instead of
// DepartmentOpsTab.jsx's one-department-at-a-time `trucks` memo. Trucks with nothing loaded on
// them yet are still included (status is still worth showing), with an empty `lines` array.
// Summed across EVERY trip (a Receiving supervisor confirms what's physically on the truck when it
// arrives, whichever trip brought it - trip-by-trip detail belongs to Dept Ops' own loading screen).
export function truckManifest(sel, inventory, opts = {}) {
  const trucks = Array.isArray(sel?.trucks) ? sel.trucks : [];
  return trucks.map((t) => {
    const totals = new Map(); // `${dept}|${key}` -> { dept, key, planned, extra }
    tripsOf(t).forEach((trip) => {
      // a trip still "Loading" has not left: its pieces are on the truck but not on their way (Receiving shows them apart)
      const stillLoading = (trip?.status || "loading") === "loading";
      // a trip marked At site / Returned has reached the site; Dispatched is still on its way
      const reached = trip?.status === "at-site" || trip?.status === "returned";
      const depts = new Set([...Object.keys(trip.loads || {}), ...Object.keys(trip.extra || {}), ...Object.keys(trip.custom || {})]);
      depts.forEach((dept) => {
        const items = trip.loads?.[dept] || {};
        const extras = trip.extra?.[dept] || {};
        const keys = new Set([...Object.keys(items), ...Object.keys(extras)]);
        keys.forEach((key) => {
          const n = Number(items[key]) || 0;
          const extraN = Number(extras[key]) || 0;
          if (n <= 0 && extraN <= 0) return; // a spares-only line (extra > 0, no regular load) still counts
          const id = dept + "|" + key;
          const cur = totals.get(id) || { dept, key, planned: 0, extra: 0 };
          cur.planned += n; cur.extra += extraN;
          if (stillLoading) cur.loadingQty = (cur.loadingQty || 0) + n + extraN;
          if (reached) cur.arrivedQty = (cur.arrivedQty || 0) + n + extraN;
          totals.set(id, cur);
        });
        // Custom items (DepartmentOpsTab.jsx's addTripCustomItem — a department's own inventory pick,
        // never matched to a Build/Deal Check row, so never keyed into loads/extra at all) used to be
        // invisible here entirely: a truck loaded ONLY with custom items showed nothing on Site, with
        // nothing in the loading screen itself ever hinting why (owner report 2026-11-24 — the actual
        // cause behind "a loaded truck shows nothing in Receiving", not a missing dispatch status).
        (Array.isArray(trip.custom?.[dept]) ? trip.custom[dept] : []).forEach((row) => {
          const q = Number(row?.qty) || 0;
          if (q <= 0 || !row?.invId) return;
          const key = "inv:" + row.invId;
          const id = dept + "|" + key;
          const cur = totals.get(id) || { dept, key, planned: 0, extra: 0 };
          cur.planned += q;
          cur.customQty = (cur.customQty || 0) + q; // added on the truck, not in the deal - Receiving says so instead of "need 0"
          // A virtual (trussInv-backed, not a real inventory row — truss pillars/beams, platform
          // pieces, fabric colours; DepartmentOpsTab.jsx's "Add an item not in this deal") row's
          // invId never resolves in `inventory` below, and labelForLoadKey's own fallback for an
          // unresolved "inv:" key is the raw id itself — a supervisor here would see literally
          // "truss:pillars:iron:8" with no photo (regression review, 2026-11-26). Stash the row's
          // own name/photo so the final label below can use it instead, never overwritten by a
          // later row sharing this id (same item, several trips) that happens to carry neither.
          if (row.name) cur.customLabel = cur.customLabel || row.name;
          if (row.img) cur.customPhoto = cur.customPhoto || row.img;
          if (stillLoading) cur.loadingQty = (cur.loadingQty || 0) + q;
          if (reached) cur.arrivedQty = (cur.arrivedQty || 0) + q;
          totals.set(id, cur);
        });
      });
    });
    const lines = [...totals.values()].map((v) => {
      const resolved = labelForLoadKey(v.key, inventory, opts.trussInv);
      // labelForLoadKey's own fallback for an "inv:" key with no matching inventory row is the raw
      // id itself — true for a virtual (trussInv-backed) custom item, which has no inventory row by
      // design. Use its own stored name/photo (stashed above) instead, when there is one.
      const useCustom = resolved.invId && !(inventory || []).some((i) => String(i.id) === String(resolved.invId)) && v.customLabel;
      return useCustom ? { ...v, ...resolved, label: v.customLabel, photo: v.customPhoto || "" } : { ...v, ...resolved };
    });
    return { truck: t, lines };
  });
}

// True when this event's trucks still live only in each department's OWN legacy `deptOps[d].trucks`
// (pre-dates the shared `event_orders.data.trucks` list) and have never been re-saved into it.
// `truckManifest` can't show these: the legacy format keys items by a department's own snapshot
// position, not the canonical "inv:<id>"/"nm:<name>" key, and re-deriving that needs each
// department's full flat item list (kit components, Deal Check snapshot, fabric grouping) — the
// exact per-department logic this file was written to avoid duplicating. Rather than guess at a
// label from a key that may not even be an inventory id, the Receiving panel shows an honest
// "not migrated yet" note when this is true, instead of a silent (and wrong) "nothing loaded".
export function hasUnmigratedLegacyTrucks(sel) {
  if (Array.isArray(sel?.trucks) && sel.trucks.length) return false;
  return Object.values(sel?.deptOps || {}).some((od) => Array.isArray(od?.trucks) && od.trucks.length > 0);
}

// Items other events routed to THIS event for same-day reuse — arrivals that never ride on one
// of THIS event's own trucks, so the Receiving view needs them as their own list. Pure over
// eventOrders + the target event's id, same scan DepartmentOpsTab.jsx's own `incomingTransfers`
// memo does (every OTHER event's deptOps movements, filtered to transfers addressed here).
export function incomingTransfersFor(eventOrders, selId) {
  if (!selId) return [];
  const out = [];
  (eventOrders || []).forEach((eo) => {
    if (eo.id === selId) return;
    Object.entries(eo.deptOps || {}).forEach(([dp, od]) => {
      (Array.isArray(od?.movements) ? od.movements : []).forEach((m) => {
        if (m.type !== "transfer" || m.toEventId !== selId) return;
        // on a transfer truck (lib/ims/transferTrucks): shown once that truck is dispatched, with it (owner ask 2026-12-07)
        const truck = m.truckId && Array.isArray(eo.transferTrucks) ? eo.transferTrucks.find((t) => t.id === m.truckId) : null;
        if (m.truckId && truck && truck.status !== "dispatched") return;
        out.push({ ...m, fromEvent: eo.clientName || "Event", fromEventId: eo.id, fromDept: dp, ...(truck ? { transferTruck: truck } : {}) });
      });
    });
  });
  return out;
}
