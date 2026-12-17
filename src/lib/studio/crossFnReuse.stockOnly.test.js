import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { crossFnReuseQty, reuseIsStockOnly, REUSE_STOCK_ONLY } from "./crossFnReuse";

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
    expect(src).toMatch(/const crossFnBonus = Math\.max\(0, Math\.min\(shortQty, crossFnTake\)\);/);
    expect((src.match(/opts\?\.venueName, crossFnPriceTake, el\.repeatOverride/g) || []).length).toBe(2);
    expect(src).not.toMatch(/opts\?\.venueName, crossFnTake, el\.repeatOverride/);
  });
});
