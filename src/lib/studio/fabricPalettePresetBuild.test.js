import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { anchorsForPaletteByMaterial } from "./pricing";

// Owner rule 2026-12-07 ("jo select krenge wahi uthana, preset se nahi"): a deal's Fabric Palette "Ivory & Navy Blue" is also a
// Palette Catalogue preset holding Magenta. Only the colours ticked in Build count - no Magenta in Deal Check or the Setup Book.
const cat = [{ name: "Ivory & Navy Blue", anchorColours: ["Magenta", "Navy Blue", "Ivory"] }];

describe("Fabric Palette: the colours ticked, never a preset's", () => {
  it("each fabric's anchors are the ticked colours", () => {
    ["liza", "masking", "curtain"].forEach((m) => expect(anchorsForPaletteByMaterial(cat, "Ivory & Navy Blue", m)).toEqual(["Ivory", "Navy Blue"]));
  });
  it("Studio sends the palette to IMS as ticked, and Build shows it as ticked", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(app).not.toContain("expandFabricPalette");
    expect(build).toContain("const curColors = parseFabricPalette(currentStr);");
  });
});
