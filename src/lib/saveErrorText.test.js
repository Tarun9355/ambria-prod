import { describe, it, expect } from "vitest";
import { saveErrorText, reportSaveProblem, getSaveProblems, clearSaveProblem } from "./saveHealth.js";
import { problemSummary } from "./problemMessage.js";

// Sudhir's laptop, 2026-12-19: the save banner listed four background saves as "[object Object]" - Supabase errors are plain
// objects, and String() on one says nothing. The banner then also could not tell a login problem from anything else.
describe("save problems show the real error text", () => {
  it("a Supabase error object becomes its message, with code and details", () => {
    expect(saveErrorText({ message: "new row violates row-level security policy for table \"settings\"", code: "42501" }))
      .toBe("new row violates row-level security policy for table \"settings\" (42501)");
    expect(saveErrorText({ message: "JWT expired", code: "PGRST301", details: null })).toBe("JWT expired (PGRST301)");
  });

  it("Errors, strings and nothing still work", () => {
    expect(saveErrorText(new Error("Failed to fetch"))).toBe("Failed to fetch");
    expect(saveErrorText("boom")).toBe("boom");
    expect(saveErrorText(null)).toBe("Save failed");
    expect(saveErrorText({ foo: 1 })).toBe('{"foo":1}');
  });

  it("the banner never shows [object Object], and a login error reads as one", () => {
    reportSaveProblem("t:rls", { label: "Phase 3 backfill flag", error: { message: "new row violates row-level security policy", code: "42501" } });
    const p = getSaveProblems().find((x) => x.id === "t:rls");
    expect(p.error).not.toContain("[object Object]");
    expect(problemSummary([p], "save").kind).toBe("login");
    clearSaveProblem("t:rls");
  });
});
