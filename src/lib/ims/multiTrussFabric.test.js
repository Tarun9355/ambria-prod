import { describe, it, expect } from "vitest";
import { makeEventPlans } from "./eventPlans.js";
import { buildFabricGroups } from "./fabricGroups.js";
import { INIT_TRUSS_INV } from "./constants.js";
import { zoneDimLabel } from "../studio/zoneDims.js";

// owner report 2026-12-04 (Anushka, 5 Dec): a zone with two trusses showed the first truss's size with the second truss's working, and the
// first truss (Truss Qty 0, its Liza picked in Build) had no fabric in the material calculation.
const trussInv = INIT_TRUSS_INV;
const first = { trT: "box", dims: { W: 12, L: 10, H: 10 }, trussQty: 0, lizaAllocation: [{ colour: "Ivory", qty: 20 }] };
const second = { trT: "box", dims: { W: 20, L: 8, H: 12 }, trussQty: 1, lizaAllocation: [{ colour: "Rani", qty: 30 }] };
const sel = { functionsDetail: [{ type: "Wedding", enabledEls: { stage: true }, zones: { stage: { ...first, extraTrussRows: [second] } } }] };

describe("a zone with two trusses, the first at Truss Qty 0", () => {
  const entries = makeEventPlans({ sel, trussInv }).fabricEntriesOf();
  it("both trusses reach the Fabric block, in order, each with its own fabric", () => {
    expect(entries.map((e) => e.ri)).toEqual([0, 1]);
    expect(entries[0].fab.lizaKg).toBeGreaterThan(0);   // the Qty-0 truss's Liza wrap is still material to send
    expect(entries[1].fab.lizaKg).toBeGreaterThan(0);
    expect(entries[0].fab.lizaKg).not.toBe(entries[1].fab.lizaKg);
    expect(entries[1].zLabel).toMatch(/truss #2/);
  });
  it("the truss plan (frames to build) still leaves the Qty-0 truss out", () => {
    expect(makeEventPlans({ sel, trussInv }).trussPlanOf().map((e) => e.ri)).toEqual([1]);
  });
  it("the Fabric block shows each truss as its own zone with its own size and colour", () => {
    const g = buildFabricGroups({ entries, lines: [], stock: {} }).groups.find((x) => /liza/i.test(x.key || x.name || ""));
    const zones = [...g.zones].sort((x, y) => x.name.localeCompare(y.name)); // the block lists the bigger quantity first
    expect(zones).toHaveLength(2);
    expect(zones[0].name).toMatch(/truss #1/);
    expect(zones[1].name).toMatch(/truss #2/);
    expect(zones[0].dims).not.toBe(zones[1].dims);
    expect(zones[0].qty).toBeGreaterThan(0);
    expect(zones[1].qty).toBeGreaterThan(0);
  });
});

describe("zoneDimLabel with two trusses", () => {
  it("each truss's size, named", () => {
    expect(zoneDimLabel({ dims: first.dims, extraTrussRows: [second] })).toBe("Truss 1: 12 × 10 × 10 ft · Truss 2: 20 × 8 × 12 ft");
  });
  it("one sized truss among two: just that one, unnamed", () => {
    expect(zoneDimLabel({ dims: {}, extraTrussRows: [second] })).toBe("20 × 8 × 12 ft");
  });
});

// Wiring: two trusses of one zone share fi|zoneKey and differ only in name, so every list of zones is keyed with the name too
// (test agent, 2026-12-04: duplicate React keys in the Fabric block), and the Setup Book's chip line folds them back into one chip a kind.
import { readFileSync } from "node:fs";
describe("two-truss zones: keys and chips", () => {
  const block = readFileSync(new URL("../../pages/ims/FabricBlock.jsx", import.meta.url), "utf8");
  const book = readFileSync(new URL("./deptBookHtml.js", import.meta.url), "utf8");
  it("the Fabric block keys each zone card and share bar by zone and truss name", () => {
    expect(block).not.toMatch(/key=\{`\$\{z\.fi\}\|\$\{z\.zoneKey\}`\}/);
    expect((block.match(/key=\{`\$\{z\.fi\}\|\$\{z\.zoneKey\}\|\$\{z\.name\}`\}/g) || []).length).toBeGreaterThanOrEqual(2); // + the colour detail's zone list (2026-12-05)
  });
  it("the Setup Book's fabric chips fold a zone's trusses into one chip per kind", () => {
    expect(book).toMatch(/const prev = list\.find\(\(x\) => x\.k === label\)/);
  });
});
