import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { reuseSourceDeals, inReuseWindow } from "./flowerReuseSources.js";

// Owner ask 2026-12-03: the 🔄 Reuse flowers "From which deal…" list - only the last 2 days' events, plus a smart search.
const fp = (...fns) => ({ floralPlan: { byFn: fns.map(([fnDate, fnVenue = "", fnLabel = "Wedding"], fnIdx) => ({ fnIdx, fnDate, fnVenue, fnLabel })) } });
const eos = [
  { id: "SELF", clientName: "This deal", ...fp(["2026-12-14"]) },
  { id: "A", clientName: "Mannu Khurana", ...fp(["2026-12-14", "Exotica"]) },
  { id: "B", clientName: "Pranjal", ...fp(["2026-12-13"]) },
  { id: "C", clientName: "Dharmender", ...fp(["2026-12-12", "Taj Vivanta"]) },
  { id: "D", clientName: "Mridul", ...fp(["2026-12-11"]) },
  { id: "E", clientName: "Future", ...fp(["2026-12-15"]) },
  { id: "F", clientName: "No flowers", floralPlan: { byFn: [] } },
  { id: "G", clientName: "Two fns", ...fp(["2026-12-01"], ["2026-12-13", "", "Reception"]) },
];
const base = { eventOrders: eos, selId: "SELF", refDate: "2026-12-14" };

describe("reuse flowers: which deals", () => {
  it("window = 2 days before this function's date up to that day", () => {
    expect(inReuseWindow("2026-12-12", "2026-12-14")).toBe(true);
    expect(inReuseWindow("2026-12-11", "2026-12-14")).toBe(false);
    expect(inReuseWindow("2026-12-15", "2026-12-14")).toBe(false);
  });
  it("no search: only deals with a function in the window, newest first; never this deal, never one without flowers", () => {
    expect(reuseSourceDeals(base).map((r) => r.id)).toEqual(["A", "B", "G", "C"]);
    expect(reuseSourceDeals(base).find((r) => r.id === "G").label).toBe("Two fns — 2026-12-13");
  });
  it("search looks across every deal: name, date in several forms, venue", () => {
    expect(reuseSourceDeals({ ...base, query: "mrid" }).map((r) => r.id)).toEqual(["D"]);
    expect(reuseSourceDeals({ ...base, query: "11 dec" }).map((r) => r.id)).toEqual(["D"]);
    expect(reuseSourceDeals({ ...base, query: "taj" }).map((r) => r.id)).toEqual(["C"]);
    expect(reuseSourceDeals({ ...base, query: "15-12" }).map((r) => r.id)).toEqual(["E"]);
    expect(reuseSourceDeals({ ...base, query: "nobody" })).toEqual([]);
  });
  it("the deal already picked stays listed after the search is cleared", () => {
    expect(reuseSourceDeals({ ...base, keepId: "D" }).map((r) => r.id)).toContain("D");
    expect(reuseSourceDeals({ ...base, keepId: "D" }).find((r) => r.id === "D").label).toBe("Mridul — 2026-12-11");
  });
  it("Dept Ops' reuse picker uses it, with a search box", () => {
    const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(s).toContain("const otherDealEvents = reuseSourceDeals({ eventOrders, selId: sel.id, refDate: reuseRefDate, query: reuseQuery, keepId: reusePicker.fromEventId });");
    expect(s).toContain('aria-label="Search any deal"');
  });
});
