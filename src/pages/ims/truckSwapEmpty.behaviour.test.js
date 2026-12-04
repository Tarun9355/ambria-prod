import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { truckLoadedOf, truckDetailsLocked } from "../../lib/ims/truckLock.js";
import { tripsOf } from "../../lib/ims/eventTrucks.js";

// Owner report 2026-12-04: an empty truck (Pushpender) had to become Lalu's truck (already Truck 1, dispatched). The real setTruck,
// run against a fake event: saveEventTrucks here builds from the list captured at render time, exactly like the real one - so a
// second save in the same click would undo the first, and the test would catch it.
const s = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");
const body = s.slice(s.indexOf("const setTruck = (id, patch) => {"), s.indexOf("const delTruck = async"));

function run(trucks, id, patch, answer = true) {
  let saved = trucks;
  const log = [];
  const env = {
    eventTruckList: trucks,
    truckNumById: new Map(trucks.map((t, i) => [t.id, i + 1])),
    truckDetailsLocked, truckLoadedOf, tripsOf,
    truckStillLoading: (t) => tripsOf(t).some((tr) => (tr.status || "loading") === "loading"),
    truckMissingOf: (t) => [!t.vehicle && "Vehicle no.", !t.driver && "Driver"].filter(Boolean),
    notice: (title) => log.push(["notice", title]),
    confirm: (o) => { log.push(["confirm", o.title, o.confirmLabel]); return Promise.resolve(answer); },
    saveEventTrucks: (fn) => { saved = fn(trucks); log.push(["save"]); }, // from the render's list, like the real one
    newTrip: () => ({ id: "new", status: "loading", loads: {}, extra: {}, custom: {} }),
    setActiveTrip: (fn) => log.push(["activeTrip", fn({})]),
    setOpenTruck: (x) => log.push(["open", x]),
    addTrip: () => log.push(["addTrip - must not be called: a second save"]),
  };
  const names = Object.keys(env);
  const setTruck = new Function(...names, body + "; return setTruck;")(...names.map((n) => env[n]));
  setTruck(id, patch);
  return { log, get saved() { return saved; } };
}
const tick = () => new Promise((r) => setTimeout(r, 0));

const lalu = { id: "t1", vehicle: "DL1LAN1814", driver: "Lalu", phone: "9999999999", trips: [{ id: "a", status: "dispatched", loads: { Furniture: { x: 4 } } }] };
const pushpender = { id: "t5", vehicle: "DL1LAN2125", driver: "Pushpender", phone: "8130735444", trips: [{ id: "b", status: "loading", loads: {}, extra: {}, custom: {} }] };

describe("an empty truck picks another truck's vehicle", () => {
  it("dispatched truck: asks, then in ONE save the empty truck goes and Trip 2 starts on the other", async () => {
    const r = run([lalu, pushpender], "t5", { vehicle: "DL1LAN1814", driver: "Lalu", phone: "9999999999" });
    await tick();
    expect(r.log[0]).toEqual(["confirm", "Use Truck 1 (DL1LAN1814) instead?", "Start Trip 2"]);
    expect(r.log.filter((x) => x[0] === "save")).toHaveLength(1);
    expect(r.saved.map((t) => t.id)).toEqual(["t1"]);
    expect(r.saved[0].trips.map((t) => [t.id, t.status])).toEqual([["a", "dispatched"], ["new", "loading"]]);
    expect(r.log).toContainEqual(["activeTrip", { t1: "new" }]);
    expect(r.log).toContainEqual(["open", "t1"]);
  });
  it("other truck still loading: the empty one goes, that truck opens, no new trip", async () => {
    const loading = { ...lalu, trips: [{ id: "a", status: "loading" }] };
    const r = run([loading, pushpender], "t5", { vehicle: "DL1LAN1814" });
    await tick();
    expect(r.log[0][2]).toBe("Open Truck 1");
    expect(r.saved.map((t) => t.id)).toEqual(["t1"]);
    expect(r.saved[0].trips).toEqual(loading.trips);
  });
  it("Cancel changes nothing", async () => {
    const r = run([lalu, pushpender], "t5", { vehicle: "DL1LAN1814" }, false);
    await tick();
    expect(r.log.filter((x) => x[0] === "save")).toHaveLength(0);
  });
  it("the other truck has no driver: says so, removes nothing", async () => {
    const r = run([{ ...lalu, driver: "" }, pushpender], "t5", { vehicle: "DL1LAN1814" });
    await tick();
    expect(r.log).toEqual([["notice", "Truck 1 needs its driver first"]]);
  });
  it("a LOADED truck is still refused (locked), and a new vehicle on an empty truck just changes it", async () => {
    const loaded = { ...pushpender, trips: [{ id: "b", status: "loading", loads: { Furniture: { y: 2 } } }] };
    expect(run([lalu, loaded], "t5", { vehicle: "DL1LAN1814", driver: "Lalu" }).log[0]).toEqual(["notice", "This truck is already loaded"]);
    const r = run([lalu, pushpender], "t5", { vehicle: "DL9CAR4073", driver: "Rajesh" });
    expect(r.saved.find((t) => t.id === "t5").vehicle).toBe("DL9CAR4073");
  });
});
