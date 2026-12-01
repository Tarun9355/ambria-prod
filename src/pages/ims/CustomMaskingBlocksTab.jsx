import { useMemo, useState } from "react";
import { customMaskingDemandOfZone } from "../../lib/ims/customMaskingDemand.js";
import { isLiveBlockStatus, blockEntryQty } from "../../lib/ims/liveBlocks.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { isLiveEventOrder } from "../../lib/ims/helpers.js";

// Read-only "what Custom Masking / Custom Ceiling is drawn on which date" cross-section — the
// general-inventory sibling of Fabric Blocks and Artificial Flowers (same date-picker shell), for
// truss-row picks (zoneConfig[zoneKey].customMaskingItemId / .mkWallMat[wallId].customItemId /
// .customCeilingItemId) that Build bills but, until 2026-11-30 (owner ask, confirmed live: client
// Mayank/Shubhangi CLI_mv0v5025, a real fabric panel picked for Stage's masking never showed up as a
// real stock commitment anywhere), never became a real stock commitment. Those items now DO
// participate in the ordinary inventory-blocking pipeline (dealAvailability.js,
// reconcileSoldInventoryBlocks — StudioApp.jsx — and Dept Ops' own deptInventory push,
// DealCheckOverlay.jsx) — this page reads the SAME real `blocks` table every other inventory item's
// availability already comes from, so it can never show a different answer than what a salesperson's
// own search box or Dept Ops' load list already sees. Writes nothing.
//
// `eo.functionsDetail[].zones`/`.enabledEls` is the IMS-side field naming (event_orders' own stored
// shape — deptBookHtml.js's established convention: enabledEls[zk] === false means off, missing/
// anything else means on — NOT Studio Build's live zoneIsOff convention, which differs).
export default function CustomMaskingBlocksTab({ eventOrders, inventory, blocks }) {
  const today = localToday();
  const [selectedDate, setSelectedDate] = useState(today);
  const shiftDay = (delta) => {
    const d = new Date(selectedDate + "T00:00:00");
    d.setDate(d.getDate() + delta);
    setSelectedDate(localToday(d));
  };
  const isPast = selectedDate < today;

  const invById = useMemo(() => new Map((inventory || []).map((i) => [i.id, i])), [inventory]);

  // Every live event's own demand on selectedDate, grouped by item id.
  const rows = useMemo(() => {
    const byItem = new Map(); // invId -> { invId, demand, events: Map<eoId, {eoId, client, qty}> }
    (eventOrders || []).forEach((eo) => {
      if (eo?.status && !isLiveEventOrder(eo)) return;
      (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).forEach((fd) => {
        if ((fd?.date || "") !== selectedDate) return;
        const zones = fd?.zones || {};
        const en = fd?.enabledEls || {};
        Object.keys(zones).forEach((zk) => {
          if (en[zk] === false) return;
          customMaskingDemandOfZone(zones, zk).forEach(({ invId, qty, source }) => {
            let entry = byItem.get(invId);
            if (!entry) { entry = { invId, demand: 0, events: new Map() }; byItem.set(invId, entry); }
            entry.demand += qty;
            const cur = entry.events.get(eo.id) || { eoId: eo.id, client: eo.clientName || "Event", qty: 0, sources: new Set() };
            cur.qty += qty;
            cur.sources.add(source.startsWith("maskingWall") ? "masking" : source);
            entry.events.set(eo.id, cur);
          });
        });
      });
    });
    const out = [];
    byItem.forEach((entry) => {
      const item = invById.get(entry.invId);
      // Real committed stock on THIS date, across every event (same `blocks` table every other
      // availability check reads — getStudioAvailable's own blocksForDate semantics, pricing.js).
      const blockedQty = (blocks?.[entry.invId] || []).filter((b) => isLiveBlockStatus(b) && (b?.date || "") === selectedDate).reduce((s, b) => s + blockEntryQty(b), 0);
      const owned = item ? Math.max(0, (Number(item.qty) || 0) - (Number(item.blocked) || 0)) : 0;
      out.push({
        invId: entry.invId, name: item?.name || entry.invId, photo: item?.img || (Array.isArray(item?.photoUrls) && item.photoUrls[0]) || "",
        inStock: !!item, owned, blockedQty, demand: Math.round(entry.demand * 100) / 100,
        short: Math.max(0, Math.round((blockedQty - owned) * 100) / 100), // real stock already committed vs what's actually owned
        events: [...entry.events.values()].map((e) => ({ ...e, qty: Math.round(e.qty * 100) / 100, sources: [...e.sources] })).sort((a, b) => b.qty - a.qty),
      });
    });
    out.sort((a, b) => (b.short > 0) - (a.short > 0) || b.demand - a.demand);
    return out;
  }, [eventOrders, invById, blocks, selectedDate]);

  const shortCount = rows.filter((r) => r.short > 0).length;

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
        <div className="flex flex-wrap items-center gap-3 justify-between mb-1">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">🎨 Custom Masking & Ceiling — stock by date</h2>
            <p className="text-xs text-gray-500 mt-1">Read-only — which Build truss-row masking/ceiling picks draw on which inventory item on this date, and the real stock commitment already reserved for it.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-2">
          <button onClick={() => shiftDay(-1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">◀ Prev</button>
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium" />
          <button onClick={() => shiftDay(1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">Next ▶</button>
          <button onClick={() => setSelectedDate(today)} className="px-3 py-2 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-sm">Today</button>
          {shortCount > 0 && <span className="ml-auto text-sm text-red-700 font-semibold">⚠ {shortCount} item{shortCount === 1 ? "" : "s"} over-committed on this date</span>}
        </div>
        {isPast && <p className="text-[11px] text-gray-400 mt-2">This date is in the past — showing who drew on each item that day.</p>}
      </div>

      {rows.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <p className="text-sm text-gray-500 italic">No custom masking/ceiling demand on this date.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <div className="space-y-3">
            {rows.map((r) => (
              <div key={r.invId} className={`rounded-xl border p-3 ${r.short > 0 ? "border-red-200 bg-red-50/60" : "border-gray-200"}`}>
                <div className="flex items-center gap-2 flex-wrap">
                  {r.photo ? <img src={r.photo} alt="" className="w-7 h-7 rounded object-cover ring-1 ring-black/10" /> : <span className="shrink-0 inline-block w-7 h-7 rounded bg-gray-100 flex items-center justify-center text-xs">🎨</span>}
                  <span className="font-semibold text-sm text-gray-900">{r.name}</span>
                  {!r.inStock && <span title="This item's id no longer resolves to a live inventory row — it may have been deleted or merged." className="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-600 font-semibold">Not in Inventory</span>}
                  <span className="ml-auto text-xs tabular-nums text-gray-600">{r.demand} needed (Build) · {r.blockedQty} blocked · {r.owned} owned</span>
                </div>
                {r.short > 0 && <p className="mt-1 text-[11px] font-semibold text-red-700">⚠ {r.short} more committed on this date than are actually owned — double-booking risk.</p>}
                <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500">
                  {r.events.map((e) => <span key={e.eoId} className="tabular-nums">{e.client} · {e.qty} ({e.sources.map((s) => s[0].toUpperCase() + s.slice(1)).join("/")})</span>)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
