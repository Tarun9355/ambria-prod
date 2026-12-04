import { describe, it, expect } from "vitest";
import { kitFabricOf, kitFabricRowsOfZone, kitFabricPartsOf, syncKitFabricIntoZoneConfig } from "./kitFabric.js";
import { looseFabricQty, looseFabricRows } from "./pricing.js";
import { buildDealFabricPlan } from "./dealFabricPlan.js";

// Owner ask 2026-12-04: "Buffet table Masking" kit takes 1.25 kg of masking cloth from Fabric Stock; Studio picks the
// colour; counted in Fabric Stock / planning; NOT priced ("Rate mein shamil").
const masking = { id: "FUR-01231", name: "Buffet table Masking", subItems: [{ itemId: "B", qty: 1 }], kitFabric: [{ kind: "liza", colour: "Ivory", qty: 1.25 }] };
const table = { id: "B", name: "Buffee Table" };
const buffetSet = { id: "SET", name: "Buffet set", subItems: [{ itemId: "FUR-01231", qty: 2 }] };
const inv = [masking, table, buffetSet];

describe("kit cloth from Fabric Stock", () => {
  it("cleans the kit's own parts: IMS sets only the qty (kg); always Liza, whatever kind an older row stored", () => {
    expect(kitFabricOf({ kitFabric: [{ qty: "1.25" }, { kind: "masking", qty: 2 }, { qty: 0 }] })).toEqual([{ kind: "liza", colour: "", qty: 1.25 }, { kind: "liza", colour: "", qty: 2 }]);
    expect(kitFabricOf(null)).toEqual([]);
  });
  it("owner ask 2026-12-04: always Liza - only the colour is picked; an old Masking / Curtain pick is ignored with its colour", () => {
    const kit = { id: "K", name: "Buffet table Masking", kitFabric: [{ qty: 1.25 }] };
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 2 }], [kit])).toEqual([{ kind: "liza", colour: "", qty: 2.5, inKit: true, fromKit: "Buffet table Masking", kitIds: ["K"] }]);
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 2, kitFabricKind: { 0: "liza" }, kitFabricColour: { 0: "Ivory" } }], [kit])).toEqual([{ kind: "liza", colour: "Ivory", qty: 2.5, inKit: true, fromKit: "Buffet table Masking", kitIds: ["K"] }]);
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 2, kitFabricColour: { 0: "Ivory" } }], [kit])[0]).toMatchObject({ kind: "liza", colour: "Ivory" });
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 1, kitFabricKind: { 0: "curtain" }, kitFabricColour: { 0: "Maroon" } }], [kit])[0]).toMatchObject({ kind: "liza", colour: "" });
  });
  it("× element qty, the salesperson's colour wins over the default, merged by kind + colour", () => {
    const rows = kitFabricRowsOfZone([
      { invId: "FUR-01231", qty: 4 },
      { invId: "FUR-01231", qty: 2, kitFabricColour: { 0: "Gold" } },
      { invId: "FUR-01231", qty: 1 },
    ], inv);
    expect(rows).toEqual([
      { kind: "liza", colour: "Ivory", qty: 6.25, inKit: true, fromKit: "Buffet table Masking", kitIds: ["FUR-01231"] },
      { kind: "liza", colour: "Gold", qty: 2.5, inKit: true, fromKit: "Buffet table Masking", kitIds: ["FUR-01231"] },
    ]);
  });
  it("skips FOC and qty 0, and items without cloth", () => {
    expect(kitFabricRowsOfZone([{ invId: "FUR-01231", qty: 3, foc: true }, { invId: "FUR-01231", qty: 0 }, { invId: "B", qty: 5 }], inv)).toEqual([]);
  });
  it("a kit nested inside another kit brings its cloth (× the part qty); a cycle does not loop", () => {
    const byId = new Map(inv.map((i) => [i.id, i]));
    expect(kitFabricPartsOf(buffetSet, byId)).toEqual([{ kind: "liza", colour: "Ivory", qty: 2.5, kitName: "Buffet table Masking" }]);
    const a = { id: "A", subItems: [{ itemId: "C", qty: 1 }], kitFabric: [{ kind: "liza", qty: 1 }] }, c = { id: "C", subItems: [{ itemId: "A", qty: 1 }] };
    expect(kitFabricPartsOf(a, new Map([["A", a], ["C", c]]))).toHaveLength(1);
    expect(kitFabricRowsOfZone([{ invId: "SET", qty: 3 }], inv)[0].qty).toBe(7.5);
  });
  it("a deal's own kit parts (kitOverrides) stand in for the kit's", () => {
    expect(kitFabricRowsOfZone([{ invId: "SET", qty: 1, kitOverrides: [{ itemId: "FUR-01231", qty: 1 }] }], inv)[0].qty).toBe(1.25);
  });
  it("sync writes zoneConfig[zone].kitCloth, returns the same object when nothing changed, clears when the kit goes", () => {
    const zc0 = { stage: { trT: "box" } };
    const zc1 = syncKitFabricIntoZoneConfig(zc0, { stage: [{ invId: "FUR-01231", qty: 2 }] }, inv);
    expect(zc1.stage.kitCloth[0].qty).toBe(2.5);
    expect(zc1.stage.trT).toBe("box");
    expect(syncKitFabricIntoZoneConfig(zc1, { stage: [{ invId: "FUR-01231", qty: 2 }] }, inv)).toBe(zc1);
    const zc2 = syncKitFabricIntoZoneConfig(zc1, { stage: [] }, inv);
    expect(zc2.stage).toEqual({ trT: "box" });
    expect(syncKitFabricIntoZoneConfig(zc0, {}, inv)).toBe(zc0);
  });
});

describe("counted in planning, not priced", () => {
  const zone = { kitCloth: [{ kind: "liza", colour: "Ivory", qty: 2.5, inKit: true }], elLooseFabric: [{ kind: "liza", colour: "Red", qty: 3 }] };
  it("not a loose-fabric row (never billed, read by the plans as its own entry); looseFabricQty unchanged", () => {
    expect(looseFabricRows(zone)).toHaveLength(1);
    expect(looseFabricQty(zone).liza).toBe(3);
  });
  it("Deal Check's fabric plan (pushed to IMS) asks Fabric Stock for it under the picked colour", () => {
    const plan = buildDealFabricPlan({ fns: [{ zoneConfig: { buffet: { kitCloth: [{ kind: "liza", colour: "Ivory", qty: 2.5, inKit: true }] } }, enabledEls: { buffet: true } }], trussInv: { rates: {}, lizaStock: [], maskingStock: [], curtainStock: [] }, libItems: [], paletteCatalogue: [] });
    expect(plan.liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
  });
});

describe("worked out when read, never saved into the deal", () => {
  const kit = { id: "K", name: "Buffet table Masking", subItems: [{ itemId: "B", qty: 1 }], kitFabric: [{ qty: 1.25 }] };
  const fnsStudio = [{ zoneConfig: { buffet: {} }, zoneElements: { buffet: [{ invId: "K", qty: 2, kitFabricKind: { 0: "liza" }, kitFabricColour: { 0: "Ivory" } }] }, enabledEls: { buffet: true } }];
  const tInv = { rates: {}, lizaStock: [], maskingStock: [], curtainStock: [] };
  it("Deal Check's fabric plan counts a kit's cloth from the elements + inventory (an old deal with nothing saved too)", () => {
    const plan = buildDealFabricPlan({ fns: fnsStudio, trussInv: tInv, libItems: [], paletteCatalogue: [], inventory: [kit] });
    expect(plan.liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
    expect(fnsStudio[0].zoneConfig.buffet.kitCloth).toBeUndefined(); // the deal itself is not written
  });
  it("no inventory loaded: the functions come back untouched", async () => {
    const { withKitFabricFns, withKitFabricEvent } = await import("./kitFabric.js");
    expect(withKitFabricFns(fnsStudio, [])).toBe(fnsStudio);
    const sel = { functionsDetail: [{ zones: { buffet: {} }, elements: { buffet: [{ invId: "K", qty: 1 }] } }] };
    expect(withKitFabricEvent(sel, [kit]).functionsDetail[0].zones.buffet.kitCloth[0].qty).toBe(1.25);
    expect(sel.functionsDetail[0].zones.buffet.kitCloth).toBeUndefined();
  });
  it("Studio no longer writes zoneConfig.kitFabric (that marked booked deals as edited)", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8")).not.toContain("syncKitFabricIntoZoneConfig");
  });
});
