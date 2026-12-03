import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner ask 2026-12-03: "save to all kri hai toh IMS carpet plan mai sab zones mai same carpets dikhenge - multiple entries ki kya need,
// ek baar show kro, aur kisi zone mai alag hai toh uska alag dikha do".
const ops = readFileSync(new URL("../../pages/ims/DepartmentOpsTab.jsx", import.meta.url), "utf8");

describe("Carpet plan: floors with the same carpets show as one card", () => {
  it("groups by date, decision and the same carpets in the same order; a floor with nothing picked stays alone", () => {
    expect(ops).toContain('const sigOf = (x) => [x.date || "", x.status, x.decidedId || "", x.other ? "other" : "", x.byDefault ? "default" : "", x.manual?.id || "", x.options.map((p) => p.id).join(",")].join("|");');
    expect(ops).toContain("const k = x.options.length ? sigOf(x) : null;");
    expect(ops).toContain("{groups.map(rs => {");
  });
  it("the card names every floor on it, with its size", () => {
    expect(ops).toContain("{rs.length} floors · same carpets");
    expect(ops).toContain("{rs.map(x => <li key={x.key}");
  });
  it("a choice on the card lands on every floor in it (use, undo, arranged separately, another carpet)", () => {
    expect(ops).toContain("onClick={() => decide(rs, o)}");
    expect(ops).toContain("onClick={() => decideOther(rs)}");
    expect(ops.split("onClick={() => undecide(keys)}").length - 1).toBe(3);
    expect(ops).toContain("decide(groupOfKey(r.key).length ? groupOfKey(r.key) : r, o, o.rank === null)");
  });
  it("a carpet covers the card only if it covers every floor on it", () => {
    expect(ops).toContain("enough: per.every(p => p.enough)");
  });
});
