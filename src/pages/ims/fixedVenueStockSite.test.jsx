// The Site page shows a supervisor the standing stock at their own venues, every department's (owner ask 2026-12-07)
import { describe, it, expect } from "vitest";
import { renderToString } from "react-dom/server";
import FixedVenueStockCard from "./FixedVenueStockCard.jsx";

const inventory = [{ id: "c1", name: "Gold Chair", category: "Furniture" }, { id: "l1", name: "Chandelier", category: "Lighting" }];
const fixedVenues = [{ name: "Pushpanjali", items: [{ invId: "c1", qty: 40 }, { invId: "l1", qty: 6 }] }, { name: "Exotica", items: [{ invId: "c1", qty: 10 }] }];
const catToDept = (c) => c;

describe("📌 Fixed at your venue (Site page)", () => {
  it("every department's items, only the supervisor's venues", () => {
    const html = renderToString(<FixedVenueStockCard fixedVenues={fixedVenues} inventory={inventory} dept="all" catToDept={catToDept} settings={{}} onlyVenues={["Pushpanjali"]} title="📌 Fixed at your venue" />);
    expect(html).toContain("Fixed at your venue");
    expect(html).toContain("2 items · 1 venue"); // one text piece, so the Hindi screen finds the words whole
  });
  it("a supervisor fixed nowhere sees nothing; one department still sees only its own", () => {
    expect(renderToString(<FixedVenueStockCard fixedVenues={fixedVenues} inventory={inventory} dept="all" catToDept={catToDept} settings={{}} onlyVenues={[]} />)).toBe("");
    const html = renderToString(<FixedVenueStockCard fixedVenues={fixedVenues} inventory={inventory} dept="Lighting" catToDept={catToDept} settings={{}} />);
    expect(html).toContain("1 item · 1 venue");
  });
});
