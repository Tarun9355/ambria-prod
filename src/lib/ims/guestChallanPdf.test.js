import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { guestChallanVenues } from "../../pages/ims/GuestChallanForm.jsx";
import { guestChallanLines, guestChallanTotal, guestChallanProblem, rs } from "./guestChallanPdf.js";

// Owner ask 2026-12-03: a button in Planning's event picker opens a form - guest name, phone, date, then challan rows of
// item name | qty | rental price.
describe("guest rental challan", () => {
  const rows = [
    { name: " Gold Chair ", qty: "10", price: "150" },
    { name: "", qty: "", price: "" },
    { name: "Round Table", qty: "2", price: "1,200" },
  ];
  it("blank lines drop out; amount = qty × rental price", () => {
    expect(guestChallanLines(rows)).toEqual([
      { name: "Gold Chair", qty: 10, price: 150, amount: 1500 },
      { name: "Round Table", qty: 2, price: 1200, amount: 2400 },
    ]);
    expect(guestChallanTotal(rows)).toBe(3900);
    expect(rs(3900)).toBe("Rs. 3,900");
  });
  it("says what is missing before the PDF", () => {
    const ok = { guest: "Rohan", phone: "98765 43210", date: "2026-12-05", rows };
    expect(guestChallanProblem(ok)).toBe("");
    expect(guestChallanProblem({ ...ok, guest: " " })).toBe("Enter the guest's name");
    expect(guestChallanProblem({ ...ok, phone: "98765" })).toBe("Enter a 10-digit phone number");
    expect(guestChallanProblem({ ...ok, phone: "98765432101" })).toBe("Enter a 10-digit phone number");
    const form = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(form).toContain('maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\\D/g, "").slice(0, 10))}');
    expect(guestChallanProblem({ ...ok, date: "" })).toBe("Pick the date");
    expect(guestChallanProblem({ ...ok, rows: [{ name: "", qty: "", price: "" }] })).toBe("Add at least one item");
    expect(guestChallanProblem({ ...ok, rows: [{ name: "", qty: "3", price: "" }] })).toBe("Every line needs an item name");
    expect(guestChallanProblem({ ...ok, rows: [{ name: "Chair", qty: "", price: "50" }] })).toBe("Every line needs a qty");
  });
  it("venue required; truck (driver, vehicle no., sender phone) required and filled before the items (owner ask 2026-12-15)", () => {
    const ok = { guest: "Rohan", phone: "9876543210", date: "2026-12-05", venue: "Manaktala", rows, driver: "Ramesh", driverPhone: "9811100000", vehicle: "DL01AB1234", senderPhone: "9811122233" };
    expect(guestChallanProblem(ok)).toBe("");
    expect(guestChallanProblem({ ...ok, venue: " " })).toBe("Enter the venue");
    expect(guestChallanProblem({ ...ok, driver: " " })).toBe("Enter the driver's name");
    expect(guestChallanProblem({ ...ok, driverPhone: "" })).toBe("Enter the driver's 10-digit phone");
    expect(guestChallanProblem({ ...ok, driverPhone: "98111" })).toBe("Enter the driver's 10-digit phone");
    expect(guestChallanProblem({ ...ok, vehicle: "" })).toBe("Enter the vehicle no.");
    expect(guestChallanProblem({ ...ok, senderPhone: "" })).toBe("Enter the sender's 10-digit phone");
    expect(guestChallanProblem({ ...ok, senderPhone: "98765" })).toBe("Enter the sender's 10-digit phone");
    // the truck is asked before the items
    expect(guestChallanProblem({ ...ok, driver: "", rows: [] })).toBe("Enter the driver's name");
    const form = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    ["Venue{req}</span>", ">Truck</div>", "Driver name{req}</span>", "Driver phone{req}</span>", "Vehicle no.{req}</span>", "Sender phone{req}</span>"].forEach((t) => expect(form).toContain(t));
    expect(form.indexOf(">Truck</div>")).toBeLessThan(form.indexOf(">Challan</div>"));
    expect(form).toContain("const form = { guest, phone, date, shift, venue, driver, driverPhone, vehicle, senderPhone, rows };");
    // the shift is asked once the form passes it (owner ask 2026-12-18: the challan holds stock for its date + shift)
    expect(guestChallanProblem({ ...ok, shift: "" })).toBe("Pick the shift (Morning / Lunch / Sundowner / Dinner)");
    expect(guestChallanProblem({ ...ok, shift: "Lunch" })).toBe("");
  });
  it("Venue box: type and pick from the venues bookings use, with the property in front (owner ask 2026-12-15)", () => {
    const eos = [
      { venue: "Alstonia", functionsDetail: [{ venue: "Alstonia" }, { venue: "Emerald Green" }] },
      { venue: "Grand", functionsDetail: [] },
    ];
    const settings = { venueParents: JSON.stringify({ Alstonia: "Manaktala", "Emerald Green": "Manaktala", Aura: "Exotica" }) };
    expect(guestChallanVenues(eos, settings)).toEqual(["Exotica", "Exotica › Aura", "Grand", "Manaktala", "Manaktala › Alstonia", "Manaktala › Emerald Green"]);
    expect(guestChallanVenues([], null)).toEqual([]);
    const form = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(form).toContain("<ItemNameInput className={field + ring(bad.venue)} names={venues}");
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toContain("inventory={inventory} eventOrders={eventOrders} settings={settings}");
  });
  it("the button sits in the event picker header and opens the form", () => {
    const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    const head = s.slice(s.indexOf("Pick an event to plan</div>"), s.indexOf('title="Previous month"'));
    expect(head).toContain("onClick={() => setGuestChallanOpen(true)}");
    expect(head).toContain("Guest challan");
    expect(head).toContain("<GuestChallanForm open onClose={() => setGuestChallanOpen(false)}");
    const form = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    ["Guest name{req}", "Phone number{req}", "Date{req}", 'required aria-required="true"', "Item name", "Qty", "Rental price (each)"].forEach((t) => expect(form).toContain(t));
  });
});
