import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "add walo mai venue bhi likho" - an ADD (outdoor) event on the Dept Ops / Site month grid names its venue.
// Owner ask 2026-12-10: in-house venues too, with the full name ("Exotica › Aura"), not just the AE / AP code.
describe("calendar entries show their full venue", () => {
  for (const f of ["DepartmentOpsTab.jsx", "SiteSupervisorTab.jsx"]) {
    it(f, () => {
      const s = readFileSync(new URL("./" + f, import.meta.url), "utf8");
      expect(s).toContain('const outVenue = venueWithParent(settings, dayFn?.venue || eo.venue || "") || (vc.code === "ADD" ? "" : vc.label);');
      expect(s).toContain('{[fnsText || shift, outVenue].filter(Boolean).join(" · ")}'); // every function of the day (2026-12-05)
      expect(s).toContain("${outVenue || vc.label}");
    });
  }
});
