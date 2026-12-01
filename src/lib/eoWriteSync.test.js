import { describe, it, expect } from "vitest";
import { createLatestWriter, createEchoGuard, mergeTrucks } from "./eoWriteSync.js";

const tick = () => new Promise((r) => setTimeout(r, 0));

describe("createLatestWriter", () => {
  it("writes one at a time and collapses changes made meanwhile into the newest", async () => {
    const written = [];
    let release;
    const slow = (v) => new Promise((r) => { release = () => { written.push(v); r(); }; });
    const fast = async (v) => { written.push(v); };
    const w = createLatestWriter();
    const p1 = w("eo", "Engagement", slow);
    const p2 = w("eo", "Haldi", fast);
    const p3 = w("eo", "Wedding", fast);
    await tick();
    release();
    await Promise.all([p1, p2, p3]);
    expect(written).toEqual(["Engagement", "Wedding"]);
  });
  it("different orders don't wait for each other", async () => {
    const written = [];
    const w = createLatestWriter();
    await Promise.all([w("a", 1, async (v) => written.push(v)), w("b", 2, async (v) => written.push(v))]);
    expect(written.sort()).toEqual([1, 2]);
  });
  it("a failed write doesn't stop the next one", async () => {
    const written = [];
    let release;
    const w = createLatestWriter();
    const p1 = w("eo", 1, () => new Promise((_, rej) => { release = () => rej(new Error("x")); }));
    const p2 = w("eo", 2, async (v) => written.push(v));
    await tick();
    release();
    await Promise.all([p1, p2]);
    expect(written).toEqual([2]);
  });
});

describe("createEchoGuard", () => {
  it("skips our own older echoes, applies the last one", () => {
    const g = createEchoGuard();
    g.wrote("eo", "me:1"); g.wrote("eo", "me:2");
    expect(g.shouldSkip("eo", "me:1")).toBe(true);  // echo of the first write: older than the screen
    expect(g.shouldSkip("eo", "me:2")).toBe(false); // echo of the last write: applied
  });
  // owner report 2026-12-02: the cause of the vanishing trucks
  it("NEVER skips someone else's change, even while our own echoes are still on their way", () => {
    const g = createEchoGuard();
    g.wrote("eo", "me:1"); g.wrote("eo", "me:2");
    expect(g.shouldSkip("eo", "other:7")).toBe(false);
    expect(g.shouldSkip("eo", undefined)).toBe(false); // Studio / an older tab writes no stamp
    expect(g.shouldSkip("eo", "me:1")).toBe(true);     // ours still handled as before
    expect(g.shouldSkip("eo", "me:2")).toBe(false);
  });
  it("a lost echo of ours is dropped when a later one of ours arrives", () => {
    const g = createEchoGuard();
    g.wrote("eo", "me:1"); g.wrote("eo", "me:2"); g.wrote("eo", "me:3");
    expect(g.shouldSkip("eo", "me:2")).toBe(true);  // me:1 never came back
    expect(g.shouldSkip("eo", "me:3")).toBe(false);
  });
  it("a failed write expects no echo", () => {
    const g = createEchoGuard();
    g.wrote("eo", "me:1"); g.wrote("eo", "me:2"); g.failed("eo", "me:2");
    expect(g.shouldSkip("eo", "me:1")).toBe(false);
  });
  it("marks expire", () => {
    let t = 0;
    const g = createEchoGuard({ windowMs: 1000, now: () => t });
    g.wrote("eo", "me:1"); g.wrote("eo", "me:2");
    t = 5000;
    expect(g.shouldSkip("eo", "me:1")).toBe(false);
  });
  it("other orders are not affected", () => {
    const g = createEchoGuard();
    g.wrote("a", "me:1"); g.wrote("a", "me:2");
    expect(g.shouldSkip("b", "me:1")).toBe(false);
  });
});

describe("mergeTrucks — one person's save never wipes another's trucks", () => {
  const T = (id, extra = {}) => ({ id, vehicle: "DL" + id, trips: [], ...extra });
  const ids = (list) => list.map((t) => t.id);

  it("the Kamal case: my stale list (without their new truck) keeps their truck", () => {
    const base = [T("a")];
    const mine = [T("a", { driver: "me" })];          // I edited truck a
    const theirs = [T("a"), T("b", { loads: { x: 5 } })]; // they added loaded truck b meanwhile
    const out = mergeTrucks(base, mine, theirs);
    expect(ids(out)).toEqual(["a", "b"]);
    expect(out[0].driver).toBe("me");
    expect(out[1].loads).toEqual({ x: 5 });
  });
  it("their edit to a truck I didn't touch survives", () => {
    const out = mergeTrucks([T("a"), T("b")], [T("a", { driver: "me" }), T("b")], [T("a"), T("b", { loads: { y: 2 } })]);
    expect(out.find((t) => t.id === "b").loads).toEqual({ y: 2 });
    expect(out.find((t) => t.id === "a").driver).toBe("me");
  });
  it("my add and my delete both go through", () => {
    const out = mergeTrucks([T("a"), T("b")], [T("a"), T("c")], [T("a"), T("b")]);
    expect(ids(out)).toEqual(["a", "c"]);
  });
  it("their delete of a truck I left alone goes through", () => {
    const out = mergeTrucks([T("a"), T("b")], [T("a"), T("b")], [T("a")]);
    expect(ids(out)).toEqual(["a"]);
  });
  it("a delete meeting a change on the other side keeps the truck (losing a loaded truck is worse)", () => {
    expect(ids(mergeTrucks([T("a")], [], [T("a", { loads: { x: 1 } })]))).toEqual(["a"]);
    expect(ids(mergeTrucks([T("a")], [T("a", { loads: { x: 1 } })], []))).toEqual(["a"]);
  });
  it("nothing changed on my side: the server's list is written as it is", () => {
    const theirs = [T("a"), T("b"), T("c")];
    expect(mergeTrucks([T("a")], [T("a")], theirs)).toEqual(theirs);
  });
  it("missing lists are empty lists", () => {
    expect(mergeTrucks(undefined, [T("a")], null)).toEqual([T("a")]);
  });
});

// Wiring (source-reading): both writers merge trucks, and IMS stamps its writes and passes the stamp to the guard.
import { readFileSync } from "node:fs";
describe("event_orders writers use the truck merge + stamped echo guard", () => {
  const ims = readFileSync(new URL("../pages/ims/IMS.jsx", import.meta.url), "utf8");
  const studio = readFileSync(new URL("../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
  it("IMS: stamps each write and only skips its own echoes", () => {
    expect(ims).toMatch(/let eo = \{ \.\.\.eoIn, _w: nonce \}/);
    expect(ims).toMatch(/eoEchoGuard\.wrote\(eo\.id, nonce\)/);
    expect(ims).toMatch(/eoEchoGuard\.shouldSkip\(eo\.id, payload\.new\?\.data\?\._w\)/);
  });
  it("IMS and Studio both merge trucks against the server's list before writing", () => {
    expect(ims).toMatch(/mergeTrucks\(base, eoIn\.trucks \|\| \[\], cur\.trucks \|\| \[\]\)/);
    expect(studio).toMatch(/mergeTrucks\(before\.trucks \|\| \[\], eo\.trucks \|\| \[\], cur\.trucks \|\| \[\]\)/);
  });
});
