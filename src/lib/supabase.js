import { createClient } from "@supabase/supabase-js";
import { makeRetryingFetch } from "./retryingFetch.js";
import { writeWithRetry } from "./writeRetry.js";
import { notePlanningInputChange } from "./planningInputBus.js";

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

if (!supabaseUrl || !supabaseAnonKey) {
  throw new Error("Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY");
}

// A flaky-network READ (GET against /rest/v1/) gets a few quick retries before it ever reaches a
// caller's own `.catch(() => [])` — the transient blip behind the truss_inventory/settings/
// platform-config data-loss incidents. Writes are untouched; see retryingFetch.js's own comment.
export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  global: { fetch: makeRetryingFetch() },
});

// Mirrors the current session's access token in memory so keepaliveUpsert/keepaliveRpc (below) can
// read it synchronously at pagehide/beforeunload time, with no await standing between the unload
// event and the fetch call. Hydrated once on load and kept current via onAuthStateChange.
let cachedAccessToken = null;
supabase.auth.getSession().then(({ data }) => { cachedAccessToken = data?.session?.access_token || null; });
supabase.auth.onAuthStateChange((_event, session) => { cachedAccessToken = session?.access_token || null; });

// ─── Helpers ───────────────────────────────────────────

/** Fetch all rows from a table */
// Paged, because a single select is silently capped at the project's max-rows (1000 by default):
// with 1060 rows in `inventory`, the last 60 never reached the app — missing from the Inventory
// tab and unmatchable on the Dept Ops PDF.
// The first request is the same plain select as before, so every small table (most of them, and
// the key-value ones like `settings` / `truss_inventory` that have no `id` column) behaves exactly
// as it did. Only a table that fills that first page is re-read in ordered pages — ordered by id
// so no row is skipped or repeated between requests.
const PAGE = 1000;
export const fetchAll = async (table) => {
  const { data, error } = await supabase.from(table).select("*");
  if (error) throw error;
  if (!data || data.length < PAGE) return data || [];
  const rows = [];
  for (let from = 0; ; from += PAGE) {
    const { data: page, error: pageErr } = await supabase.from(table).select("*").order("id", { ascending: true }).range(from, from + PAGE - 1);
    if (pageErr) {
      // Used to log a warning and silently return just the first page (data.length rows) here — a
      // table over 1000 rows whose SECOND+ page failed to load would come back looking like a
      // completely successful fetch of an incomplete table, not a failure: every one of Phase 0's
      // load-failure guards (safeFetch, kvTryGet, a bare .catch(() => [])) only reacts to a THROWN
      // error, so none of them would have caught this — the caller would have happily treated 1000
      // of (say) inventory's 1060 real rows as "the whole table, genuinely loaded," and a write built
      // from that truncated snapshot could silently drop the other 60. Throwing routes this through
      // the exact same failure handling a network error already gets.
      throw new Error(`[fetchAll] paging ${table} failed after ${rows.length + data.length} of an unknown total rows: ${pageErr.message}`);
    }
    rows.push(...(page || []));
    if (!page || page.length < PAGE) break;
  }
  return rows;
};

/**
 * A table of big rows, read in small ordered pages, each page tried up to 3 times.
 * event_orders carries each booking's whole plan in `data`: 1000 of those in one request now runs past the
 * database's statement time and comes back 500 (owner's console 2026-12-03 - Sold refused with "Event orders failed
 * to load" and Deal Check's All departments PDF hung). Throws if a page still fails, like fetchAll.
 */
export const fetchPaged = async (table, { select = "*", size = 50, tries = 3, parallel = 4 } = {}) => {
  const pageAt = async (from) => {
    let lastErr = null;
    for (let t = 0; t < tries; t++) {
      if (t) await new Promise((r) => setTimeout(r, 800 * t));
      const { data, error } = await supabase.from(table).select(select).order("id", { ascending: true }).range(from, from + size - 1);
      if (!error) return data || [];
      lastErr = error;
    }
    throw new Error(`[fetchPaged] ${table} failed at row ${from}: ${lastErr?.message || lastErr}`);
  };
  // `parallel` pages at a time (owner report 2026-12-03: "download bahut time lera hai" - one page after another was slow), in
  // order, until a short page says the table has ended
  const rows = [];
  for (let from = 0; ; from += size * parallel) {
    const pages = await Promise.all(Array.from({ length: Math.max(1, parallel) }, (_, i) => pageAt(from + i * size)));
    let ended = false;
    for (const p of pages) { rows.push(...p); if (p.length < size) { ended = true; break; } }
    if (ended) break;
  }
  return rows;
};

/** Fetch a single row by ID */
export const fetchById = async (table, id) => {
  const { data, error } = await supabase.from(table).select("*").eq("id", id).single();
  if (error) throw error;
  return data;
};

// upsertRow/updateRow/deleteRow all absorb a transient blip with a few fast, silent attempts
// (writeWithRetry) before throwing — each is naturally idempotent (resending the same upsert/
// update/delete twice lands the same final state), so a retry can't itself cause damage. Always
// `retryable:false`: `row`/`changes` is a snapshot of whatever the caller had at CALL time, not
// re-read fresh — callers throughout the app pass a partial patch built from local state (e.g. one
// typed field), and automatically resending that same stale snapshot much later (a reconnect event,
// possibly minutes afterward) could silently overwrite a DIFFERENT, newer change to the same row
// made by someone else (a different tab, a different user) in between. Generation-based
// supersession only protects against a race within THIS browser tab, not across tabs/users, so a
// delayed automatic retry here needs the same caution kv.js's read-merge-write writes already use.
//
// `target` is scoped per ROW (table:id), not per field — two rapid edits to DIFFERENT fields of the
// SAME row (e.g. two keystrokes in two different inline inputs within a couple of seconds) share one
// generation, so if the first one's own internal retry is still running when the second starts, the
// first is treated as superseded and dropped rather than retried further — it does NOT get a
// saveHealth entry of its own (the "superseded" case below throws a clear, non-misleading message,
// but most existing callers of these two helpers already end in `.catch(() => {})` and lose it
// silently, same as any OTHER failure these always had, before or after this change). Scoping per
// FIELD SET instead would be unsafe the other direction (two overlapping-but-different field sets
// would stop superseding each other at all, letting a stale retry of the narrower set land after a
// newer, wider one and revert part of it) — so this is accepted as a known, narrow limitation rather
// than "fixed" with a shape that trades one race for a worse one. Scoping is genuinely safe at the
// granularity used throughout this app: exactly one changed row, in the narrow handful of seconds a
// transient blip's own retry window can last.
const rowTarget = (table, id) => `${table}:${id}`;

const throwWriteError = (res) => {
  if (res.superseded) throw new Error("A more recent edit to the same item has already gone out — this save was dropped.");
  if (res.error instanceof Error) throw res.error;
  // Preserve PostgREST's own error shape (code/details/hint) on the thrown Error, not just its
  // message — supabase-js resolves `error` as a plain object, not an Error instance, so without this
  // any caller checking e.g. `e.code === "23505"` would silently stop seeing it after this change.
  throw Object.assign(new Error(res.error?.message || String(res.error || "Write failed")), {
    code: res.error?.code, details: res.error?.details, hint: res.error?.hint,
  });
};

/** Upsert (insert or update) a row */
export const upsertRow = async (table, row) => {
  const res = await writeWithRetry(
    () => supabase.from(table).upsert({ ...row, updated_at: new Date().toISOString() }, { onConflict: "id" }).select().single(),
    { target: rowTarget(table, row.id), label: `${table} row`, retryable: false },
  );
  if (!res.ok) throwWriteError(res);
  return res.data;
};

/** Update specific fields on a row */
export const updateRow = async (table, id, changes) => {
  const res = await writeWithRetry(
    () => supabase.from(table).update({ ...changes, updated_at: new Date().toISOString() }).eq("id", id).select().single(),
    { target: rowTarget(table, id), label: `${table} row`, retryable: false },
  );
  if (!res.ok) throwWriteError(res);
  // a recipe / mandi flower / fixed venue saved here: the booked deals using it re-sync their planning (lib/planningInputBus)
  notePlanningInputChange(table, id);
  return res.data;
};

/** Delete a row by ID */
export const deleteRow = async (table, id) => {
  const res = await writeWithRetry(
    () => supabase.from(table).delete().eq("id", id),
    { target: rowTarget(table, id), label: `${table} row`, retryable: false },
  );
  if (!res.ok) throwWriteError(res);
};

// Last-ditch save for the exact moment the page is unloading (pagehide/beforeunload) — a normal
// supabase-js request is a plain fetch under the hood, and browsers are free to kill an in-flight
// request the instant the page starts tearing down, before it reaches the server. `keepalive: true`
// is the browser's own guarantee that a small POST like this is still delivered even after the page
// is gone — the purpose-built fix for this, vs. hoping a regular request survives.
// Same REST semantics `.upsert(rows, {onConflict:"id"})` uses under the hood (the on_conflict query
// param + Prefer: resolution=merge-duplicates). `apikey` identifies the project (always the anon
// key); `Authorization` carries the signed-in user's own JWT via cachedAccessToken so this still
// writes under their real session post-RLS-cutover — not the anon key, which no longer has table
// access on its own. Subject to the browser's keepalive payload cap (~64KB across all in-flight
// keepalive requests) — best-effort on top of the normal save attempt that already fires alongside
// it, not a replacement for it.
// A body over this is never sent as keepalive: the browser refuses the whole request (its cap is ~64KB across all in-flight
// keepalive requests), so a big deal's save used to fail outright on every tab hide (review 2026-12-15). Such a body goes as a
// normal request instead - on a tab hide the page is still alive and it lands; on a real unload it is still a best effort.
export const KEEPALIVE_MAX_BYTES = 60000;
const fitsKeepalive = (body) => new Blob([body]).size <= KEEPALIVE_MAX_BYTES;
// Both helpers return whether the write landed (res.ok), so a caller can keep its edit marked unsaved when it did not.
export const keepaliveUpsert = async (table, rows) => {
  if (!rows || !rows.length) return true;
  const body = JSON.stringify(rows);
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/${table}?on_conflict=id`, {
      method: "POST",
      keepalive: fitsKeepalive(body),
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${cachedAccessToken || supabaseAnonKey}`,
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body,
    });
    return !!res.ok;
  } catch { return false; /* best-effort — the page may be unloading */ }
};

// Same keepalive guarantee as keepaliveUpsert, but for a Postgres FUNCTION call instead of a plain
// table upsert — PostgREST exposes every function at /rest/v1/rpc/<name>, so this is just that same
// POST shape with the RPC's own named params as the body. Needed for merge_client_ledger_rows
// (migration 034): a plain table upsert REPLACES the `data` jsonb column outright, which would wipe
// a client's Deal Check draft (dcDraft/dcCards/…) the moment that client was lazy-loaded partially —
// the RPC does a shallow merge instead, same as the non-keepalive save path uses via supabase.rpc().
export const keepaliveRpc = async (fnName, params) => {
  const body = JSON.stringify(params || {});
  try {
    const res = await fetch(`${supabaseUrl}/rest/v1/rpc/${fnName}`, {
      method: "POST",
      keepalive: fitsKeepalive(body),
      headers: {
        "Content-Type": "application/json",
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${cachedAccessToken || supabaseAnonKey}`,
      },
      body,
    });
    return !!res.ok;
  } catch { return false; /* best-effort — the page may be unloading */ }
};

/** Subscribe to real-time changes on a table */
// One channel PER CALLER, not per table. supabase.channel(name) returns the EXISTING channel when
// the name matches, and postgres_changes callbacks cannot be added to a channel that has already
// subscribed — so a second component watching the same table used to throw
// "cannot add `postgres_changes` callbacks for realtime:realtime:<table> after `subscribe()`"
// and take the whole screen down. Two components legitimately watch `library` (StudioApp's row
// cache and Manage's chip counts), so the name has to be unique. Callers already removeChannel on
// cleanup, so these do not accumulate.
let channelSeq = 0;
export const subscribeTable = (table, callback) => {
  return supabase
    .channel(`realtime:${table}:${++channelSeq}`)
    .on("postgres_changes", { event: "*", schema: "public", table }, callback)
    .subscribe();
};

/** Subscribe to changes on a specific row */
export const subscribeRow = (table, id, callback) => {
  return supabase
    .channel(`realtime:${table}:${id}`)
    .on("postgres_changes", { event: "*", schema: "public", table, filter: `id=eq.${id}` }, callback)
    .subscribe();
};

/**
 * Claim presence on a client's deal — peek who's already there and, only if nobody (including this
 * SAME user from another device/tab) is, mark this one present too, as ONE operation (peek-then-
 * separately-track would let two opens in the same instant both see "nobody here" and both
 * proceed). One device at a time PER PERSON, not just "no two different people" — the same user's
 * own second tab/device is exactly as able to end up holding stale/aliased in-memory state as a
 * different person's would (see suspiciousDuplicateFnIdxs, lib/studio/sessionData.js, the fix for
 * the symptom when two concurrent editors — same person or different — already got one; this is
 * the fix for not starting a second one in the first place).
 *
 * Realtime Presence, not a DB lock row on purpose — a crashed tab or dropped connection drops off
 * this channel automatically within seconds, so there is no stale lock to find and clear by hand
 * the way a lock row would need.
 *
 * Resolves with `{ channel, others, selfElsewhere }` once the channel's initial presence state
 * lands (the same subscribe round-trip subscribeTable/subscribeRow already cost, nothing new):
 *   - `others`: every DIFFERENT user (key !== me.id) already tracked on this deal right now.
 *   - `selfElsewhere`: true when `me.id`'s OWN key is already tracked — i.e. this same person has
 *     this deal open on another device/tab already (not this one, which hasn't tracked yet).
 *   - `channel`: already tracking `me` (so the NEXT caller, anyone's, sees this tab) only when
 *     BOTH `others` is empty AND `selfElsewhere` is false; left as a bare, untracked subscriber
 *     otherwise — the caller must not call `.track()` on it themselves in that case, just
 *     `supabase.removeChannel(channel)` it and block.
 *
 * Cleanup when this user navigates away: `supabase.removeChannel(channel)`, same as
 * subscribeTable/subscribeRow.
 *
 * FAILS OPEN, never silently stuck: if the channel never reaches SUBSCRIBED (a dropped
 * connection, a Realtime hiccup, an auth blip) the "sync" event this resolves on would otherwise
 * never fire — a secondary safety feature has no business freezing the actual Load click with no
 * feedback forever. A subscribe-status callback resolves immediately on an error/timeout status,
 * and a 5s backstop resolves it regardless if even that never arrives, both with
 * `{others: [], selfElsewhere: false}` — i.e. let the open proceed rather than hang. Logged, not
 * silent, so a real outage is still visible.
 *
 * @param {string} clientId
 * @param {{id:string, name?:string}} me
 * @returns {Promise<{channel: object, others: Array<{userId:string, userName:string, since:number}>, selfElsewhere: boolean}>}
 */
// This page's own id on a deal's presence channel. "You already have this deal open on another device or tab" fired against the
// SAME tab (owner report 2026-12-21: blocked on Load, opened fine a little later): re-claiming a deal this tab already announced
// (Load → on the deal that is open, or right after the refresh / Studio<->IMS restore claimed it) drops the old entry and joins
// again, and the server keeps showing the old entry for a while after the leave - it was read as a second tab. An entry carrying
// this tab's own id is this tab, never a conflict. A refresh keeps the id (sessionStorage, reload only), so the entry the
// reloaded page left behind is not a conflict either; a new or duplicated tab gets a fresh one, so a real second tab still is.
const PRESENCE_TAB_KEY = "ambria_presence_tab";
export const PRESENCE_TAB_ID = (() => {
  const fresh = Math.random().toString(36).slice(2) + Date.now().toString(36);
  try {
    const nav = typeof performance !== "undefined" && performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
    const prev = sessionStorage.getItem(PRESENCE_TAB_KEY);
    const id = nav?.type === "reload" && prev ? prev : fresh;
    sessionStorage.setItem(PRESENCE_TAB_KEY, id);
    return id;
  } catch { return fresh; }
})();
export const isOwnTabEntry = (meta, tabId = PRESENCE_TAB_ID) => !!meta?.tabId && meta.tabId === tabId;

// Heartbeat (owner ask 2026-12-21, "case 2 theek krdo"): a tab that died without saying goodbye - crash, laptop lid shut, wifi
// gone, a phone killing a background tab - left its entry on the server, and with nothing but the claim's start time to judge
// it, that entry counted as "already open" for up to 8 hours. Now every live claim re-announces itself every minute
// (`seen`), and an entry that has carried a heartbeat but gone quiet for 3 minutes is a dead leftover, not a conflict. Entries
// from tabs still on the code before this have no `seen` and keep the old 8-hour rule until those tabs reload.
// Clocks: `seen` is the announcing machine's own clock. A laptop whose clock is far off (Sudhir's, 12 h, 2026-12-19) reads as
// quiet to everyone else, so it never blocks anyone - that fails open on purpose; saveSession's stale-save guard still stops an
// old copy from overwriting a newer save.
export const PRESENCE_BEAT_MS = 60 * 1000;
export const PRESENCE_QUIET_MS = 3 * 60 * 1000;
export const presenceEntryLive = (meta, now = Date.now(), staleMs = 8 * 60 * 60 * 1000) => {
  const seen = Number(meta?.seen);
  if (seen) return Math.abs(now - seen) < PRESENCE_QUIET_MS;
  return (now - (Number(meta?.since) || 0)) < staleMs;
};
// Keeps re-announcing until the channel is removed (removeChannel / pagehide leave it "closed"). A hidden tab's timers are
// slowed by the browser to about once a minute, still inside the 3-minute window; coming back into view beats at once.
export const startPresenceHeartbeat = (channel, meta) => {
  const beat = () => {
    if (channel.state === "closed" || channel.state === "leaving") { stop(); return; } // only our own removeChannel leaves
    if (channel.state && channel.state !== "joined") return; // reconnecting - the next beat re-announces
    try { const p = channel.track({ ...meta, seen: Date.now() }); if (p && p.catch) p.catch(() => {}); } catch { /* best-effort */ }
  };
  const onVisible = () => { if (typeof document !== "undefined" && document.visibilityState === "visible") beat(); };
  const timer = setInterval(beat, PRESENCE_BEAT_MS);
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  function stop() {
    clearInterval(timer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
  }
  return stop;
};

export const claimDealPresence = (clientId, me) => new Promise((resolve) => {
  const channel = supabase.channel(`realtime:presence:client:${clientId}`, { config: { presence: { key: me.id } } });
  let settled = false;
  let backstop;
  const settle = (result) => {
    if (settled) return;
    settled = true;
    clearTimeout(backstop);
    resolve({ channel, ...result });
  };
  backstop = setTimeout(() => {
    console.warn(`[claimDealPresence] Presence check for client ${clientId} never synced — letting the open proceed rather than block on it.`);
    settle({ others: [], selfElsewhere: false });
  }, 5000);
  // A presence entry is supposed to disappear the instant its socket disconnects — that's the whole
  // point of using ephemeral presence instead of a stored "is this open" flag. In practice a socket
  // can die without a clean close (the tab crashes, the laptop sleeps or loses network mid-session,
  // the process is killed) and Supabase's own disconnect/heartbeat detection doesn't always clear
  // that entry as fast as the few seconds/minutes it's supposed to. Confirmed live: a deal nobody had
  // touched since a PRIOR DAY still reported "you already have this open". `since` (set once, in the
  // track() call below, and never refreshed again for as long as a tab stays open — there is no
  // periodic re-track/heartbeat here) is already recorded on every claim; it just wasn't checked for
  // age until now. Treating anything older than this window as a dead leftover rather than a real
  // conflict isn't a perfect substitute for a true heartbeat (a single tab genuinely left open longer
  // than this window would stop being seen as "live") — acceptable because presence isn't the only
  // protection here: saveSession's own stale-save guard (buildSaveBaselineRef) still blocks an old
  // tab from silently autosaving over a newer save even if presence missed the conflict.
  const STALE_MS = 8 * 60 * 60 * 1000; // a full workday session; comfortably covers same-day use
  const isLive = (meta) => presenceEntryLive(meta, Date.now(), STALE_MS);
  channel
    .on("presence", { event: "sync" }, async () => {
      if (settled) return;
      const state = channel.presenceState();
      // A key can hold MULTIPLE entries (the same person on two tabs/devices, or a dead leftover
      // sitting beside a genuinely live one) — Supabase orders existing entries before new joins, so
      // the leftover is typically metas[0], not whichever one is actually live. Check every entry
      // under a key, not just the first, or a leftover sitting in front of a live entry would read
      // the whole key as stale and silently let a second concurrent editor in.
      const others = Object.entries(state)
        .filter(([key]) => key !== me.id)
        .map(([, metas]) => (metas || []).find(isLive))
        .filter(Boolean);
      const selfElsewhere = (state[me.id] || []).some((m) => isLive(m) && !isOwnTabEntry(m));
      if (!others.length && !selfElsewhere) {
        const meta = { userId: me.id, userName: me.name || "Someone", since: Date.now(), tabId: PRESENCE_TAB_ID };
        try { await channel.track({ ...meta, seen: Date.now() }); } catch { /* best-effort */ }
        startPresenceHeartbeat(channel, meta);
      }
      settle({ others, selfElsewhere });
    })
    .subscribe((status) => {
      if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        console.warn(`[claimDealPresence] Presence channel for client ${clientId} failed to subscribe (${status}) — letting the open proceed rather than block on it.`);
        settle({ others: [], selfElsewhere: false });
      }
    });
});
