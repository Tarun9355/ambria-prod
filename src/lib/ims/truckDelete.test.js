import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { truckLoadedOf } from "./truckLock.js";

// Owner ask 2026-12-02: once a truck's details are in and something is loaded on it, it can't be deleted.
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("a loaded truck can't be removed", () => {
  it("delTruck refuses a loaded truck before any confirm", () => {
    const body = ops.slice(ops.indexOf("const delTruck = async"), ops.indexOf("const setTrips = "));
    expect(body).toMatch(/if \(truckLoadedOf\(eventTruckList\.find\(t => t\.id === id\)\)\) \{\s*notice\(/);
    expect(body.indexOf("truckLoadedOf")).toBeLessThan(body.indexOf("askDelete"));
  });
  it("the remove button is shut on a loaded truck", () => {
    expect(ops).toMatch(/disabled=\{!canEditPlanning \|\| loaded\}/);
  });
  it("loaded = anything on any trip", () => {
    expect(truckLoadedOf({ trips: [{ loads: {} }] })).toBe(false);
    expect(truckLoadedOf({ trips: [{ loads: { Furniture: { "inv:a": 2 } } }] })).toBe(true);
  });
});

describe("a later trip leaving takes earlier Loading trips with it (owner ask 2026-12-02)", () => {
  const src = ops.slice(ops.indexOf("const setTripStatus = (id, tripId, status) =>"), ops.indexOf("const setTripStatus = (id, tripId, status) =>") + 600);
  // run the setter's own trip map on a plain list
  const mapOf = (trips, tripId, status) => {
    const body = /return trips\.map\(([\s\S]*?)\);\s*\}\);/.exec(src)[1];
    return new Function("trips", "tripId", "status", `const at = trips.findIndex(tr => tr.id === tripId); return trips.map(${body});`)(trips, tripId, status);
  };
  it("Trip 2 dispatched: Trip 1 still at Loading becomes Dispatched", () => {
    const out = mapOf([{ id: "t1", status: "loading" }, { id: "t2", status: "loading" }], "t2", "dispatched");
    expect(out.map((t) => t.status)).toEqual(["dispatched", "dispatched"]);
  });
  it("an earlier trip already further along is left as it is", () => {
    const out = mapOf([{ id: "t1", status: "returned" }, { id: "t2", status: "loading" }], "t2", "at-site");
    expect(out.map((t) => t.status)).toEqual(["returned", "at-site"]);
  });
});

describe("one Dispatch button instead of the status dropdown (owner ask 2026-12-02)", () => {
  it("no status <select> on a trip; a Loading trip gets 🚚 Dispatch, asked once, setting it Dispatched", () => {
    expect(ops).not.toMatch(/onChange=\{e => setTripStatus\(/);
    expect(ops).toContain("🚚 Dispatch");
    const at = ops.indexOf("🚚 Dispatch");
    const btn = ops.slice(ops.lastIndexOf("<button", at), at);
    expect(btn).toMatch(/await confirm\(\{ title: `Dispatch Truck/);
    expect(btn).toContain('setTripStatus(t.id, trip.id, "dispatched")');
  });
});
