import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { emptyLabourRates, labourRatesOf, setInHouseRate, setVendorRate, addVendor, renameVendor, removeVendor } from "./labourRates.js";

describe("labourRatesOf", () => {
  it("fills the full shape from nothing", () => {
    expect(labourRatesOf(undefined)).toEqual(emptyLabourRates());
    expect(labourRatesOf("junk")).toEqual({ inHouse: {}, vendors: [] });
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
  });
});
