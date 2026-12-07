import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseFabricPalette, expandFabricPalette } from "./pricing";

// Owner report 2026-12-07: a deal's Fabric Palette was the preset "Ivory & Navy Blue" whose anchor colours are Magenta,
// Navy Blue, Ivory. Build split the name and showed "Ivory, Navy Blue"; IMS's Setup Book printed Magenta too.
const cat = [{ name: "Ivory & Navy Blue", anchorColours: ["Magenta", "Navy Blue", "Ivory"] }];

describe("Build's Fabric Palette shows a preset's real colours", () => {
  it("a preset reads as its anchor colours, as IMS gets them", () => {
    expect(parseFabricPalette(expandFabricPalette(cat, "Ivory & Navy Blue")).map((c) => c.name)).toEqual(["Magenta", "Navy Blue", "Ivory"]);
  });
  it("a plain colour list is unchanged", () => {
    expect(parseFabricPalette(expandFabricPalette(cat, "Ivory, Navy Blue:L")).map((c) => c.name)).toEqual(["Ivory", "Navy Blue"]);
  });
  it("Build's dropdown expands the preset before reading it", () => {
    const src = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(src).toContain("const curColors = parseFabricPalette(expandFabricPalette(imsPaletteCatalogue, currentStr));");
  });
});
