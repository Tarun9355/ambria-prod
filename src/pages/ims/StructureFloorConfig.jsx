import { useState } from "react";
import { structureFloorItemsOf } from "../../lib/ims/structureFloor.js";

// Platform Config → Acrylic & Flex floor (owner ask 2026-12-04, lib/ims/structureFloor.js): which Structure
// inventory item an Acrylic floor (counted in 8×4 sheets) and a Flex floor (counted in sqft) take. Once
// picked, every such floor reserves that item and lists it under Structure in Dept Ops. Pricing is not
// changed by this screen - the floor still bills its carpet material's ₹/sqft.
const KINDS = [
  { k: "acrylic", label: "Acrylic", unit: "8×4 ft sheets (pieces)", hint: "Floor area converted to whole 8×4 sheets." },
  { k: "flex", label: "Flex", unit: "sqft", hint: "Floor area in sqft." },
];

export default function StructureFloorConfig({ trussInv, setTrussInv, inventory = [], canEdit = true }) {
  const [pickerKind, setPickerKind] = useState(null);
  const [search, setSearch] = useState("");
  const picked = structureFloorItemsOf(trussInv);

  const setKind = (k, invId) => {
    if (!canEdit) return;
    // the item switched away from is remembered (prevInvIds), so its release on each deal is logged as floor bookkeeping
    setTrussInv((ti) => {
      const cur = ti.structureFloorItems?.[k] || {};
      const prev = [...new Set([...(Array.isArray(cur.prevInvIds) ? cur.prevInvIds : []), ...(cur.invId && cur.invId !== invId ? [cur.invId] : [])])].filter((x) => x !== invId);
      return { ...ti, structureFloorItems: { ...(ti.structureFloorItems || {}), [k]: { invId, prevInvIds: prev } } };
    });
  };
  const itemOf = (invId) => (invId ? (inventory || []).find((it) => String(it.id) === String(invId)) : null);
  // Structure items only (owner: "structure ki inventory se lega, carpet se ni")
  const isCandidate = (it) => String(it.cat ?? it.category ?? "").trim().toLowerCase() === "structure";
  const q = search.trim().toLowerCase();
  const results = (inventory || [])
    .filter(isCandidate)
    .filter((it) => !q || String(it.name || "").toLowerCase().includes(q))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))
    .slice(0, 120);
  const photoOf = (it) => (it && ((Array.isArray(it.photoUrls) && it.photoUrls[0]) || it.img)) || "";
  const kindMeta = KINDS.find((x) => x.k === pickerKind);

  return (
    <div className="bg-white border border-indigo-100 rounded-2xl p-5">
      <div className="flex items-start gap-3 mb-4">
        <span className="text-2xl">🧱</span>
        <div>
          <p className="font-bold text-indigo-800">Acrylic &amp; Flex floor (Structure stock)</p>
          <p className="text-xs text-gray-500 mt-0.5">
            A platform whose floor is Acrylic or Flex is a Structure item, not carpet. Pick the Structure inventory item each one
            takes: Acrylic is counted in whole 8×4 sheets, Flex in sqft. Once picked, the floor reserves it and shows under
            Structure in Dept Ops. The price doesn't change — the floor still bills its ₹/sqft rate.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {KINDS.map(({ k, label, unit, hint }) => {
          const invId = picked[k];
          const item = itemOf(invId);
          const photo = photoOf(item);
          return (
            <div key={k} className="flex items-center gap-3 border border-indigo-50 rounded-xl p-3">
              <div className="w-20 shrink-0">
                <div className="text-sm font-bold text-indigo-700">{label}</div>
                <div className="text-[11px] text-gray-400 leading-tight">{unit}</div>
              </div>
              <div className="shrink-0">
                {photo ? <img src={photo} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <div className="w-10 h-10 rounded-lg bg-gray-100 border flex items-center justify-center text-gray-300 text-xs">—</div>}
              </div>
              <div className="flex-1 min-w-0">
                {item ? (
                  <>
                    <p className="text-sm font-semibold text-gray-800 truncate">{item.name}</p>
                    <p className="text-xs text-gray-400">{hint}</p>
                  </>
                ) : invId ? (
                  <p className="text-xs text-red-500 italic">Picked item is no longer in inventory — pick another, or clear it</p>
                ) : (
                  <p className="text-xs text-gray-400 italic">Not picked — the floor shows under Structure by name, nothing is reserved</p>
                )}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => { setPickerKind(k); setSearch(""); }} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">
                    {item ? "Change" : "Pick item"}
                  </button>
                  {invId && <button type="button" onClick={() => setKind(k, null)} aria-label={`Clear the ${label} item`} title="Clear" className="text-xs text-red-400 hover:text-red-600 w-7 h-7 rounded-md hover:bg-red-50 flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">✕</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pickerKind && (
        <div onClick={() => setPickerKind(null)} className="fixed inset-0 z-[9200] bg-black/60 flex items-center justify-center p-5">
          <div role="dialog" aria-modal="true" aria-labelledby="sfc-picker-title" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key === "Escape") setPickerKind(null); }} className="bg-white rounded-2xl w-[min(640px,100%)] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div>
                <p id="sfc-picker-title" className="font-bold text-gray-800">🧱 Pick the {kindMeta?.label} floor item</p>
                <p className="text-xs text-gray-500 mt-0.5">Structure items only. Search by name.</p>
              </div>
              <button onClick={() => setPickerKind(null)} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-xl leading-none w-8 h-8 rounded-md flex items-center justify-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">✕</button>
            </div>
            <div className="p-4 border-b">
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search inventory" placeholder="Search inventory by name…" className="w-full border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400" />
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 auto-rows-max">
                {(inventory || []).length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">Inventory not loaded.</div>
                 : results.length === 0 && !q ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No Structure items yet — add one in Inventory first.</div>
                 : results.length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No Structure items match "{search}".</div>
                 : results.map((it) => {
                    const p = photoOf(it);
                    return (
                      <button type="button" key={it.id} onClick={() => { setKind(pickerKind, it.id); setPickerKind(null); setSearch(""); }} className="text-left border rounded-xl p-2 hover:border-indigo-400 hover:bg-indigo-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-1">
                        {p ? <img src={p} alt="" className="w-full h-20 object-cover rounded-lg border mb-1.5" /> : <div className="w-full h-20 rounded-lg bg-gray-100 border mb-1.5" />}
                        <p className="text-xs font-semibold text-gray-700 truncate">{it.name}</p>
                        <p className="text-[11px] text-gray-500 tabular-nums">stock {Number(it.qty) || 0}</p>
                      </button>
                    );
                  })}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
