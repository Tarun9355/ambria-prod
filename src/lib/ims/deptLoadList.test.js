import { describe, it, expect } from "vitest";
import { tripChallanRows, truckKeyOf } from "./deptLoadList";
import { LEGACY_PLATFORM_SUPPORT_KEY, PLATFORM_SUPPORT_NAME } from "./platformRisers";

describe("tripChallanRows - a trip's combined challan rows, as Planning matches them", () => {
  it("each department's flat list against the trip's loads / extra by truck key; items added on the truck by department", () => {
    const flat = { Furniture: [{ id: "a", invId: "CH", name: "Chair" }, { id: "b", invId: "VS", name: "Vase", kitOf: "Table" }], Fabric: [] };
    const trip = { loads: { Furniture: { "inv:CH": 4, "inv:VS@table": 2 } }, extra: { Furniture: { "inv:CH": 1 } }, custom: { Fabric: [{ invId: "CC", name: "Cushion Cover", qty: 17 }] } };
    const rows = tripChallanRows(trip, (d) => flat[d]);
    expect(rows.map((r) => [r.dept, r.name, r.qty, r.extra, r.added])).toEqual([
      ["Furniture", "Chair", 4, 1, false], ["Furniture", "Vase", 2, 0, false], ["Fabric", "Cushion Cover", 17, 0, true],
    ]);
    expect(truckKeyOf({ invId: "VS", kitOf: "Table" })).toBe("inv:VS@table");
    expect(tripChallanRows(null, () => [])).toEqual([]);
  });

  // platformRisers.js, plan 2026-12-03: a load saved against the OLD generic riser key, from before
  // this event had any real riser mapping. Once Platform Config maps the height, flatItemsOf("Tenting")
  // stops carrying that key at all (it now returns the NEW mapped item instead) - the saved qty must
  // still print on the challan rather than silently vanish.
  it("a legacy riser load survives even when the dept's own flat list no longer carries that key", () => {
    const flat = { Tenting: [{ id: "x1", invId: "inv-chhota", name: "Chhota box" }] };
    const trip = { loads: { Tenting: { "inv:inv-chhota": 16, [LEGACY_PLATFORM_SUPPORT_KEY]: 8 } }, extra: {}, custom: {} };
    const rows = tripChallanRows(trip, (d) => flat[d]);
    expect(rows.map((r) => [r.dept, r.key, r.name, r.qty])).toEqual([
      ["Tenting", "inv:inv-chhota", "Chhota box", 16],
      ["Tenting", LEGACY_PLATFORM_SUPPORT_KEY, PLATFORM_SUPPORT_NAME, 8],
    ]);
  });

  it("no legacy riser row when nothing was ever saved against that key", () => {
    const flat = { Tenting: [{ id: "x1", invId: "inv-chhota", name: "Chhota box" }] };
    const trip = { loads: { Tenting: { "inv:inv-chhota": 16 } }, extra: {}, custom: {} };
    const rows = tripChallanRows(trip, (d) => flat[d]);
    expect(rows.some((r) => r.key === LEGACY_PLATFORM_SUPPORT_KEY)).toBe(false);
  });
});
