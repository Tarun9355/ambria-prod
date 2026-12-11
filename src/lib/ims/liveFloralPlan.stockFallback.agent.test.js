// Adversarial tests (testing agent): the saved plan -> IMS live plan path and downstream consumers of the stock-fallback engine result.
import { describe, it, expect } from "vitest";
import { buildLiveFloralPlan, fnFromDetail, mappedPiecesByItem } from "./liveFloralPlan";
import { computeFnFloralCost, buildMandiBreakdown, buildMappedBreakdown, buildArtFlowerPlan, floralPlanByFn, mergeSwapRows } from "../studio/floralCost";
import { artStockFor } from "../studio/artStockFallback";
import { resolveMandiFlower } from "./flowerHelpers";

const mapfl = { id: "mp", name: "Map", unit: "pc", flowerType: "mapping", currentPrice: 100, artificialMapItemId: "inv_x", artificialMapName: "Silk", artificialMapCost: 30 };
const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", currentPrice: 200, artificialBunchesPerUnit: 2 };
const fern = { id: "fern", name: "Fern", unit: "kg", flowerType: "green", currentPrice: 80, artificialBunchesPerUnit: 1 };
const pattern = { id: "P1", name: "Recipe", sub: "S", sizes: { medium: { flowers: [{ flowerId: "mp", qty: 1 }, { flowerId: "rose", qty: 1 }, { flowerId: "fern", qty: 1 }], extraCost: 0 } } };
const INV = [
  { id: "inv0", name: "unrelated" },
  { id: "c_m", name: "Maroon", subCat: "Artificial Flower Bunch", unit: "Kg", qty: 100 },
  { id: "g_kg", name: "Fern bunch", subCat: "Artificial Green Bunch", unit: "Kg", qty: 100 },
];
const settings = { flowerPatterns: [pattern], mandiCatalogue: [mapfl, rose, fern], seasonMap: {}, mandiPriceMultipliers: {} };
const LOADED = { rcItems: [{ id: "rc0", name: "unrelated", cat: "lighting" }], inventory: INV, settings };
const detail = (over = {}) => ({ fnIdx: 0, type: "Wedding", date: "2026-12-20", venue: "V", shift: "dinner", flowerPalette: "Maroon", floralRatio: 100,
  zones: {}, enabledEls: { s: true }, elements: { s: [{ name: "X", patternId: "P1", qty: 40, realPct: 0 }] }, floralOverrides: { rows: [] }, floralColorPrefs: {}, ...over });

describe("IMS live plan carries the saved free stock", () => {
  it("mappedFree + artStock from the saved detail change the plan exactly as the engine does; a JSON round trip keeps them", () => {
    const saved = JSON.parse(JSON.stringify(detail({ mappedFree: { inv_x: 15 }, artStock: { flowers: [{ share: 1, freeKg: 2 }], greensFreeKg: null } })));
    const live = buildLiveFloralPlan([saved], LOADED);
    const none = buildLiveFloralPlan([detail()], LOADED);
    const roseQty = (p) => p.byFn[0]?.flowers.find((f) => f.name === "Rose")?.qty || 0;
    const mapQty = (p) => p.byFn[0]?.flowers.find((f) => f.name === "Map")?.qty || 0;
    expect(mapQty(none)).toBe(0);
    expect(mapQty(live)).toBe(25); // 40 wanted, 15 free -> 25 bought real
    // 40 rose = 80 bunches = 5 kg, 2 free -> 3/5 short -> 24 kg real
    expect(roseQty(live)).toBe(24);
    expect(live.floralDetail[0].art.mapped[0].pcs).toBe(15);
    // direct engine agrees
    const fn = fnFromDetail(saved, 0);
    const direct = buildMandiBreakdown(computeFnFloralCost(fn, [fn], { flowerPatterns: [pattern], mandiCatalogue: [mapfl, rose, fern], mandiMults: {}, seasonMap: {}, floralRatio: 100, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: INV, dcInventoryCache: [], mappedFreeOf: (id) => fn.mappedFree[id], artStock: fn.artStock }).flowerAgg);
    expect(live.byFn[0].flowers).toEqual(direct);
  });
  it("a saved mappedFree missing the item, null values, or garbage never limits / never throws", () => {
    for (const mappedFree of [{}, { inv_x: null }, { inv_x: "" }, { inv_x: "abc" }, { other: 3 }, [], "x", 5]) {
      const live = buildLiveFloralPlan([detail({ mappedFree })], LOADED);
      expect(live.byFn[0]?.flowers.find((f) => f.name === "Map")).toBeUndefined();
    }
    for (const artStock of [{}, { flowers: [] }, { flowers: null, greensFreeKg: null }, [], "x", 5]) {
      expect(() => buildLiveFloralPlan([detail({ artStock })], LOADED)).not.toThrow();
    }
  });
  it("fnFromDetail: array/primitive mappedFree is carried as given only if an object (arrays are objects - harmless)", () => {
    expect(fnFromDetail(detail({ mappedFree: 5 }), 0).mappedFree).toBeNull();
    expect(fnFromDetail(detail({ artStock: "x" }), 0).artStock).toBeNull();
  });
});

describe("downstream consumers of the engine result with reduced / zero artificial quantities", () => {
  const f = fnOf();
  function fnOf() { return fnFromDetail(detail(), 0); }
  const run = (mappedFree, artStock) => computeFnFloralCost(f, [f], { flowerPatterns: [pattern], mandiCatalogue: [mapfl, rose, fern], mandiMults: {}, seasonMap: {}, floralRatio: 100, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: INV, dcInventoryCache: [], mappedFreeOf: mappedFree === undefined ? null : () => mappedFree, artStock });
  it("everything short -> zero artificial: no NaN, mappedPiecesByItem empty, mapped breakdown empty, plan arrays well-formed", () => {
    const r = run(0, { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 });
    expect(r.totalArtificial).toBe(0);
    expect(r.artFlowerBunches).toBe(0); expect(r.artGreenBunches).toBe(0);
    expect(mappedPiecesByItem(r.elementBreakdown)).toEqual({});
    expect(buildMappedBreakdown(r.mappedAgg)).toEqual([]);
    const calc = () => ({ breakdown: buildMandiBreakdown(r.flowerAgg), mappedItems: buildMappedBreakdown(r.mappedAgg) });
    expect(buildArtFlowerPlan([f], calc)).toEqual({ byItem: [] });
    const byFn = floralPlanByFn([f], calc);
    expect(byFn).toHaveLength(1);
    byFn[0].flowers.forEach((x) => { expect(Number.isFinite(x.rate)).toBe(true); expect(Number.isFinite(x.cost)).toBe(true); });
    const merged = [...mergeSwapRows(r.flowerAgg).values()];
    merged.forEach((v) => expect(Number.isFinite(v.unitPrice)).toBe(true));
    // every artLine has the fields consumers read
    r.elementBreakdown.forEach((e) => e.artLines.forEach((l) => { expect(Number.isFinite(l.realUnitsReplaced)).toBe(true); expect(Number.isFinite(l.lineCost)).toBe(true); expect(typeof l.perBunch).toBe("number"); }));
  });
  it("partial: mappedPiecesByItem counts only the stock-backed pieces (what the sold-deal reservation should block)", () => {
    const r = run(15, null);
    expect(mappedPiecesByItem(r.elementBreakdown)).toEqual({ inv_x: 15 });
    expect(buildMappedBreakdown(r.mappedAgg)).toEqual([{ itemId: "inv_x", name: "Silk", qty: 15 }]);
  });
  it("artLines with shortToReal keep numeric bunches/realUnitsReplaced (the Dept Ops calcFnFloralDetail-style sums)", () => {
    const r = run(undefined, { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: 1 });
    const eb = r.elementBreakdown;
    const sum = (k) => eb.reduce((s, e) => s + (e[k] || 0), 0);
    expect(sum("artBunchesFlower") * 1).toBeCloseTo(r.artFlowerBunches, 8);
    expect(sum("artBunchesGreen")).toBeCloseTo(r.artGreenBunches, 8);
    // the "Full" counters are the pre-shortage need, so full >= actual
    expect(sum("artBunchesFlowerFull")).toBeGreaterThanOrEqual(sum("artBunchesFlower"));
  });
});

describe("artStockFor with the live-shaped inventory", () => {
  it("uses the same item ids a freeOf lookup keyed by id returns", () => {
    const st = artStockFor({ fnFlowerPalette: "Maroon" }, INV, (id) => ({ c_m: 12, g_kg: 4 })[id]);
    expect(st).toMatchObject({ flowers: [{ share: 1, freeKg: 12 }], greensFreeKg: 4 });
  });
});
