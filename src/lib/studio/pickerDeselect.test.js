import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "kits ke andar preference select krte hai toh deselect ni krne deta" - a picked tile whose stock reads 0
// and can't be made (a kit part's own pieces count against it) took no clicks, so it could not be un-picked.
const modals = readFileSync(new URL("../../pages/studio/StudioModals.jsx", import.meta.url), "utf8");

describe("the availability picker: a picked tile always un-picks", () => {
  it("only an UNpicked tile is held back for being out of stock or short", () => {
    expect(modals).toContain("if (!sel && (unpickable || blockedShort)) return;");
    expect(modals).toContain('cursor:(!sel&&(unpickable||blockedShort))?"not-allowed":"pointer"');
  });
});
