import { describe, it, expect } from "vitest";
import { customMaskingDemandOf, customMaskingDemandOfZone, customMaskingDemandOfFn } from "./customMaskingDemand.js";

// Quantities here are pinned to pricing.js's trussRowCost (src/lib/studio/pricing.js ~L1657-1741) —
// a discrete panel count, never scaled by wall sqft (confirmed live, 2026-11-30: Build's own
// "Back (20×8) = 160 sqft" label is informational wall-area context, not the item's draw quantity).
describe("customMaskingDemandOf — whole-truss masking (customMaskingItemId, no per-wall override)", () => {
  it("one panel, trussQty defaults to 1", () => {
    expect(customMaskingDemandOf({ customMaskingItemId: "I1" })).toEqual([{ invId: "I1", qty: 1, source: "masking" }]);
  });
  it("scales by trussQty — matches pricing.js's `price * Math.max(1, row.trussQty||1)`", () => {
    expect(customMaskingDemandOf({ customMaskingItemId: "I1", trussQty: 3 })).toEqual([{ invId: "I1", qty: 3, source: "masking" }]);
  });
  it("trussQty of 0 still floors to 1 (Math.max(1, ...))", () => {
    expect(customMaskingDemandOf({ customMaskingItemId: "I1", trussQty: 0 })).toEqual([{ invId: "I1", qty: 1, source: "masking" }]);
  });
});

describe("customMaskingDemandOf — per-wall masking (mkWallMat engaged)", () => {
  it("each active wall with a resolved custom item, one panel each, scaled by trussQty", () => {
    const zc = { mkWalls: { back: true, left: true, right: false }, mkWallMat: { back: { customItemId: "I1" }, left: { customItemId: "I2" } }, trussQty: 2 };
    const out = customMaskingDemandOf(zc);
    expect(out).toEqual(expect.arrayContaining([
      { invId: "I1", qty: 2, source: "maskingWall:back" },
      { invId: "I2", qty: 2, source: "maskingWall:left" },
    ]));
    expect(out).toHaveLength(2);
  });
  it("a wall switched OFF in mkWalls is skipped even if mkWallMat has an override for it", () => {
    const zc = { mkWalls: { back: true, left: false }, mkWallMat: { back: { customItemId: "I1" }, left: { customItemId: "I2" } } };
    expect(customMaskingDemandOf(zc)).toEqual([{ invId: "I1", qty: 1, source: "maskingWall:back" }]);
  });
  it("a wall with only a flat-rate material override (matKey, no customItemId) draws nothing", () => {
    const zc = { mkWalls: { back: true }, mkWallMat: { back: { matKey: "fabric" }, left: { customItemId: "I2" } } };
    // hasWallOverride is true (left has customItemId) — back resolves to its own matKey, no custom item
    expect(customMaskingDemandOf(zc)).toEqual([]);
  });
  it("a wall with NO override of its own falls back to the truss's shared customMaskingItemId", () => {
    const zc = { customMaskingItemId: "ISHARED", mkWalls: { back: true, right: true }, mkWallMat: { right: { customItemId: "IRIGHT" } } };
    // hasWallOverride true (right has customItemId) — back has no override at all, falls back to ISHARED
    const out = customMaskingDemandOf(zc);
    expect(out).toEqual(expect.arrayContaining([
      { invId: "ISHARED", qty: 1, source: "maskingWall:back" },
      { invId: "IRIGHT", qty: 1, source: "maskingWall:right" },
    ]));
    expect(out).toHaveLength(2);
  });
  it("no mkWalls at all (even with mkWallMat set) draws nothing per-wall — matches pricing.js's `if (row.mkWalls)` gate", () => {
    const zc = { mkWallMat: { back: { customItemId: "I1" } } };
    expect(customMaskingDemandOf(zc)).toEqual([]);
  });
});

describe("customMaskingDemandOf — whole-truss customMaskingItemId is suppressed once any wall override exists", () => {
  it("customMaskingItemId alone (no wall override) still prices whole-truss", () => {
    expect(customMaskingDemandOf({ customMaskingItemId: "I1", mkWalls: { back: true } })).toEqual([{ invId: "I1", qty: 1, source: "masking" }]);
  });
  it("once ANY wall carries its own override, the whole-truss branch is skipped — only per-wall counts", () => {
    const zc = { customMaskingItemId: "ISHARED", mkWalls: { back: true }, mkWallMat: { back: { customItemId: "IBACK" } } };
    expect(customMaskingDemandOf(zc)).toEqual([{ invId: "IBACK", qty: 1, source: "maskingWall:back" }]);
  });
});

describe("customMaskingDemandOf — custom ceiling", () => {
  it("explicit positive qty wins", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "I3", customCeilingQty: 4 })).toEqual([{ invId: "I3", qty: 4, source: "ceiling" }]);
  });
  it("no qty set falls back to trussQty (matches DealCheckOverlay.jsx's deptInv push)", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "I3", trussQty: 3 })).toEqual([{ invId: "I3", qty: 3, source: "ceiling" }]);
  });
  it("qty 0 or negative falls back to trussQty too, not 0", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "I3", customCeilingQty: 0, trussQty: 2 })).toEqual([{ invId: "I3", qty: 2, source: "ceiling" }]);
  });
  it("neither qty nor trussQty set defaults to 1", () => {
    expect(customMaskingDemandOf({ customCeilingItemId: "I3" })).toEqual([{ invId: "I3", qty: 1, source: "ceiling" }]);
  });
});

describe("customMaskingDemandOf — empty cases", () => {
  it("a row with none of the fields returns empty", () => {
    expect(customMaskingDemandOf({ trT: "box", trussQty: 2 })).toEqual([]);
    expect(customMaskingDemandOf(null)).toEqual([]);
    expect(customMaskingDemandOf(undefined)).toEqual([]);
  });
  it("whole-truss masking + ceiling together (no wall override)", () => {
    const zc = { customMaskingItemId: "I1", customCeilingItemId: "I3", customCeilingQty: 2 };
    const out = customMaskingDemandOf(zc);
    expect(out).toEqual(expect.arrayContaining([
      { invId: "I1", qty: 1, source: "masking" },
      { invId: "I3", qty: 2, source: "ceiling" },
    ]));
    expect(out).toHaveLength(2);
  });
});

describe("customMaskingDemandOfZone — main row + extraTrussRows", () => {
  it("flattens the zone's main row and every extraTrussRow", () => {
    const zoneConfig = {
      stage: {
        customMaskingItemId: "I1",
        extraTrussRows: [{ customCeilingItemId: "I2", customCeilingQty: 3 }, { customMaskingItemId: "I3" }],
      },
    };
    const out = customMaskingDemandOfZone(zoneConfig, "stage");
    expect(out).toEqual(expect.arrayContaining([
      { invId: "I1", qty: 1, source: "masking" },
      { invId: "I2", qty: 3, source: "ceiling" },
      { invId: "I3", qty: 1, source: "masking" },
    ]));
    expect(out).toHaveLength(3);
  });
  it("a zone with no truss row at all returns empty", () => {
    expect(customMaskingDemandOfZone({}, "stage")).toEqual([]);
    expect(customMaskingDemandOfZone(null, "stage")).toEqual([]);
  });
  it("a zone whose row has nothing custom picked returns empty", () => {
    expect(customMaskingDemandOfZone({ stage: { trT: "box" } }, "stage")).toEqual([]);
  });
});

describe("customMaskingDemandOfFn — every zone of a whole function", () => {
  const zoneConfig = {
    stage: { customMaskingItemId: "I1" },
    entry: { customCeilingItemId: "I2", customCeilingQty: 2 },
    mandap: { customMaskingItemId: "I3" }, // switched off below
  };
  it("includes only enabled zones, tags each row with its zoneKey", () => {
    const out = customMaskingDemandOfFn(zoneConfig, { stage: true, entry: true, mandap: false });
    expect(out).toEqual(expect.arrayContaining([
      { invId: "I1", qty: 1, source: "masking", zoneKey: "stage" },
      { invId: "I2", qty: 2, source: "ceiling", zoneKey: "entry" },
    ]));
    expect(out).toHaveLength(2);
    expect(out.some((d) => d.zoneKey === "mandap")).toBe(false);
  });
  it("with no enabledEls at all, every zone counts (nothing recorded yet = every zone is live)", () => {
    const out = customMaskingDemandOfFn(zoneConfig, {});
    expect(out).toHaveLength(3);
  });
});
