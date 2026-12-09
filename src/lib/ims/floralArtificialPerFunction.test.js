import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-09 (Alankrita): Mehendi's Inventory blocked tab listed Pastel 45 kg, a colour only Wedding uses - every function
// tab showed the whole event's artificial flowers by colour. A function tab now shows that function's own figures and colours.
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("artificial flowers & greens on a function tab", () => {
  it("reads that function's own saved figures and keeps only its colours", () => {
    expect(ops).toContain("const scopedKey = invScoped ? String(mpFns[invFn]?.fnIdx ?? invFn) : null;");
    expect(ops).toContain("const own = scopedKey != null ? fdAll[scopedKey]?.art : null;");
    expect(ops).toContain("if (scopedOk && String(k) !== scopedKey) return;");
    expect(ops).toContain("if (scopedOk && !(a.flowerBunches > 0) && !(a.greenBunches > 0)) return null;");
  });
  it('says "whole event" only when it could not scope to the function', () => {
    expect(ops).toContain('Artificial flowers &amp; greens{invScoped && !scopedOk ? " · whole event" : ""}');
  });
});
