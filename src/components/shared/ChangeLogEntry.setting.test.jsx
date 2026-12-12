import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ChangeLogEntry from "./ChangeLogEntry";

const text = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

describe("ChangeLogEntry - Build setup changes and Dept Ops notes", () => {
  it("a setting row shows the field, old → new, and where", () => {
    const html = renderToStaticMarkup(<ChangeLogEntry by="Ashi" when="2m ago" sub="Build change"
      items={[{ name: "Truss type", change: "setting", from: "Single U", to: "Box", fn: "Wedding · 2027-06-02", zones: ["Stage"] }]} />);
    const t = text(html);
    expect(t).toContain("Setup changed 1 item");
    expect(t).toContain("Truss type");
    expect(t).toContain("Single U → changed to Box");
    expect(t).toContain("Wedding · 2027-06-02 · Stage");
    expect(t).not.toContain("×");
  });
  it("a palette entry has its own headline", () => {
    const t = text(renderToStaticMarkup(<ChangeLogEntry by="Tarun" when="now" items={[{ name: "Wine palette", change: "palette_changed", from: "Maroon", to: "Maroon, Gold" }]} />));
    expect(t).toContain("Palette colours changed 1 item");
    expect(t).toContain("Maroon → changed to Maroon, Gold");
  });
  it("a Dept Ops edit shows its note; without one, as before", () => {
    expect(text(renderToStaticMarkup(<ChangeLogEntry title="Truss plan updated" note="Truss: Box → Single U" by="Aman" when="1h" />))).toContain("Truss plan updated 1h by Aman Truss: Box → Single U");
    expect(renderToStaticMarkup(<ChangeLogEntry title="Truss plan updated" by="Aman" when="1h" />)).not.toContain("bg-gray-50 px-3");
  });
});
