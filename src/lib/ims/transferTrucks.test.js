import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { trucksToSite, truckLines, newTransferTruck, addTransferTruck, removeTransferTruck, dispatchTransferTruck, incomingTransferTrucksFor, transferChallanHtml } from "./transferTrucks.js";
import { incomingTransfersFor } from "./eventTrucks.js";
import { groupMovements, destGroupsOf } from "./dismantleRouting.js";
import SiteTransferTrucks from "../../pages/ims/SiteTransferTrucks.jsx";
import DismantleRoutingCard from "../../pages/ims/DismantleRoutingCard.jsx";

// Owner ask 2026-12-07: a dismantle transfer goes on a truck - add it, load items on it, print the challan, dispatch; the receiving
// site's supervisor sees the truck and its challan.
const text = (html) => html.replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const evB = { id: "ev_b", clientName: "Sharma", functionsDetail: [{ date: "2026-12-12", venue: "Aura" }] };
const truck = newTransferTruck({ toEventId: "ev_b", toEventName: "Sharma", vehicle: "DL1LAN1814", driver: "Lalu", phone: "9999999999", by: "Ajay", now: 1000 });
const mv = (id, dept, name, qty, truckId) => ({ id, itemKey: "inv:" + id, invId: id, name, type: "transfer", qty, toEventId: "ev_b", truckId });
const base = () => addTransferTruck({ id: "ev_a", clientName: "Gupta", deptOps: {
  Furniture: { movements: [mv("sofa", "Furniture", "Sofa", 4, truck.id), { id: "r", itemKey: "inv:x", type: "return", qty: 2 }] },
  Floral: { movements: [mv("vase", "Floral", "Vase", 6, truck.id)] },
} }, truck);

describe("transfer trucks", () => {
  it("a new truck is loading, for its site; its lines come from every department's transfer movements on it", () => {
    const eo = base();
    expect(trucksToSite(eo, "ev_b")).toHaveLength(1);
    expect(trucksToSite(eo, "ev_b")[0].status).toBe("loading");
    expect(truckLines(eo, truck.id).map((l) => [l.dept, l.name, l.qty])).toEqual([["Furniture", "Sofa", 4], ["Floral", "Vase", 6]]);
  });
  it("dispatch stamps who, when and the next challan number; an empty truck cannot leave; a loaded one cannot be removed", () => {
    const eo = base();
    const d = dispatchTransferTruck(eo, truck.id, "Ajay", 5000);
    expect(d.transferTrucks[0]).toMatchObject({ status: "dispatched", serial: 1, dispatchedBy: "Ajay", dispatchedAt: 5000 });
    expect(dispatchTransferTruck(d, truck.id, "X")).toBe(d); // once
    const empty = newTransferTruck({ toEventId: "ev_b", vehicle: "HR55AK9613", now: 2000 });
    const e2 = addTransferTruck(d, empty);
    expect(dispatchTransferTruck(e2, empty.id, "A")).toBe(e2);
    expect(removeTransferTruck(e2, truck.id)).toBe(e2);
    expect(removeTransferTruck(e2, empty.id).transferTrucks).toHaveLength(1);
  });
  it("the receiving site sees a truck only once dispatched - its lines and the truck, not before", () => {
    const eo = base();
    expect(incomingTransferTrucksFor([eo, evB], "ev_b")).toEqual([]);
    expect(incomingTransfersFor([eo, evB], "ev_b")).toEqual([]);
    const d = dispatchTransferTruck(eo, truck.id, "Ajay", 5000);
    const inc = incomingTransferTrucksFor([d, evB], "ev_b");
    expect(inc).toHaveLength(1);
    expect(inc[0].lines).toHaveLength(2);
    const lines = incomingTransfersFor([d, evB], "ev_b");
    expect(lines.map((l) => [l.name, l.fromEvent, l.transferTruck?.serial])).toEqual([["Sofa", "Gupta", 1], ["Vase", "Gupta", 1]]);
    // a transfer logged without a truck (before trucks / Dept Ops) still shows as it did
    const loose = { id: "ev_c", clientName: "Old", deptOps: { Fabric: { movements: [mv("drape", "Fabric", "Drape", 2)] } } };
    expect(incomingTransfersFor([loose], "ev_b").map((l) => l.name)).toEqual(["Drape"]);
  });
  it("loading a transfer list onto a truck puts the truck's id on the movement", () => {
    const sofa = { id: "sofa", invId: "sofa", name: "Sofa", qty: 4 };
    const [g] = destGroupsOf([sofa], { movements: [], plan: { "inv:sofa": [{ type: "transfer", toEventId: "ev_b", qty: 4 }] }, eventOrders: [evB] });
    const rows = groupMovements(g, { movements: [], eventOrders: [evB], truck: { truckId: truck.id, vehicle: "DL1LAN1814", driver: "Lalu" } });
    expect(rows[0]).toMatchObject({ type: "transfer", qty: 4, truckId: truck.id, vehicle: "DL1LAN1814" });
  });
  it("the challan: from, to, the truck, every line by department, the total", () => {
    const eo = dispatchTransferTruck(base(), truck.id, "Ajay", 5000);
    const html = transferChallanHtml({ fromEo: eo, toEo: evB, truck: eo.transferTrucks[0], lines: truckLines(eo, truck.id) });
    expect(html).toContain("Transfer Challan #1");
    expect(html).toContain("Gupta");
    expect(html).toContain("Sharma");
    expect(html).toContain("DL1LAN1814");
    expect(html).toContain("<td>Sofa</td><td>Furniture</td>");
    expect(html).toContain("<b>10</b>");
  });
});

describe("the Site page's truck box and the card's Load on", () => {
  it("the box lists the site's trucks with Print challan and Dispatch", () => {
    const t = text(renderToString(h(SiteTransferTrucks, { sel: base(), toEventId: "ev_b", toLabel: "Sharma", eventOrders: [evB], canEdit: true, writeSel: () => {}, confirm: async () => true })));
    expect(t).toContain("Trucks to Sharma");
    expect(t).toContain("+ Add truck");
    expect(t).toContain("DL1LAN1814 · Lalu");
    expect(t).toContain("Loading");
    expect(t).toContain("2 items · 10 pc");
    expect(t).toContain("Print challan");
    expect(t).toContain("Dispatch");
  });
  it("a transfer list picks one of the site's loading trucks (the only one: already picked)", () => {
    const sofa = { id: "sofa", invId: "sofa", name: "Sofa", qty: 4 };
    const deptData = { dismantlePlan: { "inv:sofa": [{ type: "transfer", toEventId: "ev_b", qty: 4 }] }, movements: [] };
    const t = text(renderToString(h(DismantleRoutingCard, { items: [sofa], deptData, saveDept: () => {}, eventOrders: [evB], compact: true, bodyOnly: true, loadTrucksFor: () => [truck] })));
    expect(t).toContain("Load on which truck");
    expect(t).toContain("✓ Load on DL1LAN1814");
    const none = text(renderToString(h(DismantleRoutingCard, { items: [sofa], deptData, saveDept: () => {}, eventOrders: [evB], compact: true, bodyOnly: true, loadTrucksFor: () => [] })));
    expect(none).toContain("No truck loading for this site yet");
    expect(none).toContain("Pick a truck first");
  });
});
