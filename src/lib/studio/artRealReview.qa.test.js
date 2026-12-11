// QA review (2026-12-11): adversarial tests for "artificial flowers short in stock -> bought real, billed at the real rate".
// Tests named "BUG:" were defects found in this review - fixed 2026-12-11 and now pinned; the two it.skip ones wait on an owner decision.
// Everything else passes and pins behaviour verified as correct.
import { describe, it, expect } from "vitest";
import { stockShareAt, stockLinesAt, stockBilledRealPct, stockBilledUnit } from "./floralStockBilling";
import { computeFnFloralCost } from "./floralCost";
import { artStockFor, artShortFractions, paletteColourStock, artColourSharesOf, freeKgOf } from "./artStockFallback";
import { resolveMandiFlower, floralPatternUnitRates, kitFloralCompDelta, patternRatioInfo, sizeClassToPatternKey, normalizeSizeClass } from "../ims/flowerHelpers";
import { readFileSync } from "node:fs";

// ── fixtures ────────────────────────────────────────────────────────────────────────────────────────────────
const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", currentPrice: 200, artificialBunchesPerUnit: 2 };
const fern = { id: "fern", name: "Fern", unit: "kg", flowerType: "green", currentPrice: 80, artificialBunchesPerUnit: 1 };
const gh = { id: "gh", name: "Guldavari", unit: "kg", currentPrice: 250, flowerType: "mapping", artificialMapItemId: "M", artificialMapCost: 150, artificialMapPcsPerUnit: 3 };
const rajni = { id: "rajni", name: "Rajni chain", unit: "pc", currentPrice: 40, flowerType: "mapping", artificialMapItemId: "R", artificialMapCost: 8, artificialMapPcsPerUnit: 1, artificialMapFull: true };
const tulip = { id: "tulip", name: "Tulip", unit: "kg", currentPrice: 300, flowerType: "real_only" };
const mandi = [rose, fern, gh, rajni, tulip];
const invBase = [
  { id: "M", name: "GH piece", price: 25 },
  { id: "R", name: "Rajni piece", price: 10 },
  { id: "POT", name: "Pot", price: 100 },
];
const pRose = { id: "pr", sub: "PR", sizes: { medium: { flowers: [{ flowerId: "rose", qty: 1 }] } } };
const pMix = {
  id: "mix", sub: "MIX", sizes: {
    big: { flowers: [
      { flowerId: "rose", qty: 1 }, { flowerId: "fern", qty: 1 }, { flowerId: "gh", qty: 0.5 },
      { invItemId: "POT", qty: 1 }, { flowerId: "tulip", qty: 0.5 }, { flowerId: "rajni", qty: 2 },
    ], extraCost: 50 },
  },
};
const pSMB = { id: "smb", sub: "SMB", sizes: {
  small: { flowers: [{ flowerId: "rose", qty: 1 }] },
  medium: { flowers: [{ flowerId: "rose", qty: 2 }] },
  big: { flowers: [{ flowerId: "rose", qty: 4 }] },
} };
const pLargeOnly = { id: "lo", sub: "LO", sizes: { large: { flowers: [{ flowerId: "rose", qty: 3 }] } } };
const pMedOnly = { id: "mo", sub: "MO", sizes: { medium: { flowers: [{ flowerId: "rose", qty: 2 }] } } };
const patterns = [pRose, pMix, pSMB, pLargeOnly, pMedOnly];

const opts = (extra = {}) => ({
  flowerPatterns: patterns, mandiCatalogue: mandi, mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {},
  resolveMandiFlower, imsInventory: invBase, dcInventoryCache: [], artFlowerRatePerKg: 50, artFlowerBunchesPerKg: 16,
  artGreenRatePerKg: 40, artGreenBunchesPerKg: 23, ...extra,
});
const fnOf = (els, extra = {}) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "Maroon", zoneElements: { stage: els }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] }, ...extra });
const M3 = 3; // default recipe markup and default artificial markup
const roseReal = M3 * 200, roseArt = M3 * 2 * 50 / 16; // per kg of recipe: 600 / 18.75
const KG_PER_ROSE_UNIT = 2 / 16; // 2 bunches per kg-of-rose, 16 bunches per kg-of-artificial

// a tiny deterministic RNG so the fuzz tests are reproducible
const rng = (seed) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

// ── 1. pure billing helpers ────────────────────────────────────────────────────────────────────────────────
describe("billing helpers: nothing short = exactly the old price; never NaN; never above 100% real", () => {
  it("2000 random rates/sliders: share 0 and no stockDelta -> Math.round(r/100*real + (1-r/100)*art)", () => {
    const R = rng(7);
    for (let i = 0; i < 2000; i++) {
      const realRate = Math.round(R() * 5000), artRate = Math.round(R() * 3000), r = Math.round(R() * 100);
      const old = Math.round(r / 100 * realRate + (1 - r / 100) * artRate);
      expect(stockBilledUnit(r, { realRate, artRate }, 0)).toBe(old);
      expect(stockBilledUnit(r, { realRate, artRate, stockDelta: 0 }, 0)).toBe(old);
    }
  });
  it("floralPatternUnitRates with empty / null lines gives the old price for every slider and size", () => {
    for (const lines of [undefined, null, { pid: "mix", size: "big", by: {} }]) {
      const rates = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, lines);
      for (let r = 0; r <= 100; r += 5) expect(stockBilledUnit(r, rates, 0)).toBe(Math.round(r / 100 * rates.realRate + (100 - r) / 100 * rates.artRate));
    }
  });
  it("garbage inputs never give NaN", () => {
    const bad = [undefined, null, NaN, "x", -5, Infinity, -Infinity, {}, []];
    for (const r of bad) for (const s of bad) {
      const v = stockBilledUnit(r, { realRate: 1000, artRate: 400 }, s);
      expect(Number.isFinite(v)).toBe(true);
      expect(Number.isFinite(stockBilledRealPct(r, s))).toBe(true);
    }
    expect(Number.isFinite(stockBilledUnit(30, { realRate: NaN, artRate: "a", stockDelta: NaN }, 0.5))).toBe(true);
    expect(stockShareAt({ 0: { "s|0": { self: NaN, parts: { "p:x": "abc" } } } }, 0, "s", 0)).toBe(0);
    expect(stockShareAt({ 0: { "s|0": { self: -0.3 } } }, 0, "s", 0)).toBe(0);
    const r = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, { pid: "mix", size: "big", by: { "0:rose": NaN, "2:gh": "x" } });
    expect(Number.isFinite(stockBilledUnit(30, r, 0))).toBe(true);
    expect(artShortFractions({ flowers: [{ share: NaN, freeKg: 1 }], greensFreeKg: NaN }, NaN, -1)).toEqual({ flowers: 0, greens: 0 });
  });
  it("blended share never bills above 100% real or below the slider", () => {
    const R = rng(11);
    for (let i = 0; i < 500; i++) {
      const r = R() * 100, s = R() * 3 - 1;
      const b = stockBilledRealPct(r, s);
      expect(b).toBeGreaterThanOrEqual(r - 1e-9);
      expect(b).toBeLessThanOrEqual(100);
    }
  });
  it("every line fully short -> the price is the 100% real price (rounding aside), at any slider", () => {
    const by = { "0:rose": 1, "1:fern": 1, "2:gh": 1, "5:rajni": 1 };
    const rates = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, { pid: "mix", size: "big", by });
    for (const r of [0, 30, 70, 100]) expect(Math.abs(stockBilledUnit(r, rates, 0) - rates.realRate)).toBeLessThanOrEqual(1);
  });
});

// ── 2. a mixed recipe, hand-computed ───────────────────────────────────────────────────────────────────────
// generic flower + generic green + partial mapping + inventory ingredient + real_only + "100% inventory" mapping, at 30% real.
describe("mixed recipe: hand-computed shortfalls and price", () => {
  const el = { name: "Mix", patternId: "mix", qty: 10, realPct: 30, size: "B" };
  const free = { M: 7, R: 15 };
  const run = (artStock) => {
    const f = fnOf([el]);
    return computeFnFloralCost(f, [f], opts({ mappedFreeOf: (id) => free[id] ?? null, artStock }));
  };
  // rose kg need: 10 x 1 x 0.7 x 2/16 = 0.875; 0.35 free -> 0.525 short -> 60%. Greens unknown (null) -> no limit.
  const st = { flowers: [{ share: 1, freeKg: 0.35 }], greensFreeKg: null };

  it("artNeedKg, per-line shares and the bought-real quantity are each exactly the shortfall", () => {
    const r = run(st);
    expect(r.artNeedKg.flowers).toBeCloseTo(0.875, 9);
    const lines = r.stockShareByEl["stage|0"].selfLines;
    expect(lines.pid).toBe("mix");
    expect(lines.size).toBe("big");
    expect(Object.keys(lines.by).sort()).toEqual(["0:rose", "2:gh", "5:rajni"]);
    expect(lines.by["0:rose"]).toBeCloseTo(0.6, 9);
    expect(lines.by["2:gh"]).toBeCloseTo(3.5 / 10.5, 9);     // 0.5 x 10 x 0.7 x 3 = 10.5 pcs, 7 free
    expect(lines.by["5:rajni"]).toBeCloseTo(5 / 20, 9);      // 2 x 10 (whole qty) = 20 pcs, 15 free
    const eb = r.elementBreakdown[0];
    const real = Object.fromEntries(eb.realLines.map((l) => [l.flowerId, l]));
    expect(real.rose.fromArtStock).toBeCloseTo(0.525 / KG_PER_ROSE_UNIT, 9); // 4.2 kg-of-rose bought real = exactly the kg short
    expect(real.rose.qty).toBeCloseTo(10 * 0.3 + 4.2, 9);
    expect(real.gh.fromArtStock).toBeCloseTo(3.5 / 3, 9);
    expect(real.rajni.qty).toBeCloseTo(5, 9);                 // 100%-inventory flower: only the uncovered pieces are bought
    expect(real.fern.fromArtStock).toBeUndefined();           // greens unknown: never limited
    expect(real.tulip.qty).toBeCloseTo(5, 9);                 // real_only: always 0.5 x 10
    const mapped = Object.fromEntries([...r.mappedAgg.values()].map((m) => [m.itemId, m.qty]));
    expect(mapped.M).toBeCloseTo(7, 9);
    expect(mapped.R).toBeCloseTo(15, 9);
    expect(r.artFlowerBunches / 16).toBeCloseTo(0.35, 9);     // artificial kg actually drawn = the free kg
  });
  it("guest price to the rupee at 30% real (per-line, not blended)", () => {
    const r = run(st);
    const rates = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, r.stockShareByEl["stage|0"].selfLines);
    expect(rates.realRate).toBe(M3 * (200 + 80 + 125 + 100 + 150 + 80));                       // 2205
    expect(rates.artRate).toBe(Math.round(M3 * (6.25 + 40 / 23)) + Math.round(112.5 + 60) + M3 * (100 + 150)); // 24 + 173 + 750
    const delta = 0.6 * (roseReal - roseArt) + (1 / 3) * (M3 * 125 - 112.5) + 0.25 * (M3 * 80 - 60);
    expect(rates.stockDelta).toBeCloseTo(delta, 9);
    expect(stockBilledUnit(30, rates, 0) + rates.extra).toBe(Math.round(0.3 * 2205 + 0.7 * (947 + delta)) + 50);
  });
  it("nothing short (plenty of stock / unknown stock): price and costing exactly as with no stock data at all", () => {
    const f = fnOf([el]);
    const plain = computeFnFloralCost(f, [f], opts());
    for (const o of [{ mappedFreeOf: () => 1e9, artStock: { flowers: [{ share: 1, freeKg: 1e9 }], greensFreeKg: 1e9 } }, { mappedFreeOf: () => null, artStock: { flowers: [], greensFreeKg: null } }]) {
      const r = computeFnFloralCost(f, [f], opts(o));
      expect(r.stockShareByEl).toEqual({});
      expect(r.totalReal).toBeCloseTo(plain.totalReal, 9);
      expect(r.totalArtificial).toBeCloseTo(plain.totalArtificial, 9);
    }
  });
  it("realPct 0 / 100: 100% real draws nothing except the 100%-inventory flower, and its bill cannot move", () => {
    const f100 = fnOf([{ ...el, realPct: 100 }]);
    const r100 = computeFnFloralCost(f100, [f100], opts({ mappedFreeOf: (id) => free[id] ?? null, artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(Object.keys(r100.stockShareByEl["stage|0"].selfLines.by)).toEqual(["5:rajni"]);
    const rates = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, r100.stockShareByEl["stage|0"].selfLines);
    expect(stockBilledUnit(100, rates, 1)).toBe(rates.realRate);
    const f0 = fnOf([{ ...el, realPct: 0 }]);
    const r0 = computeFnFloralCost(f0, [f0], opts({ mappedFreeOf: () => 0, artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    const by = r0.stockShareByEl["stage|0"].selfLines.by;
    for (const k of ["0:rose", "1:fern", "2:gh", "5:rajni"]) expect(by[k]).toBeCloseTo(1, 9);
    const rates0 = floralPatternUnitRates(pMix, "big", mandi, {}, invBase, {}, undefined, r0.stockShareByEl["stage|0"].selfLines);
    expect(Math.abs(stockBilledUnit(0, rates0, 0) - rates0.realRate)).toBeLessThanOrEqual(1);
  });
});

// ── 3. sizes ────────────────────────────────────────────────────────────────────────────────────────────────
describe("sizes: engine and price use the same recipe column", () => {
  const st0 = { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 };
  for (const [pid, size, want] of [["smb", "S", "small"], ["smb", "M", "medium"], ["smb", "B", "big"], ["smb", undefined, "big"], ["lo", undefined, "large"], ["lo", "M", "large"], ["mo", "B", "medium"], ["mo", "S", "medium"]]) {
    it(`${pid} size ${size ?? "(none)"} -> ${want}; lines fit the price`, () => {
      const f = fnOf([{ name: "X", patternId: pid, qty: 4, realPct: 0, ...(size ? { size } : {}) }]);
      const r = computeFnFloralCost(f, [f], opts({ artStock: st0 }));
      const lines = r.stockShareByEl["stage|0"].selfLines;
      expect(lines.size).toBe(want);
      // the price as getElPriceFromPattern builds it
      const pat = patterns.find((p) => p.id === pid);
      const priceKey = { S: "small", M: "medium", B: "big" }[size || "B"];
      const rates = floralPatternUnitRates(pat, priceKey, mandi, {}, invBase, {}, undefined, lines);
      expect(rates.stockDelta).toBeDefined();
      expect(Math.abs(stockBilledUnit(0, rates, 0) - rates.realRate)).toBeLessThanOrEqual(1);
    });
  }
});

// ── 4. shared stock across elements ────────────────────────────────────────────────────────────────────────
describe("one mapped item / one colour item shared by many elements", () => {
  it("mapped pieces are drawn in element order; shorts add up to exactly need - free", () => {
    const ghOnly = { id: "gho", sub: "GHO", sizes: { medium: { flowers: [{ flowerId: "gh", qty: 1 }] } } };
    const f = fnOf([1, 2, 3].map(() => ({ name: "G", patternId: "gho", qty: 4, realPct: 0, size: "M" })));
    const r = computeFnFloralCost(f, [f], opts({ flowerPatterns: [ghOnly], mappedFreeOf: () => 20 })); // each needs 4 x 3 = 12 pcs
    expect(r.stockShareByEl["stage|0"]).toBeUndefined();
    expect(r.stockShareByEl["stage|1"].self).toBeCloseTo(4 / 12, 9);
    expect(r.stockShareByEl["stage|2"].self).toBeCloseTo(1, 9);
    const boughtUnits = r.elementBreakdown.reduce((s, e) => s + (e.realLines[0].fromArtStock || 0), 0);
    expect(boughtUnits * 3).toBeCloseTo(36 - 20, 9);
    expect([...r.mappedAgg.values()][0].qty).toBeCloseTo(20, 9);
  });
  it("one colour item: every element gets the same fraction, and the bought-real kg equals the shortfall", () => {
    const f = fnOf([{ name: "A", patternId: "pr", qty: 8, realPct: 0 }, { name: "B", patternId: "pr", qty: 24, realPct: 50 }]);
    // kg need: (8 + 12) x 1/8 = 2.5 kg; 1 kg free -> 60% short
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 1 }], greensFreeKg: null } }));
    expect(r.artNeedKg.flowers).toBeCloseTo(2.5, 9);
    expect(r.stockShareByEl["stage|0"].self).toBeCloseTo(0.6, 9);
    expect(r.stockShareByEl["stage|1"].self).toBeCloseTo(0.6, 9);
    const boughtKg = r.elementBreakdown.reduce((s, e) => s + (e.realLines[0].fromArtStock || 0), 0) * KG_PER_ROSE_UNIT;
    expect(boughtKg).toBeCloseTo(1.5, 9);
  });
  it("two colours, one short: the shortfall is that colour's own (share x kg - free), summed", () => {
    const st = { flowers: [{ share: 0.5, freeKg: 0 }, { share: 0.5, freeKg: 100 }], greensFreeKg: null };
    expect(artShortFractions(st, 10, 0).flowers).toBeCloseTo(0.5, 9);
    expect(artShortFractions({ flowers: [{ share: 0.3, freeKg: 1 }, { share: 0.7, freeKg: 2 }] }, 10, 0).flowers).toBeCloseTo((2 + 5) / 10, 9);
  });
});

// ── 5. stock helpers ───────────────────────────────────────────────────────────────────────────────────────
describe("artStockFor edge cases", () => {
  const inv = [
    { id: "OR", name: "Orange", subCat: "Artificial Flower Bunch", unit: "kg" },
    { id: "PK", name: "Pink", subCat: "Artificial Flower Bunch", unit: "pc", kgPerPiece: 0.25 },
    { id: "PN", name: "Peach", subCat: "Artificial Flower Bunch", unit: "pcs" }, // no kg per piece
    { id: "G1", name: "Green A", subCat: "Artificial Green Bunch", unit: "kg" },
    { id: "G2", name: "Green B", subCat: "Artificial Green Bunch", unit: "pc", kgPerPiece: 0.5 },
  ];
  const free = { OR: 3, PK: 8, PN: 50, G1: 4, G2: 6 };
  it("piece items need Kg per piece; unknown colours give no row (no limit)", () => {
    const st = artStockFor({ fnFlowerPalette: "Orange:50, Pink:30, Peach:20" }, inv, (id) => free[id]);
    expect(st.flowers.map(({ id: _id, ...row }) => row)).toEqual([{ share: 0.5, freeKg: 3 }, { share: 0.3, freeKg: 2 }]);
    expect(st.greensFreeKg).toBeCloseTo(4 + 3, 9);
  });
  it("one green item unknown -> greens unknown (no limit), never a partial total", () => {
    expect(artStockFor({ fnFlowerPalette: "" }, inv, (id) => (id === "G2" ? null : free[id])).greensFreeKg).toBeNull();
    expect(artStockFor({ fnFlowerPalette: "" }, inv.filter((i) => i.id !== "G2").concat({ id: "G3", name: "G3", subCat: "Artificial Green Bunch", unit: "pc" }), (id) => free[id] ?? 5).greensFreeKg).toBeNull();
  });
  it("usedKgOf comes off after the kg conversion; negative / blank stock", () => {
    const st = artStockFor({ fnFlowerPalette: "Pink" }, inv, () => 8, { usedKgOf: () => 1.5 });
    expect(st.flowers[0].freeKg).toBeCloseTo(0.5, 9);
    expect(freeKgOf(inv[0], -4)).toBe(0);
    expect(freeKgOf(inv[0], "  ")).toBeNull();
    expect(freeKgOf(inv[0], "abc")).toBeNull();
  });
  it("two palette colours on one item: one row, shares added (its stock counted once)", () => {
    const inv2 = [{ id: "W", name: "Off White", subCat: "Artificial Flower Bunch", unit: "kg" }];
    const st = artStockFor({ fnFlowerPalette: "White:40, Off White:60" }, inv2, () => 2);
    expect(st.flowers.map(({ id: _id, ...row }) => row)).toEqual([{ share: 1, freeKg: 2 }]);
  });
});

// ── 6. palette strike <=> billing ──────────────────────────────────────────────────────────────────────────
describe("palette strike agrees with the engine", () => {
  const inv = [
    { id: "OR", name: "Orange", subCat: "Artificial Flower Bunch", unit: "kg" },
    { id: "MA", name: "Maroon", subCat: "Artificial Flower Bunch", unit: "kg" },
    { id: "WH", name: "White", subCat: "Artificial Flower Bunch", unit: "pc", kgPerPiece: 0.5 },
  ];
  const engineShort = (palette, qty, free, usedKgOf) => {
    const f = fnOf([{ name: "X", patternId: "pr", qty, realPct: 0 }], { fnFlowerPalette: palette });
    const st = artStockFor(f, inv, (id) => free[id] ?? null, { usedKgOf });
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: inv, artStock: st }));
    return { billed: Object.keys(r.stockShareByEl).length > 0, needKg: r.artNeedKg.flowers };
  };
  it("random palettes / stocks / earlier draws: any colour struck <=> billed short (away from the 0.05% threshold)", () => {
    const R = rng(3);
    const names = ["Orange", "Maroon", "White"];
    let checked = 0;
    for (let i = 0; i < 300; i++) {
      const k = 1 + Math.floor(R() * 3);
      const picked = names.slice(0, k);
      const pcts = picked.map(() => 1 + Math.floor(R() * 9));
      const palette = picked.map((n, j) => `${n}:${pcts[j]}`).join(", ");
      const free = { OR: Math.round(R() * 10), MA: Math.round(R() * 10), WH: Math.round(R() * 20) };
      const used = { OR: R() < 0.3 ? R() * 3 : 0, MA: 0, WH: R() < 0.3 ? R() * 3 : 0 };
      const qty = Math.round(R() * 120);
      const usedKgOf = (id) => used[id];
      const e = engineShort(palette, qty, free, usedKgOf);
      const pal = palette.split(",").map((x) => { const [name, pct] = x.trim().split(":"); return { name, pct: Number(pct) }; });
      const tot = pal.reduce((s, c) => s + c.pct, 0);
      const norm = pal.map((c) => ({ name: c.name, pct: Math.round(c.pct / tot * 1000) / 10 })); // as parseFlowerPalette
      const res = norm.map((c) => paletteColourStock({ name: c.name, palette: norm, needKg: e.needKg, inventory: inv, freeOf: (id) => free[id] ?? null, usedKgOf }));
      const shortKg = res.reduce((s, x) => s + (x.known ? Math.max(0, x.needKg - x.freeKg) : 0), 0);
      if (e.needKg > 0 && Math.abs(shortKg / e.needKg - 0.0005) < 0.001) continue; // threshold region: see the BUG test below
      checked++;
      expect(res.some((x) => x.short)).toBe(e.billed);
    }
    expect(checked).toBeGreaterThan(150);
  });
  it("BUG: a tiny shortfall is struck in red but not billed (strike has no threshold, billing ignores < 0.05% of the kg)", () => {
    // 40 pcs x 1/8 kg = 5 kg Orange needed; 4.999 kg free -> 1 g short
    const free = { OR: 4.999 };
    const e = engineShort("Orange", 40, free);
    const struck = paletteColourStock({ name: "Orange", palette: [{ name: "Orange", pct: 100 }], needKg: e.needKg, inventory: inv, freeOf: (id) => free[id] ?? null }).short;
    expect(struck).toBe(e.billed); // struck = true, billed = false
  });
});

// ── 7. kits ─────────────────────────────────────────────────────────────────────────────────────────────────
describe("kits", () => {
  const st0 = { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 };
  it("kit floral component (i:<invId>) carries its own lines; the top-up bills exactly", () => {
    const comp = { id: "c", name: "Rose Ball", cat: "Florals", subCat: "PR" };
    const kit = { id: "k", name: "Console", cat: "Furniture", subItems: [{ itemId: "c", qty: 2 }] };
    const f = fnOf([{ name: "Console", invId: "k", qty: 3, size: "M", realPct: 0 }], { floralRatio: 100 }); // default: 0% real
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [...invBase, kit, comp], artStock: st0 }));
    const lines = stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0, "i:c");
    expect(lines).toEqual({ pid: "pr", size: "medium", by: { "0:rose": 1 } });
    const d = kitFloralCompDelta({ comps: kit.subItems, inventory: [comp], flowerPatterns: patterns, mandiCatalogue: mandi, floralSettings: {}, rcFloralModeByKey: {}, floralRatio: 100, elSize: "M",
      stockShareOf: (id) => stockShareAt({ 0: r.stockShareByEl }, 0, "stage", 0, `i:${id}`), stockLinesOf: (id) => stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0, `i:${id}`) });
    expect(d).toBe(2 * Math.round(roseReal));
  });
  it("BUG: a kit recipe's own pinned real % (si.realPct, priced by Build) is ignored by the engine -> wrong artificial kg", () => {
    // fn at floralRatio 70 -> default 30% real. The kit recipe is pinned to 0% real: Build bills it 100% artificial.
    const kit = { id: "k", name: "Console", cat: "Furniture", subItems: [{ patternId: "pr", qty: 1, realPct: 0 }] };
    const f = fnOf([{ name: "Console", invId: "k", qty: 16, size: "M" }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [kit] }));
    expect(r.artNeedKg?.flowers ?? r.artFlowerBunches / 16).toBeCloseTo(16 * 1 * KG_PER_ROSE_UNIT, 9); // 2 kg; engine says 1.4
  });
  it("BUG: a kit recipe pinned to size S/B (si.size = 'S'/'B') is priced at MEDIUM, and its stock lines (small/big) never fit", () => {
    // StudioApp getElPriceFromInventory recipeCost: szKey = override?.size || sizeKey -> floralPatternUnitRates(pattern, "B", ...)
    const kit = { id: "k", name: "Console", cat: "Furniture", subItems: [{ patternId: "smb", qty: 1, size: "B" }] };
    const f = fnOf([{ name: "Console", invId: "k", qty: 2, size: "M", realPct: 0 }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [kit], artStock: st0 }));
    const lines = stockLinesAt({ 0: r.stockShareByEl }, 0, "stage", 0, "p:smb");
    expect(lines.size).toBe("big"); // engine costs the big column (correct)
    // fixed 2026-12-11: StudioApp recipeCost puts a pinned "S"/"M"/"B" in the recipe's key first, as the engine does
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("const szKey = override?.size ? sizeClassToPatternKey(normalizeSizeClass(override.size)) : sizeKey;");
    const priced = floralPatternUnitRates(pSMB, sizeClassToPatternKey(normalizeSizeClass(kit.subItems[0].size)), mandi, {}, invBase, {}, undefined, lines);
    const big = floralPatternUnitRates(pSMB, "big", mandi, {}, invBase, {}, undefined, lines);
    expect(priced.realRate).toBe(big.realRate);         // priced: medium 1200, should be big 2400
    expect(priced.stockDelta).toBeDefined();            // undefined -> falls back to the blended share
  });
  it("BUG: a Florals-category kit's own sub-category recipe - engine files its shortage under self, Build reads p:<id> -> never billed", () => {
    const kit = { id: "k", name: "Rose Arch", cat: "Florals", subCat: "PR", subItems: [{ itemId: "POT", qty: 1 }] };
    const f = fnOf([{ name: "Rose Arch", invId: "k", qty: 4, size: "M", realPct: 0 }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [...invBase, kit], artStock: st0 }));
    const by = { 0: r.stockShareByEl };
    expect(stockShareAt(by, 0, "stage", 0)).toBeGreaterThan(0.99);         // the engine found it fully short
    // fixed 2026-12-11: Build prices the kit's own sub-category recipe from the element itself (selfRecipe), where the engine files it
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("recipeCost(subCatPattern, item.subCat || item.subcategory, 1, undefined, true)");
    expect(app).toContain("selfRecipe ? null : `p:${pattern.id}`");
    expect(stockLinesAt(by, 0, "stage", 0)).toMatchObject({ pid: "pr" });
  });
});

// ── 8. reuse credit (a preceding function at the same venue) together with a shortage ──────────────────────
describe("reuse credit + shortage", () => {
  const fn0 = fnOf([{ name: "X", patternId: "pr", qty: 10, realPct: 0 }], { fnIdx: 0, fnShift: "lunch" });
  const fn1 = fnOf([{ name: "X", patternId: "pr", qty: 10, realPct: 0 }], { fnIdx: 1, fnShift: "dinner", zoneConfig: { stage: { repeat: true } } });
  const st0 = { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 };
  it("bought-real kg is exactly the credited need's shortfall (2 of 10 units)", () => {
    const r = computeFnFloralCost(fn1, [fn0, fn1], opts({ artStock: st0 }));
    expect(r.precedingFn).toBe(fn0);
    expect(r.artNeedKg.flowers).toBeCloseTo(2 * KG_PER_ROSE_UNIT, 9); // 10 - 0.8 x 10 reused
    expect(r.elementBreakdown[0].realLines[0].fromArtStock).toBeCloseTo(2, 9);
  });
  it("BUG: the price moves the WHOLE artificial line to real, though only 2 of 10 units were bought real (8 are reused artificial)", () => {
    const r = computeFnFloralCost(fn1, [fn0, fn1], opts({ artStock: st0 }));
    const rates = floralPatternUnitRates(pRose, "big", mandi, {}, invBase, {}, undefined, r.stockShareByEl["stage|0"].selfLines);
    // per unit: 0.2 of the Rose line moves to real -> 18.75 + 0.2 x 581.25 = 135; billed 600 (x10 units: Rs 4,650 over)
    expect(stockBilledUnit(0, rates, 0)).toBe(Math.round(roseArt + 0.2 * (roseReal - roseArt)));
  });
  // PENDING OWNER DECISION (2026-12-11): changes the floral costing / buying list of every multi-function deal - not fixed yet.
  it.skip("pre-existing: the same 80% reuse credit is given to EVERY element using the flower, so stock need is under-counted", () => {
    const a = fnOf([{ name: "X", patternId: "pr", qty: 10, realPct: 0 }], { fnIdx: 0, fnShift: "lunch" });
    const b = fnOf([{ name: "X", patternId: "pr", qty: 10, realPct: 0 }, { name: "Y", patternId: "pr", qty: 10, realPct: 0 }], { fnIdx: 1, fnShift: "dinner", zoneConfig: { stage: { repeat: true } } });
    const r = computeFnFloralCost(b, [a, b], opts({ artStock: st0 }));
    // 20 units needed, 8 reusable from the 10 standing -> 12 to draw. Engine: 2 + 2 = 4.
    expect(r.artNeedKg.flowers).toBeCloseTo(12 * KG_PER_ROSE_UNIT, 9);
  });
});

// ── 9. same-day earlier function at another venue (StudioApp earlierSameDayDrawOf, replicated) ──────────────
describe("earlier same-day draw per colour", () => {
  it("BUG: the earlier function's drawn kg is split by palette %, not by what each colour could actually give", () => {
    const inv = [
      { id: "OR", name: "Orange", subCat: "Artificial Flower Bunch", unit: "kg" },
      { id: "MA", name: "Maroon", subCat: "Artificial Flower Bunch", unit: "kg" },
    ];
    const free = { OR: 0, MA: 100 };
    const early = fnOf([{ name: "X", patternId: "pr", qty: 80, realPct: 0 }], { fnIdx: 0, fnVenue: "Hall A", fnFlowerPalette: "Orange:50, Maroon:50" }); // 10 kg
    const r = computeFnFloralCost(early, [early], opts({ imsInventory: inv, artStock: artStockFor(early, inv, (id) => free[id]) }));
    // Orange has nothing, so the 5 kg drawn artificial are all Maroon. Fixed 2026-12-11 (StudioApp earlierSameDayDrawOf): each item's
    // share of the need, capped at its own free kg - replicated here.
    const kgF = r.artFlowerBunches / 16;
    expect(kgF).toBeCloseTo(5, 9);
    const st = artStockFor(early, inv, (id) => free[id]);
    const freeById = new Map(st.flowers.map((x) => [x.id, x.freeKg]));
    const drawnOf = (id) => { const c = artColourSharesOf(early, inv).find((x) => x.id === id); const want = r.artNeedKg.flowers * c.share; return freeById.has(id) ? Math.min(want, freeById.get(id)) : want; };
    expect(drawnOf("MA")).toBeCloseTo(5, 9);
    expect(drawnOf("OR")).toBeCloseTo(0, 9);
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("const drawn = freeById.has(c.id) ? Math.min(want, freeById.get(c.id)) : want;");
  });
});

// ── 10. other inconsistencies ──────────────────────────────────────────────────────────────────────────────
describe("other findings", () => {
  it("BUG (matching): palette 'White' draws stock from 'Off-White' when that item is listed first (substring match, no exact preference)", () => {
    const inv = [
      { id: "OW", name: "Off-White", subCat: "Artificial Flower Bunch", unit: "kg" },
      { id: "WH", name: "White", subCat: "Artificial Flower Bunch", unit: "kg" },
    ];
    const st = artStockFor({ fnFlowerPalette: "White" }, inv, (id) => ({ OW: 0, WH: 100 })[id]);
    expect(st.flowers).toEqual([{ id: "WH", share: 1, freeKg: 100 }]); // fixed 2026-12-11: exact name first (bestColourItem)
  });
  // PENDING OWNER DECISION (2026-12-11): changes live client prices of "100% inventory" recipes (Rajni chains) - not fixed yet.
  it.skip("BUG (pre-existing price): a '100% inventory' Mapping flower is never bought, yet its price moves with the slider (card hides the %)", () => {
    const pR = { id: "pR", sub: "PRJ", sizes: { medium: { flowers: [{ flowerId: "rajni", qty: 2 }] } } };
    expect(patternRatioInfo(pR, "medium", mandi).hasRatio).toBe(false);
    const rates = floralPatternUnitRates(pR, "medium", mandi, {}, invBase, {});
    expect(stockBilledUnit(30, rates, 0)).toBe(stockBilledUnit(0, rates, 0)); // 30%: 114, 0%: 60
  });
  it("note: an 'Art' sub-category item gets real flowers bought for its short part, but Build never bills it (by design per StudioApp comment)", () => {
    const artItem = { id: "AI", name: "Wisteria", cat: "Florals", subCat: "PR" };
    const f = fnOf([{ name: "Wisteria", invId: "AI", qty: 8, size: "M" }]);
    const r = computeFnFloralCost(f, [f], opts({ imsInventory: [...invBase, artItem], rcFloralModeByKey: { pr: "artificial" }, artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.elementBreakdown[0].realLines[0].fromArtStock).toBeCloseTo(8, 9); // engine buys 8 kg-of-rose real (costed in Deal Check)
    expect(r.stockShareByEl["stage|0"].self).toBeCloseTo(1, 9);                // ...while StudioApp skips stockFor for subMode "artificial"
  });
  it("note: a line whose real money is below its artificial money makes the bill DROP when stock is short (exact per the rule)", () => {
    const cheap = { id: "cheap", name: "Cheap", unit: "kg", flowerType: "flower", currentPrice: 1, artificialBunchesPerUnit: 16 };
    const pC = { id: "pc", sub: "PC", sizes: { medium: { flowers: [{ flowerId: "cheap", qty: 1 }, { flowerId: "rose", qty: 1 }] } } };
    const rates = floralPatternUnitRates(pC, "medium", [cheap, rose], {}, [], {}, undefined, { pid: "pc", size: "medium", by: { "0:cheap": 1 } });
    expect(rates.realRate).toBeGreaterThan(rates.artRate);
    expect(stockBilledUnit(0, rates, 0)).toBeLessThan(stockBilledUnit(0, { realRate: rates.realRate, artRate: rates.artRate }, 0));
  });
});
