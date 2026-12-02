// ═══ Platform, loaded by piece size instead of pooled sqft (owner ask, 2026-11-28) ═══
// Deal Check prices and reserves Platform as ONE POOLED SQFT ROW per function ("Platform", sub
// "platform structure (blended Wood+Iron rate)", truckKey "nm:platform" — see
// DealCheckOverlay.jsx's own Tenting-rollup push). IMS Dept Ops' Inventory Blocked list already
// splits this into one row per physical Platform Config size for DISPLAY (splitPlatformRows,
// DepartmentOpsTab.jsx) — explicitly never touching the pooled row's own identity, because truck
// loading/the challan/receiving/dismantle all key a saved load to "nm:platform".
//
// This file is the real (not display-only) version of that split, for Truck Loading & Dispatch and
// Site Receiving specifically: a NEW load-key namespace ("plat:<Platform Config row id>") that
// stands beside "nm:platform", never replacing it in already-saved data. Which one an EVENT uses is
// worked out live from what's actually saved on its own trucks (platformLoadMode below) — nothing
// already logged on a real truck is ever rewritten, split or reinterpreted; a deal that already has
// sqft loaded just keeps working exactly as it always has, pooled, forever (or until every sqft
// entry on it is cleared, at which point it naturally becomes a "pieces" deal on its own).
import { platformPullPlansByFn, PLATFORM_MATERIAL_LABEL, platformMaterialOf } from "./platformEngine.js";
import { isStandingPart } from "../repeatGuard.js";
import { tripsOf } from "./eventTrucks.js";
import { INIT_TRUSS_INV } from "./constants.js";

export const PLATFORM_PIECE_PREFIX = "plat:";
// The pooled row's own truck-load key (deptLoadList.js's truckKeyOf, for a row with no invId: "nm:" +
// the lowercased name — "Platform" → "nm:platform"). A plain array (not a single constant) because a
// future second pooled-style key is conceivable and every reader here already loops over it.
export const POOLED_PLATFORM_KEYS = ["nm:platform"];

// A Deal Check-pushed Tenting row that IS the pooled Platform line (one per function) — same test
// splitPlatformRows already uses for the display-only split.
export const isPooledPlatformRow = (it) => /^platform structure/i.test(String(it?.sub || "").trim()) && Array.isArray(it?.parts) && it.parts.length > 0;

// One Platform Config size's display name — the same text splitPlatformRows builds, so a piece row
// here and Inventory Blocked's own split row read identically.
// Just the Platform Config row's own label (owner ask 2026-12-02: " · Wood · 4″" after it was confusing - the label already says the size,
// and the 4″ board thickness read like the platform's height). material / thicknessIn are kept on the row itself for anything that needs them.
export const platformPieceName = ({ label }) => String(label || "").trim();

// Every Platform Config size as a real, addressable truck-loading row (qty 0 — a catalog entry, not
// a plan) — only rows with a real id and positive dims get one; an id-less legacy row can never get a
// stable "plat:" key, so it's left out here (same reasoning expandPooledPlatformRow below uses to
// fall back to the pooled row entirely when ANY planned piece lacks an id).
export function platformPieceCatalog(trussInv) {
  const rows = Array.isArray(trussInv?.platforms) ? trussInv.platforms : [];
  const out = [];
  rows.forEach((r) => {
    const id = r?.id;
    const lengthFt = Number(r?.lengthFt) || 0, widthFt = Number(r?.widthFt) || 0;
    if (!id || !(lengthFt > 0) || !(widthFt > 0)) return;
    const material = platformMaterialOf(r);
    const thicknessIn = Number(r?.thicknessIn) > 0 ? Number(r.thicknessIn) : null;
    const label = (r.label && String(r.label).trim()) || `${lengthFt}×${widthFt}ft`;
    out.push({
      id: PLATFORM_PIECE_PREFIX + id, platformPieceId: id, invId: null,
      name: platformPieceName({ label, material, thicknessIn }),
      photo: "", sub: "Platform piece", qtyUnit: "pc", qty: 0,
      sqftPerPiece: lengthFt * widthFt, lengthFt, widthFt, material, thicknessIn,
    });
  });
  return out;
}

// One pooled Platform row (one function's worth, per DealCheckOverlay.jsx's own per-function push) →
// its real physical pieces, planned the SAME way (platformPullPlansByFn, one independent plan per
// function) the on-screen "how" breakdown and the PDF already use — so this never shows a different
// piece mix than either of those for the same event. Standing (♻ Repeat, backed) floors are excluded
// first: nothing physically needs loading for a floor that's already laid at the venue.
// Returns null (keep the pooled row as-is) when: no trussInv yet, nothing to plan, the plan is empty,
// or ANY planned piece has no stable Platform Config id — a size with no id can never get a safe,
// addressable "plat:" key, so falling back to the pooled sqft row is the only safe answer.
export function expandPooledPlatformRow(row, trussInv, { repeatBacked = null } = {}) {
  if (!trussInv || !isPooledPlatformRow(row)) return null;
  const parts = row.parts.filter((p) => !isStandingPart(p, repeatBacked));
  if (!parts.length) return null;
  let blocks;
  try { blocks = platformPullPlansByFn(parts, trussInv); } catch { return null; }
  const live = blocks.filter((b) => b.plan.pieces.length);
  if (!live.length) return null;
  const merged = new Map();
  let anyMissingId = false;
  const platFlags = { mixedThickness: false, tilingUnresolved: false, oversize: false, overStock: false };
  live.forEach(({ plan }) => {
    platFlags.mixedThickness = platFlags.mixedThickness || !!plan.flags?.mixedThickness;
    platFlags.tilingUnresolved = platFlags.tilingUnresolved || !!plan.flags?.tilingUnresolved;
    platFlags.oversize = platFlags.oversize || !!plan.flags?.oversize;
    platFlags.overStock = platFlags.overStock || !!plan.flags?.overStock;
    plan.pieces.forEach((p) => {
      if (p.id == null) { anyMissingId = true; return; }
      const key = String(p.id);
      if (!merged.has(key)) merged.set(key, { id: p.id, label: p.label, lengthFt: p.lengthFt, widthFt: p.widthFt, material: p.material, sqftPerPiece: p.sqftPerPiece, thicknessIn: p.thicknessIn, qty: 0, overStock: 0 });
      const m = merged.get(key);
      m.qty += p.qty;
      m.overStock += p.overStock || 0;
    });
  });
  if (anyMissingId || !merged.size) return null;
  // The SAME id platformPieceCatalog uses for this exact Platform Config row - NOT prefixed by the
  // pooled row's own id. DepartmentOpsTab.jsx's `trucks` memo re-keys every load by "inv:"+id, built
  // once from the catalog (not from any one function's own expansion); a different id scheme here
  // would silently never match an already-saved load, making every piece always read "0 loaded" no
  // matter what was actually typed and saved (caught while wiring the two together - truckKey(it)
  // itself is already correctly keyed by the bare platformPieceId regardless of `id`, so only the
  // "inv:"+id re-key convenience path was at risk, but every lookup in this file uses that path).
  return [...merged.values()].map((p) => ({
    id: PLATFORM_PIECE_PREFIX + p.id,
    platformPieceId: p.id, invId: null,
    name: platformPieceName(p),
    photo: "", sub: "Platform piece", qtyUnit: "pc",
    qty: p.qty, rentalQty: p.qty, fullQty: p.qty,
    sqftPerPiece: p.sqftPerPiece, lengthFt: p.lengthFt, widthFt: p.widthFt, material: p.material, thicknessIn: p.thicknessIn,
    pieceOverStock: p.overStock || 0, platFlags,
    fromPooledId: row.id,
    anyFn: row.anyFn, otherFn: row.otherFn, fnIdx: row.fnIdx,
  }));
}

// A whole list of load-candidate rows (DepartmentOpsTab.jsx's `loadItems`/`fnLoadItemsByFn`), with
// every pooled Platform row expanded to piece rows — except when `mode === "pooled"`, where the list
// is returned untouched (a deal that's already loading Platform in sqft stays exactly as it was).
// `mode === "mixed"` keeps the pooled row too (qty forced to 0, `fullQty`/`grandfathered` set, so it
// can only ever be reduced from here on, never re-grown) alongside the real piece rows, matching
// platformLoadMode's own "both forms currently count toward fill" finding.
// While trussInv hasn't loaded yet, a pooled row is marked `platPending` rather than either expanded
// (wrong data) or silently left pooled (which would let someone start typing an sqft figure that then
// immediately flips the event into "pooled" mode the moment trussInv arrives, see platformLoadMode).
export function expandPlatformLoadList(list, trussInv, { repeatBacked = null, mode = "pieces" } = {}) {
  const rows = Array.isArray(list) ? list : [];
  if (mode === "pooled") return rows;
  const out = [];
  rows.forEach((row) => {
    if (!isPooledPlatformRow(row)) { out.push(row); return; }
    // IMS.jsx's trussInv state starts out as the literal INIT_TRUSS_INV placeholder object (empty
    // platforms[]) and is only ever wholesale-replaced once the real truss_inventory row lands - never
    // mutated in place - so this reference check is a reliable "hasn't loaded yet" signal without
    // needing a separate loaded-flag prop threaded all the way down here. Without it, the placeholder
    // reads as "loaded, but zero Platform Config rows", expandPooledPlatformRow finds no pieces to
    // plan, and the pooled row falls through un-pending and editable in sqft for real - so an sqft
    // figure typed in that window can get saved and flip the event into "pooled"/"mixed" the moment
    // the real config arrives (confirmed as a live race during regression review).
    if (!trussInv || trussInv === INIT_TRUSS_INV) { out.push({ ...row, platPending: true }); return; }
    const pieces = expandPooledPlatformRow(row, trussInv, { repeatBacked });
    if (!pieces) { out.push(row); return; }
    out.push(...pieces);
    if (mode === "mixed") out.push({ ...row, qty: 0, rentalQty: 0, fullQty: row.qty, grandfathered: true });
  });
  return out;
}

// Which "mode" an EVENT is in, read live off what's actually saved on its own trucks (never stored,
// never migrated) - the one thing every consumer (the loading screen, Site Receiving, the challan)
// must agree on before deciding whether to expand a pooled row at all:
//  - "pooled": some trip has a real (>0) "nm:platform" load/extra and no "plat:" key exists anywhere
//    on the event - behaves exactly as before this feature, one sqft row, untouched.
//  - "pieces": no "nm:platform" load anywhere (a brand-new event, or an in-flight one that simply
//    hasn't loaded Platform yet) - only piece rows are ever offered.
//  - "mixed": both exist at once (a legacy per-department truck folded in, or two people editing at
//    the same moment) - both count toward truck fill; callers show this openly rather than guessing
//    which one is "right".
export function platformLoadMode(trucks) {
  let pooledQty = 0;
  const pooledTrips = [];
  let hasPieces = false;
  (Array.isArray(trucks) ? trucks : []).forEach((t) => {
    tripsOf(t).forEach((trip) => {
      const depts = new Set([...Object.keys(trip.loads || {}), ...Object.keys(trip.extra || {})]);
      depts.forEach((d) => {
        const loads = trip.loads?.[d] || {}, extra = trip.extra?.[d] || {};
        let tripHasPooled = false;
        POOLED_PLATFORM_KEYS.forEach((k) => {
          const n = (Number(loads[k]) || 0) + (Number(extra[k]) || 0);
          if (n > 0) { pooledQty += n; tripHasPooled = true; }
        });
        if (tripHasPooled) pooledTrips.push({ truckId: t.id, tripId: trip.id, status: trip.status || "loading" });
        [...Object.keys(loads), ...Object.keys(extra)].forEach((k) => {
          if (!k.startsWith(PLATFORM_PIECE_PREFIX)) return;
          if ((Number(loads[k]) || 0) > 0 || (Number(extra[k]) || 0) > 0) hasPieces = true;
        });
      });
    });
  });
  const mode = pooledQty > 0 && hasPieces ? "mixed" : pooledQty > 0 ? "pooled" : "pieces";
  return { mode, pooledSqft: pooledQty, pooledTrips };
}

// Per-piece-size truck-fill shares, derived from the pooled row's OWN per-sqft share (never a second,
// independent capacity config - Admin Settings' one sqft-per-truck number for Platform keeps meaning
// exactly what it always has; this just converts it, per size, via that size's own sqftPerPiece).
// `perSqft`/`basis` come from the existing pooled-row truckShares entry (or the Planning → 🚚 Truck
// "Platform" sqft capacity row as a fallback, same as the pooled row itself already falls back to).
export function platformPieceShares(perSqft, basis, catalog) {
  const m = new Map();
  if (!(Number(perSqft) > 0)) return m;
  (Array.isArray(catalog) ? catalog : []).forEach((c) => {
    const per = perSqft * (Number(c.sqftPerPiece) || 0);
    if (!(per > 0)) return;
    m.set(PLATFORM_PIECE_PREFIX + c.platformPieceId, { perUnit: per, perTruck: 1 / per, basis });
  });
  return m;
}

// A raw "plat:<id>" load key → a display label, for a screen that only has the key (the challan, Site
// Receiving) and not the live catalog row — e.g. tripChallanRows below. Falls back to an honest
// "size no longer in Platform Config" label (never a bare "plat:plat_xxx") when the Config row that
// id pointed to has since been deleted; the load/qty itself is never dropped just because its label
// can't be resolved any more.
export function platformPieceLabel(key, trussInv) {
  const k = String(key || "");
  if (!k.startsWith(PLATFORM_PIECE_PREFIX)) return null;
  const id = k.slice(PLATFORM_PIECE_PREFIX.length);
  const rows = Array.isArray(trussInv?.platforms) ? trussInv.platforms : [];
  const r = rows.find((x) => String(x?.id) === id);
  if (!r) return { label: "Platform piece (size no longer in Platform Config)", photo: "", invId: null, unit: "pc", sqftPerPiece: 0 };
  const material = platformMaterialOf(r);
  const thicknessIn = Number(r?.thicknessIn) > 0 ? Number(r.thicknessIn) : null;
  const label = (r.label && String(r.label).trim()) || `${r.lengthFt}×${r.widthFt}ft`;
  return { label: platformPieceName({ label, material, thicknessIn }), photo: "", invId: null, unit: "pc", sqftPerPiece: (Number(r.lengthFt) || 0) * (Number(r.widthFt) || 0) };
}
