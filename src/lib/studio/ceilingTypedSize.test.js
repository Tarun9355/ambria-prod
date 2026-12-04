import { describe, it, expect } from "vitest";
import { calcZoneFabric } from "./pricing.js";
import { INIT_TRUSS_INV } from "../ims/constants.js";

// Owner ask 2026-12-04: the Full Box ceiling drape is counted on the size the salesperson typed (24 × 10), not the built
// pillar-to-pillar footprint (23.5 × 9.5) - the kg-per-sqft factors were set against the typed size.
const ti = { ...INIT_TRUSS_INV, fabricFactors: { kgPerRftWrap: 0.040005, kgPerSqftDense: 0.026667, kgPerSqftModerate: 0.013333, kgPerSqftMinimum: 0.006667 } };

describe("ceiling drape on the typed size", () => {
  it("24 × 10 × 12 dense = 240 sqft × 0.026667 = 6.41 kg; wrap unchanged", () => {
    const f = calcZoneFabric({ trT: "box", trussQty: 1, dims: { L: 24, W: 10, H: 12 } }, ti, "dense");
    expect(f.lizaCeilingKg).toBe(6.41);
    expect(f.lizaWrapKg).toBe(4.33);
  });
  it("12 × 12 moderate = 144 sqft × 0.013333 = 1.92 kg; × truss qty", () => {
    expect(calcZoneFabric({ trT: "box", dims: { L: 12, W: 12, H: 10 } }, ti, "moderate").lizaCeilingKg).toBe(1.92);
    expect(calcZoneFabric({ trT: "box", trussQty: 2, dims: { L: 12, W: 12, H: 10 } }, ti, "moderate").lizaCeilingKg).toBe(3.84);
  });
});
