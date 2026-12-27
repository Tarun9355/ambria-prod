// Trucks IMS actually sent for a booking: the same trips Planning → 📜 Challan History lists
// (lib/ims/challanHistory challanTrips — every trip of every truck), counted. Deal Check's Transport
// tab shows it next to its own truck ESTIMATE (owner ask 2026-12-27: mehak 27th Dec estimated
// 23 trucks while challan history showed 20 trips sent), so the gap is visible instead of the two
// figures living on different screens. Once trucks have left, the transport COST follows them too
// (transportFromSent, owner decision 2026-12-27).
import { tripsOf, tripLeft } from "./eventTrucks.js";

// trucks: event_orders.data.trucks. A trip counts as sent once it has left loading (dispatched,
// at site or returned - tripLeft); "loading" trips are counted on their own.
export function sentTripsSummary(trucks) {
  let sent = 0, loading = 0, vehicles = 0;
  (Array.isArray(trucks) ? trucks : []).forEach((t) => {
    if (!t) return;
    let left = 0;
    tripsOf(t).forEach((tr) => { if (tripLeft(tr)) left += 1; else loading += 1; });
    sent += left;
    if (left > 0) vehicles += 1;
  });
  return { sent, loading, vehicles };
}

// ── THE TRANSPORT COST FOLLOWS THE TRUCKS SENT (owner decision 2026-12-27) ──
// "deal check mai 23 nahi dikhna chaiye jab yahan 10 hai": once IMS has sent at least one trip for the booking, Deal Check's
// transport is the trips going (sent + still loading - a truck being loaded leaves too) at the estimate's own average rate per
// truck, not the estimate. Before anything leaves, the estimate stands. Returns null when the estimate stands, else
// { trips, sent, loading, vehicles, rate, cost, factor } - factor scales every function's / department's share of the
// estimate so they keep adding up to the new total. Internal cost only: the client's price never reads this.
export function transportFromSent({ estTrucks, estCost, sent }) {
  const s = sent || {};
  const trips = (Number(s.sent) || 0) + (Number(s.loading) || 0);
  const et = Number(estTrucks) || 0, ec = Number(estCost) || 0;
  if (!(Number(s.sent) > 0) || !(et > 0) || !(ec > 0)) return null;
  const rate = ec / et;
  return { trips, sent: Number(s.sent) || 0, loading: Number(s.loading) || 0, vehicles: Number(s.vehicles) || 0, rate, cost: trips * rate, factor: trips / et };
}
