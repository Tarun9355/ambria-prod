import { useMemo, useState } from "react";
import { FABRIC_TYPES, fabricStockIndex, fabricUsageForDate } from "../../lib/ims/fabricShortfall.js";
import { fabricPOStatusFor, fabricEffectiveStockIndex } from "../../lib/ims/fabricAutoPurchase.js";
import { makeFabricNeedCache } from "../../lib/ims/fabricNeed.js";
import { swatchHexFor } from "../../lib/studio/colours";
import { localToday } from "../../lib/studio/pastFunctionLock.js";

// Read-only "what fabric stock is blocked on which date" cross-section — the fabric counterpart to
// Structure Planning's Truss/Platform/Batta stock-by-date view (owner ask, 2026-11-30, after a Dept Ops
// card showed "Velvet Curtains Orange / needs 0 pcs / in stock 14 old" on an event that doesn't use orange
// curtains at all, next to "Old: PO raised · 2 pcs" — genuinely correct (another live event the SAME day
// needed more than the shelf holds), but that card never shows the pooled total driving it, so "14 in
// stock" next to "2 short" reads as a paradox). Fabric has no hard-allocation/override state the way
// truss/platform/batta do — the auto-purchase engine (fabricAutoPurchase.js) already settles every
// shortfall on its own — so this page writes nothing; it just explains the numbers that engine and Dept
// Ops' own "Fabric to buy" card are already acting on.
export default function FabricBlocksTab({ eventOrders, inventory, settings, trussInv, purchase }) {
  const today = localToday();
  const [selectedDate, setSelectedDate] = useState(today);
  // setDate(d.getDate() + delta) can land on a different LOCAL day than its UTC reading of itself
  // (StructurePlanningTab.jsx has the same shape) — localToday(d) reads the Date back as the local
  // calendar day it's actually set to, same as everywhere else a "YYYY-MM-DD" is derived from a Date.
  const shiftDay = (delta) => {
    const d = new Date(selectedDate + "T00:00:00");
    d.setDate(d.getDate() + delta);
    setSelectedDate(localToday(d));
  };

  const needOf = useMemo(() => makeFabricNeedCache({ inventory, eventOrders, settings, trussInv }), [inventory, eventOrders, settings, trussInv]);
  // Two stock views, same reason Dept Ops' own "Fabric to buy" card uses them (DepartmentOpsTab.jsx's
  // `fabricBuy`, finding #1/#3 of the 2026-11-28 regression review it cites): `stockIdxRaw` (plain shelf,
  // no earlier-dated PO folded in) is the right baseline for "is an earlier PO actually enough" fed into
  // fabricPOStatusFor's `need`; `stockIdxWithCover` (raw stock PLUS every earlier-needDate Open/Crediting
  // PO for the same kind+colour+tier) is what the auto-purchase planner itself buys against, so the
  // "short"/stock figures shown here never disagree with what it actually raises for this date. Using raw
  // stock for both (the earlier version of this file) could show "Old: Not raised yet" for a slot the
  // planner will never raise, because spare New stock (or an earlier-dated Old PO) already covers it.
  const stockIdxRaw = useMemo(() => fabricStockIndex(trussInv), [trussInv]);
  const stockIdxWithCover = useMemo(() => (trussInv ? fabricEffectiveStockIndex(stockIdxRaw, purchase, selectedDate) : stockIdxRaw), [stockIdxRaw, purchase, selectedDate, trussInv]);
  const rawUsage = useMemo(() => (trussInv ? fabricUsageForDate({ eventOrders, needOf, stockIdx: stockIdxRaw, date: selectedDate }) : { rows: [], unassigned: [] }), [eventOrders, needOf, stockIdxRaw, selectedDate, trussInv]);
  const usage = useMemo(() => (trussInv ? fabricUsageForDate({ eventOrders, needOf, stockIdx: stockIdxWithCover, date: selectedDate }) : { rows: [], unassigned: [] }), [eventOrders, needOf, stockIdxWithCover, selectedDate, trussInv]);

  // A past date's shortfall/PO status would be worked out against TODAY's shelf (stock has moved on since)
  // and "the system raises it automatically" would be a lie for it (the auto-purchase engine only ever
  // looks at today-or-later, same as Dept Ops' own isFabricDemandEvent gate) - so those numbers are hidden
  // for a past date; who-used-what-on-this-day still shows, since that part is just history.
  const isPast = selectedDate < today;

  // Each colour's own PO status, same engine (and same date-keyed id) Dept Ops' own "Fabric to buy" card
  // reads — "already raised/bought/credited" vs. "not yet, IMS hasn't run its scan" at a glance.
  const withPo = useMemo(() => {
    if (isPast) return usage.rows;
    const rawByKey = new Map(rawUsage.rows.map((r) => [`${r.kind}|${r.colourKey}`, r]));
    return usage.rows.map((r) => {
      const rawR = rawByKey.get(`${r.kind}|${r.colourKey}`);
      return {
        ...r,
        po: {
          old: r.needOld > 0 ? fabricPOStatusFor({ purchase, kind: r.kind, colour: r.colour, tier: "old", needDate: selectedDate, need: rawR?.needOld ?? r.needOld }) : null,
          new: r.needNew > 0 ? fabricPOStatusFor({ purchase, kind: r.kind, colour: r.colour, tier: "new", needDate: selectedDate, need: rawR?.needNew ?? r.needNew }) : null,
        },
      };
    });
  }, [usage, rawUsage, purchase, selectedDate, isPast]).map((r) => ({ ...r, hex: swatchHexFor(r.colour, settings?.colourCatalogue, r.hex) }));

  const byKind = FABRIC_TYPES.map((ft) => ({ ft, rows: withPo.filter((r) => r.kind === ft.key) }));
  const shortCount = isPast ? 0 : withPo.filter((r) => r.short > 0).length;

  const poLabel = (po) => {
    if (!po) return null;
    const map = {
      raised: `PO raised · ${po.po?.poNumber || ""} · ${po.po?.qty ?? ""}`,
      billed: `Bought · ${po.po?.billed?.vendor || "vendor logged"}`,
      crediting: "Adding to stock…",
      credited: "Received into stock",
      cancelled: `Cancelled by ${po.po?.cancelled?.by || "ops"} — not being bought`,
      covered: `Covered by ${po.po?.poNumber || "an earlier PO"}`,
      none: "Not raised yet — the system raises it automatically while IMS is open",
    };
    return map[po.state];
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
        <div className="flex flex-wrap items-center gap-3 justify-between mb-1">
          <div>
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">🧵 Fabric Blocks — stock by date</h2>
            <p className="text-xs text-gray-500 mt-1">Read-only — who's drawing on the fabric shelf on this date, and whether a shortfall is already covered by a purchase order.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-2">
          <button onClick={() => shiftDay(-1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">◀ Prev</button>
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium" />
          <button onClick={() => shiftDay(1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">Next ▶</button>
          <button onClick={() => setSelectedDate(today)} className="px-3 py-2 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-sm">Today</button>
          {shortCount > 0 && <span className="ml-auto text-sm text-red-700 font-semibold">⚠ {shortCount} colour{shortCount === 1 ? "" : "s"} short on this date</span>}
        </div>
        {isPast && <p className="text-[11px] text-gray-400 mt-2">This date is in the past — showing who drew on each colour that day; shortfall and purchase status are only meaningful for today or later.</p>}
        {usage.unassigned.length > 0 && (
          <p className="text-[11px] text-amber-700 mt-2">
            {usage.unassigned.map((u) => `${u.qty} ${u.unit} of ${u.label} has no colour picked (${u.events.map((e) => e.client).join(", ")})`).join(" · ")} — can't be shown here until a colour is picked (Deal Check → Truss).
          </p>
        )}
      </div>

      {!trussInv ? (
        <p className="text-sm text-amber-700">Fabric stock not loaded.</p>
      ) : byKind.every((k) => k.rows.length === 0) ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <p className="text-sm text-gray-500 italic">No fabric demand on this date.</p>
        </div>
      ) : byKind.map(({ ft, rows }) => rows.length === 0 ? null : (
        <div key={ft.key} className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <h3 className="text-sm font-bold text-gray-700 mb-3">{ft.emoji} {ft.label}</h3>
          <div className="space-y-3">
            {rows.map((r) => {
              const totalStock = r.stockOld + r.stockNew;
              const pct = totalStock > 0 ? Math.round((r.demand / totalStock) * 100) : (r.demand > 0 ? 100 : 0);
              const color = r.short > 0 ? "red" : pct >= 85 ? "amber" : pct >= 50 ? "yellow" : "green";
              return (
                <div key={r.colourKey} className={`rounded-xl border p-3 ${r.short > 0 ? "border-red-200 bg-red-50/60" : "border-gray-200"}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="shrink-0 inline-block w-4 h-4 rounded ring-1 ring-black/15" style={{ background: r.hex }} />
                    <span className="font-semibold text-sm text-gray-900">{r.colour}</span>
                    <span className="ml-auto text-xs tabular-nums text-gray-600">{r.demand} {r.unit} needed, pooled · {r.stockOld} old + {r.stockNew} new in stock</span>
                  </div>
                  <div className="mt-1.5 h-4 bg-gray-100 rounded-full overflow-hidden relative">
                    <div className={`h-full ${color === "red" ? "bg-red-500" : color === "amber" ? "bg-amber-500" : color === "yellow" ? "bg-yellow-400" : "bg-green-500"}`} style={{ width: Math.min(100, pct) + "%" }} />
                    <span className="absolute inset-0 flex items-center justify-center text-[9.5px] font-medium text-gray-800">{pct}%</span>
                  </div>
                  {!isPast && r.short > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      {r.needOld > 0 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">Old short {r.needOld}</span>}
                      {r.needNew > 0 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">New short {r.needNew}</span>}
                      {poLabel(r.po.old) && <span className="text-[10.5px] text-gray-500">Old: {poLabel(r.po.old)}</span>}
                      {poLabel(r.po.new) && <span className="text-[10.5px] text-gray-500">New: {poLabel(r.po.new)}</span>}
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500">
                    {r.events.map((e) => <span key={e.eoId} className="tabular-nums">{e.client} · {e.qty} {r.unit}</span>)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
