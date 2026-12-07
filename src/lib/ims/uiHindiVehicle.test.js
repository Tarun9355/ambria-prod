import { describe, it, expect } from "vitest";
import { uiHindi } from "./uiHindi.js";

// Owner ask 2026-12-07: "vehicle number eng mai hi rehne do" - Hindi mode turned DL1LAN1814 into डीएल1एलएएन1814.
describe("a vehicle number stays in English in Hindi mode", () => {
  it("the number as written, the words around it still turn", () => {
    for (const v of ["DL1LAN1814", "HR55AK9613", "Dl1lar6853", "DL1MB", "DL 1MB 6474", "DL1MB 5621", "DL9CAR4073"]) expect(uiHindi(v)).toContain(v);
    const t = uiHindi("DL1LAN1814 · LALU");
    expect(t).toContain("DL1LAN1814");
    expect(t).toMatch(/[ऀ-ॿ]/); // the driver's name still in Devanagari
    expect(uiHindi("🚛 DL1MB6971 · Somvir")).toContain("DL1MB6971");
  });
  it("plain words are untouched by the rule", () => {
    expect(uiHindi("Report issue")).toMatch(/[ऀ-ॿ]/);
    expect(uiHindi("Report issue")).not.toMatch(/[A-Za-z]/);
  });
});
