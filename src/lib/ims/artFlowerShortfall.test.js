import { describe, it, expect } from "vitest";
import { eoDate, eoLastDate, isArtFlowerDemandEvent, artFlowerStockIndex, artFlowerDemandByDate, artFlowerBuyLinesFromNeed, artFlowerUsageForDate } from "./artFlowerShortfall.js";

const today = "2026-12-01";
const inventory = [
  { id: "I001", name: "Rajnigandha 3ft", qty: 100, img: "photo.jpg" },
  { id: "I002", name: "Marigold Stick", qty: 10 },
];
const eventOrders = [
  { id: "eo1", clientName: "Amit", status: "blocked", functionsDetail: [{ date: "2026-12-05" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 60 }] } },
  { id: "eo2", clientName: "Priya", status: "blocked", functionsDetail: [{ date: "2026-12-05" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 70 }] } },
  { id: "eo3", clientName: "Old", status: "blocked", functionsDetail: [{ date: "2026-11-01" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 5 }] } }, // past - excluded
  { id: "eo4", clientName: "Dead", status: "cancelled", functionsDetail: [{ date: "2026-12-10" }], artFlowerPlan: { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 5 }] } }, // cancelled - excluded
  { id: "eo5", clientName: "NoPlan", status: "blocked", functionsDetail: [{ date: "2026-12-06" }] }, // no artFlowerPlan at all - excluded
];

describe("artFlowerStockIndex — stock straight off the shared inventory array", () => {
  it("keys by item id, no colour/tier", () => {
    const idx = artFlowerStockIndex(inventory);
    expect(idx.get("I001")).toMatchObject({ name: "Rajnigandha 3ft", qty: 100 });
    expect(idx.get("I002")).toMatchObject({ qty: 10 });
    expect(idx.has("I999")).toBe(false);
  });
});

describe("isArtFlowerDemandEvent", () => {
  it("live, dated today-or-later, with a real artFlowerPlan", () => {
    expect(isArtFlowerDemandEvent(eventOrders[0], today)).toBe(true);
  });
  it("excludes a past-dated event", () => {
    expect(isArtFlowerDemandEvent(eventOrders[2], today)).toBe(false);
  });
  it("excludes a dead (cancelled) event", () => {
    expect(isArtFlowerDemandEvent(eventOrders[3], today)).toBe(false);
  });
  it("excludes an event with no artFlowerPlan.byItem at all", () => {
    expect(isArtFlowerDemandEvent(eventOrders[4], today)).toBe(false);
  });
});

describe("artFlowerDemandByDate — pools same-day demand across live events", () => {
  it("sums both events' own qty on the shared date, excludes past/dead/no-plan", () => {
    const demand = artFlowerDemandByDate({ eventOrders, today });
    const entry = demand.get("I001");
    expect(entry.byDate.get("2026-12-05").Q).toBe(130);
    expect(entry.byDate.get("2026-12-05").events).toHaveLength(2);
    expect(demand.has("I002")).toBe(false); // no event demands it
  });
});

describe("artFlowerBuyLinesFromNeed — single-tier shortfall (buy = max(0, need - stock))", () => {
  it("returns a buy line when the pooled plan exceeds stock", () => {
    const plan = { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 130 }] };
    const { lines } = artFlowerBuyLinesFromNeed(plan, artFlowerStockIndex(inventory));
    expect(lines).toEqual([{ itemId: "I001", name: "Rajnigandha 3ft", need: 130, stockQty: 100, buy: 30, photo: "photo.jpg", inStock: true }]);
  });
  it("no line when stock covers the need", () => {
    const plan = { byItem: [{ itemId: "I001", name: "Rajnigandha 3ft", qty: 50 }] };
    const { lines } = artFlowerBuyLinesFromNeed(plan, artFlowerStockIndex(inventory));
    expect(lines).toHaveLength(0);
  });
  it("an item not in inventory at all still produces a buy line, flagged inStock:false", () => {
    const plan = { byItem: [{ itemId: "I999", name: "Ghost Item", qty: 10 }] };
    const { lines } = artFlowerBuyLinesFromNeed(plan, artFlowerStockIndex(inventory));
    expect(lines[0]).toMatchObject({ itemId: "I999", buy: 10, inStock: false });
  });
});

describe("artFlowerUsageForDate — one date's pooled demand vs stock, read-only", () => {
  it("pools both same-day live events, excludes past/dead/no-plan events", () => {
    const stockIdx = artFlowerStockIndex(inventory);
    const { rows } = artFlowerUsageForDate({ eventOrders, stockIdx, date: "2026-12-05" });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ itemId: "I001", demand: 130, stockQty: 100, short: 30 });
    expect(rows[0].events).toHaveLength(2);
  });
  it("a date with no live demand returns no rows", () => {
    const stockIdx = artFlowerStockIndex(inventory);
    const { rows } = artFlowerUsageForDate({ eventOrders, stockIdx, date: "2026-12-09" });
    expect(rows).toHaveLength(0);
  });
});

describe("eoDate / eoLastDate", () => {
  it("eoLastDate is the LAST of a multi-day event's function dates", () => {
    const eo = { functionsDetail: [{ date: "2026-12-05" }, { date: "2026-12-07" }] };
    expect(eoDate(eo)).toBe("2026-12-05");
    expect(eoLastDate(eo)).toBe("2026-12-07");
  });
});
