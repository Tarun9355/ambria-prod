import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { repeatOffZc, repeatOffEl, repeatOffFn, zoneHasRepeat } from "./repeatOff.js";
import { repeatCatFor, maskingRepeatOn, fabricPartRepeatOn } from "./pricing.js";

describe("repeatOff - a Repeat with nothing standing before it prices as Fresh", () => {
  it("switches the zone toggle and every category chip off", () => {
    const zc = { repeat: true, repeatCats: { truss: true, print: false }, dims: { L: 10 } };
    const off = repeatOffZc(zc);
    ["elements", "truss", "platform", "print"].forEach((c) => expect(repeatCatFor(off, c)).toBe(false));
    expect(off.dims).toEqual({ L: 10 });
    expect(zc.repeat).toBe(true); // the saved config is untouched
  });

  it("a chip set Repeat on a Fresh zone is switched off too", () => {
    const off = repeatOffZc({ repeat: false, repeatCats: { platform: true } });
    expect(repeatCatFor(off, "platform")).toBe(false);
  });

  it("switches each truss row's masking / Liza / curtain Repeat button off, extra rows included", () => {
    const zc = { mkRep: true, fabLizaRep: true, extraTrussRows: [{ fabCurtainRep: true }, { mkRep: false }] };
    const off = repeatOffZc(zc);
    expect(maskingRepeatOn(off, false)).toBe(false);
    expect(fabricPartRepeatOn(off, "fabLizaRep", false)).toBe(false);
    expect(fabricPartRepeatOn(off.extraTrussRows[0], "fabCurtainRep", false)).toBe(false);
    expect(off.extraTrussRows[1]).toBe(zc.extraTrussRows[1]);
  });

  it("gives the same object back when nothing is Repeat", () => {
    const zc = { repeat: false, repeatCats: { truss: false }, extraTrussRows: [{ mkRep: false }] };
    expect(repeatOffZc(zc)).toBe(zc);
    const el = { invId: "X", repeatOverride: false };
    expect(repeatOffEl(el)).toBe(el);
  });

  it("an element's own Repeat chip reads Fresh", () => {
    expect(repeatOffEl({ invId: "X", repeatOverride: true }).repeatOverride).toBe(false);
  });

  it("strips a whole function snapshot, cached per snapshot", () => {
    const fn = { fnIdx: 0, zoneConfig: { stage: { repeat: true } }, zoneElements: { stage: [{ invId: "A", repeatOverride: true }, { invId: "B" }] } };
    const off = repeatOffFn(fn);
    expect(off).not.toBe(fn);
    expect(off.zoneConfig.stage.repeat).toBe(false);
    expect(off.zoneElements.stage[0].repeatOverride).toBe(false);
    expect(off.zoneElements.stage[1]).toBe(fn.zoneElements.stage[1]);
    expect(repeatOffFn(fn)).toBe(off);
    const fresh = { fnIdx: 1, zoneConfig: { stage: { repeat: false } }, zoneElements: {} };
    expect(repeatOffFn(fresh)).toBe(fresh);
  });

  it("zoneHasRepeat sees the toggle, a chip, a truss row button or an element chip", () => {
    expect(zoneHasRepeat({ repeat: true }, [])).toBe(true);
    expect(zoneHasRepeat({ repeatCats: { print: true } }, [])).toBe(true);
    expect(zoneHasRepeat({ mkRep: true }, [])).toBe(true);
    expect(zoneHasRepeat({}, [{ repeatOverride: true }])).toBe(true);
    expect(zoneHasRepeat({ repeat: false }, [{ repeatOverride: false }])).toBe(false);
  });
});

describe("Studio wiring (source guards)", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");

  it("prices an unbacked function's elements, totals, trucks and breakdowns with Repeat off", () => {
    expect(app).toMatch(/const repeatUnbackedFns = useMemo/);
    expect(app).toMatch(/getElPriceRaw = useCallback\(\(el, zc, opts, venueName\) => \{\n\s+if \(repeatUnbackedFns\.has\(opts\?\.fnIdx \?\? activeFnIdx\)\)/);
    expect(app).toMatch(/if \(fnIdx != null && repeatUnbackedFns\.has\(fnIdx\)\) \{ zc = repeatOffZc\(zc\); el = repeatOffEl\(el\); \}/);
    expect(app).toMatch(/const calcFunctionCost = useCallback\(\(fnDataIn\) => \{[\s\S]{0,120}const fnData = repeatOffForFn\(fnDataIn\)/);
    expect(app).toMatch(/const calcFunctionBreakdown = useCallback\(\(fnDataIn\) => \{\n\s+const fnData = repeatOffForFn\(fnDataIn\)/);
    expect(app).toMatch(/const buildZonesForFn = useCallback\(\(fnDataIn\) => \{\n\s+const fnData = repeatOffForFn\(fnDataIn\)/);
    expect(app).toMatch(/const activeRepeatBacked = !repeatUnbackedFns\.has\(activeFnIdx\);/);
  });

  it("Build won't switch Repeat on with nothing standing before, and offers Set Fresh", () => {
    expect(build).toMatch(/const toggleRepeat = \(k\) => \{ if \(!isRepeat\(k\) && repeatBlocked\(\)\) return;/);
    expect(build).toMatch(/const toggleRepeatCat = \(k, cat\) => \(!isRepeatCat\(k, cat\) && repeatBlocked\(\)\)/);
    expect(build).toMatch(/if \(next === true && repeatBlocked\(\)\) return;/);
    expect(build).toMatch(/Repeat not possible · Set Fresh/);
    expect(build).toMatch(/const rep = \(cat\) => activeRepeatBacked && repeatCatFor\(zc, cat\);/);
  });
});
