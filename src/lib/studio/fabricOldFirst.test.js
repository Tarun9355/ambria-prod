import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fabricNewOverflow, othersOldOnDate, soldAtOf } from "./fabricOldFirst.js";
import { calcZoneFabricCost, fabricNewPart } from "./pricing.js";

// Ivory Liza: 35 kg Old, 50 kg New in Fabric Stock; Old ₹167/kg, New ₹314/kg (owner's example 2026-12-09)
const trussInv = {
  lizaStock: [{ colour: "Ivory", stockKg: 35, stockKgNew: 50 }, { colour: "Maroon", stockKg: 10, stockKgNew: 0 }],
  maskingStock: [{ colour: "Ivory", stockPieces: 20, stockPiecesNew: 0 }],
  curtainStock: [],
  rates: { lizaKgRate: 167, lizaKgRateNew: 314, maskingPieceRate: 500, maskingPieceRateNew: 1158, curtainPieceRate: 150, curtainPieceRateNew: 295 },
};
const fn = (date, extra = {}) => ({ fnDate: date, zoneConfig: { stage: {}, entrance: {} }, zoneOrder: [], customZones: [], ...extra });
const row = (r) => ({ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", tier: "old", ...r });

describe("fabricNewOverflow - Old stock first, then New", () => {
  it("35 of 35 kg Old: nothing at the New rate", () => {
    expect(fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 35 })], trussInv })).toEqual({});
  });
  it("40 kg with 35 Old: 5 kg past the Old stock, 35 stays Old", () => {
    const out = fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 40 })], trussInv });
    expect(out[0]["stage|0"].liza).toBe(5);
    expect(out[0]["stage|0"].oldQty.liza).toBe(35);
  });
  it("two zones 25 + 15: the zone that crosses the limit (in Build order) takes the New rate", () => {
    const fns = [fn("2026-12-20", { zoneOrder: ["stage", "entrance"] })];
    const out = fabricNewOverflow({ fns, planRows: [row({ zk: "entrance", qty: 15 }), row({ zk: "stage", qty: 25 })], trussInv });
    expect(out[0]["stage|0"]).toBeUndefined();
    expect(out[0]["entrance|0"].liza).toBe(5);
    // the other order: entrance first, so stage crosses
    const out2 = fabricNewOverflow({ fns: [fn("2026-12-20", { zoneOrder: ["entrance", "stage"] })], planRows: [row({ zk: "entrance", qty: 15 }), row({ zk: "stage", qty: 25 })], trussInv });
    expect(out2[0]["stage|0"].liza).toBe(5);
    expect(out2[0]["entrance|0"]).toBeUndefined();
  });
  it("another deal taking 10 kg Old the same date leaves 25: 40 kg -> 15 at New; a different date has no effect", () => {
    const othersOld = { "2026-12-20": { liza: new Map([["ivory", 10]]) } };
    expect(fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 40 })], trussInv, othersOld })[0]["stage|0"].liza).toBe(15);
    expect(fabricNewOverflow({ fns: [fn("2026-12-21")], planRows: [row({ qty: 40 })], trussInv, othersOld })[0]["stage|0"].liza).toBe(5);
  });
  it("functions on different dates each get the full Old stock; the same date shares it", () => {
    const planRows = [row({ fi: 0, qty: 30 }), row({ fi: 1, qty: 30 })];
    expect(fabricNewOverflow({ fns: [fn("2026-12-20"), fn("2026-12-21")], planRows, trussInv })).toEqual({});
    expect(fabricNewOverflow({ fns: [fn("2026-12-20"), fn("2026-12-20")], planRows, trussInv })[1]["stage|0"].liza).toBe(25);
  });
  it("a New-ticked truss takes no Old stock and is left as it is", () => {
    const out = fabricNewOverflow({ fns: [fn("2026-12-20", { zoneOrder: ["stage", "entrance"] })], planRows: [row({ qty: 40, tier: "new" }), row({ zk: "entrance", qty: 35 })], trussInv });
    expect(out).toEqual({});
  });
  it("a kit's cloth uses the Old stock up but is never billed at New", () => {
    const fns = [fn("2026-12-20", { zoneOrder: ["stage", "entrance"] })];
    const out = fabricNewOverflow({ fns, planRows: [row({ ri: "kit", inKit: true, qty: 30 }), row({ zk: "entrance", qty: 10 })], trussInv });
    expect(out[0]["stage|0"]).toBeUndefined();
    expect(out[0]["entrance|0"].liza).toBe(5);
    expect(fabricNewOverflow({ fns, planRows: [row({ ri: "kit", inKit: true, qty: 60 })], trussInv })).toEqual({});
  });
  it("no colour yet stays Old; colours match whatever their capitals or spaces; each fabric is its own stock", () => {
    expect(fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ colour: "(unassigned)", qty: 99 })], trussInv })).toEqual({});
    expect(fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ colour: "  ivory ", qty: 36 })], trussInv })[0]["stage|0"].liza).toBe(1);
    const out = fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 35 }), row({ kind: "masking", qty: 22 })], trussInv });
    expect(out[0]["stage|0"]).toMatchObject({ liza: 0, masking: 2 });
  });
  it("an extra truss row keeps its own key", () => {
    const out = fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 30 }), row({ ri: 1, qty: 10 })], trussInv });
    expect(out[0]["stage|1"].liza).toBe(5);
  });
});

describe("othersOldOnDate", () => {
  const eo = (id, extra) => ({ id, status: "confirmed", functionsDetail: [{ fnIdx: 0, date: "2026-12-20" }, { fnIdx: 1, date: "2026-12-21" }], ...extra });
  it("counts other live deals' Old-tier rows on their own function's date, not New-tier, not this deal, not cancelled", () => {
    const rows = [{ fi: 0, kind: "liza", colour: "Ivory", qty: 10, tier: "old" }, { fi: 1, kind: "liza", colour: "Ivory", qty: 7, tier: "old" }, { fi: 0, kind: "liza", colour: "Ivory", qty: 4, tier: "new" }];
    const out = othersOldOnDate({ eventOrders: [eo("a", { fabricPlan: { rows } }), eo("mine", { fabricPlan: { rows } }), eo("c", { status: "cancelled", fabricPlan: { rows } })], exclIds: ["mine"], dates: ["2026-12-20", "2026-12-21"] });
    expect(out["2026-12-20"].liza.get("ivory")).toBe(10);
    expect(out["2026-12-21"].liza.get("ivory")).toBe(7);
  });
  it("falls back to the per-colour Old totals on the event's date", () => {
    const out = othersOldOnDate({ eventOrders: [eo("a", { fabricPlan: { liza: [{ colour: "Ivory", qty: 12, qtyOld: 9, qtyNew: 3 }] } })], dates: ["2026-12-20"] });
    expect(out["2026-12-20"].liza.get("ivory")).toBe(9);
  });
});

describe("deals take Old stock in the order they were sold (double-counting fix 2026-12-11)", () => {
  // 35 kg Ivory Old; deal A (sold first) and deal B (sold later) each want 30 kg on 2026-12-20
  const plan = (qty) => ({ rows: [{ fi: 0, kind: "liza", colour: "Ivory", qty, tier: "old" }] });
  const A = { id: "eo_a", createdAt: 1000, status: "confirmed", functionsDetail: [{ fnIdx: 0, date: "2026-12-20" }], fabricPlan: plan(30) };
  const B = { id: "eo_b", createdAt: 2000, status: "confirmed", functionsDetail: [{ fnIdx: 0, date: "2026-12-20" }], fabricPlan: plan(30) };
  const C = { id: "eo_c", createdAt: 3000, status: "confirmed", functionsDetail: [{ fnIdx: 0, date: "2026-12-20" }], fabricPlan: plan(30) };
  const newKgFor = (me, all) => {
    const othersOld = othersOldOnDate({ eventOrders: all, exclIds: [me.id], dates: ["2026-12-20"], mySoldAt: soldAtOf(me), myId: me.id });
    return fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 30 })], trussInv, othersOld })[0]?.["stage|0"]?.liza || 0;
  };
  it("A sold first keeps all 30 kg Old; B gets the 5 kg left and 25 at New - 25 kg New in all, the real shortfall", () => {
    expect(newKgFor(A, [A, B])).toBe(0);
    expect(newKgFor(B, [A, B])).toBe(25);
  });
  it("a deal sold later never changes an earlier one", () => {
    expect(newKgFor(A, [A, B, C])).toBe(0);
    expect(newKgFor(C, [A, B, C])).toBe(30); // A + B already took all 35
  });
  it("a deal still being quoted counts every sold deal", () => {
    const othersOld = othersOldOnDate({ eventOrders: [A, B], exclIds: [], dates: ["2026-12-20"] });
    expect(othersOld["2026-12-20"].liza.get("ivory")).toBe(60);
    expect(fabricNewOverflow({ fns: [fn("2026-12-20")], planRows: [row({ qty: 10 })], trussInv, othersOld })[0]["stage|0"].liza).toBe(10);
  });
  it("sold time: createdAt, else the eo_<base36> id; a same-instant tie counts exactly one of the two", () => {
    expect(soldAtOf({ id: "eo_" + (5000).toString(36) })).toBe(5000);
    const X = { ...A, id: "eo_x" }, Y = { ...A, id: "eo_y" };
    expect(newKgFor(X, [X, Y]) + newKgFor(Y, [X, Y])).toBe(25);
  });
});

describe("calcZoneFabricCost with the New-rate share", () => {
  const loose = (qty) => ({ looseFabric: [{ kind: "liza", colour: "Ivory", qty }], noFabric: true });
  it("40 kg: 35 x Old + 5 x New; without a share it bills exactly as before", () => {
    expect(calcZoneFabricCost(loose(40), trussInv, [], "moderate")).toBe(40 * 167);
    expect(calcZoneFabricCost(loose(40), trussInv, [], "moderate", undefined, { liza: 5, oldQty: { liza: 35 } })).toBe(35 * 167 + 5 * 314);
  });
  it("the New part is the real qty past what stays Old (the plan rounds up), never more than the overflow", () => {
    expect(fabricNewPart({ liza: 1, oldQty: { liza: 35 } }, "liza", 35.2)).toBeCloseTo(0.2);
    expect(fabricNewPart({ liza: 5, oldQty: { liza: 10 } }, "liza", 40)).toBe(5);
    expect(fabricNewPart(null, "liza", 40)).toBe(0);
  });
  it("a New-ticked truss stays all-New; a blank New rate falls back to Old", () => {
    expect(calcZoneFabricCost({ ...loose(40), useNewFabric: true }, trussInv, [], "moderate", undefined, { liza: 5, oldQty: { liza: 35 } })).toBe(40 * 314);
    const blank = { ...trussInv, rates: { ...trussInv.rates, lizaKgRateNew: "" } };
    expect(calcZoneFabricCost(loose(40), blank, [], "moderate", undefined, { liza: 5, oldQty: { liza: 35 } })).toBe(40 * 167);
  });
});

describe("wiring", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  it("calcStructCost bills each truss row with its own share, and every function's rates carry it", () => {
    expect(app).toContain("const share = rates.fabricNewShare?.[`${zk}|${ri}`];");
    expect(app).toContain('calcZoneFabricCost(row, rates.trussInv, [], row.drapeDensity || "moderate", undefined, share)');
    expect(app).toContain("structRatesFor(fZoneConfig, fEnabledEls, fnData.zoneOrder, fnData.customZones, fnData.fnIdx)");
    expect(app).toContain("structRates: structRatesFor(zoneConfig, enabledEls, zoneOrder, customZones, activeFnIdx),");
  });
  it("the headline total reads the fabric overflow of THIS render: fabricOverflow is built above totalCost and is in its deps", () => {
    const at = (needle) => app.indexOf(needle);
    expect(at("const fabricOverflow = useMemo(")).toBeGreaterThan(-1);
    expect(at("const fabricOverflow = useMemo(")).toBeLessThan(at("const totalCost = useCallback("));
    expect(at("const allFunctionData = useMemo(")).toBeLessThan(at("const fabricOverflow = useMemo("));
    expect(at("const fabricOverflow = useMemo(")).toBeLessThan(at("const grandTotal = useMemo("));
    expect(app).toContain("}, [fabricOverflow, venue, enabledEls, zoneConfig, zoneElements, calcElsCost,");
  });
  it("Build's Fabric card bills and says it", () => {
    expect(build).toContain("const fabricNewShare = structRates?.fabricNewShare?.[`${k}|${rowIdx == null ? 0 : rowIdx + 1}`] || null;");
    expect(build).toContain("billed at the New rate");
  });
  it("Deal Check's own fabric lines (Truss tab rows, Fabric dept lines) bill the same New part, not one flat Old rate", () => {
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    const tab = readFileSync(new URL("../../pages/studio/dealcheck/tabs/DCTrussTab.jsx", import.meta.url), "utf8");
    expect(dc).toContain("const fabShare = fabricOverflow?.[fn.fnIdx ?? fi]?.[`${zk}|${ri}`];");
    expect(dc).toContain('line(atNewQty, "New", true);');
    expect(tab).toContain("const newShare = fabricOverflow?.[fn.fnIdx ?? fi]?.[`${zk}|${rowIdx || 0}`];");
    expect(tab).toContain("atNeed(calcFabricAllocationTotal(lizaAlloc,");
    expect(tab).toContain("lizaNewQty, lizaNewRate)");
  });
});
