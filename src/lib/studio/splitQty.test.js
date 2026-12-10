import { describe, it, expect } from "vitest";
import { splitQtyValue, customSplitStatus, customSplitAlloc } from "./splitQty.js";

describe("custom split quantities", () => {
  it("7 Cane + 1 MDF out of 8 is a valid split", () => {
    expect(customSplitStatus(8, ["cane", "mdf"], { cane: 7, mdf: "1" })).toEqual({ sum: 8, left: 0, valid: true });
    expect(customSplitAlloc(8, ["cane", "mdf"], { cane: 7, mdf: 1 })).toEqual([{ id: "cane", qty: 7 }, { id: "mdf", qty: 1 }]);
  });
  it("short or over the total is not valid, and says by how much", () => {
    expect(customSplitStatus(8, ["a", "b"], { a: 5, b: 2 })).toMatchObject({ left: 1, valid: false });
    expect(customSplitStatus(8, ["a", "b"], { a: 7, b: 3 })).toMatchObject({ left: -2, valid: false });
    expect(customSplitAlloc(8, ["a", "b"], { a: 5, b: 2 })).toBeNull();
  });
  it("every picked item needs a positive qty", () => {
    expect(customSplitStatus(8, ["a", "b", "c"], { a: 8, b: 0 }).valid).toBe(false);
    expect(customSplitStatus(8, ["a", "b"], { a: 8, b: "" }).valid).toBe(false);
  });
  it("decimals add up exactly", () => {
    expect(customSplitAlloc(2.5, ["a", "b"], { a: 1.25, b: 1.25 })).toEqual([{ id: "a", qty: 1.25 }, { id: "b", qty: 1.25 }]);
    expect(customSplitStatus(1, ["a", "b", "c"], { a: 0.33, b: 0.33, c: 0.34 }).valid).toBe(true);
  });
  it("no quantities or one item: no custom split", () => {
    expect(customSplitAlloc(8, ["a", "b"], null)).toBeNull();
    expect(customSplitAlloc(8, ["a"], { a: 8 })).toBeNull();
    expect(splitQtyValue("abc")).toBeNull();
    expect(splitQtyValue(-1)).toBeNull();
  });
});
