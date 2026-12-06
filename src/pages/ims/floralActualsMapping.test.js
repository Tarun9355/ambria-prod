import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-02: "Rajni chain actuals mein nahi aayega, hamesha inventory block mein dikhega". A Mandi Prices flower set to
// 🔗 Mapping (Rajnigandha 3ft / 2ft Ladi -> Rajni chain 4ft, Rajnitussle -> Rajni chain tussle) is reserved as that inventory item,
// never bought - an older snapshot or a row logged before 2026-11-30 must not carry it into Floral's Actuals either.
const src = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("Floral Actuals never list a \"100% inventory\" Mapping flower", () => {
  it("the keys come from Mandi Prices' Mapping flowers", () => {
    // only the "100% inventory" ones since 2026-12-06 (mapIsFull) - any other Mapping flower's real share is bought
    expect(src).toMatch(/const mandiMappingKeys = useMemo\(\(\) => new Set\(mandiCatalogue\.filter\(\(c\) => mapIsFull\(c\)\)/);
  });
  it("deriveMandiView drops them from every tab's plan and every row it shows or totals", () => {
    expect(src).toMatch(/function deriveMandiView\(deptData, fpIn, mappingKeys = null\)/);
    expect(src).toMatch(/flowers: dropMappingRows\(fpIn\.flowers, mappingKeys\)/);
    expect(src).toMatch(/const mandiRowsOfTab = \(t\) => \{ const stored = rawStoredFor\(t\); return dropMappingRows\(/);
  });
  it("every caller passes the keys - the screen, the totals billing reads and the save paths agree", () => {
    expect(src.match(/deriveMandiView\([^)]*mandiMappingKeys\)/g) || []).toHaveLength(5);
    expect(src).toMatch(/const mandiRows = dropMappingRows\(/);
  });
  it("a colour variant of a Mapping flower counts too; a reuse transfer or a swap's replacement row never does", () => {
    expect(src).toMatch(/if \(k\.startsWith\(m \+ " \("\)\) return true;/);
    expect(src).toMatch(/if \(!r \|\| r\.reuse \|\| r\.swapFor/);
  });
});
