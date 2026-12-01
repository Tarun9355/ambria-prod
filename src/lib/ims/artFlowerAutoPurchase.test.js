import { describe, it, expect } from "vitest";
import { planArtFlowerAutoPOs, duePOsForCredit, stuckCrediting, artFlowerPoId, isArtFlowerAutoPO, artFlowerPOTarget, artFlowerPOStatusFor } from "./artFlowerAutoPurchase.js";
import { artFlowerDemandByDate, artFlowerStockIndex } from "./artFlowerShortfall.js";

const today = "2026-12-01";
const inventory = [{ id: "I001", name: "Rajnigandha 3ft", qty: 100 }];
const eventOrders = [
  { id: "eo1", clientName: "Amit", status: "blocked", functionsDetail: [{ date: "2026-12-05" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 90 }] } },
  { id: "eo2", clientName: "Priya", status: "blocked", functionsDetail: [{ date: "2026-12-05" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 80 }] } },
];
const planOnce = (purchase, eo = eventOrders) => {
  const demand = artFlowerDemandByDate({ eventOrders: eo, today });
  return planArtFlowerAutoPOs({ demand, stockIdx: artFlowerStockIndex(inventory), purchase, eventOrders: eo, today });
};

describe("planArtFlowerAutoPOs — raise/resize/cancel, idempotent, single-tier", () => {
  it("raises exactly one PO for the real combined shortfall (170 needed, 100 in stock -> 70 short)", () => {
    const { creates, updates } = planOnce([]);
    expect(creates).toHaveLength(1);
    expect(updates).toHaveLength(0);
    expect(creates[0]).toMatchObject({ id: artFlowerPoId("I001", "2026-12-05"), qty: 70, status: "Open" });
    expect(isArtFlowerAutoPO(creates[0])).toBe(true);
    expect(artFlowerPOTarget(creates[0])).toEqual({ itemId: "I001", needDate: "2026-12-05" });
  });
  it("re-running with that same PO already Open changes nothing (idempotent, no duplicate)", () => {
    const po = planOnce([]).creates[0];
    expect(planOnce([po])).toEqual({ creates: [], updates: [] });
  });
  it("a later date's demand is covered by an earlier date's already-raised PO (no second PO needed)", () => {
    const eo = [
      { id: "eoA", clientName: "A", status: "blocked", functionsDetail: [{ date: "2026-12-05" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 90 }] } },
      { id: "eoB", clientName: "B", status: "blocked", functionsDetail: [{ date: "2026-12-10" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 30 }] } },
    ];
    const stockIdx = artFlowerStockIndex([{ id: "I001", name: "Rajnigandha 3ft", qty: 50 }]); // short 40 on the 5th
    const demand = artFlowerDemandByDate({ eventOrders: eo, today });
    const { creates } = planArtFlowerAutoPOs({ demand, stockIdx, purchase: [], eventOrders: eo, today });
    expect(creates).toHaveLength(1); // the 40 bought for the 5th already covers the 10th's 30 need
    expect(creates[0].artFlower.needDate).toBe("2026-12-05");
    expect(creates[0].qty).toBe(40);
  });
  it("resizes an Open PO up when demand grows, and cancels it (system) when the need drops to 0", () => {
    const po = planOnce([]).creates[0];
    const grown = [
      eventOrders[0],
      { ...eventOrders[1], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 120 }] } },
    ];
    const up = planOnce([po], grown);
    expect(up.updates[0]).toMatchObject({ qty: 110 });

    const cancelledOrders = [eventOrders[0], { ...eventOrders[1], status: "cancelled" }];
    const down = planOnce([po], cancelledOrders);
    expect(down.updates[0]).toMatchObject({ status: "Cancelled", cancelled: { by: "system" } });
  });
  it("reopens a SYSTEM-cancelled PO when the need returns, under the same id", () => {
    const po = planOnce([]).creates[0];
    const systemCancelled = { ...po, status: "Cancelled", cancelled: { at: Date.now(), by: "system", reason: "need gone" } };
    const r = planOnce([systemCancelled]);
    expect(r.creates).toHaveLength(0);
    expect(r.updates[0]).toMatchObject({ id: po.id, status: "Open" });
  });
  it("NEVER reopens or recreates a PO a PERSON cancelled, even once the need returns", () => {
    const po = planOnce([]).creates[0];
    const personCancelled = { ...po, status: "Cancelled", cancelled: { at: Date.now(), by: "Tarun", reason: "not needed" } };
    const r = planOnce([personCancelled]);
    expect(r.creates).toHaveLength(0);
    expect(r.updates).toHaveLength(0);
  });
  it("never resizes, cancels, or double-raises a billed PO, and its billed qty still counts as real cover", () => {
    const po = planOnce([]).creates[0];
    const billed = { ...po, billed: { actualQty: 70, actualCost: 5000, vendor: "ABC Decor", by: "Tarun", at: Date.now() } };
    const grown = [
      eventOrders[0],
      { ...eventOrders[1], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 200 }] } },
    ];
    const r = planOnce([billed], grown);
    expect([...r.creates, ...r.updates].find((p) => p.id === billed.id)).toBeUndefined();
  });
  it("a credited PO's id is retired forever — a later demand spike never recreates it under the same id", () => {
    const po = planOnce([]).creates[0];
    const credited = { ...po, status: "Credited", credited: { at: Date.now(), qty: po.qty } };
    const r = planOnce([credited]);
    expect(r.creates.find((p) => p.id === po.id)).toBeUndefined();
    expect(r.updates.find((p) => p.id === po.id)).toBeUndefined();
  });
  it("an Open PO past its own needDate stays alive (not system-cancelled) while its backing event is still live on that exact date — it's awaiting credit, not stale", () => {
    const pastToday = "2026-12-06"; // day after the 2026-12-05 needDate
    const po = planOnce([]).creates[0];
    const demand = artFlowerDemandByDate({ eventOrders, today: pastToday }); // demand is forward-looking-only — empty now
    const { updates } = planArtFlowerAutoPOs({ demand, stockIdx: artFlowerStockIndex(inventory), purchase: [po], eventOrders, today: pastToday });
    expect(updates.find((p) => p.id === po.id && p.status === "Cancelled")).toBeUndefined();
  });
});

describe("duePOsForCredit — gated on the LAST function date of a still-live backing event", () => {
  it("not due while the event's date is still in the future", () => {
    const po = { id: "p1", requestType: "artflower-auto", status: "Open", events: [{ eoId: "eo1" }], artFlower: { itemId: "I001", needDate: "2026-12-05" } };
    expect(duePOsForCredit({ purchase: [po], eventOrders, today: "2026-12-01" })).toHaveLength(0);
  });
  it("due once the event's last function date has passed", () => {
    const po = { id: "p1", requestType: "artflower-auto", status: "Open", events: [{ eoId: "eo1" }], artFlower: { itemId: "I001", needDate: "2026-12-05" } };
    expect(duePOsForCredit({ purchase: [po], eventOrders, today: "2026-12-06" })).toHaveLength(1);
  });
  it("a billed PO is due early once none of its backing events is live any more", () => {
    const po = { id: "p1", requestType: "artflower-auto", status: "Open", billed: { actualQty: 70 }, events: [{ eoId: "eoGone" }], artFlower: { itemId: "I001", needDate: "2026-12-20" } };
    expect(duePOsForCredit({ purchase: [po], eventOrders, today: "2026-12-01" })).toHaveLength(1); // eoGone isn't in eventOrders at all => not live
  });
});

describe("stuckCrediting — a Crediting row older than STUCK_MS is picked back up", () => {
  it("flags an old Crediting row", () => {
    const po = { id: "p1", requestType: "artflower-auto", status: "Crediting", creditingAt: Date.now() - 20 * 60 * 1000 };
    expect(stuckCrediting([po])).toHaveLength(1);
  });
  it("does not flag a fresh Crediting row", () => {
    const po = { id: "p1", requestType: "artflower-auto", status: "Crediting", creditingAt: Date.now() };
    expect(stuckCrediting([po])).toHaveLength(0);
  });
});

describe("artFlowerPOStatusFor — read-only status label for the Planning tab", () => {
  it("reports 'raised' for an Open, unbilled PO", () => {
    const po = planOnce([]).creates[0];
    expect(artFlowerPOStatusFor({ purchase: [po], itemId: "I001", needDate: "2026-12-05" })).toMatchObject({ state: "raised" });
  });
  it("reports 'none' when nothing exists and nothing covers it", () => {
    expect(artFlowerPOStatusFor({ purchase: [], itemId: "I001", needDate: "2026-12-05" })).toMatchObject({ state: "none" });
  });
  it("reports 'covered' when an earlier-dated PO's qty sums to at least this slot's own need", () => {
    const earlier = { id: artFlowerPoId("I001", "2026-12-01"), requestType: "artflower-auto", status: "Open", qty: 50, artFlower: { itemId: "I001", needDate: "2026-12-01" } };
    expect(artFlowerPOStatusFor({ purchase: [earlier], itemId: "I001", needDate: "2026-12-05", need: 30 })).toMatchObject({ state: "covered" });
  });
});
