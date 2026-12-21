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

const { claimDealPresence, PRESENCE_TAB_ID, isOwnTabEntry } = await import("./supabase.js");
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
