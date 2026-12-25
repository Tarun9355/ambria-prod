// ── WHAT A DEPARTMENT LOADS ON TRUCKS ── (moved out of DepartmentOpsTab.jsx 2026-11-26 so the Site page reads the SAME list)
// Planning (Dept Ops) builds each department's to-load list from Deal Check's department snapshot (deptInventory[dept]): a kit as
// its shell plus the parts that are this department's, a kit's flower recipe parts, Floral's artificial items mapped for mandi
// flowers (worked out live), Fabric folded to one line per fabric colour, and less what already stands at the venue (fixed /
// Repeat / FOC). Truck loads are keyed by truckKeyOf. The Site page's Receiving used to work "need" out on its own from Studio's
// functions list, and disagreed with Planning in many ways (owner's QA audit 2026-11-26: summed functions where Planning loads
// the peak, kits within kits, platform/carpet/print lines missing, mapped items "need 0", a kit part counted twice...). Both now
// call these functions, so the two cannot drift apart again.
import { isLiveBlockStatus, blockEntryQty } from "./liveBlocks";
import { TRUCK_EXTRA_SRC } from "./truckExtraBlocks";
import { fnFromDetail } from "./liveFloralPlan";
import { reqByDateFrom } from "../studio/soldBlocksPlan";
import { choiceSwapsOf, splitRowsByChoice } from "./choiceStock.js";
import { buildFabricGroups, foldFabricLines } from "./fabricGroups";
import { atVenueByRow } from "./atVenue";
import { isStandingPart } from "../repeatGuard.js";
import { PLATFORM_PIECE_PREFIX, platformPieceLabel } from "./platformLoadRows.js";
import { applyTrussPlanEdits, hasTrussPlanEdits } from "./trussPlanEdits";
import { LEGACY_PLATFORM_SUPPORT_KEY, PLATFORM_SUPPORT_NAME } from "./platformRisers.js";

// One id -> item index per inventory list (the list is replaced, never mutated, when it changes), so looking items up row by row
// is not a scan of 600+ items each time (owner's QA audit 2026-11-26: the Site page did that for every row).
const invIndex = new WeakMap();
const itemById = (inventory, id) => {
  if (!Array.isArray(inventory) || id == null) return null;
  let m = invIndex.get(inventory);
  if (!m) { m = new Map(inventory.filter(Boolean).map((i) => [String(i.id), i])); invIndex.set(inventory, m); }
  return m.get(String(id)) || null;
};

// A load line's truck key: "inv:<id>" (a kit part "inv:<id>@<kit name>"), else "nm:<name>" (with "|<photo>" when it has one, so two
// colours of one material never share a load).
// A Platform piece row (platformLoadRows.js's expandPooledPlatformRow/platformPieceCatalog) keys by
// its own stable Platform Config row id, in a namespace of its own ("plat:") - never "nm:" (which
// would collide across two differently-sized rows sharing a label) and never "inv:" (it has no real
// inventory id at all). Checked first, ahead of every other branch.
export const truckKeyOf = (it) => it.platformPieceId ? "plat:" + it.platformPieceId : it.invId ? "inv:" + it.invId + (it.kitOf ? "@" + String(it.kitOf).toLowerCase() : "") : "nm:" + String(it.name || "").trim().toLowerCase() + (it.photo ? "|" + it.photo : "");

// Mapping flowers' artificial items, whole event, one row each: Floral's Inventory blocked list and truck list show them — stock to
// pull and load, at no extra ₹ here (their cost is already inside the artificial total), so stockOnly like the artificial rows.
// Pieces are counted the way Studio's reconcile RESERVES them (reqByDateFrom, lib/studio/soldBlocksPlan): functions on the same date
// at the same venue share one set (max), different venues / dates add up — the peak date is the row's qty.
export function mappedStockRowsOf(liveFloral, sel, inventory) {
  const byItem = new Map();
  const reqByFnIdx = {};
  const costByFnIdx = {};
  Object.entries(liveFloral?.floralDetail || {}).forEach(([fnKey, fd]) => (fd?.art?.mapped || []).forEach((m) => {
    if (!m.mappedItemId || !(m.pcs > 0)) return;
    const cur = byItem.get(m.mappedItemId) || { pcs: 0, pcsExact: 0, cost: 0, forNames: new Set() };
    cur.pcs += m.pcs; cur.pcsExact += Number(m.pcsExact) || m.pcs; cur.cost += Number(m.cost) || 0;
    String(m.realFlowerName || "").split(", ").forEach(n => n && cur.forNames.add(n));
    byItem.set(m.mappedItemId, cur);
    const slot = reqByFnIdx[fnKey] || (reqByFnIdx[fnKey] = {});
    slot[m.mappedItemId] = (slot[m.mappedItemId] || 0) + m.pcs;
    const cs = costByFnIdx[fnKey] || (costByFnIdx[fnKey] = {});
    cs[m.mappedItemId] = (cs[m.mappedItemId] || 0) + (Number(m.cost) || 0);
  }));
  const fnsForReq = (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).map((f, i) => fnFromDetail(f, i)).filter(Boolean);
  const byDate = reqByDateFrom(fnsForReq, reqByFnIdx);
  const peak = {};
  Object.values(byDate).forEach((slot) => Object.entries(slot).forEach(([id, q]) => { peak[id] = Math.max(peak[id] || 0, q); }));
  const out = [];
  byItem.forEach((v, id) => {
    const item = itemById(inventory, id);
    if (!item) return;
    const qty = peak[id] > 0 ? peak[id] : v.pcs; // a function with no date can't be bucketed — its own count stands
    // Each function's own pieces (owner report 2026-12-16: "function ki dates pe kyu ni dikhata ye swapped item ??? all mai dikha
    // deta hai bas"). Keyed by the function's fnIdx like Deal Check's byFn, so Planning's date columns and a one-function view read
    // them; with no byFn the row had a total only, blank dates, and vanished when one function was picked. total stays 0 (the ₹ is
    // inside the artificial total); infoTotal is that function's share of it, for the one-function view.
    const byFn = {};
    Object.entries(reqByFnIdx).forEach(([k, slot]) => {
      const n = Number(slot[id]) || 0;
      if (n > 0) byFn[String(k)] = { qty: n, rentalQty: n, total: 0, infoTotal: Math.round(Number(costByFnIdx[k]?.[id]) || 0) };
    });
    out.push({ id: "mapped:" + id, invId: id, name: item.name, photo: item.img || (Array.isArray(item.photoUrls) && item.photoUrls[0]) || "", qty, rentalQty: qty, unit: 0, total: 0, sub: item.subCat || item.subcategory || "", qtyUnit: "", stockOnly: true, byFn: Object.keys(byFn).length ? byFn : null, mappedFor: [...v.forNames].filter(Boolean).join(", "),
      // shown on the row for reference but NOT in total/unit, so the blocked total never counts it — it is already inside Floral's artificial total
      infoRate: v.pcsExact > 0 ? Math.round((v.cost / v.pcsExact) * 100) / 100 : 0, infoTotal: Math.round(v.cost) });
  });
  return out;
}

// A kit's row carries ALL of its parts, but each part belongs to a department of its own (and Deal Check already files it there as a
// `fromKit` row). So a department's kit lists only the parts that are that department's: a part whose department cannot be told stays,
// and so does one no other department holds as its own row (never lost from every list).
export function kitPartOfDeptOf({ sel, inventory, catToDept }) {
  return (cp, kitName, d0) => {
    const ci = cp?.imsId ? itemById(inventory, cp.imsId) : null;
    const d = catToDept((ci && (ci.cat || ci.category)) || cp?.sub || "");
    if (!d || d === d0) return true;
    const kn = String(kitName || "").trim().toLowerCase(), pn = String(cp?.name || "").trim().toLowerCase();
    const heldElsewhere = (Array.isArray(sel?.deptInventory?.[d]) ? sel.deptInventory[d] : []).some(r => String(r?.fromKit || "").trim().toLowerCase() === kn
      && ((cp?.imsId && r?.imsId && String(r.imsId) === String(cp.imsId)) || String(r?.name || "").trim().toLowerCase() === pn));
    return !heldElsewhere;
  };
}

// What of a kit row's ₹ is billed under another department: Deal Check keeps the whole kit price on the kit's line and ALSO files each
// part of another department as that department's own `fromKit` row with its share (dealcheck/DealCheckOverlay.jsx's dept split), so the
// kit's department counted those parts a second time - Kamal's Floral list held Rs2,240 of Lighting's lamps inside its console kits, shown
// as "extra in list" (QA RC-311, 2026-12-25). Each other department's row counted once, at the share it carries there.
// Returns { value, names } - value 0 when every part is the kit department's own.
export function kitPartsElsewhereOf({ sel, inventory, catToDept }) {
  return (x, d0) => {
    const comps = Array.isArray(x?.components) ? x.components : [];
    if (!x?.isKit || !comps.length) return { value: 0, names: [] };
    const kn = String(x.name || "").trim().toLowerCase();
    const seen = new Set();
    let value = 0;
    const names = [];
    comps.forEach((cp) => {
      const ci = cp?.imsId ? itemById(inventory, cp.imsId) : null;
      const d = catToDept((ci && (ci.cat || ci.category)) || cp?.sub || "");
      if (!d || d === d0) return;
      const pn = String(cp?.name || "").trim().toLowerCase();
      (Array.isArray(sel?.deptInventory?.[d]) ? sel.deptInventory[d] : []).forEach((r) => {
        if (!r || seen.has(r) || String(r.fromKit || "").trim().toLowerCase() !== kn) return;
        if (!((cp?.imsId && r.imsId && String(r.imsId) === String(cp.imsId)) || String(r.name || "").trim().toLowerCase() === pn)) return;
        seen.add(r);
        value += Number(r.total) || 0;
        if (!names.includes(r.name)) names.push(r.name);
      });
    });
    return { value: Math.round(value), names };
  };
}

// What one item has reserved for THIS event at its busiest date (live entries, not added on a truck). Blocks are kept one entry per date,
// and the same pieces serve every date, so adding the dates up counted them once per day (site audit 2026-11-27: 10 chairs on 3 dates
// read "need 30"). The same rule mappedStockRowsOf uses.
export function peakEventQty(arr, eventId) {
  const byDate = new Map();
  (arr || []).forEach((b) => {
    if (!b || b.eventId !== eventId || !isLiveBlockStatus(b) || b.source === TRUCK_EXTRA_SRC) return;
    const k = String(b.date || "");
    byDate.set(k, (byDate.get(k) || 0) + blockEntryQty(b));
  });
  let peak = 0;
  byDate.forEach((q) => { if (q > peak) peak = q; });
  return peak;
}

// Items reserved for THIS event in the blocks ledger (live, not added on a truck) that Deal Check's snapshot does not list anywhere -
// in any department, as a kit part or a mapped piece. Owner report 2026-11-26 (Neel Vashisht, 27 Nov): 45 Floral items were blocked
// but Planning showed only the two artificial rows Deal Check sent, so the rest were invisible. Listed as `blockedOnly` rows with no
// money (Deal Check never priced them), so nothing reserved is hidden.
export function blockedNotInSnapshot(d, { sel, inventory, blocks, catToDept, mappedStockRows = [] }) {
  if (!sel || !blocks) return [];
  const known = new Set();
  Object.values(sel?.deptInventory || {}).forEach((rows) => (Array.isArray(rows) ? rows : []).forEach((x) => {
    if (x?.imsId) known.add(String(x.imsId));
    (Array.isArray(x?.components) ? x.components : []).forEach((c) => { if (c?.imsId) known.add(String(c.imsId)); });
    (Array.isArray(x?.parts) ? x.parts : []).forEach((c) => { if (c?.imsId) known.add(String(c.imsId)); });
  }));
  (mappedStockRows || []).forEach((m) => { if (m?.invId) known.add(String(m.invId)); });
  // A design Planning decided in place of sales' 1st (lib/ims/choiceStock): the stock now sits on it, but Deal Check's line for the
  // element is still the 1st design - shown under the decided design's name (elementPlan choiceNotesForRows) - so it is that line, not a
  // stray block "not in Deal Check", and is never listed twice.
  choiceSwapsOf(sel?.functionsDetail, sel?.deptOps?.Fabric?.itemChoice).forEach((s) => { if (s.to) known.add(String(s.to)); });
  // A kit inside a kit (Vedi -> Mattress -> Booster Cover): Studio's reconcile reserves every level (walkKitUnits), but Deal Check sends
  // the inner kit as one line with no parts ("Mattress · 0 parts"), so its parts read "not in Deal Check" though the deal needs them
  // (owner report 2026-12-02, Simran: Booster Cover / Bed Sheet of the Mattress, Table Top / underlay of the Fabric Cocktail Table).
  // Each part reachable from a kit the snapshot does list is named with that kit - still listed (it is loaded), not flagged as stray.
  const partOf = new Map(); // part id -> the kit (on the list) it comes from
  const walk = (kitId, kitName, depth) => {
    if (depth > 4) return;
    const kit = itemById(inventory, kitId);
    (Array.isArray(kit?.subItems) ? kit.subItems : []).forEach((si) => {
      const pid = si?.itemId != null ? String(si.itemId) : "";
      if (!pid || partOf.has(pid)) return;
      partOf.set(pid, kitName);
      walk(pid, kitName, depth + 1);
    });
  };
  known.forEach((id) => { const k = itemById(inventory, id); if (Array.isArray(k?.subItems) && k.subItems.length) walk(id, k.name || id, 0); });
  const out = [];
  Object.entries(blocks || {}).forEach(([itemId, arr]) => {
    if (known.has(String(itemId))) return;
    const qty = peakEventQty(arr, sel.id);
    if (qty <= 0) return;
    const item = itemById(inventory, itemId);
    if (!item || catToDept(item.cat || item.category) !== d) return;
    out.push({ id: "blk:" + itemId, invId: itemId, name: item.name, photo: item.img || (Array.isArray(item.photoUrls) && item.photoUrls[0]) || "", qty, rentalQty: qty, unit: 0, total: 0,
      sub: item.subCat || item.subcategory || "", blockedOnly: true, ...(partOf.has(String(itemId)) ? { partOfKit: partOf.get(String(itemId)) } : {}) });
  });
  return out.sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
}

// GROUPED view (kit as one line + its components): Deal Check's snapshot when synced, else the event's live blocks in the ledger.
// Tenting with opts.trussZones (lib/ims/eventPlans' trussPlanOf()) + opts.trussInv: a pillar / beam change made in Dept Ops' Truss plan
// moves the truss lines too (lib/ims/trussPlanEdits, owner ask 2026-12-02) - Planning's list, trucks, challans, PDF and Site all read this.
export function blockedGroupedFor(d, opts) {
  const rows = blockedGroupedForSnapPlusExtra(d, opts);
  const tp = opts?.sel?.deptOps?.Tenting?.trussPlan;
  if (d !== "Tenting" || !opts?.trussZones || !hasTrussPlanEdits(tp)) return rows;
  try { return applyTrussPlanEdits(rows, { zones: opts.trussZones, trussPlan: tp, trussInv: opts.trussInv }); }
  catch (e) { console.warn("[deptLoadList] truss plan edits", e); return rows; }
}

function blockedGroupedForSnapPlusExtra(d, opts) {
  const base = blockedGroupedForSnap(d, opts);
  const snapD = opts?.sel?.deptInventory && Array.isArray(opts.sel.deptInventory[d]) ? opts.sel.deptInventory[d] : null;
  // only when the list came from Deal Check's snapshot - without one the list already is the event's blocks
  if (!(snapD && snapD.length)) return base;
  const extra = blockedNotInSnapshot(d, opts || {});
  return extra.length ? [...base, ...extra] : base;
}

function blockedGroupedForSnap(d, { sel, inventory, blocks, catToDept, mappedStockRows = [], swaps = new Map() }) {
  if (!sel) return [];
  const kitPartOfDept = kitPartOfDeptOf({ sel, inventory, catToDept });
  const snapD = (sel?.deptInventory && Array.isArray(sel.deptInventory[d])) ? sel.deptInventory[d] : null;
  if (snapD && snapD.length) {
    // a kit line carries only its own department's part of the price: the parts another department lists as its own come off (kitPartsElsewhereOf)
    const partsElse = kitPartsElsewhereOf({ sel, inventory, catToDept });
    const elseOf = new Map(snapD.map((x) => [x, partsElse(x, d)]));
    // fromKit carried through from the snapshot: Deal Check splits a kit's parts across departments by each part's own category, so a
    // row can be a component of a kit owned by another department. It is the only record of that parent.
    // A production / buying row names the inventory item it is modelled on (imsId = its reference), but it is a different thing - made or
    // bought - so it is never keyed as that rented item (site audit 2026-11-27: "Chairs need 60" = 50 rented + 10 production under one
    // line). Platform (sqft) and Batta (running ft incl. buffer) came with no unit, so "need 448" read as pieces.
    const unitOf = (x) => x.qtyUnit || (/^platform$/i.test(String(x.name || "").trim()) ? "sqft" : /^batta$/i.test(String(x.name || "").trim()) ? "rft" : "");
    const rows = snapD.map((x, i) => ({ id: x.name + i, invId: x.prodOrBuy ? null : (x.imsId || null), refInvId: x.prodOrBuy ? (x.imsId || null) : null, name: x.name, photo: x.photo || "", qty: x.qty || 0, rentalQty: x.rentalQty != null ? x.rentalQty : (x.qty || 0), byFn: x.byFn || null, calc: x.calc || null, unit: x.unit || 0, total: Math.max(0, (x.total || 0) - elseOf.get(x).value), ...(elseOf.get(x).value > 0 ? { partsElsewhere: elseOf.get(x).value, partsElsewhereNames: elseOf.get(x).names } : {}), sub: x.sub || "", isKit: !!x.isKit, fromKit: x.fromKit || null, components: Array.isArray(x.components) ? x.components.filter(cp => kitPartOfDept(cp, x.name, d)) : null, kitPartsTotal: Array.isArray(x.components) ? x.components.filter(cp => kitPartOfDept(cp, x.name, d)).reduce((t, c) => t + (Number(c.total) || 0), 0) : 0, recipeParts: Array.isArray(x.recipeParts) ? x.recipeParts : null, shortQty: x.shortQty || 0, shortCost: x.shortCost || 0, outOfStock: !!x.outOfStock, prodOrBuy: x.prodOrBuy || null, isSwapped: swaps.has(x.name), swappedFrom: swaps.get(x.name)?.swappedFrom || null, qtyUnit: unitOf(x), parts: Array.isArray(x.parts) ? x.parts : null, foc: !!x.foc, fnIdx: x.fnIdx ?? null, platformRiser: !!x.platformRiser, riserUnmapped: !!x.riserUnmapped }));
    // Every truss piece together, then Batta, then Platform (owner ask 2026-12-02), then the rest; inside each: short items first,
    // then Production/Buying, then everything else. FOC last of all. Stable within each group.
    const rank = (it) => (it.shortQty > 0 ? 0 : it.prodOrBuy ? 1 : 2);
    // A design Planning decided in place of sales' 1st: its pieces are a line of their own, the 1st design's line keeps the rest - the
    // stock, the trucks and the challan all follow what is really loaded (lib/ims/choiceStock splitRowsByChoice)
    const splitRows = splitRowsByChoice(rows, choiceSwapsOf(sel?.functionsDetail, sel?.deptOps?.Fabric?.itemChoice), (id) => itemById(inventory, id));
    const sorted = splitRows.sort((a, b) => (a.foc - b.foc) || (structureGroupOf(a) - structureGroupOf(b)) || (rank(a) - rank(b)));
    if (d !== "Floral" || !mappedStockRows.length) return sorted;
    // The same item already on the list in its own right is ONE row: qty to load = both together, while ₹ stays the item's own line.
    const standalone = [];
    let merged = sorted;
    mappedStockRows.forEach((m) => {
      const k = merged.findIndex((r) => r.invId && String(r.invId) === String(m.invId) && !r.isKit && !r.fromKit && !r.stockOnly && !r.mappedPart);
      if (k < 0) { standalone.push(m); return; }
      const r = merged[k];
      const own = Number(r.rentalQty ?? r.qty) || 0;
      // the mapped pieces join the line's own per-function record (qty only - the ₹ stays the line's own), so its dates carry them too
      let byFn = r.byFn;
      if (r.byFn && m.byFn) {
        byFn = { ...r.byFn };
        Object.entries(m.byFn).forEach(([key, f]) => {
          const cur = byFn[key] || { qty: 0, rentalQty: 0, total: 0 };
          byFn[key] = { ...cur, qty: (Number(cur.qty) || 0) + f.qty, rentalQty: (Number(cur.rentalQty ?? cur.qty) || 0) + f.qty };
        });
      }
      merged = merged.map((x, j) => j !== k ? x : { ...r, byFn, qty: (Number(r.qty) || 0) + m.qty, rentalQty: own + m.qty, billQty: own, mappedFor: m.mappedFor, mappedPart: { qty: m.qty, infoRate: m.infoRate, infoTotal: m.infoTotal, mappedFor: m.mappedFor } });
    });
    if (!standalone.length) return merged;
    // Right under the "Artificial flowers / greens" rows; at the end when this event has no such row.
    const isArtRow = (it) => /^artificial (flowers|greens)$/i.test(String(it.name || "").trim());
    let at = -1;
    merged.forEach((it, i) => { if (isArtRow(it)) at = i; });
    if (at < 0) return [...merged, ...standalone];
    return [...merged.slice(0, at + 1), ...standalone, ...merged.slice(at + 1)];
  }
  const out = [];
  Object.entries(blocks || {}).forEach(([itemId, arr]) => {
    // an item added on a truck (not in the deal) has its own block (TRUCK_EXTRA_SRC) and its own section - not counted here twice;
    // the busiest date's pieces, not every date's added up (peakEventQty)
    const qty = peakEventQty(arr, sel.id);
    if (qty <= 0) return;
    const item = itemById(inventory, itemId);
    if (!item) return;
    if (catToDept(item.cat || item.category) !== d) return;
    const unit = Number(item.price ?? item.rentalCost) || 0;
    // A Mapping flower's artificial item reserved by Studio's reconcile: stock only, its ₹ is already inside Floral's artificial total.
    const mappedRow = d === "Floral" ? mappedStockRows.find(r => String(r.invId) === String(itemId)) : null;
    if (mappedRow) { out.push({ ...mappedRow, qty, rentalQty: qty }); return; }
    out.push({ id: itemId, invId: itemId, name: item.name, photo: item.img || (Array.isArray(item.photoUrls) && item.photoUrls[0]) || "", qty, unit, total: unit * qty, sub: item.subCat || item.subcategory || "" });
  });
  return out.sort((a, b) => (structureGroupOf(a) - structureGroupOf(b)) || (b.total - a.total));
}

// Truss pieces (pillars, beams) 0, Batta 1, Platform (platform / fatta / stand) 2, anything else 3.
export function structureGroupOf(it) {
  const sub = String(it?.sub || "").toLowerCase();
  const name = String(it?.name || "").toLowerCase();
  // Batta is filed under "truss structure" too - told apart by name first, or it lands among the truss pieces
  if (/batta/.test(sub) || /\bbatta\b/.test(name)) return 1;
  if (sub === "truss structure" || /\btruss\b/.test(name)) return 0;
  if (/platform|fatt?h?a/.test(sub) || /\bplatform\b|\bfatt?h?a\b/.test(name)) return 2;
  return 3;
}

// FLAT view — kits expanded into the kit shell + each component as its own physical row (never a kit's flower recipes), and for
// Fabric the per-zone Liza / Velvet / Masking lines folded to one load line per fabric colour. What Loading & dispatch, Receiving and
// Dismantle read. fabricEntriesOf / fabricPalettesOf come from makeEventPlans (lib/ims/eventPlans).
export function blockedFlatFor(grouped, d, { sel, trussInv, fabricEntriesOf, fabricPalettesOf }) {
  const out = [];
  grouped.forEach(it => {
    const hasComponents = it.isKit && Array.isArray(it.components) && it.components.length;
    const hasRecipeParts = it.isKit && Array.isArray(it.recipeParts) && it.recipeParts.length;
    if (hasComponents || hasRecipeParts) {
      const partsSum = it.kitPartsTotal != null ? it.kitPartsTotal : (it.components || []).reduce((s, c) => s + (Number(c.total) || 0), 0);
      out.push({ ...it, isKit: false, components: null, recipeParts: null, total: Math.max(0, (Number(it.total) || 0) - partsSum) }); // kit shell (its own base value)
      (it.components || []).forEach((cp, ci) => out.push({ id: it.id + "__c" + ci, invId: cp.imsId || null, name: cp.name, photo: cp.photo || "", qty: Number(cp.qty) || 0, unit: cp.unit || 0, total: Number(cp.total) || 0, sub: cp.sub || "", kitOf: it.name }));
      // A kit's flower RECIPES are not loaded or received (owner report 2026-11-27: "Chandelier Tree Floral Recipe" on the Site receiving
      // list): they are made by the florists from mandi flowers and the artificial bunches - which are their own lines - so they stay on the
      // kit's card and the Dept Book's kit page only, never a truck line.
    } else out.push(it);
  });
  if (d === "Fabric" && sel) {
    try {
      const g = buildFabricGroups({ entries: fabricEntriesOf ? fabricEntriesOf() : [], lines: grouped, fabricPlan: sel?.fabricPlan, stock: trussInv, multiFn: false, fnPalettes: fabricPalettesOf ? fabricPalettesOf() : null }).groups;
      return foldFabricLines(out, g);
    } catch { return out; }
  }
  return out;
}

// A line whose own parts say some floors are on ♻ Repeat (Platform / carpet, Deal Check v30): that much is standing at the venue. Returns the
// at-venue figure for loadSplitOf / Planning's truck list, or null for a line with no such parts.
export function standingPartsAtVenue(it, repeatBacked = null) {
  // a floor's Repeat counts only when its function's Repeat has a setup standing at the venue (lib/repeatGuard)
  const isStanding = (p) => isStandingPart(p, repeatBacked);
  // A truss line's pieces per zone (trussUse) carry repeat the same way: a manual Truss Repeat zone's pillars/beams/batta are listed
  // since 2026-12-02 and are standing only when that function's Repeat is backed (owner report, "pratik test").
  const parts = [...(Array.isArray(it?.parts) ? it.parts : []), ...(Array.isArray(it?.trussUse) ? it.trussUse : [])];
  if (!it || !parts.some(isStanding)) return null;
  const qty = Number(it.qty) || 0;
  const standing = Math.min(qty, Math.round(parts.filter(isStanding).reduce((s, p) => s + (Number(p.qty) || 0), 0) * 100) / 100);
  if (!(standing > 0)) return null;
  return standing >= qty ? { repeat: true, fixed: 0, foc: false, load: 0 } : { repeat: false, repeatPart: standing, fixed: 0, foc: false, load: Math.round((qty - standing) * 100) / 100 };
}

// What actually goes on a truck from a flat list: each line at the qty still to load (less fixed / Repeat / FOC, lib/ims/atVenue);
// lines with nothing to load are the "at the venue" list.
export function loadSplitOf(flat, atVenueOf) {
  const load = [], atVenue = [];
  const byRow = atVenueByRow(flat, atVenueOf); // standing stock taken off once per item across its rows
  (flat || []).forEach((it) => {
    const a = standingPartsAtVenue(it, atVenueOf?.repeatBacked) || byRow.get(it.id) || atVenueOf(it);
    if (a.repeat || a.repeatPart > 0 || a.fixed > 0 || a.foc) atVenue.push({ it, a });
    const q = a.load === (Number(it.qty) || 0) ? it : { ...it, qty: a.load, fullQty: it.qty };
    if ((Number(q.qty) || 0) > 0) load.push(q);
  });
  return { load, atVenue };
}

// The "Already at the venue" list, one row per item (owner report 2026-11-27: the Site page showed "Mattress · all 4 stay from
// before" four times and "Pillar Candle" twice). The flat list has a row per kit an item is part of - its truck key carries the kit
// ("inv:<id>@<kit>") because each kit's pieces are loaded and received apart - but nothing is loaded or received here, so the
// same item in one department, standing the same way (♻ Repeat / 📌 Fixed / 🎁 FOC), is one row with the kits' pieces added up.
// rows: [{ dept, key, label, photo, qty, unit, a: { repeat, foc, fixed, load } }], in order; the first row of an item keeps its place.
export function mergeAtVenueRows(rows) {
  const out = [], byKey = new Map();
  (Array.isArray(rows) ? rows : []).forEach((r) => {
    const a = r.a || {};
    const how = a.foc ? "foc" : a.repeat ? "repeat" : "fixed";
    // only an inventory key carries a kit ("@kit"); a name key ends in the photo's URL, which is left whole
    const item = String(r.key || "").startsWith("inv:") ? String(r.key).replace(/@.*$/, "") : String(r.key || "");
    const k = `${r.dept}|${how}|${item}`;
    const cur = byKey.get(k);
    if (!cur) {
      const row = { ...r, key: `${item}#${how}`, a: { ...a } };
      byKey.set(k, row);
      out.push(row);
      return;
    }
    cur.qty = Math.round(((Number(cur.qty) || 0) + (Number(r.qty) || 0)) * 100) / 100;
    cur.a.fixed = (Number(cur.a.fixed) || 0) + (Number(a.fixed) || 0);
    cur.a.load = (Number(cur.a.load) || 0) + (Number(a.load) || 0);
    if (!cur.photo && r.photo) cur.photo = r.photo;
  });
  return out;
}

// ── THE EVENT'S TRUCKS, WITH TRUCKS FROM BEFORE THEY WERE SHARED FOLDED IN ── (moved out of DepartmentOpsTab.jsx 2026-11-26)
// Trucks saved before they were shared lived in each department's own deptOps; any such row not yet folded into the event's own
// shared list (sel.trucks) is backfilled, matched by vehicle number - on every read, since a department only starts writing to a
// shared truck once it has been through the shared screen itself (owner report 2026-11-23: Furniture's "DL1LAJ1250" was shared
// while Structure's old row for the same vehicle stayed invisible). A legacy row only fills a department's loads while that
// department is ABSENT from the shared truck (on every trip); a row with no vehicle surfaces as its own truck. The Site page reads
// this too (owner's QA audit 2026-11-26: it only saw the shared list, so such a department's items read "Not loaded").
// flatItemsOf(d): that department's flat list (blockedFlatFor), whose ids the legacy rows' "inv:<id>" keys name.
export function mergeLegacyTrucks(sel, flatItemsOf) {
  const itemsByDept = new Map();
  const itemsOf = (d) => { if (!itemsByDept.has(d)) itemsByDept.set(d, flatItemsOf(d) || []); return itemsByDept.get(d); };
  const legacyByPlate = new Map(); // vehicle number (trimmed, lowercase) -> { ...truck fields, byDept }
  const noPlate = [];
  Object.entries(sel?.deptOps || {}).forEach(([d, od]) => {
    (Array.isArray(od?.trucks) ? od.trucks : []).forEach(t => {
      const items = itemsOf(d), ld = {};
      Object.entries(t.items || {}).forEach(([k, q]) => { const it = items.find(x => "inv:" + x.id === k); if (it && Number(q) > 0) ld[truckKeyOf(it)] = Number(q); });
      const plateKey = String(t.vehicle || "").trim().toLowerCase();
      if (!plateKey) { noPlate.push({ id: t.id, vehicle: "", driver: t.driver || "", phone: t.phone || "", status: t.status || "loading", loads: { [d]: ld } }); return; }
      if (!legacyByPlate.has(plateKey)) legacyByPlate.set(plateKey, { id: t.id, vehicle: t.vehicle || "", driver: t.driver || "", phone: t.phone || "", status: t.status || "loading", byDept: {} });
      legacyByPlate.get(plateKey).byDept[d] = ld;
    });
  });
  const usedPlates = new Set();
  const base = (Array.isArray(sel?.trucks) ? sel.trucks : []).map(t => {
    const plateKey = String(t.vehicle || "").trim().toLowerCase();
    const legacy = plateKey ? legacyByPlate.get(plateKey) : null;
    if (!legacy) return t;
    usedPlates.add(plateKey);
    // Already split into trips - a still-missing department folds onto trip 1; one present on ANY trip is left alone.
    if (Array.isArray(t.trips) && t.trips.length) {
      const missing = {};
      let changed = false;
      Object.entries(legacy.byDept).forEach(([d, ld]) => { if (!t.trips.some(tr => tr.loads?.[d])) { missing[d] = ld; changed = true; } });
      if (!changed) return t;
      return { ...t, trips: t.trips.map((tr, i) => i === 0 ? { ...tr, loads: { ...(tr.loads || {}), ...missing } } : tr) };
    }
    let loads = t.loads || {}, changed = false;
    Object.entries(legacy.byDept).forEach(([d, ld]) => { if (!loads[d]) { loads = { ...loads, [d]: ld }; changed = true; } });
    return changed ? { ...t, loads } : t;
  });
  legacyByPlate.forEach((legacy, plateKey) => { if (!usedPlates.has(plateKey)) base.push({ id: legacy.id, vehicle: legacy.vehicle, driver: legacy.driver, phone: legacy.phone, status: legacy.status, loads: legacy.byDept }); });
  return [...base, ...noPlate];
}

// What rides on ONE trip, every department together - a combined challan's rows, matched the way Planning's own challan matches them
// (each department's flat list against that trip's loads / extra by truck key; items added on the truck by department alone).
// Used by the Site page's per-truck challan (owner's QA audit 2026-11-26: a supervisor had no challan on the Site page).
export function tripChallanRows(trip, flatItemsOf, opts = {}) {
  const out = [];
  if (!trip) return out;
  Object.keys(trip.loads || {}).forEach((d) => {
    const mine = trip.loads?.[d] || {}, mineX = trip.extra?.[d] || {};
    // one row per load key: two list rows can share a key (the same item loose and as another department's kit part), and the load is
    // kept per key - printing it once per row doubled it on the challan (site audit 2026-11-27)
    const seen = new Set();
    (flatItemsOf(d) || []).forEach((it) => {
      const k = truckKeyOf(it);
      if (seen.has(k)) return;
      const q = Number(mine[k]) || 0, x = Number(mineX[k]) || 0;
      if (q <= 0 && x <= 0) return;
      seen.add(k);
      out.push({ dept: d, key: k, name: it.name || "", sub: it.sub || "", qty: q, extra: x, added: false, unit: it.qtyUnit === "pc" ? "pc" : "" });
    });
    // A Platform piece ("plat:<id>") load/extra has no row of its own in flatItemsOf(d) (that list is
    // built from Deal Check's snapshot, which only ever knows the one POOLED "Platform" row) - printed
    // here directly off the saved key itself, labelled from the live Platform Config catalog when
    // opts.trussInv is given (platformLoadRows.js), else an honest "size no longer in Platform
    // Config"/generic fallback rather than a raw "plat:plat_xxx" on a printed challan.
    [...new Set([...Object.keys(mine), ...Object.keys(mineX)])].forEach((k) => {
      if (seen.has(k) || !k.startsWith(PLATFORM_PIECE_PREFIX)) return;
      const q = Number(mine[k]) || 0, x = Number(mineX[k]) || 0;
      if (q <= 0 && x <= 0) return;
      seen.add(k);
      const lbl = platformPieceLabel(k, opts.trussInv) || { label: k };
      out.push({ dept: d, key: k, name: lbl.label, sub: "Platform piece", qty: q, extra: x, added: false, unit: "pc" });
    });
    // A load saved against the LEGACY generic riser key, from before this event had any real riser
    // mapping (platformRisers.js) - flatItemsOf(d) stops carrying that key the moment Platform Config
    // maps the height, same gap the PLATFORM_PIECE_PREFIX fallback above already closes for a piece
    // size; printed here directly off the saved key so it never silently drops off the challan.
    if (!seen.has(LEGACY_PLATFORM_SUPPORT_KEY)) {
      const q = Number(mine[LEGACY_PLATFORM_SUPPORT_KEY]) || 0, x = Number(mineX[LEGACY_PLATFORM_SUPPORT_KEY]) || 0;
      if (q > 0 || x > 0) {
        seen.add(LEGACY_PLATFORM_SUPPORT_KEY);
        out.push({ dept: d, key: LEGACY_PLATFORM_SUPPORT_KEY, name: PLATFORM_SUPPORT_NAME, sub: "platform support (loaded before risers were real items)", qty: q, extra: x, added: false, unit: "pc" });
      }
    }
  });
  Object.keys(trip.custom || {}).forEach((d) => {
    (trip.custom[d] || []).forEach((c) => {
      if (!(Number(c?.qty) > 0)) return;
      out.push({ dept: d, key: c.invId ? "inv:" + c.invId : "", name: c.name || "", sub: c.sub || "", qty: Number(c.qty), extra: 0, added: true });
    });
  });
  return out;
}

