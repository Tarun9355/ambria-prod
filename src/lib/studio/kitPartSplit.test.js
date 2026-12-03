import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { splitKitRow } from "./kitPartSwap.js";

// Owner ask 2026-12-03: the pre-Sold gate's Fix on a short kit part (an overlay inside a Round Table, a curtain inside a drape)
// offers 🔀 Split - 10 tables become 6 with overlay A + 4 with overlay B.
const inv = [
  { id: "KIT", name: "Round Table", subItems: [{ itemId: "TOP", qty: 1 }, { itemId: "OV1", qty: 1 }] },
  { id: "TOP", name: "Table top" }, { id: "OV1", name: "Overlay Ivory" }, { id: "OV2", name: "Overlay Gold" },
];
const kit = inv[0];
const el = { invId: "KIT", name: "Round Table", qty: 10, baseQty: 5, wantedQty: 12, size: "6ft" };

describe("splitKitRow", () => {
  it("divides the kit's qty; each share's part becomes its own item; the rest of the row is kept", () => {
    const rows = splitKitRow(el, kit, "OV1", [{ imsId: "OV1", qty: 6 }, { imsId: "OV2", qty: 4 }], inv);
    expect(rows.map((r) => r.el.qty)).toEqual([6, 4]);
    expect(rows.map((r) => r.el.baseQty)).toEqual([3, 2]);
    expect(rows[0].overrides).toEqual([{ itemId: "TOP", qty: 1 }, { itemId: "OV1", qty: 1 }]);
    expect(rows[1].overrides).toEqual([{ itemId: "TOP", qty: 1 }, { itemId: "OV2", qty: 1 }]);
    expect(rows[1].el.kitOverrides).toBe(rows[1].overrides);
    expect(rows[1].el.size).toBe("6ft");
    expect("wantedQty" in rows[0].el).toBe(false);
  });
  it("null when it cannot split (one share, part not in the kit, no qty)", () => {
    expect(splitKitRow(el, kit, "OV1", [{ imsId: "OV2", qty: 10 }], inv)).toBeNull();
    expect(splitKitRow(el, kit, "NOPE", [{ imsId: "OV1", qty: 5 }, { imsId: "OV2", qty: 5 }], inv)).toBeNull();
    expect(splitKitRow({ ...el, qty: 0 }, kit, "OV1", [{ imsId: "OV1", qty: 1 }, { imsId: "OV2", qty: 1 }], inv)).toBeNull();
  });
  it("the gate's kit-part Fix passes Split to the picker and saves every row's kit edit in one go", () => {
    const s = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const fn = s.slice(s.indexOf("const openOosPicker = useCallback("), s.indexOf("const openCarpetPrefPicker"));
    expect(fn).toContain("splitQty: Number((oosZoneElsRef.current?.[f.zoneKey] || [])[f.idx]?.qty) || 0,");
    expect(fn).toContain("const rows = kit ? splitKitRow(el, kit, f.partId, alloc, imsInventory) : null;");
    expect(fn).toContain("rows.slice(1).forEach((r) => elems.push(markKitCustom(r.el)));");
    expect(fn).toContain("persistDcKitEditsNow(f.fnIdx, edits);");
    expect(s).toContain("(Array.isArray(cardKey) ? cardKey : [[cardKey, comps]]).reduce((b, [k, v]) => withKitEdit(b, fnIdx, k, v), base);");
  });
});
