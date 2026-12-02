import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { looseFabricRows, looseFabricQty, calcZoneFabricCost } from "./pricing.js";

// owner ask 2026-12-02: the Elements panel's loose fabric and the truss card's loose fabric are two lists - both billed, never mirrored.
describe("loose fabric: Elements panel and truss card are independent lists, both billed", () => {
  const trussInv = { rates: { lizaKgRate: 100, curtainPieceRate: 200, maskingPieceRate: 50 } };
  const zc = { trT: "box", trussQty: 0, dims: { W: 10, L: 10, H: 10 }, looseFabric: [{ kind: "liza", colour: "Green", qty: 2 }], elLooseFabric: [{ kind: "liza", colour: "Ivory", qty: 3 }] };
  it("rows from both lists are read", () => {
    expect(looseFabricRows(zc).map((r) => r.colour)).toEqual(["Green", "Ivory"]);
    expect(looseFabricQty(zc).liza).toBe(5);
  });
  it("only the truss list: unchanged from before", () => {
    expect(looseFabricQty({ looseFabric: zc.looseFabric }).liza).toBe(2);
  });
  it("cost counts both lists", () => {
    const both = calcZoneFabricCost(zc, trussInv, [], "moderate");
    const truss = calcZoneFabricCost({ ...zc, elLooseFabric: undefined }, trussInv, [], "moderate");
    expect(both - truss).toBe(300);
  });
  it("Build wiring: Elements panel edits elLooseFabric, the truss Fabric card edits looseFabric", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toMatch(/<LooseFabricEditor rows=\{elLooseRowsOf\(zoneConfig\[k\]\)\}/);
    expect(build).toMatch(/<LooseFabricEditor rows=\{zc\.looseFabric\} onChange=\{\(next\)=>sZ\(\{looseFabric:next\}\)\}/);
  });
  it("the quantity box applies as it is typed, so the row's price follows the number on screen", () => {
    const ed = readFileSync(new URL("../../components/studio/LooseFabricEditor.jsx", import.meta.url), "utf8");
    const qty = ed.match(/<NumField[^\n]*updRow\(i, \{ qty: n \}\)[^\n]*/)?.[0] || "";
    expect(qty).toMatch(/blankCommit/);
    expect(qty).not.toMatch(/commitOn="blur"/);
  });
});
