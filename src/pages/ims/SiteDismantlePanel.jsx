import { useMemo, useRef, useState } from "react";
import { useConfirm } from "../../components/ui";
import { catToDept as sharedCatToDept, DEPTS } from "../../lib/ims/deptClassify";
import { hasTabPerm } from "../../lib/ims/tabAccess";
import { stampDeptChanges } from "../../lib/ims/recentChanges";
import { makeEventPlans } from "../../lib/ims/eventPlans";
import { buildLiveFloralPlan } from "../../lib/ims/liveFloralPlan";
import { mappedStockRowsOf, blockedGroupedFor, blockedFlatFor, mergeLegacyTrucks } from "../../lib/ims/deptLoadList";
import { tripsOf } from "../../lib/ims/eventTrucks";
import { isVirtualId } from "../../lib/ims/truckExtraBlocks";
import { eoDate, eoLastDate } from "../../lib/ims/fabricShortfall";
import { isLiveEventOrder } from "../../lib/ims/helpers";
import { bulkConfirmOpts } from "./DismantleRoutingCard.jsx";
import { fleetTrucksOf, transferSiteCandidates, truckExtraDismantleRows, unroutedQty, movementsOf, dismantlePlanOf, plannedMovements, warehouseMovements, destGroupsOf } from "../../lib/ims/dismantleRouting";
import { thumbUrl } from "../../lib/studio/thumb.js";
import DismantleRoutingCard from "./DismantleRoutingCard.jsx";
import SiteTransferTrucks, { TransferChallanHistory } from "./SiteTransferTrucks.jsx";
import { transferTrucksOf, transferReceiptOf, truckLines } from "../../lib/ims/transferTrucks";

const DONE_TAB = "__routed";
const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };
// progress in tenths, as literal classes (Tailwind only, no inline width)
const BAR_W = ["w-0", "w-[10%]", "w-[20%]", "w-[30%]", "w-[40%]", "w-1/2", "w-[60%]", "w-[70%]", "w-[80%]", "w-[90%]", "w-full"];
const CARD = "bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden";

// The Site page's 🔁 Dismantle (owner ask 2026-12-06: "dismantle wala option do jese pehle hota tha") - Dept Ops → On-site's
// "Dismantle & return routing", one card per department of the event, on the same data (eo.deptOps[dept].movements, the
// department head's dismantlePlan from Planning). Each department's list is the one Dept Ops routes: its blocked items (lib/ims/
// deptLoadList, as Site Receiving builds them) plus anything added straight onto a truck.
// Who may route: the Site tab's edit permission (Receiving's own gate); everyone else sees the lists and the movement log.
export default function SiteDismantlePanel({ sel, eventOrders, setEventOrders, inventory, setInventory, settings, trussInv, blocks = {}, rcItems = [], rateCardCategories = [], authUser }) {
  const [confirm, confirmDialog] = useConfirm();
  const [openDept, setOpenDept] = useState(null); // the department tile opened: its loading list shows full width under the tiles
  const detailRef = useRef(null);
  const [destTab, setDestTab] = useState(null); // the destination tab picked (a destGroupsOf key)
  const [lastBulk, setLastBulk] = useState(null); // the last bulk action here, for its Undo bar: { d, at, n, what }
  const canEdit = hasTabPerm(authUser, settings, "ims", "site", "edit");
  const catDeptCfg = (settings && settings.categoryDepartments && typeof settings.categoryDepartments === "object") ? settings.categoryDepartments : {};
  const catToDept = (cat) => sharedCatToDept(cat, catDeptCfg);
  const liveFloral = useMemo(() => {
    if (!sel) return null;
    try { return buildLiveFloralPlan(sel.functionsDetail, { settings: settings || {}, rcItems, rateCardCategories, inventory }); } catch { return null; }
  }, [sel, settings, rcItems, rateCardCategories, inventory]);
  const perDept = useMemo(() => {
    if (!sel) return [];
    let pl = null;
    try { pl = makeEventPlans({ sel, inventory, blocks, eventOrders, settings, trussInv }); } catch (e) { console.error("[site-dismantle] plans:", e); }
    let mapped = [];
    try { mapped = mappedStockRowsOf(liveFloral, sel, inventory); } catch { /* no live floral plan: none */ }
    const flatByDept = new Map();
    const deptsHere = [...new Set([...DEPTS, ...Object.keys(sel?.deptInventory || {}), ...Object.keys(sel?.deptOps || {})])];
    deptsHere.forEach((d) => {
      try {
        const grouped = blockedGroupedFor(d, { sel, inventory, blocks, catToDept, mappedStockRows: mapped, trussInv, trussZones: d === "Tenting" && pl ? pl.trussPlanOf() : null });
        if (grouped.length) flatByDept.set(d, blockedFlatFor(grouped, d, { sel, trussInv, fabricEntriesOf: pl?.fabricEntriesOf, fabricPalettesOf: pl?.fabricPalettesOf }));
      } catch (e) { console.error("[site-dismantle] dept list", d, e); }
    });
    let trucks = Array.isArray(sel.trucks) ? sel.trucks : [];
    try { trucks = mergeLegacyTrucks(sel, (d) => flatByDept.get(d) || []); } catch (e) { console.error("[site-dismantle] trucks:", e); }
    return deptsHere.map((d) => {
      let extras = [];
      try { extras = truckExtraDismantleRows(trucks, tripsOf, d, inventory, isVirtualId); } catch { /* none */ }
      const items = [...(flatByDept.get(d) || []), ...extras];
      return { d, items, deptData: sel?.deptOps?.[d] || {} };
    }).filter((x) => x.items.length > 0 || movementsOf(x.deptData).length > 0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, inventory, blocks, eventOrders, settings, trussInv, liveFloral]);
  const eventTrucks = useMemo(() => fleetTrucksOf(settings), [settings]); // our own fleet only (owner ask 2026-12-07)
  const perDeptRef = useRef(perDept); perDeptRef.current = perDept; // the latest lists, read after a confirm dialog's await
  // The destination tabs (owner ask 2026-12-06: "site wise dikhega tabs site 1 site 2 ... jitni bhi sites hongi") - every place
  // something still has to go, across the departments: the production house first, then repair / broken, then each transfer site.
  const destTabs = useMemo(() => {
    const m = new Map();
    perDept.forEach((x) => {
      let gs = [];
      try { gs = destGroupsOf(x.items, { movements: movementsOf(x.deptData), plan: dismantlePlanOf(x.deptData), eventOrders, eventDate: eoDate }); } catch { /* none */ }
      gs.forEach((g) => {
        const t = m.get(g.key) || { key: g.key, type: g.type, label: g.type === "return" ? "🏭 Production house" : g.label, n: 0, depts: new Set(), byDept: {} };
        t.n += g.items.length; t.depts.add(x.d); t.byDept[x.d] = (t.byDept[x.d] || 0) + g.items.length; m.set(g.key, t);
      });
    });
    // every site the department heads added in Planning's Dismantle plan, even with nothing on it yet - a site the planner named
    // is a place this event sends to (owner ask 2026-12-06: "site 1,2,3 kyu ni dikhra")
    perDept.forEach((x) => {
      const sites = Array.isArray(x.deptData?.dismantleSites) ? x.deptData.dismantleSites : [];
      sites.forEach((st) => {
        if (!st?.id) return;
        const key = "transfer:" + st.id;
        if (m.has(key)) return;
        const ev = (eventOrders || []).find((e) => e.id === st.id);
        m.set(key, { key, type: "transfer", label: `↪️ ${ev?.clientName || st.name || "Event"}${ev ? " · " + (eoDate(ev) || "") : st.date ? " · " + st.date : ""}`, n: 0, depts: new Set(), byDept: {} });
      });
    });
    // the next day's sold events, then the same day's, get a tab of their own even with nothing planned for them - the site can send
    // items straight there from its trucks (owner ask 2026-12-07: "isme dikha kyu ni ra next day bhejne ka"); the day before never
    if (perDept.some((x) => x.items.length > 0)) {
      let near = [];
      try { near = transferSiteCandidates(eventOrders, sel, { firstDate: eoDate, lastDate: eoLastDate, isLive: isLiveEventOrder }); } catch { near = []; }
      near.forEach(({ e }) => {
        const key = "transfer:" + e.id;
        if (m.has(key)) return;
        m.set(key, { key, type: "transfer", label: `↪️ ${e.clientName || "Event"} · ${eoDate(e) || ""}`, n: 0, depts: new Set(), byDept: {} });
      });
    }
    // a site with a truck for it keeps its tab, everything loaded or not - a loading truck still has to be dispatched from there, and a
    // dispatched one's challan is in that tab's 📜 Challan history (owner report 2026-12-07: "routed kyu aara" - after the last dispatch
    // the site's tab went and only ✓ Routed was left)
    transferTrucksOf(sel).forEach((t) => {
      if (!t.toEventId) return;
      const key = "transfer:" + t.toEventId;
      if (m.has(key)) return;
      const ev = (eventOrders || []).find((e) => e.id === t.toEventId);
      m.set(key, { key, type: "transfer", label: `↪️ ${ev?.clientName || t.toEventName || "Event"}${ev ? " · " + (eoDate(ev) || "") : ""}`, n: 0, depts: new Set(), byDept: {} });
    });
    const order = { return: 0, repair: 1, damage: 2 };
    const tabs = [...m.values()].sort((a, b) => (order[a.type] ?? 3) - (order[b.type] ?? 3));
    // ✓ Routed: every department with something already logged - its movement log, and Undo for a bulk action done by mistake
    // (owner report 2026-12-06: "all warehouse kr diya maine glti se ... revert karwa do" - a routed department left every tab)
    const done = perDept.filter((x) => movementsOf(x.deptData).length > 0);
    // 📜 Challan history in its place (owner ask 2026-12-07: "challan history dikhao route ki jagah") - the dispatched transfer challans
    const sentN = transferTrucksOf(sel).filter((t) => t.status === "dispatched").length;
    // ⚑ on the tab when the receiving site flagged something on one of them (owner ask 2026-12-07)
    const flagged = transferTrucksOf(sel).some((t) => t.status === "dispatched" && transferReceiptOf((eventOrders || []).find((e) => e.id === t.toEventId), truckLines(sel, t.id)).status === "issue");
    if (done.length || sentN) tabs.push({ key: DONE_TAB, type: "done", label: "📜 Challan history" + (flagged ? " ⚑" : ""), n: sentN, depts: new Set(done.map((x) => x.d)), byDept: {} });
    return tabs;
  }, [perDept, eventOrders, sel]);
  // default: the first place with something to go, else 📜 Challan history (an empty site tab first would say "nothing planned" wrongly)
  const activeTab = destTabs.find((t) => t.key === destTab) || destTabs.find((t) => t.n > 0 && t.key !== DONE_TAB) || destTabs.find((t) => t.key === DONE_TAB) || destTabs[0] || null;
  const siteTab = activeTab?.type === "transfer"; // a transfer site's tab: its loading lists straight away, no department tiles
  const shownDepts = activeTab ? perDept.filter((x) => activeTab.depts.has(x.d)) : perDept;

  if (!sel) return null;
  // one department's write, as Dept Ops' saveDept: into eo.deptOps[dept], stamped for "changed in the last 48 h"
  const saveDeptOf = (dept) => (patch) => {
    if (!canEdit) return;
    setEventOrders((prev) => prev.map((e) => {
      if (e.id !== sel.id) return e;
      const ops = { ...(e.deptOps || {}) };
      const at = Date.now(), by = authUser?.name || "—";
      ops[dept] = { ...(ops[dept] || {}), ...patch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(ops[dept]?.changes, patch, at, by, ops[dept]) };
      return { ...e, deptOps: ops };
    }));
  };
  // the whole event order (its transfer trucks): fn(eo) → the new one
  const writeSel = (fn) => {
    if (!canEdit) return;
    setEventOrders((prev) => prev.map((e) => (e.id === sel.id ? fn(e) : e)));
  };
  // one department's write worked out from the latest event order: fn(deptData, eo) → a patch (or null: nothing to save)
  const writeDept = (dept, fn) => {
    if (!canEdit) return;
    setEventOrders((prev) => prev.map((e) => {
      if (e.id !== sel.id) return e;
      const patch = fn(e.deptOps?.[dept] || {}, e);
      if (!patch) return e;
      const ops = { ...(e.deptOps || {}) };
      const at = Date.now(), by = authUser?.name || "—";
      ops[dept] = { ...(ops[dept] || {}), ...patch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(ops[dept]?.changes, patch, at, by, ops[dept]) };
      return { ...e, deptOps: ops };
    }));
  };
  // a broken piece leaves owned stock (Dept Ops' adjustInventory)
  const adjustInventory = (invId, delta) => {
    if (!invId || !setInventory || !canEdit) return;
    setInventory((prev) => prev.map((r) => String(r.id) === String(invId) ? { ...r, qty: Math.max(0, (Number(r.qty) || 0) + delta), qtyOwned: Math.max(0, (Number(r.qtyOwned ?? r.qty) || 0) + delta) } : r));
  };
  const askDelete = (title, body) => confirm({ title, body });
  // A bulk action asks first (owner ask 2026-12-06, after "All → warehouse" was tapped by mistake on three departments): what goes where
  // build(mv): the rows from a movements list - the dialog shows what is on screen; after Yes they are rebuilt from the latest data
  // (a realtime update may have landed while the dialog was open) and appended to the latest list
  const latestMv = (dept) => movementsOf(perDeptRef.current.find((p) => p.d === dept)?.deptData);
  const askBulk = async (dept, build, kind) => {
    const rows = build(latestMv(dept));
    if (!rows.length) return;
    if (!(await confirm(bulkConfirmOpts(dept, rows, kind)))) return;
    const mv = latestMv(dept), fresh = build(mv);
    if (!fresh.length) return;
    saveDeptOf(dept)({ movements: [...mv, ...fresh] });
    fresh.filter((m) => m.type === "damage").forEach((m) => adjustInventory(m.invId, -m.qty));
    setLastBulk({ selId: sel.id, d: dept, at: fresh[0].at, n: fresh.length, what: fresh.every((r) => r.type === "return") ? "sent to the production house" : "routed as planned" });
  };
  // Undo the last bulk action: its movements (one timestamp) come off the log; a broken piece's stock comes back
  const undoLastBulk = () => {
    if (!lastBulk || lastBulk.selId !== sel.id) return;
    const x = perDept.find((p) => p.d === lastBulk.d);
    const mv = movementsOf(x?.deptData);
    const gone = mv.filter((m) => m.at === lastBulk.at);
    if (!gone.length) { setLastBulk(null); return; }
    saveDeptOf(lastBulk.d)({ movements: mv.filter((m) => m.at !== lastBulk.at) });
    gone.filter((m) => m.type === "damage").forEach((m) => adjustInventory(m.invId, +(Number(m.qty) || 0)));
    setLastBulk(null);
  };
  const left = perDept.reduce((s, x) => s + x.items.filter((it) => unroutedQty(it, movementsOf(x.deptData)) > 0).length, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 px-1">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-gray-900">Dismantle &amp; return</div>
          <div className={"text-xs font-medium tabular-nums " + (!perDept.length ? "text-gray-500" : left > 0 ? "text-amber-700" : "text-emerald-600")}>{perDept.length ? (left > 0 ? `${left} item${left === 1 ? "" : "s"} left to route` : "✓ Everything routed") : "Nothing to route for this event"}{!canEdit && perDept.length ? <span className="text-gray-400"> · view only</span> : null}</div>
          {perDept.length > 0 && <div className="mt-0.5 text-[11px] text-gray-400">Confirm a department&apos;s plan or send the rest to the warehouse. Open a department for its loading list by destination: truck details, repair / broken, then confirm.</div>}
        </div>
      </div>
      {/* One tile per department (owner ask 2026-12-06: "inko bhi cards mai dikhao") - name, what is left, a progress bar,
          a peek at its items, the two bulk actions. Tap a tile: its loading list opens full width below. */}
      {destTabs.length > 0 && (
        <div role="tablist" aria-label="Where it goes" className="flex gap-2 overflow-x-auto pb-1 -mx-1 px-1">
          {destTabs.map((t) => {
            const on = activeTab?.key === t.key;
            return (
              <button key={t.key} type="button" role="tab" aria-selected={on} onClick={() => setDestTab(t.key)}
                className={"shrink-0 h-9 inline-flex items-center gap-2 pl-3.5 pr-2 rounded-full text-[13px] font-semibold whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 " + (on ? "bg-gray-900 text-white" : "bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50")}>
                {t.label}
                <span className={"min-w-6 h-6 px-1.5 rounded-full inline-flex items-center justify-center text-[11px] tabular-nums " + (on ? "bg-white/20 text-white" : "bg-gray-100 text-gray-600")}>{t.n}</span>
              </button>
            );
          })}
        </div>
      )}
      {activeTab?.key === DONE_TAB && <TransferChallanHistory sel={sel} eventOrders={eventOrders} authUser={authUser} />}
      {/* the challans only (owner ask 2026-12-07: "ye mat dikhao need ni hai") - a department's movement log and its Undo stay on the
          Production house tab's department card, and the Undo bar shows right after a bulk action */}
      {shownDepts.length > 0 && !siteTab && activeTab?.key !== DONE_TAB && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3">
          {shownDepts.map(({ d, items, deptData }) => {
            const mv = movementsOf(deptData);
            const leftN = items.filter((it) => unroutedQty(it, mv) > 0).length;
            const doneN = items.length - leftN;
            const pct = items.length ? Math.round((doneN / items.length) * 100) : 100;
            const on = openDept === d;
            const photos = items.filter((it) => it.photo).slice(0, 4);
            const extra = items.length - photos.length;
            const by = authUser?.name || "—";
            return (
              <div key={d} className={CARD + " flex flex-col transition " + (on ? "ring-2 ring-blue-500" : "hover:-translate-y-0.5 motion-reduce:hover:translate-y-0")}>
                <button type="button" onClick={() => { setOpenDept(on ? null : d); if (!on) setTimeout(() => detailRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }} aria-expanded={on}
                  className="flex-1 p-4 text-left space-y-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="shrink-0 w-11 h-11 rounded-xl bg-gray-50 ring-1 ring-gray-100 flex items-center justify-center text-xl leading-none">{DEPT_ICON[d] || "📦"}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-[15px] font-semibold text-gray-900 truncate">{d}</span>
                      <span className={"block text-xs tabular-nums " + (leftN > 0 ? "text-amber-700" : "text-emerald-600")}>
                        {leftN > 0 ? `${leftN} item${leftN === 1 ? "" : "s"} left to route` : items.length ? "✓ All routed" : "Nothing to route"}
                        {mv.length > 0 && <span className="text-gray-400"> · {mv.length} logged</span>}
                      </span>
                      {activeTab && activeTab.byDept[d] > 0 && <span className="block text-xs font-medium text-gray-700 tabular-nums truncate">{activeTab.byDept[d]} going to {activeTab.label}</span>}
                    </span>
                    <span className={"shrink-0 text-[11px] font-semibold " + (on ? "text-blue-600" : "text-gray-400")}>{on ? "Close" : "Open"}</span>
                  </div>
                  {items.length > 0 && (
                    <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                      <div className={"h-full rounded-full " + BAR_W[Math.round(pct / 10)] + " " + (leftN > 0 ? "bg-amber-400" : "bg-emerald-500")} />
                    </div>
                  )}
                  {photos.length > 0 && (
                    <div className="flex items-center gap-1.5">
                      {photos.map((it) => <img key={it.id} src={thumbUrl(it.photo, 48)} alt="" loading="lazy" decoding="async" className="w-12 h-12 rounded-lg object-cover bg-gray-100" onError={(e) => { e.target.style.display = "none"; }} />)}
                      {extra > 0 && <span className="w-12 h-12 rounded-lg bg-gray-50 ring-1 ring-gray-100 flex items-center justify-center text-xs font-semibold text-gray-500 tabular-nums">+{extra}</span>}
                    </div>
                  )}
                </button>
                {leftN > 0 && canEdit && (
                  <div className="px-4 pb-4 grid grid-cols-2 gap-2">
                    <button onClick={() => askBulk(d, (m) => plannedMovements(items, { movements: m, plan: dismantlePlanOf(deptData), eventOrders, by }), "planned")} className="h-9 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-2 rounded-lg whitespace-nowrap">✓ Confirm as planned</button>
                    <button onClick={() => askBulk(d, (m) => warehouseMovements(items, { movements: m, by }), "warehouse")} className="h-9 text-xs font-semibold bg-white text-gray-700 ring-1 ring-gray-200 hover:bg-gray-50 px-2 rounded-lg whitespace-nowrap">🏬 All → warehouse</button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      {/* A site tab opens straight on its loading lists, every department sending something there (owner ask 2026-12-07:
          "kanishk test pe click kru toh sedha details khulengi") - no department tile to tap first. Production house / Routed
          keep the tiles: there every department has a list. */}
      {/* a site tab loads its trucks the way a department head does in Dept Ops → Trucks (owner ask 2026-12-07: "loading ka same
          dikhao jese dept head krte hai") - one card per truck, every department's items for the site as rows on it */}
      {siteTab && (
        <SiteTransferTrucks sel={sel} toEventId={activeTab.key.slice("transfer:".length)} toLabel={activeTab.label.replace("↪️ ", "")} eventOrders={eventOrders}
          deptLists={perDept} fleet={eventTrucks} canEdit={canEdit} writeSel={writeSel} writeDept={writeDept} confirm={confirm} authUser={authUser} />
      )}
      {(siteTab || activeTab?.key === DONE_TAB ? [] : shownDepts.filter((p) => p.d === openDept)).map((x) => (
          <div key={x.d} ref={detailRef} className={CARD + " scroll-mt-4"}>
            <div className="px-4 py-3 flex items-center gap-3 border-b border-gray-100">
              <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-gray-50 ring-1 ring-gray-100 flex items-center justify-center text-base leading-none">{DEPT_ICON[x.d] || "📦"}</span>
              <div className="min-w-0 flex-1 text-[15px] font-semibold text-gray-900 truncate">{x.d} · {activeTab ? activeTab.label : "loading list"}</div>
              {!siteTab && (
                <button type="button" onClick={() => setOpenDept(null)} aria-label="Close" className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                </button>
              )}
            </div>
            <DismantleRoutingCard items={x.items} deptData={x.deptData} saveDept={saveDeptOf(x.d)} adjustInventory={adjustInventory} askDelete={askDelete}
              eventOrders={eventOrders} eventTrucks={eventTrucks} eventDate={eoDate} authUser={authUser}
              title={x.d} icon={DEPT_ICON[x.d] || "📦"} emptyText={`No ${x.d} inventory to route.`} compact bodyOnly destKey={activeTab?.key || null} readOnly={!canEdit} truckOf={(m) => transferTrucksOf(sel).find((t) => t.id === m.truckId) || null} />
          </div>
      ))}
      {lastBulk && lastBulk.selId === sel.id && canEdit && (
        <div role="status" className="sticky bottom-3 z-20 mx-auto w-fit max-w-full flex items-center gap-3 rounded-xl bg-gray-900 text-white pl-4 pr-2 py-2 shadow-lg">
          <span className="text-[13px] tabular-nums">{DEPT_ICON[lastBulk.d] || "📦"} {lastBulk.d}: {lastBulk.n} item{lastBulk.n === 1 ? "" : "s"} {lastBulk.what}</span>
          <button type="button" onClick={undoLastBulk} className="h-8 px-3 rounded-lg text-[13px] font-semibold bg-white/15 hover:bg-white/25">Undo</button>
          <button type="button" onClick={() => setLastBulk(null)} aria-label="Dismiss" className="h-8 w-8 rounded-lg flex items-center justify-center text-white/60 hover:text-white hover:bg-white/10">
            <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
          </button>
        </div>
      )}
      {confirmDialog}
    </div>
  );
}
