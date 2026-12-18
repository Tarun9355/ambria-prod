import { describe, it, expect } from "vitest";
import {
  GUEST_CHALLAN_SOURCE, challanSlot, blocksDetailOn, challanNeeds, challanFreeOf, challanStock,
  challanBlockOps, challanReleaseOps, challanHoldsOf, challanHoldsOnDate, challanHolderLabel, isGuestChallanEntry,
} from "./guestChallanBlocks.js";

const inv = [
  { id: "chair", name: "Gold Chair", qty: 10 },
  { id: "lamp", name: "China Lamp", qty: 4 },
  { id: "none", name: "Made to order", qty: 0 },
  { id: "kit", name: "Console Kit", qty: 5, subItems: [{ itemId: "lamp", qty: 2 }, { itemId: "chair", qty: 1 }] },
];
const eo = (id, date, venue, shift) => ({ id, status: "confirmed", clientName: id, venue, functionsDetail: [{ date, venue, shift }] });

const ctxFor = (blocks, extra = {}) => ({
  detailFor: (d) => blocksDetailOn(blocks, d),
  date: "2026-12-20", shift: "Lunch", venue: "Guest Farm", eventOrders: [], settings: null, excludeIds: [], ...extra,
});

describe("challanSlot", () => {
  it("maps a shift to the hold window the next-day rule reads", () => {
    expect(challanSlot("Morning")).toEqual([0, 4]);
    expect(challanSlot("Lunch")).toEqual([1, 5]);
    expect(challanSlot("Dinner")).toEqual([3, 6]);
    expect(challanSlot("")).toBe(null);
  });
});

describe("challanNeeds", () => {
  it("adds up rows by item; a kit holds itself and its parts; typed lines hold nothing", () => {
    const rows = [{ itemId: "chair", qty: "3" }, { itemId: "kit", qty: 2 }, { itemId: "", name: "Transport", qty: 1 }, { itemId: "lamp", qty: 0 }];
    expect(challanNeeds(rows, inv)).toEqual({ chair: 5, kit: 2, lamp: 4 });
  });
});

describe("challanFreeOf", () => {
  it("other bookings the same date take stock, whatever their shift (Lunch booked = Dinner can't have it)", () => {
    const blocks = { chair: [{ eventId: "eo_a", date: "2026-12-20", qty: 7, status: "confirmed" }] };
    const eos = [eo("eo_a", "2026-12-20", "Aura", "Lunch")];
    expect(challanFreeOf(inv[0], ctxFor(blocks, { shift: "Dinner", eventOrders: eos }))).toBe(3);
  });
  it("a Dinner hold the day before blocks a Morning challan (next-day rule), not a Sundowner one", () => {
    const blocks = { chair: [{ eventId: "eo_a", date: "2026-12-19", qty: 8, status: "confirmed" }] };
    const eos = [eo("eo_a", "2026-12-19", "Aura", "Dinner")];
    expect(challanFreeOf(inv[0], ctxFor(blocks, { shift: "Morning", eventOrders: eos }))).toBe(2);
    expect(challanFreeOf(inv[0], ctxFor(blocks, { shift: "Sundowner", eventOrders: eos }))).toBe(10);
  });
  it("another challan's hold counts too, by its own stored window", () => {
    const blocks = { chair: [{ eventId: "gc_x", date: "2026-12-21", qty: 6, status: "confirmed", source: GUEST_CHALLAN_SOURCE, slot: [0, 4] }] };
    // a Lunch challan on the 20th is free from the 21st's Lunch - the 21st Morning hold competes
    expect(challanFreeOf(inv[0], ctxFor(blocks, { shift: "Lunch" }))).toBe(4);
  });
  it("this challan's own hold is not counted against itself when editing it", () => {
    const blocks = { chair: [{ eventId: "gc_me", date: "2026-12-20", qty: 6, status: "confirmed", source: GUEST_CHALLAN_SOURCE, slot: [1, 5] }] };
    expect(challanFreeOf(inv[0], ctxFor(blocks))).toBe(4);
    expect(challanFreeOf(inv[0], ctxFor(blocks, { excludeIds: ["gc_me"] }))).toBe(10);
  });
  it("released holds and cancelled events don't count", () => {
    const blocks = { chair: [{ eventId: "eo_a", date: "2026-12-20", qty: 9, status: "released" }] };
    expect(challanFreeOf(inv[0], ctxFor(blocks))).toBe(10);
  });
});

describe("challanStock", () => {
  const freeOf = (map) => (it) => map[it.id] ?? 0;
  it("ok / short / sold out / out of stock", () => {
    const rows = [{ id: "a", itemId: "chair", qty: 3 }, { id: "b", itemId: "lamp", qty: 5 }, { id: "c", itemId: "none", qty: 1 }];
    const s = challanStock(rows, inv, freeOf({ chair: 10, lamp: 2, none: 0 }));
    expect(s.byRow.a).toEqual({ kind: "ok", left: 10, need: 3 });
    expect(s.byRow.b).toEqual({ kind: "short", left: 2, need: 5 });
    expect(s.byRow.c.kind).toBe("oos");
    expect(s.short.map((x) => x.itemId)).toEqual(["lamp", "none"]);
    expect(challanStock([{ id: "d", itemId: "lamp", qty: 1 }], inv, freeOf({ lamp: 0 })).byRow.d.kind).toBe("soldout");
  });
  it("two rows of one item share its free stock; a kit is as free as its tightest part", () => {
    const rows = [{ id: "a", itemId: "lamp", qty: 2 }, { id: "k", itemId: "kit", qty: 1 }];
    const s = challanStock(rows, inv, freeOf({ chair: 10, lamp: 3, kit: 5 }));
    expect(s.byRow.a.left).toBe(1); // the kit's 2 lamps leave 1
    expect(s.byRow.k.left).toBe(0); // 3 lamps - the row's 2 = 1 lamp, a kit needs 2
    expect(s.byRow.k.kind).toBe("soldout");
    expect(s.short).toEqual([{ itemId: "lamp", name: "China Lamp", need: 4, free: 3 }]);
  });
  it("rows without an inventory item get no stock line", () => {
    expect(challanStock([{ id: "t", itemId: "", qty: 2 }], inv, freeOf({})).byRow).toEqual({});
  });
});

describe("challanBlockOps / release", () => {
  const blocks = {
    chair: [{ eventId: "gc_1", date: "2026-12-19", qty: 2, source: GUEST_CHALLAN_SOURCE }, { eventId: "eo_a", date: "2026-12-20", qty: 1 }],
    lamp: [{ eventId: "gc_1", date: "2026-12-19", qty: 1, source: GUEST_CHALLAN_SOURCE }],
  };
  it("replaces the challan's holds and frees items it no longer has", () => {
    const ops = challanBlockOps({ id: "gc_1", date: "2026-12-20", shift: "Dinner", needs: { chair: 3 }, guest: " Rohan ", venue: "Farm", blocks });
    expect(ops).toEqual([
      { item_id: "chair", event_id: "gc_1", remove: [{ source: "*", date: null }], add: [{ date: "2026-12-20", qty: 3, status: "confirmed", source: GUEST_CHALLAN_SOURCE, extra: { slot: [3, 6], challanGuest: "Rohan", challanVenue: "Farm", challanShift: "Dinner" } }] },
      { item_id: "lamp", event_id: "gc_1", remove: [{ source: "*", date: null }], add: [] },
    ]);
  });
  it("release removes every item the challan holds, nobody else's", () => {
    expect(challanReleaseOps(blocks, "gc_1").map((o) => o.item_id)).toEqual(["chair", "lamp"]);
    expect(challanReleaseOps(blocks, "gc_none")).toEqual([]);
  });
  it("lists a challan's live holds", () => {
    expect(challanHoldsOf(blocks, "gc_1")).toEqual([{ itemId: "chair", date: "2026-12-19", qty: 2 }, { itemId: "lamp", date: "2026-12-19", qty: 1 }]);
  });
});

describe("showing who holds it", () => {
  const entries = [
    { eventId: "gc_1", date: "2026-12-20", qty: 2, source: GUEST_CHALLAN_SOURCE, challanGuest: "Rohan", challanVenue: "Farm", challanShift: "Lunch" },
    { eventId: "gc_1", date: "2026-12-20", qty: 1, source: GUEST_CHALLAN_SOURCE, challanGuest: "Rohan", challanVenue: "Farm", challanShift: "Lunch" },
    { eventId: "gc_2", date: "2026-12-21", qty: 4, source: GUEST_CHALLAN_SOURCE, challanGuest: "Asha", status: "released" },
    { eventId: "eo_a", date: "2026-12-20", qty: 5 },
  ];
  it("groups a challan's holds on a date; deals and released holds are not listed", () => {
    expect(challanHoldsOnDate(entries, "2026-12-20")).toEqual([{ id: "gc_1", guest: "Rohan", venue: "Farm", shift: "Lunch", date: "2026-12-20", qty: 3 }]);
    expect(challanHoldsOnDate(entries, "")).toHaveLength(1);
  });
  it("labels", () => {
    expect(isGuestChallanEntry(entries[0])).toBe(true);
    expect(isGuestChallanEntry(entries[3])).toBe(false);
    expect(challanHolderLabel(entries[0])).toBe("🧾 Guest challan · Rohan");
  });
});

// Studio's "booked by" banner and Build's 0-free hover name the guest; Studio keeps the hold's window; IMS Inventory counts it.
import { holdersOfItem } from "../studio/itemHolders.js";
import { readFileSync } from "node:fs";

describe("Studio and IMS see a challan's hold", () => {
  it("the availability banner names the guest, venue and shift", () => {
    const gc = { eventId: "gc_1", date: "2026-12-20", qty: 3, source: GUEST_CHALLAN_SOURCE, challanGuest: "Rohan", challanVenue: "Farm", challanShift: "Lunch", slot: [1, 5] };
    const rows = holdersOfItem({ itemId: "chair", date: "2026-12-20", detailFor: (d) => (d === "2026-12-20" ? { chair: [gc] } : {}), eventOrders: [], ownIds: [] });
    expect(rows).toEqual([{ client: "🧾 Guest challan · Rohan", cancelled: false, salesperson: "", venue: "Farm", qty: 3, date: "2026-12-20", rel: "same", times: "Lunch" }]);
  });
  it("a Morning challan the next day is named against a Dinner booking (next-day rule)", () => {
    const gc = { eventId: "gc_2", date: "2026-12-21", qty: 2, source: GUEST_CHALLAN_SOURCE, challanGuest: "Asha", slot: [0, 4] };
    const rows = holdersOfItem({ itemId: "chair", date: "2026-12-20", detailFor: (d) => (d === "2026-12-21" ? { chair: [gc] } : {}), eventOrders: [], ownIds: [], ownSlot: { venue: "aura", start: 3, end: 6 } });
    expect(rows.map((r) => [r.client, r.rel])).toEqual([["🧾 Guest challan · Asha", "after"]]);
  });
  it("source guards: Studio passes slot + guest through, IMS Inventory and the form are wired", () => {
    const studio = readFileSync("src/pages/studio/StudioApp.jsx", "utf8");
    expect(studio).toContain("isGuestChallanEntry(b)\n        ? { eventId: b.eventId, qty: Number(b.qty) || 0, source: b.source, ...(Array.isArray(b.slot) ? { slot: b.slot } : {})".replace(/\n/g, studio.includes("\r\n") ? "\r\n" : "\n"));
    expect(studio).toContain("if (isGuestChallanEntry(b)) return `${challanHolderLabel(b)} ${b.qty}`;");
    const inv = readFileSync("src/pages/ims/InventoryTab.jsx", "utf8");
    expect(inv.match(/challanHoldsOnDate\(/g)?.length).toBeGreaterThanOrEqual(2);
    const dept = readFileSync("src/pages/ims/DepartmentOpsTab.jsx", "utf8");
    expect(dept).toContain("blocks={blocks} applyBlocksRpc={applyBlocksRpc} canBlock={canEditPlanning} />");
    const form = readFileSync("src/pages/ims/GuestChallanForm.jsx", "utf8");
    expect(form).toContain(`applyBlocksRpc(ops, { onShort: "reject" })`);
    // blocks first, PDF after: a short challan makes no PDF
    expect(form.indexOf(`applyBlocksRpc(ops, { onShort: "reject" })`)).toBeLessThan(form.indexOf("await downloadGuestChallanPdf({ ...form"));
    const sql = readFileSync("supabase/migrations/085_guest_challan_blocks.sql", "utf8");
    expect(sql).toContain("if v_data is null then return query select null::text, null::int, null::int; return; end if;");
  });
});
