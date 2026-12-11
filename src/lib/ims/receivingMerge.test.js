// Site Receiving: one row per item (owner ask 2026-12-11) - receipts still saved per truck line.
import { describe, it, expect } from "vitest";
import { itemKeyOf, mergeNeedByItem, mergeTruckLinesByItem, mergedReceipt, receiptSplit } from "./receivingMerge";

describe("receivingMerge", () => {
  it("itemKeyOf drops the kit, keeps every other key", () => {
    expect(itemKeyOf("inv:POT@pillar console")).toBe("inv:POT");
    expect(itemKeyOf("inv:POT")).toBe("inv:POT");
    expect(itemKeyOf("nm:liza@x")).toBe("nm:liza@x");
    expect(itemKeyOf("plat:7")).toBe("plat:7");
  });
  it("need: kit parts and the loose item add up per department; another department stays apart", () => {
    const need = new Map([
      ["Floral|inv:POT@a", { dept: "Floral", key: "inv:POT@a", qty: 1, notes: ["Part of A"], perPiece: null }],
      ["Floral|inv:POT@b", { dept: "Floral", key: "inv:POT@b", qty: 2, notes: [] }],
      ["Floral|inv:POT", { dept: "Floral", key: "inv:POT", qty: 4, notes: ["chosen: white"] }],
      ["Lighting|inv:POT@c", { dept: "Lighting", key: "inv:POT@c", qty: 3, notes: [] }],
    ]);
    const m = mergeNeedByItem(need);
    expect(m.get("Floral|inv:POT").qty).toBe(7);
    expect(m.get("Floral|inv:POT").notes).toEqual(["chosen: white"]);
    expect(m.get("Floral|inv:POT").lineKeys).toEqual(["inv:POT@a", "inv:POT@b", "inv:POT"]);
    expect(m.get("Lighting|inv:POT").qty).toBe(3);
    expect(m.size).toBe(2);
  });
  it("truck lines: per truck, summed, with each line kept for the receipt", () => {
    const T1 = { id: "T1" }, T2 = { id: "T2" };
    const out = mergeTruckLinesByItem([
      { truck: T1, dept: "Floral", key: "inv:POT@a", planned: 1, extra: 0 },
      { truck: T1, dept: "Floral", key: "inv:POT", planned: 4, extra: 1, loadingQty: 2 },
      { truck: T2, dept: "Floral", key: "inv:POT@b", planned: 2, extra: 0 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ key: "inv:POT", planned: 5, extra: 1, loadingQty: 2 });
    expect(out[0].parts).toEqual([{ key: "inv:POT@a", gone: 1 }, { key: "inv:POT", gone: 3 }]);
    expect(out[1]).toMatchObject({ key: "inv:POT", planned: 2 });
  });
  it("receipt: the lines' counts summed (an uncounted line counts what left on it); first flag / note", () => {
    const parts = [{ key: "a", gone: 1 }, { key: "b", gone: 4 }];
    expect(mergedReceipt({}, "Floral", parts)).toEqual({ got: null, flag: null, note: "" });
    const tr = { items: { Floral: { a: { got: 0, flag: "missing", note: "not came" } } } };
    expect(mergedReceipt(tr, "Floral", parts)).toEqual({ got: 4, flag: "missing", note: "not came" });
  });
  it("split: each line up to what left on it, the rest on the last; the parts add back to the count", () => {
    const parts = [{ key: "a", gone: 1 }, { key: "b", gone: 4 }];
    expect(receiptSplit(parts, 5)).toEqual([{ key: "a", got: 1 }, { key: "b", got: 4 }]);
    expect(receiptSplit(parts, 3)).toEqual([{ key: "a", got: 1 }, { key: "b", got: 2 }]);
    expect(receiptSplit(parts, 0)).toEqual([{ key: "a", got: 0 }, { key: "b", got: 0 }]);
    expect(receiptSplit(parts, 7)).toEqual([{ key: "a", got: 1 }, { key: "b", got: 6 }]);
    expect(receiptSplit(parts, null)).toEqual([{ key: "a", got: null }, { key: "b", got: null }]);
    for (const n of [0, 2.5, 3, 5, 9]) expect(receiptSplit(parts, n).reduce((t, p) => t + p.got, 0)).toBeCloseTo(n, 9);
    // split then read back: the same count
    const tr = { items: { Floral: Object.fromEntries(receiptSplit(parts, 3).map((p) => [p.key, { got: p.got }])) } };
    expect(mergedReceipt(tr, "Floral", parts).got).toBe(3);
  });
});
