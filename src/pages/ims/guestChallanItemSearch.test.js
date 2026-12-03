import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { matchItemNames } from "./GuestChallanForm.jsx";

// Owner report 2026-12-03: the item box opened every inventory item (browser datalist, 600+ rows) before anything was typed.
describe("guest challan item search", () => {
  const names = ["2d Glass Panel", "Acrylic candle pillar", "acrylic panel", "3D Polo Panel", "Gold Chair", "Chivari Chair", "Chair Cover"];
  it("nothing until something is typed", () => {
    expect(matchItemNames(names, "")).toEqual([]);
    expect(matchItemNames(names, "  ")).toEqual([]);
  });
  it("names that start with it first, every word must match, at most 8", () => {
    expect(matchItemNames(names, "chair")).toEqual(["Chair Cover", "Gold Chair", "Chivari Chair"]);
    expect(matchItemNames(names, "acry pan")).toEqual(["acrylic panel"]);
    expect(matchItemNames(Array.from({ length: 30 }, (_, i) => `Panel ${i}`), "panel")).toHaveLength(8);
  });
  it("an exact name already typed is not offered again", () => {
    expect(matchItemNames(names, "gold chair")).toEqual([]);
  });
  it("no browser datalist any more", () => {
    const s = readFileSync(new URL("./GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(s).not.toContain("<datalist");
    expect(s).toContain("<ItemNameInput className={cell} names={names}");
  });
});

describe("guest challan item search: photos", () => {
  it("each suggestion shows its item photo (small thumbnail), or a blank tile", () => {
    const s = readFileSync(new URL("./GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(s).toContain("const p = itemPhotoOf(i);");
    expect(s).toContain('<img src={thumbUrl(photoOf(n), 40)} alt="" loading="lazy"');
    expect(s).toContain("photoOf={photoOf}");
  });
});

describe("guest challan item search: photo on hover", () => {
  it("hovering a suggestion's photo shows it big beside the list", () => {
    const s = readFileSync(new URL("./GuestChallanForm.jsx", import.meta.url), "utf8");
    expect(s).toContain("onMouseEnter={() => setZoom(n)} onMouseLeave={() => setZoom(null)}");
    expect(s).toContain('<img src={thumbUrl(zoomPhoto, 256)} alt={zoom}');
  });
});
