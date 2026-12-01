import { useMemo, useState } from "react";
import { artFlowerStockIndex, artFlowerUsageForDate } from "../../lib/ims/artFlowerShortfall.js";
import { artFlowerPOStatusFor } from "../../lib/ims/artFlowerAutoPurchase.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";

// Read-only "what artificial-flower (Mapping-flower) stock is blocked on which date" cross-section —
// the single-tier, per-item sibling of Fabric Blocks. A Mapping flower (mandi_flowers.flowerType ===
// "mapping") always sources 100% from one specific `inventory` row, whatever an element's real/
// artificial slider says; this page explains the same shortfall/cover numbers the artificial-flower
// auto-purchase engine (lib/ims/artFlowerAutoPurchase.js) is already acting on — it writes nothing.
export default function ArtFlowerBlocksTab({ eventOrders, inventory, purchase }) {
  const today = localToday();
  const [selectedDate, setSelectedDate] = useState(today);
  const shiftDay = (delta) => {
    const d = new Date(selectedDate + "T00:00:00");
    d.setDate(d.getDate() + delta);
    setSelectedDate(localToday(d));
  };

  const stockIdx = useMemo(() => artFlowerStockIndex(inventory), [inventory]);
  const usage = useMemo(() => artFlowerUsageForDate({ eventOrders, stockIdx, date: selectedDate }), [eventOrders, stockIdx, selectedDate]);

  // A past date's shortfall/PO status would be worked out against TODAY's shelf (stock has moved on
  // since) and "the system raises it automatically" would be a lie for it — hidden for a past date,
  // same as Fabric Blocks; who-used-what-on-this-day still shows (that part is just history).
  const isPast = selectedDate < today;

  const withPo = useMemo(() => {
    if (isPast) return usage.rows;
    return usage.rows.map((r) => ({
      ...r,
      po: r.short > 0 ? artFlowerPOStatusFor({ purchase, itemId: r.itemId, needDate: selectedDate, need: r.short }) : null,
    }));
  }, [usage, purchase, selectedDate, isPast]);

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
            <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2">🌸 Artificial Flowers — stock by date</h2>
            <p className="text-xs text-gray-500 mt-1">Read-only — Mapping-flower items (artificial flowers sourced from a specific IMS inventory item) drawn on this date, and whether a shortfall is already covered by a purchase order.</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap mt-2">
          <button onClick={() => shiftDay(-1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">◀ Prev</button>
          <input type="date" value={selectedDate} onChange={(e) => setSelectedDate(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-lg text-sm font-medium" />
          <button onClick={() => shiftDay(1)} className="px-3 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-sm">Next ▶</button>
          <button onClick={() => setSelectedDate(today)} className="px-3 py-2 bg-blue-100 hover:bg-blue-200 text-blue-800 rounded-lg text-sm">Today</button>
          {shortCount > 0 && <span className="ml-auto text-sm text-red-700 font-semibold">⚠ {shortCount} item{shortCount === 1 ? "" : "s"} short on this date</span>}
        </div>
        {isPast && <p className="text-[11px] text-gray-400 mt-2">This date is in the past — showing who drew on each item that day; shortfall and purchase status are only meaningful for today or later.</p>}
      </div>

      {withPo.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <p className="text-sm text-gray-500 italic">No artificial-flower (Mapping-flower) demand on this date.</p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-5">
          <div className="space-y-3">
            {withPo.map((r) => {
              const pct = r.stockQty > 0 ? Math.round((r.demand / r.stockQty) * 100) : (r.demand > 0 ? 100 : 0);
              const color = r.short > 0 ? "red" : pct >= 85 ? "amber" : pct >= 50 ? "yellow" : "green";
              return (
                <div key={r.itemId} className={`rounded-xl border p-3 ${r.short > 0 ? "border-red-200 bg-red-50/60" : "border-gray-200"}`}>
                  <div className="flex items-center gap-2 flex-wrap">
                    {r.photo ? <img src={r.photo} alt="" className="w-6 h-6 rounded object-cover ring-1 ring-black/10" /> : <span className="shrink-0 inline-block w-6 h-6 rounded bg-gray-100" />}
                    <span className="font-semibold text-sm text-gray-900">{r.name}</span>
                    {!r.inStock && <span title="This item's id no longer resolves to a live inventory row — it may have been deleted or merged." className="text-[10px] px-1.5 py-0.5 rounded bg-gray-200 text-gray-600 font-semibold">Not in Inventory</span>}
                    <span className="ml-auto text-xs tabular-nums text-gray-600">{r.demand} pcs needed, pooled · {r.stockQty} in stock</span>
                  </div>
                  <div className="mt-1.5 h-4 bg-gray-100 rounded-full overflow-hidden relative">
                    <div className={`h-full ${color === "red" ? "bg-red-500" : color === "amber" ? "bg-amber-500" : color === "yellow" ? "bg-yellow-400" : "bg-green-500"}`} style={{ width: Math.min(100, pct) + "%" }} />
                    <span className="absolute inset-0 flex items-center justify-center text-[9.5px] font-medium text-gray-800">{pct}%</span>
                  </div>
                  {!isPast && r.short > 0 && (
                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">Short {r.short}</span>
                      {poLabel(r.po) && <span className="text-[10.5px] text-gray-500">{poLabel(r.po)}</span>}
                    </div>
                  )}
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-gray-500">
                    {r.events.map((e) => <span key={e.eoId} className="tabular-nums">{e.client} · {e.qty} pcs</span>)}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
