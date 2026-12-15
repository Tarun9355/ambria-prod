import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { truckSenderText } from "./challanPdf.js";
import { uiHindi } from "./uiHindi";

// Owner ask 2026-12-15: truck planning gets the sender's name and phone (who sends the truck), on the truck and on its challan.
describe("truck sender name + phone", () => {
  it("the challan line: typed values, or a blank to fill by hand", () => {
    expect(truckSenderText({ senderName: " Sudhir ", senderPhone: "9811122233" })).toBe("Sender: Sudhir  |  Sender phone: 9811122233");
    expect(truckSenderText({})).toBe("Sender: ______  |  Sender phone: ______");
    expect(truckSenderText(null, " | ")).toBe("Sender: ______ | Sender phone: ______");
  });
  it("Loading & dispatch: both boxes on the new-truck form and every truck card; a part-typed sender phone holds the save", () => {
    const s = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(s).toContain('const TRUCK_DETAIL_FIELDS = [["Vehicle no.", "vehicle"], ["Driver", "driver"], ["Driver phone", "phone"], ["Sender name", "senderName"], ["Sender phone", "senderPhone"]];');
    expect(s.split("{TRUCK_DETAIL_FIELDS.map(([l, k]) => {").length - 1).toBe(2);
    expect(s).toContain('sph > 0 && sph !== 10 && "Sender phone"');
    expect(s).toContain('senderName: String(d.senderName || "").trim(), senderPhone: String(d.senderPhone || "").replace(/\\D/g, "").slice(0, 10)');
    // every truck challan prints it: Dept Ops (print + PDF), the Site page (print + PDF), Challan History's PDF
    expect(s.split("truckSenderText(page.truck").length - 1).toBe(2);
    const site = readFileSync(new URL("../../pages/ims/SiteReceivingPanel.jsx", import.meta.url), "utf8");
    expect(site.split("truckSenderText(page.truck").length - 1).toBe(2);
    const pdf = readFileSync(new URL("./challanPdf.js", import.meta.url), "utf8");
    expect(pdf).toContain("pdf.text(truckSenderText(truck), M, y);");
  });
  it("Hindi labels", () => {
    expect(uiHindi("Sender name")).toBe("भेजने वाले का नाम");
    expect(uiHindi("Sender phone")).toBe("भेजने वाले का फ़ोन");
    expect(uiHindi("Driver phone")).toBe("ड्राइवर फ़ोन");
  });
});
