import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { shiftRank, releaseRank, eventDaySlot, dealDaySlot, shiftDate, withAdjacentDates, slotOfPairs } from "./shiftWindows.js";
import { getSharingAwareAvailable, adjacentBlocksArg, othersWithAdjacent, blockEntriesWithVenueShift } from "./fixedVenueSharing.js";
import { ledgerPreflightShortfalls } from "../studio/ledgerPreflight.js";

// Owner ask 2026-12-06: the next-day shift rule. Day 1 (rows) -> Day 2 (columns), true = the other deal's
// pieces are free in time.
const SHIFTS = ["Morning", "Lunch", "Sundowner", "Dinner"];
const GRID = {
  Morning: { Morning: true, Lunch: true, Sundowner: true, Dinner: true },
  Lunch: { Morning: false, Lunch: true, Sundowner: true, Dinner: true },
  Sundowner: { Morning: false, Lunch: false, Sundowner: true, Dinner: true },
  Dinner: { Morning: false, Lunch: false, Sundowner: true, Dinner: true },
};

const D = "2026-12-10";
const item = { id: "SOFA", qty: 10, name: "Sofa" };
// another deal (event order "x") holding all 10 pieces on `date` at `venue`/`shift`; this deal's functions `mine`
function freeFor({ mine, others, settings = {} }) {
  const eos = others.map((o, i) => ({ id: "x" + i, venue: o.venue, shift: o.shift, functionsDetail: [{ date: o.date, venue: o.venue, shift: o.shift }] }));
  const byDate = {};
  others.forEach((o, i) => { ((byDate[o.date] = byDate[o.date] || {})[item.id] = byDate[o.date]?.[item.id] || []).push({ eventId: "x" + i, qty: o.qty ?? 10 }); });
  const date = mine[0].fnDate;
  return getSharingAwareAvailable(item, byDate[date] || {}, eos, settings, date, null, "", ["own"], adjacentBlocksArg((d) => byDate[d], date, dealDaySlot(mine, date)));
}
const me = (shift, venue = "Venue B", date = D) => [{ fnDate: date, fnVenue: venue, fnShift: shift }];

describe("shift ranks", () => {
  it("Morning < Lunch < Sundowner < Dinner; Night = Dinner, Evening = Sundowner, Brunch = Lunch; blank unknown", () => {
    expect(SHIFTS.map(shiftRank)).toEqual([0, 1, 2, 3]);
    expect([shiftRank("Night"), shiftRank("late night"), shiftRank("Evening"), shiftRank("Brunch"), shiftRank(" lunch ")]).toEqual([3, 3, 2, 1, 1]);
    expect(shiftRank("🌆 Sundowner")).toBe(2);
    expect([shiftRank(""), shiftRank(null), shiftRank("Afternoon")]).toEqual([null, null, null]);
    expect([0, 1, 2, 3].map(releaseRank)).toEqual([0, 1, 2, 2]);
  });
  it("dates either side", () => {
    expect(shiftDate("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftDate("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftDate("", 1)).toBe("");
    expect(withAdjacentDates(["2026-12-10"]).sort()).toEqual(["2026-12-09", "2026-12-10", "2026-12-11"]);
  });
});

describe("the owner's grid, cell by cell, both directions (other deal at another venue holds all 10)", () => {
  SHIFTS.forEach((d1) => SHIFTS.forEach((d2) => {
    const ok = GRID[d1][d2];
    it(`${d1} Day 1 -> ${d2} Day 2: ${ok ? "free" : "blocked"} (other deal on Day 1)`, () => {
      expect(freeFor({ mine: me(d2), others: [{ date: shiftDate(D, -1), venue: "Venue A", shift: d1 }] })).toBe(ok ? 10 : 0);
    });
    it(`${d1} Day 1 -> ${d2} Day 2: ${ok ? "free" : "blocked"} (other deal on Day 2)`, () => {
      expect(freeFor({ mine: me(d1), others: [{ date: shiftDate(D, 1), venue: "Venue A", shift: d2 }] })).toBe(ok ? 10 : 0);
    });
  }));
});

describe("the rest of the rule", () => {
  it("two days apart never competes", () => {
    expect(freeFor({ mine: me("Morning"), others: [{ date: shiftDate(D, -2), venue: "Venue A", shift: "Dinner" }] })).toBe(10);
    expect(freeFor({ mine: me("Dinner"), others: [{ date: shiftDate(D, 2), venue: "Venue A", shift: "Morning" }] })).toBe(10);
  });
  it("same day is unchanged: every shift competes", () => {
    SHIFTS.forEach((s) => expect(freeFor({ mine: me("Morning"), others: [{ date: D, venue: "Venue A", shift: s }] })).toBe(0));
  });
  it("same venue: no next-day rule (the item stays there) - names compared like normVenue", () => {
    expect(freeFor({ mine: me("Morning", "Ambria Pushpanjali"), others: [{ date: shiftDate(D, -1), venue: "pushpanjali.", shift: "Dinner" }] })).toBe(10);
  });
  it("unknown shift on either side: no next-day rule", () => {
    expect(freeFor({ mine: me(""), others: [{ date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner" }] })).toBe(10);
    expect(freeFor({ mine: me("Morning"), others: [{ date: shiftDate(D, -1), venue: "Venue A", shift: "" }] })).toBe(10);
  });
  it("partial holds: only the competing pieces are taken", () => {
    expect(freeFor({ mine: me("Lunch"), others: [{ date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner", qty: 6 }] })).toBe(4);
  });
  it("no over-counting: a hold the day before and one the day after can be the same pieces", () => {
    expect(freeFor({ mine: me("Lunch"), others: [
      { date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner", qty: 6 },
      { date: shiftDate(D, 1), venue: "Venue C", shift: "Morning", qty: 6 },
    ] })).toBe(4); // not 10 - 12
  });
  it("no over-counting: Dinner the day before + Sundowner the same day share pieces (Dinner -> Sundowner is fine)", () => {
    // my Morning..Dinner day: 6 held D-1 Dinner (busy till my Sundowner), 6 held D Sundowner at another venue
    expect(freeFor({ mine: [{ fnDate: D, fnVenue: "Venue B", fnShift: "Morning" }, { fnDate: D, fnVenue: "Venue B", fnShift: "Dinner" }], others: [
      { date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner", qty: 6 },
      { date: D, venue: "Venue C", shift: "Sundowner", qty: 6 },
    ] })).toBe(4);
  });
  it("several functions on one day hold from the earliest start to the latest end", () => {
    expect(dealDaySlot([{ fnDate: D, fnShift: "Lunch", fnVenue: "A" }, { fnDate: D, fnShift: "Night", fnVenue: "A" }], D)).toEqual({ venue: "a", start: 1, end: 6 });
    expect(slotOfPairs([{ venue: "A", shift: "Lunch" }, { venue: "B", shift: "Lunch" }]).venue).toBe(null);
    // Lunch + Night on Day 1 elsewhere -> my Sundowner Day 2 is fine, my Lunch Day 2 is not
    const eos = [{ id: "x", functionsDetail: [{ date: shiftDate(D, -1), venue: "A", shift: "Lunch" }, { date: shiftDate(D, -1), venue: "A", shift: "Night" }] }];
    expect(eventDaySlot(eos[0], shiftDate(D, -1))).toEqual({ venue: "a", start: 1, end: 6 });
  });
  it("an event with no function that date falls back to its own venue/shift", () => {
    expect(eventDaySlot({ venue: "Hall", shift: "Dinner", functionsDetail: [] }, D)).toEqual({ venue: "hall", start: 3, end: 6 });
  });
  it("without the adjacent argument the answer is exactly the same-day one", () => {
    const eos = [{ id: "x", functionsDetail: [{ date: D, venue: "A", shift: "Lunch" }] }];
    const det = { SOFA: [{ eventId: "x", qty: 3 }] };
    expect(getSharingAwareAvailable(item, det, eos, {}, D, null, "", [])).toBe(7);
    expect(getSharingAwareAvailable(item, det, eos, {}, D, null, "", [], adjacentBlocksArg(() => ({}), D, dealDaySlot(me("Lunch"), D)))).toBe(7);
  });
  it("Fixed Venue day/night same-day sharing still counts at each moment", () => {
    const settings = { fixedVenues: [{ id: "fv1", name: "Pushpanjali", items: [] }], venueParents: {} };
    const eos = [
      { id: "a", functionsDetail: [{ date: D, venue: "Pushpanjali", shift: "Lunch" }] },
      { id: "b", functionsDetail: [{ date: D, venue: "Pushpanjali", shift: "Dinner" }] },
      { id: "c", functionsDetail: [{ date: shiftDate(D, -1), venue: "Elsewhere", shift: "Dinner" }] },
    ];
    const sameDay = blockEntriesWithVenueShift([{ eventId: "a", qty: 4 }, { eventId: "b", qty: 4 }], eos, D, []);
    const prev = blockEntriesWithVenueShift([{ eventId: "c", qty: 2 }], eos, shiftDate(D, -1), []);
    // Lunch+Dinner at the same Fixed Venue share 4 pieces; at my Lunch moment that is 4 (a) + 2 (c's D-1 Dinner) = 6
    expect(othersWithAdjacent({ sameDay, prev, next: [], own: { venue: "x", start: 1, end: 6 }, settings, itemId: "SOFA", ownedQty: 10 })).toBe(6);
    expect(othersWithAdjacent({ sameDay, prev: [], next: [], own: { venue: "x", start: 1, end: 6 }, settings, itemId: "SOFA", ownedQty: 10 })).toBe(4);
  });
});

describe("the Sold gate (ledgerPreflightShortfalls) applies it", () => {
  const fns = [{ fnIdx: 0, fnDate: D, fnVenue: "Venue B", fnShift: "Morning", enabledEls: { stage: true }, zoneElements: { stage: [{ invId: "SOFA", qty: 4 }] } }];
  const eos = [{ id: "x", functionsDetail: [{ date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner" }] }];
  const blocksDetailByDate = { [D]: {}, [shiftDate(D, -1)]: { SOFA: [{ eventId: "x", qty: 8 }] } };
  it("a Morning booking the day after another venue's Dinner hold is short", () => {
    expect(ledgerPreflightShortfalls({ fns, inventory: [item], blocksDetailByDate, ownEventIds: ["own"], eventOrders: eos, settings: {} })).toEqual([
      { date: D, itemId: "SOFA", name: "Sofa", need: 4, free: 2, short: 2 },
    ]);
  });
  it("at the same venue, or at Sundowner, it is not", () => {
    expect(ledgerPreflightShortfalls({ fns: [{ ...fns[0], fnVenue: "Venue A" }], inventory: [item], blocksDetailByDate, ownEventIds: ["own"], eventOrders: eos, settings: {} })).toEqual([]);
    expect(ledgerPreflightShortfalls({ fns: [{ ...fns[0], fnShift: "Sundowner" }], inventory: [item], blocksDetailByDate, ownEventIds: ["own"], eventOrders: eos, settings: {} })).toEqual([]);
  });
});

describe("a booked deal: no next-day rule (owner ask 2026-12-07, 'booked deals mai mat lagao')", () => {
  const fns = [{ fnIdx: 0, fnDate: D, fnVenue: "Venue B", fnShift: "Morning", enabledEls: { stage: true }, zoneElements: { stage: [{ invId: "SOFA", qty: 4 }] } }];
  const eos = [{ id: "x", functionsDetail: [{ date: shiftDate(D, -1), venue: "Venue A", shift: "Dinner" }] }];
  const blocksDetailByDate = { [D]: {}, [shiftDate(D, -1)]: { SOFA: [{ eventId: "x", qty: 8 }] } };
  it("the Sold-gate count with skipAdjacent is the same-day count only", () => {
    expect(ledgerPreflightShortfalls({ fns, inventory: [item], blocksDetailByDate, ownEventIds: ["own"], eventOrders: eos, settings: {}, skipAdjacent: true })).toEqual([]);
  });
  it("Studio's Build / Deal Check pass no day before / after for a booked deal", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    const bare = (src, guard) => src.split("adjacentBlocksArg((d) =>").slice(1).filter((_, i, arr) => !src.split("adjacentBlocksArg((d) =>")[i].trimEnd().endsWith(guard)).length;
    expect(app.split("adjacentBlocksArg((d) =>").length - 1).toBe(4);
    expect(bare(app, "!dealBookedRef.current &&")).toBe(0);
    expect(bare(dc, "&&")).toBe(0);
    expect(app).toContain("skipAdjacent: dealBookedRef.current");
    expect(getSharingAwareAvailable(item, {}, eos, {}, D, "Venue B", "Morning", ["own"], false)).toBe(getSharingAwareAvailable(item, {}, eos, {}, D, "Venue B", "Morning", ["own"]));
  });
});

describe("the database migration mirrors the same tables", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/076_adjacent_day_shift_rule.sql", import.meta.url), "utf8");
  it("shift_rank / shift_release match shiftRank / releaseRank", () => {
    const body = sql.slice(sql.indexOf("create or replace function public.shift_rank"), sql.indexOf("create or replace function public.shift_release"));
    const pairs = [...body.matchAll(/when '([a-z ]+)' then (\d)/g)].map((m) => [m[1], Number(m[2])]);
    expect(pairs.length).toBe(9);
    pairs.forEach(([name, r]) => expect(shiftRank(name)).toBe(r));
    expect(sql).toMatch(/least\(p_rank, 2\)/);
  });
  it("apply_block_ops reads neighbours the day before / after, skips own event, unknown shift and same venue, takes the max over the window", () => {
    expect(sql).toMatch(/to_char\(v_date::date - 1, 'YYYY-MM-DD'\)/);
    expect(sql).toMatch(/coalesce\(n\.e->>'eventId', ''\) <> v_event/);
    expect(sql).toMatch(/sl\.start_rank is not null/);
    expect(sql).toMatch(/not \(v_own_slot_venue is not null and sl\.venue is not null and sl\.venue = v_own_slot_venue\)/);
    expect(sql).toMatch(/v_others := greatest\(v_others, v_at \+ v_nb_at\);/);
    expect(sql).toMatch(/create or replace function public\.apply_block_ops\(p_ops jsonb, p_on_short text default 'reject'\)/);
  });
});
