import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { structureFloorDemandOfZone, structureFloorItemsOf, structureFloorAllIdsOf } from "../../lib/ims/structureFloor.js";

// reconcileSoldInventoryBlocks' platform-riser + Acrylic/Flex floor pass (commit f10ac46e), run for real: the source between
// `const riserMappedInvIds = new Set();` and the Deal Check manual-items comment, with the riser helpers stubbed out (no risers here)
// so only the new floor pass is exercised.
const s = readFileSync(new URL("./StudioApp.jsx", import.meta.url), "utf8");
const a = s.indexOf("const riserMappedInvIds = new Set();");
const b = s.indexOf("// Deal Check manual items (finding C, bug 6 audit");
const body = s.slice(a, b);

const mats = [{ id: "m_old", name: "Carpet Old", ratePerSqft: 7 }, { id: "m_acr", name: "Acrylic", ratePerSqft: 100 }, { id: "m_flex", name: "Flex", ratePerSqft: 12 }];
const ti = { structureFloorItems: { acrylic: { invId: "ACR" }, flex: { invId: "FLX" } } };
const inv = [{ id: "ACR", name: "Acrylic sheet 8x4", cat: "Structure", qty: 100 }, { id: "FLX", name: "Flex roll", cat: "Structure", qty: 5000 }];

function run(fns, { trussInv = ti, materials = mats, inventory = inv } = {}) {
  const requiredByFn = {}, directByFn = {};
  fns.forEach((fn, i) => { requiredByFn[fn.fnIdx ?? i] = {}; directByFn[fn.fnIdx ?? i] = new Set(); });
  const env = {
    structureFloorItemsOf, structureFloorAllIdsOf, structureFloorDemandOfZone,
    reconcileTrussInv: trussInv, imsCarpetMaterials: materials, inventoryList: inventory, fnsToProcess: fns,
    requiredByFn, directByFn,
    platformRisersOf: () => ({ byHeight: {} }),
    riserDemandOfZone: () => [],
  };
  const names = Object.keys(env);
  const out = new Function(...names, body + "; return { riserMappedInvIds, floorMappedInvIds };")(...names.map((n) => env[n]));
  return { ...out, requiredByFn, directByFn };
}
const fnWith = (zones, enabled = Object.keys(zones)) => ({ zoneConfig: zones, enabledEls: Object.fromEntries(enabled.map((k) => [k, true])) });

describe("reconcile: Acrylic / Flex floor reservation", () => {
  it("is sliced from the real source", () => {
    expect(a).toBeGreaterThan(0);
    expect(b).toBeGreaterThan(a);
    expect(body).toContain("structureFloorDemandOfZone(fn.zoneConfig, zoneKey, imsCarpetMaterials, reconcileTrussInv)");
  });
  it("acrylic 20×30 reserves 20 sheets, flex 10×10 ×2 reserves 200 sqft; both are 'direct' and both ids are floor-mapped", () => {
    const r = run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 }, extraPlatformRows: [{ cpT: "m_flex", floorDims: { L: 10, W: 10 }, plQty: 2 }] } })]);
    expect(r.requiredByFn[0]).toEqual({ ACR: 20, FLX: 200 });
    expect([...r.directByFn[0]].sort()).toEqual(["ACR", "FLX"]);
    expect([...r.floorMappedInvIds].sort()).toEqual(["ACR", "FLX"]);
  });
  it("two zones / two functions add up per function", () => {
    const r = run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 8 } }, entry: { cpT: "m_acr", floorDims: { L: 8, W: 4 } } }), { ...fnWith({ stage: { cpT: "m_acr", floorDims: { L: 16, W: 8 } } }), fnIdx: 1 }]);
    expect(r.requiredByFn[0]).toEqual({ ACR: 3 });
    expect(r.requiredByFn[1]).toEqual({ ACR: 4 });
  });
  it("floor switched back to carpet: nothing demanded (so the diff releases the hold, logged as System since ACR stays floor-mapped)", () => {
    const r = run([fnWith({ stage: { cpT: "m_old", floorDims: { L: 20, W: 30 } } })]);
    expect(r.requiredByFn[0]).toEqual({});
    expect(r.floorMappedInvIds.has("ACR")).toBe(true);
  });
  it("a switched-off zone reserves nothing", () => {
    const r = run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } }, [])]);
    expect(r.requiredByFn[0]).toEqual({});
  });
  it("FOC floor reserves nothing", () => {
    const r = run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 }, platformFoc: true } })]);
    expect(r.requiredByFn[0]).toEqual({});
  });
  it("mapped item deleted from inventory / nothing mapped: nothing reserved", () => {
    expect(run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 4 } } })], { inventory: [] }).requiredByFn[0]).toEqual({});
    expect(run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 4 } } })], { trussInv: {} }).requiredByFn[0]).toEqual({});
  });

  // ── Fixed after the tester's report (2026-12-04): these were GAPs ──
  it("admin remaps Acrylic ACR → ACR2: the old ACR stays floor-mapped (prevInvIds), so its release is logged by System", () => {
    const r = run([fnWith({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 4 } } })], { trussInv: { structureFloorItems: { acrylic: { invId: "ACR2", prevInvIds: ["ACR"] } } }, inventory: [...inv, { id: "ACR2", name: "Acrylic 2", cat: "Structure" }] });
    expect(r.requiredByFn[0]).toEqual({ ACR2: 1 });
    expect(r.floorMappedInvIds.has("ACR")).toBe(true);
  });
});

// The early-exit guard at the top of reconcileSoldInventoryBlocks, run for real.
describe("reconcile skips the run rather than releasing floor holds", () => {
  const g0 = s.indexOf("const reconcileTrussInv = dealCheckData?.trussInv ?? sharedFloralSettings.trussInv;");
  const g1 = s.indexOf("// Readiness + manual items read ONCE");
  const guard = s.slice(g0, g1);
  const runGuard = (fns, { trussInv = ti, materials = mats } = {}) => new Function("dealCheckData", "sharedFloralSettings", "fnsToProcess", "zoneNeedsRisers", "structureFloorDemandOfZone", "structureFloorAllIdsOf", "imsCarpetMaterials", "CARPET_OFF", "cli", "console",
    guard + "; return 'ran';")({ trussInv }, {}, fns, () => false, structureFloorDemandOfZone, structureFloorAllIdsOf, materials, "__off__", { id: "c" }, { warn: () => {} });
  const acr = [fnWith({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } })];
  it("trussInv not loaded + an acrylic floor → skipped", () => {
    expect(g0).toBeGreaterThan(0);
    expect(runGuard(acr, { trussInv: null })).toBeUndefined();
  });
  it("carpet materials not loaded + a mapped item + a floor with a material → skipped", () => {
    expect(runGuard(acr, { materials: [] })).toBeUndefined();
  });
  it("everything loaded, or no floors → runs", () => {
    expect(runGuard(acr)).toBe("ran");
    expect(runGuard([fnWith({ stage: {} })], { trussInv: null })).toBe("ran");
    expect(runGuard(acr, { materials: [], trussInv: {} })).toBe("ran"); // nothing mapped: nothing to release
  });
});
