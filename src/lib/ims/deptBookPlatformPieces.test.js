import { describe, it, expect } from "vitest";
import { buildDeptBookHtml } from "./deptBookHtml";

const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// "Platform pieces to pull" (owner report 2026-11-25): the same engine Dept Ops' own on-screen
// "To pull from stock" breakdown uses now also reaches the PDF, reading the held Platform line's own
// `parts` (as DealCheckOverlay.jsx pushes them, floorL/floorW/copies included) straight off
// sel.deptInventory.Tenting — the same data both a single-department and the combined book carry.
const inventory = [];
const catToDept = () => "";
const empty = () => ({ rows: [] });
// extraTentingLines: the real riser lines DealCheckOverlay.jsx now pushes alongside the Platform sqft
// line itself (platformRisers.js's riserDemandOfParts) - a mapped item, the legacy ₹0 fallback, or
// both, same shape riserPullRows reads on screen and in this same PDF.
const baseCtx = (dept, parts, trussInv, extraTentingLines = []) => ({
  dept, inventory, blocks: {}, settings: {}, trussInv, catToDept, authUser: { name: "x" },
  flowerPatterns: [], mandiCatalogue: [], floralModeBySub: {}, fvSettings: {}, trVenues: [],
  blockedItemsGrouped: [], blockedItems: [], trucks: [], movements: [], fabricReqRows: [],
  trussPlanOf: () => [], fabricEntriesOf: () => [], fabricPalettesOf: () => ({}), carpetPlanOf: empty, elementPlanOf: empty,
  zoneLabelFor: (fi, zk) => zk, zoneAdminOrder: [],
  sel: {
    id: "e1", clientName: "Test", date: "2026-12-01",
    functionsDetail: [{ fnType: "Wedding", date: "2026-12-01", venue: "", zones: {} }],
    deptInventory: {
      Tenting: [
        { name: "Platform", photo: "", qty: parts.reduce((s, p) => s + p.qty, 0), sub: "platform structure (blended Wood+Iron rate)", fnIdx: 0, parts },
        ...extraTentingLines,
      ],
    },
  },
});
const PLATFORM_SUPPORT_NAME = "Platform Bottom Support (Stand)";
const LEGACY_PLATFORM_SUPPORT_SUB = "platform support · count only (cost is in the Platform sqft line)";
// A legacy ₹0 fallback line, exactly as riserDemandOfParts/DealCheckOverlay.jsx push it when a height
// has nothing mapped in Platform Config → 🪜 Risers yet (today's default, ships with no visible change).
const legacyRiserLine = (qty, fnIdx = 0, note = "1 ft · no riser set in Platform Config") => ({
  name: PLATFORM_SUPPORT_NAME, photo: "", qtyUnit: "pc", qty, unit: 0, total: 0, sub: LEGACY_PLATFORM_SUPPORT_SUB,
  fnIdx, platformRiser: true, riserUnmapped: true,
  parts: [{ zone: "Stage", fnIdx, heightFt: 1, orientation: null, note, qty, rate: 0, total: 0 }],
});
// A real mapped riser item line, once Platform Config has an item picked for that height.
const mappedRiserLine = (name, qty, fnIdx = 0, note = "1 ft · on its short side") => ({
  name, photo: "", qtyUnit: "pc", qty, rentalQty: qty, unit: 0, total: 0, sub: "platform riser",
  imsId: "inv-riser", fnIdx, platformRiser: true,
  parts: [{ zone: "Stage", fnIdx, heightFt: 1, orientation: "short", note, qty, rate: 0, total: 0 }],
});

const PLATFORM_8X4 = { id: "a", label: "Platform 8x4", lengthFt: 8, widthFt: 4, stock: 100, material: "Wood", thicknessIn: 4, ratePerSqft: 10 };

describe("deptBookHtml — Platform pieces to pull", () => {
  it("the Tenting book lists the piece and its qty", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, qty: 384 }];
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }));
    expect(html).toContain("Platform pieces to pull");
    expect(html).toContain("Platform 8x4");
    expect(html).toMatch(/<td class="n b">12<\/td>/);
  });

  it("a department book with no Tenting in it never shows the section", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, qty: 384 }];
    const html = buildDeptBookHtml(baseCtx("Floral", parts, { platforms: [PLATFORM_8X4] }));
    expect(html).not.toContain("Platform pieces to pull");
  });

  it("a floor the stocked sizes can't tile evenly prints the 'doesn't fit' note, not just a silent sqft answer", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "10 × 10", floorL: 10, floorW: 10, copies: 1, qty: 100 }];
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }));
    expect(html).toContain("Platform pieces to pull");
    expect(html).toContain("The stocked sizes do not fit this floor evenly — check on site");
  });

  // Owner report 2026-12-02, plan 2026-12-03: bottom supports are now real riser items
  // (lib/ims/platformRisers.js) - DealCheckOverlay.jsx pushes them as their own Tenting lines
  // alongside the Platform sqft line, read here via riserPullRows, same as Dept Ops' own screen.
  it("a height with nothing mapped in Platform Config still lists the legacy ₹0 fallback line, unchanged", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, plH: "1ft", qty: 384 }];
    const extra = [legacyRiserLine(20)];
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }, extra));
    expect(html).toContain(PLATFORM_SUPPORT_NAME);
    expect(html).toMatch(new RegExp(`${reEsc(PLATFORM_SUPPORT_NAME)}.*?<td class="n b">20</td>`, "s"));
    expect(html).toContain("Not mapped yet in Platform Config");
  });

  it("a height mapped in Platform Config lists the real item by name, with its orientation note, no 'not mapped' flag", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, plH: "1ft", qty: 384 }];
    const extra = [mappedRiserLine("Chhota box", 20)];
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }, extra));
    expect(html).toContain("Chhota box");
    expect(html).toMatch(/Chhota box.*?<td class="n b">20<\/td>/s);
    expect(html).toContain("on its short side");
    expect(html).not.toContain("Not mapped yet in Platform Config");
  });

  it("a 4-inch floor, a Repeat floor, or an old part with no height has no riser line to begin with, so nothing prints", () => {
    for (const extra of [{ plH: "4in" }, { plH: "1ft", repeat: true }, {}]) {
      const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, qty: 384, ...extra }];
      const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }));
      expect(html).not.toContain(PLATFORM_SUPPORT_NAME);
    }
  });

  it("a Repeat-only riser part is reserved but never listed to pull (same convention as the Platform sqft line itself)", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, plH: "1ft", qty: 384 }];
    const repeatOnlyRiser = { ...mappedRiserLine("Chhota box", 20), parts: [{ zone: "Stage", fnIdx: 0, heightFt: 1, orientation: "short", note: "1 ft · on its short side", qty: 20, rate: 0, total: 0, repeat: true }] };
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }, [repeatOnlyRiser]));
    expect(html).not.toContain("Chhota box");
  });

  it("Hindi book carries the Hindi heading", () => {
    const parts = [{ zone: "Stage", fn: "Wedding", fnIdx: 0, dims: "16 × 24", floorL: 16, floorW: 24, copies: 1, qty: 384 }];
    const html = buildDeptBookHtml(baseCtx("Tenting", parts, { platforms: [PLATFORM_8X4] }), {}, {}, { lang: "hi" });
    expect(html).toContain("प्लेटफ़ॉर्म — कौन से पीस निकालें");
  });
});
