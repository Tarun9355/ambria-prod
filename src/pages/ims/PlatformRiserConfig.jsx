import { useState } from "react";
import { RISER_HEIGHTS, DEFAULT_RISER_ORIENTATION, riserKey, platformRisersOf, riserFor } from "../../lib/ims/platformRisers.js";

// Platform Config → 🪜 Risers: map each 1–3ft riser height to the real inventory item (Chhota
// box / Stand) that physically raises a platform to that height, and which side it stands on
// (short side vs long end — same item, two heights). Owner ask 2026-12-03: these items stay ₹0
// to the client (the Platform ₹/sqft rate already covers them) but ARE real, reserved,
// stock-checked inventory once mapped here. A height left unmapped keeps the old count-only
// placeholder line, so this screen is the only thing that changes anything for an event.
export default function PlatformRiserConfig({ trussInv, setTrussInv, inventory = [], canEdit = true }) {
  const [pickerHeight, setPickerHeight] = useState(null); // which height's item-picker modal is open
  const [search, setSearch] = useState("");

  const riserCfg = platformRisersOf(trussInv);
  const setHeight = (hKey, patch) => {
    if (!canEdit) return;
    setTrussInv((ti) => ({
      ...ti,
      platformRisers: {
        ...(ti.platformRisers || {}),
        byHeight: { ...(ti.platformRisers?.byHeight || {}), [hKey]: { ...(ti.platformRisers?.byHeight?.[hKey] || {}), ...patch } },
      },
    }));
  };

  const itemOf = (invId) => (invId ? (inventory || []).find((it) => String(it.id) === String(invId)) : null);

  // Picker is scoped to Tenting → Platform only (owner ask 2026-12-03) — these risers are
  // physically platform hardware (Chhota box/Stand), never an item from another category. An
  // already-mapped item still displays via itemOf above even if it's since moved out of this
  // category, so a recategorize elsewhere can't make an existing mapping silently disappear here.
  const isRiserCandidate = (it) => String(it.cat ?? it.category ?? "").trim().toLowerCase() === "tenting" && String(it.subCat ?? it.subcategory ?? "").trim().toLowerCase() === "platform";

  const q = search.trim().toLowerCase();
  const results = (inventory || [])
    .filter(isRiserCandidate)
    .filter((it) => !q || String(it.name || "").toLowerCase().includes(q))
    .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")))
    .slice(0, 120);

  const pick = (it) => {
    setHeight(riserKey(pickerHeight), { invId: it ? it.id : null });
    setPickerHeight(null);
    setSearch("");
  };

  return (
    <div className="bg-white border border-indigo-100 rounded-2xl p-5">
      <div className="flex items-start gap-3 mb-4">
        <span className="text-2xl">🪜</span>
        <div>
          <p className="font-bold text-indigo-800">Risers (raised-platform support)</p>
          <p className="text-xs text-gray-500 mt-0.5">
            Map each exact height (1–3 ft, the Build screen's own "Exact ht" dropdown) to the real inventory item used to raise
            a platform to it — e.g. the Chhota box for 1 ft, the Stand for 2 ft. Stays ₹0 to the client (the Platform
            ₹/sqft rate already covers it) but reserves and stock-checks like any other item. A height left unmapped keeps
            showing the old count-only line, so nothing on a live event changes until you map it here.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {RISER_HEIGHTS.map((h) => {
          const hKey = riserKey(h);
          const row = riserCfg.byHeight[hKey];
          const item = itemOf(row.invId);
          const resolved = riserFor(h, riserCfg, inventory);
          const borrowedFrom = resolved?.fallbackFrom ? `${resolved.fallbackFrom} ft` : null;
          const photo = (item && ((Array.isArray(item.photoUrls) && item.photoUrls[0]) || item.img)) || "";
          return (
            <div key={hKey} className="flex items-center gap-3 border border-indigo-50 rounded-xl p-3">
              <div className="w-14 text-center shrink-0">
                <div className="text-lg font-bold text-indigo-700">{h} ft</div>
              </div>
              <div className="shrink-0">
                {photo ? <img src={photo} alt="" className="w-10 h-10 rounded-lg object-cover border" /> : <div className="w-10 h-10 rounded-lg bg-gray-100 border flex items-center justify-center text-gray-300 text-xs">—</div>}
              </div>
              <div className="flex-1 min-w-0">
                {item ? (
                  <>
                    <p className="text-sm font-semibold text-gray-800 truncate">{item.name}</p>
                    <p className="text-xs text-gray-400">mapped directly</p>
                  </>
                ) : row.invId ? (
                  <p className="text-xs text-red-500 italic">Mapped item no longer in inventory — pick another, or clear it</p>
                ) : borrowedFrom ? (
                  <>
                    <p className="text-sm font-semibold text-gray-700 truncate">{itemOf(resolved.invId)?.name || "—"}</p>
                    <p className="text-xs text-amber-600">borrowed from {borrowedFrom} (no item of its own set)</p>
                  </>
                ) : (
                  <p className="text-xs text-gray-400 italic">Not mapped — falls back to the old count-only line</p>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {["short", "long"].map((o) => (
                  <button
                    key={o}
                    type="button"
                    disabled={!canEdit}
                    onClick={() => setHeight(hKey, { orientation: o })}
                    aria-pressed={row.orientation === o}
                    title={o === "short" ? "Stands on its short side" : "Stands up on its long end"}
                    className={"px-2.5 py-1 rounded-full text-xs border transition-colors " + (row.orientation === o ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-500 border-gray-300 hover:border-indigo-400")}
                  >
                    {o === "short" ? "short side" : "long end"}
                  </button>
                ))}
              </div>
              {canEdit && (
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => { setPickerHeight(h); setSearch(""); }} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium">
                    {item ? "Change" : "Pick item"}
                  </button>
                  {row.invId && <button type="button" onClick={() => setHeight(hKey, { invId: null })} className="text-xs text-red-400 hover:text-red-600">✕</button>}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {pickerHeight != null && (
        <div onClick={() => setPickerHeight(null)} className="fixed inset-0 z-[9200] bg-black/60 flex items-center justify-center p-5">
          <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl w-[min(640px,100%)] max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b flex items-center justify-between">
              <div>
                <p className="font-bold text-gray-800">🪜 Pick the riser item for {pickerHeight} ft</p>
                <p className="text-xs text-gray-500 mt-0.5">Tenting → Platform items only. Search by name.</p>
              </div>
              <button onClick={() => setPickerHeight(null)} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-xl leading-none">✕</button>
            </div>
            <div className="p-4 border-b">
              <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} aria-label="Search inventory" placeholder="Search inventory by name…" className="w-full border rounded-lg px-3 py-2 text-sm" />
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-4">
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 auto-rows-max">
                {(inventory || []).length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">Inventory not loaded.</div>
                 : results.length === 0 && !q ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No items filed under Tenting → Platform yet — add one in Inventory first.</div>
                 : results.length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No Tenting → Platform items match "{search}".</div>
                 : results.map((it) => {
                    const photo = (Array.isArray(it.photoUrls) && it.photoUrls[0]) || it.img || "";
                    return (
                      <button type="button" key={it.id} onClick={() => pick(it)} className="text-left border rounded-xl p-2 hover:border-indigo-400 hover:bg-indigo-50 transition-colors">
                        {photo ? <img src={photo} alt="" className="w-full h-20 object-cover rounded-lg border mb-1.5" /> : <div className="w-full h-20 rounded-lg bg-gray-100 border mb-1.5" />}
                        <p className="text-xs font-semibold text-gray-700 truncate">{it.name}</p>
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
