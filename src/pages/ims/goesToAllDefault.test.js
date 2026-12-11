// Goes to defaults to All functions when every function of the booking is at one venue (owner ask 2026-12-11).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { loadingStops } from "../../lib/ims/loadingStops";

const src = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("one venue, several functions", () => {
  it("is one loading stop (same day or different days, blank venue = booking venue)", () => {
    expect(loadingStops([{ type: "Haldi", date: "2026-12-11", venue: "surya hotel" }, { type: "Mehendi", date: "2026-12-11", venue: "Surya Hotel " }], "").length).toBe(1);
    expect(loadingStops([{ type: "Haldi", date: "2026-12-10", venue: "" }, { type: "Mehendi", date: "2026-12-11", venue: "Surya Hotel" }], "Surya Hotel").length).toBe(1);
    expect(loadingStops([{ type: "Haldi", date: "2026-12-10", venue: "Evara Farms" }, { type: "Wedding", date: "2026-12-12", venue: "Deewan Palace" }], "").length).toBe(2);
  });
  it("a new trip there goes to All functions; nothing picked counts as All, so Dispatch is not stopped", () => {
    expect(src).toContain("const oneVenueMultiFn = mpFns.length > 1 && loadStopsAll.length === 1;");
    expect(src).toMatch(/const newTrip = \(\) => \{ const fi = oneVenueMultiFn \? null : newTripFnForStop\(loadView\);[^\n]*\(oneVenueMultiFn \? \{ fnAll: true \} : \{\}\)/);
    expect(src).toContain("const allOn = tripAllFns(trip);");
    expect(src).toContain("if (multiFnTrucks && tripFnOf(trip) == null && !tripAllFns(trip)) { notice(");
    expect(src).not.toMatch(/!trip\.fnAll/);
  });
});
