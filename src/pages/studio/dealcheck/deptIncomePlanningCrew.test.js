// Deal Check's Department Income panel shows each department's manpower as IMS Planning has it, so its
// figure equals IMS Dept Ops' Total income card (owner 2026-12-22, Kamal 00342: Tenting ₹1,48,452 in Deal
// Check vs ₹1,87,002 in Planning, the whole gap being crew a dept head edited in Planning).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");

// Mirror of the rollup's deptIncomeShown arithmetic.
const shown = (p, actualMp) => ({ ...p, manpower: actualMp, planManpower: p.manpower, total: p.total - p.manpower + actualMp });

describe("Department Income panel uses the Planning crew", () => {
  it("Kamal Tenting: Studio plan ₹45,750 crew, Planning ₹84,300 -> income ₹1,87,002 (IMS figure)", () => {
    const tenting = { rental: 81645, truss: 21057, manpower: 45750, total: 148452 };
    const r = shown(tenting, 84300);
    expect(r.total).toBe(187002);
    expect(r.planManpower).toBe(45750);
    expect(r.rental).toBe(81645);
  });

  it("a department whose crew was not edited is unchanged", () => {
    const furniture = { rental: 34865, manpower: 0, total: 34865 };
    expect(shown(furniture, 0).total).toBe(34865);
  });

  it("the rollup builds deptIncomeShown from deptActual's manpower and returns it", () => {
    expect(dc).toContain("const mp = crewSel ? planningCrewCost(d, aDeptOps?.[d]) : (deptActual[d] ? deptActual[d].crewManpower : (p.manpower || 0)); // crew only - Casual Labour is a cost, not income"); // crewManpower: Casual Labour stays out of income (2026-12-27)
    expect(dc).toContain("mpDelta += (planningCrewCost(d, dd) - (dept[d]?.manpower || 0));");
    expect(dc).toContain("const mpCost = (crewSel || mpEdited) ? planningCrewCost(d, dd) : planned.manpower;");
    // P&L: every department billed at the Planning crew once the snapshot is there, edited or not (owner 2026-12-22)
    expect(dc).toMatch(/if \(crewSel\) \{\n\s+mpDelta \+= \(planningCrewCost\(d, dd\) - \(dept\[d\]\?\.manpower \|\| 0\)\);/);
    expect(dc).toContain("buildDeptCrew({ sel: crewSel, dept: d, settings: crewSettings");
    // a per-shift crew count is a crew edit (IMS counts it), in both the deal-wide delta and per-department actuals
    expect(dc.split("(dd.mpWinCount && Object.keys(dd.mpWinCount).length)").length - 1).toBe(3);
    // the order Deal Check reads its crew snapshot from is expanded first (traces are stored once - lib/eoCompact)
    const app = readFileSync(resolve(__dirname, "../StudioApp.jsx"), "utf8");
    expect(app).toContain("const d = expandEoData(data?.data); setDcEoActuals(d ? {");
    expect(app).toMatch(/manpowerDetail: \(d.manpowerDetail && typeof d.manpowerDetail === "object"\) \? d.manpowerDetail : null/);
    expect(dc).toContain("deptIncomeShown[d] = { ...p, manpower: mp, planManpower: p.manpower || 0, total: (p.total || 0) - (p.manpower || 0) + mp };");
    expect(dc).toContain("effManpower, mpDelta, deptActual, deptIncomeShown,");
  });

  it("both the Dept income tab and modal read it, and label a changed crew", () => {
    const uses = dc.split("const dd = dcCostRollup.deptIncomeShown || dcCostRollup.dept || {};").length - 1;
    expect(uses).toBe(2);
    expect(dc).not.toContain("const dd = dcCostRollup.dept || {};");
    // one figure, IMS Planning's crew - no "(Studio plan ₹X)" beside it (owner 2026-12-27: "manpower mai ims wala hi dikhao")
    expect(dc.split('["👷 Manpower", cur.manpower]').length - 1).toBe(2);
    expect(dc).not.toContain("Studio plan ${f2(cur.planManpower)}");
  });

  it("the IMS sync still sends the Studio-plan income (IMS re-bases it on its own live crew)", () => {
    expect(dc).not.toMatch(/buildDeptSnapshot[^\n]*deptIncomeShown/);
  });
});
