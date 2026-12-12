import { describe, it, expect } from "vitest";
import { kitDefaultColour, kitFabricRowsOfZone } from "./kitFabric.js";
import { buildDealFabricPlan } from "./dealFabricPlan.js";
import { makeEventPlans } from "../ims/eventPlans.js";

// Owner ask 2026-12-05: Buffet Table Masking always Liza; its colour auto-picked from the function's Master (Fabric Palette)
// Liza colours - with two, either one.
const lizaStock = [{ colour: "Ivory", stockKg: 40 }, { colour: "Dusty Rose", stockKg: 20 }, { colour: "Hidden Gold", stockKg: 9, hideInBuild: true }];
const kit = { id: "K", name: "Buffet table Masking", subItems: [{ itemId: "B", qty: 1 }], kitFabric: [{ qty: 1.25 }] };
const trussInv = { rates: {}, lizaStock, maskingStock: [], curtainStock: [] };

describe("kit cloth default colour from the Master palette", () => {
  it("the first Master colour used for Liza, as Liza stock names it", () => {
    expect(kitDefaultColour("Ivory, Gold", [], lizaStock)).toBe("Ivory");
    expect(kitDefaultColour("rose, Ivory", [], lizaStock)).toBe("Dusty Rose"); // fuzzy, stock's own name
    expect(kitDefaultColour("Teal, Ivory", [], lizaStock)).toBe("Ivory"); // Teal not in Liza stock -> the next one
  });
  it("nothing when there is no usable Master Liza colour", () => {
    expect(kitDefaultColour("", [], lizaStock)).toBe("");
    expect(kitDefaultColour("Custom", [], lizaStock)).toBe("");
    expect(kitDefaultColour("Ivory", [], [])).toBe("");
  });
  it("same pick as the truss's own Liza: the exact colour name first, else the matching stock colour with the most stock (a Build-hidden row too)", () => {
    expect(kitDefaultColour("Gold", [], [{ colour: "Gold", stockKg: 5 }, { colour: "Rose Gold", stockKg: 40 }])).toBe("Gold"); // exact first (2026-12-12)
    expect(kitDefaultColour("Gold", [], [{ colour: "Old Gold", stockKg: 5 }, { colour: "Rose Gold", stockKg: 40 }])).toBe("Rose Gold"); // no exact: most stock
    expect(kitDefaultColour("Hidden Gold", [], lizaStock)).toBe("Hidden Gold");
  });
  it("a palette name that is also a preset is not swapped for the preset's colours (owner rule 2026-12-07)", () => {
    expect(kitDefaultColour("Wedding Whites", [{ name: "Wedding Whites", anchorColours: ["Ivory"] }], lizaStock)).toBe(kitDefaultColour("Wedding Whites", [], lizaStock));
  });
  it("the salesperson's pick wins over the Master colour", () => {
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 2 }], [kit], "Ivory")[0]).toMatchObject({ kind: "liza", colour: "Ivory", qty: 2.5 });
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 2, kitFabricColour: { 0: "Dusty Rose" } }], [kit], "Ivory")[0].colour).toBe("Dusty Rose");
  });
  it("Deal Check's fabric plan uses the function's Master colour", () => {
    const fns = [{ fnPalette: "Ivory, Teal", zoneConfig: {}, enabledEls: { buffet: true }, zoneElements: { buffet: [{ invId: "K", qty: 4 }] } }];
    expect(buildDealFabricPlan({ fns, trussInv, libItems: [], paletteCatalogue: [], inventory: [kit] }).liza).toEqual([{ colour: "Ivory", qty: 5, qtyOld: 5, qtyNew: 0 }]);
  });
  it("IMS reads the same Master colour off the event (functionsDetail[].fabricPalette)", () => {
    const sel = { id: "E", functionsDetail: [{ type: "Wedding", fabricPalette: "Dusty Rose", enabledEls: { buffet: true }, zones: {}, elements: { buffet: [{ invId: "K", qty: 2 }] } }] };
    const e = makeEventPlans({ sel, inventory: [kit], blocks: {}, eventOrders: null, settings: {}, trussInv }).fabricEntriesOf()[0];
    expect(e.row.looseFabric[0]).toMatchObject({ colour: "Dusty Rose", qty: 2.5 });
  });
});
