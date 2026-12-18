// ── A KIT'S PARTS ♻ REPEAT / ✨ FRESH ONE BY ONE — for trucks, crew and Deal Check ──
// el.kitPartRepeat = { itemId: true|false } (Build's chip on each kit part, owner ask 2026-12-18); a part with no entry follows
// its kit. Pricing reads it through kitPartRepeatSplit (repeatPricing.js) and IMS through atVenue; these helpers let everything
// that walks a kit's pieces (trucks, crew, Deal Check's own cost) treat each part by its own setting too.
import { walkKitUnits } from "../ims/helpers.js";
import { kitPartIsRepeat } from "./repeatPricing.js";

// Whether any part is set the other way from its kit — only then does a kit need walking part by part.
export function kitPartFlip(el, kitRepeat) {
  const m = el && el.kitPartRepeat;
  if (!m || typeof m !== "object") return false;
  return Object.values(m).some((v) => typeof v === "boolean" && v !== !!kitRepeat);
}

// walkKitUnits, with each node's own Repeat as visit's third argument: the kit itself (its own base) by the kit's Repeat, each
// top-level part and everything inside it by that part's entry, else the kit's. A kit with no part set the other way walks
// exactly as walkKitUnits does.
export function walkKitUnitsRepeat(item, qty, inventory, overrides, el, kitRepeat, visit) {
  const rep = !!kitRepeat;
  if (!item || !(Number(qty) > 0)) return;
  const isKit = Array.isArray(item.subItems) && item.subItems.length > 0;
  if (!isKit || !kitPartFlip(el, rep)) { walkKitUnits(item, qty, inventory, overrides, (n, q) => visit(n, q, rep)); return; }
  visit(item, qty, rep);
  const subs = Array.isArray(overrides) ? overrides : item.subItems;
  const seen = new Set(item.id ? [item.id] : []);
  subs.forEach((si) => {
    if (!si || si.patternId) return;
    const ci = (inventory || []).find((i) => i.id === si.itemId);
    if (!ci) return;
    const partRep = kitPartIsRepeat(el.kitPartRepeat, si.itemId, rep);
    const q = Math.round(Number(qty) * (Number(si.qty) || 0) * 1e6) / 1e6;
    walkKitUnits(ci, q, inventory, Array.isArray(si.subOverrides) ? si.subOverrides : undefined, (n, nq) => visit(n, nq, partRep), seen);
  });
}

// Deal Check's rental for a kit card whose parts are set Repeat / Fresh on their own. `rental(isRepeat, item, qty, rate, crossFn)`
// is Deal Check's own repeatAdjustedRental; `partRate(item)` a part's per-unit rental (effKitRental / rentalCost). The kit is
// billed at its rate less the flipped parts' share by the kit's Repeat, and each flipped part by its own. Returns a function
// shaped like kitShortfallSplit's repeatAdjustedRentalFn (it, q, rate, crossFn): the kit's own line splits as above, and a part
// met on its own (the shortfall walk into a kit's components) takes its own setting.
export function kitPartRentalFn({ kitItem, parts, el, kitRepeat, rental, partRate, inventory }) {
  const rep = !!kitRepeat;
  const flip = kitItem && kitPartFlip(el, rep);
  return (it, q, rate, crossFn = 0) => {
    if (!flip || !it) return rental(rep, it, q, rate, crossFn);
    if (it.id !== kitItem.id) return rental(kitPartIsRepeat(el.kitPartRepeat, it.id, rep), it, q, rate, crossFn);
    const flipped = [];
    let share = 0;
    (Array.isArray(parts) ? parts : (kitItem.subItems || [])).forEach((cp) => {
      const pid = cp && (cp.itemId ?? cp.id);
      if (!pid || cp.patternId) return;
      const pRep = kitPartIsRepeat(el.kitPartRepeat, pid, rep);
      if (pRep === rep) return;
      const ci = (inventory || []).find((x) => x.id === pid);
      if (!ci) return;
      const pq = cp.qty == null ? 1 : (Number(cp.qty) || 0);
      const r = Number(partRate(ci)) || 0;
      share += r * pq;
      flipped.push({ ci, pq, r, pRep });
    });
    if (!flipped.length) return rental(rep, it, q, rate, crossFn);
    const restRate = Math.max(0, (Number(rate) || 0) - share);
    return rental(rep, it, q, restRate, crossFn)
      + flipped.reduce((s, f) => s + rental(f.pRep, f.ci, q * f.pq, f.r, Math.min(q, Number(crossFn) || 0) * f.pq), 0);
  };
}
