import { describe, it, expect } from "vitest";
import { platformLizaKg, platformLizaKgOfRow, calcZoneFabric, calcZoneFabricCost } from "./pricing.js";

// Owner ask 2026-12-13, corrected 2026-12-15: a platform is dressed in Liza (not Wall Masking), and 0.078 / 0.026 are kg per
// running foot of its front + both sides.
const inv = { rates: { lizaKgRate: 100, lizaKgRateNew: 250, maskingPieceRate: 1000, maskingPieceRateNew: 2000 }, maskingStock: [], lizaStock: [], curtainStock: [] };

describe("platform Liza", () => {
  it("raised platform: front + both sides x 0.078 kg; 4 inch: a third of that (0.026), to 2 decimals", () => {
    // 20 wide x 10 deep: 20 + 2x10 = 40 rft
    expect(platformLizaKgOfRow({ plH: "1ft", floorDims: { W: 20, L: 10 } })).toBe(3.12);
    expect(platformLizaKgOfRow({ plH: "4in", floorDims: { W: 20, L: 10 } })).toBe(1.04);
    expect(platformLizaKgOfRow({ plH: "1ft", floorDims: { W: 30, L: 10 } })).toBe(3.9); // 50 x 0.078, not rounded up
    expect(platformLizaKgOfRow({ plH: "4in", floorDims: { W: 10, L: 5 } })).toBe(0.52); // 20 x 0.026
  });
  it("x the platform's Qty; FOC, no height or no size count nothing; always on - an old saved plMaskOff is ignored", () => {
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 }, plQty: 2, extraPlatformRows: [
      { plH: "4in", floorDims: { W: 20, L: 10 } },
      { plH: "1ft", floorDims: { W: 20, L: 10 }, platformFoc: true },
      { plH: null, floorDims: { W: 20, L: 10 } },
      { plH: "1ft", floorDims: { W: 0, L: 10 } },
    ] };
    expect(platformLizaKg(zc)).toBe(7.28); // 3.12 x 2 + 1.04
    expect(platformLizaKg({ ...zc, plMaskOff: true })).toBe(7.28);
    expect(platformLizaKg({ ...zc, _noPlatLiza: true })).toBe(0); // a reader's own truss-only copy
    expect(platformLizaKg({})).toBe(0);
  });
  it("a zone with no truss: the Liza kg is the platform's, no masking pieces; billed at the Liza rate", () => {
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 } };
    const fab = calcZoneFabric(zc, inv, "moderate");
    expect(fab).toMatchObject({ maskingPieces: 0, lizaKg: 3.12, platLizaKg: 3.12, curtainPieces: 0 });
    expect(calcZoneFabricCost(zc, inv, [], "moderate")).toBeCloseTo(312, 6);
    expect(calcZoneFabricCost({ ...zc, useNewFabric: true }, inv, [], "moderate")).toBeCloseTo(780, 6);
  });
  it("a FOC truss zone still bills its platform's Liza, nothing else", () => {
    const zc = { trussFoc: true, plH: "4in", floorDims: { W: 20, L: 10 }, looseFabric: [{ kind: "liza", colour: "Red", qty: 5 }] };
    expect(calcZoneFabricCost(zc, inv, [], "moderate")).toBeCloseTo(104, 6);
  });
  it("with a truss: added to the truss's Liza, not to its masking; the truss's No fabric / Liza icon leave it alone", () => {
    const trussInv = { ...inv, pillars: { 8: 40, 12: 40, 14: 20 }, beams: { 12: 80, 10: 40, 8: 40, 6: 40, 4: 40 }, settings: { maxSpanFt: 30, pillarWidthFt: 0.75 } };
    const truss = { trT: "singleU", dims: { W: 30, H: 12 }, mkOn: true, mkT: "fabric", mkWalls: { back: true } };
    const plat = { plH: "1ft", floorDims: { W: 20, L: 10 } };
    const bare = calcZoneFabric(truss, trussInv, "moderate");
    const both = calcZoneFabric({ ...truss, ...plat }, trussInv, "moderate");
    expect(both.maskingPieces).toBe(bare.maskingPieces);
    expect(both.lizaKg).toBeCloseTo(bare.lizaKg + 3.12, 6);
    expect(both.platLizaKg).toBe(3.12);
    expect(both.lizaWrapKg).toBe(bare.lizaWrapKg);
    expect(calcZoneFabric({ ...truss, ...plat, fabLiza: false }, trussInv, "moderate").lizaKg).toBe(3.12);
    expect(calcZoneFabric({ ...truss, ...plat, noFabric: true }, trussInv, "moderate")).toMatchObject({ lizaKg: 3.12, maskingPieces: 0 });
  });
});

import { calcStructCost } from "../../pages/studio/StudioApp.jsx";
describe("guest price", () => {
  it("calcStructCost bills the platform's Liza with the zone's fabric, x the guest fabric multiplier", () => {
    const rates = { trussInv: inv, fabricMultiplier: 3 };
    const zc = { plH: "1ft", floorDims: { W: 20, L: 10 } };
    expect(calcStructCost("stage", zc, rates, false).fabric).toBeCloseTo(3.12 * 100 * 3, 0);
    expect(calcStructCost("stage", { ...zc, plMaskOff: true }, rates, false).fabric).toBeCloseTo(3.12 * 100 * 3, 0);
  });
});
