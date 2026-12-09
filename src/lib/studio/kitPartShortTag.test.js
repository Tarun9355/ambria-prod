import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-09: Mattress kit x20 with a Maroon cushion cover x2 per kit = 40 to send, only 30 in stock - the IMS
// Inventory blocked list showed nothing. Deal Check's kit split judges the kit's own stock, so a short PART went unseen.
// Deal Check now works out each part's shortfall, and Dept Ops tags the part line.
const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("a short kit part reaches Dept Ops", () => {
  it("Deal Check sets shortQty on each part from the part's own free stock, and keeps it when same-kit parts merge", () => {
    expect(dc).toContain("partFree = Math.max(0, combineAvailability(Number(ci?.qty ?? ci?.qtyOwned) || 0, dcAvailable(ci, fnBlocks, fi)");
    expect(dc).toContain("const partFreeMemo = new Map();");
    expect(dc).toContain("const partShort = Math.round(Math.max(0, cqNet - partFree) * 100) / 100;");
    expect(dc).toContain("...(partShort > 0 ? { shortQty: partShort } : {})");
    expect(dc).toContain("if (cp.shortQty) ex.shortQty");
  });
  it("Dept Ops tags a part line that has shortQty, in English and Hindi", () => {
    expect(ops).toContain("Number(cp.shortQty) > 0");
    expect(ops).toContain("`⚠ ${cp.shortQty} short`");
    expect(ops).toContain("`⚠ ${cp.shortQty} कम`");
  });
});

describe("Deal Check's own kit editor warns against what is FREE on the date", () => {
  it("a part is short when the kit needs more than the free stock (not the total owned), with a count on the kit's header", () => {
    expect(dc).toContain("const owned = cItem ? freeFor(cItem) : 0;");
    expect(dc).toContain("const shortPartCount = comps.filter(");
    expect(dc).toContain("part{shortPartCount === 1 ? \"\" : \"s\"} short on this date");
    expect(dc).not.toContain("const owned = cItem ? imsField.qtyOwned(cItem) : 0;");
  });
});
