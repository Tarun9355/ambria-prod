import { describe, it, expect } from "vitest";
import { rowToItem, itemToRow, diffInventory, materialItemChange } from "./adapter.js";

describe("inventory item: 'No repeat discount' switch (noRepeatDiscount)", () => {
  it("is off unless switched on, and an on switch survives the round trip through the flags column", () => {
    expect(rowToItem({ id: "A", name: "x", flags: {} }).noRepeatDiscount).toBeUndefined(); // undefined = off, the discount applies
    const on = rowToItem({ id: "A", name: "x", flags: { noRepeatDiscount: true } });
    expect(on.noRepeatDiscount).toBe(true);
    expect(itemToRow(on).flags.noRepeatDiscount).toBe(true);
  });
});

// `paintable` was missing from the flags round-trip entirely — unchecking it in IMS updated local
// state (so the checkbox visibly unchecked) but the Supabase row write never carried the field, and
// since itemToRow stripped it from BOTH sides of the diff identically, the write was skipped outright.
describe("inventory item: 'This item can be painted' switch (paintable)", () => {
  it("an explicit false survives the round trip through the flags column (not dropped as falsy)", () => {
    const item = rowToItem({ id: "A", name: "x", flags: { paintable: false } });
    expect(item.paintable).toBe(false);
    expect(itemToRow(item).flags.paintable).toBe(false);
  });
  it("an explicit true also survives the round trip", () => {
    const item = rowToItem({ id: "A", name: "x", flags: { paintable: true } });
    expect(item.paintable).toBe(true);
    expect(itemToRow(item).flags.paintable).toBe(true);
  });
  it("unset (legacy item) stays undefined — the UI's own default-detection still applies", () => {
    expect(rowToItem({ id: "A", name: "x", flags: {} }).paintable).toBeUndefined();
  });
  it("toggling paintable alone (nothing else changed) is recognised as a real change and gets upserted", () => {
    const before = { id: "A", name: "x", paintable: true };
    const after = { id: "A", name: "x", paintable: false };
    const { upserts } = diffInventory([before], [after]);
    expect(upserts).toHaveLength(1);
    expect(upserts[0].flags.paintable).toBe(false);
  });
});

// Bug (2026-12-14): a dims/unit-only inventory edit was triggering the planning-wide re-sync for
// every booked deal using the item (a hidden Studio instance per deal) — see IMS.jsx's
// persistInventory. materialItemChange tells it which edits actually need that.
describe("materialItemChange — only a real pricing/availability/build change counts as material", () => {
  const base = { id: "A", name: "Chair", price: 100, qty: 5 };
  it("a dims/unit-only change is cosmetic", () => {
    expect(materialItemChange(base, { ...base, dims_LxWxH: { l: "35", w: "18", h: "18", unit: "Feet" } })).toBe(false);
    expect(materialItemChange({ ...base, dims_LxWxH: { l: "35", w: "18", h: "18", unit: "Feet" } }, { ...base, dims_LxWxH: { l: "35", w: "18", h: "18", unit: "Inches" } })).toBe(false);
  });
  it("a photo, location or notes-only change is cosmetic", () => {
    expect(materialItemChange(base, { ...base, img: "x.jpg", photoUrls: ["x.jpg"] })).toBe(false);
    expect(materialItemChange(base, { ...base, loc: "Shelf 3" })).toBe(false);
    expect(materialItemChange(base, { ...base, notes: "fragile" })).toBe(false);
  });
  it("clearing the dims-unit-mismatch / pending-approval / needs-pricing review flags is cosmetic (the reported crash scenario)", () => {
    const flagged = { ...base, _dimUnitMismatch: true, _pendingApproval: true, _needsPricing: true };
    const fixed = { ...base };
    expect(materialItemChange(flagged, fixed)).toBe(false);
  });
  it("a price, qty, or kit-composition change is material", () => {
    expect(materialItemChange(base, { ...base, price: 120 })).toBe(true);
    expect(materialItemChange(base, { ...base, qty: 6 })).toBe(true);
    expect(materialItemChange(base, { ...base, subItems: [{ itemId: "B", qty: 1 }] })).toBe(true);
  });
  it("a missing before or after is treated as material (fail safe)", () => {
    expect(materialItemChange(null, base)).toBe(true);
    expect(materialItemChange(base, null)).toBe(true);
    expect(materialItemChange(undefined, undefined)).toBe(true);
  });
});
