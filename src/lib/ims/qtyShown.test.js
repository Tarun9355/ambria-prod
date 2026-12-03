import { describe, it, expect } from "vitest";
import { roundKg, qtyShown } from "./qtyShown";

// Owner ask 2026-12-03: "12.2 hai toh 13" - kilos read whole, rounded up.
describe("qtyShown - kilos read whole, rounded up", () => {
  it("any part of a kilo is a whole kilo", () => {
    expect(roundKg(12.2)).toBe(13);
    expect(roundKg(61.09)).toBe(62);
    expect(roundKg(18.76)).toBe(19);
    expect(roundKg(0.44)).toBe(1);
    expect(roundKg(12)).toBe(12);
    expect(roundKg(12.000000001)).toBe(12);
    expect(roundKg(0)).toBe(0);
    expect(roundKg(-3)).toBe(0);
  });
  it("only kilos", () => {
    expect(qtyShown(112.49, "kg")).toBe(113);
    expect(qtyShown(112.49, " KG ")).toBe(113);
    expect(qtyShown(0.75, "bundle")).toBe(0.75);
    expect(qtyShown(7.56, "")).toBe(7.56);
  });
});
