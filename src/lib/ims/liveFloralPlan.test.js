import { describe, it, expect } from "vitest";
import { buildLiveFloralPlan, fnFromDetail, floralModesOf, mappedPiecesByItem } from "./liveFloralPlan";
import { mapPcsPerUnit, floralPatternUnitRates } from "./flowerHelpers";
import { computeFnFloralCost, buildMandiBreakdown } from "../studio/floralCost";
import { resolveMandiFlower } from "./flowerHelpers";
import { mandiHow } from "./floralHow";

// The reported deal, cut down: "Guldavari + Tussel SQFT" × 144 sq ft at the Vedi, Medium, 50% real.
// Recipe quantities are stored in the mandi unit (guldavari hanging: kg, 3 pcs per kg → 1.1 pcs =
// 0.3667 kg; Rajnitussle: piece).
const hanging = { id: "gh", name: "guldavari hanging", unit: "kg", flowerType: "flower", currentPrice: 250, gattharSize: 3, artificialBunchesPerUnit: 1 };
const ladi = { id: "gl", name: "guldavari ladi", unit: "kg", flowerType: "flower", currentPrice: 200, gattharSize: 5, artificialBunchesPerUnit: 1 };
const tussel = { id: "rt", name: "Rajnitussle", unit: "piece", flowerType: "flower", currentPrice: 40, artificialBunchesPerUnit: 1 };
const recipe = (flowerId) => ({ id: "FP1", name: "Guldavari + Tussel SQFT", mode: "smb", sub: "guldavari tussel sqft", sizes: {
  medium: { flowers: [{ flowerId, qty: 1.1 / 3 }, { flowerId: "rt", qty: 0.4 }] },
} });
const settingsWith = (flowerId) => ({ flowerPatterns: [recipe(flowerId)], mandiCatalogue: [hanging, ladi, tussel], seasonMap: {}, mandiPriceMultipliers: {} });
// rate card + inventory present, as when IMS has loaded them — buildLiveFloralPlan waits for them (finding B3)
const LOADED = { rcItems: [{ id: "rc0", name: "unrelated", cat: "lighting" }], inventory: [{ id: "inv0", name: "unrelated" }] };
const detail = (over = {}) => ([{
  fnIdx: 0, type: "Wedding", date: "2026-12-05", venue: "Vedi Farm", shift: "dinner", flowerPalette: "", floralRatio: 50,
  zones: {}, enabledEls: { vedi: true },
  elements: { vedi: [{ name: "Guldavari + Tussel SQFT", patternId: "FP1", qty: 144, size: "M" }] },
  floralOverrides: { rows: [] }, floralColorPrefs: {},
  ...over,
}]);

describe("buildLiveFloralPlan — IMS runs Deal Check's own engine on the deal's stored layout", () => {
  it("the reported case: 0.3667 kg × 144 × 50% = 26.4 kg → 27 whole kg of guldavari hanging", () => {
    const live = buildLiveFloralPlan(detail(), { ...LOADED, settings: settingsWith("gh") });
    expect(live.byFn).toHaveLength(1);
    const g = live.byFn[0].flowers.find(f => f.name === "guldavari hanging");
    expect(g.qty).toBe(27);
    expect(live.byFn[0].flowers.find(f => f.name === "Rajnitussle").qty).toBe(29); // 0.4 × 144 × 50% = 28.8
  });

  it("a recipe edit shows at once: switching the recipe's flower to ladi re-plans with ladi, no Deal Check involved", () => {
    const before = buildLiveFloralPlan(detail(), { ...LOADED, settings: settingsWith("gh") });
    const after = buildLiveFloralPlan(detail(), { ...LOADED, settings: settingsWith("gl") });
    expect(before.byFn[0].flowers.map(f => f.name)).toContain("guldavari hanging");
    expect(after.byFn[0].flowers.map(f => f.name)).toContain("guldavari ladi");
    expect(after.byFn[0].flowers.map(f => f.name)).not.toContain("guldavari hanging");
  });

  it("matches the engine run directly on the same function (no second pricing path)", () => {
    const s = settingsWith("gh");
    const live = buildLiveFloralPlan(detail(), { ...LOADED, settings: s });
    const fn = fnFromDetail(detail()[0], 0);
    const direct = buildMandiBreakdown(computeFnFloralCost(fn, [fn], {
      flowerPatterns: s.flowerPatterns, mandiCatalogue: s.mandiCatalogue, mandiMults: {}, seasonMap: {}, floralRatio: 70,
      rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], colorPrefsForFn: {}, colorPrefsByFnIdx: {},
    }).flowerAgg);
    expect(live.byFn[0].flowers).toEqual(direct);
  });

  it("feeds the 'how' box: per-pattern 0.367, × 144, × 50% real", () => {
    const live = buildLiveFloralPlan(detail(), { ...LOADED, settings: settingsWith("gh") });
    const how = mandiHow(live.floralDetail, "guldavari hanging");
    expect(how.need).toBeCloseTo(26.4, 2);
    expect(how.groups[0].rows[0]).toMatchObject({ elQty: 144, per: 0.37, realFrac: 0.5 });
  });

  it("a Mapping flower's artificial part comes out as a mapped substitute, qty from Build, with the item's id", () => {
    const mappedLadi = { ...ladi, flowerType: "mapping", artificialMapItemId: "inv_art_ladi", artificialMapName: "Old name", artificialMapCost: 10 };
    const s = { ...settingsWith("gl"), mandiCatalogue: [hanging, mappedLadi, tussel] };
    const live = buildLiveFloralPlan(detail(), { ...LOADED, settings: s });
    const m = live.floralDetail[0].art.mapped;
    expect(m).toHaveLength(1);
    expect(m[0]).toMatchObject({ mappedItemId: "inv_art_ladi", realFlowerName: "guldavari ladi", unit: "kg" });
    expect(m[0].qty).toBeCloseTo(52.8, 1); // 0.3667 × 144, full — a mapping flower is always 100% inventory, never scaled by the real/artificial split
    expect(m[0].cost).toBe(528); // × ₹10 saved when mapped — the rate Deal Check uses too
    const bigger = buildLiveFloralPlan(detail({ elements: { vedi: [{ name: "Guldavari + Tussel SQFT", patternId: "FP1", qty: 288, size: "M" }] } }), { ...LOADED, settings: s });
    expect(bigger.floralDetail[0].art.mapped[0].qty).toBeCloseTo(105.6, 1); // Build's qty doubled → doubled at once
  });

  it("pieces per unit: 52.8 kg (full qty, mapping is always 100% inventory) × 3 pcs/kg = 158.4 → 159 whole pieces to block and load; cost follows the pieces", () => {
    const mappedLadi = { ...ladi, flowerType: "mapping", artificialMapItemId: "inv_art_ladi", artificialMapCost: 10, artificialMapPcsPerUnit: 3 };
    const s = { ...settingsWith("gl"), mandiCatalogue: [hanging, mappedLadi, tussel] };
    const live = buildLiveFloralPlan(detail(), { ...LOADED, settings: s });
    const m = live.floralDetail[0].art.mapped[0];
    expect(m.pcsExact).toBeCloseTo(158.4, 1); // 52.8 kg full qty × 3 pcs/kg (always 100% inventory, never scaled by the real/artificial split)
    expect(m.pcs).toBe(159);
    expect(m.cost).toBe(1584); // 158.4 pieces × ₹10 a piece
    const fn = fnFromDetail(detail()[0], 0);
    const eb = computeFnFloralCost(fn, [fn], { flowerPatterns: s.flowerPatterns, mandiCatalogue: s.mandiCatalogue, mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [] }).elementBreakdown;
    expect(mappedPiecesByItem(eb)).toEqual({ inv_art_ladi: 159 }); // what Studio's reconcile reserves in `blocks`
  });

  // Owner report 2026-12-05: "bogunvilla rft inventory mai block ni hora" - a recipe's inventory ingredient ("Bougainvillea Artificial"
  // inside "Bougainvillea REET RFT") was costed but never reserved.
  it("a recipe's inventory ingredient is counted in whole pieces for the stock reservation, beside a mapping flower's artificial item", () => {
    expect(mappedPiecesByItem([
      { artLines: [{ invItem: true, flowerId: "inv_boug", qty: 6 }, { invItem: true, flowerId: "inv_boug", qty: 2.2 }, { isMapped: true, mappedItemId: "inv_art_ladi", mappedPcs: 158.4 }, { name: "plain artificial flower" }] },
      { artLines: [{ invItem: true, flowerId: "inv_other", qty: 0 }] },
    ])).toEqual({ inv_boug: 9, inv_art_ladi: 159 }); // 8.2 → 9; an ingredient of 0 reserves nothing
  });

  it("end to end: 3 of an inventory ingredient per arrangement × 4 arrangements reserves 12 pieces, whatever the real/artificial blend", () => {
    const boug = { id: "inv_boug", name: "Bougainvillea Artificial", price: 40, cat: "Florals", unit: "pc" };
    const pattern = { id: "FP2", name: "Bougainvillea REET RFT", mode: "smb", sub: "reet", sizes: { medium: { flowers: [{ invItemId: "inv_boug", qty: 3 }, { flowerId: "rt", qty: 0.4 }] } } };
    const s = { flowerPatterns: [pattern], mandiCatalogue: [hanging, ladi, tussel], seasonMap: {}, mandiPriceMultipliers: {} };
    const fnFor = (floralRatio) => fnFromDetail(detail({ floralRatio, elements: { vedi: [{ name: "Bougainvillea REET RFT", patternId: "FP2", qty: 4, size: "M" }] } })[0], 0);
    const opts = { flowerPatterns: s.flowerPatterns, mandiCatalogue: s.mandiCatalogue, mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [boug], dcInventoryCache: [] };
    [0, 50, 100].forEach((ratio) => {
      const fn = fnFor(ratio);
      const eb = computeFnFloralCost(fn, [fn], opts).elementBreakdown;
      expect(mappedPiecesByItem(eb)).toEqual({ inv_boug: 12 });
    });
  });

  it("pieces per unit unset = 1, exactly what pricing assumed before (no price moves on its own)", () => {
    expect(mapPcsPerUnit({})).toBe(1);
    expect(mapPcsPerUnit({ artificialMapPcsPerUnit: null })).toBe(1);
    expect(mapPcsPerUnit({ artificialMapPcsPerUnit: 0 })).toBe(1);
    expect(mapPcsPerUnit({ artificialMapPcsPerUnit: 2.5 })).toBe(2.5);
  });

  it("the guest-facing recipe rate multiplies a mapped item's price by its pieces per unit", () => {
    const mapped = (pcs) => ({ id: "gl", name: "guldavari ladi", unit: "kg", flowerType: "mapping", artificialMapItemId: "it1", ...(pcs ? { artificialMapPcsPerUnit: pcs } : {}) });
    const pattern = { id: "P", studioMarkup: 1, sizes: { medium: { flowers: [{ flowerId: "gl", qty: 2 }] } } };
    const inv = [{ id: "it1", price: 50 }];
    const st = { defaultStudioMarkup: 1 };
    expect(floralPatternUnitRates(pattern, "medium", [mapped()], st, inv).artRate).toBe(100); // 2 kg × 1 pc × ₹50
    expect(floralPatternUnitRates(pattern, "medium", [mapped(3)], st, inv).artRate).toBe(300); // 2 kg × 3 pcs × ₹50
  });

  it("maps a stored function the way the engine reads one", () => {
    const fn = fnFromDetail(detail()[0], 0);
    expect(fn).toMatchObject({ fnIdx: 0, fnType: "Wedding", fnDate: "2026-12-05", fnVenue: "Vedi Farm", fnShift: "dinner", floralRatio: 50, enabledEls: { vedi: true } });
    expect(fn.zoneElements.vedi).toHaveLength(1);
    expect(fnFromDetail({ fnIdx: 2 }, 2, 70).floralRatio).toBe(70);
  });

  it("returns null when the stored layout has no elements (an old booking) — the caller keeps Deal Check's plan", () => {
    expect(buildLiveFloralPlan(detail({ elements: {} }), { ...LOADED, settings: settingsWith("gh") })).toBeNull();
    expect(buildLiveFloralPlan(undefined, {})).toBeNull();
  });

  it("reads each sub-category's floral mode from rate_card_categories rows", () => {
    expect(floralModesOf([{ id: "a", floral_mode: "real" }, { id: "b", floralMode: "artificial" }, null])).toEqual({ a: "real", b: "artificial" });
  });
});
