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

// Owner 2026-12-27: "copy into wala bana do" - a copy can go into a function of this deal with no build yet (made in Event Info).
describe("Copy into an empty function of this deal (source pins)", () => {
  const modal = readFileSync(resolve(__dirname, "../../components/studio/CopyBuildModal.jsx"), "utf8").replace(/\r\n/g, "\n");
  const app = readFileSync(resolve(__dirname, "../../pages/studio/StudioApp.jsx"), "utf8");
  it("offers this deal's functions with nothing built yet, and New function", () => {
    expect(modal).toContain("const dealTargets = own ? (own.functions || []).map((f, i) => ({ i, f, hasBuild: fnSnapHasData(own.snapshots?.[i]) })) : [];");
    expect(modal).toContain("const emptyTargets = dealTargets.filter((t) => !t.hasBuild);");
    expect(modal).toContain('{ key: "new", label: "New function", sub: "", taken: false }');
    expect(modal).toContain("const targetTakenBy = (t, i) => pickedIdxs.some((j) => j !== i && j !== claimedIdx && intoOf(j) === t);");
  });
  it("a copy going into an existing function asks nothing - no type, date, venue or shift", () => {
    expect(modal).toContain('const newIdxs = pickedIdxs.filter((i) => i === claimedIdx || intoOf(i) === "new");');
    expect(modal).toContain('i === claimedIdx || intoOf(i) !== "new" ||');
  });
  it("the function on screen takes it onto the canvas, any other into its own build slot", () => {
    expect(modal).toContain("if (into === own?.activeIdx) intoCurrent = { build: JSON.parse(JSON.stringify(build)) };");
    expect(modal).toContain("else intoExisting.push({ fnIdx: into, build: JSON.parse(JSON.stringify(build)) });");
    expect(app).toContain("intoExisting.forEach((it) => { next[it.fnIdx] = buildWithoutTrussFoc(it.build); });");
    expect(app).toMatch(/if \(pastLockedFn\(it\.fnIdx\)\) \{ showMsg\(BUILD_PAST_LOCK_NOTE, "red"\); return false; \}/);
    expect(app).toContain("return { name: clientName || \"\", functions, snapshots, activeIdx: onCanvas };");
  });
});

describe("Copy into: this deal's empty function is the default (owner 2026-12-27: \"ye puche hi na agar dala hua hai event info pe toh\")", () => {
  const modal = readFileSync(resolve(__dirname, "../../components/studio/CopyBuildModal.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("an unpicked copy takes the first empty function no other copy holds; New function only when none is free or picked", () => {
    // set when the copy is ticked, so ticking another copy later never moves it
    expect(modal).toContain("const free = emptyTargets.find(({ i: t }) => !held.has(t) && !(isOwn && t === idx))");
    // owner 2026-12-27 "mujhe wedding ka hi dalna hai": within this deal with nothing empty, the next function with a build (replaced, asked first)
    expect(modal).toContain("|| (isOwn ? dealTargets.find(({ i: t }) => !held.has(t) && t !== idx) : null);");
    expect(modal).toContain('into: free ? free.i : "new" } };');
    expect(modal).toContain('return claimedIdx != null && v === own?.activeIdx ? "new" : v;');
  });
});

describe("Copy into a function that already has a build replaces it, after asking (owner 2026-12-27: \"mujhe wedding ka hi dalna hai\")", () => {
  const modal = readFileSync(resolve(__dirname, "../../components/studio/CopyBuildModal.jsx"), "utf8").replace(/\r\n/g, "\n");
  const app = readFileSync(resolve(__dirname, "../../pages/studio/StudioApp.jsx"), "utf8");
  it("every function of this deal is offered, one with a build marked and warned", () => {
    expect(modal).toContain("const targetsFor = (i) => dealTargets.filter(");
    expect(modal).toContain('...(hasB ? ["has a build"] : [])');
    expect(modal).toContain("Replaces the build already on");
  });
  it("Studio names every function whose build is replaced in one question before anything changes", () => {
    expect(app).toContain("fnSnapHasDataPure(fnBuildsRef.current[it.fnIdx] || savedSnaps[it.fnIdx] || null)");
    expect(app).toContain("if (!confirmed && (replacingOpen || replacing.length)) {");
    expect(app).toContain("askConfirm(`Replace the current build of ${names.join(\", \")}?");
  });
});

