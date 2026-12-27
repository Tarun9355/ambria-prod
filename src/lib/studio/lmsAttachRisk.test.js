import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { lmsAttachRisk, leadDates, eventOrderDates } from "./lmsAttachRisk.js";

const booked = { id: "CLI_mwg9i106", status: "booked", lmsLeadId: "00601", name: "Pranay 5th Dec" };
const eo5 = { functionsDetail: [{ type: "Reception", date: "2026-12-05" }], trucks: [
  { id: "trk_1", trips: [{ id: "a", status: "dispatched" }, { id: "b", status: "dispatched" }] },
  { id: "trk_2", trips: [{ id: "c", status: "loading" }] },
] };
const lead27 = { entryNo: "00656", functions: [{ fnDate: "2026-12-27", fnLabel: "Ring Ceremony" }] };

describe("lmsAttachRisk — a new lead about to open the same client's older booking", () => {
  it("mehak 27 Dec (#00656) opening Pranay 5 Dec (#00601) asks first, and says what was sent", () => {
    expect(lmsAttachRisk({ lead: lead27, booked, eo: eo5 })).toEqual({ oldNo: "00601", newNo: "00656", oldDates: ["2026-12-05"], newDates: ["2026-12-27"], sentTrips: 2 });
  });
  it("the booking's own lead (same number) opens it quietly", () => {
    expect(lmsAttachRisk({ lead: { ...lead27, entryNo: "00601" }, booked, eo: eo5 })).toBeNull();
  });
  it("same event under another number (lead → contract, a date in common) opens it quietly", () => {
    expect(lmsAttachRisk({ lead: { entryNo: "00700", functions: [{ fnDate: "2026-12-05" }, { fnDate: "2026-12-06" }] }, booked, eo: eo5 })).toBeNull();
  });
  it("an open (not booked) client, or a booking with no LMS number, is not this case", () => {
    expect(lmsAttachRisk({ lead: lead27, booked: { ...booked, status: "ongoing" }, eo: eo5 })).toBeNull();
    expect(lmsAttachRisk({ lead: lead27, booked: { ...booked, lmsLeadId: "" }, eo: eo5 })).toBeNull();
  });
  it("no event order yet: still asks (different number, no known common date), with 0 trips", () => {
    expect(lmsAttachRisk({ lead: lead27, booked, eo: null })).toMatchObject({ oldDates: [], sentTrips: 0 });
  });
  it("dates read from the lead's functions (or its own fnDate) and the order's functions (or its date)", () => {
    expect(leadDates({ fnDate: "2026-12-27T00:00:00" })).toEqual(["2026-12-27"]);
    expect(eventOrderDates({ date: "2026-12-05" })).toEqual(["2026-12-05"]);
  });
});

describe("wired into Studio", () => {
  const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  const ei = readFileSync(new URL("../../pages/studio/views/StudioEventInfo.jsx", import.meta.url), "utf8");
  it("loadLmsLead asks before opening the older booking, and can start a new deal instead", () => {
    expect(app).toMatch(/lmsAttachRisk\(\{ lead, booked: _booked, eo: eventOrderFor\(eventOrders, _booked\.id\) \}\)/);
    expect(app).toMatch(/const existing = opts\.forceNew \? null : \(phoneMatch \|\| null\)/);
  });
  it("Event Info confirms a date change once trucks have gone", () => {
    expect(ei).toMatch(/dealSentTrips\?\.sent > 0/);
  });
});
