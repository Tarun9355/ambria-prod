import { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { phone10 } from "../../lib/ims/helpers";
import VoiceRecorder from "./VoiceRecorder.jsx";
import { useConfirm } from "../../components/ui";
import { movementsOf, dismantlePlanOf, unroutedQty, plannedMovements, warehouseMovements, destGroupsOf, manifestKey, groupMovements } from "../../lib/ims/dismantleRouting";

// One department's "Dismantle & return routing" card body - Dept Ops → On-site, and the Site page's 🔁 Dismantle (one per
// department, owner ask 2026-12-06: "dismantle wala option do jese pehle hota tha"). Same data both places: eo.deptOps[dept]
// .movements / .dismantlePlan, the arithmetic in lib/ims/dismantleRouting.
//   items: the department's dismantle rows (Dept Ops' dismantleItems: blocked items + items added on a truck)
//   deptData: eo.deptOps[dept];  saveDept(patch): writes into it (the caller gates who may)
//   adjustInventory(invId, delta): a broken piece leaves owned stock;  askDelete(title, body) → Promise<boolean>
//   title / icon / emptyText: the header and the no-items line (the Site page names the department);
//   compact: the Site page's one-card-per-department form - one header row (name, what is left, the two bulk actions), the body folded
//     until opened, no repeated how-to lines (the page says it once);  readOnly: lists and log only, every action off
//   loadTrucksFor(toEventId): the Site page's transfer trucks still loading for that site - a transfer list then loads onto one of
//     them (lib/ims/transferTrucks: challan, dispatch, the receiving site sees it) instead of typing a vehicle per list
//   destKey: only that destination's list (the Site page's destination tabs)
//   bodyOnly: no header, the body always open - the caller shows the department's name and bulk actions itself
//   eventTrucks: one-tap truck chips;  eventDate(eo): a transfer site's date;  onZoom(photo): the caller's own lightbox, else a built-in one
// The confirm dialog before a bulk action (Confirm as planned / All → warehouse): how many items, how many pieces, to where.
// Owner ask 2026-12-06 - "All → warehouse" tapped by mistake on three departments; no step stood between the tap and the save.
export function bulkConfirmOpts(dept, rows, kind) {
  const pcs = rows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
  const items = new Set(rows.map((r) => r.itemKey)).size;
  const fmt = (n) => (Number.isInteger(n) ? n : Math.round(n * 100) / 100);
  const where = new Map();
  rows.forEach((r) => {
    const k = r.type === "transfer" ? "↪️ " + (r.toEventName || "event") : ({ return: "🏭 Production house", repair: "🔧 Repair", damage: "❌ Broken" })[r.type] || r.type;
    where.set(k, (where.get(k) || 0) + (Number(r.qty) || 0));
  });
  const split = [...where.entries()].map(([k, q]) => `${k}: ${fmt(q)} pc`).join(" · ");
  const head = dept ? dept + ": " : "";
  return kind === "warehouse"
    ? { title: `Send ${head}everything left to the production house?`, body: `${items} item${items === 1 ? "" : "s"} (${fmt(pcs)} pc) will be logged as returned. You can undo it from the movement log.`, confirmLabel: "🏬 Yes, all → warehouse", danger: false }
    : { title: `Confirm ${head}dismantle as planned?`, body: `${items} item${items === 1 ? "" : "s"} (${fmt(pcs)} pc) - ${split}. You can undo it from the movement log.`, confirmLabel: "✓ Yes, confirm", danger: false };
}

export default function DismantleRoutingCard({ items = [], deptData, saveDept, adjustInventory, askDelete, eventOrders = [], eventTrucks = [], eventDate, authUser, onZoom, title, icon, emptyText, compact = false, readOnly = false, bodyOnly = false, destKey = null, loadTrucksFor = null }) {
  const [manTruck, setManTruck] = useState({}); // truck details per destination group: {[groupKey]:{vehicle,driver,phone}}
  const [manSel, setManSel] = useState({}); // which items load on THIS truck (transfer groups): {[groupKey::itemKey]:false} (default selected)
  const [manCond, setManCond] = useState({}); // condition per manifest item: {[groupKey::itemKey]:{repair,broken}}
  const [manNote, setManNote] = useState({}); // voice note per manifest item: {[groupKey::itemKey]:url}
  const [manOpen, setManOpen] = useState({}); // destination groups: collapsed by default
  const [manIssue, setManIssue] = useState({}); // items whose Repair / Broken / note fields are open
  const [zoomed, setZoomed] = useState(null);
  const [bodyOpenState, setBodyOpen] = useState(!compact); // compact: folded until opened
  const bodyOpen = bodyOnly || bodyOpenState; // bodyOnly: the caller draws the header (the Site page's department tiles)
  const zoom = (src) => (onZoom ? onZoom(src) : setZoomed(src));
  const movements = movementsOf(deptData);
  const plan = dismantlePlanOf(deptData);
  const by = authUser?.name || "—";
  const unrouted = (it) => unroutedQty(it, movements);
  // The latest movements, read after a dialog's await - a realtime update from another device may have landed while it was open, and
  // writing the list as it was at the tap would drop that (review 2026-12-06)
  const movRef = useRef(movements); movRef.current = movements;
  const logMovements = (rows) => {
    if (!rows.length) return;
    saveDept({ movements: [...movRef.current, ...rows] });
    rows.filter((m) => m.type === "damage").forEach((m) => adjustInventory && adjustInventory(m.invId, -m.qty)); // broken units leave owned stock
  };
  const [askBulk, bulkDialog] = useConfirm();
  // build(mv): the rows from a movements list - shown in the dialog from what is on screen, rebuilt from the latest after Yes
  const runBulk = async (build, kind) => { const rows = build(movements); if (!rows.length) return; if (await askBulk(bulkConfirmOpts(title || "", rows, kind))) logMovements(build(movRef.current)); };
  const confirmAllPlanned = () => runBulk((mv) => plannedMovements(items, { movements: mv, plan, eventOrders, by }), "planned");
  const routeAllToWarehouse = () => runBulk((mv) => warehouseMovements(items, { movements: mv, by }), "warehouse");
  const delMovement = async (id) => {
    const mv = movements.find((m) => m.id === id);
    if (askDelete && !(await askDelete(`Remove ${mv?.name ? `the ${mv.name} movement` : "this movement"}?`, mv?.type === "damage" ? "The damaged quantity is added back to inventory." : "It will be removed from the movement log."))) return;
    if (!movRef.current.some((m) => m.id === id)) return; // already gone (removed on another device)
    saveDept({ movements: movRef.current.filter((m) => m.id !== id) });
    if (mv && mv.type === "damage" && adjustInventory) adjustInventory(mv.invId, +(Number(mv.qty) || 0)); // undo the decrement
  };
  // A bulk action (Confirm as planned / All → warehouse, or one destination's confirm) logs its rows with one timestamp - undone together
  // (owner report 2026-12-06: "all warehouse kr diya maine glti se ... revert karwa do")
  const batches = (() => {
    const m = new Map();
    movements.forEach((mv) => { if (mv.at == null) return; const k = String(mv.at); const b = m.get(k) || { at: mv.at, by: mv.by, rows: [] }; b.rows.push(mv); m.set(k, b); });
    return [...m.values()].filter((b) => b.rows.length > 1).sort((a, b) => b.at - a.at);
  })();
  const undoBatch = async (b) => {
    const pcs = b.rows.reduce((s, r) => s + (Number(r.qty) || 0), 0);
    if (askDelete && !(await askDelete(`Undo these ${b.rows.length} movements?`, `${pcs} pc go back to "left to route"${b.rows.some((r) => r.type === "damage") ? "; the broken quantity is added back to inventory" : ""}.`))) return;
    const cur = movRef.current, gone = cur.filter((m) => m.at === b.at);
    if (!gone.length) return;
    saveDept({ movements: cur.filter((m) => m.at !== b.at) });
    gone.filter((m) => m.type === "damage").forEach((m) => adjustInventory && adjustInventory(m.invId, +(Number(m.qty) || 0)));
  };
  const batchWhat = (rows) => { const ts = [...new Set(rows.map((r) => r.type))]; return ts.length === 1 ? ({ return: "→ production house", transfer: `→ ${rows[0].toEventName || "event"}`, repair: "→ repair", damage: "broken" })[ts[0]] || "" : "as planned"; };
  const whenOf = (at) => { try { return new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const destGroups = useMemo(() => destGroupsOf(items, { movements, plan, eventOrders, eventDate }), [items, deptData, eventOrders]);
  const shownGroups = destKey ? destGroups.filter((g) => g.key === destKey) : destGroups;
  const gKey = manifestKey;
  const isSel = (ck) => manSel[ck] !== false; // default selected
  const toggleManSel = (ck) => setManSel((m) => ({ ...m, [ck]: m[ck] === false }));
  const setTruckField = (gk, key, val) => setManTruck((m) => ({ ...m, [gk]: { ...(m[gk] || {}), [key]: val } }));
  const pickTruckFleet = (gk, f) => setManTruck((m) => ({ ...m, [gk]: { vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "" } }));
  const condOf = (ck) => manCond[ck] || {};
  // repair + broken never exceed the item's qty on this list - typing one caps the other
  const setManCondVal = (ck, key, val, cap) => setManCond((m) => { const cur = { ...(m[ck] || {}) }; const other = key === "repair" ? (Number(cur.broken) || 0) : (Number(cur.repair) || 0); cur[key] = Math.min(Math.max(0, Number(val) || 0), Math.max(0, cap - other)); delete cur.go; return { ...m, [ck]: cur }; }); // a typed "go now" resets: it was counted against the old repair / broken, and kept it would log extra pieces nobody meant
  // how many go now (the Site page's card): blank = all that is left after repair / broken; fewer = the rest later; more = extra sent back
  const setManGo = (ck, val) => setManCond((m) => { const cur = { ...(m[ck] || {}) }; cur.go = val === "" ? "" : Math.max(0, Math.floor(Number(val) || 0)); return { ...m, [ck]: cur }; });
  const confirmGroup = (group, truckOverride = null) => {
    const gk = group.key;
    logMovements(groupMovements(group, { movements, eventOrders, truck: truckOverride || manTruck[gk] || {}, sel: isSel, cond: condOf, note: (ck) => manNote[ck], by }));
    // this group's inputs reset (confirmed items leave the list; the rest default back to selected)
    const drop = (m) => { const n = { ...m }; group.items.forEach(({ it }) => delete n[gKey(gk, it)]); return n; };
    setManSel(drop); setManCond(drop); setManNote(drop);
    setManTruck((m) => { const n = { ...m }; delete n[gk]; return n; });
  };
  return (
    <>
    {bodyOnly ? null : compact ? (() => {
      const leftN = items.filter((it) => unrouted(it) > 0).length;
      return (
        <div className="px-3 sm:px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          <button type="button" onClick={() => setBodyOpen((o) => !o)} aria-expanded={bodyOpen}
            className="min-w-0 flex-1 flex items-center gap-3 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
            <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-gray-50 ring-1 ring-gray-100 flex items-center justify-center text-base leading-none">{icon || "🔁"}</span>
            <span className="min-w-0">
              <span className="block text-[15px] font-semibold text-gray-900 truncate">{title || "Dismantle & return routing"}</span>
              <span className={"block text-[11.5px] tabular-nums " + (leftN > 0 ? "text-amber-700" : "text-emerald-600")}>
                {leftN > 0 ? `${leftN} item${leftN === 1 ? "" : "s"} left to route` : items.length ? "✓ All routed" : "Nothing to route"}
                {movements.length > 0 && <span className="text-gray-400"> · {movements.length} logged</span>}
              </span>
            </span>
            <svg width="14" height="14" viewBox="0 0 15 15" fill="none" aria-hidden="true" className={"ml-auto shrink-0 text-gray-400 transition-transform " + (bodyOpen ? "rotate-90" : "")}>
              <path d="M5.5 3.5 L10 7.5 L5.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {leftN > 0 && !readOnly && (
            <div className="flex gap-2 w-full sm:w-auto">
              <button onClick={confirmAllPlanned} className="flex-1 sm:flex-none h-8 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-3 rounded-lg whitespace-nowrap">✓ Confirm as planned</button>
              <button onClick={routeAllToWarehouse} className="flex-1 sm:flex-none h-8 text-xs font-semibold bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 px-3 rounded-lg whitespace-nowrap">🏬 All → warehouse</button>
            </div>
          )}
        </div>
      );
    })() : (<>
    {/* Same header shape as the Planning dismantle block: title row with Reset at its
        right end, the description under it, then the bulk actions on their own row.
        All three buttons on one unwrapping row ran off a phone screen, and the
        description trailing the title as a "— …" aside wrapped into it. */}
    <div className="px-3 sm:px-4 py-3 bg-gray-50 space-y-2">
      <div className="flex items-center gap-3">
        <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">{icon || "🔁"}</span>
        <div className="min-w-0 flex-1 text-[15px] font-semibold text-gray-900">{title || "Dismantle & return routing"}</div>
      </div>
      <div className="text-xs text-gray-500 leading-relaxed">Confirm the dept head&apos;s plan, or send everything left to the warehouse.</div>
      {!readOnly && items.some(it => unrouted(it) > 0) && (
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          <button onClick={confirmAllPlanned} className="text-xs font-bold bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 sm:py-1.5 rounded-lg whitespace-nowrap">✓ Confirm all as planned</button>
          <button onClick={routeAllToWarehouse} className="text-xs font-bold bg-gray-800 hover:bg-gray-900 text-white px-3 py-2 sm:py-1.5 rounded-lg whitespace-nowrap">🏬 All → warehouse</button>
        </div>
      )}
    </div>
    </>)}
    {bodyOpen && (<div className={compact ? "border-t border-gray-100" : ""}><fieldset disabled={readOnly} className="contents">
    {/* Loading manifest — grouped by destination (the dept head's plan). Each list = one place. */}
    {shownGroups.length > 0 && (
      <div className="px-3 sm:px-4 py-3 space-y-2">
        {/* An eyebrow like the other section markers, with the how-to as a caption
            under it — as one run-on line it read as a paragraph, not a heading. */}
        {!compact && <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">Loading manifest</div>
          <div className="mt-0.5 text-[11px] text-gray-400">By destination. Add truck details, mark anything broken or for repair, then confirm.</div>
        </div>}
        {shownGroups.map(g => {
          const isTransfer = g.type === "transfer";
          // the Site page: one of the site's loading trucks (picked, or the only one); elsewhere the vehicle typed / tapped here
          const siteTrucks = isTransfer && loadTrucksFor ? loadTrucksFor(g.toEventId) || [] : null;
          const truck = siteTrucks ? (siteTrucks.find((t) => t.id === manTruck[g.key]?.truckId) || (siteTrucks.length === 1 ? siteTrucks[0] : null) || {}) : (manTruck[g.key] || {});
          const truckSel = siteTrucks ? (truck.id ? { truckId: truck.id, vehicle: truck.vehicle, driver: truck.driver, phone: truck.phone } : {}) : truck;
          const hasTruck = siteTrucks ? !!truck.id : !!(truck.vehicle || truck.driver || truck.phone);
          const selRows = g.items.filter(({ it }) => !isTransfer || isSel(gKey(g.key, it)));
          const canConfirm = selRows.length > 0 && (!isTransfer || hasTruck);
          // compact (the Site page): destination lists open by default - the department opened is the ask to see its cards
          const open = compact ? manOpen[g.key] !== false : !!manOpen[g.key];
          return (
          /* ring-gray-200, not a bare `border`: under Tailwind v4 an uncoloured border
             takes currentColor, which drew this box in near-black. */
          <div key={g.key} className="bg-white rounded-xl ring-1 ring-gray-200 overflow-hidden">
            <div className="px-3 py-2.5 flex items-center gap-2">
              {/* Name over counts, not one run: the name at 14px and the counts at 10px
                  on a shared baseline read as a heading with a stray footnote. */}
              <button onClick={() => setManOpen(o => ({ ...o, [g.key]: !open }))} aria-expanded={open}
                className="min-w-0 flex-1 flex items-center gap-2 text-left rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                {/* A drawn chevron, not "▶": iOS and Windows render that character as
                    a blue emoji button. */}
                <svg width="12" height="12" viewBox="0 0 15 15" fill="none" aria-hidden="true"
                  className={"shrink-0 text-gray-400 transition-transform " + (open ? "rotate-90" : "")}>
                  <path d="M5.5 3.5 L10 7.5 L5.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-gray-900 truncate">{g.label}</span>
                  <span className="block text-[11px] text-gray-500 tabular-nums">
                    {g.items.length} item{g.items.length > 1 ? "s" : ""}{(() => { const q = g.items.reduce((s, x) => s + x.qty, 0); return Number.isInteger(q) ? ` · ${q} pc` : ""; })()}
                    {isTransfer && hasTruck ? <span className="text-emerald-600"> · 🚛 <span data-no-hi>{truck.vehicle || truck.driver || "truck set"}</span></span> : null}
                  </span>
                </span>
              </button>
              {/* Issues reported in this group, so a collapsed card still says it
                  is not a clean return. */}
              {(() => {
                const n = g.items.filter(({ it }) => { const c = condOf(gKey(g.key, it)); return (Number(c.repair) || 0) + (Number(c.broken) || 0) > 0; }).length;
                return n > 0 ? <span className="shrink-0 text-[10px] font-bold px-2 py-1 rounded-md bg-amber-50 text-amber-700 tabular-nums">{n} issue{n > 1 ? "s" : ""}</span> : null;
              })()}
            </div>
            {open && (<>
            {/* Truck details — only for transfers to another site (production house needs none) */}
            {isTransfer && siteTrucks && (
              <div className="px-3 py-2 bg-sky-50/60 space-y-1.5">
                <div className="text-[10px] text-sky-700 font-semibold">🚚 Load on which truck to {g.label.replace("↪️ ", "")}?</div>
                {siteTrucks.length ? (
                  <div className="flex flex-wrap gap-1.5">
                    {siteTrucks.map((t) => { const on = truck.id === t.id; return (
                      <button key={t.id} type="button" onClick={() => setManTruck((m) => ({ ...m, [g.key]: { truckId: t.id } }))} aria-pressed={on}
                        className={"h-8 text-[12px] font-semibold px-2.5 rounded-lg ring-1 " + (on ? "bg-blue-600 ring-blue-600 text-white" : "bg-white ring-gray-200 text-gray-700 hover:bg-blue-50")}>🚚 <span data-no-hi>{t.vehicle || t.driver || "Truck"}{t.vehicle && t.driver ? ` · ${t.driver}` : ""}</span></button>
                    ); })}
                  </div>
                ) : <div className="text-[11px] text-gray-500">No truck loading for this site yet - add one under "Trucks to {g.label.replace("↪️ ", "")}" above, then load here.</div>}
                {g.items.length > 1 && <div className="text-[10px] text-gray-400">Tick only what fits on this truck — untick the rest and load them on a second truck.</div>}
              </div>
            )}
            {isTransfer && !siteTrucks && (
              <div className="px-3 py-2 bg-sky-50/60 space-y-1.5">
                <div className="text-[10px] text-sky-700 font-semibold">🚛 Which truck is carrying this to {g.label.replace("↪️ ", "")}? — shown to the receiving site</div>
                {eventTrucks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {eventTrucks.map(f => { const on = truck.vehicle === f.vehicle && truck.driver === f.driver; return (
                      <button key={f.id} onClick={() => pickTruckFleet(g.key, f)} className={"text-[11px] px-2 py-1 rounded-lg border " + (on ? "bg-blue-600 border-blue-600 text-white" : "bg-white border-gray-200 text-gray-700 hover:bg-blue-50")}>🚛 <span data-no-hi>{f.vehicle || f.driver}{f.vehicle && f.driver ? ` · ${f.driver}` : ""}</span></button>
                    ); })}
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
                  <input value={truck.vehicle || ""} onChange={e => setTruckField(g.key, "vehicle", e.target.value)} placeholder="Vehicle no." className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" />
                  <input value={truck.driver || ""} onChange={e => setTruckField(g.key, "driver", e.target.value)} placeholder="Driver" className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" />
                  <input value={truck.phone || ""} onChange={e => setTruckField(g.key, "phone", phone10(e.target.value))} inputMode="numeric" maxLength={10} placeholder="Phone (10 digits)" className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs" />
                </div>
                {g.items.length > 1 && <div className="text-[10px] text-gray-400">Tick only what fits on this truck — untick the rest and confirm them on a second truck.</div>}
              </div>
            )}
            {compact ? (
              /* The Site page: Planning's "Dismantle plan" photo cards (owner ask 2026-12-06: "aesa ui") - the photo, ×qty,
                 the name, then how many go to this destination, with Repair / Broken / a voice note on demand. */
              <div className="p-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 border-t border-gray-100">
                {g.items.map(({ it, qty }, i) => {
                  const ck = gKey(g.key, it); const c = condOf(ck);
                  const rep = Number(c.repair) || 0, brk = Number(c.broken) || 0;
                  const avail = Math.max(0, qty - rep - brk);
                  const goSet = c.go != null && c.go !== "";
                  const dest = goSet ? (Number(c.go) || 0) : avail;
                  const later = Math.max(0, avail - dest), extraN = Math.max(0, dest - avail);
                  const sel = isSel(ck);
                  const hasIssue = rep + brk > 0 || !!manNote[ck];
                  const issueOpen = !!manIssue[ck] || hasIssue;
                  return (
                    <div key={i} className={"rounded-xl bg-white ring-1 ring-gray-200 overflow-hidden flex flex-col transition hover:shadow-lg hover:ring-gray-300 " + (isTransfer && !sel ? "opacity-50" : "")}>
                      <div className="group relative h-32 sm:h-40 bg-gray-100 overflow-hidden">
                        {it.photo ? <img src={fitUrl(it.photo, 300)} alt="" loading="lazy" decoding="async" onClick={() => zoom(it.photo)} className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 ease-out group-hover:scale-150 motion-reduce:transition-none motion-reduce:group-hover:scale-100" onError={e => { e.target.style.display = "none"; }} />
                          : <div className="w-full h-full flex items-center justify-center text-3xl text-gray-300">📦</div>}
                        <span className="absolute top-2 right-2 rounded-md bg-black/60 text-white text-[11px] font-semibold px-1.5 py-0.5 tabular-nums">×{qty}</span>
                        {isTransfer && (
                          <label className="absolute top-1 left-1 w-8 h-8 flex items-center justify-center cursor-pointer" title="load this item on this truck">
                            <input type="checkbox" checked={sel} onChange={() => toggleManSel(ck)} className="w-4 h-4 accent-blue-600" aria-label={`Load ${it.name} on this truck`} />
                          </label>
                        )}
                      </div>
                      <div className="p-3 flex-1 flex flex-col gap-2">
                        <div className="text-[13px] font-semibold text-gray-900 leading-snug line-clamp-2" title={it.name}>{it.name}</div>
                        <div className="mt-auto rounded-lg bg-gray-50 divide-y divide-gray-100">
                          <div className="flex items-center gap-2 px-2.5 py-1.5">
                            <span className="min-w-0 flex-1 text-xs text-gray-600 truncate">{isTransfer ? "↪️ Going" : "🏭 To production house"}</span>
                            {/* − / + steppers around the count, and it still types (owner ask 2026-12-07: "+ - wala edit kro and type bhi kr sakta hai") */}
                            <div className={"shrink-0 inline-flex items-center rounded-lg ring-1 overflow-hidden " + (dest > 0 ? "bg-blue-50 ring-blue-100" : "bg-gray-100 ring-gray-200")}>
                              <button type="button" onClick={() => setManGo(ck, Math.max(0, dest - 1))} disabled={dest <= 0} aria-label={`One less ${it.name}`}
                                className="w-8 h-8 flex items-center justify-center text-gray-500 hover:bg-white/70 hover:text-gray-900 disabled:opacity-30 disabled:hover:bg-transparent">
                                <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 7h8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                              </button>
                              <input type="number" inputMode="numeric" min="0" value={goSet ? c.go : avail} onChange={e => setManGo(ck, e.target.value)} onFocus={e => e.target.select()}
                                aria-label={`How many ${it.name} go now`} title="how many go now - fewer: the rest stays for later; more: extra pieces sent back"
                                className={"w-11 h-8 bg-transparent text-center text-sm font-bold tabular-nums focus:outline-none focus:bg-white focus:ring-2 focus:ring-inset focus:ring-blue-400 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none " + (dest > 0 ? "text-blue-700" : "text-gray-400")} />
                              <button type="button" onClick={() => setManGo(ck, dest + 1)} aria-label={`One more ${it.name}`}
                                className="w-8 h-8 flex items-center justify-center text-gray-500 hover:bg-white/70 hover:text-gray-900">
                                <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3 7h8M7 3v8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
                              </button>
                            </div>
                          </div>
                          {extraN > 0 && <div className="flex items-center gap-2 px-2.5 py-1.5"><span className="min-w-0 flex-1 text-xs text-violet-700">＋ Extra sent</span><span className="shrink-0 text-sm font-bold tabular-nums text-violet-700">{extraN}</span></div>}
                          {later > 0 && <div className="flex items-center gap-2 px-2.5 py-1.5"><span className="min-w-0 flex-1 text-xs text-gray-500">⏳ Stays for later</span><span className="shrink-0 text-sm font-bold tabular-nums text-gray-500">{later}</span></div>}
                          {rep > 0 && <div className="flex items-center gap-2 px-2.5 py-1.5"><span className="min-w-0 flex-1 text-xs text-amber-700">🔧 Repair</span><span className="shrink-0 text-sm font-bold tabular-nums text-amber-700">{rep}</span></div>}
                          {brk > 0 && <div className="flex items-center gap-2 px-2.5 py-1.5"><span className="min-w-0 flex-1 text-xs text-red-600">❌ Broken</span><span className="shrink-0 text-sm font-bold tabular-nums text-red-600">{brk}</span></div>}
                        </div>
                        {issueOpen ? (
                          <div className="rounded-lg bg-gray-50 p-2 space-y-2">
                            <div className="grid grid-cols-2 gap-2">
                              <label className="block" title="needs repair (kept in stock)">
                                <span className="block mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-700">Repair</span>
                                <input type="number" min="0" max={qty} value={c.repair ?? ""} onChange={e => setManCondVal(ck, "repair", e.target.value, qty)} placeholder="0"
                                  className="w-full h-8 rounded-lg bg-white ring-1 ring-amber-200 px-1 text-sm text-center font-semibold tabular-nums text-amber-900 placeholder:font-normal placeholder:text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                              </label>
                              <label className="block" title="broken — written off, removed from stock">
                                <span className="block mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-red-600">Broken</span>
                                <input type="number" min="0" max={qty} value={c.broken ?? ""} onChange={e => setManCondVal(ck, "broken", e.target.value, qty)} placeholder="0"
                                  className="w-full h-8 rounded-lg bg-white ring-1 ring-red-200 px-1 text-sm text-center font-semibold tabular-nums text-red-900 placeholder:font-normal placeholder:text-red-300 focus:outline-none focus:ring-2 focus:ring-red-400" />
                              </label>
                            </div>
                            <VoiceRecorder compact value={manNote[ck]} onSave={url => setManNote(m => ({ ...m, [ck]: url }))} label="note for site" />
                            {!hasIssue && <button type="button" onClick={() => setManIssue(s => ({ ...s, [ck]: false }))} className="w-full h-7 text-[11px] font-semibold rounded-lg text-gray-600 hover:bg-gray-100">Done</button>}
                          </div>
                        ) : !readOnly && (
                          <button type="button" onClick={() => setManIssue(s => ({ ...s, [ck]: true }))} aria-expanded={false}
                            className="w-full h-8 text-[11px] font-semibold rounded-lg text-gray-500 ring-1 ring-gray-200 hover:bg-gray-50 hover:text-gray-800 transition-colors">Report issue</button>
                        )}
                      </div>
                    </div>
                  ); })}
              </div>
            ) : (
            <div className="">
              {g.items.map(({ it, qty }, i) => {
                const ck = gKey(g.key, it); const c = condOf(ck);
                const rep = Number(c.repair) || 0, brk = Number(c.broken) || 0;
                const dest = Math.max(0, qty - rep - brk);
                const sel = isSel(ck);
                // Open when asked for, and kept open while it holds anything — closing
                // a row with a broken count in it would hide the one line that matters.
                const hasIssue = rep + brk > 0 || !!manNote[ck];
                const issueOpen = !!manIssue[ck] || hasIssue;
                return (
                /* ── ONE LINE PER ITEM, ISSUES ON DEMAND ──
                   Most items come back fine, so a row is just the item and how many are
                   going. Repair / Broken / voice note open under it only for the one
                   that has a problem, via "Report issue" — the old row showed all three
                   on every item, which made a clean return of ten items a wall of
                   empty inputs. */
                <div key={i} className={"px-3 py-2.5 border-t border-gray-100 " + (isTransfer && !sel ? "opacity-40" : "")}>
                  <div className="flex items-center gap-2.5">
                    {isTransfer && <input type="checkbox" checked={sel} onChange={() => toggleManSel(ck)} className="w-4 h-4 shrink-0" title="load this item on this truck" />}
                    {it.photo ? <img src={thumbUrl(it.photo, 36)} loading="lazy" decoding="async" alt="" onClick={() => zoom(it.photo)} className="shrink-0 w-9 h-9 rounded-lg object-cover cursor-zoom-in" onError={e => { e.target.style.display = "none"; }} /> : <div className="shrink-0 w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-xs">📦</div>}
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-medium text-gray-800 leading-snug line-clamp-2" title={it.name}>{it.name}</div>
                      <div className="mt-0.5 text-[11px] text-gray-500 tabular-nums" title="going to this destination">
                        <span className={"font-bold " + (dest > 0 ? "text-gray-900" : "text-gray-300")}>{dest}</span> of {qty} going
                        {rep > 0 && <span className="ml-1.5 font-semibold text-amber-700">· {rep} repair</span>}
                        {brk > 0 && <span className="ml-1.5 font-semibold text-red-600">· {brk} broken</span>}
                      </div>
                    </div>
                    {!hasIssue && (
                      <button type="button" onClick={() => setManIssue(s => ({ ...s, [ck]: !s[ck] }))} aria-expanded={issueOpen}
                        className={"shrink-0 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg transition-colors " + (issueOpen ? "bg-gray-100 text-gray-700" : "text-gray-500 ring-1 ring-gray-200 hover:bg-gray-50 hover:text-gray-800")}>
                        {issueOpen ? "Done" : "Report issue"}
                      </button>
                    )}
                  </div>
                  {issueOpen && (
                    /* A panel of its own under the row, not inline pieces. Wrapping in a
                       flex row, the two fields and the voice button broke onto lines of
                       different lengths at different indents. Here the two counts are an
                       equal pair with labels above, and the note sits on its own line. */
                    <div className="mt-2.5 rounded-lg bg-gray-50 p-2.5 space-y-2.5">
                      <div className="grid grid-cols-2 gap-2.5">
                        <label className="block" title="needs repair (kept in stock)">
                          <span className="block mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-700">Repair</span>
                          <input type="number" min="0" max={qty} value={c.repair ?? ""} onChange={e => setManCondVal(ck, "repair", e.target.value, qty)} placeholder="0"
                            className="w-full h-8 rounded-lg bg-white ring-1 ring-amber-200 px-2 text-sm text-center font-semibold tabular-nums text-amber-900 placeholder:font-normal placeholder:text-amber-300 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                        </label>
                        <label className="block" title="broken — written off, removed from stock">
                          <span className="block mb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-red-600">Broken</span>
                          <input type="number" min="0" max={qty} value={c.broken ?? ""} onChange={e => setManCondVal(ck, "broken", e.target.value, qty)} placeholder="0"
                            className="w-full h-8 rounded-lg bg-white ring-1 ring-red-200 px-2 text-sm text-center font-semibold tabular-nums text-red-900 placeholder:font-normal placeholder:text-red-300 focus:outline-none focus:ring-2 focus:ring-red-400" />
                        </label>
                      </div>
                      <VoiceRecorder compact value={manNote[ck]} onSave={url => setManNote(m => ({ ...m, [ck]: url }))} label="note for site" />
                    </div>
                  )}
                </div>
              ); })}
            </div>
            )}
            </>)}
            {/* At the foot of the card: look over the items, then confirm. Above them
                it asked for the confirmation before you had seen what you confirmed. */}
            <div className={"px-3 pb-3 pt-2" + (compact ? " flex justify-end" : "")}>
              <button onClick={() => confirmGroup(g, siteTrucks ? truckSel : null)} disabled={!canConfirm} className={(compact ? "w-full sm:w-auto h-8 font-semibold " : "w-full font-bold py-2 ") + "text-xs bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white px-3 rounded-lg whitespace-nowrap"}>{isTransfer ? (siteTrucks ? (hasTruck ? `✓ Load on ${truck.vehicle || truck.driver || "truck"}` : "Pick a truck first") + (selRows.length < g.items.length ? ` (${selRows.length})` : "") : `✓ Loaded on this truck${selRows.length < g.items.length ? ` (${selRows.length})` : ""}`) : "✓ Confirm — back to production house"}</button>
            </div>
          </div>
        ); })}
      </div>
    )}
    {movements.some(m => m.type === "repair") && (
      <div className="px-4 py-2 bg-amber-50 text-xs text-amber-800">
        🔧 <b>Repairs needed</b> (kept in stock — fix before next use): {movements.filter(m => m.type === "repair").map((m, i) => <span key={m.id}>{i > 0 ? ", " : ""}{m.qty}× {m.name}</span>)}
      </div>
    )}
    {items.length === 0 && (
      <div className="px-4 py-5 text-center text-xs text-gray-400">{emptyText || "No inventory to route for this department."}</div>
    )}
    {items.length > 0 && destGroups.length === 0 && (
      <div className="px-4 py-4 text-center text-xs text-emerald-600 font-semibold">✓ Everything routed — see the movement log below.</div>
    )}
    {/* Movement log for this event */}
    {movements.length > 0 && (
      <div className="px-3 sm:px-4 pt-3 pb-2 border-t border-gray-100">
        <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">Movement log</div>
        {batches.length > 0 && (
          <div className="mt-2 space-y-1.5">
            {batches.map((b) => (
              <div key={b.at} className="flex items-center gap-2.5 rounded-lg bg-gray-50 px-2.5 py-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-semibold text-gray-800 tabular-nums">{b.rows.length} items {batchWhat(b.rows)}</div>
                  <div className="text-[10px] text-gray-400 truncate">{b.by || "—"}{whenOf(b.at) ? ` · ${whenOf(b.at)}` : ""}</div>
                </div>
                <button type="button" onClick={() => undoBatch(b)} className="shrink-0 h-8 px-3 rounded-lg text-[11px] font-semibold text-red-700 bg-white ring-1 ring-red-200 hover:bg-red-50">↶ Undo all</button>
              </div>
            ))}
          </div>
        )}
        {/* One row per movement: what happened as a small coloured tag, the item and
            qty as the line you read, who logged it underneath. The old row put all of
            it in one run with a red × on every line, which made a log of routine
            returns look like a list of errors. */}
        <div className="mt-1">
          {movements.slice().reverse().map(m => {
            const tag = m.type === "damage" ? { t: "Broken", c: "bg-red-50 text-red-700" }
              : m.type === "repair" ? { t: "Repair", c: "bg-amber-50 text-amber-700" }
              : m.type === "transfer" ? { t: "Reused", c: "bg-sky-50 text-sky-700" }
              : { t: "Returned", c: "bg-gray-100 text-gray-600" };
            const note = m.type === "damage" && m.invId ? `stock −${m.qty}` : m.type === "repair" ? "kept in stock" : m.type === "transfer" ? `→ ${m.toEventName || "event"}` : "";
            return (
              <div key={m.id} className="flex items-center gap-2.5 py-2">
                <span className={"shrink-0 w-[4.5rem] text-center text-[10px] font-bold px-1.5 py-1 rounded-md " + tag.c}>{tag.t}</span>
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-gray-800 truncate" title={m.name}>
                    <span className="font-semibold tabular-nums">{m.qty}×</span> {m.name}
                  </div>
                  <div className="text-[10px] text-gray-400 truncate">{m.by}{note ? ` · ${note}` : ""}</div>
                </div>
                {m.voiceNote && <audio src={m.voiceNote} controls className="h-6 max-w-[110px] shrink-0" title="voice note" />}
                <button onClick={() => delMovement(m.id)} aria-label={`Remove ${m.name} movement`} title="Remove"
                  className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 transition-colors">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                    <path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                  </svg>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    )}
    </fieldset></div>)}
      {bulkDialog}
      {zoomed && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out" onClick={() => setZoomed(null)}>
          <img src={fitUrl(zoomed, 900)} alt="" className="max-w-full max-h-full rounded-lg" />
        </div>, document.body)}
    </>
  );
}
