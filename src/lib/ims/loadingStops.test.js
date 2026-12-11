import { describe, it, expect } from "vitest";
import { loadingStops, stopKeyForDate, tripInStop, truckInStop, newTripFnForStop } from "./loadingStops.js";

// Yastika: Haldi + Mehendi at surya hotel on the 11th, Wedding at Iskon East of Kailash on the 12th
const yastika = [
  { type: "Haldi", date: "2026-12-11", venue: "surya hotel" },
  { type: "Mehendi", date: "2026-12-11", venue: "Surya Hotel " },
  { type: "Wedding", date: "2026-12-12", venue: "Iskon East of Kailash" },
];
// Alankrita: Evara Farms on the 11th, Deewan Palace on the 12th
const alankrita = [
  { type: "Mehendi", date: "2026-12-11", venue: "Evara Farms" },
  { type: "Wedding", date: "2026-12-12", venue: "deewan palace" },
];

describe("loadingStops", () => {
  it("one stop per venue, same-venue functions together", () => {
    const s = loadingStops(yastika);
    expect(s.map((x) => x.fis)).toEqual([[0, 1], [2]]);
    expect(s[0].date).toBe("2026-12-11");
    expect(s[1].venue).toBe("Iskon East of Kailash");
  });
  it("same venue on different dates is one stop (Alankrita: Mehendi 10th + Haldi 11th at Evara Farms)", () => {
    const s = loadingStops([
      { type: "Mehendi", date: "2026-12-10", venue: "Evara Farms" },
      { type: "Haldi", date: "2026-12-11", venue: "Evara Farms" },
      { type: "Wedding", date: "2026-12-12", venue: "deewan palace" },
    ]);
    expect(s.map((x) => x.fis)).toEqual([[0, 1], [2]]);
    expect(s[0].dates).toEqual(["2026-12-10", "2026-12-11"]);
  });
  it("two venues on one date are two stops", () => {
    const s = loadingStops([{ date: "2026-12-11", venue: "A" }, { date: "2026-12-11", venue: "B" }]);
    expect(s.map((x) => x.fis)).toEqual([[0], [1]]);
  });
  it("date order, whatever order the functions are in", () => {
    const s = loadingStops([alankrita[1], alankrita[0]]);
    expect(s.map((x) => x.date)).toEqual(["2026-12-11", "2026-12-12"]);
    expect(s[0].fis).toEqual([1]);
  });
  it("empty / junk", () => {
    expect(loadingStops(null)).toEqual([]);
    expect(loadingStops([{}]).length).toBe(1);
  });
});

describe("stopKeyForDate", () => {
  it("the 12th opens the 12th's stop, the 11th the 11th's", () => {
    const s = loadingStops(alankrita);
    expect(stopKeyForDate(alankrita, "2026-12-12")).toBe(s[1].key);
    expect(stopKeyForDate(alankrita, "2026-12-11")).toBe(s[0].key);
  });
  it("no function that day / no date: null", () => {
    expect(stopKeyForDate(alankrita, "2026-12-13")).toBe(null);
    expect(stopKeyForDate(alankrita, "")).toBe(null);
  });
});

describe("which trucks show on a stop", () => {
  const [d11, d12] = loadingStops(yastika);
  it("a trip going to a function of the stop shows; one going to another date does not", () => {
    expect(tripInStop({ fnIdx: 1 }, d11)).toBe(true);
    expect(tripInStop({ fnIdx: 2 }, d11)).toBe(false);
    expect(tripInStop({ fnIdx: 2 }, d12)).toBe(true);
  });
  it("All functions / no destination yet: shows on every stop", () => {
    expect(tripInStop({ fnIdx: null, fnAll: true }, d12)).toBe(true);
    expect(tripInStop({}, d11)).toBe(true);
  });
  it("no stop picked: everything shows", () => {
    expect(tripInStop({ fnIdx: 2 }, null)).toBe(true);
    expect(truckInStop({ trips: [{ fnIdx: 2 }] }, null)).toBe(true);
  });
  it("a truck shows when any of its trips belongs; hidden when every trip goes elsewhere", () => {
    expect(truckInStop({ trips: [{ fnIdx: 0 }, { fnIdx: 2 }] }, d12)).toBe(true);
    expect(truckInStop({ trips: [{ fnIdx: 0 }, { fnIdx: 1 }] }, d12)).toBe(false);
    expect(truckInStop({ trips: [] }, d12)).toBe(true);
  });
});

describe("newTripFnForStop", () => {
  it("one function: it; several or none: left to pick", () => {
    const [d11, d12] = loadingStops(yastika);
    expect(newTripFnForStop(d12)).toBe(2);
    expect(newTripFnForStop(d11)).toBe(null);
    expect(newTripFnForStop(null)).toBe(null);
  });
});

describe("fnIdxForDate", () => {
  it("the function a calendar date opens", async () => {
    const { fnIdxForDate } = await import("./loadingStops.js");
    const f = [{ date: "2026-12-10" }, { date: "2026-12-11" }, { date: "2026-12-12" }];
    expect(fnIdxForDate(f, "2026-12-11")).toBe(1);
    expect(fnIdxForDate(f, "2026-12-13")).toBe(null);
    expect(fnIdxForDate(f, "")).toBe(null);
  });
});
