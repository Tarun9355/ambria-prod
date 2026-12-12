import { describe, it, expect } from "vitest";
import { renameLegacyTrussKeys } from "./trussLines";
import { truckKeyOf } from "../ims/deptLoadList";

const inv = (names) => ({ Tenting: names.map((name) => ({ name, qty: 4, sub: "truss structure" })), Fabric: [{ name: "Liza Fabric (Old)", qty: 3 }] });

describe("renameLegacyTrussKeys - saved truck loads and receipts follow the material name", () => {
  it("the old key is what truckKeyOf gave the old line, the new key what it gives the new line", () => {
    expect(truckKeyOf({ name: "Truss pillar 10ft" })).toBe("nm:truss pillar 10ft");
    expect(truckKeyOf({ name: "Iron Truss pillar 10ft" })).toBe("nm:iron truss pillar 10ft");
  });

  it("renames loads / extra on a truck, on its trips, and Site receipts", () => {
    const data = {
      trucks: [
        { id: "t1", loads: { Tenting: { "nm:truss pillar 10ft": 6, "inv:42": 2 } }, extra: { Tenting: { "nm:truss beam 8ft": 1 } } },
        { id: "t2", trips: [{ id: "t2_trip1", loads: { Tenting: { "nm:truss beam 8ft": 3 } }, extra: {}, custom: { Tenting: [{ name: "x" }] } }] },
      ],
      receiving: { trucks: { t1: { confirmedAt: 1, items: { Tenting: { "nm:truss pillar 10ft": { got: 6 } } } } } },
      other: { keep: true },
    };
    const out = renameLegacyTrussKeys(data, inv(["Iron Truss pillar 10ft", "Pole Truss beam 8ft"]));
    expect(out.trucks[0].loads.Tenting).toEqual({ "nm:iron truss pillar 10ft": 6, "inv:42": 2 });
    expect(out.trucks[0].extra.Tenting).toEqual({ "nm:pole truss beam 8ft": 1 });
    expect(out.trucks[1].trips[0].loads.Tenting).toEqual({ "nm:pole truss beam 8ft": 3 });
    expect(out.trucks[1].trips[0].custom).toBe(data.trucks[1].trips[0].custom);
    expect(out.receiving.trucks.t1).toEqual({ confirmedAt: 1, items: { Tenting: { "nm:iron truss pillar 10ft": { got: 6 } } } });
    expect(out.other).toBe(data.other);
    // the input is never changed
    expect(data.trucks[0].loads.Tenting["nm:truss pillar 10ft"]).toBe(6);
  });

  it("two materials with the same size had one combined old line - left as it was (cannot be split)", () => {
    const data = { trucks: [{ id: "t1", loads: { Tenting: { "nm:truss pillar 10ft": 8, "nm:truss beam 8ft": 2 } } }] };
    const out = renameLegacyTrussKeys(data, inv(["Iron Truss pillar 10ft", "Pole Truss pillar 10ft", "Iron Truss beam 8ft"]));
    expect(out.trucks[0].loads.Tenting).toEqual({ "nm:truss pillar 10ft": 8, "nm:iron truss beam 8ft": 2 });
  });

  it("a number already under the new key is added to; a receipt already there is kept", () => {
    const data = {
      trucks: [{ id: "t1", loads: { Tenting: { "nm:truss pillar 10ft": 2, "nm:iron truss pillar 10ft": 3 } } }],
      receiving: { trucks: { t1: { items: { Tenting: { "nm:truss pillar 10ft": { got: 1 }, "nm:iron truss pillar 10ft": { got: 5 } } } } } },
    };
    const out = renameLegacyTrussKeys(data, inv(["Iron Truss pillar 10ft"]));
    expect(out.trucks[0].loads.Tenting).toEqual({ "nm:iron truss pillar 10ft": 5 });
    expect(out.receiving.trucks.t1.items.Tenting).toEqual({ "nm:iron truss pillar 10ft": { got: 5 } });
  });

  it("nothing to rename -> the same object back (no write churn); already-new data is untouched", () => {
    const data = { trucks: [{ id: "t1", loads: { Tenting: { "nm:iron truss pillar 10ft": 4 } } }], receiving: { trucks: {} } };
    expect(renameLegacyTrussKeys(data, inv(["Iron Truss pillar 10ft"]))).toBe(data);
    expect(renameLegacyTrussKeys(data, {})).toBe(data);
    expect(renameLegacyTrussKeys({ trucks: [] }, inv(["Iron Truss pillar 10ft"]))).toEqual({ trucks: [] });
    expect(renameLegacyTrussKeys(null, inv(["Iron Truss pillar 10ft"]))).toBe(null);
  });

  it("no trucks / receiving keys are added when the order had none", () => {
    const out = renameLegacyTrussKeys({ trucks: [{ id: "a", loads: { Tenting: { "nm:truss beam 8ft": 1 } } }] }, inv(["Iron Truss beam 8ft"]));
    expect("receiving" in out).toBe(false);
  });
});
