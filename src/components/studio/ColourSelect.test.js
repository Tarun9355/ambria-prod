import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { searchColours } from "./ColourSelect.jsx";

describe("ColourSelect", () => {
  it("shares the smart search with the loose fabric picker", () => {
    const opts = ["Black", "Ivory", "Lemon Yellow", "Maroon", "Rust Orange"].map((name) => ({ name }));
    expect(searchColours(opts, "lemo").map((c) => c.name)).toEqual(["Lemon Yellow"]);
    expect(searchColours(opts, "marron").map((c) => c.name)).toEqual(["Maroon"]);
    expect(searchColours(opts, "")).toHaveLength(5);
  });
  it("Build's masking colour pickers (truss-wide and per wall) use it, not a native <select>", () => {
    const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
    expect(build).toMatch(/<ColourSelect value=\{zc\.mkColour \|\| ""\}/);
    expect(build).toMatch(/<ColourSelect small value=\{ov\?\.colour \|\| ""\}/);
    expect(build).not.toMatch(/maskingColourOptions\.map\(c=><option/);
  });
});
