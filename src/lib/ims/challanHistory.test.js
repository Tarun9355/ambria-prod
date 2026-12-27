import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { challanTrips, filterChallanTrips, timeFromId, dayOf } from "./challanHistory.js";
import ChallanHistoryTab from "../../pages/ims/ChallanHistoryTab.jsx";

// ids the app makes: prefix + Date.now() in base 36
const at = (iso) => new Date(iso).getTime();
const tid = (p, iso) => p + at(iso).toString(36) + "abc";

const eo = (over = {}) => ({
  id: "eo_1", clientName: "Kamal", functionsDetail: [{ type: "Wedding", venue: "Exotica", date: "2026-11-30" }],
  trucks: [
    { id: tid("trk_", "2026-11-29T10:00:00"), vehicle: "DL1LAR6642", driver: "Mantu", phone: "9999999999",
      trips: [
        { id: tid("trip_", "2026-11-29T10:05:00"), status: "dispatched", fnIdx: 0, loads: { Furniture: { "inv:a": 10, "inv:b": 0 } }, extra: { Furniture: { "inv:a": 2 } }, custom: {} },
        { id: tid("trip_", "2026-11-30T08:00:00"), status: "loading", loads: {}, extra: {}, custom: { Floral: [{ name: "Vase", qty: 4 }] } },
      ] },
    { id: tid("trk_", "2026-11-28T09:00:00"), vehicle: "DL 1MB 6474 (restored)", driver: "Ram raj", loads: { Tenting: { "nm:carpet": 3 } }, status: "returned" },
  ],
  ...over,
});

describe("challanTrips — every trip of every event, one row each", () => {
  const rows = challanTrips([eo(), { id: "eo_2", clientName: "No trucks" }]);
  it("one row per trip, legacy truck (no trips array) counts as one trip", () => {
    expect(rows).toHaveLength(3);
  });
  it("Truck N is creation order (oldest = 1), same as Dept Ops", () => {
    const legacy = rows.find((r) => r.vehicle.startsWith("DL 1MB"));
    const newer = rows.find((r) => r.vehicle === "DL1LAR6642");
    expect(legacy.truckNo).toBe(1);
    expect(newer.truckNo).toBe(2);
  });
  it("day = the day the trip was started; a legacy trip uses its truck's time", () => {
    expect(rows.map((r) => r.day).sort()).toEqual(["2026-11-28", "2026-11-29", "2026-11-30"]);
  });
  it("counts lines and pieces across loads, spares and items added from inventory; skips zero lines", () => {
    const t1 = rows.find((r) => r.day === "2026-11-29");
    expect(t1).toMatchObject({ lines: 2, pieces: 12, depts: ["Furniture"], status: "dispatched", tripNo: 1, tripsOnTruck: 2, goesTo: "Wedding · Exotica" });
    expect(rows.find((r) => r.day === "2026-11-30")).toMatchObject({ lines: 1, pieces: 4, depts: ["Floral"], tripNo: 2 });
  });
  it("flags a truck brought back from the audit log", () => {
    expect(rows.find((r) => r.day === "2026-11-28").restored).toBe(true);
  });
  it("newest day first", () => {
    expect(rows[0].day).toBe("2026-11-30");
  });
});

describe("filterChallanTrips", () => {
  const rows = challanTrips([eo()]);
  it("date range is inclusive", () => {
    expect(filterChallanTrips(rows, { from: "2026-11-29", to: "2026-11-29" })).toHaveLength(1);
    expect(filterChallanTrips(rows, { from: "2026-11-28" })).toHaveLength(3);
  });
  it("finds a vehicle number however it is typed", () => {
    expect(filterChallanTrips(rows, { q: "dl 1lar 6642" })).toHaveLength(2);
    expect(filterChallanTrips(rows, { q: "1mb6474" })).toHaveLength(1);
    expect(filterChallanTrips(rows, { q: "mantu" })).toHaveLength(2);
  });
  it("status chips and hiding empty trips", () => {
    expect(filterChallanTrips(rows, { statuses: ["returned"] })).toHaveLength(1);
    const empty = challanTrips([eo({ trucks: [{ id: "trk_1", vehicle: "X", trips: [{ id: "trip_x", status: "loading" }] }] })]);
    expect(filterChallanTrips(empty, { hideEmpty: true })).toHaveLength(0);
  });
});

describe("timeFromId / dayOf", () => {
  it("reads base-36 and old decimal ids, rejects junk", () => {
    expect(timeFromId(tid("trk_", "2026-11-29T10:00:00"), /^trk_/)).toBe(at("2026-11-29T10:00:00"));
    expect(timeFromId("trk_1795356042278", /^trk_/)).toBe(1795356042278);
    expect(timeFromId("trk_1_trip1", /^trk_/)).toBe(null);
    expect(dayOf(at("2026-11-29T23:30:00"))).toBe("2026-11-29");
  });
});

describe("ChallanHistoryTab renders and wires up", () => {
  it("renders the list with only Download PDF per trip (owner ask 2026-12-02: no Open truck)", () => {
    // the list opens on the last 7 days: pin "today" beside the fixture's trips (29-30 Nov), or the test breaks a week later
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-01T12:00:00"));
    let html; try { html = renderToString(h(ChallanHistoryTab, { eventOrders: [eo()] })); } finally { vi.useRealTimers(); }
    expect(html).toContain("Challan History");
    expect(html).toContain("Download PDF");
    expect(html).not.toContain("Open in Dept Ops");
    expect(html).not.toContain("Open truck");
  });
  it("lives in Dept Ops' truck section only - no Planning tab of its own (owner ask 2026-12-02: 'upar se hata do')", () => {
    const planning = readFileSync(new URL("../../pages/ims/PlanningTab.jsx", import.meta.url), "utf8");
    const access = readFileSync(new URL("./tabAccess.js", import.meta.url), "utf8");
    expect(planning).not.toMatch(/id: "challans"/);
    expect(access).not.toMatch(/id: "challans"/);
  });
});

describe("Dept Ops' own 📜 Challan History tab (owner ask 2026-12-02: beside Going / Dismantle)", () => {
  it("scoped to one event, every date by default, only dispatched trips (owner ask 2026-12-02), download only", () => {
    const other = { ...eo(), id: "eo_other", clientName: "Someone Else" };
    const html = renderToString(h(ChallanHistoryTab, { eventOrders: [eo(), other], eventId: "eo_1" }));
    expect(html).toContain("Kamal");
    expect(html).not.toContain("Someone Else");
    expect(html).not.toContain("Open truck");
    // its 3 trips less the one still loading (2); the other event's left out
    expect(html.match(/⬇ Download PDF/g)).toHaveLength(2);
    expect(html).not.toContain("Show empty trips"); // no filters inside one event
  });
  it("inside one event a dispatched trip with nothing loaded still shows (owner report 2026-12-02)", () => {
    const one = eo({ trucks: [{ id: "trk_9", vehicle: "DL 9", driver: "X", trips: [{ id: "trip_9", status: "dispatched", loads: {}, extra: {}, custom: {} }] }] });
    const html = renderToString(h(ChallanHistoryTab, { eventOrders: [one], eventId: one.id }));
    expect(html).toContain("Nothing loaded");
    expect(html.match(/⬇ Download PDF/g)).toHaveLength(1);
  });
  it("Dept Ops offers the tab beside Going / Dismantle and mounts it for the open event", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/\["challans", "📜", "Challans", "Challan History"\]/);
    expect(ops).toMatch(/modal === "challans" && sel && \(\s*<ChallanHistoryTab eventOrders=\{eventOrders\} eventId=\{sel\.id\}/);
    expect(ops).toMatch(/also: \["dism", "challans"\]/);
  });
});

describe("a trip's Goes to has an All functions chip (owner ask 2026-12-02)", () => {
  it("All functions sets the trip back to every function (fnIdx null) and is lit when none is picked", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    // "All" is its own state (fnAll), not "nothing picked" - which shows no load list on a multi-function booking
    // tripAllFns: picked All (fnAll), or nothing picked on a booking whose functions are all at one venue (owner ask 2026-12-11)
    expect(ops).toMatch(/const tripAllFns = \(trip\) => tripFnOf\(trip\) == null && \(!!trip\?\.fnAll \|\| oneVenueMultiFn\);/);
    expect(ops).toMatch(/const allOn = tripAllFns\(trip\);/);
    expect(ops).toMatch(/setTripFn\(t\.id, trip\.id, null, true\);/);
    expect(ops).toMatch(/const needsFn = multiFnTrucks && !tripHasLoads && tripFi == null && !tripAllFns\(trip\);/);
    expect(ops).toMatch(/fnAll: fi == null && all \? true : undefined/);
  });
});

describe("👁 View: one dispatched trip, read-only (owner ask 2026-12-02)", () => {
  it("Challan History offers View beside Download PDF", () => {
    const html = renderToString(h(ChallanHistoryTab, { eventOrders: [eo()], eventId: "eo_1" }));
    expect(html).toContain("👁 View");
    expect(html.match(/👁 View/g)).toHaveLength(html.match(/⬇ Download PDF/g).length);
  });
  it("the View shows the truck, where it went and every line with its extra - and nothing to edit", async () => {
    const { default: ChallanTripView } = await import("../../pages/ims/ChallanTripView.jsx");
    const row = challanTrips([eo()]).find((r) => r.vehicle === "DL1LAR6642" && r.status === "dispatched");
    const inventory = [{ id: "a", name: "Gold Chair", img: "https://res.cloudinary.com/dy9wfqhry/image/upload/v1/chair.jpg" }];
    const html = renderToString(h(ChallanTripView, { row, eventOrders: [eo()], inventory, onClose: () => {}, onDownload: () => {} })).replace(/<!-- -->/g, "");
    expect(html).toContain("DL1LAR6642");
    expect(html).toContain("Goes to: Wedding · Exotica · 2026-11-30");
    expect(html).toContain("Gold Chair");
    expect(html).toContain("+2 extra");
    expect(html).toContain("View only");
    expect(html).toContain("chair.jpg"); // the item's photo (owner ask 2026-12-02)
    expect(html).not.toMatch(/<input|<select|<textarea/);
  });
  it("a trip no longer on the event says so", async () => {
    const { default: ChallanTripView } = await import("../../pages/ims/ChallanTripView.jsx");
    const html = renderToString(h(ChallanTripView, { row: { eoId: "eo_1", truckId: "gone", tripId: "x", truckNo: 9 }, eventOrders: [eo()], onClose: () => {} }));
    expect(html).toContain("no longer on the event");
  });
});

describe("challan pieces are rounded (owner report 2026-12-27: 1559.9999999999998 pcs)", () => {
  it("float loads add up to a clean figure", async () => {
    const { challanTrips } = await import("./challanHistory.js");
    const trucks = [{ id: "trk_1", trips: [{ id: "trip_1", status: "dispatched", loads: { Floral: { "inv:a": 0.1, "inv:b": 0.2, "inv:c": 1559.7 } } }] }];
    const [row] = challanTrips([{ id: "eo_x", clientName: "X", trucks, functionsDetail: [{ date: "2026-12-27" }] }]);
    expect(row.pieces).toBe(1560);
  });
});
