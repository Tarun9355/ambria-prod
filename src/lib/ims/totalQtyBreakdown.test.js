import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03 ("12 + 6 = 36 kese - yahan dikhna chaiye pura breakdown"): a row whose Total qty (billed, every function added up)
// differs from what the date columns load says, function by function, how the total is made.
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("Inventory blocked: Total qty broken down by function", () => {
  it("built from the same per-function needs the date columns load from, with each function's name and date", () => {
    const body = ops.slice(ops.indexOf("const fnBreakdownOf = (it) => {"), ops.indexOf("const isTrussLine = "));
    expect(body).toContain("const needs = rowNeeds(it);");
    expect(body).toContain("fd.type || `Function ${fi + 1}`");
    expect(body).toContain("return out.length > 1 ? out : [];");
  });
  it("shown on the all-functions view, on rows where the total differs from what loads, as 'Total N = A x + B y'", () => {
    expect(ops).toMatch(/\{!invScoped && showRentalQty && \(\(\) => \{\s*const bd = fnBreakdownOf\(it\);/);
    expect(ops).toContain("Total {total}{u ? ` ${u}` : \"\"} = </span>");
  });
});
