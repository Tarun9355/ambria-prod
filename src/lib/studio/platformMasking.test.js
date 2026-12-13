import { describe, it, expect } from "vitest";
import { platformMaskingPieces, platformMaskingOfRow, calcZoneFabric, calcZoneFabricCost } from "./pricing.js";

const inv = { rates: { maskingPieceRate: 100, maskingPieceRateNew: 250 }, maskingStock: [], lizaStock: [], curtainStock: [] };

describe("platform masking (owner ask 2026-12-13)", () => {
  it("raised platform: front + both sides x 0.078, rounded up; 4 inch: a third of that", () => {
    // 20 wide x 10 deep: 20 + 2x10 = 40 rft
    expect(platformMaskingOfRow({ plH: "1ft", floorDims: { W: 20, L: 10 } })).toBe(4); // 3.12 -> 4
    expect(platformMaskingOfRow({ plH: "4in", floorDims: { W: 20, L: 10 } })).toBe(2); // 1.04 -> 2
    expect(platformMaskingOfRow({ plH: "1ft", floorDims: { W: 30, L: 10 } })).toBe(4); // 50 x 0.078 = 3.9 -> 4
    expect(platformMaskingOfRow({ plH: "4in", floorDims: { W: 10, L: 5 } })).toBe(1); // 20 x 0.026 = 0.52 -> 1
  });
  it("each platform rounded on its own, x its Qty; FOC, no height or no size count nothing", () => {
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 }, plQty: 2, extraPlatformRows: [
      { plH: "4in", floorDims: { W: 20, L: 10 } },
      { plH: "1ft", floorDims: { W: 20, L: 10 }, platformFoc: true },
      { plH: null, floorDims: { W: 20, L: 10 } },
      { plH: "1ft", floorDims: { W: 0, L: 10 } },
    ] };
    expect(platformMaskingPieces(zc)).toBe(4 * 2 + 2);
    expect(platformMaskingPieces({ ...zc, plMaskOff: true })).toBe(0);
    expect(platformMaskingPieces({})).toBe(0);
  });
  it("a zone with no truss: masking pieces are the platform's; billed at the masking rate", () => {
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 } };
    const fab = calcZoneFabric(zc, inv, "moderate");
    expect(fab).toMatchObject({ maskingPieces: 4, platMaskPieces: 4, lizaKg: 0, curtainPieces: 0 });
    expect(calcZoneFabricCost(zc, inv, [], "moderate")).toBe(400);
    expect(calcZoneFabricCost({ ...zc, useNewFabric: true }, inv, [], "moderate")).toBe(1000);
  });
  it("a FOC truss zone still bills its platform's masking, nothing else", () => {
    const zc = { trussFoc: true, plH: "4in", floorDims: { W: 20, L: 10 }, looseFabric: [{ kind: "masking", colour: "Red", qty: 5 }] };
    expect(calcZoneFabricCost(zc, inv, [], "moderate")).toBe(200);
  });
});

import { calcStructCost } from "../../pages/studio/StudioApp.jsx";
describe("guest price", () => {
  it("calcStructCost bills the platform's masking with the zone's fabric, x the guest fabric multiplier", () => {
    const rates = { trussInv: inv, fabricMultiplier: 3 };
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 } };
    expect(calcStructCost("stage", zc, rates, false).fabric).toBe(4 * 100 * 3);
    expect(calcStructCost("stage", { ...zc, plMaskOff: true }, rates, false).fabric).toBe(0);
  });
});
