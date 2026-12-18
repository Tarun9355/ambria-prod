import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { canCollapseAutosave } from "../../lib/studio/sessionData.js";

// Owner report 2026-12-17 (Aarvi): yassica and Krati had the same deal open; a ₹2L build on one screen was never saved - that tab
// stopped saving when the other saved, and its dialog only offered Reload (which drops it). Nor had the second person been told
// someone was already editing: only Event Info's "Load →" announced a tab on a deal.
const app = readFileSync(new URL("./StudioApp.jsx", import.meta.url), "utf8");

describe("conflict dialog: Save my version too", () => {
  it("a keep-mine save passes the stale-tab stop - and only it does", () => {
    expect(app).toMatch(/if \(buildConflict && !opts\.keepMine\) \{/);
  });
  it("is a deliberate save, so it never collapses over the other person's session", () => {
    expect(app).toMatch(/saveSessionRef\.current\?\.\(\{ auto: false, keepMine: true \}\)/);
    expect(canCollapseAutosave({ auto: true, savedBy: "Krati" }, { auto: false, boundary: false, me: "Krati", totalFns: 1 })).toBe(false);
  });
  it("the dialog offers it beside Reload latest, and says the other version stays in history", () => {
    expect(app).toMatch(/>Save my version too<\/button>/);
    expect(app).toMatch(/>Reload latest<\/button>/);
    expect(app).toMatch(/build stays in Past saved builds, so it can be opened again/);
    expect(app).toMatch(/become the deal's live version \(on a sold deal, what Planning works from too\)/);
  });
});

describe("someone-is-editing presence: every deal the tab opens", () => {
  it("is no longer a one-shot for the first restored deal", () => {
    expect(app).not.toMatch(/presenceReclaimedRef/);
    expect(app).toMatch(/if \(dealPresenceRef\.current\?\.clientId === activeClientId \|\| presenceClaimingRef\.current === activeClientId\) return;/);
  });
  it("still never claims inside the planning sweep frame", () => {
    const i = app.indexOf("const presenceClaimingRef = useRef(null);");
    expect(i).toBeGreaterThan(0);
    expect(app.slice(i, i + 400)).toMatch(/window\.__AMBRIA_SWEEP__\) return;/);
  });
});
