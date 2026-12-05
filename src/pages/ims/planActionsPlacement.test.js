import { describe, it, expect } from "vitest";
import fs from "node:fs";

// Planning → Dept Ops: Export Manpower Plan + Sync sit beside the month's name in the "Pick an event to plan" card
// (owner ask 2026-12-05). With an event open that card is gone, so the same two buttons stay on the department bar.
const src = fs.readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("Dept Ops: Export Manpower Plan + Sync placement", () => {
  it("is one element holding both buttons, rendered nowhere else", () => {
    const def = src.indexOf("const planActionButtons = (compact = false) => !onsiteOnly ? (");
    expect(def).toBeGreaterThan(0);
    const body = src.slice(def, src.indexOf(") : null;", def));
    expect(body).toContain("<ManpowerPlanExportButton");
    expect(body).toContain("<PlanningSyncButton");
    // the only other places the two components are rendered would be a second copy of the buttons
    expect(src.match(/<ManpowerPlanExportButton/g)).toHaveLength(1);
    expect(src.match(/<PlanningSyncButton/g).length).toBe(2); // the one here + the "Load Deal Check details" button on an event's own banner
  });

  it("sits right after the month heading in the picker card", () => {
    const h3 = src.indexOf('<h3 className="text-base font-bold text-gray-900 tracking-tight">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h3>');
    expect(h3).toBeGreaterThan(0);
    expect(src.slice(h3, h3 + 400)).toMatch(/<\/h3>\s*\{planActionButtons\(true\)\}/);
  });

  it("stays on the department bar only while an event is open", () => {
    expect(src).toContain("{sel && planActionButtons()}");
    expect(src.match(/planActionButtons\(/g)).toHaveLength(2);
  });
});
