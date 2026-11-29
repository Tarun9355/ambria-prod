import { describe, it, expect } from "vitest";
import { liveAllocEvents, liveAllocDateEntry } from "./liveStructAlloc.js";

const eventOrders = [
  { id: "eo_live", status: "sold" },
  { id: "eo_cancelled", status: "cancelled" },
  { id: "eo_pending", status: "pending" },
];

describe("liveAllocEvents", () => {
  it("strips a hard entry whose eoId is cancelled", () => {
    const events = [
      { state: "hard", eoId: "eo_live", clientId: "c1" },
      { state: "hard", eoId: "eo_cancelled", clientId: "c2" },
    ];
    const out = liveAllocEvents(events, eventOrders);
    expect(out).toHaveLength(1);
    expect(out[0].eoId).toBe("eo_live");
  });

  it("accepts a pre-built Set in place of the raw eventOrders array", () => {
    const set = new Set(["eo_cancelled"]);
    const events = [{ state: "hard", eoId: "eo_live" }, { state: "hard", eoId: "eo_cancelled" }];
    const out = liveAllocEvents(events, set);
    expect(out).toHaveLength(1);
  });

  it("keeps a soft entry even if its eoId happens to match a cancelled order", () => {
    const events = [{ state: "soft", eoId: "eo_cancelled", clientId: "c3" }];
    const out = liveAllocEvents(events, eventOrders);
    expect(out).toEqual(events);
  });

  it("keeps an entry whose eoId matches no known event_orders row (unknown is not cancelled)", () => {
    const events = [{ state: "hard", eoId: "eo_unknown" }];
    const out = liveAllocEvents(events, eventOrders);
    expect(out).toEqual(events);
  });

  it("returns the SAME array reference when nothing changes", () => {
    const events = [{ state: "hard", eoId: "eo_live" }, { state: "hard", eoId: "eo_pending" }];
    const out = liveAllocEvents(events, eventOrders);
    expect(out).toBe(events);
  });

  it("handles a null/non-array events input", () => {
    expect(liveAllocEvents(null, eventOrders)).toEqual([]);
    expect(liveAllocEvents(undefined, eventOrders)).toEqual([]);
  });

  it("handles no cancelled ids at all", () => {
    const events = [{ state: "hard", eoId: "eo_live" }];
    expect(liveAllocEvents(events, [])).toBe(events);
  });
});

describe("liveAllocDateEntry", () => {
  it("replaces events on the entry when something is stripped, keeping other fields", () => {
    const entry = {
      events: [{ state: "hard", eoId: "eo_live" }, { state: "hard", eoId: "eo_cancelled" }],
      stockSummary: { feasible: true },
    };
    const out = liveAllocDateEntry(entry, eventOrders);
    expect(out).not.toBe(entry);
    expect(out.events).toHaveLength(1);
    expect(out.stockSummary).toBe(entry.stockSummary);
  });

  it("returns the SAME entry reference when nothing changes", () => {
    const entry = { events: [{ state: "hard", eoId: "eo_live" }] };
    expect(liveAllocDateEntry(entry, eventOrders)).toBe(entry);
  });

  it("passes through a null or shape-less entry unchanged", () => {
    expect(liveAllocDateEntry(null, eventOrders)).toBe(null);
    expect(liveAllocDateEntry({}, eventOrders)).toEqual({});
  });
});
