import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// QA RC-304 (owner 2026-12-23): after the event the Florals / Transport / Power pills show the real Ops bills, not the plan the
// function list adds up to. They carry an "actual" tag (with the plan in its tooltip) so ₹32,910 is not read as the ₹2,25,784 plan.
describe("Deal Check top pills tag an actual figure", () => {
  const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("tags Florals only when a mandi actual stands in, Transport / Power only when Ops bills do", () => {
    expect(dc).toContain("florals: hasActuals && dcCostRollup.actualMandi > 0 ?");
    expect(dc).toContain("transport: hasActuals && dcCostRollup.transportSource ?");
    expect(dc).toContain("power: hasActuals && dcCostRollup.gensetSource ?");
  });
  it("shows the tag on the amount's own line, once the price has settled", () => {
    expect(dc).toContain('{dcPriceSettled && amount && TAB_ACTUAL[t.id] && <span title={TAB_ACTUAL[t.id]}');
    expect(dc).toContain('<span style={{display:"inline-flex",alignItems:"center",gap:4,marginTop:1}}><span className="dc-money"');
  });
});
