import { describe, it, expect } from "vitest";
import { artStockFor, artShortFractions } from "./artStockFallback";
import { computeFnFloralCost } from "./floralCost";
import { resolveMandiFlower } from "../ims/flowerHelpers";

// Inventory as in the live data: colour items of "Artificial Flower Bunch" counted in Kg, green items in "Artificial Green Bunch".
const inv = [
  { id: "c_m", name: "Maroon", subCat: "Artificial Flower Bunch", qty: 461, unit: "Kg" },
  { id: "c_w", name: "White", subCat: "Artificial Flower Bunch", qty: 458, unit: "Kg" },
  { id: "g_pc", name: "Artificial Green", subCat: "Artificial Green Bunch", qty: 1245, unit: "Piece" },
  { id: "g_kg", name: "Artificial jipso banch", subCat: "Artificial Green Bunch", qty: 117, unit: "Kg" },
];
const fnP = (pal) => ({ fnFlowerPalette: pal });

describe("artStockFor", () => {
  it("splits by the palette ratio onto the colour items, with each one's free kg", () => {
    const st = artStockFor(fnP("Maroon:60, White:40"), inv, (id) => ({ c_m: 30, c_w: 100 })[id]);
    expect(st.flowers).toMatchObject([{ share: 0.6, freeKg: 30 }, { share: 0.4, freeKg: 100 }]);
  });
  it("leaves out a colour with no item, and an item whose stock is unknown - never a limit by guess", () => {
    expect(artStockFor(fnP("Maroon:50, Teal:50"), inv, () => 10).flowers).toMatchObject([{ share: 0.5, freeKg: 10 }]);
    expect(artStockFor(fnP("Maroon"), inv, () => null).flowers).toEqual([]);
    expect(artStockFor(fnP(""), inv, () => 10).flowers).toEqual([]);
  });
  it("greens: unknown (no limit) while an item is counted in pieces with no Kg per piece; known once it is filled or all are kg", () => {
    expect(artStockFor(fnP(""), inv, () => 50).greensFreeKg).toBeNull();
    const filled = inv.map((i) => (i.id === "g_pc" ? { ...i, kgPerPiece: 0.1 } : i));
    expect(artStockFor(fnP(""), filled, () => 50).greensFreeKg).toBeCloseTo(50 + 50 * 0.1, 5);
    expect(artStockFor(fnP(""), inv.filter((i) => i.id === "g_kg"), () => 50).greensFreeKg).toBe(50);
    expect(artStockFor(fnP(""), inv.filter((i) => i.subCat !== "Artificial Green Bunch"), () => 50).greensFreeKg).toBeNull();
  });
});

describe("artShortFractions", () => {
  it("the share of artificial kg each colour's stock cannot cover", () => {
    // 100 kg wanted: Maroon 60 kg (30 free -> 30 short), White 40 kg (100 free -> 0 short): 30%
    expect(artShortFractions({ flowers: [{ share: 0.6, freeKg: 30 }, { share: 0.4, freeKg: 100 }], greensFreeKg: null }, 100, 20).flowers).toBeCloseTo(0.3, 5);
    expect(artShortFractions({ flowers: [{ share: 1, freeKg: 500 }], greensFreeKg: null }, 100, 0).flowers).toBe(0);
    expect(artShortFractions({ flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: null }, 100, 0).flowers).toBe(1);
  });
  it("greens: kg beyond the free green stock; unknown stock = no limit", () => {
    expect(artShortFractions({ flowers: [], greensFreeKg: 15 }, 0, 20).greens).toBeCloseTo(0.25, 5);
    expect(artShortFractions({ flowers: [], greensFreeKg: null }, 0, 20).greens).toBe(0);
  });
});

// A recipe of one generic flower (Rose, 2 artificial bunches per kg) and one green (Fern, 1 bunch per kg).
const rose = { id: "rose", name: "Rose", unit: "kg", flowerType: "flower", currentPrice: 200, artificialBunchesPerUnit: 2 };
const fern = { id: "fern", name: "Fern", unit: "kg", flowerType: "green", currentPrice: 80, artificialBunchesPerUnit: 1 };
const pat = { id: "p", sub: "S", sizes: { medium: { flowers: [{ flowerId: "rose", qty: 1 }, { flowerId: "fern", qty: 1 }], extraCost: 0 } } };
const opts = (extra) => ({ flowerPatterns: [pat], mandiCatalogue: [rose, fern], mandiMults: {}, seasonMap: {}, floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [], artFlowerRatePerKg: 50, artFlowerBunchesPerKg: 16, artGreenRatePerKg: 40, artGreenBunchesPerKg: 23, ...extra });
const fn = (qty) => ({ fnVenue: "V", fnDate: "2026-12-20", fnShift: "dinner", fnIdx: 0, fnFlowerPalette: "Maroon", zoneElements: { stage: [{ name: "X", patternId: "p", qty, realPct: 0 }] }, enabledEls: { stage: true }, zoneConfig: {}, floralOverrides: { rows: [] } });

describe("computeFnFloralCost with artStock: what stock cannot cover is bought real", () => {
  it("no stock info / enough stock changes nothing", () => {
    const f = fn(80);
    const base = computeFnFloralCost(f, [f], opts());
    expect(base.totalReal).toBe(0);
    expect(base.artFlowerBunches).toBeCloseTo(160, 5); // 80 x 2
    for (const st of [null, { flowers: [{ share: 1, freeKg: 999 }], greensFreeKg: 999 }, { flowers: [], greensFreeKg: null }]) {
      const r = computeFnFloralCost(f, [f], opts({ artStock: st }));
      expect(r.totalReal).toBe(0);
      expect(r.totalArtificial).toBeCloseTo(base.totalArtificial, 5);
    }
  });
  it("flowers: 80 kg wanted = 160 bunches = 10 art kg; 6 kg free -> 40% short = 32 flower units bought real", () => {
    const f = fn(80);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 6 }], greensFreeKg: null } }));
    expect(r.artFlowerBunches).toBeCloseTo(160 * 0.6, 5); // 96 bunches = 6 kg still artificial
    expect(r.flowerAgg.get("rose").totalQty).toBeCloseTo(80 * 0.4, 5); // 32 kg of real rose
    expect(r.totalReal).toBeCloseTo(32 * 200, 5);
    expect(r.artGreenBunches).toBeCloseTo(80, 5); // greens untouched (no green stock known)
    const eb = r.elementBreakdown[0];
    expect(eb.realLines.find((l) => l.flowerId === "rose").fromArtStock).toBeCloseTo(32, 5);
    expect(eb.artLines.find((l) => l.flowerId === "rose").shortToReal).toBeCloseTo(32, 5);
  });
  it("greens: 80 green bunches = 3.48 kg; 1 kg free -> the rest bought real", () => {
    const f = fn(80);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [], greensFreeKg: 1 } }));
    const kg = 80 / 23, frac = (kg - 1) / kg;
    expect(r.artGreenBunches).toBeCloseTo(80 * (1 - frac), 4);
    expect(r.flowerAgg.get("fern").totalQty).toBeCloseTo(80 * frac, 4);
    expect(r.artFlowerBunches).toBeCloseTo(160, 5);
  });
  it("no stock at all: every artificial flower is bought real", () => {
    const f = fn(10);
    const r = computeFnFloralCost(f, [f], opts({ artStock: { flowers: [{ share: 1, freeKg: 0 }], greensFreeKg: 0 } }));
    expect(r.artFlowerBunches).toBe(0);
    expect(r.artGreenBunches).toBe(0);
    expect(r.totalReal).toBeCloseTo(10 * 200 + 10 * 80, 5);
  });
});

describe("same-day pooling helper + wiring", () => {
  it("artColourSharesOf: one row per item with its summed share, the item ids the pooling subtracts from", async () => {
    const { artColourSharesOf } = await import("./artStockFallback");
    expect(artColourSharesOf(fnP("Maroon:60, White:40"), inv)).toEqual([{ id: "c_m", share: 0.6 }, { id: "c_w", share: 0.4 }]);
    const two = [{ id: "w", name: "White", subCat: "Artificial Flower Bunch", unit: "Kg" }];
    expect(artColourSharesOf(fnP("White:50, Off-White:50"), two)).toEqual([{ id: "w", share: 1 }]);
    expect(artColourSharesOf(fnP("Maroon"), [{ id: "p", name: "Maroon", subCat: "Artificial Flower Bunch", unit: "Piece" }])).toEqual([]);
  });
  it("Studio takes what this deal's earlier functions on the same date at a different venue already draw off the free stock", async () => {
    const { readFileSync } = await import("node:fs");
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("f.fnDate !== date) return;");
    expect(app).toContain("if (normVenue(f.fnVenue || \"\") === normVenue(fnLike.fnVenue || \"\")) return;");
    expect(app).toContain("!(f.fnIdx < me)");
    expect(app).toContain("artStock.greensFreeKg = Math.max(0, artStock.greensFreeKg - earlier.greenKg)");
  });
});
