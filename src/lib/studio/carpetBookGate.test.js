import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { incompleteCarpetPrefs } from "./carpetPrefs.js";

// Owner ask 2026-12-03: "book mat krne do bina carpet preference ke agar 3 select ni kri; agar carpet hi ni add kra toh ho jayega";
// "fix mai chale jayega carpet select krne ko".
const OFF = "__off__";
const p = (n) => Array.from({ length: n }, (_, i) => ({ id: `c${i + 1}`, name: `C${i + 1}`, free: 1000 }));
const row = (n, over = {}) => ({ cpT: "old", floorDims: { W: 20, L: 10 }, cpPrefs: p(n), cpInvId: n ? "c1" : null, ...over });
const opts = { takesStockPick: (r) => r.cpT !== "new", carpetOff: OFF };

describe("booking stops on a Carpet Old floor with 1 or 2 preferences", () => {
  it("1 or 2 picked: stopped, with where it is", () => {
    const out = incompleteCarpetPrefs([{ fnIdx: 0, fnType: "Wedding", enabledEls: { stage: true, haldi: true }, zoneConfig: { stage: row(2), haldi: row(1) } }], opts);
    expect(out).toEqual([
      { fnIdx: 0, fnType: "Wedding", zoneKey: "stage", ri: 0, count: 2, picked: ["C1", "C2"] },
      { fnIdx: 0, fnType: "Wedding", zoneKey: "haldi", ri: 0, count: 1, picked: ["C1"] },
    ]);
  });
  it("3 picked, or no carpet added at all: books", () => {
    expect(incompleteCarpetPrefs([{ fnIdx: 0, enabledEls: { a: true, b: true }, zoneConfig: { a: row(3), b: row(0) } }], opts)).toEqual([]);
  });
  it("only Carpet Old counts: Carpet New, carpet off, FOC, no size and a zone that is off are never stopped", () => {
    const zc = { n: row(1, { cpT: "new" }), off: row(1, { cpT: OFF }), foc: row(1, { platformFoc: true }), nosize: row(1, { floorDims: {} }), z: row(1) };
    expect(incompleteCarpetPrefs([{ fnIdx: 0, enabledEls: { n: true, off: true, foc: true, nosize: true, z: false }, zoneConfig: zc }], opts)).toEqual([]);
  });
  it("every function and every extra platform is checked", () => {
    const out = incompleteCarpetPrefs([
      { fnIdx: 0, enabledEls: { a: true }, zoneConfig: { a: row(3) } },
      { fnIdx: 1, fnType: "Haldi", enabledEls: { a: true }, zoneConfig: { a: { ...row(3), extraPlatformRows: [row(2)] } } },
    ], opts);
    expect(out).toEqual([{ fnIdx: 1, fnType: "Haldi", zoneKey: "a", ri: 1, count: 2, picked: ["C1", "C2"] }]);
  });
});

describe("wired into Confirm booking, with a Fix that opens the carpet picker", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const modals = readFileSync(new URL("../../pages/studio/StudioModals.jsx", import.meta.url), "utf8");
  it("markSold stops before its confirm when a floor is short of 3", () => {
    const body = app.slice(app.indexOf("const markSold = useCallback(async () => {"), app.indexOf("Confirm booking for"));
    expect(body).toMatch(/const carpetFlagged = scanCarpetPrefs\(\);\s*if \(carpetFlagged\.length > 0\) \{ setCarpetPrefGateModal\(carpetFlagged\); return; \}/);
  });
  it("the gate lists each floor with a Fix that switches to its function and opens its picker (3 required, Save / Save to all)", () => {
    expect(modals).toContain("⚠ Pick at least 3 carpets");
    expect(modals).toContain("onClick={() => openCarpetFix(f)}");
    expect(app).toMatch(/if \(f\.fnIdx === activeFnIdx\) openCarpetPrefPicker\(f\);\s*else \{ setCarpetFixPending\(f\); switchActiveFn\(f\.fnIdx\); \}/);
    expect(app).toMatch(/multi: \{ max: CARPET_PREF_MAX, need, current: carpetPrefsOf\(row\)/);
    expect(app).toContain("onSave: (picks) => writeRow(setCarpetPrefsPatch(picks)),");
  });
});

describe("a booked deal's Apply changes has the same gate (owner report 2026-12-03: saved with 1 carpet)", () => {
  it("applyBookedChanges stops before saving when a floor is short of 3", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const body = app.slice(app.indexOf("const applyBookedChanges = useCallback(async () => {"), app.indexOf("const result = saveSession();", app.indexOf("const applyBookedChanges = useCallback(async () => {")));
    expect(body).toMatch(/const carpetFlagged = scanCarpetPrefs\(\);\s*if \(carpetFlagged\.length > 0\) \{ setCarpetPrefGateModal\(carpetFlagged\); return false; \}/);
  });
});

describe("the gate says what to fix (owner ask 2026-12-03: 'isme batao na kya fix krna hai')", () => {
  const modals = readFileSync(new URL("../../pages/studio/StudioModals.jsx", import.meta.url), "utf8");
  it("each floor shows its carpet type, the carpets picked and how many more to add", () => {
    expect(modals).toContain("{f.carpetLabel && <span>· {f.carpetLabel}</span>}");
    expect(modals).toContain("Picked: <span");
    expect(modals).toContain('Add {3 - f.count} more carpet{3 - f.count === 1 ? "" : "s"}');
  });
});
