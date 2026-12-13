// Deal Check's own fabric demand plan: per truss row, which colour/tier its Liza/Masking/Curtain
// allocation goes to, aggregated by colour into { liza, masking, curtain, rows }. Moved out of
// DealCheckOverlay.jsx's buildDeptSnapshot (2026-11-28, owner ask: the Buying tab's own live fabric-
// shortfall preview needs this SAME aggregation, not a second slightly-different one that could drift)
// — this is still exactly what gets pushed to event_orders.fabricPlan for IMS's fabricGroups/fabricNeed
// to read, byte-for-byte; only where the computation lives changed.
import { calcZoneFabric, resolveFabricAllocation, fabricAnchorsForRow, anchorsForPaletteByMaterial, repeatCatFor, looseFabricRows, fabricKindRepeatOn } from "./pricing";
import { isTrussFoc } from "./foc.js";
import { withKitFabricFns, kitDefaultColour } from "./kitFabric.js";

// fns: dcCostRollup.fns (every function's zoneConfig/enabledEls/elSelectedPhoto/fnPalette); trussInv:
// the IMS Fabric Stock blob (Liza/Masking/Curtain per-colour stock + rates); libItems: the Library
// cache (read only for a photo's own saved drapeDensity); paletteCatalogue: imsPaletteCatalogue (named
// palette presets a Fabric Palette chip can point at by name instead of a literal colour list).
// No trussInv (not loaded yet) or any error partway through → the same empty { liza, masking, curtain }
// (no `rows` key) the inline version always fell back to.
// inventory (optional): the live inventory - a kit element's Fabric Stock cloth (lib/studio/kitFabric.js) is worked out from it here.
export function buildDealFabricPlan({ fns: fnsIn, trussInv, libItems, paletteCatalogue, inventory }) {
  let fabricPlan = { liza: [], masking: [], curtain: [] };
  try {
    // inside the try: a malformed palette catalogue must fall back like any other broken shape (testing agent 2026-12-05)
    const fns = withKitFabricFns(fnsIn, inventory, "zoneConfig", "zoneElements", (fn) => kitDefaultColour(fn?.fnPalette || "", paletteCatalogue, trussInv?.lizaStock));
    if (trussInv) {
      const agg = { liza: {}, masking: {}, curtain: {} };
      const byRow = []; // per truss row: which colour its fabric went to ({ fi, zk, ri, kind, colour, qty, tier }) - IMS Fabric block shows it per zone
      (fns || []).forEach((fn, fnI) => {
        const zc = fn.zoneConfig || {}, en = fn.enabledEls || {};
        const fnPaletteForAnchors = fn.fnPalette || "Custom";
        Object.keys(zc).forEach(zk => {
          // ♻️ Repeat zones reuse standing fabric — nothing new to stock/reorder for them.
          // Truss & Masking's own category flag — same one dcCostRollup's fabric ×0.75 above
          // reads — not the zone-wide toggle, so this Fabric-head projection can't disagree
          // with what the zone is actually billed for.
          // Each fabric kind by its own Repeat button now (fabricKindRepeatOn): masking taken off Repeat on a Repeat zone is new
          // fabric to supply (owner report 2026-12-03).
          if (!en[zk] || !zc[zk]) return;
          const chipRepeat = repeatCatFor(zc[zk], "truss");
          let density = "moderate";
          const photoUrl = (fn.elSelectedPhoto || {})[zk];
          if (photoUrl) { const li = (libItems || []).find(l => l.url === photoUrl); if (li?.dims?.drapeDensity) density = li.dims.drapeDensity; }
          // A zone can carry more than one truss row — each row's own allocation (or auto-fill).
          [zc[zk], ...(zc[zk].extraTrussRows || [])].forEach((row, ri) => {
            // FOC truss - its fabric is already up at the venue; only a platform's own masking (calcZoneFabric gives just that) is sent
            const trussFoc = isTrussFoc(row);
            const fab = calcZoneFabric(row, trussInv, row.drapeDensity || density);
            if (trussFoc && !(fab.platMaskPieces > 0)) return;
            // Owner ask (2026-10-15): the Fabric dept needs to know WHICH tier a requirement is
            // for, not just a colour+qty total — row.useNewFabric (the salesperson's own Build
            // toggle) says so directly, so every row/colour here is tagged old vs new instead of
            // being summed together blind to it.
            const tier = row.useNewFabric ? "new" : "old";
            const add = (key, totalQty, stockArr, qtyField, allocField) => {
              if (!totalQty || totalQty <= 0 || fabricKindRepeatOn(row, key, chipRepeat)) return;
              const existing = row[allocField];
              // key is "liza"/"masking"/"curtain" — the exact material-keys a Fabric Palette
              // colour can now be tagged with (StudioBuild.jsx), so each material only ever
              // auto-fills from colours actually meant for it, not every colour the
              // salesperson picked regardless of which fabric they meant it for.
              const allocs = resolveFabricAllocation(existing, Math.ceil(totalQty), fabricAnchorsForRow(row, key, anchorsForPaletteByMaterial(paletteCatalogue, fnPaletteForAnchors, key)), stockArr, qtyField);
              const bump = (c, qty) => { if (!agg[key][c]) agg[key][c] = { old: 0, new: 0 }; agg[key][c][tier] += qty; };
              // realQty: this colour's part of the REAL need (qty is rounded up to whole kg / pieces for the Fabric dept) - Old-first
              // billing (fabricOldFirst.js) uses up stock by it, so rounding never bills New the stock actually covers.
              const allocSum = allocs.reduce((s, a) => s + (Number(a.qty) || 0), 0);
              const realOf = (q) => (allocSum > 0 ? Math.round((q * totalQty / allocSum) * 1e6) / 1e6 : q);
              if (allocs.length) allocs.forEach(a => { bump(a.colour || "(unassigned)", Number(a.qty) || 0); byRow.push({ fi: fnI, zk, ri, kind: key, colour: a.colour || "(unassigned)", qty: Number(a.qty) || 0, realQty: realOf(Number(a.qty) || 0), tier }); });
              else { bump("(unassigned)", Math.ceil(totalQty)); byRow.push({ fi: fnI, zk, ri, kind: key, colour: "(unassigned)", qty: Math.ceil(totalQty), realQty: totalQty, tier }); }
            };
            add("masking", fab.maskingPieces, trussInv.maskingStock, "stockPieces", "maskingAllocation");
            if (trussFoc) return;
            add("liza", fab.lizaKg, trussInv.lizaStock, "stockKg", "lizaAllocation");
            add("curtain", fab.curtainPieces, trussInv.curtainStock, "stockPieces", "curtainAllocation");
            // Loose Liza/Masking/Curtain (Build's own "Loose fabric" rows, 2026-11-02) — the
            // salesperson already picked the colour by hand, so this bumps it straight into
            // the aggregate under THAT colour instead of going through add()'s auto-match
            // (resolveFabricAllocation), which exists only to GUESS a colour for the
            // formula-derived demand above.
            looseFabricRows(row).forEach((lf) => {
              const kind = lf?.kind, qty = Number(lf?.qty) || 0;
              if (!kind || qty <= 0 || !agg[kind] || fabricKindRepeatOn(row, kind, chipRepeat)) return;
              const colour = String(lf.colour || "").trim() || "(unassigned)";
              if (!agg[kind][colour]) agg[kind][colour] = { old: 0, new: 0 };
              agg[kind][colour][tier] += qty;
              // an older build's kit cloth kept in looseFabric (inKit): in the kit's rate, never billed - flagged so Old-first only uses stock by it
              byRow.push({ fi: fnI, zk, ri, kind, colour, qty, tier, ...(lf.inKit ? { inKit: true } : {}) });
            });
          });
          // A kit element's own cloth (lib/studio/kitFabric.js, zc.kitCloth worked out above): its own entry (ri "kit"), so
          // the zone's FOC or ♻ Repeat truss never hides it - the kit element itself is not FOC (those are left out) and
          // brings its cloth new. Old stock: it is in the kit's rate, no New-fabric tier was ever priced for it.
          (Array.isArray(zc[zk].kitCloth) ? zc[zk].kitCloth : []).forEach((lf) => {
            const kind = lf?.kind, qty = Number(lf?.qty) || 0;
            if (!kind || qty <= 0 || !agg[kind]) return;
            const colour = String(lf.colour || "").trim() || "(unassigned)";
            if (!agg[kind][colour]) agg[kind][colour] = { old: 0, new: 0 };
            agg[kind][colour].old += qty;
            byRow.push({ fi: fnI, zk, ri: "kit", kind, colour, qty, tier: "old", inKit: true });
          });
        });
      });
      const toRows = (o) => Object.entries(o).map(([colour, t]) => ({ colour, qty: Math.ceil((t.old || 0) + (t.new || 0)), qtyOld: Math.ceil(t.old || 0), qtyNew: Math.ceil(t.new || 0) })).filter(r => r.qty > 0);
      fabricPlan = { liza: toRows(agg.liza), masking: toRows(agg.masking), curtain: toRows(agg.curtain), rows: byRow };
    }
  } catch { /* best-effort - a broken palette/stock shape falls back to the empty plan, same as before this was extracted */ }
  return fabricPlan;
}
