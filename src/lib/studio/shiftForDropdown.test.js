import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { shiftForDropdown } from "./taxonomy.js";

// Owner report 2026-12-06: a deal's Shift read "Select shift" though it had one saved (outside the dropdown's four).
describe("a saved shift on Event Information's dropdown", () => {
  it("the four as they are, any case", () => {
    expect(["Morning", "lunch", " SUNDOWNER ", "night"].map(shiftForDropdown)).toEqual(["Morning", "Lunch", "Sundowner", "Night"]);
  });
  it("older / LMS names as the shift they mean", () => {
    expect(["Dinner", "Late night", "Evening", "Brunch"].map(shiftForDropdown)).toEqual(["Night", "Night", "Sundowner", "Lunch"]);
  });
  it("anything else as itself (shown as its own option); blank stays blank", () => {
    expect(shiftForDropdown("High tea")).toBe("High tea");
    expect(shiftForDropdown("")).toBe("");
    expect(shiftForDropdown(null)).toBe("");
    const src = readFileSync(new URL("../../pages/studio/views/StudioEventInfo.jsx", import.meta.url), "utf8");
    expect(src).toContain("<ThemedSelect ariaLabel=\"Shift\" value={shiftForDropdown(f.shift)}");
  });
});
