// IMS Dept Ops warns about flower buying logged for a date no longer on the booking (owner 2026-12-27, mehak 27th Dec).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { strayMandiLists } from "./strayMandi.js";

const mehakFns = [{ date: "2026-12-27", venue: "iraluxe" }];
const fiveDec = { meta: { date: "2026-12-05", label: "Reception", venue: "Private farm Janpath" }, rows: [{ qty: "70", price: 500 }, { qty: 50, price: 450 }, { reuse: true, amount: 1200, qty: 9, price: 999 }] };

describe("strayMandiLists", () => {
  it("mehak before the fix: the archived 5 Dec Reception list on the 27 Dec booking is named, with its total", () => {
    const data = { mandiLinesByFn: { 0: [{ qty: 10, price: 100 }] }, mandiLinesByFnMeta: { 0: { date: "2026-12-27", label: "Ring Ceremony" } }, mandiLinesArchived: [fiveDec] };
    expect(strayMandiLists(data, mehakFns)).toEqual([{ source: "archived", date: "2026-12-05", label: "Reception", venue: "Private farm Janpath", total: 35000 + 22500 + 1200 }]);
  });
  it("an archived list whose date is still on the booking (a function renumbered) is not a warning", () => {
    expect(strayMandiLists({ mandiLinesArchived: [{ ...fiveDec, meta: { ...fiveDec.meta, date: "2026-12-27" } }] }, mehakFns)).toEqual([]);
  });
  it("a function's list stamped with a date the booking no longer has is named too", () => {
    const data = { mandiLinesByFn: { 1: [{ qty: 2, price: 50 }] }, mandiLinesByFnMeta: { 1: { date: "2026-12-20", label: "Haldi", venue: "Kaara" } } };
    expect(strayMandiLists(data, mehakFns)).toEqual([{ source: "fn", fnIdx: "1", date: "2026-12-20", label: "Haldi", venue: "Kaara", total: 100 }]);
  });
  it("empty lists, untagged lists and bookings with no dates are left alone", () => {
    expect(strayMandiLists({ mandiLinesArchived: [{ meta: { date: "2026-12-05" }, rows: [] }] }, mehakFns)).toEqual([]);
    expect(strayMandiLists({ mandiLinesByFn: { 0: [{ qty: 1, price: 1 }] } }, mehakFns)).toEqual([]);
    expect(strayMandiLists({ mandiLinesArchived: [fiveDec] }, [])).toEqual([]);
    expect(strayMandiLists(null, mehakFns)).toEqual([]);
  });
});

describe("Dept Ops shows it on Floral (source pin)", () => {
  const src = readFileSync(resolve(__dirname, "..", "..", "pages", "ims", "DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("the Floral page lists the stray lists above Changed in the last 48 hours", () => {
    expect(src).toMatch(/const stray = dept === "Floral" \? strayMandiLists\(deptData, sel\?\.functionsDetail\) : \[\];/);
    expect(src.indexOf("strayMandiLists(deptData")).toBeLessThan(src.indexOf("── CHANGED IN THE LAST 48 HOURS ──"));
  });
});
