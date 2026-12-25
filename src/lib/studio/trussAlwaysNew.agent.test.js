import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { findCrossFnReuseSource } from "./crossFnReuse.js";
import { repeatCatFor, trussDiscountedCosts } from "./pricing.js";
import { repeatBackedFns, repeatBackersOfEvent } from "../repeatGuard.js";
import { standingPartsAtVenue } from "../ims/deptLoadList.js";
import { atVenueOfEvent } from "../ims/atVenue.js";

// Owner rule 2026-12-02 (commit 22da0a17): truss is ALWAYS new. A zone's truss is Repeat only when the salesperson sets that zone's
// Truss & Masking Repeat chip - never because a same-named zone stood in another function (same venue or not) or another venue.

const box = (extra = {}) => ({ trT: "box", dims: { L: 8, W: 8, H: 10 }, trussQty: 1, trussMaterial: "aluminium", ...extra });
const fn = (fnIdx, fnVenue, fnDate, fnShift, zc) => ({
  fnIdx, fnVenue, fnDate, fnShift, fnType: `Fn${fnIdx}`,
  enabledEls: { stage: true }, zoneConfig: { stage: zc }, zoneElements: { stage: [] },
});
const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
const tab = readFileSync(new URL("../../pages/studio/dealcheck/tabs/DCTrussTab.jsx", import.meta.url), "utf8");

describe("(a) Valencia then Aura, same zone key, no chip -> nothing treats Aura's truss as standing", () => {
  const fns = [fn(0, "Valencia", "2026-12-05", "Dinner", box()), fn(1, "Aura", "2026-12-06", "Dinner", box())];
  it("cross-function reuse never pairs two different venues", () => {
    expect(findCrossFnReuseSource(fns[1], fns, { earlierOnly: true })).toBe(null);
  });
  it("the zone carries no Repeat chip, so its truss is priced in full", () => {
    expect(repeatCatFor(fns[1].zoneConfig.stage, "truss")).toBe(false);
    const costs = { pillarCost: 1000, beamCost: 600, battaCost: 200, actual: 1800 };
    expect(trussDiscountedCosts(costs, null, repeatCatFor(fns[1].zoneConfig.stage, "truss"))).toEqual({ pillarCost: 1000, beamCost: 600, battaCost: 200, actual: 1800 });
  });
});

describe("(b) same venue, two functions, identical rig, no chip -> still not Repeat", () => {
  const fns = [fn(0, "Valencia", "2026-12-05", "Lunch", box()), fn(1, "Valencia", "2026-12-05", "Dinner", box())];
  it("cross-function reuse still finds the earlier function (inventory items use it) ...", () => {
    expect(findCrossFnReuseSource(fns[1], fns, { earlierOnly: true })?.fnIdx).toBe(0);
  });
  it("... but Deal Check's truss decision reads the chip alone: Repeat price, pull skip and repeat listing", () => {
    expect(dc).toMatch(/const isRepeatManual = repeatCatFor\(zc\[zk\], "truss"\);\s*const isRepeat = isRepeatManual;\s*const skipTrussPull = isRepeatManual;/);
    expect(dc).toMatch(/const listRepeatTruss = isRepeatManual;\s*const repeatFabMult = isRepeat \? 0\.75 : 1;/);
    expect(dc).not.toMatch(/crossFnZc|sameTrussStructure\(/);
    // the truss cost is discounted only through isRepeat
    expect(dc).toMatch(/trussDiscountedCosts\(pv\.costs, _detail, isRepeat\)\.actual/);
  });
  it("Deal Check's Truss tab agrees (chip only)", () => {
    expect(tab).toMatch(/const isRepeat = repeatCatFor\(zCfg, "truss"\);/);
    expect(tab).not.toMatch(/crossFnPrevFn|findCrossFnReuseSource\(/);
  });
  it("the identical rig is still full price with no chip", () => {
    const costs = { pillarCost: 800, beamCost: 400, battaCost: 100, actual: 1300 };
    expect(trussDiscountedCosts(costs, null, false).actual).toBe(1300);
  });
});

describe("(c) chip on -> Repeat, listed with trussUse[].repeat, standing only when the function's Repeat is backed", () => {
  const zc = box({ repeatCats: { truss: true } });
  it("the chip makes it Repeat and prices it at the Repeat rate (25% off)", () => {
    expect(repeatCatFor(zc, "truss")).toBe(true);
    const costs = { pillarCost: 1000, beamCost: 600, battaCost: 200, actual: 1800 };
    expect(trussDiscountedCosts(costs, null, true)).toEqual({ pillarCost: 750, beamCost: 450, battaCost: 150, actual: 1350 });
  });
  it("Deal Check lists a chip zone's pieces at its billed Repeat rate (was ₹0), marked repeat", () => {
    expect(dc).toMatch(/fitTrussLinesToBilled\(_trLines, rowTrussBilled\)/); // since 2026-12-25 the pieces carry the zone's billed (Repeat-rate) truss, not Rs0 (QA RC-311 follow-up)
    expect(dc).toMatch(/trussUse: \[\{ \.\.\.trussUseOf\(l\.qty\), fnIdx: fi, \.\.\.\(listRepeatTruss \? \{ repeat: true \} : \{\}\) \}\]/);
  });
  const line = { id: "p12", name: "Truss pillar 12ft", qty: 10, trussUse: [{ zone: "Stage", fnIdx: 1, qty: 4, repeat: true }, { zone: "Entry", fnIdx: 1, qty: 6 }] };
  it("backed (repeatBacked has the function) -> the Repeat zone's pieces stand, the rest loads", () => {
    expect(standingPartsAtVenue(line, new Set([1]))).toMatchObject({ repeatPart: 4, load: 6 });
  });
  it("not backed -> everything loads", () => {
    expect(standingPartsAtVenue(line, new Set([0]))).toBe(null);
    expect(standingPartsAtVenue(line, new Set())).toBe(null);
  });
  it("a line with no Repeat zone never stands, whatever is backed", () => {
    expect(standingPartsAtVenue({ ...line, trussUse: [{ zone: "Entry", fnIdx: 1, qty: 10 }] }, new Set([1]))).toBe(null);
  });
});

describe("(d) repeatGuard: an event at Valencia the day before never backs an Aura Repeat", () => {
  it("another booking at a different hall does not back it", () => {
    const mine = [{ venue: "Aura", date: "2026-12-06", shift: "Dinner" }];
    const others = [{ venue: "Valencia", date: "2026-12-05", shift: "Dinner" }];
    expect(repeatBackedFns(mine, others).has(0)).toBe(false);
  });
  it("the same hall the day before does back it (control)", () => {
    const mine = [{ venue: "Aura", date: "2026-12-06", shift: "Dinner" }];
    const others = [{ venue: "Aura", date: "2026-12-05", shift: "Dinner" }];
    expect(repeatBackedFns(mine, others).has(0)).toBe(true);
  });
  it("an earlier function of the SAME booking at Valencia does not back Aura either", () => {
    expect(repeatBackedFns([{ venue: "Valencia", date: "2026-12-05", shift: "Lunch" }, { venue: "Aura", date: "2026-12-05", shift: "Dinner" }]).has(1)).toBe(false);
  });
  it("IMS-shape event: Aura's truss Repeat chip with only a Valencia event before -> flagged 'nothing set up here before'", () => {
    const sel = { id: "eoA", clientId: "cA", functionsDetail: [{ type: "Wedding", venue: "Aura", date: "2026-12-06", shift: "Dinner",
      zones: { stage: box({ repeatCats: { truss: true } }) }, enabledEls: { stage: true }, elements: {} }] };
    const eventOrders = [sel, { id: "eoV", clientId: "cV", status: "confirmed", functionsDetail: [{ venue: "Valencia", date: "2026-12-05", shift: "Dinner" }] }];
    expect(repeatBackersOfEvent(sel, eventOrders).has(0)).toBe(false);
    const a = atVenueOfEvent(sel, {}, [], eventOrders);
    expect(a.repeatWithoutSetup).toEqual([{ fi: 0, venue: "Aura", date: "2026-12-06" }]);
    expect(a.markedRepeat({ trussUse: [{ qty: 4, repeat: true }] })).toBe(true);
  });
});

describe("transport carryover carries no truss (fixed 2026-12-02 after the audit)", () => {
  // StudioApp.jsx's same-venue truck carryover (computeFnSubQty of the previous function) used to net the next function's
  // "Truss" / "Masking" / "Liza" / "Curtains" truck loads with no chip. It now carries platform / carpet / items only.
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const fnSub = app.slice(app.indexOf("function computeFnSubQty("), app.indexOf("return qty;", app.indexOf("function computeFnSubQty(")));
  it("computeFnSubQty adds no Truss / Masking / Liza / Curtains", () => {
    expect(fnSub).not.toMatch(/add\("Truss"/);
    expect(fnSub).not.toMatch(/add\("Masking"|add\("Liza"|add\("Curtains"/);
    expect(fnSub).toMatch(/add\("Platform", sqft\)/);
  });
  it("Deal Check no longer looks up the previous function for truss", () => {
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).not.toMatch(/const crossFnPrevFn = findCrossFnReuseSource\(fn, fns, \{ earlierOnly: true \}\)/);
  });
});
