import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { standingPartsAtVenue } from "./deptLoadList.js";
import { atVenueOfEvent } from "./atVenue.js";

// Owner report 2026-12-02 ("pratik test"): a zone's Truss & Masking chip on Repeat dropped its pillars / beams / batta from
// Inventory blocked entirely, even with nothing set up at the venue before. They are listed now, marked repeat, and IMS decides.
describe("a truss line's Repeat pieces (trussUse[].repeat)", () => {
  // "Truss pillar 12ft" ×13: 7 from fresh zones, 6 from the Repeat Entry zone of function 0
  const line = { id: "p12", name: "Truss pillar 12ft", qty: 13, sub: "truss structure", trussUse: [
    { zone: "Stage", fnIdx: 0, qty: 3 }, { zone: "Photo Op", fnIdx: 0, qty: 4 }, { zone: "Entry & Passage", fnIdx: 0, qty: 6, repeat: true },
  ] };
  it("a backed Repeat (a setup there just before) is standing: only the fresh pieces load", () => {
    expect(standingPartsAtVenue(line, new Set([0]))).toMatchObject({ repeatPart: 6, load: 7 });
  });
  it("an unbacked Repeat (nothing set up there before) loads everything", () => {
    expect(standingPartsAtVenue(line, new Set())).toBe(null);
  });
  it("a line with no Repeat zone is untouched", () => {
    expect(standingPartsAtVenue({ ...line, trussUse: line.trussUse.slice(0, 2) }, new Set([0]))).toBe(null);
  });
  it("all of a line on a backed Repeat: nothing to load", () => {
    expect(standingPartsAtVenue({ ...line, qty: 6, trussUse: [line.trussUse[2]] }, new Set([0]))).toMatchObject({ repeat: true, load: 0 });
  });
});

describe("the 'Repeat with nothing set up here before' banner covers a truss / platform Repeat", () => {
  const sel = (zone) => ({ id: "eo1", clientId: "c1", functionsDetail: [{ type: "Wedding", venue: "Pushpanjali", date: "2026-08-29", shift: "Dinner", zones: { entry: zone }, enabledEls: { entry: true }, elements: {} }] });
  it("a one-function event with its Entry truss on Repeat is flagged", () => {
    const a = atVenueOfEvent(sel({ trT: "box", repeatCats: { truss: true } }), {}, [], []);
    expect(a.repeatWithoutSetup).toEqual([{ fi: 0, venue: "Pushpanjali", date: "2026-08-29" }]);
  });
  it("a zone with no truss / platform at all, set to Repeat, is not flagged for a truss it never had", () => {
    const a = atVenueOfEvent(sel({ repeat: true }), {}, [], []);
    expect(a.repeatWithoutSetup).toEqual([]);
  });
  it("another event at the same venue the day before backs it: no banner", () => {
    const other = [{ id: "eo2", clientId: "c2", status: "confirmed", functionsDetail: [{ venue: "Pushpanjali", date: "2026-08-28" }] }];
    const a = atVenueOfEvent(sel({ trT: "box", repeatCats: { truss: true } }), {}, [], other);
    expect(a.repeatWithoutSetup).toEqual([]);
  });
});

describe("wiring", () => {
  const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  const book = readFileSync(new URL("./deptBookHtml.js", import.meta.url), "utf8");
  it("Deal Check lists a manual Repeat's truss pieces at ₹0, marked repeat; billing still at the Repeat rate", () => {
    expect(dc).toMatch(/if \(\(!skipTrussPull \|\| listRepeatTruss\) && row\.trussQty !== 0/);
    expect(dc).toMatch(/listRepeatTruss \? \{ unit: 0, total: 0 \} : \{\}/);
    expect(dc).toMatch(/listRepeatTruss \? \{ repeat: true \} : \{\}/);
    expect(dc).toMatch(/trussDiscountedCosts\(pv\.costs, _detail, isRepeat\)/);
  });
  it("Dept Ops tags the Repeat zone in a truss line's chips; the setup book prints ♻ Repeat beside the truss", () => {
    expect(ops).toMatch(/g\.repeat && <span[^>]*>♻ Repeat<\/span>/);
    expect(book).toMatch(/repeatCatFor\(z, "truss"\)\) out\.push\(\{ k: t\("Truss"\), v: "♻ " \+ t\("Repeat"\) \}\)/);
  });
});

describe("a row still SAYS Repeat when it is loaded (owner ask 2026-12-02, florals too)", () => {
  const sel = { id: "eo1", clientId: "c1", functionsDetail: [{ type: "Wedding", venue: "Pushpanjali", date: "2026-08-29", shift: "Dinner",
    zones: { stage: { repeatCats: { elements: true } }, entry: {} }, enabledEls: { stage: true, entry: true },
    elements: { stage: [{ invId: "vase", qty: 10 }], entry: [{ invId: "chair", qty: 50 }] } }] };
  const a = atVenueOfEvent(sel, {}, [], []);
  it("an element on Repeat with nothing set up before: loaded, but markedRepeat", () => {
    expect(a({ id: "r1", invId: "vase", qty: 10 })).toMatchObject({ repeat: false, load: 10 });
    expect(a.markedRepeat({ invId: "vase" })).toBe(true);
    expect(a.markedRepeat({ invId: "chair" })).toBe(false);
  });
  it("a truss piece / floor carries its own repeat flag", () => {
    expect(a.markedRepeat({ trussUse: [{ qty: 6, repeat: true }] })).toBe(true);
    expect(a.markedRepeat({ parts: [{ qty: 100 }] })).toBe(false);
  });
  it("Dept Ops shows ♻ REPEAT · n of N for a part-Repeat line and ♻ REPEAT · LOADED for an unbacked one", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/♻ REPEAT · \{a\.repeatPart\} of \{it\.qty\}/);
    expect(ops).toMatch(/atVenueOf\.markedRepeat\?\.\(it\)[\s\S]{0,400}♻ REPEAT · LOADED/);
    expect(ops).toMatch(/const invAtVenueRow = \(it\) => \{ const b = it\?\.src \|\| it; return standingPartsAtVenue\(b, atVenueOf\.repeatBacked\)/);
  });
});

describe("Platform floors and truss size shown on the line (owner ask 2026-12-02)", () => {
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("a Platform line lists each floor: height, zone, L × W, copies, Repeat - live from the zones", () => {
    expect(ops).toMatch(/const platformFloorsOf = \(fi\) =>/);
    expect(ops).toMatch(/r\.plH === "4in" \? '4"' : r\.plH === "1ft" \? `\$\{Number\(r\.plHft\) > 0 \? Number\(r\.plHft\) : 1\} ft`/);
    expect(ops).toMatch(/↑ \{f\.height\}/);
    expect(ops).toMatch(/\{f\.L\} × \{f\.W\} ft/);
    expect(ops).toMatch(/\/\^platform \(piece\|structure\)\/i/);
  });
  it("a truss line's zones carry the truss size", () => {
    expect(ops).toMatch(/const size = trussDimsText\(row\)\.replace/);
    // the size has its own column in the zone grid (2026-12-02 cleanup)
    expect(ops).toMatch(/<span className="tabular-nums text-gray-400 text-right whitespace-nowrap" title="Truss size">\{g\.size \|\| ""\}<\/span>/);
    expect(ops).toMatch(/grid grid-cols-\[auto_minmax\(0,1fr\)_auto_auto\]/);
    expect(ops).toMatch(/<span className="text-\[12px\] font-bold text-gray-900">\{b\.fnType\}<\/span>/);
    expect(ops).toMatch(/bg-blue-50 text-blue-700 ring-1 ring-blue-200 text-\[11px\] font-semibold tabular-nums">\{b\.fnDay\}/);
  });
});

describe("Platform piece rows read in pieces in every qty column (owner ask 2026-12-02)", () => {
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("date / Other / Total qty go through shownQty (sqft ÷ the piece's sqft → pc); rate per piece", () => {
    expect(ops).toMatch(/const shownQty = \(it, n\) => \(it\?\.pieceRow && Number\(it\.sqftPerPiece\) > 0\)/);
    expect(ops).toMatch(/const qs = shownQty\(it, q\)/);
    // the unit under the figure, a smaller figure from 4 digits, so "×1800 sqft" never runs out of the narrow date column
    expect(ops).toMatch(/inline-flex flex-col items-end leading-tight tabular-nums/);
    expect(ops).toMatch(/String\(qs\.n\)\.length >= 4 \? "text-\[13px\]" : "text-base"/);
    expect(ops).toMatch(/const os = shownQty\(it, o\)/);
    expect(ops).toMatch(/const rs = shownQty\(it, rentalQty\)/);
    expect(ops).toMatch(/fmt\(avgRate \* Number\(it\.sqftPerPiece\)\)\}<span className="text-xs text-gray-400">\/pc<\/span>/);
  });
  it("a piece row is named by its Platform Config label only", () => {
    expect(ops).toMatch(/name: platformPieceName\(p\),/);
    expect(ops).not.toMatch(/name: `\$\{p\.label\} · \$\{PLATFORM_MATERIAL_LABEL/);
  });
});

describe("truss is always new - only the Repeat chip makes it a Repeat (owner rule 2026-12-02)", () => {
  const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
  const tab = readFileSync(new URL("../../pages/studio/dealcheck/tabs/DCTrussTab.jsx", import.meta.url), "utf8");
  it("Deal Check's rollup: Repeat price, pull skip and the repeat listing all come from the chip alone", () => {
    expect(dc).toMatch(/const isRepeat = isRepeatManual;/);
    expect(dc).toMatch(/const skipTrussPull = isRepeatManual;/);
    expect(dc).toMatch(/const listRepeatTruss = isRepeatManual;/);
    expect(dc).not.toMatch(/crossFnZc/);
  });
  it("Deal Check's Truss tab agrees", () => {
    expect(tab).toMatch(/const isRepeat = repeatCatFor\(zCfg, "truss"\);/);
    expect(tab).not.toMatch(/crossFnPrevFn/);
  });
});

describe("a truss line's zone toggle just says Calculation (owner ask 2026-12-02)", () => {
  it("the toggle reads 'Calculation' - no 'N zones · types', no sum", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/<span title=\{`\$\{grp\.size\} zones · \$\{types\.join\(", "\)\}`\}>\{"Calculation"\}<\/span>/);
    expect(ops).not.toMatch(/\{grp\.size\} zones · \{types\.slice/);
    expect(ops).not.toMatch(/\{parts\.join\(" \+ "\)\}/);
  });
});

describe("truss zones / platform floors name their function with its date, in date order (owner ask 2026-12-02)", () => {
  const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  it("'Mehendi · 5 Dec', sorted by the function's date", () => {
    expect(ops).toMatch(/const fnName = invFn === "all" \? \[mpFns\[u\.fnIdx\]\?\.type \|\| "", shortDate\(mpFns\[u\.fnIdx\]\?\.date\)\]/);
    expect(ops).toMatch(/\[\.\.\.grp\.values\(\)\]\.sort\(\(a, b\) => String\(a\.sortKey\)\.localeCompare\(String\(b\.sortKey\)\)\)/);
    expect(ops).toMatch(/shortDate\(mpFns\[f\.fi\]\?\.date\)/);
  });
});

import { sumOnDate, loadOnDate } from "./loadByDate.js";
describe("a truss line's date columns add each day's functions up (owner report 2026-12-02: 4, 8 should be 4, 16)", () => {
  // one venue: Mehendi 1 Dec (4 pillars), Haldi + Wedding 2 Dec (4 + 12)
  const chains = [[{ date: "2026-12-01", maps: [{ key: "0" }] }, { date: "2026-12-02", maps: [{ key: "1" }, { key: "2" }] }]];
  const need = { 0: 4, 1: 4, 2: 12 };
  const needOf = (m) => need[m.key];
  it("truss: 4 on the 1st, 16 on the 2nd", () => {
    expect(sumOnDate(chains, "2026-12-01", needOf)).toBe(4);
    expect(sumOnDate(chains, "2026-12-02", needOf)).toBe(16);
  });
  it("inventory items keep the standing / same-day sharing rule (12 - 4 standing = 8)", () => {
    expect(loadOnDate(chains, "2026-12-02", needOf)).toBe(8);
  });
  it("Dept Ops uses the plain sum for truss lines, and a one-function view loads that function's own need", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/const qtyOnDate = \(col, it\) => \(isTrussLine\(it\) \? sumOnDate : loadOnDate\)/);
    expect(ops).toMatch(/if \(dcol && !isTrussLine\(it\)\) \{/);
  });
});

describe("each date of a truss line's Calculation closes with its total (owner ask 2026-12-02: Haldi 8 + Wedding 18 = 26 on 2 Dec)", () => {
  it("the last block of a date adds a 'Total · <date>' row over a rule, only when there is more than one date", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/const multiDay = new Set\(blocks\.map\(\(x\) => x\.fnDay\)\.filter\(Boolean\)\)\.size > 1;/);
    expect(ops).toMatch(/\{b\.fnDay && multiDay && blocks\[bi \+ 1\]\?\.fnDay !== b\.fnDay && /);
    expect(ops).toMatch(/\{`Total · \$\{b\.fnDay\}`\}/);
  });
});
