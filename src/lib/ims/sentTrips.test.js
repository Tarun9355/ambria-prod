import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { sentTripsSummary, transportFromSent, transportFromPlan, withSentTransport } from "./sentTrips.js";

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
    expect(dc).toMatch(/transportFromPlan\(\{ totalTrucks: estTrucks, truckTotal: transport \}, eventOrderFor\(eventOrders, activeClientId\)\?\.trucks\)/);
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

const sentTrucks = (n, loading = 0) => [{ id: "t", trips: [...Array(n).fill(0).map((_, i) => ({ id: "s" + i, status: "dispatched" })), ...Array(loading).fill(0).map((_, i) => ({ id: "l" + i, status: "loading" }))] }];

describe("transportFromPlan - the same cost from the pushed plan (Deal Check and IMS Planning share it)", () => {
  it("rounds the estimate the way the push stores it, so both screens land on the same rupee", () => {
    const live = transportFromPlan({ totalTrucks: 22.4567, truckTotal: 229999.6 }, sentTrucks(10));
    const pushed = transportFromPlan({ totalTrucks: 22.46, truckTotal: 230000 }, sentTrucks(10));
    expect(Math.round(live.cost)).toBe(Math.round(pushed.cost));
  });
  it("nothing sent yet: the estimate stands (null)", () => {
    expect(transportFromPlan({ totalTrucks: 23, truckTotal: 230000 }, sentTrucks(0, 3))).toBe(null);
  });
});

describe("withSentTransport - IMS Planning's Transport income follows the trucks on the booking now (owner 2026-12-27)", () => {
  const plan = { totalTrucks: 23, truckTotal: 230000, byDept: {} };
  const income = { Transport: { rental: 0, transport: 90000, manpower: 5000, total: 95000 }, Furniture: { rental: 10, total: 10 } };
  it("mehak: pushed at 9 trucks, a 10th sent since - Planning shows 10 x Rs10,000 and the total moves with it", () => {
    const r = withSentTransport(income, { transportPlan: plan, trucks: sentTrucks(10) });
    expect(r.Transport).toMatchObject({ transport: 100000, manpower: 5000, total: 105000 });
    expect(r.Furniture).toBe(income.Furniture);
  });
  it("pushed before trips counted (still the estimate): the sent cost replaces it", () => {
    const est = { Transport: { transport: 230000, total: 230000 } };
    expect(withSentTransport(est, { transportPlan: plan, trucks: sentTrucks(9) }).Transport).toMatchObject({ transport: 90000, total: 90000 });
  });
  it("every trip removed again: back to the estimate", () => {
    expect(withSentTransport(income, { transportPlan: plan, trucks: [] }).Transport).toMatchObject({ transport: 230000, total: 235000 });
  });
  it("already right: the same object back; no plan or no Transport: left as pushed", () => {
    expect(withSentTransport(income, { transportPlan: plan, trucks: sentTrucks(9) })).toBe(income);
    expect(withSentTransport(income, { trucks: sentTrucks(10) })).toBe(income);
    const noT = { Furniture: { total: 1 } };
    expect(withSentTransport(noT, { transportPlan: plan, trucks: sentTrucks(10) })).toBe(noT);
    expect(withSentTransport(undefined, { transportPlan: plan })).toBe(undefined);
  });
  it("IMS Dept Ops reads it for the Planning income and the income panel (source pins)", () => {
    const ims = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ims).toMatch(/const selIncome = useMemo\(\(\) => withSentTransport\(sel\?\.deptIncome, sel\), \[sel\]\);/);
    expect(ims).toMatch(/const deptIncome = \(selIncome && selIncome\[dept\]\) \|\| null;/);
    expect(ims).toMatch(/const inc = withSentTransport\(eo\?\.deptIncome, eo\) \|\| \{\};/);
    expect(ims).not.toMatch(/sel\.deptIncome\[dept\]/);
  });
});
