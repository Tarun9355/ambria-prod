import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";

// Owner's console 2026-12-03: GET event_orders?select=id,status,data&limit=1000 → 500. Sold refused ("Event orders failed to load")
// and Deal Check's All departments PDF hung. event_orders is now read in pages of 50, each tried up to 3 times.
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ auth: { getSession: async () => ({ data: { session: null } }), onAuthStateChange: () => {} } }) }));

describe("fetchPaged", () => {
  it("reads in small ordered pages until a short one, retrying a failed page", async () => {
    const mod = await import("./supabase.js");
    const calls = [];
    let failOnce = true;
    const rows = Array.from({ length: 120 }, (_, i) => ({ id: i }));
    mod.supabase.from = () => ({ select: () => ({ order: () => ({ range: async (a, b) => {
      calls.push([a, b]);
      if (a === 50 && failOnce) { failOnce = false; return { data: null, error: { message: "timeout" } }; }
      return { data: rows.slice(a, b + 1), error: null };
    } }) }) });
    const out = await mod.fetchPaged("event_orders", { size: 50, tries: 3, parallel: 1 });
    expect(out).toHaveLength(120);
    expect(calls).toEqual([[0, 49], [50, 99], [50, 99], [100, 149]]);
  }, 10000);
  it("throws when a page keeps failing", async () => {
    const mod = await import("./supabase.js");
    mod.supabase.from = () => ({ select: () => ({ order: () => ({ range: async () => ({ data: null, error: { message: "500" } }) }) }) });
    await expect(mod.fetchPaged("event_orders", { size: 50, tries: 2 })).rejects.toThrow(/event_orders failed at row 0/);
  }, 10000);
});

describe("fetchPaged in parallel", () => {
  it("asks for several pages at once and keeps them in order", async () => {
    const mod = await import("./supabase.js");
    const rows = Array.from({ length: 130 }, (_, i) => ({ id: i }));
    mod.supabase.from = () => ({ select: () => ({ order: () => ({ range: async (a, b) => { await new Promise((r) => setTimeout(r, (200 - a) / 20)); return { data: rows.slice(a, b + 1), error: null }; } }) }) });
    const out = await mod.fetchPaged("event_orders", { size: 50, parallel: 4 });
    expect(out.map((r) => r.id)).toEqual(rows.map((r) => r.id));
  });
});

describe("Studio and IMS read event_orders in pages", () => {
  it("Studio's loadEoRows and IMS's first load use fetchPaged with 50 a page", () => {
    const app = readFileSync(new URL("../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    const ims = readFileSync(new URL("../pages/ims/IMS.jsx", import.meta.url), "utf8");
    expect(app).toContain('return fetchPaged("event_orders", { select: "id,status,data", size: 50 });');
    expect(ims).toContain('fetchPaged("event_orders", { size: 50 })');
  });
});
