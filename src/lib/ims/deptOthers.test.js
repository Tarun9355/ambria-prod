import { describe, it, expect, vi } from "vitest";
import { DEPTS, catToDept, catToDeptStrict, makeSubcatDept, poolLabourDept } from "./deptClassify.js";
import { PDF_HI } from "./pdfI18n.js";

describe("Others department (owner ask 2026-12-17) - only what Settings → Departments maps to it", () => {
  it("is one of the departments, after the 7 build departments", () => {
    expect(DEPTS[DEPTS.length - 1]).toBe("Others");
    expect(DEPTS.slice(0, 7)).toEqual(["Furniture", "Floral", "Structure", "Tenting", "Transport", "Lighting", "Fabric"]);
  });

  it("nothing lands there by itself - an unmapped category with no keyword still goes to Structure", () => {
    expect(catToDept("Uncategorized")).toBe("Structure");
    expect(catToDeptStrict("Uncategorized")).toBe(null);
  });

  it("a category or sub-category mapped to Others in Settings goes there", () => {
    const cfg = { uncategorized: "Others", "gift hampers": "Others" };
    expect(catToDept("Uncategorized", cfg)).toBe("Others");
    expect(catToDeptStrict("Gift Hampers", cfg)).toBe("Others");
    const subDept = makeSubcatDept([{ cat: "Uncategorized", subCat: "Misc" }], cfg);
    expect(subDept("Misc")).toBe("Others"); // no keyword of its own: inherits its category's mapping
  });

  it("its labour pools into Structure like every non-Floral department", () => {
    expect(poolLabourDept("Others")).toBe("Structure");
  });

  it("has a Hindi name for the PDF", () => {
    expect(PDF_HI.Others).toBeTruthy();
  });

  it("Ambria Ops is never asked for an Others category", async () => {
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: true, json: async () => [] });
    const { fetchOpsExpenses } = await import("./opsExpenses.js");
    const { fetchOpsVendors } = await import("./opsVendors.js");
    expect(await fetchOpsExpenses("C-1", "decor", "Others")).toEqual([]);
    expect(await fetchOpsVendors("Others")).toEqual([]);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
