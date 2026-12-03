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
  it("a zone whose floor has no size yet gets them too (owner report 2026-12-03: Centre Lounge skipped)", () => {
    const o = applyCarpetPrefsToAll({ ...zc, lounge: { floorDims: {} }, centre: {} }, base({ zoneKeys: ["stage", "lounge", "centre"], enabled: { stage: true, lounge: true, centre: true } }));
    expect(prefsOf(o.lounge).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    expect(prefsOf(o.centre).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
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

// Owner ask 2026-12-03: Save to all fills every zone; after that, a zone's own Save changes only that zone.
describe("after Save to all, one zone's own Save changes only that zone", () => {
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  it("the picker's Save writes through the floor's own setter; Save to all is the separate onSaveAll", () => {
    expect(build).toContain("onSave: (picks) => sZ(setPrefsPatch(picks)), onSaveAll: onCarpetAll ? ((picks) => onCarpetAll(picks, zoneKey, rowIdx)) : null");
    // a zone's setter touches only its own key; an extra platform's setter only its own row
    expect(build).toContain("const sZ=u=>{setActiveZones([]);setZoneConfig(p=>({...p,[k]:{...p[k],...u}}));};");
    expect(build).toContain("const setRow = (patch) => write(rows.map((x, i) => (i === ri ? { ...x, ...patch } : x)));");
  });
  it("Save to all, then the haldi zone saves its own 3: haldi changes, every other floor keeps the Save to all picks", async () => {
    const { setPrefsPatch } = await import("./carpetPrefs.js");
    let state = {
      stage: { cpT: "old", floorDims: { W: 20, L: 10 }, extraPlatformRows: [{ cpT: "old", floorDims: { W: 8, L: 8 } }] },
      haldi: { cpT: "old", floorDims: { W: 20, L: 10 } },
      mehndi: { cpT: "old", floorDims: { W: 15, L: 10 } },
    };
    state = applyCarpetPrefsToAll(state, { zoneKeys: ["stage", "haldi", "mehndi"], enabled: { stage: true, haldi: true, mehndi: true }, picks, from: { k: "stage", ri: 0 } });
    for (const r of [state.stage, state.stage.extraPlatformRows[0], state.haldi, state.mehndi]) expect(prefsOf(r).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
    // the zone's own Save - the same write Build's sZ makes
    const own = [{ id: "h9", name: "Haldi yellow", free: 900 }, { id: "c3", name: "Blue paisley", free: 2000 }, { id: "h7", name: "Marigold", free: 700 }];
    const sZ = (k, u) => { state = { ...state, [k]: { ...state[k], ...u } }; };
    sZ("haldi", setPrefsPatch(own));
    expect(prefsOf(state.haldi).map((p) => p.id)).toEqual(["h9", "c3", "h7"]);
    expect(state.haldi.cpInvId).toBe("h9");
    for (const r of [state.stage, state.stage.extraPlatformRows[0], state.mehndi]) expect(prefsOf(r).map((p) => p.id)).toEqual(["c1", "c2", "c3"]);
  });
});
