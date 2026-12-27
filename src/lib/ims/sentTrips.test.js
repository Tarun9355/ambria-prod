import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { sentTripsSummary, transportFromSent } from "./sentTrips.js";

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

describe("transportFromSent - the transport cost follows the trucks sent (owner decision 2026-12-27)", () => {
  it("mehak: 23-truck estimate at ₹2,30,000, 9 trips sent -> ₹90,000 at the same ₹10,000 a truck", () => {
    const r = transportFromSent({ estTrucks: 23, estCost: 230000, sent: { sent: 9, loading: 0, vehicles: 8 } });
    expect(r).toMatchObject({ trips: 9, sent: 9, loading: 0, vehicles: 8, rate: 10000, cost: 90000 });
    expect(r.factor).toBeCloseTo(9 / 23);
  });
  it("a truck still loading counts as going once something has left", () => {
    expect(transportFromSent({ estTrucks: 10, estCost: 100000, sent: { sent: 2, loading: 3, vehicles: 2 } })).toMatchObject({ trips: 5, cost: 50000 });
  });
  it("the estimate stands until a trip has left, and when there is no estimate to take a rate from", () => {
    expect(transportFromSent({ estTrucks: 23, estCost: 230000, sent: { sent: 0, loading: 4, vehicles: 0 } })).toBe(null);
    expect(transportFromSent({ estTrucks: 0, estCost: 0, sent: { sent: 3, loading: 0, vehicles: 3 } })).toBe(null);
    expect(transportFromSent({ estTrucks: 5, estCost: 50000, sent: null })).toBe(null);
  });
  it("more trips than estimated raises the cost the same way", () => {
    expect(transportFromSent({ estTrucks: 4, estCost: 48000, sent: { sent: 6, loading: 0, vehicles: 5 } })).toMatchObject({ trips: 6, rate: 12000, cost: 72000 });
  });
});

describe("Deal Check uses the trips sent for the transport cost (source pins)", () => {
  const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
  it("the rollup counts the estimate, then scales transport and every share by the same factor before the department totals", () => {
    expect(dc).toMatch(/estTrucks \+= Number\(bd\?\.transport\?\.trucks\) \|\| 0;/);
    expect(dc).toMatch(/transportFromSent\(\{ estTrucks, estCost: transport, sent: sentTripsSummary\(eventOrderFor\(eventOrders, activeClientId\)\?\.trucks\) \}\)/);
    expect(dc).toMatch(/transport = transportSent\.cost;\s+byFn\.forEach\(\(b\) => \{ b\.transport \*= transportSent\.factor; \}\);\s+if \(dept\.Transport\) dept\.Transport\.transport \*= transportSent\.factor;\s+\}\s+DEPTS\.forEach\(d => \{ dept\[d\]\.total =/);
  });
  it("the client's price never reads it", () => {
    expect(dc).toMatch(/fns\.forEach\(fn => \{ clientRevenue \+= calcFunctionCost\(fn\)\.grand; \}\)/);
  });
  it("the Transport tab's summary bar shows the trips and their cost, the estimate in the foot", () => {
    expect(dc).toMatch(/label: "Trucks sent", value: tSent\.trips/);
    expect(dc).toMatch(/value: rupees\(tSent\.cost\), foot: `\$\{tSent\.trips\} × \$\{rupees\(tSent\.rate\)\}`/);
  });
  it("once a truck has left no estimate count is shown: card, note, summary bar and breakdown", () => {
    expect(dc).toMatch(/Math\.round\(tSent \? truckTotal \* tSent\.factor : truckTotal\)/);
    expect(dc).toMatch(/allFns\.length === 1 \? `\$\{tSent\.trips\} truck\$\{tSent\.trips===1\?"":"s"\} sent` : `share of \$\{tSent\.trips\} truck/);
    expect(dc).toMatch(/\{isOpen && trucks > 0 && !tSent && \(\(\) => \{/);
    expect(dc).toMatch(/\{!tSent && <span>· Estimate <b/);
    expect(dc).toMatch(/foot: `IMS Challan History\$\{/);
    expect(dc).not.toMatch(/estimate \$\{(trucks|bookingTrucks|rupees\(tEstCost\))\}/);
  });
});
