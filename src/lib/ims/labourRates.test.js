import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { emptyLabourRates, labourRatesOf, crewTypesOf, mergeOpsVendors, autoTypeFor, typeRows, setInHouseRate, setVendorRate, addToType, removeFromType, unplacedOpsVendors, groupTypesBySize } from "./labourRates.js";

const TYPES = ["Drivers", "Labours", "Welders", "Flowerists", "Supervisors", "Electricians", "Truss Labour", "Fabric Bangali", "Carpenters", "Painters"];
const OPS = mergeOpsVendors({
  Structure: [{ id: 36, name: "Akib Carpentar Vendor FD" }, { id: 470, name: "SADDIK CARPENTER VENDOR" }, { id: 473, name: "jitendra carpenter labour thekedar" },
    { id: 12, name: "Satpal Labour Vendor" }, { id: 147, name: "Anil Sharma Welder Vendor" }, { id: 54, name: "Safiq Painter Vendor" }, { id: 151, name: "Jitendar AC Venodr" }],
  Tenting: [{ id: 32, name: "Sanjay Truss Dehari Vendor" }, { id: 54, name: "Safiq Painter Vendor" }],
  Fabric: [{ id: 27, name: "J.J Bangali Vendor" }],
  Lighting: [{ id: 252, name: "Sikander Light Dehari Vendor" }],
  Floral: [{ id: 5, name: "Pintu Florist Vendor" }, { id: 321, name: "Mansi flower" }],
});

describe("shape", () => {
  it("normalises anything stored", () => {
    expect(labourRatesOf(undefined)).toEqual(emptyLabourRates());
    const d = labourRatesOf({ types: { Carpenters: { inHouse: "900", rates: { "ops:36": 950, "ops:1": "", "ops:2": -1 }, added: ["own:x", "own:x"], removed: 5 } } });
    expect(d.types.Carpenters).toEqual({ inHouse: 900, rates: { "ops:36": 950 }, names: {}, added: ["own:x"], removed: [] });
  });
  it("reads a value stored as JSON text too", () => {
    expect(labourRatesOf(JSON.stringify({ types: { Painters: { inHouse: 700 } } })).types.Painters.inHouse).toBe(700);
    expect(labourRatesOf("not json")).toEqual(emptyLabourRates());
  });
  it("crew types come from Dihari Timings, without the old In-house Labour type", () => {
    expect(crewTypesOf({ Labours: {}, Carpenters: {}, "In-house Labour": {} })).toEqual(["Labours", "Carpenters"]);
    expect(crewTypesOf(null)).toEqual([]);
  });
  it("Ops vendors listed under several departments merge into one", () => {
    expect(OPS.filter((o) => o.name === "Safiq Painter Vendor")).toHaveLength(1);
    expect(OPS.find((o) => o.name === "Safiq Painter Vendor").depts).toEqual(["Structure", "Tenting"]);
  });
});

describe("a vendor's table comes from its name", () => {
  it.each([
    ["Akib Carpentar Vendor FD", "Carpenters"], ["jitendra carpenter labour thekedar", "Carpenters"], ["Satpal Labour Vendor", "Labours"],
    ["Anil Sharma Welder Vendor", "Welders"], ["Safiq Painter Vendor", "Painters"], ["Sanjay Truss Dehari Vendor", "Truss Labour"],
    ["J.J Bangali Vendor", "Fabric Bangali"], ["Sikander Light Dehari Vendor", "Electricians"], ["Pintu Florist Vendor", "Flowerists"],
    ["Mansi flower", "Flowerists"], ["Puran Dehari Labour Vendor FD ( Layak)", "Labours"], ["Gopal labour thekedar rampur", "Labours"],
    ["Jitendar AC Venodr", null], ["Big party zone", null],
  ])("%s -> %s", (name, type) => expect(autoTypeFor(name, TYPES)).toBe(type));
  it("a crew type added later matches its own name", () => {
    expect(autoTypeFor("Ramesh Plumber Vendor", [...TYPES, "Plumbers"])).toBe("Plumbers");
  });
});

describe("table rows", () => {
  it("Carpenters lists its carpenters A-Z", () => {
    expect(typeRows(emptyLabourRates(), "Carpenters", OPS, TYPES).map((r) => r.name)).toEqual(["Akib Carpentar Vendor FD", "jitendra carpenter labour thekedar", "SADDIK CARPENTER VENDOR"]);
  });
  it("in-house and vendor rates save per table; blank clears, 0 stays", () => {
    let d = setInHouseRate(emptyLabourRates(), "Carpenters", "900");
    d = setVendorRate(d, "Carpenters", "ops:36", "Akib Carpentar Vendor FD", "950");
    d = setVendorRate(d, "Painters", "ops:54", "Safiq Painter Vendor", "0");
    expect(d.types.Carpenters.inHouse).toBe(900);
    expect(typeRows(d, "Carpenters", OPS, TYPES).find((r) => r.key === "ops:36").rate).toBe(950);
    expect(d.types.Painters.rates).toEqual({ "ops:54": 0 });
    d = setInHouseRate(d, "Carpenters", "");
    expect(d.types.Carpenters.inHouse).toBeUndefined();
    d = setVendorRate(d, "Carpenters", "ops:36", "Akib Carpentar Vendor FD", "");
    expect(d.types.Carpenters.rates).toEqual({});
  });
  it("add an Ops vendor or a typed name; refuse duplicates, empty and in-house", () => {
    let r = addToType(emptyLabourRates(), "Carpenters", "jitendar ac venodr", OPS, TYPES);
    expect(typeRows(r.next, "Carpenters", OPS, TYPES).map((x) => x.key)).toContain("ops:151");
    r = addToType(r.next, "Carpenters", "  Mohan   Mistri ", OPS, TYPES);
    const own = typeRows(r.next, "Carpenters", OPS, TYPES).find((x) => x.name === "Mohan Mistri");
    expect(own.key).toMatch(/^own:/);
    expect(addToType(r.next, "Carpenters", "akib carpentar vendor fd", OPS, TYPES).error).toMatch(/already in Carpenters/);
    expect(addToType(r.next, "Carpenters", "mohan mistri", OPS, TYPES).error).toMatch(/already/);
    expect(addToType(r.next, "Carpenters", " ", OPS, TYPES).error).toBeTruthy();
    expect(addToType(r.next, "Carpenters", "In-house team", OPS, TYPES).error).toMatch(/first row/);
  });
  it("remove takes a name match out for good (and its rate); adding it back works", () => {
    let d = setVendorRate(emptyLabourRates(), "Carpenters", "ops:473", "jitendra carpenter labour thekedar", 800);
    d = removeFromType(d, "Carpenters", "ops:473");
    expect(typeRows(d, "Carpenters", OPS, TYPES).map((r) => r.key)).not.toContain("ops:473");
    expect(d.types.Carpenters.rates).toEqual({});
    d = addToType(d, "Carpenters", "jitendra carpenter labour thekedar", OPS, TYPES).next;
    expect(typeRows(d, "Carpenters", OPS, TYPES).map((r) => r.key)).toContain("ops:473");
  });
  it("removing a typed-in vendor drops it", () => {
    let d = addToType(emptyLabourRates(), "Painters", "Mohan", OPS, TYPES).next;
    const key = typeRows(d, "Painters", OPS, TYPES).find((r) => r.name === "Mohan").key;
    d = removeFromType(d, "Painters", key);
    expect(typeRows(d, "Painters", OPS, TYPES).map((r) => r.name)).not.toContain("Mohan");
  });
  it("a saved rate still shows by its saved name if Ops' list doesn't load", () => {
    const d = setVendorRate(emptyLabourRates(), "Carpenters", "ops:36", "Akib Carpentar Vendor FD", 950);
    expect(typeRows(d, "Carpenters", [], TYPES)).toEqual([{ key: "ops:36", name: "Akib Carpentar Vendor FD", rate: 950, auto: false, fromOps: true }]);
  });
  it("Ops vendors in no table are listed; adding one places it", () => {
    expect(unplacedOpsVendors(emptyLabourRates(), OPS, TYPES).map((o) => o.name)).toEqual(["Jitendar AC Venodr"]);
    const d = addToType(emptyLabourRates(), "Electricians", "Jitendar AC Venodr", OPS, TYPES).next;
    expect(unplacedOpsVendors(d, OPS, TYPES)).toEqual([]);
  });
});

describe("table order", () => {
  it("small tables in one group, big ones in another, each in Dihari Timings' order", () => {
    const many = mergeOpsVendors({ Floral: Array.from({ length: 7 }, (_, i) => ({ id: 900 + i, name: `Florist ${i}` })), Structure: [{ id: 36, name: "Akib Carpentar Vendor FD" }] });
    expect(groupTypesBySize(emptyLabourRates(), many, ["Flowerists", "Labours", "Carpenters", "Drivers"])).toEqual({ small: ["Labours", "Carpenters", "Drivers"], big: ["Flowerists"] });
  });
});

describe("wiring", () => {
  const admin = readFileSync(new URL("../../pages/ims/AdminSettingsTab.jsx", import.meta.url), "utf8");
  const access = readFileSync(new URL("./tabAccess.js", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../../pages/ims/LabourRatesPanel.jsx", import.meta.url), "utf8");
  it("Admin → Settings lists and renders it; role access knows it", () => {
    expect(admin).toContain('{ id: "labourrates", label: "🧾 Labour Rates" }');
    expect(admin).toMatch(/activePanel === "labourrates" && <LabourRatesPanel settings=\{settings\} setSettings=\{canEdit \? setSettings : null\}/);
    expect(access).toContain('{ id: "labourrates", label: "🧾 Labour Rates" }');
  });
  it("one table per Dihari Timings crew type, saved to settings.labourRates", () => {
    expect(panel).toContain("crewTypesOf(settings?.dihariSchemes)");
    expect(panel).toContain("groupTypesBySize(data, ops.list, types)");
    expect(panel).toContain('[["small", groups.small], ["big", groups.big]]');
    expect(panel).toContain("[LABOUR_RATES_KEY]: fn(labourRatesOf(labourRatesIn(s)");
    expect(panel).toContain("const data = labourRatesOf(labourRatesIn(settings));");
    expect(panel).toContain("Remove {r.name} from {type}?");
  });
  it("the tables appear at once, after Ops' vendor list is in; the list is kept for the session (owner 2026-12-30)", () => {
    expect(panel).toContain('ops.state !== "loading" && [["small", groups.small], ["big", groups.big]]');
    expect(panel).toContain('ops.state !== "loading" && types.length === 0');
    expect(panel).toContain("loadOpsVendorsOnce().then(");
    expect(panel).toContain("withTimeout(fetchOpsVendors(d), OPS_WAIT_MS)");
    expect(panel).toContain("if (list.length) opsCache = ");
  });
});
