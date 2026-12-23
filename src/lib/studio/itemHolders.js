// Who has an item booked - for the availability picker's banner ("Cane Console is booked by..."). Owner ask 2026-12-10: the card says
// "10 pieces total, needs 8" and only 7 are free, but the banner named just the 2 held that day; the rest was a hold the day before that
// the next-day shift rule counts (lib/ims/shiftWindows). Now every hold that takes stock from this booking is named: the event, who sold
// it, the venue, the date, WHEN (the functions and their shifts that day) and how many.
//
//   same day        every other event holding the item on `date` (as before)
//   day before/after  a hold the next-day shift rule says cannot be moved in time for this booking (competingNeighbours): a different
//                     venue, a known shift, windows that overlap. A hold that does not compete is not listed - it takes nothing.

import { eventDaySlot, entrySlotRanks, shiftDate } from "../ims/shiftWindows.js";
import { competingNeighbours } from "../ims/fixedVenueSharing.js";
import { isLiveBlockStatus } from "../ims/liveBlocks.js";
import { isGuestChallanEntry, challanHolderLabel } from "../ims/guestChallanBlocks.js";

const fnLabel = (f) => [f?.type || f?.name || f?.fnType || "", f?.shift || f?.fnShift || ""].filter(Boolean).join(" · ");

// "Mehendi · Night, Haldi · Morning": the functions the event has on `date`, each with its shift. Falls back to the order's own shift.
export function eventTimesOn(eo, date) {
  if (!eo) return "";
  const fd = Array.isArray(eo.functionsDetail) ? eo.functionsDetail : [];
  const on = fd.filter((f) => (f?.date || f?.fnDate) === date).map(fnLabel).filter(Boolean);
  if (on.length) return on.join(", ");
  return eo.shift ? String(eo.shift) : "";
}

// The hold's window that day, the way the shift rule reads it: its own stored window, else the event's whole day.
function entrySlot(entry, eo, date) {
  const evSlot = eventDaySlot(eo, date);
  const own = entrySlotRanks(entry);
  return own ? { venue: evSlot.venue, ...(evSlot.venues ? { venues: evSlot.venues } : {}), start: own[0], end: own[1] } : evSlot;
}

// itemId, date: the item and the booking's date. detailFor(date) -> { [itemId]: entries[] } (undefined when not loaded).
// settings: { venueParents } - halls of one property count as the same venue (shiftWindows slotGroup).
// ownIds: this deal's own order ids (never listed). ownSlot: this booking's window (itemDaySlot) - without a known shift nothing on
// the neighbouring days is listed, as the rule itself. clientOf(order) / salespersonOf(order): optional lookups for the names.
// Returns [{ client, cancelled, salesperson, venue, qty, date, rel: "same" | "before" | "after", times }] - same day first (most pieces
// first), then the day before, then the day after.
export function holdersOfItem({ itemId, date, detailFor, eventOrders, ownIds, ownSlot, clientOf, salespersonOf, venueOf, settings }) {
  if (!itemId || !date || typeof detailFor !== "function") return [];
  const own = new Set((ownIds || []).filter(Boolean));
  const eoById = new Map((eventOrders || []).map((e) => [e.id, e]));
  const rows = [];
  const challans = new Map(); // a guest rental challan's hold (IMS) - not an event order; named by its guest, venue and shift
  const push = (rel, onDate, eventId, qty) => {
    const gc = challans.get(eventId);
    if (gc) { rows.push({ client: challanHolderLabel(gc), cancelled: false, salesperson: "", venue: gc.challanVenue || "", qty, date: onDate, rel, times: gc.challanShift || "" }); return; }
    const o = eoById.get(eventId) || null;
    const fd = (Array.isArray(o?.functionsDetail) ? o.functionsDetail : []).find((f) => String(f?.fnDate || f?.date || "") === onDate);
    rows.push({
      client: o?.clientName || (typeof clientOf === "function" ? clientOf(o) : "") || "Unknown event",
      cancelled: o?.status === "cancelled",
      salesperson: o?.salesperson || (typeof salespersonOf === "function" ? salespersonOf(o) : "") || "",
      venue: fd?.fnVenue || fd?.venue || o?.venue || (typeof venueOf === "function" ? venueOf(o) : "") || "",
      qty, date: onDate, rel, times: eventTimesOn(o, onDate),
    });
  };
  // the same day, every other event (an event with several holds that day is one line)
  const byEvent = new Map();
  (detailFor(date)?.[itemId] || []).forEach((b) => {
    if (!b || own.has(b.eventId) || !(Number(b.qty) > 0)) return;
    if (isGuestChallanEntry(b)) challans.set(b.eventId, b);
    byEvent.set(b.eventId, (byEvent.get(b.eventId) || 0) + Number(b.qty));
  });
  [...byEvent.entries()].sort((a, b) => b[1] - a[1]).forEach(([id, q]) => push("same", date, id, q));
  // the neighbouring days: only a hold that cannot be moved in time for this booking
  if (ownSlot && ownSlot.start != null) {
    [["before", shiftDate(date, -1)], ["after", shiftDate(date, 1)]].forEach(([rel, d]) => {
      const perEvent = new Map();
      (detailFor(d)?.[itemId] || []).forEach((b) => {
        if (!b || own.has(b.eventId) || !isLiveBlockStatus(b) || !(Number(b.qty) > 0)) return;
        const o = eoById.get(b.eventId);
        if (o?.status === "cancelled") return;
        const slot = entrySlot(b, o, d);
        const competes = competingNeighbours({ prev: rel === "before" ? [{ qty: b.qty, slot }] : [], next: rel === "after" ? [{ qty: b.qty, slot }] : [], own: ownSlot, settings }).length > 0;
        if (competes && isGuestChallanEntry(b)) challans.set(b.eventId, b);
        if (competes) perEvent.set(b.eventId, (perEvent.get(b.eventId) || 0) + Number(b.qty));
      });
      [...perEvent.entries()].sort((a, b) => b[1] - a[1]).forEach(([id, q]) => push(rel, d, id, q));
    });
  }
  return rows;
}
