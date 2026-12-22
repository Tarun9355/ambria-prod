import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Deal Check Inventory tab: "🗂️ All functions" lists every function's inventory one after another (owner 2026-12-22).
const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8");

describe("Deal Check Inventory - All functions", () => {
  it("the sidebar offers All functions on the Inventory tab too", () => {
    expect(dc).toContain('{["inventory","manpower","transport","power"].includes(dcActiveTab) && (');
  });

  it("the Inventory body renders per function and maps every function when All is on", () => {
    expect(dc).toContain("const renderInvFn = (fnIdx, isFirst, head = null) => {");
    expect(dc).toContain("if (!dcShowAllFns || invFns.length < 2) return renderInvFn(activeFnIdx || 0, true);");
    expect(dc).toContain("{renderInvFn(fi, fi === 0, (");
  });

  it("whole-event panels show once, above the first function's header", () => {
    expect(dc.split("{isFirst && truckExtrasPanel}").length - 1).toBe(2);
    expect(dc.split("{isFirst && genBar}").length - 1).toBe(2);
  });

  it("a kit card's rental is read for its own function, not the selected one", () => {
    expect(dc).toContain("const rental = item ? effKitRental(item, fnIdx, null) : 0;");
    expect(dc).not.toContain("effKitRental(item, activeFnIdx, null)");
  });

  it("a tab without the All view still highlights the selected function", () => {
    expect(dc).toContain('const isActive = fi === activeFnIdx && !(dcShowAllFns && ["inventory","manpower","transport","power"].includes(dcActiveTab));');
  });
});
