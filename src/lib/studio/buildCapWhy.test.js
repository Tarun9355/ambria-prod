import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-07: "10 tareek ko toh sab avl hai" - Build's "+" was greyed at 0 with no reason; IMS's date view counts that
// date's bookings only. The greyed "+" now explains itself: fixed-venue locks, bookings, the next-day shift rule's share.
describe("Build's greyed + says why", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  it("the breakdown is built when nothing is free, not only when short", () => {
    expect(app).toContain("const shortWhy = (shortQty > 0 || maxQty === 0) ? (() => {");
    expect(app).toContain("Held by another event the day before / after (next-day shift rule)");
    expect(app.indexOf("const maxQty = Number(item.qty) > 0")).toBeLessThan(app.indexOf("const shortWhy = (shortQty > 0 || maxQty === 0)"));
  });
  it("the + button's hover shows it", () => {
    expect(build).toContain("title={atStockCap?(stockCapMsg+(priceInfo.shortWhy?`\\n\\n${priceInfo.shortWhy}`:\"\")):undefined}");
  });
});
