import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-03 ("bahut loading time leta hai"): Event Info's lead/client search waited for BOTH the LMS
// search and the whole client list before showing anything. Each side now shows as soon as it is in.
const src = readFileSync(new URL("../../pages/studio/views/StudioEventInfo.jsx", import.meta.url), "utf8");

describe("Event Info search shows what has landed", () => {
  it("the full skeleton waits only while NEITHER side is in", () => {
    expect(src).toContain("if (lmsPending && clientsPending) return searchingSkel();");
    expect(src).not.toMatch(/if \(lmsLoading \|\| !\(ledgerReady/);
  });
  it("a stale LMS list (the previous query's) is never shown while the new search runs", () => {
    expect(src).toContain("const liveLmsLeads = lmsPending ? [] : (lmsLeads || []);");
    expect(src).toContain("const rawLmsLeads = liveLmsLeads.filter(");
    expect(src).toContain("const suppressedLeads = liveLmsLeads.filter(");
  });
  it("'no match' is said only once both are done; meanwhile a still-searching line", () => {
    expect(src).toMatch(/if \(!lmsBlock && matches\.length === 0\) \{\s*\/\/[^\n]*\n\s*if \(lmsPending \|\| clientsPending\) return searchingSkel\(\);/);
    expect(src).toContain("{repToggle}{lmsBlock}{studioBlock}{stillSearching}");
    expect(src).toContain("Still searching LMS leads…");
  });
});
