import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { acrylicSheetsFor, structureFloorKind, structureFloorOfRow, structureFloorDemandOfZone, structureFloorItemsOf } from "./structureFloor.js";

// Owner ask 2026-12-04: Acrylic and Flex floors are Structure items, not carpet. Acrylic in 8×4 sheets, Flex in sqft,
// pricing untouched.
const mats = [{ id: "m_old", name: "Carpet Old", ratePerSqft: 7 }, { id: "m_acr", name: "Acrylic", ratePerSqft: 100 }, { id: "m_flex", name: "Flex", ratePerSqft: 12 }];
const ti = { structureFloorItems: { acrylic: { invId: "STR-ACR" }, flex: { invId: "STR-FLX" } } };

describe("Acrylic / Flex floor", () => {
  it("8×4 sheets, laid whole, the better way round", () => {
    expect(acrylicSheetsFor(8, 4)).toBe(1);
    expect(acrylicSheetsFor(16, 8)).toBe(4);
    expect(acrylicSheetsFor(20, 30)).toBe(20); // 5 × 4, not 3 × 8
    expect(acrylicSheetsFor(10, 10)).toBe(5); // an 8 ft band of 3 + a 4 ft band of 2
    expect(acrylicSheetsFor(12, 12)).toBe(5);
    expect(acrylicSheetsFor(8, 12)).toBe(3);
    expect(acrylicSheetsFor(0, 10)).toBe(0);
  });
  it("names the kind from the material", () => {
    expect(structureFloorKind("Acrylic")).toBe("acrylic");
    expect(structureFloorKind("Flex floor")).toBe("flex");
    expect(structureFloorKind("Carpet Old")).toBeNull();
  });
  it("a floor row: acrylic in pieces × platform qty, flex in sqft, carpet / off / FOC / no size → nothing", () => {
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: { L: 16, W: 8 }, plQty: 2 }, mats)).toMatchObject({ kind: "acrylic", qty: 8, unit: "pc" });
    expect(structureFloorOfRow({ cpT: "m_flex", floorDims: { L: 20, W: 15 } }, mats)).toMatchObject({ kind: "flex", qty: 400, unit: "sqft" }); // laid sqft, as billed
    expect(structureFloorOfRow({ cpT: "m_old", floorDims: { L: 20, W: 15 } }, mats)).toBeNull();
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: {} }, mats)).toBeNull();
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: { L: 8, W: 4 }, platformFoc: true }, mats)).toBeNull();
  });
  it("a zone's own floor and its extra platforms, each with the mapped Structure item", () => {
    const zc = { stage: { cpT: "m_acr", floorDims: { L: 8, W: 8 }, extraPlatformRows: [{ cpT: "m_flex", floorDims: { L: 10, W: 10 } }, { cpT: "m_old", floorDims: { L: 10, W: 10 } }] } };
    expect(structureFloorDemandOfZone(zc, "stage", mats, ti)).toEqual([
      expect.objectContaining({ kind: "acrylic", qty: 2, invId: "STR-ACR", ri: 0 }),
      expect.objectContaining({ kind: "flex", qty: 100, invId: "STR-FLX", ri: 1 }),
    ]);
    expect(structureFloorDemandOfZone(zc, "stage", mats, {})[0].invId).toBeNull();
    expect(structureFloorItemsOf(undefined)).toEqual({ acrylic: null, flex: null });
  });
});

describe("wired in", () => {
  const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("Deal Check: same cost, line goes to Structure, not Tenting", () => {
    const at = dc.indexOf("const sFloor = structureFloorOfRow(row, imsCarpetMaterials);");
    expect(at).toBeGreaterThan(0);
    const blk = dc.slice(at, dc.indexOf('addD("Tenting", "rental", cc);', at));
    expect(blk).toContain('deptInv["Structure"].push(');
    expect(blk).toContain("total: Math.round(cc)");
    expect(blk).toContain("return;");
    // the cost above it is unchanged
    expect(blk).toContain("if (cc > 0) { rental += cc; byFn[fi].rental += cc; addD(\"Structure\", \"rental\", cc); }");
  });
  it("Sold reservation reserves the mapped item; its changes are logged by System, never priced", () => {
    expect(app).toContain("structureFloorDemandOfZone(fn.zoneConfig, zoneKey, imsCarpetMaterials, reconcileTrussInv)");
    expect(app).toContain("if (riserMappedInvIds.has(id) || floorMappedInvIds.has(id))");
  });
});
