// ── ONE TRUCK, SEVERAL CLIENTS AT ONE VENUE ── (owner ask 2026-12-12) Different clients' events at the same in-house venue on the
// same date (12 Dec: SWETA Lunch at Manaktala › Alstonia, Paarth Lunch and Sarthak Dinner at Manaktala › Emerald Green) go on the same
// trucks. A head loaded all three clients' goods on one truck from one client's Truck planning, so the other two showed nothing sent.
//
// Each event keeps its OWN truck record (event_orders.data.trucks) - Receiving, the Site page, Challan History, Studio all keep reading
// one event's trucks as before. A truck going for several events is one "twin" per event: the same vehicle / driver / phone, and a
// trip in each carrying `shareId` - the same id on every event's trip of that one run. Each event loads its own items on its own twin;
// the screen adds up how full the real truck is, the challan prints a page per event, and dispatching it on one event dispatches it on
// every event (each with that event's own serial).
import { normVenue } from "./fixedVenues.js";
import { tripsOf, stampDispatches, tripServesFn } from "./eventTrucks.js";
import { isLiveEventOrder } from "./helpers.js";

// A truck's own details, shared with its copy on the other events of the run: vehicle, driver, driver phone and the sender (who
// sends it - owner ask 2026-12-15). Missing = "".
const TRUCK_DETAIL_KEYS = ["vehicle", "driver", "phone", "senderName", "senderPhone"];
const truckDetailsOf = (t) => Object.fromEntries(TRUCK_DETAIL_KEYS.map((k) => [k, t?.[k] || ""]));

const dayOf = (d) => String(d || "").slice(0, 10);
const statusOf = (tr) => tr?.status || "loading";

function parentMap(settings) {
  let p = settings?.venueParents || {};
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } }
  return p || {};
}

// normVenue, with runs of spaces as one ("Emerald  Green")
const looseVenue = (v) => normVenue(v).replace(/\s+/g, " ");

// The property a venue belongs to, as written (Alstonia → "Manaktala"), else the venue itself. "" for no venue.
export function venueGroupName(settings, venueName) {
  const name = String(venueName || "").trim();
  if (!name) return "";
  const parents = parentMap(settings);
  const parent = String(parents[name] || Object.entries(parents).find(([k]) => looseVenue(k) === looseVenue(name))?.[1] || "").trim();
  return parent || name;
}
// The same, compared loosely (case, spacing, "Ambria ") - what groups events.
export const venueGroupKey = (settings, venueName) => looseVenue(venueGroupName(settings, venueName));

// Every live event with a function on `day` at the same place as `venueName` - this event too. One entry per function:
// [{ eo, fi, fn }], by client name - the same order on every event's screen, so a tab does not move when it is opened.
export function eventsAtVenueOnDay(eventOrders, settings, venueName, day, selfId) {
  const key = venueGroupKey(settings, venueName);
  const d = dayOf(day);
  if (!key || !d) return [];
  const out = [];
  (eventOrders || []).forEach((eo) => {
    if (!eo || (eo.id !== selfId && !isLiveEventOrder(eo))) return;
    const fns = Array.isArray(eo.functionsDetail) && eo.functionsDetail.length ? eo.functionsDetail : [{ date: eo.date, venue: eo.venue, type: eo.eventType }];
    fns.forEach((fn, fi) => {
      if (dayOf(fn?.date) !== d) return;
      if (venueGroupKey(settings, fn?.venue || eo.venue) !== key) return;
      out.push({ eo, fi, fn });
    });
  });
  return out.sort((a, b) => String(a.eo.clientName || "").localeCompare(String(b.eo.clientName || ""), "en", { sensitivity: "base" }) || String(a.eo.id).localeCompare(String(b.eo.id)) || a.fi - b.fi);
}

// The other events' trips of the same run: [{ eo, truck, trip }].
export function sharedPartners(eventOrders, selfId, shareId) {
  if (!shareId) return [];
  const out = [];
  (eventOrders || []).forEach((eo) => {
    if (!eo || eo.id === selfId || !isLiveEventOrder(eo)) return; // a cancelled event's copy no longer rides with the run
    (Array.isArray(eo.trucks) ? eo.trucks : []).forEach((truck) => tripsOf(truck).forEach((trip) => {
      if (trip?.shareId === shareId) out.push({ eo, truck, trip });
    }));
  });
  return out;
}

// Trucks of the OTHER events in `group` (eventsAtVenueOnDay) with a trip still loading - the ones this event can load on too.
// [{ eo, truck, trip, joined }] - `joined`: this event already has its twin of that run.
export function joinableTrucks(eventOrders, group, selfId) {
  const others = [...new Set((group || []).map((g) => g.eo).filter((eo) => eo.id !== selfId))];
  // the other event's function(s) in the group: a truck loading for its function on another day / at another venue is not offered
  const fisOf = (eo) => (group || []).filter((g) => g.eo.id === eo.id).map((g) => g.fi);
  const self = (eventOrders || []).find((e) => e.id === selfId);
  const ownShareIds = new Set();
  (Array.isArray(self?.trucks) ? self.trucks : []).forEach((t) => tripsOf(t).forEach((tr) => { if (tr.shareId) ownShareIds.add(tr.shareId); }));
  const out = [];
  const seenShare = new Set();
  others.forEach((eo) => (Array.isArray(eo.trucks) ? eo.trucks : []).forEach((truck) => {
    if (!String(truck?.vehicle || "").trim()) return;
    const trips = tripsOf(truck);
    const trip = trips[trips.length - 1];
    if (!trip || statusOf(trip) !== "loading") return;
    const fns = Array.isArray(eo.functionsDetail) ? eo.functionsDetail : [];
    if (fns.length && !fisOf(eo).some((fi) => tripServesFn(trip, fi, fns))) return;
    // one run joined by several events is listed once
    if (trip.shareId) { if (seenShare.has(trip.shareId)) return; seenShare.add(trip.shareId); }
    out.push({ eo, truck, trip, joined: !!trip.shareId && ownShareIds.has(trip.shareId) });
  }));
  return out;
}

// anything of this event on the trip: a load, an overload, an item added on the truck, or essentials
export const tripHasLoad = (tr) => ["loads", "extra", "tools"].some((f) => Object.values(tr?.[f] || {}).some((d) => Object.values(d || {}).some((q) => Number(q) > 0)))
  || Object.values(tr?.custom || {}).some((a) => Array.isArray(a) && a.some((c) => Number(c?.qty) > 0));

// "DL 1AB-1234" and "dl1ab1234" are one vehicle
const plate = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9]/g, "");
export const newShareId = () => "shr_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

// Put event `toId` on the run of `fromId`'s truck/trip. Returns the new eventOrders list (same list when nothing changed) and the
// truck of `toId` that now carries the run: { orders, truckId }.
// - the source trip takes a shareId if it has none
// - `toId` already has this vehicle: its loading trip joins the run, or (every trip of it gone) a new trip is started on it
// - else a new truck with the same vehicle / driver / phone
// ids: { shareId, truckId, tripId } - fresh ids (a test passes its own); fnIdx: where `toId`'s trip goes (null = not set)
export function joinSharedTruck(eventOrders, { fromId, truckId, tripId, toId, fnIdx = null, ids = {} }) {
  const list = eventOrders || [];
  const from = list.find((e) => e.id === fromId), to = list.find((e) => e.id === toId);
  const srcTruck = (Array.isArray(from?.trucks) ? from.trucks : []).find((t) => t.id === truckId);
  const srcTrip = srcTruck && tripsOf(srcTruck).find((tr) => tr.id === tripId);
  if (!from || !to || fromId === toId || !srcTrip || statusOf(srcTrip) !== "loading") return { orders: list, truckId: null, reason: "left" };
  const shareId = srcTrip.shareId || ids.shareId || newShareId();
  const tripIdNew = ids.tripId || "trip_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  const freshTrip = { id: tripIdNew, status: "loading", loads: {}, extra: {}, custom: {}, shareId, ...(fnIdx != null ? { fnIdx } : {}) };
  const toTrucks = Array.isArray(to.trucks) ? to.trucks : [];
  const same = toTrucks.find((t) => plate(t.vehicle) && plate(t.vehicle) === plate(srcTruck.vehicle));
  let nextTo, outTruckId;
  if (same) {
    outTruckId = same.id;
    const trips = tripsOf(same);
    const last = trips[trips.length - 1];
    const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = same;
    // its loading trip is already on ANOTHER run: never moved silently (that run's other events would lose it)
    if (last && statusOf(last) === "loading" && last.shareId && last.shareId !== shareId) return { orders: list, truckId: null, reason: "other-run" };
    const nextTrips = last && statusOf(last) === "loading"
      ? trips.map((tr) => (tr.id === last.id ? { ...tr, shareId } : tr))
      : [...trips, freshTrip];
    nextTo = toTrucks.map((t) => (t.id === same.id ? { ...rest, trips: nextTrips } : t));
  } else {
    outTruckId = ids.truckId || "trk_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    nextTo = [{ id: outTruckId, ...truckDetailsOf(srcTruck), trips: [freshTrip] }, ...toTrucks];
  }
  const nextFrom = srcTrip.shareId ? null : (from.trucks || []).map((t) => {
    if (t.id !== truckId) return t;
    const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = t;
    return { ...rest, trips: tripsOf(t).map((tr) => (tr.id === tripId ? { ...tr, shareId } : tr)) };
  });
  const orders = list.map((e) => (e.id === toId ? { ...e, trucks: nextTo } : e.id === fromId && nextFrom ? { ...e, trucks: nextFrom } : e));
  return { orders, truckId: outTruckId };
}

// Leave the run: this event's trip keeps its load but is no longer counted / dispatched with the others.
export function leaveSharedTruck(trucks, tripId) {
  return (trucks || []).map((t) => {
    const trips = tripsOf(t);
    if (!trips.some((tr) => tr.id === tripId)) return t;
    const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = t;
    return { ...rest, trips: trips.map((tr) => { if (tr.id !== tripId) return tr; const { shareId: _x, ...keep } = tr; return keep; }) };
  });
}

// After event `selfId` saved its trucks (prev → next), carry over to the other events of each run:
// - a trip that left Loading: the others' trip of the run leaves too (same status, earlier loading trips of that truck dispatched,
//   stamped with that event's own serial); put back to Loading: theirs too, while still only Dispatched
// - the vehicle / driver / phone of a truck on a run
// Returns the new eventOrders list (the same list when nothing else changes).
export function syncSharedTrips(eventOrders, selfId, prevTrucks, nextTrucks, who = {}, now = Date.now()) {
  const prevTrip = new Map();
  (prevTrucks || []).forEach((t) => tripsOf(t).forEach((tr) => prevTrip.set(tr.id, tr)));
  const prevTruck = new Map((prevTrucks || []).map((t) => [t.id, t]));
  const statusBy = new Map(), detailsBy = new Map();
  (nextTrucks || []).forEach((t) => {
    const pt = prevTruck.get(t.id);
    const detailsChanged = pt && TRUCK_DETAIL_KEYS.some((f) => String(pt[f] || "") !== String(t[f] || ""));
    tripsOf(t).forEach((tr) => {
      if (!tr.shareId) return;
      const before = prevTrip.get(tr.id);
      if (before && statusOf(before) !== statusOf(tr)) statusBy.set(tr.shareId, statusOf(tr));
      // a new vehicle / driver goes to the run still being loaded only - a run that left keeps what its challans say
      if (detailsChanged && statusOf(tr) === "loading") detailsBy.set(tr.shareId, truckDetailsOf(t));
    });
  });
  if (!statusBy.size && !detailsBy.size) return eventOrders;
  let changed = false;
  const out = (eventOrders || []).map((eo) => {
    if (!eo || eo.id === selfId || !Array.isArray(eo.trucks)) return eo;
    let touched = false;
    const next = eo.trucks.map((t) => {
      const trips = tripsOf(t);
      if (!trips.some((tr) => tr.shareId && (statusBy.has(tr.shareId) || detailsBy.has(tr.shareId)))) return t;
      let truck = t, nt = trips, tChanged = false;
      trips.forEach((tr, at) => {
        if (!tr.shareId) return;
        const det = statusOf(tr) === "loading" ? detailsBy.get(tr.shareId) : null;
        if (det && TRUCK_DETAIL_KEYS.some((f) => String(truck[f] || "") !== det[f])) { truck = { ...truck, ...det }; tChanged = true; }
        if (!statusBy.has(tr.shareId)) return;
        const st = statusBy.get(tr.shareId);
        const cur = statusOf(tr);
        // back to Loading only while it is still that truck's last trip - an older trip back at Loading could never be edited or sent
        if (st === "loading" && cur === "dispatched" && at === trips.length - 1) { nt = nt.map((x) => (x.id === tr.id ? { ...x, status: "loading" } : x)); tChanged = true; }
        else if (st !== "loading" && cur === "loading") {
          // nothing of this event on it: it leaves the run instead (no empty challan, no serial, the event can still load another truck)
          if (!tripHasLoad(tr)) { nt = nt.map((x) => { if (x.id !== tr.id) return x; const { shareId: _s, ...keep } = x; return keep; }); tChanged = true; return; }
          nt = nt.map((x, i) => (x.id === tr.id ? { ...x, status: st } : (i < at && statusOf(x) === "loading" ? { ...x, status: "dispatched" } : x)));
          tChanged = true;
        }
      });
      if (!tChanged) return t;
      touched = true;
      const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = truck;
      return { ...rest, trips: nt };
    });
    if (!touched) return eo;
    changed = true;
    return { ...eo, trucks: stampDispatches(eo.trucks, next, who, now) };
  });
  return changed ? out : eventOrders;
}
