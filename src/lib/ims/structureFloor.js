// ═══ Acrylic / Flex floors are Structure items, not carpet ═══
// Owner ask 2026-12-04: "flex and acrylic alag element hai, structure ki inventory se lega carpet se ni.
// Acrylic pieces mai dikhane hai - floor pe 8*4 wali lagegi, pieces mai convert krke dalna. Flex sqft mai."
// A platform row whose carpet material is Acrylic or Flex used to land on the Tenting (carpet) list
// (Acrylic, in sqft) or nowhere at all (Flex). They now go to the Structure department: Acrylic as
// 8×4 ft sheets, Flex in sqft - each against the real Structure inventory item picked in
// Admin → Settings → Platform Config → "Acrylic & Flex floor" (trussInv.structureFloorItems).
// PRICING IS UNTOUCHED (owner: "pricing mai kuch mat chedna"): the quote and Deal Check's cost still
// bill area × the material's ₹/sqft exactly as before - this file only decides the ops line and the
// stock reservation. With no item picked yet, the line still shows (by material name) but reserves
// nothing - the same "nothing changes until an admin maps it" rule as Platform Config's 🪜 Risers.
import { CARPET_OFF, carpetPricingFor, carpetLaidDims } from "../studio/taxonomy.js";
import { isPlatformFoc } from "../studio/foc.js";

export const ACRYLIC_SHEET_FT = { L: 8, W: 4 };
export const STRUCTURE_FLOOR_KINDS = ["acrylic", "flex"];

// "acrylic" / "flex" from the carpet material's name, else null (a real carpet - stays on Tenting).
export function structureFloorKind(label) {
  const s = String(label || "");
  if (/acrylic/i.test(s)) return "acrylic";
  if (/flex/i.test(s)) return "flex";
  return null;
}

// 8×4 sheets to cover an L × W floor, laid whole (a cut sheet still counts as one). The floor is laid in strips
// across one side: a 4 ft strip of sheets lying lengthwise, or an 8 ft strip of sheets turned, mixed as needed -
// the fewest sheets over every mix, both ways round. 20 × 30 → 20; 12 × 12 → 5 (one 4 ft strip of 2 + one 8 ft
// strip of 3), where laying every sheet the same way needs 6.
export function acrylicSheetsFor(L, W) {
  const l = Number(L) || 0, w = Number(W) || 0;
  if (!(l > 0 && w > 0)) return 0;
  const { L: a, W: b } = ACRYLIC_SHEET_FT;
  const up = (x) => Math.ceil(x - 1e-9);
  const strips = (run, across) => {
    let best = Infinity;
    for (let wide = 0; wide <= up(across / a); wide++) {
      const narrow = Math.max(0, up((across - wide * a) / b));
      best = Math.min(best, narrow * up(run / a) + wide * up(run / b));
    }
    return best;
  };
  return Math.min(strips(l, w), strips(w, l));
}

// The admin's picks, normalised: { acrylic: invId|null, flex: invId|null }.
export function structureFloorItemsOf(trussInv) {
  const s = (trussInv?.structureFloorItems && typeof trussInv.structureFloorItems === "object") ? trussInv.structureFloorItems : {};
  return { acrylic: s.acrylic?.invId || null, flex: s.flex?.invId || null };
}

// Every item ever mapped here (current + the ones an admin switched away from, kept in prevInvIds) - so the
// reconcile's change log can tell the release of an OLD mapped item is floor bookkeeping too, not a sales edit.
export function structureFloorAllIdsOf(trussInv) {
  const s = (trussInv?.structureFloorItems && typeof trussInv.structureFloorItems === "object") ? trussInv.structureFloorItems : {};
  const ids = new Set();
  Object.values(s).forEach((v) => {
    if (v?.invId) ids.add(v.invId);
    (Array.isArray(v?.prevInvIds) ? v.prevInvIds : []).forEach((x) => { if (x) ids.add(x); });
  });
  return ids;
}

// One floor row (a zone's own floor, or one of its extraPlatformRows) → its Structure need, or null.
// qty: sheets for Acrylic, laid sqft (as billed) for Flex; × the row's platform Qty.
export function structureFloorOfRow(row, carpetMaterials) {
  if (!row || !row.cpT || row.cpT === CARPET_OFF || isPlatformFoc(row)) return null;
  const kind = structureFloorKind(carpetPricingFor(row.cpT, carpetMaterials).label);
  if (!kind) return null;
  const fd = row.floorDims || {};
  const L = Number(fd.L) || Number(fd.S) || 0, W = Number(fd.W) || Number(fd.S) || 0;
  if (!(L > 0 && W > 0)) return null;
  const n = Math.max(1, Math.round(Number(row.plQty) || 1));
  // Flex: the same laid sqft the floor is billed on (10 ft roll, carpetLaidDims) - so Dept Ops shows the material's own
  // ₹/sqft, not a rate that looks changed (tester finding 2026-12-04: 15 x 20 read as 300 sqft @ ₹16 for a ₹12 flex)
  const qty = kind === "acrylic" ? acrylicSheetsFor(L, W) * n : Math.round(carpetLaidDims(fd).area * n);
  return qty > 0 ? { kind, qty, unit: kind === "acrylic" ? "pc" : "sqft", L, W, n } : null;
}

// Every floor of one zone (its own + extra platforms) → [{ kind, qty, unit, ri, invId }]. invId is the
// mapped Structure item, or null when none is picked yet.
export function structureFloorDemandOfZone(zoneConfig, zoneKey, carpetMaterials, trussInv) {
  const zc = zoneConfig?.[zoneKey];
  if (!zc) return [];
  const items = structureFloorItemsOf(trussInv);
  const rows = [zc, ...(Array.isArray(zc.extraPlatformRows) ? zc.extraPlatformRows : [])];
  const out = [];
  rows.forEach((row, ri) => {
    const f = structureFloorOfRow(row, carpetMaterials);
    if (f) out.push({ ...f, ri, invId: items[f.kind] });
  });
  return out;
}
