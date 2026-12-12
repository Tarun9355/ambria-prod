import { describe, it, expect } from "vitest";
import { applyTrussPlanEdits, trussZonePieces, hasTrussPlanEdits, editedBayResolver } from "./trussPlanEdits.js";
import { blockedGroupedFor } from "./deptLoadList.js";

// Owner ask 2026-12-02: a pillar / beam change in Dept Ops' Truss plan moves Tenting's Inventory blocked list too.
const inv = { pillars: { 10: 20, 12: 20 }, beams: { 12: 20, 10: 20, 3: 20, 2: 20 } };
// a 12 x 12 box: 4 pillars of 12 ft, 4 beams of 12 ft; Rs 20/rft pillars, Rs 15/rft beams
const zone = (over = {}) => ({
  key: "0|stage|0", fi: 0, zk: "stage", fn: { zones: { stage: {} } },
  row: { trussMaterial: "", trussQty: 1 },
  pv: {
    topology: { pillars: [12, 12, 12, 12].map((H) => ({ H })), beams: ["front", "back", "left", "right"].map((side) => ({ side, lengthFt: 12 })) },
    costs: { pillarRft: 48, pillarCost: 960, beamRft: 48, beamCost: 720 },
  },
  ...over,
});
// the list rows as Deal Check's snapshot gives them for that zone
const rows = () => [
  { id: "p", name: "Truss pillar 12ft", qty: 4, rentalQty: 4, unit: 240, total: 960, sub: "truss structure", byFn: { 0: { qty: 4, rentalQty: 4, total: 960 } } },
  { id: "b", name: "Truss beam 12ft", qty: 4, rentalQty: 4, unit: 180, total: 720, sub: "truss structure", byFn: { 0: { qty: 4, rentalQty: 4, total: 720 } } },
  { id: "c", name: "Food Canopy", qty: 2, unit: 500, total: 1000, sub: "canopy" },
];

describe("truss plan edits reach Inventory blocked", () => {
  it("no edit: the rows come back untouched", () => {
    const r = rows();
    expect(applyTrussPlanEdits(r, { zones: [zone()], trussPlan: {}, trussInv: inv })).toBe(r);
    expect(hasTrussPlanEdits({ "0|stage|0": { physical: { W: 10 } } })).toBe(false);
  });

  it("6 pillars instead of 4: the pillar line goes to 6, its rupees and the function's share with it", () => {
    const out = applyTrussPlanEdits(rows(), { zones: [zone()], trussPlan: { "0|stage|0": { pillars: [{ n: 6, len: 12 }] } }, trussInv: inv });
    const p = out.find((x) => x.name === "Truss pillar 12ft");
    expect(p).toMatchObject({ qty: 6, rentalQty: 6, total: 1440, unit: 240 });
    expect(p.byFn[0]).toMatchObject({ qty: 6, total: 1440 });
    expect(out.find((x) => x.name === "Truss beam 12ft").qty).toBe(4); // beams not edited
    expect(out.find((x) => x.name === "Food Canopy").qty).toBe(2);
  });

  it("beams changed to a size the snapshot did not have: the old size drops out, the new one gets its own line among the truss lines", () => {
    const out = applyTrussPlanEdits(rows(), { zones: [zone()], trussPlan: { "0|stage|0": { beams: [{ n: 4, len: 10 }] } }, trussInv: inv });
    expect(out.find((x) => x.name === "Truss beam 12ft")).toBeUndefined();
    const b10 = out.find((x) => x.name === "Iron Truss beam 10ft"); // a new line gets the material in its name (2026-12-12)
    expect(b10).toMatchObject({ qty: 4, unit: 150, total: 600, sub: "truss structure" });
    expect(out.map((x) => x.name)).toEqual(["Truss pillar 12ft", "Iron Truss beam 10ft", "Food Canopy"]); // the saved list's old names still take edits
  });

  it("a beam set at the ground under a pillar (beam: true) lands on the beam line", () => {
    const pcs = trussZonePieces(zone(), { pillars: [{ n: 4, len: 12 }, { n: 2, len: 2, beam: true }] }, inv);
    expect(pcs).toContainEqual({ name: "Iron Truss beam 2ft", ft: 2, n: 2, rateKind: "pillar" });
  });

  it("a Repeat zone's change moves the count but costs nothing (Deal Check lists it at Rs 0)", () => {
    const z = zone({ fn: { zones: { stage: { repeatCats: { truss: true } } } } });
    const r = rows().map((x) => (x.sub === "truss structure" ? { ...x, unit: 0, total: 0, byFn: { 0: { ...x.byFn[0], total: 0 } } } : x));
    const out = applyTrussPlanEdits(r, { zones: [z], trussPlan: { "0|stage|0": { pillars: [{ n: 6, len: 12 }] } }, trussInv: inv });
    expect(out.find((x) => x.name === "Truss pillar 12ft")).toMatchObject({ qty: 6, total: 0 });
  });

  it("an FOC truss is never on the list, so its edit changes nothing", () => {
    const z = zone({ row: { trussQty: 1, trussFoc: true } });
    const out = applyTrussPlanEdits(rows(), { zones: [z], trussPlan: { "0|stage|0": { pillars: [{ n: 9, len: 12 }] } }, trussInv: inv });
    expect(out.find((x) => x.name === "Truss pillar 12ft").qty).toBe(4);
  });

  it("blockedGroupedFor applies it for Tenting when given the zones (Planning, trucks, PDF and Site read this)", () => {
    const sel = { id: "e", deptInventory: { Tenting: rows().map(({ id: _id, ...x }) => x) }, deptOps: { Tenting: { trussPlan: { "0|stage|0": { pillars: [{ n: 6, len: 12 }] } } } } };
    const opts = { sel, inventory: [], blocks: {}, catToDept: () => "Tenting" };
    expect(blockedGroupedFor("Tenting", opts).find((x) => x.name === "Truss pillar 12ft").qty).toBe(4); // no zones passed: as before
    expect(blockedGroupedFor("Tenting", { ...opts, trussZones: [zone()], trussInv: inv }).find((x) => x.name === "Truss pillar 12ft").qty).toBe(6);
  });
});

describe("the layout drawing follows the Truss plan's Beams edit", () => {
  const stockRes = (len) => (len === 28 ? [12, 12, 4] : [len]);
  it("no beam edit: the stock resolver, as before", () => {
    expect(editedBayResolver(null, stockRes)).toBe(stockRes);
    expect(editedBayResolver([], stockRes)(28)).toEqual([12, 12, 4]);
  });
  it("a 28 ft bay drawn from the edited sizes when they add up exactly (14 + 14 instead of 12 + 12 + 4)", () => {
    expect(editedBayResolver([{ n: 4, len: 14 }], stockRes)(28)).toEqual([14, 14]);
    expect(editedBayResolver([{ n: 2, len: 12 }, { n: 2, len: 10 }, { n: 2, len: 6 }], stockRes)(28)).toEqual([12, 10, 6]);
  });
  it("no exact fit: the edited pieces laid end to end until the bay is covered", () => {
    expect(editedBayResolver([{ n: 4, len: 12 }, { n: 2, len: 6 }], stockRes)(28)).toEqual([12, 12, 6]);
  });
});
