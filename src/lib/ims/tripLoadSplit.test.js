import { describe, it, expect } from "vitest";
import { splitTripLoad, tripLoadShown } from "./tripLoadSplit.js";

describe("one load box: normal + extra", () => {
  it("within what is still needed: all normal, no extra", () => {
    expect(splitTripLoad(4, 30)).toEqual({ normal: 4, extra: "" });
    expect(splitTripLoad("30", 30)).toEqual({ normal: 30, extra: "" });
  });
  it("above what is still needed: the rest is extra (Bow Tie needs 30, 32 typed)", () => {
    expect(splitTripLoad(32, 30)).toEqual({ normal: 30, extra: 2 });
  });
  it("item already fully loaded on other trips (nothing still needed): everything typed is extra", () => {
    expect(splitTripLoad(4, 0)).toEqual({ normal: "", extra: 4 });
  });
  it("cleared or 0: nothing on the trip, extra cleared too", () => {
    expect(splitTripLoad("", 30)).toEqual({ normal: "", extra: "" });
    expect(splitTripLoad(0, 30)).toEqual({ normal: "", extra: "" });
    expect(splitTripLoad(null, 30)).toEqual({ normal: "", extra: "" });
  });
  it("lowering back under the need drops the extra", () => {
    expect(splitTripLoad(28, 30)).toEqual({ normal: 28, extra: "" });
  });
  it("negative or junk input is 0, not a crash", () => {
    expect(splitTripLoad(-5, 30)).toEqual({ normal: "", extra: "" });
    expect(splitTripLoad("abc", 30)).toEqual({ normal: "", extra: "" });
  });
  it("decimals (kg / sqft) keep 2 places and add back exactly", () => {
    expect(splitTripLoad(12.75, 12.59)).toEqual({ normal: 12.59, extra: 0.16 });
    expect(splitTripLoad(0.1 + 0.2, 0.1)).toEqual({ normal: 0.1, extra: 0.2 });
  });
  it("a retired row never carries extra - capped at what it had", () => {
    expect(splitTripLoad(50, 40, true)).toEqual({ normal: 40, extra: "" });
    expect(splitTripLoad(10, 40, true)).toEqual({ normal: 10, extra: "" });
  });
  it("the box shows normal + extra (retired: only its load)", () => {
    expect(tripLoadShown(30, 2)).toBe(32);
    expect(tripLoadShown(0, 0)).toBe("");
    expect(tripLoadShown(0, 4)).toBe(4);
    expect(tripLoadShown(40, 3, true)).toBe(40);
  });
  it("round trip: what is shown, typed again unchanged, saves the same split", () => {
    const { normal, extra } = splitTripLoad(35, 30);
    expect(splitTripLoad(tripLoadShown(normal, extra), 30)).toEqual({ normal, extra });
  });
});
