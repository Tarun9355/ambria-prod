import { describe, it, expect } from "vitest";
import { buildFabricGroups, foldFabricLines } from "./fabricGroups.js";
import { makeEventPlans } from "./eventPlans.js";
import { fabricNeedOf } from "./fabricNeed.js";
import { buildDealFabricPlan } from "../studio/dealFabricPlan.js";
import { kitClothHomeDept, kitFabricRowsOfZone, withKitFabricFns } from "../studio/kitFabric.js";
import { calcZoneFabric } from "../studio/pricing.js";
import { INIT_TRUSS_INV } from "./constants.js";

// Testing-agent probes 2026-12-04 for the kit-cloth feature (5e7971f0..7bc5504e) + typed-size ceiling (5c17f88a).
// "FIXED:" tests were "BUG:" / "LOW:" probes, now asserting the fixed behaviour.

const kit = { id: "KIT", name: "Buffet table Masking", category: "Fabric", subItems: [{ itemId: "TBL", qty: 1 }, { itemId: "BAT", qty: 15 }], kitFabric: [{ qty: 1.25 }] };
const inv = [kit, { id: "TBL", name: "Buffee Table", category: "Furniture" }, { id: "BAT", name: "Batta", category: "Tenting" }];
const trussInv = { rates: { lizaKgRate: 100 }, lizaStock: [{ colour: "Ivory", stockKg: 50, photo: "i.jpg" }, { colour: "Red", stockKg: 50 }], maskingStock: [], curtainStock: [] };
const kitEl = (extra = {}) => ({ invId: "KIT", name: kit.name, qty: 10, kitFabricColour: { 0: "Ivory" }, ...extra });
// A truss entry (Liza 20 kg, no colour saved) + the kit entry, as eventPlans builds them.
const trussEntry = (fi = 0) => ({ fi, zk: "stage", ri: 0, zLabel: "Stage", fnLabel: "Wedding", fab: { lizaKg: 20, curtainPieces: 0, maskingPieces: 0 }, row: {} });
const kitEntry = (fi = 0, colour = "Ivory", qty = 12.5) => ({ fi, zk: "stage", ri: "kit", kit: true, zLabel: "Stage", fnLabel: "Wedding", fab: { lizaKg: 0, curtainPieces: 0, maskingPieces: 0 },
  row: { looseFabric: [{ kind: "liza", colour, qty, inKit: true, fromKit: kit.name, kitIds: ["KIT"] }] } });
const liza = (r) => r.groups.find((g) => g.key === "liza");

describe("kit cloth - basic paths OK", () => {
  it("Deal Check plan: 10 kits x 1.25 = 12.5 -> Ivory 13 old, row ri 'kit'; FOC kit element skipped", () => {
    const fns = [{ zoneConfig: {}, enabledEls: { stage: true }, zoneElements: { stage: [kitEl(), kitEl({ foc: true })] } }];
    const p = buildDealFabricPlan({ fns, trussInv, libItems: [], paletteCatalogue: [], inventory: inv });
    expect(p.liza).toEqual([{ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }]);
    expect(p.rows).toEqual([{ fi: 0, zk: "stage", ri: "kit", kind: "liza", colour: "Ivory", qty: 12.5, tier: "old", inKit: true }]);
  });
  it("disabled zone: no kit cloth (Deal Check and IMS agree)", () => {
    const fns = [{ zoneConfig: {}, enabledEls: { stage: false }, zoneElements: { stage: [kitEl()] } }];
    expect(buildDealFabricPlan({ fns, trussInv, libItems: [], paletteCatalogue: [], inventory: inv }).liza).toEqual([]);
    const sel = { id: "E", functionsDetail: [{ enabledEls: { stage: false }, zones: {}, elements: { stage: [kitEl()] } }] };
    expect(makeEventPlans({ sel, inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv }).fabricEntriesOf()).toEqual([]);
  });
  it("no inventory loaded: functions untouched (same object)", () => {
    const fns = [{ zoneConfig: {}, zoneElements: { stage: [kitEl()] } }];
    expect(withKitFabricFns(fns, [])).toBe(fns);
  });
  it("old element picked under Masking/Curtain: colour not reused -> unassigned until re-picked; Liza pick is kept", () => {
    expect(kitFabricRowsOfZone([kitEl({ kitFabricKind: { 0: "masking" }, kitFabricColour: { 0: "Red" } })], inv)[0]).toMatchObject({ kind: "liza", colour: "" });
    expect(kitFabricRowsOfZone([kitEl({ kitFabricKind: { 0: "liza" }, kitFabricColour: { 0: "Red" } })], inv)[0]).toMatchObject({ kind: "liza", colour: "Red" });
  });
  it("live palette path: kit cloth counted once, as old", () => {
    const r = buildFabricGroups({ entries: [kitEntry()], lines: [], fabricPlan: null, stock: trussInv, fnPalettes: { 0: "Ivory" } });
    expect(liza(r).colours).toEqual([expect.objectContaining({ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 })]);
  });
  it("onlyFi: another function's kit cloth is not added to this function's colours", () => {
    const r = buildFabricGroups({ entries: [kitEntry(1)], lines: [], fabricPlan: { liza: [], rows: [] }, stock: trussInv, onlyFi: 0 });
    expect(liza(r)).toBeUndefined();
  });
  it("kitClothHomeDept: Buffet table Masking -> Furniture; component Batta stays Tenting (its own dept)", () => {
    const deptOf = (x) => x.category;
    const comps = [{ ci: inv[1], total: 500 }, { ci: inv[2], total: 15 * 7 }];
    expect(kitClothHomeDept(kit, comps, deptOf)).toBe("Furniture");
  });
  it("real kit (owner check 2026-12-05): Buffee Table ₹50 x1 vs Batta ₹7 x15 (₹105) -> Furniture, by rate per piece, not Tenting by total", () => {
    const deptOf = (x) => x.category;
    const comps = [{ ci: inv[1], unit: 50, qty: 1, total: 50 }, { ci: inv[2], unit: 7, qty: 15, total: 105 }];
    expect(kitClothHomeDept(kit, comps, deptOf)).toBe("Furniture");
  });
});

describe("kit cloth - problems found", () => {
  it("FIXED: no recorded colour for the truss Liza + kit cloth -> pull keeps the whole fresh total (truss 20 + kit 12.5)", () => {
    const entries = [trussEntry(), kitEntry()];
    // without the kit: colours [] -> pull = fresh total (20), load list 'Liza Fabric 20'
    const before = liza(buildFabricGroups({ entries: [trussEntry()], lines: [], fabricPlan: null, stock: trussInv }));
    expect(before.colours).toEqual([]);
    expect(before.pullQty).toBe(20);
    const g = liza(buildFabricGroups({ entries, lines: [], fabricPlan: null, stock: trussInv }));
    expect(g.freshQty).toBe(32.5);
    expect(g.colours).toEqual([]);
    expect(g.pullQty).toBe(32.5);
    const folded = foldFabricLines([{ id: "l1", name: "Liza Fabric (Old)", sub: "kg · stage", qty: 20, total: 2000 }], [g]);
    expect(folded.map((l) => l.name)).not.toContain("Liza Fabric - Ivory 13");
  });
  it("FIXED: same on an event whose recorded plan predates the truss Liza (stale fabricPlan with no liza colours)", () => {
    const g = liza(buildFabricGroups({ entries: [trussEntry(), kitEntry()], lines: [], fabricPlan: { liza: [], masking: [], curtain: [], rows: [] }, stock: trussInv }));
    expect(g.pullQty).toBe(32.5);
  });
  it("FIXED: mixed live / recorded functions on a pre-kit record: the live function's kit cloth is added", () => {
    // fn0 has a live palette (Build synced), fn1 does not -> allLive false -> recorded path; kitExtra only collects non-live entries
    const fabricPlan = { liza: [{ colour: "Red", qty: 20, qtyOld: 20, qtyNew: 0 }], masking: [], curtain: [], rows: [{ fi: 1, zk: "stage", ri: 0, kind: "liza", colour: "Red", qty: 20, tier: "old" }] };
    const g = liza(buildFabricGroups({ entries: [kitEntry(0), trussEntry(1)], lines: [], fabricPlan, stock: trussInv, multiFn: true, fnPalettes: { 0: "Ivory" } }));
    expect(g.zones.find((z) => /kit cloth/.test(z.name)).qty).toBe(12.5); // the card shows it ...
    expect(g.colours.map((c) => c.colour).sort()).toEqual(["Ivory", "Red"]); // ... and Ivory is pulled / bought
  });
  it("FIXED: a plan Deal Check recorded while 76d34fdd was live (kit cloth under the zone row ri 0) is not counted twice", () => {
    const fabricPlan = { liza: [{ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }], masking: [], curtain: [], rows: [{ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", qty: 12.5, tier: "old" }] };
    const sel = { id: "E", fabricPlan, functionsDetail: [{ type: "Wedding", enabledEls: { stage: true }, zones: { stage: {} }, elements: { stage: [kitEl()] } }] };
    const need = fabricNeedOf(sel, { inventory: inv, eventOrders: [], settings: {}, trussInv });
    expect(need.liza).toEqual([{ colour: "Ivory", qty: 13, qtyOld: 13, qtyNew: 0 }]);
  });
  it("FIXED: pre-kit record + kit cloth in the same colour is rounded up once (ceil(a+b))", () => {
    // recorded Ivory 10.2 kg -> stored 11; + kit 12.5 -> 24, while ceil(10.2 + 12.5) = 23
    const fabricPlan = { liza: [{ colour: "Ivory", qty: 11, qtyOld: 11, qtyNew: 0 }], masking: [], curtain: [], rows: [{ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", qty: 10.2, tier: "old" }] };
    const g = liza(buildFabricGroups({ entries: [{ ...trussEntry(), fab: { lizaKg: 10.2 } }, kitEntry()], lines: [], fabricPlan, stock: trussInv }));
    expect(g.colours[0]).toMatchObject({ colour: "Ivory", qty: 23 });
  });
  it("FIXED: Fabric list keeps a cloth kit's line Deal Check kept under Fabric", () => {
    const fabKit = { ...kit, id: "FK", subItems: [{ itemId: "DRAPE", qty: 1 }] };
    const comps = [{ ci: { id: "DRAPE", category: "Fabric" }, total: 900 }];
    expect(kitClothHomeDept(fabKit, comps, (x) => x.category)).toBe(null); // Deal Check files it under Fabric
    const e = kitEntry(); e.row.looseFabric[0].kitIds = ["FK"];
    const { groupedLineIds } = buildFabricGroups({ entries: [e], lines: [{ id: "row1", invId: "FK", name: "Fabric kit", total: 5000 }], stock: trussInv });
    expect(groupedLineIds.has("row1")).toBe(false);
  });
  it("FIXED: a parent kit holding a cloth kit inside keeps its Fabric line", () => {
    const parent = { id: "P", name: "Buffet counter set", category: "Fabric", subItems: [{ itemId: "KIT", qty: 2 }] };
    const rows = kitFabricRowsOfZone([{ invId: "P", qty: 1 }], [...inv, parent]);
    expect(rows[0]).toMatchObject({ qty: 2.5, kitIds: ["P"] });
    expect(kitClothHomeDept(parent, [{ ci: kit, total: 100 }], (x) => x.category)).toBe(null); // parent has no own kitFabric
    const e = { ...kitEntry(), row: { looseFabric: rows } };
    const { groupedLineIds } = buildFabricGroups({ entries: [e], lines: [{ id: "p1", invId: "P", name: parent.name, total: 3000 }], stock: trussInv });
    expect(groupedLineIds.has("p1")).toBe(false);
  });
});

describe("ceiling drape on typed L x W (5c17f88a)", () => {
  const ti = { ...INIT_TRUSS_INV, fabricFactors: { kgPerRftWrap: 0.04, kgPerSqftDense: 0.026667, kgPerSqftModerate: 0.013333, kgPerSqftMinimum: 0.006667 } };
  it("half box / U truss: no ceiling at all", () => {
    expect(calcZoneFabric({ trT: "u", dims: { W: 24, H: 12 } }, ti, "dense").lizaCeilingKg).toBe(0);
  });
  it("custom ceiling: no ceiling Liza", () => {
    expect(calcZoneFabric({ trT: "box", customCeilingItemId: "X", dims: { L: 24, W: 10, H: 12 } }, ti, "dense").lizaCeilingKg).toBe(0);
  });
  it("front extension does not change the ceiling; trussQty scales it", () => {
    const base = calcZoneFabric({ trT: "box", dims: { L: 24, W: 10, H: 12 } }, ti, "dense").lizaCeilingKg;
    expect(calcZoneFabric({ trT: "box", trussFrontExt: 6, dims: { L: 24, W: 10, H: 12 } }, ti, "dense").lizaCeilingKg).toBe(base);
    expect(calcZoneFabric({ trT: "box", trussQty: 3, dims: { L: 24, W: 10, H: 12 } }, ti, "dense").lizaCeilingKg).toBeCloseTo(base * 3, 2);
  });
  it("string dims typed as text work ('24', '10')", () => {
    expect(calcZoneFabric({ trT: "box", dims: { L: "24", W: "10", H: "12" } }, ti, "dense").lizaCeilingKg).toBe(6.41);
  });
  it("legacy guard: a zone whose recorded row holds only its own truss fabric still gets the kit cloth added", () => {
    const fabricPlan = { liza: [{ colour: "Ivory", qty: 20, qtyOld: 20, qtyNew: 0 }], masking: [], curtain: [], rows: [{ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", qty: 20, tier: "old" }] };
    expect(liza(buildFabricGroups({ entries: [trussEntry(), kitEntry()], lines: [], fabricPlan, stock: trussInv })).colours[0]).toMatchObject({ colour: "Ivory", qty: 33 });
    const legacy = { ...fabricPlan, liza: [{ colour: "Ivory", qty: 33, qtyOld: 33, qtyNew: 0 }], rows: [{ ...fabricPlan.rows[0], qty: 32.5 }] };
    expect(liza(buildFabricGroups({ entries: [trussEntry(), kitEntry()], lines: [], fabricPlan: legacy, stock: trussInv })).colours[0]).toMatchObject({ colour: "Ivory", qty: 33 });
  });
});
