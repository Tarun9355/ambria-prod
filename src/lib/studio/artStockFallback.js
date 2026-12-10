// Generic artificial flowers / greens vs stock (owner ask 2026-12-10): the artificial kg a function needs is compared with the
// free stock of the inventory items it comes from - flowers: the colour items of "Artificial Flower Bunch" (Maroon, White ...),
// split by the function's Flower Palette ratio exactly as Deal Check's auto Colour Split does; greens: the "Artificial Green Bunch"
// items together. The kg stock cannot cover is bought as the same flowers in REAL form (floralCost.js artShortFrac), the rest stays
// artificial. Pure helpers - the callers supply the free stock (pieces/kg of an item on the function's date).
import { parseFlowerPalette, fuzzyColourMatch } from "./pricing.js";

const subOf = (it) => String(it?.subCat ?? it?.subcategory ?? it?.sub_cat ?? "").trim().toLowerCase();
const unitOf = (it) => String(it?.unit ?? "").trim().toLowerCase();
const isKg = (it) => /^kgs?$|^kilo/.test(unitOf(it));

// [{ id, share (0..1) }] - which colour item each palette colour goes to and how much of the function's artificial flower kg: one row
// per ITEM (two palette colours can fuzzy-match the same item, White / Off-White - its stock is only there once). Same matching
// as Deal Check's auto Colour Split (autoSplitArtificialByPalette).
export function artColourSharesOf(fn, inventory) {
  const colourItems = (Array.isArray(inventory) ? inventory : []).filter((it) => subOf(it) === "artificial flower bunch" && isKg(it));
  const byItem = new Map();
  parseFlowerPalette(fn?.fnFlowerPalette || "").forEach((c) => {
    const it = colourItems.find((x) => fuzzyColourMatch(c.name, x.name));
    if (!it) return;
    const cur = byItem.get(it.id) || { id: it.id, share: 0 };
    cur.share += (Number(c.pct) || 0) / 100;
    byItem.set(it.id, cur);
  });
  return [...byItem.values()];
}

// { flowers: [{ share (0..1), freeKg }], greensFreeKg } - what the engine needs.
//  - a palette colour with no matching colour item gets no row (the auto split gives it none either), so that share is never limited;
//  - an item whose stock is unknown (freeOf null) or not counted in kg is left out: no limit, never a guess;
//  - greens: null (no limit) unless every "Artificial Green Bunch" item is counted in kg - or in pieces with `greenPiecesPerKg` given.
// freeOf(itemId) -> free quantity of that item on the function's date, or null when it cannot be known.
export function artStockFor(fn, inventory, freeOf, { greenPiecesPerKg = 0 } = {}) {
  const items = Array.isArray(inventory) ? inventory : [];
  const free = typeof freeOf === "function" ? freeOf : () => null;
  const flowers = [];
  artColourSharesOf(fn, items).forEach((c) => {
    const f = free(c.id);
    if (f === null || f === undefined || !Number.isFinite(Number(f))) return; // unknown stock: no limit
    flowers.push({ share: c.share, freeKg: Math.max(0, Number(f)) });
  });
  const greenItems = items.filter((it) => subOf(it) === "artificial green bunch");
  let greensFreeKg = null;
  if (greenItems.length) {
    let sum = 0, ok = true;
    greenItems.forEach((it) => {
      const f = free(it.id);
      if (f === null || f === undefined || !Number.isFinite(Number(f))) { ok = false; return; }
      if (isKg(it)) sum += Math.max(0, Number(f));
      else if (greenPiecesPerKg > 0) sum += Math.max(0, Number(f)) / greenPiecesPerKg;
      else ok = false; // counted in pieces and no pieces-per-kg known: cannot compare with kg
    });
    greensFreeKg = ok ? sum : null;
  }
  return { flowers, greensFreeKg };
}

// The share (0..1) of a function's artificial flower kg / green kg its stock cannot cover.
export function artShortFractions(artStock, flowerKg, greenKg) {
  let flowers = 0, greens = 0;
  if (artStock && flowerKg > 0 && Array.isArray(artStock.flowers)) {
    let short = 0;
    artStock.flowers.forEach((c) => {
      // a row with no known stock (old / hand-edited saved plan) is no limit, not zero stock
      if (c?.freeKg === null || c?.freeKg === undefined || (typeof c.freeKg === "string" && !c.freeKg.trim()) || !Number.isFinite(Number(c.freeKg))) return;
      short += Math.max(0, flowerKg * (Number(c.share) || 0) - Number(c.freeKg));
    });
    flowers = Math.min(1, short / flowerKg);
  }
  if (artStock && greenKg > 0 && Number.isFinite(artStock.greensFreeKg)) greens = Math.min(1, Math.max(0, greenKg - artStock.greensFreeKg) / greenKg);
  return { flowers: flowers > 0.0005 ? flowers : 0, greens: greens > 0.0005 ? greens : 0 };
}
