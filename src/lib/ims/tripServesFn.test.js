import { describe, it, expect } from "vitest";
import { tripDayOf, tripAnchorFn, tripServesFn, trucksForFn } from "./eventTrucks.js";
import { loadingStops, truckInStop } from "./loadingStops.js";

// Owner ask 2026-12-10 (Alankrita): Mehendi + Haldi at Evara Farms on the 10th / 11th, Wedding at Deewan Palace on the 12th. LALU's
// trip had no "Goes to" and showed as arriving at Deewan Palace too.
const fns = [
  { type: "Mehendi", date: "2026-12-10", venue: "Evara Farms" },
  { type: "Haldi", date: "2026-12-11", venue: "Evara Farms" },
  { type: "Wedding", date: "2026-12-12", venue: "deewan palace" },
];
const at = (iso) => Date.parse(iso + "+05:30");
const idAt = (iso) => "trip_" + at(iso).toString(36) + "abc";

describe("tripDayOf", () => {
  it("dispatch day in IST, else the day the trip was started", () => {
    expect(tripDayOf({ dispatchedAt: at("2026-12-10T23:30:00") })).toBe("2026-12-10");
    expect(tripDayOf({ id: idAt("2026-12-11T09:00:00") })).toBe("2026-12-11");
    expect(tripDayOf({ id: "t4_trip1" })).toBe("");
  });
});

describe("a trip with no Goes to", () => {
  const lalu = { id: idAt("2026-12-09T18:00:00"), loads: { Floral: { "inv:X": 40 } } };
  it("belongs to the first function on or after its day", () => {
    expect(tripAnchorFn(lalu, fns)).toBe(0);
    expect(tripAnchorFn({ dispatchedAt: at("2026-12-12T06:00:00") }, fns)).toBe(2);
    expect(tripAnchorFn({ dispatchedAt: at("2026-12-20T06:00:00") }, fns)).toBe(2); // after every function: the last one
  });
  it("counts at that function's venue only - Evara Farms, never Deewan Palace", () => {
    expect(tripServesFn(lalu, 0, fns)).toBe(true);
    expect(tripServesFn(lalu, 1, fns)).toBe(true);
    expect(tripServesFn(lalu, 2, fns)).toBe(false);
  });
  it("All functions picked: every function", () => {
    expect(tripServesFn({ ...lalu, fnAll: true }, 2, fns)).toBe(true);
  });
  it("its own Goes to always decides", () => {
    expect(tripServesFn({ ...lalu, fnIdx: 2 }, 2, fns)).toBe(true);
    expect(tripServesFn({ ...lalu, fnIdx: 2 }, 0, fns)).toBe(false);
  });
  it("day unknown or no dated function: every function, as before", () => {
    expect(tripServesFn({ id: "t4_trip1" }, 2, fns)).toBe(true);
    expect(tripServesFn(lalu, 1, [{ venue: "A" }, { venue: "B" }])).toBe(true);
    expect(tripServesFn(lalu, 2)).toBe(true); // no functions passed: old rule
  });
  it("Site Receiving on the Wedding no longer lists LALU's truck", () => {
    const trucks = [{ id: "t1", trips: [lalu] }, { id: "t2", trips: [{ id: idAt("2026-12-11T20:00:00"), fnIdx: 2 }] }];
    expect(trucksForFn(trucks, 2, fns).map((t) => t.id)).toEqual(["t2"]);
    expect(trucksForFn(trucks, 0, fns).map((t) => t.id)).toEqual(["t1"]);
  });
  it("Dept Ops: LALU's truck shows on the Evara Farms dates, not on Deewan Palace; an empty new truck shows on every one", () => {
    const stops = loadingStops(fns);
    const deewan = stops.find((s) => s.fis.includes(2));
    const mehendi = stops.find((s) => s.fis.includes(0));
    expect(truckInStop({ trips: [lalu] }, deewan, fns)).toBe(false);
    expect(truckInStop({ trips: [lalu] }, mehendi, fns)).toBe(true);
    expect(truckInStop({ trips: [{ id: idAt("2026-12-09T18:00:00") }] }, deewan, fns)).toBe(true);
  });
});
