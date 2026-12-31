// Admin → Settings → Master Data → Print Materials → 🧾 Printing Sales (owner 2026-12-31: "isme ek new tab banao printing sales krke aur usme same table
// bana do"): Print Materials' table - name + ₹/sqft, add / edit / delete with a confirm - kept in the settings row printingSales.
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MASTER_DATA_CHILDREN } from "../../lib/ims/tabAccess";

const src = readFileSync(resolve(__dirname, "AdminSettingsTab.jsx"), "utf8");

describe("Printing Sales tab", () => {
  it("sits inside the Print Materials tab, under its list - not a tab of its own (owner 2026-12-31: \"isko printing material ke andar hi bna do\")", () => {
    expect(src).not.toContain('id: "printingsales"');
    expect(MASTER_DATA_CHILDREN.map((m) => m.id)).not.toContain("printingsales");
    const sec = src.indexOf('<p className="font-bold text-gray-900 mb-1">🧾 Printing Sales</p>');
    expect(src.lastIndexOf('{activePanel === "printmaterials" && (', sec)).toBeGreaterThan(src.indexOf('<p className="font-bold text-gray-900 mb-1">🖨️ Print Materials</p>'));
  });
  it("saves through the settings writer, one list, never a table", () => {
    expect(src).toContain("const savePrintingSales = (fn) => setSettings((s) => ({ ...s, printingSales: fn(printingSalesOf(s)) }));");
    // starts as Print Materials' rows and rates until first edited ("ye same table bna do")
    expect(src).toContain('(st?.printMaterials || []).map((m) => ({ id: "PS-" + m.id, name: m.name || "", ratePerSqft: Number(m.ratePerSqft) || 0 })));');
    expect(src).toContain('savePrintingSales((list) => [...list, { id: "PS" + Date.now(), name, ratePerSqft: 0 }]);');
    expect(src).toContain('body: "Removes it from the Printing Sales list."');
  });
});
