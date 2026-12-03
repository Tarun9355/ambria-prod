import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "trip 1 and 2 alag alag krdo upar tab dedo" - Challan History splits trips by trip number with tabs on top.
describe("Challan History: Trip tabs", () => {
  const s = readFileSync(new URL("./ChallanHistoryTab.jsx", import.meta.url), "utf8");
  it("tabs All trips / Trip N, shown once there is more than one trip number", () => {
    expect(s).toContain("{tripNos.length > 1 && (");
    expect(s).toContain('{t === "all" ? "All trips" : `Trip ${t}`}');
    expect(s).toContain('role="tab" aria-selected={on}');
  });
  it("the list is the picked trip number only", () => {
    expect(s).toContain('const shown = useMemo(() => (tabOn === "all" ? rows : rows.filter((r) => (Number(r.tripNo) || 1) === tabOn)), [rows, tabOn]);');
    expect(s).toContain("shown.forEach(");
  });
  it("every row names its trip, Trip 1 included", () => {
    expect(s).toContain("Truck {r.truckNo} · Trip {Number(r.tripNo) || 1}");
  });
});

describe("Challan History: tabs carry no count (owner 2026-12-03: \"Trip 2 1\" read as one label)", () => {
  it("no count beside the tab name", () => {
    const s = readFileSync(new URL("./ChallanHistoryTab.jsx", import.meta.url), "utf8");
    expect(s).not.toContain("tripCount(t)");
  });
});
