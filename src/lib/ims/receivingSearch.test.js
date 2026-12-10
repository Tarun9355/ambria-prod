import { describe, it, expect } from "vitest";
import { rowMatchesQuery, statusWords, searchTerms } from "./receivingSearch.js";

const bowTie = ["Bow Tie Maroon", "Fabric", "DL1LAN1814", "LALU", "", statusWords({ short: false })];
const pedestal = ["Wooden Pedestal", "Floral", "", "", "", statusWords({ missing: true, short: true })];
const liza = ["Liza - Red", "Fabric", "HR55 AB 1234", "Ramesh", "Only the extra to bring", statusWords({ flagged: true })];

describe("receiving search", () => {
  it("empty query matches everything", () => {
    expect(searchTerms("   ")).toEqual([]);
    expect(rowMatchesQuery("", pedestal)).toBe(true);
  });
  it("item name, any case, partial", () => {
    expect(rowMatchesQuery("bow", bowTie)).toBe(true);
    expect(rowMatchesQuery("MAROON", bowTie)).toBe(true);
    expect(rowMatchesQuery("pedestal", bowTie)).toBe(false);
  });
  it("every word must match, in any order", () => {
    expect(rowMatchesQuery("lalu bow", bowTie)).toBe(true);
    expect(rowMatchesQuery("red liza", liza)).toBe(true);
    expect(rowMatchesQuery("lalu pedestal", bowTie)).toBe(false);
  });
  it("truck number typed with or without spaces / dashes", () => {
    for (const q of ["dl1lan", "DL 1 LAN", "dl-1lan1814", "1814"]) expect(rowMatchesQuery(q, bowTie)).toBe(true);
    expect(rowMatchesQuery("hr55ab", liza)).toBe(true);
  });
  it("department and driver", () => {
    expect(rowMatchesQuery("floral", pedestal)).toBe(true);
    expect(rowMatchesQuery("ramesh", liza)).toBe(true);
  });
  it("state words: short, not loaded, flag", () => {
    expect(rowMatchesQuery("short", pedestal)).toBe(true);
    expect(rowMatchesQuery("short", bowTie)).toBe(false);
    expect(rowMatchesQuery("not loaded", pedestal)).toBe(true);
    expect(rowMatchesQuery("missing", bowTie)).toBe(false);
    expect(rowMatchesQuery("flag", liza)).toBe(true);
    expect(rowMatchesQuery("flag", bowTie)).toBe(false);
  });
  it("punctuation / emoji in the query is ignored, not a crash", () => {
    expect(rowMatchesQuery("liza (red)!", liza)).toBe(true);
    expect(rowMatchesQuery("🔍", liza)).toBe(true);
  });
  it("Hindi text matches too", () => {
    expect(rowMatchesQuery("गेंदा", ["गेंदा माला", "Floral"])).toBe(true);
  });
});
