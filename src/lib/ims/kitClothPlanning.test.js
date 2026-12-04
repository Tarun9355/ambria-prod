import { describe, it, expect } from "vitest";
import { makeEventPlans } from "./eventPlans.js";
import { buildFabricGroups } from "./fabricGroups.js";
import { fabricNeedOf } from "./fabricNeed.js";

// Owner check 2026-12-04 ("saari details proper dikhti hai?"): a kit's Fabric Stock cloth on a deal Deal Check recorded
// BEFORE kit cloth existed must still reach the fabric's colours - what Planning pulls and shortfall / auto-PO buy against.
const kit = { id: "I76013DB1AB", name: "Buffet table Masking", subItems: [{ itemId: "B", qty: 1 }], kitFabric: [{ qty: 1.25 }] };
const trussInv = { rates: { lizaKgRate: 100 }, lizaStock: [{ colour: "Ivory", stockKg: 16, photo: "x.jpg" }], maskingStock: [], curtainStock: [] };
const eo = (extra = {}) => ({ id: "E", status: "blocked", functionsDetail: [{ type: "Wedding", date: "2099-01-01", enabledEls: { stage: true }, zones: { stage: {} },
  elements: { stage: [{ invId: kit.id, name: kit.name, qty: 10, kitFabricKind: { 0: "liza" }, kitFabricColour: { 0: "Ivory" } }] } }], ...extra });

describe("kit cloth in Planning", () => {
  it("zone card: own card, unit, kit name, colour with its stock photo, ₹0, new", () => {
    const pl = makeEventPlans({ sel: eo(), inventory: [kit, { id: "B" }], blocks: {}, eventOrders: null, settings: {}, trussInv });
    const g = buildFabricGroups({ entries: pl.fabricEntriesOf(), lines: [], fabricPlan: null, stock: trussInv }).groups.find((x) => x.key === "liza");
    expect(g.zones[0]).toMatchObject({ name: "Stage · kit cloth", qty: 12.5, application: "12.5 kg in kit (Buffet table Masking)", amount: 0, standing: false });
    expect(g.zones[0].colours[0]).toMatchObject({ colour: "Ivory", qty: 12.5, photo: "x.jpg" });
    expect(g.colours[0]).toMatchObject({ colour: "Ivory", qty: 13 });
  });
  it("a deal recorded before kit cloth (fabricPlan without it): the need still has it, on top of the recorded colours", () => {
    const need = fabricNeedOf(eo({ fabricPlan: { liza: [{ colour: "Red", qty: 4, qtyOld: 4, qtyNew: 0 }], masking: [], curtain: [], rows: [] } }), { inventory: [kit, { id: "B" }], eventOrders: [], settings: {}, trussInv });
    expect(need.liza).toEqual(expect.arrayContaining([{ colour: "Red", qty: 4, qtyOld: 4, qtyNew: 0 }, { colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }]));
  });
  it("a deal Deal Check re-recorded with the kit cloth (rows ri 'kit'): not counted twice", () => {
    const fabricPlan = { liza: [{ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }], masking: [], curtain: [], rows: [{ fi: 0, zk: "stage", ri: "kit", kind: "liza", colour: "Ivory", qty: 12.5, tier: "old", inKit: true }] };
    const need = fabricNeedOf(eo({ fabricPlan }), { inventory: [kit, { id: "B" }], eventOrders: [], settings: {}, trussInv });
    expect(need.liza).toEqual([{ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }]);
  });
});

describe("the kit line itself is not a Fabric item (owner ask 2026-12-04)", () => {
  it("Deal Check: a kit carrying cloth, filed under Fabric, goes to its main part's department", async () => {
    const { kitClothHomeDept } = await import("../studio/kitFabric.js");
    const dept = (x) => ({ K: "Fabric", B: "Furniture", BAT: "Tenting", PLAIN: "Fabric" })[x.id];
    const parts = [{ ci: { id: "B" }, total: 500 }, { ci: { id: "BAT" }, total: 105 }];
    expect(kitClothHomeDept({ id: "K", kitFabric: [{ qty: 1.25 }] }, parts, dept)).toBe("Furniture");
    expect(kitClothHomeDept({ id: "PLAIN" }, parts, dept)).toBe(null); // no cloth: unchanged
    expect(kitClothHomeDept({ id: "B", kitFabric: [{ qty: 1 }] }, parts, dept)).toBe(null); // not under Fabric: unchanged
  });
  it("Dept Ops: an older event's Fabric list folds the kit's own line away (its cloth is in the Liza block)", () => {
    const pl = makeEventPlans({ sel: eo(), inventory: [kit, { id: "B" }], blocks: {}, eventOrders: null, settings: {}, trussInv });
    const lines = [{ id: "row1", invId: kit.id, name: "Buffet table Masking", qty: 10, total: 2663 }, { id: "row2", invId: "OTHER", name: "Something", qty: 1, total: 100 }];
    const { groupedLineIds } = buildFabricGroups({ entries: pl.fabricEntriesOf(), lines, fabricPlan: null, stock: trussInv });
    expect(groupedLineIds.has("row1")).toBe(true);
    expect(groupedLineIds.has("row2")).toBe(false);
  });
});
