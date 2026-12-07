// Owner ask 2026-12-07: "site wale tab mai total fabric plan bhi dikha do" - the Site page shows the event's whole fabric plan.
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { renderToString } from "react-dom/server";

const groupsRef = { current: [] };
vi.mock("../../lib/ims/eventPlans", () => ({ makeEventPlans: () => ({ fabricEntriesOf: () => [], fabricPalettesOf: () => null }) }));
vi.mock("../../lib/ims/fabricGroups", () => ({ buildFabricGroups: () => ({ groups: groupsRef.current }) }));
const { default: SiteFabricPlanCard } = await import("./SiteFabricPlanCard.jsx");

const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const sel = { id: "e1", functionsDetail: [{ date: "2026-12-11" }] };

describe("Site page: 🧵 Fabric plan card", () => {
  it("folded: the title and each fabric's total to pull", () => {
    groupsRef.current = [
      { key: "liza", label: "Liza", unit: "kg", qty: 9, pullQty: 9, zones: [], colours: [] },
      { key: "curtain", label: "Velvet Curtains", unit: "pcs", qty: 16, pullQty: 10.004, zones: [], colours: [] },
      { key: "masking", label: "Wall Masking", unit: "pcs", qty: 7, pullQty: 0, standingOnly: true, zones: [], colours: [] },
    ];
    const t = text(renderToString(<SiteFabricPlanCard sel={sel} />));
    expect(t).toContain("🧵 Fabric plan");
    expect(t).toContain("Liza 9 kg");
    expect(t).toContain("Velvet Curtains 10 pcs");
    expect(t).toContain("Wall Masking 0 pcs");
  });
  it("no fabric on the event: no card", () => {
    groupsRef.current = [];
    expect(renderToString(<SiteFabricPlanCard sel={sel} />)).toBe("");
  });
  it("sits under the Fixed at venue card, and Receiving no longer repeats the Fabric block", () => {
    const site = readFileSync(new URL("./SiteSupervisorTab.jsx", import.meta.url), "utf8");
    expect(site.indexOf("<SiteFabricPlanCard")).toBeGreaterThan(site.indexOf("<FixedVenueStockCard"));
    expect(site.indexOf("<SiteFabricPlanCard")).toBeLessThan(site.indexOf("SECTIONS.map"));
    expect(readFileSync(new URL("./SiteReceivingPanel.jsx", import.meta.url), "utf8")).not.toContain("<FabricBlock");
  });
});
