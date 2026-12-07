import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { unroutedQty, planFor, plannedMovements, warehouseMovements, destGroupsOf, groupMovements, manifestKey, eventTrucksOf, truckExtraDismantleRows, transferSiteCandidates } from "./dismantleRouting.js";
import { uiHindi } from "./uiHindi.js";

// Owner ask 2026-12-06: the Site page gets Dept Ops → On-site's Dismantle & routing - one shared card, this shared arithmetic.
const sofa = { id: "inv_sofa", invId: "inv_sofa", name: "Sofa", qty: 10 };
const lamp = { id: "inv_lamp", invId: "inv_lamp", name: "Lamp", qty: 4 };
const evB = { id: "ev_b", clientName: "Sharma", date: "2026-12-12" };
const plan = { "inv:inv_sofa": [{ type: "return", qty: 6 }, { type: "transfer", toEventId: "ev_b", toEventName: "Sharma", qty: 4 }] };

describe("dismantle routing", () => {
  it("unrouted = qty less everything returned / transferred / broken / repaired; FOC never routes", () => {
    const mv = [{ itemKey: "inv:inv_sofa", type: "return", qty: 3 }, { itemKey: "inv:inv_sofa", type: "damage", qty: 1 }, { itemKey: "inv:inv_lamp", type: "return", qty: 4 }];
    expect(unroutedQty(sofa, mv)).toBe(6);
    expect(unroutedQty(lamp, mv)).toBe(0);
    expect(unroutedQty({ ...sofa, foc: true }, [])).toBe(0);
  });
  it("the plan: the department head's splits, a legacy single plan, or all to the warehouse", () => {
    expect(planFor(sofa, plan)).toHaveLength(2);
    expect(planFor(lamp, { "inv:inv_lamp": { type: "repair" } })).toEqual([{ qty: 4, type: "repair", toEventId: undefined, toEventName: undefined }]);
    expect(planFor(lamp, {})).toEqual([{ qty: 4, type: "return" }]);
  });
  it("confirm all as planned: one movement per split, capped to what is left (confirming twice adds nothing)", () => {
    const rows = plannedMovements([sofa, lamp], { movements: [], plan, eventOrders: [evB], by: "Ajay", now: 1 });
    expect(rows.map((r) => [r.name, r.type, r.qty, r.toEventName || ""])).toEqual([["Sofa", "return", 6, ""], ["Sofa", "transfer", 4, "Sharma"], ["Lamp", "return", 4, ""]]);
    expect(rows.every((r) => r.by === "Ajay" && r.itemKey.startsWith("inv:"))).toBe(true);
    expect(plannedMovements([sofa, lamp], { movements: rows, plan, eventOrders: [evB] })).toEqual([]);
  });
  it("all → warehouse: whatever is still standing", () => {
    const rows = warehouseMovements([sofa, lamp], { movements: [{ itemKey: "inv:inv_sofa", type: "transfer", qty: 4 }] });
    expect(rows.map((r) => [r.name, r.type, r.qty])).toEqual([["Sofa", "return", 6], ["Lamp", "return", 4]]);
  });
  it("the loading manifest groups by destination, warehouse first, transfer sites named with their date", () => {
    const g = destGroupsOf([sofa, lamp], { movements: [], plan, eventOrders: [evB], eventDate: (e) => e.date });
    expect(g.map((x) => [x.key, x.label, x.items.map((i) => i.qty)])).toEqual([["return", "🏬 Warehouse", [6, 4]], ["transfer:ev_b", "↪️ Sharma · 2026-12-12", [4]]]);
  });
  it("confirming a truck: ticked items go, repair / broken split off, the truck rides on the transfer", () => {
    const [, tr] = destGroupsOf([sofa], { movements: [], plan, eventOrders: [evB] });
    const ck = manifestKey(tr.key, sofa);
    const rows = groupMovements(tr, { movements: [], eventOrders: [evB], truck: { vehicle: "DL1", driver: "Raju", phone: "9999999999" }, cond: (k) => (k === ck ? { repair: 1, broken: 1 } : {}), note: () => "v.mp3", by: "Aman" });
    expect(rows.map((r) => [r.type, r.qty])).toEqual([["transfer", 2], ["repair", 1], ["damage", 1]]);
    expect(rows[0]).toMatchObject({ toEventId: "ev_b", vehicle: "DL1", driver: "Raju", voiceNote: "v.mp3" });
    expect(groupMovements(tr, { movements: [], eventOrders: [evB], sel: () => false })).toEqual([]); // unticked: left for the next truck
  });
  it("truck chips: own fleet + any department's trucks / movements / dispatch, each once", () => {
    const sel = { trucks: [{ vehicle: "DL1", driver: "Raju" }], deptOps: { Fabric: { movements: [{ vehicle: "dl1", driver: "raju" }], dispatch: { vehicle: "HR2" } } } };
    expect(eventTrucksOf(sel, { fleet: [{ vehicle: "UP3" }] }).map((t) => t.vehicle)).toEqual(["UP3", "DL1", "HR2"]);
  });
  it("items added straight onto a truck ride back too (truckx: rows, a virtual piece has no inventory id)", () => {
    const trucks = [{ trips: [{ custom: { Fabric: [{ invId: "inv_x", name: "Drape", qty: 2 }, { invId: "tr_p", name: "Pillar", qty: 3, virtual: true }] } }, { custom: { Fabric: [{ invId: "inv_x", qty: 1 }] } }] }];
    const rows = truckExtraDismantleRows(trucks, (t) => t.trips, "Fabric", [{ id: "inv_x", name: "Drape Ivory", img: "d.jpg" }]);
    expect(rows).toEqual([
      { id: "truckx:inv_x", invId: "inv_x", name: "Drape Ivory", photo: "d.jpg", qty: 3, sub: "", truckExtra: true, virtual: false },
      { id: "truckx:tr_p", invId: null, name: "Pillar", photo: "", qty: 3, sub: "", truckExtra: true, virtual: true },
    ]);
  });
});

describe("the Site page's 🔁 Dismantle and Dept Ops share one card", () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), "utf8");
  it("Dept Ops' On-site block and the Site panel both render DismantleRoutingCard", () => {
    expect(read("../../pages/ims/DepartmentOpsTab.jsx")).toContain("<DismantleRoutingCard items={dismantleItems} deptData={deptData} saveDept={saveDept}");
    const site = read("../../pages/ims/SiteDismantlePanel.jsx");
    expect(site).toContain("<DismantleRoutingCard items={x.items} deptData={x.deptData} saveDept={saveDeptOf(x.d)}");
    expect(site).toContain('hasTabPerm(authUser, settings, "ims", "site", "edit")');
  });
  it("the Site tab offers it beside Receiving / Crew, with stock adjust for broken pieces", () => {
    const tab = read("../../pages/ims/SiteSupervisorTab.jsx");
    expect(tab).toContain('{ id: "dismantle", label: "🔁 Dismantle" }');
    expect(tab).toContain("<SiteDismantlePanel sel={sel}");
    expect(read("../../pages/ims/IMS.jsx")).toMatch(/<SiteSupervisorTab[\s\S]{0,200}setInventory={setInventory}/);
  });
  it("its words have Hindi", () => {
    for (const en of ["🔁 Dismantle", "Dismantle & return", "✓ Everything routed", "Nothing to route for this event"]) expect(uiHindi(en)).toMatch(/[ऀ-ॿ]/);
  });
});

describe("how many go now (owner ask 2026-12-06: the Site card's count is editable)", () => {
  it("a typed count sends that many; fewer leaves the rest for later, more sends extra back", () => {
    const [wh] = destGroupsOf([sofa], { movements: [], plan, eventOrders: [evB] });
    const ck = manifestKey(wh.key, sofa);
    expect(groupMovements(wh, { movements: [], cond: (k) => (k === ck ? { go: 4 } : {}) }).map((r) => [r.type, r.qty])).toEqual([["return", 4]]);
    // more than planned: the site is sending extra back - logged as typed
    expect(groupMovements(wh, { movements: [], cond: (k) => (k === ck ? { go: 9, broken: 2 } : {}) }).map((r) => [r.type, r.qty])).toEqual([["return", 9], ["damage", 2]]);
    // already all routed, still extra to send: it goes
    expect(groupMovements(wh, { movements: [{ itemKey: "inv:inv_sofa", type: "return", qty: 10 }], cond: (k) => (k === ck ? { go: 2 } : {}) }).map((r) => [r.type, r.qty])).toEqual([["return", 2]]);
    expect(groupMovements(wh, { movements: [], cond: (k) => (k === ck ? { go: "" } : {}) }).map((r) => [r.type, r.qty])).toEqual([["return", 6]]);
  });
});

describe("Add a site: only +1 day, then the same day (owner rule 2026-12-06)", () => {
  const first = (e) => e.functionsDetail?.[0]?.date || e.date;
  const last = (e) => (e.functionsDetail || []).map((f) => f.date).sort().pop() || e.date;
  it("an earlier event never shows; +1 first, then same day; nothing further out", () => {
    const sel = { id: "me", functionsDetail: [{ date: "2026-12-05" }, { date: "2026-12-06" }] }; // dismantle after the 6th
    const evs = [sel,
      { id: "a", clientName: "Ajay", date: "2026-12-05" },    // -1
      { id: "b", clientName: "Bina", date: "2026-12-06" },    // same day
      { id: "c", clientName: "Chetan", date: "2026-12-07" },  // +1
      { id: "d", clientName: "Dev", date: "2026-12-08" },     // +2
      { id: "e", clientName: "Amit", date: "2026-12-07" },    // +1
      { id: "f", clientName: "Old", date: "2026-12-07", status: "lost" }];
    const out = transferSiteCandidates(evs, sel, { firstDate: first, lastDate: last, isLive: (e) => e.status !== "lost" });
    expect(out.map((x) => [x.e.clientName, x.off])).toEqual([["Amit", 1], ["Chetan", 1], ["Bina", 0]]);
  });
  it("no date on this event: none", () => {
    expect(transferSiteCandidates([{ id: "x", date: "2026-12-07" }], { id: "me" }, { firstDate: first, lastDate: last })).toEqual([]);
  });
});

describe("dismantle truck chips: our fleet only (owner ask 2026-12-07)", () => {
  it("settings.fleet, each once; trucks typed on the event or by a department are not chips", async () => {
    const { fleetTrucksOf } = await import("./dismantleRouting.js");
    const out = fleetTrucksOf({ fleet: [{ id: "v1", vehicle: "DL1LAN1814", driver: "Lalu", phone: "9" }, { id: "v2", vehicle: "dl1lan1814", driver: "lalu", phone: "9" }, { id: "v3", vehicle: "" }] });
    expect(out.map((t) => t.vehicle)).toEqual(["DL1LAN1814"]);
    expect(fleetTrucksOf({})).toEqual([]);
    const fs = await import("node:fs");
    expect(fs.readFileSync(new URL("../../pages/ims/SiteDismantlePanel.jsx", import.meta.url), "utf8")).toContain("fleetTrucksOf(settings)");
    expect(fs.readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8")).toContain("eventTrucks={fleetTrucksOf(settings)}");
  });
});

describe("a plan row counts what already went to its own place (2026-12-07)", () => {
  const it0 = { id: "a", name: "Sofa", qty: 10 };
  const plan = { "inv:a": [{ type: "transfer", toEventId: "ev_b", qty: 6 }, { type: "return", qty: 4 }] };
  const mv = [{ itemKey: "inv:a", type: "transfer", toEventId: "ev_b", qty: 2 }];
  it("2 of the site's 6 loaded: 4 left for the site, the warehouse keeps its 4", () => {
    const gs = destGroupsOf([it0], { movements: mv, plan, eventOrders: [] });
    expect(gs.find((g) => g.key === "transfer:ev_b").items[0].qty).toBe(4);
    expect(gs.find((g) => g.key === "return").items[0].qty).toBe(4);
  });
  it("confirm as planned sends the rest where the plan says, not all to the site", () => {
    const rows = plannedMovements([it0], { movements: mv, plan, eventOrders: [], by: "K", now: 1 });
    expect(rows.map((r) => [r.type, r.qty])).toEqual([["transfer", 4], ["return", 4]]);
  });
});
