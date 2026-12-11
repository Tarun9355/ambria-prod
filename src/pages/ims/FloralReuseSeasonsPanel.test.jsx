// Admin → Mandi Prices → ♻️ Flower reuse % (month-wise): what the panel shows for a saved setting (owner ask 2026-12-11).
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import FloralReuseSeasonsPanel from "./FloralReuseSeasonsPanel.jsx";

const html = (floralReuseSeasons) => renderToString(<FloralReuseSeasonsPanel settings={{ floralReuseSeasons }} setSettings={() => {}} />)
  .replace(/<!-- -->/g, "");

describe("FloralReuseSeasonsPanel", () => {
  it("nothing saved: one chip, all year at 80%, no Reset", () => {
    const h = html(undefined);
    expect(h).toContain("Jan – Dec <b");
    expect(h).toMatch(/Jan – Dec <b[^>]*>80%<\/b>/);
    expect(h).not.toContain("Reset all");
  });
  it("summer low: the months grouped by %, changed ones in amber, Reset shown", () => {
    const h = html({ byMonth: { 4: 30, 5: 30, 6: 30, 7: 0 } });
    expect(h).toMatch(/Jan – Mar <b[^>]*>80%/);
    expect(h).toMatch(/Apr – Jun <b[^>]*>30%/);
    expect(h).toMatch(/>Jul <b[^>]*>0%/);
    expect(h).toMatch(/Aug – Dec <b[^>]*>80%/);
    expect((h.match(/bg-amber-50/g) || []).length).toBe(2);
    expect(h).toContain("Reset all to 80%");
  });
  it("the range setter starts on Apr – Jun", () => {
    expect(html(undefined)).toContain("Apply to Apr – Jun (3 months)");
  });
  it("a setting saved as a JSON string reads the same", () => {
    expect(html(JSON.stringify({ byMonth: { 5: 10 } }))).toMatch(/>May <b[^>]*>10%/);
  });
});
