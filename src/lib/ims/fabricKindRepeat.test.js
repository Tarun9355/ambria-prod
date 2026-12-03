import { describe, it, expect } from "vitest";
import { buildFabricGroups } from "./fabricGroups.js";
import { fabricKindRepeatOn } from "../studio/pricing.js";
import { buildDealFabricPlan } from "../studio/dealFabricPlan.js";

// Owner report 2026-12-03: a truss zone set to ♻ Repeat, its masking taken off Repeat in Build's Fabric card (mkRep: false) -
// IMS Planning still showed the masking as Repeat. Each fabric kind now follows its own Repeat button.
describe("fabricKindRepeatOn", () => {
  it("follows the zone chip unless the part's own button says otherwise", () => {
    expect(fabricKindRepeatOn({}, "masking", true)).toBe(true);
    expect(fabricKindRepeatOn({ mkRep: false }, "masking", true)).toBe(false);
    expect(fabricKindRepeatOn({ mkRep: true }, "masking", false)).toBe(true);
    expect(fabricKindRepeatOn({ fabLizaRep: false }, "liza", true)).toBe(false);
    expect(fabricKindRepeatOn({ fabCurtainRep: false }, "curtain", true)).toBe(false);
    expect(fabricKindRepeatOn({ mkRep: false }, "liza", true)).toBe(true); // masking's button doesn't touch Liza
  });
});

describe("IMS Fabric block: a Repeat zone with masking taken off Repeat", () => {
  const entry = (row, over = {}) => ({ fi: 0, zk: "stage", ri: 0, zLabel: "Stage", fnLabel: "Wedding", row,
    fab: { lizaKg: 10, curtainPieces: 0, maskingPieces: 6 }, repeat: true, repeatMarked: true, repeatBacked: true, foc: false, ...over });
  const zoneOf = (r, key) => r.groups.find((g) => g.key === key)?.zones?.[0];
  it("masking is new fabric (not standing); Liza still stands", () => {
    const groups = buildFabricGroups({ entries: [entry({ mkRep: false })] });
    expect(zoneOf(groups, "masking").standing).toBe(false);
    expect(zoneOf(groups, "liza").standing).toBe(true);
  });
  it("untouched: both follow the zone's Repeat, as before", () => {
    const groups = buildFabricGroups({ entries: [entry({})] });
    expect(zoneOf(groups, "masking").standing).toBe(true);
    expect(zoneOf(groups, "liza").standing).toBe(true);
  });
  it("an older entry with no repeatBacked still reads its part's own button", () => {
    const groups = buildFabricGroups({ entries: [entry({ mkRep: false }, { repeatBacked: undefined })] });
    expect(zoneOf(groups, "masking").standing).toBe(false);
  });
  it("FOC fabric stands whatever the buttons say", () => {
    const groups = buildFabricGroups({ entries: [entry({ mkRep: false }, { foc: true })] });
    expect(zoneOf(groups, "masking").standing).toBe(true);
  });
});

describe("Deal Check's fabric plan sends IMS the masking a Repeat zone took off Repeat", () => {
  const trussInv = { maskingStock: [], lizaStock: [], curtainStock: [] };
  const fnsWith = (zc) => [{ zoneConfig: { stage: zc }, enabledEls: { stage: true }, fnPalette: "Custom" }];
  const loose = [{ kind: "masking", colour: "Ivory", qty: 4 }, { kind: "liza", colour: "Gold", qty: 3 }];
  it("only the part off Repeat is planned (loose fabric rows here)", () => {
    const plan = buildDealFabricPlan({ fns: fnsWith({ repeat: true, mkRep: false, looseFabric: loose }), trussInv, paletteCatalogue: [], libItems: [] });
    expect(plan.masking.map((r) => [r.colour, r.qty])).toEqual([["Ivory", 4]]);
    expect(plan.liza).toEqual([]);
  });
  it("a whole Repeat zone plans nothing, as before", () => {
    const plan = buildDealFabricPlan({ fns: fnsWith({ repeat: true, looseFabric: loose }), trussInv, paletteCatalogue: [], libItems: [] });
    expect(plan.masking).toEqual([]);
    expect(plan.liza).toEqual([]);
  });
});
