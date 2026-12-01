import { describe, it, expect } from "vitest";
import { buildManpowerPlan, monthRange } from "./manpowerPlanExport";

// Fixtures mirror deptCrew.test.js's own baseSel shape — manpowerDetail is what Deal Check's
// "Sync planning" already saves onto a sold event_orders row; buildManpowerPlan reads it the exact
// same way DepartmentOpsTab.jsx's own Manpower panel does (buildEventCrewByDept), so these fixtures
// are deliberately the same shape, not a second convention.
const DECEMBER = { y: 2026, m: 11 }; // m is 0-indexed, matches DepartmentOpsTab's own pickMonth state

const eo = (id, overrides) => ({
  id, clientName: id, status: "sold",
  functionsDetail: [{ date: "2026-12-04", shift: "evening", type: "Wedding", venue: "Some Lawn" }],
  manpowerDetail: {},
  deptOps: {},
  ...overrides,
});

describe("monthRange", () => {
  it("turns {y, m} (0-indexed, DepartmentOpsTab's own pickMonth shape) into a from/to pair", () => {
    expect(monthRange(DECEMBER)).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });
});

describe("buildManpowerPlan — cross-event aggregation for one department", () => {
  it("sums two DIFFERENT events' own crew on the same day (different people, both genuinely needed)", () => {
    const orders = [
      eo("A", { manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-10", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] }] } }),
      eo("B", { manpowerDetail: { Structure: [{ type: "Carpenters", count: 6, rate: 800, cost: 4800, shared: false, schedule: [{ date: "2026-12-10", phase: "event", count: 6, windows: 1, windowIds: ["w1"] }] }] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-10"].Carpenters).toBe(10); // 4 + 6, summed across events
    expect(plan.typeTotals.Carpenters).toBe(10);
    expect(plan.peak.Carpenters).toEqual({ date: "2026-12-10", count: 10 });
  });

  it("a back-to-back dismantle day (':btwdismantle' key) remaps to the real calendar date and the LARGER of it and that day's own event crew wins (same crew, not summed)", () => {
    const orders = [
      eo("C", { manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [
        { date: "2026-12-04", phase: "event", count: 4, windows: 1, windowIds: ["w1"] },
        { date: "2026-12-05", phase: "event", count: 3, windows: 1, windowIds: ["w1"] },
        // this event's own dismantle-of-Dec-4, forced onto Dec 5 because Dec 5 is already a function day
        { date: "2026-12-04:btwdismantle", afterDate: "2026-12-04", phase: "dismantle", count: 2, windows: 1, windowIds: ["w1"] },
      ] }] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-05"].Carpenters).toBe(3); // max(3, 2), never 3 + 2
    expect(plan.events.some((e) => e.date === "2026-12-05" && e.phase === "dismantle")).toBe(true);
  });

  it("a −1 setup day that lands the day BEFORE the visible range is included, counting only that day — the event day itself (outside range) is not", () => {
    const orders = [
      eo("D", {
        functionsDetail: [{ date: "2027-01-01", shift: "night", type: "Wedding", venue: "Some Lawn" }],
        manpowerDetail: { Structure: [{ type: "Carpenters", count: 5, rate: 800, cost: 4000, shared: false, schedule: [
          { date: "2026-12-31", phase: "minusOne", count: 5, windows: 1, windowIds: ["w1"] },
          { date: "2027-01-01", phase: "event", count: 8, windows: 1, windowIds: ["w1"] },
        ] }] },
      }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-31"].Carpenters).toBe(5);
    expect(plan.days["2027-01-01"]).toBeUndefined(); // outside December's own range
    expect(plan.skipped.find((s) => s.id === "D")).toBeUndefined(); // it DID contribute a day — not a "no plan" event
  });

  it("Supervisors never appear in the day-wise table — fractions of a person, split across every department by income share", () => {
    const orders = [
      eo("E", { manpowerDetail: { Structure: [
        { type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-06", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] },
        { type: "Supervisors", count: 1.4, rate: 1000, cost: 1400, shared: true, schedule: [{ date: "2026-12-06", phase: "event", count: 1.4, windows: 1, windowIds: ["w1"] }] },
      ] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-06"].Supervisors).toBeUndefined();
    expect(plan.days["2026-12-06"].Carpenters).toBe(4);
  });

  it("an event whose ONLY schedule-bearing row this department has is Supervisors contributes nothing, but is NOT 'skipped' — Structure genuinely has no Carpenters/Labours need that day, which is not a sync problem", () => {
    const orders = [
      eo("F", { manpowerDetail: { Structure: [
        { type: "Supervisors", count: 1, rate: 1000, cost: 1000, shared: true, schedule: [{ date: "2026-12-06", phase: "event", count: 1, windows: 1, windowIds: ["w1"] }] },
      ] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-06"]).toBeUndefined();
    expect(plan.skipped).toEqual([]);
  });

  it("a department with NO primary crew types of its own (Furniture/Fabric, pooled into Structure) contributes nothing and is never 'skipped' for it, even though every sold event reaches it", () => {
    const orders = [
      eo("F2", { manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-06", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] }] } }),
    ];
    // Furniture has its own hasMpSnapshot=true (manpowerDetail has at least one key) but no Furniture key of its own.
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Furniture", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days).toEqual({});
    expect(plan.skipped).toEqual([]); // structurally empty, not "needs a resync"
  });

  it("an event with NO manpowerDetail synced at all (never run through Sync planning) IS skipped", () => {
    const orders = [eo("F3", { manpowerDetail: {} })];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.skipped.map((s) => s.id)).toEqual(["F3"]);
  });

  it("a sold event with no day-wise schedule at all for this department (count-only, no `schedule`) is listed under skipped", () => {
    const orders = [
      eo("G", { manpowerDetail: { Structure: [{ type: "Carpenters", count: 2, rate: 800, cost: 1600, shared: false, schedule: null }] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.skipped.map((s) => s.id)).toEqual(["G"]);
    expect(plan.days["2026-12-04"]).toBeUndefined();
  });

  it("a department head's own override (mpDay) is reflected, not the system default", () => {
    const orders = [
      eo("H", {
        manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-07", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] }] },
        deptOps: { Structure: { mpDay: { Carpenters: { "2026-12-07": 7 } } } },
      }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-07"].Carpenters).toBe(7);
  });

  it("pending/cancelled/review orders are never counted — ops only plans sold deals", () => {
    const orders = [
      eo("I", { status: "pending", manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-08", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] }] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(plan.days["2026-12-08"]).toBeUndefined();
    expect(plan.skipped).toEqual([]); // never recomputed at all — not sold, so not even a candidate
  });

  it("respects the active venue-legend filter (the same per-date venue resolution the calendar picker uses)", () => {
    const settings = { fixedVenues: [{ name: "Pushpanjali" }] };
    const orders = [
      eo("J", { functionsDetail: [{ date: "2026-12-09", venue: "Pushpanjali" }], manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [{ date: "2026-12-09", phase: "event", count: 4, windows: 1, windowIds: ["w1"] }] }] } }),
      eo("K", { functionsDetail: [{ date: "2026-12-09", venue: "Some Outdoor Lawn" }], manpowerDetail: { Structure: [{ type: "Carpenters", count: 6, rate: 800, cost: 4800, shared: false, schedule: [{ date: "2026-12-09", phase: "event", count: 6, windows: 1, windowIds: ["w1"] }] }] } }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings, inventory: [], flowerPatterns: [], venueFilter: "AP" });
    expect(plan.days["2026-12-09"].Carpenters).toBe(4); // only J (Pushpanjali -> "AP"), not K (outdoor -> "ADD")
    // K has a perfectly good, synced day-wise plan — the venue filter just isn't about it. It must
    // never show up in "skipped" (QA agent catch: the old logic flagged every filtered-out event
    // as if it needed a resync).
    expect(plan.skipped).toEqual([]);
  });

  it("an event outside the visible month, synced, with a real day-wise plan, is never flagged as skipped just because none of its days happen to land in range", () => {
    const orders = [
      eo("L", {
        functionsDetail: [{ date: "2026-11-29", venue: "Some Lawn" }],
        manpowerDetail: { Structure: [{ type: "Carpenters", count: 4, rate: 800, cost: 3200, shared: false, schedule: [
          { date: "2026-11-28", phase: "minusOne", count: 4, windows: 1, windowIds: ["w1"] },
          { date: "2026-11-29", phase: "event", count: 4, windows: 1, windowIds: ["w1"] },
        ] }] },
      }),
    ];
    const plan = buildManpowerPlan({ orders, pickMonth: DECEMBER, dept: "Structure", settings: {}, inventory: [], flowerPatterns: [] });
    expect(Object.keys(plan.days)).toEqual([]);
    expect(plan.skipped).toEqual([]);
  });
});
