// IMS gets a deal's department figures only once Deal Check's prices have settled, and IMS's hidden planning sync never
// saves the salesperson's Deal Check draft (owner 2026-12-27, mehak 27th Dec: every background sync wrote Furniture ₹0 /
// Lighting ₹0 to IMS and the right figures 0.7 s later, and the draft's Buying/Production items flipped 3 / none).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const dc = readFileSync(resolve(__dirname, "DealCheckOverlay.jsx"), "utf8").replace(/\r\n/g, "\n");
const app = readFileSync(resolve(__dirname, "..", "StudioApp.jsx"), "utf8").replace(/\r\n/g, "\n");

describe("Deal Check pushes to IMS only once its prices have settled", () => {
  it("the automatic department push waits for dcPriceSettled as well as the data", () => {
    expect(dc).toMatch(/if \(dcDataReady && dcPriceSettled && deptSyncRef\.current !== _sig\) \{ deptSyncRef\.current = _sig;/);
  });
  it("settled means: this deal's figures have stood still for 1.5 s with data loaded and nothing generating", () => {
    expect(dc).toMatch(/const dcPriceSettled = dcSettledFor === activeClientId;/);
    expect(dc).toMatch(/const ready = ctx\.pricingReady && dealCheckData && !ctx\.dealCheckLoading && !isFnSwitching && !dcGenerating;/);
    expect(dc).toMatch(/s\.timer = setTimeout\(\(\) => setDcSettledFor\(clientId\), 1500\);/);
    // the fingerprint is written on every render, so a settle always comes once the data is in
    expect(dc).toMatch(/dcPriceSigRef\.current = \[dcCostRollup\.grand, dcCostRollup\.grandActual/);
  });
  it("the hidden run still ends only after it has settled, leaving time for that push", () => {
    expect(dc).toMatch(/if \(!dcHeadless \|\| !dcPriceSettled \|\| dcGenerating\) return;\s+const t = setTimeout\(\(\) => finishDcHeadless\?\.\(\), 2500\);/);
  });
});

describe("IMS's hidden planning sync never saves the Deal Check draft", () => {
  it("the draft writer returns straight away inside a sweep frame", () => {
    expect(app).toMatch(/useEffect\(\(\) => \{\s+if \(!activeClientId \|\| !dcRun\) return;\s+(\/\/[^\n]*\n\s+)+if \(typeof window !== "undefined" && window\.__AMBRIA_SWEEP__\) return;\s+const allEmpty =/);
  });
});
