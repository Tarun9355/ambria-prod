import { describe, it, expect } from "vitest";
import { mappedStockRowsOf } from "./deptLoadList.js";

// Owner report 2026-12-16: "function ki dates pe kyu ni dikhata ye swapped item ??? all mai dikha deta hai bas". A Mapping flower's
// artificial row (ARTIFICIAL FOR: ...) was one whole-event line with no per-function record, so Planning's 14 Dec / 15 Dec columns
// were blank and picking one function hid it. It now carries byFn, keyed by fnIdx like Deal Check's own rows.

const inventory = [{ id: "GL", name: "Artificial Guldavari Ladi with Tessle" }, { id: "WG", name: "White guldavari with White tessle" }];
const sel = { functionsDetail: [
  { type: "Engagement", date: "2026-12-14", venue: "NBT banquet" },
  { type: "Haldi", date: "2026-12-15", venue: "NBT banquet" },
  { type: "Wedding", date: "2026-12-15", venue: "NBT banquet" },
] };
const mapped = (id, pcs, cost, name = "Guldavari") => ({ mappedItemId: id, pcs, pcsExact: pcs, cost, realFlowerName: name });

describe("Mapping flowers' artificial rows carry each function's pieces", () => {
  const liveFloral = { floralDetail: {
    0: { art: { mapped: [mapped("GL", 31, 4650)] } },
    2: { art: { mapped: [mapped("GL", 200, 30000), mapped("WG", 200, 30000, "Guldavari Ladi")] } },
  } };
  const rows = mappedStockRowsOf(liveFloral, sel, inventory);
  const gl = rows.find((r) => r.invId === "GL"), wg = rows.find((r) => r.invId === "WG");

  it("byFn per function, keyed by fnIdx, ₹ only as info (total 0)", () => {
    expect(gl.byFn).toEqual({
      0: { qty: 31, rentalQty: 31, total: 0, infoTotal: 4650 },
      2: { qty: 200, rentalQty: 200, total: 0, infoTotal: 30000 },
    });
    expect(wg.byFn).toEqual({ 2: { qty: 200, rentalQty: 200, total: 0, infoTotal: 30000 } });
    expect(gl.total).toBe(0);
    expect(gl.infoTotal).toBe(34650);
  });

  it("the row's own qty is unchanged: the peak date (different dates add up only when they are on the same day)", () => {
    expect(gl.qty).toBe(200);
    expect(wg.qty).toBe(200);
  });

  it("two functions on one date at one venue: each keeps its own pieces in byFn", () => {
    const r = mappedStockRowsOf({ floralDetail: { 1: { art: { mapped: [mapped("GL", 50, 500)] } }, 2: { art: { mapped: [mapped("GL", 80, 800)] } } } }, sel, inventory)[0];
    expect(r.byFn).toEqual({ 1: { qty: 50, rentalQty: 50, total: 0, infoTotal: 500 }, 2: { qty: 80, rentalQty: 80, total: 0, infoTotal: 800 } });
    expect(r.qty).toBe(80); // shared set on the same day, as the reservation counts it
  });

  it("no mapped pieces: no rows", () => {
    expect(mappedStockRowsOf({ floralDetail: {} }, sel, inventory)).toEqual([]);
    expect(mappedStockRowsOf(null, sel, inventory)).toEqual([]);
  });
});
