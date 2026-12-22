import { describe, it, expect } from "vitest";
import { optionList, typeaheadIndex } from "./ThemedSelect.jsx";

const opts = optionList(["Wedding", "Reception", "Sangeet", "Sagan", "Mehendi", "Haldi"]);

describe("ThemedSelect helpers", () => {
  it("accepts plain strings and {value,label} objects", () => {
    expect(optionList(["A", { value: "b", label: "B" }, { value: 3 }])).toEqual([
      { value: "A", label: "A" }, { value: "b", label: "B" }, { value: 3, label: "3" }]);
    expect(optionList(null)).toEqual([]);
  });
  it("a letter jumps to the next option starting with it, wrapping round", () => {
    expect(typeaheadIndex(opts, "s", -1)).toBe(2);
    expect(typeaheadIndex(opts, "s", 2)).toBe(3);
    expect(typeaheadIndex(opts, "s", 3)).toBe(2);
    expect(typeaheadIndex(opts, "w", 4)).toBe(0);
  });
  it("a longer word narrows from the current option; no match is -1", () => {
    expect(typeaheadIndex(opts, "sag", 2)).toBe(3);
    expect(typeaheadIndex(opts, "san", 3)).toBe(2);
    expect(typeaheadIndex(opts, "zzq", 0)).toBe(-1);
    expect(typeaheadIndex([], "a", 0)).toBe(-1);
    expect(typeaheadIndex(opts, "", 0)).toBe(-1);
  });
  it("the same letter repeated cycles", () => {
    expect(typeaheadIndex(opts, "ss", 2)).toBe(3);
  });
});
