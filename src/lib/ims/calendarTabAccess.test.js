import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { canOpenCalendarTab } from "./constants.js";

// owner ask 2026-12-02: the Calendar tab was Pratik only; Tarun and Bhaskar get it too.
describe("Calendar tab access", () => {
  it("Pratik, Tarun and Bhaskar can open it", () => {
    expect(canOpenCalendarTab({ id: "U4D9FE99348", username: "pratik" })).toBe(true);
    expect(canOpenCalendarTab({ id: "U84ED1E8439", username: "tarun" })).toBe(true);
    expect(canOpenCalendarTab({ id: "UXXXXXXXXXX", username: "Bhaskar" })).toBe(true);
  });
  it("nobody else, Admin included; Pratiksha is a different person", () => {
    expect(canOpenCalendarTab({ id: "UB460880EB8", username: "pratiksha", role: "Admin" })).toBe(false);
    expect(canOpenCalendarTab({ id: "UC364AACB52", username: "anmol" })).toBe(false);
    expect(canOpenCalendarTab(null)).toBe(false);
  });
  it("IMS.jsx strips the tab through this check", () => {
    const ims = readFileSync(new URL("../../pages/ims/IMS.jsx", import.meta.url), "utf8");
    expect(ims).toMatch(/if \(!canOpenCalendarTab\(user\)\)/);
  });
});
