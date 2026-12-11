// ═══ Shared floral cost engine — the ONE implementation of "what does this function's ═══
// ═══ florals actually cost", used by both StudioApp.jsx's calcFnFloralSourcingCost     ═══
// ═══ (feeds the FUNCTIONS sidebar, Dept Income, truck loading) and DCFloralsTab.jsx's  ═══
// ═══ own Florals tab (the per-element/per-flower "how" breakdown).                    ═══
//
// Before this module existed, those were two ~350-line hand-rolled copies of the same
// per-element resolution (invId/patternId/Rate-Card identity, real/artificial blend %,
// the repeat-zone quantity cut, kit sub-item expansion, real_only/mapping flower types,
// manual swap overrides) that drifted apart repeatedly — confirmed live: Mehendi showing
// ₹1,887 on the sidebar and ₹298 on the Florals tab for the SAME function, because the
// sidebar's copy and the tab's copy had each picked up fixes the other one missed.
//
// What stays OUTSIDE this module, by design, not oversight: the two callers deliberately
// want different final NUMBERS from the same per-flower aggregate —
//   - calcFnFloralSourcingCost re-prices the real side at whole mandi-bundle quantities
//     (owner ask: P&L must cost what will actually be PAID at the mandi, not a fractional
//     estimate) — see buildMandiBreakdown below, which both callers can use for that.
//   - DCFloralsTab.jsx shows the exact fractional need, because its job is to explain the
//     derivation precisely, not to state a purchase order.
// That split is intentional product behaviour, not drift, so it is left to each caller.
//
// ═══ Cross-function FLOWER reuse (2026-10-19 redesign) ═══
// Previously: a zone auto-reused at a flat ×0.2 real / ×0.7 artificial quantity whenever a
// same-day/adjacent-day, same-venue sibling function ALSO had a zone of the same KEY enabled —
// regardless of what flowers that sibling's zone actually held. Confirmed live on Taj Test
// Client: Mehendi's "stage" zone (Marigold String / genda) got the cut because Get Together's
// and Cocktail's "stage" zones existed too — but those held completely different flowers
// (Flower Reet, Greens Reet). The zone NAME matched; nothing physical actually did.
//
// Owner's replacement rule: reuse is now about the FLOWER PALETTE actually selected in Build
// (fn.fnFlowerPalette — the same field the artificial-bunch Colour Split already reads), not a
// zone key —
//   - Eligibility is gated PER PRECEDING FUNCTION: the single chronologically NEAREST earlier
//     function at the same venue, within the existing day-adjacency window (same day, or
//     exactly the day before) — not a merged pool of every eligible sibling.
//   - For colours present in BOTH functions' own selected palettes, a flower that the EXACT
//     SAME species+colour was also used for in the preceding function is credited
//     FLOWER_REUSE_RATE (80%) of that preceding function's own (raw, uncredited) quantity —
//     real and artificial alike. A flower
//     whose colour isn't in the overlap, or that the preceding function never actually had, is
//     NOT credited even if the zone/function is otherwise eligible.
//   - A zone's own manual ✨Fresh/♻️Repeat toggle (unchanged control) bypasses the PALETTE
//     overlap requirement — the salesperson has already said "treat this as reused" — but the
//     credit is still looked up by actual species+colour match against the preceding function;
//     it can never invent a saving for a flower that function never had.
//
// ═══ Where "a flower's colour" comes from (2026-10-25, revised same day) ═══
// A flower's colour for the match above comes from Deal Check's own per-flower 🎨 picker (an
// explicit pick always wins), defaulting to this function's own dominant Flower Palette colour
// when the flower's own Mandi Catalogue colour VARIANT is explicitly tagged as belonging to that
// palette (IMS Admin → Mandi Catalogue, each variant's own "Palette" multi-select — a variant can
// belong to more than one, e.g. a blush-peach rose tagged both White and Pastel). Briefly tried a
// single fixed tag on the PARENT flower instead of its variants (same day) — reverted: a flower's
// variants are genuinely different physical colours (Rose comes in red/white/peach/yellow/…), so
// one tag per species couldn't represent that, and the earlier (2026-10-20) fuzzy NAME match
// ("peach" vs a palette label) was unreliable — this replaces that guess with an explicit,
// curated tag per variant instead. Variant-level palette tagging only applies to flowerType
// "flower" rows (IMS Admin UI) — greens/real-only/mapping items have no palette picker at all,
// so they're simply never reuse-eligible under this mechanism.

import { reusePctForDate } from "./floralReuseSeasons.js";
import { matchFlowerPattern, sizeClassToPatternKey, normalizeSizeClass, convertFlowerQty, walkKitFloralParts, mapPcsPerUnit, mapIsFull, resolveSizeKey } from "../ims/flowerHelpers";
import { repeatCatFor, parseFlowerPalette, fuzzyColourMatch } from "./pricing";
import { artShortFractions } from "./artStockFallback.js";
import { shiftToTiming } from "./manpowerCount";
import { venueKey } from "../venueKey.js";

// The one reuse rate — credited the same way against both real (fresh) quantity and
// artificial-bunch-equivalent quantity, per the owner's own call (no separate real/artificial
// rates the way the old zone-key system had).
export const FLOWER_REUSE_RATE = 0.8;
// opts.reuseSeasons (setting "floralReuseSeasons") overrides it by the function's month - see floralReuseSeasons.js.

const TIMING_ORDER = { brunch: 0, lunch: 1, sundowner: 2, dinner: 3 };
// A sortable (date, time-of-day) key: whole days apart dominate (×10), same-day ordering
// (brunch < lunch < sundowner < dinner) breaks ties within one day.
function fnSortKey(f) {
  const t = Date.parse(f?.fnDate || "");
  if (!Number.isFinite(t)) return null;
  const dayIndex = Math.round(t / 86400000);
  const timing = TIMING_ORDER[shiftToTiming(f?.fnShift)] ?? 3;
  return dayIndex * 10 + timing;
}

/**
 * The single chronologically NEAREST earlier function at the same venue as `fn`, within the
 * existing reuse-eligible window (same calendar day, or exactly the day before) — or null if
 * none exists. Deliberately NOT a merged pool of every eligible sibling (unlike
 * findCrossFnReuseSource, still used by truss/transport/inventory-qty reuse) — the owner's own
 * call for flower-palette reuse specifically: a function only ever looks at the ONE function
 * immediately before it, never further back.
 */
export function findImmediatePrecedingFn(fn, allFns) {
  if (!fn?.fnVenue || !fn?.fnDate) return null;
  const venue = venueKey(fn.fnVenue);
  const myKey = fnSortKey(fn);
  if (myKey == null) return null;
  const myDay = Math.floor(myKey / 10);
  let best = null, bestKey = -Infinity;
  (allFns || []).forEach((f) => {
    if (f === fn || f.fnIdx === fn.fnIdx || !f.fnVenue || !f.fnDate) return;
    if (venueKey(f.fnVenue) !== venue) return;
    const k = fnSortKey(f);
    if (k == null || k >= myKey) return; // must be strictly chronologically before fn
    const fDay = Math.floor(k / 10);
    if (myDay - fDay > 1) return; // same day or exactly one day before, same as every other reuse rule
    if (k > bestKey) { bestKey = k; best = f; }
  });
  return best;
}

const fnPaletteColors = (fn) => parseFlowerPalette(fn?.fnFlowerPalette || "").map((c) => c.name);

/** Colours present in BOTH functions' own selected palettes (exact match, case-insensitive —
 * NOT fuzzy: "White" and "Off-White" are deliberately different swatches here, unlike matching
 * a flower's own name against a palette colour below, which does want substring leniency). */
function paletteOverlapColors(fn, precedingFn) {
  const mine = fnPaletteColors(fn), theirs = fnPaletteColors(precedingFn);
  if (!mine.length || !theirs.length) return [];
  const theirsNorm = new Set(theirs.map((c) => c.toLowerCase().trim()));
  return mine.filter((c) => theirsNorm.has(c.toLowerCase().trim()));
}

/** Highest-ratio colour in this function's own Flower Palette (fn.fnFlowerPalette — the same
 * field the artificial-bunch Colour Split already reads), or null if no palette is set. */
function dominantPaletteColor(fn) {
  const colors = parseFlowerPalette(fn?.fnFlowerPalette || "");
  if (!colors.length) return null;
  let best = colors[0];
  for (const c of colors) if (c.pct > best.pct) best = c;
  return best.name;
}

/**
 * A flower with no EXPLICIT colour pick still defaults to this function's own dominant Flower
 * Palette colour, when one of the flower's priced colour variants is explicitly tagged (IMS
 * Admin → Mandi Catalogue, each variant's own "Palette" multi-select) as belonging to that
 * colour — a salesperson shouldn't have to open the 🎨 picker on every single flower for reuse
 * (or its sourcing cost/reference photo) to work by default; the palette they already picked
 * should apply to every real flower whose variants are tagged for it, and the picker is then
 * only for flowers that should deviate from it. Returns the same ranked-row shape a manual pick
 * stores (so it can stand in for one anywhere that reads it), or null if there's no palette, this
 * flower has no colour variants at all, or none of them are tagged with the dominant colour.
 */
function defaultColorPref(fn, parent) {
  const variants = Array.isArray(parent?.colorVariants) ? parent.colorVariants : [];
  if (!variants.length) return null;
  const dominant = dominantPaletteColor(fn);
  if (!dominant) return null;
  const match = variants.find((v) => Array.isArray(v.palette) && v.palette.some((c) => fuzzyColourMatch(dominant, c)));
  if (!match) return null;
  return [{ variantId: match.variantId, label: match.name || "", photoUrl: match.photoUrl || null, rate: Number(match.currentPrice) || 0 }];
}

/**
 * The ranked colour-preference rows actually in effect for this flower on this function: an
 * explicit pick — or an explicit Clear-all, stored as [] by the 🎨 picker — always wins; only
 * when the key has never been touched at all (colorPrefsForFn[parentId] is undefined) does the
 * palette default above apply. That distinction is what stops the default from silently
 * reasserting itself over a salesperson's deliberate "no colour" clear.
 */
export function effectiveColorPrefRows(colorPrefsForFn, parentId, fn, parent) {
  const explicit = colorPrefsForFn?.[parentId];
  if (explicit !== undefined) return explicit;
  return defaultColorPref(fn, parent) || [];
}

/**
 * What colour was this specific flower (by its resolved mandi parentId) actually SET to for
 * this function — an explicit per-flower colour-preference ranking (1st choice), a manual swap
 * override, or the function's own Flower Palette default (via a tagged colour variant) above.
 * Returns null when this flower has no resolvable colour at all (no pick, no override, no
 * matching palette-tagged variant) — never assumed to match anything in that case.
 */
function resolvedFlowerColour(parentId, colorPrefsForFn, overrideByParentId, fn, parent) {
  if (!parentId) return null;
  const prefArr = effectiveColorPrefRows(colorPrefsForFn, parentId, fn, parent);
  if (Array.isArray(prefArr) && prefArr.length > 0 && prefArr[0]?.label) return prefArr[0].label;
  const override = overrideByParentId?.get(parentId);
  if (override?.colorVariant?.label) return override.colorVariant.label;
  return null;
}

/**
 * The size key ("small"/"medium"/"big") for a floral-recipe element with NO backing inventory
 * item (no el.invId — e.g. a pure flower-recipe item like "Flower Reet"). Always driven by the
 * element's OWN size pick (Build's S/M/B size-picker), exactly like the invItem branch's own
 * sizeClassToPatternKey/normalizeSizeClass resolution does — never gated on the rate-card/
 * pattern's inhouseMode, which has nothing to do with whether Build's size-picker was used.
 *
 * Bug fixed 2026-11-16 (owner report): a "flat"-inhouseMode "Floral Reet" element with size "B"
 * picked in Build showed as "Medium" in IMS Dept Ops, because this used to only honor elSize
 * when inhouseMode === "smb" and fell through to a hardcoded "medium" otherwise — silently
 * discarding the salesperson's size choice for every non-"smb" item. Was defined twice,
 * identically, once inside computeFnRawFlowerUsage and once inside computeFnFloralCost; both
 * call sites now share this one copy.
 */
// The real % a kit pins on one of its parts (its subItems / kitOverrides entry, KitComponentsEditor) - {} when none. Build prices the
// part at it (recipeCost override.realPct / kitFloralCompDelta c.realPct); the costing must use it too, or the part follows the
// function's ratio and draws artificial stock it does not use (review 2026-12-11).
function pinnedRealPctOf(node) {
  const v = node?.raw?.realPct;
  return typeof v === "number" && v >= 0 && v <= 100 ? { realPct: v } : {};
}

function sizeFromMode(elSize) {
  const s = (elSize || "M").toUpperCase();
  return s === "S" ? "small" : s === "B" ? "big" : "medium";
}

/**
 * The raw (uncredited — no repeat cut of any kind applied) per-flower need for one function,
 * keyed by the EXACT recipe ingredient id (`fl.flowerId`, a bare mandi-catalogue parent id or a
 * specific colour-variant id — "same species AND colour" per the owner's own call) rather than
 * the resolved/collapsed parentId computeFnFloralCost's own flowerAgg uses for display. Used
 * ONLY to look up "how much of this exact flower did the PRECEDING function actually need" when
 * costing a later function's own reuse credit — never shown directly, so it skips everything
 * cost/trace/swap-override/income does not need: no realCost, no artCost, no elementBreakdown.
 */
export function computeFnRawFlowerUsage(fn, opts) {
  const {
    flowerPatterns = [], mandiCatalogue = [], rcItems = [], rcFloralModeByKey = {},
    resolveMandiFlower, imsInventory = [], dcInventoryCache = [], floralRatio = 70,
    // This function's OWN colour preferences (opts.colorPrefsForFn is scoped to whichever `fn` is
    // actually passed in here by the caller — computeFnFloralCost re-scopes it to the PRECEDING
    // function's own slice before calling this, since the credit needs to know what colour THAT
    // function's own flowers were actually picked as, not the later function's).
    colorPrefsForFn = {},
  } = opts || {};
  const fnOverrides = fn?.floralOverrides || { rows: [] };
  const overrideByParentId = new Map();
  (fnOverrides.rows || []).forEach((r) => { if (r?.flowerId) overrideByParentId.set(r.flowerId, r); });
  const findInv = (id) => (!id ? null : (imsInventory.find((i) => i.id === id) || (dcInventoryCache || []).find((i) => i.id === id)));
  const fnFloralRatio = typeof fn?.floralRatio === "number" ? fn.floralRatio : (typeof floralRatio === "number" ? floralRatio : 70);
  const resolveRealPct = (el, rc, invItem, elPattern) => {
    // an inventory item of an "Art" sub-category is always 0% real - its card has no Ratio / % (owner call 2026-12-06)
    if (invItem && rcFloralModeByKey?.[String(invItem.subCat || invItem.subcategory || "").trim().toLowerCase()] === "artificial") return 0;
    if (typeof el.realPct === "number" && el.realPct >= 0 && el.realPct <= 100) return el.realPct;
    const subKey = String((invItem && (invItem.subCat || invItem.subcategory)) || elPattern?.sub || rc?.sub || rc?.imsAlias || "").trim().toLowerCase();
    const subMode = subKey ? rcFloralModeByKey?.[subKey] : undefined;
    if (subMode === "real") return 100;
    if (subMode === "artificial") return 0;
    if (!invItem && !elPattern) {
      const mode = String(rc?.floralMode || "").toLowerCase();
      if (mode === "real") return 100;
      if (mode === "artificial") return 0;
      if (typeof rc?.defaultRealPct === "number") return rc.defaultRealPct;
    }
    return Math.max(0, Math.min(100, 100 - fnFloralRatio));
  };

  const usage = new Map(); // fl.flowerId -> { realQty, artUnits, parent, variant, colour }
  const add = (flowerId, realQty, artUnits, parent, variant) => {
    const prev = usage.get(flowerId) || { realQty: 0, artUnits: 0, parent: null, variant: null, colour: null };
    prev.realQty += realQty; prev.artUnits += artUnits;
    if (!prev.parent && parent) prev.parent = parent;
    if (!prev.variant && variant) prev.variant = variant;
    if (!prev.colour) prev.colour = resolvedFlowerColour(parent?.id || flowerId, colorPrefsForFn, overrideByParentId, fn, parent);
    usage.set(flowerId, prev);
  };

  Object.entries(fn?.zoneElements || {}).forEach(([zk, elems]) => {
    if (!fn.enabledEls?.[zk]) return;
    const expandedElems = [];
    (elems || []).forEach((el) => {
      if (el.foc) return; // left at the venue from a previous event — nothing bought, no reuse credit earned
      expandedElems.push(el);
      const kitInvItem = findInv(el.invId);
      // Same rule as computeFnFloralCost below (kept in sync manually — fixed together, 2026-11-12):
      // el.kitOverrides (the deal's own edit) checked FIRST, master subItems only as fallback — so an
      // edited kit whose master subItems is empty, or whose invId can't resolve here, still
      // contributes its el.kitOverrides recipe to the preceding-function reuse credit. walkKitFloralParts
      // (lib/ims/flowerHelpers.js) recurses into a NESTED kit's own recipe/component too, at any depth
      // (fixed alongside computeFnFloralCost — owner report, 2026-11-13).
      walkKitFloralParts(kitInvItem, el.qty || 0, [...imsInventory, ...dcInventoryCache], el.kitOverrides, (node) => {
        if (node.patternId) { expandedElems.push({ name: `${node.kitParent} · recipe`, patternId: node.patternId, qty: node.qty, size: node.size || el.size, ...pinnedRealPctOf(node) }); return; }
        // florals-category only — same scope the old one-level code had (see computeFnFloralCost's
        // own matching comment, "F3").
        if (String(node.item.cat || node.item.category || "").toLowerCase() !== "florals") return;
        expandedElems.push({ name: node.item.name, invId: node.item.id, qty: node.qty, size: node.size || el.size, ...pinnedRealPctOf(node) });
      }, el.name || kitInvItem?.name);
    });
    expandedElems.forEach((el) => {
      const elName = (el.name || "").toLowerCase().trim();
      const elQty = el.qty || 0;
      // A raw mandi commodity (el.mandiId) — same shape as computeFnFloralCost's own mandiId
      // branch, kept in sync manually. Recorded here too so a LATER function's reuse-credit lookup
      // (precedingUsage.get(el.mandiId)) has something to find — without this, a direct mandi add
      // could never be credited as "reused from yesterday" by a following function, the same gap
      // that used to leave it out of the mandi list/actuals entirely (fixed alongside).
      if (el.mandiId) {
        const parent = mandiCatalogue.find((m) => m.id === el.mandiId);
        if (!parent) return;
        const variant = el.mandiVariantId ? (parent.colorVariants || []).find((v) => v.variantId === el.mandiVariantId) : null;
        add(el.mandiId, elQty, 0, parent, variant || null);
        return;
      }
      // Same rule as computeFnFloralCost above (kept in sync manually): an explicit pattern
      // reference either resolves live or this element contributes nothing here — never guessed by
      // fuzzy name matching against its own decorated label.
      const elPattern = el.patternId ? flowerPatterns.find((p) => p.id === el.patternId) : null;
      if (el.patternId && !elPattern) return;
      let rc = rcItems.find((i) => (i.name || "").toLowerCase().trim() === elName);
      if (!rc && elName.length >= 4) {
        rc = rcItems.find((i) => {
          if (String(i.cat || "").toLowerCase() !== "florals") return false;
          const n = (i.name || "").toLowerCase().trim();
          return n && n.length >= 4 && (elName.includes(n) || n.includes(elName));
        });
      }
      const invItem = findInv(el.invId);
      const pattern = elPattern
        || (invItem ? matchFlowerPattern(invItem, flowerPatterns) : null)
        || matchFlowerPattern({ subcategory: rc?.sub, name: rc?.name || el.name }, flowerPatterns);
      if (!pattern) return;
      const realPct = resolveRealPct(el, rc, invItem, elPattern);
      const realFrac = realPct / 100, artFrac = 1 - realFrac;
      const sizeKey = (invItem || elPattern) ? sizeClassToPatternKey(normalizeSizeClass(el.size || "B")) : sizeFromMode(el.size); // a recipe element with no size saved is B, as Build shows and prices it (getElPriceFromPattern) - it was M here
      const sizes = pattern.sizes || {};
      const sk = resolveSizeKey(sizes, sizeKey); // same column as computeFnFloralCost and the guest price
      const comp = sk ? sizes[sk] : null;
      if (!comp || !Array.isArray(comp.flowers)) return;
      comp.flowers.forEach((fl) => {
        if (fl.invItemId) return; // a physical rented prop, never a flower-reuse candidate
        const resolved = resolveMandiFlower(fl.flowerId, mandiCatalogue);
        const parent = resolved?.parent || null;
        const flowerType = parent?.flowerType || (parent?.isGreen ? "green" : "flower");
        // A "mapping" flower (a manufactured/reusable form substituted by a specific IMS inventory
        // item, e.g. "Rajnigandha 3ft") is always 100% inventory-sourced regardless of this
        // element's own real/artificial slider — same fix as computeFnFloralCost's matching skip
        // below (owner report, 2026-11-30: it showed up as a real quantity to buy at mandi).
        // A mapping flower follows the element's real/artificial split like any flower (owner call 2026-12-06) - its artificial
        // share is the mapped inventory item instead of bunches.
        // ... unless it is switched to "100% inventory" (mapIsFull, the Rajni chain flowers): then always the whole quantity from the item
        const effRealFrac = flowerType === "real_only" ? 1 : mapIsFull(parent) ? 0 : realFrac;
        const effArtFrac = flowerType === "real_only" ? 0 : mapIsFull(parent) ? 1 : artFrac;
        const realQty = (fl.qty || 0) * elQty * effRealFrac;
        const artUnits = (fl.qty || 0) * elQty * effArtFrac;
        add(fl.flowerId, realQty, artUnits, parent, resolved?.variant || null);
      });
    });
  });
  return usage;
}

/**
 * Computes the full per-element / per-flower floral cost breakdown for one function.
 *
 * @param {object} fn - the function (from collectAllFunctionData()) to cost.
 * @param {object[]} allFns - every function in the booking (collectAllFunctionData()'s own
 *   return) — needed to find the immediately preceding function for reuse crediting.
 * @param {object} opts
 * @param {object[]} opts.flowerPatterns
 * @param {object[]} opts.mandiCatalogue
 * @param {object} opts.mandiMults - season → multiplier
 * @param {object} opts.seasonMap - fnDate → season key
 * @param {number} opts.floralRatio - deal-wide default real % fallback
 * @param {object[]} opts.rcItems - Rate Card rows
 * @param {object} opts.rcFloralModeByKey - sub-category key → "real"|"artificial" override
 * @param {function} opts.resolveMandiFlower
 * @param {object[]} opts.imsInventory - boot-time IMS inventory snapshot
 * @param {object[]} opts.dcInventoryCache - Deal Check's freshly-fetched inventory cache
 * @param {object} [opts.colorPrefsForFn] - parentId → ranked colour preference rows, for `fn` itself
 * @param {object} [opts.colorPrefsByFnIdx] - fnIdx → colorPrefsForFn, for every OTHER function —
 *   needed to look up the PRECEDING function's own colour pick per flower when crediting reuse
 *   (see computeFnRawFlowerUsage's own `colour` field)
 * @param {number} [opts.artFlowerRatePerKg]
 * @param {number} [opts.artFlowerBunchesPerKg]
 * @param {number} [opts.artGreenRatePerKg]
 * @param {number} [opts.artGreenBunchesPerKg]
 * @param {function} [opts.resolveRcRate] - (rc, sizeUpper) => {realRate, artRate}; only the
 *   billed-income figure needs this — omit it (the tab does) and income stays {real:0, art:0}.
 * @param {function} [opts.mappedFreeOf] - (inventoryItemId) => pieces of that item FREE on this function's date (stock less what
 *   other deals hold), or a non-finite number / null for "unknown, no limit". A mapping flower's artificial pieces are drawn from it
 *   in element order; the pieces it cannot cover are bought as the SAME flower in real form instead (owner ask 2026-12-10: 50
 *   artificial wanted, 30 in stock -> 30 stay artificial at the artificial rate, 20 become real at the real rate).
 * @param {object} [opts.artStock] - { flowers: [{share, freeKg}], greensFreeKg } (artStockFallback.js artStockFor): the free stock of the
 *   colour items / green items the generic artificial kg comes from. What it cannot cover is bought as real flower (a second pass).
 * @param {object} [opts.reuseSeasons] - setting "floralReuseSeasons" ({defaultPct, rules:[{months,pct}]}): the reuse % by the
 *   function's month; absent → FLOWER_REUSE_RATE (80%).
 * @param {boolean} [opts.ignoreRepeatCuts] - internal: compute the fully-fresh, uncredited need
 *   with no reuse applied at all. Used by this function itself when it needs a PRECEDING
 *   function's own raw usage to credit against — that function's displayed/billed figure should
 *   never recursively depend on what's bought it ITS OWN preceding function, since the physical
 *   quantity standing at its own event is the full need regardless of how it was sourced.
 */
export function computeFnFloralCost(fn, allFns, opts) {
  const first = computeFnFloralCostCore(fn, allFns, opts);
  // Generic artificial flowers / greens vs stock (artStockFallback.js): when the colour items' (or the greens') free stock cannot cover
  // the artificial kg, the function is costed again with that share of every artificial line bought as real flower instead.
  const st = opts?.artStock;
  if (!st || opts?.ignoreRepeatCuts) return first;
  const bpkF = Number(opts?.artFlowerBunchesPerKg) || 16, bpkG = Number(opts?.artGreenBunchesPerKg) || 23;
  // artNeedKg: the artificial kg the function needs before any stock limit (Build's Flower Palette picker weighs each colour by it)
  const artNeedKg = { flowers: (first.artFlowerBunches || 0) / bpkF, greens: (first.artGreenBunches || 0) / bpkG };
  const fr = artShortFractions(st, artNeedKg.flowers, artNeedKg.greens);
  if (!(fr.flowers > 0 || fr.greens > 0)) return { ...first, artNeedKg };
  return { ...computeFnFloralCostCore(fn, allFns, { ...opts, artShortFrac: fr.flowers, artShortFracG: fr.greens }), artNeedKg };
}

function computeFnFloralCostCore(fn, allFns, opts) {
  const {
    flowerPatterns = [], mandiCatalogue = [], mandiMults = {}, seasonMap = {},
    floralRatio = 70, rcItems = [], rcFloralModeByKey = {}, resolveMandiFlower,
    imsInventory = [], dcInventoryCache = [], colorPrefsForFn = {}, colorPrefsByFnIdx = {},
    artFlowerRatePerKg = 50, artFlowerBunchesPerKg = 16,
    artGreenRatePerKg = 40, artGreenBunchesPerKg = 23,
    resolveRcRate = null, ignoreRepeatCuts = false, mappedFreeOf = null, artShortFrac = 0, artShortFracG = 0,
    billStockShortAsReal = false, reuseSeasons = null,
  } = opts || {};
  // the share of the preceding function's flowers credited as reused - by this function's month (admin's seasonal %, floralReuseSeasons.js)
  const reuseRate = (reuseSeasons ? reusePctForDate(reuseSeasons, fn?.fnDate) : FLOWER_REUSE_RATE * 100) / 100;
  const artFlowerBPK = artFlowerBunchesPerKg || 16;
  const artGreenBPK = artGreenBunchesPerKg || 23;
  const flowerPerBunchRate = artFlowerRatePerKg / artFlowerBPK;
  const greenPerBunchRate = artGreenRatePerKg / artGreenBPK;
  const fnFloralRatio = typeof fn?.floralRatio === "number" ? fn.floralRatio : (typeof floralRatio === "number" ? floralRatio : 70);
  // Build's own precedence: an element's OWN identity (invItem's sub-category, then its
  // recipe pattern's sub-category) decides the default real/artificial split; a Rate Card
  // row is only consulted when NEITHER identity exists, since a coincidental name-match
  // there is not what Build itself priced the element with.
  const resolveRealPct = (el, rc, invItem, elPattern) => {
    // an inventory item of an "Art" sub-category is always 0% real - its card has no Ratio / % (owner call 2026-12-06)
    if (invItem && rcFloralModeByKey?.[String(invItem.subCat || invItem.subcategory || "").trim().toLowerCase()] === "artificial") return 0;
    if (typeof el.realPct === "number" && el.realPct >= 0 && el.realPct <= 100) return el.realPct;
    const subKey = String((invItem && (invItem.subCat || invItem.subcategory)) || elPattern?.sub || rc?.sub || rc?.imsAlias || "").trim().toLowerCase();
    const subMode = subKey ? rcFloralModeByKey?.[subKey] : undefined;
    if (subMode === "real") return 100;
    if (subMode === "artificial") return 0;
    if (!invItem && !elPattern) {
      const mode = String(rc?.floralMode || "").toLowerCase();
      if (mode === "real") return 100;
      if (mode === "artificial") return 0;
      if (typeof rc?.defaultRealPct === "number") return rc.defaultRealPct;
    }
    return Math.max(0, Math.min(100, 100 - fnFloralRatio));
  };
  const findInv = (id) => !id ? null : (imsInventory.find(i => i.id === id) || (dcInventoryCache || []).find(i => i.id === id));

  // ── Cross-function flower-palette reuse: resolved ONCE per function, not per zone ──
  let precedingFn = null, overlapColors = [], precedingUsage = null;
  if (!ignoreRepeatCuts) {
    precedingFn = findImmediatePrecedingFn(fn, allFns || []);
    if (precedingFn) {
      overlapColors = paletteOverlapColors(fn, precedingFn);
      // The preceding function's OWN colour picks, not fn's — computeFnRawFlowerUsage resolves
      // each flower's `colour` field against whichever colorPrefsForFn it's handed.
      const precedingColorPrefs = colorPrefsByFnIdx?.[precedingFn.fnIdx] || {};
      precedingUsage = computeFnRawFlowerUsage(precedingFn, { ...opts, colorPrefsForFn: precedingColorPrefs });
    }
  }

  const flowerAgg = new Map();
  // What this function takes over from the function before it, per flower: a flower carried over in full has nothing left to
  // buy and is not in flowerAgg at all, so the credit is kept here for Dept Ops to name (liveFloralPlan.js).
  const carriedAgg = new Map();
  const addCarried = (id, name, unit, credit, full) => {
    const q = Math.min(Number(credit) || 0, Number(full) || 0);
    if (!id || !(q > 0.05)) return;
    const cur = carriedAgg.get(id) || { flowerId: id, name, unit, qty: 0 };
    cur.qty += q;
    carriedAgg.set(id, cur);
  };
  // Mapping-flower demand, keyed by the mapped INVENTORY item (not the mandi flower) — a mapping
  // flower's ARTIFICIAL share is sourced from that item (see the "mapping" branch below), so this is the
  // event's real draw on that item's stock. Feeds buildArtFlowerPlan's event-wide rollup, the
  // Studio-side input to the artificial-flower auto-purchase pipeline (lib/ims/artFlowerShortfall.js)
  // — same role flowerAgg plays for the mandi shopping list, just for stock instead of mandi cost.
  const mappedAgg = new Map();
  // Free pieces left per mapped inventory item, drawn down element by element (see opts.mappedFreeOf). Unknown stock = no limit.
  const mappedLeft = new Map();
  const drawMapped = (itemId, pcs) => {
    if (!mappedFreeOf || !itemId || !(pcs > 0)) return pcs;
    if (!mappedLeft.has(itemId)) {
      const raw = mappedFreeOf(itemId);
      const f = raw == null || (typeof raw === "string" && !raw.trim()) ? NaN : Number(raw); // null / blank = stock unknown, no limit
      mappedLeft.set(itemId, Number.isFinite(f) ? Math.max(0, f) : Infinity);
    }
    const take = Math.min(mappedLeft.get(itemId), pcs);
    mappedLeft.set(itemId, mappedLeft.get(itemId) - take);
    return take;
  };
  const elementBreakdown = [];
  const uncosted = [];
  let totalReal = 0, totalArtificial = 0, realIncome = 0, artIncome = 0, fixedExtras = 0;
  let artFlowerBunches = 0, artGreenBunches = 0, artFlowerBunchesFull = 0, artGreenBunchesFull = 0;
  // ── STOCK SHORT -> BILLED REAL ── (owner ask 2026-12-11) per Build element (`${zoneKey}|${index in the zone}`): the share (0..1) of
  // its ARTIFICIAL part the stock cannot cover - mapping pieces (mappedFreeOf) and generic artificial kg (artShortFrac) - weighted by
  // the artificial value of each flower line. The guest price bills that share at the real rate (lib/studio/floralStockBilling.js);
  // `parts` is the same for a kit's attached recipes (p:<patternId>) / floral components (i:<invId>). Reuse-credited units count in
  // neither side (they are not drawn from stock nor bought).
  // Each acc also keeps the short share of every recipe LINE (lines: "<index in the size's flowers>:<flowerId>" -> { short, need },
  // with the recipe id + size column it came from): the price moves only those lines to the real rate, each at its own real and
  // artificial rate (floralPatternUnitRates' stockLines), so a mixed recipe is billed exactly, not by one blended share.
  const shareAcc = new Map(); // key -> { self: acc, parts: Map(sub -> acc) }; acc = { nV, dV, nU, dU, lines, pid, size }
  const srcIdxOf = new Map(); // top-level element object -> its index in the zone
  const accOf = (zk, el) => {
    const idx = el._srcIdx ?? srcIdxOf.get(el);
    if (idx === undefined) return null;
    const key = `${zk}|${idx}`;
    if (!shareAcc.has(key)) shareAcc.set(key, { self: null, parts: new Map() });
    const rec = shareAcc.get(key);
    const blank = () => ({ nV: 0, dV: 0, nU: 0, dU: 0, lines: new Map(), pid: undefined, size: undefined });
    if (el._srcIdx === undefined) return rec.self || (rec.self = blank());
    const sub = el.patternId ? `p:${el.patternId}` : el.invId ? `i:${el.invId}` : null;
    if (!sub) return null;
    if (!rec.parts.has(sub)) rec.parts.set(sub, blank());
    return rec.parts.get(sub);
  };
  const shareOfAcc = (a) => (!a ? 0 : a.dV > 0 ? Math.min(1, a.nV / a.dV) : a.dU > 0 ? Math.min(1, a.nU / a.dU) : 0);
  // { pid, size, by: { lineKey: short share 0..1 } } - null when nothing is short, or when the same place was costed from two
  // different recipes / sizes (then the price falls back to the blended share).
  const linesOfAcc = (a) => {
    if (!a || !a.pid || !a.size || !a.lines.size) return null;
    const by = {};
    a.lines.forEach((v, k) => { if (v.need > 0 && v.short > 0) by[k] = Math.min(1, v.short / v.need); });
    return Object.keys(by).length ? { pid: a.pid, size: a.size, by } : null;
  };

  const fnOverrides = fn?.floralOverrides || { rows: [] };
  const overrideByParentId = new Map();
  (fnOverrides.rows || []).forEach(r => { if (r?.flowerId) overrideByParentId.set(r.flowerId, r); });

  Object.entries(fn?.zoneElements || {}).forEach(([zk, elems]) => {
    if (!fn.enabledEls?.[zk]) return;
    // The Elements chip, not the zone toggle alone (RC-30) — the flowers are elements. This
    // manual toggle bypasses the palette-overlap requirement below (the salesperson has
    // already declared the zone reused); it never bypasses the per-flower identity match,
    // which still only ever credits a flower the preceding function actually had.
    const manualRepeat = repeatCatFor(fn.zoneConfig?.[zk], "elements");
    const autoEligible = overlapColors.length > 0;
    const zoneRepeat = manualRepeat || autoEligible;
    const repeatLabel = manualRepeat ? "set to Repeat in Build"
      : autoEligible ? `carried over from ${precedingFn.fnType || "another function"} — shared palette colour${overlapColors.length > 1 ? "s" : ""}: ${overlapColors.join(", ")}`
      : null;

    // A kit's own subItems can carry floral content of their own — a flower-recipe add-on
    // (si.patternId, e.g. a floral topper baked into a stage kit) or a component item that is
    // itself categorized as florals — at ANY nesting depth (walkKitFloralParts, lib/ims/flowerHelpers.js:
    // a kit nested inside this kit, with its OWN attached recipe or floral component, used to be
    // invisible here too — the walk never went past the first level, same bug class as Build's own
    // pricing had, fixed alongside — owner report, 2026-11-13: "if a kit has another kit, the
    // crawlers can miss them too"). Named after the RECIPE/COMPONENT ITSELF, not a generic
    // "{kit name} · recipe" placeholder — the TOP-LEVEL kit's own name reaches every consumer via
    // _kitParent (grouping/folding on the PDF and Deal Check's per-element table), so this name is
    // free to say WHICH recipe, the thing someone opening "🧮 how" on the kit's row actually wants
    // to know.
    const expandedElems = [];
    (elems || []).forEach((el, srcIdx) => {
      if (el.foc) return; // left at the venue from a previous event — nothing bought, zero floral cost
      expandedElems.push(el);
      srcIdxOf.set(el, srcIdx);
      const kitInvItem = findInv(el.invId);
      walkKitFloralParts(kitInvItem, el.qty || 0, [...imsInventory, ...dcInventoryCache], el.kitOverrides, (node) => {
        if (node.patternId) {
          const recipeName = flowerPatterns.find(p => p?.id === node.patternId)?.name;
          expandedElems.push({ name: recipeName || `${node.kitParent} · recipe`, patternId: node.patternId, qty: node.qty, size: node.size || el.size, ...pinnedRealPctOf(node), _kitParent: node.kitParent, _srcIdx: srcIdx });
          return;
        }
        // florals-category only — same scope the old one-level code had; the walker itself no
        // longer pre-filters by category (review finding, 2026-11-13, "F3": a different consumer,
        // kitFloralCompDelta, needs ANY category, so that decision moved here, into this engine's
        // own consumption of the walk, rather than living inside the shared walker).
        if (String(node.item.cat || node.item.category || "").toLowerCase() !== "florals") return;
        expandedElems.push({ name: node.item.name, invId: node.item.id, qty: node.qty, size: node.size || el.size, ...pinnedRealPctOf(node), _kitParent: node.kitParent, _srcIdx: srcIdx });
      // _kitParent (6th arg) passed explicitly as el.name over kitInvItem?.name — the zone
      // element's own, possibly-renamed display name takes priority over the master catalogue's,
      // same precedence the old one-level code used, so a renamed kit still folds back correctly
      // on the zone page (which keys on the ELEMENT's own name, not the catalogue's). Works even
      // when kitInvItem itself fails to resolve (a kit deleted from the catalogue, migration 059,
      // whose el.kitOverrides still carries a live recipe — review finding, 2026-11-13, "F1": the
      // walker tolerates a null item as long as overrideSubItems is given, but still needs an
      // explicit name since there's no item.name to fall back to).
      }, el.name || kitInvItem?.name);
    });

    expandedElems.forEach(el => {
      const elName = (el.name || "").toLowerCase().trim();
      const elQty = el.qty || 0;
      // A raw mandi commodity added straight to a zone (el.mandiId, e.g. "Loose Petals"/Jaimala —
      // no recipe/pattern, no rentable IMS stock behind it; StudioApp.jsx's getElPriceFromMandi
      // prices it the same way: the picked colour variant's own rate, or the parent's, × markup%
      // for the GUEST price). This engine had no handling for this element shape at all before —
      // a direct mandi add never reached flowerAgg, so it silently never showed in Deal Check's own
      // Florals tab mandi list, the artificial/real actuals, or anywhere else this engine feeds
      // (IMS Dept Ops, Planning) — owner report, 2026-11-13. Always 100% real (no artificial side
      // exists for a direct mandi item), and the ACTUALS side bills at the bare mandi rate, same
      // convention every recipe ingredient below already uses — markup is a guest-price-only
      // concept, applied solely in getElPriceFromMandi, never here.
      if (el.mandiId) {
        const parent = mandiCatalogue.find(m => m.id === el.mandiId);
        if (!parent) { uncosted.push({ name: el.name || "(unnamed)", zoneKey: zk, qty: elQty, reason: "Mandi item not found" }); return; }
        const variant = el.mandiVariantId ? (parent.colorVariants || []).find(v => v.variantId === el.mandiVariantId) : null;
        const baseRate = Number((variant || parent).currentPrice) || 0;
        // mandi_flowers color variants carry `.name` (AdminSettingsTab.jsx), never `.label` — the
        // mandi list's own `colorVariant` field expects the DCFloralsTab.jsx shape
        // {variantId, label, photoUrl, rate}, built here the same way its own colour-picker does
        // (review finding, 2026-11-13: a bare `.label` read is always undefined, silently losing
        // the picked colour — both the swatch/photo AND the reuse-credit match against it).
        const variantColour = variant ? { variantId: variant.variantId, label: variant.name || "", photoUrl: variant.photoUrl || null, rate: Number(variant.currentPrice) || 0 } : null;
        const displayName = variantColour?.label ? `${parent.name} (${variantColour.label})` : parent.name;
        // Same reuse-credit mechanism every recipe ingredient gets (FLOWER_REUSE_RATE × the
        // preceding function's own usage of this exact species, gated on a matching colour) —
        // species identity is keyed on el.mandiId here, the same id computeFnRawFlowerUsage must
        // also record this element under for the credit to ever find anything (fixed alongside).
        const pUsage = precedingUsage?.get(el.mandiId) || null;
        const myColour = variantColour?.label || resolvedFlowerColour(el.mandiId, colorPrefsForFn, overrideByParentId, fn, parent);
        const colorEligible = manualRepeat || (autoEligible && !!pUsage && !!myColour && !!pUsage.colour && fuzzyColourMatch(myColour, pUsage.colour));
        const reuseCredit = (colorEligible && pUsage) ? reuseRate * pUsage.realQty : 0;
        const totalQty = Math.max(0, elQty - reuseCredit);
        addCarried(el.mandiId, displayName, parent.unit || "kg", reuseCredit, elQty);
        const lineCost = totalQty * baseRate;
        totalReal += lineCost;
        // No pattern.sizes concept for a raw mandi commodity — el.size (if any) is recorded as-is,
        // not resolved through sizeClassToPatternKey/sizeFromMode (those need a recipe to size).
        const mandiSizeKey = el.size || null;
        const realLinesForEl = [{ flowerId: el.mandiId, name: displayName, perPattern: 1, qty: totalQty, qtyFull: elQty, reuseCredit, unit: parent.unit || "kg", unitPrice: baseRate, lineCost, realOnly: true, variantPicked: variantColour?.label || null }];
        elementBreakdown.push({ name: el.name || parent.name, zoneKey: zk, qty: elQty, realPct: 100, realCost: lineCost, artCost: 0, total: lineCost, hasPattern: false, realLines: realLinesForEl, size: mandiSizeKey, artLines: [], artBunchesFlower: 0, artBunchesGreen: 0, artBunchesFlowerFull: 0, artBunchesGreenFull: 0, flowerPerBunchRate, greenPerBunchRate, isInvOnlyNoPattern: false, repeatZone: zoneRepeat, repeatLabel, kitParent: el._kitParent || null });
        if (totalQty > 0) {
          const prev = flowerAgg.get(el.mandiId) || { flowerId: el.mandiId, name: displayName, totalQty: 0, totalQtyFull: 0, totalCost: 0, unit: parent.unit || "kg", unitPrice: baseRate, contributors: [], realOnly: true, flowerType: parent.flowerType || "flower", variantPicked: variantColour?.label || null, colorVariant: variantColour, colorPrefs: null };
          prev.totalQty += totalQty;
          prev.totalQtyFull += elQty;
          prev.totalCost += lineCost;
          prev.unitPrice = prev.totalQty > 0 ? prev.totalCost / prev.totalQty : baseRate;
          prev.contributors.push({ elName: el.name || parent.name, zoneKey: zk, elQty, perPattern: 1, realFrac: 1, contribution: totalQty, repeatZone: zoneRepeat, reuseCredit, repeatLabel, size: mandiSizeKey, realOnly: true });
          flowerAgg.set(el.mandiId, prev);
        }
        return;
      }
      // An explicit pattern reference — el.patternId, set either by the kit-walk above (a kit's
      // attached recipe add-on) or already present on a plain top-level recipe-only zone element
      // (Build's own "+ Add element" pure-recipe flow) — either resolves to a LIVE pattern or it
      // doesn't; never guessed. It is checked BEFORE the rc/fuzzy-matching below and returns
      // immediately when missing — never falling through to a name/Rate-Card guess against its own
      // decorated label ("Tree · recipe" for a kit add-on; the element's own name otherwise),
      // which could spuriously match an unrelated flower or Rate-Card row by name coincidence and
      // fabricate real-looking bunch/cost numbers for a recipe that no longer exists. A deleted
      // flower pattern is gone everywhere now (owner decision, 2026-11-12, reversing the
      // deleted-catalogue "keep pricing it" fallback for THIS one catalogue type only — inventory
      // items/carpet/print materials still price at their last-known rate via that same snapshot,
      // migration 059, untouched here).
      const elPattern = el.patternId ? flowerPatterns.find(p => p.id === el.patternId) : null;
      if (el.patternId && !elPattern) {
        uncosted.push({ name: el.name || "(unnamed)", zoneKey: zk, qty: elQty, reason: "Recipe deleted — no longer in the Flower Patterns library" });
        return;
      }
      // Both the exact match and the substring fallback are scoped to the Rate Card's OWN
      // florals category — an exact name coincidence with a lighting/furnishing/other Rate
      // Card row (e.g. a "Warm LED" or "Sethi Bolster" element) used to slip through here
      // un-scoped, dragging that non-floral element into this florals cost/income breakdown
      // (and, when resolveRcRate was supplied, into realIncome/artIncome too) purely because
      // its name happened to match SOME Rate Card row, in any category.
      let rc = rcItems.find(i => String(i.cat || "").toLowerCase() === "florals" && (i.name || "").toLowerCase().trim() === elName);
      // Both names need ≥4 chars before substring matching — a short name like "T" or "Pot"
      // can spuriously substring-match an unrelated florals Rate Card row otherwise.
      if (!rc && elName.length >= 4) {
        rc = rcItems.find(i => {
          if (String(i.cat || "").toLowerCase() !== "florals") return false;
          const n = (i.name || "").toLowerCase().trim();
          return n && n.length >= 4 && (elName.includes(n) || n.includes(elName));
        });
      }
      const invItem = findInv(el.invId);
      const invIsFloral = !!invItem && String(invItem.cat || invItem.category || "").toLowerCase() === "florals";
      let pattern = elPattern
        || (invItem ? matchFlowerPattern(invItem, flowerPatterns) : null)
        || matchFlowerPattern({ subcategory: rc?.sub, name: rc?.name || el.name }, flowerPatterns);
      // A real, resolvable IMS inventory item that is NOT in the florals category (lighting,
      // furnishing, etc.) — definitively not a floral element, skip it silently. This is the
      // other half of the same bug as the rc scoping above: el.invId resolving to a known,
      // non-floral item used to be treated as "identified" and fall through to the per-element
      // breakdown with hasPattern:false, surfacing a "⚠ No IMS pattern" warning on something
      // that was never a floral element in the first place (a lighting fixture, a cushion
      // cover, a bolster — none of these have or need a flower recipe).
      if (invItem && !invIsFloral) return;
      if (!rc && !elPattern && !invItem && !pattern) {
        uncosted.push({ name: el.name || "(unnamed)", zoneKey: zk, qty: elQty, reason: "No rate-card entry or recipe" });
        return;
      }
      const realPct = resolveRealPct(el, rc, invItem, elPattern);
      const realFrac = realPct / 100;
      const artFrac = 1 - realFrac;
      const sizeKey = (invItem || elPattern) ? sizeClassToPatternKey(normalizeSizeClass(el.size || "B")) : sizeFromMode(el.size); // a recipe element with no size saved is B, as Build shows and prices it (getElPriceFromPattern) - it was M here

      // Billed income split (real portion at the inhouse rate, artificial at the artificial
      // rate) — only computed when the caller supplies resolveRcRate (the sourcing-cost
      // rollup needs it for Dept Income; the Florals tab's own display does not).
      // moved: the share of the artificial part bought real because stock is short (billed real only with billStockShortAsReal)
      const incRates = (rc && resolveRcRate) ? resolveRcRate(rc, String(el.size || "").toUpperCase()) : null;
      const addIncome = (moved) => {
        if (!incRates) return;
        const m = billStockShortAsReal ? Math.max(0, Math.min(1, Number(moved) || 0)) : 0;
        realIncome += elQty * (realFrac + artFrac * m) * incRates.realRate; artIncome += elQty * artFrac * (1 - m) * incRates.artRate;
      };

      const realLines = [];
      const invItemLines = [];
      let patternExtraCost = 0;
      if (!pattern) {
        addIncome(0);
        // Floral by identity but nothing to price it by — recorded, not dropped, so the
        // money is traceable to "priced as plain rental elsewhere" instead of silently lost.
        elementBreakdown.push({ name: el.name, zoneKey: zk, qty: elQty, realPct, realCost: 0, artCost: 0, total: 0, hasPattern: false, realLines: [], size: sizeKey, artLines: [], artBunchesFlower: 0, artBunchesGreen: 0, artBunchesFlowerFull: 0, artBunchesGreenFull: 0, flowerPerBunchRate, greenPerBunchRate, isInvOnlyNoPattern: invIsFloral, repeatZone: zoneRepeat, repeatLabel, kitParent: el._kitParent || null });
        return;
      }
      const sizes = pattern.sizes || {};
      // usedSizeKey: which column of the recipe actually priced this (shown in Deal Check's "how" box
      // so nobody has to guess which recipe/size the per-pattern numbers came from — 2026-11-20).
      // resolveSizeKey: the same column the guest price (floralPatternUnitRates) uses, so a line here is the same line there
      const usedSizeKey = resolveSizeKey(sizes, sizeKey);
      const comp = usedSizeKey ? sizes[usedSizeKey] : null;
      if (comp) patternExtraCost = (Number(comp.extraCost) || 0) * elQty;
      if (patternExtraCost > 0) { fixedExtras += patternExtraCost; if (resolveRcRate) realIncome += patternExtraCost; }
      const season = seasonMap[fn.fnDate] || "non_saya";
      const seasonMult = mandiMults[season] || 1;
      // ── MAPPING-FLOWER STOCK FALLBACK ── (owner ask 2026-12-10) the pieces of a mapped item this element needs are drawn from the
      // item's free stock first; what stock cannot cover is bought as the same flower in REAL form (real rate), the rest stays
      // artificial (artificial rate). mapShort: comp.flowers index -> { shortPcs, shortUnits (real units), stockPcs }.
      const mappingNeedOf = (fl, parent, parentId) => {
        const pUsage = precedingUsage?.get(fl.flowerId) || null;
        const myColour = resolvedFlowerColour(parentId, colorPrefsForFn, overrideByParentId, fn, parent);
        const colorEligible = manualRepeat || (autoEligible && !!pUsage && !!myColour && !!pUsage.colour && fuzzyColourMatch(myColour, pUsage.colour));
        const credit = (colorEligible && pUsage) ? reuseRate * pUsage.artUnits : 0;
        const full = (fl.qty || 0) * elQty * (mapIsFull(parent) ? 1 : artFrac);
        const replaced = Math.max(0, full - credit);
        const pcsPerUnit = mapPcsPerUnit(parent);
        return { full, replaced, pcsPerUnit, pcs: replaced * pcsPerUnit };
      };
      const mapShort = new Map();
      if (mappedFreeOf && comp && Array.isArray(comp.flowers)) {
        comp.flowers.forEach((fl, fIdx) => {
          if (fl.invItemId) return;
          const parent = resolveMandiFlower(fl.flowerId, mandiCatalogue)?.parent || null;
          if (!parent || parent.flowerType !== "mapping" || !parent.artificialMapItemId) return;
          if (artFrac <= 0 && !mapIsFull(parent)) return;
          const need = mappingNeedOf(fl, parent, parent.id || fl.flowerId);
          if (!(need.pcs > 0)) return;
          const got = drawMapped(parent.artificialMapItemId, need.pcs);
          const shortPcs = need.pcs - got;
          if (shortPcs > 0.05) mapShort.set(fIdx, { shortPcs, shortUnits: shortPcs / need.pcsPerUnit, stockPcs: got });
        });
      }
      // generic artificial flowers / greens: the share of each artificial line the stock cannot cover (artShortFrac, set by the second
      // pass of computeFnFloralCost) is bought real instead. genShort: comp.flowers index -> real units.
      const genShort = new Map();
      if ((artShortFrac > 0 || artShortFracG > 0) && comp && Array.isArray(comp.flowers) && artFrac > 0) {
        comp.flowers.forEach((fl, fIdx) => {
          if (fl.invItemId) return;
          const parent = resolveMandiFlower(fl.flowerId, mandiCatalogue)?.parent || null;
          const parentId = parent?.id || fl.flowerId;
          const flowerType = parent?.flowerType || (parent?.isGreen ? "green" : "flower");
          if (flowerType === "mapping" || flowerType === "real_only" || !(Number(parent?.artificialBunchesPerUnit) > 0)) return;
          const frac = flowerType === "green" ? artShortFracG : artShortFrac;
          if (!(frac > 0)) return;
          const pUsage = precedingUsage?.get(fl.flowerId) || null;
          const myColour = resolvedFlowerColour(parentId, colorPrefsForFn, overrideByParentId, fn, parent);
          const colorEligible = manualRepeat || (autoEligible && !!pUsage && !!myColour && !!pUsage.colour && fuzzyColourMatch(myColour, pUsage.colour));
          const credit = (colorEligible && pUsage) ? reuseRate * pUsage.artUnits : 0;
          const replaced = Math.max(0, (fl.qty || 0) * elQty * artFrac - credit);
          if (replaced * frac > 0.0005) genShort.set(fIdx, replaced * frac);
        });
      }
      // ── REAL SIDE ── one pass per recipe ingredient: fresh-flower qty/cost + the shared
      // flowerAgg (mandi shopping list) + inventory-sourced pieces (always full, no blend).
      if (comp && Array.isArray(comp.flowers)) {
        comp.flowers.forEach((fl, fIdx) => {
          if (fl.invItemId) {
            const item = findInv(fl.invItemId);
            const rawPrice = item ? (Number(item.price ?? item.rentalCost) || 0) : 0;
            const totalQty = (fl.qty || 0) * elQty;
            const lineCost = totalQty * rawPrice;
            invItemLines.push({ flowerId: fl.invItemId, name: item?.name || "Inventory item", perPattern: fl.qty || 0, qty: totalQty, unit: item?.unit || "pc", unitPrice: rawPrice, lineCost, realUnitsReplaced: 0, bunchesPerUnit: 0, bunches: 0, isGreen: false, perBunch: 0, missingRatio: false, realOnly: true, invItem: true });
            return;
          }
          const resolved = resolveMandiFlower(fl.flowerId, mandiCatalogue);
          const parent = resolved?.parent || null;
          const parentId = parent?.id || fl.flowerId;
          const flowerType = parent?.flowerType || (parent?.isGreen ? "green" : "flower");
          // A "mapping" flower (a manufactured/reusable form substituted by a specific IMS inventory
          // item, e.g. "Rajnigandha 3ft") is never bought fresh at any real/artificial ratio — the
          // whole quantity is sourced from its mapped inventory item on the artificial side below,
          // regardless of this element's own real/artificial slider (owner report, 2026-11-30: it was
          // showing up in the mandi shopping list with a real quantity to buy, when it should only
          // ever appear as a blocked inventory item).
          // A "mapping" flower (its artificial version is one specific IMS inventory item) follows the element's own
          // real/artificial split like any flower (owner call 2026-12-06, "guldavari hanging" at 30% real: the real 30% is
          // bought at mandi, only the artificial 70% comes from the mapped item). It replaced the 2026-11-30 rule that sent
          // the whole quantity to the mapped item whatever the slider - Build already priced it as a blend, so Deal Check
          // and Planning drew 100% artificial for a piece billed 30% real.
          // A Mapping flower switched to "100% inventory" in Mandi Prices (mapIsFull - the Rajni chain flowers, owner ask 2026-12-02)
          // is never bought: its whole quantity comes from the mapped item on the artificial side below.
          const mapFb = mapShort.get(fIdx) || null; // stock could not cover its artificial pieces: they are bought real, below
          if (mapIsFull(parent) && !mapFb) return;
          const override = overrideByParentId.get(parentId);
          const prefArr = effectiveColorPrefRows(colorPrefsForFn, parentId, fn, parent);
          const prefRate = Array.isArray(prefArr) && prefArr.length > 0 ? Number(prefArr[0].rate) : 0;
          const variantRate = Number(override?.colorVariant?.rate) || 0;
          const basePrice = prefRate > 0 ? prefRate : variantRate > 0 ? variantRate : (Number(parent?.currentPrice) || 0);
          const unitPrice = (prefRate > 0 || variantRate > 0) ? basePrice : basePrice * seasonMult;
          const effectiveRealFrac = flowerType === "real_only" ? 1 : realFrac;
          const mapExtra = (mapFb ? mapFb.shortUnits : 0) + (genShort.get(fIdx) || 0);
          const baseFull = mapIsFull(parent) ? 0 : (fl.qty || 0) * elQty * effectiveRealFrac;
          const totalFlowerQtyFull = baseFull + mapExtra;
          // Reuse credit: the manual toggle credits by SPECIES identity alone (fl.flowerId found
          // in the preceding function's own raw usage) — see this function's own top comment. The
          // automatic path additionally requires an explicit, MATCHING colour preference on this
          // exact flower in both functions (resolvedFlowerColour, Deal Check's own per-flower
          // colour picker, or a matching palette-tagged variant) — never a match against the
          // species' own catalogue name, which a real build's recipes never carry any colour on at
          // all (bare species ids throughout), so that comparison could never succeed regardless
          // of how well the two functions' declared palettes actually overlapped.
          const pUsage = precedingUsage?.get(fl.flowerId) || null;
          const myColour = resolvedFlowerColour(parentId, colorPrefsForFn, overrideByParentId, fn, parent);
          const colorEligible = manualRepeat || (autoEligible && !!pUsage && !!myColour && !!pUsage.colour && fuzzyColourMatch(myColour, pUsage.colour));
          const reuseCredit = (colorEligible && pUsage) ? reuseRate * pUsage.realQty : 0;
          const totalFlowerQty = Math.max(0, baseFull - reuseCredit) + mapExtra;
          const lineCost = totalFlowerQty * unitPrice;
          const displayName = parent?.name || fl.flowerId;
          if (parent) addCarried(parentId, displayName, parent.unit || "kg", reuseCredit, totalFlowerQtyFull);
          realLines.push({ flowerId: parentId, name: displayName, perPattern: fl.qty || 0, qty: totalFlowerQty, qtyFull: totalFlowerQtyFull, reuseCredit, ...(mapExtra > 0 ? { fromArtStock: mapExtra } : {}), unit: parent?.unit || "kg", unitPrice, lineCost, realOnly: flowerType === "real_only", variantPicked: override?.colorVariant?.label || null });
          if (totalFlowerQty > 0 && parent) {
            // colorVariant/colorPrefs (distinct from realLines' own `variantPicked` display label
            // above): which colour IMS's mandi list should show a reference photo for — the ranked
            // preference's 1st choice if one was picked, else a legacy single colour-variant
            // override. colorPrefs carries the FULL ranked list (2nd/3rd choice) alongside it, so
            // IMS can say "if 1st choice isn't at the mandi today, here's the next one".
            const rowColorVariant = Array.isArray(prefArr) && prefArr.length > 0 ? prefArr[0] : (override?.colorVariant || null);
            const rowColorPrefs = Array.isArray(prefArr) && prefArr.length > 1 ? prefArr : null;
            const prev = flowerAgg.get(parentId) || { flowerId: parentId, name: displayName, totalQty: 0, totalQtyFull: 0, totalCost: 0, unit: parent?.unit || "kg", unitPrice, contributors: [], realOnly: flowerType === "real_only", flowerType, variantPicked: override?.colorVariant || null, colorVariant: null, colorPrefs: null };
            prev.totalQty += totalFlowerQty;
            prev.totalQtyFull += totalFlowerQtyFull;
            prev.totalCost += totalFlowerQty * unitPrice;
            prev.unitPrice = prev.totalQty > 0 ? prev.totalCost / prev.totalQty : unitPrice;
            prev.variantPicked = override?.colorVariant || prev.variantPicked;
            if (rowColorVariant && !prev.colorVariant) prev.colorVariant = rowColorVariant;
            if (rowColorPrefs && !prev.colorPrefs) prev.colorPrefs = rowColorPrefs;
            prev.contributors.push({ elName: el.name, zoneKey: zk, elQty, perPattern: fl.qty || 0, realFrac: effectiveRealFrac, contribution: totalFlowerQty, repeatZone: zoneRepeat, reuseCredit, repeatLabel, size: sizeKey, realOnly: flowerType === "real_only" });
            flowerAgg.set(parentId, prev);
          }
        });
      }
      // ── ARTIFICIAL SIDE ── a separate pass: real_only flowers are skipped (100% real regardless
      // of the element's own blend), a mapping flower converts its artificial share into pieces of its
      // mapped inventory item, everything else converts its replaced real-flower quantity into
      // artificial bunches/cost. Nothing to do at 100% real.
      const artLines = [];
      let artBunchesFlowerFull = 0, artBunchesGreenFull = 0;
      const sh = { nV: 0, dV: 0, nU: 0, dU: 0, lines: new Map() }; // this element's stock-short share (see shareAcc)
      // The share is of the WHOLE artificial line (full), not of what is left after the reuse credit: the price applies it to the
      // whole artificial part, and reused units stay artificial - 10 units, 8 reused, 2 bought real = 0.2, not 2/2 (review 2026-12-11).
      const addSh = (full, credit, shortUnits, unitValue, lineKey) => {
        const f = Math.max(0, Number(full) || 0);
        const need = Math.max(0, f - Math.min(Number(credit) || 0, f));
        if (!(f > 0)) return;
        const short = Math.min(need, Math.max(0, Number(shortUnits) || 0));
        const w = Number(unitValue) > 0 ? Number(unitValue) : 0;
        sh.dU += f; sh.nU += short; sh.dV += f * w; sh.nV += short * w;
        const ln = sh.lines.get(lineKey) || { short: 0, need: 0 };
        ln.short += short; ln.need += f; sh.lines.set(lineKey, ln);
      };
      if (comp && Array.isArray(comp.flowers)) {
        comp.flowers.forEach((fl, fIdx) => {
          if (fl.invItemId) return; // physical prop — already counted on the real side, in full
          const resolved = resolveMandiFlower(fl.flowerId, mandiCatalogue);
          const parent = resolved?.parent || null;
          const parentId = parent?.id || fl.flowerId;
          const flowerType = parent?.flowerType || (parent?.isGreen ? "green" : "flower");
          if (artFrac <= 0 && !mapIsFull(parent)) return; // a "100% inventory" Mapping flower still goes out at 100% real
          if (flowerType === "real_only") {
            artLines.push({ flowerId: parentId, name: parent?.name || fl.flowerId, perPattern: fl.qty || 0, realUnitsReplaced: 0, unit: parent?.unit || "?", bunchesPerUnit: 0, bunches: 0, isGreen: false, perBunch: 0, lineCost: 0, missingRatio: false, realOnly: true });
            return;
          }
          const pUsage = precedingUsage?.get(fl.flowerId) || null;
          const myColour = resolvedFlowerColour(parentId, colorPrefsForFn, overrideByParentId, fn, parent);
          const colorEligible = manualRepeat || (autoEligible && !!pUsage && !!myColour && !!pUsage.colour && fuzzyColourMatch(myColour, pUsage.colour));
          const artReuseCredit = (colorEligible && pUsage) ? reuseRate * pUsage.artUnits : 0;
          if (flowerType === "mapping") {
            // × artFrac like any flower: only the artificial share comes from the mapped item (owner call 2026-12-06) -
            // the whole quantity for a "100% inventory" one (mapIsFull)
            const realUnitsReplacedFull = (fl.qty || 0) * elQty * (mapIsFull(parent) ? 1 : artFrac);
            const mapFb = mapShort.get(fIdx) || null;
            const realUnitsReplaced = Math.max(0, realUnitsReplacedFull - artReuseCredit - (mapFb ? mapFb.shortUnits : 0)); // minus what stock could not cover (bought real instead)
            const mapCost = Number(parent?.artificialMapCost) || 0;
            // pieces of the mapped item standing in for the real flower (migration 071; unset = 1 per unit)
            const pcsPerUnit = mapPcsPerUnit(parent);
            const mappedPcs = realUnitsReplaced * pcsPerUnit;
            const lineCost = mappedPcs * mapCost;
            addSh(realUnitsReplacedFull, artReuseCredit, mapFb ? mapFb.shortUnits : 0, pcsPerUnit * mapCost, `${fIdx}:${fl.flowerId}`);
            // perPattern / realUnitsReplacedFull / reuseCredit: Deal Check's "how" table writes the artificial side step by step, like the real side
            artLines.push({ flowerId: parentId, name: parent?.name || fl.flowerId, perPattern: fl.qty || 0, realUnitsReplacedFull, reuseCredit: Math.min(artReuseCredit, realUnitsReplacedFull), realUnitsReplaced, ...(mapFb ? { shortToReal: mapFb.shortUnits, shortPcs: mapFb.shortPcs } : {}), unit: parent?.unit || "?", bunchesPerUnit: 0, bunches: 0, isGreen: false, perBunch: mapCost, lineCost, missingRatio: mapCost <= 0, realOnly: false, isMapped: true, mappedName: parent?.artificialMapName || null, mappedItemId: parent?.artificialMapItemId || null, pcsPerUnit, mappedPcs });
            // Roll the pieces needed into mappedAgg, keyed by the mapped item — an orphaned mapping
            // (artificialMapItemId never picked yet) can't be bought against, same treatment
            // fabricDemandByDate gives an "(unassigned)" colour, so it's skipped here rather than
            // aggregated under a falsy key.
            if (mappedPcs > 0 && parent?.artificialMapItemId) {
              const mid = parent.artificialMapItemId;
              const cur = mappedAgg.get(mid) || { itemId: mid, name: parent?.artificialMapName || "Mapped item", qty: 0 };
              cur.qty += mappedPcs;
              mappedAgg.set(mid, cur);
            }
            return;
          }
          const bunchesPerUnit = Number(parent?.artificialBunchesPerUnit) || 0;
          const realUnitsReplacedFull = (fl.qty || 0) * elQty * artFrac;
          const genShortUnits = genShort.get(fIdx) || 0; // the share stock cannot cover: bought real instead (real side above)
          const realUnitsReplaced = Math.max(0, realUnitsReplacedFull - artReuseCredit - genShortUnits);
          const bunches = realUnitsReplaced * bunchesPerUnit;
          const bunchesFull = realUnitsReplacedFull * bunchesPerUnit;
          const isGreen = flowerType === "green";
          if (isGreen) { artGreenBunches += bunches; artGreenBunchesFull += bunchesFull; artBunchesGreenFull += bunchesFull; }
          else { artFlowerBunches += bunches; artFlowerBunchesFull += bunchesFull; artBunchesFlowerFull += bunchesFull; }
          const perBunch = isGreen ? greenPerBunchRate : flowerPerBunchRate;
          addSh(realUnitsReplacedFull, artReuseCredit, genShortUnits, bunchesPerUnit * perBunch, `${fIdx}:${fl.flowerId}`);
          artLines.push({ flowerId: parentId, name: parent?.name || fl.flowerId, perPattern: fl.qty || 0, realUnitsReplacedFull, reuseCredit: Math.min(artReuseCredit, realUnitsReplacedFull), realUnitsReplaced, ...(genShortUnits > 0 ? { shortToReal: genShortUnits } : {}), unit: parent?.unit || "?", bunchesPerUnit, bunches, isGreen, perBunch, lineCost: bunches * perBunch, missingRatio: bunchesPerUnit <= 0, realOnly: false });
        });
      }
      // Inventory ingredients join the ARTIFICIAL total outside the artFrac gate — a
      // manufactured piece is never fresh, and it goes out whatever the blend says.
      artLines.push(...invItemLines);
      const stockRealShare = shareOfAcc(sh);
      { const a = accOf(zk, el); if (a) {
        a.nV += sh.nV; a.dV += sh.dV; a.nU += sh.nU; a.dU += sh.dU;
        // a second recipe / size at the same place: the per-line split no longer names one recipe - drop it (blended share stays)
        if (a.pid === undefined) { a.pid = pattern.id; a.size = usedSizeKey; } else if (a.pid !== pattern.id || a.size !== usedSizeKey) { a.pid = null; a.size = null; }
        sh.lines.forEach((v, k) => { const cur = a.lines.get(k) || { short: 0, need: 0 }; cur.short += v.short; cur.need += v.need; a.lines.set(k, cur); });
      } }
      addIncome(stockRealShare);
      const realCost = realLines.reduce((s, l) => s + l.qty * l.unitPrice, 0) + patternExtraCost;
      const artCost = artLines.reduce((s, l) => s + (l.lineCost || 0), 0);
      totalReal += realCost;
      totalArtificial += artCost;
      elementBreakdown.push({
        name: el.name, zoneKey: zk, qty: elQty, realPct, realCost, artCost, total: realCost + artCost,
        hasPattern: !!pattern, realLines, size: sizeKey, artLines,
        // share (0..1) of this element's artificial part bought real because stock is short (shareAcc)
        stockRealShare,
        recipeName: pattern?.name || "", recipeSize: usedSizeKey || "",
        artBunchesFlower: artLines.filter(l => !l.isGreen).reduce((s, l) => s + (l.bunches || 0), 0),
        artBunchesGreen: artLines.filter(l => l.isGreen).reduce((s, l) => s + (l.bunches || 0), 0),
        artBunchesFlowerFull, artBunchesGreenFull,
        flowerPerBunchRate, greenPerBunchRate,
        isInvOnlyNoPattern: false,
        repeatZone: zoneRepeat, repeatLabel,
        // The outer kit element's own name (e.g. "Tree"), when this row is a recipe/floral component
        // EXPANDED OUT of a kit (el._kitParent, stamped above) rather than a plain zone element on its
        // own — carried through so a consumer can fold this row's bunches back into the KIT's own
        // card instead of a standalone one named after the decorated "Tree · recipe" display name,
        // which never matches any real card (owner report, 2026-11-12: Tree showed as its own loose
        // "Tree · recipe" card instead of inside Tree's own kit card, alongside its real components).
        kitParent: el._kitParent || null,
      });
    });
  });

  // Manual flower swaps (Deal Check's 🔄 swap button) — divert quantity from one flower's
  // aggregate to another's.
  (fnOverrides.rows || []).forEach(override => {
    if (!override?.swapTo) return;
    const fromAgg = flowerAgg.get(override.swapTo.fromParentId);
    if (!fromAgg) return;
    const swapQty = Number(override.swapTo.qty) || 0;
    const isSplit = !!override.swapTo.isSplit;
    if (swapQty <= 0) return;
    const effectiveFromRate = Number(fromAgg.unitPrice) || 0;
    if (isSplit) {
      fromAgg.totalQtyFull = Math.max(0, (fromAgg.totalQtyFull ?? fromAgg.totalQty) - swapQty);
      fromAgg.totalQty = Math.max(0, fromAgg.totalQty - swapQty);
      fromAgg.totalCost = Math.max(0, (fromAgg.totalCost ?? (fromAgg.totalQty + swapQty) * effectiveFromRate) - swapQty * effectiveFromRate);
      if (fromAgg.totalQty <= 0.0001) flowerAgg.delete(override.swapTo.fromParentId);
    } else {
      flowerAgg.delete(override.swapTo.fromParentId);
    }
    const targetParent = resolveMandiFlower(override.swapTo.toParentId, mandiCatalogue)?.parent;
    if (!targetParent) return;
    const targetId = targetParent.id;
    const targetRate = override.swapTo.toRate || targetParent.currentPrice || 0;
    const targetFlowerType = targetParent.flowerType || (targetParent.isGreen ? "green" : "flower");
    // The swap's qty is in the flower it came FROM; the new flower is bought in its own unit - 50 pieces of guldavari star
    // are 2 bundles of a 25-pcs talpalm, not 50 bundles (lib/ims/flowerHelpers convertFlowerQty). A pcs-per-unit missing on
    // either side leaves the qty as it is, as before.
    const fromParent = resolveMandiFlower(override.swapTo.fromParentId, mandiCatalogue)?.parent;
    const newQty = fromParent ? convertFlowerQty(swapQty, fromParent, targetParent).qty : swapQty;
    const existing = flowerAgg.get(targetId);
    const swapContrib = { elName: "↪ swapped from " + (override.swapTo.fromName || ""), zoneKey: "—", elQty: 1, perPattern: newQty, realFrac: 1, contribution: newQty, size: "—", realOnly: targetFlowerType === "real_only", isSwap: true };
    // Swapped INTO a flower the list already has on its own (Morya Patti → dandela, dandela already 5 bundles): the swap
    // stays its own row - the swapped qty at the swap's rate, exactly as the swap preview said (18.75 × ₹50) - instead of
    // melting into that row (it read "24 bundle @ ₹51", a blended rate nobody chose). Keyed `<flowerId>::swap`, carrying
    // the flower's own flowerId; _swapFrom lists the flowers swapped in so Deal Check can undo / re-point them.
    // Buying-side readers (buildMandiBreakdown, the IMS snapshot via mergeSwapRows) still add them into one line.
    if (existing && !existing._isSwapTarget) {
      const key = `${targetId}::swap`;
      const split = flowerAgg.get(key);
      if (split) {
        split.totalCost += newQty * targetRate; split.totalQty += newQty; split.totalQtyFull += newQty;
        split.unitPrice = split.totalQty > 0 ? split.totalCost / split.totalQty : targetRate;
        split.contributors.push(swapContrib); split._swapFrom.push(override.swapTo.fromParentId);
      } else {
        flowerAgg.set(key, {
          flowerId: targetId, name: targetParent.name, totalQty: newQty, totalQtyFull: newQty, totalCost: newQty * targetRate,
          unit: targetParent.unit || "kg", unitPrice: targetRate, contributors: [swapContrib],
          realOnly: targetFlowerType === "real_only", flowerType: targetFlowerType, variantPicked: null,
          _isSwapTarget: true, _swapSplit: true, _aggKey: key, _swapFrom: [override.swapTo.fromParentId],
        });
      }
    } else if (existing) {
      existing.totalCost = (existing.totalCost ?? existing.totalQty * existing.unitPrice) + newQty * targetRate;
      existing.totalQty += newQty;
      existing.unitPrice = existing.totalQty > 0 ? existing.totalCost / existing.totalQty : targetRate;
      existing.totalQtyFull = (existing.totalQtyFull ?? existing.totalQty - newQty) + newQty;
      existing.contributors.push({ elName: "↪ swapped from " + (override.swapTo.fromName || ""), zoneKey: "—", elQty: 1, perPattern: newQty, realFrac: 1, contribution: newQty, size: "—", realOnly: targetFlowerType === "real_only", isSwap: true });
    } else {
      flowerAgg.set(targetId, {
        flowerId: targetId, name: targetParent.name, totalQty: newQty, totalQtyFull: newQty, totalCost: newQty * targetRate,
        unit: targetParent.unit || "kg", unitPrice: targetRate,
        contributors: [{ elName: "↪ swapped from " + (override.swapTo.fromName || ""), zoneKey: "—", elQty: 1, perPattern: newQty, realFrac: 1, contribution: newQty, size: "—", realOnly: targetFlowerType === "real_only", isSwap: true }],
        realOnly: targetFlowerType === "real_only", flowerType: targetFlowerType, variantPicked: null, _isSwapTarget: true,
      });
    }
    totalReal -= swapQty * effectiveFromRate;
    totalReal += newQty * targetRate;
  });

  // { "<zoneKey>|<index>": { self: share, parts: { "p:<patternId>" | "i:<invId>": share } } } - only elements with a share > 0
  const stockShareByEl = {};
  shareAcc.forEach((rec, key) => {
    const self = shareOfAcc(rec.self);
    const parts = {};
    const partLines = {};
    rec.parts.forEach((a, sub) => { const v = shareOfAcc(a); if (v > 0.0005) { parts[sub] = v; const l = linesOfAcc(a); if (l) partLines[sub] = l; } });
    if (self > 0.0005 || Object.keys(parts).length) {
      const selfLines = self > 0.0005 ? linesOfAcc(rec.self) : null;
      stockShareByEl[key] = { self: self > 0.0005 ? self : 0, parts, ...(selfLines ? { selfLines } : {}), ...(Object.keys(partLines).length ? { partLines } : {}) };
    }
  });

  return {
    elementBreakdown, flowerAgg, carriedAgg, mappedAgg, uncosted, fixedExtras, stockShareByEl,
    totalReal, totalArtificial, grandTotal: totalReal + totalArtificial,
    income: { real: realIncome, art: artIncome },
    artFlowerBunches, artGreenBunches, artFlowerBunchesFull, artGreenBunchesFull,
    precedingFn, overlapColors,
  };
}

// Mapped-item breakdown, same shape convention as buildMandiBreakdown: mappedAgg's fractional
// per-item need, rounded UP to whole pieces (ops buys whole pieces of a mapped item, not a
// fraction of one) — feeds buildArtFlowerPlan below.
export function buildMappedBreakdown(mappedAgg) {
  return Array.from((mappedAgg instanceof Map ? mappedAgg : new Map()).values())
    .filter((v) => v.qty > 0)
    .map((v) => ({ itemId: v.itemId, name: v.name, qty: Math.ceil(v.qty) }));
}

// flowerAgg's rows with a swap kept on its own row (`<flowerId>::swap`, see the swap loop above) added back into its
// flower's row - one line per flower, for the buying side (the IMS mandi list keys its actuals and swaps by name).
export function mergeSwapRows(flowerAgg) {
  const out = new Map();
  (flowerAgg instanceof Map ? flowerAgg : new Map()).forEach((v) => {
    const id = v.flowerId;
    const prev = out.get(id);
    if (!prev) { out.set(id, { ...v, contributors: [...(v.contributors || [])] }); return; }
    const cost = (prev.totalCost ?? prev.totalQty * prev.unitPrice) + (v.totalCost ?? v.totalQty * v.unitPrice);
    prev.totalQty += v.totalQty;
    prev.totalQtyFull = (prev.totalQtyFull ?? 0) + (v.totalQtyFull ?? v.totalQty);
    prev.totalCost = cost;
    prev.unitPrice = prev.totalQty > 0 ? cost / prev.totalQty : prev.unitPrice;
    prev.contributors.push(...(v.contributors || []));
  });
  return out;
}

/**
 * The mandi shopping list: flowerAgg's fractional per-flower need, rounded UP to whole
 * purchasable units (owner ask — P&L must cost what will actually be PAID at the mandi,
 * not a fractional estimate) with the rate rounded first so qty×rate always matches the
 * displayed cost exactly.
 */
export function buildMandiBreakdown(flowerAgg) {
  const fbreak = {};
  flowerAgg.forEach(v => {
    if (!(v.totalQty > 0)) return;
    const cost = v.totalCost != null ? v.totalCost : v.totalQty * v.unitPrice;
    if (!fbreak[v.name]) fbreak[v.name] = { name: v.name, qty: 0, cost: 0, unit: v.unit, colorVariant: v.colorVariant || null, colorPrefs: v.colorPrefs || null };
    fbreak[v.name].qty += v.totalQty; fbreak[v.name].cost += cost;
    // A same-name collision (two different flowerIds sharing one display name) must not let
    // whichever one happened to be processed FIRST permanently decide the colour for both —
    // the first one may have no colour picked at all while a later one does.
    if (v.colorVariant && !fbreak[v.name].colorVariant) fbreak[v.name].colorVariant = v.colorVariant;
    if (v.colorPrefs && !fbreak[v.name].colorPrefs) fbreak[v.name].colorPrefs = v.colorPrefs;
  });
  return Object.values(fbreak).map(f => {
    const rate = f.qty > 0 ? Math.round((f.cost / f.qty) * 100) / 100 : 0;
    const qty = Math.ceil(f.qty);
    return { ...f, qty, rate, cost: Math.round(qty * rate) };
  }).sort((a, b) => b.cost - a.cost);
}

/**
 * One entry per function, each carrying its OWN flower breakdown (calcFn(fn).breakdown, the
 * exact same rows a whole-event floralPlan.flowers aggregation already folds together) tagged
 * with enough metadata (fnIdx/label/date/venue) for a UI to render one tab per function (owner
 * ask, 2026-11-14 — Loveleen, a 2-venue deal: "I don't want the flower quantities combined,
 * separate them into tabs, 1 per function"). Two functions at different venues never share
 * flowers physically (no reuse credit either — dealAvailability.js's own bug 7/8), so splitting
 * here loses nothing a combined total ever meant. calcFn is the caller's own calcFnFloralSourcingCost
 * closure (StudioApp.jsx / DealCheckOverlay.jsx each have their own, same signature) — this module
 * stays a pure function of whatever the caller already computes, not a new pricing path.
 * A function with zero real flower need (nothing in its own breakdown) is omitted entirely — no
 * empty tab for a function Florals never touched.
 */
export function floralPlanByFn(allFns, calcFn) {
  return (allFns || []).map((fn) => {
    const r = calcFn(fn);
    const flowers = (r?.breakdown || []).filter((f) => (Number(f.qty) || 0) > 0);
    if (!flowers.length) return null;
    return {
      fnIdx: fn?.fnIdx ?? 0,
      fnLabel: fn?.fnType || `Function ${(fn?.fnIdx ?? 0) + 1}`,
      fnDate: fn?.fnDate || "",
      fnVenue: fn?.fnVenue || "",
      flowers,
    };
  }).filter(Boolean);
}

// Event-wide mapped-item (artificial-flower) plan — every function's calcFn(fn).mappedItems folded
// into one flat { byItem: [{ itemId, name, qty }] } total, the exact shape pushed to
// event_orders.artFlowerPlan (DealCheckOverlay.jsx's buildDeptSnapshot) for IMS's artFlowerShortfall/
// artFlowerAutoPurchase (lib/ims/) to read. Mirrors buildDealFabricPlan's role for fabric, but flat —
// a mapped item has no colour/tier dimension, just one stock number per item. calcFn is the same
// calcFnFloralSourcingCost closure floralPlanByFn takes, now also carrying `mappedItems` (see
// computeFnFloralCost/buildMappedBreakdown above) — reuses figures that calc already produced this
// render for the florals cost rollup, so this never recomputes the floral engine a second time.
export function buildArtFlowerPlan(allFns, calcFn) {
  const agg = new Map();
  (allFns || []).forEach((fn) => {
    const r = calcFn(fn);
    (r?.mappedItems || []).forEach((m) => {
      if (!m?.itemId || !(Number(m.qty) > 0)) return;
      const cur = agg.get(m.itemId) || { itemId: m.itemId, name: m.name || "Mapped item", qty: 0 };
      cur.qty += Number(m.qty) || 0;
      agg.set(m.itemId, cur);
    });
  });
  const byItem = Array.from(agg.values()).map((m) => ({ ...m, qty: Math.ceil(m.qty) })).filter((m) => m.qty > 0);
  return { byItem };
}
