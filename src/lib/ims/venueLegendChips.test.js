import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: the venue legend (AP / MKT / AE / AR / VIL / ADD) "clickable kro filter jese" - it already filtered, but read
// as plain text. Shown as filter chips now, with "All venues" first, in Dept Ops and Site.
for (const f of ["DepartmentOpsTab.jsx", "SiteSupervisorTab.jsx"]) {
  describe(`${f}: venue legend as filter chips`, () => {
    const src = readFileSync(new URL(`../../pages/ims/${f}`, import.meta.url), "utf8");
    it("bordered pills, the picked one filled, pressed state for screen readers", () => {
      expect(src).toContain('aria-pressed={on} className={"inline-flex items-center gap-1.5 text-[11.5px] font-semibold rounded-full px-2.5 py-1 min-h-[28px] ring-1');
      expect(src).toContain('(on ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 hover:ring-gray-300")');
    });
    it("several venues at once: a tap adds or removes that venue", () => {
      expect(src).toContain("const on = venueFilter.includes(vc.code);");
      expect(src).toMatch(/setVenueFilter\(\(?f\)? => \(f\.includes\(vc\.code\) \? f\.filter\(\(c\) => c !== vc\.code\) : \[\.\.\.f, vc\.code\]\)\)/);
    });
    it("an All venues chip clears the filter", () => {
      expect(src).toContain('aria-pressed={!venueFilter.length} onClick={() => { setVenueFilter([]); setPickDay(null); }} title="Show every venue"');
    });
  });
}

describe("the Manpower plan export follows a several-venue filter", () => {
  it("passesVenueFilter takes one code or a list", () => {
    const src = readFileSync(new URL("./manpowerPlanExport.js", import.meta.url), "utf8");
    expect(src).toContain("const codes = Array.isArray(venueFilter) ? venueFilter : venueFilter ? [venueFilter] : [];");
    expect(src).toContain("return codes.includes(code);");
  });
});
