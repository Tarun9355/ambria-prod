import { useMemo } from "react";
import { useConfirm } from "../../components/ui";
import { catToDept as sharedCatToDept, DEPTS } from "../../lib/ims/deptClassify";
import { hasTabPerm } from "../../lib/ims/tabAccess";
import { stampDeptChanges } from "../../lib/ims/recentChanges";
import { makeEventPlans } from "../../lib/ims/eventPlans";
import { buildLiveFloralPlan } from "../../lib/ims/liveFloralPlan";
import { mappedStockRowsOf, blockedGroupedFor, blockedFlatFor, mergeLegacyTrucks } from "../../lib/ims/deptLoadList";
import { tripsOf } from "../../lib/ims/eventTrucks";
import { isVirtualId } from "../../lib/ims/truckExtraBlocks";
import { eoDate } from "../../lib/ims/fabricShortfall";
import { eventTrucksOf, truckExtraDismantleRows, unroutedQty, movementsOf } from "../../lib/ims/dismantleRouting";
import DismantleRoutingCard from "./DismantleRoutingCard.jsx";

const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵" };
const CARD = "bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden";

// The Site page's 🔁 Dismantle (owner ask 2026-12-06: "dismantle wala option do jese pehle hota tha") - Dept Ops → On-site's
// "Dismantle & return routing", one card per department of the event, on the same data (eo.deptOps[dept].movements, the
// department head's dismantlePlan from Planning). Each department's list is the one Dept Ops routes: its blocked items (lib/ims/
// deptLoadList, as Site Receiving builds them) plus anything added straight onto a truck.
// Who may route: the Site tab's edit permission (Receiving's own gate); everyone else sees the lists and the movement log.
export default function SiteDismantlePanel({ sel, eventOrders, setEventOrders, inventory, setInventory, settings, trussInv, blocks = {}, rcItems = [], rateCardCategories = [], authUser }) {
  const [confirm, confirmDialog] = useConfirm();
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
  const eventTrucks = useMemo(() => eventTrucksOf(sel, settings), [sel, settings]);

  if (!sel) return null;
  // one department's write, as Dept Ops' saveDept: into eo.deptOps[dept], stamped for "changed in the last 48 h"
  const saveDeptOf = (dept) => (patch) => {
    if (!canEdit) return;
    setEventOrders((prev) => prev.map((e) => {
      if (e.id !== sel.id) return e;
      const ops = { ...(e.deptOps || {}) };
      const at = Date.now(), by = authUser?.name || "—";
      ops[dept] = { ...(ops[dept] || {}), ...patch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(ops[dept]?.changes, patch, at, by) };
      return { ...e, deptOps: ops };
    }));
  };
  // a broken piece leaves owned stock (Dept Ops' adjustInventory)
  const adjustInventory = (invId, delta) => {
    if (!invId || !setInventory || !canEdit) return;
    setInventory((prev) => prev.map((r) => String(r.id) === String(invId) ? { ...r, qty: Math.max(0, (Number(r.qty) || 0) + delta), qtyOwned: Math.max(0, (Number(r.qtyOwned ?? r.qty) || 0) + delta) } : r));
  };
  const askDelete = (title, body) => confirm({ title, body });
  const left = perDept.reduce((s, x) => s + x.items.filter((it) => unroutedQty(it, movementsOf(x.deptData)) > 0).length, 0);

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 px-1">
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-gray-900">Dismantle &amp; return</div>
          <div className="text-xs text-gray-500">{perDept.length ? (left > 0 ? `${left} item${left === 1 ? "" : "s"} left to route` : "✓ Everything routed") : "Nothing to route for this event"}{!canEdit && perDept.length ? " · view only" : ""}</div>
        </div>
      </div>
      {perDept.map(({ d, items, deptData }) => (
        <div key={d} className={CARD}>
          {canEdit ? (
            <DismantleRoutingCard items={items} deptData={deptData} saveDept={saveDeptOf(d)} adjustInventory={adjustInventory} askDelete={askDelete}
              eventOrders={eventOrders} eventTrucks={eventTrucks} eventDate={eoDate} authUser={authUser}
              title={d} icon={DEPT_ICON[d] || "📦"} emptyText={`No ${d} inventory to route.`} />
          ) : (
            <fieldset disabled className="contents">
              <DismantleRoutingCard items={items} deptData={deptData} saveDept={() => {}} askDelete={askDelete}
                eventOrders={eventOrders} eventTrucks={eventTrucks} eventDate={eoDate} authUser={authUser}
                title={d} icon={DEPT_ICON[d] || "📦"} emptyText={`No ${d} inventory to route.`} />
            </fieldset>
          )}
        </div>
      ))}
      {confirmDialog}
    </div>
  );
}
