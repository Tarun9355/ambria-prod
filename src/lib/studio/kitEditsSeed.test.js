import { describe, it, expect } from "vitest";
import fs from "node:fs";
import { mergeSeededKitEdits } from "./kitEditsSeed.js";

// Praveen (eo_mx7k1g3e), 4-5 Dec 2026: every open of the deal logged "Removed Cushion Pista Green / Added Cushion Ivory (part of
// Ivory Couple Couch 16)" and back, a second apart, nobody editing. The first stock reconcile of a Deal Check run counted the kits
// with their plain default parts because Build's swaps were only seeded into memory a moment later.
const PISTA = [{ pid: "p1", qty: 3, itemId: "CLO-00006" }];

describe("mergeSeededKitEdits", () => {
  it("a kit with no edit of its own takes the swap Build holds", () => {
    const out = mergeSeededKitEdits({}, { 0: { "z|Ivory Couple Couch 16|0": PISTA } });
    expect(out[0]["z|Ivory Couple Couch 16|0"]).toEqual(PISTA);
  });

  it("a real Deal Check edit on the card is never replaced", () => {
    const mine = [{ qty: 3, itemId: "CLO-00025" }];
    const base = { 0: { "z|couch|0": mine } };
    expect(mergeSeededKitEdits(base, { 0: { "z|couch|0": PISTA } })).toBe(base);
  });

  it("keeps every other card and function of the base, and does not change the base object", () => {
    const base = { 0: { a: [{ qty: 1, itemId: "X" }] }, 1: { b: [{ qty: 2, itemId: "Y" }] } };
    const copy = JSON.parse(JSON.stringify(base));
    const out = mergeSeededKitEdits(base, { 0: { c: PISTA }, 2: { d: PISTA } });
    expect(out[0].a).toEqual(base[0].a);
    expect(out[1]).toEqual(base[1]);
    expect(out[0].c).toEqual(PISTA);
    expect(out[2].d).toEqual(PISTA);
    expect(base).toEqual(copy);
  });

  it("a card explicitly reset to the kit's defaults (null) takes Build's swap, like the seeding itself", () => {
    expect(mergeSeededKitEdits({ 0: { a: null } }, { 0: { a: PISTA } })[0].a).toEqual(PISTA);
  });

  it("nothing seeded, or a seed that is not an object, hands the base back untouched", () => {
    const base = { 0: { a: PISTA } };
    expect(mergeSeededKitEdits(base, null)).toBe(base);
    expect(mergeSeededKitEdits(base, {})).toBe(base);
    expect(mergeSeededKitEdits(base, { 0: null })).toBe(base);
    expect(mergeSeededKitEdits(undefined, { 0: { a: PISTA } })[0].a).toEqual(PISTA);
    expect(mergeSeededKitEdits(null, null)).toEqual({});
  });

  it("an empty parts list is not a swap", () => {
    expect(mergeSeededKitEdits({}, { 0: { a: [] } })).toEqual({});
  });
});

describe("wiring", () => {
  const src = fs.readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("generate hands the swaps it just seeded to both stock reconciles, and the reconcile layers them over the kit edits it read", () => {
    expect(src).toContain("(seededKitEdits[fnIdx] || (seededKitEdits[fnIdx] = {}))[spec.cardKey] = spec.kitOverrides;");
    expect(src.match(/reconcileSoldInventoryBlocks\(fnsToProcess, mergedForReconcile, inventory, cli, kitEditsSeeded \? seededKitEdits : null\)/g)).toHaveLength(2);
    expect(src).toContain("async (fnsToProcess, newCards, inventoryList, cli, seededKitEdits = null) => {");
    expect(src).toContain("if (seededKitEdits) kitEditsNow = mergeSeededKitEdits(kitEditsNow, seededKitEdits);");
  });
});
