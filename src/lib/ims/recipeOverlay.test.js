import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { stableKey, applyRecipeOverlay, settleRecipeOverlay, latestWriter, OVERLAY_SETTLE_MS } from "./recipeOverlay.js";
import { flowerPatternToRow } from "./flowerHelpers.js";

const pat = (id, qty, extra = {}) => ({ id, name: `R${id}`, mode: "smb", sub: "", unit: "pc", unitBasis: "per piece", sizes: { small: { flowers: [{ flowerId: "f1", qty }], totalPieces: qty } }, ...extra });
const tick = () => new Promise((r) => setTimeout(r, 0));

describe("stableKey", () => {
  it("ignores object key order (jsonb re-orders keys) but not array order", () => {
    expect(stableKey({ a: 1, b: { c: 2, d: [1, 2] } })).toBe(stableKey({ b: { d: [1, 2], c: 2 }, a: 1 }));
    expect(stableKey({ d: [1, 2] })).not.toBe(stableKey({ d: [2, 1] }));
  });
});

describe("applyRecipeOverlay", () => {
  it("shows a local edit in place of the database copy, keeping the order", () => {
    const base = [pat("A", 5), pat("B", 7)];
    const out = applyRecipeOverlay(base, { B: { pat: pat("B", 16), idleAt: null } });
    expect(out.map((p) => p.id)).toEqual(["A", "B"]);
    expect(out[1].sizes.small.flowers[0].qty).toBe(16);
    expect(out[0]).toBe(base[0]);
  });
  it("adds a recipe created here before the database has it - and only once it is there, not twice", () => {
    const ov = { N: { pat: pat("N", 1), idleAt: null, insert: true } };
    expect(applyRecipeOverlay([pat("A", 5)], ov).map((p) => p.id)).toEqual(["A", "N"]);
    expect(applyRecipeOverlay([pat("A", 5), pat("N", 0)], ov).map((p) => p.id)).toEqual(["A", "N"]);
  });
  it("an update for a recipe no longer in the database (deleted) does not bring it back", () => {
    expect(applyRecipeOverlay([pat("A", 5)], { Z: { pat: pat("Z", 1), idleAt: null } }).map((p) => p.id)).toEqual(["A"]);
  });
});

describe("settleRecipeOverlay", () => {
  it("keeps an entry whose write is still going, even if the database differs", () => {
    const r = settleRecipeOverlay([pat("A", 5)], { A: { pat: pat("A", 16), idleAt: null } }, 1000, flowerPatternToRow);
    expect(Object.keys(r.overlay)).toEqual(["A"]);
    expect(r.nextMs).toBe(null);
  });
  it("drops an entry once the database shows the same recipe (key order from jsonb does not matter)", () => {
    const local = pat("A", 16);
    const db = { ...local, sizes: { small: { totalPieces: 16, flowers: [{ qty: 16, flowerId: "f1" }] } } };
    const r = settleRecipeOverlay([db], { A: { pat: local, idleAt: 1000 } }, 1200, flowerPatternToRow);
    expect(r.overlay).toEqual({});
  });
  it("waits for the echo a while after the last write, then gives way to the database", () => {
    const ov = { A: { pat: pat("A", 16), idleAt: 1000 } };
    const early = settleRecipeOverlay([pat("A", 5)], ov, 2000, flowerPatternToRow);
    expect(Object.keys(early.overlay)).toEqual(["A"]);
    expect(early.nextMs).toBe(OVERLAY_SETTLE_MS - 1000);
    expect(settleRecipeOverlay([pat("A", 5)], ov, 1000 + OVERLAY_SETTLE_MS, flowerPatternToRow).overlay).toEqual({});
  });
});

describe("latestWriter", () => {
  it("one write at a time per recipe; while one goes only the latest waiting edit is sent, then onIdle", async () => {
    const sent = []; const idle = []; const gates = [];
    const w = latestWriter((k, p) => { sent.push(`${k}:${p}`); return new Promise((r) => gates.push(r)); }, (k) => idle.push(k));
    w.push("A", 1); w.push("A", 2); w.push("A", 3); w.push("B", 9);
    await tick();
    expect(sent).toEqual(["A:1", "B:9"]);
    expect(w.busy("A")).toBe(true);
    gates.shift()(); await tick(); await tick();
    expect(sent).toEqual(["A:1", "B:9", "A:3"]);
    expect(idle).toEqual([]);
    gates.shift()(); gates.shift()(); await tick(); await tick();
    expect(idle.sort()).toEqual(["A", "B"]);
    expect(w.busy("A")).toBe(false);
  });
  it("a failed write does not stop the next one", async () => {
    const sent = [];
    const w = latestWriter((k, p) => { sent.push(p); return p === 1 ? Promise.reject(new Error("x")) : Promise.resolve(); });
    w.push("A", 1); w.push("A", 2);
    for (let i = 0; i < 6; i++) await tick();
    expect(sent).toEqual([1, 2]);
  });
});

describe("source pins (owner report 2026-12-27)", () => {
  const admin = readFileSync(new URL("../../pages/ims/AdminSettingsTab.jsx", import.meta.url), "utf8");
  const auto = readFileSync(new URL("../../pages/ims/AutoPlanningSync.jsx", import.meta.url), "utf8");
  it("the Recipes panel builds each edit on the freshest copy and writes through the per-recipe writer", () => {
    expect(admin).toMatch(/const existing = freshRecipes\(\)\.find/);
    expect(admin).not.toMatch(/updateRow\("flower_patterns", existing\.id/);
    expect(admin).toMatch(/pushRecipe\(next, false\)/);
  });
  it("the planning auto-sync waits for a pause in typing before it starts a hidden Studio", () => {
    expect(auto).toMatch(/const wait = busyFor\(\);/);
    expect(auto).toMatch(/busyFor\(\) > 0\) return;/);
  });
});
