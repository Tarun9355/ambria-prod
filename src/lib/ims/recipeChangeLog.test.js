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
    // 2026-12-27: the write is pushRecipe now (lib/ims/recipeOverlay); logRecipeChange still follows it at once
    expect(area).toContain('pushRecipe(next, false);\n            logRecipeChange(next);');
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

// Owner ask 2026-12-01 (broadened from recipes to "sab Florals mai... choti se choti cheez"): a
// mandi flower's price/markup/name/category/etc. is the same kind of global master data as a recipe
// - but unlike recipes (one chokepoint, mutatePattern), every field had its own inline
// updateRow("mandi_flowers", ...) call, so there was no single place to log from. updateMandi is a
// thin wrapper used at every one of those call sites instead.
describe("AdminSettingsTab wires a mandi flower edit into the Activity log", () => {
  const src = readFileSync(resolve(__dirname, "../../pages/ims/AdminSettingsTab.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("updateMandi: affected deals only, department Floral, change mandi_changed, status logged, best-effort, real write still happens", () => {
    const body = src.slice(src.indexOf("const updateMandi = (id, patch) => {"), src.indexOf("const deleteRow = canEdit"));
    expect(body).toContain('affectedOrderIds({ changes: [{ table: "mandi_flowers"');
    expect(body).toContain('department: "Floral"');
    expect(body).toContain('change: "mandi_changed"');
    expect(body).toContain('status: "logged"');
    expect(body).toContain('supabase.from("amend_requests").upsert(');
    expect(body).toMatch(/catch \{ \/\* best-effort \*\/ \}/);
    expect(body).toContain('return updateRow("mandi_flowers", id, patch);');
  });
  it("every direct single-field mandi edit (price, name, category, unit, markup, ...) writes through updateMandi, not the bare updateRow", () => {
    for (const marker of [
      'updateMandi(p.id, { photo_url: url })', 'updateMandi(p.id, { name: v })', 'updateMandi(p.id, { flower_cat: v })',
      'updateMandi(p.id, { unit: v })', 'updateMandi(p.id, { gatthar_size: v })',
      'updateMandi(p.id, { price_history: withPrevPrice(p.priceHistory, p.currentPrice), current_price: nv })',
      'updateMandi(p.id, { markup: isNaN(v) ? null : v })',
    ]) expect(src).toContain(marker);
  });
  it("known, deliberate gap: the colour-variant row editor (photo/price/name per variant, add/delete) still writes through the bare updateRow - its exact source is sliced into a sandboxed regression test (mandiVariants.agent.test.js) that only ever injects updateRow, not this newer wrapper", () => {
    expect(src).toContain('write: (id, patch) => updateRow("mandi_flowers", id, patch),');
    expect(src).not.toContain('write: (id, patch) => updateMandi(id, patch),');
  });
});

describe("makeAmendRequest carries a recipe_changed item through unchanged", () => {
  it("items/department/requestedBy pass through verbatim; status defaults to pending (the caller overrides it to logged)", () => {
    const req = makeAmendRequest({ eventOrderId: "e1", clientId: "c1", clientName: "Anushka", fnIdx: 0, fnDate: "2026-12-05", department: "Floral", items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }], reason: "Auto-logged: flower recipe changed", requestedBy: "Sudhir" });
    expect(req).toMatchObject({ eventOrderId: "e1", department: "Floral", requestedBy: "Sudhir", items: [{ name: "Rajnigandha 3ft", change: "recipe_changed" }] });
    expect(req.status).toBe("pending");
  });
});
