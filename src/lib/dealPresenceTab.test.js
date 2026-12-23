import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

// Owner report 2026-12-21: "This deal is already open" on Load with no other tab open, and the deal opened fine a little
// later. The same tab's own earlier entry, still on the server after re-claiming, was read as a second tab.

let presenceState = {};
const tracked = [];
const fakeChannel = () => {
  const handlers = {};
  const ch = {
    on: (_type, filter, cb) => { handlers[filter.event] = cb; return ch; },
    subscribe: () => { setTimeout(() => handlers.sync && handlers.sync(), 0); return ch; },
    presenceState: () => presenceState,
    track: async (meta) => { tracked.push(meta); },
    state: "joined",
  };
  return ch;
};
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    channel: () => fakeChannel(),
    auth: {
      getSession: async () => ({ data: { session: null } }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    },
    from: () => ({}),
  }),
}));

const { claimDealPresence, PRESENCE_TAB_ID, isOwnTabEntry, presenceEntryLive, startPresenceHeartbeat, PRESENCE_BEAT_MS } = await import("./supabase.js");
const me = { id: "u1", name: "Bhaskar" };
const now = Date.now();

describe("deal presence: this tab's own entry is never 'already open elsewhere'", () => {
  it("this tab has an id, and an entry with it is its own", () => {
    expect(typeof PRESENCE_TAB_ID).toBe("string");
    expect(PRESENCE_TAB_ID.length).toBeGreaterThan(6);
    expect(isOwnTabEntry({ tabId: PRESENCE_TAB_ID })).toBe(true);
    expect(isOwnTabEntry({ tabId: "someothertab" })).toBe(false);
    expect(isOwnTabEntry({})).toBe(false);
  });

  it("a leftover entry from this same tab does not block, and the claim carries the tab id", async () => {
    presenceState = { u1: [{ userId: "u1", since: now - 5000, tabId: PRESENCE_TAB_ID }] };
    tracked.length = 0;
    const r = await claimDealPresence("CLI_1", me);
    expect(r.selfElsewhere).toBe(false);
    expect(r.others).toEqual([]);
    expect(tracked[0]).toMatchObject({ userId: "u1", tabId: PRESENCE_TAB_ID });
  });

  it("the same person on a different tab or device still blocks", async () => {
    presenceState = { u1: [{ userId: "u1", since: now - 5000, tabId: "othertab123" }] };
    tracked.length = 0;
    const r = await claimDealPresence("CLI_1", me);
    expect(r.selfElsewhere).toBe(true);
    expect(tracked).toEqual([]);
  });

  it("an entry from before tab ids existed still counts as elsewhere, and a different person always blocks", async () => {
    presenceState = { u1: [{ userId: "u1", since: now - 5000 }] };
    expect((await claimDealPresence("CLI_1", me)).selfElsewhere).toBe(true);
    presenceState = { u2: [{ userId: "u2", userName: "Krati", since: now - 5000, tabId: PRESENCE_TAB_ID }] };
    const r = await claimDealPresence("CLI_1", me);
    expect(r.others.map((o) => o.userName)).toEqual(["Krati"]);
  });
});

describe("Load → on the deal this tab already holds", () => {
  it("opens it without re-claiming", () => {
    const src = readFileSync(resolve(__dirname, "../pages/studio/StudioApp.jsx"), "utf8").replace(/\r\n/g, "\n");
    expect(src).toContain("if (client?.id && dealPresenceRef.current?.clientId === client.id) { loadClientSession(client, session, landingStep, opts); return; }");
  });
});

// Owner ask 2026-12-21 ("case 2 theek krdo"): a tab that died without a goodbye must not block the deal for hours.
describe("deal presence heartbeat", () => {
  const MIN = 60 * 1000;
  it("an entry with a heartbeat is live for 3 minutes after its last beat, then a dead leftover", () => {
    const t = 1_800_000_000_000;
    expect(presenceEntryLive({ since: t - 5 * 60 * MIN, seen: t - 1 * MIN }, t)).toBe(true);
    expect(presenceEntryLive({ since: t - 5 * MIN, seen: t - 4 * MIN }, t)).toBe(false);
  });
  it("an entry from before the heartbeat keeps the old 8-hour rule", () => {
    const t = 1_800_000_000_000;
    expect(presenceEntryLive({ since: t - 2 * 60 * MIN }, t)).toBe(true);
    expect(presenceEntryLive({ since: t - 9 * 60 * MIN }, t)).toBe(false);
  });
  it("a clock far ahead does not keep a dead entry live forever", () => {
    const t = 1_800_000_000_000;
    expect(presenceEntryLive({ since: t, seen: t + 12 * 60 * MIN }, t)).toBe(false);
  });

  it("a quiet leftover of the same person on another tab no longer blocks", async () => {
    presenceState = { u1: [{ userId: "u1", since: Date.now() - 10 * MIN, seen: Date.now() - 4 * MIN, tabId: "deadtab" }] };
    expect((await claimDealPresence("CLI_2", me)).selfElsewhere).toBe(false);
  });
  it("a quiet leftover of another person no longer blocks; a beating one does", async () => {
    presenceState = { u2: [{ userId: "u2", userName: "Krati", since: Date.now() - 10 * MIN, seen: Date.now() - 4 * MIN, tabId: "t2" }] };
    expect((await claimDealPresence("CLI_2", me)).others).toEqual([]);
    presenceState = { u2: [{ userId: "u2", userName: "Krati", since: Date.now() - 10 * MIN, seen: Date.now() - 30 * 1000, tabId: "t2" }] };
    expect((await claimDealPresence("CLI_2", me)).others.map((o) => o.userName)).toEqual(["Krati"]);
  });

  it("the claim announces itself with seen, and keeps beating every minute until the channel is removed", () => {
    vi.useFakeTimers();
    try {
      const beats = [];
      const ch = { state: "joined", track: (m) => { beats.push(m); return Promise.resolve(); } };
      startPresenceHeartbeat(ch, { userId: "u1", since: 1, tabId: PRESENCE_TAB_ID });
      vi.advanceTimersByTime(PRESENCE_BEAT_MS * 2);
      expect(beats.length).toBe(2);
      expect(beats[1]).toMatchObject({ userId: "u1", since: 1, tabId: PRESENCE_TAB_ID });
      expect(typeof beats[1].seen).toBe("number");
      ch.state = "joining"; // reconnecting: skip, do not stop
      vi.advanceTimersByTime(PRESENCE_BEAT_MS);
      expect(beats.length).toBe(2);
      ch.state = "joined";
      vi.advanceTimersByTime(PRESENCE_BEAT_MS);
      expect(beats.length).toBe(3);
      ch.state = "closed"; // removeChannel / pagehide
      vi.advanceTimersByTime(PRESENCE_BEAT_MS * 5);
      expect(beats.length).toBe(3);
    } finally { vi.useRealTimers(); }
  });

  it("claimDealPresence's first announcement carries seen", async () => {
    presenceState = {};
    tracked.length = 0;
    await claimDealPresence("CLI_3", me);
    expect(typeof tracked[0].seen).toBe("number");
  });
});
