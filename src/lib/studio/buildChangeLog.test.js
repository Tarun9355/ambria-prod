import { describe, it, expect } from "vitest";
import { listLineChanges, setupChanges, buildChangesByDept, valueText, ordersUsingPalette, changedPalettes } from "./buildChangeLog";

describe("listLineChanges - the department list lines with no inventory id", () => {
  it("added, removed and qty changes per department; inventory items (invId / imsId) left to the reconcile log", () => {
    const prev = { Tenting: [{ name: "Iron Truss pillar 12ft", qty: 8 }, { name: "Batta", qty: 40 }, { name: "Round Table", invId: "i1", qty: 4 }],
      Fabric: [{ name: "Wall Masking - Rose Gold", qty: 6 }] };
    const next = { Tenting: [{ name: "Iron Truss pillar 12ft", qty: 10 }, { name: "Round Table", invId: "i1", qty: 9 }],
      Fabric: [{ name: "Wall Masking - Black", qty: 6 }] };
    const out = listLineChanges(prev, next);
    expect(out.Tenting).toEqual([
      { name: "Iron Truss pillar 12ft", change: "qty_changed", from: 8, to: 10 },
      { name: "Batta", change: "removed", from: 40, to: 0, qty: 40 },
    ]);
    expect(out.Fabric).toEqual([
      { name: "Wall Masking - Black", change: "added", from: 0, to: 6, qty: 6 },
      { name: "Wall Masking - Rose Gold", change: "removed", from: 6, to: 0, qty: 6 },
    ]);
  });
  it("the truss material rename and a fabric line's Old / New split are not changes", () => {
    const prev = { Tenting: [{ name: "Truss pillar 10ft", qty: 6 }], Fabric: [{ name: "Liza Fabric - Ivory (Old)", qty: 35 }] };
    const next = { Tenting: [{ name: "Iron Truss pillar 10ft", qty: 6 }], Fabric: [{ name: "Liza Fabric - Ivory (Old)", qty: 20 }, { name: "Liza Fabric - Ivory (New)", qty: 15 }] };
    expect(listLineChanges(prev, next)).toEqual({});
  });
  it("same name on several rows is summed; tiny float noise ignored", () => {
    expect(listLineChanges({ F: [{ name: "Liza", qty: 1.004 }, { name: "liza", qty: 2 }] }, { F: [{ name: "Liza", qty: 3.001 }] })).toEqual({});
  });
});

describe("setupChanges - zone setup and palettes, with function and zone", () => {
  const fn = (over = {}, zones = {}) => ({ type: "Wedding", date: "2027-06-02", fabricPalette: "Wine", flowerPalette: "Maroon", floralRatio: 1, zones, dims: {}, ...over });
  it("truss type, masking colour, platform height and the palettes, each for its department", () => {
    const prev = [fn({}, { stage: { trT: "Single U", mkColour: "Rose Gold", plH: "1ft" } })];
    const next = [fn({ fabricPalette: "Ivory", floralRatio: 0.7 }, { stage: { trT: "Box", mkColour: "Black", plH: "1ft" } })];
    const out = setupChanges(prev, next);
    expect(out.Tenting).toEqual([{ name: "Truss type", change: "setting", from: "Single U", to: "Box", fn: "Wedding · 2027-06-02", zones: ["Stage"] }]);
    expect(out.Fabric.map((x) => [x.name, x.from, x.to])).toEqual([["Fabric Palette", "Wine", "Ivory"], ["Masking colour", "Rose Gold", "Black"]]);
    expect(out.Floral).toEqual([{ name: "Artificial share", change: "setting", from: "100%", to: "70%", fn: "Wedding · 2027-06-02", zones: [] }]);
  });
  it("an extra truss row says which row; a custom zone uses its name; zone size", () => {
    const prev = [fn({ zoneNames: { cz_1: "Selfie Wall" }, dims: { cz_1: { L: 20, W: 10 } } }, { cz_1: { trT: "Box", extraTrussRows: [{ trT: "Box" }] } })];
    const next = [fn({ zoneNames: { cz_1: "Selfie Wall" }, dims: { cz_1: { L: 24, W: 10 } } }, { cz_1: { trT: "Box", extraTrussRows: [{ trT: "Single U" }] } })];
    const out = setupChanges(prev, next);
    expect(out.Tenting.map((x) => [x.name, x.from, x.to, x.zones[0]])).toEqual([
      ["Zone size (ft)", "L 20 × W 10", "L 24 × W 10", "Selfie Wall"],
      ["Truss type (row 2)", "Box", "Single U", "Selfie Wall"],
    ]);
  });
  it("nothing changed / empty vs missing / a new zone or function → nothing", () => {
    const a = [fn({}, { stage: { trT: "Box", mkWalls: [] } })];
    expect(setupChanges(a, [fn({}, { stage: { trT: "Box" } })])).toEqual({});
    expect(setupChanges(a, [fn({}, { stage: { trT: "Box" }, entry: { trT: "Box" } }), fn()])).toEqual({});
  });
});

describe("buildChangesByDept", () => {
  it("merges list and setup per department; lists left out when not comparable", () => {
    const args = { prevInventory: { Tenting: [{ name: "Batta", qty: 1 }] }, nextInventory: { Tenting: [] },
      prevFns: [{ zones: { stage: { trT: "A" } } }], nextFns: [{ zones: { stage: { trT: "B" } } }] };
    expect(buildChangesByDept(args).Tenting.map((x) => x.change)).toEqual(["removed", "setting"]);
    expect(buildChangesByDept({ ...args, listsComparable: false }).Tenting.map((x) => x.change)).toEqual(["setting"]);
  });
});

describe("valueText", () => {
  it("short readable values", () => {
    expect(valueText(undefined)).toBe("—");
    expect(valueText(true)).toBe("yes");
    expect(valueText(["Left", "Back"])).toBe("Left, Back");
    expect(valueText({ left: true, back: false, colour: "Black" })).toBe("left, colour: Black");
    expect(valueText("x".repeat(80)).length).toBe(58);
  });
});

describe("palettes", () => {
  it("changedPalettes: colours changed or deleted", () => {
    const prev = [{ name: "Wine", anchorColours: ["Maroon", "Wine"] }, { name: "Ivory", anchorColours: ["Ivory"] }, { name: "Gone", anchorColours: [] }];
    const next = [{ name: "Wine", anchorColours: ["Maroon", "Wine", "Gold"] }, { name: "Ivory", anchorColours: ["Ivory"] }];
    expect(changedPalettes(prev, next)).toEqual([{ name: "Wine", from: "Maroon, Wine", to: "Maroon, Wine, Gold" }, { name: "Gone", from: "—", to: "deleted" }]);
  });
  it("ordersUsingPalette: upcoming live orders, Fabric / Floral by where it is used", () => {
    const eos = [
      { id: "a", functionsDetail: [{ type: "Haldi", date: "2027-01-02", fabricPalette: "Wine, Ivory" }, { type: "Wedding", date: "2027-01-03", flowerPalette: "wine" }] },
      { id: "b", status: "cancelled", functionsDetail: [{ date: "2027-01-02", fabricPalette: "Wine" }] },
      { id: "c", functionsDetail: [{ date: "2026-01-02", fabricPalette: "Wine" }] },
    ];
    expect(ordersUsingPalette(eos, "Wine", "2026-12-12").map((x) => [x.eo.id, x.dept, x.fn])).toEqual([["a", "Fabric", "Haldi · 2027-01-02"], ["a", "Floral", "Wedding · 2027-01-03"]]);
  });
});
