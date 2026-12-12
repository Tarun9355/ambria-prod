// Fabric Stock cloth carried by an inventory KIT (owner ask 2026-12-04: "Buffet table Masking" takes 1.25 kg of
// cloth). IMS's kit editor sets only HOW MUCH, per ONE kit (item.kitFabric: [{ qty }], owner pick: one qty, in kg).
// The cloth is ALWAYS Liza (owner ask 2026-12-04: no Masking / Velvet option for a kit's cloth); only its colour is the
// salesperson's choice in Studio Build, per element (el.kitFabricColour: { [partIndex]: colour }). An older
// el.kitFabricKind / stored kind is ignored. withKitFabricFns works out each zone's kitCloth (rows tagged inKit: true) when a plan is READ. The plans
// (dealFabricPlan, IMS eventPlans fabricEntriesOf -> fabricGroups: Fabric block / shortfall / auto-PO / Dept Book) read
// it as its OWN entry, apart from the zone's truss: a FOC or ♻ Repeat truss never hides a kit's cloth, and it is never
// billed (not in pricing.js looseFabricRows) - the cloth is in the kit's own rate (owner pick: "Rate mein shamil").

import { isFoc } from "./foc.js";
import { anchorsForPaletteByMaterial, fuzzyColourMatch } from "./pricing.js";

export const KIT_FABRIC_KINDS = [
  { key: "liza", label: "Liza", stockKey: "lizaStock", qtyField: "stockKg" },
  { key: "masking", label: "Masking", stockKey: "maskingStock", qtyField: "stockPieces" },
  { key: "curtain", label: "Curtain", stockKey: "curtainStock", qtyField: "stockPieces" },
];
export const KIT_FABRIC_UNIT = "kg";
export const KIT_FABRIC_KIND = "liza";
export const kitFabricKindMeta = (kind) => KIT_FABRIC_KINDS.find((k) => k.key === kind) || null;

const round3 = (n) => Math.round(n * 1000) / 1000;

// The kit's own cloth parts, cleaned: qty > 0 only, always Liza. A stored colour (older rows) is only the default.
export function kitFabricOf(item) {
  const raw = Array.isArray(item?.kitFabric) ? item.kitFabric : [];
  return raw
    .map((p) => ({ kind: KIT_FABRIC_KIND, colour: String(p?.colour || "").trim(), qty: Number(p?.qty) || 0 }))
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

// Which cloth / colour this element uses for part i: always Liza; the salesperson's colour, else the stored default. A
// colour picked back when a kit's cloth could be Masking / Curtain belongs to that cloth's stock, so it is not reused.
export const kitFabricKindOf = () => KIT_FABRIC_KIND;
// The kit cloth's default colour: the function's Fabric Palette (the "Master" fabric colours) - its first colour used for
// Liza, as the Liza Fabric Stock names it (owner ask 2026-12-05: a Buffet table Masking added gets a Master Liza colour
// on its own; with two Master Liza colours, either one - the first). "" when no Master Liza colour is in Liza stock.
// palette: the function's palette string (Studio fn.fnPalette / clientPalette, IMS functionsDetail[].fabricPalette);
// catalogue: named palette presets (imsPaletteCatalogue; [] where not loaded); lizaStock: trussInv.lizaStock.
export function kitDefaultColour(palette, catalogue, lizaStock) {
  if (!palette) return "";
  const anchors = (anchorsForPaletteByMaterial(catalogue || [], palette, KIT_FABRIC_KIND) || [])
    .map((a) => String(a && typeof a === "object" ? a.name || "" : a || "").trim()).filter(Boolean);
  if (!anchors.length) return "";
  // the SAME pick the truss's own Liza makes from the palette (pricing.js autoFillFabricAllocation): per Master colour, the
  // stock colour matching it with the most stock - so a function's kit cloth and truss Liza land on one colour (testing agent 2026-12-05)
  const stock = (Array.isArray(lizaStock) ? lizaStock : []).filter((r) => r && r.colour);
  // ...and like it, an exact colour name wins first ("Gold" is Gold, not the bigger "Rose Gold" - browser QA 2026-12-12)
  const nameKey = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const a of anchors) {
    let best = null;
    const exact = stock.filter((r) => nameKey(r.colour) === nameKey(a));
    for (const r of (exact.length ? exact : stock)) {
      if (!fuzzyColourMatch(a, String(r.colour))) continue;
      const have = Number(r.stockKg) || 0;
      if (!best || have > best.have) best = { colour: String(r.colour).trim(), have };
    }
    if (best) return best.colour;
  }
  return ""; // no Master colour IMS stocks as Liza (or a bare "Custom" palette): left for the salesperson to pick
}

// The colour of cloth part i: the salesperson's pick, else the function's Master (Fabric Palette) Liza colour, else a
// colour IMS stored on the kit. dflt: kitDefaultColour(...) for the element's function.
export const kitFabricColourOf = (el, part, i, dflt = "") => {
  const oldKind = el?.kitFabricKind?.[i];
  if (oldKind && oldKind !== KIT_FABRIC_KIND) return dflt || part.colour || "";
  return String(el?.kitFabricColour?.[i] || "").trim() || dflt || part.colour || "";
};

// One zone's kit cloth: every element whose inventory item carries kitFabric, × the element's qty, merged by kind + colour.
// FOC elements (already at the venue) and qty 0 are skipped. Returns [{ kind, colour, qty, inKit: true, fromKit }].
export function kitFabricRowsOfZone(elements, inventory, dflt = "") {
  const byId = new Map((inventory || []).map((i) => [i?.id, i]));
  const out = new Map();
  (Array.isArray(elements) ? elements : []).forEach((el) => {
    if (!el?.invId || isFoc(el)) return;
    const n = Number(el.qty) || 0;
    if (!(n > 0)) return;
    const name = byId.get(el.invId)?.name || "";
    kitFabricPartsOfElement(el, byId).forEach((part, i) => {
      const kind = kitFabricKindOf(el, part, i);
      const colour = kitFabricColourOf(el, part, i, dflt);
      const key = `${kind}|${colour.toLowerCase()}`;
      const cur = out.get(key);
      if (cur) { cur.qty = round3(cur.qty + part.qty * n); if (!cur.fromKit.split(", ").includes(name)) cur.fromKit += `, ${name}`; if (!cur.kitIds.includes(el.invId)) cur.kitIds.push(el.invId); }
      else out.set(key, { kind, colour, qty: round3(part.qty * n), inKit: true, fromKit: name, kitIds: [el.invId] });
    });
  });
  return [...out.values()];
}

// The whole zoneConfig with each zone's kitFabric brought in line with its elements. Returns the SAME object when
// nothing changed (so a sync effect can skip the state write), else a new zoneConfig.
export function syncKitFabricIntoZoneConfig(zoneConfig, zoneElements, inventory, dflt = "") {
  const zc = zoneConfig || {};
  const keys = new Set([...Object.keys(zc), ...Object.keys(zoneElements || {})]);
  let next = null;
  keys.forEach((zk) => {
    const rows = kitFabricRowsOfZone(zoneElements?.[zk], inventory, dflt);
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
// defaultColourOf(fn): that function's kit cloth default colour (kitDefaultColour) - optional.
export function withKitFabricFns(fns, inventory, zonesKey = "zoneConfig", elementsKey = "zoneElements", defaultColourOf = null) {
  if (!Array.isArray(fns) || !Array.isArray(inventory) || !inventory.length) return fns;
  return fns.map((fn) => {
    if (!fn || typeof fn !== "object") return fn;
    const zones = syncKitFabricIntoZoneConfig(fn[zonesKey], fn[elementsKey], inventory, typeof defaultColourOf === "function" ? defaultColourOf(fn) || "" : "");
    return zones === fn[zonesKey] ? fn : { ...fn, [zonesKey]: zones };
  });
}
// The same for an IMS event order (sel.functionsDetail).
// lizaStock: trussInv.lizaStock, for the Master (fabricPalette) default colour.
export function withKitFabricEvent(sel, inventory, lizaStock = null) {
  const fd = sel?.functionsDetail;
  const next = withKitFabricFns(fd, inventory, "zones", "elements", (fn) => kitDefaultColour(fn?.fabricPalette || "", [], lizaStock));
  return next === fd ? sel : { ...sel, functionsDetail: next };
}

// Which department a kit's own line files under in Deal Check's department split (deptInventory -> Dept Ops / Dept Book).
// A kit carrying Fabric Stock cloth whose own category puts it under Fabric (Buffet table Masking: FOOD CANOPY FABRIC)
// files under its MAIN part's department instead (the part with the highest rate per piece - the Buffee Table ->
// Furniture), owner ask 2026-12-04: its cloth already shows in the Fabric block's Liza; the kit line itself (table + batta)
// must not also sit in the Fabric list. Anything else: null (the caller keeps its own department).
// parts: [{ ci, total }] (Deal Check's components); deptOfInv(item) -> department name.
export function kitClothHomeDept(item, parts, deptOfInv) {
  if (!kitFabricOf(item).length || deptOfInv(item) !== "Fabric") return null;
  // the MAIN part is the one with the highest rate per piece - the Buffee Table (₹50), not 15 Batta (₹7 each, ₹105 in all,
  // which sent the kit to Tenting - owner check 2026-12-05); a tie goes to the bigger total
  const unitOf = (p) => (Number(p.unit) > 0 ? Number(p.unit) : (Number(p.qty) > 0 ? (Number(p.total) || 0) / Number(p.qty) : Number(p.total) || 0));
  const main = (Array.isArray(parts) ? parts : []).filter((p) => p?.ci)
    .reduce((best, p) => {
      if (!best) return p;
      const u = unitOf(p), bu = unitOf(best);
      return u > bu || (u === bu && (Number(p.total) || 0) > (Number(best.total) || 0)) ? p : best;
    }, null);
  const d = main ? deptOfInv(main.ci) : null;
  return d && d !== "Fabric" ? d : null;
}
