import { describe, it, expect } from "vitest";
import { searchColours } from "./LooseFabricEditor.jsx";

const opts = ["Baby Pink", "Bisleri green", "Black", "Blue Pottery", "Brown", "Maroon", "Emerald Green & Ivory", "Ivory"].map((name) => ({ name, photo: "" }));
const names = (q) => searchColours(opts, q).map((c) => c.name);

describe("loose fabric colour picker search", () => {
  it("empty query lists everything in order", () => { expect(names("")).toEqual(opts.map((o) => o.name)); expect(names("  ")).toHaveLength(opts.length); });
  it("matches any word, in any order, case-blind", () => { expect(names("pink baby")).toEqual(["Baby Pink"]); expect(names("POTT")).toEqual(["Blue Pottery"]); });
  it("exact and starts-with come first", () => { expect(names("ivory")[0]).toBe("Ivory"); });
  it("forgives a typo or skipped letters when nothing matches exactly", () => {
    expect(names("bisleri")).toContain("Bisleri green");
    expect(names("bizleri")).toContain("Bisleri green");
    expect(names("blpot")).toEqual(["Blue Pottery"]);
    expect(names("marron")).toEqual(["Maroon"]);
  });
  it("says nothing for a colour that is not there", () => { expect(names("zzzq")).toEqual([]); });
});
