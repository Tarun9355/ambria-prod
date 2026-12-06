import { describe, it, expect } from "vitest";
import { computeFnFloralCost } from "./floralCost.js";
import { resolveMandiFlower } from "../ims/flowerHelpers.js";
import { mappedPiecesByItem } from "../ims/liveFloralPlan.js";

// Owner report 2026-12-06: "Guldavari Hanging SQFT 3ft" × 144 at 30% real - guldavari hanging is a Mapping flower (its
// artificial version is "Artificial Guldavari Ladi with Tessle", 3 pcs per kg). Deal Check sent the whole 52.8 kg to the
// mapped item (158 pc) and bought no real flower, while Build billed it 30% real. Owner call: split it like any flower.
const hanging = { id: "gh", name: "guldavari hanging", unit: "kg", flowerType: "mapping", currentPrice: 250,
  artificialMapItemId: "inv_ladi", artificialMapName: "Artificial Guldavari Ladi with Tessle", artificialMapCost: 150, artificialMapPcsPerUnit: 3 };
const recipe = { id: "FP_GH", name: "Guldavari Hanging SQFT 3ft", sizes: { medium: { flowers: [{ flowerId: "gh", qty: 0.36667 }] } } };
const fnWith = (realPct) => ({ fnIdx: 0, fnDate: "2026-12-10", enabledEls: { stage: true },
  zoneElements: { stage: [{ name: "Guldavari Hanging SQFT 3ft", patternId: "FP_GH", qty: 144, size: "M", realPct }] } });
const run = (fn) => computeFnFloralCost(fn, [fn], { flowerPatterns: [recipe], mandiCatalogue: [hanging], mandiMults: {}, seasonMap: {},
  floralRatio: 70, rcItems: [], rcFloralModeByKey: {}, resolveMandiFlower, imsInventory: [], dcInventoryCache: [] });

describe("a Mapping flower follows the element's real / artificial split", () => {
  it("30% real: 15.84 kg bought at mandi, the other 70% (36.96 kg = 111 pc) from the mapped item", () => {
    const out = run(fnWith(30));
    const eb = out.elementBreakdown[0];
    const real = eb.realLines.find((l) => l.name === "guldavari hanging");
    expect(real.qty).toBeCloseTo(15.84, 1);
    const art = eb.artLines.find((l) => l.isMapped);
    expect(art.realUnitsReplacedFull).toBeCloseTo(36.96, 1);
    expect(art.mappedPcs).toBeCloseTo(110.88, 1);
    expect(mappedPiecesByItem(out.elementBreakdown)).toEqual({ inv_ladi: 111 }); // what Sold reserves in blocks
  });
  it("100% artificial: everything from the mapped item, nothing bought", () => {
    const eb = run(fnWith(0)).elementBreakdown[0];
    expect(eb.realLines.filter((l) => l.qty > 0)).toEqual([]);
    expect(eb.artLines.find((l) => l.isMapped).mappedPcs).toBeCloseTo(158.4, 1);
  });
  it("100% real: all bought at mandi, nothing taken from the mapped item", () => {
    const out = run(fnWith(100));
    expect(out.elementBreakdown[0].realLines.find((l) => l.name === "guldavari hanging").qty).toBeCloseTo(52.8, 1);
    expect(mappedPiecesByItem(out.elementBreakdown)).toEqual({});
  });
});
