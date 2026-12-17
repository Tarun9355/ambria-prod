import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { platformPullPlan, platformPieceKey } from "./platformEngine";

// Owner report 2026-12-03: Platform 8*4 (×30) listed Stage 24×32 "= 24 pc" + Side Lounge 12×20 "= 8 pc", and Platform 6*4 (×2)
// listed "= 32 pc" + "= 10 pc" - each floor's sqft ÷ that one size, not what the mixed plan really pulls.
describe("platformPullPlan: each floor carries its own piece count per size", () => {
  const trussInv = { platforms: [
    { id: "p84", label: "Platform 8*4*4''", lengthFt: 8, widthFt: 4, stock: 30, material: "Wood", thicknessIn: 4 },
    { id: "p64", label: "Platform 6*4", lengthFt: 6, widthFt: 4, stock: 40, material: "Wood", thicknessIn: 4 },
  ] };
  const plan = platformPullPlan([{ L: 24, W: 32, label: "Stage", fnIdx: 0 }, { L: 12, W: 20, label: "Side Lounge", fnIdx: 0 }], trussInv);

  it("per-floor counts add up to each size's line total", () => {
    plan.pieces.forEach((p) => {
      const k = platformPieceKey(p);
      expect(plan.floors.reduce((s, f) => s + (f.pieces[k] || 0), 0)).toBe(p.qty);
    });
  });

  it("each floor's pieces cover the floor, and floors keep their fnIdx", () => {
    plan.floors.forEach((f) => {
      const sqft = plan.pieces.reduce((s, p) => s + (f.pieces[platformPieceKey(p)] || 0) * p.sqftPerPiece, 0);
      expect(sqft).toBeGreaterThanOrEqual(f.L * f.W);
      expect(f.fnIdx).toBe(0);
    });
  });

  it("a copies floor gives one entry per copy", () => {
    const p2 = platformPullPlan([{ L: 8, W: 8, copies: 3, fnIdx: 1 }], trussInv);
    expect(p2.floors).toHaveLength(3);
    p2.floors.forEach((f) => expect(f.pieces.p84).toBe(2));
  });
});

describe("Dept Ops platform piece line uses the plan's per-floor count", () => {
  const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("wires floorPieces through and prints it", () => {
    expect(s).toContain("m.floorPieces.push({ fnIdx: fl.fnIdx ?? fnIdx, L: fl.L, W: fl.W, n: Number(fl.pieces?.[key]) || 0,");
    expect(s).toContain("floorPieces: p.floorPieces,");
    expect(s).toContain("{it.pieceRow && f.pc > 0 &&");
    expect(s).toContain(".filter((f) => f.pc !== 0);");
  });
});

describe("each floor says how it is made up when it takes several sizes", () => {
  const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("carries the mix and prints it under the floor", () => {
    expect(s).toContain("mix: plan.pieces.map((q) => ({ name: platformPieceName(q), sqft: Number(q.sqftPerPiece) || 0, n: Number(fl.pieces?.[platformPieceKey(q)]) || 0 })).filter((q) => q.n > 0) }));");
    expect(s).toContain("{it.pieceRow && Array.isArray(f.mix) && f.mix.length > 1 && (() => {");
    expect(s).toContain("const others = f.mix.filter((q) => q.name !== it.name);");
    expect(s).toContain("↳ Same floor also takes {others.map((q) => `${q.n} × ${q.name}`).join(\" + \")}");
    expect(s).toContain('" · sizes mixed so it fits exactly"');
  });
});

describe("Hindi: the floor's other-sizes line reads as Hindi", () => {
  it("translates the phrase, keeps numbers and piece names", async () => {
    const { uiHindi } = await import("./uiHindi");
    const out = uiHindi("↳ Same floor also takes 2 × Platform 6*4");
    expect(out).toContain("इसी फ़्लोर में साथ में लगेंगे:");
    expect(out).toContain("2 ×");
    expect(out).toContain("6*4");
    expect(uiHindi("platform structure (blended Wood+Iron rate)")).toBe("प्लेटफ़ॉर्म ढांचा (लकड़ी+लोहा, मिला-जुला रेट)");
  });
});

// Owner report 2026-12-16: the blue note under a Platform piece row read "448 already at the venue ... 1312 to load" beside ×41 pc / ×55 pc.
// qty / rentalQty on a piece row are SQFT (14 pc and 41 pc of 32 sqft), so the note must go through shownQty like the columns do.
describe("the 'already at the venue' note counts pieces, not sqft", () => {
  const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("converts both numbers with shownQty", () => {
    expect(s).toContain("const there = shownQty(it, it.rentalQty - it.qty), load = shownQty(it, it.qty);");
    expect(s).toContain("`${there.n} already at the venue from the day before — ${load.n} to load${dl ?");
    expect(s).not.toContain("${it.rentalQty - it.qty} already at the venue");
  });
});
