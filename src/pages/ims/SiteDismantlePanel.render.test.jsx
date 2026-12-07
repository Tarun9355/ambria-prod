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
  it("compact (the Site page): one header row - name, what is left, the two bulk actions - and the body folded", () => {
    const deptData = { dismantlePlan: {}, movements: [] };
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa, lamp], deptData, saveDept: () => {}, title: "Floral", compact: true })));
    expect(t).toContain("Floral");
    expect(t).toContain("2 items left to route");
    expect(t).toContain("✓ Confirm as planned");
    expect(t).toContain("🏬 All → warehouse");
    expect(t).not.toContain("Confirm the dept head");
    expect(t).not.toContain("🏬 Warehouse");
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
    expect(t).toContain("📜 Challan history"); // all routed: the challans tab, no department tiles (owner ask 2026-12-07)
    expect(t).not.toContain("2× Chair");
    expect(t).not.toContain("Loading manifest");
    expect(t).toContain("view only");
  });
});

describe("view only (no Site edit permission)", () => {
  it("the department still opens and lists; the actions are off", () => {
    const deptData = { movements: [] };
    const t = renderToString(h(DismantleRoutingCard, { items: [sofa], deptData, saveDept: () => {}, title: "Floral", compact: true, readOnly: true }));
    expect(t).not.toContain("Confirm as planned");
    expect(t).toMatch(/aria-expanded="false"/); // the header toggle is a live button, not inside a disabled fieldset
    expect(t).not.toMatch(/<fieldset disabled[^>]*>[\s\S]*aria-expanded/);
  });
});

describe("the Site page's cards (owner ask 2026-12-06: Planning's Dismantle plan photo-card look)", () => {
  it("compact: each destination's items are a grid of photo cards, the lists open by default", async () => {
    const src = (await import("node:fs")).readFileSync(new URL("./DismantleRoutingCard.jsx", import.meta.url), "utf8");
    expect(src).toContain('const open = compact ? manOpen[g.key] !== false : !!manOpen[g.key];');
    expect(src).toMatch(/compact \? \([\s\S]{0,400}grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4/);
    expect(src).toContain("×{qty}</span>");
  });
});

describe("the Site page's department tiles (owner ask 2026-12-06: \"inko bhi cards mai dikhao\")", () => {
  it("each department is a tile with its count and Open; nothing is listed until one is opened", () => {
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: { Furniture: { movements: [{ id: "m1", itemKey: "inv:x", name: "Chair", type: "return", qty: 2 }] }, Fabric: { movements: [{ id: "m2", itemKey: "inv:y", name: "Drape", type: "return", qty: 1 }] } } };
    // something still to go to the production house for each, so the page opens on that tab (all routed opens on 📜 Challan history)
    sel.trucks = [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 2 }], Fabric: [{ invId: "inv_drape", name: "Drape", qty: 1 }] } }] }];
    const html = renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }, { id: "inv_drape", name: "Drape" }], settings: {}, authUser: { id: "u", role: "Admin" } }));
    expect(html).toContain("grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3");
    const t = text(html);
    expect(t).toContain("Furniture"); expect(t).toContain("Fabric");
    expect(t.match(/Open/g)?.length).toBeGreaterThanOrEqual(2);
    expect(t).not.toContain("· loading list");
  });
  it("bodyOnly: no header of its own, the loading list shown straight away", () => {
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa], deptData: { movements: [] }, saveDept: () => {}, title: "Floral", compact: true, bodyOnly: true })));
    expect(t).not.toContain("Confirm as planned");
    expect(t).toContain("🏬 Warehouse");
    expect(t).toContain("Sofa");
  });
});

describe("the Site page's destination tabs (owner ask 2026-12-06: \"tabs site 1 site 2 ... jitni bhi sites hongi\")", () => {
  it("one tab per place things go, production house first; the first tab's departments shown", () => {
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: {
      Furniture: { dismantlePlan: { "inv:truckx:inv_sofa": [{ type: "return", qty: 6 }, { type: "transfer", toEventId: "ev_b", qty: 4 }] } },
    }, trucks: [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 10 }] } }] }] };
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
    const html = renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }], settings: {}, authUser: { id: "u", role: "Admin" } }));
    expect(html).toContain('role="tablist"');
    const t = text(html);
    expect(t).toContain("🏭 Production house");
    expect(t).toContain("↪️ Sharma");
    expect(t.indexOf("🏭 Production house")).toBeLessThan(t.indexOf("↪️ Sharma"));
    expect(t).toContain("1 going to 🏭 Production house");
  });
  it("the card shows only the picked destination's list", () => {
    const deptData = { dismantlePlan: { "inv:inv_sofa": [{ type: "return", qty: 6 }, { type: "transfer", toEventId: "ev_b", qty: 4 }] }, movements: [] };
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa], deptData, saveDept: () => {}, eventOrders: [{ id: "ev_b", clientName: "Sharma" }], compact: true, bodyOnly: true, destKey: "transfer:ev_b" })));
    expect(t).toContain("↪️ Sharma");
    expect(t).not.toContain("🏬 Warehouse");
  });
});

describe("undo a bulk action (owner report 2026-12-06: All → warehouse by mistake)", () => {
  it("the movement log offers Undo all for rows logged together", () => {
    const deptData = { movements: [
      { id: "a", itemKey: "inv:inv_sofa", name: "Sofa", type: "return", qty: 10, at: 111, by: "Ajay" },
      { id: "b", itemKey: "inv:inv_lamp", name: "Lamp", type: "return", qty: 4, at: 111, by: "Ajay" },
      { id: "c", itemKey: "inv:x", name: "Rug", type: "return", qty: 1, at: 222, by: "Ajay" },
    ] };
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa, lamp], deptData, saveDept: () => {}, compact: true, bodyOnly: true })));
    expect(t).toContain("2 items → production house");
    expect(t.match(/Undo all/g)?.length).toBe(1);
  });
  it("a department fully routed still has a place: the 📜 Challan history tab (was ✓ Routed)", () => {
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: { Furniture: { movements: [{ id: "m1", itemKey: "inv:x", name: "Chair", type: "return", qty: 2, at: 1 }] } } };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel], setEventOrders: () => {}, inventory: [], settings: {}, authUser: { id: "u", role: "Admin" } })));
    expect(t).toContain("📜 Challan history");
    expect(t).toContain("No truck dispatched yet");
    expect(t).not.toContain("open to see or undo"); // the challans only - no department tiles here
  });
});

describe("bulk actions ask first (owner ask 2026-12-06: \"confirmation modal khulna chaiye\")", () => {
  it("the dialog says how many items / pieces go where; neither button saves straight away", async () => {
    const { bulkConfirmOpts } = await import("./DismantleRoutingCard.jsx");
    const wh = bulkConfirmOpts("Furniture", [{ itemKey: "inv:a", type: "return", qty: 3 }, { itemKey: "inv:b", type: "return", qty: 2 }], "warehouse");
    expect(wh.title).toContain("Furniture");
    expect(wh.body).toContain("2 items (5 pc)");
    expect(wh.danger).toBe(false);
    const pl = bulkConfirmOpts("Floral", [{ itemKey: "inv:a", type: "return", qty: 3 }, { itemKey: "inv:a", type: "transfer", toEventName: "Sharma", qty: 1 }], "planned");
    expect(pl.body).toContain("1 item (4 pc)");
    expect(pl.body).toContain("🏭 Production house: 3 pc · ↪️ Sharma: 1 pc");
    const src = (await import("node:fs")).readFileSync(new URL("./SiteDismantlePanel.jsx", import.meta.url), "utf8");
    expect(src).not.toMatch(/onClick=\{\(\) => log\(/);
    expect(src.match(/askBulk\(d, /g)?.length).toBe(2);
  });
});

describe("every site added in Planning gets a tab (owner ask 2026-12-06: \"site 1,2,3 kyu ni dikhra\")", () => {
  it("a site with nothing on it yet still shows, with a 0", () => {
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" }, evC = { id: "ev_c", clientName: "Verma", date: "2026-12-14" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: {
      Furniture: { dismantleSites: [{ id: "ev_b", name: "Sharma" }, { id: "ev_c", name: "Verma" }] },
    }, trucks: [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 10 }] } }] }] };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB, evC], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }], settings: {}, authUser: { id: "u", role: "Admin" } })));
    expect(t).toContain("🏭 Production house");
    expect(t).toContain("↪️ Sharma");
    expect(t).toContain("↪️ Verma");
  });
});

describe("review fixes before ship (2026-12-06)", () => {
  const read = async (f) => (await import("node:fs")).readFileSync(new URL(f, import.meta.url), "utf8");
  it("after a confirm dialog the write rebuilds from the latest movements, not the list at the tap", async () => {
    const card = await read("./DismantleRoutingCard.jsx");
    expect(card).toContain("saveDept({ movements: [...movRef.current, ...rows] });");
    expect(card).toContain("logMovements(build(movRef.current))");
    expect(card).toContain("saveDept({ movements: cur.filter((m) => m.at !== b.at) });");
    const panel = await read("./SiteDismantlePanel.jsx");
    expect(panel).toContain("const mv = latestMv(dept), fresh = build(mv);");
    expect(panel.indexOf("useRef(perDept)")).toBeLessThan(panel.lastIndexOf("if (!sel) return null;"));
  });
  it("changing repair / broken clears a typed go-now count; the Undo bar belongs to its event", async () => {
    expect(await read("./DismantleRoutingCard.jsx")).toMatch(/Math\.max\(0, cap - other\)\); delete cur\.go;/);
    expect(await read("./SiteDismantlePanel.jsx")).toContain("lastBulk && lastBulk.selId === sel.id && canEdit");
  });
  it("everything routed: the page opens on 📜 Challan history, not an empty site tab", () => {
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: { Furniture: { dismantleSites: [{ id: "ev_b", name: "Sharma" }], movements: [{ id: "m1", itemKey: "inv:x", name: "Chair", type: "transfer", toEventId: "ev_b", qty: 2, at: 5 }] } } };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB], setEventOrders: () => {}, inventory: [], settings: {}, authUser: { id: "u", role: "Admin" } })));
    expect(t).toContain("No truck dispatched yet");
    expect(t).not.toContain("Nothing planned for");
  });
});

describe("go-now count: − / + and typing (owner ask 2026-12-07)", () => {
  it("each card's count has a minus, a typed box and a plus", () => {
    const deptData = { dismantlePlan: {}, movements: [] };
    const html = renderToString(h(DismantleRoutingCard, { items: [sofa], deptData, saveDept: () => {}, compact: true, bodyOnly: true }));
    expect(html).toContain('aria-label="One less Sofa"');
    expect(html).toContain('aria-label="How many Sofa go now"');
    expect(html).toContain('aria-label="One more Sofa"');
  });
});

describe("a site tab opens straight on the loading list (owner ask 2026-12-07)", () => {
  it("no department tile to tap: the list for that site is there", () => {
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: {
      Furniture: { dismantlePlan: { "inv:truckx:inv_sofa": [{ type: "transfer", toEventId: "ev_b", qty: 10 }] } },
    }, trucks: [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 10 }] } }] }] };
    const html = renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }], settings: {}, authUser: { id: "u", role: "Admin" } }));
    const t = text(html);
    expect(t).toContain("Trucks to Sharma");
    expect(t).toContain("1 item still to load");
    expect(t).toContain("10 to load"); // no truck yet: what is still to go, every department's
    expect(t).not.toContain("Confirm as planned"); // no tile
    expect(t).not.toContain("Load on which truck"); // loaded on the truck card now, as Dept Ops → Trucks
  });
  it("a truck still loading: one row per item, X of Y loaded, the on-this-truck box", () => {
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: {
      Furniture: { dismantlePlan: { "inv:truckx:inv_sofa": [{ type: "transfer", toEventId: "ev_b", qty: 10 }] },
        movements: [{ id: "m1", itemKey: "inv:truckx:inv_sofa", name: "Sofa", type: "transfer", toEventId: "ev_b", qty: 4, at: 5, truckId: "xt_1" }] },
    }, trucks: [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 10 }] } }] }],
      transferTrucks: [{ id: "xt_1", toEventId: "ev_b", toEventName: "Sharma", vehicle: "DL1LAN1814", driver: "Lalu", phone: "", status: "loading" }] };
    const html = renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }], settings: {}, authUser: { id: "u", role: "Admin" } }));
    const t = text(html);
    expect(t).toContain("Truck 1");
    expect(t).toContain("4 of 10 loaded");
    expect(t).toContain("Dispatch");
    expect(t).toContain("Print challan");
    expect(html).toContain('aria-label="Sofa on this truck"');
    expect(html).toContain('max="10"'); // 4 on it + 6 still to go
  });
});

describe("a site with a dispatched truck keeps its tab (owner report 2026-12-07)", () => {
  it("everything dispatched: the site's tab is still there, with its Challan history", () => {
    const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", functionsDetail: [], deptOps: { Furniture: { movements: [{ id: "m1", itemKey: "inv:x", name: "Chair", type: "transfer", toEventId: "ev_b", qty: 2, at: 5, truckId: "xt_1" }] } },
      transferTrucks: [{ id: "xt_1", toEventId: "ev_b", vehicle: "DL1", status: "dispatched", serial: 1, dispatchedAt: 5 }] };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, evB], setEventOrders: () => {}, inventory: [], settings: {}, authUser: { id: "u", role: "Admin" } })));
    expect(t).toContain("↪️ Sharma");
    expect(t).toContain("📜 Challan history");
    expect(t).toContain("Challan #1"); // the history tab opens first: nothing left to go anywhere
    expect(t).toContain("Download PDF");
  });
});

describe("the next day's site gets a tab with nothing planned for it (owner ask 2026-12-07)", () => {
  it("a sold event the next day is a tab; the day before is not", () => {
    const next = { id: "ev_n", clientName: "bhaskar test", date: "2026-12-11", status: "Sold" };
    const before = { id: "ev_p", clientName: "Yesterday", date: "2026-12-09", status: "Sold" };
    const sel = { id: "e1", clientName: "Gupta", date: "2026-12-10", status: "Sold", functionsDetail: [], deptOps: {},
      trucks: [{ trips: [{ custom: { Furniture: [{ invId: "inv_sofa", name: "Sofa", qty: 3 }] } }] }] };
    const t = text(renderToString(h(SiteDismantlePanel, { sel, eventOrders: [sel, next, before], setEventOrders: () => {}, inventory: [{ id: "inv_sofa", name: "Sofa" }], settings: {}, authUser: { id: "u", role: "Admin" } })));
    expect(t).toContain("↪️ bhaskar test");
    expect(t).not.toContain("Yesterday");
  });
});

describe("the Site calendar has the EN / हिं toggle (owner ask 2026-12-07)", () => {
  it("shown by My events, the remembered choice pressed", async () => {
    const { default: SiteSupervisorTab } = await import("./SiteSupervisorTab.jsx");
    const html = renderToString(h(SiteSupervisorTab, { eventOrders: [], setEventOrders: () => {}, inventory: [], settings: {}, authUser: { id: "u", role: "Admin" } }));
    expect(html).toContain('aria-label="Language"');
    expect(html).toContain("हिं");
  });
});
