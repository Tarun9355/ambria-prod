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
    // Manpower shows IMS's crew alone - never "Deal Check sent ₹X" beside it (owner 2026-12-27: "manpower mai ims wala hi dikhao")
    expect(src).toContain('? "crew as in Planning" //');
    expect(src).not.toContain("Deal Check sent ${fmt");
  });
});

// Owner ask 2026-12-24: "real flower toh expense hai na yahan thodi dikhega" - real flowers are a spend (mandi bills in Actuals),
// not income: not a head in the breakdown, and taken out of Total income.
describe("IMS Dept Ops: real flowers are not income", () => {
  const src = readFileSync(resolve(__dirname, "DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("Total income leaves the real-flower budget out", () => {
    expect(src).toContain("+ liveManpower - realFloral);");
    expect(src).not.toContain('{ label: "Real flowers (mandi)", value: realFloral }');
    expect(src).not.toContain("planned buy · the real bills are in Actuals");
  });
});

// Owner ask 2026-12-24 ("price ke aage mention krdo"): the Inventory blocked tile's figure says beside it what of it is in the income
// and what is not (late changes, truck extras, the list's extra over Deal Check's rental), so the tiles can be matched to Total income.
describe("IMS Dept Ops: Inventory blocked names its parts beside the figure", () => {
  const src = readFileSync(resolve(__dirname, "DepartmentOpsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("the tile carries a note built from the income's share, late changes, truck extras and the list's extra", () => {
    expect(src).toContain("valueNote: onsiteOnly ? null : invTileNote()");
    expect(src).toContain('invInIncome: Math.round(Number(deptIncome.rental) || 0) + artTotal + ["truss", "fabric", "production", "buying"].reduce((s, h) => s + Math.round(Number(deptIncome[h]) || 0), 0),');
    expect(src).toContain("`${fmt(income.invInIncome)} in income`");
    expect(src).toContain("late changes`");
    expect(src).toContain("added on trucks`");
    expect(src).toContain("extra in list`");
    expect(src).toContain("{t.valueNote && <span");
    expect(src).toContain("{i ? \" · \" : \"\"}<span className=\"whitespace-nowrap\">{x}</span></Fragment>");
  });
});
