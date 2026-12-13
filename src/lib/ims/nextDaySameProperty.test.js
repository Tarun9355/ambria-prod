// Next-day shift rule: halls of one property count as the same venue (owner ask 2026-12-13).
// Pankaj Mittal held 8 Wooden Texture Consoles at Aura, Night, 12 Dec; a Morning booking at Poolside on 13 Dec read 0 free -
// Aura and Poolside are both Exotica halls, and the pieces move between them in time.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { itemDaySlot, venueGroupOf, slotGroup, slotOfPairs } from "./shiftWindows.js";
import { competingNeighbours, getSharingAwareAvailable } from "./fixedVenueSharing.js";
import { holdersOfItem } from "../studio/itemHolders.js";

const parents = { Aura: "Exotica", Poolside: "Exotica", Valencia: "Exotica", "Emerald Green": "Manaktala", Pushpanjali: "Pushpanjali" };
const settings = { fixedVenues: [], venueParents: parents };
const pankaj = { id: "eo_p", clientName: "Pankaj Mittal", status: "blocked", venue: "Aura", shift: "Night", functionsDetail: [{ type: "Wedding", date: "2026-12-12", venue: "Aura", shift: "Night" }] };
const detail = { "2026-12-12": { CON: [{ qty: 8, date: "2026-12-12", slot: [3, 6], status: "confirmed", eventId: "eo_p" }] } };
const ownAt = (venue, shift) => itemDaySlot([{ fnDate: "2026-12-13", fnVenue: venue, fnShift: shift }], "2026-12-13", "CON", 0);
const free = (venue, shift, s) => getSharingAwareAvailable({ id: "CON", qty: 12 }, {}, [pankaj], s, "2026-12-13", venue, shift, [],
  { prevDate: "2026-12-12", nextDate: "2026-12-14", prevDetail: detail["2026-12-12"], nextDetail: {}, ownSlot: ownAt(venue, shift) });

describe("a venue's property", () => {
  it("a hall resolves to its property; a property or unknown name is itself", () => {
    expect(venueGroupOf("Aura", settings)).toBe("exotica");
    expect(venueGroupOf("poolside ", settings)).toBe("exotica");
    expect(venueGroupOf("Exotica", settings)).toBe("exotica");
    expect(venueGroupOf("Country Inn", settings)).toBe("country inn");
    expect(venueGroupOf("", settings)).toBe(null);
  });
  it("venueParents stored as a JSON string works; a broken string just means no parent", () => {
    expect(venueGroupOf("Aura", { venueParents: JSON.stringify(parents) })).toBe("exotica");
    expect(venueGroupOf("Aura", { venueParents: "{oops" })).toBe("aura");
  });
  it("a day across two halls of one property is at that property; across two properties, at none", () => {
    expect(slotGroup(slotOfPairs([{ venue: "Poolside", shift: "Morning" }, { venue: "Valencia", shift: "Night" }]), settings)).toBe("exotica");
    expect(slotGroup(slotOfPairs([{ venue: "Poolside", shift: "Morning" }, { venue: "Emerald Green", shift: "Night" }]), settings)).toBe(null);
  });
});

describe("Pankaj Mittal (Aura, Night, 12 Dec) against a 13 Dec booking", () => {
  it("Poolside Morning: same property, all 12 free (was 4)", () => {
    expect(free("Poolside", "Morning", settings)).toBe(12);
    expect(free("Poolside", "Morning", { fixedVenues: [] })).toBe(4); // without the property map: as before
  });
  it("a different property's Morning still loses the 8 (Night day 1 -> Morning day 2 cannot move)", () => {
    expect(free("Pushpanjali", "Morning", settings)).toBe(4);
    expect(free("Emerald Green", "Lunch", settings)).toBe(4);
  });
  it("the same hall, and a Sundowner / Dinner anywhere, as before", () => {
    expect(free("Aura", "Morning", settings)).toBe(12);
    expect(free("Pushpanjali", "Dinner", settings)).toBe(12);
  });
  it("the picker's banner lists Pankaj only for another property", () => {
    const list = (venue) => holdersOfItem({ itemId: "CON", date: "2026-12-13", detailFor: (d) => detail[d], eventOrders: [pankaj], ownIds: [], ownSlot: ownAt(venue, "Morning"), settings });
    expect(list("Poolside")).toEqual([]);
    expect(list("Pushpanjali").map((h) => [h.client, h.qty, h.rel, h.venue])).toEqual([["Pankaj Mittal", 8, "before", "Aura"]]);
  });
  it("competingNeighbours: a hold with a stored window keeps its event's venue", () => {
    const prev = [{ qty: 8, slot: { venue: "aura", start: 3, end: 6 } }];
    expect(competingNeighbours({ prev, next: [], own: ownAt("Valencia", "Lunch"), settings })).toEqual([]);
    expect(competingNeighbours({ prev, next: [], own: ownAt("Valencia", "Lunch") })).toHaveLength(1);
  });
});

describe("the SQL mirror (migration 081)", () => {
  const sql = readFileSync(new URL("../../../supabase/migrations/081_next_day_rule_same_property.sql", import.meta.url), "utf8");
  it("event_day_slot resolves every venue to its property via settings.venueParents", () => {
    expect(sql).toMatch(/create or replace function public\.venue_group_name/);
    expect(sql).toMatch(/key = 'venueParents'/);
    const at = sql.indexOf("create or replace function public.event_day_slot");
    const slot = sql.slice(at, sql.indexOf("$$;", at));
    expect((slot.match(/public\.venue_group_name\(/g) || []).length).toBe(2);
    expect(slot).not.toMatch(/public\.norm_venue_name\(coalesce/);
  });
});
