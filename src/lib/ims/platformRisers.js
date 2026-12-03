// ═══ Real riser items (Chhota box / Stand) under a raised platform ═══
// Owner ask, 2026-12-03: a platform built at a height in the 1ft band (1 / 1.5 / 2 / 2.5 / 3 ft, the
// Build screen's own "Exact ht" dropdown) needs physical risers under it to reach that height - two
// already-existing inventory items (a short "Chhota box" and a taller "Stand"), each usable two ways
// (standing on its short side, or on its long end), picked by the exact height. The GRID COUNT for
// how many risers already exists (platformEngine.js's platformSupportCount, same fence-post geometry
// this file reuses verbatim) - what's new here is turning that bare count into real, priced,
// reservable inventory rows instead of one undifferentiated, unbillable placeholder line.
//
// Billing (owner's call): these items stay ₹0 to the CLIENT - the Platform ₹/sqft rate already
// covers them - but they ARE real inventory, reserved and stock-checked like anything else. Callers
// achieve "₹0 to the client" by never adding this function's output into a rental/cost rollup, not by
// zeroing the item's own rate-card price (which may be read elsewhere for other purposes).
//
// "Height" always means the riser's OWN height - the deck's thickness sits on top of it, never
// subtracted from it (owner's call).
import { platformSupportCount, PLATFORM_SUPPORT_NAME } from "./platformEngine.js";
import { isPlatformFoc } from "../studio/foc.js";

export const RISER_HEIGHTS = [1, 1.5, 2, 2.5, 3];
// Which side each height stands the item on - the owner's own table: the shorter two heights use the
// item's short side; the taller two use the SAME item stood up on its long end instead (not a
// different item). 1.5ft has no item of its own - see riserFor's tie-break for how it borrows one.
export const DEFAULT_RISER_ORIENTATION = { "1": "short", "1.5": "short", "2": "short", "2.5": "long", "3": "long" };
const ORIENTATIONS = new Set(["short", "long"]);

// A platform line that was never real inventory (no imsId) - count-only, unbillable, named for a
// physical item (Fatta/Stand) retired 2026-11-01. Kept as the fallback for any height with no riser
// configured yet (Platform Config → 🪜 Risers), so deploying this feature changes nothing on an event
// until an admin actually picks the two real items - the codebase's own standing rule for a missing
// admin config (platformLoadRows.js's pooled-row fallback, platformPieceLabel's "no longer in
// Platform Config" label): keep showing the previous working behaviour, never silently drop a qty.
export { PLATFORM_SUPPORT_NAME };
export const PLATFORM_RISER_SUB = "platform riser";
// Exactly today's generic line's own `sub` text (DealCheckOverlay.jsx) - kept as a constant so the
// fallback line this file builds is byte-for-byte what already ships, and so riserPullRows can
// recognise an old snapshot that still has this line from before this feature existed.
export const LEGACY_PLATFORM_SUPPORT_SUB = "platform support · count only (cost is in the Platform sqft line)";
// deptLoadList.js (truckKeyOf's own home) imports THIS constant, so this file deliberately never
// imports deptLoadList.js back - that would be a circular import, broken exactly where it matters
// (truckKeyOf called at module-eval time to build this very constant). Replicated instead as the
// same one-line formula truckKeyOf uses for a no-invId, no-photo item: "nm:" + lowercased name.
// platformRisers.test.js asserts this equals the real truckKeyOf's own output, so the two can never
// silently drift apart.
export const LEGACY_PLATFORM_SUPPORT_KEY = "nm:" + PLATFORM_SUPPORT_NAME.trim().toLowerCase();

export const riserKey = (heightFt) => String(Number(heightFt));

// Platform Config's riser mapping, normalised: always all five heights, an invalid/missing
// orientation falls back to the owner's own default for that height. `explicit` is true only when
// an admin actually picked an item for that height (not a 1.5ft borrow - see riserFor).
export function platformRisersOf(trussInv) {
  const saved = (trussInv?.platformRisers?.byHeight && typeof trussInv.platformRisers.byHeight === "object") ? trussInv.platformRisers.byHeight : {};
  const byHeight = {};
  RISER_HEIGHTS.forEach((h) => {
    const k = riserKey(h);
    const row = saved[k] && typeof saved[k] === "object" ? saved[k] : {};
    const invId = row.invId || null;
    const orientation = ORIENTATIONS.has(row.orientation) ? row.orientation : DEFAULT_RISER_ORIENTATION[k];
    byHeight[k] = { invId, orientation, explicit: !!invId };
  });
  return { byHeight };
}

// Does this (plH, plHft) pair need a riser at all, and at what height? Mirrors platformSupportCount's
// own "needs nothing" test (falsy plH, or "4in") exactly, so a part that gets 0 supports here also
// gets 0 from platformSupportCount, and vice versa. A "1ft" row with no usable plHft falls back to 1
// (the same display rule DepartmentOpsTab.jsx already uses for an unset Exact ht). Any OTHER plH key
// (an admin-added height band beyond the 1ft bucket) needs risers but has no single height to map -
// treated as unmapped by riserFor (heightFt stays null).
export function riserHeightOf(plH, plHft) {
  if (!plH || plH === "4in") return { needsRisers: false, heightFt: null };
  if (plH === "1ft") {
    const h = Number(plHft);
    return { needsRisers: true, heightFt: RISER_HEIGHTS.includes(h) ? h : 1 };
  }
  return { needsRisers: true, heightFt: null };
}

// The real item (+ which side it stands on) for one exact height, or null when nothing is configured
// (and no borrow applies) - the caller's own signal to fall back to the legacy ₹0 placeholder.
// 1.5ft tie-break (owner's call): if 1.5 has no item of its own, borrow the first CONFIGURED entry in
// the order "1" then "2" (Platform Config's own 1ft/2ft rows) - same item, 1.5's OWN orientation
// (default "short"), `fallbackFrom` naming which height it borrowed from. An explicit 1.5 entry
// always wins over the borrow. No other height ever borrows.
export function riserFor(heightFt, riserCfg, inventory) {
  if (heightFt == null) return null;
  const byHeight = riserCfg?.byHeight || {};
  const valid = (invId) => {
    if (!invId) return false;
    if (!Array.isArray(inventory) || !inventory.length) return true; // nothing to validate against
    return inventory.some((it) => String(it?.id) === String(invId));
  };
  const own = byHeight[riserKey(heightFt)];
  if (own && valid(own.invId)) return { invId: own.invId, orientation: own.orientation, heightFt, fallbackFrom: null };
  if (heightFt === 1.5) {
    for (const fromKey of ["1", "2"]) {
      const row = byHeight[fromKey];
      if (row && valid(row.invId)) {
        return { invId: row.invId, orientation: byHeight["1.5"]?.orientation || DEFAULT_RISER_ORIENTATION["1.5"], heightFt, fallbackFrom: fromKey };
      }
    }
  }
  return null;
}

// A short, translatable-at-the-caller note for one riser part: "2 ft · on its short side", or an
// honest "no riser set" note when the height has nothing configured (never silently blank).
export function riserNote(heightFt, orientation) {
  if (heightFt == null) return "height band not 1–3 ft · no riser set";
  const h = String(heightFt);
  if (!orientation) return `${h} ft · no riser set in Platform Config`;
  return `${h} ft · on its ${orientation === "long" ? "long end" : "short side"}`;
}

// One zone's platform floor rows (the main row + any extra rows added beyond the first), filtered the
// EXACT same way DealCheckOverlay.jsx's own rowsP/parts-building already does (no plH, FOC, or a
// non-positive footprint never counts) - kept here so Deal Check and StudioApp's reconcile can never
// silently disagree about which rows exist.
export function platformFloorRowsOfZone(zc) {
  if (!zc) return [];
  const rows = [zc, ...(Array.isArray(zc.extraPlatformRows) ? zc.extraPlatformRows : [])];
  return rows.map((row, rowIdx) => {
    if (!row || !row.plH || isPlatformFoc(row)) return null;
    // Build's own field is floorDims.L/.W (uppercase — DealCheckOverlay.jsx's own rowsP reads the
    // exact same `row.floorDims?.L`/`.W`); a lowercase l/w here would silently read every real zone
    // as 0×0 and never reserve a single riser (caught before this ever shipped).
    const floorL = Number(row.floorDims?.L) || 0;
    const floorW = Number(row.floorDims?.W) || 0;
    if (floorL <= 0 || floorW <= 0) return null;
    const copies = Math.max(1, Math.round(Number(row.plQty) || 1));
    return { rowIdx, plH: row.plH, plHft: row.plHft ?? null, floorL, floorW, copies };
  }).filter(Boolean);
}

// Does any row of this zone's platform need a riser (would get >0 supports)? Used to decide whether
// reconcile can safely skip a run for lack of Platform Config, without false-positiving on a 4in or
// FOC-only platform that was never going to reserve anything anyway. `trussInv` (optional) couples
// the count to the real board layout (platformSupportCount's own 2026-12-03 fix) when it's already
// loaded; StudioApp.jsx's reconcile deliberately omits it on the ONE call it makes before trussInv
// has loaded at all, where the geometry-only guess is the only thing available yet anyway.
export function zoneNeedsRisers(zc, trussInv) {
  return platformFloorRowsOfZone(zc).some((r) => {
    const { needsRisers } = riserHeightOf(r.plH, r.plHft);
    return needsRisers && platformSupportCount(r.floorL, r.floorW, r.plH, trussInv) > 0;
  });
}

// Every riser demanded by a list of Deal Check "parts" (the Platform sqft line's own per-floor part
// shape: { zone, fn, fnIdx, floorL, floorW, copies, plH, plHft, repeat? }), split into what COULD be
// matched to a real item (`mapped`, grouped by invId) and what couldn't (`unmapped`, because that
// exact height has nothing configured). The grid count itself is platformSupportCount, unchanged -
// this only ever decides WHICH item a count belongs to, never recomputes the count. `trussInv`
// (opts, optional) couples that count to the real board layout instead of platformSupportCount's
// own geometry-only guess (owner report, 2026-12-03: 40×16 is a real, reproducible undercount
// without it — two valid board layouts tie on piece count, and the blind guess doesn't know which
// one the piece-tiler actually committed to).
//
// Repeat parts ARE included (a deliberate widening from today's generic count, which skips them) -
// a Repeat platform is still physically standing on real risers; loadSplitOf already keeps its
// backed share from being loaded twice, the same way it already does for every other Repeat item, so
// reserving (not loading) its risers here is the correct completion of that existing pattern, not a
// new one. Pass `skipRepeat: true` to keep the OLD skip-Repeat behaviour instead.
export function riserDemandOfParts(parts, riserCfg, inventory, { skipRepeat = false, trussInv = null } = {}) {
  const mapped = new Map(); // invId -> { invId, qty, parts: [] }
  const unmappedParts = [];
  let unmappedQty = 0;
  const unmappedHeights = new Set();
  (Array.isArray(parts) ? parts : []).forEach((pt) => {
    if (!pt) return;
    if (skipRepeat && pt.repeat) return;
    const count = platformSupportCount(pt.floorL, pt.floorW, pt.plH, trussInv) * Math.max(1, Math.round(Number(pt.copies) || 1));
    if (!(count > 0)) return;
    const { heightFt } = riserHeightOf(pt.plH, pt.plHft);
    const r = riserFor(heightFt, riserCfg, inventory);
    const note = riserNote(heightFt, r?.orientation || null);
    const rPart = { zone: pt.zone, fn: pt.fn, fnIdx: pt.fnIdx, floorL: pt.floorL, floorW: pt.floorW, heightFt, orientation: r?.orientation || null, note, qty: count, rate: 0, total: 0, ...(pt.repeat ? { repeat: true } : {}) };
    if (r) {
      const cur = mapped.get(r.invId) || { invId: r.invId, qty: 0, parts: [] };
      cur.qty += count;
      cur.parts.push(rPart);
      mapped.set(r.invId, cur);
    } else {
      unmappedQty += count;
      if (heightFt != null) unmappedHeights.add(heightFt);
      unmappedParts.push(rPart);
    }
  });
  return {
    mapped: [...mapped.values()],
    unmapped: { qty: unmappedQty, heightsFt: [...unmappedHeights].sort((a, b) => a - b), parts: unmappedParts },
  };
}

// One zone's riser demand, for StudioApp's reconcile — mirrors customMaskingDemandOfZone's own
// {invId, qty, source} shape exactly, so it folds into the SAME requiredByFn accumulation with no
// special-casing. Only mapped demand is ever returned - an unmapped height has no real item to
// reserve (the fallback ₹0 line reserves nothing, same as today). `trussInv` (optional) is the
// same real-layout coupling riserDemandOfParts takes - the caller already has it in scope (it's
// what built `riserCfg` in the first place via platformRisersOf).
export function riserDemandOfZone(zoneConfig, zoneKey, riserCfg, inventory, trussInv) {
  const zc = zoneConfig?.[zoneKey];
  if (!zc) return [];
  const rows = platformFloorRowsOfZone(zc);
  if (!rows.length) return [];
  const parts = rows.map((r) => ({ floorL: r.floorL, floorW: r.floorW, copies: r.copies, plH: r.plH, plHft: r.plHft }));
  const { mapped } = riserDemandOfParts(parts, riserCfg, inventory, { trussInv });
  return mapped.map(({ invId, qty }) => ({ invId, qty, source: "platformRiser" }));
}

// The "to pull from stock" rows for one department's Tenting lines (Dept Ops panel / the printed
// book), reading straight from whatever Deal Check already saved - so this list can never disagree
// with what the snapshot (and therefore the truck/challan) actually says. Recognises BOTH a mapped
// riser line (`platformRiser === true`, real name/imsId) and an old/legacy snapshot that still only
// has the generic unbillable line (matched by name, since it predates `platformRiser`).
// `fnIdx == null` pools every function's rows; otherwise only that function's own parts count -
// Repeat parts are left out here (same "to pull" convention the Platform sqft line itself follows:
// a Repeat run needs nothing fresh pulled, even though it's still reserved).
export function riserPullRows(tentingLines, fnIdx) {
  const lines = Array.isArray(tentingLines) ? tentingLines : [];
  const out = [];
  lines.forEach((line) => {
    if (!line) return;
    const isRiser = line.platformRiser === true || String(line.name || "").toLowerCase() === PLATFORM_SUPPORT_NAME.toLowerCase();
    if (!isRiser) return;
    // A raw Deal Check snapshot line carries `imsId`; the department screens' own normalised
    // `invBase`/`flatDeptItems` rows (deptLoadList.js) rename that to `invId` - read either, so
    // this list reads the same whether it's handed the snapshot directly (the PDF) or the
    // department's reshaped view (the on-screen "to pull" panel). Regression review 2026-12-03:
    // reading `imsId` alone silently dropped every mapped riser from the on-screen panel the
    // moment Platform Config had a real item picked, since invBase never carries that field.
    const id = line.imsId ?? line.invId ?? null;
    let qty = 0; const noteCounts = new Map();
    if (Array.isArray(line.parts) && line.parts.length) {
      line.parts.forEach((p) => {
        if (p.repeat) return;
        if (fnIdx != null && String(p.fnIdx) !== String(fnIdx)) return;
        qty += Number(p.qty) || 0;
        const n = p.note || "";
        noteCounts.set(n, (noteCounts.get(n) || 0) + (Number(p.qty) || 0));
      });
    } else {
      // an old-style line with no per-part detail at all
      if (fnIdx == null) qty = Number(line.qty) || 0;
      else if (line.byFn && line.byFn[fnIdx] != null) qty = Number(line.byFn[fnIdx].qty) || 0;
      else if (String(line.fnIdx) === String(fnIdx)) qty = Number(line.qty) || 0;
    }
    if (!(qty > 0)) return;
    const notes = [...noteCounts.entries()].filter(([, n]) => n > 0).map(([note, n]) => (note ? `${note} ×${n}` : null)).filter(Boolean);
    out.push({
      key: id ? `inv:${id}` : LEGACY_PLATFORM_SUPPORT_KEY,
      name: line.name || PLATFORM_SUPPORT_NAME,
      qty,
      notes,
      unmapped: !!(line.riserUnmapped || (!id && String(line.name || "").toLowerCase() === PLATFORM_SUPPORT_NAME.toLowerCase())),
    });
  });
  return out;
}

// A synthetic catalogue row for the legacy, no-imsId generic line - gives it a stable truck key
// (LEGACY_PLATFORM_SUPPORT_KEY) so an OLD truck load saved against that key (before this feature
// existed) still has somewhere to attach to on screens that key off a catalogue row, without ever
// rewriting what was actually loaded.
export function legacySupportCatalogRow() {
  return { id: "legacy-platform-support", invId: null, name: PLATFORM_SUPPORT_NAME, photo: "", sub: "platform support (loaded before risers were real items)", qtyUnit: "pc", qty: 0, rentalQty: 0, unit: 0, total: 0, legacySupport: true };
}
