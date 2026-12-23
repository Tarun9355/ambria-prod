import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Retest 2026-12-17: Studio role permissions that existed in Admin but were never checked.
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");
const app = read("./StudioApp.jsx");
const build = read("./views/StudioBuild.jsx");
const summary = read("./views/StudioSummary.jsx");
const users = read("../ims/UsersTab.jsx");

describe("View Pricing & Costs / Export PDF/PPT (TC-1)", () => {
  it("Build hides rates, totals and the Live Estimate without View Pricing", () => {
    expect(build).toMatch(/const showCosts = typeof ctxIn\.hasPerm === "function" \? ctxIn\.hasPerm\("canViewPricing"\) : true;/);
    expect(build).toMatch(/const PRICING_TILE = showCosts &&/);
  });
  it("Summary masks every figure and drops the cost sheet without View Pricing", () => {
    expect(summary).toMatch(/const canSeePrice = typeof hasPerm === "function" \? hasPerm\("canViewPricing"\) : true;/);
    expect(summary).toMatch(/const fmt = canSeePrice \? fmtRaw : \(\) => "—";/);
    expect(summary).toMatch(/\{canSeePrice && <button className="sh-pv"/);
    expect(summary).toMatch(/\{!canSeePrice \? <div className="sh-te-amt"/);
  });
  it("the cost sheet's Excel and deck buttons need Export", () => {
    expect(summary).toMatch(/const canExport = canSeePrice && \(typeof hasPerm === "function" \? hasPerm\("canExport"\) : true\);/);
    expect(summary).toMatch(/\{canExport && <button onClick=\{csExportExcel\}/);
    expect(summary).toMatch(/\{canExport && \(\(\) => \{\s*const busy = canvaState/);
  });
});

describe("Design Studio off (TC-22)", () => {
  it("the deal builder needs the Design tab", () => {
    expect(app).toMatch(/const canDesignView = isAdmin \|\| hasStudioTab\("design"\);/);
    expect(app).toMatch(/else if \(mode === "studio" && !canDesignView && canManageAny\) setMode\("manage"\);/);
    expect(app).toMatch(/\) : !canDesignView \? \(\s*<div role="status"/);
    expect(app).toMatch(/\.\.\.\(canDesignView \? \[\["studio", "Studio"/);
  });
});

describe("Deleting a role (TC-23)", () => {
  it("is refused while anyone holds it, and takes its Tab Access with it", () => {
    expect(users).toMatch(/const deleteRole=\(r\)=>\{/);
    expect(users).toMatch(/if\(n>0\)\{ window\.alert\(/);
    expect(users).toMatch(/delete rt\[r\]; const rp=\{\.\.\.\(s\.rolePerms\|\|\{\}\)\}; delete rp\[r\];/);
    expect(users).not.toMatch(/users will need reassignment/);
  });
});
