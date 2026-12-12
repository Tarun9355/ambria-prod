// Browser QA 2026-12-12: picking "Orange" for a truss's Liza booked it against "Rust Orange" (more stock, loose name match), so
// Orange's Old stock was never used up. An exact colour name now wins first; the loose match is only for names with no exact row.
import { describe, it, expect } from "vitest";
import { autoFillFabricAllocation } from "./pricing.js";

const stock = [{ colour: "Rust Orange", stockKg: 300 }, { colour: "Orange", stockKg: 50 }, { colour: "Rose Gold dark", stockKg: 100 }];

describe("fabric colour auto-fill: exact name first", () => {
  it("Orange is Orange, not the bigger Rust Orange", () => {
    expect(autoFillFabricAllocation(10, ["Orange"], stock, "stockKg")).toEqual([{ qty: 10, colour: "Orange" }]);
  });
  it("case and spaces don't matter for the exact match", () => {
    expect(autoFillFabricAllocation(10, ["  orange "], stock, "stockKg")).toEqual([{ qty: 10, colour: "Orange" }]);
  });
  it("no exact row: the loose match still finds it (Rose Gold -> Rose Gold dark)", () => {
    expect(autoFillFabricAllocation(10, ["Rose Gold"], stock, "stockKg")).toEqual([{ qty: 10, colour: "Rose Gold dark" }]);
  });
  it("two palette colours: each its own exact row", () => {
    expect(autoFillFabricAllocation(10, ["Orange", "Rust Orange"], stock, "stockKg").map((a) => a.colour).sort()).toEqual(["Orange", "Rust Orange"]);
  });
});
