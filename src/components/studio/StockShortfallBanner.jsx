import { useState } from "react";
import { useStockShortfalls, dismissStockShortfall } from "../../lib/studio/stockShortfalls";

// Persistent, dismissable record of a deal whose `blocks` reservation came back CAPPED — some items
// couldn't be fully reserved because another booking already holds the stock (apply_block_ops' own
// 'cap' mode, migration 066) — surfaced by reconcileSoldInventoryBlocks (StudioApp.jsx) in place of a
// 2-second toast that could fire after the salesperson has already moved to another client (Phase 4,
// 2026-11-14 inventory-blocks audit, finding F3). Bottom-right, distinct corner from
// SaveHealthBanner.jsx (top-center) and the toast (also top-center) so none of the three ever overlap.
// It folds down to a small chip (review 2026-12-15: the open card covered working controls on every screen,
// tablets worst), and a Dismiss holds until the shortfall itself changes (lib/studio/stockShortfalls.js).
function ShortfallCard({ s }) {
  const [open, setOpen] = useState(true);
  const title = `${s.clientName || "This booking"}: ${s.items.length === 1 ? "an item" : `${s.items.length} items`} couldn't be fully reserved`;
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} title={title}
        className="self-end inline-flex items-center gap-1.5 min-h-10 rounded-full border border-amber-300 bg-amber-50 shadow-lg px-3.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100 active:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">
        ⚠ {s.items.length} short · {s.clientName || "booking"}
      </button>
    );
  }
  return (
    <div className="rounded-xl border border-amber-300 bg-amber-50 shadow-xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-amber-800 min-w-0 truncate">⚠ {title}</span>
        <span className="shrink-0 flex items-center gap-1">
          <button type="button" onClick={() => setOpen(false)} className="min-h-9 px-2 text-xs font-semibold text-amber-700 underline rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">Hide</button>
          <button type="button" onClick={() => dismissStockShortfall(s.eventId)} className="min-h-9 px-2 text-xs font-semibold text-amber-700 underline rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-amber-500">Dismiss</button>
        </span>
      </div>
      <ul className="space-y-1 max-h-40 overflow-y-auto">
        {s.items.map((it, i) => (
          <li key={`${it.itemId}-${it.date}-${i}`} className="text-xs text-amber-700">
            <span className="font-medium">{it.name}</span>
            {" · "}{new Date(it.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}
            {": needs "}{it.requested}{", reserved "}{it.granted}{" — "}
            <span className="font-semibold">short {it.short}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function StockShortfallBanner() {
  const shortfalls = useStockShortfalls();
  if (!shortfalls.length) return null;
  return (
    <div className="fixed bottom-4 right-4 z-[9000] w-[calc(100%-2rem)] max-w-md flex flex-col gap-2 pointer-events-none [&>*]:pointer-events-auto">
      {shortfalls.map((s) => <ShortfallCard key={`${s.eventId}:${s.sig || ""}`} s={s} />)}
    </div>
  );
}
