// QA (adversarial) tests for "Drape fabric: Old stock first, then New rate" - lib/studio/fabricOldFirst.js + pricing.js.
// Tests once named "BUG:" were findings of this QA pass (2026-12-11) - fixed the same day and now pinned as "fixed:".
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fabricNewOverflow, othersOldOnDate, soldAtOf } from "./fabricOldFirst.js";
import { calcZoneFabricCost, calcZoneFabric, fabricNewPart, fabricRepeatDiscount, fabricRentalRate } from "./pricing.js";
import { buildDealFabricPlan } from "./dealFabricPlan.js";

const D = "2026-12-20";
const D2 = "2026-12-21";
// Ivory Liza: 35 kg Old; Old 167 / New 314 (owner's example)
const trussInv = {
  lizaStock: [{ colour: "Ivory", stockKg: 35, stockKgNew: 50 }, { colour: "Maroon", stockKg: 10, stockKgNew: 0 }, { colour: "Gold", stockKg: 0, stockKgNew: 40 }],
  maskingStock: [{ colour: "Ivory", stockPieces: 20, stockPiecesNew: 0 }],
  curtainStock: [{ colour: "Ivory", stockPieces: 8, stockPiecesNew: 0 }],
  rates: { lizaKgRate: 167, lizaKgRateNew: 314, maskingPieceRate: 500, maskingPieceRateNew: 1158, curtainPieceRate: 150, curtainPieceRateNew: 295 },
};
const fn = (date, extra = {}) => ({ fnDate: date, zoneConfig: { stage: {}, entrance: {}, lounge: {} }, zoneOrder: [], customZones: [], ...extra });
const row = (r) => ({ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", tier: "old", ...r });
const ov = (fns, planRows, othersOld, extra = {}) => fabricNewOverflow({ fns, planRows, trussInv, othersOld, ...extra });
const lizaNew = (out, fi = 0, key = "stage|0") => out?.[fi]?.[key]?.liza || 0;
const totalNew = (out, kind = "liza") => Object.values(out || {}).reduce((s, byRow) => s + Object.values(byRow).reduce((t, v) => t + (Number(v[kind]) || 0), 0), 0);

// an event order: sold at `t` (createdAt), Liza Ivory `qty` kg Old on function 0 dated D
const eo = (id, t, qty, extra = {}) => ({
  id, ...(t !== undefined ? { createdAt: t } : {}), status: "confirmed",
  functionsDetail: [{ fnIdx: 0, date: D }],
  fabricPlan: { rows: [{ fi: 0, zk: "stage", ri: 0, kind: "liza", colour: "Ivory", qty, tier: "old" }] },
  ...extra,
});
const myQty = (e) => e.fabricPlan.rows.reduce((s, r) => s + r.qty, 0);
// New kg one deal is billed, seen from that deal (sold: its own sold time; quote: none)
const newKgFor = (me, all, { sold = true, qty } = {}) => {
  const othersOld = othersOldOnDate({ eventOrders: all, exclIds: sold ? [me.id] : [], dates: [D], ...(sold ? { mySoldAt: soldAtOf(me), myId: me.id } : {}) });
  return totalNew(ov([fn(D)], [row({ qty: qty ?? myQty(me) })], othersOld));
};
const shortfall = (deals) => Math.max(0, deals.reduce((s, d) => s + myQty(d), 0) - 35);

describe("owner examples", () => {
  it("Ivory 40 kg, Old 35: 35 x 167 + 5 x 314, x guest multiplier; booking past stock is allowed (no throw, no cap)", () => {
    const out = ov([fn(D)], [row({ qty: 40 })]);
    expect(out[0]["stage|0"]).toMatchObject({ liza: 5, oldQty: { liza: 35 } });
    const loose = { looseFabric: [{ kind: "liza", colour: "Ivory", qty: 40 }], noFabric: true };
    expect(calcZoneFabricCost(loose, trussInv, [], "moderate", undefined, out[0]["stage|0"])).toBe(35 * 167 + 5 * 314);
    expect(calcZoneFabricCost(loose, trussInv, [], "moderate", { liza: 2 }, out[0]["stage|0"])).toBe(2 * (35 * 167 + 5 * 314));
    const big = ov([fn(D)], [row({ qty: 500 })]);
    expect(lizaNew(big)).toBe(465);
  });
  it("blank New rate -> the Old rate; New rate given -> that rate", () => {
    expect(fabricRentalRate(trussInv.rates, "liza", "new")).toBe(314);
    expect(fabricRentalRate({ lizaKgRate: 167, lizaKgRateNew: "" }, "liza", "new")).toBe(167);
    expect(fabricRentalRate({ lizaKgRate: 167, lizaKgRateNew: null }, "liza", "new")).toBe(167);
    expect(fabricRentalRate({ lizaKgRate: 167 }, "liza", "new")).toBe(167);
  });
});

describe("several deals on one date - sold order", () => {
  const A = eo("eo_a", 1000, 20), B = eo("eo_b", 2000, 20), C = eo("eo_c", 3000, 20);
  it("A 20, B 20, C 20 on 35 kg: A 0 New, B 5, C 20 - sum 25 = real shortfall, whatever the array order", () => {
    for (const all of [[A, B, C], [C, B, A], [B, C, A]]) {
      expect(newKgFor(A, all)).toBe(0);
      expect(newKgFor(B, all)).toBe(5);
      expect(newKgFor(C, all)).toBe(20);
      expect(newKgFor(A, all) + newKgFor(B, all) + newKgFor(C, all)).toBe(shortfall([A, B, C]));
    }
  });
  it("mixed sizes and times: sum of New over all deals = shortfall, earlier deals untouched by a huge later one", () => {
    const deals = [eo("eo_1", 5000, 12), eo("eo_2", 1000, 30), eo("eo_3", 9000, 7), eo("eo_4", 3000, 4)];
    const sum = deals.reduce((s, d) => s + newKgFor(d, deals), 0);
    expect(sum).toBe(shortfall(deals));
    const huge = eo("eo_late", 99999, 500);
    deals.forEach((d) => expect(newKgFor(d, [...deals, huge])).toBe(newKgFor(d, deals)));
    expect(newKgFor(huge, [...deals, huge])).toBe(500);
  });
  it("a deal sold earlier but on a different date has no effect", () => {
    const other = eo("eo_x", 1, 100, { functionsDetail: [{ fnIdx: 0, date: D2 }] });
    expect(newKgFor(B, [other, B])).toBe(0);
  });
  it("a quote counts every sold deal: A 10 + B 10 sold, quote wants 20 -> 15 Old left, 5 New", () => {
    const a = eo("eo_a", 1000, 10), b = eo("eo_b", 2000, 10);
    expect(newKgFor({ id: "q" }, [a, b], { sold: false, qty: 20 })).toBe(5);
    // a quote with sold deals already past stock: all New
    expect(newKgFor({ id: "q" }, [A, B, C], { sold: false, qty: 3 })).toBe(3);
  });
  it("cancelled / dead / status-less orders are ignored; this deal's own other orders are excluded", () => {
    const dead = eo("eo_d", 1, 35, { status: "cancelled" });
    expect(newKgFor(B, [dead, B])).toBe(0);
    const mine2 = eo("eo_mine2", 1, 35);
    const othersOld = othersOldOnDate({ eventOrders: [mine2, B], exclIds: ["eo_b", "eo_mine2"], dates: [D], mySoldAt: 2000, myId: "eo_b" });
    expect(othersOld).toEqual({});
  });
  it("fixed: a sold deal still 'pending' / 'review' (waiting for IMS auto-confirm) counts - no double counting before IMS confirms", () => {
    for (const status of ["pending", "review"]) {
      const A2 = eo("eo_a2", 1000, 30, { status });
      expect(newKgFor(B, [A2, B])).toBe(Math.min(myQty(B), shortfall([A2, B])));
      expect(newKgFor(B, [A2, B])).toBeGreaterThan(0);
    }
    const noStatus = eo("eo_ns", 1000, 30, { status: undefined });
    expect(newKgFor(B, [noStatus, B])).toBe(0);
  });
  it("fixed: mySoldAt null / undefined reads as 'not sold' (counts every sold deal)", () => {
    const o = othersOldOnDate({ eventOrders: [eo("eo_a", 1000, 30)], dates: [D], mySoldAt: null });
    expect(o[D].liza.get("ivory")).toBe(30);
  });
  it("fixed: a re-push keeps the first-sold time - an old order without createdAt keeps its id's time (StudioApp)", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toContain("existingActive.createdAt || soldAtOf(existingActive) || Date.now()");
  });
});

describe("sold time: createdAt, id fallback, ties, garbage", () => {
  it("createdAt wins; missing createdAt -> eo_<base36 ms> id", () => {
    expect(soldAtOf({ id: "eo_" + (5000).toString(36), createdAt: 7 })).toBe(7);
    expect(soldAtOf({ id: "eo_" + Date.UTC(2026, 0, 1).toString(36) })).toBe(Date.UTC(2026, 0, 1));
    const early = eo("eo_" + (1000).toString(36), undefined, 30), late = eo("eo_" + (2000).toString(36), undefined, 30);
    expect(newKgFor(early, [early, late])).toBe(0);
    expect(newKgFor(late, [early, late])).toBe(25);
  });
  it("createdAt on one, id-time on the other: compared on one clock", () => {
    const a = eo("eo_" + (3000).toString(36), undefined, 30), b = eo("eo_zz", 2000, 30);
    expect(newKgFor(b, [a, b])).toBe(0);
    expect(newKgFor(a, [a, b])).toBe(25);
  });
  it("tie (same instant): exactly one of the two counts the other - total New = shortfall", () => {
    const x = eo("eo_x", 4000, 30), y = eo("eo_y", 4000, 30);
    expect(newKgFor(x, [x, y]) + newKgFor(y, [x, y])).toBe(25);
    // a three-way tie
    const z = eo("eo_z", 4000, 30);
    expect([x, y, z].reduce((s, d) => s + newKgFor(d, [x, y, z]), 0)).toBe(shortfall([x, y, z]));
    // a tie between createdAt and an id-encoded time
    const p = eo("eo_" + (4000).toString(36), undefined, 30);
    expect(newKgFor(x, [x, p]) + newKgFor(p, [x, p])).toBe(25);
  });
  it("garbage ids / no createdAt: still a strict order - total New = shortfall, no double counting", () => {
    const deals = [eo("", undefined, 20), eo("abc", undefined, 20), eo("eo_???", undefined, 20), eo("550e8400-e29b-41d4", undefined, 20), eo("eo_", 0, 20)];
    deals.forEach((d) => expect(Number.isFinite(soldAtOf(d))).toBe(true));
    // ids are excluded by id, so an id-less order can't be told apart from itself - leave it out of "mine" checks
    const named = deals.filter((d) => d.id);
    expect(named.reduce((s, d) => s + newKgFor(d, named), 0)).toBe(shortfall(named));
  });
  it("fixed: very long base36 id parses to Infinity -> treated as a QUOTE, so two such sold deals count each other (double counting)", () => {
    const x = eo("eo_" + "z".repeat(260), undefined, 30), y = eo("eo_" + "y".repeat(260), undefined, 30);
    expect(newKgFor(x, [x, y]) + newKgFor(y, [x, y])).toBe(25);
  });
  it("createdAt as an ISO string is not a number - falls back to the id time (documented behaviour)", () => {
    const a = { id: "eo_" + (1000).toString(36), createdAt: "2026-12-01T10:00:00Z" };
    expect(soldAtOf(a)).toBe(1000);
  });
});

describe("other deal's fabricPlan shapes", () => {
  const two = [{ fnIdx: 0, date: D }, { fnIdx: 1, date: D2 }];
  it("per-row: each row on its own function's date; New-tier, (unassigned) skipped; kit rows count; colour case-insensitive", () => {
    const rows = [
      { fi: 0, kind: "liza", colour: " IVORY ", qty: 10, tier: "old" },
      { fi: 1, kind: "liza", colour: "ivory", qty: 7, tier: "old" },
      { fi: 0, kind: "liza", colour: "Ivory", qty: 99, tier: "new" },
      { fi: 0, kind: "liza", colour: "(unassigned)", qty: 99, tier: "old" },
      { fi: 0, zk: "stage", ri: "kit", kind: "liza", colour: "Ivory", qty: 3, tier: "old", inKit: true },
      { fi: 0, kind: "masking", colour: "Ivory", qty: 4, tier: "old" },
    ];
    const out = othersOldOnDate({ eventOrders: [{ id: "eo_o", createdAt: 1, status: "confirmed", functionsDetail: two, fabricPlan: { rows } }], dates: [D, D2] });
    expect(out[D].liza.get("ivory")).toBe(13);
    expect(out[D2].liza.get("ivory")).toBe(7);
    expect(out[D].masking.get("ivory")).toBe(4);
    expect(out[D].liza.has("(unassigned)")).toBe(false);
  });
  it("functionsDetail without fnIdx: position is used", () => {
    const rows = [{ fi: 1, kind: "liza", colour: "Ivory", qty: 7, tier: "old" }];
    const out = othersOldOnDate({ eventOrders: [{ id: "eo_o", status: "confirmed", functionsDetail: [{ date: D }, { date: D2 }], fabricPlan: { rows } }], dates: [D, D2] });
    expect(out[D2].liza.get("ivory")).toBe(7);
    expect(out[D]).toBeUndefined();
  });
  it("per-colour fallback (no rows / empty rows): qtyOld on the event's first date", () => {
    const plan = { liza: [{ colour: "Ivory", qty: 12, qtyOld: 9, qtyNew: 3 }], rows: [] };
    const out = othersOldOnDate({ eventOrders: [{ id: "eo_o", status: "confirmed", functionsDetail: two, fabricPlan: plan }], dates: [D, D2] });
    expect(out[D].liza.get("ivory")).toBe(9);
    expect(out[D2]).toBeUndefined(); // limitation: a multi-day order's per-colour totals all land on day 1 (no per-function info)
  });
  it("other deal on two functions on the SAME date: both rows add up", () => {
    const rows = [{ fi: 0, kind: "liza", colour: "Ivory", qty: 10, tier: "old" }, { fi: 1, kind: "liza", colour: "Ivory", qty: 10, tier: "old" }];
    const out = othersOldOnDate({ eventOrders: [{ id: "eo_o", status: "confirmed", functionsDetail: [{ fnIdx: 0, date: D }, { fnIdx: 1, date: D }], fabricPlan: { rows } }], dates: [D] });
    expect(out[D].liza.get("ivory")).toBe(20);
  });
  it("a plan with garbage (null rows, string qty, unknown kind) does not throw", () => {
    const rows = [null, { fi: "x", kind: "liza", colour: "Ivory", qty: "5", tier: "old" }, { fi: 0, kind: "carpet", colour: "Ivory", qty: 5 }];
    const out = othersOldOnDate({ eventOrders: [null, { id: "eo_o", status: "confirmed", functionsDetail: [{ fnIdx: 0, date: D }], fabricPlan: { rows } }], dates: [D] });
    expect(out[D].liza.get("ivory")).toBe(5);
  });
});

describe("inside one deal - order of use", () => {
  it("functions: same date share one pool (fi order), different dates each their own", () => {
    const rows = [row({ fi: 1, qty: 20 }), row({ fi: 0, qty: 20 })];
    const same = ov([fn(D), fn(D)], rows);
    expect(lizaNew(same, 0)).toBe(0);
    expect(lizaNew(same, 1)).toBe(5);
    expect(ov([fn(D), fn(D2)], rows)).toEqual({});
    // three functions: 0 and 2 share D, 1 on D2
    const three = ov([fn(D), fn(D2), fn(D)], [row({ fi: 0, qty: 30 }), row({ fi: 1, qty: 30 }), row({ fi: 2, qty: 30 })]);
    expect(lizaNew(three, 1)).toBe(0);
    expect(lizaNew(three, 2)).toBe(25);
  });
  it("zones: zoneOrder first, then baseOrder, then customZones, then the rest", () => {
    const f = fn(D, { zoneConfig: { lounge: {}, entrance: {}, stage: {}, cz1: {} }, zoneOrder: ["lounge"], customZones: [{ id: "cz1" }] });
    const rows = ["stage", "entrance", "lounge", "cz1"].map((zk) => row({ zk, qty: 10 }));
    const out = ov([f], rows, {}, { baseOrder: ["entrance", "stage"] });
    // lounge 10, entrance 10, stage 10 -> 30 Old; cz1 takes 5 Old + 5 New
    expect(Object.keys(out[0])).toEqual(["cz1|0"]);
    expect(out[0]["cz1|0"]).toMatchObject({ liza: 5, oldQty: { liza: 5 } });
  });
  it("truss rows: ri 0, 1, 2 in order - the crossing row gets the New part; kit comes after the zone's rows", () => {
    const rows = [row({ ri: 2, qty: 10 }), row({ ri: "kit", inKit: true, qty: 10 }), row({ ri: 1, qty: 10 }), row({ ri: 0, qty: 10 })];
    const out = ov([fn(D)], rows);
    expect(out).toEqual({}); // 30 kg Old over ri 0..2, kit then takes the last 5 (never billed)
    const out2 = ov([fn(D)], [row({ ri: 0, qty: 20 }), row({ ri: 1, qty: 20 }), row({ ri: 2, qty: 5 })]);
    expect(out2[0]["stage|1"]).toMatchObject({ liza: 5, oldQty: { liza: 15 } });
    expect(out2[0]["stage|2"]).toMatchObject({ liza: 5, oldQty: { liza: 0 } });
  });
  it("kit cloth in an earlier zone uses Old before a later zone; never billed itself", () => {
    const f = fn(D, { zoneOrder: ["stage", "entrance"] });
    const out = ov([f], [row({ zk: "entrance", qty: 20 }), row({ ri: "kit", inKit: true, qty: 30 })]);
    expect(out[0]["entrance|0"]).toMatchObject({ liza: 15, oldQty: { liza: 5 } });
    expect(Object.keys(out[0])).toEqual(["entrance|0"]);
  });
  it("New-ticked rows mixed in take no Old and get no entry", () => {
    const out = ov([fn(D)], [row({ ri: 0, qty: 30, tier: "new" }), row({ ri: 1, qty: 30 }), row({ ri: 2, qty: 10, tier: "new" }), row({ zk: "entrance", qty: 10 })]);
    expect(out[0]["stage|0"]).toBeUndefined();
    expect(out[0]["stage|2"]).toBeUndefined();
    expect(out[0]["entrance|0"]).toMatchObject({ liza: 5, oldQty: { liza: 5 } });
  });
  it("(unassigned) stays Old and takes no stock; on a crossing row it is part of oldQty so the bill is right", () => {
    const out = ov([fn(D)], [row({ colour: "(unassigned)", qty: 50 }), row({ zk: "entrance", qty: 35 })]);
    expect(out).toEqual({});
    const mix = ov([fn(D)], [row({ colour: "(unassigned)", qty: 10 }), row({ qty: 40 })]);
    expect(mix[0]["stage|0"]).toMatchObject({ liza: 5, oldQty: { liza: 45 } });
    expect(fabricNewPart(mix[0]["stage|0"], "liza", 50)).toBe(5);
  });
  it("Liza, masking, curtain are independent pools; colours independent", () => {
    const out = ov([fn(D)], [row({ qty: 35 }), row({ kind: "masking", qty: 21 }), row({ kind: "curtain", qty: 9 }), row({ colour: "Maroon", qty: 11 })]);
    expect(out[0]["stage|0"]).toMatchObject({ liza: 1, masking: 1, curtain: 1 });
  });
  it("decimals: loose kg are exact - 35.5 kg on 35 -> 0.5 New; string stock '35.5' is read", () => {
    expect(lizaNew(ov([fn(D)], [row({ qty: 35.5 })]))).toBeCloseTo(0.5);
    const inv = { ...trussInv, lizaStock: [{ colour: "Ivory", stockKg: "35.5" }] };
    expect(fabricNewOverflow({ fns: [fn(D)], planRows: [row({ qty: 36 })], trussInv: inv })[0]["stage|0"].liza).toBeCloseTo(0.5);
    const out = ov([fn(D)], [row({ qty: 17.6 }), row({ zk: "entrance", qty: 17.6 })], {}, {});
    expect(totalNew(out)).toBeCloseTo(0.2);
  });
  it("per-row rounding (fixed 2026-12-11): rows carry realQty, so two zones of 17.6 kg (plan qty 18 each) on 35 kg Old bill 0.2 kg at New", () => {
    const f = fn(D, { zoneOrder: ["stage", "entrance"] });
    const out = ov([f], [row({ qty: 18, realQty: 17.6 }), row({ zk: "entrance", qty: 18, realQty: 17.6 })]);
    const billedNew = fabricNewPart(out[0]?.["stage|0"], "liza", 17.6) + fabricNewPart(out[0]?.["entrance|0"], "liza", 17.6);
    expect(billedNew).toBeCloseTo(0.2);
  });
  it("end to end through buildDealFabricPlan: formula fabric uses Old by its real kg - stock that covers the real need bills no New", () => {
    const truss = { dims: { W: 12, L: 12, H: 12 }, trT: "box", trussQty: 1, lizaAllocation: [] };
    const need = calcZoneFabric(truss, trussInv, "moderate").lizaKg;
    expect(need % 1).not.toBe(0); // a fractional kg need, so the plan rounds it up
    const fx = { fnDate: D, fnPalette: "Custom", zoneConfig: { stage: { ...truss }, entrance: { ...truss } }, enabledEls: { stage: true, entrance: true }, zoneOrder: ["stage", "entrance"], customZones: [] };
    const billedNewAt = (oldKg) => {
      const inv = { ...trussInv, lizaStock: [{ colour: "Ivory", stockKg: oldKg, stockKgNew: 50 }] };
      const plan = buildDealFabricPlan({ fns: [fx], trussInv: inv, libItems: [], paletteCatalogue: [] });
      const rows = plan.rows.filter((r) => r.kind === "liza");
      expect(rows.reduce((t, r) => t + r.realQty, 0)).toBeCloseTo(2 * need, 6);
      const out = fabricNewOverflow({ fns: [fx], planRows: plan.rows, trussInv: inv });
      return fabricNewPart(out[0]?.["stage|0"], "liza", need) + fabricNewPart(out[0]?.["entrance|0"], "liza", need);
    };
    expect(billedNewAt(2 * need)).toBeCloseTo(0, 6);
    expect(billedNewAt(2 * need - 0.2)).toBeCloseTo(0.2, 6);
  });
  it("zero Old stock -> all New; a colour not in Fabric Stock at all -> all New (no Old to use)", () => {
    expect(ov([fn(D)], [row({ colour: "Gold", qty: 10 })])[0]["stage|0"]).toMatchObject({ liza: 10, oldQty: { liza: 0 } });
    expect(ov([fn(D)], [row({ colour: "Teal", qty: 10 })])[0]["stage|0"]).toMatchObject({ liza: 10, oldQty: { liza: 0 } });
    const neg = { ...trussInv, lizaStock: [{ colour: "Ivory", stockKg: -5 }] };
    expect(fabricNewOverflow({ fns: [fn(D)], planRows: [row({ qty: 3 })], trussInv: neg })[0]["stage|0"].liza).toBe(3);
  });
  it("no Fabric Stock loaded (trussInv missing) -> nothing at New (flat Old as before)", () => {
    expect(fabricNewOverflow({ fns: [fn(D)], planRows: [row({ qty: 99 })] })).toEqual({});
  });
  it("this deal's own other-day function does not eat into the date's pool through othersOld", () => {
    const othersOld = { [D2]: { liza: new Map([["ivory", 35]]) } };
    expect(ov([fn(D), fn(D2)], [row({ fi: 0, qty: 35 }), row({ fi: 1, qty: 1 })], othersOld)[1]["stage|0"].liza).toBe(1);
    expect(ov([fn(D), fn(D2)], [row({ fi: 0, qty: 35 }), row({ fi: 1, qty: 1 })], othersOld)[0]).toBeUndefined();
  });
});

describe("dealFabricPlan feeds the right flags", () => {
  it("kit cloth rows are tagged inKit, so Old-first never bills them", () => {
    const fns = [{ fnDate: D, zoneConfig: { stage: { noFabric: true, kitCloth: [{ kind: "liza", colour: "Ivory", qty: 40 }] } }, enabledEls: { stage: true } }];
    const plan = buildDealFabricPlan({ fns, trussInv });
    const kitRows = (plan.rows || []).filter((r) => r.inKit);
    // kitCloth may be recomputed from inventory by withKitFabricFns; either way no non-kit row bills it
    (plan.rows || []).forEach((r) => expect(r.ri === "kit" ? r.inKit : true).toBe(true));
    expect(kitRows.every((r) => r.tier === "old")).toBe(true);
  });
  it("fixed: a legacy loose-fabric row marked inKit (not billed by pricing) is pushed WITHOUT inKit, so it is billed-for in Old-first and shifts the New part onto the wrong rows", () => {
    // pricing.js looseFabricQty skips inKit loose rows; dealFabricPlan.js:70-76 pushes them as ordinary rows
    const fns = [{ fnDate: D, zoneConfig: { stage: { noFabric: true, looseFabric: [{ kind: "liza", colour: "Ivory", qty: 40, inKit: true }, { kind: "liza", colour: "Ivory", qty: 10 }] } }, enabledEls: { stage: true } }];
    const plan = buildDealFabricPlan({ fns, trussInv });
    const out = fabricNewOverflow({ fns, planRows: plan.rows, trussInv });
    // the kit's 40 kg uses the 35 kg Old up first (it is in its zone), so the 10 kg billed loose should be ALL New
    const zc = fns[0].zoneConfig.stage;
    const billed = calcZoneFabricCost(zc, trussInv, [], "moderate", undefined, out[0]?.["stage|0"]);
    expect(billed).toBe(10 * 314);
  });
});

describe("calcZoneFabricCost / fabricRepeatDiscount with the share", () => {
  const truss = { dims: { W: 12, L: 12, H: 12 }, trT: "box", trussQty: 1 };
  const inv = { ...trussInv, lizaStock: [{ colour: "Ivory", stockKg: 5 }] };
  it("no share, null share, {} share and a zero share all bill exactly as before", () => {
    const base = calcZoneFabricCost(truss, inv, [], "moderate");
    expect(base).toBeGreaterThan(0);
    expect(calcZoneFabricCost(truss, inv, [], "moderate", undefined, undefined)).toBe(base);
    expect(calcZoneFabricCost(truss, inv, [], "moderate", undefined, null)).toBe(base);
    expect(calcZoneFabricCost(truss, inv, [], "moderate", undefined, {})).toBe(base);
    expect(calcZoneFabricCost(truss, inv, [], "moderate", undefined, { liza: 0, oldQty: { liza: 0 } })).toBe(base);
  });
  it("share on liza: only the liza part moves to New; masking/curtain untouched; New-ticked truss ignores the share", () => {
    const fab = calcZoneFabric(truss, inv, "moderate");
    expect(fab.lizaKg).toBeGreaterThan(5);
    const share = { liza: fab.lizaKg - 5, oldQty: { liza: 5 } };
    const base = calcZoneFabricCost(truss, inv, [], "moderate");
    expect(calcZoneFabricCost(truss, inv, [], "moderate", undefined, share)).toBeCloseTo(base + (fab.lizaKg - 5) * (314 - 167));
    expect(calcZoneFabricCost({ ...truss, useNewFabric: true }, inv, [], "moderate", undefined, share)).toBe(calcZoneFabricCost({ ...truss, useNewFabric: true }, inv, [], "moderate"));
  });
  it("repeat discount with the share = the liza part's own price at its mixed Old/New rate", () => {
    const fab = calcZoneFabric(truss, inv, "moderate");
    const share = { liza: fab.lizaKg - 5, oldQty: { liza: 5 } };
    const r = { ...truss, fabLizaRep: true };
    const whole = calcZoneFabricCost(r, inv, [], "moderate", undefined, share);
    const noLiza = calcZoneFabricCost({ ...r, fabLiza: false }, inv, [], "moderate", undefined, share);
    expect(fabricRepeatDiscount(r, inv, "moderate", 3, 25, false, share)).toBe(Math.round((whole - noLiza) * 3 * 0.25));
    expect(whole - noLiza).toBeCloseTo(5 * 167 + (fab.lizaKg - 5) * 314);
    expect(fabricRepeatDiscount(r, inv, "moderate", 3, 25, false, share)).toBeGreaterThan(fabricRepeatDiscount(r, inv, "moderate", 3, 25, false));
    // never more than the fabric line itself
    expect(fabricRepeatDiscount(r, inv, "moderate", 1, 100, false, share)).toBeLessThanOrEqual(Math.round(whole));
  });
  it("fabricNewPart: share bigger than the row, oldQty missing, negative values", () => {
    expect(fabricNewPart({ liza: 100, oldQty: { liza: 0 } }, "liza", 10)).toBe(10);
    expect(fabricNewPart({ liza: 4 }, "liza", 10)).toBe(4);
    expect(fabricNewPart({ liza: -4, oldQty: { liza: 0 } }, "liza", 10)).toBe(0);
    expect(fabricNewPart({ liza: 4, oldQty: { liza: 50 } }, "liza", 10)).toBe(0);
  });
});

describe("wiring (StudioApp)", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("own orders excluded, first-sold own order is this deal's sold time, quote = Infinity", () => {
    expect(app).toContain("const exclIds = ownEventOrderIds(eventOrders, activeClientId, clientName);");
    expect(app).toContain("mySoldAt: first ? soldAtOf(first) : Infinity, myId: first?.id || \"\"");
    expect(app).toContain("dates: allFunctionData.map((f) => f.fnDate)");
  });
  it("truss rows bill and discount with the SAME per-row share key (zk|ri)", () => {
    expect(app).toContain("const share = rates.fabricNewShare?.[`${zk}|${ri}`];");
    expect(app).toContain("fabricRepeatDiscount(row, rates.trussInv, row.drapeDensity || \"moderate\", mult, pct, chipRep, rates.fabricNewShare?.[`${zk}|${ri}`])");
  });
});
