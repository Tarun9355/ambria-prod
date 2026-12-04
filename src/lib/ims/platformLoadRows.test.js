import { describe, it, expect } from "vitest";
import {
  PLATFORM_PIECE_PREFIX, isPooledPlatformRow, platformPieceCatalog, expandPooledPlatformRow,
  expandPlatformLoadList, platformLoadMode, platformPieceShares, platformPieceLabel,
} from "./platformLoadRows.js";

// Platform, loaded by piece size instead of pooled sqft (owner ask, 2026-11-28). These cover the
// "real" (not display-only) split — expandPooledPlatformRow/expandPlatformLoadList/platformLoadMode —
// that Truck Loading & Dispatch and Site Receiving now use, mirroring Inventory Blocked's own
// display-only splitPlatformRows but with a load-key ("plat:<id>") that real truck data can key off.
const PLATFORM_8X4 = { id: "cfg_8x4", label: "Platform 8x4", lengthFt: 8, widthFt: 4, stock: 100, material: "Wood", thicknessIn: 4, ratePerSqft: 10 };
const PLATFORM_4X4 = { id: "cfg_4x4", label: "Platform 4x4", lengthFt: 4, widthFt: 4, stock: 100, material: "Iron", thicknessIn: 4, ratePerSqft: 10 };
const trussInv = { platforms: [PLATFORM_8X4, PLATFORM_4X4] };

const pooledRow = (parts, overrides = {}) => ({
  name: "Platform", photo: "", qtyUnit: "sqft", qty: parts.reduce((s, p) => s + p.qty, 0), unit: 10,
  total: parts.reduce((s, p) => s + p.qty, 0) * 10, sub: "platform structure (blended Wood+Iron rate)",
  fnIdx: parts[0]?.fnIdx ?? 0, parts, id: "platform-row", ...overrides,
});

describe("isPooledPlatformRow", () => {
  it("true only for a row with the pooled sub-text and real parts", () => {
    expect(isPooledPlatformRow(pooledRow([{ fnIdx: 0, floorL: 16, floorW: 24, copies: 1, qty: 384 }]))).toBe(true);
    expect(isPooledPlatformRow({ name: "Platform", sub: "platform structure", parts: [] })).toBe(false);
    expect(isPooledPlatformRow({ name: "Something else", sub: "furniture", parts: [{ qty: 1 }] })).toBe(false);
    expect(isPooledPlatformRow(null)).toBe(false);
  });
});

describe("platformPieceCatalog", () => {
  it("one row per Platform Config size with a real id and positive dims", () => {
    const cat = platformPieceCatalog(trussInv);
    expect(cat.length).toBe(2);
    expect(cat.map((c) => c.id).sort()).toEqual(["plat:cfg_4x4", "plat:cfg_8x4"]);
    const p8 = cat.find((c) => c.id === "plat:cfg_8x4");
    expect(p8.platformPieceId).toBe("cfg_8x4");
    expect(p8.qtyUnit).toBe("pc");
    expect(p8.sqftPerPiece).toBe(32);
    expect(p8.qty).toBe(0); // a catalog row, not a plan
  });
  it("skips a Config row with no id or non-positive dims — never a stable plat: key for those", () => {
    const cat = platformPieceCatalog({ platforms: [{ id: null, lengthFt: 8, widthFt: 4 }, { id: "x", lengthFt: 0, widthFt: 4 }] });
    expect(cat.length).toBe(0);
  });
  it("empty/missing trussInv gives an empty catalog, never throws", () => {
    expect(platformPieceCatalog(null)).toEqual([]);
    expect(platformPieceCatalog({})).toEqual([]);
  });
});

describe("expandPooledPlatformRow", () => {
  it("expands a single-function floor into real piece rows, keyed the SAME as platformPieceCatalog", () => {
    // 16x24 floor tiled by 8x4 pieces (32 sqft each) = 12 pieces, exact fit.
    const row = pooledRow([{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, qty: 384 }]);
    const pieces = expandPooledPlatformRow(row, trussInv);
    expect(pieces).not.toBeNull();
    expect(pieces.length).toBe(1);
    const p = pieces[0];
    expect(p.id).toBe("plat:cfg_8x4"); // bare id — MUST match platformPieceCatalog's own id scheme, not row.id-prefixed
    expect(p.platformPieceId).toBe("cfg_8x4");
    expect(p.qty).toBe(12);
    expect(p.fromPooledId).toBe("platform-row");
    const cat = platformPieceCatalog(trussInv);
    expect(cat.map((c) => c.id)).toContain(p.id); // the exact key a real saved truck-load would be looked up by
  });

  it("merges the same piece size across two functions into one row", () => {
    const row = pooledRow([
      { zone: "Stage", fn: "Haldi", fnIdx: 0, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64 },
      { zone: "Stage", fn: "Sangeet", fnIdx: 1, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64 },
    ]);
    const pieces = expandPooledPlatformRow(row, trussInv);
    expect(pieces.length).toBe(1);
    expect(pieces[0].qty).toBe(4); // 2 pieces per function's 8x8 floor * 2 functions
  });

  it("a ♻ Repeat floor already standing (backed) contributes nothing to pull — excluded before planning", () => {
    const row = pooledRow([{ zone: "Stage", fn: "Haldi", fnIdx: 0, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64, repeat: true }]);
    const repeatBacked = new Set([0]);
    expect(expandPooledPlatformRow(row, trussInv, { repeatBacked })).toBeNull();
  });

  it("returns null (caller keeps the pooled row) when trussInv is missing, the row isn't pooled, or planning finds nothing", () => {
    const row = pooledRow([{ zone: "Stage", fn: "Haldi", fnIdx: 0, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64 }]);
    expect(expandPooledPlatformRow(row, null)).toBeNull();
    expect(expandPooledPlatformRow({ name: "Not platform", sub: "furniture", parts: [] }, trussInv)).toBeNull();
    expect(expandPooledPlatformRow(pooledRow([]), trussInv)).toBeNull();
  });

  it("returns null when planning hits a piece with no stable Config id (no safe plat: key)", () => {
    const row = pooledRow([{ zone: "Stage", fn: "Haldi", fnIdx: 0, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64 }]);
    const idlessInv = { platforms: [{ ...PLATFORM_8X4, id: null }] };
    expect(expandPooledPlatformRow(row, idlessInv)).toBeNull();
  });
});

describe("expandPlatformLoadList", () => {
  const row = pooledRow([{ zone: "Stage", fn: "Haldi", fnIdx: 0, dims: "8 × 8", floorL: 8, floorW: 8, copies: 1, qty: 64 }]);
  const otherRow = { id: "chair-row", name: "Chair", sub: "furniture", qty: 50, qtyUnit: "pcs" };

  it("mode 'pooled' still expands to real piece rows (owner ask 2026-12-04) — the old sqft total rides along frozen, it's just no longer the only way to load Platform", () => {
    const out = expandPlatformLoadList([row, otherRow], trussInv, { mode: "pooled" });
    const piece = out.find((it) => it.id === "plat:cfg_8x4");
    const pooled = out.find((it) => it.grandfathered);
    expect(piece.qty).toBe(2);
    expect(pooled).toBeTruthy();
    expect(pooled.qty).toBe(0);
    expect(pooled.fullQty).toBe(row.qty);
    expect(out).toContainEqual(otherRow);
  });

  it("mode 'pieces' fully replaces the pooled row with piece rows, nothing pooled left", () => {
    const out = expandPlatformLoadList([row, otherRow], trussInv, { mode: "pieces" });
    expect(out.some((it) => isPooledPlatformRow(it))).toBe(false);
    expect(out.find((it) => it.id === "plat:cfg_8x4").qty).toBe(2); // 8x8 floor tiles as two 8x4 halves
    expect(out).toContainEqual(otherRow);
  });

  it("mode 'mixed' keeps the pooled row too, frozen to shrink-only (grandfathered)", () => {
    const out = expandPlatformLoadList([row], trussInv, { mode: "mixed" });
    const piece = out.find((it) => it.id === "plat:cfg_8x4");
    const pooled = out.find((it) => it.grandfathered);
    expect(piece.qty).toBe(2);
    expect(pooled).toBeTruthy();
    expect(pooled.qty).toBe(0);
    expect(pooled.fullQty).toBe(row.qty);
  });

  it("no trussInv yet: the pooled row is marked platPending, never expanded with wrong data nor silently left normal", () => {
    const out = expandPlatformLoadList([row], null, { mode: "pieces" });
    expect(out.length).toBe(1);
    expect(out[0].platPending).toBe(true);
    expect(isPooledPlatformRow(out[0])).toBe(true);
  });

  it("a non-array list is treated as empty, never throws", () => {
    expect(expandPlatformLoadList(null, trussInv, { mode: "pieces" })).toEqual([]);
  });
});

describe("platformLoadMode", () => {
  const trip = (loads, extra = {}) => ({ id: "t1", status: "loading", loads: { Tenting: loads }, extra: { Tenting: extra } });
  const truck = (trip_) => ({ id: "truck1", trips: [trip_] });

  it("'pooled': a real nm:platform load and no plat: key anywhere", () => {
    expect(platformLoadMode([truck(trip({ "nm:platform": 20 }))]).mode).toBe("pooled");
  });
  it("'pieces': nothing loaded, or only plat: keys loaded", () => {
    expect(platformLoadMode([]).mode).toBe("pieces");
    expect(platformLoadMode([truck(trip({ "plat:cfg_8x4": 3 }))]).mode).toBe("pieces");
  });
  it("'mixed': both a real nm:platform load and a real plat: load exist at once", () => {
    expect(platformLoadMode([truck(trip({ "nm:platform": 10, "plat:cfg_8x4": 2 }))]).mode).toBe("mixed");
  });
  it("a zero-qty key of either kind doesn't count as 'real'", () => {
    expect(platformLoadMode([truck(trip({ "nm:platform": 0, "plat:cfg_8x4": 0 }))]).mode).toBe("pieces");
  });
  it("extra (spares) counts the same as a regular load", () => {
    expect(platformLoadMode([truck(trip({}, { "nm:platform": 5 }))]).mode).toBe("pooled");
  });
  it("non-array trucks input is treated as empty, never throws", () => {
    expect(platformLoadMode(null).mode).toBe("pieces");
  });
});

describe("platformPieceShares", () => {
  it("converts a per-sqft truck share into a per-piece share using each size's own sqftPerPiece", () => {
    const cat = platformPieceCatalog(trussInv);
    const m = platformPieceShares(0.5, "truck", cat); // 0.5 sqft-share-units per sqft
    expect(m.get("plat:cfg_8x4").perUnit).toBe(16); // 32 sqft * 0.5
    expect(m.get("plat:cfg_4x4").perUnit).toBe(8); // 16 sqft * 0.5
  });
  it("no perSqft basis yet returns an empty map rather than guessing", () => {
    expect(platformPieceShares(0, "truck", platformPieceCatalog(trussInv)).size).toBe(0);
    expect(platformPieceShares(null, "truck", platformPieceCatalog(trussInv)).size).toBe(0);
  });
});

describe("platformPieceLabel", () => {
  it("resolves a real plat: key off the live Platform Config catalog", () => {
    const r = platformPieceLabel("plat:cfg_8x4", trussInv);
    expect(r.label).toContain("Platform 8x4");
    expect(r.unit).toBe("pc");
    expect(r.sqftPerPiece).toBe(32);
  });
  it("an honest fallback for a Config row since deleted — the load itself is never silently dropped", () => {
    const r = platformPieceLabel("plat:cfg_gone", trussInv);
    expect(r.label).toContain("no longer in Platform Config");
  });
  it("not a plat: key at all returns null — not this function's concern", () => {
    expect(platformPieceLabel("inv:123", trussInv)).toBeNull();
    expect(platformPieceLabel("nm:platform", trussInv)).toBeNull();
  });
});

// Owner ask 2026-12-02: the piece's name is just its Platform Config label - " · Wood · 4″" after it read like the platform's height.
import { platformPieceName } from "./platformLoadRows.js";
describe("platformPieceName", () => {
  it("is the label alone", () => {
    expect(platformPieceName({ label: "Platform 8*4*4''", material: "wood", thicknessIn: 4 })).toBe("Platform 8*4*4''");
  });
});
