// Fabric Stock cloth carried by an inventory KIT (owner ask 2026-12-04: "Buffet table Masking" takes 1.25 kg of
// masking cloth). IMS's kit editor sets it on the kit item (item.kitFabric: [{ kind, colour, qty }] - kind is a
// Fabric Stock kind: liza (kg) / masking (pcs) / curtain (pcs); colour is the default; qty is per ONE kit). In Studio
// the salesperson picks the colour on the element (el.kitFabricColour: { [partIndex]: colour }), and Build writes
// the zone's total into zoneConfig[zone].kitFabric, rows tagged inKit: true. That list rides through
// pricing.js looseFabricRows into every Fabric Stock plan (Deal Check fabricPlan, IMS Fabric block / shortfall /
// auto-PO), and pricing.js looseFabricQty leaves it out, so the cloth is in the kit's own rate (owner pick:
// "Rate mein shamil") and never adds money to the quote.

import { isFoc } from "./foc.js";

export const KIT_FABRIC_KINDS = [
  { key: "liza", label: "Liza", unit: "kg", stockKey: "lizaStock" },
  { key: "masking", label: "Masking", unit: "pcs", stockKey: "maskingStock" },
  { key: "curtain", label: "Curtain", unit: "pcs", stockKey: "curtainStock" },
];
export const kitFabricKindMeta = (kind) => KIT_FABRIC_KINDS.find((k) => k.key === kind) || null;

const round3 = (n) => Math.round(n * 1000) / 1000;

// The kit's own cloth parts, cleaned: a known kind and qty > 0 only.
export function kitFabricOf(item) {
  const raw = Array.isArray(item?.kitFabric) ? item.kitFabric : [];
  return raw
    .map((p) => ({ kind: p?.kind, colour: String(p?.colour || "").trim(), qty: Number(p?.qty) || 0 }))
    .filter((p) => kitFabricKindMeta(p.kind) && p.qty > 0);
}

// Every cloth part one of this item brings: its own kitFabric, plus that of any kit nested inside it (subItems, × the
// part's qty; depth-capped and cycle-safe). Each: { kind, colour, qty, kitName }.
export function kitFabricPartsOf(item, byId, depth = 0, seen = new Set(), subsIn = null) {
  if (!item || depth > 3 || seen.has(item.id)) return [];
  const seen2 = new Set(seen).add(item.id);
  const own = kitFabricOf(item).map((p) => ({ ...p, kitName: item.name || "" }));
  const subs = Array.isArray(subsIn) ? subsIn : (Array.isArray(item.subItems) ? item.subItems : []);
  const nested = subs.flatMap((s) => {
    const sub = s?.itemId ? byId?.get?.(s.itemId) : null;
    const m = Number(s?.qty) || 0;
    if (!sub || !(m > 0)) return [];
    return kitFabricPartsOf(sub, byId, depth + 1, seen2).map((p) => ({ ...p, qty: round3(p.qty * m) }));
  });
  return [...own, ...nested];
}
// The same for a Build element: its per-deal kit parts (el.kitOverrides) stand in for the kit's own when set.
export const kitFabricPartsOfElement = (el, byId) =>
  kitFabricPartsOf(byId?.get?.(el?.invId), byId, 0, new Set(), Array.isArray(el?.kitOverrides) ? el.kitOverrides : null);

// The colour this element uses for part i: the salesperson's pick, else the kit's default.
export const kitFabricColourOf = (el, part, i) => String(el?.kitFabricColour?.[i] || "").trim() || part.colour || "";

// One zone's kit cloth: every element whose inventory item carries kitFabric, × the element's qty, merged by kind + colour.
// FOC elements (already at the venue) and qty 0 are skipped. Returns [{ kind, colour, qty, inKit: true, fromKit }].
export function kitFabricRowsOfZone(elements, inventory) {
  const byId = new Map((inventory || []).map((i) => [i?.id, i]));
  const out = new Map();
  (Array.isArray(elements) ? elements : []).forEach((el) => {
    if (!el?.invId || isFoc(el)) return;
    const n = Number(el.qty) || 0;
    if (!(n > 0)) return;
    const name = byId.get(el.invId)?.name || "";
    kitFabricPartsOfElement(el, byId).forEach((part, i) => {
      const colour = kitFabricColourOf(el, part, i);
      const key = `${part.kind}|${colour.toLowerCase()}`;
      const cur = out.get(key);
      if (cur) { cur.qty = round3(cur.qty + part.qty * n); if (!cur.fromKit.split(", ").includes(name)) cur.fromKit += `, ${name}`; }
      else out.set(key, { kind: part.kind, colour, qty: round3(part.qty * n), inKit: true, fromKit: name });
    });
  });
  return [...out.values()];
}

// The whole zoneConfig with each zone's kitFabric brought in line with its elements. Returns the SAME object when
// nothing changed (so a sync effect can skip the state write), else a new zoneConfig.
export function syncKitFabricIntoZoneConfig(zoneConfig, zoneElements, inventory) {
  const zc = zoneConfig || {};
  const keys = new Set([...Object.keys(zc), ...Object.keys(zoneElements || {})]);
  let next = null;
  keys.forEach((zk) => {
    const rows = kitFabricRowsOfZone(zoneElements?.[zk], inventory);
    const have = Array.isArray(zc[zk]?.kitFabric) ? zc[zk].kitFabric : [];
    if (!rows.length && !have.length) return;
    if (JSON.stringify(rows) === JSON.stringify(have)) return;
    if (!next) next = { ...zc };
    if (rows.length) next[zk] = { ...(zc[zk] || {}), kitFabric: rows };
    else { const { kitFabric: _drop, ...rest } = zc[zk] || {}; next[zk] = rest; }
  });
  return next || zc;
}
