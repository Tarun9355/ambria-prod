import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { lockBuildCtx, fromUserAction, BUILD_LOCKED_KEYS } from "./buildPastLock.js";

// Owner ask 2026-12-15: once a function is over, nothing on Build can be edited - only the crew plan (Deal Check → Manpower).
describe("Build is view-only once a function is over", () => {
  it("every deal-writing ctx function becomes a no-op that says why; the rest of ctx is untouched", async () => {
    const real = Object.fromEntries(BUILD_LOCKED_KEYS.map((k) => [k, vi.fn(() => "wrote")]));
    const ctx = { ...real, setStep: vi.fn(), zoneElements: { stage: [] }, setZoneElSearch: vi.fn() };
    const blocked = [];
    const locked = lockBuildCtx(ctx, (k) => blocked.push(k));
    for (const k of BUILD_LOCKED_KEYS) {
      await expect(locked[k]({ any: 1 })).resolves.toBe(false); // a caller doing .then(ok => ...) just sees "not done"
      expect(real[k]).not.toHaveBeenCalled();
    }
    expect(blocked).toEqual(BUILD_LOCKED_KEYS);
    expect(locked.setStep).toBe(ctx.setStep); // navigation / search / gallery stay live
    expect(locked.setZoneElSearch).toBe(ctx.setZoneElSearch);
    expect(locked.zoneElements).toBe(ctx.zoneElements);
    expect("setDcCustomItems" in lockBuildCtx({}, () => {})).toBe(false); // a key ctx does not have is not added
  });
  it("covers the build, the deal around it and the pickers Build opens", () => {
    ["setZoneElements", "setZoneConfig", "setEnabledEls", "toggleEl", "selectElPhoto", "handleZoneUpload", "copyBuildsFromClient",
      "setClientPalette", "saveClientLedger", "setDcKitEdits", "setPaintPickerTarget", "openAvailModal"].forEach((k) => expect(BUILD_LOCKED_KEYS).toContain(k));
    // never the step / search / gallery / Deal Check opener
    ["setStep", "setZoneElSearch", "setGalleryIdx", "setPreviewImg", "setShowCosts"].forEach((k) => expect(BUILD_LOCKED_KEYS).not.toContain(k));
  });
  it("the note only for something the user did, not an effect on load", () => {
    expect(fromUserAction({ type: "click" })).toBe(true);
    expect(fromUserAction({ type: "keydown" })).toBe(true);
    expect(fromUserAction(undefined)).toBe(false);
    expect(fromUserAction({ type: "message" })).toBe(false);
  });
  it("StudioBuild: booked + function over → locked ctx, greyed boxes, typing stopped, a banner; Deal Check is outside the view", () => {
    const s = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(s).toContain('const pastLocked = (ctxIn.clientLedger || []).find((c) => c.id === ctxIn.activeClientId)?.status === "booked" && isPastFunction(ctxIn.activeFnMeta?.date);');
    expect(s).toContain("const ctx = pastLocked ? lockBuildCtx(ctxIn, () => { if (fromUserAction()) pastLockNote(); }) : ctxIn;");
    expect(s).toContain("onKeyDownCapture={pastLocked ? blockPastLockedInput : undefined}");
    // search / filter boxes stay usable - they change nothing in the deal (review 2026-12-15)
    expect(s).toContain(".bd-view[data-past-locked] input:not(.sb-search):not([data-view-input]),.bd-view[data-past-locked] textarea,.bd-view[data-past-locked] select{pointer-events:none;opacity:.6}");
    expect(s).toContain('if (t.closest?.(".sb-search,[data-view-input]")) return;');
    expect(s).toContain("is over</b> — Build is view-only now. Crew can still be changed in Deal Check → Manpower.");
    expect(s).not.toContain("reducedItems(prev, next"); // the old add-only rule is gone
    expect(s).not.toContain("TEMP-TEST");
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("<DealCheckOverlay ctx=");
  });
});

describe("Deal Check cannot change a past function's build either (review 2026-12-15)", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("both Deal Check mounts get the guarded build writers", () => {
    expect(app).toContain("<DealCheckOverlay ctx={{ ...ctx, ...dcBuildWriters, ...(dcPlainPricing || {}) }} />");
    expect(app).toContain("<DealCheckOverlay ctx={{ ...ctx, ...dcBuildWriters, ...(dcPlainPricing || {}), dcHeadless: true }} />");
    for (const k of ["setZoneElements", "setZoneConfig", "setCustomGensets", "setGenset62"]) expect(app).toContain(`${k}: activeLockedWriter(${k}),`);
    expect(app).toContain("if (next[k] === prev?.[k] || !pastLockedFn(Number(k))) continue;");
  });
  it("a stock gate fix is refused on a past function", () => {
    expect(app).toContain("if (pastLockedFn(fnIdx ?? activeFnIdx)) { showMsg(BUILD_PAST_LOCK_NOTE, \"red\"); return; }");
  });
});
