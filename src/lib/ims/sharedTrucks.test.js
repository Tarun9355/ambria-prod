import { describe, it, expect } from "vitest";
import { venueGroupKey, eventsAtVenueOnDay, joinableTrucks, joinSharedTruck, syncSharedTrips, sharedPartners, leaveSharedTruck } from "./sharedTrucks.js";

const settings = { venueParents: { Alstonia: "Manaktala", "Emerald Green": "Manaktala", Aura: "Exotica" } };
const eo = (id, fns, trucks = [], status = "confirmed") => ({ id, status, clientName: id, functionsDetail: fns, trucks });
const fn = (date, venue, type = "Lunch") => ({ date, venue, type });

describe("venueGroupKey", () => {
  it("a sub-venue groups under its property; a property and an unknown name stand for themselves", () => {
    expect(venueGroupKey(settings, "Alstonia")).toBe("manaktala");
    expect(venueGroupKey(settings, "emerald green")).toBe("manaktala");
    expect(venueGroupKey(settings, "Manaktala")).toBe("manaktala");
    expect(venueGroupKey(settings, "Ambria Exotica")).toBe("exotica");
    expect(venueGroupKey(settings, "Some Farm")).toBe("some farm");
    expect(venueGroupKey(settings, "")).toBe("");
  });
});

describe("eventsAtVenueOnDay", () => {
  const orders = [
    eo("sweta", [fn("2026-12-12", "Alstonia")]),
    eo("paarth", [fn("2026-12-12T00:00:00Z", "Emerald Green")]),
    eo("sarthak", [fn("2026-12-11", "Aura"), fn("2026-12-12", "Emerald Green", "Dinner")]),
    eo("other-day", [fn("2026-12-13", "Alstonia")]),
    eo("other-place", [fn("2026-12-12", "Aura")]),
    eo("lost", [fn("2026-12-12", "Alstonia")], [], "cancelled"),
  ];
  it("lists every live event at the same property that day, by client name", () => {
    const g = eventsAtVenueOnDay(orders, settings, "Emerald Green", "2026-12-12", "paarth");
    expect(g.map((x) => `${x.eo.id}:${x.fi}`)).toEqual(["paarth:0", "sarthak:1", "sweta:0"]);
  });
  it("no venue or no day: nothing", () => {
    expect(eventsAtVenueOnDay(orders, settings, "", "2026-12-12", "paarth")).toEqual([]);
    expect(eventsAtVenueOnDay(orders, settings, "Alstonia", "", "paarth")).toEqual([]);
  });
});

const truck = (id, vehicle, trips) => ({ id, vehicle, driver: "Ramesh", phone: "9876543210", trips });
const trip = (id, extra = {}) => ({ id, status: "loading", loads: {}, extra: {}, custom: {}, ...extra });

describe("joinSharedTruck", () => {
  const base = () => [
    eo("sweta", [fn("2026-12-12", "Alstonia")], [truck("t1", "DL1AB1234", [trip("a1", { loads: { Furniture: { "inv:1": 4 } } })])]),
    eo("paarth", [fn("2026-12-12", "Emerald Green")], []),
  ];
  it("new truck on the joining event, same vehicle/driver/phone, both trips carry one shareId", () => {
    const { orders, truckId } = joinSharedTruck(base(), { fromId: "sweta", truckId: "t1", tripId: "a1", toId: "paarth", fnIdx: 0, ids: { shareId: "S", truckId: "t2", tripId: "b1" } });
    expect(truckId).toBe("t2");
    const p = orders.find((e) => e.id === "paarth").trucks[0];
    expect(p).toMatchObject({ id: "t2", vehicle: "DL1AB1234", driver: "Ramesh", phone: "9876543210" });
    expect(p.trips[0]).toMatchObject({ id: "b1", shareId: "S", fnIdx: 0, status: "loading", loads: {} });
    expect(orders.find((e) => e.id === "sweta").trucks[0].trips[0]).toMatchObject({ shareId: "S", loads: { Furniture: { "inv:1": 4 } } });
  });
  it("the joining event already has that vehicle loading: that trip joins, no second truck", () => {
    const orders0 = base();
    orders0[1].trucks = [truck("p1", "dl1ab1234", [trip("pp", { loads: { Floral: { "inv:9": 2 } } })])];
    const { orders, truckId } = joinSharedTruck(orders0, { fromId: "sweta", truckId: "t1", tripId: "a1", toId: "paarth", ids: { shareId: "S" } });
    expect(truckId).toBe("p1");
    const p = orders.find((e) => e.id === "paarth").trucks;
    expect(p).toHaveLength(1);
    expect(p[0].trips[0]).toMatchObject({ id: "pp", shareId: "S", loads: { Floral: { "inv:9": 2 } } });
  });
  it("a run already shared keeps its id; a dispatched source trip cannot be joined", () => {
    const o = base();
    o[0].trucks[0].trips[0].shareId = "OLD";
    const { orders } = joinSharedTruck(o, { fromId: "sweta", truckId: "t1", tripId: "a1", toId: "paarth", ids: { truckId: "t2", tripId: "b1" } });
    expect(orders.find((e) => e.id === "paarth").trucks[0].trips[0].shareId).toBe("OLD");
    const o2 = base();
    o2[0].trucks[0].trips[0].status = "dispatched";
    expect(joinSharedTruck(o2, { fromId: "sweta", truckId: "t1", tripId: "a1", toId: "paarth" }).orders).toBe(o2);
  });
});

describe("joinableTrucks / sharedPartners", () => {
  it("other events' trucks still loading, a run listed once, marked joined when this event is on it", () => {
    const orders = [
      eo("sweta", [fn("2026-12-12", "Alstonia")], [truck("t1", "DL1", [trip("a1", { shareId: "S" })]), truck("t3", "DL3", [trip("a3", { status: "dispatched" })]), truck("t4", "", [trip("a4")])]),
      eo("sarthak", [fn("2026-12-12", "Emerald Green")], [truck("t5", "DL1", [trip("c1", { shareId: "S" })])]),
      eo("paarth", [fn("2026-12-12", "Emerald Green")], [truck("t2", "DL1", [trip("b1", { shareId: "S" })])]),
    ];
    const group = eventsAtVenueOnDay(orders, settings, "Emerald Green", "2026-12-12", "paarth");
    const j = joinableTrucks(orders, group, "paarth");
    expect(j.map((x) => [x.trip.shareId, x.joined])).toEqual([["S", true]]); // the run once, though two events carry it
    expect(sharedPartners(orders, "paarth", "S").map((x) => x.eo.id)).toEqual(["sweta", "sarthak"]);
    expect(sharedPartners(orders, "paarth", null)).toEqual([]);
  });
});

describe("syncSharedTrips", () => {
  const orders = () => [
    eo("sweta", [], [truck("t1", "DL1", [trip("a1", { shareId: "S" })])]),
    eo("paarth", [], [truck("t2", "DL1", [trip("old", { status: "loading" }), trip("b1", { shareId: "S", loads: { Furniture: { "inv:1": 3 } } })])]),
    eo("x", [], [truck("t9", "DL1", [trip("z")])]),
  ];
  it("dispatching on one event dispatches the run on the others, with their own serial; unrelated trips untouched", () => {
    const o = orders();
    const prev = o[0].trucks;
    const next = [{ ...prev[0], trips: [{ ...prev[0].trips[0], status: "dispatched" }] }];
    const out = syncSharedTrips(o, "sweta", prev, next, { name: "Ajay" }, 1000);
    const p = out.find((e) => e.id === "paarth").trucks[0].trips;
    expect(p[1]).toMatchObject({ status: "dispatched", dispatchedBy: "Ajay", dispatchedAt: 1000 });
    expect(p[0].status).toBe("dispatched"); // an earlier trip still loading goes too
    expect(out.find((e) => e.id === "x")).toBe(o[2]);
    expect(out.find((e) => e.id === "sweta")).toBe(o[0]); // the saving event is written by its own save
  });
  it("vehicle / driver changes carry over; nothing shared changed returns the same list", () => {
    const o = orders();
    const prev = o[0].trucks;
    const out = syncSharedTrips(o, "sweta", prev, [{ ...prev[0], driver: "Suresh" }]);
    expect(out.find((e) => e.id === "paarth").trucks[0].driver).toBe("Suresh");
    expect(syncSharedTrips(o, "sweta", prev, prev)).toBe(o);
  });
  it("the sender's name / phone carry over to the run's other events too (owner ask 2026-12-15)", () => {
    const o = orders();
    const prev = o[0].trucks;
    const out = syncSharedTrips(o, "sweta", prev, [{ ...prev[0], senderName: "Sudhir", senderPhone: "9811122233" }]);
    expect(out.find((e) => e.id === "paarth").trucks[0]).toMatchObject({ senderName: "Sudhir", senderPhone: "9811122233" });
  });
  it("back to Loading: a partner only Dispatched comes back, one already at site stays", () => {
    const o = orders();
    o[1].trucks[0].trips[1].status = "dispatched";
    o[2].trucks[0].trips[0] = { ...o[2].trucks[0].trips[0], shareId: "S", status: "at-site" };
    const prev = [{ ...o[0].trucks[0], trips: [{ ...o[0].trucks[0].trips[0], status: "dispatched" }] }];
    const out = syncSharedTrips(o, "sweta", prev, o[0].trucks);
    expect(out.find((e) => e.id === "paarth").trucks[0].trips[1].status).toBe("loading");
    expect(out.find((e) => e.id === "x").trucks[0].trips[0].status).toBe("at-site");
  });
});

describe("leaveSharedTruck", () => {
  it("drops the shareId, keeps the load", () => {
    const t = [truck("t1", "DL1", [trip("a1", { shareId: "S", loads: { F: { k: 1 } } })])];
    expect(leaveSharedTruck(t, "a1")[0].trips[0]).toEqual({ id: "a1", status: "loading", loads: { F: { k: 1 } }, extra: {}, custom: {} });
  });
});

describe("review / QA fixes (2026-12-12)", () => {
  it("a truck loading for the other event's function on another day or venue is not offered", () => {
    const orders = [
      eo("a", [fn("2026-12-12", "Alstonia")]),
      eo("b", [fn("2026-12-12", "Emerald Green"), fn("2026-12-14", "Alstonia")], [truck("t1", "DL1", [trip("x", { fnIdx: 1 })]), truck("t2", "DL2", [trip("y", { fnIdx: 0 })])]),
    ];
    const g = eventsAtVenueOnDay(orders, settings, "Alstonia", "2026-12-12", "a");
    expect(joinableTrucks(orders, g, "a").map((j) => j.truck.id)).toEqual(["t2"]);
  });
  it("venue spacing and plates written differently still match", () => {
    expect(venueGroupKey(settings, "Emerald  Green")).toBe("manaktala");
    const o = [eo("a", [], [truck("t1", "DL 1AB-1234", [trip("a1")])]), eo("b", [], [truck("p1", "dl1ab1234", [trip("b1")])])];
    const { orders, truckId } = joinSharedTruck(o, { fromId: "a", truckId: "t1", tripId: "a1", toId: "b", ids: { shareId: "S" } });
    expect(truckId).toBe("p1");
    expect(orders[1].trucks).toHaveLength(1);
  });
  it("this event's trip on that vehicle already on another run: not moved", () => {
    const o = [eo("a", [], [truck("t1", "DL1", [trip("a1")])]), eo("b", [], [truck("p1", "DL1", [trip("b1", { shareId: "OTHER" })])])];
    const r = joinSharedTruck(o, { fromId: "a", truckId: "t1", tripId: "a1", toId: "b", ids: { shareId: "S" } });
    expect(r).toMatchObject({ truckId: null, reason: "other-run" });
    expect(r.orders).toBe(o);
  });
  it("an empty partner trip leaves the run instead of being dispatched", () => {
    const o = [eo("a", [], [truck("t1", "DL1", [trip("a1", { shareId: "S" })])]), eo("b", [], [truck("p1", "DL1", [trip("b1", { shareId: "S" })])])];
    const next = [{ ...o[0].trucks[0], trips: [{ ...o[0].trucks[0].trips[0], status: "dispatched" }] }];
    const b1 = syncSharedTrips(o, "a", o[0].trucks, next).find((e) => e.id === "b").trucks[0].trips[0];
    expect(b1.status).toBe("loading");
    expect(b1.shareId).toBeUndefined();
    expect(b1.serial).toBeUndefined();
  });
  it("back to Loading never reopens a partner trip that is no longer its truck's last", () => {
    const o = [eo("a", [], [truck("t1", "DL1", [trip("a1", { shareId: "S" })])]), eo("b", [], [truck("p1", "DL1", [trip("b1", { shareId: "S", status: "dispatched" }), trip("b2")])])];
    const prev = [{ ...o[0].trucks[0], trips: [{ ...o[0].trucks[0].trips[0], status: "dispatched" }] }];
    expect(syncSharedTrips(o, "a", prev, o[0].trucks)).toBe(o);
  });
  it("a new vehicle reaches only a run still loading; a cancelled partner is not on the run", () => {
    const o = [eo("a", [], [truck("t1", "DL1", [trip("a1", { shareId: "S", status: "returned" }), trip("a2")])]), eo("b", [], [truck("p1", "DL1", [trip("b1", { shareId: "S", status: "returned" })])]), eo("c", [], [truck("q1", "DL1", [trip("c1", { shareId: "S" })])], "cancelled")];
    expect(syncSharedTrips(o, "a", o[0].trucks, [{ ...o[0].trucks[0], vehicle: "DL7777" }])).toBe(o);
    expect(sharedPartners(o, "a", "S").map((p) => p.eo.id)).toEqual(["b"]);
  });
});
