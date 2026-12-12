import { describe, it, expect } from "vitest";
import { describeDeptChange, stampDeptChanges, eventChanges, itemsSummary } from "./recentChanges";
import { lateChangesOf } from "./lateChanges";

describe("describeDeptChange - what a Dept Ops save changed", () => {
  it("a shift picked on a date", () => {
    const prev = { mpWin: { Labours: { "2026-12-10": ["m", "e"] } } };
    expect(describeDeptChange(prev, { mpWin: { Labours: { "2026-12-10": ["m", "e", "ln"] } } })).toBe("Shifts Labours 10 Dec: m, e → m, e, ln");
  });
  it("a carpet decided: the picked thing by name, ids left out of the path", () => {
    const prev = { carpetChoice: {} };
    const out = describeDeptChange(prev, { carpetChoice: { "0|stage_abc123x": { id: "c9", name: "Red Velvet", date: "2026-12-10", fnType: "Wedding", by: "A", at: 1 } } });
    expect(out).toBe("Carpet Wedding 10 Dec: — → Red Velvet");
    expect(describeDeptChange({ carpetChoice: { k: { name: "Red Velvet", fnType: "Haldi", date: "2026-12-11" } } }, { carpetChoice: { k: { name: "Blue Rug", fnType: "Haldi", date: "2026-12-11" } } })).toBe("Carpet Haldi 11 Dec: Red Velvet → Blue Rug");
  });
  it("an expense amount; more than 3 parts → +N more; nothing changed → empty", () => {
    expect(describeDeptChange({ expenses: [{ label: "Tea", amount: "100" }] }, { expenses: [{ label: "Tea", amount: "150" }] })).toBe("Expense #1 amount: 100 → 150");
    const many = describeDeptChange({ mpDay: { a: { d1: 1, d2: 1, d3: 1, d4: 1 } } }, { mpDay: { a: { d1: 2, d2: 2, d3: 2, d4: 2 } } });
    expect(many.endsWith("+1 more")).toBe(true);
    expect(describeDeptChange({ discount: 5 }, { discount: 5 })).toBe("");
  });
  it("stampDeptChanges keeps `what` per block only when the old block is passed", () => {
    expect(stampDeptChanges({}, { discount: 10 }, 7, "Ajay", { discount: 5 })).toEqual({ actuals: { at: 7, by: "Ajay", what: "Discount: 5 → 10" } });
    expect(stampDeptChanges({}, { discount: 10 }, 7, "Ajay")).toEqual({ actuals: { at: 7, by: "Ajay" } });
  });
  it("eventChanges carries `what` as the entry's text, and labels a Build log", () => {
    const now = 1_000_000_000_000;
    const eo = { id: "e1", deptOps: { Tenting: { changes: { truss: { at: now - 1000, by: "Aman", what: "Truss: Box → Single U" } } } } };
    const reqs = [{ id: "r1", eventOrderId: "e1", status: "logged", source: "build", department: "Tenting", requestedAt: now - 500, requestedBy: "Ashi",
      items: [{ name: "Truss type", change: "setting", from: "Box", to: "Single U", fn: "Wedding", zones: ["Stage"] }] }];
    const list = eventChanges(eo, reqs, now);
    expect(list.map((c) => [c.label, c.text])).toEqual([["Build change", "Truss type: Box → Single U"], ["Truss plan", "Truss: Box → Single U"]]);
    expect(itemsSummary([{ name: "Wine palette", change: "palette_changed", from: "A", to: "B" }])).toBe("Wine palette: A → B");
  });
  it("a Build / palette log is never a late charge", () => {
    const sel = { id: "e1", functionsDetail: [{ date: "2026-12-14" }] };
    const at = Date.parse("2026-12-13T10:00:00");
    const reqs = [{ eventOrderId: "e1", department: "Tenting", status: "logged", source: "build", requestedAt: at, requestedBy: "Ashi",
      items: [{ name: "Batta", change: "removed", from: 40, to: 0, qty: 40 }] }];
    expect(lateChangesOf({ sel, dept: "Tenting", amendRequests: reqs, inventory: [{ name: "Batta", price: 10 }] }).charges).toEqual([]);
    expect(lateChangesOf({ sel, dept: "Tenting", amendRequests: [{ ...reqs[0], source: undefined }], inventory: [{ name: "Batta", price: 10 }] }).charges.length).toBe(1);
  });
});
