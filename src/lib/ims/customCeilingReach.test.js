import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { customMaskingDemandOf, customMaskingDemandOfZone, customMaskingDemandOfFn } from "./customMaskingDemand.js";

// Owner ask 2026-12-06: "custom ceiling aati hai na pakka test krlo miss na ho kahi jo build pe dalte hai".
// Build puts a Custom Ceiling on a truss row: the zone's own row, or any extra truss ("+ Add Truss"), with or
// without its own count. Each must reach the stock blocks (customMaskingDemand), Deal Check's department list
// (deptInventory, which Planning / trucks / site read) and Planning's own date column.
const ceil = (zc) => customMaskingDemandOf(zc).filter((d) => d.source === "ceiling");

describe("every Build ceiling pick becomes a real stock demand", () => {
  it("own count wins; no count = one per truss; Truss Qty 0 = one", () => {
    expect(ceil({ customCeilingItemId: "C1", customCeilingQty: 6, trussQty: 2 })).toEqual([{ invId: "C1", qty: 6, source: "ceiling" }]);
    expect(ceil({ customCeilingItemId: "C1", trussQty: 3 })[0].qty).toBe(3);
    expect(ceil({ customCeilingItemId: "C1", trussQty: 0 })[0].qty).toBe(1);
    expect(ceil({ customCeilingItemId: "C1", customCeilingQty: null })[0].qty).toBe(1);
  });
  it("zone row + every extra truss row, each its own", () => {
    const zc = { stage: { customCeilingItemId: "C1", trussQty: 1, extraTrussRows: [{ customCeilingItemId: "C2", customCeilingQty: 4 }, { trussQty: 2 }, { customCeilingItemId: "C1", trussQty: 2 }] } };
    expect(customMaskingDemandOfZone(zc, "stage").filter((d) => d.source === "ceiling").map((d) => [d.invId, d.qty])).toEqual([["C1", 1], ["C2", 4], ["C1", 2]]);
  });
  it("ceiling and masking on the same row both count", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "C1", customMaskingItemId: "M1", trussQty: 1 }).map((d) => d.source).sort()).toEqual(["ceiling", "masking"]);
  });
  it("a zone switched off in Build holds none", () => {
    expect(customMaskingDemandOfFn({ a: { customCeilingItemId: "C1" }, b: { customCeilingItemId: "C2" } }, { a: true, b: false }).map((d) => d.invId)).toEqual(["C1"]);
  });
  it("a FOC truss (left at the venue, billed nothing, not listed) reserves nothing - its other rows still do", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "C1", trussFoc: true })).toEqual([]);
    expect(customMaskingDemandOfZone({ s: { customCeilingItemId: "C1", trussFoc: true, extraTrussRows: [{ customCeilingItemId: "C2" }] } }, "s").map((d) => d.invId)).toEqual(["C2"]);
  });
});

describe("Deal Check sends the ceiling to the department list Planning reads", () => {
  const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
  const zoneLoop = dc.slice(dc.indexOf("[zc[zk], ...(zc[zk].extraTrussRows || [])].forEach((row, ri) => {"));
  const block = zoneLoop.slice(zoneLoop.indexOf("if (row.customCeilingItemId && !skipTrussPull)"), zoneLoop.indexOf("// ── CUSTOM MASKING ──"));
  it("walks the zone's own row and every extra truss row, skipping only FOC", () => {
    // a FOC row bills only its platform's masking, then returns before the ceiling block
    const foc = zoneLoop.indexOf("if (isTrussFoc(row)) {");
    expect(foc).toBeGreaterThan(-1);
    expect(zoneLoop.indexOf("return;", foc)).toBeLessThan(zoneLoop.indexOf("if (row.customCeilingItemId && !skipTrussPull)"));
    expect(block.length).toBeGreaterThan(0);
  });
  it("the ceiling is not inside the truss-structure (topology / Truss Qty) branch, so a Truss Qty 0 row still lists it", () => {
    const topo = zoneLoop.indexOf("row.trussQty !== 0 && pv?.topology");
    const fab = zoneLoop.indexOf("const fabCost = calcZoneFabricCost(");
    const at = zoneLoop.indexOf("if (row.customCeilingItemId && !skipTrussPull)");
    expect(topo).toBeGreaterThan(-1);
    expect(at).toBeGreaterThan(fab); // after the topology branch closed
  });
  it("same count as Build bills, carries its function so Planning puts it on that date", () => {
    expect(block).toMatch(/Number\(row\.customCeilingQty\) > 0 \? Number\(row\.customCeilingQty\) : Math\.max\(1, row\.trussQty \|\| 1\)/);
    expect(block).toMatch(/imsId: ceilItem\.id, fnIdx: fi/);
    expect(block).toMatch(/deptInv\[ceilDept\]\.push/);
  });
  it("the merge turns fnIdx into byFn (the key Planning's date column reads)", () => {
    expect(dc).toMatch(/if \(it\.fnIdx != null\) \{\s*const bf = seen\[key\]\.byFn \|\| \(seen\[key\]\.byFn = \{\}\);/);
  });
  it("pricing bills the same count", () => {
    const pr = readFileSync(new URL("../studio/pricing.js", import.meta.url), "utf8");
    expect(pr).toMatch(/const ceilingQty = Number\(row\.customCeilingQty\) > 0 \? Number\(row\.customCeilingQty\) : Math\.max\(1, row\.trussQty \|\| 1\);/);
  });
});

describe("Sold blocks and Build's own stock check read the ceiling", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("reconcileSoldInventoryBlocks folds every zone's ceiling into the function's requirement", () => {
    expect(app).toMatch(/customMaskingDemandOfZone\(fn\.zoneConfig, zoneKey\)\.forEach\(\(\{ invId, qty \}\) => \{\s*if \(!\(inventoryList \|\| \[\]\)\.some\(\(x\) => x\.id === invId\)\) return;\s*requiredByFn\[fnIdx\]\[invId\]/);
  });
  it("Planning's Custom Masking & Ceiling tab is registered", () => {
    const pt = readFileSync(new URL("../../pages/ims/PlanningTab.jsx", import.meta.url), "utf8");
    expect(pt).toContain('sub === "custmaskblocks" && <CustomMaskingBlocksTab');
  });
});
