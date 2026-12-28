import { describe, it, expect } from "vitest";
import { imsListGapsOf } from "./imsListGap";
import { catToDept } from "./deptClassify";

// What IMS's Inventory blocked list holds beyond the synced income, per department (owner 2026-12-28) - the P&L rental actual adds it.
const c2d = (c) => catToDept(c, {});
const sel = (deptInventory, deptIncome = {}) => ({ id: "E1", functionsDetail: [], deptOps: {}, deptInventory, deptIncome });
const row = (name, total, extra = {}) => ({ name, qty: 1, rentalQty: 1, unit: total, total, ...extra });
const gaps = (s, depts) => imsListGapsOf({ sel: s, inventory: [], catToDept: c2d, trussInv: null, depts });

describe("imsListGapsOf", () => {
  it("a Custom ceiling / masking panel on the list (no income head carries it) is counted, with its rows", () => {
    const s = sel({ Fabric: [row("Liza Fabric (Old)", 12639), row("Wave Ceiling Pattern Lounge", 9000, { customCeilingZone: "stage" }), row("Holi Backdrop", 700, { customMaskingZone: "stage", customMaskingSource: "wall" })] },
      { Fabric: { fabric: 12639 } });
    expect(gaps(s, ["Fabric"])).toEqual({ Fabric: { listGap: 9700, trussPlanGap: 0, panels: 9700,
      panelRows: [{ name: "Wave Ceiling Pattern Lounge", qty: 1, total: 9000, kind: "ceiling" }, { name: "Holi Backdrop", qty: 1, total: 700, kind: "masking" }] } });
  });

  it("other list-vs-income differences are not counted: an old sync's ₹0 truss pieces, rounding, a department with no snapshot", () => {
    // KAMAL 14 Dec: truss pieces at ₹0 on a list synced before 25 Dec - IMS says "less in list", but the truss was really used
    const s = sel({ Tenting: [row("Iron Truss pillar 15ft", 0, { sub: "truss structure" }), row("Tree", 11000)], Furniture: [] },
      { Tenting: { rental: 18680, truss: 7013 }, Furniture: { rental: 5000 } });
    expect(gaps(s, ["Tenting", "Furniture", "Floral"])).toEqual({});
    expect(imsListGapsOf({ sel: null, depts: ["Fabric"] })).toEqual({});
  });
});
