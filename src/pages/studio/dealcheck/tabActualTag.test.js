import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Owner 2026-12-27 ("ye jo total dikhata hai isme build wala hi dikhana sab and p&L mai hmesha planning wala"): the top pills show
// Build's figures - no Ops bills, no Planning crew, so the "actual" tag of QA RC-304 is gone - and Transport is the trucks sent
// once one has left (the owner's choice the same day). The P&L reads IMS Planning's figures only, never Build's.
describe("Deal Check top pills show Build's figures", () => {
  const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("reads the plan straight from the rollup - Florals, Manpower and Power are not swapped for actuals", () => {
    expect(dc).toContain("const { rental, genset, truss, gyvFixed, bufferCost, florals, transport, manpower, commissionTotal } = dcCostRollup;\n                  const power = genset;");
    expect(dc).not.toContain("const florals = hasActuals ? effFlorals : dcCostRollup.florals;");
    expect(dc).not.toContain("const manpower = mpDelta ? effManpower : dcCostRollup.manpower;");
  });
  it("Transport is the rollup's own figure: the trucks sent once one has left, the estimate before", () => {
    expect(dc).toMatch(/if \(transportSent\) \{\s+transport = transportSent\.cost;/);
    expect(dc).toContain("transport: fmtTab(transport), power: fmtTab(power),");
  });
  it("no pill carries an actual tag any more", () => {
    expect(dc).not.toContain("TAB_ACTUAL");
  });
});

describe("Deal Check P&L: Build plans the breakdown, Net profitability on Planning's figures", () => {
  const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("the cost breakdown's planned column is Build's figures (owner 2026-12-27: \"in planned column show the data from build\")", () => {
    expect(dc).toContain("const plBase = dcCostRollup.dept || {};");
    expect(dc).not.toContain("const plBase = dcCostRollup.deptIncomeShown");
  });
  it("planned and actual internal cost are Planning's: Planning crew in the plan, and Planning's figure where nothing is logged", () => {
    expect(dc).toContain("const plBasePlanned = base + mpDelta;");
    expect(dc).toContain("const plGrandActual = baseActual + Math.round(baseActual * 0.05) + Math.round(baseActual * 0.03);");
    expect(dc).not.toContain("dealHasActuals ? actualInternalCostLogged : projInternalCost");
  });
  it("the P&L tab has no Net profitability card or closing note any more (owner 2026-12-28: \"remove these sections also\")", () => {
    expect(dc).not.toContain("── NET PROFITABILITY ── Same card the GYV & Buffer tab shows");
    expect(dc).not.toContain("Each cost line pools every department's planned and actual cost");
    expect(dc).not.toContain('const profitKey = "pl:profit";');
  });
});
