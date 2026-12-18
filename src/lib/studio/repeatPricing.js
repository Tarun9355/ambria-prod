import { innerDiscountFactor } from "./discounts.js";

// The Repeat / standing / reuse discount on one rental line, as pure functions so the Studio's guest
// price and Deal Check's rental cost run the same arithmetic and it can be tested without React.
//
// item.noRepeatDiscount (IMS → Inventory → "No repeat discount on this item") switches the item out of
// all of it: it is billed at its full rate whatever the zone, venue or function (the date's Filler /
// King's factor is not a Repeat discount and still applies, outside these functions).

// ── GUEST PRICE ─────────────────────────────────────────────────────────────────────────────────
// A flat `pct`% off the units that are reused: every unit of a Repeat zone, otherwise the units
// standing at the venue or already used in an earlier function (capped at qty). `dateFactor` is the
// date multiplier the caller multiplies onto the result afterwards; a date below 1 competes with the
// discount instead of stacking (innerDiscountFactor). `flaggedUnitRate` is the part of unitRate that
// belongs to kit components switched out of the discount — that part of every unit is never reduced.
// `hidden` (the discreet Build-page checkbox) only gates the Repeat-zone branch — a Fixed-Venue
// standing item (or a unit reused from an earlier function of the same deal, the same eligibility
// bucket) is a fact about what's physically already there, not an opt-in discount, so it prices
// discounted for the guest whether or not the checkbox is ticked (owner ask, 2026-11-03: "I want the
// fixed venue discounts to come applied by default, and the checkbox will only apply the repeat
// logic discounts").
// partRepeatRate / partRepeatFlagged / partFreshRate (kitPartRepeatSplit below): a kit whose parts were set
// Repeat / Fresh in Build on their own, the other way from the kit. A part set Fresh in a Repeat kit is billed
// full (its share joins the undiscounted part); a part set Repeat in a Fresh kit takes the Repeat discount on
// its own share, every unit, exactly as a Repeat element would.
export function guestRepeatLineCost({ qty, unitRate, flaggedUnitRate = 0, noDiscount = false, hidden = false, isRepeat = false, standingUnits = 0, crossFnReuseQty = 0, dateFactor = 1, pct = 25, partRepeatRate = 0, partRepeatFlagged = 0, partFreshRate = 0 }) {
  const full = qty * unitRate;
  if (noDiscount) return full;
  const repR = Math.max(0, Math.min(unitRate, Number(partRepeatRate) || 0));
  const freshR = Math.max(0, Number(partFreshRate) || 0);
  if (repR > 0 || freshR > 0) {
    const repFlagged = Math.max(0, Math.min(repR, Number(partRepeatFlagged) || 0));
    const rest = guestRepeatLineCost({ qty, unitRate: unitRate - repR, flaggedUnitRate: Math.max(0, (Number(flaggedUnitRate) || 0) - repFlagged) + freshR, hidden, isRepeat, standingUnits, crossFnReuseQty, dateFactor, pct });
    const rep = repR > 0 ? guestRepeatLineCost({ qty, unitRate: repR, flaggedUnitRate: repFlagged, hidden, isRepeat: true, dateFactor, pct }) : 0;
    return rest + rep;
  }
  const flagged = Math.max(0, Math.min(unitRate, Number(flaggedUnitRate) || 0));
  const discountable = unitRate - flagged;
  const eachDiscounted = discountable * innerDiscountFactor(dateFactor, pct) + flagged;
  // Rounded to the rupee — a 25% cut rarely lands on a whole number otherwise.
  if (isRepeat) {
    if (hidden) return full;
    return Math.round(qty * eachDiscounted);
  }
  const eligible = Math.min(qty, Math.max(0, standingUnits) + Math.max(0, crossFnReuseQty));
  if (eligible <= 0) return full;
  return Math.round(eligible * eachDiscounted + (qty - eligible) * unitRate);
}

// The part of a kit's unit price that belongs to components (at any depth) switched out of the
// discount — a switched-off component takes its whole subtree's price out. `priceFor(item, subOverrides)`
// is the item's own unit price (priceForInvItem), so the parts add up to exactly what the kit is priced at.
export function flaggedUnitRate(item, priceFor, inventory, overrideSubItems, _seen) {
  if (!item) return 0;
  if (item.noRepeatDiscount === true) return priceFor(item, overrideSubItems);
  const subs = Array.isArray(overrideSubItems) ? overrideSubItems : item.subItems;
  if (!Array.isArray(subs) || !subs.length) return 0;
  const seen = _seen ? new Set(_seen) : new Set();
  if (item.id) { if (seen.has(item.id)) return 0; seen.add(item.id); }
  return subs.reduce((sum, si) => {
    if (!si || si.patternId) return sum;
    const ci = (inventory || []).find((i) => i.id === si.itemId);
    if (!ci) return sum;
    return sum + flaggedUnitRate(ci, priceFor, inventory, Array.isArray(si.subOverrides) ? si.subOverrides : undefined, seen) * (Number(si.qty) || 0);
  }, 0);
}

// A kit's own parts set ♻ Repeat / ✨ Fresh in Build, one by one (el.kitPartRepeat = { itemId: true|false },
// top-level parts only; a part with no entry follows its kit). Only a part set the OTHER way from the kit
// (kitRepeat, the kit's own resolved Repeat) changes anything. Returns the per-kit-unit shares guestRepeatLineCost
// takes: repeatRate (parts set Repeat in a Fresh kit) with repeatFlagged (the part of it switched out of the
// discount in IMS), and freshRate (parts set Fresh in a Repeat kit, less what of them was already switched out).
export function kitPartRepeatSplit(item, priceFor, inventory, overrideSubItems, partRepeat, kitRepeat) {
  const out = { repeatRate: 0, repeatFlagged: 0, freshRate: 0 };
  if (!item || !partRepeat || typeof partRepeat !== "object") return out;
  const subs = Array.isArray(overrideSubItems) ? overrideSubItems : item.subItems;
  if (!Array.isArray(subs) || !subs.length) return out;
  subs.forEach((si) => {
    if (!si || si.patternId || !si.itemId) return;
    const v = partRepeat[si.itemId];
    if (typeof v !== "boolean" || v === !!kitRepeat) return;
    const ci = (inventory || []).find((i) => i.id === si.itemId);
    if (!ci) return;
    const q = Number(si.qty) || 0;
    const subOv = Array.isArray(si.subOverrides) ? si.subOverrides : undefined;
    const share = priceFor(ci, subOv) * q;
    const flagged = flaggedUnitRate(ci, priceFor, inventory, subOv) * q;
    if (v) { out.repeatRate += share; out.repeatFlagged += flagged; }
    else out.freshRate += Math.max(0, share - flagged);
  });
  return out;
}

// el.kitPartRepeat after a kit's parts list changed (prevParts → nextParts): entries for parts still there stay; a part swapped for
// another (Build's box icon, Deal Check, the IMS kit coming round) or split into several hands its setting to what replaced it, so a
// part set ✨ Fresh in a Repeat kit is still loaded after a swap instead of quietly following the kit. Entries for parts gone are
// dropped. Returns undefined when nothing is left.
export function remapKitPartRepeat(map, prevParts, nextParts) {
  if (!map || typeof map !== "object" || !Object.keys(map).length) return map;
  const ids = (l) => (Array.isArray(l) ? l : []).filter((p) => p && p.itemId && !p.patternId).map((p) => String(p.itemId));
  const prev = ids(prevParts), next = ids(nextParts);
  const nextSet = new Set(next);
  const out = {};
  Object.entries(map).forEach(([id, v]) => { if (typeof v === "boolean" && nextSet.has(id)) out[id] = v; });
  let i = 0;
  while (i < prev.length && i < next.length && prev[i] === next[i]) i++;
  let j = 0;
  while (j < prev.length - i && j < next.length - i && prev[prev.length - 1 - j] === next[next.length - 1 - j]) j++;
  const removed = prev.slice(i, prev.length - j), added = next.slice(i, next.length - j);
  if (removed.length === 1 && added.length >= 1 && typeof map[removed[0]] === "boolean" && !nextSet.has(removed[0])) {
    added.forEach((id) => { if (!(id in out)) out[id] = map[removed[0]]; });
  }
  return Object.keys(out).length ? out : undefined;
}

// An element with its kit parts list set to nextParts (undefined = the kit's own list), its kitPartRepeat carried along.
// prevParts / defaultParts: the list before, and the kit's own list (item.subItems) when either side is the default.
export function withKitPartRepeatRemapped(el, prevParts, nextParts) {
  if (!el || !el.kitPartRepeat) return el;
  const m = remapKitPartRepeat(el.kitPartRepeat, prevParts, nextParts);
  if (m === el.kitPartRepeat) return el;
  const { kitPartRepeat: _old, ...rest } = el;
  return m ? { ...rest, kitPartRepeat: m } : rest;
}

// The part's own Repeat: its entry in el.kitPartRepeat, else the kit's.
export function kitPartIsRepeat(partRepeat, itemId, kitRepeat) {
  const v = partRepeat && typeof partRepeat === "object" ? partRepeat[itemId] : undefined;
  return typeof v === "boolean" ? v : !!kitRepeat;
}

// ── DEAL CHECK RENTAL (Ambria's own cost) ───────────────────────────────────────────────────────
// Units standing at a Fixed Venue take that venue's own % (discountPct), units reused from an earlier
// function take the sub-category's % (subcatPct), and in a Repeat zone everything else takes
// subcatPct too. dateMult (Filler / King's / Perfect) multiplies throughout; when it is below 1 it
// competes with each unit's discount instead of stacking. Units never get two of them.
// fullStandingUnits: a Fixed Venue's own "no discount" standing bucket (FixedVenuesEditor.jsx) —
// physically installed, so it never needs rebuild labour, but the venue owner has designated it to
// bill at full rate regardless. Billed at `baseRental` with no discount, same as trulyFresh, but
// kept out of the crossFnReuseQty pool below so a sibling function's reuse can't quietly discount a
// unit the venue was specifically set up to NOT discount.
export function dcRentalCost({ qty, baseRentalIn, dateMult = 1, hasItem = true, noDiscount = false, isRepeatZone = false, standingUnits = 0, fullStandingUnits = 0, freshUnits = qty, discountPct = 0, subcatPct = 0, crossFnReuseQty = 0 }) {
  const baseRental = baseRentalIn * dateMult;
  const full = qty * baseRental;
  if (!hasItem || noDiscount) return full;
  const disc = (pct) => innerDiscountFactor(dateMult, pct);
  const crossFnEligible = Math.max(0, Math.min(freshUnits, crossFnReuseQty));
  if (standingUnits > 0 || fullStandingUnits > 0 || crossFnEligible > 0) {
    const trulyFresh = freshUnits - crossFnEligible;
    return standingUnits * baseRental * disc(discountPct) + fullStandingUnits * baseRental + crossFnEligible * baseRental * disc(subcatPct) + trulyFresh * baseRental;
  }
  if (!isRepeatZone) return full;
  return full * disc(subcatPct);
}
