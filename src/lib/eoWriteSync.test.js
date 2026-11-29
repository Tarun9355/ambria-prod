import { describe, it, expect } from "vitest";
import { createLatestWriter, createEchoGuard } from "./eoWriteSync.js";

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
  it("skips our own echoes until the last one", () => {
    const g = createEchoGuard();
    g.wrote("eo"); g.wrote("eo");
    expect(g.shouldSkip("eo")).toBe(true);  // echo of the first write: older than the screen
    expect(g.shouldSkip("eo")).toBe(false); // echo of the last write: applied
    expect(g.shouldSkip("eo")).toBe(false); // someone else's change afterwards: applied
  });
  it("a failed write expects no echo", () => {
    const g = createEchoGuard();
    g.wrote("eo"); g.wrote("eo"); g.failed("eo");
    expect(g.shouldSkip("eo")).toBe(false);
  });
  it("marks expire, so a lost echo never blocks other changes for long", () => {
    let t = 0;
    const g = createEchoGuard({ windowMs: 1000, now: () => t });
    g.wrote("eo"); g.wrote("eo");
    t = 5000;
    expect(g.shouldSkip("eo")).toBe(false);
  });
  it("other orders are not affected", () => {
    const g = createEchoGuard();
    g.wrote("a"); g.wrote("a");
    expect(g.shouldSkip("b")).toBe(false);
  });
});
