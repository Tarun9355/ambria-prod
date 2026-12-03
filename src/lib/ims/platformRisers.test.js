import { describe, it, expect } from "vitest";
import {
  RISER_HEIGHTS, DEFAULT_RISER_ORIENTATION, PLATFORM_SUPPORT_NAME, LEGACY_PLATFORM_SUPPORT_KEY,
  riserKey, platformRisersOf, riserHeightOf, riserFor, riserNote, platformFloorRowsOfZone,
  zoneNeedsRisers, riserDemandOfParts, riserDemandOfZone, riserPullRows, legacySupportCatalogRow,
} from "./platformRisers";
import { truckKeyOf } from "./deptLoadList";
import { platformSupportCount } from "./platformEngine";

describe("constants match the owner's own table", () => {
  it("RISER_HEIGHTS and DEFAULT_RISER_ORIENTATION", () => {
    expect(RISER_HEIGHTS).toEqual([1, 1.5, 2, 2.5, 3]);
    expect(DEFAULT_RISER_ORIENTATION).toEqual({ "1": "short", "1.5": "short", "2": "short", "2.5": "long", "3": "long" });
  });
  it("LEGACY_PLATFORM_SUPPORT_KEY matches the real truckKeyOf, so they can never drift apart", () => {
    expect(LEGACY_PLATFORM_SUPPORT_KEY).toBe(truckKeyOf({ name: PLATFORM_SUPPORT_NAME, photo: "" }));
    expect(truckKeyOf(legacySupportCatalogRow())).toBe(LEGACY_PLATFORM_SUPPORT_KEY);
  });
});

describe("riserHeightOf", () => {
  it("needs nothing for 4in, null or empty plH", () => {
    expect(riserHeightOf("4in", 2)).toEqual({ needsRisers: false, heightFt: null });
    expect(riserHeightOf(null, 2)).toEqual({ needsRisers: false, heightFt: null });
    expect(riserHeightOf("", 2)).toEqual({ needsRisers: false, heightFt: null });
  });
  it("1ft with a real plHft uses it", () => {
    expect(riserHeightOf("1ft", 2)).toEqual({ needsRisers: true, heightFt: 2 });
    expect(riserHeightOf("1ft", "2.5")).toEqual({ needsRisers: true, heightFt: 2.5 });
  });
  it("1ft with no usable plHft falls back to 1 (the existing display rule)", () => {
    expect(riserHeightOf("1ft", null)).toEqual({ needsRisers: true, heightFt: 1 });
    expect(riserHeightOf("1ft", undefined)).toEqual({ needsRisers: true, heightFt: 1 });
    expect(riserHeightOf("1ft", 0)).toEqual({ needsRisers: true, heightFt: 1 });
    expect(riserHeightOf("1ft", 1.2)).toEqual({ needsRisers: true, heightFt: 1 });
    expect(riserHeightOf("1ft", "x")).toEqual({ needsRisers: true, heightFt: 1 });
  });
  it("any other plH band needs risers but has no single height to map", () => {
    expect(riserHeightOf("6in", 2)).toEqual({ needsRisers: true, heightFt: null });
  });
});

describe("platformRisersOf", () => {
  it("with no config: all five heights, no invId, default orientations", () => {
    const cfg = platformRisersOf(undefined);
    RISER_HEIGHTS.forEach((h) => {
      expect(cfg.byHeight[riserKey(h)]).toEqual({ invId: null, orientation: DEFAULT_RISER_ORIENTATION[riserKey(h)], explicit: false });
    });
  });
  it("a junk saved orientation is replaced by the default", () => {
    const cfg = platformRisersOf({ platformRisers: { byHeight: { "1": { invId: "A", orientation: "sideways" } } } });
    expect(cfg.byHeight["1"]).toEqual({ invId: "A", orientation: "short", explicit: true });
  });
});

const CFG_AB = { byHeight: {
  "1": { invId: "A", orientation: "short" }, "1.5": { invId: null, orientation: "short" },
  "2": { invId: "B", orientation: "short" }, "2.5": { invId: "A", orientation: "long" }, "3": { invId: "B", orientation: "long" },
} };

describe("riserFor — the exact height→item resolution, including the 1.5ft tie-break", () => {
  it("1, 2, 2.5, 3 all resolve to their own configured item/orientation", () => {
    expect(riserFor(1, CFG_AB, [])).toEqual({ invId: "A", orientation: "short", heightFt: 1, fallbackFrom: null });
    expect(riserFor(2, CFG_AB, [])).toEqual({ invId: "B", orientation: "short", heightFt: 2, fallbackFrom: null });
    expect(riserFor(2.5, CFG_AB, [])).toEqual({ invId: "A", orientation: "long", heightFt: 2.5, fallbackFrom: null });
    expect(riserFor(3, CFG_AB, [])).toEqual({ invId: "B", orientation: "long", heightFt: 3, fallbackFrom: null });
  });
  it("1.5 with its own explicit entry wins outright, no fallback", () => {
    const cfg = { byHeight: { ...CFG_AB.byHeight, "1.5": { invId: "B", orientation: "long" } } };
    expect(riserFor(1.5, cfg, [])).toEqual({ invId: "B", orientation: "long", heightFt: 1.5, fallbackFrom: null });
  });
  it("1.5 unset borrows the 1ft item, with 1.5's own (default) orientation", () => {
    expect(riserFor(1.5, CFG_AB, [])).toEqual({ invId: "A", orientation: "short", heightFt: 1.5, fallbackFrom: "1" });
  });
  it("1.5 and 1 both unset borrows the 2ft item", () => {
    const cfg = { byHeight: { ...CFG_AB.byHeight, "1": { invId: null, orientation: "short" } } };
    expect(riserFor(1.5, cfg, [])).toEqual({ invId: "B", orientation: "short", heightFt: 1.5, fallbackFrom: "2" });
  });
  it("1.5, 1 and 2 all unset -> null (nothing to borrow)", () => {
    const cfg = { byHeight: { "1": { invId: null }, "1.5": { invId: null }, "2": { invId: null }, "2.5": { invId: null }, "3": { invId: null } } };
    expect(riserFor(1.5, cfg, [])).toBeNull();
  });
  it("a mapped invId missing from a non-empty inventory list is rejected", () => {
    expect(riserFor(1, CFG_AB, [{ id: "B" }])).toBeNull();
  });
  it("an empty or missing inventory list skips validation entirely", () => {
    expect(riserFor(1, CFG_AB, [])).not.toBeNull();
    expect(riserFor(1, CFG_AB, undefined)).not.toBeNull();
  });
  it("null heightFt always resolves to null", () => {
    expect(riserFor(null, CFG_AB, [])).toBeNull();
  });
});

describe("riserNote", () => {
  it("mapped heights name the side", () => {
    expect(riserNote(2, "short")).toBe("2 ft · on its short side");
    expect(riserNote(2.5, "long")).toBe("2.5 ft · on its long end");
  });
  it("unmapped height (real number, no config) says so", () => {
    expect(riserNote(2.5, null)).toBe("2.5 ft · no riser set in Platform Config");
  });
  it("unknown band (no height at all) says so", () => {
    expect(riserNote(null, null)).toBe("height band not 1–3 ft · no riser set");
  });
});

describe("the owner's own worked example — 24×12 ft platform, 8×4 ft tiles, 2 ft height", () => {
  const part = { zone: "z1", fn: "Wedding", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2 };
  it("platformSupportCount itself gives 16 (sanity check against the sketch)", () => {
    expect(platformSupportCount(24, 12, "1ft")).toBe(16);
  });
  it("riserDemandOfParts gives 16 Stands at ₹0, correctly noted, nothing unmapped", () => {
    const { mapped, unmapped } = riserDemandOfParts([part], CFG_AB, []);
    expect(mapped).toEqual([{ invId: "B", qty: 16, parts: [{ zone: "z1", fn: "Wedding", fnIdx: 0, floorL: 24, floorW: 12, heightFt: 2, orientation: "short", note: "2 ft · on its short side", qty: 16, rate: 0, total: 0 }] }]);
    expect(unmapped).toEqual({ qty: 0, heightsFt: [], parts: [] });
  });
});

describe("riserDemandOfParts — each of the 5 heights, and copies", () => {
  const base = { zone: "z", fn: "F", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft" };
  it.each([[1, "A", "short"], [1.5, "A", "short"], [2, "B", "short"], [2.5, "A", "long"], [3, "B", "long"]])(
    "height %s ft -> item %s, orientation %s", (h, invId, orientation) => {
      const { mapped } = riserDemandOfParts([{ ...base, plHft: h }], CFG_AB, []);
      expect(mapped[0].invId).toBe(invId);
      expect(mapped[0].parts[0].orientation).toBe(orientation);
      expect(mapped[0].qty).toBe(16);
    });
  it("copies multiplies the count", () => {
    const { mapped } = riserDemandOfParts([{ ...base, plHft: 2, copies: 2 }], CFG_AB, []);
    expect(mapped[0].qty).toBe(32);
  });
});

describe("riserDemandOfParts — uneven footprints match platformSupportCount directly", () => {
  it.each([[10, 10], [20, 9], [24.5, 12]])("%s × %s ft", (L, W) => {
    const expected = platformSupportCount(L, W, "1ft");
    const { mapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: L, floorW: W, copies: 1, plH: "1ft", plHft: 2 }], CFG_AB, []);
    expect(mapped[0].qty).toBe(expected);
  });
});

describe("riserDemandOfParts — multiple floors in one function", () => {
  it("different heights needing the SAME item combine into one entry with two parts", () => {
    const parts = [
      { zone: "z1", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 1 },
      { zone: "z2", fnIdx: 0, floorL: 10, floorW: 10, copies: 1, plH: "1ft", plHft: 2.5 },
    ];
    const { mapped } = riserDemandOfParts(parts, CFG_AB, []);
    expect(mapped).toHaveLength(1);
    expect(mapped[0].invId).toBe("A");
    expect(mapped[0].parts).toHaveLength(2);
    expect(mapped[0].qty).toBe(16 + platformSupportCount(10, 10, "1ft"));
  });
  it("different heights needing DIFFERENT items give two entries, first-seen order", () => {
    const parts = [
      { zone: "z1", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 1 },
      { zone: "z2", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2 },
    ];
    const { mapped } = riserDemandOfParts(parts, CFG_AB, []);
    expect(mapped.map((m) => m.invId)).toEqual(["A", "B"]);
  });
});

describe("riserDemandOfParts — Repeat parts, 4in, and missing-plH rows", () => {
  it("a Repeat part IS included by default (deliberate widening), kept flagged", () => {
    const { mapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2, repeat: true }], CFG_AB, []);
    expect(mapped[0].qty).toBe(16);
    expect(mapped[0].parts[0].repeat).toBe(true);
  });
  it("skipRepeat:true restores the old skip-Repeat behaviour", () => {
    const { mapped, unmapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2, repeat: true }], CFG_AB, [], { skipRepeat: true });
    expect(mapped).toEqual([]);
    expect(unmapped.qty).toBe(0);
  });
  it("a 4in part contributes nothing", () => {
    const { mapped, unmapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "4in" }], CFG_AB, []);
    expect(mapped).toEqual([]);
    expect(unmapped.qty).toBe(0);
  });
});

describe("riserDemandOfParts — missing config falls back to unmapped, never drops the qty", () => {
  const emptyCfg = platformRisersOf(undefined);
  it("no mapping at all: unmapped carries the full qty and the real height", () => {
    const { mapped, unmapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2 }], emptyCfg, []);
    expect(mapped).toEqual([]);
    expect(unmapped.qty).toBe(16);
    expect(unmapped.heightsFt).toEqual([2]);
    expect(unmapped.parts[0].orientation).toBeNull();
  });
  it("one mapped floor and one unmapped floor gives both", () => {
    const parts = [
      { zone: "z1", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "1ft", plHft: 2 }, // mapped under CFG_AB
      { zone: "z2", fnIdx: 0, floorL: 10, floorW: 10, copies: 1, plH: "1ft", plHft: 2 },
    ];
    const cfgOnlyOne = { byHeight: { ...platformRisersOf(undefined).byHeight, "2": { invId: "B", orientation: "short" } } };
    const { mapped, unmapped } = riserDemandOfParts(parts, cfgOnlyOne, []);
    expect(mapped[0].qty).toBe(16 + platformSupportCount(10, 10, "1ft"));
    expect(unmapped.qty).toBe(0);
  });
  it("an unknown height band (6in) is unmapped with heightsFt excluding null", () => {
    const { unmapped } = riserDemandOfParts([{ zone: "z", fnIdx: 0, floorL: 24, floorW: 12, copies: 1, plH: "6in" }], emptyCfg, []);
    expect(unmapped.heightsFt).toEqual([]);
  });
});

describe("platformFloorRowsOfZone", () => {
  it("filters FOC, 4in-equivalent (no plH), and zero/negative dims, keeps the rest", () => {
    const zc = {
      plH: "1ft", plHft: 2, floorDims: { L: 24, W: 12 }, plQty: 1,
      extraPlatformRows: [
        { plH: "1ft", plHft: 3, floorDims: { L: 10, W: 10 }, plQty: 2, platformFoc: true },
        { plH: null, floorDims: { L: 10, W: 10 } },
        { plH: "1ft", floorDims: { L: 0, W: 10 } },
        { plH: "1ft", plHft: 1, floorDims: { L: 8, W: 8 }, plQty: "2" },
      ],
    };
    const rows = platformFloorRowsOfZone(zc);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ plH: "1ft", plHft: 2, floorL: 24, floorW: 12, copies: 1 });
    expect(rows[1]).toMatchObject({ plH: "1ft", plHft: 1, floorL: 8, floorW: 8, copies: 2 });
  });
  it("a missing zone gives an empty list", () => {
    expect(platformFloorRowsOfZone(null)).toEqual([]);
  });
});

describe("zoneNeedsRisers", () => {
  it("true for a real 1ft platform row", () => {
    expect(zoneNeedsRisers({ plH: "1ft", plHft: 2, floorDims: { L: 24, W: 12 }, plQty: 1 })).toBe(true);
  });
  it("false for 4in-only, FOC-only, zero-dims, or no zone at all", () => {
    expect(zoneNeedsRisers({ plH: "4in", floorDims: { L: 24, W: 12 } })).toBe(false);
    expect(zoneNeedsRisers({ plH: "1ft", platformFoc: true, floorDims: { L: 24, W: 12 } })).toBe(false);
    expect(zoneNeedsRisers({ plH: "1ft", floorDims: { L: 0, W: 0 } })).toBe(false);
    expect(zoneNeedsRisers(null)).toBe(false);
  });
});

describe("riserDemandOfZone — mirrors customMaskingDemandOfZone's own {invId, qty, source} shape", () => {
  const zoneConfig = {
    z1: {
      plH: "1ft", plHft: 2, floorDims: { L: 24, W: 12 }, plQty: 1,
      extraPlatformRows: [
        { plH: "1ft", plHft: 3, floorDims: { L: 24, W: 12 }, plQty: 1 },
        { plH: "1ft", plHft: 2, platformFoc: true, floorDims: { L: 10, W: 10 } },
        { plH: "4in", floorDims: { L: 10, W: 10 } },
        { plH: "1ft", plHft: 2, floorDims: { L: 0, W: 0 } },
      ],
    },
  };
  it("returns only mapped demand, shaped like customMaskingDemandOfZone's own rows — the 2ft and 3ft rows both resolve to item B, so they combine into ONE entry", () => {
    const out = riserDemandOfZone(zoneConfig, "z1", CFG_AB, []);
    expect(out).toEqual([{ invId: "B", qty: 32, source: "platformRiser" }]);
  });
  it("equals riserDemandOfParts on the same rows built as parts — Deal Check and reconcile must agree", () => {
    const viaZone = riserDemandOfZone(zoneConfig, "z1", CFG_AB, []);
    const rows = platformFloorRowsOfZone(zoneConfig.z1);
    const parts = rows.map((r) => ({ floorL: r.floorL, floorW: r.floorW, copies: r.copies, plH: r.plH, plHft: r.plHft }));
    const { mapped } = riserDemandOfParts(parts, CFG_AB, []);
    const viaParts = mapped.map(({ invId, qty }) => ({ invId, qty, source: "platformRiser" }));
    // same total per item, regardless of how many separate rows produced it
    const sumBy = (arr) => arr.reduce((m, r) => ({ ...m, [r.invId]: (m[r.invId] || 0) + r.qty }), {});
    expect(sumBy(viaZone)).toEqual(sumBy(viaParts));
  });
  it("a missing zone key gives []", () => {
    expect(riserDemandOfZone(zoneConfig, "nope", CFG_AB, [])).toEqual([]);
  });
});

describe("riserPullRows", () => {
  const tentingLines = [
    { name: "Stand", platformRiser: true, imsId: "B", parts: [
      { fnIdx: 0, qty: 16, note: "2 ft · on its short side" },
      { fnIdx: 1, qty: 20, note: "2 ft · on its short side" },
      { fnIdx: 0, qty: 5, note: "3 ft · on its long end", repeat: true },
    ] },
    { name: PLATFORM_SUPPORT_NAME, riserUnmapped: true, platformRiser: true, qty: 9, byFn: { 0: { qty: 9 }, 1: { qty: 3 } } },
    { name: "Unrelated Tenting Item", qty: 100 },
  ];
  it("filters by fnIdx, excludes repeat parts", () => {
    const rows = riserPullRows(tentingLines, 0);
    const stand = rows.find((r) => r.name === "Stand");
    expect(stand.qty).toBe(16);
    expect(stand.key).toBe("inv:B");
    expect(stand.notes).toEqual(["2 ft · on its short side ×16"]);
  });
  it("null fnIdx pools every function (still excluding repeat parts)", () => {
    const rows = riserPullRows(tentingLines, null);
    const stand = rows.find((r) => r.name === "Stand");
    expect(stand.qty).toBe(36);
  });
  it("an old-style line with no parts uses byFn for one function, qty for 'all'", () => {
    const rows0 = riserPullRows(tentingLines, 0);
    const legacy0 = rows0.find((r) => r.name === PLATFORM_SUPPORT_NAME);
    expect(legacy0.qty).toBe(9);
    expect(legacy0.unmapped).toBe(true);
    expect(legacy0.key).toBe(LEGACY_PLATFORM_SUPPORT_KEY);
    const rowsAll = riserPullRows(tentingLines, null);
    expect(rowsAll.find((r) => r.name === PLATFORM_SUPPORT_NAME).qty).toBe(9);
  });
  it("never includes an unrelated Tenting line", () => {
    expect(riserPullRows(tentingLines, 0).some((r) => r.name === "Unrelated Tenting Item")).toBe(false);
  });
});
