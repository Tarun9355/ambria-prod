// Live "soft-blocking" helpers — how much of an inventory item has already been
// committed to OTHER zones/functions/cards within the SAME event/deal, so search
// boxes can warn/disable before a salesperson oversells stock that's already fully
// used a few tabs over. Complements getStudioAvailable() (pricing.js), which only
// nets against OTHER events' blocks-table commitments — it has no idea about
// sibling zones in the current deal. Combine both: remaining = max(0, otherEventsAvailable - usedElsewhereInDeal).
//
// Pure, synchronous, no Supabase calls — operates only on already-in-memory arrays.

import { walkKitUnits } from "../ims/helpers";
import { cardIsFoc } from "./foc.js";
import { venueKey, fnVenueKey } from "../venueKey.js";
import { customMaskingDemandOfZone } from "../ims/customMaskingDemand.js";

// A zone that is switched off in Build keeps its element list but is not part of the deal — it is not priced,
// not on the PDFs, so it must not hold stock either. (enabledEls missing/empty = nothing recorded yet: every
// zone counts, as before.)
export const zoneIsOff = (fn, zk) => {
  const en = fn?.enabledEls;
  return !!en && typeof en === "object" && Object.keys(en).length > 0 && !en[zk];
};

// Build: sum qty already assigned to invId across all zones of all functions, scoped
// to targetDate (an item committed on a different calendar day doesn't starve this one —
// mirrors buildPlatformPlan's per-fnDate bucketing in this same lib).
// fns = collectAllFunctionData() output.
// exclude = { fnIdx, zoneKey, elIdx? } — omit elIdx to exclude the WHOLE zone (top-level
// "+Add element" boxes, since a zone's own rows are never "elsewhere"); supply elIdx to
// exclude only that one row (kit-component search — sibling rows in the same zone still count).
// targetVenue (optional) further scopes to functions at the SAME venue — two functions sharing a
// date but at genuinely different venues (Haldi at Roseate House Aerocity, Sangeet at a different
// venue entirely, same day) cannot physically share the same installed pieces, so without this they
// wrongly competed for one pool anyway, same as two unrelated clients' deals would. Confirmed live,
// 2026-11-02 (Sangeeta): a second same-day function at a different venue showed Ratten Chair almost
// entirely out of stock even though nothing else in the whole system was holding it. Omitted (the
// default) keeps every existing caller's exact old behavior — date-only scoping, as before.
export function qtyUsedElsewhereInBuild(invId, fns, imsInventory, exclude = {}, targetDate, targetVenue) {
  if (!invId) return 0;
  let used = 0;
  const tvkElsewhere = venueKey(targetVenue) || venueKey(fns?.[0]?.fnVenue);
  (fns || []).forEach((fn, fnIdx) => {
    if (targetDate && (fn?.fnDate || "") !== targetDate) return;
    if (targetVenue && fnVenueKey(fn, fns) !== tvkElsewhere) return;
    // Every zone key either side knows about — a zone carrying ONLY a custom masking/ceiling pick
    // (no zoneElements of its own) would otherwise never be visited at all, since
    // Object.entries(zoneElements) alone misses a zone absent from that object entirely.
    const zoneKeys = new Set([...Object.keys(fn?.zoneElements || {}), ...Object.keys(fn?.zoneConfig || {})]);
    zoneKeys.forEach((zk) => {
      if (zoneIsOff(fn, zk)) return;
      (fn?.zoneElements?.[zk] || []).forEach((el, elIdx) => {
        const isExcluded = fnIdx === exclude.fnIdx && zk === exclude.zoneKey &&
          (exclude.elIdx == null || elIdx === exclude.elIdx);
        if (isExcluded) return;
        if (!el?.invId) return; // pattern-only / recipe rows never consume real stock
        if (el.foc) return; // left at the venue from a previous event — never competes for stock
        const elQty = Number(el.qty) || 0;
        if (elQty <= 0) return;
        // walkKitUnits (lib/ims/helpers.js) — same node-walker pricing/transport/reservation share —
        // visits el.invId itself (a plain item just matches directly, one visit) AND every
        // component recursively, so a component nested TWO levels down (a kit-inside-a-kit) is no
        // longer invisible to this check the way a one-level-only "el.kitOverrides || item.subItems"
        // scan used to leave it.
        const topItem = (imsInventory || []).find((i) => i.id === el.invId);
        if (!topItem) { if (el.invId === invId) used += elQty; return; }
        walkKitUnits(topItem, elQty, imsInventory, el.kitOverrides, (node, nodeQty) => { if (node?.id === invId) used += nodeQty; });
      });
      // Custom masking/ceiling picks (zoneConfig[zk], customMaskingDemand.js) — a real inventory
      // draw, same as a zone element, cost-only until this fold-in. Excluded only when the WHOLE
      // zone is excluded (elIdx omitted — the zone's own truss row is "not elsewhere" the same way
      // its own elements already aren't); a single excluded element row (elIdx given) still faces
      // this zone's own masking/ceiling demand as real competing stock.
      const isZoneExcluded = fnIdx === exclude.fnIdx && zk === exclude.zoneKey && exclude.elIdx == null;
      if (isZoneExcluded) return;
      customMaskingDemandOfZone(fn.zoneConfig, zk).forEach(({ invId: mInvId, qty: mQty }) => {
        if (mInvId === invId) { used += mQty; return; }
        const topItem = (imsInventory || []).find((i) => i.id === mInvId);
        if (topItem) walkKitUnits(topItem, mQty, imsInventory, null, (node, nodeQty) => { if (node?.id === invId) used += nodeQty; });
      });
    });
  });
  return used;
}

// Every row of the booking on targetDate (ACROSS EVERY VENUE — see competingRows' own comment for why
// a per-venue filter lives there, not here) that draws on each inventory id — its own qty, or via a
// kit's component — as one index: invId → [{ fnIdx, zk, elIdx, qty }], rows in booking order. Build
// asks this for every element card on every render, and walking the whole booking (with an inventory
// search per element) each time was the main cost of a keystroke; the index is built once per
// (function list, inventory, date) and reused while those are the same objects.
const rowIndexCache = new WeakMap(); // fns → Map<imsInventory, Map<date, Map<invId, rows>>>
function bookingRowIndex(fns, imsInventory, targetDate) {
  const key = fns || [];
  let byInv = rowIndexCache.get(key);
  if (!byInv) { byInv = new Map(); rowIndexCache.set(key, byInv); }
  let byDate = byInv.get(imsInventory);
  if (!byDate) { byDate = new Map(); byInv.set(imsInventory, byDate); }
  const dk = targetDate || "";
  if (byDate.has(dk)) return byDate.get(dk);
  const invById = new Map((imsInventory || []).map((i) => [i.id, i]));
  const index = new Map();
  key.forEach((fn, fnIdx) => {
    if (targetDate && (fn?.fnDate || "") !== targetDate) return;
    // See qtyUsedElsewhereInBuild's identical comment — a masking/ceiling-only zone has no
    // zoneElements entry of its own to be found by Object.entries(zoneElements) alone.
    const zoneKeys = new Set([...Object.keys(fn?.zoneElements || {}), ...Object.keys(fn?.zoneConfig || {})]);
    zoneKeys.forEach((zk) => {
      if (zoneIsOff(fn, zk)) return;
      (fn?.zoneElements?.[zk] || []).forEach((el, elIdx) => {
        if (!el?.invId) return;
        if (el.foc) return; // left at the venue from a previous event — never competes for stock
        const elQty = Number(el.qty) || 0;
        if (elQty <= 0) return;
        // walkKitUnits recurses through a nested kit-inside-a-kit — see qtyUsedElsewhereInBuild's own comment for why
        // the old one-level component scan could miss a component two levels down.
        const perId = new Map();
        const topItem = invById.get(el.invId);
        if (!topItem) perId.set(el.invId, elQty);
        else walkKitUnits(topItem, elQty, imsInventory, el.kitOverrides, (node, nodeQty) => { if (node?.id != null) perId.set(node.id, (perId.get(node.id) || 0) + nodeQty); });
        perId.forEach((qty, id) => {
          if (!(qty > 0)) return;
          if (!index.has(id)) index.set(id, []);
          index.get(id).push({ fnIdx, zk, elIdx, qty });
        });
      });
      // Custom masking/ceiling picks (zoneConfig[zk], customMaskingDemand.js) — folded into the SAME
      // index every other row competes through. elIdx is a non-numeric sentinel (never matches a real
      // element's elIdx), so a masking/ceiling row can never spuriously be treated as some OTHER
      // target's "own row" — it only ever counts as real competing demand, which is correct: nothing
      // calls allocateRowAvailability/maxQtyForRow FOR a masking/ceiling pick itself (pricing.js prices
      // it directly off the item's own rate, never through this availability engine).
      customMaskingDemandOfZone(fn.zoneConfig, zk).forEach(({ invId: mInvId, qty: mQty }, i) => {
        const topItem = invById.get(mInvId);
        const perId = new Map();
        if (!topItem) perId.set(mInvId, mQty);
        else walkKitUnits(topItem, mQty, imsInventory, null, (node, nodeQty) => { if (node?.id != null) perId.set(node.id, (perId.get(node.id) || 0) + nodeQty); });
        perId.forEach((qty, id) => {
          if (!(qty > 0)) return;
          if (!index.has(id)) index.set(id, []);
          index.get(id).push({ fnIdx, zk, elIdx: `custmask:${i}`, qty });
        });
      });
    });
  });
  byDate.set(dk, index);
  return index;
}
function itemRowsFor(invId, fns, imsInventory, targetDate) {
  return (bookingRowIndex(fns, imsInventory, targetDate).get(invId) || []).map((r) => ({ ...r }));
}

// Every function's own total draw on invId for targetDate (Σ across its own rows — every zone of ONE
// function competes simultaneously, never collapsed), keyed by fnIdx. competingRows uses this to find,
// for each OTHER venue, which ONE function there carries that venue's real peak need — same
// "max across same-venue functions sharing a date", not sum, rule reqByDateFrom's own ledger already
// applies (soldBlocksPlan.js). Any OTHER function sharing that same other venue is reuse-eligible with
// it and contributes zero additional rows of its own (see competingRows' own comment, finding #1).
function fnTotalsOnDate(invId, fns, imsInventory, targetDate) {
  const totals = new Map();
  itemRowsFor(invId, fns, imsInventory, targetDate).forEach((r) => {
    totals.set(r.fnIdx, (totals.get(r.fnIdx) || 0) + r.qty);
  });
  return totals;
}

// The single row-selection logic allocateRowAvailability and maxQtyForRow both build their own
// competing-demand figure from (regression review, 2026-11-14 audit — see the file's own history for
// why this exists). Returns every row across the WHOLE booking on targetDate, from EVERY venue, at
// full per-row granularity for TARGET's own venue — minus same-deal, same-VENUE, same-date SIBLING
// FUNCTIONS when crossFnSiblingsFree (see maxQtyForRow's own comment for why those are reuse-eligible,
// not real competing demand). A row at a genuinely DIFFERENT venue is NEVER excluded by
// crossFnSiblingsFree, whatever its value — a different venue can never be a reuse-eligible sibling
// (bug 8: it needs its own physical units), so it always counts as real competing demand — but if that
// OTHER venue itself has more than one same-venue sibling function sharing the date, only the ONE with
// the largest own total there (ties → lowest fnIdx) contributes rows; its siblings there are excluded
// entirely, never summed (second regression review, 2026-11-14, finding #1 — see below). Venue
// comparisons go through fnVenueKey, not a bare venueKey, so a blank-venue "extra function" (no venue
// of its own ever set) is treated as the deal's main venue, same as the ledger already does (finding #2).
//
// First attempt at this (bug 8, shipped same day, caught by regression review before it reached a
// second review pass): built ONE synthetic "blob" row per other venue, sized at that venue's own
// total demand, instead of keeping every OTHER venue's rows at their own real per-row granularity.
// That broke the whole point of the fix: allocateRowAvailability's smallest-first allocation decides
// each row's own outcome from ITS OWN call, and a single coarse blob let EACH venue's own call see
// itself processed before the other venue's blob (or vice versa, depending on which side's own rows
// happened to be smaller) — so BOTH venues' own rows could independently read "fully covered" even
// when their combined real demand exceeded the shared pool (two 12-need functions at different
// venues, 12 owned, BOTH read ownedQty:12/shortQty:0 — the exact failure this whole bug was about,
// now happening one level deeper).
//
// Second attempt (shipped same day, caught by a SECOND regression review before a third pass): kept
// every OTHER venue's rows at full per-function granularity with no collapsing at all. That fixed the
// blob's tie-break issue but introduced a different one: when an other venue has TWO reuse-eligible
// sibling functions (same venue, same date, true combined need = max, not sum — exactly how
// reqByDateFrom's own ledger already treats them), counting both in full doubles that venue's real
// demand and can falsely starve a THIRD, genuinely unrelated venue (or the main venue) even when true
// combined need across every venue exactly fits the pool. Collapsing to one REPRESENTATIVE function per
// other venue (its own rows, unmodified — never a synthetic blob) fixes this without reintroducing the
// first attempt's tie-break problem: the representative's rows are real, ordinary rows in the SAME
// single ordered list every caller's allocation is computed from, not a separate coarse figure that
// could race a different call's own "which side processes first" ordering.
function competingRows(invId, fns, imsInventory, target, targetDate, targetVenue, crossFnSiblingsFree) {
  const rows = itemRowsFor(invId, fns, imsInventory, targetDate); // every venue, real rows
  if (!targetVenue) return rows;
  const tvk = venueKey(targetVenue) || venueKey(fns?.[0]?.fnVenue);

  // For every OTHER venue, the one function with the largest own total there (processed in increasing
  // fnIdx order, so a later tie never replaces an earlier one — lowest fnIdx wins ties deterministically).
  const totals = fnTotalsOnDate(invId, fns, imsInventory, targetDate);
  const repFnByOtherVenue = new Map(); // venueKey -> fnIdx
  (fns || []).forEach((fn, fnIdx) => {
    const vk = fnVenueKey(fn, fns);
    if (vk === tvk) return;
    const total = totals.get(fnIdx) || 0;
    if (total <= 0) return;
    if (!repFnByOtherVenue.has(vk) || total > (totals.get(repFnByOtherVenue.get(vk)) || 0)) {
      repFnByOtherVenue.set(vk, fnIdx);
    }
  });
  const repOtherFnIdxs = new Set(repFnByOtherVenue.values());

  return rows.filter((r) => {
    // Target's own row always counts, whatever venue bookkeeping says — a caller that resolves
    // targetVenue to the DEAL's main venue while target itself is a different, genuinely-elsewhere
    // function (a caller bug, not a competingRows concern) must never make a row invisible to its own
    // allocation call (regression review, 2026-11-14, finding A): that silently priced it at ₹0 instead
    // of surfacing the mismatch.
    if (target && r.fnIdx === target.fnIdx && r.zk === target.zoneKey && r.elIdx === target.elIdx) return true;
    if (fnVenueKey(fns?.[r.fnIdx], fns) !== tvk) return repOtherFnIdxs.has(r.fnIdx); // other venue: only its own peak function competes
    return !(crossFnSiblingsFree && target && r.fnIdx !== target.fnIdx); // same-venue sibling: excluded only when asked
  });
}

// Build: full scarce-stock allocation for ONE item across the WHOLE booking (same date) — every
// row that draws on invId (its own qty, or via a kit's component) competes for the same
// otherEventsAvail units. Smallest-qty rows are granted stock FIRST, so one zone's bulk increase
// concentrates the shortfall on ITSELF instead of retroactively flagging every other zone's
// untouched, already-fine row as short too — subtracting each sibling's raw (possibly itself-
// short) qty double-counted the deficit (a zone with qty 2 against 1 available unit elsewhere
// looked short there AND made a completely separate 1-unit zone look short again, when only one
// unit total was ever actually missing). Returns the allocation for the ONE row identified by
// target = { fnIdx, zoneKey, elIdx } (a specific row, not a whole-zone exclusion — this is only
// ever called from getElPriceFromInventory's own per-row shortfall pricing). targetVenue (optional,
// trailing so every existing caller/test keeps its exact old date-only behavior) — see
// qtyUsedElsewhereInBuild's own comment for why two same-day functions at different venues must not
// share one pool (bug 8 — competingRows handles this).
//
// Deliberately does NOT take a crossFnSiblingsFree flag the way maxQtyForRow does (a same-venue
// sibling function's demand always counts here, full stop) — a same-session attempt to add it here
// too (so a sibling's units would never price as a shortage caused by a different deal) was caught by
// regression review: this is also where a kit-part check's `reusePool` and the pricing layer's own
// `crossFnTake`/`crossFnBonus` credit (StudioApp.jsx) ALREADY give same-day/day-before reuse its own
// separate credit — stacking a row-level exclusion on top of those double-counts the same physical
// reuse for the same-day case specifically (`findCrossFnReuseSource` can blend same-day and
// previous-day sources with no way to tell them apart, so the two credits can't be cleanly merged
// without that being untangled first). Left for a dedicated future pass.
// Same 6dp tolerance helpers.js's own walkKitUnits already rounds every kit-component qty to
// (round6) — a fractional per-kit qty (e.g. 20/7) summed back up here in plain unrounded JS float
// subtraction can leave `remaining`/the shortfall a hair off true zero (~1e-15), which a 2dp display
// rounds away on screen but which still fails a `short > 0` presence check upstream (kitPartShortfalls
// pushes the part into its output list even though the DISPLAYED short reads 0 — bug 4, 2026-11-15
// adversarial matrix). Rounding here keeps a true-zero shortfall exactly 0, never phantom-positive.
const round6 = (n) => Math.round((Number(n) || 0) * 1e6) / 1e6;
export function allocateRowAvailability(invId, fns, imsInventory, target, targetDate, otherEventsAvail, targetVenue) {
  if (!invId) return { ownedQty: 0, shortQty: 0 };
  const rows = competingRows(invId, fns, imsInventory, target, targetDate, targetVenue, false);
  // Array.prototype.sort is stable (spec-guaranteed) — ties keep their original relative order, so
  // the result doesn't reshuffle between renders just because two rows happen to match on qty.
  rows.sort((a, b) => a.qty - b.qty);
  let remaining = Math.max(0, Number(otherEventsAvail) || 0);
  let result = { ownedQty: 0, shortQty: 0 };
  for (const r of rows) {
    const owned = Math.min(r.qty, remaining);
    remaining = round6(remaining - owned);
    if (r.fnIdx === target.fnIdx && r.zk === target.zoneKey && r.elIdx === target.elIdx) {
      result = { ownedQty: owned, shortQty: round6(r.qty - owned) };
    }
  }
  return result;
}

// The most units ONE row can ask for without running short itself AND without taking stock from another row
// of the booking that draws on the same item: the pool left once every other row has its own quantity.
// (allocateRowAvailability serves the smallest rows first, so a bigger quantity here would quietly push a
// sibling row into shortage instead — that is the one thing this cap exists to prevent.) Used to stop a
// quantity being typed or stepped past what an item that can't be produced can supply. targetVenue —
// see allocateRowAvailability's own comment.
//
// crossFnSiblingsFree (optional, trailing, only meaningful alongside targetVenue — every existing caller
// omits it and keeps the exact old behaviour, every other row counts as competing demand regardless of
// which function it belongs to): when true, a row belonging to a DIFFERENT function (r.fnIdx !== target's)
// is excluded from othersQty entirely, instead of being subtracted. Once targetVenue is given, every row
// itemRowsFor returns is already same-date AND same-venue as the target — which is exactly this deal's own
// cross-function reuse rule (findCrossFnReuseSource, lib/studio/crossFnReuse.js: same calendar date, same
// venue, within this one deal = reuse-eligible). A sibling FUNCTION's units at that same date+venue were
// never really "someone else's" demand to subtract — they're this deal's own stock already standing there,
// reusable for this row too — so the correct ceiling simply never counts them, rather than subtracting them
// and crediting an equal amount back separately. Two earlier attempts at that subtract-then-credit-back
// shape (owner report 2026-11-10) were both caught on regression review before shipping: this function's own
// Math.max(0, ...) clamp below discards whatever went negative, so once siblings already used more than the
// naive pool, a bonus added back AFTER that clamp created headroom with no basis in physical stock — reachable
// by a brand-new row with no short/warning flag at all. Not subtracting those rows in the first place has no
// such clamp to go wrong in, needs no separate pool, and is immune to element render order. A row within the
// SAME function (a different zone/elIdx, same fnIdx) is NOT a cross-function sibling — it's still genuine,
// separate, simultaneous demand on this exact function's own build, so it keeps counting as before regardless
// of this flag.
export function maxQtyForRow(invId, fns, imsInventory, target, targetDate, otherEventsAvail, targetVenue, crossFnSiblingsFree) {
  const pool = Math.max(0, Math.floor(Number(otherEventsAvail) || 0));
  if (!invId) return pool;
  // targetVenue required here too (not just documented as a precondition) — competingRows only ever
  // excludes a sibling function as "reuse-eligible" when it KNOWS which venue target is at (a row at
  // a genuinely different venue always counts regardless of targetVenue, bug 8 — only a SAME-venue
  // sibling's exclusion depends on targetVenue being given at all).
  const othersQty = competingRows(invId, fns, imsInventory, target, targetDate, targetVenue, crossFnSiblingsFree)
    .filter((r) => !(r.fnIdx === target.fnIdx && r.zk === target.zoneKey && r.elIdx === target.elIdx))
    .reduce((s, r) => s + r.qty, 0);
  return Math.max(0, pool - othersQty);
}

// Deal Check + Build share one root cause here: once a SOLD deal's own reservation is written into
// the real `blocks` table (reconcileSoldInventoryBlocks, StudioApp.jsx, or IMS's own auto-confirm
// engine — eventAutoConfirm.js — which reserves a deal's very FIRST stock the moment it's sold), that
// same per-date block total feeds every OTHER availability check for this item/date too — so a
// booked deal's own held stock reads as competing demand from someone else, and previously-free
// stock starts showing "short" (and billing its shortfall at cost%, not the rental rate) the moment
// the deal itself gets booked. Nets this deal's own reservation out of the raw per-date block map
// before any getStudioAvailable() call, by reading the REAL per-event blocks detail
// ({ itemId: [{eventId, qty}, …] }, from fetchIMSData's blocksDetailForDate/blocksDetailByDate) and
// summing whatever belongs to THIS deal's own event_order id. An earlier version of this read a
// dcReservedInventory cache instead (a snapshot only reconcileSoldInventoryBlocks ever wrote) — that
// cache never got a first write at all for a deal whose only reservation came from IMS's auto-confirm
// and had never been edited in Build since booking, so it stayed permanently uncredited for its own
// stock. Reading the live blocks detail has no such dependency: correct the instant the reservation
// exists, regardless of which of the app's two reservation paths wrote it.
// eventOrderId: one id, or every live order of the deal (ownEventOrderIds) - a deal booked twice holds stock under both.
export function netOwnReservedBlocksLive(fnBlocks, itemId, blocksDetailForDate, eventOrderId) {
  const own = new Set((Array.isArray(eventOrderId) ? eventOrderId : [eventOrderId]).filter(Boolean));
  if (!own.size) return fnBlocks || {};
  const entries = blocksDetailForDate?.[itemId];
  if (!Array.isArray(entries) || !entries.length) return fnBlocks || {};
  const ownReserved = entries.filter((b) => b && own.has(b.eventId)).reduce((s, b) => s + (Number(b.qty) || 0), 0);
  if (ownReserved <= 0) return fnBlocks || {};
  return { ...(fnBlocks || {}), [itemId]: Math.max(0, ((fnBlocks || {})[itemId] || 0) - ownReserved) };
}

// Deal Check: same idea over dcCards[fnIdx][cardKey] (+ card.split[] variants) and dcManualItems,
// plus kit expansion via dcKitEdits overrides.
// exclude = { fnIdx, zoneKey?, cardKey?, manualId? } — zoneKey alone excludes the whole zone
// (manual-add box); cardKey/manualId excludes just that one row (kit-component search, swap grid).
export function qtyUsedElsewhereInDealCheck(imsId, fns, dcCards, dcManualItems, dcKitEdits, inventory, exclude = {}, targetDate) {
  if (!imsId) return 0;
  let used = 0;
  (fns || []).forEach((fn, fnIdx) => {
    if (targetDate && (fn?.fnDate || "") !== targetDate) return;
    Object.entries((dcCards || {})[fnIdx] || {}).forEach(([ck, card]) => {
      const excluded = fnIdx === exclude.fnIdx &&
        ((exclude.zoneKey != null && card?.zoneKey === exclude.zoneKey && exclude.cardKey == null) ||
         (exclude.cardKey != null && ck === exclude.cardKey));
      if (excluded) return;
      // FOC — resolved via the shared cardIsFoc (same helper StudioApp.jsx/DealCheckOverlay.jsx use,
      // fail-safe rcName check included). A FOC'd card never competes for stock with a different row's
      // own availability check.
      if (cardIsFoc(fn?.zoneElements, ck)) return;
      const splitArr = Array.isArray(card?.split) ? card.split : null;
      if (splitArr) {
        splitArr.forEach((s) => { if (s.imsId === imsId) used += Number(s.qty) || 0; });
        return;
      }
      if (!card?.imsId) return;
      const qty = Number(card.qty) || 1;
      if (card.imsId === imsId) { used += qty; return; }
      // kit sub-component coverage, recursing into kits-inside-kits
      const kitItem = (inventory || []).find((i) => i.id === card.imsId);
      if (kitItem && Array.isArray(kitItem.subItems) && kitItem.subItems.length) {
        const edited = dcKitEdits?.[fnIdx]?.[ck];
        const overrideSubItems = Array.isArray(edited) ? edited : undefined;
        walkKitUnits(kitItem, qty, inventory, overrideSubItems, (node, nodeQty) => {
          if (node?.id === imsId) used += nodeQty;
        });
      }
    });
    (dcManualItems || []).filter((mi) => mi.fnIdx === fnIdx).forEach((mi) => {
      const excluded = fnIdx === exclude.fnIdx &&
        ((exclude.zoneKey != null && mi.zoneKey === exclude.zoneKey && exclude.manualId == null) ||
         (exclude.manualId != null && mi.manualId === exclude.manualId));
      if (excluded) return;
      if (mi.imsId === imsId) used += Number(mi.qty) || 1;
    });
  });
  return used;
}

// Build: the parts of ONE kit row that are short on its date — every component at any depth, not the kit itself (the
// kit's own stock is the row's ordinary check). A kit whose own count is fine used to show nothing while a part inside
// it (a cushion cover, a pot) was booked out elsewhere, and the deal could still be marked Sold (owner ask 2026-10-31).
// availFor(part) = how many of that part are free for the date (other events' blocks, Fixed-Venue locks). With a target
// row, the part's free units are shared out across every row of the booking that uses it (allocateRowAvailability —
// a plain element, or another kit's part), so the same shortage is never counted against two rows. Without one, the
// row is judged alone. Returns [{ id, name, need, short }] for the short parts only.
// reusePool (optional, a mutable Map<invId, qty> from fnUnitQty of the deal's same-day / previous-day function at the venue): parts
// already standing there are not short - drawn down so two kits can't claim the same reused pieces.
export function kitPartShortfalls(kitItem, elQty, kitOverrides, fns, imsInventory, target, targetDate, availFor, reusePool, targetVenue) {
  if (!kitItem || !(Number(elQty) > 0) || typeof availFor !== "function") return [];
  const need = new Map();
  walkKitUnits(kitItem, Number(elQty), imsInventory, kitOverrides, (node, nodeQty) => {
    if (!node?.id || node.id === kitItem.id) return;
    const cur = need.get(node.id) || { item: node, qty: 0 };
    cur.qty += Number(nodeQty) || 0;
    need.set(node.id, cur);
  });
  const out = [];
  need.forEach(({ item, qty }, id) => {
    const avail = Math.max(0, Number(availFor(item)) || 0);
    let short = target
      ? allocateRowAvailability(id, fns, imsInventory, target, targetDate, avail, targetVenue).shortQty
      : Math.max(0, qty - avail);
    if (short > 0 && reusePool) { const take = Math.min(short, reusePool.get(id) || 0); if (take > 0) { reusePool.set(id, (reusePool.get(id) || 0) - take); short -= take; } }
    if (short > 0) out.push({ id, name: item.name || id, need: Math.round(qty * 100) / 100, short: Math.round(short * 100) / 100 });
  });
  return out;
}

// Every unit a function puts at the venue, kit parts included (a kit's own id and each part's, by qty) - the pool a same-day or
// next-day function of the deal can reuse. computeFnInvQty counts top-level items only, so a sofa inside Haldi's lounge kit was
// not there for Sangeet's same kit to reuse: the Sold check read the kit's parts out of stock (owner report 2026-11-01).
export function fnUnitQty(fnData, imsInventory) {
  const m = new Map();
  const add = (id, q) => { if (id && q > 0) m.set(id, (m.get(id) || 0) + q); };
  const en = fnData?.enabledEls || {};
  Object.entries(fnData?.zoneElements || {}).forEach(([zk, elems]) => {
    if (!en[zk] || !Array.isArray(elems)) return;
    elems.forEach((el) => {
      const q = Number(el?.qty) || 0;
      if (!el?.invId || !(q > 0)) return;
      if (el.foc) return; // left at the venue from a previous event — earns no reuse credit for a different function
      const item = (imsInventory || []).find((i) => i.id === el.invId);
      if (item && Array.isArray(item.subItems) && item.subItems.length) walkKitUnits(item, q, imsInventory, el.kitOverrides, (node, nq) => add(node?.id, Number(nq) || 0));
      else add(el.invId, q);
    });
  });
  // Custom masking/ceiling picks (zoneConfig[zk], customMaskingDemand.js) — the SAME "en[zk] must be
  // explicitly true" gate as the zoneElements loop above (this function's own conservative reuse-
  // credit rule, not zoneIsOff's "missing = every zone counts"). Iterated over zoneConfig's own keys
  // too, not just zoneElements', so a masking-only zone (no elements of its own) still contributes.
  Object.keys(fnData?.zoneConfig || {}).forEach((zk) => {
    if (!en[zk]) return;
    customMaskingDemandOfZone(fnData.zoneConfig, zk).forEach(({ invId: mInvId, qty: mQty }) => {
      const item = (imsInventory || []).find((i) => i.id === mInvId);
      if (item && Array.isArray(item.subItems) && item.subItems.length) walkKitUnits(item, mQty, imsInventory, null, (node, nq) => add(node?.id, Number(nq) || 0));
      else add(mInvId, mQty);
    });
  });
  return m;
}

// The out-of-stock rows of a BOOKED deal that its salesperson has just caused (owner ask 2026-11-18). A row is kept when one of its
// short ids - the item itself (itemOut), or a short kit part (shortParts) - is now needed in that function MORE than the deal last
// reserved (reserved = dcReservedInventory: { [fnIdx]: { [id]: qty } }, kit parts included, as fnUnitQty counts them). A row whose
// ids are all within the reservation was not added or raised here - another deal took that stock - and is dropped. Nothing
// reserved yet (or nothing for that function): every row is kept.
export function shortagesRaisedSince(flagged, reserved, fns, imsInventory) {
  const list = Array.isArray(flagged) ? flagged : [];
  if (!reserved || typeof reserved !== "object" || !Object.keys(reserved).length) return list;
  const units = new Map();
  const unitsOf = (fi) => {
    if (!units.has(fi)) {
      const fnD = (fns || []).find((x, j) => (x?.fnIdx ?? j) === fi);
      units.set(fi, fnD ? fnUnitQty(fnD, imsInventory) : new Map());
    }
    return units.get(fi);
  };
  return list.filter((f) => {
    const res = reserved[f?.fnIdx];
    if (!res || typeof res !== "object") return true;
    const ids = [...(f.itemOut ? [f.invId] : []), ...(Array.isArray(f.shortParts) ? f.shortParts.map((sp) => sp?.id) : [])].filter(Boolean);
    if (!ids.length) return true;
    const u = unitsOf(f.fnIdx);
    return ids.some((id) => (u.get(id) || 0) > (Number(res[id]) || 0) + 1e-6);
  });
}
