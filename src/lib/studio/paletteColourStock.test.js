// Build's Flower Palette picker: a colour whose artificial stock is short is struck through in red, still pickable (owner ask 2026-12-11).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { paletteColourStock } from "./artStockFallback";

const inv = [
  { id: "OR", name: "Orange", subCat: "Artificial Flower Bunch", unit: "kg" },
  { id: "MA", name: "Maroon", subCat: "Artificial Flower Bunch", unit: "kg" },
  { id: "WH", name: "White", subCat: "Artificial Flower Bunch", unit: "pc", kgPerPiece: 0.5 },
  { id: "PA", name: "Pastel", subCat: "Artificial Flower Bunch", unit: "pc" }, // no kg per piece: unknown
];
const free = { OR: 3, MA: 20, WH: 4, PA: 100 };
const run = (name, palette, needKg, extra = {}) => paletteColourStock({ name, palette, needKg, inventory: inv, freeOf: (id) => free[id] ?? null, ...extra });

describe("paletteColourStock", () => {
  it("picked alone: needs the whole artificial kg", () => {
    expect(run("Orange", [{ name: "Orange", pct: 100 }], 10)).toMatchObject({ known: true, short: true, freeKg: 3, needKg: 10, itemId: "OR" });
    expect(run("Maroon", [{ name: "Maroon", pct: 100 }], 10)).toMatchObject({ short: false, needKg: 10 });
  });
  it("picked with a ratio: its share of the kg", () => {
    const pal = [{ name: "Orange", pct: 25 }, { name: "Maroon", pct: 75 }];
    expect(run("Orange", pal, 10)).toMatchObject({ short: false, needKg: 2.5 });
    expect(run("Maroon", pal, 10)).toMatchObject({ short: false, needKg: 7.5 });
    expect(run("Orange", pal, 16)).toMatchObject({ short: true, needKg: 4 });
  });
  it("not picked: the share it would get if added (even split)", () => {
    expect(run("Orange", [{ name: "Maroon", pct: 100 }], 10)).toMatchObject({ short: true, needKg: 5 });
    expect(run("Orange", [{ name: "Maroon", pct: 100 }], 6)).toMatchObject({ short: false, needKg: 3 });
    expect(run("Orange", [], 10)).toMatchObject({ short: true, needKg: 10 });
  });
  it("a piece item counts in kg via Kg per piece; with none it is unknown, never struck", () => {
    expect(run("White", [{ name: "White", pct: 100 }], 3)).toMatchObject({ known: true, short: true, freeKg: 2 });
    expect(run("Pastel", [{ name: "Pastel", pct: 100 }], 999)).toMatchObject({ known: false, short: false });
  });
  it("unknown stock / no colour item: never struck", () => {
    expect(paletteColourStock({ name: "Orange", palette: [], needKg: 10, inventory: inv, freeOf: () => null })).toMatchObject({ known: false, short: false });
    expect(run("Yellow", [], 10)).toMatchObject({ known: false, short: false });
  });
  it("nothing to compare yet (no artificial kg): struck only when no stock is free at all", () => {
    expect(run("Orange", [], 0).short).toBe(false);
    expect(paletteColourStock({ name: "Orange", palette: [], needKg: 0, inventory: inv, freeOf: () => 0 }).short).toBe(true);
  });
  it("this deal's earlier same-day draw comes off the free kg", () => {
    expect(run("Maroon", [{ name: "Maroon", pct: 100 }], 10, { usedKgOf: (id) => (id === "MA" ? 15 : 0) })).toMatchObject({ short: true, freeKg: 5 });
  });
  it("Build: the picker strikes a short colour in red and keeps it clickable", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toContain("const st = paletteColourStockFor ? paletteColourStockFor(name, curColors) : null;");
    expect(build).toContain('textDecoration:"line-through",textDecorationColor:red');
    expect(build).toContain("onClick={()=>toggleFlowerColour(name)} title={tip}");
  });
});
