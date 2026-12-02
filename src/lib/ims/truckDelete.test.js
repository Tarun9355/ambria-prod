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
