import { describe, it, expect } from "vitest";
import { tripServesFn, trucksForFn } from "./eventTrucks.js";
import { loadingStops, truckInStop } from "./loadingStops.js";

// Alankrita: Mehendi + Haldi at Evara Farms on the 10th / 11th, Wedding at Deewan Palace on the 12th.
const fns = [
  { type: "Mehendi", date: "2026-12-10", venue: "Evara Farms" },
  { type: "Haldi", date: "2026-12-11", venue: "Evara Farms" },
  { type: "Wedding", date: "2026-12-12", venue: "deewan palace" },
];

describe("which function a trip brings things to", () => {
  it("its own Goes to decides", () => {
    expect(tripServesFn({ fnIdx: 2 }, 2, fns)).toBe(true);
    expect(tripServesFn({ fnIdx: 2 }, 0, fns)).toBe(false);
  });
  it("All functions, or no Goes to (never guessed from its date): every function", () => {
    expect(tripServesFn({ fnAll: true }, 2, fns)).toBe(true);
    expect(tripServesFn({ dispatchedAt: Date.parse("2026-12-11T21:00:00+05:30") }, 2, fns)).toBe(true);
    expect(tripServesFn({}, 0, fns)).toBe(true);
  });
  it("a Goes to that no longer exists (function removed): every function", () => {
    expect(tripServesFn({ fnIdx: 7 }, 0, fns)).toBe(true);
  });
  it("Site Receiving on the Wedding: only trips going there, plus ones with no Goes to", () => {
    const trucks = [{ id: "t1", trips: [{ id: "a", fnIdx: 0 }] }, { id: "t2", trips: [{ id: "b", fnIdx: 2 }] }, { id: "t3", trips: [{ id: "c" }] }];
    expect(trucksForFn(trucks, 2, fns).map((t) => t.id)).toEqual(["t2", "t3"]);
    expect(trucksForFn(trucks, 0, fns).map((t) => t.id)).toEqual(["t1", "t3"]);
  });
  it("Dept Ops: a Mehendi truck is not on the Deewan Palace screen", () => {
    const deewan = loadingStops(fns).find((s) => s.fis.includes(2));
    expect(truckInStop({ trips: [{ fnIdx: 0, status: "loading" }] }, deewan, fns)).toBe(false);
    expect(truckInStop({ trips: [{ fnIdx: 2, status: "loading" }] }, deewan, fns)).toBe(true);
  });
});
