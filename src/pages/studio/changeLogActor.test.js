import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "jab maine kuch add ya delete kra hi ni toh kyu naam aara" - the sold-deal change log names a person only
// when that person edited the deal in that tab a moment ago; any change a background check finds is the system's.
const s = readFileSync(new URL("./StudioApp.jsx", import.meta.url), "utf8");

describe("change log: who edited", () => {
  it("a real click / key press is tracked (trusted events only)", () => {
    expect(s).toContain("const onInput = (e) => { if (e && e.isTrusted) lastUserInputAtRef.current = Date.now(); };");
    expect(s).toContain('["pointerdown", "keydown", "input", "change"].forEach((t) => document.addEventListener(t, onInput, true));');
  });
  it("an edit counts only with a hand on it, and not right after Studio loaded / synced the state itself", () => {
    const fn = s.slice(s.indexOf("const noteUserEdit = useCallback("), s.indexOf("const noteUserEditRef = useRef(null);"));
    expect(fn).toContain("Date.now() - lastUserInputAtRef.current > USER_INPUT_TO_EDIT_MS) return;");
    expect(fn).toContain("Date.now() - systemWriteAtRef.current < SYSTEM_WRITE_QUIET_MS) return;");
  });
  it("Build edits and Deal Check edits both mark it", () => {
    expect(s).toContain("noteUserEditRef.current?.(activeClientId);");
    expect(s).toContain("useEffect(() => { noteUserEdit(activeClientIdRef.current); }, [dcKitEdits, dcCards, dcManualItems, dcZoneState, noteUserEdit]);");
  });
  it("loads, restores, generates and IMS-driven updates stamp a system write", () => {
    expect(s.split("markSystemWrite();").length - 1).toBeGreaterThanOrEqual(6);
    const load = s.slice(s.indexOf("const loadClientSession = useCallback("));
    expect(load.slice(0, 200)).toContain("markSystemWrite();");
    const gen = s.indexOf("setDcCards(prev => mergeManualSwaps(newCards, prev, validKeysByFn));");
    expect(s.slice(gen - 60, gen)).toContain("markSystemWrite();");
  });
  it("the reconcile log names the person only after their own edit, else System (auto sync)", () => {
    expect(s).toContain("const editedByMe = Date.now() - (Number(userEditedAtRef.current?.[cli.id]) || 0) < USER_EDIT_TTL_MS;");
    expect(s).toContain('const actor = editedByMe ? (authUser?.name || "—") : SYSTEM_SYNC_ACTOR;');
    expect(s).toContain("requestedBy: actor,");
    expect(s).toContain('const SYSTEM_SYNC_ACTOR = "System (auto sync)";');
  });
});

describe("late changes still count a background-found change (pricing unchanged)", () => {
  it("only the stock re-count is left out", async () => {
    const lc = readFileSync(new URL("../../lib/ims/lateChanges.js", import.meta.url), "utf8");
    expect(lc).toContain('r.requestedBy !== STOCK_RECOUNT_BY');
    expect(lc).not.toContain("auto sync");
  });
});
