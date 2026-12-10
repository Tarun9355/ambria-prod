// QA (2026-12-10) for commit 64c18923 - custom split quantities. Replicates the availability picker's split computation
// (StudioModals.jsx: origQty, evenShare, splitQtyOf/splitQtyMap, setSplitQty, toggleSplitId) and the save paths
// (StudioApp.jsx saveAvailSplit: allocFor = customSplitAlloc(total, ...) || allocateSplit(total, ...)) so the findings can be
// proven without rendering the modal. The findings marked FIXED were flipped after the fixes landed (same day).
import { describe, it, expect } from "vitest";
import { splitQtyValue, customSplitStatus, customSplitAlloc } from "./splitQty.js";

const round2 = (n) => Math.round(n * 100) / 100;

// StudioApp.jsx allocateSplit (verbatim)
const allocateSplit = (total, ids) => {
  const n = ids.length, whole = Math.floor(total), frac = total - whole, base = Math.floor(whole / n), remainder = whole - base * n;
  return ids.map((id, i) => ({ id, qty: base + (i < remainder ? 1 : 0) + (i === 0 ? frac : 0) }));
};
// after the fix: typed quantities are saved as typed or not at all (null = "not saved, told why") - never swapped for an even split
const allocFor = (total, ids, qtyById) => (qtyById ? customSplitAlloc(total, ids, qtyById) : allocateSplit(total, ids));

// StudioModals.jsx split state machine (verbatim logic, React state replaced by a plain value)
function modal(rawQty) {
  const origQty = Math.round((Number(rawQty) || 0) * 100) / 100;
  const modalKey = "z:0";
  let availSplit = { key: modalKey, ids: [] };
  const view = () => {
    const splitIds = availSplit?.key === modalKey ? availSplit.ids : [];
    const n = splitIds.length;
    let evenShare = {};
    if (n >= 1) {
      const whole = Math.floor(origQty), frac = origQty - whole, base = Math.floor(whole / n), rem = whole - base * n;
      evenShare = Object.fromEntries(splitIds.map((id, i) => [id, Math.round((base + (i < rem ? 1 : 0) + (i === 0 ? frac : 0)) * 100) / 100]));
    }
    const typedQty = availSplit?.qty || null;
    const typedLeft = typedQty ? Math.max(0, Math.round((origQty - splitIds.filter((id) => typedQty[id] !== undefined).reduce((t, id) => t + (splitQtyValue(typedQty[id]) || 0), 0)) * 100) / 100) : 0;
    const splitQtyOf = (id) => (typedQty ? (typedQty[id] !== undefined ? typedQty[id] : typedLeft) : evenShare[id]);
    const splitQtyMap = Object.fromEntries(splitIds.map((id) => [id, splitQtyOf(id)]));
    return { origQty, splitIds, splitQtyMap, status: customSplitStatus(origQty, splitIds, splitQtyMap) };
  };
  return {
    view,
    toggle(id) {
      const s = availSplit;
      const ids = s?.key === modalKey ? s.ids : [];
      availSplit = { key: modalKey, ids: ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id], qty: s?.key === modalKey ? s.qty : undefined };
    },
    type(id, v) {
      const { splitQtyMap } = view();
      availSplit = availSplit?.key === modalKey ? { ...availSplit, qty: { ...splitQtyMap, [id]: v } } : availSplit;
    },
    splitOffOn() { availSplit = null; availSplit = { key: modalKey, ids: [] }; },
  };
}

describe("splitQty lib - edge inputs", () => {
  it("rejects empty, 0, negatives, NaN, Infinity; accepts leading zeros and exponent strings", () => {
    for (const v of ["", " ", "0", 0, "-1", -0.5, "abc", NaN, Infinity, "Infinity", null, undefined]) expect(splitQtyValue(v)).toBeNull();
    expect(splitQtyValue("07")).toBe(7);
    expect(splitQtyValue("1e3")).toBe(1000);
    expect(splitQtyValue("2.5")).toBe(2.5); // fractional pieces are accepted - see report
  });
  it("0.1 + 0.2 + 7.7 = 8 is valid (float noise absorbed)", () => {
    expect(customSplitStatus(8, ["a", "b", "c"], { a: 0.1, b: 0.2, c: 7.7 })).toEqual({ sum: 8, left: 0, valid: true });
  });
  it("FIXED: a tiny qty (0.001-0.004) rounds to 0 and is not a positive qty -> Save stays disabled", () => {
    expect(splitQtyValue("0.004")).toBeNull();
    expect(splitQtyValue("0.005")).toBe(0.01);
    expect(customSplitStatus(8, ["a", "b"], { a: 8, b: "0.001" }).valid).toBe(false);
    expect(customSplitAlloc(8, ["a", "b"], { a: 8, b: "0.001" })).toBeNull();
  });
  it("duplicate ids are not rejected (defensive; the UI cannot produce them)", () => {
    expect(customSplitStatus(8, ["a", "a"], { a: 4 }).valid).toBe(true);
  });
});

describe("modal-vs-save total mismatch", () => {
  it("FIXED: a .xx5 total - modal and Save both check against the shown 2-place total, so the typed qty is saved as typed", () => {
    const raw = 2.215; // e.g. a kit component's per-kit qty after a "× Kits = total" edit, or a fractional Build qty
    const m = modal(raw);
    m.toggle("a"); m.toggle("b");
    m.type("a", "1");
    m.type("b", "1.22");
    const { origQty, status, splitQtyMap } = m.view();
    expect(origQty).toBe(2.22);
    expect(status.valid).toBe(true); // Save Split is enabled, footer reads "1 + 1.22 = 2.22"
    // Save: Build uses Number(original.qty), Deal Check uses Number(availModal.splitQty) - both the RAW 2.215
    expect(allocFor(raw, ["a", "b"], splitQtyMap)).toEqual([{ id: "a", qty: 1 }, { id: "b", qty: 1.22 }]);
  });
  it("FIXED: a brute-force sweep of 3-place totals - whatever the modal accepts, Save keeps as typed", () => {
    for (let k = 2000; k <= 20000; k += 1) {
      const raw = k / 1000;
      const shown = Math.round(raw * 100) / 100;
      const qty = { a: 1, b: Math.round((shown - 1) * 100) / 100 };
      if (!customSplitStatus(shown, ["a", "b"], qty).valid) continue;
      expect(allocFor(raw, ["a", "b"], qty)).toEqual([{ id: "a", qty: 1 }, { id: "b", qty: qty.b }]);
    }
  });
  it("FIXED: the element qty changed while the picker was open -> nothing saved (no silent even split)", () => {
    const qty = { a: 7, b: 1 };
    expect(customSplitStatus(8, ["a", "b"], qty).valid).toBe(true);
    expect(allocFor(9, ["a", "b"], qty)).toBeNull();
  });
  it("integer totals (Deal Check card qty, carpet sqft is Math.round-ed) are unaffected", () => {
    for (let t = 2; t <= 500; t++) expect(customSplitAlloc(t, ["a", "b"], { a: 1, b: t - 1 })).not.toBeNull();
  });
});

describe("modal state machine", () => {
  it("defaults to even shares that add up, and saving them equals allocateSplit", () => {
    const m = modal(8);
    m.toggle("a"); m.toggle("b"); m.toggle("c");
    const v = m.view();
    expect(v.splitQtyMap).toEqual({ a: 3, b: 3, c: 2 });
    expect(v.status.valid).toBe(true);
    expect(allocFor(8, v.splitIds, v.splitQtyMap)).toEqual(allocateSplit(8, v.splitIds));
  });
  it("fractional total: even shares still add up exactly (2.5 -> 1.5 + 1)", () => {
    const m = modal(2.5);
    m.toggle("a"); m.toggle("b");
    expect(m.view().splitQtyMap).toEqual({ a: 1.5, b: 1 });
    expect(m.view().status.valid).toBe(true);
  });
  it("7 Cane + 1 MDF out of 8 saves as typed", () => {
    const m = modal(8);
    m.toggle("cane"); m.toggle("mdf");
    m.type("cane", "7");
    const v = m.view();
    expect(v.splitQtyMap).toEqual({ cane: "7", mdf: 4 }); // MDF keeps its shown even share
    expect(v.status).toMatchObject({ sum: 11, left: -3, valid: false });
    m.type("mdf", "1");
    expect(allocFor(8, m.view().splitIds, m.view().splitQtyMap)).toEqual([{ id: "cane", qty: 7 }, { id: "mdf", qty: 1 }]);
  });
  it("FIXED: after an edit, a newly picked item starts at what is still to place, not an even share that overshoots", () => {
    const m = modal(8);
    m.toggle("a"); m.toggle("b");
    m.type("a", "7"); m.type("b", "1");
    m.toggle("c");
    expect(m.view().splitQtyMap).toEqual({ a: "7", b: "1", c: 0 });
    const m2 = modal(8);
    m2.toggle("a"); m2.toggle("b");
    m2.type("a", "5"); m2.type("b", "1");
    m2.toggle("c");
    expect(m2.view().splitQtyMap.c).toBe(2);
    expect(m2.view().status.valid).toBe(true);
  });
  it("before any edit, adding items re-flows the even shares", () => {
    const m = modal(8);
    m.toggle("a"); m.toggle("b"); m.toggle("c");
    m.toggle("c");
    expect(m.view().splitQtyMap).toEqual({ a: 4, b: 4 });
  });
  it("nit: a removed item's typed qty comes back if it is re-added before any other edit", () => {
    const m = modal(8);
    m.toggle("a"); m.toggle("b"); m.toggle("c");
    m.type("c", "5");
    m.toggle("c"); m.toggle("c");
    expect(m.view().splitQtyMap.c).toBe("5");
  });
  it("Cancel split then Split again starts clean", () => {
    const m = modal(8);
    m.toggle("a"); m.toggle("b"); m.type("a", "7");
    m.splitOffOn();
    m.toggle("a"); m.toggle("b");
    expect(m.view().splitQtyMap).toEqual({ a: 4, b: 4 });
  });
  it("empty / 0 / negative in one box keeps Save disabled", () => {
    for (const bad of ["", "0", "-1", "abc"]) {
      const m = modal(8);
      m.toggle("a"); m.toggle("b");
      m.type("a", bad);
      expect(m.view().status.valid).toBe(false);
    }
  });
});

describe("Build save path (saveAvailSplit zoneElements branch)", () => {
  // the per-line mapping of saveAvailSplit, minus naming/kitOverrides
  const buildLines = (original, alloc, scale, unitOf) => alloc.map(({ id, qty }) => {
    const newUnit = unitOf[id] || original.unit;
    const unitChanged = newUnit !== original.unit;
    return { id, qty: unitChanged ? 1 : qty, baseQty: unitChanged ? 1 : (scale > 1 ? qty / scale : qty) };
  });
  it("scale>1: custom qty keeps baseQty = qty/scale", () => {
    const lines = buildLines({ qty: 8, unit: "Piece" }, allocFor(8, ["a", "b"], { a: 7, b: 1 }), 2, {});
    expect(lines).toEqual([{ id: "a", qty: 7, baseQty: 3.5 }, { id: "b", qty: 1, baseQty: 0.5 }]);
  });
  it("UX: a unit-changed pick is forced to qty 1 even though the salesperson typed 7 and the footer said 7 + 1 = 8", () => {
    const lines = buildLines({ qty: 8, unit: "Piece" }, allocFor(8, ["a", "b"], { a: 7, b: 1 }), 1, { a: "Sqft" });
    expect(lines.map((l) => l.qty)).toEqual([1, 1]);
  });
});
