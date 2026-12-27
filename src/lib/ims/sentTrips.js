// Trucks IMS actually sent for a booking: the same trips Planning → 📜 Challan History lists
// (lib/ims/challanHistory challanTrips — every trip of every truck), counted. Deal Check's Transport
// tab shows it next to its own truck ESTIMATE (owner ask 2026-12-27: mehak 27th Dec estimated
// 23 trucks while challan history showed 20 trips sent), so the gap is visible instead of the two
// figures living on different screens. Display only — the estimate and the transport bill never
// read this.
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
