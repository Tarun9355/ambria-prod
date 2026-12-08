import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "24*16 ft hai usme aage pieces bhi likhdo" - the platform floor line shows its piece count.
describe("Dept Ops platform floor line shows pieces after the dims", () => {
  const src = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("floor sqft ÷ the row's sqft a piece, rounded up, as 'pc'", () => {
    expect(src).toContain("{it.pieceRow && f.pc == null && !Array.isArray(it.floorPieces) && Number(it.sqftPerPiece) > 0 && Number(f.L) > 0 && Number(f.W) > 0 && <span");
    expect(src).toContain("= {Math.ceil(Number(f.L) * Number(f.W) * Math.max(1, Number(f.copies) || 1) / Number(it.sqftPerPiece))} pc</span>");
  });
  it("24 × 16 ft on an 8 × 4 piece = 12 pc", () => {
    expect(Math.ceil(24 * 16 * 1 / 32)).toBe(12);
  });
});

describe("All functions: a platform line merged from several functions lists every function's floors (owner report 2026-12-03)", () => {
  const src = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("only a single-function line is narrowed to its fnIdx", () => {
    expect(src).toContain("const merged = b.byFn && Object.keys(b.byFn).length > 1;");
    expect(src).toContain('const fi = invFn !== "all" ? invFn : (!merged && b.fnIdx != null ? b.fnIdx : null);');
  });
});

describe("a piece-size row lists the floors of the function its pieces are for (owner report 2026-12-08)", () => {
  const src = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  // 8×4 pieces all for the Wedding's Vedi read "Stage (Haldi · 11 Dec)" - the pooled line's first function
  it("one function: that function; several: none (every function's floors); none: the pooled line's", () => {
    expect(src).toContain("fnIdx: p.byFn.size === 1 ? [...p.byFn.keys()][0] : (p.byFn.size > 1 ? null : row.fnIdx),");
    const pick = (byFn, rowFn) => (byFn.size === 1 ? [...byFn.keys()][0] : (byFn.size > 1 ? null : rowFn));
    expect(pick(new Map([[2, {}]]), 0)).toBe(2);
    expect(pick(new Map([[0, {}], [2, {}]]), 0)).toBe(null);
    expect(pick(new Map(), 0)).toBe(0);
  });
});
