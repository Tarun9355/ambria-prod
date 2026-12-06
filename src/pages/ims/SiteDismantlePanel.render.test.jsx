import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import DismantleRoutingCard from "./DismantleRoutingCard.jsx";
import SiteDismantlePanel from "./SiteDismantlePanel.jsx";

// The shared Dismantle card and the Site page's panel render for real (owner ask 2026-12-06: Dismantle on the Site page).
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const sofa = { id: "inv_sofa", invId: "inv_sofa", name: "Sofa", qty: 10 };
const lamp = { id: "inv_lamp", invId: "inv_lamp", name: "Lamp", qty: 4 };

describe("DismantleRoutingCard", () => {
  it("the bulk actions, the manifest by destination and the movement log", () => {
    const deptData = {
      dismantlePlan: { "inv:inv_sofa": [{ type: "return", qty: 6 }, { type: "transfer", toEventId: "ev_b", qty: 4 }] },
      movements: [{ id: "m1", itemKey: "inv:inv_lamp", invId: "inv_lamp", name: "Lamp", type: "return", qty: 4, by: "Ajay" }],
    };
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa, lamp], deptData, saveDept: () => {}, eventOrders: [{ id: "ev_b", clientName: "Sharma" }], title: "Furniture", icon: "🛋️" })));
    expect(t).toContain("Furniture");
    expect(t).toContain("✓ Confirm all as planned");
    expect(t).toContain("🏬 All → warehouse");
    expect(t).toContain("🏬 Warehouse");
    expect(t).toContain("↪️ Sharma");
    expect(t).toContain("Movement log");
    expect(t).toContain("4× Lamp");
  });
  it("everything routed: no bulk actions, says so", () => {
    const t = text(renderToString(h(DismantleRoutingCard, { items: [lamp], deptData: { movements: [{ id: "m1", itemKey: "inv:inv_lamp", name: "Lamp", type: "return", qty: 4 }] }, saveDept: () => {} })));
    expect(t).not.toContain("Confirm all as planned");
    expect(t).toContain("Everything routed");
  });
  it("Dept Ops' own title when none is given; the empty line", () => {
    const t = text(renderToString(h(DismantleRoutingCard, { items: [], deptData: {}, saveDept: () => {}, emptyText: "No Fabric inventory to route." })));
    expect(t).toContain("Dismantle &amp; return routing");
    expect(t).toContain("No Fabric inventory to route.");
  });
});

describe("SiteDismantlePanel", () => {
  it("no event: nothing", () => {
    expect(renderToString(h(SiteDismantlePanel, { sel: null, eventOrders: [], setEventOrders: () => {}, inventory: [], settings: {} }))).toBe("");
  });
  it("an event with a department's movements: its card, view only without the Site edit permission", () => {
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: { Furniture: { movements: [{ id: "m1", itemKey: "inv:x", name: "Chair", type: "return", qty: 2, by: "Ajay" }] } } };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel], setEventOrders: () => {}, inventory: [], settings: {}, authUser: { id: "u", role: "Sales" } })));
    expect(t).toContain("Dismantle &amp; return");
    expect(t).toContain("Furniture");
    expect(t).toContain("2× Chair");
    expect(t).toContain("view only");
  });
});
