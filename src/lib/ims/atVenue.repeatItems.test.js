import { describe, it, expect } from "vitest";
import { atVenueOfEvent } from "./atVenue";

// Owner report 2026-11-29 (Kamal, Sunday Resort, an outdoor venue): 30 Nov Dinner, then 1 Dec Lunch with its zones set to Repeat.
// The Dinner backs the Lunch's Repeat, but only for what the Dinner actually put up.
const sel = { id: "eo1", clientId: "c1", venue: "Sunday Resort", functionsDetail: [
  { venue: "Sunday Resort", date: "2026-11-30", shift: "Dinner", elements: { stage: [{ invId: "sofa" }] } },
  { venue: "Sunday Resort", date: "2026-12-01", shift: "Lunch", zones: { lawn: { repeat: true } }, elements: { lawn: [{ invId: "sofa" }, { invId: "console" }] } },
] };

describe("Repeat backed by this booking's own earlier function", () => {
  const at = atVenueOfEvent(sel, {}, [], []);
  it("an item the earlier function had stays (when every use of it is Repeat)", () => {
    const s = { ...sel, functionsDetail: [sel.functionsDetail[0], { ...sel.functionsDetail[1], elements: { lawn: [{ invId: "sofa" }] } }] };
    // the Dinner's own sofa is fresh, so the sofa still loads once for the event
    expect(atVenueOfEvent(s, {}, [], [])({ id: "sofa", invId: "sofa", qty: 1 })).toMatchObject({ repeat: false, load: 1 });
  });
  it("an item the earlier function never had is loaded, not 'stay from before'", () => {
    expect(at({ id: "console", invId: "console", qty: 1 })).toMatchObject({ repeat: false, load: 1 });
  });
  it("another booking at the venue the day before still backs it as before", () => {
    const others = [{ id: "eo2", clientId: "c2", status: "blocked", venue: "Sunday Resort", functionsDetail: [{ venue: "Sunday Resort", date: "2026-11-30", shift: "Dinner" }] }];
    expect(atVenueOfEvent(sel, {}, [], others)({ id: "console", invId: "console", qty: 1 })).toMatchObject({ repeat: true, load: 0 });
  });
  it("no other events given: Repeat trusted as before", () => {
    expect(atVenueOfEvent(sel, {}, [])({ id: "console", invId: "console", qty: 1 })).toMatchObject({ repeat: true, load: 0 });
  });
});
