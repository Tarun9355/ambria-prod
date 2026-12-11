// "Kg per piece" on an Artificial Flower / Green Bunch item counted in pieces (IMS Inventory -> edit item; flags.kgPerPiece).
// Blank = not known = no limit; filled = the item's free pieces count as pieces x kg. Nothing is ever guessed.
import { describe, it, expect } from "vitest";
import { artStockFor, artShortFractions, artColourSharesOf, kgPerPieceOf, freeKgOf, countsInKg, asksKgPerPiece } from "./artStockFallback";
import { rowToItem, itemToRow, diffInventory } from "../inventory/adapter";

const P = (pal) => ({ fnFlowerPalette: pal });
const green = (over = {}) => ({ id: "g_pc", name: "Artificial Green", subCat: "Artificial Green Bunch", qty: 1245, unit: "Piece", ...over });
const jipso = { id: "g_kg", name: "Artificial jipso banch", subCat: "Artificial Green Bunch", qty: 117, unit: "Kg" };
const maroon = { id: "c_m", name: "Maroon", subCat: "Artificial Flower Bunch", qty: 461, unit: "Kg" };
const pink = (over = {}) => ({ id: "c_p", name: "Pink", subCat: "Artificial Flower Bunch", qty: 50, unit: "Piece", ...over });

describe("kgPerPieceOf / freeKgOf / countsInKg", () => {
  it("only a positive finite number counts; everything else is 'not known'", () => {
    [undefined, null, "", "  ", 0, "0", -1, "-0.5", "abc", NaN, Infinity, {}, []].forEach((v) => expect(kgPerPieceOf({ kgPerPiece: v })).toBe(0));
    expect(kgPerPieceOf({ kgPerPiece: 0.25 })).toBe(0.25);
    expect(kgPerPieceOf({ kgPerPiece: "0.4" })).toBe(0.4);
    expect(kgPerPieceOf(null)).toBe(0);
  });
  it("a Kg item counts its own qty and ignores any Kg per piece left on it", () => {
    expect(freeKgOf({ unit: "Kg", kgPerPiece: 5 }, 10)).toBe(10);
    expect(freeKgOf({ unit: "kgs" }, 10)).toBe(10);
    expect(freeKgOf({ unit: "Kilogram" }, 10)).toBe(10);
  });
  it("a piece item: pieces x kg per piece, or null while not filled", () => {
    expect(freeKgOf(green({ kgPerPiece: 0.5 }), 100)).toBe(50);
    expect(freeKgOf(green(), 100)).toBeNull();
    expect(freeKgOf(green({ kgPerPiece: 0.5 }), null)).toBeNull();
    expect(freeKgOf(green({ kgPerPiece: 0.5 }), "")).toBeNull();
    expect(freeKgOf(green({ kgPerPiece: 0.5 }), "abc")).toBeNull();
    expect(freeKgOf(green({ kgPerPiece: 0.5 }), -3)).toBe(0);
    expect(freeKgOf(undefined, 5)).toBeNull();
  });
  it("countsInKg / asksKgPerPiece", () => {
    expect(countsInKg(green())).toBe(false);
    expect(countsInKg(green({ kgPerPiece: 1 }))).toBe(true);
    expect(countsInKg(jipso)).toBe(true);
    expect(asksKgPerPiece(green())).toBe(true);
    expect(asksKgPerPiece(pink())).toBe(true);
    expect(asksKgPerPiece(jipso)).toBe(false); // already kg
    expect(asksKgPerPiece({ subCat: "Chandeliers", unit: "Piece" })).toBe(false); // the rule never reads it
    expect(asksKgPerPiece({ subcategory: " artificial GREEN bunch ", unit: "Pieces" })).toBe(true);
  });
});

describe("greens follow stock once Kg per piece is filled", () => {
  it("live data shape: blank -> no limit, as before", () => {
    expect(artStockFor(P(""), [green(), jipso], () => 100).greensFreeKg).toBeNull();
  });
  it("filled -> pieces x kg plus the kg items", () => {
    const st = artStockFor(P(""), [green({ kgPerPiece: 0.2 }), jipso], (id) => ({ g_pc: 1000, g_kg: 17 })[id]);
    expect(st.greensFreeKg).toBeCloseTo(1000 * 0.2 + 17, 8);
  });
  it("the short share then follows", () => {
    const st = artStockFor(P(""), [green({ kgPerPiece: 0.1 })], () => 300); // 30 kg free
    expect(artShortFractions(st, 0, 40).greens).toBeCloseTo(10 / 40, 8);
    expect(artShortFractions(st, 0, 30).greens).toBe(0);
  });
  it("one green item still unknown keeps all greens unlimited (a part-total would be wrong)", () => {
    const g2 = green({ id: "g2", name: "Fern", kgPerPiece: 0.3 });
    expect(artStockFor(P(""), [green(), g2], () => 10).greensFreeKg).toBeNull();
    expect(artStockFor(P(""), [green({ kgPerPiece: 0.1 }), g2], (id) => (id === "g2" ? null : 10)).greensFreeKg).toBeNull();
  });
});

describe("flower colours counted in pieces", () => {
  it("not matched while blank (no limit), matched once filled", () => {
    expect(artColourSharesOf(P("Pink"), [pink()])).toEqual([]);
    expect(artColourSharesOf(P("Pink"), [pink({ kgPerPiece: 0.25 })])).toEqual([{ id: "c_p", share: 1 }]);
    expect(artStockFor(P("Pink"), [pink({ kgPerPiece: 0.25 })], () => 40).flowers).toMatchObject([{ share: 1, freeKg: 10 }]);
  });
  it("mixed kg + piece colours split by the palette", () => {
    const st = artStockFor(P("Maroon:50, Pink:50"), [maroon, pink({ kgPerPiece: 0.5 })], (id) => ({ c_m: 8, c_p: 4 })[id]);
    expect(st.flowers).toMatchObject([{ share: 0.5, freeKg: 8 }, { share: 0.5, freeKg: 2 }]);
  });
});

describe("usedKgOf: earlier same-day draws are taken off in kg, after the pieces are put in kg", () => {
  it("piece item: 100 pcs x 0.5 = 50 kg, 10 kg used -> 40 kg (not 100 - 10 pieces)", () => {
    const st = artStockFor(P("Pink"), [pink({ kgPerPiece: 0.5 })], () => 100, { usedKgOf: () => 10 });
    expect(st.flowers).toMatchObject([{ share: 1, freeKg: 40 }]);
  });
  it("kg item, floors at zero, ignores junk", () => {
    expect(artStockFor(P("Maroon"), [maroon], () => 20, { usedKgOf: () => 5 }).flowers[0].freeKg).toBe(15);
    expect(artStockFor(P("Maroon"), [maroon], () => 20, { usedKgOf: () => 50 }).flowers[0].freeKg).toBe(0);
    ["x", null, undefined, -5, NaN].forEach((u) => expect(artStockFor(P("Maroon"), [maroon], () => 20, { usedKgOf: () => u }).flowers[0].freeKg).toBe(20));
  });
  it("unknown stock stays unknown whatever was used", () => {
    expect(artStockFor(P("Maroon"), [maroon], () => null, { usedKgOf: () => 5 }).flowers).toEqual([]);
  });
});

describe("Inventory save / load keeps Kg per piece", () => {
  const row = { id: "g_pc", name: "Artificial Green", sub_cat: "Artificial Green Bunch", unit: "Piece", qty: 1245, flags: { tier: "x", kgPerPiece: 0.2 } };
  it("round-trips through flags", () => {
    const it = rowToItem(row);
    expect(it.kgPerPiece).toBe(0.2);
    expect(itemToRow(it).flags.kgPerPiece).toBe(0.2);
    expect(itemToRow(it).flags.tier).toBe("x");
  });
  it("clearing it drops it from flags and the change is saved", () => {
    const before = rowToItem(row);
    const after = { ...before, kgPerPiece: undefined };
    expect("kgPerPiece" in itemToRow(after).flags).toBe(false);
    expect(diffInventory([before], [after]).upserts).toHaveLength(1);
  });
  it("a row that never had it gets none", () => {
    expect("kgPerPiece" in itemToRow(rowToItem({ ...row, flags: {} })).flags).toBe(false);
  });
});
