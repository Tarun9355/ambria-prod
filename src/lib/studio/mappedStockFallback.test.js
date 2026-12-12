import { describe, it, expect } from "vitest";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower } from "../ims/flowerHelpers";
import { fnFromDetail } from "../ims/liveFloralPlan";
import { readFileSync } from "node:fs";

// A mapping flower: its artificial form is one inventory item (inv_m, ₹30 a piece), its real form is bought at ₹100 a unit.
// Owner ask 2026-12-10: 50 artificial pieces wanted, 30 free in stock -> 30 stay artificial (artificial rate), the other 20 are
// bought as the SAME flower in real form (real rate).
const mapped = { id: "mf", name: "Mapped Flower", currentPrice: 100, unit: "pc", flowerType: "mapping", artificialMapItemId: "inv_m", artificialMapName: "Silk Piece", artificialMapCost: 30 };
const pat = { id: "p_m", sub: "Mapped", sizes: { medium: { flowers: [{ flowerId: "mf", qty: 1 }], extraCost: 0 } } };
const opts = (extra) => ({ flowerPatterns: [pat], mandiCatalogue: [mapped], mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], ...extra });
const fn = (els) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "", zoneElements: { stage: els }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] } });
const el = (qty, realPct = 0) => ({ name: "Mapped", patternId: "p_m", qty, realPct });
const run = (els, extra) => { const f = fn(els); return computeFnFloralCost(f, [f], opts(extra)); };

describe("mapping flower: artificial pieces beyond free stock become real flowers", () => {
  it("50 wanted, 30 free: 30 artificial at the artificial rate, 20 real at the real rate", () => {
    const r = run([el(50)], { mappedFreeOf: () => 30 });
    expect(r.totalArtificial).toBeCloseTo(30 * 30, 5);
    expect(r.totalReal).toBeCloseTo(20 * 100, 5);
    expect(r.mappedAgg.get("inv_m").qty).toBeCloseTo(30, 5); // the item's stock draw is only what stock covers
    const eb = r.elementBreakdown[0];
    expect(eb.realLines[0].fromArtStock).toBeCloseTo(20, 5);
    expect(eb.artLines[0].shortToReal).toBeCloseTo(20, 5);
    expect(r.flowerAgg.get("mf").totalQty).toBeCloseTo(20, 5); // the real 20 go on the mandi list
  });

  it("enough stock, unknown stock or no stock info changes nothing", () => {
    const base = run([el(50)]);
    for (const free of [() => 50, () => 999, () => Infinity, () => NaN, () => null]) {
      const r = run([el(50)], { mappedFreeOf: free });
      expect(r.totalArtificial).toBeCloseTo(base.totalArtificial, 5);
      expect(r.totalReal).toBeCloseTo(base.totalReal, 5);
    }
    expect(base.totalArtificial).toBeCloseTo(50 * 30, 5);
    expect(base.totalReal).toBe(0);
  });

  it("no stock at all: the whole artificial share is bought real", () => {
    const r = run([el(50)], { mappedFreeOf: () => 0 });
    expect(r.totalArtificial).toBe(0);
    expect(r.totalReal).toBeCloseTo(50 * 100, 5);
    expect(r.mappedAgg.get("inv_m")).toBeUndefined();
  });

  it("stock is shared down the elements in order: the first takes it, the next falls back to real", () => {
    const r = run([el(20), el(20)], { mappedFreeOf: () => 30 });
    expect(r.totalArtificial).toBeCloseTo(30 * 30, 5); // 20 + 10
    expect(r.totalReal).toBeCloseTo(10 * 100, 5);
    expect(r.elementBreakdown[0].realCost).toBe(0);
    expect(r.elementBreakdown[1].realCost).toBeCloseTo(10 * 100, 5);
  });

  it("a blended element: only its artificial share draws stock; its real share is bought real as before", () => {
    // 100 units at 30% real -> 30 real (bought), 70 artificial pieces; 50 in stock -> 50 artificial + 20 more real
    const r = run([el(100, 30)], { mappedFreeOf: () => 50 });
    expect(r.totalArtificial).toBeCloseTo(50 * 30, 5);
    expect(r.totalReal).toBeCloseTo((30 + 20) * 100, 5);
  });

  it("pieces per unit: stock is in pieces, the real fallback in whole units", () => {
    const m3 = { ...mapped, artificialMapPcsPerUnit: 3 };
    const f = fn([el(10)]); // 10 units x 3 pcs = 30 pieces wanted, 12 free -> 4 units artificial, 6 real
    const r = computeFnFloralCost(f, [f], { ...opts({ mappedFreeOf: () => 12 }), mandiCatalogue: [m3] });
    expect(r.mappedAgg.get("inv_m").qty).toBeCloseTo(12, 5);
    expect(r.totalReal).toBeCloseTo(6 * 100, 5);
  });

  it("a Mapping flower switched to 100% inventory also falls back to real for what stock cannot cover", () => {
    const full = { ...mapped, artificialMapFull: true };
    const f = fn([el(50, 100)]);
    const r = computeFnFloralCost(f, [f], { ...opts({ mappedFreeOf: () => 30 }), mandiCatalogue: [full] });
    expect(r.totalArtificial).toBeCloseTo(30 * 30, 5);
    expect(r.totalReal).toBeCloseTo(20 * 100, 5);
  });
});

describe("wiring", () => {
  it("IMS keeps the free pieces Deal Check saved on each function (no longer limits Planning)", () => {
    expect(fnFromDetail({ date: "2026-12-20", mappedFree: { inv_m: 30 } }, 0).mappedFree).toEqual({ inv_m: 30 });
    expect(fnFromDetail({ date: "2026-12-20" }, 0).mappedFree).toBeNull();
    const plan = readFileSync(new URL("../ims/liveFloralPlan.js", import.meta.url), "utf8");
    // owner call 2026-12-12: Planning shows florals fully artificial - the saved free pieces are kept but not used there
    expect(plan).not.toContain("mappedFreeOf: fn.mappedFree");
  });
  it("Studio feeds the engine from the item's free stock on the function's date, saves it with the plan (Deal Check's Florals tab no longer does - fully artificial there)", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const tab = readFileSync(new URL("../../pages/studio/dealcheck/tabs/DCFloralsTab.jsx", import.meta.url), "utf8");
    expect(app).toContain("...floralStockOptsFor(fn),");
    expect(app).toContain("return { mappedFreeOf: (id) => left(mappedFreeForFn(id, fn), earlier.mapped.get(id)), artStock };");
    expect(app).toContain("if (Object.keys(mf).length) out.mappedFree = mf;");
    expect(app).toContain("fabricOverflow, mappedFreeForFn, floralStockOptsFor, paletteCatalogueLoaded");
    expect(tab).not.toContain("floralStockOptsFor"); // owner call 2026-12-12: Deal Check shows florals fully artificial, no stock limit
    expect(tab).toContain("{rl.fromArtStock > 0 && <tr>"); // the real table explains a quantity that the real % alone does not
  });
});
