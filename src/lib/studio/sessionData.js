// ═══ "DOES THIS SESSION ACTUALLY HOLD A BUILD?" ═══
//
// Browse's session banner lists a saved session only when the snapshot behind it has real build
// data, and the rolling auto-draft is written back over itself every few seconds. Those two facts
// together mean an autosave that captures an EMPTY build erases the card the salesperson was about
// to click — the work is still in the ledger's older entries, but the row they were looking at is
// gone until they happen to touch the build again.
//
// The test lives here, out of the component, so the save path and the banner cannot disagree about
// what "has data" means, and so it can be tested directly.

/** One function's snapshot. */
/**
 * When a client was last actually WORKED ON, as a timestamp.
 *
 * Deliberately not `createdAt`. The ledger can hold several records for one guest, and the
 * copy created most recently is routinely the ABANDONED one: a salesperson re-enters a deal
 * with the date typed a day out, gets a fresh empty record, and because it is newer it sorts
 * above the record carrying the real build. That is how "Pushpanjali STD" came to list twice
 * on 3 Sept 2026 — the empty 13 Nov copy on top, the 12 Nov one holding ten sessions and
 * ₹5,62,529 underneath — and why the salesperson concluded their work had been lost.
 *
 * `sessions[0]` is the newest session: rowsToSessions sorts newest-first. The other fields are
 * fallbacks for a client that has no sessions yet, so a brand-new record still sorts sensibly.
 *
 * Shared by the Event Info suggestion list and the Client Tracker so the two can never pick a
 * different winner for the same pair of duplicates.
 */
export function clientLastTouch(c) {
  return Math.max(
    Number(c?.sessions?.[0]?.savedAt) || 0,
    Number(c?.lastSavedAt) || 0,
    Number(c?.lastContactAt) || 0,
    Number(c?.createdAt) || 0,
  );
}

/** Does this ledger record actually hold saved work? */
export function clientHasBuild(c) {
  return (c?.sessions?.length || 0) > 0;
}

/**
 * Which of two records for the SAME guest is the one to use.
 *
 * A record holding sessions always beats one holding none. Timestamps alone cannot decide this:
 * the empty "Pushpanjali STD" copy was CREATED on 3 Sept at roughly the same minute its twin was
 * last SAVED (10:49), so the two tie on last-touch and whichever happened to sit earlier in the
 * ledger array won — by luck, not by merit. "Has work" is the question being asked, so ask it
 * first, and use recency only to separate records that are equal on it.
 *
 * For choosing between duplicates of one guest only. The Client Tracker deliberately does NOT
 * order its whole list this way: it would bury a lead somebody had just created, which has no
 * sessions yet for entirely legitimate reasons.
 */
export function compareClientsByWork(a, b) {
  const work = (clientHasBuild(b) ? 1 : 0) - (clientHasBuild(a) ? 1 : 0);
  return work !== 0 ? work : clientLastTouch(b) - clientLastTouch(a);
}

// A zone that was once built and later disabled (or a zone the app always renders a key for,
// e.g. every admin-configured zone type) keeps its OWN key in zoneElements with an EMPTY array —
// `Object.keys(...).length > 0` alone can't tell that apart from a zone that actually has
// elements in it, and reported "has data" for a build where every zone was toggled off and every
// array was empty. That gap is a confirmed real incident (see saveSession's autoSaveWouldDestroy
// call): it let a snapshot with zero real content pass as "carries work of its own", bypassing
// the very check this file exists to provide, and let dozens of empty auto-saves silently bury a
// real ₹6L+ build under themselves. Checking for an actual non-empty ARRAY closes that gap.
function hasRealZoneElements(zoneElements) {
  return Object.values(zoneElements || {}).some((arr) => Array.isArray(arr) && arr.length > 0);
}
export function fnSnapHasData(snap) {
  if (!snap || typeof snap !== "object") return false;
  if (Object.keys(snap.elSelectedPhoto || {}).length > 0) return true;
  if (hasRealZoneElements(snap.zoneElements)) return true;
  if (Object.values(snap.enabledEls || {}).some((v) => v)) return true;
  if (snap.sourceVideo?.id || snap.sourceVideoId) return true;
  if (snap.sourceEvent?.id || snap.sourceEventId) return true;
  return false;
}

/**
 * One function's snapshot, but only counting what was actually BUILT on it.
 *
 * fnSnapHasData above counts a picked reference video as data, and for its job — "would this
 * auto-save destroy work?" — that is right: a video someone chose is worth not throwing away.
 * It is the wrong test for "does this function have a build", because the reference is not
 * per-function in practice. Pick a video while standing on Wedding and it is still the reference
 * when you switch to Sangeet, so every function's snapshot carries it — and every function then
 * looked like it held a build. That is one build appearing on all three pills, with the same title
 * and, through the carried price, the same figure.
 *
 * Elements, zones and photos are the things you can only put on a function by working on THAT
 * function, so they are what "has a build" means. No reference clause, deliberately.
 */
export function fnSnapHasBuild(snap) {
  if (!snap || typeof snap !== "object") return false;
  if (Object.keys(snap.elSelectedPhoto || {}).length > 0) return true;
  if (hasRealZoneElements(snap.zoneElements)) return true;
  if (Object.values(snap.enabledEls || {}).some((v) => v)) return true;
  return false;
}

/**
 * The newest session that actually CARRIES a build, and which function holds it.
 *
 * "Where I left off" is not the newest session. Auto-save mints one on a timer whether or not
 * anything was built, so the top of the list is routinely an empty draft — landing on it restores a
 * blank canvas over the work someone came back for. This walks down until it finds a session with a
 * real build and reports the function index to land on.
 *
 * `sessions` must be newest-first, which is the order rowsToSessions returns.
 *
 * Table rows win wherever they exist: `has_data` was computed once, at save time, by fnSnapHasBuild
 * below — so the two can never answer differently. The fnSnapshots and flat-session branches are
 * for sessions that never came from the table.
 *
 * Lives here rather than in either caller because BOTH the Event Info "Continue" button and the LMS
 * lead loader ask this question, and two copies of it would drift the first time one was tuned.
 *
 * @param {Array} sessions     the client's sessions, newest first
 * @param {number} preferFnIdx land on this function if it has a build of its own; else whichever does
 * @returns {{session: object, fnIdx: number}|null}
 */
export function findLatestBuild(sessions, preferFnIdx = 0) {
  if (!Array.isArray(sessions)) return null;
  for (const s of sessions) {
    if (!s) continue;
    const rows = Array.isArray(s._fnRows) ? s._fnRows.filter((r) => r && r.has_data) : null;
    if (rows && rows.length) {
      // Landing on a function this session holds nothing for would restore an empty canvas over a
      // real build, so the preference only applies when that function has one.
      const own = rows.find((r) => r.fn_idx === preferFnIdx) || rows[0];
      return { session: s, fnIdx: own.fn_idx };
    }
    const snaps = (s.fnSnapshots && typeof s.fnSnapshots === "object") ? s.fnSnapshots : null;
    if (snaps && Object.keys(snaps).length) {
      const idx = Object.keys(snaps)
        .filter((k) => /^\d+$/.test(k)).map(Number).sort((a, b) => a - b)
        .find((i) => fnSnapHasBuild(snaps[i] ?? snaps[String(i)]));
      if (idx != null) return { session: s, fnIdx: idx };
    } else if (fnSnapHasBuild(s)) {
      return { session: s, fnIdx: 0 };   // written before fnSnapshots existed — its build is Fn1's
    }
  }
  return null;
}

/**
 * What a refresh / Studio-IMS switch brings back for a deal that was open: the newest session that actually carries a build (findLatestBuild), and the
 * function to land on. The newest session overall is NOT the answer - auto-save mints one on a timer whether or not anything was built, so the top of
 * the list can be an empty draft sitting on the real build, and restoring that showed every zone "Not included" and the deal looked gone. When no
 * session has a build at all (a deal nothing was built on yet) it is the newest session, or none, on the function that was open.
 *
 * @param {Array} sessions     the client's sessions, newest first
 * @param {number} preferFnIdx the function that was open before the refresh
 * @returns {{session: object|null, fnIdx: number}}
 */
export function restoreTarget(sessions, preferFnIdx = 0) {
  const latest = findLatestBuild(sessions, preferFnIdx);
  if (latest) return latest;
  return { session: (Array.isArray(sessions) && sessions[0]) || null, fnIdx: preferFnIdx };
}

/**
 * A whole session — any function carrying data, or the legacy flat fields for sessions written
 * before fnSnapshots existed.
 */
export function sessionHasData(session) {
  if (!session || typeof session !== "object") return false;
  const snaps = session.fnSnapshots;
  if (snaps && typeof snaps === "object" && Object.keys(snaps).length > 0) {
    if (Object.values(snaps).some(fnSnapHasData)) return true;
  }
  return fnSnapHasData(session);
}

/**
 * May this auto-save become the deal's newest build, over the one that is newest now?
 *
 * Only an empty snapshot landing on a build that holds work is destructive — every other combination
 * is a normal update. A manual save always writes.
 *
 * Whether the auto-save would REPLACE the newest draft in place or be PREPENDED above it does not
 * matter: either way it becomes sessions[0], the build every screen opens. This used to return early
 * when the newest session was a manual save (or someone else's), on the idea that prepending is
 * harmless - it is not: on 30 Oct a restored manual save (Hanumat, Rs 2.45L) was buried within a
 * minute by two empty auto-saves from another tab, so the next open loaded an empty Build.
 *
 * @param {object} next      the snapshot about to be written
 * @param {object|null} prev the deal's newest session (the one this save would sit on), or null
 * @param {boolean} isAuto   true for the background save, false for a manual Save Draft
 */
export function autoSaveWouldDestroy(next, prev, isAuto) {
  if (!isAuto) return false;
  if (!prev) return false;                        // the very first save: nothing to bury
  // Checked independently of (and BEFORE) the structural check below: a real priced draft
  // dropping to nothing is destructive on its own, whatever sessionHasData(next) concludes about
  // shape. This is deliberately a second, independent signal rather than a replacement for the
  // structural check — confirmed incident: `next` retained an empty-array key per zone (every
  // zone toggled off after a bad restore) and sessionHasData(next) read that as "carries work of
  // its own" purely from key presence, so the structural check alone let dozens of ₹0 auto-saves
  // silently bury a real ₹6L+ draft. Money is the thing that actually matters here — check it
  // directly too, so a similar gap in the structural shape check can't repeat this.
  const prevTotal = Number(prev.total) || 0;
  const nextTotal = Number(next?.total) || 0;
  if (prevTotal > 0 && nextTotal <= 0) return true;
  if (sessionHasData(next)) return false;         // the new snapshot carries work of its own
  return sessionHasData(prev);                    // destructive only if the old one did
}

// Object-key order is not semantically meaningful for these snapshots (zoneConfig/zoneElements/
// enabledEls/elTiers/fnSnapshots are all keyed lookups, not ordered lists), but plain JSON.stringify
// IS order-sensitive. Round-tripping through React state — load populates state from the saved
// object, a setter rebuilds it via spread/fromEntries, the next save re-serialises it — can reorder
// those keys without changing a single value, which made a straight stringify comparison see two
// identical builds as "different". Sorting keys (arrays keep their order — position there IS
// meaningful) makes the comparison care about content, not incidental rebuild order.
function stableStringify(value) {
  if (Array.isArray(value)) return "[" + value.map(stableStringify).join(",") + "]";
  if (value && typeof value === "object") {
    const keys = Object.keys(value).sort();
    return "{" + keys.map((k) => JSON.stringify(k) + ":" + stableStringify(value[k])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null"; // undefined stringifies to `undefined` (not valid JSON) — normalise it
}

// `sourceVideo`/`sourceEvent` are NOT restored verbatim from the saved snapshot — loadClientSession
// re-derives each one from the LIVE library (`allVideos`/`events`/`ytVideoTags`) so a since-updated
// title, photo or AI tag comes along for the ride. That's the right behaviour for the build itself,
// but it means the very next auto-save can re-capture a `sourceVideo`/`sourceEvent` whose peripheral
// content (tags, title, photos) has quietly drifted since the original save — through no edit by the
// salesperson at all. Reducing each to just its id keeps the comparison about "is this the same
// reference", not "does every denormalised field of it still match byte-for-byte".
function normalizeSourceRef(v) {
  if (!v || typeof v !== "object") return v ?? null;
  return v.id ? { id: v.id } : null;
}
function stripVolatile(value) {
  if (Array.isArray(value)) return value.map(stripVolatile);
  if (value && typeof value === "object") {
    const out = {};
    for (const k of Object.keys(value)) {
      out[k] = (k === "sourceVideo" || k === "sourceEvent") ? normalizeSourceRef(value[k]) : stripVolatile(value[k]);
    }
    return out;
  }
  return value;
}

/**
 * Do two session snapshots hold the same build, ignoring save metadata (id/savedAt/savedBy/auto)?
 *
 * Loading a client re-populates every piece of build state from the resumed session — that's a
 * batch of setState calls, and several of the auto-save effect's dependencies (zoneElements,
 * zoneConfig, etc.) are freshly-cloned objects, so React sees them as "changed" even though the
 * content is identical to what was just loaded. Left unchecked, the very first auto-save after a
 * Load would treat that mechanical re-hydration as a real edit and fork a duplicate of the session
 * that was only just resumed. Comparing content lets the save path tell "the load re-set state"
 * apart from "the salesperson actually changed something" before deciding whether to fork.
 *
 * @param {object|null} a
 * @param {object|null} b
 */
export function snapshotContentEqual(a, b) {
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  // _fnRows is the studio_sessions rows a session was rebuilt from, not content — a freshly-built
  // snapshot has none and a session loaded from the table always does, so leaving it in would make
  // every comparison unequal and the load-echo no-op below would never fire again.
  const strip = (s) => {
    const { id, savedAt, savedBy, auto, _fnRows, ...rest } = s; // eslint-disable-line no-unused-vars
    return rest;
  };
  return stableStringify(stripVolatile(strip(a))) === stableStringify(stripVolatile(strip(b)));
}

/**
 * One studio_sessions row per FUNCTION of a saved session — the shape the table stores.
 *
 * Moved here from StudioApp.jsx so it is importable. It was module-scope there and pure, but
 * private, which meant the one-off backfill that finishes the client_ledger→studio_sessions
 * migration had no way to build rows except by copying it — and a copy of a row-shape function
 * is exactly the thing that drifts and writes subtly wrong rows.
 */
/**
 * Did the deal lose a function since `prev` was saved? True when `prev` holds a build (a studio_sessions row or an
 * fnSnapshots entry) for a function index at or past `totalFns`, the number of functions the deal has now.
 *
 * Why it matters (owner report 2026-11-28: copy a function in, delete Function 1, keep working, save - the deleted function
 * came back and the work was lost): a rolling autosave collapses into the SAME session id, so its upsert rewrites only the
 * rows of the functions that still exist - row `${id}:1` of the function that shifted away is never deleted (row deletion is
 * disabled on purpose) and stays in that session forever, read back by rowsToSessions as a real function's build. A save
 * that follows a removal must therefore start a new session instead of collapsing into the old one.
 */
export function sessionHasFnBeyond(prev, totalFns) {
  if (!prev || typeof prev !== "object") return false;
  const n = Number(totalFns) || 0;
  const rows = Array.isArray(prev._fnRows) ? prev._fnRows : null;
  if (rows && rows.length) return rows.some((r) => r && Number(r.fn_idx) >= n);
  const snaps = prev.fnSnapshots && typeof prev.fnSnapshots === "object" ? prev.fnSnapshots : null;
  if (!snaps) return false;
  return Object.keys(snaps).some((k) => /^\d+$/.test(k) && snaps[k] && Number(k) >= n);
}

/**
 * May this autosave collapse INTO the deal's newest session (reuse its id, overwrite it in place) instead of starting a new one?
 * Only a background autosave, onto a background draft by the same person, with no Load boundary pending, and no function
 * removed since that draft (sessionHasFnBeyond). StudioApp's saveSession uses this; kept pure so the rules are testable.
 *
 * @param {object|null} prev  the deal's newest session (client.sessions[0])
 * @param {{auto: boolean, boundary: boolean, me: string, totalFns: number}} o
 */
export function canCollapseAutosave(prev, { auto, boundary, me, totalFns } = {}) {
  if (!auto || !prev || !prev.auto || boundary) return false;
  if ((prev.savedBy || null) !== (me || "—")) return false;
  return !sessionHasFnBeyond(prev, totalFns);
}

export function sessionToRows(clientId, s) {
  if (!s || !s.id || !clientId) return [];
  const snaps = (s.fnSnapshots && typeof s.fnSnapshots === "object") ? s.fnSnapshots : {};
  const keys = Object.keys(snaps).filter((k) => /^\d+$/.test(k));
  // A session written before fnSnapshots existed carries its build in flat fields, and those belong
  // to Fn1 — the same reading Browse has always given them.
  const idxs = keys.length ? keys.map(Number).sort((a, b) => a - b) : [0];
  return idxs.map((i) => {
    const build = snaps[i] || snaps[String(i)] || null;
    const b = build || s;
    // Production/Buying custom items (dcCustomItems in StudioApp.jsx) are a FLAT array across every
    // function, disambiguated by their own `.fnIdx` — not part of any function's own snapshot, and
    // there is no column for them on this table. Filtering to this row's function and folding them
    // into the (already-JSONB) `build` blob is what makes them survive the row-per-function split;
    // rowsToSessions reverses this by concatenating every row's `build.customItems` back into one
    // flat array. Before this, a custom item added in Build vanished on the next reload — it was
    // captured in the session-level `customItems` field saveSession writes, but that field had
    // nowhere to go once sessions moved from one client_ledger blob into these per-function rows.
    const rowCustomItems = (Array.isArray(s.customItems) ? s.customItems : []).filter((c) => c && Number(c.fnIdx) === i);
    const buildOut = rowCustomItems.length ? { ...(build || {}), customItems: rowCustomItems } : build;
    const isActive = keys.length ? s.savedActiveFnIdx === i : true;
    // BUILT on, not merely referenced from. A picked video rides along to every function, so the
    // looser test marked all of them as holding a build and one build showed up on every pill.
    const built = fnSnapHasBuild(b);
    const own = s.fnTotals && (s.fnTotals[i] || s.fnTotals[String(i)]);
    // A price only belongs to a function that HAS a build. Carried forward onto an empty one it was
    // a figure for something that is not there — which is how a ₹0 Wedding showed ₹6,90,091.
    const ownTotal = built && own && Number(own.total) > 0 ? Number(own.total) : null;
    return {
      id: `${s.id}:${i}`,
      session_id: s.id,
      client_id: clientId,
      fn_idx: i,
      saved_at: Number(s.savedAt) || 0,
      saved_by: s.savedBy || null,
      auto: !!s.auto,
      is_active_fn: !!isActive,
      has_data: built,
      // b.fnType/b.fnDate/b.fnVenue — THIS function's own type/date/venue, stamped onto its snapshot
      // at save time (StudioApp.jsx's saveSession) — preferred over the session-level fn/eventDate/
      // venue, which is only ever Function 1's/whichever function was active when Save fired, and
      // stamping it onto EVERY function's row is exactly the bug this closes (confirmed live,
      // 2026-11-02 — see saveSession's own comment; fn_label itself was missed in that same fix and
      // stayed wrong until the Sangeeta/Vedi incident, 2026-11-03, surfaced it — every function's
      // card showed whichever one was on screen at save time). Falls back to the session-level fields
      // for any save taken before this existed, so an old session's rows don't go from "wrong for
      // every function but 1" to "blank for every function but 1".
      fn_label: b?.fnType || s.fn || null,
      event_date: b?.fnDate || s.eventDate || null,
      venue: b?.fnVenue || s.venue || null,
      source_video_id: b?.sourceVideo?.id || b?.sourceVideoId || null,
      source_video_title: b?.sourceVideo?.title || b?.sourceVideoTitle || null,
      source_event_id: b?.sourceEvent?.id || b?.sourceEventId || null,
      source_event_name: b?.sourceEvent?.name || b?.sourceEventName || null,
      // The figure for THIS function: its own, else the session-level one but ONLY when the session
      // says that is where the number came from. Another function's price is not a fallback.
      total: ownTotal != null ? ownTotal : (built && isActive && Number(s.total) > 0 ? Number(s.total) : null),
      tier: ownTotal != null ? (own.tier || null) : (built && isActive ? (s.tier || null) : null),
      decor_total: isActive && s.decorTotal != null ? Number(s.decorTotal) : null,
      transport_total: isActive && s.transportTotal != null ? Number(s.transportTotal) : null,
      build: buildOut || null,
    };
  });
}

/**
 * Which functions' decor content is suspiciously identical to a DIFFERENT function's — real,
 * distinct functions essentially never match byte-for-byte, so a match means one's zones/elements
 * got aliased onto the other somewhere upstream, not a coincidence.
 *
 * Confirmed incident this closes: client Sangeeta, 2026-11-03 — Wedding's entire zones/elements
 * ended up saved under Sangeet's fnIdx in both event_orders and studio_sessions, and kept re-saving
 * that way for ~90 minutes because nothing checked for it before writing. Root trigger (a stale
 * tab's fnBuilds[idx] already holding another function's content) was never conclusively pinned
 * down — this guard doesn't need to know the trigger; it only needs the SYMPTOM (two different
 * fnIdx values about to be written with identical decor content) to be structurally impossible to
 * persist.
 *
 * Call this right before any per-function write (persistBuildLayoutSnapshot, saveSession's
 * fnSnapshots) and leave a flagged fnIdx OUT of that write entirely — never guess which side is the
 * "real" one, just don't touch the server's existing value for it this cycle. A collision involving
 * the active function (just edited, live, most likely to be genuinely current) is trusted over a
 * frozen one; if neither side of a collision is active, neither is trusted.
 *
 * Ignores two functions that are both simply blank/untouched (zoneConfig and zoneElements both
 * empty) — that's normal for new functions, not a collision.
 *
 * @param {Array<{fnIdx:number, zoneConfig?:object, zoneElements?:object, enabledEls?:object}>} allFns
 * @param {number} activeFnIdx
 * @returns {Set<number>} fnIdx values unsafe to write this cycle
 */
export function suspiciousDuplicateFnIdxs(allFns, activeFnIdx) {
  const sigOf = (fd) => {
    const zc = fd?.zoneConfig || {};
    const ze = fd?.zoneElements || {};
    if (!Object.keys(zc).length && !Object.keys(ze).length) return null; // blank — never a collision
    return stableStringify({ zoneConfig: zc, zoneElements: ze, enabledEls: fd?.enabledEls || {} });
  };
  const bySig = new Map();
  (allFns || []).forEach((fd) => {
    if (!fd || typeof fd.fnIdx !== "number") return;
    const sig = sigOf(fd);
    if (sig == null) return;
    if (!bySig.has(sig)) bySig.set(sig, []);
    bySig.get(sig).push(fd.fnIdx);
  });
  const unsafe = new Set();
  for (const idxs of bySig.values()) {
    if (idxs.length < 2) continue;
    if (idxs.includes(activeFnIdx)) idxs.forEach((i) => { if (i !== activeFnIdx) unsafe.add(i); });
    else idxs.forEach((i) => unsafe.add(i));
  }
  return unsafe;
}

/**
 * Pairs of fnIdx whose CURRENT sourceVideo is the same, non-empty id — a cheap EARLY-WARNING
 * signal, not a write-refusal gate. suspiciousDuplicateFnIdxs (above) only catches a collision
 * once the two functions' decor content is byte-identical; the Sahiba recurrence (2026-11-13,
 * the day after a manual restore of an earlier Sahiba/Sangeeta-class incident) showed a function
 * flip to a SIBLING function's own reference video and price range without ever becoming
 * byte-identical to it (presumably edited a little before/after the corruption), so that guard
 * never fired and the wrong content sat there, unnoticed, for about a week.
 *
 * Two functions legitimately sharing one inspiration video as a starting point IS a real
 * workflow (reuse the same template, then customize each separately), so this must never refuse
 * a save the way suspiciousDuplicateFnIdxs does — it only flags the pair so a caller can surface
 * a one-time, dismissable warning the moment it first appears, instead of it sitting unnoticed
 * for days. Call sites are expected to track which pairs they've already warned about (e.g. a
 * ref keyed by `${fnIdxA}:${fnIdxB}:${sourceVideoId}`) so a legitimate, intentional dual-use
 * doesn't re-warn on every autosave.
 *
 * @param {Array<{fnIdx:number, sourceVideo?:{id?:string}}>} allFns
 * @returns {Array<[number, number]>} fnIdx pairs (sorted ascending within each pair), one per
 *   colliding sourceVideo id.
 */
export function duplicateSourceVideoFnIdxs(allFns) {
  const bySrc = new Map();
  (allFns || []).forEach((fd) => {
    const id = fd?.sourceVideo?.id;
    if (!id || typeof fd?.fnIdx !== "number") return;
    if (!bySrc.has(id)) bySrc.set(id, []);
    bySrc.get(id).push(fd.fnIdx);
  });
  const pairs = [];
  for (const idxs of bySrc.values()) {
    if (idxs.length < 2) continue;
    for (let i = 0; i < idxs.length; i++) {
      for (let j = i + 1; j < idxs.length; j++) pairs.push([idxs[i], idxs[j]].sort((a, b) => a - b));
    }
  }
  return pairs;
}

// ═══ LMS LOAD: ADD WHAT LMS HAS THAT STUDIO DOESN'T, WITHOUT REORDERING ANYTHING ═══
//
// Loading an LMS lead for a client who already has a saved Studio session used to let the SAVED
// session's own function list silently win over LMS's current one — so a deal LMS now shows 3
// functions for (Wedding/Haldi/Engagement) kept loading with only the 2 the last Studio save knew
// about (owner report 2026-11-04, lead #00342 "Kamal"). The fix is additive only: never reorder or
// overwrite a function Studio already has (that's live array-index content — reordering it is
// exactly the class of bug that corrupted Sangeeta's and Sahiba's builds), only APPEND a function
// LMS reports that nothing restored already represents.
const normType = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const normDate = (d) => String(d ?? "").trim().slice(0, 10);
const normShift = (s) => String(s ?? "").trim().toLowerCase();
const normVenueText = (s) => String(s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
const LMS_SHIFT_RANK = { breakfast: 0, lunch: 1, evening: 2, dinner: 3 };
const lmsShiftRank = (s) => { const k = normShift(s); return k in LMS_SHIFT_RANK ? LMS_SHIFT_RANK[k] : 99; };
// Identity of one LMS row, by its OWN fields only — type+date+shift+venue. Venue is deliberately
// part of this key: two functions can legitimately share type+date+shift on purpose (e.g. two
// family Haldis the same morning at different venues — see StudioApp.jsx's own "two family Haldis
// one morning" comment) and must not collapse into one just because this file de-duplicates LMS's
// own reported rows against each other.
// venueOther is part of the key alongside venue — resolveVenue (StudioApp.jsx) turns any venue
// not in the known in-house list into the literal sentinel "Others" with the real text living in
// venueOther instead (confirmed live: two private-home Haldis both arrive as venue:"Others", only
// venueOther differs) — venue alone would make them collide and wrongly collapse.
export const identityOfLms = (f) => (f?.type && f?.date) ? normType(f.type) + "||" + normDate(f.date) + "||" + normShift(f.shift) + "||" + normVenueText(f.venue) + "||" + normVenueText(f.venueOther) : null;
// Hoisted out of mergeLmsFunctions (was a local const there) so matchRemovedTombstones can bucket
// the SAME way without duplicating the key format.
const keyOf = (type, date) => `${normType(type)}|${normDate(date)}`;
// A local copy of taxonomy.js's shiftForDropdown, lowercased — sessionData.js has never imported
// anything, and this only needs to bucket LMS's breakfast/lunch/evening/dinner vocabulary against
// itself (Dinner/Late night -> night, Evening -> sundowner, Brunch -> lunch), never Studio's own
// Morning/Lunch/Sundowner/Night dropdown, so duplicating the four-entry map here is cheaper than a
// cross-file dependency for one lookup.
export const shiftBucket = (v) => {
  const t = String(v ?? "").trim();
  if (!t) return "";
  const k = t.toLowerCase().replace(/[^a-z]/g, "");
  if (k === "morning" || k === "lunch" || k === "sundowner" || k === "night") return k;
  return { dinner: "night", latenight: "night", evening: "sundowner", brunch: "lunch" }[k] || t.toLowerCase();
};

// Matches removed-function tombstones against LMS's own current function list, independent of
// whatever Studio has restored — shared by mergeLmsFunctions' Pass 1T (where a restored function
// still gets first pick before this ever runs) and partitionRemovedLms (the "no saved session yet"
// load path, which has no restored list at all). Factored out rather than having
// partitionRemovedLms call mergeLmsFunctions with an empty restored list, because
// mergeLmsFunctions' own `landingFnIdx >= R` guard (R = restored.length) would immediately block
// on R === 0 before Pass 1T ever ran.
//
// lmsRowsByBucket: Map<"type|date", lmsRow[]> — rows already grouped by the caller (mergeLmsFunctions
// only offers up rows nothing restored has claimed yet; partitionRemovedLms offers every row).
// removedFnsList: the tombstone list, same shape as an LMS row — {type, date, shift, venue, venueOther}.
// Returns a Set of the ORIGINAL row objects (by reference) a tombstone absorbed, one row per
// tombstone at most — the caller decides how to fold that into its own bookkeeping.
function matchRemovedTombstones(lmsRowsByBucket, removedFnsList) {
  const absorbed = new Set();
  const tombByKey = new Map();
  for (const t of (Array.isArray(removedFnsList) ? removedFnsList : [])) {
    if (!t?.type || !t?.date) continue; // never match on a null/blank identity
    const k = keyOf(t.type, t.date);
    if (!tombByKey.has(k)) tombByKey.set(k, []);
    tombByKey.get(k).push(t);
  }
  tombByKey.forEach((tombs, k) => {
    const rows = lmsRowsByBucket.get(k);
    if (!rows?.length) return;
    const pending = [...rows];
    const availTombs = [...tombs];
    // Tier a — full identity match (type+date+shift+venue+venueOther): the row Studio actually removed.
    [...pending].forEach((f) => {
      if (!availTombs.length) return;
      const idF = identityOfLms(f);
      const pos = availTombs.findIndex((t) => identityOfLms(t) === idF);
      if (pos === -1) return;
      availTombs.splice(pos, 1);
      absorbed.add(f);
      pending.splice(pending.indexOf(f), 1);
    });
    // Tier b — both shifts non-blank and bucket the same (Studio/LMS shift vocabularies drift, and
    // a salesperson routinely re-picks Studio's Shift field after a function is first added). Grouped
    // by shift bucket rather than greedily paired first-available-first, because a greedy pairing can
    // absorb the WRONG row in a bucket with more than one candidate (regression review, "Vipin Sohlet
    // class" risk: "two family Haldis one morning" is a real, intentional pattern this file already
    // protects elsewhere — see identityOfLms's own comment — so a bucket here can legitimately hold
    // more than one pending row too). A bucket only ACTS when the outcome is unambiguous regardless of
    // which specific row pairs with which specific tombstone: rows.length <= tombs.length in that
    // bucket means every row there genuinely has a tombstone, so absorbing all of them is safe no
    // matter how they're paired. When rows outnumber tombstones (genuinely ambiguous — some row must
    // survive but this can't tell which), absorb NONE of them — but the bucket's tombstones are still
    // spent either way, so they can never leak into tier c's looser pairing against some OTHER,
    // unrelated row with a blank shift. A bucket with tombstones but NO candidate row at all (e.g. the
    // tombstone says "Night" but LMS now reports the function with a blank shift — LMS's own shift
    // field is frequently blank) must NOT spend those tombstones here: there is no row in this bucket
    // to justify it, and doing so anyway just throws the tombstone away before tier c — which is where
    // a blank-shift row actually needs it (second-round regression review, High finding #2 — this was
    // the original KAMAL-class bug reappearing for exactly this shape).
    const rowsByBucket = new Map();
    pending.forEach((f) => {
      const b = shiftBucket(f?.shift);
      if (!b) return; // blank-shift rows fall straight through to tier c
      if (!rowsByBucket.has(b)) rowsByBucket.set(b, []);
      rowsByBucket.get(b).push(f);
    });
    const tombsByBucket = new Map();
    availTombs.forEach((t) => {
      const b = shiftBucket(t?.shift);
      if (!b) return; // blank-shift tombstones stay available for tier c
      if (!tombsByBucket.has(b)) tombsByBucket.set(b, []);
      tombsByBucket.get(b).push(t);
    });
    tombsByBucket.forEach((tombsInBucket, b) => {
      const rowsInBucket = rowsByBucket.get(b) || [];
      if (!rowsInBucket.length) return; // no candidate row claims this bucket — leave it for tier c
      if (rowsInBucket.length <= tombsInBucket.length) {
        rowsInBucket.forEach((f) => { absorbed.add(f); pending.splice(pending.indexOf(f), 1); });
      }
      tombsInBucket.forEach((t) => { const pos = availTombs.indexOf(t); if (pos !== -1) availTombs.splice(pos, 1); });
    });
    // Tier c — whatever's left: blank-shift rows/tombstones, non-blank rows tier b found ambiguous, and
    // non-blank tombstones tier b left untouched because their bucket had no candidate row. None of
    // that has a reliable shift pairing left to go on, so it gets the same unambiguous-count rule as
    // tier b: absorb every remaining row only when there are at least as many tombstones left as rows
    // (second-round regression review, Medium-minor finding #4 — a loose first-available pairing here
    // could absorb the wrong one of several same-type same-date rows, same "Vipin Sohlet class" risk
    // tier b was rewritten to avoid). When rows outnumber tombstones, leave every row alone.
    if (pending.length && pending.length <= availTombs.length) {
      pending.forEach((f) => absorbed.add(f));
    }
  });
  return absorbed;
}

/**
 * restored: this deal's CURRENT function list as Studio just restored it, index 0 = fn1 —
 *   [{type, date, shift}, ...].
 * lms: the LMS contract's current function list, in whatever order LMS returned it —
 *   [{type, date, venue, venueOther, shift, pax, flowerPalette}, ...].
 * opts.occupiedBuildIdxs: indices (>= restored.length) whose in-memory fnBuilds already holds SOME
 *   snapshot — an older function's build left behind after it was removed from the function list.
 * opts.buildStamps: { [idx]: {fnType, fnDate} } — what that leftover snapshot's OWN stamped identity
 *   is (saveSession's per-function fnType/fnDate stamp), used to tell "this is genuinely that same
 *   function's earlier work" apart from "this is a different function's build sitting in the way".
 * opts.landingFnIdx: the function index the screen is actually about to show.
 *
 * Matching is type+date, one restored function to at most one LMS function (shift only breaks a
 * tie between several same-type-same-date candidates — Studio's own hand-typed shift is often blank
 * or edited, and requiring it in the key would append a false duplicate of an ordinary match). A
 * same-type DIFFERENT-date pair is flagged (dateConflicts) and left untouched on both sides —
 * auto-editing a function's date could silently move its stock blocks/availability pooling if it
 * already has a build (the exact class of bug the Sangeeta incident was), and auto-appending a
 * second copy is confusing noise for what is probably the SAME function with its date just moved in
 * LMS. Only a genuinely unmatched LMS function gets appended — at the END of the function list,
 * never inserted, so every already-restored index's content stays exactly where it is.
 *
 * opts.removedFns: tombstones of functions a human deliberately removed via Event Info's "Remove
 *   Function" (see recordRemovedLmsFunction, StudioApp.jsx) — same shape as one LMS row. Absorbed
 *   silently (Pass 1T, below) before Pass 2/3 can flag or re-append them; returned as
 *   `skippedRemoved` purely for the caller's toast/logging, same spirit as `droppedDuplicates`.
 */
export function mergeLmsFunctions(restored, lms, opts = {}) {
  const { occupiedBuildIdxs = [], buildStamps = {}, landingFnIdx = 0 } = opts;
  const restoredList = Array.isArray(restored) ? restored : [];
  const lmsList = Array.isArray(lms) ? lms : [];
  const R = restoredList.length;

  // The screen is live on an index beyond what's restored (an orphan being viewed) — don't touch
  // the function list out from under it.
  if (landingFnIdx >= R) {
    return { toAppend: [], adoptedIdxs: [], evictIdxs: [], dateConflicts: [], droppedDuplicates: [], skippedRemoved: [], unmatchedRestoredCount: restoredList.length, blocked: "landing" };
  }

  const usedRestored = new Set();
  const resolvedLms = new Set(); // LMS indices already matched, conflicted, or ignored (blank)
  const dateConflicts = [];
  // Identity (type+date+shift+venue) of every LMS row Pass 1 actually matches to a restored
  // function below — built from the LMS row's OWN fields, never from Studio's restored side. A
  // duplicate catch keyed against `restored`'s own shift instead would only work when Studio's
  // shift happens to agree with LMS's — regression review found it does NOT reliably (Studio's
  // Shift field only offers Morning/Lunch/Sundowner/Night; LMS's own shift vocabulary is
  // breakfast/lunch/evening/dinner; a salesperson re-picking Studio's required Shift field
  // routinely leaves the two sides disagreeing, or LMS reports blank). Matching an LMS row against
  // another LMS row it was reported alongside needs no Studio-side shift at all — two rows LMS
  // itself sent with the identical type+date+shift+venue are a genuine duplicate on LMS's
  // own side regardless of what Studio's restored shift says, which is exactly the shape of the
  // live incident this closes (Vipin Sohlet, 2026-11-25 — LMS reported "Ring Ceremony" twice).
  const matchedLmsIdentities = new Set();
  const byShiftThenIdx = (f) => (a, b) => {
    const sa = normShift(a.r?.shift) === normShift(f?.shift) ? 0 : 1;
    const sb = normShift(b.r?.shift) === normShift(f?.shift) ? 0 : 1;
    return sa !== sb ? sa - sb : a.ri - b.ri;
  };

  // Pass 1 — exact type+date match: that restored function already IS this LMS function; leave it.
  // Bucketed by (type, date) rather than one greedy pass over LMS rows in order — two same-day
  // functions of the same type (a Lunch sitting and a Dinner sitting) must each find THEIR OWN
  // shift's restored row, not have whichever LMS row happens to come first grab the only candidate
  // regardless of whether its shift actually matches.
  const buckets = new Map(); // "type|date" -> { restoredIdxs: number[], lmsIdxs: number[] }
  const bucketFor = (k) => { if (!buckets.has(k)) buckets.set(k, { restoredIdxs: [], lmsIdxs: [] }); return buckets.get(k); };
  restoredList.forEach((r, ri) => bucketFor(keyOf(r?.type, r?.date)).restoredIdxs.push(ri));
  lmsList.forEach((f, li) => {
    const ft = normType(f?.type);
    const fd = normDate(f?.date);
    if (!ft && !fd) { resolvedLms.add(li); return; } // nothing to match or append
    bucketFor(keyOf(f?.type, f?.date)).lmsIdxs.push(li);
  });
  buckets.forEach(({ restoredIdxs, lmsIdxs }) => {
    if (!restoredIdxs.length || !lmsIdxs.length) return; // nothing to match in this bucket
    const availRestored = [...restoredIdxs];
    const pendingLms = [...lmsIdxs];
    // Sub-pass a: give each LMS row its exact shift match first, in LMS order.
    [...pendingLms].forEach((li) => {
      const f = lmsList[li];
      const pos = availRestored.findIndex((ri) => normShift(restoredList[ri]?.shift) === normShift(f?.shift));
      if (pos === -1) return;
      const ri = availRestored.splice(pos, 1)[0];
      usedRestored.add(ri);
      resolvedLms.add(li);
      // null (no type or no date — an early lead with nothing typed yet) must never be added: a
      // Set containing `null` would make EVERY other date-less/type-less row read as "already
      // matched" via identityOfLms(f) also being null below, silently dropping all of them
      // (regression review caught this: an early lead's second, genuinely-new blank-date function
      // was wrongly treated as a duplicate of the first one matched here).
      const idA = identityOfLms(f);
      if (idA) matchedLmsIdentities.add(idA);
      pendingLms.splice(pendingLms.indexOf(li), 1);
    });
    // Sub-pass b: whatever's left in this bucket (shift blank/edited on one side), pair by order.
    pendingLms.forEach((li) => {
      if (!availRestored.length) return;
      const ri = availRestored.shift();
      usedRestored.add(ri);
      resolvedLms.add(li);
      const idB = identityOfLms(lmsList[li]);
      if (idB) matchedLmsIdentities.add(idB);
    });
  });

  // Pass 1T — tombstones: an LMS row a human already rejected in Studio (Event Info's "Remove
  // Function") gets silently absorbed here, BEFORE Pass 2/3 can either flag it as a false "date
  // conflict" or append it back as if it were new — owner report 2026-12-13, client KAMAL/
  // 9811292273: removing "Wedding 15 Dec" was undone by the very next "Load ->" of the same LMS
  // lead, because LMS's own contract record still lists it (LMS and Studio are different systems;
  // Studio removing a function doesn't tell LMS anything). This MUST run here rather than as a
  // filter on the final `toAppend` list: a tombstoned row consumed by Pass 2 as a false date
  // conflict would still leave a genuinely different LMS row mis-filed behind it (e.g. the same
  // function's date moved in LMS after Studio's copy was removed), and a call-site filter can't see
  // inside Pass 2/3's own `resolvedLms`/`matchedLmsIdentities` bookkeeping anyway.
  //
  // A restored function (one Studio already has, including a manual re-add after a removal) always
  // gets first pick in Pass 1 above — a tombstone only acts on an LMS row nothing restored already
  // matched, so re-adding a function on purpose makes its own tombstone permanently inert without
  // needing to clear it.
  //
  // No tombstones -> this pass changes nothing, so the output is byte-identical to before it
  // existed for every call site that doesn't pass opts.removedFns.
  const skippedRemoved = [];
  if (Array.isArray(opts.removedFns) && opts.removedFns.length) {
    const lmsRowsByBucket = new Map();
    lmsList.forEach((f, li) => {
      if (resolvedLms.has(li)) return;
      const k = keyOf(f?.type, f?.date);
      if (!lmsRowsByBucket.has(k)) lmsRowsByBucket.set(k, []);
      lmsRowsByBucket.get(k).push(f);
    });
    const absorbed = matchRemovedTombstones(lmsRowsByBucket, opts.removedFns);
    lmsList.forEach((f, li) => {
      if (resolvedLms.has(li) || !absorbed.has(f)) return;
      resolvedLms.add(li);
      skippedRemoved.push(f);
      // Same reasoning as Pass 1/2's own identity bookkeeping above — an identical second copy of
      // a now-absorbed row must still be caught as a duplicate, not appended in Pass 3.
      const idT = identityOfLms(f);
      if (idT) matchedLmsIdentities.add(idT);
    });
  }

  // Pass 2 — same type, different date: flag it, touch nothing (see function comment for why).
  lmsList.forEach((f, li) => {
    if (resolvedLms.has(li)) return;
    const ft = normType(f?.type);
    if (!ft) return;
    const candidates = restoredList
      .map((r, ri) => ({ r, ri }))
      .filter(({ r, ri }) => !usedRestored.has(ri) && normType(r?.type) === ft && normDate(r?.date) !== normDate(f?.date))
      .sort(byShiftThenIdx(f));
    if (!candidates.length) return;
    usedRestored.add(candidates[0].ri);
    resolvedLms.add(li);
    // Also recorded here, not just in Pass 1's two sub-passes — a SECOND identical copy of a row
    // Pass 2 consumes (same type+date+shift+venue, just moved to a different date than Studio's
    // restored copy) would otherwise still fall through to Pass 3 and get appended as its own
    // extra tab, same incident shape, one step removed (regression review).
    const idConflict = identityOfLms(f);
    if (idConflict) matchedLmsIdentities.add(idConflict);
    dateConflicts.push({ lms: f, restoredIdx: candidates[0].ri });
  });

  // Pass 3 — everything LMS still has that nothing restored matched: append, sorted date-then-shift
  // (this is safe to sort — it only orders new TRAILING indices, never touches 0..R-1).
  //
  // One exception: an LMS row whose own type+date+shift+venue is IDENTICAL to an LMS row Pass 1
  // already matched to a restored function (`matchedLmsIdentities`) is LMS reporting the same
  // function twice, not a new one — the second copy is left with nothing to match. Checked against
  // LMS's OWN data on both sides, deliberately never against Studio's restored shift: Studio's
  // Shift field is Morning/Lunch/Sundowner/Night, LMS's own vocabulary is breakfast/lunch/evening/
  // dinner, and the two routinely disagree or one side is blank (regression review: an earlier
  // version of this check compared against Studio's restored shift instead, and a same-shift-on-
  // both-LMS-copies duplicate still slipped past it whenever Studio's own shift didn't happen to
  // match). Venue is part of the key for the opposite reason: two functions can legitimately share
  // type+date+shift on purpose (two family Haldis one morning, at different venues — see
  // StudioApp.jsx's own comment on this) and must never collapse into one just because they look
  // alike on type+date+shift alone; an earlier version of this fix that ALSO checked the appended
  // entry against `restored`'s own (venue-less) identity wrongly dropped the second, legitimately
  // distinct Haldi for exactly this reason, so that check was removed rather than made more clever.
  //
  // Appending a true duplicate anyway would create a second, identically-labelled, fully real
  // function tab a salesperson has no way to tell apart from the real one — confirmed incident,
  // Vipin Sohlet, 2026-11-25: LMS reported "Ring Ceremony" twice, the duplicate fell through to
  // here, got appended as a 3rd function, and ~15 minutes of real edits (a Wisteria Hanging element
  // among them) landed on it instead of the real function before anyone noticed.
  //
  // droppedDuplicates is returned purely for visibility (logged by the caller) — nothing reads it
  // to make a decision, so a wrong drop still leaves a trail instead of vanishing silently.
  const droppedDuplicates = [];
  const toAppend = lmsList
    .filter((f, li) => {
      if (resolvedLms.has(li)) return false; // already matched/conflicted/ignored, not a drop
      const id = identityOfLms(f);
      // No identity (no type or no date) is never a duplicate of anything — never drop it, and
      // never let it collide with another `null` via `.has(null)` (same null-safety reasoning as
      // the two sub-passes above).
      if (id && matchedLmsIdentities.has(id)) { droppedDuplicates.push(f); return false; }
      // Record this KEPT row's own identity too — not just rows Pass 1/2 matched to something
      // restored. Two LMS rows that are both genuinely new (nothing restored matches either) but
      // identical to EACH OTHER are the same incident shape one step removed: the first gets kept,
      // the second is now caught here as a duplicate of the first, instead of both becoming two
      // identical ghost tabs (regression review).
      if (id) matchedLmsIdentities.add(id);
      return true;
    })
    .sort((a, b) => {
      const da = normDate(a?.date), db = normDate(b?.date);
      if (da !== db) return da < db ? -1 : 1;
      return lmsShiftRank(a?.shift) - lmsShiftRank(b?.shift);
    })
    .map((f) => ({
      type: f?.type || "", date: f?.date || "", venue: f?.venue || "", venueOther: f?.venueOther || "",
      shift: f?.shift || "", pax: f?.pax || "", palette: "Custom", flowerPalette: f?.flowerPalette || "",
    }));

  // An appended function may land on an index that already has a leftover build in memory (an
  // older function's content that outlived its own removal from the function list) — adopt it only
  // if that leftover's OWN stamped identity actually matches what's landing there; otherwise it's a
  // different function's decor and must not be silently inherited. Nothing beyond the original
  // plain type+date comparison is needed here any more: the Pass-3 filter above already keeps a
  // true duplicate out of `toAppend` entirely, at the source, so nothing reaching this loop can be
  // the ghost-tab case any more.
  const adoptedIdxs = [];
  const evictIdxs = [];
  toAppend.forEach((entry, i) => {
    const idx = R + i;
    if (!occupiedBuildIdxs.includes(idx)) return;
    const stamp = buildStamps[idx] || {};
    const matches = normType(stamp.fnType) === normType(entry.type) && normDate(stamp.fnDate) === normDate(entry.date);
    (matches ? adoptedIdxs : evictIdxs).push(idx);
  });

  return { toAppend, adoptedIdxs, evictIdxs, dateConflicts, droppedDuplicates, skippedRemoved, unmatchedRestoredCount: restoredList.length - usedRestored.size, blocked: null };
}

// ═══ REMOVED-FUNCTION TOMBSTONES ═══ (owner report 2026-12-13, client KAMAL/9811292273 — see
// mergeLmsFunctions' Pass 1T above for the full incident). A small list on the client record,
// `client.removedLmsFns`, of functions a human removed via Event Info's "Remove Function" — kept so
// a later LMS reload (mergeLmsFunctions above, when a session already exists; partitionRemovedLms
// below, for a client with no saved session at all) never silently re-adds one.
const REMOVED_LMS_FNS_CAP = 50;

/** Add/refresh one tombstone — de-duplicated by identity+removedAt (see tombKey below), so only an
 *  EXACT repeat (same removal instant) collapses; two distinct removal events for functions that look
 *  identical after a reload are kept as two tombstones. Capped to the most recent 50. A malformed
 *  entry (no type or date) is dropped rather than stored, matching identityOfLms's own null-safety:
 *  a tombstone with a null identity must never be allowed to "match" another null identity below. */
// Keyed by identity+removedAt, not identity alone: two GENUINELY DISTINCT removals (different
// moments) of functions that happen to look identical once reloaded (e.g. two home Haldis both
// losing their distinguishing venueOther — restoredExtras, loadClientSession, drops it for function
// 2+) must survive as two separate tombstones, or matchRemovedTombstones' tier-b count rule above
// sees "1 tombstone" where there are really 2 removed rows and wrongly leaves one of them restored
// (regression review, Critical finding C2 / Scenario C).
const tombKey = (t) => `${identityOfLms(t)}|${t.removedAt}`;

export function addRemovedFn(list, entry, removedAt = Date.now()) {
  const base = Array.isArray(list) ? list : [];
  if (!entry?.type || !entry?.date) return base;
  const stamped = { ...entry, removedAt };
  const key = tombKey(stamped);
  const next = base.filter((t) => tombKey(t) !== key);
  next.push(stamped);
  next.sort((a, b) => (a.removedAt || 0) - (b.removedAt || 0));
  return next.slice(-REMOVED_LMS_FNS_CAP);
}

/** Merge two removed-fn lists (e.g. two tabs' own copies racing an autosave) — de-duplicated by
 *  identity+removedAt (so two distinct removals of look-alike functions both survive, see tombKey
 *  above), the newer `removedAt` wins only an EXACT collision, capped to the most recent 50.
 *  Append-only by design (see saveClientLedger/the realtime reconciler, StudioApp.jsx): there's no
 *  un-tombstone UI yet, so a union can never lose a removal either side already knew about. */
export function unionRemovedFns(a, b) {
  const byKey = new Map();
  for (const t of [...(Array.isArray(a) ? a : []), ...(Array.isArray(b) ? b : [])]) {
    if (!t?.type || !t?.date) continue;
    const key = tombKey(t);
    const prev = byKey.get(key);
    if (!prev || (t.removedAt || 0) > (prev.removedAt || 0)) byKey.set(key, t);
  }
  return [...byKey.values()].sort((a, c) => (a.removedAt || 0) - (c.removedAt || 0)).slice(-REMOVED_LMS_FNS_CAP);
}

/** Splits an LMS function list into { kept, skipped } against a removed-fn tombstone list, with NO
 *  restored functions in play — the "client has no saved session yet" load path in loadLmsLead,
 *  which never calls mergeLmsFunctions at all (findLatestBuild returned null, so there's nothing to
 *  restore/merge against) and so would otherwise re-add a removed function by this second route.
 *  Uses the exact same tombstone matcher as mergeLmsFunctions' Pass 1T — factored into
 *  matchRemovedTombstones above specifically so the two can never disagree. */
export function partitionRemovedLms(lms, removedFns) {
  const lmsList = Array.isArray(lms) ? lms : [];
  const lmsRowsByBucket = new Map();
  lmsList.forEach((f) => {
    const k = keyOf(f?.type, f?.date);
    if (!lmsRowsByBucket.has(k)) lmsRowsByBucket.set(k, []);
    lmsRowsByBucket.get(k).push(f);
  });
  const absorbed = matchRemovedTombstones(lmsRowsByBucket, removedFns);
  return { kept: lmsList.filter((f) => !absorbed.has(f)), skipped: lmsList.filter((f) => absorbed.has(f)) };
}

/**
 * Keep a function's saved build when this save has none for it (incident Yastika, 2026-12-10 15:17): the deal came up with all three
 * functions in its list but only Function 1 in memory, empty. saveSession skips a function with no in-memory build, so that save had
 * just an empty Function 1 - Mehendi and Wedding dropped out of the newest session, every reload after restored that, and Apply
 * changes pushed both functions to IMS as "removed".
 *
 * For each function of the deal (i < totalFns):
 *  - no snapshot in this save (its build was never loaded - not one that was cleared, that is present but empty): the previous
 *    session's build for the same index is carried forward;
 *  - an AUTOSAVE whose snapshot holds no build while the previous session's same function does: the previous build is kept too, so
 *    a blank screen is never laid over a built function by a background save (a deliberate save still goes through).
 * Only when the previous build is the SAME function - its fnType / fnDate stamp matches what the deal has at that index now (a
 * deleted function shifts the indices; its build must not land on the function that moved up). A previous build with no stamp is
 * taken as matching.
 *
 * @param {object} o
 * @param {object} o.fnSnapshots   this save's snapshots by index (not mutated)
 * @param {number} o.totalFns
 * @param {object|null} o.prevSession  the deal's newest saved session (client.sessions[0]): its fnSnapshots by index
 * @param {(i:number)=>{fnType?:string, fnDate?:string}} o.metaOf  the deal's function at index i now
 * @param {boolean} o.auto
 * @returns {{ snapshots: object, carried: number[], keptEmpty: number[] }}
 */
export function carryForwardFnBuilds({ fnSnapshots, totalFns, prevSession, metaOf, auto }) {
  const snapshots = { ...(fnSnapshots || {}) };
  const carried = [], keptEmpty = [];
  const prevSnaps = prevSession && prevSession.fnSnapshots && typeof prevSession.fnSnapshots === "object" ? prevSession.fnSnapshots : null;
  if (!prevSnaps) return { snapshots, carried, keptEmpty };
  const low = (v) => String(v || "").trim().toLowerCase();
  const sameFn = (prev, i) => {
    const m = (typeof metaOf === "function" ? metaOf(i) : null) || {};
    if (prev.fnType && m.fnType && low(prev.fnType) !== low(m.fnType)) return false;
    if (prev.fnDate && m.fnDate && String(prev.fnDate).slice(0, 10) !== String(m.fnDate).slice(0, 10)) return false;
    return true;
  };
  const n = Number(totalFns) || 0;
  for (let i = 0; i < n; i++) {
    const prev = prevSnaps[i] ?? prevSnaps[String(i)];
    if (!prev || !fnSnapHasBuild(prev) || !sameFn(prev, i)) continue;
    const cur = snapshots[i] ?? snapshots[String(i)];
    if (cur == null) { snapshots[i] = prev; carried.push(i); }
    else if (auto && !fnSnapHasBuild(cur)) { snapshots[i] = prev; keptEmpty.push(i); }
  }
  return { snapshots, carried, keptEmpty };
}

/**
 * Functions a push to IMS would EMPTY: the booked order's copy (event_orders.functionsDetail) has items for the function, the plan
 * about to be pushed has none. Yastika 2026-12-10: Mehendi and Wedding were not in memory, Apply changes pushed them empty and IMS
 * logged every item as "Removed". StudioApp's pushEventOrderPlan asks before doing that.
 * @param {Array} existingFns  the booked order's functionsDetail
 * @param {Array} newFns       the plan to push ([{ fnIdx, fnType, zoneElements }])
 * @returns {Array<{ fnIdx: number, type: string, items: number }>}
 */
export function fnsEmptiedVsBooked(existingFns, newFns) {
  const countItems = (ze) => Object.values(ze && typeof ze === "object" ? ze : {})
    .reduce((t, els) => t + (Array.isArray(els) ? els.filter((e) => e && (Number(e.qty) || 0) > 0).length : 0), 0);
  const byIdx = new Map();
  (Array.isArray(newFns) ? newFns : []).forEach((f, i) => { if (f) byIdx.set(Number.isInteger(f.fnIdx) ? f.fnIdx : i, f); });
  const out = [];
  (Array.isArray(existingFns) ? existingFns : []).forEach((f, i) => {
    if (!f) return;
    const idx = Number.isInteger(f.fnIdx) ? f.fnIdx : i;
    const had = countItems(f.zoneElements);
    if (had <= 0) return;
    const next = byIdx.get(idx);
    if (next && countItems(next.zoneElements) > 0) return;
    out.push({ fnIdx: idx, type: String(f.type || f.fnType || next?.fnType || "").trim(), items: had });
  });
  return out;
}

/**
 * "Meeting #N" for a deal: one meeting per calendar day (local time) that has a saved session, plus one for today when
 * nothing has been saved today yet (review 2026-12-15). It used to be the number of saved sessions + 1, so every Load
 * (which starts a fresh history entry on purpose) and every refresh after a save moved it up by one on the same day.
 * A session without a savedAt counts as its own meeting, as it did before.
 */
export function meetingNumberFor(sessions, now = Date.now()) {
  const dayOf = (t) => { const d = new Date(t); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
  const days = new Set();
  let undated = 0;
  for (const s of Array.isArray(sessions) ? sessions : []) {
    const t = Number(s?.savedAt);
    if (t > 0) days.add(dayOf(t)); else if (s) undated += 1;
  }
  return days.size + undated + (days.has(dayOf(now)) ? 0 : 1);
}

/**
 * Same content (review 2026-12-15) - Deal Check's background save uses it to skip a write that would change nothing. Key order
 * is ignored (a copy that came back through the database has Postgres's jsonb key order, not the app's) and a key holding
 * undefined counts as missing (JSON drops it, so a saved copy never has it).
 */
export function sameContent(a, b) {
  const enc = (v) => {
    if (Array.isArray(v)) return "[" + v.map((x) => (x === undefined ? "null" : enc(x))).join(",") + "]";
    if (v && typeof v === "object") {
      const keys = Object.keys(v).filter((k) => v[k] !== undefined && typeof v[k] !== "function").sort();
      return "{" + keys.map((k) => JSON.stringify(k) + ":" + enc(v[k])).join(",") + "}";
    }
    return JSON.stringify(v) ?? "null";
  };
  return a === b || enc(a) === enc(b);
}
/** sameContent, ignoring one top-level key (a Deal Check draft's cachedAt). */
export function sameContentExcept(a, b, ignoreKey) {
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  return sameContent({ ...a, [ignoreKey]: undefined }, { ...b, [ignoreKey]: undefined });
}
