// Swap one part inside a kit element for another inventory item - the pre-Sold gate's Fix for a short kit part (Pearl Mala inside a
// Console): the gate opens the picker on the PART, and the pick lands in the element's own kitOverrides, exactly as Build's kit
// breakdown 📦 does it, at whatever depth the part sits (a nested kit's subOverrides). The kit's master recipe is never touched.

// The comps list a kit uses for one instance: its own overrides, else the master recipe in the same shape KitComponentsEditor builds.
export function kitComps(item, overrides) {
  if (Array.isArray(overrides)) return overrides;
  return Array.isArray(item?.subItems)
    ? item.subItems.map((s) => (s.patternId ? { patternId: s.patternId, qty: Number(s.qty) || 1, realPct: s.realPct, size: s.size } : { itemId: s.itemId, qty: Number(s.qty) || 1 }))
    : [];
}

// Next overrides with every comp of `partId` turned into `newId`, or null when the part is not in this kit.
export function swapKitPart(kitItem, overrides, partId, newId, allInventory, _seen) {
  if (!kitItem || !partId || !newId) return null;
  const seen = new Set(_seen || []);
  if (kitItem.id) { if (seen.has(kitItem.id)) return null; seen.add(kitItem.id); }
  let hit = false;
  const next = kitComps(kitItem, overrides).map((c) => {
    if (c.patternId) return c;
    // A different item: its old nested edits and its named designs (prefs, the old item's alternatives) do not carry over -
    // the pid stays, as applyPartChoicePicks keeps it for a single pick.
    if (c.itemId === partId) { hit = true; const { subOverrides: _drop, prefs: _prefs, ...rest } = c; return { ...rest, itemId: newId }; }
    const sub = (allInventory || []).find((i) => i.id === c.itemId);
    if (!(Array.isArray(sub?.subItems) && sub.subItems.length)) return c;
    const subNext = swapKitPart(sub, Array.isArray(c.subOverrides) ? c.subOverrides : undefined, partId, newId, allInventory, seen);
    if (!subNext) return c;
    hit = true;
    return { ...c, subOverrides: subNext };
  });
  return hit ? next : null;
}

// ── Split a short kit part across items, from the pre-Sold gate (owner ask 2026-12-03: "summary page pe jab fix ka aata hai ...
// overlays curtain, ya kuch bhi item fix ka toh usme split hona chaiye") ── 10 Round Tables short of one overlay become 6 tables with
// overlay A + 4 with overlay B: the KIT row is divided (alloc = [{ imsId, qty: kits }], qty summing to the row's own qty), and each
// share's part is swapped to its item, as a single Fix would. Every other field (zone, size, paint-free settings) is kept; Scale By's
// baseQty follows each share's qty. The first share keeps the row's place; the others are returned to be added after it.
// Returns [{ el, overrides }] (overrides: that row's kitOverrides, for Deal Check's kit edits), or null when the part is not in the kit.
export function splitKitRow(el, kitItem, partId, alloc, allInventory) {
  const total = Number(el?.qty) || 0;
  const shares = (alloc || []).filter((a) => a && a.imsId && Number(a.qty) > 0);
  if (!el || !kitItem || !partId || total <= 0 || shares.length < 2) return null;
  const out = [];
  for (const a of shares) {
    const overrides = a.imsId === partId ? kitComps(kitItem, el.kitOverrides) : swapKitPart(kitItem, el.kitOverrides, partId, a.imsId, allInventory);
    if (!overrides) return null;
    const qty = Number(a.qty);
    const baseQty = el.baseQty != null ? (Number(el.baseQty) || 0) * qty / total : undefined;
    const { wantedQty: _w, ...rest } = el;
    out.push({ el: { ...rest, qty, ...(baseQty !== undefined ? { baseQty } : {}), kitOverrides: overrides }, overrides });
  }
  return out;
}
