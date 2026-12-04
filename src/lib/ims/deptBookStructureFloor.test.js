import { describe, it, expect } from "vitest";
import { buildDeptBookHtml } from "./deptBookHtml";

// The production book (Dept Ops → download) for an Acrylic / Flex floor after commit f10ac46e moved those floors' Deal Check
// line from Tenting (sqft) to Structure (Acrylic in 8×4 sheets, Flex in sqft). These DOCUMENT what the book prints today;
// (the tester's GAP tests, now flipped: fixed 2026-12-04)

const mats = [{ id: "m_acr", name: "Acrylic", ratePerSqft: 100 }, { id: "m_flex", name: "Flex", ratePerSqft: 12 }];
const inventory = [{ id: "ACR", name: "Acrylic Sheet 8x4", category: "Structure", qty: 100 }];

const ctxOf = ({ zones, dept = "Structure", blockedItemsGrouped = [] }) => {
  const fn = { type: "Wedding", date: "2026-12-20", venue: "", enabledEls: Object.fromEntries(Object.keys(zones).map((k) => [k, true])), elements: {}, zones };
  return {
    dept, sel: { id: "e1", clientName: "Test", date: "2026-12-20", functionsDetail: [fn], deptInventory: { Structure: blockedItemsGrouped } },
    inventory, blocks: {}, settings: { carpetMaterials: mats }, trussInv: {}, catToDept: () => "Structure", authUser: { name: "x" },
    flowerPatterns: [], mandiCatalogue: [], floralModeBySub: {}, fvSettings: {}, trVenues: [],
    blockedItemsGrouped, blockedItems: [], trucks: [], movements: [], fabricReqRows: [],
    trussPlanOf: () => [], fabricEntriesOf: () => [], fabricPalettesOf: () => ({}),
    carpetPlanOf: () => ({ rows: [] }), elementPlanOf: () => ({ rows: [] }),
    zoneLabelFor: (fi, zk) => zk, zoneAdminOrder: [],
  };
};
const build = (c) => buildDeptBookHtml(c, {}, {}, {});

// What deptLoadList.blockedGroupedForSnap makes of Deal Check's new Structure line
const acrylicLine = { id: "Acrylic Sheet 8x4" + 0, invId: "ACR", name: "Acrylic Sheet 8x4", qty: 20, rentalQty: 20, unit: 3000, total: 60000, sub: "acrylic floor · 8×4 sheets", qtyUnit: "pc",
  parts: [{ zone: "stage", fnIdx: 0, dims: "20 × 30", qty: 20, rate: 3000, total: 60000 }], fnIdx: 0 };

describe("Structure book, Acrylic 20 × 30 floor", () => {
  const html = build(ctxOf({ zones: { stage: { floorDims: { L: 20, W: 30 }, plH: "4in", cpT: "m_acr" } }, blockedItemsGrouped: [acrylicLine] }));
  it("builds without throwing", () => {
    expect(typeof html).toBe("string");
    expect(html.length).toBeGreaterThan(100);
  });
  it("the zone page prints a Structure card in sheets with the mapped item, not a carpet card in sqft", () => {
    const h = build({ ...ctxOf({ zones: { stage: { floorDims: { L: 20, W: 30 }, plH: "4in", cpT: "m_acr" } }, blockedItemsGrouped: [acrylicLine] }), trussInv: { structureFloorItems: { acrylic: { invId: "ACR" } } } });
    expect(h).toContain("Acrylic Sheet 8x4");
    expect(h).toContain("sheets");
    expect(h).not.toMatch(/>\s*600\s*</);
  });
  it("the Structure line is not printed again in the loose 'no zone lists these' list", () => {
    expect(html).not.toMatch(/no zone lists these/i);
  });
});

describe("Structure book, Flex 20 × 30 floor", () => {
  it("the zone card names the mapped Flex item, in laid sqft", () => {
    const flexLine = { ...acrylicLine, name: "Flex Roll Stock", invId: "FLX", qty: 600, rentalQty: 600, qtyUnit: "sqft", sub: "flex floor" };
    const h = build({ ...ctxOf({ zones: { stage: { floorDims: { L: 20, W: 30 }, plH: "4in", cpT: "m_flex" } }, blockedItemsGrouped: [flexLine] }), inventory: [...inventory, { id: "FLX", name: "Flex Roll Stock", category: "Structure" }], trussInv: { structureFloorItems: { flex: { invId: "FLX" } } } });
    expect(h).toContain("Flex Roll Stock");
    expect(h).not.toMatch(/no zone lists these/i);
  });
});
