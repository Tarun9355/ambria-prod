// Dismantle & return routing - the arithmetic behind Dept Ops → On-site → "Dismantle & routing" and the Site page's
// 🔁 Dismantle (owner ask 2026-12-06: the Site page gets the same screen, every department of the event on one page).
// One department's data lives in eo.deptOps[dept]: movements (what was routed) and dismantlePlan (where the department head
// said each item goes). An item is a Dept Ops `dismantleItems` row: { id, invId, name, qty, photo, foc? }.

export const ROUTE_LABEL = { return: "🏬 Warehouse", transfer: "↪️ Reuse/Transfer", repair: "🔧 Repair", damage: "❌ Broken" };

const itemKeyOf = (it) => "inv:" + it.id;

export const movementsOf = (deptData) => (Array.isArray(deptData?.movements) ? deptData.movements : []);
export const dismantlePlanOf = (deptData) => (deptData?.dismantlePlan && typeof deptData.dismantlePlan === "object" ? deptData.dismantlePlan : {});

export const movedQty = (movements, itemKey, type) =>
  (movements || []).filter((m) => m.itemKey === itemKey && (!type || m.type === type)).reduce((s, m) => s + (Number(m.qty) || 0), 0);

// What is still standing at site for an item: its qty less everything already returned / transferred / broken / sent to repair.
// FOC: never this deal's own reservation to route anywhere - it stays at the venue regardless.
// A transfer truck's extra pieces (m.extra - beyond what the item needs, lib/ims/transferTrucks) are not part of the item's qty.
export const unroutedQty = (it, movements) => {
  if (it?.foc) return 0;
  const k = itemKeyOf(it);
  const own = (movements || []).filter((m) => !m.extra);
  return Math.max(0, (Number(it.qty) || 0) - (movedQty(own, k, "return") + movedQty(own, k, "transfer") + movedQty(own, k, "damage") + movedQty(own, k, "repair")));
};

// The department head's split rows for an item (a legacy single-object plan → one full-qty row; none → all to the warehouse).
export const planFor = (it, plan) => {
  const raw = (plan || {})[itemKeyOf(it)];
  if (Array.isArray(raw) && raw.length) return raw;
  if (raw && raw.type) return [{ qty: Number(it.qty) || 0, type: raw.type, toEventId: raw.toEventId, toEventName: raw.toEventName }];
  return [{ qty: Number(it.qty) || 0, type: "return" }];
};

// How much of one plan row is still to go: the row's qty less what already went to that same place (a transfer site's loads count
// for that site only), so partly loading the site's list does not pull the warehouse's share onto it.
const rowLeft = (row, it, movements) => {
  const k = itemKeyOf(it);
  const done = (movements || []).filter((m) => !m.extra && m.itemKey === k && m.type === (row.type || "return") && (row.type !== "transfer" || m.toEventId === row.toEventId))
    .reduce((s, m) => s + (Number(m.qty) || 0), 0);
  return Math.max(0, (Number(row.qty) || 0) - done);
};

const newId = (now, seq) => "mv_" + now + "_" + seq + "_" + Math.floor(Math.random() * 1000);

// Movements that carry out the plan for these items, each capped to what is still unrouted (so confirming twice is safe).
export function plannedMovements(items, { movements, plan, eventOrders, by, now = Date.now() }) {
  const out = []; let seq = 0;
  (items || []).forEach((it) => {
    let remaining = unroutedQty(it, movements);
    planFor(it, plan).forEach((row) => {
      const q = Math.min(rowLeft(row, it, movements), remaining); if (q <= 0) return;
      let extra = {};
      if (row.type === "transfer") {
        if (!row.toEventId) return;
        const ev = (eventOrders || []).find((e) => e.id === row.toEventId);
        extra = { toEventId: row.toEventId, toEventName: ev?.clientName || row.toEventName || "Event" };
      }
      remaining -= q;
      out.push({ id: newId(now, seq++), itemKey: itemKeyOf(it), invId: it.invId || null, name: it.name, type: row.type || "return", qty: q, at: now, by: by || "—", ...extra });
    });
  });
  return out;
}

// Everything still standing, straight to the warehouse.
export const warehouseMovements = (items, { movements, by, now = Date.now() }) =>
  (items || []).filter((it) => unroutedQty(it, movements) > 0)
    .map((it, i) => ({ id: newId(now, i), itemKey: itemKeyOf(it), invId: it.invId || null, name: it.name, type: "return", qty: unroutedQty(it, movements), at: now, by: by || "—" }));

// The loading manifest: what is still to go, grouped by destination (warehouse first, then repair / broken, then each transfer site).
export function destGroupsOf(items, { movements, plan, eventOrders, eventDate }) {
  const groups = {};
  (items || []).forEach((it) => {
    let left = unroutedQty(it, movements); if (left <= 0) return;
    planFor(it, plan).forEach((row) => {
      const q = Math.min(rowLeft(row, it, movements), left); if (q <= 0) return; left -= q;
      const key = row.type === "transfer" ? "transfer:" + (row.toEventId || "?") : row.type;
      const ev = row.type === "transfer" ? (eventOrders || []).find((e) => e.id === row.toEventId) : null;
      const label = row.type === "transfer" ? `↪️ ${ev?.clientName || row.toEventName || "Event"}${ev ? " · " + ((eventDate && eventDate(ev)) || "") : ""}` : ROUTE_LABEL[row.type];
      if (!groups[key]) groups[key] = { key, label, type: row.type, toEventId: row.toEventId, items: [] };
      groups[key].items.push({ it, qty: q });
    });
  });
  const order = { return: 0, repair: 1, damage: 2 };
  return Object.values(groups).sort((a, b) => (order[a.type] ?? 3) - (order[b.type] ?? 3));
}

export const manifestKey = (groupKey, it) => groupKey + "::" + itemKeyOf(it);

// Confirming one destination's list: each ticked item goes there less what was marked for repair / broken (those become their
// own movements). sel(ck) false = left for the next truck (transfer lists only); cond(ck) = { repair, broken, go? }; note(ck) = a voice note url.
export function groupMovements(group, { movements, eventOrders, truck = {}, sel = () => true, cond = () => ({}), note = () => "", by, now = Date.now() }) {
  const isTransfer = group.type === "transfer";
  let ev = null;
  if (isTransfer) { if (!group.toEventId) return []; ev = (eventOrders || []).find((e) => e.id === group.toEventId); }
  const out = []; let seq = 0;
  group.items.forEach(({ it, qty }) => {
    const ck = manifestKey(group.key, it);
    if (isTransfer && !sel(ck)) return;
    const c = cond(ck) || {};
    const goSet = c.go != null && c.go !== "";
    const cap = Math.min(qty, unroutedQty(it, movements)); if (cap <= 0 && !goSet) return;
    const rep = Math.min(Number(c.repair) || 0, cap);
    const brk = Math.min(Number(c.broken) || 0, cap - rep);
    const avail = Math.max(0, cap - rep - brk);
    // c.go: how many go now, typed on the Site page's card (owner ask 2026-12-06) - fewer: the rest stays on the list for later;
    // more: the site is sending extra pieces back ("agar site wale ko extra bhejna ho"), logged as typed
    const dest = goSet ? Math.max(0, Number(c.go) || 0) : avail;
    const vn = note(ck);
    const base = { itemKey: itemKeyOf(it), invId: it.invId || null, name: it.name, at: now, by: by || "—", ...(vn ? { voiceNote: vn } : {}) };
    if (dest > 0) out.push({ id: newId(now, seq++), ...base, type: group.type, qty: dest, ...(isTransfer ? { toEventId: group.toEventId, toEventName: ev?.clientName || "Event", vehicle: truck.vehicle || "", driver: truck.driver || "", phone: truck.phone || "", ...(truck.truckId ? { truckId: truck.truckId } : {}) } : {}) });
    if (rep > 0) out.push({ id: newId(now, seq++), ...base, type: "repair", qty: rep });
    if (brk > 0) out.push({ id: newId(now, seq++), ...base, type: "damage", qty: brk });
  });
  return out;
}

// The truck chips on a dismantle transfer: our own fleet only (settings.fleet - the vehicles saved in Dept Ops' fleet), each once
// (owner ask 2026-12-07: "ye vehicle details wahi aayngi jo fleet added hai hmari" - every truck any department ever typed was a chip).
export function fleetTrucksOf(settings) {
  const seen = new Set();
  return (Array.isArray(settings?.fleet) ? settings.fleet : []).map((f, i) => ({ id: f.id || "fl_" + i, vehicle: String(f.vehicle || "").trim(), driver: String(f.driver || "").trim(), phone: String(f.phone || "").trim() }))
    .filter((t) => { if (!t.vehicle && !t.driver && !t.phone) return false; const k = (t.vehicle + "|" + t.driver + "|" + t.phone).toLowerCase(); if (seen.has(k)) return false; seen.add(k); return true; });
}

// Every truck in play for this event - own fleet + any truck any department entered (trucks, dismantle movements, dispatch), one
// tap fills vehicle / driver / phone.
export function eventTrucksOf(sel, settings) {
  const map = new Map();
  const add = (v, dr, ph) => {
    const vehicle = String(v || "").trim(), driver = String(dr || "").trim(), phone = String(ph || "").trim();
    if (!vehicle && !driver && !phone) return;
    const key = (vehicle + "|" + driver + "|" + phone).toLowerCase();
    if (!map.has(key)) map.set(key, { id: "et_" + map.size, vehicle, driver, phone });
  };
  (Array.isArray(settings?.fleet) ? settings.fleet : []).forEach((f) => add(f.vehicle, f.driver, f.phone));
  if (sel) {
    (Array.isArray(sel.trucks) ? sel.trucks : []).forEach((t) => add(t.vehicle, t.driver, t.phone));
    Object.values(sel.deptOps || {}).forEach((od) => {
      (Array.isArray(od?.trucks) ? od.trucks : []).forEach((t) => add(t.vehicle, t.driver, t.phone));
      (Array.isArray(od?.movements) ? od.movements : []).forEach((m) => add(m.vehicle, m.driver, m.phone));
      if (od?.dispatch) add(od.dispatch.vehicle, od.dispatch.driver, od.dispatch.phone);
    });
  }
  return [...map.values()];
}

// Items added straight onto a truck (trip.custom[dept]) - they ride back too, so dismantle lists them (Dept Ops' truckExtraRows).
// trucks: the event's trucks (tripsOf(t) gives each trip). Returns dismantle rows { id: "truckx:<invId>", invId|null, name, photo, qty, sub, truckExtra, virtual }.
export function truckExtraDismantleRows(trucks, tripsOf, dept, inventory, isVirtualId = () => false) {
  const m = new Map();
  (trucks || []).forEach((t) => (tripsOf(t) || []).forEach((tr) => {
    const rows = (tr?.custom || {})[dept];
    (Array.isArray(rows) ? rows : []).forEach((c) => {
      const q = Number(c.qty) || 0;
      if (q <= 0 || !c.invId) return;
      const cur = m.get(c.invId) || { invId: c.invId, name: c.name, sub: c.sub || "", img: c.img || "", qty: 0, virtual: !!c.virtual };
      cur.qty += q; m.set(c.invId, cur);
    });
  }));
  return [...m.values()].map((x) => {
    const inv = (inventory || []).find((i) => String(i.id) === String(x.invId));
    const virtual = x.virtual || isVirtualId(x.invId);
    return {
      id: "truckx:" + x.invId, invId: virtual ? null : x.invId, name: inv?.name || x.name,
      photo: inv?.img || (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || x.img || "",
      qty: x.qty, sub: x.sub || inv?.subCat || inv?.subcategory || "", truckExtra: true, virtual,
    };
  });
}

// The events a department can send its dismantled stock to (Planning → Dismantle plan → "Add a site"). Owner rule 2026-12-06:
// "-1 wali sites nahi aayngi bas +1 aayngi pehle saari uske baad aayegi same day wali" - only an event starting the day after this
// one ends (+1) or on the day it ends (same day); nothing earlier, nothing later; the +1 events first. Days count from THIS event's
// last function (dismantle follows it) to the other event's first.
// firstDate(eo) / lastDate(eo): "YYYY-MM-DD"; isLive(eo): a live (sold) event. Returns [{ e, d, off }], off 1 then 0.
export function transferSiteCandidates(eventOrders, sel, { firstDate, lastDate, isLive = () => true }) {
  const endStr = sel ? (lastDate(sel) || firstDate(sel)) : "";
  const base = endStr ? new Date(String(endStr).slice(0, 10) + "T00:00:00").getTime() : NaN;
  if (!Number.isFinite(base)) return [];
  return (eventOrders || [])
    .filter((e) => e && e.id !== sel.id && isLive(e))
    .map((e) => { const d = String(firstDate(e) || "").slice(0, 10); const t = d ? new Date(d + "T00:00:00").getTime() : NaN; return { e, d, off: Number.isFinite(t) ? Math.round((t - base) / 864e5) : null }; })
    .filter((x) => x.off === 1 || x.off === 0)
    .sort((a, b) => b.off - a.off || String(a.e.clientName || "").localeCompare(String(b.e.clientName || "")));
}
