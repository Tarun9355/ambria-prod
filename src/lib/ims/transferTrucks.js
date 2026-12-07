// Trucks that carry dismantled stock from one event straight to another event's site (owner ask 2026-12-07: "isme bhi same add
// truck banao taaki ye dusri site pe items load krke bhej sake and challan print krke dispatch kr sake, also inka challan jis
// site pe ye bhejre hai uss site supervisor ko bhi reflect krega").
//
// The SENDING event order holds them: eo.transferTrucks = [{ id, toEventId, toEventName, vehicle, driver, phone, status
// ("loading" | "dispatched"), serial, createdAt, createdBy, dispatchedAt, dispatchedBy }]. What rides on a truck is the
// department's own transfer movements (eo.deptOps[dept].movements, type "transfer") carrying that truck's id (truckId) - so the
// routing arithmetic, undo and the movement log stay exactly as they are. The receiving site sees a truck once it is dispatched.

import { movementsOf, dismantlePlanOf, destGroupsOf, unroutedQty, planFor } from "./dismantleRouting";

export const transferTrucksOf = (eo) => (Array.isArray(eo?.transferTrucks) ? eo.transferTrucks : []);
export const trucksToSite = (eo, toEventId) => transferTrucksOf(eo).filter((t) => t.toEventId === toEventId);

// Every line on a truck, across the departments: [{ dept, movementId, itemKey, invId, name, qty }]
export function truckLines(eo, truckId) {
  const out = [];
  Object.entries(eo?.deptOps || {}).forEach(([dept, od]) => {
    (Array.isArray(od?.movements) ? od.movements : []).forEach((m) => {
      if (m.type === "transfer" && m.truckId === truckId) out.push({ dept, movementId: m.id, itemKey: m.itemKey, invId: m.invId || null, name: m.name, qty: Number(m.qty) || 0, ...(m.extra ? { extra: true } : {}) });
    });
  });
  return out;
}

export function newTransferTruck({ toEventId, toEventName, vehicle, driver, phone, by, now = Date.now() }) {
  return {
    id: "xt_" + now.toString(36) + Math.random().toString(36).slice(2, 5),
    toEventId, toEventName: toEventName || "Event",
    vehicle: String(vehicle || "").trim(), driver: String(driver || "").trim(), phone: String(phone || "").trim(),
    status: "loading", createdAt: now, createdBy: by || "—",
  };
}

export const addTransferTruck = (eo, truck) => ({ ...eo, transferTrucks: [...transferTrucksOf(eo), truck] });

// A loading truck with nothing on it can be taken off.
export function removeTransferTruck(eo, truckId) {
  const t = transferTrucksOf(eo).find((x) => x.id === truckId);
  if (!t || t.status !== "loading" || truckLines(eo, truckId).length) return eo;
  return { ...eo, transferTrucks: transferTrucksOf(eo).filter((x) => x.id !== truckId) };
}

// The truck's vehicle / driver / phone, while it is still loading and nothing is on it yet (as Dept Ops' trucks: a loaded truck's
// details are locked) - only an empty phone can still be filled in then.
export function setTransferTruckDetails(eo, truckId, patch) {
  const list = transferTrucksOf(eo);
  const t = list.find((x) => x.id === truckId);
  if (!t || t.status !== "loading") return eo;
  const clean = {};
  ["vehicle", "driver", "phone"].forEach((k) => { if (patch?.[k] != null) clean[k] = String(patch[k]).trim(); });
  if (truckLines(eo, truckId).length) {
    if (clean.phone == null || String(t.phone || "").trim()) return eo;
    Object.keys(clean).forEach((k) => { if (k !== "phone") delete clean[k]; });
  }
  return { ...eo, transferTrucks: list.map((x) => (x.id === truckId ? { ...x, ...clean } : x)) };
}

// What a truck still needs before anything loads on it - its vehicle number (owner ask 2026-11-25, the Dept Ops rule)
export const truckMissing = (t) => (String(t?.vehicle || "").trim() ? [] : ["Vehicle no."]);

// The loading rows for one transfer site, across the departments - the Dept Ops truck list's "X of Y loaded" shape (owner ask
// 2026-12-07: "loading ka same dikhao jese dept head krte hai").
//   deptLists: [{ d, items, deptData }] (the Site page's per-department dismantle lists)
// → [{ dept, it, itemKey, left, loaded, need, byTruck: { [truckId]: { qty, extra } } }]
//   left: still to go there (the plan, less everything routed);  loaded: already on a truck to there (or logged there without one),
//   extras apart;  need = left + loaded - the "Y" of "X of Y loaded".
//   anyItem: also every item no department planned for this site that still has pieces at the venue (unplanned: true; left = what is
//     not routed anywhere yet) - a next-day site the Site page offers on its own (owner ask 2026-12-07: "isme dikha kyu ni ra next day
//     bhejne ka"), loaded from what would otherwise go to the production house
export function siteLoadRows(deptLists, toEventId, { eventOrders, anyItem = false } = {}) {
  const key = "transfer:" + toEventId;
  const out = [];
  (deptLists || []).forEach(({ d, items, deptData }) => {
    const mv = movementsOf(deptData);
    let g = null;
    try { g = destGroupsOf(items, { movements: mv, plan: dismantlePlanOf(deptData), eventOrders }).find((x) => x.key === key) || null; } catch { g = null; }
    const leftBy = new Map();
    (g?.items || []).forEach(({ it, qty }) => { const k = "inv:" + it.id; leftBy.set(k, (leftBy.get(k) || 0) + (Number(qty) || 0)); });
    const seen = new Set();
    (items || []).forEach((it) => {
      const k = "inv:" + it.id;
      if (seen.has(k)) return; seen.add(k);
      const mine = mv.filter((m) => m.type === "transfer" && m.toEventId === toEventId && m.itemKey === k);
      const planned = planFor(it, dismantlePlanOf(deptData)).some((row) => row.type === "transfer" && row.toEventId === toEventId);
      const unplanned = anyItem && !planned;
      const left = unplanned ? unroutedQty(it, mv) : (leftBy.get(k) || 0);
      if (!left && !mine.length) return;
      const byTruck = {};
      let loaded = 0;
      mine.forEach((m) => {
        const q = Number(m.qty) || 0;
        if (!m.extra) loaded += q;
        if (!m.truckId) return;
        const b = byTruck[m.truckId] || { qty: 0, extra: 0 };
        if (m.extra) b.extra += q; else b.qty += q;
        byTruck[m.truckId] = b;
      });
      out.push({ dept: d, it, itemKey: k, left, loaded, need: left + loaded, byTruck, ...(unplanned ? { unplanned: true } : {}) });
    });
  });
  return out;
}

// Set how many of one item ride on one loading truck (the qty box on the truck's row): the department's transfer movements for that
// item on that truck are replaced by one of `qty` (none at 0). A normal load is capped at what the item still needs there (what is on
// this truck + what is left); `extra` (the amber box, once it is all loaded) is pieces beyond the plan, never capped.
// Returns the department's new movements list, or null when nothing changes (the truck left / is gone / no such item).
export function loadOnTransferTruck({ eo, dept, items, toEventId, truckId, itemKey, qty, extra = false, eventOrders, by, now = Date.now(), anyItem = false }) {
  const t = transferTrucksOf(eo).find((x) => x.id === truckId);
  if (!t || t.status !== "loading" || t.toEventId !== toEventId || truckMissing(t).length) return null;
  const deptData = eo?.deptOps?.[dept] || {};
  const row = siteLoadRows([{ d: dept, items, deptData }], toEventId, { eventOrders, anyItem }).find((r) => r.itemKey === itemKey);
  const it = row?.it || (items || []).find((x) => "inv:" + x.id === itemKey);
  if (!it) return null;
  const onThis = row?.byTruck?.[truckId] || { qty: 0, extra: 0 };
  let q = Math.max(0, Math.floor(Number(qty) || 0));
  if (!extra) q = Math.min(q, onThis.qty + (row?.left || 0));
  if (q === (extra ? onThis.extra : onThis.qty)) return null;
  const mv = movementsOf(deptData);
  const kept = mv.filter((m) => !(m.type === "transfer" && m.truckId === truckId && m.itemKey === itemKey && !!m.extra === !!extra));
  if (q <= 0) return kept;
  const ev = (eventOrders || []).find((e) => e.id === toEventId);
  return [...kept, {
    id: "mv_" + now + "_t_" + Math.floor(Math.random() * 1000), itemKey, invId: it.invId || null, name: it.name, type: "transfer", qty: q, at: now, by: by || "—",
    toEventId, toEventName: ev?.clientName || t.toEventName || "Event", vehicle: t.vehicle || "", driver: t.driver || "", phone: t.phone || "", truckId,
    ...(extra ? { extra: true } : {}),
  }];
}

// Dispatch: stamped once - who, when, and this event's next transfer challan number.
export function dispatchTransferTruck(eo, truckId, by, now = Date.now()) {
  const list = transferTrucksOf(eo);
  const t = list.find((x) => x.id === truckId);
  if (!t || t.status !== "loading" || !truckLines(eo, truckId).length) return eo;
  const serial = list.reduce((mx, x) => Math.max(mx, Number(x.serial) || 0), 0) + 1;
  return { ...eo, transferTrucks: list.map((x) => (x.id === truckId ? { ...x, status: "dispatched", serial, dispatchedAt: now, dispatchedBy: by || "—" } : x)) };
}

// A movement waiting on a truck that has not left yet - not "incoming" for the receiving site.
export function onLoadingTruck(eo, m) {
  if (!m?.truckId) return false;
  const t = transferTrucksOf(eo).find((x) => x.id === m.truckId);
  return !!t && t.status !== "dispatched";
}

// The trucks coming to this event from other events, once dispatched: [{ fromEo, truck, lines }]
export function incomingTransferTrucksFor(eventOrders, selId) {
  if (!selId) return [];
  const out = [];
  (eventOrders || []).forEach((eo) => {
    if (!eo || eo.id === selId) return;
    transferTrucksOf(eo).forEach((t) => {
      if (t.toEventId !== selId || t.status !== "dispatched") return;
      out.push({ fromEo: eo, truck: t, lines: truckLines(eo, t.id) });
    });
  });
  return out.sort((a, b) => (Number(b.truck.dispatchedAt) || 0) - (Number(a.truck.dispatchedAt) || 0));
}

const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const whenOf = (eo) => {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  return fns.map((f) => [String(f?.date || "").slice(0, 10), f?.venue].filter(Boolean).join(" · ")).filter(Boolean).join(" + ") || [eo?.date, eo?.venue].filter(Boolean).join(" · ") || "-";
};
const stamp = (ms) => { try { return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };

// The transfer challan, one printable page: from which event, to which site, the truck, every line by department, signatures.
export function transferChallanHtml({ fromEo, toEo, truck, lines }) {
  const rows = (lines || []).map((l) => `<tr><td>${esc(l.name)}${l.extra ? " <i>(extra)</i>" : ""}</td><td>${esc(l.dept)}</td><td style="text-align:center">${esc(l.qty)}</td></tr>`).join("");
  const pcs = (lines || []).reduce((s, l) => s + (Number(l.qty) || 0), 0);
  const box = (label, eo, fallback) => `<div style="flex:1;background:#EEECFD;border-left:4px solid #4f46e5;border-radius:6px;padding:8px 12px">
      <div style="font-size:9.5px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;color:#4f46e5">${label}</div>
      <div style="font-size:15px;font-weight:700;color:#1e1b4b">${esc(eo?.clientName || fallback || "-")}</div>
      <div style="font-size:12px;color:#444">${esc(eo ? whenOf(eo) : "")}</div></div>`;
  const title = `Transfer Challan${truck?.serial ? " #" + truck.serial : ""}`;
  return `<html><head><title>${esc(title)} — ${esc(truck?.vehicle || "")}</title><style>body{font-family:Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:8px;font-size:13px}th{background:#f5f5f5;text-align:left}@media print{button{display:none}body{padding:0}@page{size:A4;margin:12mm}}</style></head><body>
    <h2>🚚 Ambria — ${esc(title)}</h2>
    <div style="display:flex;gap:10px;margin:8px 0 10px">${box("From (dismantle)", fromEo)}${box("To (site)", toEo, truck?.toEventName)}</div>
    <p>Vehicle: ${esc(truck?.vehicle || "______")} &nbsp;|&nbsp; Driver: ${esc(truck?.driver || "______")} &nbsp;|&nbsp; Phone: ${esc(truck?.phone || "______")}</p>
    ${truck?.status === "dispatched" ? `<p>Dispatched by: <b>${esc(truck.dispatchedBy || "-")}</b> &nbsp;·&nbsp; ${esc(stamp(truck.dispatchedAt))}</p>` : `<p style="color:#b45309"><b>Not dispatched yet</b> — still loading</p>`}
    <table><tr><th>Item</th><th>Dept</th><th>Qty</th></tr>${rows || '<tr><td colspan="3" style="text-align:center;color:#999">Nothing loaded on this truck</td></tr>'}
    ${rows ? `<tr><td colspan="2" style="text-align:right"><b>Total</b></td><td style="text-align:center"><b>${esc(pcs)}</b></td></tr>` : ""}</table>
    <br><p>Loaded by: _______________ &nbsp;&nbsp; Received by: _______________</p>
    <p>Date: ____________ &nbsp;&nbsp; Time: ____________</p>
    <button onclick="window.print()">🖨️ Print</button></body></html>`;
}

// Open it in a new window (the caller's click), as the other challans print.
export function printTransferChallan(args) {
  if (typeof window === "undefined") return;
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(transferChallanHtml(args));
  w.document.close();
}

// What the receiving site logged for a dispatched truck's lines (eo.receiving.transfers, keyed by the movement id - lib/ims/receiving),
// so the site that sent it sees it on its challan (owner ask 2026-12-07: "flag krenge issue toh purane site supervisor ko bhi dikhega
// jisne bheja hai"). → { status: "waiting" | "partial" | "received" | "issue", got, issues: [{ name, dept, qty, got, flag, note, by, at }] }
export function transferReceiptOf(toEo, lines) {
  const rec = (toEo?.receiving && typeof toEo.receiving === "object" && toEo.receiving.transfers) || {};
  const issues = [];
  let logged = 0;
  (lines || []).forEach((l) => {
    const r = rec[l.movementId];
    if (!r) return;
    logged++;
    const got = r.got != null ? Number(r.got) : null;
    if (r.flag || (got != null && got < l.qty)) issues.push({ name: l.name, dept: l.dept, qty: l.qty, got, flag: r.flag || (got != null && got < l.qty ? "short" : null), note: r.note || "", by: r.by || "", at: r.at || null });
  });
  const status = issues.length ? "issue" : !logged ? "waiting" : logged < (lines || []).length ? "partial" : "received";
  return { status, got: logged, issues };
}
