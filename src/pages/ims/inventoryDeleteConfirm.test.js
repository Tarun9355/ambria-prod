import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-02: after 11 platform items were deleted seconds apart on 27 Nov, a delete needs a real second step and leaves a name.
const src = readFileSync(new URL("./InventoryTab.jsx", import.meta.url), "utf8");

describe("Inventory delete - type DELETE, see what it is held for, and the delete is logged with a name", () => {
  it("the Delete button stays disabled until DELETE is typed, and the write refuses too", () => {
    expect(src).toMatch(/disabled=\{deleteTyped\.trim\(\)\.toUpperCase\(\) !== "DELETE"\}/);
    expect(src).toMatch(/if \(deleteTyped\.trim\(\)\.toUpperCase\(\) !== "DELETE"\) return;/);
    expect(src).toMatch(/Type <span[^>]*>DELETE<\/span> to confirm/);
  });
  it("the box names the item and warns when upcoming events still hold it", () => {
    expect(src).toMatch(/const deleteHeld = \(\(\) =>/);
    expect(src).toMatch(/Still blocked for <b>\{deleteHeld\.events\} upcoming event/);
  });
  it("each delete goes to user_actions with the person, item, qty and sub-category", () => {
    expect(src).toMatch(/logWrite\(authUser, "inventory\.delete", \{ targetType: "inventory", targetId: id, targetName: it\?\.name \|\| id, ok: true,/);
  });
  it("typing starts empty every time the box opens", () => {
    expect(src).toMatch(/function deleteItem\(id\) \{\s*if \(!canDelete\) return;\s*setDeleteTyped\(""\);/);
  });
});
