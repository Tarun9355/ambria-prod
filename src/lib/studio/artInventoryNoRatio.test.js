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
  it("Build prices it at 0% and hides the Ratio / % (shows \"🌸 Artificial\"); the Setup Book prints it 0% real", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/const artLocked = subMode === "artificial";\s*\n\s*const realPct = artLocked \? 0 :/);
    expect(app.match(/floralLocked: !!floralBlend\?\.locked/g)).toHaveLength(2);
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toContain("priceInfo.isFloralBlend&&priceInfo.floralLocked&&");
    expect(build).toContain("priceInfo.isFloralBlend&&!priceInfo.floralLocked&&<span");
    for (const f of ["../../pages/studio/manage/ManageLibrary.jsx", "../../pages/studio/StudioModals.jsx"]) {
      expect(readFileSync(new URL(f, import.meta.url), "utf8")).toContain("const isFloralBlend = floralBlendRaw && !floralLocked;");
    }
    const book = readFileSync(new URL("../ims/deptBookHtml.js", import.meta.url), "utf8");
    expect(book).toMatch(/const real = invArt \? 0 :/);
  });
});
