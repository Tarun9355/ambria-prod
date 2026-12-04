import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { structureFloorOfRow, structureFloorItemsOf } from "../../../lib/ims/structureFloor.js";
import { floorSqftOf } from "../../../lib/studio/carpetPrefs.js";
import { carpetPricingFor, CARPET_OFF } from "../../../lib/studio/taxonomy.js";

// Deal Check's floor-carpet block (commit f10ac46e), run for real: the source from `const carpetMarkup = dealCheckData?.carpetFreshMarkup`
// to the block's own closing `} catch {}`, with the cost roll-up (rental / byFn / addD) and deptInv captured.
const s = readFileSync(new URL("./DealCheckOverlay.jsx", import.meta.url), "utf8");
const a = s.indexOf("const carpetMarkup = dealCheckData?.carpetFreshMarkup ?? 40;");
const b = s.indexOf("} catch {}", s.indexOf("const sFloor = structureFloorOfRow(row, imsCarpetMaterials);"));
const body = s.slice(a, b);

const mats = [{ id: "m_old", name: "Carpet Old", ratePerSqft: 7 }, { id: "m_acr", name: "Acrylic", ratePerSqft: 100 }, { id: "m_flex", name: "Flex", ratePerSqft: 12 }];
const inv = [{ id: "ACR", name: "Acrylic Sheet 8x4", photos: ["p.jpg"] }, { id: "CP1", name: "Maroon Carpet", rentalCost: 4 }];

function run(fns, { trussInv = { structureFloorItems: { acrylic: { invId: "ACR" } } }, picks = {}, free = 1000, canMake = false } = {}) {
  const dept = { Structure: { rental: 0 }, Tenting: { rental: 0 } };
  const deptInv = { Structure: [], Tenting: [] };
  const box = { rental: 0, byFn: fns.map(() => ({ rental: 0 })) };
  const env = {
    dealCheckData: { trussInv }, fns, dcCarpetPick: picks, zoneLabelsD: {}, floorSqftOf, dcInventoryCache: inv,
    carpetPricingFor, imsCarpetMaterials: mats, CARPET_OFF, structureFloorOfRow, structureFloorItemsOf, deptInv,
    imsField: { rentalCost: (x) => Number(x.rentalCost) || 0, photos: (x) => x.photos || [], subcategory: () => "carpet" },
    addD: (d, key, amt) => { if (!d || !dept[d] || !amt || !(amt > 0)) return; dept[d][key] += amt; },
    repeatCatFor: () => false, box,
    // stock check stubs: `free` sheets free on the date
    combineAvailability: (owned, a) => a, dcAvailable: () => free, availableAtVenue: () => Infinity, dcOverlap: () => 0, canFulfillShortfall: () => canMake,
  };
  const names = Object.keys(env);
  // `rental` and `byFn` are outer `let`s in the real code: proxy them through `box`
  const src = "let rental = box.rental; const byFn = box.byFn; try {" + body + "} catch (e) { throw e; } box.rental = rental;";
  new Function(...names, src)(...names.map((n) => env[n]));
  return { dept, deptInv, rental: box.rental };
}
const fn = (zones) => ({ zoneConfig: zones, enabledEls: Object.fromEntries(Object.keys(zones).map((k) => [k, true])) });

describe("Deal Check: Acrylic / Flex floor line", () => {
  it("is sliced from the real source", () => {
    expect(a).toBeGreaterThan(0);
    expect(body).toContain('addD("Structure", "rental", cc);');
  });
  it("acrylic 20 × 30: cost exactly as a carpet line would be (600 laid sqft × ₹100), moved to Structure in 20 sheets", () => {
    const r = run([fn({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } })]);
    expect(r.rental).toBe(60000);
    expect(r.dept).toEqual({ Structure: { rental: 60000 }, Tenting: { rental: 0 } });
    expect(r.deptInv.Tenting).toEqual([]);
    expect(r.deptInv.Structure).toHaveLength(1);
    expect(r.deptInv.Structure[0]).toMatchObject({ name: "Acrylic Sheet 8x4", imsId: "ACR", qty: 20, qtyUnit: "pc", total: 60000, unit: 3000 });
  });
  it("flex with nothing mapped: line by material name, no imsId, sqft", () => {
    const r = run([fn({ stage: { cpT: "m_flex", floorDims: { L: 10, W: 10 } } })]);
    expect(r.deptInv.Structure[0]).toMatchObject({ name: "Flex", qty: 100, qtyUnit: "sqft", total: 1200 });
    expect(r.deptInv.Structure[0].imsId).toBeUndefined();
  });
  it("a Carpet Old floor is untouched (still Tenting, sqft)", () => {
    const r = run([fn({ stage: { cpT: "m_old", floorDims: { L: 20, W: 30 } } })]);
    expect(r.dept.Tenting.rental).toBe(4200);
    expect(r.deptInv.Structure).toEqual([]);
    expect(r.deptInv.Tenting[0]).toMatchObject({ qtyUnit: "sqft", qty: 600 });
  });
  it("FOC acrylic floor: no cost, no line anywhere", () => {
    const r = run([fn({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 }, platformFoc: true } })]);
    expect(r.rental).toBe(0);
    expect(r.deptInv.Structure).toEqual([]);
    expect(r.deptInv.Tenting).toEqual([]);
  });
  it("extra platform rows each get their own line, with floor numbers", () => {
    const r = run([fn({ stage: { cpT: "m_old", floorDims: { L: 10, W: 10 }, extraPlatformRows: [{ cpT: "m_acr", floorDims: { L: 8, W: 4 }, plQty: 3 }] } })]);
    expect(r.deptInv.Tenting).toHaveLength(1);
    expect(r.deptInv.Structure[0]).toMatchObject({ qty: 3, parts: [expect.objectContaining({ zone: "stage · floor 2", dims: "8 × 4 × 3" })] });
  });
  it("stale cpInvId (a stock carpet) on an acrylic row: cost still follows the carpet's own rental (unchanged pre-existing rule), the Structure line's rate is derived from it", () => {
    const r = run([fn({ stage: { cpT: "m_acr", cpInvId: "CP1", floorDims: { L: 20, W: 30 } } })]);
    expect(r.rental).toBe(600 * 4); // pricing identical to before f10ac46e
    expect(r.deptInv.Structure[0]).toMatchObject({ qty: 20, unit: 120, total: 2400 }); // ₹120 a sheet - from the carpet's ₹4/sqft
  });
  it("material rate ₹0: still listed (₹0) since the sheets are reserved, and nothing is added to cost", () => {
    const zero = [{ id: "m_acr", name: "Acrylic", ratePerSqft: 0 }];
    const r = (() => { const save = mats.slice(); mats.splice(0, mats.length, ...zero); try { return run([fn({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 4 } } })]); } finally { mats.splice(0, mats.length, ...save); } })();
    expect(r.deptInv.Structure).toHaveLength(1);
    expect(r.deptInv.Structure[0]).toMatchObject({ qty: 1, total: 0 });
    expect(r.rental).toBe(0);
    expect(structureFloorOfRow({ cpT: "m_acr", floorDims: { L: 8, W: 4 } }, zero)).toMatchObject({ qty: 1 }); // the reconcile side still demands 1
  });
  it("stock check: 20 sheets needed, 15 free → short 5, out of stock unless it can be made; two floors share the free stock", () => {
    const r = run([fn({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } })], { free: 15 });
    expect(r.deptInv.Structure[0]).toMatchObject({ shortQty: 5, outOfStock: true });
    expect(run([fn({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } })], { free: 15, canMake: true }).deptInv.Structure[0].outOfStock).toBe(false);
    expect(run([fn({ stage: { cpT: "m_acr", floorDims: { L: 20, W: 30 } } })], { free: 20 }).deptInv.Structure[0].shortQty).toBeUndefined();
    const two = run([fn({ stage: { cpT: "m_acr", floorDims: { L: 8, W: 8 } }, entry: { cpT: "m_acr", floorDims: { L: 8, W: 8 } } })], { free: 3 });
    expect(two.deptInv.Structure.map((l) => l.shortQty)).toEqual([undefined, 1]);
  });
});
