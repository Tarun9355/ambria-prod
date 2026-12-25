import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fitTrussLinesToBilled } from "./trussLines.js";

// QA RC-311 follow-up (2026-12-25): Kamal's Tenting list held Rs2,361 less truss than Deal Check bills Tenting for it - a Repeat
// zone's pieces were listed at Rs0 while the zone is billed at the Repeat rate. Each zone's lines now carry its billed truss.
const lines = [
  { name: "Iron Truss pillar 12ft", qty: 4, unit: 240, total: 960 },
  { name: "Iron Truss beam 15ft", qty: 4, unit: 225, total: 900 },
  { name: "Batta", qtyUnit: "rft", qty: 130, unit: 1, total: 140 },
];

describe("a zone's truss lines carry its billed truss", () => {
  it("a Repeat zone (billed at 75%) - the lines add up to the billed figure, shares by plain value", () => {
    const out = fitTrussLinesToBilled(lines, 1500);
    expect(out.reduce((s, l) => s + l.total, 0)).toBe(1500);
    expect(out.map((l) => l.total)).toEqual([720, 675, 105]);
    expect(out[0]).toMatchObject({ unit: 180, qty: 4, name: "Iron Truss pillar 12ft" });
  });
  it("rounding rupees go to the biggest line, the sum stays exact", () => {
    const out = fitTrussLinesToBilled(lines, 1999);
    expect(out.reduce((s, l) => s + l.total, 0)).toBe(1999);
  });
  it("already equal, nothing priced, or nothing to fit: unchanged", () => {
    expect(fitTrussLinesToBilled(lines, 2000)).toBe(lines);
    const zero = [{ name: "Pole Truss beam 8ft", qty: 2, unit: 0, total: 0 }];
    expect(fitTrussLinesToBilled(zero, 500)).toBe(zero);
    expect(fitTrussLinesToBilled([], 500)).toEqual([]);
  });
  it("Deal Check fits each zone's lines (pieces + Batta) to that zone's billed truss, Repeat pieces no longer forced to Rs0", () => {
    const src = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(src).toContain("fitTrussLinesToBilled(_trLines, rowTrussBilled).forEach((l) => deptInv[\"Tenting\"].push(l));");
    expect(src).toContain("rowTrussBilled = netActual;");
    expect(src).not.toContain("...(listRepeatTruss ? { unit: 0, total: 0 } : {})");
    // the Repeat flag that IMS reads for standing vs load is still on every piece
    expect(src).toContain("trussUse: [{ ...trussUseOf(l.qty), fnIdx: fi, ...(listRepeatTruss ? { repeat: true } : {}) }]");
  });
});
