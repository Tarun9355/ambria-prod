import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { stampDispatches, nextDispatchSerial } from "./eventTrucks.js";
import { challanTrips, filterChallanTrips } from "./challanHistory.js";

// Owner ask 2026-12-05: a dispatch gets a serial (1, 2, 3 - per event, in the order they left) and the name of whoever sent it,
// both shown in Challan History.
const trip = (id, status = "loading", extra = {}) => ({ id, status, loads: {}, extra: {}, custom: {}, ...extra });
const truck = (id, trips) => ({ id, vehicle: "DL1LAR6642", driver: "Ravi", phone: "9876543210", trips });
const NOW = 1764900000000;

describe("stampDispatches", () => {
  it("stamps a trip that leaves Loading with who, when and serial 1", () => {
    const prev = [truck("trk_a", [trip("trip_1")])];
    const next = [truck("trk_a", [trip("trip_1", "dispatched")])];
    const out = stampDispatches(prev, next, { name: "Ajay" }, NOW);
    expect(out[0].trips[0]).toMatchObject({ status: "dispatched", dispatchedBy: "Ajay", dispatchedAt: NOW, serial: 1 });
  });

  it("numbers the next dispatch 2, across trucks of the same event", () => {
    const prev = [truck("trk_a", [trip("trip_1", "dispatched", { serial: 1, dispatchedBy: "Ajay", dispatchedAt: 5 })]), truck("trk_b", [trip("trip_2")])];
    const next = [prev[0], truck("trk_b", [trip("trip_2", "dispatched")])];
    expect(stampDispatches(prev, next, { name: "Krati" }, NOW)[1].trips[0]).toMatchObject({ serial: 2, dispatchedBy: "Krati" });
  });

  it("carries on after trips that left before stamping existed (they are 1..k, the new one is k+1)", () => {
    const prev = [truck("trk_a", [trip("trip_1", "dispatched"), trip("trip_2", "at-site")]), truck("trk_b", [trip("trip_3")])];
    const next = [prev[0], truck("trk_b", [trip("trip_3", "dispatched")])];
    expect(stampDispatches(prev, next, { name: "Sudhir" }, NOW)[1].trips[0].serial).toBe(3);
  });

  it("two trips leaving in one change get consecutive serials in trip order, each stamped once", () => {
    const prev = [truck("trk_a", [trip("trip_1"), trip("trip_2")])];
    const next = [truck("trk_a", [trip("trip_1", "dispatched"), trip("trip_2", "dispatched")])];
    const out = stampDispatches(prev, next, { name: "Aman" }, NOW);
    expect(out[0].trips.map((t) => t.serial)).toEqual([1, 2]);
    // stamping what was already stamped changes nothing
    expect(stampDispatches(out, out, { name: "Someone else" }, NOW + 1)).toBe(out);
  });

  it("leaves the list alone when no trip left Loading", () => {
    const prev = [truck("trk_a", [trip("trip_1")])];
    const next = [truck("trk_a", [trip("trip_1", "loading", { loads: { Floral: { "inv:x": 3 } } })])];
    expect(stampDispatches(prev, next, { name: "Ajay" }, NOW)).toBe(next);
  });

  it("a truck saved before trips existed migrates with the same trip id and is stamped when it leaves", () => {
    const prev = [{ id: "trk_old", vehicle: "DL1", driver: "R", phone: "9876543210", status: "loading", loads: {} }];
    const next = [{ id: "trk_old", vehicle: "DL1", driver: "R", phone: "9876543210", trips: [trip("trk_old_trip1", "dispatched")] }];
    expect(stampDispatches(prev, next, { name: "Anmol" }, NOW)[0].trips[0]).toMatchObject({ serial: 1, dispatchedBy: "Anmol" });
  });

  it("nextDispatchSerial counts a loading trip for nothing", () => {
    expect(nextDispatchSerial([truck("trk_a", [trip("trip_1"), trip("trip_2", "dispatched", { serial: 4 })])])).toBe(5);
    expect(nextDispatchSerial([])).toBe(1);
  });
});

describe("Challan History rows", () => {
  const eo = (id, client, trucks) => ({ id, clientName: client, date: "2026-12-06", trucks });
  // trip ids are "trip_" + Date.now() in base 36, so the order they were started in is readable from them
  const idAt = (ms) => "trip_" + ms.toString(36);

  it("carries the serial and who dispatched it, and none on a trip still loading", () => {
    const rows = challanTrips([eo("e1", "Mehak", [truck("trk_a", [
      trip(idAt(1764800000000), "dispatched", { serial: 1, dispatchedBy: "Ajay", dispatchedAt: 1764801000000 }),
      trip(idAt(1764802000000)),
    ])])]);
    const sent = rows.find((r) => r.status === "dispatched"), loading = rows.find((r) => r.status === "loading");
    expect(sent).toMatchObject({ serial: 1, dispatchedBy: "Ajay", dispatchedAt: 1764801000000 });
    expect(loading.serial).toBeNull();
  });

  it("numbers the trips that left before stamping 1..k by when they started, per event", () => {
    const rows = challanTrips([
      eo("e1", "A", [truck("trk_a", [trip(idAt(1764800000000), "dispatched"), trip(idAt(1764700000000), "returned")])]),
      eo("e2", "B", [truck("trk_b", [trip(idAt(1764600000000), "dispatched")])]),
    ]);
    const bySerial = (c) => rows.filter((r) => r.client === c).sort((a, b) => a.serial - b.serial).map((r) => [r.serial, r.status]);
    expect(bySerial("A")).toEqual([[1, "returned"], [2, "dispatched"]]);
    expect(bySerial("B")).toEqual([[1, "dispatched"]]);
    expect(rows.find((r) => r.client === "A" && r.serial === 1).dispatchedBy).toBe("");
  });

  it("the search finds a dispatch by the name of whoever sent it", () => {
    const rows = challanTrips([eo("e1", "Mehak", [truck("trk_a", [trip(idAt(1764800000000), "dispatched", { serial: 1, dispatchedBy: "Krati", dispatchedAt: 1764801000000 })])])]);
    expect(filterChallanTrips(rows, { q: "krati" })).toHaveLength(1);
    expect(filterChallanTrips(rows, { q: "someone" })).toHaveLength(0);
  });
});

describe("wiring", () => {
  const ops = fs.readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
  const tab = fs.readFileSync(new URL("../../pages/ims/ChallanHistoryTab.jsx", import.meta.url), "utf8");
  it("every save of an event's trucks goes through the stamp, with the signed-in user's name", () => {
    expect(ops).toMatch(/const who = \{ name: authUser\?\.name/);
    expect(ops).toMatch(/const stamped = stampDispatches\(eventTruckList, fn\(eventTruckList\), who\);/);
    // a shared run's dispatch reaches the other events of it (lib/ims/sharedTrucks)
    expect(ops).toMatch(/syncSharedTrips\(prev\.map\(e => e\.id === sel\.id \? \{ \.\.\.e, trucks: next \} : e\), sel\.id, eventTruckList, next, who\)/);
  });
  it("the compact Export Manpower Plan menu opens to the right, so a wrapped heading row cannot push it off the card; the Hindi screen knows 'Dispatched by'", () => {
    const exp = fs.readFileSync(new URL("../../pages/ims/ManpowerPlanExportButton.jsx", import.meta.url), "utf8");
    expect(exp).toContain('(compact ? "left-0" : "right-0")');
    expect(fs.readFileSync(new URL("./uiHindiMore.js", import.meta.url), "utf8")).toMatch(/^Dispatched by ¦ /m);
  });
  it("the list shows the serial before the client and 'Dispatched by <name>'", () => {
    expect(tab).toMatch(/r\.serial != null && <span[^>]*>\{r\.serial\}<\/span>/);
    expect(tab).toContain("Dispatched by");
    expect(tab).toContain("{r.dispatchedBy}");
  });
});
