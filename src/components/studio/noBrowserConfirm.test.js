import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-09: "website ka khudka model banao browser nhi" - Studio asks in the app's own dialog (useConfirm),
// never the browser's "localhost:5173 says" box.
const read = (rel) => readFileSync(new URL(rel, import.meta.url), "utf8");
describe("Studio confirms in the app's own dialog", () => {
  it("Remove layout, Reset manpower, AI batch tagging, Reset / Delete zone", () => {
    [read("./LayoutUpload.jsx"), read("../../pages/studio/dealcheck/tabs/DCManpowerTab.jsx"), read("../../pages/studio/manage/ManageSettings.jsx")].forEach((src) => {
      expect(src).not.toMatch(/window\.confirm\(|[^a-zA-Z.]confirm\("/);
      expect(src).toContain("useConfirm()");
      expect(src).toContain("{confirmDialog}");
    });
  });
  it("the layout dialog sits above the full-screen layout viewer", () => {
    const src = read("./LayoutUpload.jsx");
    expect(src).toContain('title: "Remove this function\'s layout?"');
    expect(Number(src.match(/ABOVE_VIEWER = (\d+)/)[1])).toBeGreaterThan(2147483000);
    expect(src).not.toMatch(/[^a-zA-Z.]alert\(/);
  });
});
