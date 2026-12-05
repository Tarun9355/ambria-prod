import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: a fleet chip greyed out as "on this event" should start that truck's next trip when tapped.
const s = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");

// The real code, run with stubs: the per-form block (inOtherDraft + tripOnTruck) and the chip's flags.
const formBlock = s.slice(s.indexOf("const inOtherDraft = "), s.indexOf("return (", s.indexOf("const tripOnTruck = ")));
const chipBlock = s.slice(s.indexOf("const vKey = String(f.vehicle"), s.indexOf("return (", s.indexOf("const nextTrip = used")));

function harness({ trucks, drafts, dk = "d1", answer = true }) {
  const log = [];
  const env = {
    eventTruckList: trucks,
    truckDrafts: drafts,
    dk,
    truckNumById: new Map(trucks.map((t, i) => [t.id, i + 1])),
    truckStillLoading: (t) => (t.trips || [{}]).some((tr) => (tr.status || "loading") === "loading"),
    truckMissing: (t) => [!t.vehicle && "Vehicle no.", !t.driver && "Driver"].filter(Boolean),
    confirm: (o) => { log.push(["confirm", o]); return Promise.resolve(answer); },
    dropDraft: (k) => log.push(["dropDraft", k]),
    addTrip: (id) => log.push(["addTrip", id]),
    setOpenTruck: (id) => log.push(["open", id]),
  };
  const names = Object.keys(env);
  const tripOnTruck = new Function(...names, formBlock + "; return tripOnTruck;")(...names.map((n) => env[n]));
  const inOtherDraft = new Function(...names, formBlock + "; return inOtherDraft;")(...names.map((n) => env[n]));
  const onEvent = new Set([...trucks.map((t) => t.vehicle), ...drafts.filter((x) => x.key !== dk).map((x) => x.vehicle)].map((v) => String(v || "").trim().toLowerCase()).filter(Boolean));
  const loadingVehicles = new Set(trucks.filter((t) => env.truckStillLoading(t)).map((t) => String(t.vehicle || "").trim().toLowerCase()));
  const chip = (f, on = false) => new Function("f", "on", "onEvent", "inOtherDraft", "loadingVehicles", chipBlock + "; return { used, blocked, nextTrip, stillLoading };")(f, on, onEvent, inOtherDraft, loadingVehicles);
  return { tripOnTruck, chip, log };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("New truck → Pick from fleet: a vehicle already on the event adds a trip", () => {
  const trucks = [
    { id: "t1", vehicle: "DL1LAJ1250", driver: "Ramesh", trips: [{ id: "a", status: "dispatched" }] },
    { id: "t2", vehicle: "DL1MB 5621", driver: "Suresh", trips: [{ id: "b", status: "loading" }] },
  ];

  it("chip flags: on-event truck → + Add trip; picked in another form → disabled; free → normal", () => {
    const { chip } = harness({ trucks, drafts: [{ key: "d1" }, { key: "d2", vehicle: "DL9CAR4073" }] });
    expect(chip({ vehicle: "dl1laj1250 " })).toEqual({ used: true, blocked: false, nextTrip: true, stillLoading: false });
    expect(chip({ vehicle: "DL1MB 5621" })).toEqual({ used: true, blocked: false, nextTrip: true, stillLoading: true }); // its trip still loading: chip says Loading (2026-12-05)
    expect(chip({ vehicle: "DL9CAR4073" })).toEqual({ used: true, blocked: true, nextTrip: false, stillLoading: false });
    expect(chip({ vehicle: "DL1LAN1814" })).toEqual({ used: false, blocked: false, nextTrip: false, stillLoading: false });
  });

  it("tap on a dispatched truck → confirm Start Trip 2 → form dropped, trip added, truck opened", async () => {
    const { tripOnTruck, log } = harness({ trucks, drafts: [{ key: "d1" }] });
    tripOnTruck({ vehicle: "DL1LAJ1250" });
    await tick();
    expect(log[0][1].title).toBe("DL1LAJ1250 is Truck 1");
    expect(log[0][1].confirmLabel).toBe("Start Trip 2");
    expect(log.slice(1)).toEqual([["dropDraft", "d1"], ["addTrip", "t1"], ["open", "t1"]]);
  });

  it("owner ask 2026-12-05: a truck still loading gets no new trip - dispatch it first; the tap only opens the truck", async () => {
    const { tripOnTruck, log } = harness({ trucks, drafts: [{ key: "d1" }] });
    tripOnTruck({ vehicle: "DL1MB 5621" });
    await tick();
    expect(log[0][1].body).toMatch(/Trip 1 on it is still loading\. Load on it, or mark it Dispatched first and then add Trip 2/);
    expect(log[0][1].confirmLabel).toBe("Open Truck 2");
    expect(log.slice(1)).toEqual([["dropDraft", "d1"], ["open", "t2"]]);
  });
  it("addTrip itself refuses a truck whose trip is still loading, and no longer marks it dispatched", () => {
    const at = s.indexOf("const addTrip = (id) => {");
    const body = s.slice(at, s.indexOf("\n  };", at));
    expect(body).toMatch(/if \(truckStillLoading\(truck\)\) \{/);
    expect(body).not.toMatch(/status: "dispatched"/);
    expect(s).toMatch(/disabled=\{truckMissing\(t\)\.length > 0 \|\| truckStillLoading\(t\)\}/);
  });

  it("Cancel changes nothing", async () => {
    const { tripOnTruck, log } = harness({ trucks, drafts: [{ key: "d1" }], answer: false });
    tripOnTruck({ vehicle: "DL1LAJ1250" });
    await tick();
    expect(log).toHaveLength(1);
  });

  it("a truck without its driver: no trip, the form stays, offers to open the truck", async () => {
    const { tripOnTruck, log } = harness({ trucks: [{ id: "t9", vehicle: "DL1X1", driver: "", trips: [{ status: "dispatched" }] }], drafts: [{ key: "d1" }] });
    tripOnTruck({ vehicle: "DL1X1" });
    await tick();
    expect(log[0][1].title).toBe("Truck 1 needs its driver first");
    expect(log.slice(1)).toEqual([["open", "t9"]]);
  });

  it("the chip wires it up", () => {
    expect(s).toContain("disabled={blocked}");
    expect(s).toContain("onClick={() => (nextTrip ? tripOnTruck(f) :");
    expect(s).toContain('{stillLoading ? "Loading" : nextTrip ? "+ Add trip" :');
  });
});
