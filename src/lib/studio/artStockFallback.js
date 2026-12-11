// Generic artificial flowers / greens vs stock (owner ask 2026-12-10): the artificial kg a function needs is compared with the
// free stock of the inventory items it comes from - flowers: the colour items of "Artificial Flower Bunch" (Maroon, White ...),
// split by the function's Flower Palette ratio exactly as Deal Check's auto Colour Split does; greens: the "Artificial Green Bunch"
// items together. The kg stock cannot cover is bought as the same flowers in REAL form (floralCost.js artShortFrac), the rest stays
// artificial. Pure helpers - the callers supply the free stock (pieces/kg of an item on the function's date).
import { parseFlowerPalette, bestColourItem } from "./pricing.js";

const subOf = (it) => String(it?.subCat ?? it?.subcategory ?? it?.sub_cat ?? "").trim().toLowerCase();
const unitOf = (it) => String(it?.unit ?? "").trim().toLowerCase();
const isKg = (it) => /^kgs?$|^kilo/.test(unitOf(it));
// IMS Inventory -> item -> "Kg per piece" (flags.kgPerPiece): how many kg ONE piece of a piece-counted item holds. Blank / 0 / not a
// number = not known, and then the item is never compared with kg (no limit) - nothing is ever guessed.
export function kgPerPieceOf(it) {
  const v = Number(it?.kgPerPiece);
  return Number.isFinite(v) && v > 0 ? v : 0;
}
// The sub-categories whose stock the artificial rule reads - the only items where "Kg per piece" means anything (IMS shows the field
// for these when they are not counted in Kg).
export const ART_STOCK_SUBCATS = ["artificial flower bunch", "artificial green bunch"];
export const asksKgPerPiece = (it) => ART_STOCK_SUBCATS.includes(subOf(it)) && !isKg(it);
// Can this item's stock be put in kg? Kg items always; piece items only once "Kg per piece" is filled.
export const countsInKg = (it) => isKg(it) || kgPerPieceOf(it) > 0;
// A free quantity of the item (its own unit) in kg, or null when unknown.
export function freeKgOf(it, free) {
  if (free === null || free === undefined || (typeof free === "string" && !free.trim()) || !Number.isFinite(Number(free))) return null;
  const q = Math.max(0, Number(free));
  if (isKg(it)) return q;
  const k = kgPerPieceOf(it);
  return k > 0 ? q * k : null;
}

// [{ id, share (0..1) }] - which colour item each palette colour goes to and how much of the function's artificial flower kg: one row
// per ITEM (two palette colours can fuzzy-match the same item, White / Off-White - its stock is only there once). Same matching
// as Deal Check's auto Colour Split (autoSplitArtificialByPalette).
export function artColourSharesOf(fn, inventory) {
  return sharesOfColours(parseFlowerPalette(fn?.fnFlowerPalette || ""), inventory);
}
function sharesOfColours(colours, inventory) {
  const colourItems = (Array.isArray(inventory) ? inventory : []).filter((it) => subOf(it) === "artificial flower bunch" && countsInKg(it));
  const byItem = new Map();
  (colours || []).forEach((c) => {
    const it = bestColourItem(c.name, colourItems);
    if (!it) return;
    const cur = byItem.get(it.id) || { id: it.id, share: 0 };
    cur.share += (Number(c.pct) || 0) / 100;
    byItem.set(it.id, cur);
  });
  return [...byItem.values()];
}

// { flowers: [{ share (0..1), freeKg }], greensFreeKg } - what the engine needs.
//  - a palette colour with no matching colour item gets no row (the auto split gives it none either), so that share is never limited;
//  - an item whose stock is unknown (freeOf null) is left out: no limit, never a guess;
//  - an item counted in pieces counts only once its "Kg per piece" is filled (kgPerPieceOf) - until then: flowers, that colour is not
//    matched (no limit); greens, null (no limit) - a part of the greens stock that cannot be put in kg would make any total wrong;
//  - usedKgOf(itemId): kg of that item already drawn by something else (the deal's earlier functions on the same date) - taken off
//    AFTER the item's stock is put in kg, so a piece item never has kg subtracted from its piece count.
// freeOf(itemId) -> free quantity of that item on the function's date, in the item's own unit, or null when it cannot be known.
export function artStockFor(fn, inventory, freeOf, { usedKgOf } = {}) {
  const items = Array.isArray(inventory) ? inventory : [];
  const free = typeof freeOf === "function" ? freeOf : () => null;
  const used = (id) => {
    const u = typeof usedKgOf === "function" ? Number(usedKgOf(id)) : 0;
    return Number.isFinite(u) && u > 0 ? u : 0;
  };
  const byId = new Map(items.map((it) => [it?.id, it]));
  const flowers = [];
  artColourSharesOf(fn, items).forEach((c) => {
    const kg = freeKgOf(byId.get(c.id), free(c.id));
    if (kg === null) return; // unknown stock: no limit
    flowers.push({ id: c.id, share: c.share, freeKg: Math.max(0, kg - used(c.id)) }); // id: which item (StudioApp's same-day draw)
  });
  const greenItems = items.filter((it) => subOf(it) === "artificial green bunch");
  let greensFreeKg = null;
  if (greenItems.length) {
    let sum = 0, ok = true;
    greenItems.forEach((it) => {
      const kg = freeKgOf(it, free(it.id));
      if (kg === null) { ok = false; return; } // unknown stock, or pieces with no "Kg per piece": cannot compare with kg
      sum += kg;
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

// Build's Flower Palette picker (owner ask 2026-12-11): is this colour's artificial stock short for this function? A short colour is
// struck through in red but can still be picked - the price then follows the stock (real for what stock cannot cover).
//   needKg   - the function's artificial flower kg before any stock limit (floralCost.js artNeedKg.flowers)
//   palette  - the function's palette now, [{ name, pct }] (parseFlowerPalette)
//   freeOf / usedKgOf - as artStockFor
// The colour's share: its share of the palette now when it is picked, else the share it would get if picked (the picker splits
// evenly) - the same colour item matching and split the billing uses (sharesOfColours). With nothing to compare yet (needKg 0), a
// colour is short only when its item has no free stock at all. Returns { known, short, freeKg, needKg, itemId }; known false (never
// short) when no colour item matches, its stock is unknown, or it is counted in pieces with no "Kg per piece".
export function paletteColourStock({ name, palette, needKg, inventory, freeOf, usedKgOf }) {
  const none = { known: false, short: false, freeKg: null, needKg: 0, itemId: null };
  const items = Array.isArray(inventory) ? inventory : [];
  const cur = Array.isArray(palette) ? palette.filter((c) => c && c.name) : [];
  const picked = cur.some((c) => c.name === name);
  const colours = picked ? cur : [...cur, { name }].map((c, _i, arr) => ({ name: c.name, pct: 100 / arr.length }));
  const item = bestColourItem(name, items.filter((it) => subOf(it) === "artificial flower bunch" && countsInKg(it)));
  if (!item) return none;
  const share = sharesOfColours(colours, items).find((c) => c.id === item.id)?.share || 0;
  const free = typeof freeOf === "function" ? freeOf(item.id) : null;
  const kg = freeKgOf(item, free);
  if (kg === null) return { ...none, itemId: item.id };
  const usedRaw = typeof usedKgOf === "function" ? Number(usedKgOf(item.id)) : 0;
  const freeKg = Math.max(0, kg - (Number.isFinite(usedRaw) && usedRaw > 0 ? usedRaw : 0));
  const total = Math.max(0, Number(needKg) || 0);
  const need = total * share;
  // the billing's own threshold (artShortFractions): a shortfall under 0.05% of the function's artificial kg is not billed, so not struck
  const short = total > 0 ? need - freeKg > 0.0005 * total : freeKg <= 0;
  return { known: true, short, freeKg, needKg: need, itemId: item.id };
}
