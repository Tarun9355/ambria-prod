import { useMemo, useState } from "react";
import { makeEventPlans } from "../../lib/ims/eventPlans";
import { buildFabricGroups } from "../../lib/ims/fabricGroups";
import FabricBlock from "./FabricBlock.jsx";

// The event's whole fabric plan on the Site page, above the Receiving / Crew / Dismantle tabs (owner ask 2026-12-07: "site wale
// tab mai total fabric plan bhi dikha do"): Liza, velvet curtains and wall masking - each one's total, its colours and its
// zones - the same Fabric block Planning shows, without money. Folded to one line of totals until tapped.
const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export default function SiteFabricPlanCard({ sel, inventory, blocks, eventOrders, settings, trussInv, onZoom, className = "", defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen);
  const groups = useMemo(() => {
    if (!sel) return [];
    try {
      const pl = makeEventPlans({ sel, inventory, blocks, eventOrders, settings, trussInv });
      const fns = Array.isArray(sel.functionsDetail) ? sel.functionsDetail : [];
      return buildFabricGroups({ entries: pl.fabricEntriesOf(), lines: Array.isArray(sel.deptInventory?.Fabric) ? sel.deptInventory.Fabric : [],
        fabricPlan: sel.fabricPlan, stock: trussInv, multiFn: fns.length > 1, fnPalettes: pl.fabricPalettesOf() }).groups;
    } catch (e) {
      console.error("[site-fabric-plan]", e);
      return [];
    }
  }, [sel, inventory, blocks, eventOrders, settings, trussInv]);
  if (!groups.length) return null;
  const fnDates = (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).map((f) => String(f?.date || "").slice(0, 10));
  // each fabric's figure as its card shows it: what is pulled from stock, 0 when it all stands at the venue (♻ Repeat)
  const totals = groups.map((g) => ({ key: g.key, text: `${g.label} ${r2(g.standingOnly ? 0 : (g.pullQty ?? g.qty))} ${g.unit}` }));

  return (
    <div className={"rounded-xl border border-gray-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-2px_rgba(16,24,40,0.10)] transition-[transform,box-shadow] duration-200 ease-out " + (open ? "" : "hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-8px_rgba(16,24,40,0.22)] active:translate-y-0 active:shadow-[0_1px_2px_rgba(16,24,40,0.08)] motion-reduce:transform-none ") + className}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="group w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer hover:bg-gray-50 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-[#1A1A2E]">🧵 Fabric plan</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            {totals.map((t, i) => <span key={t.key} className="text-[13px] text-gray-600 tabular-nums">{i ? `· ${t.text}` : t.text}</span>)}
          </span>
        </span>
        <svg width="14" height="14" viewBox="0 0 15 15" fill="none" aria-hidden="true" className={"shrink-0 text-gray-400 transition-transform duration-200 group-hover:text-gray-600 " + (open ? "rotate-90" : "group-hover:translate-x-0.5 motion-reduce:transform-none")}>
          <path d="M5.5 3.5 L10 7.5 L5.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="px-3 pb-3">
          <div className="text-[13px] text-gray-500 leading-relaxed mb-2 px-1">Liza, velvet curtains and wall masking for this event - tap one for its colours and zones.</div>
          <FabricBlock groups={groups} onZoom={onZoom} fnDates={fnDates} />
        </div>
      )}
    </div>
  );
}
