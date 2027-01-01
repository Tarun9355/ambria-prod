import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Customise kit → "Search by name or sub-category to add…" (owner report 2027-01-01): at the foot of the modal the results list was cut
// off by the modal's edge, one result showing. The list now opens UP when there is no room below inside whatever clips it.
const src = readFileSync(new URL("./KitComponentsEditor.jsx", import.meta.url), "utf8");

describe("kit editor's add-a-part results open up when there is no room below", () => {
  it("measures the room below the box inside its clipping ancestors before paint", () => {
    expect(src).toContain("<div ref={addBoxRef} style={{ marginTop: 4, position: \"relative\" }}>");
    expect(src).toMatch(/useLayoutEffect\(\(\) => \{\s*const box = addBoxRef\.current;/);
    expect(src).toMatch(/\/\(auto\|scroll\|hidden\|clip\)\/\.test/);
    expect(src).toContain("const up = below < 180 && above > below;");
  });
  it("the list sits above the box when flipped, its height capped to the room", () => {
    expect(src).toContain('...(addDrop.up ? { bottom: "100%", marginBottom: 2 } : { top: "100%", marginTop: 2 })');
    expect(src).toContain("maxHeight: addDrop.max,");
  });
});
