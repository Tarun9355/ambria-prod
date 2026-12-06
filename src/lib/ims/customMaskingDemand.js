import { isTrussFoc } from "../studio/foc.js";
// A truss row's "Custom Masking" / "Custom Ceiling" picks (Studio Build's customCeilingField/
// customMaskingField, StudioBuild.jsx) are plain `inventory` table row ids — a specific fabric panel
// or similar, picked so the truss row bills correctly (pricing.js's trussRowCost). Until this file
// existed they were COST-ONLY: invisible to same-deal sibling-zone availability (dealAvailability.js),
// truck loading (DepartmentOpsTab.jsx's flatDeptItems / eventTrucks.js's truckManifest), Dept Ops'
// element-choice views (elementPlan.js), and Sold-time stock reservation
// (StudioApp.jsx's reconcileSoldInventoryBlocks) — confirmed live, 2026-11-30 (client Mayank/
// Shubhangi, CLI_mv0v5025): a real fabric panel picked for the Stage zone's masking never became a
// real stock commitment anywhere except a printed PDF label (deptBookHtml.js).
//
// This is the ONE place that reads a truss row's masking/ceiling fields — every consumer above folds
// in its output instead of re-deriving its own copy, so a future fix (a new field, a changed
// resolution rule) only ever needs one edit, not five independently-drifting ones.
//
// Pure, synchronous: no React, no Supabase, no inventory lookups (callers already have the
// inventory array in scope wherever they'd use this).

// One truss row's own masking/ceiling demand (its whole-truss masking, per-wall masking overrides,
// and ceiling panel) — NOT including extraTrussRows (see customMaskingDemandOfZone for the full zone).
// Returns [{ invId, qty, label, source }]. `source`: "masking" | "maskingWall:<wallId>" | "ceiling".
//
// Quantities mirror pricing.js's trussRowCost BYTE FOR BYTE (confirmed live, 2026-11-30: Build's own
// "Back (20×8) = 160 sqft" label on a custom-masking wall is the WALL'S AREA, shown for reference —
// the actual item draw is a flat per-instance panel count, never scaled by that sqft):
//   - Whole-truss custom masking (customMaskingItemId, no per-wall override anywhere on this row):
//     ONE discrete panel type × row.trussQty (trussRowCost: `price * Math.max(1, row.trussQty||1)`,
//     line ~1691) — a repeated/multi truss row needs its own panel per instance.
//   - Per-wall masking (mkWallMat — engages once ANY wall has its own matKey/customItemId, and only
//     when row.mkWalls says that wall is actually switched on): each active wall resolves its OWN
//     override if set, else falls back to the truss's shared customMaskingItemId (trussRowCost:
//     `ov?.customItemId || (!ov?.matKey ? row.customMaskingItemId : null)`, line ~1720) — one panel
//     per wall, ALSO × row.trussQty (trussRowCost's `masking *= Math.max(1, row.trussQty||1)` at the
//     end of this whole branch, line ~1740, applies to the per-wall sum too, not just the flat-rate
//     case). A flat-rate material (matKey, no customItemId) is a generic named material ("Fabric
//     ₹10/sqft"), not a real inventory row — nothing to block for it.
//   - Custom ceiling (customCeilingItemId): customCeilingQty if explicitly set and positive, else
//     row.trussQty (matches the SAME fallback DealCheckOverlay.jsx's own deptInv push already uses:
//     `Number(row.customCeilingQty) > 0 ? ... : Math.max(1, row.trussQty || 1)`).
export function customMaskingDemandOf(zc) {
  // A FOC truss (left at the venue) bills no masking/ceiling and Deal Check lists none for it, so it reserves none either (2026-12-06).
  if (!zc || isTrussFoc(zc)) return [];
  const out = [];
  const trussQty = Math.max(1, Number(zc.trussQty) || 1);
  const wallMat = (zc.mkWallMat && typeof zc.mkWallMat === "object") ? zc.mkWallMat : {};
  const hasWallOverride = ["back", "left", "right"].some((w) => wallMat[w] && (wallMat[w].matKey || wallMat[w].customItemId));

  if (zc.customMaskingItemId && !hasWallOverride) {
    out.push({ invId: zc.customMaskingItemId, qty: trussQty, source: "masking" });
  } else if (hasWallOverride && zc.mkWalls && typeof zc.mkWalls === "object") {
    Object.keys(zc.mkWalls).forEach((wallId) => {
      if (!zc.mkWalls[wallId]) return; // this wall isn't actually switched on
      const ov = wallMat[wallId];
      const customId = ov?.customItemId || (!ov?.matKey ? zc.customMaskingItemId : null);
      if (customId) out.push({ invId: customId, qty: trussQty, source: `maskingWall:${wallId}` });
      // else: a flat-rate material (ov.matKey, or the truss's shared mkT) — a generic named
      // material, not a real inventory row, nothing to block.
    });
  }

  if (zc.customCeilingItemId) {
    const qty = Number(zc.customCeilingQty) > 0 ? Number(zc.customCeilingQty) : trussQty;
    out.push({ invId: zc.customCeilingItemId, qty, source: "ceiling" });
  }
  return out;
}

// Every truss row for one zone (the zone's own row + any extraTrussRows), flattened. zoneConfig =
// fn.zoneConfig (a whole function's zone-config map); zoneKey = one zone's key within it.
export function customMaskingDemandOfZone(zoneConfig, zoneKey) {
  const zc = zoneConfig?.[zoneKey];
  if (!zc) return [];
  const rows = [zc, ...(Array.isArray(zc.extraTrussRows) ? zc.extraTrussRows : [])];
  return rows.flatMap((row) => customMaskingDemandOf(row));
}

// Every zone's demand across a WHOLE function, flattened — the shape a Planning-side "stock by date"
// view wants (it doesn't care which zone a demand line came from for grouping by item, only for
// display). zoneConfig = fn.zoneConfig; enabledEls = fn.enabledEls (a zone switched off in Build
// holds no real demand — same `zoneIsOff` rule dealAvailability.js already applies to zoneElements).
export function customMaskingDemandOfFn(zoneConfig, enabledEls) {
  const out = [];
  Object.keys(zoneConfig || {}).forEach((zoneKey) => {
    if (enabledEls && typeof enabledEls === "object" && Object.keys(enabledEls).length > 0 && !enabledEls[zoneKey]) return;
    customMaskingDemandOfZone(zoneConfig, zoneKey).forEach((d) => out.push({ ...d, zoneKey }));
  });
  return out;
}
