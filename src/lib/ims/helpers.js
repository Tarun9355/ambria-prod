// Shared IMS helpers (faithful to the reference app).

// Next sequential id like "OH001" from an array of {id} objects.
export function nextId(arr, prefix = "") {
  const nums = arr.map((x) => parseInt((x.id || "0").replace(/\D/g, "")) || 0);
  return prefix + (nums.length ? Math.max(...nums) + 1 : 1).toString().padStart(3, "0");
}

// Total hours across an array of {start,end} time slots (handles past-midnight).
export function hoursFromSlots(slots) {
  return (slots || []).reduce((acc, s) => {
    let [sh, sm] = (s.start || "00:00").split(":").map(Number);
    let [eh, em] = (s.end || "00:00").split(":").map(Number);
    let h = eh * 60 + em - (sh * 60 + sm);
    if (h < 0) h += 24 * 60;
    return acc + h / 60;
  }, 0);
}

// Dihari (daily wage) with overtime multipliers.
export function calcDihari(hours, rate) {
  if (hours <= 8) return rate;
  if (hours <= 12) return rate * 1.5;
  return rate * 2;
}

// ── Department manpower reconciliation (shared by IMS Dept Ops + Studio Deal Check P&L) ──
// Each crew row carries the Studio system figures (sysCount/sysRate/sysCost), an optional working
// schedule, and a split-share (for SHARED crew like Labours/Supervisors). Dept heads edit per-type
// overrides (mpOverrides: {count,rate}) and per-day crew counts (mpDay: {[type]:{[date]:count}}).
// Keeping the cost formula here guarantees IMS and Studio agree to the rupee.

// This dept's fraction of a shared crew type — usage-based for Labours, income-based otherwise.
export function mpShareOf(r) {
  const si = r && r.splitInfo;
  if (!si) return null;
  if (si.byUsage) return si.usageTotal > 0 ? si.deptUsage / si.usageTotal : null;
  return si.directTotal > 0 ? si.deptDirect / si.directTotal : null;
}

// Editable per day when it has a working schedule AND this dept's crew on it is resolvable:
// mapped crew use the schedule count directly; shared crew use (globalCount × this dept's share).
export function mpDayWise(r) {
  return Array.isArray(r.schedule) && r.schedule.length > 0 && (!r.shared || mpShareOf(r) != null);
}

// System (unedited) per-day crew for this dept. Unrounded for shared so the day-sum reconciles
// exactly to the split cost; callers round only for display. Per-day usage-split labour stamps each
// schedule day with its own `share` (this dept's fraction that day); otherwise the constant split share.
export function mpBaseDay(r, d) {
  const c = Number(d.count) || 0;
  if (!r.shared) return c;
  const share = (d && d.share != null) ? Number(d.share) : mpShareOf(r);
  return c * (share || 0);
}

// Effective per-day crew: the head's override for that date, else the system base.
export function mpEffDay(r, d, mpDay) {
  const ov = mpDay && mpDay[r.type];
  return ov && ov[d.date] != null ? (Number(ov[d.date]) || 0) : mpBaseDay(r, d);
}

// Effective shift-windows (dihari) worked on a day = count of the head's per-day window override, else
// the system's scheduled windows. mpWin = { [type]: { [date]: [windowId, …] } }.
export function mpEffWindows(r, d, mpWin) {
  const ov = mpWin && mpWin[r.type];
  const ids = ov && ov[d.date] != null ? ov[d.date] : (Array.isArray(d.windowIds) ? d.windowIds : null);
  return Array.isArray(ids) ? ids.length : (Number(d.windows) || 0);
}

// Effective shift-window IDs worked on a day (head's per-day override else the scheduled windows), or
// null when this crew type has no window breakdown (cost then uses the plain shift count).
export function mpEffWinIds(d, mpWin, type) {
  const ov = mpWin && mpWin[type];
  const ids = ov && ov[d.date] != null ? ov[d.date] : (Array.isArray(d.windowIds) ? d.windowIds : null);
  return Array.isArray(ids) ? ids : null;
}

// Cost for one day, honoring optional PER-SHIFT crew counts (mpWinCount[type][date][winId] — set by
// the ops manager on-site so a single day can be e.g. 3 in the day + 1 in the evening). Each worked
// window uses its own count if given, else the day's crew count.
// Studio rate-card item → the sub-category to use when matching/searching IMS in Deal Check (inventory
// availability, alternatives/browse, heavy-element labour, labour batches). A blank alias falls back to the
// item's own sub-category. Lets a Studio "Centre Piece"/"Coffee Table Floral" visual placeholder resolve to
// the real IMS "Flower Pot" sub-category WITHOUT changing the item's name or its per-item floral pricing.
export const itemImsSubcat = (rc) => { const a = (rc && rc.imsAlias != null) ? String(rc.imsAlias).trim() : ""; return a || (rc && rc.sub) || ""; };

// Sub-category names get typed independently in two places that must agree by string alone — an
// admin's labour-batching config (labourTiers[type].subCatBatches, heavyElementRanges) and an
// inventory item's own sub-category field — with no shared foreign key between them (see
// renameSubcat's comment in IMS.jsx, which already documents the intent as "matched case-
// insensitively"). Casing/whitespace drift between the two (an admin typing "mattress", inventory
// holding "Mattress") silently breaks the match: labour then falls back to the type's bare minimum
// for that item, with no visible error — it just looks like the deal has "nothing to batch."
// normSubcat/lookupBySubcat give every comparison the same case/whitespace-insensitive treatment
// already used for palettes (normPaletteName) and venues (normVenueName) — use them instead of a raw
// `batches[sub]` or `map[her.subCat]` lookup anywhere a config-typed name meets an inventory-typed one.
export const normSubcat = (s) => String(s || "").replace(/\s+/g, " ").trim().toLowerCase();
export const lookupBySubcat = (map, key) => {
  if (!map || !key) return undefined;
  const nk = normSubcat(key);
  if (!nk) return undefined;
  const hit = Object.keys(map).find((k) => normSubcat(k) === nk);
  return hit !== undefined ? map[hit] : undefined;
};

// Flower Palette's colour list — ONE source now, derived live from whatever's actually in the
// "Artificial Flower Bunch" inventory sub-category (exact match, not a prefix — "Artificial Flower"
// is a different sub-cat of generic props and must not leak in here, same distinction
// DCFloralsTab's manual colour-split modal already draws). Adding a new colour bunch item in IMS
// Inventory (e.g. "Orange") makes it selectable in Build's Flower Palette and taggable on Mandi
// Catalogue variants automatically — no code change needed for a new colour, only for a new FEATURE.
const ARTIFICIAL_BUNCH_SUBCAT = "artificial flower bunch";
export const flowerPaletteItemsOf = (inventory) => {
  const seen = new Set();
  const names = [];
  (inventory || []).forEach((it) => {
    if (normSubcat(it?.subCat || it?.subcategory) !== ARTIFICIAL_BUNCH_SUBCAT) return;
    const name = String(it?.name || "").trim();
    if (!name) return;
    const key = name.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    names.push(name);
  });
  return names.sort((a, b) => a.localeCompare(b));
};

// Known swatch colours for the common names — kept exactly matching the old hardcoded palette so
// nothing visually shifts for White/Pastel/Maroon/Yellow. A name not in this table (a genuinely new
// colour someone adds in IMS) still gets a real, stable swatch via a deterministic hash — never
// blank, and the same colour every time for that name — rather than needing this table hand-edited
// before a new colour can be used.
const FLOWER_COLOR_HEX = {
  white: "#F5F3EE", pastel: "#F4C6D7", maroon: "#7A1F2B", yellow: "#F2C230",
  orange: "#F2994A", green: "#6FA287", red: "#D64545", blue: "#4A90D9",
  pink: "#F2A9C8", purple: "#8E6FB5", black: "#2B2B2B", gold: "#D4AF37",
  silver: "#C0C0C0", peach: "#F6C9A0", lavender: "#C9B8E8", ivory: "#F4F0E6",
};
const hashHex = (s) => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360}, 55%, 65%)`;
};
export const flowerPaletteHexFor = (name) => {
  const key = String(name || "").toLowerCase().trim();
  return FLOWER_COLOR_HEX[key] || hashHex(key);
};
// [name, hex] tuples — the shape Build's own palette picker renders (swatch dot + label).
export const flowerPaletteTuplesOf = (inventory) => flowerPaletteItemsOf(inventory).map((name) => [name, flowerPaletteHexFor(name)]);

// Display string for an inventory item's physical dimensions, e.g. "3 × 2 × 4 Feet" — prefers the
// precomputed `item.size` (written whenever the item is saved in IMS), falls back to building one
// from the raw `dims_LxWxH` object. Empty string when the item has no dims at all.
export const itemDimsText = (item) => {
  if (!item) return "";
  if (item.size) return item.size;
  const d = item.dims_LxWxH;
  if (!d) return "";
  const parts = [d.l, d.w, d.h].filter((v) => v !== undefined && v !== null && v !== "");
  if (!parts.length) return "";
  return parts.join(" × ") + (d.unit ? " " + d.unit : "");
};

// A kit's total = its own base rental + Σ(each component's CURRENT price × qty), read live from
// the inventory list — mirrors InventoryTab.jsx's kitPriceFrom exactly. Computed fresh on every
// call rather than trusted from the kit's own stored `price` column: that column is only a
// snapshot, written when someone last opened+saved THIS specific kit's Edit form, so it silently
// goes stale the moment any component's own price changes elsewhere. Recomputing live means
// Build/Deal Check and the Edit screen can never disagree again.
// `overrideSubItems`, when given, replaces item.subItems for THIS specific element instance only —
// e.g. a photo/zone that added an extra candle to one particular kit — without touching the kit's
// own global recipe (every other use of that kit elsewhere is unaffected).
// `ancestry` tracks kit ids on the current recursion path (not shared across sibling branches) so a
// kit nested inside another kit prices live via this same function instead of its own stale `price`
// column, while a genuine cycle (A contains B, B contains A) just stops contributing further cost.
export function kitTotalFromInventory(item, allInventory, overrideSubItems, ancestry) {
  const base = Number(item.kitBase) || 0;
  const subItems = Array.isArray(overrideSubItems) ? overrideSubItems : (Array.isArray(item.subItems) ? item.subItems : []);
  if (!Array.isArray(allInventory)) return base;
  const path = ancestry ? new Set(ancestry) : new Set();
  if (item.id) path.add(item.id);
  return subItems.reduce((sum, si) => {
    if (si.patternId) return sum; // flower-recipe add-on — denotation only, priced separately (getElPriceFromInventory)
    const c = allInventory.find((i) => i.id === si.itemId);
    if (!c) return sum;
    const cIsKit = Array.isArray(c.subItems) && c.subItems.length > 0;
    if (cIsKit && path.has(c.id)) return sum;
    const r = cIsKit ? kitTotalFromInventory(c, allInventory, undefined, path) : (Number(c.price ?? c.rentalCost) || 0);
    return sum + r * (Number(si.qty) || 0);
  }, base);
}

// Price an IMS inventory item directly (no Rate Card involved) — Library "+Add element" now
// sources from inventory instead of the Rate Card. `factorByKey` is the same lower(trim(sub))
// → scaling_factor map the Rate Card → IMS migration's Phase 2 already builds from
// `rate_card_categories`. `allInventory` (optional) enables the live kit-total recompute above;
// pass it whenever available — omitting it only matters for kits, where it falls back to the
// item's own (possibly stale) stored price. `overrideSubItems` — see kitTotalFromInventory above.
export function priceForInvItem(item, factorByKey, allInventory, overrideSubItems, _seen) {
  if (!item) return 0;
  const key = String(item.subCat || item.subcategory || "").trim().toLowerCase();
  const f = key ? factorByKey?.[key] : undefined;
  const factor = (typeof f === "number" && isFinite(f) && f > 0) ? f : 1;
  const isKit = Array.isArray(item.subItems) && item.subItems.length > 0;
  if (isKit) {
    // Kit price = its own base × the kit's factor + Σ(each component priced at ITS OWN sub-category
    // multiplier, recursively). So a component like "Metal Candle Stick" (rental ₹150, sub-cat factor
    // 2×) contributes ₹300 inside the kit, and a kit-inside-a-kit carries its own components' factors.
    const seen = _seen ? new Set(_seen) : new Set();
    if (item.id) { if (seen.has(item.id)) return 0; seen.add(item.id); } // cycle guard
    const subItems = Array.isArray(overrideSubItems) ? overrideSubItems : (Array.isArray(item.subItems) ? item.subItems : []);
    const compTotal = subItems.reduce((s, si) => {
      if (si.patternId) return s; // flower recipe add-on — priced separately (getElPriceFromInventory)
      const ci = (allInventory || []).find((i) => i.id === si.itemId);
      if (!ci) return s;
      // si.subOverrides = a per-THIS-parent-instance edit of a sub-kit's components (editing "Glass
      // Consol Table" inside "fiber Rajwada stage" without touching the master kit or other parents).
      const subOv = Array.isArray(si.subOverrides) ? si.subOverrides : undefined;
      return s + priceForInvItem(ci, factorByKey, allInventory, subOv, seen) * (Number(si.qty) || 0);
    }, 0);
    return (Number(item.kitBase) || 0) * factor + compTotal;
  }
  return (Number(item.price) || 0) * factor;
}

// Walk a kit's own base AND every component (recursively), calling `visit(nodeItem, nodeQty)` once
// per node — mirrors priceForInvItem's own recursion node-for-node, so "what counts as a kit's
// parts" can never drift between pricing and any other per-node concern (truck-capacity counting,
// a fixed-venue standing-item discount). A plain (non-kit) item just visits itself once with `qty`
// unchanged, so callers can use this uniformly for both kit and non-kit elements. `qty` is the
// OUTER element's own qty; each component's nodeQty is qty × that component's own qty-per-kit,
// so a kit element with qty 3 and a component listed at qty 2 visits that component at nodeQty 6.
// Rounds to 6dp — a kit component's per-kit qty can be a deliberately non-whole value (a user
// directly editing a kit's "× Kits = total" column, e.g. 5 total over 2 kits → 2.5 per kit) and
// every multiplication here would otherwise compound ordinary binary floating-point noise
// (15/11*11 → 14.999999999999998) into a quantity that gets BLOCKED, trucked and printed —
// bounding it here, at the single shared walker every one of those consumers goes through,
// keeps the noise below anything a 2dp display or an isInteger check downstream would notice.
const round6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;
export function walkKitUnits(item, qty, allInventory, overrideSubItems, visit, _seen) {
  if (!item || !(Number(qty) > 0)) return;
  // Cycle guard checked BEFORE this node's own visit fires — not just before recursing into ITS
  // children, which is where this used to live. A genuine kit-inside-kit cycle (A contains B, B
  // contains A) used to visit A once normally, then a SECOND time when the cycle brought it back
  // around (the old check only gated recursion, so it only caught the cycle on A's THIRD encounter,
  // one loop too late — a naive summing caller reserved 3x A's real qty instead of 1x). Checking
  // membership here stops a node already on the current recursion path from being visited again at
  // all, the same posture priceForInvItem's own cycle guard already takes (a cyclic child contributes
  // nothing further once its id is already an ancestor). _seen is undefined on the very first,
  // top-level call — this item's own id can never already be in an empty set, so the documented
  // "always visits the top-level kit itself once" behavior is unchanged.
  if (_seen && item.id && _seen.has(item.id)) return;
  visit(item, round6(qty));
  if (!(Array.isArray(item.subItems) && item.subItems.length > 0)) return;
  const seen = _seen ? new Set(_seen) : new Set();
  if (item.id) seen.add(item.id);
  const subItems = Array.isArray(overrideSubItems) ? overrideSubItems : (Array.isArray(item.subItems) ? item.subItems : []);
  subItems.forEach((si) => {
    if (si.patternId) return; // flower-recipe add-on — not a physical, truckable item
    const ci = (allInventory || []).find((i) => i.id === si.itemId);
    if (!ci) return;
    const subOv = Array.isArray(si.subOverrides) ? si.subOverrides : undefined;
    walkKitUnits(ci, round6(qty * (Number(si.qty) || 0)), allInventory, subOv, visit, seen);
  });
}

// Every component and sub-component id beneath `item` (NOT including the item's own id) —
// built on walkKitUnits so it recurses as deep as a kit actually goes. Several "+Add element"
// search boxes used to read item.subItems directly, one level only, to exclude ids already
// covered by a kit already in the zone — a kit-inside-a-kit's grandchild component stayed
// addable as its own separate element (double-billing/double-blocking it) because the walk
// never went past the first level.
export function kitDescendantIds(item, allInventory, overrideSubItems) {
  const ids = new Set();
  if (!item) return ids;
  walkKitUnits(item, 1, allInventory, overrideSubItems, (node) => { if (node.id !== item.id) ids.add(node.id); });
  return ids;
}

// Total dihari (crew-slots) worked on ONE day — honoring PER-SHIFT crew counts (mpWinCount —
// set by a head so a single day can be e.g. 3 in the day, 1 in the evening) over the plain
// day-level crew count. Split out from mpDayCost (which just multiplies this by rate) so a
// dihari BADGE/COUNT can use the exact same arithmetic the COST does — they used to drift the
// moment a head set different crew per shift: the cost correctly summed each shift's own count,
// but every on-screen "N dihari" / "crew × shifts" display still multiplied the plain day count
// by the number of shifts, silently ignoring the per-shift override entirely (confirmed: a day
// overridden to 3/3/3 across three shifts correctly billed 9 dihari's worth of cost, while the
// dihari count next to it kept showing day-count(1) × shifts(3) = 3).
export function mpDayDihari(r, d, mpDay, mpWin, mpWinCount) {
  const dayCount = mpEffDay(r, d, mpDay);
  const ids = mpEffWinIds(d, mpWin, r.type);
  if (ids) {
    // Head's per-shift override (mpWinCount) wins; else the per-shift crew set in Deal Check (schedule
    // day .winCount) so all three views stay in sync; else the plain day crew count.
    const wc = mpWinCount && mpWinCount[r.type] && mpWinCount[r.type][d.date];
    const sc = d && d.winCount;
    return ids.reduce((s, id) => s + ((wc && wc[id] != null) ? (Number(wc[id]) || 0) : ((sc && sc[id] != null) ? (Number(sc[id]) || 0) : dayCount)), 0);
  }
  return dayCount * (Number(d.windows) || 0);
}
export function mpDayCost(r, d, mpDay, mpWin, mpWinCount, rate) {
  return mpDayDihari(r, d, mpDay, mpWin, mpWinCount) * rate;
}

// ── IN-HOUSE CREW AT ITS OWN PRICE ──
// Owner 2026-12-28: Admin -> Settings -> Dihari Timings -> "In-house labour" sets our own staff's price per dihari for each
// labour type (settings.inHouseDihari = { [type]: { rate } }). The Manpower plan's In-house / Vendor split of a shift then bills
// its in-house count at that price and the vendor count at the line's own rate. Only a shift whose split was saved changes: with
// no split saved the whole shift reads as in-house (effSplit), and billing all of that at the in-house price would reprice every
// crew the moment a price is typed in. A type with no in-house price uses the vendor price, so nothing changes.
export function inHouseRateOf(inHouseDihari, type) {
  const v = inHouseDihari && inHouseDihari[type] ? inHouseDihari[type].rate : null;
  return v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v);
}
// What the in-house price changes on one crew line: Σ over split shifts of in-house count × (in-house price − line rate).
// shiftCount(r, d, winId) = the shift's head-count; activeIds(r, d) = the shifts worked that day (a split left on a shift that was
// since removed is not billed).
// ── In-house timings (owner 2026-12-28: "timings wagera set ni hori"; picked "Count by in-house windows") ──
// Dihari Timings → In-house labour can give a type its own dihari windows (settings.inHouseDihari[type].windows; none = the
// vendor windows). In-house staff on a split vendor shift are billed one dihari per in-house window the shift's hours touch:
// vendor 9 AM – 6 PM against in-house 9 AM – 5 PM and 5 PM – 11 PM = 2 dihari. Same windows, or hours that can't be read = 1.
const clockHour = (m) => (Number(m[1]) % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0) + (Number(m[2]) || 0) / 60;
export function windowHours(label) {
  const t = String(label || "");
  if (/full\s*day|24\s*h/i.test(t)) return { s: 0, e: 24 };
  const m = [...t.matchAll(/(\d{1,2})(?::(\d{2}))?\s*(AM|PM)/gi)];
  if (m.length < 2) return null;
  const s = clockHour(m[0]);
  let e = clockHour(m[1]);
  if (e <= s) e += 24;
  return { s, e };
}
const hoursOverlap = (a, b) => [-24, 0, 24].some((k) => Math.min(a.e, b.e + k) - Math.max(a.s, b.s + k) > 1e-9);
export function inHouseDihariMult(inHouseDihari, dihariSchemes, type, winId) {
  const own = inHouseDihari && inHouseDihari[type] && Array.isArray(inHouseDihari[type].windows) ? inHouseDihari[type].windows : null;
  if (!own || !own.length) return 1;
  const vw = ((dihariSchemes && dihariSchemes[type] && dihariSchemes[type].windows) || []).find((w) => w && w.id === winId);
  const v = vw ? windowHours(vw.label) : null;
  if (!v) return 1;
  const n = own.filter((w) => { const h = windowHours(w && w.label); return h && hoursOverlap(v, h); }).length;
  return Math.max(1, n);
}
// Walks the saved splits of one crew line: fn(in-house count, shift id) for every split shift still worked that day.
const eachInHouseShift = (r, mpWinSplit, shiftCount, activeIds, fn) => {
  if (!Array.isArray(r?.schedule)) return;
  const byDate = mpWinSplit && mpWinSplit[r.type];
  if (!byDate) return;
  r.schedule.forEach((d) => {
    const wins = byDate[d.date];
    if (!wins) return;
    const ids = new Set(activeIds(r, d) || []);
    Object.entries(wins).forEach(([id, s]) => {
      if (!s || !ids.has(id)) return;
      const total = Number(shiftCount(r, d, id)) || 0;
      const vendor = Math.min(total, Math.max(0, Number(s.vendor) || 0));
      fn(total - vendor, id);
    });
  });
};
// What the in-house price and timings change on one crew line: Σ in-house count × (price × in-house dihari − line rate).
// shiftCount(r, d, winId) = the shift's head-count; activeIds(r, d) = the shifts worked that day (a split left on a shift that was
// since removed is not billed); mult(winId) = in-house dihari for that shift (inHouseDihariMult). No price = the line's rate.
export function mpInHouseDelta(r, mpWinSplit, inRate, shiftCount, activeIds, mult = () => 1) {
  const rate = Number(r?.rate) || 0;
  const price = inRate != null ? inRate : rate;
  let delta = 0;
  eachInHouseShift(r, mpWinSplit, shiftCount, activeIds, (n, id) => { delta += n * (price * (Number(mult(id)) || 1) - rate); });
  return delta;
}
// What one crew line's in-house staff cost: Σ over saved split shifts of in-house count × price × in-house dihari.
// Deal Check's P&L shows it as its own Manpower · in-house row (owner 2026-12-28); the rest of the crew is the vendor row. A
// shift nobody split is vendor crew here, the same as it is priced at the vendor price.
export function mpInHouseCost(r, mpWinSplit, inRate, shiftCount, activeIds, mult = () => 1) {
  const price = inRate != null ? inRate : (Number(r?.rate) || 0);
  let cost = 0;
  eachInHouseShift(r, mpWinSplit, shiftCount, activeIds, (n, id) => { cost += n * price * (Number(mult(id)) || 1); });
  return cost;
}
// The plain shift head-count and worked shifts (a head's per-shift count, else Deal Check's, else the day's crew) - for the two
// rollups below that work without Planning's full buildDeptCrew.
const plainShift = (mpDay, mpWinCount) => (r, d, id) => {
  const wc = mpWinCount && mpWinCount[r.type] && mpWinCount[r.type][d.date];
  if (wc && wc[id] != null) return Number(wc[id]) || 0;
  if (d && d.winCount && d.winCount[id] != null) return Number(d.winCount[id]) || 0;
  return Math.round(mpEffDay(r, d, mpDay));
};
const plainIds = (mpWin) => (r, d) => mpEffWinIds(d, mpWin, r.type) || [];

// Reconciled cost for one crew row. SHARED rows stay the fixed split allocation UNTIL the head tunes a
// day, the rate, the dihari timings, or a per-shift count, then become Sum(per-day shift cost); mapped rows scale.
export function mpLineCost(r, mpDay, mpOverrides, mpWin, mpWinCount) {
  const dayEdited = !!(mpDay && mpDay[r.type] && Object.keys(mpDay[r.type]).length);
  const rateEdited = !!(mpOverrides && mpOverrides[r.type] && mpOverrides[r.type].rate != null);
  const winEdited = !!(mpWin && mpWin[r.type] && Object.keys(mpWin[r.type]).length);
  const winCountEdited = !!(mpWinCount && mpWinCount[r.type] && Object.keys(mpWinCount[r.type]).length);
  if (mpDayWise(r)) {
    if (r.shared && !dayEdited && !rateEdited && !winEdited && !winCountEdited) return Number(r.sysCost) || 0; // exact split until edited
    const rate = Number(r.rate) || 0;
    return Math.round(r.schedule.reduce((s, d) => s + mpDayCost(r, d, mpDay, mpWin, mpWinCount, rate), 0));
  }
  if (r.shared) return Number(r.sysCost) || 0;
  const sc = Number(r.sysCount) || 0, sr = Number(r.sysRate) || 0, scost = Number(r.sysCost) || 0;
  if (sc > 0 && sr > 0 && scost > 0) return Math.round(scost * ((Number(r.count) || 0) / sc) * ((Number(r.rate) || 0) / sr));
  return (Number(r.count) || 0) * (Number(r.rate) || 0);
}

// A head's "−1 day early setup (manual)" toggle (deptOps[dept].mpManualMinusOne — IMS Dept Ops only,
// never synced to Studio) prepends one blank, hand-filled day to every crew type's schedule, one day
// before the booking's first function — WITHOUT touching any day already on the Studio-computed plan
// (unlike Studio's own dcMpIncludeMinusOne switch, which recomputes the whole plan). Every consumer
// that totals manpower from raw manpowerDetail/deptOps (deptMpReconciled, aggregateEventManpower,
// deptCrew.js's buildDeptCrew/labDetailFor) must run its rows through this FIRST, or a head's typed
// count on that day silently never reaches Deal Check's P&L / the "Whole event manpower" panel / the
// event-wide Labours total — each of those rebuilds its own `rows` straight from the synced detail
// and has no idea the day exists otherwise.
// Seeds windowIds/windows from the type's own configured minus-one default shifts
// (defaultWindowsByPhase[type].minusOne — the exact source Studio's own real −1 day uses) so a typed
// crew count costs correctly from the start; a type with no configured default (e.g. Drivers, by
// design) gets a blank windowless day exactly as Studio's own mechanism would. Skips a type that
// already has a minusOne-phase day OR a day already dated for the computed date (stale sync guard).
export function withManualMinusOne(rows, deptData, firstFnDate, defaultWindowsByPhase) {
  if (!deptData?.mpManualMinusOne || !firstFnDate || !/^\d{4}-\d{2}-\d{2}$/.test(firstFnDate)) return rows;
  const dd = new Date(firstFnDate + "T00:00:00Z");
  if (isNaN(dd.getTime())) return rows; // regex-shaped but not a real date (e.g. "2026-13-01") — never let a bad date crash the render
  dd.setUTCDate(dd.getUTCDate() - 1);
  const date = dd.toISOString().slice(0, 10);
  const dwbp = (defaultWindowsByPhase && typeof defaultWindowsByPhase === "object") ? defaultWindowsByPhase : {};
  return (Array.isArray(rows) ? rows : []).map((r) => {
    if (!Array.isArray(r?.schedule) || r.schedule.some((x) => x.phase === "minusOne" || x.date === date)) return r;
    const ids = Array.isArray((dwbp[r.type] || {}).minusOne) ? dwbp[r.type].minusOne : [];
    const day = { date, phase: "minusOne", count: 0, windows: ids.length, windowIds: ids, winCount: null, trace: null, drivenBy: null, _manual: true };
    return { ...r, schedule: [day, ...r.schedule] };
  });
}

// Build a dept's editable crew rows from the Studio snapshot detail (manpowerDetail[dept]) + the
// head's saved edits (deptOps[dept]), then total their reconciled cost. Mirrors IMS Dept Ops exactly
// so Studio's P&L picks up head edits (incl. day-wise labour) instead of the stale legacy `.mp`.
export function deptMpReconciled(detail, deptData, firstFnDate, defaultWindowsByPhase, inHouseDihari = null, dihariSchemes = null) {
  const data = deptData || {};
  const snap = withManualMinusOne(Array.isArray(detail) ? detail : [], data, firstFnDate, defaultWindowsByPhase);
  const snapTypes = new Set(snap.map((s) => s.type));
  const mpDay = (data.mpDay && typeof data.mpDay === "object") ? data.mpDay : {};
  const mpWin = (data.mpWin && typeof data.mpWin === "object") ? data.mpWin : {};
  const mpWinCount = (data.mpWinCount && typeof data.mpWinCount === "object") ? data.mpWinCount : {};
  // Edits live in mpOverrides/mpExtra; older events kept them in a flat `.mp` array — migrate that.
  const migrateOv = () => {
    if (!Array.isArray(data.mp)) return {};
    const byT = {}; snap.forEach((s) => { byT[s.type] = s; });
    const ov = {};
    data.mp.forEach((r) => {
      const s = byT[r.type]; if (!s) return; const o = {};
      if (r.count !== "" && r.count != null && Number(r.count) !== Number(s.count ?? 0)) o.count = r.count;
      if (Number(r.rate) !== Number(s.rate ?? 0)) o.rate = r.rate;
      if (Object.keys(o).length) ov[r.type] = o;
    });
    return ov;
  };
  const mpOverrides = (data.mpOverrides && typeof data.mpOverrides === "object") ? data.mpOverrides : migrateOv();
  const mpExtra = Array.isArray(data.mpExtra) ? data.mpExtra : (Array.isArray(data.mp) ? data.mp.filter((r) => !snapTypes.has(r.type)) : []);
  const rows = [
    ...snap.map((s) => { const ov = mpOverrides[s.type] || {}; return { type: s.type, count: ov.count != null ? ov.count : (s.count ?? ""), rate: ov.rate != null ? ov.rate : (s.rate || 0), shared: !!s.shared, sysCount: s.count, sysRate: s.rate || 0, sysCost: s.cost || 0, splitInfo: s.splitInfo || null, schedule: s.schedule || null }; }),
    ...mpExtra.filter((r) => !snapTypes.has(r.type)).map((r) => ({ type: r.type, count: r.count ?? "", rate: r.rate || 0, shared: false, sysCount: null, sysRate: 0, sysCost: 0, splitInfo: null, schedule: null })),
  ];
  const split = (data.mpWinSplit && typeof data.mpWinSplit === "object") ? data.mpWinSplit : {};
  return rows.reduce((s, r) => s + mpLineCost(r, mpDay, mpOverrides, mpWin, mpWinCount)
    + Math.round(mpInHouseDelta(r, split, inHouseRateOf(inHouseDihari, r.type), plainShift(mpDay, mpWinCount), plainIds(mpWin), (id) => inHouseDihariMult(inHouseDihari, dihariSchemes, r.type, id))), 0);
}

// Whole-booking manpower, every department's crew with that department's own IMS Dept Ops edits
// applied (the same mpLineCost deptMpReconciled uses) — every type (Labours, Flowerists, …) summed
// across every department that drew on it, plus each department's own share for its own "how" view.
// Originally IMS Dept Ops' own local eventManpower() (its "Whole event manpower" panel); shared here
// so Deal Check's Manpower tab (DCManpowerTab.jsx) can show the SAME ops-reconciled numbers a
// salesperson would otherwise never see — a dept head's edits in IMS used to only reach Deal Check
// as an invisible correction to the one margin total (dcCostRollup's effManpower/grandActual), never
// as something the Manpower tab's own day-by-day view displayed.
// manpowerDetail = the Studio-side system plan, keyed by department (dcCostRollup.manpowerDetail in
// Deal Check, sel.manpowerDetail in IMS — same shape, built once at markSold/Apply and read by both).
// deptOpsByDept = { [dept]: deptOps row } — each department's own saved mpDay/mpWin/mpWinCount/
// mpOverrides/mpExtra edits (event_orders.data.deptOps in Deal Check's dcEoActuals, sel.deptOps in IMS).
export function aggregateEventManpower(manpowerDetail, deptOpsByDept, firstFnDate, defaultWindowsByPhase, inHouseDihari = null, dihariSchemes = null) {
  const md = (manpowerDetail && typeof manpowerDetail === "object") ? manpowerDetail : {};
  const dod = (deptOpsByDept && typeof deptOpsByDept === "object") ? deptOpsByDept : {};
  const phaseLbl = (d) => d.phase === "minusOne" ? "−1 setup" : d.phase === "dismantle" ? "+1 dismantle" : d.phase === "gap" ? "gap" : (d.date || "event");
  const byType = new Map(); const byDept = []; const labDays = new Map();
  let total = 0, totalDihari = 0;
  Object.entries(md).forEach(([d, rawRows]) => {
    if (!Array.isArray(rawRows) || !rawRows.length) return;
    const dd = dod[d] || {};
    const rows = withManualMinusOne(rawRows, dd, firstFnDate, defaultWindowsByPhase);
    const ovAll = (dd.mpOverrides && typeof dd.mpOverrides === "object") ? dd.mpOverrides : {};
    let dCost = 0, dDihari = 0, dLab = 0;
    rows.forEach(s => {
      const ov = ovAll[s.type] || {};
      const r = { type: s.type, count: ov.count != null ? ov.count : (s.count ?? ""), rate: ov.rate != null ? ov.rate : (s.rate || 0), shared: !!s.shared, sysCount: s.count, sysRate: s.rate || 0, sysCost: s.cost || 0, schedule: s.schedule || null, splitInfo: s.splitInfo || null, trace: s.trace || null };
      const baseCost = Number(mpLineCost(r, dd.mpDay || {}, ovAll, dd.mpWin || {}, dd.mpWinCount || {})) || 0;
      const rate = Number(r.rate) || 0;
      const dih = rate > 0 ? baseCost / rate : 0; // dihari count from the vendor-rate cost; the in-house price changes rupees, not dihari
      const cost = baseCost + Math.round(mpInHouseDelta(r, dd.mpWinSplit || {}, inHouseRateOf(inHouseDihari, s.type), plainShift(dd.mpDay || {}, dd.mpWinCount || {}), plainIds(dd.mpWin || {}), (id) => inHouseDihariMult(inHouseDihari, dihariSchemes, s.type, id)));
      dCost += cost; dDihari += dih; if (s.type === "Labours") dLab += dih;
      const t = byType.get(s.type) || { type: s.type, cost: 0, dihari: 0, peak: 0, shared: !!s.shared, rows: [] };
      t.cost += cost; t.dihari += dih;
      t.rows.push({ dept: d, rate, dihari: dih, cost, trace: s.trace || null, schedule: s.schedule || null,
        days: Array.isArray(s.schedule) ? s.schedule.map(day => ({ label: phaseLbl(day), crew: Math.round(mpEffDay(r, day, dd.mpDay || {}) * 10) / 10, shifts: mpEffWindows(r, day, dd.mpWin || {}), dihari: Math.round(mpDayDihari(r, day, dd.mpDay || {}, dd.mpWin || {}, dd.mpWinCount || {}) * 10) / 10 })) : [] });
      if (s.shared && Array.isArray(s.schedule)) {
        s.schedule.forEach(day => {
          const c = Number(day.count) || 0;
          t.peak = Math.max(t.peak, c);
          if (s.type === "Labours") { const k = `${day.date}|${day.phase || ""}`; const prev = labDays.get(k); labDays.set(k, { label: phaseLbl(day), count: Math.max(c, prev ? prev.count : 0) }); }
        });
      } else t.peak += Number(r.count) || 0;
      byType.set(s.type, t);
    });
    byDept.push({ dept: d, cost: dCost, dihari: dDihari, labDihari: dLab });
    total += dCost; totalDihari += dDihari;
  });
  return { types: [...byType.values()].sort((a, b) => b.cost - a.cost), depts: byDept.sort((a, b) => b.cost - a.cost), labDays: [...labDays.values()], total, totalDihari };
}

// Does this deptOps-by-department map carry ANY actual head edit at all? Same "edited" test
// deptMpReconciled/aggregateEventManpower implicitly honor — used to decide whether there is
// anything ops-side worth showing a salesperson at all (an un-edited plan is identical to the
// Studio system estimate already on screen, so showing it again would just be noise).
export function hasAnyMpEdits(deptOpsByDept) {
  return Object.values(deptOpsByDept || {}).some((dd) => dd && (
    (dd.mpOverrides && Object.keys(dd.mpOverrides).length) ||
    (Array.isArray(dd.mpExtra) && dd.mpExtra.length) ||
    (dd.mpDay && Object.keys(dd.mpDay).length) ||
    (dd.mpWin && Object.keys(dd.mpWin).length) ||
    (dd.mpWinCount && Object.keys(dd.mpWinCount).length) ||
    (Array.isArray(dd.mp) && dd.mp.length)
  ));
}

// ── WHICH EVENT ORDERS OPS PLANS FOR ──
// Dept Ops lists only sold/finalised deals: a pending or cancelled one has nothing to plan, and
// a deal in review has numbers that are still moving. Shared rather than redeclared because the
// Calendar tab has to apply the SAME test before offering to open an event in Planning — if the
// two drifted, a calendar entry could link through to an event Dept Ops refuses to show.
export const DEAD_EVENT_STATUS = new Set(["pending", "cancelled", "review"]);
export const isLiveEventOrder = (eo) => !!(eo?.status && !DEAD_EVENT_STATUS.has(eo.status));

// Indian mobile number input: digits only, capped at 10. Tolerates a pasted "+91…" or a leading
// "0" (the same normalisation Studio's client-phone field uses), so "+91 98765 43210" → "9876543210".
export const phone10 = (v) => {
  let d = String(v ?? "").replace(/\D/g, "");
  if (d.length > 10 && d.startsWith("91")) d = d.slice(2);
  else if (d.length > 10 && d.startsWith("0")) d = d.slice(1);
  return d.slice(0, 10);
};
