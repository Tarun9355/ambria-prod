import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { wholeRateLine } from "./wholeRate.js";

// Owner report 2026-12-06: White Wisteria ₹6 × 2.5 scaling × 0.75 Filler date = ₹11.25/pc - each "+" added ₹11 or ₹12.
describe("a Build element's rate in whole rupees, line = rate × qty", () => {
  it("₹11.25 → ₹11, and every + adds the same ₹11", () => {
    const lines = [10, 11, 12, 13, 14].map((q) => wholeRateLine({ rc: null, unitPrice: 11.25, lineCost: 11.25 * q }, q));
    expect(lines.map((r) => r.unitPrice)).toEqual([11, 11, 11, 11, 11]);
    expect(lines.map((r) => r.lineCost)).toEqual([110, 121, 132, 143, 154]);
  });
  it("Wisteria ₹18.75 × 5 → ₹19 × 5 = ₹95", () => {
    expect(wholeRateLine({ unitPrice: 18.75, lineCost: 93.75 }, 5)).toMatchObject({ unitPrice: 19, lineCost: 95 });
  });
  it("a blended line (part owned, part short) rounds its average rate", () => {
    expect(wholeRateLine({ unitPrice: 0, lineCost: 3 * 15 + 2 * 25 }, 5)).toMatchObject({ unitPrice: 19, lineCost: 95 });
  });
  it("leaves alone: an already whole rate, a truss-sqft row, zero qty, a free row", () => {
    const whole = { unitPrice: 168, lineCost: 336 };
    expect(wholeRateLine(whole, 2)).toBe(whole);
    const truss = { rc: { unit: "truss_sqft" }, unitPrice: 12.5, lineCost: 12.5 * 37 };
    expect(wholeRateLine(truss, 1)).toBe(truss);
    const none = { unitPrice: 11.25, lineCost: 0 };
    expect(wholeRateLine(none, 0)).toBe(none);
    expect(wholeRateLine(none, 3)).toBe(none);
    expect(wholeRateLine(null, 3)).toBe(null);
  });
  it("keeps the other fields (warning, shortCost, rc ...)", () => {
    expect(wholeRateLine({ rc: null, unitPrice: 11.25, lineCost: 45, warning: "Short 2", shortCost: 10, fullUnitPrice: 15 }, 4))
      .toEqual({ rc: null, unitPrice: 11, lineCost: 44, warning: "Short 2", shortCost: 10, fullUnitPrice: 15 });
  });
  it("StudioApp: both pricing entry points (live Build and per-function / Deal Check) go through it", () => {
    const src = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(src).toMatch(/const getElPrice = useCallback\([^\n]*wholeRateLine\(getElPriceMult\(/);
    expect(src).toMatch(/const getElPriceForFn = useCallback\([^\n]*\n\s*wholeRateLine\(getElPriceForFnMult\(/);
  });
});
