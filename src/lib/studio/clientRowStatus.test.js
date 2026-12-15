import { describe, it, expect } from "vitest";
import { statusChangedSinceBase, keepRowStatus } from "./clientRow";

describe("statusChangedSinceBase", () => {
  it("writes the status for a client with no baseline (new client / nothing seeded)", () => {
    expect(statusChangedSinceBase({ id: "c1", status: "ongoing" }, undefined)).toBe(true);
    expect(statusChangedSinceBase({ id: "c1", status: "ongoing" }, "not json")).toBe(true);
  });
  it("a stale tab that never saw the booking does not write its old status", () => {
    const base = JSON.stringify({ id: "c1", status: "ongoing", name: "A" });
    expect(statusChangedSinceBase({ id: "c1", status: "ongoing", name: "A edited" }, base)).toBe(false);
  });
  it("the tab that books (or reopens / cancels) the deal writes it", () => {
    expect(statusChangedSinceBase({ id: "c1", status: "booked" }, JSON.stringify({ id: "c1", status: "ongoing" }))).toBe(true);
    expect(statusChangedSinceBase({ id: "c1", status: "ongoing" }, JSON.stringify({ id: "c1", status: "booked" }))).toBe(true);
    expect(statusChangedSinceBase({ id: "c1", status: "cancelled" }, JSON.stringify({ id: "c1", status: "booked" }))).toBe(true);
  });
  it("a missing status reads as ongoing on both sides", () => {
    expect(statusChangedSinceBase({ id: "c1" }, JSON.stringify({ id: "c1", status: "ongoing" }))).toBe(false);
    expect(statusChangedSinceBase({ id: "c1", status: "ongoing" }, JSON.stringify({ id: "c1" }))).toBe(false);
  });
});

describe("keepRowStatus", () => {
  it("drops status from data, keeps the column value and flags the row", () => {
    const row = { id: "c1", status: "ongoing", name: "A", data: { id: "c1", status: "ongoing", name: "A", budget: 5 } };
    const out = keepRowStatus(row);
    expect(out.keep_status).toBe(true);
    expect(out.status).toBe("ongoing");
    expect(out.data).toEqual({ id: "c1", name: "A", budget: 5 });
    expect(row.data.status).toBe("ongoing"); // input untouched
  });
  it("leaves data without a status key as it is", () => {
    const out = keepRowStatus({ id: "c1", status: "booked", data: { id: "c1" } });
    expect(out.data).toEqual({ id: "c1" });
    expect(out.keep_status).toBe(true);
  });
});

import { rowToClient } from "./clientRow";
describe("rowToClient drops a saved _heavyFetched mark (review 2026-12-15)", () => {
  it("a row that carries the old in-memory mark loads without it, so Deal Check fetches its saved fields", () => {
    const c = rowToClient({ id: "c1", status: "booked", data: { id: "c1", name: "A", status: "booked", _heavyFetched: true } });
    expect(c._heavyFetched).toBeUndefined();
    expect(c.name).toBe("A");
    expect(c.status).toBe("booked");
  });
});
