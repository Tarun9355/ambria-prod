import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-02/03: "3 preferences select krni padenge 2 nahi, jahan jahan preference mangte hai wahan 3 kardo har jagah".
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const modals = read("../../pages/studio/StudioModals.jsx");
const build = read("../../pages/studio/views/StudioBuild.jsx");
const kit = read("../../components/shared/KitComponentsEditor.jsx");

describe("all 3 preferences must be picked", () => {
  it("the picker saves only once every required pick is made (fewer only when fewer can be picked on the date)", () => {
    expect(modals).toMatch(/const multiRequired = multi \? Math\.max\(1, Math\.min\(multi\.max, multiPickable\)\) : 0;/);
    expect(modals).toMatch(/const canSaveMulti = !availModal\.loading && multiPickList\.length >= multiRequired;/);
    expect(modals).not.toMatch(/multiPickList\.length > 0;/);
  });
  it("no screen says 'up to 3' any more", () => {
    for (const src of [modals, build, kit]) {
      expect(src).not.toMatch(/pick up to \$\{|tap up to \{|name up to \$\{|pick up to 3|name up to 3/);
    }
  });
  it("1 or 2 picks still flag red - on the carpet, element and kit part, and on the closed tile", () => {
    expect(build).not.toMatch(/prefsOf\(r\)\.length < 2/);
    expect(build).not.toMatch(/elementChoices\(el\)\.length < 2/);
    expect(build).not.toMatch(/partChoices\(pt\)\.length < 2/);
    expect(build).toMatch(/prefs\.length<CARPET_PREF_MAX\?"#EF4444"/);
    expect(build).toMatch(/ch\.length<ELEMENT_PREF_MAX&&/);
    expect(kit).toMatch(/partChoices\(c\)\.length < ELEMENT_PREF_MAX &&/);
  });
});

describe("× can't take a floor below 3 carpets (owner ask 2026-12-03: 'alert do pick atleast 3')", () => {
  it("× with 3 or fewer picked shows the alert and removes nothing", () => {
    expect(build).toContain("<span onClick={()=>{if(prefs.length<=CARPET_PREF_MAX){setPrefAlert(true);return;}setPrefAlert(false);sZ(prefsPatch(zc, slot, null));}}");
    expect(build).toContain("⚠ Pick at least {CARPET_PREF_MAX} carpets");
    expect(build).toMatch(/\{prefAlert&&<div role="alert"/);
  });
});
