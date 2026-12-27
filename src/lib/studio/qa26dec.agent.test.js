import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// QA 26 Dec 2026 fixes, pinned at source level (both are display-only).
const dc = readFileSync(new URL("../../pages/studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
const pick = readFileSync(new URL("../../components/studio/FabricColourPick.jsx", import.meta.url), "utf8");

describe("RC-298 — Transport tiles reconcile to the truck count", () => {
  it("each function shows department share + round-up (+ buffer) = its trucks", () => {
    expect(dc).toMatch(/rounded up to whole trucks/);
    expect(dc).toMatch(/const roundUp = Math\.max\(0, itemWhole - itemShare\)/);
    expect(dc).toMatch(/const itemWhole = Number\(tr\?\.itemTrucks\) \|\| 0/);
  });
  it("the booking's Trucks figure explains itself", () => {
    expect(dc).toMatch(/sumRoundUp \+= Math\.max\(0, \(Number\(t\?\.itemTrucks\) \|\| 0\) - share\)/);
    expect(dc).toMatch(/sumBuf \+= Number\(t\?\.bufferTrucks\) \|\| 0/);
    expect(dc).toMatch(/dept \+ \$\{sumRoundUp\.toFixed\(2\)\} round-up/);
  });
});

describe("RC-312 — truss colour picker tags colours with no IMS stock", () => {
  it("a colour with no Old/New kg or pieces shows No stock", () => {
    expect(pick).toMatch(/stockKgNew/);
    expect(pick).toMatch(/stockPiecesNew/);
    expect(pick).toMatch(/\{!c\.held && <span[^>]*>No stock<\/span>\}/);
  });
});
