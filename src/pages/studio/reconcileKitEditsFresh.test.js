import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-03: "Chivari Chair ×6 - Removed 1 item ×4 by Bhaskar" on a sold deal nobody edited. A reconcile that ran
// before the client's Deal Check state loaded walked kits with their plain parts, so a part swapped into a kit dropped out, was
// logged "Removed" under whoever had Studio open, and came back on the next run.
describe("sold-deal reconcile: kit edits read fresh when Deal Check is not loaded", () => {
  const s = readFileSync(new URL("./StudioApp.jsx", import.meta.url), "utf8");
  const body = s.slice(s.indexOf("const dcsAtStart = dcStateRef.current || {};"));
  it("reads this client's own dcKitEdits from its row when not ready", () => {
    expect(s).toContain('supabase.from("client_ledger").select("k:data->dcKitEdits").eq("id", clientId).maybeSingle()');
    expect(body).toContain("if (!manualReady) {");
    expect(body).toContain("const k = await fetchKitEdits(cli.id);");
  });
  it("the kit walk uses that (kitEditsNow is set before the card loop)", () => {
    expect(body.indexOf("await fetchKitEdits(cli.id)")).toBeLessThan(body.indexOf("const edited = kitEditsNow?.[fnIdx]?.[cardKey];"));
  });
  it("if the read fails: no change logged and the baseline is kept", () => {
    expect(body).toContain("if (isFirstRun || kitEditsUnknown) return;");
    expect(body.indexOf("if (kitEditsUnknown) return;")).toBeLessThan(body.indexOf("dcReservedInventory: requiredByFn, dcReservedUnits: unitsNow"));
  });
});
