import { describe, it, expect } from "vitest";
import { normVenue } from "../ims/fixedVenues.js";
import { matchFlowerPattern } from "../ims/flowerHelpers.js";
import { maxRepaintCostInSubcat } from "./paint.js";
import { venueGroupOf, slotGroup } from "../ims/shiftWindows.js";

// Build typing perf (2026-12-13): these helpers now cache. The answers must be the ones the plain scans gave.
describe("cached helpers give the same answers", () => {
  it("normVenue: same output on repeat calls", () => {
    for (let i = 0; i < 2; i++) {
      expect(normVenue("Ambria Pushpanjali.")).toBe("pushpanjali");
      expect(normVenue("  AURA ")).toBe("aura");
      expect(normVenue(null)).toBe("");
    }
  });

  it("matchFlowerPattern: sub-category first, then exact name, first match wins, list changes are seen", () => {
    const a = { id: 1, sub: "Flower Pot  Small", name: "X" };
    const b = { id: 2, sub: "flower pot small", name: "Y" };
    const c = { id: 3, name: "Round Pot" };
    const list = [a, b, c];
    expect(matchFlowerPattern({ subCat: "Flower Pot Small" }, list)).toBe(a);
    expect(matchFlowerPattern({ subCat: "Other", name: "round  pot" }, list)).toBe(c);
    expect(matchFlowerPattern({ subCat: "Other", name: "Nope" }, list)).toBe(null);
    expect(matchFlowerPattern({ name: "" }, list)).toBe(null);
    const d = { id: 4, sub: "Hanging" };
    list.push(d); // a list grown in place is re-indexed
    expect(matchFlowerPattern({ subcategory: "hanging" }, list)).toBe(d);
    expect(matchFlowerPattern({ subCat: "x" }, [])).toBe(null);
    expect(matchFlowerPattern({ subCat: "x" }, null)).toBe(null);
  });

  it("maxRepaintCostInSubcat: highest paint cost in the sub-category, else the fallback", () => {
    const inv = [
      { subCat: "Chair", paintCost: 300 },
      { subcategory: " chair ", paintCost: 450 },
      { sub: "Table", paintCost: 0 },
    ];
    expect(maxRepaintCostInSubcat("CHAIR", inv, 400)).toBe(450);
    expect(maxRepaintCostInSubcat("Table", inv, 400)).toBe(400);
    expect(maxRepaintCostInSubcat("Sofa", inv, 99)).toBe(99);
    expect(maxRepaintCostInSubcat("", inv, 7)).toBe(7);
    inv.push({ subCat: "Sofa", paintCost: 120 });
    expect(maxRepaintCostInSubcat("sofa", inv, 99)).toBe(120);
  });

  it("venueGroupOf / slotGroup: follow a changed venueParents setting", () => {
    const s1 = { venueParents: JSON.stringify({ Aura: "Exotica", Poolside: "Exotica" }) };
    expect(venueGroupOf("aura", s1)).toBe("exotica");
    expect(slotGroup({ venue: "aura", venues: ["aura", "poolside"] }, s1)).toBe("exotica");
    const s2 = { venueParents: { Aura: "Grand" } };
    expect(venueGroupOf("aura", s2)).toBe("grand");
    expect(slotGroup({ venue: "poolside" }, s2)).toBe("poolside");
    expect(venueGroupOf("aura", {})).toBe("aura");
    expect(venueGroupOf("aura", { venueParents: "not json" })).toBe("aura");
  });
});
