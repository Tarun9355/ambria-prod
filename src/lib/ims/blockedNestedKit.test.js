import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { blockedNotInSnapshot } from "./deptLoadList.js";

// Owner report 2026-12-02 (Simran): parts of a kit inside a kit read "BLOCKED · NOT IN DEAL CHECK" though the deal needs them.
const inventory = [
  { id: "vedi", name: "Crystal Vedi", cat: "Structure", subItems: [{ itemId: "mat", qty: 1 }] },
  { id: "mat", name: "Mattress", cat: "Fabric", subItems: [{ itemId: "cover", qty: 1 }, { itemId: "sheet", qty: 1 }] },
  { id: "cover", name: "Booster Cover Ivory", cat: "Fabric" },
  { id: "sheet", name: "White Bed Sheet", cat: "Fabric" },
  { id: "gul", name: "White guldavari", cat: "Fabric" },
];
const catToDept = (c) => c;
const blk = (qty) => [{ eventId: "eo1", date: "2026-12-02", qty, status: "confirmed", source: "studio-incremental" }];
// Deal Check sent the Mattress (as a part of the Vedi, filed under Fabric) with no parts of its own
const sel = { id: "eo1", deptInventory: { Fabric: [{ name: "Mattress", imsId: "mat", qty: 4, fromKit: "Crystal Vedi" }], Structure: [{ name: "Crystal Vedi", imsId: "vedi", qty: 1, isKit: true, components: [] }] } };
const blocks = { mat: blk(4), cover: blk(4), sheet: blk(4), gul: blk(225) };

describe("blockedNotInSnapshot — a kit inside a kit", () => {
  const rows = blockedNotInSnapshot("Fabric", { sel, inventory, blocks, catToDept });
  it("the inner kit's parts are still listed (they load), named with their kit", () => {
    expect(rows.find((r) => r.name === "Booster Cover Ivory")).toMatchObject({ blockedOnly: true, partOfKit: "Mattress", qty: 4 });
    expect(rows.find((r) => r.name === "White Bed Sheet")).toMatchObject({ partOfKit: "Mattress" });
  });
  it("an item no listed kit contains keeps the plain 'not in Deal Check' flag", () => {
    const g = rows.find((r) => r.name === "White guldavari");
    expect(g.blockedOnly).toBe(true);
    expect(g.partOfKit).toBeUndefined();
  });
  it("Dept Ops shows PART OF <kit> in blue instead of the amber warning; Site's Receiving says Part of <kit>", () => {
    const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");
    const site = readFileSync(new URL("../../pages/ims/SiteReceivingPanel.jsx", import.meta.url), "utf8");
    expect(ops).toMatch(/it\.blockedOnly && it\.partOfKit && <span[^>]*>PART OF \{String\(it\.partOfKit\)\.toUpperCase\(\)\}/);
    // owner ask 2026-12-05 ("mat dikhao aese"): a stray block carries no "not in Deal Check" tag / note any more - still listed
    expect(ops).not.toContain("BLOCKED · NOT IN DEAL CHECK");
    expect(site).not.toContain("not in Deal Check's list");
    expect(site).toMatch(/it\.blockedOnly && it\.partOfKit \? \[`Part of \$\{it\.partOfKit\}`\]/);
  });
});
