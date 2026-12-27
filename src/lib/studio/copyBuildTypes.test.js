import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { copyPickTypes } from "./copyBuildTypes";

// Owner 2026-12-27: "isme apni khud ki deal nhi dikhri ye krdo, aur usme ek check lagana ki function type same na ho jisme vo
// new copy krenge verna confusion hogi".
describe("copyPickTypes - a copied function never lands as a type the deal already has", () => {
  it("from this same deal: always asks, and the deal's own types are refused", () => {
    const r = copyPickTypes({ picks: { 0: {} }, srcTypes: { 0: "Wedding" }, takenTypes: ["Wedding", "Haldi"], own: true });
    expect(r[0]).toEqual({ ask: true, type: "", error: "Pick a function type" });
    expect(copyPickTypes({ picks: { 0: { type: "haldi " } }, srcTypes: { 0: "Wedding" }, takenTypes: ["Wedding", "Haldi"], own: true })[0].error)
      .toBe("This deal already has a haldi - pick another type");
    expect(copyPickTypes({ picks: { 0: { type: "Reception" } }, srcTypes: { 0: "Wedding" }, takenTypes: ["Wedding", "Haldi"], own: true })[0])
      .toEqual({ ask: true, type: "Reception", error: "" });
  });
  it("from another client: a type this deal does not have keeps its own type, no question", () => {
    expect(copyPickTypes({ picks: { 1: {} }, srcTypes: { 1: "Mehendi" }, takenTypes: ["Wedding"] })[1]).toEqual({ ask: false, type: "Mehendi", error: "" });
  });
  it("from another client: a type this deal already has (not the one loading into the open function) is asked for", () => {
    const r = copyPickTypes({ picks: { 0: {}, 2: {} }, srcTypes: { 0: "Wedding", 2: "Haldi" }, takenTypes: ["Wedding", "Haldi"], claimedIdx: 0 });
    expect(r[0]).toEqual({ ask: false, type: "Wedding", error: "" }); // loads into the open Wedding - not a new function
    expect(r[2]).toMatchObject({ ask: true, error: "This deal already has a Haldi - pick another type" });
  });
  it("two copies of the same type in one go: the first keeps it, the second is asked, and the two can't be typed alike", () => {
    const r = copyPickTypes({ picks: { 0: {}, 1: {} }, srcTypes: { 0: "Sangeet", 1: "Sangeet" }, takenTypes: ["Wedding"] });
    expect(r[0]).toEqual({ ask: false, type: "Sangeet", error: "" });
    expect(r[1]).toMatchObject({ ask: true, error: "Another copy is already Sangeet - pick another type" });
    const r2 = copyPickTypes({ picks: { 0: {}, 1: { type: "Sangeet" } }, srcTypes: { 0: "Sangeet", 1: "Sangeet" }, takenTypes: ["Wedding"] });
    expect(r2[1].error).toBe("Two copies can't both be Sangeet");
    expect(r2[0].error).toBe("Two copies can't both be Sangeet");
  });
  it("a source function with no type is asked for", () => {
    expect(copyPickTypes({ picks: { 0: {} }, srcTypes: { 0: "" }, takenTypes: ["Wedding"] })[0].ask).toBe(true);
  });
});

describe("the copy picker lists this deal and applies the check (source pins)", () => {
  const modal = readFileSync(resolve(__dirname, "../../components/studio/CopyBuildModal.jsx"), "utf8").replace(/\r\n/g, "\n");
  const app = readFileSync(resolve(__dirname, "../../pages/studio/StudioApp.jsx"), "utf8");
  it("this deal is read live from Studio and shown first, tagged", () => {
    expect(modal).toContain("const [own] = useState(() => { try { return getOwnDeal ? getOwnDeal() : null; } catch { return null; } });");
    expect(modal).toContain("const candidates = others.own ? [others.own, ...others.list] : others.list;");
    expect(modal).toContain(">This deal</span>");
    expect(app).toMatch(/snapshots\[i\] = i === onCanvas \? snapshotBuildState\(\) : \(fnBuilds\[i\] \|\| saved\[i\] \|\| null\);/);
    expect(app).toContain("copyBuildsFromClient, ownDealForCopy,");
  });
  it("a function of this deal never loads into the open one; every copy needs a clean type before Copy", () => {
    expect(modal).toContain("if (isOwn) return false;");
    expect(modal).toContain("&& !typeInfo[i]?.error));");
    expect(modal).toContain('type: typeInfo[idx]?.type || meta.type || "",');
  });
  it("both screens with the button pass this deal in", () => {
    for (const f of ["../../pages/studio/views/StudioBrowse.jsx", "../../pages/studio/views/StudioBuild.jsx"]) {
      expect(readFileSync(resolve(__dirname, f), "utf8")).toContain("getOwnDeal={ownDealForCopy} taxonomyEventTypes={taxonomy?.eventType}");
    }
  });
});
