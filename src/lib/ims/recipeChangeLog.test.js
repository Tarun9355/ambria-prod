import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { affectedOrderIds } from "./affectedOrders.js";
import { makeAmendRequest } from "./amend.js";

// Owner ask 2026-12-01: "sab sold deal mai jo bhi changes hote hai sab dikhna chaiye" - a flower
// recipe edit (IMS -> Flowers -> Recipes, AdminSettingsTab.jsx mode="patterns") is global master
// data: it silently changes every sold deal's live floral plan with nothing in that deal's own
// Activity log saying why. Every synced deal that uses the edited recipe now gets a "logged"
// amend_requests row (the exact mechanism/table a Build edit already writes through), department
// "Floral", items: [{ name, change: "recipe_changed" }] — source-reading, since AdminSettingsTab.jsx
// is too large to mount here (same posture as recipeTyping.test.js's own wiring check).
describe("AdminSettingsTab wires a recipe edit into the Activity log", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/ims/AdminSettingsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  const area = src.slice(src.indexOf("const mutatePattern = (studioItem, mutator) => {"), src.indexOf("const renderSizeColumn = (studioItem, sz, sizeLabel, sizeEmoji) => {"));
  it("logRecipeChange runs on every existing-pattern save, right after the real write - never on a brand-new recipe (nothing can use it yet)", () => {
    expect(area).toContain('updateRow("flower_patterns", existing.id, flowerPatternToRow(next)).catch(() => {});\n            logRecipeChange(next);');
    // the fresh-insert branch (a NEW recipe) must not also call it - no sold deal can reference an id that didn't exist yet
    const freshBranch = area.slice(area.indexOf("const fresh = mutator("));
    expect(freshBranch).not.toContain("logRecipeChange(");
  });
  it("logRecipeChange itself: affected deals only, department Floral, change recipe_changed, status logged, best-effort (never throws)", () => {
    const body = src.slice(src.indexOf("const logRecipeChange = (pattern) => {"), src.indexOf("const mutatePattern = (studioItem, mutator) => {"));
    expect(body).toContain('affectedOrderIds({ changes: [{ table: "flower_patterns"');
    expect(body).toContain('department: "Floral"');
    expect(body).toContain('change: "recipe_changed"');
    expect(body).toContain('status: "logged"');
    expect(body).toContain('supabase.from("amend_requests").upsert(');
    expect(body).toMatch(/catch \{ \/\* best-effort \*\/ \}/);
  });
});

// The pure lookup logRecipeChange leans on - same one AutoPlanningSync already uses to decide which
// deals need a silent re-sync, so a deal only gets logged if it would also have been re-synced.
describe("affectedOrderIds finds a sold deal by the recipe id it uses", () => {
  it("a deal whose saved data names the recipe id is affected; one that doesn't, or isn't synced yet, is not", () => {
    const synced = { id: "e1", deptSyncedAt: 1, functionsDetail: [{ elements: { stage: [{ patternId: "FP1" }] } }] };
    const other = { id: "e2", deptSyncedAt: 1, functionsDetail: [{ elements: { stage: [{ patternId: "FP2" }] } }] };
    const unsynced = { id: "e3", functionsDetail: [{ elements: { stage: [{ patternId: "FP1" }] } }] };
    const out = affectedOrderIds({ changes: [{ table: "flower_patterns", ids: ["FP1"] }], eventOrders: [synced, other, unsynced] });
    expect(out).toEqual(["e1"]);
  });
});

describe("makeAmendRequest carries a recipe_changed item through unchanged", () => {
  it("items/department/requestedBy pass through verbatim; status defaults to pending (the caller overrides it to logged)", () => {
    const req = makeAmendRequest({ eventOrderId: "e1", clientId: "c1", clientName: "Anushka", fnIdx: 0, fnDate: "2026-12-05", department: "Floral", items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }], reason: "Auto-logged: flower recipe changed", requestedBy: "Sudhir" });
    expect(req).toMatchObject({ eventOrderId: "e1", department: "Floral", requestedBy: "Sudhir", items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }] });
    expect(req.status).toBe("pending");
  });
});
