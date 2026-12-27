// ═══ Challan History ═══ (owner ask 2026-12-02: "past challans dekhne ka koi button nahi hai")
// Every truck trip of every event, as one flat list a date range / search can filter - the Planning → 📜 Challan History tab.
// A challan is not stored anywhere: it is built live, per trip, by Dept Ops' own "Print challan" / "Download PDF" (every
// department's lines on that trip). This list only FINDS a trip; opening it takes you to that trip in Dept Ops, so there is
// one challan builder and the two can never disagree.
import { tripsOf, tripFnOf, truckOrderOf, tripLeft, TRUCK_STATUS_LABEL } from "./eventTrucks.js";

// Creation time from an id made as prefix + Date.now() in base 36 (8 chars) + random, or the older prefix + decimal time.
export function timeFromId(id, prefix) {
  const rest = String(id || "").replace(prefix, "");
  if (/^\d{12,}$/.test(rest)) return Number(rest);
  const ts = parseInt(rest.slice(0, 8), 36);
  // only a plausible epoch-ms (2020 - 2100) counts; anything else is "unknown"
  return Number.isFinite(ts) && ts > 1577836800000 && ts < 4102444800000 ? ts : null;
}

const pad = (n) => String(n).padStart(2, "0");
// A local-calendar YYYY-MM-DD (IST on the ops team's machines) - never toISOString, which is UTC and shifts late-night trips a day back.
export const dayOf = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Lines and pieces on one trip, across every department (regular loads, spares/extra, items added straight from inventory).
function tripCounts(trip) {
  let lines = 0, pieces = 0;
  const depts = new Set();
  const add = (d, q) => { const n = Number(q) || 0; if (n > 0) { lines += 1; pieces += n; depts.add(d); } };
  Object.entries(trip?.loads || {}).forEach(([d, m]) => Object.values(m || {}).forEach((q) => add(d, q)));
  Object.entries(trip?.extra || {}).forEach(([d, m]) => Object.values(m || {}).forEach((q) => add(d, q)));
  Object.entries(trip?.custom || {}).forEach(([d, list]) => (Array.isArray(list) ? list : []).forEach((c) => add(d, c?.qty)));
  // rounded: fractional loads (kg of Liza, sqft) summed as floats showed "1559.9999999999998 pcs" (owner report 2026-12-27)
  return { lines, pieces: Math.round(pieces * 100) / 100, depts: [...depts].sort() };
}

const eventDateOf = (eo) => {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  const dates = [...fns.map((f) => String(f?.date || "").slice(0, 10)), String(eo?.date || "").slice(0, 10)].filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  return dates[0] || "";
};

/**
 * Every trip of every event's trucks → one row each.
 * `day` is when the trip was started (its id's time); a trip with no readable time (a truck saved before trips existed, whose one
 * implicit trip is "<truckId>_trip1") takes its truck's time, then the event's first date.
 */
export function challanTrips(eventOrders) {
  const rows = [];
  (Array.isArray(eventOrders) ? eventOrders : []).forEach((eo) => {
    const trucks = Array.isArray(eo?.trucks) ? eo.trucks : [];
    if (!trucks.length) return;
    const fns = Array.isArray(eo.functionsDetail) ? eo.functionsDetail : [];
    const evDate = eventDateOf(eo);
    // Truck N = creation order (oldest = Truck 1), the same numbering Dept Ops shows
    const numById = new Map([...trucks].sort((a, b) => truckOrderOf(a?.id) - truckOrderOf(b?.id)).map((t, i) => [t?.id, i + 1]));
    const first = rows.length;
    trucks.forEach((t) => {
      if (!t) return;
      const truckAt = timeFromId(t.id, /^trk_/);
      tripsOf(t).forEach((trip, ti) => {
        const at = timeFromId(trip?.id, /^trip_/) ?? truckAt;
        const fi = tripFnOf(trip);
        const fd = fi != null ? fns[fi] : null;
        const c = tripCounts(trip);
        rows.push({
          key: `${eo.id}|${t.id}|${trip?.id}`,
          eoId: eo.id, client: eo.clientName || "", eventDate: evDate,
          truckId: t.id, truckNo: numById.get(t.id) || 0, tripId: trip?.id, tripNo: ti + 1, tripsOnTruck: tripsOf(t).length,
          vehicle: String(t.vehicle || "").trim(), driver: String(t.driver || "").trim(), phone: String(t.phone || "").trim(),
          senderName: String(t.senderName || "").trim(), senderPhone: String(t.senderPhone || "").trim(),
          status: trip?.status || "loading", statusLabel: TRUCK_STATUS_LABEL[trip?.status || "loading"] || trip?.status || "Loading",
          goesTo: fd ? [fd.type || fd.fnType, fd.venue].filter(Boolean).join(" · ") : "",
          at, day: at ? dayOf(at) : evDate,
          // who sent it, when, and its number among this event's dispatches (lib/ims/eventTrucks stampDispatches); null on a trip still loading
          serial: tripLeft(trip) ? (Number(trip?.serial) || 0) || null : null,
          dispatchedBy: String(trip?.dispatchedBy || "").trim(), dispatchedAt: Number(trip?.dispatchedAt) || null,
          restored: /\(restored\)\s*$/i.test(String(t.vehicle || "")),
          ...c,
        });
      });
    });
    // A trip that left before dispatches were stamped has no serial of its own: numbered 1..k by when it started, which is where
    // the first stamped serial carries on from (eventTrucks nextDispatchSerial)
    rows.slice(first).filter((r) => r.status !== "loading" && !r.serial)
      .sort((a, b) => (a.at || 0) - (b.at || 0) || a.truckNo - b.truckNo || a.tripNo - b.tripNo)
      .forEach((r, i) => { r.serial = i + 1; });
  });
  // newest first; within a day, by event then truck/trip number
  return rows.sort((a, b) => (b.day || "").localeCompare(a.day || "") || (b.at || 0) - (a.at || 0) || a.client.localeCompare(b.client) || a.truckNo - b.truckNo || a.tripNo - b.tripNo);
}

/** Filter: a day range (inclusive, YYYY-MM-DD, either end may be empty), free text (client / vehicle / driver / phone / who dispatched it), and statuses. */
export function filterChallanTrips(rows, { from = "", to = "", q = "", statuses = null, hideEmpty = false } = {}) {
  const needle = String(q || "").trim().toLowerCase();
  const compact = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");
  const needleC = compact(needle);
  return (rows || []).filter((r) => {
    if (from && (r.day || "") < from) return false;
    if (to && (r.day || "") > to) return false;
    if (statuses && statuses.length && !statuses.includes(r.status)) return false;
    if (hideEmpty && !r.lines) return false;
    if (!needle) return true;
    const hay = [r.client, r.vehicle, r.driver, r.phone, r.goesTo, r.dispatchedBy].join(" ").toLowerCase();
    // vehicle numbers are typed every which way ("DL 1LAR 6642", "dl1lar6642") - compare them without spaces/punctuation too
    return hay.includes(needle) || (needleC.length >= 3 && compact(r.vehicle).includes(needleC));
  });
}
