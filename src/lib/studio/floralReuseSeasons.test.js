import { describe, it, expect } from "vitest";
import { normalizeReuseSeasons, reusePctForDate, monthOfDate, monthsInRange, reuseRuns, DEFAULT_FLOWER_REUSE_PCT } from "./floralReuseSeasons";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower } from "../ims/flowerHelpers";

const summer = { byMonth: { 4: 30, 5: 30, 6: 30, 7: 0 } };

describe("reusePctForDate", () => {
  it("picks the season the function's month is in, else the default", () => {
    expect(reusePctForDate(summer, "2027-05-14")).toBe(30);
    expect(reusePctForDate(summer, "2027-07-01")).toBe(0);
    expect(reusePctForDate(summer, "2027-12-20")).toBe(80);
  });
  it("no setting, a bad setting or no date -> 80%", () => {
    expect(reusePctForDate(null, "2027-05-14")).toBe(DEFAULT_FLOWER_REUSE_PCT);
    expect(reusePctForDate("not json", "2027-05-14")).toBe(80);
    expect(reusePctForDate(summer, "")).toBe(80);
  });
  it("reads the setting stored as a (double-encoded) JSON string", () => {
    expect(reusePctForDate(JSON.stringify(JSON.stringify(summer)), "2027-04-02")).toBe(30);
  });
  it("clamps % to 0..100; a blank month stays 80", () => {
    const n = normalizeReuseSeasons({ byMonth: { 5: 150, 6: -10, 7: "" } });
    expect([n.byMonth[5], n.byMonth[6], n.byMonth[7], n.byMonth[1]]).toEqual([100, 0, 80, 80]);
  });
  it("still reads the older seasons shape", () => {
    expect(reusePctForDate({ defaultPct: 70, rules: [{ months: [5], pct: 20 }] }, "2027-05-01")).toBe(20);
    expect(reusePctForDate({ defaultPct: 70, rules: [{ months: [5], pct: 20 }] }, "2027-06-01")).toBe(70);
  });
  it("monthsInRange: a range, one month, and wrapping over the year end", () => {
    expect(monthsInRange(4, 6)).toEqual([4, 5, 6]);
    expect(monthsInRange(5, 5)).toEqual([5]);
    expect(monthsInRange(11, 2)).toEqual([11, 12, 1, 2]);
    expect(monthsInRange(0, 3)).toEqual([]);
  });
  it("reuseRuns groups months with the same %", () => {
    expect(reuseRuns(normalizeReuseSeasons(summer).byMonth)).toEqual([
      { from: 1, to: 3, pct: 80 }, { from: 4, to: 6, pct: 30 }, { from: 7, to: 7, pct: 0 }, { from: 8, to: 12, pct: 80 },
    ]);
  });
  it("monthOfDate", () => {
    expect(monthOfDate("2027-01-31")).toBe(1);
    expect(monthOfDate(null)).toBe(null);
  });
});

describe("floral engine uses the season's reuse %", () => {
  const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", artificialBunchesPerUnit: 2 };
  const pRose = { id: "p_rose", sub: "Flower Bunch", sizes: { medium: { flowers: [{ flowerId: "rose", qty: 1 }], extraCost: 0 } } };
  const fn = (over) => ({ fnVenue: "Taj", fnShift: "lunch", fnFlowerPalette: "White", zoneConfig: {}, floralOverrides: { rows: [] }, enabledEls: { stage: true }, ...over });
  const pick = [{ label: "White", rate: 100, variantId: "v_White" }];
  const run = (date, reuseSeasons) => {
    const f1 = fn({ fnIdx: 0, fnDate: date, zoneElements: { stage: [{ name: "Rose", patternId: "p_rose", qty: 10, realPct: 100 }] } });
    const f2 = fn({ fnIdx: 1, fnDate: date, fnShift: "dinner", zoneElements: { stage: [{ name: "Rose", patternId: "p_rose", qty: 20, realPct: 100 }] } });
    const r = computeFnFloralCost(f2, [f1, f2], {
      flowerPatterns: [pRose], mandiCatalogue: [rose], mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {},
      resolveMandiFlower, imsInventory: [], dcInventoryCache: [], colorPrefsForFn: { rose: pick }, colorPrefsByFnIdx: { 0: { rose: pick }, 1: { rose: pick } },
      reuseSeasons,
    });
    return r.elementBreakdown[0].realLines[0];
  };
  it("May (30%): 10 x 30% = 3 reused, 17 bought", () => {
    const l = run("2027-05-10", summer);
    expect(l.reuseCredit).toBeCloseTo(3, 9);
    expect(l.qty).toBeCloseTo(17, 9);
  });
  it("July (0%): nothing reused", () => {
    expect(run("2027-07-10", summer).qty).toBeCloseTo(20, 9);
  });
  it("December (80%) and no setting at all (80%) agree", () => {
    expect(run("2027-12-10", summer).qty).toBeCloseTo(12, 9);
    expect(run("2027-12-10", null).qty).toBeCloseTo(12, 9);
  });
});
