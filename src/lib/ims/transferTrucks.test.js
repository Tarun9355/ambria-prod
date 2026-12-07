import { describe, it, expect } from "vitest";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { trucksToSite, truckLines, newTransferTruck, addTransferTruck, removeTransferTruck, dispatchTransferTruck, incomingTransferTrucksFor, transferChallanHtml } from "./transferTrucks.js";
import { incomingTransfersFor } from "./eventTrucks.js";
import { siteLoadRows, loadOnTransferTruck, setTransferTruckDetails } from "./transferTrucks";
import { unroutedQty } from "./dismantleRouting";
import { groupMovements, destGroupsOf } from "./dismantleRouting.js";
import DismantleRoutingCard from "../../pages/ims/DismantleRoutingCard.jsx";
import SiteTransferTrucks, { TransferChallanHistory } from "../../pages/ims/SiteTransferTrucks.jsx";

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
});


describe("loading a transfer truck like Dept Ops → Trucks (owner ask 2026-12-07)", () => {
  const items = [{ id: "a", invId: "inv_a", name: "Sofa", qty: 10 }];
  const plan = { "inv:a": [{ type: "transfer", toEventId: "ev_b", qty: 6 }, { type: "return", qty: 4 }] };
  const truck = { id: "xt_1", toEventId: "ev_b", vehicle: "DL1", driver: "D", phone: "", status: "loading" };
  const eoWith = (movements, t = truck) => ({ id: "e1", transferTrucks: [t], deptOps: { Furniture: { dismantlePlan: plan, movements } } });
  const args = (eo, qty, extra = false) => ({ eo, dept: "Furniture", items, toEventId: "ev_b", truckId: "xt_1", itemKey: "inv:a", qty, extra, eventOrders: [], by: "K", now: 100 });

  it("a row per item going to the site: left, loaded, need", () => {
    const eo = eoWith([{ id: "m", itemKey: "inv:a", type: "transfer", toEventId: "ev_b", qty: 2, truckId: "xt_1" }]);
    const [r] = siteLoadRows([{ d: "Furniture", items, deptData: eo.deptOps.Furniture }], "ev_b");
    expect(r).toMatchObject({ dept: "Furniture", left: 4, loaded: 2, need: 6 });
    expect(r.byTruck.xt_1).toEqual({ qty: 2, extra: 0 });
  });
  it("sets the qty on the truck, capped at what still has to go", () => {
    const mv = loadOnTransferTruck(args(eoWith([]), 9));
    expect(mv).toHaveLength(1);
    expect(mv[0]).toMatchObject({ type: "transfer", qty: 6, truckId: "xt_1", toEventId: "ev_b", vehicle: "DL1" });
    expect(loadOnTransferTruck(args(eoWith(mv), 0))).toEqual([]); // 0 takes it off
  });
  it("extra pieces ride apart and never eat into what the item still needs", () => {
    const full = loadOnTransferTruck(args(eoWith([]), 6));
    const withX = loadOnTransferTruck(args(eoWith(full), 3, true));
    expect(withX.filter((m) => m.extra)).toHaveLength(1);
    expect(unroutedQty(items[0], withX)).toBe(4); // the 4 for the warehouse are still there
    const less = loadOnTransferTruck(args(eoWith(withX), 5));
    const back = loadOnTransferTruck(args(eoWith(less), 6)); // can go back up to 6
    expect(back.filter((m) => !m.extra)[0].qty).toBe(6);
  });
  it("nothing loads on a truck with no vehicle, or one already dispatched", () => {
    expect(loadOnTransferTruck(args(eoWith([], { ...truck, vehicle: "" }), 2))).toBeNull();
    expect(loadOnTransferTruck(args(eoWith([], { ...truck, status: "dispatched" }), 2))).toBeNull();
  });
  it("a loaded truck's details are locked, except an empty phone", () => {
    const eo = eoWith([{ id: "m", itemKey: "inv:a", type: "transfer", toEventId: "ev_b", qty: 2, truckId: "xt_1" }]);
    expect(setTransferTruckDetails(eo, "xt_1", { vehicle: "X" }).transferTrucks[0].vehicle).toBe("DL1");
    expect(setTransferTruckDetails(eo, "xt_1", { phone: "9876543210" }).transferTrucks[0].phone).toBe("9876543210");
    expect(setTransferTruckDetails(eoWith([]), "xt_1", { vehicle: "HR55" }).transferTrucks[0].vehicle).toBe("HR55");
  });
});

describe("a dispatched truck leaves the list for 📜 Challan history (owner ask 2026-12-07)", () => {
  it("only the history button shows it; the loading list does not", () => {
    const sel = { id: "e1", clientName: "Gupta", deptOps: { Furniture: { movements: [{ id: "m", itemKey: "inv:a", name: "Sofa", type: "transfer", toEventId: "ev_b", qty: 2, truckId: "xt_1" }] } },
      transferTrucks: [{ id: "xt_1", toEventId: "ev_b", vehicle: "DL1LAN1814", driver: "Lalu", status: "dispatched", serial: 1, dispatchedAt: 5, dispatchedBy: "K" }] };
    const t = renderToString(h(SiteTransferTrucks, { sel, toEventId: "ev_b", toLabel: "Sharma", canEdit: true, writeSel: () => {}, confirm: async () => true }));
    expect(t).toContain("Challan history");
    expect(t).not.toContain("Truck 1");
    expect(t).toContain("Every truck is dispatched");
  });
  it("the PDF's file name says which challan", async () => {
    const { transferChallanFileName } = await import("./transferChallanPdf.js");
    expect(transferChallanFileName({ serial: 2, toEventName: "Sharma", vehicle: "DL1" }, { clientName: "Gupta" })).toBe("Transfer Challan 2 - Gupta to Sharma - DL1.pdf");
  });
});

describe("the movement log names the truck; a dispatched truck's line is locked (2026-12-07)", () => {
  it("no × on a line already on a dispatched challan; a loading truck's line can still come off", () => {
    const deptData = { movements: [
      { id: "m1", itemKey: "inv:a", name: "Sofa", type: "transfer", toEventId: "ev_b", toEventName: "Sharma", qty: 4, at: 1, by: "K", truckId: "xt_1" },
      { id: "m2", itemKey: "inv:b", name: "Chair", type: "transfer", toEventId: "ev_b", toEventName: "Sharma", qty: 2, at: 2, by: "K", truckId: "xt_2" },
    ] };
    const trucks = { xt_1: { status: "dispatched", serial: 1 }, xt_2: { status: "loading" } };
    const html = renderToString(h(DismantleRoutingCard, { items: [], deptData, saveDept: () => {}, truckOf: (m) => trucks[m.truckId] }));
    expect(html).toContain("Challan #1");
    expect(html).toContain("🚚 loading");
    expect(html).not.toContain('aria-label="Remove Sofa movement"');
    expect(html).toContain('aria-label="Remove Chair movement"');
  });
});

describe("the sending site sees what the receiving site flagged (owner ask 2026-12-07)", () => {
  const lines = [{ movementId: "m1", name: "Sofa", dept: "Furniture", qty: 4 }, { movementId: "m2", name: "Chair", dept: "Furniture", qty: 2 }];
  it("waiting, partly received, received, issue", async () => {
    const { transferReceiptOf } = await import("./transferTrucks.js");
    expect(transferReceiptOf({}, lines).status).toBe("waiting");
    expect(transferReceiptOf({ receiving: { transfers: { m1: { got: 4 } } } }, lines).status).toBe("partial");
    expect(transferReceiptOf({ receiving: { transfers: { m1: { got: 4 }, m2: { got: 2 } } } }, lines).status).toBe("received");
    const r = transferReceiptOf({ receiving: { transfers: { m1: { got: 3, flag: "damaged", note: "leg broken", by: "Chandan" } } } }, lines);
    expect(r.status).toBe("issue");
    expect(r.issues[0]).toMatchObject({ name: "Sofa", got: 3, qty: 4, flag: "damaged", note: "leg broken", by: "Chandan" });
  });
  it("Challan history shows it on the challan", () => {
    const sel = { id: "e1", clientName: "Gupta", deptOps: { Furniture: { movements: [{ id: "m1", itemKey: "inv:a", name: "Sofa", type: "transfer", toEventId: "ev_b", qty: 4, truckId: "xt_1" }] } },
      transferTrucks: [{ id: "xt_1", toEventId: "ev_b", vehicle: "DL1", status: "dispatched", serial: 1, dispatchedAt: 5 }] };
    const evB = { id: "ev_b", clientName: "Sharma", receiving: { transfers: { m1: { got: 0, flag: "missing", note: "not on truck" } } } };
    const t = renderToString(h(TransferChallanHistory, { sel, eventOrders: [sel, evB] }));
    expect(t).toContain("1 issue");
    expect(t).toContain("Missing");
    expect(t).toContain("not on truck");
  });
});

describe("a site nobody planned: any item still at the venue can be loaded (owner ask 2026-12-07)", () => {
  const items = [{ id: "a", invId: "inv_a", name: "Sofa", qty: 5 }];
  const truck = { id: "xt_1", toEventId: "ev_n", vehicle: "DL1", status: "loading" };
  it("rows come back unplanned, left = what is not routed anywhere", () => {
    const deptData = { movements: [{ id: "r", itemKey: "inv:a", type: "return", qty: 1 }] };
    expect(siteLoadRows([{ d: "Furniture", items, deptData }], "ev_n")).toEqual([]);
    const [r] = siteLoadRows([{ d: "Furniture", items, deptData }], "ev_n", { anyItem: true });
    expect(r).toMatchObject({ unplanned: true, left: 4, loaded: 0 });
  });
  it("loading one caps at what is still at the venue, and the warehouse share shrinks by it", () => {
    const eo = { id: "e1", transferTrucks: [truck], deptOps: { Furniture: { movements: [] } } };
    const mv = loadOnTransferTruck({ eo, dept: "Furniture", items, toEventId: "ev_n", truckId: "xt_1", itemKey: "inv:a", qty: 9, eventOrders: [], by: "K", now: 1, anyItem: true });
    expect(mv[0]).toMatchObject({ type: "transfer", qty: 5, toEventId: "ev_n" });
    expect(unroutedQty(items[0], mv)).toBe(0);
    expect(loadOnTransferTruck({ eo, dept: "Furniture", items, toEventId: "ev_n", truckId: "xt_1", itemKey: "inv:a", qty: 2, eventOrders: [], by: "K", now: 1 })).toBeNull(); // without anyItem: not this site's
  });
});
