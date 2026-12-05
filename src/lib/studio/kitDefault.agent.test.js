import { describe, it, expect } from "vitest";
import { kitDefaultColour, kitFabricRowsOfZone, withKitFabricFns, withKitFabricEvent } from "./kitFabric.js";
import { buildDealFabricPlan } from "./dealFabricPlan.js";
import { resolveFabricAllocation, anchorsForPaletteByMaterial, fabricAnchorsForRow, expandFabricPalette } from "./pricing.js";
import { makeEventPlans } from "../ims/eventPlans.js";
import { buildFabricGroups } from "../ims/fabricGroups.js";
import { fabricNeedOf } from "../ims/fabricNeed.js";

// Testing-agent probes 2026-12-05 for 1c8a1439 (kit cloth colour defaults to the function's Master Fabric Palette Liza colour).
// "FIXED:" tests were "BUG:" probes, now asserting the fixed behaviour; "KNOWN:" still asserts a known low issue.

const kit = { id: "K", name: "Buffet table Masking", subItems: [{ itemId: "B", qty: 1 }], kitFabric: [{ qty: 1.25 }] };
const tbl = { id: "B", name: "Buffee Table" };
const inv = [kit, tbl];
const lizaStock = [{ colour: "Ivory", stockKg: 40 }, { colour: "Gold", stockKg: 30 }, { colour: "Off White", stockKg: 25 }, { colour: "Dusty Rose", stockKg: 20 }];
const trussInv = { rates: {}, lizaStock, maskingStock: [], curtainStock: [] };

// The three places that decide the colour, for ONE function holding `els` in zone "buffet" with Master palette `palette`.
const studioBuild = (palette, catalogue = []) => kitDefaultColour(palette || "", catalogue, lizaStock); // StudioBuild.jsx:6058 (clientPalette || "")
const dealCheck = (palette, els, catalogue = [], ti = trussInv) =>
  buildDealFabricPlan({ fns: [{ fnPalette: palette || "Custom", zoneConfig: {}, enabledEls: { buffet: true }, zoneElements: { buffet: els } }], trussInv: ti, libItems: [], paletteCatalogue: catalogue, inventory: inv });
const imsSel = (palette, els, extra = {}) => ({ id: "E", functionsDetail: [{ type: "Wedding", fabricPalette: palette, fabricPaletteLive: true, enabledEls: { buffet: true }, zones: {}, elements: { buffet: els } }], ...extra });
const ims = (palette, els) => makeEventPlans({ sel: imsSel(palette, els), inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv }).fabricEntriesOf();
const el = (x = {}) => ({ invId: "K", qty: 2, ...x });

describe("OK: Studio Build / Deal Check / IMS agree", () => {
  it.each([
    ["Ivory, Gold", "Ivory"],
    ["  ivory , gold ", "Ivory"], // whitespace / case -> the stock's own name
    ["Gold:C, Ivory:L", "Ivory"], // Gold reserved for curtains only
    ["Gold:LM, Ivory", "Gold"],
    ["Ivory:60, Gold:40", "Ivory"], // a ratio string: "60" carries no material letter -> every material
    ["Teal, Rose", "Dusty Rose"], // Teal not stocked; fuzzy -> stock name
  ])("palette %j -> %j everywhere", (palette, want) => {
    expect(studioBuild(palette)).toBe(want);
    expect(dealCheck(palette, [el()]).liza).toEqual([{ colour: want, qty: 3, qtyOld: 3, qtyNew: 0 }]);
    expect(ims(palette, [el()])[0].row.looseFabric[0]).toMatchObject({ colour: want, qty: 2.5 });
  });

  it("Custom / empty / no Liza-tagged colour: no default, the IMS kit part colour stands (all three)", () => {
    const kitC = { ...kit, kitFabric: [{ qty: 1.25, colour: "Gold" }] };
    for (const palette of ["Custom", "", "Ivory:C"]) {
      expect(studioBuild(palette)).toBe("");
      const p = buildDealFabricPlan({ fns: [{ fnPalette: palette || "Custom", zoneConfig: {}, enabledEls: { buffet: true }, zoneElements: { buffet: [el()] } }], trussInv, libItems: [], paletteCatalogue: [], inventory: [kitC, tbl] });
      expect(p.liza[0].colour).toBe("Gold");
      const e = makeEventPlans({ sel: imsSel(palette, [el()]), inventory: [kitC, tbl], blocks: {}, eventOrders: null, settings: {}, trussInv }).fabricEntriesOf();
      expect(e[0].row.looseFabric[0].colour).toBe("Gold");
    }
  });

  it("salesperson pick beats Master; Master beats the IMS part colour", () => {
    const kitC = { ...kit, kitFabric: [{ qty: 1.25, colour: "Gold" }] };
    expect(kitFabricRowsOfZone([el({ kitFabricColour: { 0: "Dusty Rose" } })], [kitC, tbl], "Ivory")[0].colour).toBe("Dusty Rose");
    expect(kitFabricRowsOfZone([el({ kitFabricColour: { 0: "  " } })], [kitC, tbl], "Ivory")[0].colour).toBe("Ivory");
    expect(kitFabricRowsOfZone([el()], [kitC, tbl], "")[0].colour).toBe("Gold");
  });

  it("old element with kitFabricKind 'masking' + a masking colour -> Master default (else part colour), not the old colour", () => {
    const old = el({ kitFabricKind: { 0: "masking" }, kitFabricColour: { 0: "Red" } });
    expect(kitFabricRowsOfZone([old], inv, "Ivory")[0].colour).toBe("Ivory");
    expect(kitFabricRowsOfZone([old], [{ ...kit, kitFabric: [{ qty: 1.25, colour: "Gold" }] }, tbl], "")[0].colour).toBe("Gold");
    expect(kitFabricRowsOfZone([old], inv, "")[0].colour).toBe("");
  });

  it("two functions with different palettes each get their own Master colour (Deal Check + IMS)", () => {
    const fns = [
      { fnPalette: "Ivory", zoneConfig: {}, enabledEls: { buffet: true }, zoneElements: { buffet: [el()] } },
      { fnPalette: "Dusty Rose", zoneConfig: {}, enabledEls: { buffet: true }, zoneElements: { buffet: [el({ qty: 4 })] } },
    ];
    const p = buildDealFabricPlan({ fns, trussInv, libItems: [], paletteCatalogue: [], inventory: inv });
    expect(p.rows.map((r) => [r.fi, r.colour, r.qty])).toEqual([[0, "Ivory", 2.5], [1, "Dusty Rose", 5]]);
    const sel = { id: "E", functionsDetail: fns.map((f) => ({ fabricPalette: f.fnPalette, fabricPaletteLive: true, enabledEls: f.enabledEls, zones: {}, elements: f.zoneElements })) };
    const e = makeEventPlans({ sel, inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv }).fabricEntriesOf();
    expect(e.map((x) => [x.fi, x.row.looseFabric[0].colour])).toEqual([[0, "Ivory"], [1, "Dusty Rose"]]);
  });

  it("FOC element / qty 0 skipped; nested kit's cloth takes the default too; no inventory -> untouched", () => {
    expect(kitFabricRowsOfZone([el({ foc: true }), el({ qty: 0 })], inv, "Ivory")).toEqual([]);
    const outer = { id: "O", name: "Outer", subItems: [{ itemId: "K", qty: 2 }] };
    expect(kitFabricRowsOfZone([{ invId: "O", qty: 1 }], [outer, ...inv], "Ivory")[0]).toMatchObject({ colour: "Ivory", qty: 2.5 });
    const fns = [{ zoneConfig: {}, zoneElements: { buffet: [el()] }, fnPalette: "Ivory" }];
    expect(withKitFabricFns(fns, [], "zoneConfig", "zoneElements", () => "Ivory")).toBe(fns);
    const sel = imsSel("Ivory", [el()]);
    expect(withKitFabricEvent(sel, null, lizaStock)).toBe(sel);
  });

  it("a hideInBuild Liza row counts for the default, as it does for the truss's own Liza", () => {
    expect(kitDefaultColour("Gold, Ivory", [], [{ colour: "Gold", stockKg: 9, hideInBuild: true }, { colour: "Ivory", stockKg: 1 }])).toBe("Gold");
  });

  it("no crash: null / odd stock + palette shapes; preset anchorColours as {name,pct} objects", () => {
    expect(kitDefaultColour("Ivory", [], null)).toBe("");
    expect(kitDefaultColour("Ivory", null, [{ colour: null }, null, { colour: 5 }])).toBe("");
    expect(kitDefaultColour(42, [], lizaStock)).toBe("");
    expect(kitDefaultColour({}, [], lizaStock)).toBe("");
    expect(kitDefaultColour(["Gold"], [], lizaStock)).toBe("Gold"); // String(["Gold"]) -> "Gold"
    expect(kitDefaultColour("P", [{ name: "P", anchorColours: [{ name: "Gold", pct: 60 }, null, { name: "Ivory", pct: 40 }] }], lizaStock)).toBe("Gold");
    expect(makeEventPlans({ sel: imsSel("Ivory", [el()]), inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv: null }).fabricEntriesOf()[0].row.looseFabric[0].colour).toBe("");
  });
});

describe("OK: deals Deal Check recorded BEFORE the Master default (ri 'kit', colour '(unassigned)')", () => {
  const recordedOld = { liza: [{ colour: "(unassigned)", qty: 3, qtyOld: 3, qtyNew: 0 }], rows: [{ fi: 0, zk: "buffet", ri: "kit", kind: "liza", colour: "(unassigned)", qty: 2.5, tier: "old", inKit: true }] };
  it("live palette (every Studio sync sets fabricPaletteLive): need is the live Master colour once, no double count", () => {
    const eo = imsSel("Ivory", [el()], { fabricPlan: recordedOld });
    expect(fabricNeedOf(eo, { inventory: inv, eventOrders: [], settings: {}, trussInv }).liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
  });
  it("not live: the recorded plan stands (stale '(unassigned)'), the live Master colour is NOT added on top", () => {
    const eo = imsSel("Ivory", [el()], { fabricPlan: recordedOld });
    eo.functionsDetail[0].fabricPaletteLive = false;
    expect(fabricNeedOf(eo, { inventory: inv, eventOrders: [], settings: {}, trussInv }).liza).toEqual([{ colour: "(unassigned)", qty: 3, qtyOld: 3, qtyNew: 0 }]);
  });
});

describe("problems found", () => {
  it("FIXED (med): a named palette preset - Studio syncs it to IMS as its colours, so IMS picks Ivory too", () => {
    const catalogue = [{ name: "White & Gold", anchorColours: ["Ivory", "Champagne"] }];
    expect(studioBuild("White & Gold", catalogue)).toBe("Ivory");
    const plan = dealCheck("White & Gold", [el()], catalogue);
    expect(plan.liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]); // what Deal Check records + prices against
    const synced = expandFabricPalette(catalogue, "White & Gold"); // what StudioApp writes to functionsDetail[].fabricPalette
    expect(synced).toBe("Ivory, Champagne");
    expect(ims(synced, [el()])[0].row.looseFabric[0].colour).toBe("Ivory");
    const eo = imsSel(synced, [el()], { fabricPlan: plan });
    expect(fabricNeedOf(eo, { inventory: inv, eventOrders: [], settings: {}, trussInv }).liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
    expect(expandFabricPalette(catalogue, "Ivory, Gold")).toBe("Ivory, Gold"); // not a preset: unchanged
    expect(expandFabricPalette([{ name: "P", anchorColours: [{ name: "Gold", pct: 60 }, null] }], "P")).toBe("Gold");
  });

  it("FIXED (low-med): kit cloth and the SAME function's truss Liza land on the same stock colour", () => {
    const stock = [{ colour: "Gold", stockKg: 5 }, { colour: "Rose Gold", stockKg: 40 }];
    expect(kitDefaultColour("Gold", [], stock)).toBe("Rose Gold");
    expect(resolveFabricAllocation([], 10, fabricAnchorsForRow({}, "liza", anchorsForPaletteByMaterial([], "Gold", "liza")), stock, "stockKg")).toEqual([{ qty: 10, colour: "Rose Gold" }]);
    const stock2 = [{ colour: "Rose Gold", stockKg: 5 }, { colour: "Dusty Rose", stockKg: 40 }];
    expect(kitDefaultColour("Rose", [], stock2)).toBe("Dusty Rose");
    expect(resolveFabricAllocation([], 10, ["Rose"], stock2, "stockKg")).toEqual([{ qty: 10, colour: "Dusty Rose" }]);
    // hideInBuild: truss auto-fill still uses the hidden row, the kit skips it -> the kit gets "" while the truss gets Hidden Gold
    const stock3 = [{ colour: "Hidden Gold", stockKg: 9, hideInBuild: true }];
    expect(kitDefaultColour("Hidden Gold", [], stock3)).toBe("Hidden Gold");
    expect(resolveFabricAllocation([], 10, ["Hidden Gold"], stock3, "stockKg")).toEqual([{ qty: 10, colour: "Hidden Gold" }]);
    // EXPECTED: one rule for "the Master's Liza colour" (share a helper with autoFillFabricAllocation, or at least the same tie-break)
  });

  it("FIXED (low): legacy 2026-12-04 plan (kit cloth filed under the zone's ri 0 as '(unassigned)') + not-live palette -> kit cloth counted twice, because kitRecorded now compares the recorded '(unassigned)' to the live Master colour", () => {
    const fabricPlan = {
      liza: [{ colour: "Teal", qty: 10, qtyOld: 10, qtyNew: 0 }, { colour: "(unassigned)", qty: 3, qtyOld: 3, qtyNew: 0 }],
      rows: [{ fi: 0, zk: "buffet", ri: 0, kind: "liza", colour: "Teal", qty: 10, tier: "old" }, { fi: 0, zk: "buffet", ri: 0, kind: "liza", colour: "(unassigned)", qty: 2.5, tier: "old" }],
    };
    const mk = (palette) => ({ id: "E", fabricPlan, functionsDetail: [{ fabricPalette: palette, enabledEls: { buffet: true }, zones: { buffet: { looseFabric: [{ kind: "liza", colour: "Teal", qty: 10 }] } }, elements: { buffet: [el()] } }] });
    const ctx = { inventory: inv, eventOrders: [], settings: {}, trussInv };
    // control: no Master colour -> kit colour "" -> "(unassigned)" matches the legacy row -> counted once (13 kg)
    expect(fabricNeedOf(mk(""), ctx).liza.reduce((t, c) => t + c.qty, 0)).toBe(13);
    // with a Master palette: Ivory 3 added on top of the (unassigned) 3 already recorded -> 16 kg pulled for 12.5 kg of need
    const need = fabricNeedOf(mk("Ivory"), ctx).liza;
    expect(need.map((c) => [c.colour, c.qty])).toEqual([["Teal", 10], ["(unassigned)", 3]]);
    // EXPECTED: 13 kg (fabricGroups.js:121-122 should also accept the kit's pre-default colour, e.g. "(unassigned)" / part colour)
  });

  it("KNOWN (low, heals on the next Deal Check): mixed event (fn 0 live, fn 1 not) recorded before the change - the kit zone card says the Master colour, the pull list keeps '(unassigned)'", () => {
    const eo = {
      id: "E",
      fabricPlan: {
        liza: [{ colour: "Gold", qty: 4, qtyOld: 4, qtyNew: 0 }, { colour: "(unassigned)", qty: 3, qtyOld: 3, qtyNew: 0 }],
        rows: [{ fi: 0, zk: "buffet", ri: "kit", kind: "liza", colour: "(unassigned)", qty: 2.5, tier: "old", inKit: true }, { fi: 1, zk: "stage", ri: 0, kind: "liza", colour: "Gold", qty: 4, tier: "old" }],
      },
      functionsDetail: [
        { fabricPalette: "Ivory", fabricPaletteLive: true, enabledEls: { buffet: true }, zones: {}, elements: { buffet: [el()] } },
        { fabricPalette: "Gold", enabledEls: { stage: true }, zones: { stage: { looseFabric: [{ kind: "liza", colour: "Gold", qty: 4 }] } }, elements: {} },
      ],
    };
    const pl = makeEventPlans({ sel: eo, inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv });
    const g = buildFabricGroups({ entries: pl.fabricEntriesOf(), fabricPlan: eo.fabricPlan, stock: trussInv, multiFn: true, fnPalettes: pl.fabricPalettesOf() }).groups.find((x) => x.key === "liza");
    expect(g.zones.find((z) => z.fi === 0).colours.map((c) => c.colour)).toEqual(["Ivory"]);
    expect(g.colours.map((c) => c.colour).sort()).toEqual(["(unassigned)", "Gold"]);
    // EXPECTED: card and pull list name the same colour (re-sync Deal Check fixes it; flagged for awareness only)
  });

  it("FIXED (low): a malformed palette catalogue no longer crashes", () => {
    expect(kitDefaultColour("Ivory", [null], lizaStock)).toBe("Ivory");
    expect(kitDefaultColour("P", [{ name: "P", anchorColours: "Ivory" }], lizaStock)).toBe("");
    expect(dealCheck("Ivory", [el()], [null]).liza).toEqual([{ colour: "Ivory", qty: 3, qtyOld: 3, qtyNew: 0 }]);
    // EXPECTED: "" (guard: catalogue entries `p?.name`, Array.isArray(anchorColours)); move withKitFabricFns inside the try
  });
});
