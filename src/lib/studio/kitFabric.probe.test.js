import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { rowToItem, itemToRow } from "../inventory/adapter.js";
import { calcZoneFabricCost, looseFabricQty } from "./pricing.js";
import { calcStructCost } from "../../pages/studio/StudioApp.jsx";
import { buildDealFabricPlan } from "./dealFabricPlan.js";
import { buildFabricGroups } from "../ims/fabricGroups.js";
import { makeEventPlans } from "../ims/eventPlans.js";
import { syncKitFabricIntoZoneConfig, kitFabricRowsOfZone } from "./kitFabric.js";

// Probe tests for the kit-cloth feature (commits 5e7971f0, 6578e157).
const kitRows = [{ kind: "masking", colour: "Ivory", qty: 2.5, inKit: true, fromKit: "Buffet table Masking" }];
const trussInv = { rates: { lizaKgRate: 100, maskingPieceRate: 50, curtainPieceRate: 200 }, lizaStock: [], maskingStock: [], curtainStock: [] };

describe("adapter round trip", () => {
  it("keeps kitFabric through itemToRow -> rowToItem, and drops it when undefined", () => {
    const item = { id: "K", name: "Kit", kitFabric: [{ qty: 1.25 }] };
    const row = itemToRow(item);
    expect(row.flags.kitFabric).toEqual([{ qty: 1.25 }]);
    expect(rowToItem(row).kitFabric).toEqual([{ qty: 1.25 }]);
    const cleared = itemToRow({ ...rowToItem(row), kitFabric: undefined });
    expect("kitFabric" in cleared.flags).toBe(false);
    expect(rowToItem(cleared).kitFabric).toBeUndefined();
  });
});

describe("IMS saveEdit kitFabric expression (extracted from InventoryTab.jsx)", () => {
  const src = readFileSync(new URL("../../pages/ims/InventoryTab.jsx", import.meta.url), "utf8");
  const m = src.match(/kitFabric: (!isKit \? undefined : \(\(\) => \{ const rows = \(Array\.isArray\(f\.kitFabric\)[^\n]*?\}\)\(\)),/);
  const run = (kf, isKit = true) => new Function("f", "isKit", `return ${m[1]};`)({ kitFabric: kf }, isKit);
  it("is found", () => expect(m).toBeTruthy());
  it("an item no longer a kit drops its cloth", () => expect(run([{ qty: "1.25" }], false)).toBeUndefined());
  it("'1.25' -> [{qty:1.25}]; '' / 0 / [] -> undefined", () => {
    expect(run([{ qty: "1.25" }])).toEqual([{ qty: 1.25 }]);
    expect(run([{ qty: "" }])).toBeUndefined();
    expect(run([{ qty: 0 }])).toBeUndefined();
    expect(run([])).toBeUndefined();
    expect(run([{ kind: "liza", colour: "Red", qty: "2" }])).toEqual([{ qty: 2 }]); // older kind/colour dropped
  });
});

describe("never billed", () => {
  const zc = { dims: { W: 12, L: 12, H: 12 }, trT: "box", trussQty: 1, mkOn: true, mkT: "fabric", mkWalls: { back: true } };
  it("calcZoneFabricCost identical with / without kitFabric (all kinds)", () => {
    for (const kind of ["liza", "masking", "curtain"]) {
      const withKit = { ...zc, kitFabric: [{ ...kitRows[0], kind, qty: 40 }] };
      expect(calcZoneFabricCost(withKit, trussInv, [], "moderate")).toBe(calcZoneFabricCost(zc, trussInv, [], "moderate"));
      expect(calcZoneFabricCost({ ...withKit, useNewFabric: true }, trussInv, [], "moderate")).toBe(calcZoneFabricCost({ ...zc, useNewFabric: true }, trussInv, [], "moderate"));
    }
    expect(looseFabricQty({ kitFabric: kitRows })).toEqual({ liza: 0, masking: 0, curtain: 0 });
  });
  it("calcStructCost identical with / without kitFabric (truss zone and no-truss zone)", () => {
    const rates = { trussInv };
    expect(calcStructCost("z", { ...zc, kitFabric: kitRows }, rates, false)).toEqual(calcStructCost("z", zc, rates, false));
    expect(calcStructCost("z", { kitFabric: kitRows }, rates, false)).toEqual(calcStructCost("z", {}, rates, false));
  });
});

describe("planning", () => {
  const plan = (zone) => buildDealFabricPlan({ fns: [{ zoneConfig: { buffet: zone }, enabledEls: { buffet: true } }], trussInv, libItems: [], paletteCatalogue: [] });
  it("no-truss zone: kit cloth reaches the Deal Check fabric plan under picked kind/colour", () => {
    expect(plan({ kitFabric: kitRows }).masking).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
  });
  it("FINDING: a zone whose TRUSS is FOC drops the kit cloth of a non-FOC element", () => {
    expect(plan({ trussFoc: true, kitFabric: kitRows }).masking).toEqual([]);
  });
  it("FINDING: the truss chip Repeat / masking Repeat drops kit cloth (kit elements repeat independently)", () => {
    expect(plan({ repeatCats: { truss: true }, kitFabric: kitRows }).masking).toEqual([]);
    expect(plan({ mkRep: true, kitFabric: kitRows }).masking).toEqual([]);
  });

  it("IMS eventPlans: a no-truss zone with only kit cloth becomes a Fabric entry; fabricGroups shows it at ₹0", () => {
    const sel = { id: "E", functionsDetail: [{ type: "Wedding", enabledEls: { buffet: true }, zones: { buffet: { kitFabric: kitRows } } }] };
    const pl = makeEventPlans({ sel, inventory: [], blocks: {}, eventOrders: null, settings: {}, trussInv });
    const entries = pl.fabricEntriesOf();
    expect(entries).toHaveLength(1);
    const { groups } = buildFabricGroups({ entries, lines: [], fabricPlan: null, stock: trussInv });
    const g = groups.find((x) => x.key === "masking");
    expect(g.qty).toBe(2.5);
    expect(g.amount).toBe(0);
  });

  it("FINDING (low): fabricGroups splits a shared zone-name's billed money by qty, so kit cloth in one function pulls money from the other", () => {
    const zc = { dims: { W: 12, L: 12, H: 12 }, trT: "box", trussQty: 1, mkOn: true, mkT: "fabric", mkWalls: { back: true } };
    const fab = { maskingPieces: 10, lizaKg: 0, curtainPieces: 0 };
    const entries = [
      { fi: 0, zk: "stage", ri: 0, zLabel: "Stage", fab, row: zc },
      { fi: 1, zk: "stage", ri: 0, zLabel: "Stage", fab, row: { ...zc, kitFabric: [{ ...kitRows[0], qty: 10 }] } },
    ];
    const lines = [{ id: 1, name: "Wall Masking (Old)", sub: "pc · stage", qty: 20, total: 1000 }];
    const { groups } = buildFabricGroups({ entries, lines, stock: trussInv, multiFn: true });
    const g = groups.find((x) => x.key === "masking");
    const amt = Object.fromEntries(g.zones.map((z) => [z.fi, z.amount]));
    expect(amt[0] + amt[1]).toBe(1000); // total unchanged
    expect(amt[1]).toBeGreaterThan(amt[0]); // but split skewed toward the function with unbilled kit cloth
  });
});

describe("sync edge cases", () => {
  const kit = { id: "K", name: "Kit", kitFabric: [{ qty: 1.25 }] };
  it("creates a zone config for a zone that only has elements; removing the element leaves {} behind", () => {
    const zc1 = syncKitFabricIntoZoneConfig({}, { buffet: [{ invId: "K", qty: 1 }] }, [kit]);
    expect(zc1.buffet.kitFabric[0].qty).toBe(1.25);
    expect(syncKitFabricIntoZoneConfig(zc1, { buffet: [] }, [kit]).buffet).toEqual({});
  });
  it("inventory without the kit (deleted item) clears the rows", () => {
    const zc1 = syncKitFabricIntoZoneConfig({}, { buffet: [{ invId: "K", qty: 1 }] }, [kit]);
    expect(syncKitFabricIntoZoneConfig(zc1, { buffet: [{ invId: "K", qty: 1 }] }, [{ id: "other" }]).buffet.kitFabric).toBeUndefined();
  });
  it("colour picked for one kind is dropped on kind switch; default colour only applies to the default kind", () => {
    const k2 = { id: "K", name: "Kit", kitFabric: [{ kind: "masking", colour: "Ivory", qty: 1 }] };
    expect(kitFabricRowsOfZone([{ invId: "K", qty: 1, kitFabricKind: { 0: "liza" }, kitFabricColour: { 0: "" } }], [k2])[0]).toMatchObject({ kind: "liza", colour: "" });
  });
});
