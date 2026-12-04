import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-04: Lighting's Inventory blocked list showed "Medium silver chandelier ×14 / ×6" and again
// "Medium silver chandelier · part of Tree ×3 / ×2". The real merge, run on that case.
const s = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");
const block = s.slice(s.indexOf("const addFabricCalc = "), s.indexOf("// lib/ims/deptLoadList (shared"));
const merge = (rows, inventory, choicesOnly = false) =>
  new Function("inventory", "itemTakesChoices", block + "; return mergeFabricChoiceRows;")(inventory, (it) => !!it.choices)(rows, choicesOnly);

const inv = [{ id: "CH", name: "Medium silver chandelier" }, { id: "LED", name: "WARM LED" }];
const direct = { id: "a", invId: "CH", name: "Medium silver chandelier", qty: 20, rentalQty: 34, total: 35250, unit: 1500, byFn: { 0: { qty: 14, rentalQty: 14, total: 14000 }, 1: { qty: 6, rentalQty: 6, total: 6000 } } };
const inTree = { id: "b", invId: "CH", name: "Medium silver chandelier", qty: 5, rentalQty: 8, total: 12000, unit: 1500, fromKit: "Tree", byFn: { 0: { qty: 3, rentalQty: 3, total: 4500 }, 1: { qty: 2, rentalQty: 2, total: 3000 } } };

describe("Inventory blocked: one line per item", () => {
  it("the chandelier on its own + inside the Tree kit → one line, qty / money / per-function added, the kit's share named", () => {
    const out = merge([direct, inTree, { id: "c", invId: "LED", name: "WARM LED", qty: 77, rentalQty: 155, total: 13475 }], inv);
    expect(out).toHaveLength(2);
    const ch = out[0];
    expect([ch.qty, ch.rentalQty, ch.total]).toEqual([25, 42, 47250]);
    expect(ch.byFn[0].qty).toBe(17);
    expect(ch.byFn[1].qty).toBe(8);
    expect(ch.mergedCount).toBe(2);
    expect(ch.kitShares).toEqual([{ kit: "Tree", qty: 8 }]);
    expect(ch.fromKit).toBeNull();
  });
  it("two shares from the same kit read as one", () => {
    const out = merge([direct, inTree, { ...inTree, id: "d", rentalQty: 4, qty: 4 }], inv);
    expect(out[0].kitShares).toEqual([{ kit: "Tree", qty: 12 }]);
  });
  it("still kept apart: a kit itself, FOC, Production/Buying, a swapped line, an item not in inventory", () => {
    const rows = [direct, { ...inTree, foc: true }, { ...inTree, id: "e", prodOrBuy: "production" }, { ...inTree, id: "f", isKit: true }, { ...inTree, id: "g", isSwapped: true, swappedFrom: "X" }, { ...direct, id: "h", invId: "NOPE" }];
    expect(merge(rows, inv)).toHaveLength(6);
  });
  it("the list uses it for every department but Tenting; the card says what came inside a kit", () => {
    expect(s).toContain('const invBase = useMemo(() => dept === "Tenting" ? splitPlatformRows(blockedItemsGrouped) : mergeFabricChoiceRows(blockedItemsGrouped),');
    expect(s).toContain("incl. {ks.qty} as part of {ks.kit}");
  });
});
