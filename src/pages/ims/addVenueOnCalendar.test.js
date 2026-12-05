import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "add walo mai venue bhi likho" - an ADD (outdoor) event on the Dept Ops / Site month grid names its venue.
describe("ADD calendar entries show their venue", () => {
  for (const f of ["DepartmentOpsTab.jsx", "SiteSupervisorTab.jsx"]) {
    it(f, () => {
      const s = readFileSync(new URL("./" + f, import.meta.url), "utf8");
      expect(s).toContain('const outVenue = vc.code === "ADD" ? String(dayFn?.venue || eo.venue || "").trim() : "";');
      expect(s).toContain('{[fnsText || shift, outVenue].filter(Boolean).join(" · ")}'); // every function of the day (2026-12-05)
      expect(s).toContain("${outVenue || vc.label}");
    });
  }
});
