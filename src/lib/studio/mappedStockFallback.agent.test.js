// Adversarial tests for the mapping-flower stock fallback (floralCost.js mappedFreeOf), written by the testing agent.
import { describe, it, expect } from "vitest";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower } from "../ims/flowerHelpers";

const REAL = 100, ART = 30;
const mf = (extra) => ({ id: "mf", name: "Mapped Flower", currentPrice: REAL, unit: "pc", flowerType: "mapping", artificialMapItemId: "inv_m", artificialMapName: "Silk Piece", artificialMapCost: ART, ...extra });
const patOf = (flowers) => ({ id: "p_m", sub: "Mapped", sizes: { medium: { flowers, extraCost: 0 } } });
const mkOpts = (cat, pats, extra) => ({ flowerPatterns: pats, mandiCatalogue: cat, mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], ...extra });
const fnOf = (els, over) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "", zoneElements: { stage: els }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] }, ...over });
const el = (qty, realPct = 0) => ({ name: "Mapped", patternId: "p_m", qty, realPct });

// one mapping flower, one recipe line of qty 1 per element unit
const run = ({ catalogue = [mf()], els, extra, flowers = [{ flowerId: "mf", qty: 1 }] }) => {
  const f = fnOf(els);
  return computeFnFloralCost(f, [f], mkOpts(catalogue, [patOf(flowers)], extra));
};
const stats = (r) => {
  let artUnits = 0, pcs = 0, short = 0, artCost = 0;
  r.elementBreakdown.forEach((e) => e.artLines.forEach((l) => { if (l.isMapped) { artUnits += l.realUnitsReplaced; pcs += l.mappedPcs; short += l.shortToReal || 0; artCost += l.lineCost; } }));
  const realUnits = r.flowerAgg.get("mf")?.totalQty || 0;
  return { artUnits, pcs, short, realUnits, artCost };
};

describe("conservation: artificial units + real units == the units the element needs", () => {
  const FREES = [0, 7, 25, 49.9, 50, 100, Infinity, null, undefined, "", NaN, -5, "abc", "20", 1e-9];
  for (const full of [false, true]) {
    for (const realPct of [0, 30, 100]) {
      for (const ppu of [undefined, 1, 3, 0.5, 2.5]) {
        for (const free of FREES) {
          it(`full=${full} realPct=${realPct} ppu=${ppu} free=${JSON.stringify(free)}`, () => {
            const QTY = 50;
            const r = run({ catalogue: [mf({ artificialMapFull: full, artificialMapPcsPerUnit: ppu })], els: [el(QTY, realPct)], extra: { mappedFreeOf: () => free } });
            const s = stats(r);
            const baseReal = full ? 0 : QTY * realPct / 100;
            const artWanted = full ? QTY : QTY * (1 - realPct / 100);
            const pcsPer = ppu > 0 ? ppu : 1;
            if (!(artWanted > 0)) { // pure real, nothing artificial wanted
              expect(s.artUnits).toBe(0); expect(s.pcs).toBe(0);
              expect(s.realUnits).toBeCloseTo(baseReal, 8);
              return;
            }
            // nothing lost, nothing double counted
            expect(s.artUnits + (s.realUnits - baseReal)).toBeCloseTo(artWanted, 8);
            expect(s.pcs).toBeCloseTo(s.artUnits * pcsPer, 8);
            expect(s.artUnits).toBeGreaterThanOrEqual(0);
            expect(s.realUnits - baseReal).toBeGreaterThanOrEqual(-1e-9);
            // money
            expect(r.totalArtificial).toBeCloseTo(s.pcs * ART, 6);
            expect(r.totalReal).toBeCloseTo(s.realUnits * REAL, 6);
            // stock draw never beyond free (small 0.05 pc noise threshold allowed)
            const n = free === "" || free == null || free === "abc" || Number.isNaN(free) ? Infinity : Number(free);
            const lim = Math.max(0, n);
            expect(s.pcs).toBeLessThanOrEqual(lim + 0.05 + 1e-9);
            if (lim === Infinity) expect(s.short).toBe(0);
          });
        }
      }
    }
  }
});

describe("quantities, thresholds, determinism", () => {
  it("elQty 0 gives no lines/NaN", () => {
    const r = run({ els: [el(0)], extra: { mappedFreeOf: () => 0 } });
    expect(Number.isNaN(r.totalReal + r.totalArtificial)).toBe(false);
    expect(r.totalReal + r.totalArtificial).toBe(0);
    expect(r.mappedAgg.size).toBe(0);
  });
  it("stock exactly equal to need: no fallback line at all", () => {
    const r = run({ els: [el(50)], extra: { mappedFreeOf: () => 50 } });
    expect(r.totalReal).toBe(0);
    expect(r.elementBreakdown[0].artLines[0].shortToReal).toBeUndefined();
    expect(r.elementBreakdown[0].realLines[0]?.fromArtStock).toBeUndefined();
  });
  it("stock just below need (0.01 pc): no noise line; 0.5 pc below: a 0.5 real line", () => {
    const a = run({ els: [el(50)], extra: { mappedFreeOf: () => 49.99 } });
    expect(a.totalReal).toBe(0);
    expect(a.elementBreakdown[0].artLines[0].shortToReal).toBeUndefined();
    const b = run({ els: [el(50)], extra: { mappedFreeOf: () => 49.5 } });
    expect(b.totalReal).toBeCloseTo(0.5 * REAL, 6);
  });
  it("the same item used by two different mapping flowers shares one stock pool", () => {
    const mf2 = { ...mf(), id: "mf2", name: "Other Mapped" }; // same artificialMapItemId inv_m
    const r = run({ catalogue: [mf(), mf2], flowers: [{ flowerId: "mf", qty: 1 }, { flowerId: "mf2", qty: 1 }], els: [el(20)], extra: { mappedFreeOf: () => 30 } });
    // 20 + 20 wanted, 30 free: first takes 20, second 10, 10 real
    expect(r.mappedAgg.get("inv_m").qty).toBeCloseTo(30, 8);
    expect(r.totalReal).toBeCloseTo(10 * REAL, 6);
    expect(r.flowerAgg.get("mf")).toBeUndefined();
    expect(r.flowerAgg.get("mf2").totalQty).toBeCloseTo(10, 8);
  });
  it("mappedFreeOf is asked once per item per costing and state does not leak between calls", () => {
    const f = fnOf([el(20), el(20)]);
    const calls = [];
    const o = mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], { mappedFreeOf: (id) => { calls.push(id); return 30; } });
    const r1 = computeFnFloralCost(f, [f], o);
    expect(calls).toEqual(["inv_m"]);
    const r2 = computeFnFloralCost(f, [f], o);
    expect(r2.totalArtificial).toBe(r1.totalArtificial);
    expect(r2.totalReal).toBe(r1.totalReal);
    expect(r2.mappedAgg.get("inv_m").qty).toBe(r1.mappedAgg.get("inv_m").qty);
    expect(JSON.stringify(r2.elementBreakdown)).toBe(JSON.stringify(r1.elementBreakdown));
  });
  it("opts.mappedFreeOf is not mutated / still a function after use, and a throwing mappedFreeOf is the caller's problem (documented)", () => {
    const f = fnOf([el(5)]);
    const o = mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], { mappedFreeOf: () => 2 });
    computeFnFloralCost(f, [f], o);
    expect(typeof o.mappedFreeOf).toBe("function");
  });
  it("a mapping flower with no mapped item or an orphan is never limited", () => {
    const r = run({ catalogue: [mf({ artificialMapItemId: null })], els: [el(50)], extra: { mappedFreeOf: () => 0 } });
    expect(r.totalReal).toBe(0); // an orphan mapping (no item id) has nothing to draw from: never moved to real
    expect(r.totalArtificial).toBeCloseTo(50 * ART, 6);
  });
});

describe("recipe interactions", () => {
  it("an invItemId ingredient and a real_only flower are untouched by the mapping fallback", () => {
    const ro = { id: "ro", name: "RealOnly", currentPrice: 10, unit: "kg", flowerType: "real_only" };
    const inv = [{ id: "inv_prop", name: "Prop", price: 7, unit: "pc" }];
    const flowers = [{ flowerId: "mf", qty: 1 }, { flowerId: "ro", qty: 2 }, { invItemId: "inv_prop", qty: 3 }];
    const base = run({ catalogue: [mf(), ro], flowers, els: [el(10)], extra: { imsInventory: inv } });
    const lim = run({ catalogue: [mf(), ro], flowers, els: [el(10)], extra: { imsInventory: inv, mappedFreeOf: () => 0 } });
    expect(lim.flowerAgg.get("ro").totalQty).toBe(base.flowerAgg.get("ro").totalQty);
    const invLine = (r) => r.elementBreakdown[0].artLines.find((l) => l.invItem);
    expect(invLine(lim).qty).toBe(invLine(base).qty);
    expect(lim.totalReal).toBeCloseTo(base.totalReal + 10 * REAL, 6); // only the mapped part moved to real
  });
  it("the real fallback uses the same unitPrice logic as the normal real side: colour pref rate, variant override rate, season multiplier", () => {
    // season multiplier applies when no pref / variant rate
    const f = fnOf([el(10)]);
    const o = mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], { mappedFreeOf: () => 0, mandiMults: { non_saya: 2 }, seasonMap: {} });
    const r = computeFnFloralCost(f, [f], o);
    expect(r.flowerAgg.get("mf").unitPrice).toBeCloseTo(REAL * 2, 8);
    // colour preference rate wins and ignores the season multiplier
    const o2 = { ...o, colorPrefsForFn: { mf: [{ label: "Red", rate: 150, variantId: "v" }] } };
    const r2 = computeFnFloralCost(f, [f], o2);
    expect(r2.flowerAgg.get("mf").unitPrice).toBeCloseTo(150, 8);
    expect(r2.totalReal).toBeCloseTo(10 * 150, 6);
    // and equals what a 100%-real element of the same flower costs per unit
    const real100 = computeFnFloralCost(fnOf([el(10, 100)]), [f], o2);
    expect(real100.flowerAgg.get("mf").unitPrice).toBeCloseTo(r2.flowerAgg.get("mf").unitPrice, 8);
  });
  it("manual swap of the mapping flower's real quantity (swapTo) still balances money with the fallback quantity", () => {
    const target = { id: "tg", name: "Target", unit: "pc", flowerType: "flower", currentPrice: 40 };
    const f = fnOf([el(10)], { floralOverrides: { rows: [{ flowerId: "mf", swapTo: { fromParentId: "mf", fromName: "Mapped Flower", toParentId: "tg", qty: 4, toRate: 40, isSplit: true } }] } });
    const o = mkOpts([mf(), target], [patOf([{ flowerId: "mf", qty: 1 }])], { mappedFreeOf: () => 0 });
    const r = computeFnFloralCost(f, [f], o);
    expect(r.flowerAgg.get("mf").totalQty).toBeCloseTo(6, 8);
    expect(r.flowerAgg.get("tg").totalQty).toBeCloseTo(4, 8);
    expect(r.totalReal).toBeCloseTo(6 * REAL + 4 * 40, 6);
  });
  it("a kit-expanded recipe (kit subItems patternId) draws from the same pool as top-level elements", () => {
    const kit = { id: "kit1", name: "Tree", cat: "tenting", subItems: [{ patternId: "p_m", qty: 20 }] };
    const f = fnOf([{ name: "Tree", invId: "kit1", qty: 1 }, el(20)]);
    const r = computeFnFloralCost(f, [f], mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], { imsInventory: [kit], mappedFreeOf: () => 30 }));
    expect(r.mappedAgg.get("inv_m").qty).toBeCloseTo(30, 8);
    expect(r.totalReal).toBeCloseTo(10 * REAL, 6);
  });
});

describe("cross-function reuse credit with the fallback", () => {
  const fn1 = (els, over) => fnOf(els, { fnIdx: 0, fnShift: "lunch", ...over });
  const fn2 = (els, over) => fnOf(els, { fnIdx: 1, fnShift: "dinner", zoneConfig: { stage: { repeat: true } }, ...over });
  const o = (extra) => mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], extra);
  it("first function's numbers are unaffected by a later function; second is never negative; art + real + credit == need", () => {
    const a = fn1([el(50)]), b = fn2([el(50)]);
    const solo = computeFnFloralCost(a, [a], o({ mappedFreeOf: () => 30 }));
    const both = computeFnFloralCost(a, [a, b], o({ mappedFreeOf: () => 30 }));
    expect(both.totalArtificial).toBe(solo.totalArtificial);
    expect(both.totalReal).toBe(solo.totalReal);
    const r2 = computeFnFloralCost(b, [a, b], o({ mappedFreeOf: () => 30 }));
    const s = stats(r2);
    // fn2 needs 50; credited 0.8*50=40 -> 10 to find; 30 free -> all 10 from stock
    expect(s.pcs).toBeCloseTo(10, 8);
    expect(s.realUnits).toBe(0);
    expect(r2.totalReal).toBeGreaterThanOrEqual(0);
    // tighter stock: 4 free -> 4 art + 6 real, credit unchanged
    const r3 = computeFnFloralCost(b, [a, b], o({ mappedFreeOf: () => 4 }));
    const s3 = stats(r3);
    expect(s3.pcs).toBeCloseTo(4, 8);
    expect(s3.realUnits).toBeCloseTo(6, 8);
    const line = r3.elementBreakdown[0].artLines[0];
    // actual credit + short must add to the full need
    expect(line.realUnitsReplacedFull).toBeCloseTo(50, 8);
    expect(line.realUnitsReplaced + line.shortToReal + 40).toBeCloseTo(50, 8);
  });
  it("credit bigger than need (second function smaller) clamps at zero, no negative real fallback", () => {
    const a = fn1([el(50)]), b = fn2([el(10)]);
    const r = computeFnFloralCost(b, [a, b], o({ mappedFreeOf: () => 0 }));
    expect(r.totalReal).toBeGreaterThanOrEqual(0);
    expect(r.totalArtificial).toBeGreaterThanOrEqual(0);
    r.flowerAgg.forEach((v) => { expect(v.totalQty).toBeGreaterThanOrEqual(0); });
  });
  it("REPORT: the artificial line's reuseCredit field now includes the stock shortfall (it is full - replaced)", () => {
    const a = fn1([el(50)]);
    const r = computeFnFloralCost(a, [a], o({ mappedFreeOf: () => 30 }));
    const l = r.elementBreakdown[0].artLines[0];
    // there is NO preceding function, so the true reuse credit is 0; Deal Check shows "reused from an earlier function" when > 0
    expect(l.reuseCredit).toBe(0);
  });
});

describe("ignoreRepeatCuts path", () => {
  it("does not recurse and gives a finite result", () => {
    const f = fnOf([el(20)]);
    const r = computeFnFloralCost(f, [f], mkOpts([mf()], [patOf([{ flowerId: "mf", qty: 1 }])], { ignoreRepeatCuts: true, mappedFreeOf: () => 5, artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(Number.isFinite(r.grandTotal)).toBe(true);
  });
});
