// ═══ Event-level plans shared by Dept Ops and the department production book ═══
// Ported verbatim out of DepartmentOpsTab.jsx's own component scope (it called these on first use,
// since `sel` — the open event — used to be declared further down that same component; here `sel`
// is just a constructor argument, so the "read on first use" comments below are historical but the
// lazy-cache behavior itself is kept, since re-deriving a truss/carpet/element plan is not free).
import { ZONE_META, trussBaseArea } from "../studio/taxonomy";
import { calcZoneTrussPreview, calcZoneFabric, repeatCatFor, scaleTrussPreview, looseFabricRows, platformLizaKg } from "../studio/pricing";
import { carpetFloorsOf, planCarpets } from "./carpetPlan";
import { isTrussFoc } from "../studio/foc.js";
import { repeatBackedOfEvent } from "../repeatGuard.js";
import { planElements } from "./elementPlan";
import { withKitFabricEvent } from "../studio/kitFabric.js";

export function makeEventPlans({ sel: selIn, inventory, blocks, eventOrders, settings, trussInv }) {
  // a kit element's Fabric Stock cloth, worked out from its elements + the live inventory (lib/studio/kitFabric.js)
  const sel = withKitFabricEvent(selIn, inventory, trussInv?.lizaStock);
  // which functions' ♻ Repeat has a setup standing at the venue (lib/repeatGuard) - an unbacked one takes new fabric
  const repeatBacked = eventOrders ? repeatBackedOfEvent(sel, eventOrders) : { has: () => true };
  // ── TRUSS PLAN ── (the Truss tab of Deal Check, for the people who build it)
  // Every truss row of every function on the event: Customer demand vs Physical footprint, the
  // pillars / beams / batta it takes and its fabric (Liza / curtains / masking) with the colours
  // Deal Check allocated. Worked out here from the event's own zone layout and IMS's truss
  // inventory (same calcZoneTrussPreview / calcZoneFabric Deal Check uses), so it is always the
  // current plan, not a snapshot.
  let trussPlanCache = null;
  const trussPlanOf = () => {
    if (trussPlanCache) return trussPlanCache;
    const out = [];
    trussPlanCache = out;
    const fnsT = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
    if (!trussInv) return out;
    fnsT.forEach((fn, fi) => {
      const en = fn?.enabledEls || {}, zones = fn?.zones || {};
      Object.keys(zones).forEach(zk => {
        const zc = zones[zk]; if (!en[zk] || !zc) return;
        [zc, ...(Array.isArray(zc.extraTrussRows) ? zc.extraTrussRows : [])].forEach((row, ri) => {
          if (!row || !((trussBaseArea(row).area || 0) > 0) || row.trussQty === 0) return;
          // Scaled by this row's own Truss Qty — calcZoneTrussPreview describes ONE truss unit;
          // without this, Dept Ops' own Truss plan (Customer demand vs Physical footprint, pillars/
          // beams/batta) never moved when a salesperson raised Truss Qty above 1 in Build.
          let pv = null; try { pv = scaleTrussPreview(calcZoneTrussPreview(row, trussInv), row.trussQty); } catch { pv = null; }
          if (!pv || !pv.topology) return;
          let fab = null; try { fab = calcZoneFabric(row, trussInv, row.drapeDensity || "moderate"); } catch { fab = null; }
          const zLabel = (fn?.zoneNames?.[zk]) || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
          out.push({ key: `${fi}|${zk}|${ri}`, fn, fi, zk, ri, row, pv, fab, zLabel: ri > 0 ? `${zLabel} (truss #${ri + 1})` : zLabel });
        });
      });
    });
    return out;
  };
  // The truss rows as the Fabric block reads them (one entry per truss row: function, zone, its photo, the fabric it needs).
  const fabricEntriesOf = () => {
    const out = trussPlanOf().map((e) => ({
      fi: e.fi, zk: e.zk, ri: e.ri, zLabel: e.zLabel, fnLabel: e.fn?.type || `Function ${e.fi + 1}`,
      photo: e.fn?.elSelectedPhoto?.[e.zk]?.src || "", fab: e.fab, row: e.row,
      // a repeat zone reuses standing fabric: no new colour is worked out for it; an FOC truss's fabric is already up at the venue too, as Deal
      // Check counts it (site audit 2026-11-27: FOC fabric was counted as fabric to bring)
      repeat: (!!repeatCatFor(e.fn?.zones?.[e.zk], "truss") && repeatBacked.has(e.fi)) || isTrussFoc(e.row) || isTrussFoc(e.fn?.zones?.[e.zk]),
      // marked ♻ Repeat in Build, standing or not - a Repeat with nothing set up there before takes new fabric but still says Repeat (2026-12-02)
      repeatMarked: !!repeatCatFor(e.fn?.zones?.[e.zk], "truss"),
      // apart, so each fabric kind can follow its own Repeat button (lib/ims/fabricGroups - fabricKindRepeatOn)
      repeatBacked: repeatBacked.has(e.fi), foc: isTrussFoc(e.row) || isTrussFoc(e.fn?.zones?.[e.zk]),
    }));
    // A truss row at Truss Qty 0 (a dims-only placeholder: no frame to build, so the truss plan above skips it) can still carry fabric -
    // the Liza wrap, curtains and masking worked out from its size, colours picked in Build. Left out here it vanished from the Fabric block
    // while Deal Check still counted it (owner report 2026-12-04: a zone's first truss at Qty 0 with Liza, a second truss beside it - only
    // the second one's fabric reached the book).
    const haveRow = new Set(out.map((e) => `${e.fi}|${e.zk}|${e.ri}`));
    (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).forEach((fn, fi) => {
      const en = fn?.enabledEls || {}, zones = fn?.zones || {};
      Object.keys(zones).forEach((zk) => {
        const zc = zones[zk]; if (!en[zk] || !zc) return;
        [zc, ...(Array.isArray(zc.extraTrussRows) ? zc.extraTrussRows : [])].forEach((row, ri) => {
          if (!row || row.trussQty !== 0 || !((trussBaseArea(row).area || 0) > 0) || haveRow.has(`${fi}|${zk}|${ri}`) || isTrussFoc(row) || isTrussFoc(zc) || !trussInv) return;
          let fab = null; try { fab = calcZoneFabric(row, trussInv, row.drapeDensity || "moderate"); } catch { fab = null; }
          if (!fab) return;
          const zl = (fn?.zoneNames?.[zk]) || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
          const entry = { fi, zk, ri, zLabel: ri > 0 ? `${zl} (truss #${ri + 1})` : zl, fnLabel: fn?.type || `Function ${fi + 1}`, photo: fn?.elSelectedPhoto?.[zk]?.src || "", fab, row,
            repeat: (!!repeatCatFor(zc, "truss") && repeatBacked.has(fi)), repeatMarked: !!repeatCatFor(zc, "truss"), repeatBacked: repeatBacked.has(fi), foc: false };
          // keep a zone's trusses together and in order (#1, #2 ...)
          let at = out.findIndex((x) => x.fi === fi && x.zk === zk && x.ri > ri);
          if (at < 0) { const last = out.map((x, i) => (x.fi === fi && x.zk === zk ? i : -1)).filter((i) => i >= 0).pop(); at = last === undefined ? out.length : last + 1; }
          out.splice(at, 0, entry);
        });
      });
    });
    // A zone with loose fabric but no truss (Build's Elements "🧵 Loose fabric", owner ask 2026-11-17) is not a truss row, so
    // the truss plan skips it - added here with no drape of its own, or its Liza / masking / curtains never reach the Fabric
    // block or the Dept Book. Deal Check's fabric plan already counts it (it walks every zone's own row).
    const have = new Set(out.map((e) => `${e.fi}|${e.zk}|${e.ri}`));
    (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).forEach((fn, fi) => {
      const en = fn?.enabledEls || {}, zones = fn?.zones || {};
      Object.keys(zones).forEach((zk) => {
        const zc = zones[zk];
        if (!en[zk] || !zc || have.has(`${fi}|${zk}|0`) || isTrussFoc(zc)) return;
        // ...or with a platform: its own Liza (pricing.js platformLizaKg, owner ask 2026-12-13)
        const platLiza = platformLizaKg(zc);
        if (!looseFabricRows(zc).some((lf) => (Number(lf?.qty) || 0) > 0) && !(platLiza > 0)) return;
        const zLabel = (fn?.zoneNames?.[zk]) || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        out.push({ fi, zk, ri: 0, zLabel, fnLabel: fn?.type || `Function ${fi + 1}`, photo: fn?.elSelectedPhoto?.[zk]?.src || "",
          fab: { lizaKg: platLiza, platLizaKg: platLiza, lizaWrapKg: 0, lizaCeilingKg: 0, lizaModel: "none", curtainPieces: 0, maskingPieces: 0 }, row: zc, repeat: !!repeatCatFor(zc, "truss") && repeatBacked.has(fi), repeatMarked: !!repeatCatFor(zc, "truss"), repeatBacked: repeatBacked.has(fi), foc: false });
      });
    });
    // A kit element's own Fabric Stock cloth (lib/studio/kitFabric.js - zones[zk].kitCloth, worked out from the elements
    // above): its own entry, ri "kit" (the same key Deal Check's fabricPlan records it under), never the truss's - a FOC
    // or ♻ Repeat truss in the zone must not hide a kit that brings its cloth new. row.looseFabric carries the rows so
    // fabricGroups reads them like hand-added loose fabric (named "in kit"), Old stock, nothing standing.
    // the kit's own photo (Buffet table Masking), not the zone's - its card reads as the kit, apart from the stage (owner ask 2026-12-04)
    const invById = new Map((inventory || []).map((i) => [i?.id, i]));
    const kitPhoto = (rows) => {
      const it = invById.get(rows.flatMap((r) => (Array.isArray(r?.kitIds) ? r.kitIds : []))[0]);
      return (Array.isArray(it?.photoUrls) && it.photoUrls[0]) || it?.img || "";
    };
    (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).forEach((fn, fi) => {
      const en = fn?.enabledEls || {}, zones = fn?.zones || {};
      Object.keys(zones).forEach((zk) => {
        const rows = Array.isArray(zones[zk]?.kitCloth) ? zones[zk].kitCloth.filter((lf) => (Number(lf?.qty) || 0) > 0) : [];
        if (!en[zk] || !rows.length) return;
        const zLabel = (fn?.zoneNames?.[zk]) || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        out.push({ fi, zk, ri: "kit", kit: true, zLabel, fnLabel: fn?.type || `Function ${fi + 1}`, photo: kitPhoto(rows) || fn?.elSelectedPhoto?.[zk]?.src || "",
          fab: { lizaKg: 0, curtainPieces: 0, maskingPieces: 0 }, row: { looseFabric: rows }, repeat: false, repeatMarked: false, repeatBacked: false, foc: false });
      });
    });
    return out;
  };
  // Each function's Fabric Palette as Build last synced it (only functions where Build keeps it live): the Fabric block works the colours out from it, so a
  // palette change in Build shows here without a Deal Check sync.
  const fabricPalettesOf = () => {
    const out = {};
    (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).forEach((fn, i) => { if (fn?.fabricPaletteLive) out[i] = String(fn.fabricPalette || ""); });
    return Object.keys(out).length ? out : null;
  };
  // ── CARPET PLAN ── sales ranks up to three stock carpets per floor (Build / Deal Check); here the Tenting head sees each
  // floor's three with what is actually free on the event date and decides which one is laid. The decision is IMS-owned
  // (deptOps.Tenting.carpetChoice), so every Studio sync leaves it alone.
  let carpetPlanCache = null;
  const carpetPlanOf = () => {
    if (carpetPlanCache) return carpetPlanCache;
    const floors = carpetFloorsOf(sel?.functionsDetail, (fn, zk) => fn?.zoneNames?.[zk] || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase()), Array.isArray(settings?.carpetMaterials) && settings.carpetMaterials.length ? settings.carpetMaterials : undefined);
    const itemsById = {};
    (inventory || []).forEach(i => { if (i?.id != null) itemsById[i.id] = i; });
    carpetPlanCache = planCarpets({ floors, itemsById, blocks, eventId: sel?.id, choice: sel?.deptOps?.Tenting?.carpetChoice || {}, eventOrders });
    return carpetPlanCache;
  };
  // ── OVERLAY / CUSHION COVER CHOICES ── the same idea for the Fabric head: sales names up to three designs for an overlay or a cushion
  // cover; Planning decides the one design used for the whole quantity (deptOps.Fabric.itemChoice, IMS-owned).
  const zoneLabelFor = (fn, zk) => fn?.zoneNames?.[zk] || ZONE_META[zk]?.label || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, c => c.toUpperCase());
  let elementPlanCache = null;
  const elementPlanOf = () => {
    if (elementPlanCache) return elementPlanCache;
    const itemsById = {};
    (inventory || []).forEach(i => { if (i?.id != null) itemsById[i.id] = i; });
    elementPlanCache = planElements({ functionsDetail: sel?.functionsDetail, zoneLabelOf: zoneLabelFor, itemsById, blocks, eventId: sel?.id, choice: sel?.deptOps?.Fabric?.itemChoice || {} });
    return elementPlanCache;
  };

  return { trussPlanOf, fabricEntriesOf, fabricPalettesOf, carpetPlanOf, elementPlanOf, zoneLabelFor };
}
