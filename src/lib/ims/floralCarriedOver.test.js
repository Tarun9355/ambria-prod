import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-09 (Surinder Ji): Wedding's Actuals showed only fillers - its Pastel flowers were taken over from
// Engagement (shared palette colour, not bought again) and nothing said so. The live plan now lists them and Dept Ops names them.
const live = readFileSync(new URL("./liveFloralPlan.js", import.meta.url), "utf8");
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("flowers carried over from the earlier function are named on its Actuals tab", () => {
  it("the engine records every credit - also a flower carried over in full, which has nothing left in flowerAgg - and the live plan names the function it came from", () => {
    const cost = readFileSync(new URL("../studio/floralCost.js", import.meta.url), "utf8");
    expect(cost).toContain("addCarried(el.mandiId, displayName, parent.unit || \"kg\", reuseCredit, elQty);");
    expect(cost).toContain("if (parent) addCarried(parentId, displayName, parent.unit || \"kg\", reuseCredit, totalFlowerQtyFull);");
    expect(cost).toContain("elementBreakdown, flowerAgg, carriedAgg,");
    expect(live).toContain("(r.carriedAgg || new Map()).forEach");
    expect(live).toContain('carriedFrom: r.precedingFn?.fnType || ""');
  });
  it("the tab carries it through and Dept Ops prints one line under the list", () => {
    expect(ops).toContain("carried: e.carried, carriedFrom: e.carriedFrom");
    expect(ops).toContain("(not bought again):");
  });
});
