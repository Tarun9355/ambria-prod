// Shared, pure artificial-flower shortfall maths — the single-tier sibling of fabricShortfall.js.
//
// "Artificial flowers" with a real stock level are Mapping flowers (mandi_flowers.flowerType ===
// "mapping"): the recipe always sources 100% from one specific `inventory` row
// (artificialMapItemId), whatever the element's own real/artificial slider (lib/studio/floralCost.js's
// computeFnFloralCost). Unlike fabric (its own truss_inventory table, per-colour Old/New tiers), a
// mapped item is an ordinary `inventory` row with one plain `qty` number — no colour, no tier.
//
// Need source (owner decision, 2026-11-30): the STORED snapshot Deal Check pushes to
// event_orders.artFlowerPlan (lib/studio/floralCost.js's buildArtFlowerPlan), refreshed every time
// Deal Check is open/saved — not a live IMS-side recompute. Same starting point fabric's own
// fabricNeed.js began from, before a later staleness fix added live recomputation; that refinement is
// explicitly out of scope here.
import { isLiveEventOrder } from "./helpers.js";

// An event's own date — same single definition fabricShortfall.js's eoDate uses.
export const eoDate = (eo) => eo?.functionsDetail?.[0]?.date || eo?.date || eo?.eventDate || "";

// The LAST function's date of a multi-day event — crediting waits for the whole event to be over,
// not just its first day (same reasoning as fabricShortfall.js's eoLastDate).
export const eoLastDate = (eo) => {
  const dates = (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).map((f) => f?.date).filter(Boolean).sort();
  return dates.length ? dates[dates.length - 1] : eoDate(eo);
};

// Is this a live, dated-today-or-later event order with an actual mapped-item need to speak of?
// Same shape as fabricShortfall.js's isFabricDemandEvent, reading artFlowerPlan instead of fabricPlan.
export function isArtFlowerDemandEvent(eo, today) {
  const d = eoDate(eo);
  if (!d || d < today) return false;
  if (eo?.status && !isLiveEventOrder(eo)) return false;
  if (!Array.isArray(eo?.artFlowerPlan?.byItem) || !eo.artFlowerPlan.byItem.length) return false;
  return true;
}

// Current stock of every mapped item, straight off the shared `inventory` array — no colour, no
// tier, just the item's own qty. Map<itemId, { name, qty, photo }>.
export function artFlowerStockIndex(inventory) {
  const m = new Map();
  (Array.isArray(inventory) ? inventory : []).forEach((i) => {
    if (!i?.id) return;
    m.set(i.id, { name: i.name || i.id, qty: Number(i.qty) || 0, photo: i.img || i.photoUrl || (Array.isArray(i.photoUrls) ? i.photoUrls[0] : "") || "" });
  });
  return m;
}

// Every live, upcoming event's mapped-item demand, grouped by item × date — the shape the
// auto-purchase planner walks date-by-date to work out real cumulative cover (an item bought for an
// earlier date already covers a later one). Mirrors fabricDemandByDate, single-tier (no QO/QN split).
export function artFlowerDemandByDate({ eventOrders, today }) {
  const demand = new Map(); // itemId -> { itemId, name, byDate: Map<date, {Q, events}> }
  (eventOrders || []).forEach((eo) => {
    if (!isArtFlowerDemandEvent(eo, today)) return;
    const d = eoDate(eo);
    (eo.artFlowerPlan.byItem || []).forEach((row) => {
      const qty = Number(row?.qty) || 0;
      if (!row?.itemId || !(qty > 0)) return;
      let entry = demand.get(row.itemId);
      if (!entry) { entry = { itemId: row.itemId, name: row.name || row.itemId, byDate: new Map() }; demand.set(row.itemId, entry); }
      let dEntry = entry.byDate.get(d);
      if (!dEntry) { dEntry = { Q: 0, events: [] }; entry.byDate.set(d, dEntry); }
      dEntry.Q += qty;
      dEntry.events.push({ eoId: eo.id, client: eo.clientName || "Event", date: d, qty });
    });
  });
  return demand;
}

// Turns any `plan` of buildArtFlowerPlan's shape ({ byItem: [{itemId, name, qty}] }) into "buy this"
// lines against current stock — single-tier version of fabricBuyLinesFromNeed: buy = max(0, Q -
// stock.qty). No `alsoOnDate` pooling: Deal Check's own live preview has no visibility into other
// deals, same reasoning fabric's own Buying-tab call has none either.
export function artFlowerBuyLinesFromNeed(plan, stockIdx) {
  const lines = [];
  (plan?.byItem || []).forEach((row) => {
    const qty = Number(row?.qty) || 0;
    if (!row?.itemId || !(qty > 0)) return;
    const stock = stockIdx?.get(row.itemId) || { name: row.name, qty: 0, photo: "" };
    const buy = Math.max(0, qty - stock.qty);
    if (!(buy > 0)) return;
    lines.push({ itemId: row.itemId, name: row.name || stock.name, need: qty, stockQty: stock.qty, buy, photo: stock.photo || "", inStock: stockIdx?.has(row.itemId) || false });
  });
  lines.sort((a, b) => b.buy - a.buy);
  return { lines };
}

// Every mapped item's own stock vs. the pooled demand of every live event actually on ONE date — the
// "what is blocked on this date" view Planning's Artificial Flowers tab shows. Mirrors
// fabricUsageForDate, single-tier, read-only (nothing here is ever written back).
export function artFlowerUsageForDate({ eventOrders, stockIdx, date }) {
  const byItem = new Map(); // itemId -> { itemId, name, Q, events: Map<eoId, {eoId, client, qty}> }
  (eventOrders || []).forEach((eo) => {
    if (eo.status && !isLiveEventOrder(eo)) return;
    if (eoDate(eo) !== date) return;
    (eo.artFlowerPlan?.byItem || []).forEach((row) => {
      const qty = Number(row?.qty) || 0;
      if (!row?.itemId || !(qty > 0)) return;
      let entry = byItem.get(row.itemId);
      if (!entry) { entry = { itemId: row.itemId, name: row.name || row.itemId, Q: 0, events: new Map() }; byItem.set(row.itemId, entry); }
      entry.Q += qty;
      const cur = entry.events.get(eo.id) || { eoId: eo.id, client: eo.clientName || "Event", qty: 0 };
      cur.qty += qty;
      entry.events.set(eo.id, cur);
    });
  });
  const rows = [];
  byItem.forEach((entry) => {
    const stock = stockIdx?.get(entry.itemId) || { name: entry.name, qty: 0, photo: "" };
    rows.push({
      itemId: entry.itemId, name: entry.name, demand: entry.Q, stockQty: stock.qty,
      short: Math.max(0, entry.Q - stock.qty), inStock: stockIdx?.has(entry.itemId) || false, photo: stock.photo || "",
      events: [...entry.events.values()].sort((a, b) => b.qty - a.qty),
    });
  });
  rows.sort((a, b) => (b.short - a.short) || (b.demand - a.demand));
  return { rows };
}
