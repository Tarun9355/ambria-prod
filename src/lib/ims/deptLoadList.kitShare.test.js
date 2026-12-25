import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { blockedGroupedFor, blockedFlatFor, kitPartsElsewhereOf } from "./deptLoadList.js";

// QA RC-311 (2026-12-25, Kamal Floral): Rs2,240 "extra in list" - three Lighting lamps inside Floral's console kits. Deal Check keeps the
// whole kit price on the kit's line and files each lamp under Lighting with its share, so the lamps' rent was in Floral's list too.
const catToDept = (c) => (/flor/i.test(c) ? "Floral" : /light/i.test(c) ? "Lighting" : "Furniture");
const inventory = [
  { id: "CC", name: "Cabinets Console", cat: "Florals" },
  { id: "CN", name: "Cane Console", cat: "Florals" },
  { id: "BL", name: "China black lamp", cat: "Lighting" },
  { id: "XL", name: "China x lamp", cat: "Lighting" },
  { id: "VASE", name: "Glass vase", cat: "Florals" },
];
const sel = {
  id: "eo1",
  deptInventory: {
    Floral: [
      { name: "Cabinets Console", imsId: "CC", isKit: true, qty: 2, unit: 2500, total: 5000,
        components: [{ imsId: "BL", name: "China black lamp", qty: 2, total: 700 }, { imsId: "VASE", name: "Glass vase", qty: 2, total: 300 }],
        byFn: { 0: { qty: 1, rentalQty: 1, total: 2500 }, 1: { qty: 1, rentalQty: 1, total: 2500 } } },
      { name: "Cane Console", imsId: "CN", isKit: true, qty: 1, unit: 4000, total: 4000, components: [{ imsId: "XL", name: "China x lamp", qty: 2, total: 1400 }] },
      { name: "Glass vase", imsId: "VASE", qty: 4, unit: 150, total: 600 },
    ],
    Lighting: [
      { name: "China black lamp", imsId: "BL", qty: 2, total: 700, fromKit: "Cabinets Console" },
      { name: "China x lamp", imsId: "XL", qty: 2, total: 1400, fromKit: "Cane Console" },
      { name: "China black lamp", imsId: "BL", qty: 3, total: 1050 }, // its own line, not from a kit - never taken off a kit
    ],
  },
};

describe("a kit line holds only its own department's share (RC-311)", () => {
  it("takes the parts another department lists as its own off the kit's total", () => {
    const rows = blockedGroupedFor("Floral", { sel, inventory, blocks: {}, catToDept });
    const cc = rows.find((r) => r.name === "Cabinets Console"), cn = rows.find((r) => r.name === "Cane Console");
    expect(cc).toMatchObject({ total: 4300, partsElsewhere: 700, partsElsewhereNames: ["China black lamp"] });
    expect(cn).toMatchObject({ total: 2600, partsElsewhere: 1400 });
    expect(rows.find((r) => r.name === "Glass vase").partsElsewhere).toBeUndefined();
    // the list's total drops by exactly the lamps (Rs2,100 here) - Lighting's list still has them
    expect(rows.reduce((s, r) => s + r.total, 0)).toBe(4300 + 2600 + 600);
    expect(blockedGroupedFor("Lighting", { sel, inventory, blocks: {}, catToDept }).reduce((s, r) => s + r.total, 0)).toBe(3150);
  });
  it("keeps the kit department's own parts in the kit and its loading-list shell unchanged", () => {
    const rows = blockedGroupedFor("Floral", { sel, inventory, blocks: {}, catToDept });
    const cc = rows.find((r) => r.name === "Cabinets Console");
    expect(cc.components.map((c) => c.name)).toEqual(["Glass vase"]);
    expect(cc.kitPartsTotal).toBe(300);
    const flat = blockedFlatFor([cc], "Floral", { sel });
    expect(flat[0].total).toBe(4000); // shell: 5000 - 700 lamps - 300 vase, as before
  });
  it("a kit whose parts are all its own department's is untouched", () => {
    const own = { name: "Vase kit", isKit: true, total: 900, components: [{ imsId: "VASE", name: "Glass vase", qty: 1, total: 150 }] };
    expect(kitPartsElsewhereOf({ sel, inventory, catToDept })(own, "Floral")).toEqual({ value: 0, names: [] });
    expect(kitPartsElsewhereOf({ sel, inventory, catToDept })({ name: "x", total: 5 }, "Floral").value).toBe(0);
  });
  it("a part no other department holds stays in the kit's price (never lost from every list)", () => {
    const s2 = { ...sel, deptInventory: { ...sel.deptInventory, Lighting: [] } };
    const cc = blockedGroupedFor("Floral", { sel: s2, inventory, blocks: {}, catToDept }).find((r) => r.name === "Cabinets Console");
    expect(cc.total).toBe(5000);
    expect(cc.partsElsewhere).toBeUndefined();
  });
  it("Dept Ops: a function's share of the kit and the kit's breakdown take the same parts off", () => {
    const src = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(src).toContain("Math.round((Number(fnRow?.total) || 0) + kitPartsValue - elseShare)");
    expect(src).toContain("\"Parts billed under another department\", -Number(it.partsElsewhere)");
  });
});
