import { describe, it, expect, vi } from "vitest";

// Real jsPDF, no logo, no html2canvas (the browser-only half of loadPdfLibs) - and catch what would be saved.
const saved = [];
vi.mock("./deptBookPdf.js", () => ({
  loadPdfLibs: async () => {
    const m = await import("jspdf");
    const { jsPDF } = m;
    // jsPDF puts save() on each instance, so it is replaced on the instance, not by a subclass
    function Capturing(...args) { const d = new jsPDF(...args); d.save = (name) => saved.push({ name, text: d.output() }); return d; }
    return [{ jsPDF: Capturing }];
  },
  loadPdfLogosOnce: async () => ({}),
}));

const { challanLinesOfTrip, challanToolsOfTrip, downloadTripChallanPdf } = await import("./challanPdf.js");

const inventory = [{ id: "c1", name: "Chivari Chair" }, { id: "v1", name: "Glass Vase" }];
const trip = {
  id: "trip_1", status: "dispatched", fnIdx: 0,
  loads: { Furniture: { "inv:c1": 88 }, Floral: { "inv:v1": 10, "inv:x": 0 }, Tenting: { "nm:truss pillar 12ft": 7 } },
  extra: { Furniture: { "inv:c1": 4 } },
  custom: { Lighting: [{ name: "Spare Bulb", qty: 6 }] },
  tools: { Furniture: { "Hammer": 2, "Drill": 0 } },
};

describe("challanLinesOfTrip — every department's lines on one trip", () => {
  const lines = challanLinesOfTrip(trip, inventory, null);
  it("loads and spares of one key are one line; zero lines skipped", () => {
    expect(lines.find((l) => l.name === "Chivari Chair")).toMatchObject({ dept: "Furniture", qty: 88, extra: 4 });
    expect(lines.some((l) => l.qty === 0 && !l.extra)).toBe(false);
  });
  it("names from inventory, a no-id key from its own text, items added from inventory marked", () => {
    expect(lines.map((l) => l.name)).toEqual(expect.arrayContaining(["Glass Vase", "Truss Pillar 12ft", "Spare Bulb"]));
    expect(lines.find((l) => l.name === "Spare Bulb").added).toBe(true);
  });
  it("essentials", () => {
    expect(challanToolsOfTrip(trip)).toEqual([{ dept: "Furniture", name: "Hammer", qty: 2 }]);
  });
});

describe("downloadTripChallanPdf — a real PDF", () => {
  it("names the truck, trip, vehicle, where it goes, every line and the essentials", async () => {
    const eo = { id: "e1", clientName: "Kamal", functionsDetail: [{ type: "Wedding", venue: "Exotica", date: "2026-11-30" }] };
    const truck = { id: "trk_1", vehicle: "DL1LAR6642", driver: "Mantu", phone: "9876543210", trips: [trip] };
    await downloadTripChallanPdf({ eo, truck, tripId: "trip_1", truckNo: 2, tripNo: 1, inventory, trussInv: null, userName: "Bhaskar" });
    const { name, text } = saved.at(-1);
    expect(name).toBe("Challan - Combined - Truck 2 - Trip 1 - Kamal - 2026-11-30.pdf");
    for (const s of ["Truck 2 - Trip 1", "DL1LAR6642", "Mantu", "Goes to: Wedding", "Chivari Chair", "88 + 4 extra", "Glass Vase", "Spare Bulb", "added, not in Build", "Hammer"]) {
      expect(text).toContain(s);
    }
  });
  it("a trip no longer on the event says so instead of making an empty PDF", async () => {
    await expect(downloadTripChallanPdf({ eo: { id: "e" }, truck: { id: "t", trips: [] }, tripId: "gone", truckNo: 1, tripNo: 1 })).rejects.toThrow(/no longer/);
  });
});
