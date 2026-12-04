import { describe, it, expect } from "vitest";
import { acrylicSheetsFor, structureFloorKind, structureFloorOfRow, structureFloorDemandOfZone, structureFloorItemsOf } from "./structureFloor.js";
import { floorSqftOf } from "../studio/carpetPrefs.js";
import { carpetPricingFor } from "../studio/taxonomy.js";

// Independent edge-case checks on the Acrylic / Flex floor helpers (commit f10ac46e). Pure module, no stubs.
const mats = [
  { id: "m_old", name: "Carpet Old", ratePerSqft: 7 },
  { id: "m_acr", name: "Acrylic", ratePerSqft: 100 },
  { id: "m_flex", name: "Flex", ratePerSqft: 12 },
];

describe("acrylicSheetsFor - edge cases", () => {
  it("fractional dims round each side up to whole sheets", () => {
    expect(acrylicSheetsFor(8.5, 4)).toBe(2); // 2 along the 8, 1 along the 4
    expect(acrylicSheetsFor(8.0000000001, 4)).toBe(1); // float noise is not an extra sheet
    expect(acrylicSheetsFor(7.9, 3.9)).toBe(1);
    expect(acrylicSheetsFor(0.5, 0.5)).toBe(1); // any floor at all takes at least one sheet
  });
  it("is symmetric in L/W", () => {
    for (const [l, w] of [[20, 30], [10, 10], [12, 9], [16.5, 7], [40, 16]]) expect(acrylicSheetsFor(l, w)).toBe(acrylicSheetsFor(w, l));
  });
  it("never less than the floor area / 32 sqft", () => {
    for (let l = 1; l <= 40; l += 1.5) for (let w = 1; w <= 40; w += 2.5) expect(acrylicSheetsFor(l, w) * 32).toBeGreaterThanOrEqual(l * w - 1e-6);
  });
  it("bad input → 0", () => {
    expect(acrylicSheetsFor(-8, 4)).toBe(0);
    expect(acrylicSheetsFor("x", 4)).toBe(0);
    expect(acrylicSheetsFor(undefined, undefined)).toBe(0);
  });
  it("documents: single-orientation only - 12×12 counts 6 sheets although a mixed layout covers it with 5", () => {
    // Way 1: ceil(12/8)·ceil(12/4)=2·3=6; way 2 the same. A mixed layout (8×12 band = 3 sheets lengthwise + a 4×12 band = 2 sheets
    // rotated) needs 5. Not a correctness bug for "whole sheets", but it can over-reserve by a sheet or two on square-ish floors.
    expect(acrylicSheetsFor(12, 12)).toBe(6);
  });
});

describe("structureFloorOfRow - edge cases", () => {
  it("the S (square) field is used when L/W are missing", () => {
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: { S: 8 } }, mats)).toMatchObject({ kind: "acrylic", qty: 2, L: 8, W: 8 });
    expect(structureFloorOfRow({ cpT: "m_flex", floorDims: { S: 10 } }, mats)).toMatchObject({ kind: "flex", qty: 100 });
  });
  it("plQty: 0 / fractional / string all behave like floorSqftOf (min 1, rounded)", () => {
    const r = (plQty) => structureFloorOfRow({ cpT: "m_acr", floorDims: { L: 8, W: 4 }, plQty }, mats)?.qty;
    expect(r(0)).toBe(1);
    expect(r(0.4)).toBe(1);
    expect(r(2.6)).toBe(3);
    expect(r("2")).toBe(2);
    expect(r(-3)).toBe(1);
  });
  it("flex fractional sqft rounds", () => {
    expect(structureFloorOfRow({ cpT: "m_flex", floorDims: { L: 10.5, W: 10.5 } }, mats).qty).toBe(210); // laid on the 10 ft roll, as billed
  });
  it("carpet off / unset (defaults to Carpet Old) / FOC → null", () => {
    expect(structureFloorOfRow({ cpT: "__off__", floorDims: { L: 8, W: 4 } }, mats)).toBeNull();
    expect(structureFloorOfRow({ floorDims: { L: 8, W: 4 } }, mats)).toBeNull();
    expect(structureFloorOfRow({ cpT: "m_flex", floorDims: { L: 8, W: 4 }, platformFoc: true }, mats)).toBeNull();
  });
  it("a stale cpInvId on an acrylic row does not change the Structure qty", () => {
    expect(structureFloorOfRow({ cpT: "m_acr", cpInvId: "carpet-1", floorDims: { L: 16, W: 8 } }, mats).qty).toBe(4);
  });
  it("materials not loaded (empty list): the kind is lost - nothing demanded (see reconcile test for why this matters)", () => {
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: { L: 16, W: 8 } }, [])).toBeNull();
  });
  it("kind is decided by name: anything containing 'flex' counts as Flex (e.g. 'Flexi Carpet')", () => {
    expect(structureFloorKind("Flexi Carpet")).toBe("flex");
    expect(structureFloorKind("Acrylic + Flex")).toBe("acrylic");
  });
});

describe("structureFloorDemandOfZone - edge cases", () => {
  const ti = { structureFloorItems: { acrylic: { invId: "A" } } };
  it("only one kind mapped: the other kind gets invId null", () => {
    const zc = { z: { cpT: "m_flex", floorDims: { L: 10, W: 10 } } };
    expect(structureFloorDemandOfZone(zc, "z", mats, ti)).toEqual([expect.objectContaining({ kind: "flex", invId: null })]);
  });
  it("FOC extra platform skipped, its index still counted for ri", () => {
    const zc = { z: { cpT: "m_old", floorDims: { L: 10, W: 10 }, extraPlatformRows: [{ cpT: "m_acr", floorDims: { L: 8, W: 4 }, platformFoc: true }, { cpT: "m_acr", floorDims: { L: 8, W: 4 } }] } };
    expect(structureFloorDemandOfZone(zc, "z", mats, ti)).toEqual([expect.objectContaining({ ri: 2, qty: 1, invId: "A" })]);
  });
  it("missing zone / extraPlatformRows not an array / null rows → no throw", () => {
    expect(structureFloorDemandOfZone({}, "z", mats, ti)).toEqual([]);
    expect(structureFloorDemandOfZone({ z: { cpT: "m_acr", floorDims: { L: 8, W: 4 }, extraPlatformRows: "x" } }, "z", mats, ti)).toHaveLength(1);
    expect(structureFloorDemandOfZone({ z: { extraPlatformRows: [null, { cpT: "m_acr", floorDims: { L: 8, W: 4 } }] } }, "z", mats, ti)).toHaveLength(1);
  });
  it("structureFloorItemsOf tolerates junk", () => {
    expect(structureFloorItemsOf({ structureFloorItems: "x" })).toEqual({ acrylic: null, flex: null });
    expect(structureFloorItemsOf({ structureFloorItems: { acrylic: null, flex: { invId: "" } } })).toEqual({ acrylic: null, flex: null });
  });
});

// Deal Check's Structure line: cost is `cc = floorSqftOf(row) × rate` (the 10 ft-roll LAID area, unchanged), but the line's qty is
// the raw L × W (Flex) or sheets (Acrylic), and its `unit` = round(cc / qty). The rate Dept Ops shows therefore is NOT the material's ₹/sqft.
describe("the rate Dept Ops shows on the new Structure line", () => {
  const lineOf = (row) => {
    const cc = floorSqftOf(row) * carpetPricingFor(row.cpT, mats).rate;
    const f = structureFloorOfRow(row, mats);
    return { cc, qty: f.qty, unit: cc / f.qty }; // DealCheckOverlay now keeps the unit unrounded
  };
  it("Flex 15 × 20 at ₹12/sqft: 400 laid sqft @ ₹12 = ₹4,800, same as billed", () => {
    const l = lineOf({ cpT: "m_flex", floorDims: { L: 15, W: 20 } });
    expect(l.cc).toBe(4800);
    expect(l.qty).toBe(400);
    expect(l.unit).toBe(12);
  });
  it("Acrylic 10 × 10 at ₹100/sqft: 6 sheets, unit × qty rounds back to the ₹10,000 total (no Dept Ops '≠' badge)", () => {
    const l = lineOf({ cpT: "m_acr", floorDims: { L: 10, W: 10 } });
    expect(l.cc).toBe(10000);
    expect(l.qty).toBe(6);
    expect(Math.round(l.unit * l.qty)).toBe(l.cc);
  });
});
