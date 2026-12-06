// Adversarial checks of the next-day shift rule (agent review 2026-12-06).
import { describe, it, expect } from "vitest";
import { getSharingAwareAvailable, adjacentBlocksArg, othersWithAdjacent, blockEntriesWithVenueShift } from "./fixedVenueSharing.js";
import { dealDaySlot } from "./shiftWindows.js";
import { ledgerPreflightShortfalls } from "../studio/ledgerPreflight.js";

const SH = ["Morning", "Lunch", "Sundowner", "Dinner"];
// owner's grid: OK[day1][day2]
const OK = [
  [1, 1, 1, 1],
  [0, 1, 1, 1],
  [0, 0, 1, 1],
  [0, 0, 1, 1],
];
const D0 = "2027-01-09", D1 = "2027-01-10", D2 = "2027-01-11";
const eo = (id, date, venue, shift) => ({ id, status: "blocked", functionsDetail: [{ date, venue, shift }] });
const eoMulti = (id, fns) => ({ id, status: "blocked", functionsDetail: fns });
const item = { id: "it", qty: 10 };

function avail({ eventOrders, detailByDate, date, ownFns, settings = {} }) {
  const own = dealDaySlot(ownFns, date);
  const dealFns = ownFns.filter((f) => f.fnDate === date);
  const v = dealFns.length === 1 ? dealFns[0].fnVenue : null;
  const s = dealFns.length === 1 ? dealFns[0].fnShift : "";
  return getSharingAwareAvailable(item, detailByDate[date] || {}, eventOrders, settings, date, v, s, ["own"],
    adjacentBlocksArg((d) => detailByDate[d], date, own));
}

describe("grid, both directions (single holds)", () => {
  for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) {
    it(`other ${SH[a]} day1 -> own ${SH[b]} day2: ${OK[a][b] ? "ok" : "conflict"}`, () => {
      const eventOrders = [eo("x", D0, "Venue B", SH[a])];
      const detailByDate = { [D0]: { it: [{ eventId: "x", qty: 10 }] } };
      const got = avail({ eventOrders, detailByDate, date: D1, ownFns: [{ fnDate: D1, fnVenue: "Venue A", fnShift: SH[b] }] });
      expect(got).toBe(OK[a][b] ? 10 : 0);
    });
    it(`own ${SH[a]} day1 -> other ${SH[b]} day2: ${OK[a][b] ? "ok" : "conflict"}`, () => {
      const eventOrders = [eo("x", D2, "Venue B", SH[b])];
      const detailByDate = { [D2]: { it: [{ eventId: "x", qty: 10 }] } };
      const got = avail({ eventOrders, detailByDate, date: D1, ownFns: [{ fnDate: D1, fnVenue: "Venue A", fnShift: SH[a] }] });
      expect(got).toBe(OK[a][b] ? 10 : 0);
    });
  }
});

describe("CONFIRMED BUG: Fixed Venue free-zone credit ignores neighbour holds (overbook)", () => {
  const settings = { fixedVenues: [{ id: "fv", name: "Pushpanjali" }] };
  it("own Dinner at P reuses X's Lunch pieces, but Y needs them next-day Lunch at Q", () => {
    // owned 10. X: P Lunch day1 holds 10. Y: Q Lunch day2 holds 10 (Lunch->Lunch ok, X and Y share the 10).
    // Own Dinner day1 at P: its pieces stay out until day2 Sundowner, so Y cannot have them at day2 Lunch.
    const eventOrders = [eo("x", D1, "Pushpanjali", "Lunch"), eo("y", D2, "Venue Q", "Lunch")];
    const detailByDate = { [D1]: { it: [{ eventId: "x", qty: 10 }] }, [D2]: { it: [{ eventId: "y", qty: 10 }] } };
    const got = avail({ eventOrders, detailByDate, date: D1, settings, ownFns: [{ fnDate: D1, fnVenue: "Pushpanjali", fnShift: "Dinner" }] });
    expect(got).toBe(0); // implementation says 10
  });
  it("own Lunch at P reuses W's Dinner pieces, but N (prev-day Dinner at Q) still has them at day Lunch", () => {
    const eventOrders = [eo("w", D1, "Pushpanjali", "Dinner"), eo("n", D0, "Venue Q", "Dinner")];
    const detailByDate = { [D1]: { it: [{ eventId: "w", qty: 10 }] }, [D0]: { it: [{ eventId: "n", qty: 10 }] } };
    const got = avail({ eventOrders, detailByDate, date: D1, settings, ownFns: [{ fnDate: D1, fnVenue: "Pushpanjali", fnShift: "Lunch" }] });
    expect(got).toBe(0); // implementation says 10
  });
  it("same through the pre-Sold gate", () => {
    const eventOrders = [eo("x", D1, "Pushpanjali", "Lunch"), eo("y", D2, "Venue Q", "Lunch")];
    const blocksDetailByDate = { [D1]: { it: [{ eventId: "x", qty: 10 }] }, [D2]: { it: [{ eventId: "y", qty: 10 }] } };
    const fns = [{ fnIdx: 0, fnDate: D1, fnVenue: "Pushpanjali", fnShift: "Dinner", enabledEls: { z: true }, zoneElements: { z: [{ invId: "it", qty: 10 }] } }];
    const out = ledgerPreflightShortfalls({ fns, inventory: [item], blocksDetailByDate, ownEventIds: ["own"], eventOrders, settings });
    expect(out.length).toBe(1); // implementation: [] (passes the gate)
  });
});

describe("OVER-COUNT: event window spans every function that day, not the functions using the item", () => {
  // KNOWN LIMIT (2026-12-06): blocks carry no per-function detail, so an event holds the item over its whole day - errs toward "short", never an overbook
  it.fails("other deal uses the item only at its Morning Haldi; its Dinner Sangeet does not use it", () => {
    // spec: Morning day1 -> Morning day2 is ok. Implementation takes the whole day [Morning..Dinner] window.
    const eventOrders = [eoMulti("x", [{ date: D1, venue: "Venue B", shift: "Morning" }, { date: D1, venue: "Venue B", shift: "Dinner" }])];
    const detailByDate = { [D1]: { it: [{ eventId: "x", qty: 10 }] } };
    const got = avail({ eventOrders, detailByDate, date: D2, ownFns: [{ fnDate: D2, fnVenue: "Venue A", fnShift: "Morning" }] });
    expect(got).toBe(10); // implementation says 0 (blocks data has no per-function info, so this may be by design)
  });
});

describe("OVER-COUNT: same-day + next-day holds at one OTHER venue are summed though the item stays there", () => {
  // KNOWN LIMIT (2026-12-06): the same-venue skip is between this deal and a neighbour only - errs toward "short", never an overbook
  it.fails("X Dinner at B day1 and Y Morning at B day2 can be the same pieces", () => {
    const eventOrders = [eo("x", D1, "Venue B", "Dinner"), eo("y", D2, "Venue B", "Morning")];
    const detailByDate = { [D1]: { it: [{ eventId: "x", qty: 5 }] }, [D2]: { it: [{ eventId: "y", qty: 5 }] } };
    const got = avail({ eventOrders, detailByDate, date: D1, ownFns: [{ fnDate: D1, fnVenue: "Venue A", fnShift: "Dinner" }] });
    expect(got).toBe(5); // implementation says 0
  });
});

describe("regression: no neighbour holds => identical to the same-day answer", () => {
  it("random same-day mixes", () => {
    const settings = { fixedVenues: [{ id: "fv", name: "Pushpanjali" }] };
    const venues = ["Pushpanjali", "Venue B", ""];
    const shifts = ["Morning", "Lunch", "Sundowner", "Dinner", "", "Night", "Brunch"];
    let seed = 7; const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let k = 0; k < 400; k++) {
      const n = 1 + rnd(4);
      const eventOrders = []; const entries = [];
      for (let i = 0; i < n; i++) { eventOrders.push(eo("e" + i, D1, venues[rnd(3)], shifts[rnd(7)])); entries.push({ eventId: "e" + i, qty: 1 + rnd(6) }); }
      if (rnd(3) === 0) entries.push({ eventId: "ghost", qty: 2 });
      const ownV = venues[rnd(3)], ownS = shifts[rnd(7)];
      const detail = { it: entries };
      const without = getSharingAwareAvailable(item, detail, eventOrders, settings, D1, ownV, ownS, ["own"]);
      const withAdj = getSharingAwareAvailable(item, detail, eventOrders, settings, D1, ownV, ownS, ["own"],
        adjacentBlocksArg((d) => (d === D1 ? detail : undefined), D1, dealDaySlot([{ fnDate: D1, fnVenue: ownV, fnShift: ownS }], D1)));
      expect(withAdj).toBe(without);
    }
  });
});

describe("max-over-window never below the plain sums it should cover", () => {
  it("prev and next holds that cannot share are not both counted; ones that must be distinct are", () => {
    // own Lunch day1 [1,5). prev Dinner day0 at B [-1,2) overlaps t=1; next Morning day2 at C [4,8) overlaps t=4.
    // prev releases day1 Sundowner, next starts day2 Morning -> same pieces possible -> max, not sum.
    const sameDay = [];
    const prev = blockEntriesWithVenueShift([{ eventId: "p", qty: 4 }], [eo("p", D0, "Venue B", "Dinner")], D0, []);
    const next = blockEntriesWithVenueShift([{ eventId: "n", qty: 6 }], [eo("n", D2, "Venue C", "Morning")], D2, []);
    const own = dealDaySlot([{ fnDate: D1, fnVenue: "Venue A", fnShift: "Lunch" }], D1);
    expect(othersWithAdjacent({ sameDay, prev, next, own, settings: {}, itemId: "it", ownedQty: 10 })).toBe(6);
    // add a same-day Dinner at D: overlaps both t=3..: at t=4 Dinner + next = 3 + 6
    const sd = blockEntriesWithVenueShift([{ eventId: "s", qty: 3 }], [eo("s", D1, "Venue D", "Dinner")], D1, []);
    expect(othersWithAdjacent({ sameDay: sd, prev, next, own, settings: {}, itemId: "it", ownedQty: 10 })).toBe(9);
  });
});
