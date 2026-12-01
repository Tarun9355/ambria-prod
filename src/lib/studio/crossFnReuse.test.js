import { describe, it, expect } from "vitest";
import { groupConsecutiveFns, computeFnInvQty, sameTrussStructure } from "./crossFnReuse";

// Owner report 2026-12-02: about half the truss blocking was wrong while the Planning PDF was right -
// Deal Check took a same-named zone in the earlier function ("stage" in Mehendi and in Cocktail) as the
// same standing rig even when the trusses were different, so the later one's pillars/beams/batta were
// never listed or blocked.
describe("sameTrussStructure — only an identical rig is still standing", () => {
  const box = { trT: "box", dims: { L: 8, W: 8, H: 10 }, trussQty: 1, trussMaterial: "aluminium" };
  const singleU = { trT: "singleU", dims: { W: 29.5, H: 13 }, trussQty: 1, trussMaterial: "aluminium" };
  it("the same shape, dims, qty and material is the same structure", () => {
    expect(sameTrussStructure(box, { ...box })).toBe(true);
  });
  it("a different shape/size under the same zone key is NOT (Mehendi's 8×8 box vs Cocktail's 29.5 ft U)", () => {
    expect(sameTrussStructure(box, singleU)).toBe(false);
    expect(sameTrussStructure(box, { ...box, dims: { L: 12, W: 8, H: 10 } })).toBe(false);
  });
  it("a different truss qty or material is NOT", () => {
    expect(sameTrussStructure(box, { ...box, trussQty: 2 })).toBe(false);
    expect(sameTrussStructure(box, { ...box, trussMaterial: "iron" })).toBe(false);
  });
  it("an extra truss row on one side only is NOT; matching extra rows are", () => {
    expect(sameTrussStructure({ ...box, extraTrussRows: [singleU] }, box)).toBe(false);
    expect(sameTrussStructure({ ...box, extraTrussRows: [singleU] }, { ...box, extraTrussRows: [{ ...singleU }] })).toBe(true);
  });
  it("nothing to compare is never 'the same'", () => {
    expect(sameTrussStructure(null, box)).toBe(false);
    expect(sameTrussStructure(box, undefined)).toBe(false);
  });
});

describe("computeFnInvQty — FOC never earns reuse credit for a different function", () => {
  it("skips a FOC'd element entirely, counts an ordinary one normally", () => {
    const fnData = {
      enabledEls: { stage: true },
      zoneElements: { stage: [
        { invId: "chair1", qty: 20 },
        { invId: "sofa1", qty: 4, foc: true },
      ] },
    };
    expect(computeFnInvQty(fnData)).toEqual({ chair1: 20 });
  });
});

// Regression coverage for the Dept Ops "Inventory blocked" bug: three (or more) same-day/adjacent-
// day functions at one venue must land in ONE group, not three independent pairwise ones — that's
// what let each function's own reuse pool double/triple-count its siblings' needs as "already
// installed", netting every function's billed+displayed qty toward zero even though nothing was
// actually overbought.
describe("groupConsecutiveFns", () => {
  const fn = (fnVenue, fnDate) => ({ fnVenue, fnDate });

  it("groups three same-day functions at the same venue into one component", () => {
    const fns = [fn("Taj", "2026-10-19"), fn("Taj", "2026-10-19"), fn("Taj", "2026-10-19")];
    const groups = groupConsecutiveFns(fns);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[1]).toBe(groups[2]);
  });

  it("chains a venue's functions across consecutive days into one component", () => {
    const fns = [fn("Taj", "2026-10-19"), fn("Taj", "2026-10-20"), fn("Taj", "2026-10-21")];
    const groups = groupConsecutiveFns(fns);
    expect(groups[0]).toBe(groups[1]);
    expect(groups[1]).toBe(groups[2]);
  });

  it("keeps a different venue in its own group even on the same date", () => {
    const fns = [fn("Taj", "2026-10-19"), fn("Leela", "2026-10-19")];
    const groups = groupConsecutiveFns(fns);
    expect(groups[0]).not.toBe(groups[1]);
  });

  it("keeps the same venue separate across a gap day", () => {
    const fns = [fn("Taj", "2026-10-19"), fn("Taj", "2026-10-22")];
    const groups = groupConsecutiveFns(fns);
    expect(groups[0]).not.toBe(groups[1]);
  });

  it("transitively merges A-B-C even though A and C alone aren't adjacent", () => {
    // A (day 1) touches B (day 2); B (day 2) touches C (day 3) — A and C are 2 days apart on their
    // own, but all three must still land in one group via B.
    const fns = [fn("Taj", "2026-10-19"), fn("Taj", "2026-10-20"), fn("Taj", "2026-10-21")];
    const groups = groupConsecutiveFns(fns);
    expect(new Set(groups).size).toBe(1);
  });

  it("functions missing venue/date never group with anything", () => {
    const fns = [fn("Taj", "2026-10-19"), { fnVenue: "", fnDate: "" }, fn(undefined, undefined)];
    const groups = groupConsecutiveFns(fns);
    expect(groups[0]).not.toBe(groups[1]);
    expect(groups[1]).not.toBe(groups[2]);
  });
});
