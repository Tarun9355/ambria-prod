// Adversarial tests for the generic artificial flower / green stock fallback (artStockFallback.js + computeFnFloralCost's second pass).
import { describe, it, expect } from "vitest";
import { artStockFor, artShortFractions } from "./artStockFallback";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower } from "../ims/flowerHelpers";

const inv = [
  { id: "c_m", name: "Maroon", subCat: "Artificial Flower Bunch", qty: 461, unit: "Kg" },
  { id: "c_w", name: "White", subCat: "Artificial Flower Bunch", qty: 458, unit: "Kg" },
  { id: "c_pc", name: "Pink", subCat: "Artificial Flower Bunch", qty: 50, unit: "Piece" },
  { id: "g_kg", name: "Fern Bunch", subCat: "Artificial Green Bunch", qty: 117, unit: "Kg" },
  { id: "g_pc", name: "Artificial Green", subCat: "Artificial Green Bunch", qty: 1245, unit: "Piece" },
];
const P = (pal) => ({ fnFlowerPalette: pal });

describe("artStockFor edge cases", () => {
  it("ratios, normalisation when pct does not sum to 100", () => {
    expect(artStockFor(P("Maroon:60, White:40"), inv, (id) => ({ c_m: 30, c_w: 100 })[id]).flowers).toMatchObject([{ share: 0.6, freeKg: 30 }, { share: 0.4, freeKg: 100 }]);
    // 30:30 normalises to 50/50
    expect(artStockFor(P("Maroon:30, White:30"), inv, () => 5).flowers.map((x) => x.share)).toEqual([0.5, 0.5]);
  });
  it("an item counted in Piece is ignored for flowers (no limit on that share)", () => {
    expect(artStockFor(P("Pink"), inv, () => 3).flowers).toEqual([]);
  });
  it("freeOf returning numeric strings / garbage", () => {
    expect(artStockFor(P("Maroon"), inv, () => "12").flowers).toMatchObject([{ share: 1, freeKg: 12 }]);
    expect(artStockFor(P("Maroon"), inv, () => "abc").flowers).toEqual([]);
    expect(artStockFor(P("Maroon"), inv, () => undefined).flowers).toEqual([]);
    expect(artStockFor(P("Maroon"), inv, () => -4).flowers).toMatchObject([{ share: 1, freeKg: 0 }]);
    expect(artStockFor(P("Maroon"), inv, () => Infinity).flowers).toEqual([]);
  });
  it("sub-category spelled subcategory / sub_cat / different case", () => {
    for (const key of ["subCat", "subcategory", "sub_cat"]) {
      const items = [{ id: "x", name: "Maroon", [key]: "ARTIFICIAL FLOWER BUNCH ", unit: "kg" }];
      expect(artStockFor(P("Maroon"), items, () => 9).flowers).toMatchObject([{ share: 1, freeKg: 9 }]);
    }
  });
  it("freeOf not a function / inventory null / palette garbage never throws", () => {
    expect(artStockFor(P("Maroon"), null, null)).toEqual({ flowers: [], greensFreeKg: null });
    expect(artStockFor(null, inv, () => 1).flowers).toEqual([]);
    expect(artStockFor(P(",,:,Maroon:abc"), inv, () => 1).flowers.length).toBeGreaterThanOrEqual(0);
  });
  it("zero shares: a 0% colour gives a 0-share row, never limiting", () => {
    const st = artStockFor(P("Maroon:100, White:0"), inv, () => 0);
    const fr = artShortFractions(st, 10, 0);
    expect(fr.flowers).toBe(1); // only the Maroon 100% share has to be covered; 0 free -> 100%
  });
  it("BUG CANDIDATE: two palette colours that fuzzy-match the SAME item must not count its stock twice", () => {
    // "White" and "Off-White" both fuzzy-match the item "White" (substring)
    const st = artStockFor(P("White:50, Off-White:50"), inv, (id) => (id === "c_w" ? 10 : null));
    // 40 kg wanted, only 10 kg of the item exists: 30 short. With the stock counted per palette row it is 20 (10 free for each half).
    const fr = artShortFractions(st, 40, 0);
    expect(fr.flowers).toBeCloseTo(30 / 40, 5);
  });
  it("greens: mixed units, one unknown item makes it unknown", () => {
    const filled = inv.map((i) => (i.id === "g_pc" ? { ...i, kgPerPiece: 0.1 } : i));
    expect(artStockFor(P(""), filled, (id) => ({ g_kg: 5, g_pc: 100 })[id]).greensFreeKg).toBeCloseTo(15, 8);
    expect(artStockFor(P(""), inv, (id) => (id === "g_kg" ? 5 : null)).greensFreeKg).toBeNull();
  });
});

describe("artShortFractions stays in [0,1]", () => {
  const cases = [
    [{ flowers: [{ share: 0.6, freeKg: 0 }, { share: 0.9, freeKg: 0 }], greensFreeKg: 0 }, 10, 10], // shares > 1
    [{ flowers: [{ share: 1, freeKg: -5 }], greensFreeKg: -3 }, 10, 10],
    [{ flowers: [{ share: NaN, freeKg: NaN }], greensFreeKg: NaN }, 10, 10],
    [{ flowers: [{ share: 1, freeKg: Infinity }], greensFreeKg: Infinity }, 10, 10],
    [{ flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 }, 0, 0],
    [{ flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 }, -5, -5],
    [{ flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 }, NaN, NaN],
    [{ flowers: [{ share: 0, freeKg: 0 }], greensFreeKg: 0 }, Infinity, Infinity],
    [{ flowers: [{ share: -1, freeKg: 0 }], greensFreeKg: 0 }, 10, 10],
    [null, 10, 10], [undefined, 10, 10], [{}, 10, 10], [{ flowers: "x", greensFreeKg: "y" }, 10, 10],
  ];
  cases.forEach((c, i) => it(`case ${i}`, () => {
    const r = artShortFractions(...c);
    for (const k of ["flowers", "greens"]) { expect(Number.isFinite(r[k])).toBe(true); expect(r[k]).toBeGreaterThanOrEqual(0); expect(r[k]).toBeLessThanOrEqual(1); }
  }));
  it("0 kg wanted -> 0; negative free treated as 0 stock", () => {
    expect(artShortFractions({ flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 }, 0, 0)).toMatchObject({ flowers: 0, greens: 0 });
  });
  it("BUG CANDIDATE: an entry with freeKg missing/null/NaN (unknown) is treated as ZERO stock, not 'no limit'", () => {
    expect(artShortFractions({ flowers: [{ share: 1, freeKg: null }] }, 10, 0).flowers).toBe(0);
    expect(artShortFractions({ flowers: [{ share: 1 }] }, 10, 0).flowers).toBe(0);
    expect(artShortFractions({ flowers: [{ share: 1, freeKg: NaN }] }, 10, 0).flowers).toBe(0);
  });
});

// ---- engine ----
const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", currentPrice: 200, artificialBunchesPerUnit: 2 };
const lily = { id: "lily", name: "Lily", unit: "kg", flowerType: "flower", currentPrice: 150, artificialBunchesPerUnit: 4 };
const fern = { id: "fern", name: "Fern", unit: "kg", flowerType: "green", currentPrice: 80, artificialBunchesPerUnit: 1 };
const ro = { id: "ro", name: "RealOnly", unit: "kg", flowerType: "real_only", currentPrice: 90, artificialBunchesPerUnit: 3 };
const mapfl = { id: "mp", name: "Map", unit: "pc", flowerType: "mapping", currentPrice: 100, artificialMapItemId: "inv_x", artificialMapCost: 30 };
const CAT = [rose, lily, fern, ro, mapfl];
const mkPat = (flowers) => ({ id: "p", sub: "S", sizes: { medium: { flowers, extraCost: 0 } } });
const O = (pat, extra) => ({ flowerPatterns: [pat], mandiCatalogue: CAT, mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], artFlowerRatePerKg: 50, artFlowerBunchesPerKg: 16, artGreenRatePerKg: 40, artGreenBunchesPerKg: 23, ...extra });
const FN = (qty, realPct = 0, over) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "Maroon", zoneElements: { stage: [{ name: "X", patternId: "p", qty, realPct }] }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] }, ...over });

describe("generic fallback conservation", () => {
  const pat = mkPat([{ flowerId: "rose", qty: 1 }, { flowerId: "lily", qty: 0.5 }, { flowerId: "fern", qty: 2 }]);
  for (const realPct of [0, 30, 100]) {
    for (const flowersStock of [[{ share: 1, freeKg: 0 }], [{ share: 1, freeKg: 3 }], [{ share: 0.6, freeKg: 2 }, { share: 0.4, freeKg: 50 }], [{ share: 1, freeKg: 1e9 }], [{ share: 1, freeKg: 8 }]]) {
      for (const greensFreeKg of [null, 0, 1, 1e9]) {
        it(`realPct=${realPct} stock=${JSON.stringify(flowersStock)} greens=${greensFreeKg}`, () => {
          const f = FN(40, realPct);
          const base = computeFnFloralCost(f, [f], O(pat));
          const r = computeFnFloralCost(f, [f], O(pat, { artStock: { flowers: flowersStock, greensFreeKg } }));
          // units conserved per flower: real units + artificial units equal the baseline's
          for (const [id, perBunch] of [["rose", 2], ["lily", 4], ["fern", 1]]) {
            const unitsOf = (res) => {
              const l = res.elementBreakdown[0].artLines.find((x) => x.flowerId === id);
              const realU = res.flowerAgg.get(id)?.totalQty || 0;
              return { art: l ? l.realUnitsReplaced : 0, real: realU, bunches: l ? l.bunches : 0, perBunch };
            };
            const b = unitsOf(base), n = unitsOf(r);
            expect(n.art + n.real).toBeCloseTo(b.art + b.real, 8);
            expect(n.art).toBeGreaterThanOrEqual(0);
            expect(n.art).toBeLessThanOrEqual(b.art + 1e-9);
            expect(n.bunches).toBeCloseTo(n.art * perBunch, 8);
          }
          // artificial kg never exceeds the free stock (flowers: per-colour sum)
          const kg = r.artFlowerBunches / 16;
          const baseKg = base.artFlowerBunches / 16;
          let allowed = 0, uncovered = baseKg;
          flowersStock.forEach((c) => { allowed += Math.min(baseKg * c.share, c.freeKg); });
          expect(kg).toBeLessThanOrEqual(Math.max(allowed, 0) + baseKg * (1 - flowersStock.reduce((s, c) => s + c.share, 0)) + 0.01 * baseKg + 1e-6);
          void uncovered;
          if (greensFreeKg !== null) expect(r.artGreenBunches / 23).toBeLessThanOrEqual(greensFreeKg + 1e-6 + 0.0006 * base.artGreenBunches / 23);
          expect(r.totalReal).toBeGreaterThanOrEqual(base.totalReal - 1e-9);
          expect(Number.isFinite(r.grandTotal)).toBe(true);
        });
      }
    }
  }
  it("real_only flowers and mapping flowers are not touched by the generic fallback", () => {
    const p2 = mkPat([{ flowerId: "ro", qty: 2 }, { flowerId: "mp", qty: 5 }, { flowerId: "rose", qty: 1 }]);
    const f = FN(10, 0);
    const base = computeFnFloralCost(f, [f], O(p2));
    const r = computeFnFloralCost(f, [f], O(p2, { artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.flowerAgg.get("ro").totalQty).toBeCloseTo(base.flowerAgg.get("ro").totalQty, 8);
    expect(r.flowerAgg.get("mp")?.totalQty || 0).toBe(base.flowerAgg.get("mp")?.totalQty || 0);
    expect(r.mappedAgg.get("inv_x").qty).toBeCloseTo(base.mappedAgg.get("inv_x").qty, 8);
    expect(r.flowerAgg.get("rose").totalQty).toBeCloseTo(10, 8);
  });
  it("invItemId ingredients are untouched", () => {
    const p2 = mkPat([{ flowerId: "rose", qty: 1 }, { invItemId: "prop", qty: 2 }]);
    const f = FN(10, 0);
    const o = (e) => O(p2, { imsInventory: [{ id: "prop", name: "Prop", price: 5, unit: "pc" }], ...e });
    const a = computeFnFloralCost(f, [f], o()), b = computeFnFloralCost(f, [f], o({ artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    const ln = (r) => r.elementBreakdown[0].artLines.find((l) => l.invItem);
    expect(ln(b).qty).toBe(ln(a).qty);
    expect(ln(b).lineCost).toBe(ln(a).lineCost);
  });
  it("the real fallback uses the same unitPrice as the normal real side (pref rate, season multiplier)", () => {
    const p2 = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(10, 50);
    const st = { artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: null } };
    const r = computeFnFloralCost(f, [f], O(p2, { ...st, mandiMults: { non_saya: 2 } }));
    expect(r.flowerAgg.get("rose").unitPrice).toBeCloseTo(400, 8);
    expect(r.flowerAgg.get("rose").totalQty).toBeCloseTo(10, 8);
    const r2 = computeFnFloralCost(f, [f], O(p2, { ...st, colorPrefsForFn: { rose: [{ label: "Red", rate: 321, variantId: "v" }] } }));
    expect(r2.flowerAgg.get("rose").unitPrice).toBeCloseTo(321, 8);
    expect(r2.totalReal).toBeCloseTo(10 * 321, 6);
  });
  it("determinism: same opts twice, identical result; no recursion with ignoreRepeatCuts (fallback skipped)", () => {
    const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(40, 0);
    const o = O(pat, { artStock: { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: null } });
    const a = computeFnFloralCost(f, [f], o), b = computeFnFloralCost(f, [f], o);
    expect(JSON.stringify([a.elementBreakdown, [...a.flowerAgg], a.totalReal, a.totalArtificial])).toBe(JSON.stringify([b.elementBreakdown, [...b.flowerAgg], b.totalReal, b.totalArtificial]));
    const c = computeFnFloralCost(f, [f], { ...o, ignoreRepeatCuts: true });
    expect(c.totalReal).toBe(0); // no generic fallback in the internal path
  });
  it("no noise: stock 0.04% under need creates no real line", () => {
    const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(80, 0); // 160 bunches = 10 kg
    const r = computeFnFloralCost(f, [f], O(pat, { artStock: { flowers: [{ share: 1, freeKg: 10 * (1 - 0.0004) }], greensFreeKg: null } }));
    expect(r.totalReal).toBe(0);
    expect(r.elementBreakdown[0].artLines[0].shortToReal).toBeUndefined();
  });
  it("exactly equal stock: no fallback; stock 1 bunch short: tiny real line is consistent", () => {
    const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(80, 0);
    const eq = computeFnFloralCost(f, [f], O(pat, { artStock: { flowers: [{ share: 1, freeKg: 10 }], greensFreeKg: null } }));
    expect(eq.totalReal).toBe(0);
    const sh = computeFnFloralCost(f, [f], O(pat, { artStock: { flowers: [{ share: 1, freeKg: 9 }], greensFreeKg: null } }));
    expect(sh.artFlowerBunches / 16).toBeCloseTo(9, 6);
    expect(sh.flowerAgg.get("rose").totalQty).toBeCloseTo(8, 6); // 1/10 of 80
  });
  it("elQty 0 -> nothing, no NaN", () => {
    const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(0, 0);
    const r = computeFnFloralCost(f, [f], O(pat, { artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.grandTotal).toBe(0);
  });
  it("custom bunches-per-kg (e.g. 0 / NaN in opts) does not break the second pass", () => {
    const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
    const f = FN(80, 0);
    const r = computeFnFloralCost(f, [f], O(pat, { artFlowerBunchesPerKg: 0, artGreenBunchesPerKg: NaN, artStock: { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: 1 } }));
    expect(Number.isFinite(r.grandTotal)).toBe(true);
    expect(r.artFlowerBunches / 16).toBeCloseTo(1, 6);
  });
});

describe("generic + mapping at once", () => {
  it("both fallbacks apply in the same costing without crossing", () => {
    const p2 = mkPat([{ flowerId: "mp", qty: 10 }, { flowerId: "rose", qty: 80 }]);
    const f = FN(1, 0);
    const r = computeFnFloralCost(f, [f], O(p2, { mappedFreeOf: () => 4, artStock: { flowers: [{ share: 1, freeKg: 5 }], greensFreeKg: null } }));
    expect(r.mappedAgg.get("inv_x").qty).toBeCloseTo(4, 8);
    expect(r.flowerAgg.get("mp").totalQty).toBeCloseTo(6, 8);
    expect(r.artFlowerBunches / 16).toBeCloseTo(5, 6);
    expect(r.flowerAgg.get("rose").totalQty).toBeCloseTo(40, 6);
  });
});

describe("cross-function reuse credit with the generic fallback", () => {
  const pat = mkPat([{ flowerId: "rose", qty: 1 }]);
  const mk = (idx, shift, qty, over) => FN(qty, 0, { fnIdx: idx, fnShift: shift, ...over });
  it("second function with manual Repeat: credit, short and artificial add up; first function unaffected; nothing negative", () => {
    const a = mk(0, "lunch", 80), b = mk(1, "dinner", 80, { zoneConfig: { stage: { repeat: true } } });
    const st = { artStock: { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: null } };
    const a1 = computeFnFloralCost(a, [a], O(pat, st)), a2 = computeFnFloralCost(a, [a, b], O(pat, st));
    expect(a2.totalReal).toBe(a1.totalReal); expect(a2.totalArtificial).toBe(a1.totalArtificial);
    const r = computeFnFloralCost(b, [a, b], O(pat, st));
    const l = r.elementBreakdown[0].artLines[0];
    // need after credit: 80 - 64 = 16 units = 32 bunches = 2 kg; 1 kg free -> half short
    expect(l.realUnitsReplacedFull).toBeCloseTo(80, 8);
    expect(l.realUnitsReplaced).toBeCloseTo(8, 6);
    expect(l.shortToReal).toBeCloseTo(8, 6);
    expect(r.flowerAgg.get("rose").totalQty).toBeCloseTo(8, 6);
    expect(r.totalReal).toBeGreaterThanOrEqual(0);
  });
  it("REPORT: artLines.reuseCredit includes the shortfall", () => {
    const a = mk(0, "lunch", 80);
    const r = computeFnFloralCost(a, [a], O(pat, { artStock: { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: null } }));
    expect(r.elementBreakdown[0].artLines[0].reuseCredit).toBe(0); // no preceding function: no reuse credit
  });
});
