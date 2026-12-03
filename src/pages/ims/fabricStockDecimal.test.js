import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: fabric in kg (Liza) is written with decimals - the stock box took them (parseFloat) but was step 1, so the
// browser flagged 12.5 as invalid and its arrows jumped by whole kg.
describe("Fabric Stock: kg takes decimals", () => {
  const s = readFileSync(new URL("./AdminSettingsTab.jsx", import.meta.url), "utf8");
  it("old and new stock boxes step 0.01 for kg, 1 for pieces", () => {
    expect(s.split('step={qtyField === "stockKg" ? "0.01" : "1"}').length - 1).toBe(2);
  });
  it("the value is saved as a decimal", () => {
    expect(s).toContain('(parseFloat(val) || 0) };');
  });
});
