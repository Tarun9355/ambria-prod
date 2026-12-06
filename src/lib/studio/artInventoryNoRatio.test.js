import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { computeFnFloralCost } from "./floralCost.js";
import { resolveMandiFlower } from "../ims/flowerHelpers.js";

// Owner call 2026-12-06: an inventory flower whose sub-category is set to "Art" (IMS Admin → Sub-Categories) - Wisteria Hanging -
// is always 100% artificial. Its Build card shows no Ratio / %, and a % typed on it before is ignored everywhere.
const rose = { id: "rose", name: "rose", unit: "kg", flowerType: "flower", currentPrice: 200 };
const recipe = { id: "FP_WH", name: "Wisteria Hanging SQFT 2.5ft", sub: "hanging", sizes: { big: { flowers: [{ flowerId: "rose", qty: 1 }] }, medium: { flowers: [{ flowerId: "rose", qty: 1 }] } } };
const inv = { id: "inv_wh", name: "Wisteria Hanging SQFT 2.5ft", cat: "Florals", subCat: "Hanging Art", qty: 50 };
const run = (modes, realPct) => {
  const fn = { fnIdx: 0, fnDate: "2026-12-10", enabledEls: { stage: true },
    zoneElements: { stage: [{ name: inv.name, invId: inv.id, patternId: "FP_WH", qty: 10, size: "B", ...(realPct != null ? { realPct } : {}) }] } };
  return computeFnFloralCost(fn, [fn], { flowerPatterns: [recipe], mandiCatalogue: [rose], mandiMults: {}, seasonMap: {}, floralRatio: 70,
    rcItems: [], rcFloralModeByKey: modes, resolveMandiFlower, imsInventory: [inv], dcInventoryCache: [] });
};
const realKg = (out) => out.elementBreakdown.flatMap((e) => e.realLines || []).filter((l) => l.name === "rose").reduce((s, l) => s + l.qty, 0);

describe("an inventory flower of an \"Art\" sub-category", () => {
  it("is 0% real even with a 50% typed on it - no mandi flowers bought", () => {
    const out = run({ "hanging art": "artificial" }, 50);
    expect(out.elementBreakdown[0].realPct).toBe(0);
    expect(realKg(out)).toBe(0);
  });
  it("a Ratio sub-category still follows the typed %", () => {
    const out = run({ "hanging art": "ratio" }, 50);
    expect(out.elementBreakdown[0].realPct).toBe(50);
    expect(realKg(out)).toBeCloseTo(5, 5);
  });
  it("Build prices it at 0% and hides the Ratio / % (no label in its place); the Setup Book prints it 0% real", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/const artLocked = subMode === "artificial";\s*\n\s*const realPct = artLocked \? 0 :/);
    expect(app.match(/floralLocked: !!floralBlend\?\.locked/g)).toHaveLength(2);
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).not.toContain("priceInfo.isFloralBlend&&priceInfo.floralLocked&&"); // no label in its place (owner: "ye hata de")
    expect(build).toContain("priceInfo.isFloralBlend&&!priceInfo.floralLocked&&<span");
    for (const f of ["../../pages/studio/manage/ManageLibrary.jsx", "../../pages/studio/StudioModals.jsx"]) {
      expect(readFileSync(new URL(f, import.meta.url), "utf8")).toContain("const isFloralBlend = floralBlendRaw && !floralLocked;");
    }
    const book = readFileSync(new URL("../ims/deptBookHtml.js", import.meta.url), "utf8");
    expect(book).toMatch(/const real = invArt \? 0 :/);
  });
});

// Owner call 2026-12-06: a recipe made only of inventory pieces (Wisteria Hanging SQFT, Bougainvillea REET RFT) - the % changes
// nothing (floralPatternUnitRates puts an inventory ingredient on both sides), so its card shows no Ratio / %.
import { patternRatioInfo } from "../ims/flowerHelpers.js";
describe("a recipe whose Ratio changes nothing", () => {
  const cat = [
    { id: "rose", name: "rose", flowerType: "flower" },
    { id: "ro", name: "rajni only", flowerType: "real_only" },
    { id: "mapF", name: "rajni chain", flowerType: "mapping", artificialMapFull: true },
    { id: "mapS", name: "guldavari hanging", flowerType: "mapping", artificialMapFull: false },
  ];
  const pat = (flowers) => ({ sizes: { big: { flowers } } });
  it("only inventory pieces: no Ratio, \"From inventory\"", () => {
    expect(patternRatioInfo(pat([{ invItemId: "inv_w", qty: 2 }]), "big", cat)).toEqual({ hasRatio: false, label: "From inventory" });
    expect(patternRatioInfo(pat([{ invItemId: "inv_w", qty: 2 }, { flowerId: "mapF", qty: 1 }]), "big", cat)).toEqual({ hasRatio: false, label: "From inventory" });
  });
  it("only real-only flowers: \"Real\"; a mix of both: \"Fixed\"", () => {
    expect(patternRatioInfo(pat([{ flowerId: "ro", qty: 1 }]), "big", cat)).toEqual({ hasRatio: false, label: "Real" });
    expect(patternRatioInfo(pat([{ flowerId: "ro", qty: 1 }, { invItemId: "x", qty: 1 }]), "big", cat)).toEqual({ hasRatio: false, label: "Fixed" });
  });
  it("any flower with an artificial side keeps the Ratio (a plain flower, a Mapping flower that follows the %)", () => {
    expect(patternRatioInfo(pat([{ invItemId: "x", qty: 1 }, { flowerId: "rose", qty: 1 }]), "big", cat).hasRatio).toBe(true);
    expect(patternRatioInfo(pat([{ flowerId: "mapS", qty: 1 }]), "big", cat).hasRatio).toBe(true);
  });
  it("an empty / unknown recipe keeps the control as it was; a 0-qty line is not counted", () => {
    expect(patternRatioInfo(pat([]), "big", cat).hasRatio).toBe(true);
    expect(patternRatioInfo(pat([{ flowerId: "nope", qty: 1 }]), "big", cat).hasRatio).toBe(true);
    expect(patternRatioInfo(pat([{ invItemId: "x", qty: 1 }, { flowerId: "rose", qty: 0 }]), "big", cat).hasRatio).toBe(false);
  });
  it("Build's recipe card and inventory-floral card both use it; Library / upload review hide the Ratio for it", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app.match(/patternRatioInfo\(pattern, sizeKey, floralSrc\.mandiCatalogue \|\| \[\]\)/g)).toHaveLength(2);
    expect(app).toContain("floralLocked: !ratioInfo.hasRatio, floralLockLabel: ratioInfo.label");
    for (const f of ["../../pages/studio/manage/ManageLibrary.jsx", "../../pages/studio/StudioModals.jsx"]) {
      expect(readFileSync(new URL(f, import.meta.url), "utf8").match(/const isFloralBlend = floralBlendRaw && !floralLocked;/g)).toHaveLength(2);
    }
  });
});
