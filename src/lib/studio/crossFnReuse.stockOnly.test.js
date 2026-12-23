import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { crossFnReuseQty, reuseIsStockOnly, REUSE_STOCK_ONLY, REUSE_SAME_DAY, sameDateReuseSource } from "./crossFnReuse";

// Retest RC-11 / RC-23 (2026-12-17): on a Filler date, pieces the same-day function already put up at the venue read "short" in
// the next function, because the Filler rule (no reuse discount) switched the whole reuse pool off - stock credit included.
const fn = (fnIdx, fnDate, qty, extra = {}) => ({
  fnIdx, fnDate, fnVenue: "Aura", fnShift: extra.shift || "",
  enabledEls: { stage: true }, zoneElements: { stage: [{ invId: "PEARL", qty }] }, zoneConfig: {},
});

describe("crossFnReuseQty", () => {
  const mehendi = fn(0, "2026-10-17", 16), cocktail = fn(1, "2026-10-17", 16);
  it("gives the sibling function's pieces, as before", () => {
    const q = crossFnReuseQty(cocktail, [mehendi, cocktail], []);
    expect(q.PEARL).toBe(16);
    expect(reuseIsStockOnly(q)).toBe(false);
  });
  it("on a Filler date still gives the pieces, marked stock-only (no discount)", () => {
    const q = crossFnReuseQty(cocktail, [mehendi, cocktail], [], { stockOnly: true });
    expect(q.PEARL).toBe(16);
    expect(reuseIsStockOnly(q)).toBe(true);
    // the mark survives the Map copies every price call makes, and is never an item a row can draw from
    const pool = new Map(Object.entries(q));
    expect(reuseIsStockOnly(pool)).toBe(true);
    expect(pool.get("PEARL")).toBe(16);
    expect(REUSE_STOCK_ONLY.startsWith("\u0000")).toBe(true);
  });
  it("is null with no sibling at the venue", () => {
    expect(crossFnReuseQty(cocktail, [cocktail], [], { stockOnly: true })).toBe(null);
    expect(reuseIsStockOnly(null)).toBe(false);
  });
});

describe("StudioApp keeps the Filler rule on the discount only", () => {
  const src = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("builds every pricing pool on a Filler date too, stock-only", () => {
    expect(src).toMatch(/return crossFnReuseQty\(fnData, all, imsInventory, \{ stockOnly: isFillerDateFor\(fnData\.fnDate\) \}\)/);
    expect((src.match(/const pricingPoolQty = crossFnReuseQty\(fnData, collectAllFunctionData\(\), imsInventory, \{ stockOnly: isFillerDateFor\(fnData\.fnDate\) \}\)/g) || []).length).toBe(3);
    expect(src).not.toMatch(/isFillerDateFor\(fnData\.fnDate\)\) return null/);
  });
  it("clears short with every reused piece but bills them undiscounted on a stock-only pool", () => {
    expect(src).toMatch(/const crossFnPriceTake = reuseIsStockOnly\(opts\?\.crossFnReusePool\) \? 0 : crossFnTake;/);
    expect(src).toMatch(/const crossFnBonus = Math\.max\(0, Math\.min\(shortQty, crossFnStockTake\)\);/);
    expect(src).toMatch(/const k = REUSE_SAME_DAY \+ el\.invId;/);
    expect((src.match(/opts\?\.venueName, crossFnPriceTake, el\.repeatOverride/g) || []).length).toBe(2);
    expect(src).not.toMatch(/opts\?\.venueName, crossFnTake, el\.repeatOverride/);
  });
});

// Owner report 2026-12-17 (Pawan chawala): Mehendi 17 Dec 8 + Wedding 18 Dec 10 New carving console at Bel la monde read 2 short,
// while PANKAJ MALHAN holds all 12 consoles on the 18th. The 8 from the day before were counted as stock standing at the venue.
describe("only a same-date sibling's pieces count as stock", () => {
  const kit = (fnIdx, fnDate, qty, shift = "Morning") => ({ fnIdx, fnDate, fnVenue: "Bel la monde", fnShift: shift,
    enabledEls: { entry: true }, zoneElements: { entry: [{ invId: "CONSOLE", qty }] }, zoneConfig: {} });
  it("a day-before function gives a discount pool but no stock share", () => {
    const mehendi = kit(0, "2026-12-17", 8), wedding = kit(1, "2026-12-18", 10);
    const q = crossFnReuseQty(wedding, [mehendi, wedding], []);
    expect(q.CONSOLE).toBe(8);
    expect(q[REUSE_SAME_DAY + "CONSOLE"]).toBeUndefined();
    expect(sameDateReuseSource(wedding, [mehendi, wedding])).toBe(null);
  });
  it("a same-date function gives both", () => {
    const wedding = kit(1, "2026-12-18", 10), reception = kit(2, "2026-12-18", 6, "Dinner");
    const q = crossFnReuseQty(reception, [wedding, reception], []);
    expect(q.CONSOLE).toBe(10);
    expect(q[REUSE_SAME_DAY + "CONSOLE"]).toBe(10);
  });
  it("with both, the stock share is the same-date part only", () => {
    const mehendi = kit(0, "2026-12-17", 8), wedding = kit(1, "2026-12-18", 10), reception = kit(2, "2026-12-18", 6, "Dinner");
    const q = crossFnReuseQty(reception, [mehendi, wedding, reception], []);
    expect(q.CONSOLE).toBe(18);
    expect(q[REUSE_SAME_DAY + "CONSOLE"]).toBe(10);
  });
  it("a different venue the same date is never a sibling", () => {
    const a = kit(0, "2026-12-18", 10), b = { ...kit(1, "2026-12-18", 4), fnVenue: "Emerald Green" };
    expect(sameDateReuseSource(b, [a, b])).toBe(null);
  });
});

describe("the Sold gate counts the same way", () => {
  const src = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("builds its pool with the same-date share and credits kit parts from same-date siblings only", () => {
    expect(src).toMatch(/const reuseQty = crossFnReuseQty\(fnData, allFns, imsInventory\);/);
    expect(src).toMatch(/const partReusePool = sameDateFn \? fnUnitQty\(sameDateFn, imsInventory\) : null;/);
  });
});
