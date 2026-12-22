import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Deal Check Inventory tab: "🗂️ All functions" lists every function's inventory one after another (owner 2026-12-22).
const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8");

describe("Deal Check Inventory - All functions", () => {
  it("the sidebar offers All functions on every per-function tab", () => {
    expect(dc).toContain('const ALL_FNS_TABS = ["inventory", "truss", "florals", "manpower", "production", "buying", "transport", "power"];');
    expect(dc).toContain("{ALL_FNS_TABS.includes(dcActiveTab) && (");
  });

  it("Production / Buying, Florals and Truss list every function when All is on", () => {
    expect(dc).toContain("if (!dcShowAllFns || ciFns.length < 2) return renderCiFn(activeFnIdx || 0);");
    // the whole-booking fabric / artificial-flower buys show once, not under every function
    expect(dc).toContain("{!isP && isFirst && dcFabricBuy.lines.length > 0 && (");
    expect(dc).toContain("{!isP && isFirst && dcArtFlowerBuy.lines.length > 0 && (");
    expect(dc).toContain("{renderCiFn(fi, fi === 0)}");
    const fl = readFileSync(resolve(__dirname, "tabs/DCFloralsTab.jsx"), "utf8");
    expect(fl).toContain("if (!dcShowAllFns || flFns.length < 2) return renderFlFn(activeFnIdx || 0);");
    expect(fl).toContain("readOnly={fnIdx !== activeFnIdx}"); // other functions stay read-only
    const tr = readFileSync(resolve(__dirname, "tabs/DCTrussTab.jsx"), "utf8");
    expect(tr).toContain("if (previews.length === 0 || (!dcShowAllFns && fi !== (activeFnIdx || 0))) return null;");
    expect(tr).toContain("if (fn.fnIdx === activeFnIdx) setZoneConfig("); // writes still go to the function's own build
  });

  it("the Inventory body renders per function and maps every function when All is on", () => {
    expect(dc).toContain("const renderInvFn = (fnIdx, isFirst, head = null) => {");
    expect(dc).toContain("if (!dcShowAllFns || invFns.length < 2) return renderInvFn(activeFnIdx || 0, true);");
    expect(dc).toContain("{renderInvFn(fi, fi === 0, <FnSectionHead fn={f} fi={fi} first={fi === 0} amount={dcCostRollup.byFn?.[fi]?.rental || 0} />)}");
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
    expect(dc).toContain("const isActive = fi === activeFnIdx && !(dcShowAllFns && ALL_FNS_TABS.includes(dcActiveTab));");
  });
});
