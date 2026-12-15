import { describe, it, expect } from "vitest";
import { sameContent, sameContentExcept } from "./sessionData.js";

describe("sameContent (Deal Check background save skip)", () => {
  it("ignores key order, as a copy back from Postgres jsonb has its own", () => {
    expect(sameContent({ b: 1, a: { y: [1, 2], x: "s" } }, { a: { x: "s", y: [1, 2] }, b: 1 })).toBe(true);
  });
  it("a key holding undefined counts as missing", () => {
    expect(sameContent({ a: 1, c: undefined }, { a: 1 })).toBe(true);
    expect(sameContent(undefined, undefined)).toBe(true);
  });
  it("array order and real value changes still count", () => {
    expect(sameContent([1, 2], [2, 1])).toBe(false);
    expect(sameContent({ q: 40 }, { q: 41 })).toBe(false);
    expect(sameContent({ a: 1 }, { a: 1, b: 0 })).toBe(false);
    expect(sameContent(null, {})).toBe(false);
  });
});

describe("sameContentExcept", () => {
  it("a draft differing only in cachedAt is the same draft", () => {
    expect(sameContentExcept({ cards: { k: 1 }, cachedAt: "t1" }, { cachedAt: "t2", cards: { k: 1 } }, "cachedAt")).toBe(true);
  });
  it("any other change is not", () => {
    expect(sameContentExcept({ cards: { k: 1 }, cachedAt: "t1" }, { cards: { k: 2 }, cachedAt: "t1" }, "cachedAt")).toBe(false);
    expect(sameContentExcept(null, { cachedAt: "t" }, "cachedAt")).toBe(false);
  });
});
