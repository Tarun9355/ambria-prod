import { describe, it, expect } from "vitest";
import { labelForLoadKey, truckManifest, incomingTransfersFor, hasUnmigratedLegacyTrucks, sameDayTripGroup } from "./eventTrucks";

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
    expect(manifest[0].lines).toEqual([
      { dept: "Furniture", key: "inv:a", label: "Buffet Table", photo: "", planned: 12, extra: 0 },
      { dept: "Tenting", key: "inv:b", label: "Truss Beam", photo: "", planned: 10, extra: 0 },
    ]);
  });

  it("carries a department's overload (extra) qty alongside the planned qty for the same key", () => {
    const sel = { trucks: [{ id: "t1", loads: { Lighting: { "inv:c": 4 } }, extra: { Lighting: { "inv:c": 1 } } }] };
    const inventory = [{ id: "c", name: "Chandelier" }];
    expect(truckManifest(sel, inventory)[0].lines[0]).toEqual({ dept: "Lighting", key: "inv:c", label: "Chandelier", photo: "", planned: 4, extra: 1 });
  });

  it("keeps a truck with nothing loaded yet, with an empty lines array", () => {
    const sel = { trucks: [{ id: "t2", loads: {} }] };
    expect(truckManifest(sel, [])).toEqual([{ truck: sel.trucks[0], lines: [] }]);
  });

  it("includes a spares-only line (extra qty with no regular load at all)", () => {
    const sel = { trucks: [{ id: "t3", loads: {}, extra: { Furniture: { "inv:d": 2 } } }] };
    const inventory = [{ id: "d", name: "Spare Chair" }];
    expect(truckManifest(sel, inventory)[0].lines).toEqual([{ dept: "Furniture", key: "inv:d", label: "Spare Chair", photo: "", planned: 0, extra: 2 }]);
  });

  // Regression (owner report 2026-11-24): a truck loaded ONLY via DepartmentOpsTab.jsx's
  // addTripCustomItem (a department's own inventory pick, never matched to a Build/Deal Check row —
  // kept under trip.custom[dept], not loads/extra) used to be completely invisible to the Site
  // Receiving panel — depts was built only from loads/extra's own keys.
  it("includes custom items (trip.custom), summed into the same dept|key totals as loads/extra", () => {
    const sel = { trucks: [{ id: "t4", trips: [{ id: "trip1", custom: { Furniture: [{ id: "c1", invId: "e", name: "Extra Stool", qty: 3 }, { id: "c2", invId: "e", name: "Extra Stool", qty: 2 }] } }] }] };
    const inventory = [{ id: "e", name: "Extra Stool", img: "stool.jpg" }];
    expect(truckManifest(sel, inventory)[0].lines).toEqual([{ dept: "Furniture", key: "inv:e", label: "Extra Stool", photo: "stool.jpg", planned: 5, extra: 0 }]);
  });

  it("merges a custom item with a loads/extra line that happens to share the same inventory id", () => {
    const sel = { trucks: [{ id: "t5", trips: [{ id: "trip1", loads: { Furniture: { "inv:e": 4 } }, custom: { Furniture: [{ id: "c1", invId: "e", name: "Extra Stool", qty: 2 }] } }] }] };
    const inventory = [{ id: "e", name: "Extra Stool" }];
    expect(truckManifest(sel, inventory)[0].lines).toEqual([{ dept: "Furniture", key: "inv:e", label: "Extra Stool", photo: "", planned: 6, extra: 0 }]);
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
    expect(out).toEqual([{ type: "transfer", toEventId: "eo_this", name: "Takhat", qty: 1, fromEvent: "Nikhil & Priya", fromDept: "Furniture" }]);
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
