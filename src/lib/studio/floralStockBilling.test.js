// Artificial flowers short in stock -> that part billed at the REAL rate (owner ask 2026-12-11).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { stockShareAt, stockBilledRealPct, locateEl, sameStockShares } from "./floralStockBilling";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower, kitFloralCompDelta } from "../ims/flowerHelpers";

describe("helpers", () => {
  it("stockBilledRealPct: slider % plus the short share of the artificial part", () => {
    expect(stockBilledRealPct(30, 0)).toBe(30);
    expect(stockBilledRealPct(30, 0.5)).toBe(65);
    expect(stockBilledRealPct(0, 1)).toBe(100);
    expect(stockBilledRealPct(100, 0.7)).toBe(100);
    expect(stockBilledRealPct(30, -1)).toBe(30);
    expect(stockBilledRealPct(30, 5)).toBe(100);
    expect(stockBilledRealPct(undefined, "x")).toBe(0);
  });
  it("stockShareAt: by function, zone and index; part for a kit's recipe / component", () => {
    const by = { 1: { "stage|2": { self: 0.4, parts: { "p:pat": 0.25 } } } };
    expect(stockShareAt(by, 1, "stage", 2)).toBe(0.4);
    expect(stockShareAt(by, 1, "stage", 2, "p:pat")).toBe(0.25);
    expect(stockShareAt(by, 1, "stage", 2, "p:other")).toBe(0);
    expect(stockShareAt(by, 0, "stage", 2)).toBe(0);
    expect(stockShareAt(by, 1, "stage", null)).toBe(0);
    expect(stockShareAt({}, 1, "stage", 2)).toBe(0);
    expect(stockShareAt(null, 1, "stage", 2)).toBe(0);
    expect(stockShareAt({ 0: { "a|0": { self: 3 } } }, 0, "a", 0)).toBe(1);
  });
  it("locateEl finds the element object itself, not a look-alike", () => {
    const a = { name: "X" }, b = { name: "X" };
    expect(locateEl({ stage: [b, a] }, a)).toEqual({ zoneKey: "stage", elIdx: 1 });
    expect(locateEl({ stage: [b] }, a)).toBeNull();
    expect(locateEl(null, a)).toBeNull();
    expect(sameStockShares({ 0: { "a|0": { self: 0.5, parts: {} } } }, { 0: { "a|0": { self: 0.5, parts: {} } } })).toBe(true);
    expect(sameStockShares({}, { 0: {} })).toBe(false);
  });
});

// Rose (2 artificial bunches per kg, flower) + Fern (1 per kg, green): recipe 1 kg each per piece.
const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", currentPrice: 200, artificialBunchesPerUnit: 2 };
const fern = { id: "fern", name: "Fern", unit: "kg", flowerType: "green", currentPrice: 80, artificialBunchesPerUnit: 1 };
const pat = { id: "p", sub: "S", sizes: { medium: { flowers: [{ flowerId: "rose", qty: 1 }, { flowerId: "fern", qty: 1 }], extraCost: 0 } } };
const rc = { name: "X", cat: "Florals", sub: "S" };
const rr = () => ({ realRate: 1000, artRate: 400 });
const opts = (extra) => ({ flowerPatterns: [pat], mandiCatalogue: [rose, fern], mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [rc], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], artFlowerRatePerKg: 50, artFlowerBunchesPerKg: 16, artGreenRatePerKg: 40, artGreenBunchesPerKg: 23, resolveRcRate: rr, ...extra });
const fnOf = (els) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "Maroon", zoneElements: { stage: els }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] } });
const roseV = 2 * 50 / 16, fernV = 1 * 40 / 23; // artificial value per kg replaced

describe("engine: per-element stock-short share", () => {
  it("enough / unknown stock: no share, income as before", () => {
    const f = fnOf([{ name: "X", patternId: "p", qty: 80, realPct: 0 }]);
    for (const st of [undefined, { flowers: [{ share: 1, freeKg: 999 }], greensFreeKg: 999 }]) {
      const r = computeFnFloralCost(f, [f], opts({ artStock: st, billStockShortAsReal: true }));
      expect(r.stockShareByEl).toEqual({});
    }
  });
  it("40% of the flower kg short, greens fine: share weighted by artificial value", () => {
    const f = fnOf([{ name: "X", patternId: "p", qty: 80, realPct: 0 }]);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 6 }], greensFreeKg: null } }));
    const want = (32 * roseV) / (80 * roseV + 80 * fernV);
    expect(r.stockShareByEl["stage|0"].self).toBeCloseTo(want, 6);
    expect(r.elementBreakdown[0].stockRealShare).toBeCloseTo(want, 6);
  });
  it("nothing in stock: the whole artificial part is short", () => {
    const f = fnOf([{ name: "X", patternId: "p", qty: 10, realPct: 30 }]);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.stockShareByEl["stage|0"].self).toBeCloseTo(1, 6);
  });
  it("keys by the element's own place in the zone (a FOC element before it keeps its index)", () => {
    const f = fnOf([{ name: "X", patternId: "p", qty: 5, foc: true }, { name: "X", patternId: "p", qty: 10, realPct: 0 }]);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(Object.keys(r.stockShareByEl)).toEqual(["stage|1"]);
  });
  it("income: short share billed real only with billStockShortAsReal (an unbooked deal)", () => {
    const f = fnOf([{ name: "X", qty: 10, realPct: 30 }]); // Rate Card element, recipe matched by sub
    const st = { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 };
    const off = computeFnFloralCost(f, [f], opts({ artStock: st }));
    expect(off.income.real).toBeCloseTo(10 * 0.3 * 1000, 6);
    expect(off.income.art).toBeCloseTo(10 * 0.7 * 400, 6);
    const on = computeFnFloralCost(f, [f], opts({ artStock: st, billStockShortAsReal: true }));
    expect(on.stockShareByEl["stage|0"].self).toBeCloseTo(1, 6);
    expect(on.income.real).toBeCloseTo(10 * 1000, 6);
    expect(on.income.art).toBeCloseTo(0, 6);
    const none = computeFnFloralCost(f, [f], opts({ billStockShortAsReal: true }));
    expect(none.income.real).toBeCloseTo(off.income.real, 6);
  });
  it("kit: its attached recipe's share is under parts p:<patternId>, not the kit itself", () => {
    const kit = { id: "k", name: "Console", cat: "Furniture", subItems: [{ patternId: "p", qty: 1 }] };
    const f = fnOf([{ name: "Console", invId: "k", qty: 4 }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [kit], artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.stockShareByEl["stage|0"].self).toBe(0);
    expect(r.stockShareByEl["stage|0"].parts["p:p"]).toBeGreaterThan(0.99);
  });
});

describe("a recipe element with no size saved is B (as Build shows and prices it)", () => {
  it("engine uses the big recipe, not medium (Guldavari Hanging SQFT 3ft: 0.533 kg/sqft, not 0.367)", () => {
    const gh = { id: "gh", name: "guldavari hanging", unit: "kg", currentPrice: 250, flowerType: "mapping", artificialMapItemId: "M", artificialMapCost: 150, artificialMapPcsPerUnit: 3 };
    const p2 = { id: "p2", sub: "Flower Pattern", sizes: { big: { flowers: [{ flowerId: "gh", qty: 0.5333333333333333 }] }, medium: { flowers: [{ flowerId: "gh", qty: 0.3666666666666667 }] }, small: { flowers: [{ flowerId: "gh", qty: 0.2333333333333333 }] } } };
    const f = fnOf([{ name: "Guldavari Hanging SQFT 3ft", patternId: "p2", qty: 1300, realPct: 30 }]); // no size
    const r = computeFnFloralCost(f, [f], opts({ flowerPatterns: [p2], mandiCatalogue: [gh], rcItems: [], mappedFreeOf: () => 1000 }));
    const need = 1300 * 0.5333333333333333 * 0.7 * 3; // ~1456 pieces
    expect(r.elementBreakdown[0].recipeSize).toBe("big");
    expect(r.stockShareByEl["stage|0"].self).toBeCloseTo((need - 1000) / need, 4); // ~31%, not ~0.1%
    const m = fnOf([{ name: "G", patternId: "p2", qty: 1300, realPct: 30, size: "M" }]);
    expect(computeFnFloralCost(m, [m], opts({ flowerPatterns: [p2], mandiCatalogue: [gh], rcItems: [] })).elementBreakdown[0].recipeSize).toBe("medium");
  });
});

describe("kit floral component top-up", () => {
  it("stockShareOf bills the component's short share at the real rate; without it, unchanged", () => {
    const comp = { id: "c", name: "Rose Ball", cat: "Florals", subCat: "S" };
    const base = { comps: [{ itemId: "c", qty: 2, realPct: 0 }], inventory: [comp], flowerPatterns: [pat], mandiCatalogue: [rose, fern], floralSettings: {}, rcFloralModeByKey: {}, floralRatio: 70, elSize: "M" };
    const plain = kitFloralCompDelta(base);
    const same = kitFloralCompDelta({ ...base, stockShareOf: () => 0 });
    const full = kitFloralCompDelta({ ...base, stockShareOf: (id) => (id === "c" ? 1 : 0) });
    expect(same).toBe(plain);
    expect(plain).toBeGreaterThan(0);
    expect(full).toBeGreaterThan(plain); // real rate above the artificial one
  });
});

describe("Studio wiring", () => {
  it("Build's floral card says when the artificial part is short in stock", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toContain("const si=stockShareInfo?stockShareInfo(el,k,idx):null;");
    expect(build).toContain("⚠ Artificial stock is short, so real flowers will be used for {pct}% of the artificial part");
  });
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("every floral price path bills the stock-short share", () => {
    expect(app).toContain("const billedPct = stockBilledRealPct(realPct, stockShare);");
    expect(app.match(/stockBilledRealPct\(/g).length).toBeGreaterThanOrEqual(5);
    expect(app).toContain("stockShareOf: (id) => stockShareFor(el, opts?.fnIdx, opts?.zoneKey, opts?.elIdx, `i:${id}`)");
    expect(app).toContain("`p:${pattern.id}`");
  });
  it("booked deals follow stock too (owner call 2026-12-11): no booked-deal gate anywhere", () => {
    expect(app).not.toMatch(/activeDealBooked|floralStockBooked/);
    expect(app).toContain("if (stockBillingOffRef.current) return 0;");
    expect(app).toContain("return { share, billed: share > 0 };");
    expect(app).toContain("if (!Object.keys(floralStockShare).length) return null;");
  });
  it("Deal Check shows prices, totals and the income split as before (owner ask 2026-12-11)", () => {
    expect(app).not.toContain("billStockShortAsReal:");
    expect(app).toContain("const cache = stockBillingOffRef.current ? fnCostPlainCache : fnCostCache;");
    expect(app).toContain("<DealCheckOverlay ctx={dcPlainPricing ? { ...ctx, ...dcPlainPricing } : ctx} />");
    expect(app).toContain("<DealCheckOverlay ctx={{ ...ctx, ...(dcPlainPricing || {}), dcHeadless: true }} />");
    for (const k of ["getElPrice: plain(getElPrice)", "getElPriceForFn: plain(getElPriceForFn)", "calcElsCost: plain(calcElsCost)", "calcElsCostForFn: plain(calcElsCostForFn)", "calcFunctionBreakdown: plain(calcFunctionBreakdown)", "eventGrandTotal: plain(grandTotalWith)(calcFunctionCostPlain)"]) expect(app).toContain(k);
  });
});
