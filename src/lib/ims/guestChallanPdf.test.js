import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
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
  it("venue + truck (driver, vehicle no., sender phone) are optional; a part-typed sender phone is flagged (owner ask 2026-12-15)", () => {
    const ok = { guest: "Rohan", phone: "9876543210", date: "2026-12-05", rows };
    expect(guestChallanProblem({ ...ok, senderPhone: "" })).toBe("");
    expect(guestChallanProblem({ ...ok, senderPhone: "9876543210" })).toBe("");
    expect(guestChallanProblem({ ...ok, senderPhone: "98765" })).toBe("Sender phone needs 10 digits (or leave it blank)");
    const form = readFileSync(new URL("../../pages/ims/GuestChallanForm.jsx", import.meta.url), "utf8");
    ["Venue</span>", ">Truck</div>", "Driver name</span>", "Vehicle no.</span>", "Sender phone</span>"].forEach((t) => expect(form).toContain(t));
    expect(form).toContain("downloadGuestChallanPdf({ guest, phone, date, venue, driver, vehicle, senderPhone, rows");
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
