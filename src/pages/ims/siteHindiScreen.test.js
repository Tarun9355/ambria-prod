import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// owner report 2026-12-04: Site Supervisors tapped Hindi on the Site page and the screen stayed English (the toggle there only turned the PDF).
describe("Site page: the EN | हिं toggle turns the screen Hindi too", () => {
  const tab = readFileSync(new URL("./SiteSupervisorTab.jsx", import.meta.url), "utf8");
  const btn = readFileSync(new URL("./SitePdfButton.jsx", import.meta.url), "utf8");
  it("the page runs the Hindi rewrite and marks its screens as Hindi scope", () => {
    expect(tab).toMatch(/useHindiDom\(pdfLang === "hi"\)/);
    expect((tab.match(/data-hi-scope/g) || []).length).toBeGreaterThanOrEqual(2); // the event view and the event picker
  });
  it("the page owns the language and hands it to the PDF button", () => {
    expect(tab).toMatch(/lang=\{pdfLang\} onLangChange=\{setPdfLang\}/);
    expect(btn).toMatch(/const pdfLang = lang \?\? ownLang/);
    expect(btn).toMatch(/if \(onLangChange\) \{ onLangChange\(v\); return; \}/);
  });
  it("uses the same remembered key as Dept Ops", () => {
    expect(tab).toMatch(/SITE_LANG_KEY = "ims\.deptOps\.pdfLang"/);
  });
});
