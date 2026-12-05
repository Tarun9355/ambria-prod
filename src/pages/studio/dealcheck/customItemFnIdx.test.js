import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-05: a Production / Buying item added in Deal Check belongs to the function it was added in, so Planning
// loads it on that function's date (rowNeeds reads byFn) instead of the "Other" column.
describe("Deal Check custom item lines carry their function", () => {
  const s = readFileSync(new URL("./DealCheckOverlay.jsx", import.meta.url), "utf8");
  it("fnIdx + a byFn entry for that function on the dept line", () => {
    expect(s).toContain("...(c.fnIdx != null ? { fnIdx: c.fnIdx, byFn: { [c.fnIdx]: { qty: Number(c.qty) || 1, rentalQty: Number(c.qty) || 1, total: Math.round(amt) } } } : {})");
  });
});
