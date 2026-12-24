import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Owner ask 2026-12-24 (Kamal Floral, "isme pta kese chlega konsa price hai click krke breakdown dikha do"): tapping Total income
// opens the heads it is made of - rental, real flowers, artificial flowers, crew as in Planning - shut until tapped.
describe("IMS Dept Ops: Total income opens its breakdown", () => {
  const src = readFileSync(resolve(__dirname, "DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("the card is a button that toggles the breakdown, shut by default", () => {
    expect(src).toContain("const [incomeOpen, setIncomeOpen] = useState(false);");
    expect(src).toContain('<button type="button" onClick={() => setIncomeOpen(o => !o)} aria-expanded={incomeOpen} aria-controls="dept-income-breakdown"');
    expect(src).toContain("{incomeOpen && (");
  });
  it("lists the same heads the total is worked out from, any gap, and the total", () => {
    expect(src).toContain("{income.shown.map((r) => {");
    expect(src).toContain("{income.gap !== 0 && (");
    expect(src).toContain("crew as in Planning · Deal Check sent");
  });
});
