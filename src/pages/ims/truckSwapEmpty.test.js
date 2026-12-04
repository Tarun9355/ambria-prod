import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-04: Pushpender's truck was added with nothing on it, but Lalu's truck (already a truck on the event,
// dispatched) had to go instead - the app kept forcing the first pick. And Dispatch should show the truck's details.
const s = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");
const setTruck = s.slice(s.indexOf("const setTruck = (id, patch) => {"), s.indexOf("const delTruck = async"));

describe("an empty truck can still change its vehicle", () => {
  it("picking another truck's vehicle on an EMPTY truck swaps over (removes it, next trip / open that truck)", () => {
    expect(setTruck).toContain("if (cur && !truckLoadedOf(cur)) {");
    expect(setTruck).toContain("saveEventTrucks(list => list.filter(x => x.id !== id).map(x => {");
    expect(setTruck).not.toContain("addTrip(dup.id)"); // one save, not remove + addTrip (see truckSwapEmpty.behaviour.test.js)
    expect(setTruck).toContain("setOpenTruck(dup.id);");
  });
  it("a loaded truck is still locked, and a loaded one is still refused a duplicate vehicle", () => {
    expect(setTruck.indexOf("truckDetailsLocked(cur)")).toBeLessThan(setTruck.indexOf("if (cur && !truckLoadedOf(cur)) {"));
    expect(setTruck).toContain('Use "+ Add trip" on Truck ${no} instead of a second truck.');
  });
  it("+ Add truck with an empty truck waiting says it can change vehicle", () => {
    expect(s).toContain("empty: !truckLoadedOf(roomy.t) });");
    expect(s).toContain('{truckSpaceHint.empty ? "Change its vehicle" : "Fill this truck"}');
    expect(s).toContain('"Nothing loaded yet - tap another vehicle to change this truck."');
  });
  it("Dispatch's dialog shows the truck: vehicle, driver, phone, what is on the trip, how full", () => {
    const d = s.slice(s.indexOf("the truck's own details in the dialog"), s.indexOf('setTripStatus(t.id, trip.id, "dispatched");'));
    expect(d).toContain("🚚 {t.vehicle");
    expect(d).toContain("String(t.driver");
    expect(d).toContain("📞 {t.phone}");
    expect(d).toContain("challanLinesOfTrip(trip, inventory, trussInv).length + challanToolsOfTrip(trip).length");
    expect(d).toContain("{fillPct}% full");
  });
});
