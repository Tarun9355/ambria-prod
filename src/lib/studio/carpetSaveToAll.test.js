import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { applyCarpetPrefsToAll, prefsOf } from "./carpetPrefs.js";

// Owner report 2026-12-03: "save to all kra but niche wale zones mai carpet add ni hua".
const picks = [{ id: "c1", name: "Black gulab", free: 3000 }, { id: "c2", name: "Flower haldi", free: 2300 }, { id: "c3", name: "Blue paisley", free: 2000 }];
const OFF = "__off__";
const base = (over = {}) => ({ zoneKeys: ["stage", "haldi", "lounge", "bar"], enabled: { stage: true, haldi: true, lounge: true, bar: false }, picks, from: { k: "stage", ri: 0 }, carpetOff: OFF, ...over });

describe("Save to all puts the same 3 preferences on every carpeted floor", () => {
  const zc = {
    stage: { cpT: "old", floorDims: { W: 20, L: 10 } },
    haldi: { floorDims: { W: 20, L: 10 } },                     // sized, material never touched (shows the default Carpet Old)
    lounge: { cpT: OFF, floorDims: { W: 10, L: 10 } },          // carpet switched off
    bar: { cpT: "old", floorDims: { W: 10, L: 10 } },           // zone switched off
  };
  const out = applyCarpetPrefsToAll(zc, base());
  it("the floor it was opened from and a lower zone's floor both get all three, in order", () => {
    expect(prefsOf(out.stage).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    expect(prefsOf(out.haldi).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    expect(out.haldi.cpInvId).toBe("c1");
  });
  it("a floor with its carpet switched off, and a zone that is off, are left alone", () => {
    expect(out.lounge).toBe(zc.lounge);
    expect(out.bar).toBe(zc.bar);
  });
  it("extra platform rows are covered; a FOC row and a Carpet New row are not", () => {
    const z = { stage: { cpT: "old", floorDims: { W: 20, L: 10 }, extraPlatformRows: [{ cpT: "old", floorDims: { W: 8, L: 8 } }, { cpT: "old", platformFoc: true, floorDims: { W: 8, L: 8 } }, { cpT: "new", floorDims: { W: 8, L: 8 } }] } };
    const o = applyCarpetPrefsToAll(z, base({ takesStockPick: (r) => r.cpT !== "new" }));
    expect(prefsOf(o.stage.extraPlatformRows[0])).toHaveLength(3);
    expect(prefsOf(o.stage.extraPlatformRows[1])).toHaveLength(0);
    expect(prefsOf(o.stage.extraPlatformRows[2])).toHaveLength(0);
  });
  it("works on the config it is given, so a floor sized after the picker opened is included", () => {
    const later = { ...zc, haldi: { cpT: "old", floorDims: { W: 30, L: 12 } } };
    expect(prefsOf(applyCarpetPrefsToAll(later, base()).haldi)).toHaveLength(3);
  });
  it("Build's Save to all runs it inside the state write, on prev", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toMatch(/setZoneConfig\(prev => applyCarpetPrefsToAll\(prev, \{/);
  });
});
