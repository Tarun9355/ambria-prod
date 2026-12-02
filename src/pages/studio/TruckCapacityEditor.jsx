// IMS → Planning → 🚚 Truck. Split out of TransportEditor.jsx (owner ask, 2026-10-16) — Truck
// Capacity Rules and Buffer Trucks by Budget used to live at the bottom of the Transport & Power
// editor (Admin → Settings → Master Data), buried under venue pricing and genset rates. They're
// planning-time rules, not master-data config, so they get their own Planning sub-tab. Takes the
// SAME ctx shape TransportEditor.jsx already takes (both are mounted by ImsTransportPanel.jsx,
// which builds ctx once) — nothing about the data or save path changed, only where it's shown.
// Redesigned 2026-12-02 (owner ask) in the IMS look - Tailwind, same data, same writes (upsertSubCap / saveTR) as before.
import { useState } from "react";

// ₹ in lakh/crore, for the hint under a budget box ("₹3L", "₹1.5Cr")
const inr = (n) => {
  const v = Number(n) || 0;
  if (v >= 10000000) return `₹${+(v / 10000000).toFixed(2)}Cr`;
  if (v >= 100000) return `₹${+(v / 100000).toFixed(2)}L`;
  return `₹${v.toLocaleString("en-IN")}`;
};

export default function TruckCapacityEditor({ ctx }) {
  const [openCats, setOpenCats] = useState({}); // collapsible truck-capacity category groups
  const [find, setFind] = useState("");
  const [onlyUnset, setOnlyUnset] = useState(false);
  const {
    showMsg,
    truckCap, bufferTiers, saveTR, TC_UNITS,
    rcItems, rcCats, rateCardCategories, inventory,
  } = ctx;
  const ro = ctx.canEdit === false; // view-only: edit controls are disabled, search/filter/expand still work

  // Per-sub-category truck capacity, keyed by sub-category name (truckCap[].item === sub).
  const capForSub = (sub) => (truckCap || []).find((t) => String(t.item || "").toLowerCase().trim() === String(sub || "").toLowerCase().trim());
  // Best-guess default unit for a pseudo-sub that has no truckCap row yet — used both when a row is
  // actually created below AND by the render's own placeholder display before that row exists, so
  // the two can never disagree about what unit a fresh row starts as. "masking" dropped from the
  // sqft-matching keywords: it used to only ever mean the old wall-masking rate table, which never
  // creates a truckCap row at all (see subsByCat's comment) — now it exclusively means the pc-based
  // Fabric Allocation pseudo-sub, so sqft would be wrong.
  const guessUnit = (sub) => {
    const s = String(sub || "").toLowerCase().trim();
    if (s === "liza" || s === "real flowers" || s === "artificial flowers") return "kg";
    // Piece-counted, unlike the zone's own "Truss" row (a footprint sqft) — a truck-extra pillar/beam
    // (IMS Dept Ops' "Add an item not in this deal") has no footprint to convert into, so it needs its
    // own pc-based capacity (src/lib/studio/truckExtraLoads.js). Checked before the generic truss/
    // platform/… regex below, which would otherwise also match "truss" here and guess sqft.
    if (s === "truss pillar" || s === "truss beam") return "pc";
    if (/truss|platform|carpet|fabric|batta|ceiling/.test(s)) return "sqft";
    if (s === "print") return "sqft"; // print jobs are trucked by area (exact match: "PRINTED WALLS" are counted in pieces)
    return "pc";
  };
  const upsertSubCap = (sub, field, val) => {
    const existing = capForSub(sub);
    const conv = (f, v) => (f === "perTruck" ? Number(v) || 0 : v);
    let next;
    if (existing) next = (truckCap || []).map((t) => (t === existing ? { ...t, [field]: conv(field, val) } : t));
    else next = [...(truckCap || []), { id: "TC" + Date.now().toString(36).slice(-5).toUpperCase(), item: sub, perTruck: field === "perTruck" ? Number(val) || 0 : 0, unit: field === "unit" ? val : guessUnit(sub) }];
    saveTR(null, next);
  };
  // Distinct sub-categories grouped by top-level category — sourced from `rateCardCategories`
  // (Admin → Settings → 📂 Sub-Categories, the actual master list the rest of the app reads: live
  // inventory sub-categories + manually-added ones), NOT the legacy Rate Card items list. The old
  // grouping walked `rcItems` only, so a sub-category with real inventory behind it but no
  // matching legacy Rate-Card ITEM of the same name (Console Table, Pedestals, anything added
  // straight to Inventory and never given a Rate Card row) never appeared on this screen at all —
  // there was nothing missing from truckCap itself, it just had no row to show a capacity input on.
  // groupLabelFor mirrors the Sub-Categories tab's own grouping exactly (explicit admin override →
  // live-inventory-derived category → legacy Rate-Card-item-derived category → "Other") so a
  // sub-category lands in the same bucket here as it does there.
  const CAT_ALIAS_GROUPS = [
    { test: (low) => /^(flowers?|florals?)$/.test(low), fallback: "Florals" },
    { test: (low, raw) => /^(cloths?|fabrics?|kapda|kapra)$/.test(low) || /कपड़ा|कपडा/.test(raw), fallback: "Fabric" },
  ];
  const normInvCat = (value) => {
    const raw = String(value ?? "").trim();
    if (!raw) return "";
    const low = raw.toLowerCase();
    for (const g of CAT_ALIAS_GROUPS) { if (g.test(low, raw)) return g.fallback; }
    return raw;
  };
  const invSubToCat = {};
  (inventory || []).forEach((it) => {
    const rawSub = it.subCat ?? it.subcategory;
    if (!rawSub) return;
    const subKey = String(rawSub).trim().toLowerCase();
    if (!subKey || invSubToCat[subKey]) return;
    const rawCat = it.cat ?? it.category;
    invSubToCat[subKey] = rawCat ? normInvCat(rawCat) : "Other";
  });
  const subToCatLabel = {};
  (rcItems || []).forEach((it) => {
    const catLabel = (rcCats || []).find((c) => c.id === it.cat)?.l || it.cat;
    if (!catLabel) return;
    const subKey = String(it.sub || "").trim().toLowerCase();
    const aliasKey = String(it.imsAlias || "").trim().toLowerCase();
    if (subKey) subToCatLabel[subKey] = catLabel;
    if (aliasKey) subToCatLabel[aliasKey] = catLabel;
  });
  const groupLabelFor = (r) => r.category_label || invSubToCat[r.id] || subToCatLabel[r.id] || "Other";
  const CAT_ICON = { Florals: "🌸", Furniture: "🛋️", Structural: "🏛️", Structure: "🏛️", Lighting: "💡", Fabric: "🧵", Tenting: "⛺", Props: "🎪", Stage: "🎭", Consumable: "📦", "Arches & Props": "🚪", "Wall Masking": "🧱" };
  const subsByCat = (() => {
    const groups = {};
    // Kept to source "inventory" or "manual" only — the two values IMS.jsx ever actually writes.
    // "rate_card_only" is never a real stored value (only a display fallback), so excluding THAT
    // literal string excluded nothing — these rows' source is null/undefined from an old
    // migration, not that string. Nothing physical to load means nothing that needs a
    // truck-capacity setting; same stale-name noise fixed in Manpower's quick-add lists.
    (rateCardCategories || []).filter((r) => r.source === "inventory" || r.source === "manual").forEach((r) => {
      const label = groupLabelFor(r);
      (groups[label] = groups[label] || []).push(r.label || r.id);
    });
    // Structural pseudo-subs the calc uses from the zone config (truss/platform/carpet by sqft) —
    // not real inventory items, so they have no rate_card_categories row of their own.
    const have = new Set(Object.values(groups).flat().map((s) => String(s).toLowerCase().trim()));
    const structLabel = "Structural (by sqft)";
    ["Truss", "Platform", "Carpet", "Print"].forEach((s) => { if (!have.has(s.toLowerCase())) (groups[structLabel] = groups[structLabel] || []).push(s); });
    // Truss Pillar / Truss Beam (pc, not sqft — see guessUnit's comment): a truck-extra-only
    // pseudo-sub, no rate_card_categories row of its own, same reasoning as Truss/Platform/Carpet
    // above. A separate group label so its own "by pc" unit isn't implied to be sqft like its siblings.
    const structPcLabel = "Structural extras (by pc)";
    ["Truss Pillar", "Truss Beam"].forEach((s) => { if (!have.has(s.toLowerCase())) (groups[structPcLabel] = groups[structPcLabel] || []).push(s); });
    // Fabric Allocation (masking/liza/curtains, §23 Phase 2.9f) and floral material (real mandi +
    // artificial) — same reasoning as Truss/Platform/Carpet above: both are computed from zone/
    // recipe config, not real inventory sub-categories, so without a pseudo-sub here they'd have no
    // row on this screen and no way to ever be given a real perTruck capacity. No name collision
    // with the OLDER "Masking" wall-material system — that one prices off imsMaskingRates, a flat
    // settings table, and was never a rate-card sub-category to begin with.
    const fabricLabel = "Fabric Allocation (by pc/kg)";
    ["Masking", "Liza", "Curtains"].forEach((s) => { if (!have.has(s.toLowerCase())) (groups[fabricLabel] = groups[fabricLabel] || []).push(s); });
    const floralMatLabel = "Floral Material (by kg/bunch)";
    ["Real Flowers", "Artificial Flowers"].forEach((s) => { if (!have.has(s.toLowerCase())) (groups[floralMatLabel] = groups[floralMatLabel] || []).push(s); });
    const labels = Object.keys(groups).filter((l) => l !== "Other" && l !== structLabel && l !== structPcLabel && l !== fabricLabel && l !== floralMatLabel).sort();
    const out = labels.map((l) => ({ cat: { id: l, l, icon: CAT_ICON[l] || "📦" }, subs: groups[l] }));
    if (groups[structLabel]?.length) out.push({ cat: { id: structLabel, l: structLabel, icon: "🏗️" }, subs: groups[structLabel] });
    if (groups[structPcLabel]?.length) out.push({ cat: { id: structPcLabel, l: structPcLabel, icon: "🏗️" }, subs: groups[structPcLabel] });
    if (groups[fabricLabel]?.length) out.push({ cat: { id: fabricLabel, l: fabricLabel, icon: "🧵" }, subs: groups[fabricLabel] });
    if (groups[floralMatLabel]?.length) out.push({ cat: { id: floralMatLabel, l: floralMatLabel, icon: "🌸" }, subs: groups[floralMatLabel] });
    if (groups.Other?.length) out.push({ cat: { id: "Other", l: "Other", icon: "📁" }, subs: groups.Other });
    return out;
  })();

  // Buffer tiers
  const updBT = (id, f, v) => saveTR(null, null, undefined, bufferTiers.map((x) => (x.id === id ? { ...x, [f]: f === "label" ? v : Number(v) || 0 } : x)));
  const addBT = () => { const last = bufferTiers[bufferTiers.length - 1]; saveTR(null, null, undefined, [...bufferTiers, { id: "BT" + Date.now().toString(36).slice(-5).toUpperCase(), label: "New tier", minBudget: last ? last.maxBudget : 0, maxBudget: (last ? last.maxBudget : 0) + 500000, bufferTrucks: 1 }]); };
  const delBT = (id) => { if (bufferTiers.length <= 1) { showMsg && showMsg("Need at least 1 tier", "red"); return; } saveTR(null, null, undefined, bufferTiers.filter((x) => x.id !== id)); };

  // ── view helpers (display only) ──
  const isSet = (s) => { const tc = capForSub(s); return !!tc && (Number(tc.perTruck) || 0) > 0; };
  const totalSubs = subsByCat.reduce((n, g) => n + g.subs.length, 0);
  const totalSet = subsByCat.reduce((n, g) => n + g.subs.filter(isSet).length, 0);
  const needle = find.trim().toLowerCase();
  const filtering = !!needle || onlyUnset;
  const shownGroups = subsByCat
    .map((g) => ({ ...g, setCount: g.subs.filter(isSet).length, shown: g.subs.filter((s) => (!needle || String(s).toLowerCase().includes(needle)) && (!onlyUnset || !isSet(s))) }))
    .filter((g) => !filtering || g.shown.length);
  const allOpen = shownGroups.length > 0 && shownGroups.every((g) => openCats[g.cat.id]);
  const setAll = (open) => setOpenCats(Object.fromEntries(subsByCat.map((g) => [g.cat.id, open])));
  const units = TC_UNITS || [{ id: "pc", l: "pc" }, { id: "sqft", l: "sqft" }];
  const field = "h-8 rounded-lg border border-gray-300 bg-white text-sm text-gray-900 tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-500 disabled:bg-gray-50 disabled:text-gray-500";

  return (
    <div className="max-w-4xl space-y-5">
      <header>
        <h2 className="text-xl font-bold text-gray-900">🚚 Truck Capacity &amp; Buffer</h2>
        <p className="mt-1 text-sm text-gray-500">How many of each sub-category fit per truck, plus extra buffer trucks auto-added by project budget.</p>
      </header>

      {/* ── Truck capacities ── */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm" aria-labelledby="tc-rules">
        <div className="p-4 sm:p-5 border-b border-gray-100 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 id="tc-rules" className="text-base font-semibold text-gray-900">Truck Capacity Rules</h3>
            <span className={"text-xs font-semibold tabular-nums " + (totalSet === totalSubs ? "text-emerald-700" : "text-gray-500")}>{totalSet} of {totalSubs} sub-categories set</span>
          </div>
          <p className="text-xs text-gray-500 leading-relaxed">
            How many of each <b className="font-semibold text-gray-700">sub-category</b> fit in one truck. Trucks = ⌈Σ(qty ÷ capacity)⌉ + buffer.
            {" "}<b className="font-semibold text-amber-700">0 = skip</b> (not counted). No separate flower truck — florals count via their sub-category.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input type="search" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a sub-category…" aria-label="Find a sub-category"
              className={field + " w-full sm:w-64 px-3"} />
            <button type="button" onClick={() => setOnlyUnset((v) => !v)} aria-pressed={onlyUnset}
              className={"h-8 px-3 rounded-full text-xs font-semibold ring-1 transition-colors " + (onlyUnset ? "bg-amber-50 text-amber-800 ring-amber-300" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50")}>
              Only not set
            </button>
            {!filtering && (
              <button type="button" onClick={() => setAll(!allOpen)} className="h-8 px-2 text-xs font-semibold text-blue-700 hover:text-blue-900 sm:ml-auto">
                {allOpen ? "Collapse all" : "Expand all"}
              </button>
            )}
          </div>
        </div>

        {shownGroups.length === 0 ? (
          <p className="px-5 py-8 text-center text-sm text-gray-500">{onlyUnset && !needle ? "Every sub-category has a capacity set." : "No sub-category matches."}</p>
        ) : (
          <ul className="divide-y divide-gray-100">
            {shownGroups.map(({ cat, subs, setCount, shown }) => {
              // while searching / filtering, every matching group is open so the match is visible at once
              const open = filtering || !!openCats[cat.id];
              const complete = setCount === subs.length;
              const panelId = "tc-cat-" + String(cat.id).replace(/[^a-z0-9]+/gi, "-");
              return (
                <li key={cat.id}>
                  <button type="button" onClick={() => setOpenCats((p) => ({ ...p, [cat.id]: !p[cat.id] }))} disabled={filtering}
                    aria-expanded={open} aria-controls={panelId}
                    className="w-full flex items-center gap-3 px-4 sm:px-5 py-3 text-left hover:bg-gray-50 focus-visible:outline-none focus-visible:bg-gray-50 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/40 disabled:cursor-default disabled:hover:bg-transparent">
                    <svg aria-hidden="true" viewBox="0 0 20 20" className={"w-4 h-4 shrink-0 text-gray-400 transition-transform duration-150 " + (open ? "rotate-90" : "")}><path fill="currentColor" d="M7.2 4.6a.75.75 0 0 1 1.06 0l4.87 4.87a.75.75 0 0 1 0 1.06l-4.87 4.87a.75.75 0 1 1-1.06-1.06L11.54 10 7.2 5.66a.75.75 0 0 1 0-1.06Z" /></svg>
                    <span aria-hidden="true" className="text-base leading-none">{cat.icon}</span>
                    <span className="flex-1 min-w-0 text-sm font-semibold text-gray-900 truncate">{cat.l}</span>
                    <span className={"shrink-0 text-xs font-semibold tabular-nums px-2 py-0.5 rounded-full " + (complete ? "bg-emerald-50 text-emerald-700" : setCount ? "bg-amber-50 text-amber-800" : "bg-gray-100 text-gray-600")}>
                      {setCount}/{subs.length} set
                    </span>
                  </button>
                  {open && (
                    <div id={panelId} className="px-4 sm:px-5 pb-4 pt-1 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-5 gap-y-2">
                      {shown.map((sub) => {
                        const tc = capForSub(sub); const pt = tc ? tc.perTruck : 0; const un = tc ? (tc.unit || "pc") : guessUnit(sub);
                        const zero = (Number(pt) || 0) === 0;
                        const inputId = `tc-${panelId}-${String(sub).replace(/[^a-z0-9]+/gi, "-")}`;
                        return (
                          <div key={sub} className="flex items-center gap-2 min-w-0">
                            <label htmlFor={inputId} className="flex-1 min-w-0 text-sm text-gray-700 truncate" title={sub}>{sub}</label>
                            <input id={inputId} type="number" min="0" inputMode="numeric" value={pt || ""} placeholder="0" onChange={(e) => upsertSubCap(sub, "perTruck", e.target.value)} disabled={ro}
                              aria-describedby={zero ? `${inputId}-skip` : undefined}
                              className={field + " w-20 px-2 text-right font-semibold " + (zero ? "border-amber-300 bg-amber-50/60 placeholder:text-amber-500" : "")} />
                            {zero && <span id={`${inputId}-skip`} className="sr-only">Not set — skipped in the truck count</span>}
                            <select value={un} onChange={(e) => upsertSubCap(sub, "unit", e.target.value)} disabled={ro} aria-label={`Unit for ${sub}`}
                              className={field + " w-16 px-1.5 text-xs font-medium text-gray-600"}>
                              {units.map((u) => <option key={u.id} value={u.id}>{u.l}</option>)}
                            </select>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* The Florals Truck Rule editor was removed from this screen. The rule itself is untouched —
          transport still derives floral trucks from `floralPerTruck` in the RC_SK_TR blob; it simply
          is not editable here any more. Restoring the control means putting this card back, not
          re-adding the setting. */}

      {/* ── Buffer tiers ── */}
      <section className="bg-white rounded-2xl border border-gray-200 shadow-sm" aria-labelledby="tc-buffer">
        <div className="p-4 sm:p-5 border-b border-gray-100 flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 id="tc-buffer" className="text-base font-semibold text-gray-900">🛡️ Buffer Trucks by Budget</h3>
            <p className="mt-1 text-xs text-gray-500">Extra trucks auto-added based on project budget — covers last-minute requirements.</p>
          </div>
          <button type="button" onClick={addBT} disabled={ro} className="shrink-0 h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 disabled:opacity-50">
            + Add tier
          </button>
        </div>
        <div className="hidden sm:grid grid-cols-[minmax(0,1fr)_auto_auto_2rem] gap-4 px-5 pt-3 text-[11px] font-semibold uppercase tracking-wide text-gray-500">
          <span>Tier</span><span>Project budget</span><span className="w-36 text-right">Buffer</span><span />
        </div>
        <ul className="divide-y divide-gray-100">
          {bufferTiers.map((bt) => (
            <li key={bt.id} className="px-4 sm:px-5 py-3 grid grid-cols-[minmax(0,1fr)_2rem] sm:grid-cols-[minmax(0,1fr)_auto_auto_2rem] items-center gap-x-4 gap-y-2">
              <input value={bt.label} onChange={(e) => updBT(bt.id, "label", e.target.value)} disabled={ro} aria-label="Tier name"
                className={field + " w-full px-3 font-semibold"} />
              <button type="button" onClick={() => delBT(bt.id)} disabled={ro} aria-label={`Remove tier ${bt.label}`} title="Remove tier"
                className="sm:order-last w-8 h-8 rounded-lg inline-flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-300 disabled:opacity-40">
                <svg aria-hidden="true" viewBox="0 0 20 20" className="w-4 h-4"><path fill="currentColor" d="M6.28 5.22a.75.75 0 0 0-1.06 1.06L8.94 10l-3.72 3.72a.75.75 0 1 0 1.06 1.06L10 11.06l3.72 3.72a.75.75 0 1 0 1.06-1.06L11.06 10l3.72-3.72a.75.75 0 0 0-1.06-1.06L10 8.94 6.28 5.22Z" /></svg>
              </button>
              <div className="col-span-2 sm:col-span-1 flex items-start gap-2">
                {[["minBudget", "From"], ["maxBudget", "To"]].map(([f, lbl], i) => (
                  <div key={f} className="flex items-start gap-2">
                    {i === 1 && <span aria-hidden="true" className="h-8 inline-flex items-center text-gray-400">→</span>}
                    <div>
                      <div className="relative">
                        <span aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-gray-400">₹</span>
                        <input type="number" min="0" inputMode="numeric" value={bt[f]} onChange={(e) => updBT(bt.id, f, e.target.value)} disabled={ro} aria-label={`${bt.label} budget ${lbl.toLowerCase()} (₹)`}
                          className={field + " w-28 pl-6 pr-2 text-right"} />
                      </div>
                      <div className="mt-0.5 text-[11px] text-gray-400 text-right tabular-nums">{inr(bt[f])}</div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="col-span-2 sm:col-span-1 flex items-center sm:justify-end gap-2 sm:w-36">
                <span className="sm:hidden text-xs text-gray-500">Buffer</span>
                <input type="number" min="0" inputMode="numeric" value={bt.bufferTrucks} onChange={(e) => updBT(bt.id, "bufferTrucks", e.target.value)} disabled={ro} aria-label={`${bt.label} buffer trucks`}
                  className={field + " w-14 px-2 text-center text-base font-bold " + (bt.bufferTrucks > 0 ? "text-blue-700" : "text-amber-700 border-amber-300 bg-amber-50/60")} />
                <span className="text-xs text-gray-500">truck{bt.bufferTrucks !== 1 ? "s" : ""}</span>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
