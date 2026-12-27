import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { sentTripsSummary } from "./sentTrips.js";

describe("sentTripsSummary — trucks actually sent (challan history)", () => {
  it("counts every trip that left, and the vehicles that carried them", () => {
    const trucks = [
      { id: "trk_1", trips: [{ id: "a", status: "dispatched" }, { id: "b", status: "returned" }, { id: "c", status: "at-site" }] },
      { id: "trk_2", trips: [{ id: "d", status: "dispatched" }] },
      { id: "trk_3", trips: [{ id: "e", status: "loading" }] },
    ];
    expect(sentTripsSummary(trucks)).toEqual({ sent: 4, loading: 1, vehicles: 2 });
  });
  it("a truck saved before trips existed counts as its one trip", () => {
    expect(sentTripsSummary([{ id: "trk_old", status: "dispatched" }, { id: "trk_new" }])).toEqual({ sent: 1, loading: 1, vehicles: 1 });
  });
  it("no trucks → nothing sent", () => {
    expect(sentTripsSummary(undefined)).toEqual({ sent: 0, loading: 0, vehicles: 0 });
    expect(sentTripsSummary([null])).toEqual({ sent: 0, loading: 0, vehicles: 0 });
  });
  it("Deal Check's Transport tab shows it next to the estimate, from the deal's own event order", () => {
    const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toMatch(/sentTripsSummary\(eventOrderFor\(eventOrders, activeClientId\)\?\.trucks\)/);
    expect(dc).toMatch(/Actually sent/);
  });
});
