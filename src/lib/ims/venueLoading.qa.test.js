// QA review 2026-12-11 of the venue-stop work (loadingStops.js, eventTrucks.js tripServesFn). The bugs it found are fixed: a trip
// with no "Goes to" is no longer guessed onto a venue by its date (it serves every function, and Dispatch now asks for "Goes to").
import { describe, it, expect } from "vitest";
import { tripServesFn, trucksForFn, tripsOf } from "./eventTrucks.js";
import { loadingStops, stopKeyForDate, fnIdxForDate, tripInStop, truckInStop, newTripFnForStop } from "./loadingStops.js";

const at = (iso) => Date.parse(iso + "+05:30"); // IST wall clock -> ms
const idAt = (iso) => "trip_" + at(iso).toString(36) + "abc";
const loaded = { loads: { Floral: { "inv:X": 10 } } };

// Owner's case: Mehendi 10 + Haldi 11 at Evara Farms, Wedding 12 at Deewan Palace
const alankrita = [
  { type: "Mehendi", date: "2026-12-10", venue: "Evara Farms" },
  { type: "Haldi", date: "2026-12-11", venue: "Evara Farms" },
  { type: "Wedding", date: "2026-12-12", venue: "Deewan Palace" },
];
const stops = loadingStops(alankrita);
const evara = stops.find((s) => s.fis.includes(0));
const deewan = stops.find((s) => s.fis.includes(2));
const view = (st, fi) => ({ ...st, fis: [fi] }); // DepartmentOpsTab loadView

describe("verified OK", () => {
  it("legacy truck without trips (tripsOf id <truckId>_trip1) keeps the old every-function rule", () => {
    const legacy = { id: "t9", ...loaded };
    const [tr] = tripsOf(legacy);
    expect(tr.id).toBe("t9_trip1");
    [0, 1, 2].forEach((fi) => expect(tripServesFn(tr, fi, alankrita)).toBe(true));
    expect(trucksForFn([legacy], 2, alankrita).length).toBe(1);
    expect(truckInStop({ ...legacy, trips: tripsOf(legacy) }, view(deewan, 2), alankrita)).toBe(true);
  });
  it("venue match ignores case, spaces and the Ambria prefix", () => {
    const f = [{ date: "2026-12-10", venue: "Ambria Exotica " }, { date: "2026-12-11", venue: "exotica" }];
    expect(loadingStops(f).length).toBe(1);
    expect(tripServesFn({ id: idAt("2026-12-09T10:00:00"), ...loaded }, 1, f)).toBe(true);
  });
  it("single-function booking: every trip serves it", () => {
    const one = [alankrita[2]];
    expect(tripServesFn({ id: idAt("2026-12-01T10:00:00"), ...loaded }, 0, one)).toBe(true);
    expect(loadingStops(one).length).toBe(1);
  });
  it("a truck with trips to different functions is split per function on Site", () => {
    const t = { id: "t1", trips: [{ id: "a", fnIdx: 0 }, { id: "b", fnIdx: 2 }] };
    expect(trucksForFn([t], 2, alankrita)[0].trips.map((x) => x.id)).toEqual(["b"]);
    expect(trucksForFn([t], 1, alankrita)).toEqual([]);
  });
  it("a new trip in a one-function view presets that function", () => {
    expect(newTripFnForStop(view(deewan, 2))).toBe(2);
    expect(newTripFnForStop(view(evara, 1))).toBe(1);
  });
});

describe("fixed after QA", () => {
  // #1 A truck for the Deewan Wedding (12th) with no Goes to, dispatched the evening before (11th) - normal practice - anchors to
  // the Haldi on the 11th at Evara Farms and is hidden from Deewan Palace's Site Receiving / Dept Ops view.
  it("truck for the 12th dispatched on the 11th still counts at the 12th's venue", () => {
    const tr = { id: idAt("2026-12-11T09:00:00"), dispatchedAt: at("2026-12-11T21:00:00"), ...loaded };
    expect(tripServesFn(tr, 2, alankrita)).toBe(true);
  });
  // #1b Any pre-existing (pre-feature) unassigned trip started days ahead anchors to the FIRST function's venue, so an undispatched
  // truck loaded for the Wedding vanishes from the Deewan view (it shows only in the "N trucks ... not shown" note).
  it("undispatched no-Goes-to truck started on the 5th is not hidden from Deewan Palace", () => {
    const truck = { id: "t1", trips: [{ id: idAt("2026-12-05T11:00:00"), status: "loading", ...loaded }] };
    expect(truckInStop(truck, view(deewan, 2), alankrita)).toBe(true);
    expect(trucksForFn([truck], 2, alankrita).length).toBe(1);
  });
  // #2 Removing "Goes to" (tap the on chip -> "Take this trip off this function?") in the Deewan view makes the truck vanish from
  // the screen the user is on, because the now-unassigned trip re-anchors by its creation day.
  it("untagging a Deewan trip keeps its truck on the Deewan view", () => {
    const truck = { id: "t1", trips: [{ id: idAt("2026-12-05T11:00:00"), status: "loading", ...loaded, fnIdx: null }] };
    expect(truckInStop(truck, view(deewan, 2), alankrita)).toBe(true);
  });
  // #3 truckInStop counts DISPATCHED trips: a truck whose dispatched trip 1 went to Evara and whose current loading trip 2 goes to
  // Deewan is listed on the Evara (Mehendi) loading screen, and its card opens on trip 2 = Deewan's load (venues mixed).
  it("a truck now loading for Deewan is not listed on the Evara loading screen", () => {
    const truck = { id: "t1", trips: [{ id: "a", fnIdx: 0, status: "dispatched", ...loaded }, { id: "b", fnIdx: 2, status: "loading", ...loaded }] };
    expect(truckInStop(truck, view(evara, 0), alankrita)).toBe(false);
  });
  // #4 A function with a blank venue (uses the booking's venue everywhere else: f.venue || sel.venue) is its own "" stop. Its key
  // "" is falsy, so DepartmentOpsTab's `loadStopPick.key &&` never enters venue mode: opening the 10th shows every venue, and the
  // "Loading for" chip for that stop does nothing.
  it("opening a blank-venue function's date gives a usable (truthy) stop key", () => {
    const f = [{ type: "Mehendi", date: "2026-12-10", venue: "" }, alankrita[1], alankrita[2]];
    expect(stopKeyForDate(f, "2026-12-10", "Evara Farms")).toBe(stopKeyForDate(f, "2026-12-11", "Evara Farms")); // joins Evara Farms
    expect(stopKeyForDate(f, "2026-12-10")).not.toBe(null); // no booking venue either: its own stop "", still a stop
  });
  // #4b ...and loadingStops / tripServesFn do not apply the booking-venue fallback the chips and Site's myFns use: booking venue
  // Evara Farms, Mehendi venue blank, Haldi "Evara Farms" -> two stops, and a Mehendi truck with no Goes to is hidden on the
  // Haldi chip in Site Receiving (whose chip list, via myFns, treats both as Evara Farms).
  it("blank function venue falls back to the booking venue like the chips do", () => {
    const f = [{ type: "Mehendi", date: "2026-12-10", venue: "" }, alankrita[1], alankrita[2]];
    const tr = { id: idAt("2026-12-09T10:00:00"), ...loaded };
    expect(tripServesFn(tr, 1, f)).toBe(true);
    expect(loadingStops(f, "Evara Farms").map((x) => x.fis)).toEqual([[0, 1], [2]]);
  });
  // #5 loadingStops' sort comparator returns 0 whenever one stop has no date - not a total order, so dated stops are left out of
  // date order when an undated stop sits between them ("Loading for" chips out of order).
  it("stops stay in date order with an undated venue in the middle", () => {
    const f = [{ date: "2026-12-12", venue: "B" }, { venue: "U" }, { date: "2026-12-10", venue: "A" }];
    const dated = loadingStops(f).filter((s) => s.date).map((s) => s.date);
    expect(dated).toEqual(["2026-12-10", "2026-12-12"]);
  });
  // #7 A trip whose fnIdx points past the end of functionsDetail (a function deleted in Studio) is hidden on every stop.
  it("a trip with an out-of-range Goes to is still visible somewhere in venue mode", () => {
    const truck = { id: "t1", trips: [{ id: "a", fnIdx: 5, status: "loading", ...loaded }] };
    expect(stops.some((st) => st.fis.some((fi) => truckInStop(truck, view(st, fi), alankrita)))).toBe(true);
  });
});

// sanity: helpers referenced above exist
it("fnIdxForDate / tripInStop exported", () => {
  expect(fnIdxForDate(alankrita, "2026-12-12")).toBe(2);
  expect(tripInStop({ fnAll: true }, deewan, alankrita)).toBe(true);
});
