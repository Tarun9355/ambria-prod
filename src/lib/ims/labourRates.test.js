import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { emptyLabourRates, labourRatesOf, mergeOpsVendors, vendorTables, setTableRate, hideOpsVendor, showOpsVendor, setInHouseRate, setVendorRate, addVendor, renameVendor, removeVendor } from "./labourRates.js";

describe("labourRatesOf", () => {
  it("fills the full shape from nothing", () => {
    expect(labourRatesOf(undefined)).toEqual(emptyLabourRates());
    expect(labourRatesOf("junk")).toEqual({ inHouse: {}, vendors: [], hiddenOps: [] });
  });
  it("keeps real rates (0 included), drops blank / negative / text", () => {
    const d = labourRatesOf({ inHouse: { Floral: 800, Fabric: 0, Lighting: "", Tenting: -5, Others: "abc", Structure: "950" } });
    expect(d.inHouse).toEqual({ Floral: 800, Fabric: 0, Structure: 950 });
  });
  it("drops vendors with no name and trims names", () => {
    const d = labourRatesOf({ vendors: [{ id: "a", name: "  Raju Tent  ", rates: { Tenting: 700 } }, { id: "b", name: " " }, null] });
    expect(d.vendors).toEqual([{ id: "a", name: "Raju Tent", rates: { Tenting: 700 } }]);
  });
});

describe("setting rates", () => {
  it("sets, clears with blank, and keeps 0", () => {
    let d = setInHouseRate(emptyLabourRates(), "Floral", "800");
    expect(d.inHouse).toEqual({ Floral: 800 });
    d = setInHouseRate(d, "Fabric", "0");
    expect(d.inHouse).toEqual({ Floral: 800, Fabric: 0 });
    d = setInHouseRate(d, "Floral", "");
    expect(d.inHouse).toEqual({ Fabric: 0 });
  });
  it("vendor rate touches only that vendor", () => {
    let d = addVendor(emptyLabourRates(), "Raju").next;
    d = addVendor(d, "Shyam").next;
    const [raju, shyam] = d.vendors;
    d = setVendorRate(d, raju.id, "Tenting", 650);
    expect(d.vendors[0].rates).toEqual({ Tenting: 650 });
    expect(d.vendors[1]).toEqual(shyam);
  });
});

describe("add / rename / remove vendor", () => {
  it("adds with a fresh id and a cleaned name", () => {
    const { next } = addVendor(emptyLabourRates(), "  Raju   Tent ");
    expect(next.vendors).toHaveLength(1);
    expect(next.vendors[0].name).toBe("Raju Tent");
    expect(next.vendors[0].id).toMatch(/^v/);
    expect(next.vendors[0].rates).toEqual({});
  });
  it("refuses empty, in-house, and duplicate names (case-insensitive)", () => {
    const d = addVendor(emptyLabourRates(), "Raju").next;
    expect(addVendor(d, "  ").error).toBeTruthy();
    expect(addVendor(d, "In-house team").error).toMatch(/own table/);
    expect(addVendor(d, "inhouse").error).toMatch(/own table/);
    expect(addVendor(d, "RAJU").error).toMatch(/already/);
  });
  it("renames, allowing its own name but not another's", () => {
    let d = addVendor(emptyLabourRates(), "Raju").next;
    d = addVendor(d, "Shyam").next;
    const id = d.vendors[0].id;
    expect(renameVendor(d, id, "raju").next.vendors[0].name).toBe("raju");
    expect(renameVendor(d, id, "Shyam").error).toMatch(/already/);
    expect(renameVendor(d, id, "").error).toBeTruthy();
    const r = renameVendor(d, id, "Raju & Sons").next;
    expect(r.vendors.map((v) => v.name)).toEqual(["Raju & Sons", "Shyam"]);
  });
  it("removes only that vendor, in-house untouched", () => {
    let d = setInHouseRate(emptyLabourRates(), "Floral", 800);
    d = addVendor(d, "Raju").next;
    d = addVendor(d, "Shyam").next;
    const out = removeVendor(d, d.vendors[0].id);
    expect(out.vendors.map((v) => v.name)).toEqual(["Shyam"]);
    expect(out.inHouse).toEqual({ Floral: 800 });
  });
});

describe("Ambria Ops vendors (one table each)", () => {
  const ops = mergeOpsVendors({
    Floral: [{ id: 5, name: "Pintu Florist Vendor" }, { id: 458, name: "Sivender Labour Vendor" }],
    Structure: [{ id: 458, name: "Sivender  Labour Vendor" }, { id: 12, name: "Satpal Labour Vendor" }],
    Transport: [],
  });
  it("merges a vendor listed under several departments, A-Z", () => {
    expect(ops.map((o) => [o.opsId, o.name, o.depts])).toEqual([
      ["5", "Pintu Florist Vendor", ["Floral"]],
      ["12", "Satpal Labour Vendor", ["Structure"]],
      ["458", "Sivender Labour Vendor", ["Floral", "Structure"]],
    ]);
  });
  it("every Ops vendor gets a table, hand-added ones after", () => {
    const d = addVendor(emptyLabourRates(), "Mohan Crew", ops).next;
    const t = vendorTables(d, ops);
    expect(t.map((x) => x.name)).toEqual(["Pintu Florist Vendor", "Satpal Labour Vendor", "Sivender Labour Vendor", "Mohan Crew"]);
    expect(t[0]).toMatchObject({ opsId: "5", entryId: null, rates: {}, fromOps: true });
    expect(t[3]).toMatchObject({ opsId: null, fromOps: false });
  });
  it("a rate on an Ops vendor saves an entry tied to its Ops id", () => {
    let d = emptyLabourRates();
    d = setTableRate(d, vendorTables(d, ops)[0], "Floral", "700");
    expect(d.vendors).toHaveLength(1);
    expect(d.vendors[0]).toMatchObject({ opsId: "5", name: "Pintu Florist Vendor", rates: { Floral: 700 } });
    d = setTableRate(d, vendorTables(d, ops)[0], "Others", 500);
    expect(d.vendors).toHaveLength(1);
    expect(vendorTables(d, ops)[0].rates).toEqual({ Floral: 700, Others: 500 });
  });
  it("a hand-added vendor that Ops later lists is linked by name, not shown twice", () => {
    let d = { ...emptyLabourRates(), vendors: [{ id: "x", name: "pintu florist vendor", rates: { Floral: 650 } }] };
    const t = vendorTables(d, ops);
    expect(t.filter((x) => /pintu/i.test(x.name))).toHaveLength(1);
    expect(t[0]).toMatchObject({ entryId: "x", rates: { Floral: 650 } });
    d = setTableRate(d, t[0], "Floral", 680);
    expect(d.vendors[0]).toMatchObject({ id: "x", opsId: "5", rates: { Floral: 680 } });
  });
  it("removing an Ops vendor hides it and keeps its rates; adding its name back restores it", () => {
    let d = setTableRate(emptyLabourRates(), vendorTables(emptyLabourRates(), ops)[0], "Floral", 700);
    d = hideOpsVendor(d, "5");
    expect(vendorTables(d, ops).map((x) => x.name)).not.toContain("Pintu Florist Vendor");
    const r = addVendor(d, "PINTU florist vendor", ops);
    expect(r.restored).toBe("Pintu Florist Vendor");
    expect(vendorTables(r.next, ops)[0].rates).toEqual({ Floral: 700 });
    expect(showOpsVendor(d, "5").hiddenOps).toEqual([]);
  });
  it("an Ops name can't be added or used as a rename", () => {
    const d = addVendor(emptyLabourRates(), "Mohan", ops).next;
    expect(addVendor(d, "satpal labour vendor", ops).error).toMatch(/Ambria Ops/);
    expect(renameVendor(d, d.vendors[0].id, "Satpal Labour Vendor", ops).error).toMatch(/Ambria Ops/);
  });
  it("if Ops' list doesn't load, saved Ops vendors with rates still show", () => {
    const d = setTableRate(emptyLabourRates(), vendorTables(emptyLabourRates(), ops)[1], "Structure", 800);
    const t = vendorTables(d, []);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ name: "Satpal Labour Vendor", opsId: "12", rates: { Structure: 800 } });
  });
});

describe("wiring", () => {
  const admin = readFileSync(new URL("../../pages/ims/AdminSettingsTab.jsx", import.meta.url), "utf8");
  const access = readFileSync(new URL("./tabAccess.js", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../../pages/ims/LabourRatesPanel.jsx", import.meta.url), "utf8");
  it("Admin → Settings lists and renders the Labour Rates panel", () => {
    expect(admin).toContain('{ id: "labourrates", label: "🧾 Labour Rates" }');
    expect(admin).toMatch(/activePanel === "labourrates" && <LabourRatesPanel settings=\{settings\} setSettings=\{canEdit \? setSettings : null\}/);
  });
  it("role access knows the sub-tab", () => {
    expect(access).toContain('{ id: "labourrates", label: "🧾 Labour Rates" }');
  });
  it("the panel saves to settings.labourRates through the shared rules", () => {
    expect(panel).toMatch(/labourRates: fn\(labourRatesOf\(s\?\.labourRates/);
    expect(panel).toContain("DEPTS");
    expect(panel).toMatch(/fetchOpsVendors\(d\)/);
    expect(panel).toContain("vendorTables(data, ops.list)");
  });
});
