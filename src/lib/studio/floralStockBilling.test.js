// Artificial flowers short in stock -> that part billed at the REAL rate (owner ask 2026-12-11).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { stockShareAt, stockLinesAt, stockBilledRealPct, stockBilledUnit, locateEl, sameStockShares } from "./floralStockBilling";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower, kitFloralCompDelta, floralPatternUnitRates } from "../ims/flowerHelpers";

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

// "calculation mistakes nahi honi chaiye" (owner, 2026-12-11): a mixed recipe moves ONLY its short lines to the real rate, each at
// its own real and artificial money - not one blended share of the whole recipe.
describe("exact per-line billing", () => {
  // default markups: recipe 3, artificial 3. Rose: real 200/kg, art 2 bunches x 50/16. Fern: real 80/kg, art 1 bunch x 40/23.
  const roseReal = 3 * 200, roseArt = 3 * 2 * 50 / 16, fernReal = 3 * 80, fernArt = 3 * 40 / 23;
  const st0 = { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 999 }; // no artificial flower kg, greens plenty

  it("engine: only the Rose line is short - selfLines names it, with the recipe and size", () => {
    const f = fnOf([{ name: "X", patternId: "p", qty: 10, realPct: 0 }]);
    const r = computeFnFloralCost(f, [f], opts({ artStock: st0 }));
    expect(r.stockShareByEl["stage|0"].selfLines).toEqual({ pid: "p", size: "medium", by: { "0:rose": 1 } });
    expect(stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0)).toEqual({ pid: "p", size: "medium", by: { "0:rose": 1 } });
    expect(stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0, "p:x")).toBeNull();
  });
  it("price: Rose billed fully real, Fern stays artificial - to the rupee", () => {
    const lines = { pid: "p", size: "medium", by: { "0:rose": 1 } };
    const rates = floralPatternUnitRates(pat, "medium", [rose, fern], {}, [], {}, undefined, lines);
    expect(rates.realRate).toBe(Math.round(roseReal + fernReal));            // 840
    expect(rates.artRate).toBe(Math.round(roseArt + fernArt));               // 24
    expect(rates.stockDelta).toBeCloseTo(roseReal - roseArt, 9);             // 581.25
    // 0% real: Rose real + Fern artificial
    expect(stockBilledUnit(0, rates, 0.78)).toBe(Math.round(roseReal + fernArt)); // 605 (one blended 78% share gave 662)
    // 30% real: 30% of the whole real rate + 70% of (Rose real + Fern artificial)
    expect(stockBilledUnit(30, rates, 0.78)).toBe(Math.round(0.3 * (roseReal + fernReal) + 0.7 * (roseReal + fernArt)));
    expect(stockBilledUnit(100, rates, 0.78)).toBe(rates.realRate);
  });
  it("part short: half the Rose line -> half its difference", () => {
    const rates = floralPatternUnitRates(pat, "medium", [rose, fern], {}, [], {}, undefined, { pid: "p", size: "medium", by: { "0:rose": 0.5 } });
    expect(stockBilledUnit(0, rates, 0)).toBe(Math.round(0.5 * roseReal + 0.5 * roseArt + fernArt));
  });
  it("nothing short / no lines: the price is exactly as before", () => {
    for (const lines of [undefined, null, { pid: "p", size: "medium", by: {} }]) {
      const rates = floralPatternUnitRates(pat, "medium", [rose, fern], {}, [], {}, undefined, lines);
      for (const r of [0, 30, 70, 100]) expect(stockBilledUnit(r, rates, 0)).toBe(Math.round(r / 100 * rates.realRate + (100 - r) / 100 * rates.artRate));
    }
  });
  it("lines for another recipe, size or a line this size lacks: no stockDelta - falls back to the blended share", () => {
    const other = [{ pid: "zz", size: "medium", by: { "0:rose": 1 } }, { pid: "p", size: "big", by: { "0:rose": 1 } }, { pid: "p", size: "medium", by: { "5:rose": 1 } }, { pid: "p", size: "medium", by: { "0:fern": 1 } }];
    for (const lines of other) {
      const rates = floralPatternUnitRates(pat, "medium", [rose, fern], {}, [], {}, undefined, lines);
      expect(rates.stockDelta).toBeUndefined();
      expect(stockBilledUnit(0, rates, 0.5)).toBe(Math.round(0.5 * rates.realRate + 0.5 * rates.artRate));
    }
  });
  it("uses the colour rate the function chose for the real side, as realRate does", () => {
    const fr = (fl) => (fl.flowerId === "rose" ? 300 : 0);
    const rates = floralPatternUnitRates(pat, "medium", [rose, fern], {}, [], {}, fr, { pid: "p", size: "medium", by: { "0:rose": 1 } });
    expect(rates.realRate).toBe(Math.round(3 * 300 + fernReal));
    expect(rates.stockDelta).toBeCloseTo(3 * 300 - roseArt, 9);
  });
  it("mapping + generic mix: the mapped line short by a third, at its own rental x max(markup)", () => {
    const gh = { id: "gh", name: "GH", unit: "kg", currentPrice: 250, flowerType: "mapping", artificialMapItemId: "M", artificialMapCost: 150, artificialMapPcsPerUnit: 3 };
    const inv = [{ id: "M", name: "GH piece", price: 25 }];
    const p3 = { id: "p3", sub: "S3", sizes: { big: { flowers: [{ flowerId: "gh", qty: 0.5 }, { flowerId: "fern", qty: 1 }] } } };
    // engine: 10 pcs at 0% real -> need 0.5 x 10 x 3 = 15 pieces, 10 free -> 1/3 short; greens plenty
    const f = fnOf([{ name: "X", patternId: "p3", qty: 10, realPct: 0, size: "B" }]);
    const r = computeFnFloralCost(f, [f], opts({ flowerPatterns: [p3], mandiCatalogue: [gh, fern], imsInventory: inv, mappedFreeOf: () => 10, artStock: { flowers: [], greensFreeKg: 999 } }));
    const lines = r.stockShareByEl["stage|0"].selfLines;
    expect(lines.pid).toBe("p3");
    expect(lines.size).toBe("big");
    expect(Object.keys(lines.by)).toEqual(["0:gh"]);
    expect(lines.by["0:gh"]).toBeCloseTo(1 / 3, 9);
    const rates = floralPatternUnitRates(p3, "big", [gh, fern], {}, inv, {}, undefined, lines);
    const ghReal = 3 * 0.5 * 250, ghArt = 0.5 * 3 * 25 * 3;
    expect(rates.stockDelta).toBeCloseTo((ghReal - ghArt) / 3, 9);
    // artRate rounds its generic and mapped parts separately (as today's price always has): 5 + 113
    expect(rates.artRate).toBe(Math.round(fernArt) + Math.round(ghArt));
    expect(stockBilledUnit(0, rates, 0)).toBe(Math.round(Math.round(fernArt) + Math.round(ghArt) + (ghReal - ghArt) / 3));
  });
  it("kit recipe part carries its own lines (partLines)", () => {
    const kit = { id: "k", name: "Console", cat: "Furniture", subItems: [{ patternId: "p", qty: 1 }] };
    const f = fnOf([{ name: "Console", invId: "k", qty: 4, size: "M" }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [kit], artStock: st0 }));
    expect(stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0, "p:p")).toEqual({ pid: "p", size: "medium", by: { "0:rose": 1 } });
  });
  it("kit floral component: stockLinesOf bills the short lines exactly", () => {
    const comp = { id: "c", name: "Rose Ball", cat: "Florals", subCat: "S" };
    const base = { comps: [{ itemId: "c", qty: 2, realPct: 0 }], inventory: [comp], flowerPatterns: [pat], mandiCatalogue: [rose, fern], floralSettings: {}, rcFloralModeByKey: {}, floralRatio: 70, elSize: "M" };
    const exact = kitFloralCompDelta({ ...base, stockShareOf: () => 0.78, stockLinesOf: () => ({ pid: "p", size: "medium", by: { "0:rose": 1 } }) });
    expect(exact).toBe(2 * Math.round(roseReal + fernArt));
  });
  it("stockBilledUnit without rates is 0", () => {
    expect(stockBilledUnit(30, null, 1)).toBe(0);
  });
});

describe("Studio wiring", () => {
  it("Build's floral card says when the artificial part is short in stock", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toContain("const si=stockShareInfo?stockShareInfo(el,k,idx):null;");
    expect(build).toContain(">⚠ Artificial flower stock is short</div>");
    expect(build).toContain('color:isDark?"#F87171":"#DC2626"');
  });
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("every floral price path bills the stock-short share", () => {
    // recipe elements, kit recipes, floral inventory items: line by line (stockBilledUnit + stockLines)
    expect(app).toContain("const unitPrice = stockBilledUnit(realPct, rates, stockShare) + rates.extra;");
    expect(app).toContain("const blended = stockBilledUnit(realPct0, rates, stock.share) + rates.extra;");
    expect(app).toContain("kitFlowerCost = stockBilledUnit(realPct, rates, stockShare) + rates.extra;");
    expect(app.match(/flowerRateForFn\((fnIdx|opts\?\.fnIdx)\), stock\.lines\)/g).length).toBe(3);
    expect(app).toContain("stockShareOf: (id) => stockShareFor(el, opts?.fnIdx, opts?.zoneKey, opts?.elIdx, `i:${id}`)");
    expect(app).toContain("stockLinesOf: (id) => stockFor(el, opts?.fnIdx, opts?.zoneKey, opts?.elIdx, `i:${id}`).lines");
    expect(app).toContain("`p:${pattern.id}`");
    // Rate Card florals (both price paths): the short lines' part of the artificial rate
    expect(app.match(/rcStockShare\(rc, el\.size, stockFor\(/g).length).toBe(2);
  });
  it("booked deals follow stock too (owner call 2026-12-11): no booked-deal gate anywhere", () => {
    expect(app).not.toMatch(/activeDealBooked|floralStockBooked/);
    expect(app).toContain("if (stockBillingOffRef.current) return none;");
    expect(app).toContain("return { share, billed: share > 0 };");
  });
  it("Deal Check and IMS Planning show florals fully artificial - only Build follows stock (owner call 2026-12-12)", () => {
    expect(app).not.toContain("if (!Object.keys(floralStockShare).length) return null;"); // Deal Check always gets the plain helpers
    expect(app).toContain("const opts = plainMode ? { ...floralOptsFor(fn), mappedFreeOf: null, artStock: null } : floralOptsFor(fn);");
    expect(app).toContain("const cache = plainMode ? floralCostPlainCache : floralCostCache;");
    expect(app).toContain("calcFnFloralSourcingCost: plain(calcFnFloralSourcingCost),");
    expect(app).not.toContain("calcFnFloralSourcingCostStock");
    expect(app).toContain("const r = calcFnFloralSourcingCostPlain(fnData);"); // the sale push to IMS
    expect(app).toContain("floralPlanByFn(allFns, calcFnFloralSourcingCostPlain)");
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toContain("const fnFloralForIms = calcFnFloralSourcingCost;");
    const live = readFileSync(new URL("../ims/liveFloralPlan.js", import.meta.url), "utf8");
    expect(live).not.toContain("mappedFreeOf: fn.mappedFree");
    expect(live).not.toContain("artStock: fn.artStock");
    expect(dc).toContain("buildArtFlowerPlan(dcCostRollup.fns || [], fnFloralForIms)");
    expect(dc).toContain("floralPlanByFn(dcCostRollup.fns || [], fnFloralForIms)");
    expect(dc).toContain("const fc = calcFnFloralSourcingCost(fn); const fl = fc.grandTotal;"); // the on-screen rollup: the plain one
    const tab = readFileSync(new URL("../../pages/studio/dealcheck/tabs/DCFloralsTab.jsx", import.meta.url), "utf8");
    expect(tab).not.toContain("floralStockOptsFor");
  });
  it("Deal Check shows prices, totals and the income split as before (owner ask 2026-12-11)", () => {
    expect(app).not.toContain("billStockShortAsReal:");
    expect(app).toContain("const cache = stockBillingOffRef.current ? fnCostPlainCache : fnCostCache;");
    // dcBuildWriters (the past-function build lock, review 2026-12-15) goes under the plain pricing, which still wins
    expect(app).toContain("<DealCheckOverlay ctx={{ ...ctx, ...dcBuildWriters, ...(dcPlainPricing || {}) }} />");
    expect(app).toContain("<DealCheckOverlay ctx={{ ...ctx, ...dcBuildWriters, ...(dcPlainPricing || {}), dcHeadless: true }} />");
    for (const k of ["getElPrice: plain(getElPrice)", "getElPriceForFn: plain(getElPriceForFn)", "calcElsCost: plain(calcElsCost)", "calcElsCostForFn: plain(calcElsCostForFn)", "calcFunctionBreakdown: plain(calcFunctionBreakdown)", "plainTotal = plain(grandTotalWith)(calcFunctionCostPlain)", "eventGrandTotalBilled: eventGrandTotal"]) expect(app).toContain(k);
  });
});
