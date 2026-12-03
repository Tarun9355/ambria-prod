import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "1ft hata do dropdown se platform height" - Build's Exact ht list starts at 1.5ft.
describe("Build's platform Exact ht dropdown", () => {
  const build = readFileSync(new URL("../../pages/studio/views/StudioBuild.jsx", import.meta.url), "utf8");
  it("offers 1.5-3ft; 1ft stays only on a floor already saved at 1ft", () => {
    expect(build).toContain("{[...(Number(zc.plHft)===1?[1]:[]),1.5,2,2.5,3].map(v=><option key={v} value={v}>{v}ft</option>)}");
    expect(build).not.toContain("{[1,1.5,2,2.5,3].map(");
  });
});
