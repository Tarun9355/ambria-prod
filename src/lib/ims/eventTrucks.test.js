import { describe, it, expect } from "vitest";
import { labelForLoadKey, truckManifest, incomingTransfersFor, hasUnmigratedLegacyTrucks, sameDayTripGroup, crossEventTripsForVehicle, crossEventPagesFor } from "./eventTrucks";

describe("labelForLoadKey", () => {
  const inventory = [{ id: "itm1", name: "Buffet Table", img: "buffet.jpg" }];

  it("resolves an 'inv:' key to the real inventory item's name and photo", () => {
    expect(labelForLoadKey("inv:itm1", inventory)).toEqual({ label: "Buffet Table", photo: "buffet.jpg", invId: "itm1" });
  });

  it("resolves a kit-component 'inv:<id>@<kit>' key by its invId alone, ignoring the kit suffix", () => {
    expect(labelForLoadKey("inv:itm1@wedding stage", inventory)).toEqual({ label: "Buffet Table", photo: "buffet.jpg", invId: "itm1" });
  });

  it("falls back to the bare invId when the item isn't in the inventory list", () => {
    expect(labelForLoadKey("inv:missing", inventory)).toEqual({ label: "missing", photo: "", invId: "missing" });
  });

  it("title-cases an 'nm:' key (an item with no inventory id, e.g. a folded fabric colour)", () => {
    expect(labelForLoadKey("nm:liza drape - ivory", inventory)).toEqual({ label: "Liza Drape - Ivory", photo: "", invId: null });
  });

  it("splits an 'nm:<name>|<photo>' key (Carpet New's own colour photo) into a clean label and the photo", () => {
    expect(labelForLoadKey("nm:carpet new|https://res.cloudinary.com/red.jpg", inventory))
      .toEqual({ label: "Carpet New", photo: "https://res.cloudinary.com/red.jpg", invId: null });
  });
});

describe("truckManifest", () => {
  it("merges every department's load lines for a truck into one list, tagged by department", () => {
    const sel = {
      trucks: [
        { id: "trk_1", vehicle: "DL1LAN2125", driver: "Suresh", loads: { Furniture: { "inv:a": 12 }, Tenting: { "inv:b": 10 } } },
      ],
    };
    const inventory = [{ id: "a", name: "Buffet Table" }, { id: "b", name: "Truss Beam" }];
    const manifest = truckManifest(sel, inventory);
    expect(manifest).toHaveLength(1);
    expect(manifest[0].truck.id).toBe("trk_1");
    expect(manifest[0].lines).toMatchObject([
      { dept: "Furniture", key: "inv:a", label: "Buffet Table", photo: "", planned: 12, extra: 0 },
      { dept: "Tenting", key: "inv:b", label: "Truss Beam", photo: "", planned: 10, extra: 0 },
    ]);
  });

  it("carries a department's overload (extra) qty alongside the planned qty for the same key", () => {
    const sel = { trucks: [{ id: "t1", loads: { Lighting: { "inv:c": 4 } }, extra: { Lighting: { "inv:c": 1 } } }] };
    const inventory = [{ id: "c", name: "Chandelier" }];
    expect(truckManifest(sel, inventory)[0].lines[0]).toMatchObject({ dept: "Lighting", key: "inv:c", label: "Chandelier", photo: "", planned: 4, extra: 1 });
  });

  it("keeps a truck with nothing loaded yet, with an empty lines array", () => {
    const sel = { trucks: [{ id: "t2", loads: {} }] };
    expect(truckManifest(sel, [])).toEqual([{ truck: sel.trucks[0], lines: [] }]);
  });

  it("includes a spares-only line (extra qty with no regular load at all)", () => {
    const sel = { trucks: [{ id: "t3", loads: {}, extra: { Furniture: { "inv:d": 2 } } }] };
    const inventory = [{ id: "d", name: "Spare Chair" }];
    expect(truckManifest(sel, inventory)[0].lines).toMatchObject([{ dept: "Furniture", key: "inv:d", label: "Spare Chair", photo: "", planned: 0, extra: 2 }]);
  });

  // Regression (owner report 2026-11-24): a truck loaded ONLY via DepartmentOpsTab.jsx's
  // addTripCustomItem (a department's own inventory pick, never matched to a Build/Deal Check row —
  // kept under trip.custom[dept], not loads/extra) used to be completely invisible to the Site
  // Receiving panel — depts was built only from loads/extra's own keys.
  it("includes custom items (trip.custom), summed into the same dept|key totals as loads/extra", () => {
    const sel = { trucks: [{ id: "t4", trips: [{ id: "trip1", custom: { Furniture: [{ id: "c1", invId: "e", name: "Extra Stool", qty: 3 }, { id: "c2", invId: "e", name: "Extra Stool", qty: 2 }] } }] }] };
    const inventory = [{ id: "e", name: "Extra Stool", img: "stool.jpg" }];
    expect(truckManifest(sel, inventory)[0].lines).toMatchObject([{ dept: "Furniture", key: "inv:e", label: "Extra Stool", photo: "stool.jpg", planned: 5, extra: 0 }]);
  });

  it("merges a custom item with a loads/extra line that happens to share the same inventory id", () => {
    const sel = { trucks: [{ id: "t5", trips: [{ id: "trip1", loads: { Furniture: { "inv:e": 4 } }, custom: { Furniture: [{ id: "c1", invId: "e", name: "Extra Stool", qty: 2 }] } }] }] };
    const inventory = [{ id: "e", name: "Extra Stool" }];
    expect(truckManifest(sel, inventory)[0].lines).toMatchObject([{ dept: "Furniture", key: "inv:e", label: "Extra Stool", photo: "", planned: 6, extra: 0 }]);
  });

  it("ignores a custom item with no invId or non-positive qty", () => {
    const sel = { trucks: [{ id: "t6", trips: [{ id: "trip1", custom: { Furniture: [{ id: "c1", name: "No id", qty: 3 }, { id: "c2", invId: "e", name: "Zero", qty: 0 }] } }] }] };
    expect(truckManifest(sel, []).find((m) => m.truck.id === "t6").lines).toEqual([]);
  });
});

describe("hasUnmigratedLegacyTrucks", () => {
  it("is false once the event has its own shared truck list, even if it's empty", () => {
    expect(hasUnmigratedLegacyTrucks({ trucks: [] })).toBe(false);
    expect(hasUnmigratedLegacyTrucks({ trucks: [{ id: "t1" }] })).toBe(false);
  });

  it("is true when trucks still live only in a department's own legacy deptOps.trucks", () => {
    expect(hasUnmigratedLegacyTrucks({ deptOps: { Furniture: { trucks: [{ id: "t1" }] } } })).toBe(true);
  });

  it("is false when neither exists", () => {
    expect(hasUnmigratedLegacyTrucks({})).toBe(false);
  });
});

describe("incomingTransfersFor", () => {
  it("collects transfer movements from other events addressed to this one", () => {
    const eventOrders = [
      { id: "eo_this" },
      { id: "eo_other", clientName: "Nikhil & Priya", deptOps: { Furniture: { movements: [{ type: "transfer", toEventId: "eo_this", name: "Takhat", qty: 1 }] } } },
      { id: "eo_unrelated", deptOps: { Furniture: { movements: [{ type: "transfer", toEventId: "eo_somewhere_else", name: "Sofa", qty: 2 }] } } },
    ];
    const out = incomingTransfersFor(eventOrders, "eo_this");
    expect(out).toEqual([{ type: "transfer", toEventId: "eo_this", name: "Takhat", qty: 1, fromEvent: "Nikhil & Priya", fromEventId: "eo_other", fromDept: "Furniture" }]);
  });

  it("returns an empty array with no id", () => {
    expect(incomingTransfersFor([{ id: "a" }], null)).toEqual([]);
  });
});

describe("sameDayTripGroup — combining one truck's same-day trips for one multi-page challan", () => {
  const mpFns = [
    { type: "Mehendi", venue: "Grand", date: "2026-12-01" },
    { type: "Haldi", venue: "Grand", date: "2026-12-02" },
    { type: "Wedding", venue: "Grand", date: "2026-12-02" },
  ];
  const mehendiTrip = { id: "t1", fnIdx: 0 };
  const haldiTrip = { id: "t2", fnIdx: 1 };
  const weddingTrip = { id: "t3", fnIdx: 2 };
  const allFnTrip = { id: "t4", fnIdx: null };
  const allTrips = [weddingTrip, mehendiTrip, allFnTrip, haldiTrip]; // deliberately out of function order

  it("groups every trip whose function shares the clicked trip's own date, in function order", () => {
    const group = sameDayTripGroup(allTrips, haldiTrip, mpFns);
    expect(group.map((t) => t.id)).toEqual(["t2", "t3", "t4"]); // Haldi, Wedding (both Dec 2), then the all-functions trip last
  });

  it("a trip on a DIFFERENT day never joins the group", () => {
    const group = sameDayTripGroup(allTrips, mehendiTrip, mpFns);
    expect(group.map((t) => t.id)).toEqual(["t1", "t4"]); // only Mehendi (Dec 1) + the all-functions trip
  });

  it("clicking an 'all functions' trip itself widens to every trip on the truck", () => {
    const group = sameDayTripGroup(allTrips, allFnTrip, mpFns);
    expect(group.map((t) => t.id)).toEqual(["t1", "t2", "t3", "t4"]);
  });

  it("a truck with only one trip that day behaves exactly as before — a group of one", () => {
    const group = sameDayTripGroup([mehendiTrip], mehendiTrip, mpFns);
    expect(group.map((t) => t.id)).toEqual(["t1"]);
  });

  it("falls back to just the clicked trip if its function has no date on record", () => {
    const noDateFns = [{ type: "Mehendi", venue: "Grand" }];
    const group = sameDayTripGroup([mehendiTrip, haldiTrip], mehendiTrip, noDateFns);
    expect(group.map((t) => t.id)).toEqual(["t1"]);
  });

  it("matches dates even when one is saved with a time part (QA agent catch, 2026-12-02)", () => {
    const messyFns = [
      { type: "Haldi", venue: "Grand", date: "2026-12-02T00:00:00Z" },
      { type: "Wedding", venue: "Grand", date: "2026-12-02" },
    ];
    const messyHaldiTrip = { id: "m1", fnIdx: 0 };
    const messyWeddingTrip = { id: "m2", fnIdx: 1 };
    const group = sameDayTripGroup([messyHaldiTrip, messyWeddingTrip], messyHaldiTrip, messyFns);
    expect(group.map((t) => t.id)).toEqual(["m1", "m2"]);
  });
});

describe("crossEventTripsForVehicle — the same physical truck shared across DIFFERENT booked deals on one day", () => {
  // Owner's own example (2026-12-02): Booking A has 3 functions (2nd/day, 2nd/night, 3rd/night);
  // Booking B has 1 function (2nd/night). Truck X (same vehicle) appears in both. Clicking it on
  // Booking A's 2nd/night function should combine with Booking A's 2nd/day function AND Booking B's
  // 2nd/night function - never Booking A's 3rd/night function (a different day).
  const bookingA = {
    id: "eoA", clientName: "Booking A", status: "sold",
    functionsDetail: [{ type: "Day event", date: "2026-12-02" }, { type: "Night event", date: "2026-12-02" }, { type: "Night event 2", date: "2026-12-03" }],
    trucks: [{ id: "truckA", vehicle: "DL 1AB 1234", driver: "Suresh", trips: [{ id: "a_t1", fnIdx: 0 }, { id: "a_t2", fnIdx: 1 }, { id: "a_t3", fnIdx: 2 }] }],
  };
  const bookingB = {
    // A REAL single-function booking's trip has no `fnIdx` at all - the "Goes to" picker only ever
    // shows with more than one function (DepartmentOpsTab.jsx), so it's never set for a one-function
    // deal. Deliberately no `fnIdx` key here, not `fnIdx: 0` - that was the gap the first version of
    // this test missed (QA agent catch, 2026-12-02): a null-fnIdx trip only means "every function of
    // its OWN booking", and this fixture pins that a single-function booking is exactly that case,
    // not a stand-in for "any day at all".
    id: "eoB", clientName: "Booking B", status: "sold",
    functionsDetail: [{ type: "Night event", date: "2026-12-02" }],
    trucks: [{ id: "truckB", vehicle: "dl1ab1234", driver: "Ramesh", trips: [{ id: "b_t1" }] }],
  };
  const eventOrders = [bookingA, bookingB];

  it("finds the same vehicle (typed differently) in a DIFFERENT sold booking, same day — even when that booking's own trip has no fnIdx set at all (a real single-function booking)", () => {
    const cross = crossEventTripsForVehicle(eventOrders, bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id)).toEqual(["eoB"]);
    expect(cross[0].trips.map((t) => t.id)).toEqual(["b_t1"]);
  });

  it("a no-fnIdx trip on a vendor truck used by a totally unrelated booking on a DIFFERENT date never leaks in (the real bug: 'all functions' only ever meant 'every function of its own booking', not 'any day')", () => {
    const unrelated = {
      id: "eoE", clientName: "Unrelated Booking (Dec 20)", status: "sold",
      functionsDetail: [{ type: "Reception", date: "2026-12-20" }],
      trucks: [{ id: "truckE", vehicle: "DL1AB1234", driver: "Someone Else", trips: [{ id: "e_t1" }] }],
    };
    const cross = crossEventTripsForVehicle([...eventOrders, unrelated], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id)).toEqual(["eoB"]); // NOT eoE — its own day is the 20th, not the 2nd
  });

  it("a legacy booking with no functionsDetail at all falls back to its own plain `.date` field", () => {
    const legacy = {
      id: "eoF", clientName: "Legacy Booking", status: "sold", date: "2026-12-02",
      trucks: [{ id: "truckF", vehicle: "DL1AB1234", trips: [{ id: "f_t1" }] }],
    };
    const legacyOtherDay = {
      id: "eoG", clientName: "Legacy Booking, Other Day", status: "sold", date: "2026-11-01",
      trucks: [{ id: "truckG", vehicle: "DL1AB1234", trips: [{ id: "g_t1" }] }],
    };
    const cross = crossEventTripsForVehicle([...eventOrders, legacy, legacyOtherDay], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id).sort()).toEqual(["eoB", "eoF"]); // eoG's own date doesn't match
  });

  it("never includes a pending/unsold booking, even with a matching vehicle and day", () => {
    const pending = { id: "eoC", clientName: "Booking C", status: "pending", functionsDetail: [{ type: "X", date: "2026-12-02" }], trucks: [{ id: "truckC", vehicle: "DL1AB1234", trips: [{ id: "c_t1", fnIdx: 0 }] }] };
    const cross = crossEventTripsForVehicle([...eventOrders, pending], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id)).toEqual(["eoB"]);
  });

  it("never matches a different vehicle number", () => {
    const other = { id: "eoD", clientName: "Booking D", status: "sold", functionsDetail: [{ type: "X", date: "2026-12-02" }], trucks: [{ id: "truckD", vehicle: "HR26XY9999", trips: [{ id: "d_t1", fnIdx: 0 }] }] };
    const cross = crossEventTripsForVehicle([...eventOrders, other], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id)).toEqual(["eoB"]);
  });

  it("excludes the event passed as excludeEoId, even if it also has a matching truck", () => {
    const cross = crossEventTripsForVehicle(eventOrders, bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.some((r) => r.eo.id === "eoA")).toBe(false);
  });

  // Owner's own call, 2026-12-02: match on the plate's LAST 4 DIGITS only, not the whole thing -
  // looser on purpose, the way people actually confirm "same truck" at a glance.
  it("matches two plates that share only their last 4 digits, even from a completely different state/series", () => {
    const sameLast4 = { id: "eoH", clientName: "Booking H", status: "sold", functionsDetail: [{ type: "X", date: "2026-12-02" }], trucks: [{ id: "truckH", vehicle: "HR 26 XY 1234", trips: [{ id: "h_t1" }] }] };
    const cross = crossEventTripsForVehicle([...eventOrders, sameLast4], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id).sort()).toEqual(["eoB", "eoH"]);
  });

  it("does NOT match a plate that is otherwise identical but differs in the last 4 digits", () => {
    const almostSame = { id: "eoI", clientName: "Booking I", status: "sold", functionsDetail: [{ type: "X", date: "2026-12-02" }], trucks: [{ id: "truckI", vehicle: "DL 1AB 5678", trips: [{ id: "i_t1" }] }] };
    const cross = crossEventTripsForVehicle([...eventOrders, almostSame], bookingA.trucks[0].vehicle, "2026-12-02", "eoA");
    expect(cross.map((r) => r.eo.id)).toEqual(["eoB"]);
  });

  it("a plate with fewer than 4 digits on record never matches anything (an empty/unreliable key, not a loose one)", () => {
    const tooShort = { id: "eoJ", clientName: "Booking J", status: "sold", functionsDetail: [{ type: "X", date: "2026-12-02" }], trucks: [{ id: "truckJ", vehicle: "DL 12", trips: [{ id: "j_t1" }] }] };
    const cross = crossEventTripsForVehicle([tooShort], "DL 12", "2026-12-02", null);
    expect(cross).toEqual([]);
  });
});

describe("crossEventPagesFor — same truck, no function picked, found by the clicked booking's own day(s)", () => {
  // Owner's own example (2026-12-02): Deal 1 has 1 function (2027-06-02). Deal 2 has 2 functions,
  // BOTH on 2027-06-02, with no "Goes to" picked for the shared truck ("All functions" selected).
  // A single-function booking's trip never has fnIdx set at all (the "Goes to" picker never shows
  // with just one function) - this must still find Deal 2 by Deal 1's own, unambiguous day.
  const deal1 = {
    id: "eo1", clientName: "Deal 1", status: "sold",
    functionsDetail: [{ type: "Reception", date: "2027-06-02", venue: "Some Venue" }],
    trucks: [{ id: "truckA", vehicle: "DL1LAJ1250", trips: [{ id: "d1_t1" }] }],
  };
  const deal2 = {
    id: "eo2", clientName: "Deal 2", status: "sold",
    functionsDetail: [{ type: "Wedding", date: "2027-06-02", venue: "Aura" }, { type: "Reception", date: "2027-06-02", venue: "ITC Grand Bharat" }],
    trucks: [{ id: "truckB", vehicle: "DL1LAJ1250", trips: [{ id: "d2_t6" }] }],
  };
  const eventOrders1 = [deal1, deal2];

  it("clicking Deal 1 (1 function, no fnIdx) finds Deal 2 (shared truck, same day)", () => {
    const cross = crossEventPagesFor(eventOrders1, deal1.trucks[0].vehicle, deal1.trucks[0].trips[0], deal1.functionsDetail, "eo1");
    expect(cross.map((r) => r.eo.id)).toEqual(["eo2"]);
    expect(cross[0]?.trip?.id).toBe("d2_t6");
  });

  it("clicking Deal 2 (2 functions, same day, no fnIdx) also finds Deal 1", () => {
    const cross = crossEventPagesFor(eventOrders1, deal2.trucks[0].vehicle, deal2.trucks[0].trips[0], deal2.functionsDetail, "eo2");
    expect(cross.map((r) => r.eo.id)).toEqual(["eo1"]);
  });

  it("a booking whose own functions span DIFFERENT days, with no fnIdx set, searches EVERY one of them", () => {
    const deal3 = {
      id: "eo3", clientName: "Deal 3", status: "sold",
      functionsDetail: [{ type: "Mehendi", date: "2026-12-01", venue: "V1" }, { type: "Wedding", date: "2026-12-02", venue: "V2" }],
      trucks: [{ id: "truckC", vehicle: "HR26AB9999", trips: [{ id: "d3_t1" }] }],
    };
    const deal4 = {
      id: "eo4", clientName: "Deal 4 (matches only the 2nd day)", status: "sold",
      functionsDetail: [{ type: "Reception", date: "2026-12-02", venue: "V3" }],
      trucks: [{ id: "truckD", vehicle: "HR26AB9999", trips: [{ id: "d4_t1" }] }],
    };
    const cross = crossEventPagesFor([deal3, deal4], deal3.trucks[0].vehicle, deal3.trucks[0].trips[0], deal3.functionsDetail, "eo3");
    expect(cross.map((r) => r.eo.id)).toEqual(["eo4"]);
  });

  it("the same other-booking trip is never duplicated even when it matches more than one of our own candidate days", () => {
    const deal3 = {
      id: "eo3", clientName: "Deal 3", status: "sold",
      functionsDetail: [{ type: "Mehendi", date: "2026-12-01", venue: "V1" }, { type: "Wedding", date: "2026-12-02", venue: "V2" }],
      trucks: [{ id: "truckC", vehicle: "HR26AB9999", trips: [{ id: "d3_t1" }] }],
    };
    const deal5 = {
      id: "eo5", clientName: "Deal 5 (2 days, both match, no fnIdx)", status: "sold",
      functionsDetail: [{ type: "A", date: "2026-12-01", venue: "VX" }, { type: "B", date: "2026-12-02", venue: "VY" }],
      trucks: [{ id: "truckE", vehicle: "HR26AB9999", trips: [{ id: "d5_t1" }] }],
    };
    const cross = crossEventPagesFor([deal3, deal5], deal3.trucks[0].vehicle, deal3.trucks[0].trips[0], deal3.functionsDetail, "eo3");
    expect(cross.map((r) => r.eo.id + "|" + r.trip.id)).toEqual(["eo5|d5_t1"]);
  });
});
