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
import { CARPET_OFF, carpetPricingFor } from "../studio/taxonomy.js";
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

// 8×4 sheets to cover an L × W floor, laid whole (no cut sheet counts as less than one): the better of
// the two ways round. 20 × 30 → min(3×8, 5×4)… = 20 sheets.
export function acrylicSheetsFor(L, W) {
  const l = Number(L) || 0, w = Number(W) || 0;
  if (!(l > 0 && w > 0)) return 0;
  const { L: a, W: b } = ACRYLIC_SHEET_FT;
  const up = (x) => Math.ceil(x - 1e-9);
  return Math.min(up(l / a) * up(w / b), up(l / b) * up(w / a));
}

// The admin's picks, normalised: { acrylic: invId|null, flex: invId|null }.
export function structureFloorItemsOf(trussInv) {
  const s = (trussInv?.structureFloorItems && typeof trussInv.structureFloorItems === "object") ? trussInv.structureFloorItems : {};
  return { acrylic: s.acrylic?.invId || null, flex: s.flex?.invId || null };
}

// One floor row (a zone's own floor, or one of its extraPlatformRows) → its Structure need, or null.
// qty: sheets for Acrylic, sqft (L × W, the area actually covered) for Flex; × the row's platform Qty.
export function structureFloorOfRow(row, carpetMaterials) {
  if (!row || !row.cpT || row.cpT === CARPET_OFF || isPlatformFoc(row)) return null;
  const kind = structureFloorKind(carpetPricingFor(row.cpT, carpetMaterials).label);
  if (!kind) return null;
  const fd = row.floorDims || {};
  const L = Number(fd.L) || Number(fd.S) || 0, W = Number(fd.W) || Number(fd.S) || 0;
  if (!(L > 0 && W > 0)) return null;
  const n = Math.max(1, Math.round(Number(row.plQty) || 1));
  const qty = kind === "acrylic" ? acrylicSheetsFor(L, W) * n : Math.round(L * W * n);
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
