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
import { tripsOf, stampDispatches } from "./eventTrucks.js";
import { isLiveEventOrder } from "./helpers.js";

const dayOf = (d) => String(d || "").slice(0, 10);
const statusOf = (tr) => tr?.status || "loading";

function parentMap(settings) {
  let p = settings?.venueParents || {};
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } }
  return p || {};
}

// The place a venue belongs to: its parent property (Alstonia → Manaktala), else itself. "" for no venue.
export function venueGroupKey(settings, venueName) {
  const name = String(venueName || "").trim();
  if (!name) return "";
  const parents = parentMap(settings);
  const parent = String(parents[name] || Object.entries(parents).find(([k]) => normVenue(k) === normVenue(name))?.[1] || "").trim();
  return normVenue(parent || name);
}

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
    if (!eo || eo.id === selfId) return;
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
    // one run joined by several events is listed once
    if (trip.shareId) { if (seenShare.has(trip.shareId)) return; seenShare.add(trip.shareId); }
    out.push({ eo, truck, trip, joined: !!trip.shareId && ownShareIds.has(trip.shareId) });
  }));
  return out;
}

const plate = (v) => String(v || "").trim().toLowerCase();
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
  if (!from || !to || fromId === toId || !srcTrip || statusOf(srcTrip) !== "loading") return { orders: list, truckId: null };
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
    const nextTrips = last && statusOf(last) === "loading"
      ? trips.map((tr) => (tr.id === last.id ? { ...tr, shareId } : tr))
      : [...trips, freshTrip];
    nextTo = toTrucks.map((t) => (t.id === same.id ? { ...rest, trips: nextTrips } : t));
  } else {
    outTruckId = ids.truckId || "trk_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    nextTo = [{ id: outTruckId, vehicle: srcTruck.vehicle || "", driver: srcTruck.driver || "", phone: srcTruck.phone || "", trips: [freshTrip] }, ...toTrucks];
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
    const detailsChanged = pt && ["vehicle", "driver", "phone"].some((f) => String(pt[f] || "") !== String(t[f] || ""));
    tripsOf(t).forEach((tr) => {
      if (!tr.shareId) return;
      const before = prevTrip.get(tr.id);
      if (before && statusOf(before) !== statusOf(tr)) statusBy.set(tr.shareId, statusOf(tr));
      if (detailsChanged) detailsBy.set(tr.shareId, { vehicle: t.vehicle || "", driver: t.driver || "", phone: t.phone || "" });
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
        const det = detailsBy.get(tr.shareId);
        if (det && ["vehicle", "driver", "phone"].some((f) => String(truck[f] || "") !== det[f])) { truck = { ...truck, ...det }; tChanged = true; }
        if (!statusBy.has(tr.shareId)) return;
        const st = statusBy.get(tr.shareId);
        const cur = statusOf(tr);
        if (st === "loading" && cur === "dispatched") { nt = nt.map((x) => (x.id === tr.id ? { ...x, status: "loading" } : x)); tChanged = true; }
        else if (st !== "loading" && cur === "loading") {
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
