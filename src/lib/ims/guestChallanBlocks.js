// ═══ Guest rental challan holds stock ═══ (owner ask 2026-12-18: "block hona chaiye uss date ke liye build mai koi book na kr paye,
// wahi logic jo baakiyo mai lagta hai - booking, sold out, out of stock, lunch mai book hai toh dinner mai na ho - and inventory mai bhi
// dikhe ki kahan block hai").
//
// A challan's inventory lines are held in `blocks` through apply_block_ops (lib/ims/blocksRpc.js), exactly like a deal's:
//   eventId  the challan's own id ("gc_..."), so editing / releasing it touches only its own holds
//   source   "guest_challan"
//   slot     the challan's shift as the hold's own window (migration 078) - the next-day shift rule reads it, both here and in the RPC
//   challanGuest / challanVenue / challanShift   for showing WHO holds it (IMS Inventory, Studio's "booked by")
// A kit holds itself and every part, as a deal's kit does (walkKitUnits). A line typed by hand (no inventory item) holds nothing.
//
// Free stock for a challan is the same answer Build gives a booking: other bookings that day (Fixed Venue day/night sharing included),
// holds the day before / after that cannot move in time (next-day shift rule), and stock kept at other Fixed Venues.
import { walkKitUnits } from "./helpers.js";
import { shiftRank, releaseRank } from "./shiftWindows.js";
import { getSharingAwareAvailable, adjacentBlocksArg } from "./fixedVenueSharing.js";
import { availableAtVenue, combineAvailability, fixedVenueOverlapOnDate } from "./fixedVenues.js";
import { isLiveBlockStatus, blockEntryQty } from "./liveBlocks.js";

export const GUEST_CHALLAN_SOURCE = "guest_challan";
export const GUEST_CHALLAN_SHIFTS = ["Morning", "Lunch", "Sundowner", "Dinner"];

export const isGuestChallanEntry = (b) => !!b && b.source === GUEST_CHALLAN_SOURCE;

const round6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;

/** The hold's own window for a shift: [start, end] in that day's ranks (shiftWindows), or null for an unknown shift. */
export function challanSlot(shift) {
  const r = shiftRank(shift);
  return r == null ? null : [r, 4 + releaseRank(r)];
}

/** One date's live holds, { itemId: entries[] }, from the whole blocks map. cancelled: a Set of cancelled event ids (optional). */
export function blocksDetailOn(blocks, date, cancelled) {
  const out = {};
  if (!date) return out;
  for (const [id, arr] of Object.entries(blocks || {})) {
    const list = (Array.isArray(arr) ? arr : []).filter((b) => b && b.date === date && isLiveBlockStatus(b) && !(cancelled && cancelled.has(b.eventId)));
    if (list.length) out[id] = list;
  }
  return out;
}

/** The pieces of each inventory item one unit of `item` holds: { itemId: qty } (a kit: itself and every part). */
export function unitsOf(item, inventory) {
  const out = {};
  if (!item) return out;
  walkKitUnits(item, 1, inventory, null, (node, q) => { if (node?.id) out[node.id] = round6((out[node.id] || 0) + q); });
  return out;
}

/** What a challan's rows hold: { itemId: qty }. Only rows with an inventory item (row.itemId) and a qty above 0. */
export function challanNeeds(rows, inventory) {
  const byId = new Map((inventory || []).map((i) => [i.id, i]));
  const out = {};
  (rows || []).forEach((r) => {
    const it = r?.itemId ? byId.get(r.itemId) : null;
    const q = Number(r?.qty) || 0;
    if (!it || !(q > 0)) return;
    walkKitUnits(it, q, inventory, null, (node, nq) => { if (node?.id) out[node.id] = round6((out[node.id] || 0) + nq); });
  });
  return out;
}

/**
 * Free pieces of one item for a challan. ctx: { detailFor(date) -> {itemId: entries}, date, shift, venue, eventOrders,
 * settings ({ fixedVenues, venueParents }), excludeIds (this challan's own id when editing it) }.
 */
export function challanFreeOf(item, ctx) {
  const { detailFor, date, shift, venue = "", eventOrders = [], settings = null, excludeIds = [] } = ctx || {};
  if (!item || !date || typeof detailFor !== "function") return 0;
  const total = Number(item.qty ?? item.qtyOwned) || 0;
  const slot = challanSlot(shift);
  const day = detailFor(date) || {};
  // the venue is unknown to the next-day rule (as in the RPC: a challan is not an event order), so a neighbour hold with a known shift competes
  const adj = slot ? adjacentBlocksArg(detailFor, date, { venue: null, start: slot[0], end: slot[1] }) : null;
  const sharing = getSharingAwareAvailable(item, day, eventOrders, settings, date, "", "", excludeIds, adj);
  const overlap = fixedVenueOverlapOnDate(settings, venue, item, day[item.id], eventOrders, { excludeEventIds: excludeIds, date });
  return Math.max(0, Math.floor(combineAvailability(total, sharing, availableAtVenue(settings, venue, item), overlap)));
}

/**
 * Each row's stock line, and every item short overall.
 * rows: the form's rows ({ id, itemId, qty }). freeOf(item) -> free pieces (challanFreeOf with the form's context).
 * Returns { byRow: { [rowId]: { kind, left, need } }, short: [{ itemId, name, need, free }] }.
 *   kind "oos"      nothing owned (or a kit part with nothing owned): Out of stock
 *        "soldout"  owned, but nothing left on this date / shift: Sold out
 *        "short"    some left, fewer than the row asks
 *        "ok"       enough
 *   left: how many of this row's item still fit, after the other rows (a kit: its tightest part)
 */
export function challanStock(rows, inventory, freeOf) {
  const byId = new Map((inventory || []).map((i) => [i.id, i]));
  const needs = challanNeeds(rows, inventory);
  const free = {};
  const freeFor = (id) => (id in free ? free[id] : (free[id] = byId.get(id) ? freeOf(byId.get(id)) : 0));
  const byRow = {};
  (rows || []).forEach((r) => {
    const it = r?.itemId ? byId.get(r.itemId) : null;
    if (!it) return;
    const need = Number(r.qty) || 0;
    const units = unitsOf(it, inventory);
    const own = challanNeeds([r], inventory);
    let left = Infinity, oos = false;
    Object.entries(units).forEach(([id, per]) => {
      if (!(per > 0)) return;
      if (!((Number(byId.get(id)?.qty ?? byId.get(id)?.qtyOwned) || 0) > 0)) oos = true;
      const room = freeFor(id) - ((needs[id] || 0) - (own[id] || 0)); // what the other rows leave of this piece
      left = Math.min(left, Math.floor(round6(Math.max(0, room) / per)));
    });
    if (!Number.isFinite(left)) left = 0;
    const kind = oos ? "oos" : left <= 0 ? "soldout" : need > left ? "short" : "ok";
    byRow[r.id] = { kind, left, need };
  });
  const short = Object.entries(needs)
    .filter(([id, q]) => q > freeFor(id))
    .map(([id, q]) => ({ itemId: id, name: byId.get(id)?.name || id, need: q, free: freeFor(id) }));
  return { byRow, short };
}

/** Items that hold any entry of challan `id` (any date, any status). */
export function challanHeldItemIds(blocks, id) {
  if (!id) return [];
  return Object.entries(blocks || {}).filter(([, arr]) => (Array.isArray(arr) ? arr : []).some((b) => b?.eventId === id)).map(([itemId]) => itemId);
}

/** The challan's live holds: [{ itemId, date, qty }]. */
export function challanHoldsOf(blocks, id) {
  const out = [];
  if (!id) return out;
  Object.entries(blocks || {}).forEach(([itemId, arr]) => (Array.isArray(arr) ? arr : []).forEach((b) => {
    if (b?.eventId === id && isLiveBlockStatus(b) && blockEntryQty(b) > 0) out.push({ itemId, date: b.date, qty: blockEntryQty(b) });
  }));
  return out;
}

/**
 * apply_block_ops ops for a challan: each item it holds now (replacing whatever this challan held of it before, on any date), and a
 * plain remove for each item it held before but no longer does (a line deleted, the date changed).
 */
export function challanBlockOps({ id, date, shift, needs, guest = "", venue = "", blocks }) {
  if (!id) return [];
  const slot = challanSlot(shift);
  const extra = { ...(slot ? { slot } : {}), challanGuest: String(guest || "").trim(), challanVenue: String(venue || "").trim(), challanShift: String(shift || "").trim() };
  const removeAll = [{ source: "*", date: null }];
  const ops = Object.entries(needs || {}).filter(([, q]) => Number(q) > 0)
    .map(([itemId, qty]) => ({ item_id: itemId, event_id: id, remove: removeAll, add: [{ date, qty: Number(qty), status: "confirmed", source: GUEST_CHALLAN_SOURCE, extra }] }));
  challanHeldItemIds(blocks, id).forEach((itemId) => {
    if (!(Number(needs?.[itemId]) > 0)) ops.push({ item_id: itemId, event_id: id, remove: removeAll, add: [] });
  });
  return ops;
}

/** Ops that free everything challan `id` holds. */
export function challanReleaseOps(blocks, id) {
  return challanHeldItemIds(blocks, id).map((itemId) => ({ item_id: itemId, event_id: id, remove: [{ source: "*", date: null }], add: [] }));
}

/** "🧾 Guest challan · Rohan Mehta" - who holds it, for the lists that name holders. */
export function challanHolderLabel(b) {
  const g = String(b?.challanGuest || "").trim();
  return "🧾 Guest challan" + (g ? " · " + g : "");
}

/** One item's guest-challan holds on a date (or every date when date is blank): [{ id, guest, venue, shift, date, qty }], by date. */
export function challanHoldsOnDate(entries, date) {
  const m = new Map();
  (entries || []).forEach((b) => {
    if (!isGuestChallanEntry(b) || !isLiveBlockStatus(b) || (date && b.date !== date)) return;
    const q = blockEntryQty(b);
    if (!(q > 0)) return;
    const k = b.eventId + "|" + b.date;
    const cur = m.get(k) || { id: b.eventId, guest: b.challanGuest || "", venue: b.challanVenue || "", shift: b.challanShift || "", date: b.date, qty: 0 };
    cur.qty = round6(cur.qty + q);
    m.set(k, cur);
  });
  return [...m.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.guest.localeCompare(b.guest));
}
