import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Owner report 2026-12-16 (Mannu Khurana): "cabinet console replace hua hai but inventory blocked mai dikh ni ra" -
// "ye ab firse ni honi chaiye". An item swapped in within 48 hours of the event was filtered OUT of Planning's
// Inventory blocked list and kept only in the shut "Changed in the 48 hours before the event" section; since the match
// is by name, the whole merged line (6 planned on 14 Dec + 10 swapped in on 15 Dec) vanished from the list.
// These read the shipped DepartmentOpsTab.jsx so a later edit cannot quietly bring the filter back.

const src = readFileSync(resolve(__dirname, "DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");

// The main list: from its filter to the at-venue sort that follows it.
const listStart = src.indexOf("{invShown.filter(it => ");
const listEnd = src.indexOf("invAtVenueRow(it)", listStart);
const listFilter = src.slice(listStart, listEnd);

describe("Inventory blocked keeps a late-swapped item in the list", () => {
  it("the main list is found", () => {
    expect(listStart).toBeGreaterThan(0);
    expect(listEnd).toBeGreaterThan(listStart);
    expect(listEnd - listStart).toBeLessThan(400);
  });

  it("the main list does not filter out late swaps (or late changes of any kind)", () => {
    expect(listFilter).not.toMatch(/LateSwap|lateChanges|lateSwapRows/);
  });

  it("no other list of invShown drops late swaps: the only isLateSwap filter is the late section's own rows", () => {
    const filters = [...src.matchAll(/invShown\.filter\(([^\n]*)/g)].map((m) => m[1]);
    const late = filters.filter((f) => /LateSwap/.test(f));
    expect(late).toEqual(["isLateSwap);"]); // const lateSwapRows = invShown.filter(isLateSwap);
  });

  it("the row is tagged REPLACED and names what it replaced, how many and in which function", () => {
    expect(src).toContain("isLateSwap(it) && <span");
    expect(src).toContain("🔁 REPLACED");
    expect(src).toMatch(/\{"replaced"\}\{c\.fromName \?/);
    expect(src).toMatch(/p\.part \? <> · \{p\.qty\} \{"of"\} \{p\.of\}/);
  });

  it("the late section shows only the swapped-in qty and its share (lib/ims/lateChanges lateSwapShare), not the whole line", () => {
    expect(src).toContain("const lateSwapPart = (it) => lateSwapShare(it, lateChanges.swaps.get(it?.name))");
    expect(src).toContain("×{p.qty}");
    expect(src).toContain("{fmt(p.total)}");
    expect(src).not.toMatch(/lateSwapRows\.map\([^]*?×\{it\.qty\}[^]*?\{fmt\(it\.total\)\}[^]*?lateChanges\.charges\.map/);
  });

  it("the PDF book (lib/ims/deptBookHtml) never drops late swaps either - it does not read the late changes at all", () => {
    const book = readFileSync(resolve(__dirname, "../../lib/ims/deptBookHtml.js"), "utf8");
    expect(book).not.toMatch(/lateChanges|isLateSwap|lateSwap/);
  });
});
