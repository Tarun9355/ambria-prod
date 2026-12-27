// One booking row: one write at a time, and never over someone else's (owner 2026-12-27, mehak 27th Dec: a Build save's layout
// write and its "build edited" stamp each wrote back the copy they had read and undid the other).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { makeEoDataWriter } from "./eoDataWriter.js";

// A one-row event_orders table: updated_at moves on every write, like the database trigger.
function fakeDb(data) {
  const db = { row: { data, updated_at: "t0" }, n: 0, reads: 0, writes: [], beforeWrite: null };
  db.supabase = {
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => { db.reads++; await null; return { data: db.row ? { ...db.row } : null, error: null }; } }) }),
      update: (payload) => {
        const f = {};
        const q = { eq: (k, v) => { f[k] = v; return q; }, select: () => ({ then: (res, rej) => (async () => {
          await null;
          if (db.beforeWrite) { const b = db.beforeWrite; db.beforeWrite = null; b(db); }
          if (!db.row || ("updated_at" in f && f.updated_at !== db.row.updated_at)) return { data: [], error: null };
          db.row = { data: payload.data, updated_at: `t${++db.n}` }; db.writes.push(payload.data);
          return { data: [{ id: "eo1" }], error: null };
        })().then(res, rej) }) };
        return q;
      },
    }),
  };
  return db;
}
const optsSeen = [];
const writeWithRetry = async (factory, opts) => { optsSeen.push(opts); const { data, error } = await factory(); return error ? { ok: false, error } : { ok: true, data }; };

describe("makeEoDataWriter", () => {
  it("a Build save's layout write and its stamp, fired together, both land (mehak 09:24)", async () => {
    const db = fakeDb({ layoutSig: "hjj6", buildUpdatedAt: 1, deptIncome: { Floral: 1 } });
    const update = makeEoDataWriter({ supabase: db.supabase, writeWithRetry });
    await Promise.all([
      update("eo1", (cur) => ({ ...cur, layoutSig: "hje7" })),
      update("eo1", (cur) => ({ ...cur, buildUpdatedAt: 2 })),
    ]);
    expect(db.row.data).toEqual({ layoutSig: "hje7", buildUpdatedAt: 2, deptIncome: { Floral: 1 } });
  });

  it("someone else's write between the read and the write is kept: it reads again and re-applies its change", async () => {
    const db = fakeDb({ dealValue: 100, deptOps: { Floral: { realMandi: 1 } } });
    db.beforeWrite = (d) => { d.row = { data: { ...d.row.data, deptOps: { Floral: { realMandi: 2 } } }, updated_at: "ims" }; };
    const update = makeEoDataWriter({ supabase: db.supabase, writeWithRetry });
    let calls = 0;
    const res = await update("eo1", (cur) => { calls++; return { ...cur, dealValue: 200 }; });
    expect(res).toEqual({ ok: true });
    expect(calls).toBe(2);
    expect(db.row.data).toEqual({ dealValue: 200, deptOps: { Floral: { realMandi: 2 } } });
  });

  it("null from mutate writes nothing; no row says missing", async () => {
    const db = fakeDb({ a: 1 });
    const update = makeEoDataWriter({ supabase: db.supabase, writeWithRetry });
    expect(await update("eo1", () => null)).toEqual({ ok: true, skipped: true });
    expect(db.writes).toHaveLength(0);
    db.row = null;
    expect(await update("eo1", (c) => c)).toEqual({ ok: false, missing: true });
  });

  it("a row that keeps changing under it gives up after maxReads instead of writing over it", async () => {
    const db = fakeDb({ a: 1 });
    const update = makeEoDataWriter({ supabase: db.supabase, writeWithRetry, maxReads: 3 });
    const always = (d) => { d.row = { ...d.row, updated_at: `x${Math.random()}` }; d.beforeWrite = always; };
    db.beforeWrite = always;
    expect(await update("eo1", (c) => ({ ...c, a: 2 }))).toEqual({ ok: false, conflict: true });
    expect(db.writes).toHaveLength(0);
  });

  it("compacts what it writes, and reads options given as a function after mutate", async () => {
    const db = fakeDb({ a: 1 });
    const update = makeEoDataWriter({ supabase: db.supabase, writeWithRetry, compact: (d) => ({ ...d, compacted: true }) });
    let quiet = false;
    await update("eo1", (c) => { quiet = true; return { ...c, a: 2 }; }, () => (quiet ? { report: false } : {}));
    expect(db.row.data).toEqual({ a: 2, compacted: true });
    expect(optsSeen.at(-1)).toMatchObject({ target: "event_orders:eo1", retryable: false, report: false });
  });
});

describe("Studio's booking-row writers all go through it (source pins)", () => {
  const app = readFileSync(resolve(__dirname, "..", "pages", "studio", "StudioApp.jsx"), "utf8").replace(/\r\n/g, "\n");
  it("one writer per tab, built once", () => {
    expect(app).toMatch(/if \(!eoDataWriterRef\.current\) eoDataWriterRef\.current = makeEoDataWriter\(\{ supabase, writeWithRetry, compact: compactEoData \}\);/);
  });
  it("no plain read-merge-write of event_orders.data is left in Studio", () => {
    expect(app).not.toMatch(/retryingUpdate\("event_orders"/);
  });
  it("department snapshot, zone layout, deal value, build-edited stamp and function removal use it", () => {
    expect(app).toMatch(/const res = await updateEoData\(eo\.id, \(cur\) => \{\s+\/\/ A removal may have started/);
    expect(app).toMatch(/return \{ \.\.\.cur, functionsDetail: nextFns, layoutSig: laySig \};/);
    expect(app).toMatch(/await updateEoData\(eo\.id, \(cur\) => \(\{ \.\.\.cur, dealValue \}\)\);/);
    expect(app).toMatch(/await updateEoData\(eo\.id, \(cur\) => \(\{ \.\.\.cur, buildUpdatedAt: Date\.now\(\) \}\), \{ report: false \}\);/);
    expect(app).toMatch(/await updateEoData\(eo\.id, \(data\) => \{\s+const \{ next, changed, refused, reason \} = removeFnFromEventOrderData/);
  });
});
