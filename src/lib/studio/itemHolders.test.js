import { describe, it, expect } from "vitest";
import { holdersOfItem, eventTimesOn } from "./itemHolders.js";

const DATE = "2026-12-11";
const eo = (id, clientName, fns, extra = {}) => ({ id, clientName, salesperson: "Himanshu", venue: "Taj Vivanta", functionsDetail: fns, ...extra });
const fn = (date, type, shift, venue = "Taj Vivanta") => ({ date, type, shift, venue });
const E = {
  SURINDER: eo("E1", "Surinder Ji", [fn(DATE, "Wedding", "Dinner")]),
  SUNDOWNER: eo("E2", "Anita", [fn("2026-12-10", "Cocktail", "Sundowner", "Leela")], { salesperson: "Ashi" }),
  OWN: eo("OWN", "Yastika", [fn(DATE, "Haldi", "Morning")]),
  SAMEVENUE: eo("E3", "Same Venue Deal", [fn("2026-12-10", "Cocktail", "Sundowner", "Taj Vivanta")]),
  DINNER: eo("E4", "Dinner Deal", [fn("2026-12-10", "Sangeet", "Dinner", "Leela")]),
  CANCELLED: eo("E5", "Gone", [fn("2026-12-10", "Cocktail", "Sundowner", "Leela")], { status: "cancelled" }),
};
const eventOrders = Object.values(E);
const MORNING = { venue: "taj vivanta", start: 0, end: 4 }; // Haldi Morning: held from Morning
const blocks = {
  [DATE]: { C: [{ eventId: "E1", qty: 2, status: "confirmed" }, { eventId: "OWN", qty: 8, status: "confirmed" }] },
  "2026-12-10": { C: [{ eventId: "E2", qty: 1, status: "confirmed" }, { eventId: "E3", qty: 4, status: "confirmed" }, { eventId: "E4", qty: 5, status: "confirmed" }, { eventId: "E5", qty: 3, status: "confirmed" }] },
};
const run = (over = {}) => holdersOfItem({ itemId: "C", date: DATE, detailFor: (d) => blocks[d], eventOrders, ownIds: ["OWN"], ownSlot: MORNING, ...over });

describe("holdersOfItem", () => {
  it("names the same-day holder with who sold it, the venue and when", () => {
    const [h] = run();
    expect(h).toMatchObject({ client: "Surinder Ji", salesperson: "Himanshu", venue: "Taj Vivanta", qty: 2, rel: "same", date: DATE, times: "Wedding · Dinner" });
  });
  it("never lists this deal's own hold", () => {
    expect(run().some((h) => h.client === "Yastika")).toBe(false);
  });
  it("lists the holds the day before that cannot move in time for a Morning booking, with their shift and date, most pieces first", () => {
    const before = run().filter((h) => h.rel === "before");
    expect(before.map((h) => h.client)).toEqual(["Dinner Deal", "Anita"]);
    expect(before[1]).toMatchObject({ date: "2026-12-10", qty: 1, times: "Cocktail · Sundowner", venue: "Leela", salesperson: "Ashi" });
  });
  it("leaves out holds that do not compete: the same venue (the item stays there) and a cancelled event", () => {
    const names = run().map((h) => h.client);
    expect(names).not.toContain("Same Venue Deal");
    expect(names).not.toContain("Gone");
    expect(names).toContain("Dinner Deal"); // a Dinner the day before still reaches into the next Morning
  });
  it("a booking whose shift is unknown gets no neighbouring-day rows", () => {
    expect(run({ ownSlot: { venue: null, start: null, end: null } }).every((h) => h.rel === "same")).toBe(true);
    expect(run({ ownSlot: null }).every((h) => h.rel === "same")).toBe(true);
  });
  it("a Night-only booking is not blocked by a Sundowner the day before", () => {
    const NIGHT = { venue: "taj vivanta", start: 3, end: 6 };
    expect(run({ ownSlot: NIGHT }).filter((h) => h.rel === "before").map((h) => h.client)).toEqual([]);
  });
  it("same day first, then the day before", () => {
    expect(run().map((h) => h.rel)).toEqual(["same", "before", "before"]);
  });
  it("an event that is unknown falls back to the ledger's names", () => {
    const detailFor = (d) => (d === DATE ? { C: [{ eventId: "ZZ", qty: 3 }] } : undefined);
    expect(holdersOfItem({ itemId: "C", date: DATE, detailFor, eventOrders: [], ownIds: [] })[0]).toMatchObject({ client: "Unknown event", qty: 3 });
    expect(holdersOfItem({ itemId: "C", date: DATE, detailFor, eventOrders: [], ownIds: [], clientOf: () => "From ledger" })[0].client).toBe("From ledger");
  });
  it("a neighbouring day that is not loaded is simply empty", () => {
    expect(run({ detailFor: (d) => (d === DATE ? blocks[DATE] : undefined) }).every((h) => h.rel === "same")).toBe(true);
  });
});

describe("eventTimesOn", () => {
  it("lists each function of the day with its shift, else the order's own shift", () => {
    expect(eventTimesOn(eo("x", "x", [fn(DATE, "Mehendi", "Night"), fn(DATE, "Haldi", "Morning")]), DATE)).toBe("Mehendi · Night, Haldi · Morning");
    expect(eventTimesOn({ id: "y", shift: "Dinner", functionsDetail: [] }, DATE)).toBe("Dinner");
  });
});
