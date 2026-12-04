// Fabric Stock cloth carried by an inventory KIT (owner ask 2026-12-04: "Buffet table Masking" takes 1.25 kg of
// cloth). IMS's kit editor sets only HOW MUCH, per ONE kit (item.kitFabric: [{ qty }], owner pick: one qty, in kg).
// Which cloth (Liza / Masking / Curtain) and its colour are the salesperson's choice in Studio Build, per element
// (el.kitFabricKind / el.kitFabricColour: { [partIndex]: value }); the same number is counted whichever cloth is
// picked. withKitFabricFns works out each zone's kitCloth (rows tagged inKit: true) when a plan is READ. The plans
// (dealFabricPlan, IMS eventPlans fabricEntriesOf -> fabricGroups: Fabric block / shortfall / auto-PO / Dept Book) read
// it as its OWN entry, apart from the zone's truss: a FOC or ♻ Repeat truss never hides a kit's cloth, and it is never
// billed (not in pricing.js looseFabricRows) - the cloth is in the kit's own rate (owner pick: "Rate mein shamil").

import { isFoc } from "./foc.js";

export const KIT_FABRIC_KINDS = [
  { key: "liza", label: "Liza", stockKey: "lizaStock", qtyField: "stockKg" },
  { key: "masking", label: "Masking", stockKey: "maskingStock", qtyField: "stockPieces" },
  { key: "curtain", label: "Curtain", stockKey: "curtainStock", qtyField: "stockPieces" },
];
export const KIT_FABRIC_UNIT = "kg";
export const DEFAULT_KIT_FABRIC_KIND = "masking";
export const kitFabricKindMeta = (kind) => KIT_FABRIC_KINDS.find((k) => k.key === kind) || null;

const round3 = (n) => Math.round(n * 1000) / 1000;

// The kit's own cloth parts, cleaned: qty > 0 only. kind / colour stay as stored (older rows may carry them) and act
// only as the default until the salesperson picks.
export function kitFabricOf(item) {
  const raw = Array.isArray(item?.kitFabric) ? item.kitFabric : [];
  return raw
    .map((p) => ({ kind: kitFabricKindMeta(p?.kind) ? p.kind : DEFAULT_KIT_FABRIC_KIND, colour: String(p?.colour || "").trim(), qty: Number(p?.qty) || 0 }))
    .filter((p) => p.qty > 0);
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

// Which cloth / colour this element uses for part i: the salesperson's pick, else the stored default.
export const kitFabricKindOf = (el, part, i) => (kitFabricKindMeta(el?.kitFabricKind?.[i]) ? el.kitFabricKind[i] : part.kind);
export const kitFabricColourOf = (el, part, i) => String(el?.kitFabricColour?.[i] || "").trim() || (kitFabricKindOf(el, part, i) === part.kind ? part.colour : "") || "";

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
      const kind = kitFabricKindOf(el, part, i);
      const colour = kitFabricColourOf(el, part, i);
      const key = `${kind}|${colour.toLowerCase()}`;
      const cur = out.get(key);
      if (cur) { cur.qty = round3(cur.qty + part.qty * n); if (!cur.fromKit.split(", ").includes(name)) cur.fromKit += `, ${name}`; }
      else out.set(key, { kind, colour, qty: round3(part.qty * n), inKit: true, fromKit: name });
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
    const have = Array.isArray(zc[zk]?.kitCloth) ? zc[zk].kitCloth : [];
    if (!rows.length && !have.length) return;
    if (JSON.stringify(rows) === JSON.stringify(have)) return;
    if (!next) next = { ...zc };
    if (rows.length) next[zk] = { ...(zc[zk] || {}), kitCloth: rows };
    else { const { kitCloth: _drop, ...rest } = zc[zk] || {}; next[zk] = rest; }
  });
  return next || zc;
}

// Worked out when READ, never saved into the deal (a write to zoneConfig marked booked deals as edited and missed every
// function not opened in Build since - testing agent 2026-12-04). Every function's zones get their kitFabric from its own
// elements + the live inventory; with no inventory loaded the functions are returned untouched.
// zonesKey / elementsKey: "zoneConfig"/"zoneElements" in Studio (collectAllFunctionData), "zones"/"elements" in IMS (functionsDetail).
export function withKitFabricFns(fns, inventory, zonesKey = "zoneConfig", elementsKey = "zoneElements") {
  if (!Array.isArray(fns) || !Array.isArray(inventory) || !inventory.length) return fns;
  return fns.map((fn) => {
    if (!fn || typeof fn !== "object") return fn;
    const zones = syncKitFabricIntoZoneConfig(fn[zonesKey], fn[elementsKey], inventory);
    return zones === fn[zonesKey] ? fn : { ...fn, [zonesKey]: zones };
  });
}
// The same for an IMS event order (sel.functionsDetail).
export function withKitFabricEvent(sel, inventory) {
  const fd = sel?.functionsDetail;
  const next = withKitFabricFns(fd, inventory, "zones", "elements");
  return next === fd ? sel : { ...sel, functionsDetail: next };
}
