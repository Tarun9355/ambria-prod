import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { choiceSwapsOf, choiceCandidateIds, applyChoiceSwaps, planChoiceStock, choiceItemsPatches, splitRowsByChoice } from "./choiceStock.js";
import { elementKey, choiceNotesForRows, planElements } from "./elementPlan.js";
import { blockedNotInSnapshot } from "./deptLoadList.js";

const P = (id, name = "n" + id) => ({ id, name, free: 100 });
const DATE = "2027-01-03";
const el = (pid, prefs, qty = 15) => ({ invId: prefs[0].id, name: "n" + prefs[0].id, qty, unit: "Pieces", pid, prefs });
const fn = (elements, extra = {}) => ({ fnIdx: 0, type: "Engagement", date: DATE, venue: "Taj", enabledEls: { stage: true }, elements, ...extra });
const KEY = elementKey(0, "stage", "p1");
const dec = (id, extra = {}) => ({ id, name: "n" + id, date: DATE, fnType: "Engagement", ...extra });
const FD = [fn({ stage: [el("p1", [P("A"), P("B"), P("C")])] })];
const eo = (choice) => ({ id: "E1", clientId: "CLI1", functionsDetail: FD, deptOps: { Fabric: { itemChoice: choice } } });
const card = (id, date, qty) => ({ date, eventId: "E1", qty, status: "confirmed", source: "studio-incremental", createdAt: 1, ...(id ? {} : {}) });

describe("choiceSwapsOf", () => {
  it("no decision, or the 1st design decided, moves nothing", () => {
    expect(choiceSwapsOf(FD, {})).toEqual([]);
    expect(choiceSwapsOf(FD, { [KEY]: dec("A") })).toEqual([]);
  });
  it("another of sales' designs moves the whole quantity off the 1st", () => {
    expect(choiceSwapsOf(FD, { [KEY]: dec("B") })).toEqual([{ fnIdx: 0, date: DATE, from: "A", to: "B", qty: 15, key: KEY }]);
  });
  it("a hand pick counts, a design that is no longer a choice does not", () => {
    expect(choiceSwapsOf(FD, { [KEY]: dec("Z", { manual: true }) })[0].to).toBe("Z");
    expect(choiceSwapsOf(FD, { [KEY]: dec("Z") })).toEqual([]);
  });
  it("arranged separately takes the pieces off stock altogether (to: null)", () => {
    expect(choiceSwapsOf(FD, { [KEY]: { other: true, name: "Arranged separately", date: DATE, fnType: "Engagement" } })[0]).toMatchObject({ from: "A", to: null, qty: 15 });
  });
  it("a decision made for another date or function type is ignored", () => {
    expect(choiceSwapsOf(FD, { [KEY]: dec("B", { date: "2027-02-01" }) })).toEqual([]);
    expect(choiceSwapsOf(FD, { [KEY]: dec("B", { fnType: "Wedding" }) })).toEqual([]);
  });
  it("every design of every element is a candidate", () => {
    expect(choiceCandidateIds(FD, {}).sort()).toEqual(["A", "B", "C"]);
  });
});

describe("applyChoiceSwaps", () => {
  const swap = { fnIdx: 0, date: DATE, from: "A", to: "B", qty: 15, key: KEY };
  it("moves the quantity from the 1st design to the decided one, leaving the raw map alone", () => {
    const raw = { 0: { A: 15, X: 4 } };
    const { eff, away } = applyChoiceSwaps(raw, [swap]);
    expect(eff).toEqual({ 0: { X: 4, B: 15 } });
    expect(away).toEqual({ 0: { A: 15 } });
    expect(raw).toEqual({ 0: { A: 15, X: 4 } });
  });
  it("other elements of the same design stay on it", () => {
    expect(applyChoiceSwaps({ 0: { A: 20 } }, [swap]).eff).toEqual({ 0: { A: 5, B: 15 } });
  });
  it("never moves more than the function holds (a build that no longer has them moves nothing)", () => {
    expect(applyChoiceSwaps({ 0: { A: 6 } }, [swap]).eff).toEqual({ 0: { B: 6 } });
    expect(applyChoiceSwaps({ 0: { X: 6 } }, [swap]).eff).toEqual({ 0: { X: 6 } });
    expect(applyChoiceSwaps({}, [swap]).eff).toEqual({});
  });
  it("arranged separately only removes", () => {
    expect(applyChoiceSwaps({ 0: { A: 15 } }, [{ ...swap, to: null }]).eff).toEqual({ 0: {} });
  });
});

describe("planChoiceStock — the blocks follow the decision", () => {
  const raw = { 0: { A: 15 } };
  const rowsOf = (map) => new Map(Object.entries({ A: [], B: [], C: [], ...map }));
  const opFor = (res, id) => res.ops.find((o) => o.item_id === id);

  it("decided on B: A's hold is released, B gets the 15 on that date", () => {
    const res = planChoiceStock({ eo: eo({ [KEY]: dec("B") }), rawByFn: raw, rowsById: rowsOf({ A: [card("A", DATE, 15)] }), inventory: [] });
    expect(opFor(res, "A")).toMatchObject({ event_id: "E1", remove: [{ source: "studio-incremental", date: DATE }], add: [] });
    expect(opFor(res, "B").add).toMatchObject([{ date: DATE, qty: 15, source: "studio-incremental" }]);
  });
  it("undo puts it back on the 1st design and lets go of the decided one", () => {
    const res = planChoiceStock({ eo: eo({}), rawByFn: raw, rowsById: rowsOf({ B: [card("B", DATE, 15)] }), inventory: [] });
    expect(opFor(res, "A").add).toMatchObject([{ date: DATE, qty: 15 }]);
    expect(opFor(res, "B")).toMatchObject({ remove: [{ source: "studio-incremental", date: DATE }], add: [] });
  });
  it("already in step: no ops at all (the sync is idempotent)", () => {
    const res = planChoiceStock({ eo: eo({ [KEY]: dec("B") }), rawByFn: raw, rowsById: rowsOf({ B: [card("B", DATE, 15)] }), inventory: [] });
    expect(res.ops).toEqual([]);
  });
  it("arranged separately: A released, nothing reserved anywhere", () => {
    const res = planChoiceStock({ eo: eo({ [KEY]: { other: true, name: "Arranged separately", date: DATE, fnType: "Engagement" } }), rawByFn: raw, rowsById: rowsOf({ A: [card("A", DATE, 15)] }), inventory: [] });
    expect(opFor(res, "A").add).toEqual([]);
    expect(opFor(res, "B")).toBeUndefined();
  });
  it("an old untagged (auto-confirm) hold on the 1st design is released too", () => {
    const old = { date: DATE, eventId: "E1", qty: 15, status: "confirmed", source: "ims-autoconfirm" };
    const res = planChoiceStock({ eo: eo({ [KEY]: dec("B") }), rawByFn: raw, rowsById: rowsOf({ A: [old] }), inventory: [] });
    expect(opFor(res, "A").remove).toEqual([{ source: "ims-autoconfirm", date: DATE }]);
  });
  it("another event's hold, an ops manual block and other dates are never touched", () => {
    const foreign = { date: DATE, eventId: "OTHER", qty: 9, status: "confirmed", source: "studio-incremental" };
    const manual = { date: DATE, eventId: "E1", qty: 3, status: "confirmed", source: "ims-manual" };
    const otherDay = { date: "2027-01-09", eventId: "E1", qty: 7, status: "confirmed", source: "studio-incremental" };
    const res = planChoiceStock({ eo: eo({ [KEY]: dec("B") }), rawByFn: raw, rowsById: rowsOf({ A: [foreign, manual, otherDay, card("A", DATE, 15)] }), inventory: [] });
    const a = opFor(res, "A");
    expect(a.remove).toEqual([{ source: "studio-incremental", date: DATE }]); // only this event's card hold on the decided date
    expect(a.remove.length).toBe(1);
  });
  it("two functions on one date and venue share the pieces: B holds the larger need, not the sum", () => {
    const fd2 = [fn({ stage: [el("p1", [P("A"), P("B")], 15)] }), fn({ stage: [el("p9", [P("A"), P("B")], 10)] }, { fnIdx: 1, type: "Sangeet" })];
    const e = { id: "E1", clientId: "CLI1", functionsDetail: fd2, deptOps: { Fabric: { itemChoice: { [KEY]: dec("B") } } } };
    const res = planChoiceStock({ eo: e, rawByFn: { 0: { A: 15 }, 1: { A: 10 } }, rowsById: new Map([["A", [card("A", DATE, 15)]], ["B", []]]), inventory: [] });
    expect(opFor(res, "A").add).toMatchObject([{ date: DATE, qty: 10 }]); // the 2nd function still needs 10 of A
    expect(opFor(res, "B").add).toMatchObject([{ date: DATE, qty: 15 }]);
  });
  it("an item with no stock of its own (made to order) may go over: allowOver", () => {
    const res = planChoiceStock({ eo: eo({ [KEY]: dec("B") }), rawByFn: raw, rowsById: rowsOf({ A: [card("A", DATE, 15)] }), inventory: [{ id: "B", qty: 0 }] });
    expect(opFor(res, "B").add[0].allowOver).toBe(true);
  });
});

describe("choiceItemsPatches — the function's items follow", () => {
  const rawByFn = { 0: { A: 15, X: 2 } };
  const row = { id: "fnrow1", date: DATE, name: "Engagement", data: { type: "Engagement", date: DATE, eventOrderId: "E1", items: [{ invId: "A", qty: 15, remark: "keep", dept: "Fabric" }, { invId: "X", qty: 2 }, { invId: "C", qty: 4, remark: "ops block" }] } };
  const run = (choice) => {
    const e = eo(choice);
    const plan = planChoiceStock({ eo: e, rawByFn, rowsById: new Map([["A", [card("A", DATE, 15)]], ["B", []], ["C", []]]), inventory: [] });
    return choiceItemsPatches({ fnRows: [row], eo: e, rawByFn, eff: plan.eff, ids: plan.ids, ownedCardIds: plan.ownedCardIds, inventory: [] });
  };
  it("A leaves the items, B comes in, an item ops added by hand stays", () => {
    const [p] = run({ [KEY]: dec("B") });
    const byId = Object.fromEntries(p.data.items.map((i) => [i.invId, i]));
    expect(byId.A).toBeUndefined();
    expect(byId.B.qty).toBe(15);
    expect(byId.X.qty).toBe(2);
    expect(byId.C.qty).toBe(4); // C is a candidate design, but Studio owns nothing of it here
    expect(p.data.eventOrderId).toBe("E1");
  });
  it("nothing to change: no patch", () => {
    expect(run({})).toEqual([]);
  });
});

describe("the Planning list does not list a decided design twice", () => {
  it("a design Planning decided is the renamed Deal Check line, not a stray block 'not in Deal Check'", () => {
    const sel = { id: "E1", functionsDetail: FD, deptOps: { Fabric: { itemChoice: { [KEY]: dec("B") } } }, deptInventory: { Fabric: [{ name: "nA", imsId: "A", qty: 15 }] } };
    const inventory = [{ id: "A", name: "nA", cat: "fabric" }, { id: "B", name: "nB", cat: "fabric" }];
    const blocks = { B: [{ date: DATE, eventId: "E1", qty: 15, status: "confirmed", source: "studio-incremental" }] };
    const catToDept = () => "Fabric";
    expect(blockedNotInSnapshot("Fabric", { sel, inventory, blocks, catToDept })).toEqual([]);
    const undecided = { ...sel, deptOps: { Fabric: { itemChoice: {} } } };
    expect(blockedNotInSnapshot("Fabric", { sel: undecided, inventory, blocks, catToDept }).map((r) => r.invId)).toEqual(["B"]);
  });
});

describe("splitRowsByChoice — the list shows what is really loaded", () => {
  const items = { A: { id: "A", name: "Emerald Green Velvet", img: "a.jpg" }, B: { id: "B", name: "Golden Sitara Premium", img: "b.jpg" } };
  const itemOf = (id) => items[id] || null;
  const swapB = [{ fnIdx: 0, date: DATE, from: "A", to: "B", qty: 15, key: KEY }];
  const rowA = (extra = {}) => ({ id: "EmeraldGreen Velvet0", invId: "A", name: "Emerald Green Velvet", qty: 16, rentalQty: 16, unit: 80, total: 1280, byFn: { 0: { qty: 16, rentalQty: 16, total: 1280, calc: null } }, ...extra });

  it("16 on the line, 15 decided on another design: 1 stays, 15 become the decided design's own line, the money follows", () => {
    const out = splitRowsByChoice([rowA()], swapB, itemOf);
    expect(out.map((r) => [r.invId, r.name, r.qty, r.total])).toEqual([["A", "Emerald Green Velvet", 1, 80], ["B", "Golden Sitara Premium", 15, 1200]]);
    expect(out[1]).toMatchObject({ choiceFrom: "Emerald Green Velvet", rentalQty: 15, unit: 80, photo: "b.jpg", shortQty: 0 });
    expect(out[0].byFn[0].qty).toBe(1);
    expect(out[1].byFn[0].qty).toBe(15);
    expect(out.reduce((s, r) => s + r.total, 0)).toBe(1280); // the deal's total does not move
  });
  it("the whole line decided: the 1st design's line goes, only the decided design's is left", () => {
    const out = splitRowsByChoice([rowA({ qty: 15, rentalQty: 15, total: 1200, byFn: { 0: { qty: 15, rentalQty: 15, total: 1200, calc: null } } })], swapB, itemOf);
    expect(out.map((r) => [r.invId, r.qty])).toEqual([["B", 15]]);
  });
  it("not changed when nothing is decided, when it is 'arranged separately', or for a kit / production / FOC line", () => {
    const rows = [rowA()];
    expect(splitRowsByChoice(rows, [], itemOf)).toBe(rows);
    expect(splitRowsByChoice(rows, [{ ...swapB[0], to: null }], itemOf)).toBe(rows);
    for (const x of [{ isKit: true }, { prodOrBuy: "BUY" }, { foc: true }]) {
      expect(splitRowsByChoice([rowA(x)], swapB, itemOf).map((r) => r.invId)).toEqual(["A"]);
    }
  });
  it("the rows given are never changed", () => {
    const r = rowA();
    splitRowsByChoice([r], swapB, itemOf);
    expect(r.qty).toBe(16);
  });
  it("a line of another function is not taken from", () => {
    const out = splitRowsByChoice([rowA({ byFn: { 1: { qty: 16, rentalQty: 16, total: 1280, calc: null } } })], swapB, itemOf);
    expect(out.map((r) => r.invId)).toEqual(["A"]);
  });
  it("the list built from Deal Check's snapshot is split, and the split-off line carries its own note", async () => {
    const { blockedGroupedFor } = await import("./deptLoadList.js");
    const sel = { id: "E1", functionsDetail: FD, deptOps: { Fabric: { itemChoice: { [KEY]: dec("B") } } }, deptInventory: { Fabric: [{ name: "Emerald Green Velvet", imsId: "A", qty: 16, rentalQty: 16, unit: 80, total: 1280, byFn: { 0: { qty: 16, rentalQty: 16, total: 1280, calc: null } } }] } };
    const inventory = [{ id: "A", name: "Emerald Green Velvet", cat: "fabric" }, { id: "B", name: "Golden Sitara Premium", cat: "fabric" }];
    const list = blockedGroupedFor("Fabric", { sel, inventory, blocks: {}, catToDept: () => "Fabric" });
    expect(list.map((r) => [r.invId, r.qty])).toEqual([["A", 1], ["B", 15]]);
    const notes = choiceNotesForRows(list, planElements({ functionsDetail: FD, itemsById: {}, blocks: {}, eventId: "E1", choice: sel.deptOps.Fabric.itemChoice }).rows);
    expect(notes.get(list[1].id).notes[0].text).toMatch(/sales' 1st choice: Emerald Green Velvet/);
    expect(notes.get(list[0].id)?.name).toBeUndefined(); // the 1st design's line never takes the decided design's name
  });
});

describe("wiring", () => {
  const studio = readFileSync("src/pages/studio/StudioApp.jsx", "utf8");
  const ops = readFileSync("src/pages/ims/DepartmentOpsTab.jsx", "utf8");
  it("Studio's reconcile reserves the decided design: blocks and functions.items read the swapped requirement, the change log the raw one", () => {
    expect(studio).toMatch(/choiceSwapsOf\(eo\.functionsDetail, eo\.deptOps\?\.Fabric\?\.itemChoice\)/);
    expect(studio).toMatch(/const cardReq = reqByDateFrom\(fnsToProcess, requiredEff\)/);
    expect(studio).toMatch(/const req = requiredEff\[fnIdx\] \|\| \{\}/);
    expect(studio).toMatch(/focReq: focReqForPlan/);
    expect(studio).toMatch(/const req = requiredByFn\[fnIdx\] \|\| \{\};\s*\n\s*const prev = prevByFn\[fnIdx\]/); // the diff baseline stays raw
    expect(studio).toMatch(/dcReservedInventory: requiredByFn,/); // and so does what is saved
  });
  it("Dept Ops syncs the stock the moment a decision changes, one call after another", () => {
    expect(ops).toMatch(/syncChoiceStock\(\{ supabase, applyBlocksRpc, eo, inventory \}\)/);
    expect(ops).toMatch(/choiceStockChainRef\.current = choiceStockChainRef\.current\.then/);
    expect(ops).toMatch(/notice=\{choiceStockNote\}/);
  });
});
