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

// The same cost from the figures a Deal Check push leaves on the booking (transportPlan: totalTrucks, truckTotal) and the
// trips on it now. Deal Check calls it with its own live estimate, IMS Planning with the pushed plan - the inputs are rounded
// here the way the push rounds them (trucks to 2 places, ₹ to the rupee), so both screens land on the same rupee.
export function transportFromPlan(plan, trucks) {
  const estTrucks = Math.round((Number(plan?.totalTrucks) || 0) * 100) / 100;
  const estCost = Math.round(Number(plan?.truckTotal) || 0);
  return transportFromSent({ estTrucks, estCost, sent: sentTripsSummary(trucks) });
}

// IMS Planning's Transport income, live (owner 2026-12-27: "transport wala fix kar do"). Planning showed the Transport figure
// of the last Deal Check push, and nothing re-pushes when a truck is sent or removed - 46 bookings were off (mehak: Planning
// ₹90,000 for 9 trucks, Deal Check ₹1,00,000 for 10; Alka Agarwal: the ₹32,000 estimate, Deal Check ₹72,000 for 9 sent).
// The Transport department's `transport` head is the booking's truck cost alone (dcCostRollup files every truck rupee there),
// so it is worked out again from the trips on the booking now - the sent cost once one has left, the estimate before - and
// the department's total moves by the same amount. A booking pushed before transportPlan existed is left as it was.
export function withSentTransport(deptIncome, eo) {
  const cur = deptIncome?.Transport;
  const plan = eo?.transportPlan;
  if (!cur || !(Number(plan?.truckTotal) > 0) || !(Number(plan?.totalTrucks) > 0)) return deptIncome;
  const t = transportFromPlan(plan, eo?.trucks);
  const want = Math.round(t ? t.cost : Number(plan.truckTotal));
  const had = Math.round(Number(cur.transport) || 0);
  if (want === had) return deptIncome;
  return { ...deptIncome, Transport: { ...cur, transport: want, total: Math.round((Number(cur.total) || 0) - had + want) } };
}
