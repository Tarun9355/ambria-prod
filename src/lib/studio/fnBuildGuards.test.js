// Guards from the Yastika incident (2026-12-10 15:17): the deal came up with its 3 functions but only an empty Function 1 in memory,
// the next saves dropped Mehendi and Wedding, and Apply changes pushed both to IMS as removed.
import { describe, it, expect } from "vitest";
import { carryForwardFnBuilds, fnsEmptiedVsBooked } from "./sessionData.js";

const built = (name, extra = {}) => ({ zoneElements: { entry: [{ name, qty: 2 }] }, ...extra });
const empty = (extra = {}) => ({ zoneElements: { entry: [] }, ...extra });
const meta = { 0: { fnType: "Haldi", fnDate: "2026-12-11" }, 1: { fnType: "Mehendi", fnDate: "2026-12-11" }, 2: { fnType: "Wedding", fnDate: "2026-12-12" } };
const metaOf = (i) => meta[i];
const prevSession = { fnSnapshots: {
  0: built("Cane Console", { fnType: "Haldi", fnDate: "2026-12-11" }),
  1: built("Lens spotlight", { fnType: "Mehendi", fnDate: "2026-12-11" }),
  2: built("WARM LED", { fnType: "Wedding", fnDate: "2026-12-12" }),
} };

describe("carryForwardFnBuilds", () => {
  it("the 15:17:30 save: only an empty Function 1 in memory -> Mehendi and Wedding are carried, the empty Haldi is kept back on an autosave", () => {
    const r = carryForwardFnBuilds({ fnSnapshots: { 0: empty() }, totalFns: 3, prevSession, metaOf, auto: true });
    expect(r.carried).toEqual([1, 2]);
    expect(r.keptEmpty).toEqual([0]);
    expect(r.snapshots[1].zoneElements.entry[0].name).toBe("Lens spotlight");
    expect(r.snapshots[2].zoneElements.entry[0].name).toBe("WARM LED");
    expect(r.snapshots[0].zoneElements.entry[0].name).toBe("Cane Console");
  });
  it("a deliberate (manual) save may empty a function on screen, but a function not in memory is still carried", () => {
    const r = carryForwardFnBuilds({ fnSnapshots: { 0: empty() }, totalFns: 3, prevSession, metaOf, auto: false });
    expect(r.carried).toEqual([1, 2]);
    expect(r.keptEmpty).toEqual([]);
    expect(r.snapshots[0].zoneElements.entry).toEqual([]);
  });
  it("every function in memory and built: nothing changes", () => {
    const now = { 0: built("A"), 1: built("B"), 2: built("C") };
    const r = carryForwardFnBuilds({ fnSnapshots: now, totalFns: 3, prevSession, metaOf, auto: true });
    expect(r.carried).toEqual([]);
    expect(r.keptEmpty).toEqual([]);
    expect(r.snapshots).toEqual(now);
  });
  it("a deleted function shifts the indices: the old build is not carried onto the function that moved up (stamp differs)", () => {
    // Mehendi deleted: index 1 is now Wedding
    const r = carryForwardFnBuilds({ fnSnapshots: { 0: built("A") }, totalFns: 2, prevSession, metaOf: (i) => (i === 1 ? meta[2] : meta[i]), auto: true });
    expect(r.carried).toEqual([]);
    expect(r.snapshots[1]).toBeUndefined();
  });
  it("an old snapshot without a stamp is taken as the same function", () => {
    const r = carryForwardFnBuilds({ fnSnapshots: { 0: built("A") }, totalFns: 2, prevSession: { fnSnapshots: { 1: built("Old") } }, metaOf, auto: true });
    expect(r.carried).toEqual([1]);
  });
  it("nothing to carry from: no previous session, or its function was empty", () => {
    expect(carryForwardFnBuilds({ fnSnapshots: { 0: empty() }, totalFns: 3, prevSession: null, metaOf, auto: true }).carried).toEqual([]);
    expect(carryForwardFnBuilds({ fnSnapshots: {}, totalFns: 2, prevSession: { fnSnapshots: { 1: empty() } }, metaOf, auto: true }).carried).toEqual([]);
  });
  it("does not change the input", () => {
    const now = { 0: empty() };
    carryForwardFnBuilds({ fnSnapshots: now, totalFns: 3, prevSession, metaOf, auto: true });
    expect(Object.keys(now)).toEqual(["0"]);
  });
});

describe("fnsEmptiedVsBooked", () => {
  const booked = [
    { fnIdx: 0, type: "Haldi", zoneElements: { entry: [{ qty: 7 }] } },
    { fnIdx: 1, type: "Mehendi", zoneElements: { entry: [{ qty: 10 }, { qty: 2 }], bar: [{ qty: 8 }] } },
    { fnIdx: 2, type: "Wedding", zoneElements: { vedi: [{ qty: 6 }] } },
  ];
  it("Mehendi and Wedding not in memory (pushed as {}) are flagged with their item counts", () => {
    const now = [{ fnIdx: 0, zoneElements: { entry: [{ qty: 7 }] } }, { fnIdx: 1, zoneElements: {} }, { fnIdx: 2 }];
    expect(fnsEmptiedVsBooked(booked, now)).toEqual([{ fnIdx: 1, type: "Mehendi", items: 3 }, { fnIdx: 2, type: "Wedding", items: 1 }]);
  });
  it("a function missing from the push entirely is flagged too", () => {
    expect(fnsEmptiedVsBooked(booked, [{ fnIdx: 0, zoneElements: { entry: [{ qty: 1 }] } }]).map((f) => f.fnIdx)).toEqual([1, 2]);
  });
  it("a normal edit (fewer items, still some) is not flagged; zero-qty lines do not count as items", () => {
    const now = [{ fnIdx: 0, zoneElements: { entry: [{ qty: 1 }] } }, { fnIdx: 1, zoneElements: { entry: [{ qty: 1 }] } }, { fnIdx: 2, zoneElements: { vedi: [{ qty: 6 }] } }];
    expect(fnsEmptiedVsBooked(booked, now)).toEqual([]);
    expect(fnsEmptiedVsBooked([{ fnIdx: 0, zoneElements: { a: [{ qty: 0 }] } }], [{ fnIdx: 0 }])).toEqual([]);
  });
  it("no booked order / no functions: nothing", () => {
    expect(fnsEmptiedVsBooked(undefined, [])).toEqual([]);
    expect(fnsEmptiedVsBooked([], [{ fnIdx: 0 }])).toEqual([]);
  });
});
