// Each hold's own window for the next-day shift rule (owner report 2026-12-10, Yastika): a deal's hold on a date
// covers only the functions that need the item, not the deal's whole day. Numbers are Yastika's real case.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { dealDaySlot, itemDaySlot, fnUsesItem, entrySlotRanks, slotRanks } from "./shiftWindows.js";
import { getSharingAwareAvailable, adjacentBlocksArg, blockEntriesWithVenueShift } from "./fixedVenueSharing.js";
import { ledgerPreflightShortfalls } from "../studio/ledgerPreflight.js";
import { slotReqFrom, planStudioBlocks, planToOps, SRC_STUDIO_CARD } from "../studio/soldBlocksPlan.js";
import { fnsOfEventOrder } from "./choiceStock.js";

const D10 = "2026-12-10", D11 = "2026-12-11", D12 = "2026-12-12";
const els = (...pairs) => ({ zoneElements: { z: pairs.map(([invId, qty]) => ({ invId, qty })) }, enabledEls: { z: true } });
// Yastika: Haldi Morning + Mehendi Night at surya hotel on 11 Dec, Wedding Morning at Iskon on 12 Dec
const yastika = [
  { fnIdx: 0, fnDate: D11, fnVenue: "surya hotel", fnShift: "Morning", ...els(["cane", 8], ["matka", 6]) },
  { fnIdx: 1, fnDate: D11, fnVenue: "surya hotel", fnShift: "Night", ...els(["lamp", 2], ["cushion", 18], ["terra", 8], ["matka", 2]) },
  { fnIdx: 2, fnDate: D12, fnVenue: "Iskon East of Kailash", fnShift: "Morning", ...els(["pyaz", 4]) },
];
const eo = (id, fns) => ({ id, status: "blocked", functionsDetail: fns.map(([date, venue, shift]) => ({ date, venue, shift })) });
const eventOrders = [
  eo("divyesh", [[D10, "Emerald Green", "Sundowner"]]),
  eo("shekar", [[D10, "Restro Lawn", "Morning"]]),
  eo("alankrita", [[D10, "Evara Farms", "Lunch"], [D11, "Others", "Lunch"], [D12, "Others", "Night"]]),
  eo("surinder", [[D10, "Taj Vivanta", "Sundowner"], [D11, "Taj Vivanta", "Night"]]),
  eo("mridul", [[D11, "Radisson UV", "Night"], [D12, "Radisson UV", "Morning"], [D12, "Radisson UV", "Night"]]),
  eo("manushi", [[D11, "Grand", "Dinner"]]),
  eo("yastika", [[D11, "surya hotel", "Morning"], [D11, "surya hotel", "Night"], [D12, "Iskon East of Kailash", "Morning"]]),
];
const hold = (eventId, qty, extra) => ({ eventId, qty, status: "confirmed", ...(extra || {}) });
// the real holds from the blocks table (Yastika's own are netted out as own)
const detail = {
  [D10]: { cane: [hold("divyesh", 3), hold("shekar", 2)], lamp: [hold("divyesh", 3)], cushion: [hold("divyesh", 30)], terra: [hold("alankrita", 4)] },
  [D11]: { cane: [hold("yastika", 8), hold("surinder", 2)], lamp: [hold("yastika", 2)], cushion: [hold("mridul", 3), hold("yastika", 18)], terra: [hold("yastika", 8)], matka: [hold("yastika", 8), hold("alankrita", 4)], pyaz: [hold("manushi", 4)] },
  [D12]: { matka: [hold("mridul", 4)], pyaz: [hold("yastika", 4)] },
};
const inventory = [
  { id: "cane", name: "Cane Console", qty: 10 }, { id: "lamp", name: "China x lamp", qty: 4 },
  { id: "cushion", name: "Cushion Cover Black Shimmer", qty: 30 }, { id: "terra", name: "Terracotta Floral Accessories", qty: 8 },
  { id: "matka", name: "Terracotta Matka", qty: 12 }, { id: "pyaz", name: "Pyaz metal prop", qty: 4 },
];
const inv = (id) => inventory.find((i) => i.id === id);
const free = (id, date, fnIdx) => getSharingAwareAvailable(inv(id), detail[date], eventOrders, {}, date, null, "", ["yastika"],
  adjacentBlocksArg((d) => detail[d], date, itemDaySlot(yastika, date, id, fnIdx)));
const freeWholeDay = (id, date) => getSharingAwareAvailable(inv(id), detail[date], eventOrders, {}, date, null, "", ["yastika"],
  adjacentBlocksArg((d) => detail[d], date, dealDaySlot(yastika, date)));

describe("window of only the functions that use the item", () => {
  it("Night-only item: Night to next-day Sundowner, not from the Morning", () => {
    expect(itemDaySlot(yastika, D11, "lamp", 1)).toEqual({ venue: "surya hotel", start: 3, end: 6 });
    expect(itemDaySlot(yastika, D11, "lamp")).toEqual({ venue: "surya hotel", start: 3, end: 6 });
  });
  it("Morning-only item: Morning, free again for the next day", () => {
    expect(itemDaySlot(yastika, D11, "cane", 0)).toEqual({ venue: "surya hotel", start: 0, end: 4 });
  });
  it("item in both functions: each row its own function; with no row, Morning to next-day Sundowner", () => {
    expect(itemDaySlot(yastika, D11, "matka", 0)).toEqual({ venue: "surya hotel", start: 0, end: 4 });
    expect(itemDaySlot(yastika, D11, "matka", 1)).toEqual({ venue: "surya hotel", start: 3, end: 6 });
    expect(itemDaySlot(yastika, D11, "matka")).toEqual({ venue: "surya hotel", start: 0, end: 6 });
  });
  it("a row whose function is on another date: the item's users that date", () => {
    expect(itemDaySlot(yastika, D11, "lamp", 2)).toEqual({ venue: "surya hotel", start: 3, end: 6 });
  });
  it("item no function is known to use (a kit part): the function checked, else the whole day", () => {
    expect(itemDaySlot(yastika, D11, "part", 1)).toEqual({ venue: "surya hotel", start: 3, end: 6 });
    expect(itemDaySlot(yastika, D11, "part")).toEqual({ venue: "surya hotel", start: 0, end: 6 });
  });
  it("dealDaySlot without a filter is the whole day, as before", () => {
    expect(dealDaySlot(yastika, D11)).toEqual({ venue: "surya hotel", start: 0, end: 6 });
  });
  it("fnUsesItem: enabled zone, qty, not FOC", () => {
    expect(fnUsesItem(yastika[1], "lamp")).toBe(true);
    expect(fnUsesItem(yastika[0], "lamp")).toBe(false);
    expect(fnUsesItem({ zoneElements: { z: [{ invId: "lamp", qty: 2 }] }, enabledEls: {} }, "lamp")).toBe(false);
    expect(fnUsesItem({ zoneElements: { z: [{ invId: "lamp", qty: 2, foc: true }] }, enabledEls: { z: true } }, "lamp")).toBe(false);
  });
  it("usage can come from a second list (Studio: windows render-fresh, usage from full function data)", () => {
    const windows = yastika.map(({ fnIdx, fnDate, fnVenue, fnShift }) => ({ fnIdx, fnDate, fnVenue, fnShift }));
    expect(itemDaySlot(windows, D11, "lamp", undefined, yastika)).toEqual({ venue: "surya hotel", start: 3, end: 6 });
  });
});

describe("Yastika 11 Dec: the four false alarms clear, Cane Console stays short", () => {
  it("China x lamp (4 owned, Night needs 2): Divyesh's 10 Dec Sundowner no longer competes", () => {
    expect(freeWholeDay("lamp", D11)).toBe(1);
    expect(free("lamp", D11, 1)).toBe(4);
  });
  it("Cushion Cover Black Shimmer (30, Night needs 18): only Mridul's same-night 3 count", () => {
    expect(freeWholeDay("cushion", D11)).toBe(0);
    expect(free("cushion", D11, 1)).toBe(27);
  });
  it("Terracotta Floral Accessories (8, Night needs 8): Alankrita's 10 Dec Lunch no longer competes", () => {
    expect(freeWholeDay("terra", D11)).toBe(4);
    expect(free("terra", D11, 1)).toBe(8);
  });
  it("Cane Console (10, Haldi Morning needs 8): Divyesh's Sundowner is a real clash - 7 free", () => {
    expect(free("cane", D11, 0)).toBe(7);
  });
  it("Terracotta Matka in both functions: Haldi's 6 and Mehendi's 2 each fit in their own window", () => {
    expect(free("matka", D11, 0)).toBe(8); // Morning: only Alankrita's 4 the same day
    expect(free("matka", D11, 1)).toBe(4); // Night (held till 12 Dec Sundowner): Alankrita 4 + Mridul's 12 Dec Morning 4
  });
  it("Terracotta Matka used only at Haldi Morning: Mridul's 12 Dec Morning no longer competes", () => {
    const morningOnly = [{ ...yastika[0] }, { ...yastika[1], ...els(["lamp", 2]) }, yastika[2]];
    const f = getSharingAwareAvailable(inv("matka"), detail[D11], eventOrders, {}, D11, null, "", ["yastika"],
      adjacentBlocksArg((d) => detail[d], D11, itemDaySlot(morningOnly, D11, "matka", 0)));
    expect(f).toBe(8); // 12 less Alankrita's 4 the same day
  });
  it("Pyaz metal prop on 12 Dec Morning: Manushi's 11 Dec Dinner is a real clash", () => {
    expect(free("pyaz", D12, 2)).toBe(0);
  });
});

describe("Sold gate (ledgerPreflightShortfalls) uses each item's own window", () => {
  // The ledger holds ONE entry per date and item, so an item in two functions of the day is checked over both
  // functions' window together - Terracotta Matka (Haldi 6 + Mehendi 2, one set at the hotel) reads 4 free there.
  // That is on the safe side (never an overbook); for a deal already holding the item it is floored at its own hold.
  it("Cane Console and Matka (both functions) short on 11 Dec; Pyaz metal prop on 12 Dec; the Night-only items are not", () => {
    // no own holds yet (a first confirm), so nothing is floored at what the deal already holds
    const d = JSON.parse(JSON.stringify(detail));
    Object.values(d).forEach((byItem) => Object.keys(byItem).forEach((k) => { byItem[k] = byItem[k].filter((b) => b.eventId !== "yastika"); }));
    const out = ledgerPreflightShortfalls({ fns: yastika, inventory, blocksDetailByDate: d, ownEventIds: ["yastika"], eventOrders, settings: {} });
    const short = out.map((o) => `${o.date} ${o.itemId} ${o.free}`).sort();
    expect(short).toEqual([`${D11} cane 7`, `${D11} matka 4`, `${D12} pyaz 0`]);
  });
  it("a deal already holding what it needs is not flagged (floored at its own hold, like apply_block_ops)", () => {
    const out = ledgerPreflightShortfalls({ fns: yastika, inventory, blocksDetailByDate: detail, ownEventIds: ["yastika"], eventOrders, settings: {} });
    expect(out).toEqual([]);
  });
});

describe("a stored hold carries its own window", () => {
  it("entrySlotRanks: valid ranks only", () => {
    expect(entrySlotRanks({ slot: [3, 6] })).toEqual([3, 6]);
    expect(entrySlotRanks({ slot: [0, 4] })).toEqual([0, 4]);
    expect(entrySlotRanks({ slot: [4, 6] })).toBe(null);
    expect(entrySlotRanks({ slot: [3, 3] })).toBe(null);
    expect(entrySlotRanks({ slot: ["3", "6"] })).toBe(null);
    expect(entrySlotRanks({ slot: [1.5, 5] })).toBe(null);
    expect(entrySlotRanks({})).toBe(null);
    expect(slotRanks({ start: 3, end: 6 })).toEqual([3, 6]);
    expect(slotRanks({ start: null, end: null })).toBe(null);
  });
  it("another deal's hold with a slot uses it; without one, its event's whole day", () => {
    const mixed = eo("mix", [[D10, "Venue Q", "Morning"], [D10, "Venue Q", "Dinner"]]);
    const withSlot = blockEntriesWithVenueShift([hold("mix", 5, { slot: [0, 4] })], [mixed], D10, []);
    const without = blockEntriesWithVenueShift([hold("mix", 5)], [mixed], D10, []);
    expect(withSlot[0].slot).toEqual({ venue: "venue q", start: 0, end: 4 });
    expect(without[0].slot).toEqual({ venue: "venue q", start: 0, end: 6 });
  });
  it("a Morning-only hold the day before no longer blocks a next-day Morning booking", () => {
    // other deal: Morning + Dinner on 10 Dec, but this item only at the Morning (slot [0,4])
    const mixed = eo("mix", [[D10, "Venue Q", "Morning"], [D10, "Venue Q", "Dinner"]]);
    const own = { venue: "venue a", start: 0, end: 4 };
    const it1 = { id: "x", qty: 5 };
    const det = (extra) => ({ [D10]: { x: [hold("mix", 5, extra)] }, [D11]: {} });
    const f = (extra) => getSharingAwareAvailable(it1, {}, [mixed], {}, D11, null, "", [], adjacentBlocksArg((d) => det(extra)[d], D11, own));
    expect(f()).toBe(0);               // whole day: held till the 11th's Sundowner
    expect(f({ slot: [0, 4] })).toBe(5); // its own Morning window: free by the 11th's Morning
  });
});

describe("Studio writes the window with each hold", () => {
  const reqByFn = { 0: { cane: 8, matka: 6 }, 1: { lamp: 2, matka: 2 }, 2: { pyaz: 4 } };
  it("slotReqFrom: per date and item, only the functions that need it", () => {
    expect(slotReqFrom(yastika, reqByFn)).toEqual({
      [D11]: { cane: [0, 4], matka: [0, 6], lamp: [3, 6] },
      [D12]: { pyaz: [0, 4] },
    });
  });
  it("no known shift: no window", () => {
    expect(slotReqFrom([{ fnIdx: 0, fnDate: D11, fnVenue: "V", fnShift: "" }], { 0: { a: 1 } })).toEqual({});
  });
  const base = { eventId: "yastika", focReq: {}, manualReq: {}, legacyScopeIds: new Set(), manualReady: false, freezeCard: false, now: 1 };
  it("a new hold gets its slot, sent as extra.slot", () => {
    const rowsById = new Map([["lamp", []]]);
    const cardReq = { [D11]: { lamp: 2 } };
    const plan = planStudioBlocks({ ...base, rowsById, cardReq, processedDates: new Set([D11]), liveDates: new Set([D11]), cardSlots: { [D11]: { lamp: [3, 6] } } });
    expect(plan.nextById.get("lamp")[0].slot).toEqual([3, 6]);
    const ops = planToOps({ eventId: "yastika", rowsById, plan });
    expect(ops[0].add[0].extra).toEqual({ slot: [3, 6] });
  });
  it("an unchanged hold with the same slot is left alone", () => {
    const cur = [{ date: D11, eventId: "yastika", qty: 2, status: "confirmed", source: SRC_STUDIO_CARD, slot: [3, 6], createdAt: 0 }];
    const rowsById = new Map([["lamp", cur]]);
    const plan = planStudioBlocks({ ...base, rowsById, cardReq: { [D11]: { lamp: 2 } }, processedDates: new Set([D11]), liveDates: new Set([D11]), cardSlots: { [D11]: { lamp: [3, 6] } } });
    expect(plan.changedIds).toEqual([]);
  });
  it("an old hold without a slot (or with a different one) is re-sent with the new slot, same qty", () => {
    const cur = [{ date: D11, eventId: "yastika", qty: 2, status: "confirmed", source: SRC_STUDIO_CARD, createdAt: 0 }];
    const rowsById = new Map([["lamp", cur]]);
    const plan = planStudioBlocks({ ...base, rowsById, cardReq: { [D11]: { lamp: 2 } }, processedDates: new Set([D11]), liveDates: new Set([D11]), cardSlots: { [D11]: { lamp: [3, 6] } } });
    expect(plan.changedIds).toEqual(["lamp"]);
    const ops = planToOps({ eventId: "yastika", rowsById, plan });
    expect(ops).toEqual([{ item_id: "lamp", event_id: "yastika", remove: [{ source: SRC_STUDIO_CARD, date: D11 }], add: [{ date: D11, qty: 2, status: "confirmed", source: SRC_STUDIO_CARD, allowOver: false, extra: { slot: [3, 6] } }] }]);
  });
  it("other deals' and IMS-written holds are never touched", () => {
    const cur = [hold("other", 3, { date: D11, source: SRC_STUDIO_CARD }), { date: D11, eventId: "yastika", qty: 1, status: "confirmed", source: "ims-manual" }];
    const rowsById = new Map([["lamp", cur]]);
    const plan = planStudioBlocks({ ...base, rowsById, cardReq: {}, processedDates: new Set([D11]), liveDates: new Set([D11]), cardSlots: {} });
    expect(plan.changedIds).toEqual([]);
  });
});

describe("IMS's Planning choice planner passes shifts", () => {
  it("fnsOfEventOrder carries each function's shift", () => {
    expect(fnsOfEventOrder(eventOrders.find((e) => e.id === "yastika")).map((f) => f.fnShift)).toEqual(["Morning", "Night", "Morning"]);
  });
});

describe("migration 078 mirrors the JS", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/078_item_hold_window.sql", import.meta.url), "utf8");
  it("slot rank: start 0..3, end 4..6", () => {
    expect(sql).toMatch(/create or replace function public\.block_entry_slot_rank\(e jsonb, i int\)/);
    expect(sql).toMatch(/\(e->'slot'->>0\) ~ '\^\[0-3\]\$' and \(e->'slot'->>1\) ~ '\^\[4-6\]\$'/);
  });
  it("own window from the adds' extra.slot, only when every add for the date has one", () => {
    expect(sql).toMatch(/public\.block_entry_slot_rank\(a->'extra', 0\)/);
    expect(sql).toMatch(/if v_add_n > 0 and v_hint_n = v_add_n then/);
  });
  it("neighbour and same-day holds use their own stored slot first", () => {
    expect(sql).toMatch(/coalesce\(public\.block_entry_slot_rank\(n\.e, 0\), sl\.start_rank\) \+ n\.off as s0/);
    expect(sql).toMatch(/coalesce\(public\.block_entry_slot_rank\(n\.e, 1\), sl\.end_rank\) \+ n\.off as e0/);
    expect(sql).toMatch(/'s', coalesce\(public\.block_entry_slot_rank\(e, 0\), sl\.start_rank\)/);
  });
  it("keeps 076's rules: own event excluded, same venue exempt, most held at one moment", () => {
    expect(sql).toMatch(/coalesce\(n\.e->>'eventId', ''\) <> v_event/);
    expect(sql).toMatch(/not \(v_own_slot_venue is not null and sl\.venue is not null and sl\.venue = v_own_slot_venue\)/);
    expect(sql).toMatch(/v_others := greatest\(v_others, v_at \+ v_nb_at\);/);
    expect(sql).toMatch(/greatest\(greatest\(v_owned - v_others, 0\) \+ v_free_zone, v_prior, 0\)/);
  });
});
