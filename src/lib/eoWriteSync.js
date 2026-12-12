// ═══ One event order, written in order, without its own echoes undoing the screen ═══
// Owner video 2026-11-29: a trip's "Goes to" chip kept jumping Engagement → Haldi → Wedding by itself. Every change of an event order
// writes the whole (heavy) row, and every write comes back on the realtime channel, which replaced the order on screen. Clicking
// three chips sent three writes; their echoes came back one by one, seconds later on a slow line, and each put an OLDER pick back
// on screen - and the writes themselves could land out of order. Two small pieces fix it:
//   - createLatestWriter: one write per order at a time; changes made meanwhile collapse into the newest one, written next.
//   - createEchoGuard: counts this tab's own writes per order; a realtime change is skipped while more of our own echoes are
//     still on their way (the last one is applied, so the screen settles on what the server holds). Marks expire, so a lost echo
//     never blocks someone else's change for long.

export function createLatestWriter() {
  const state = new Map(); // id -> { running: Promise, queued: { value, write, waiters } | null }
  const run = async (id, value, write) => {
    try { await write(value); } catch { /* the write reports its own failure */ }
    const s = state.get(id);
    const q = s?.queued;
    if (q) {
      s.queued = null;
      await run(id, q.value, q.write);
      q.waiters.forEach((w) => w());
    } else {
      state.delete(id);
    }
  };
  /** Write `value` for `id` with `write(value)`; resolves once it (or a newer value that replaced it) is written. */
  return function writeLatest(id, value, write) {
    const s = state.get(id);
    if (s) {
      return new Promise((resolve) => {
        const waiters = s.queued ? s.queued.waiters : [];
        waiters.push(resolve);
        s.queued = { value, write, waiters };
      });
    }
    const entry = { running: null, queued: null };
    state.set(id, entry);
    entry.running = run(id, value, write);
    return entry.running;
  };
}

// Each write carries a nonce (stamped into the row as data._w) and only a change carrying one of THIS tab's own nonces can
// ever be skipped. Owner report 2026-12-02: trucks loaded on 29 Nov-1 Dec kept vanishing. The guard used to count echoes
// blindly, so another person's change that arrived while one of our writes was in flight was taken for our echo and dropped;
// this tab then wrote its stale copy over theirs (Kamal, Rohan, Simran: several departments loading one event's trucks).
// Someone else's change (another nonce, or none - Studio, an older tab) is now always applied.
export function createEchoGuard({ windowMs = 15000, now = () => Date.now() } = {}) {
  const pending = new Map(); // id -> [{ at, nonce }] of our writes whose echo hasn't come back
  const live = (id) => {
    const t = now();
    const list = (pending.get(id) || []).filter((e) => t - e.at < windowMs);
    if (list.length) pending.set(id, list); else pending.delete(id);
    return list;
  };
  return {
    /** this tab is about to write order `id`, stamped with `nonce` */
    wrote(id, nonce) { const list = live(id); list.push({ at: now(), nonce }); pending.set(id, list); },
    /** the write failed - no echo will come for it */
    failed(id, nonce) {
      const list = live(id).filter((e) => e.nonce !== nonce);
      if (list.length) pending.set(id, list); else pending.delete(id);
    },
    /** a realtime change for `id` carrying `nonce` arrived: true = skip it (one of our own older echoes, more still to come) */
    shouldSkip(id, nonce) {
      const list = live(id);
      const i = nonce == null ? -1 : list.findIndex((e) => e.nonce === nonce);
      if (i < 0) return false; // not ours: someone else's change is never skipped
      list.splice(0, i + 1);   // this echo and any older one of ours that got lost
      if (list.length) { pending.set(id, list); return true; }
      pending.delete(id);
      return false;
    },
  };
}

// ═══ Trucks: a three-way merge, so one person's save never wipes another's trucks ═══
// base = the trucks as this tab last knew them from the server, mine = what this tab is about to write, theirs = what the
// server holds right now. Per truck id: a truck only I changed takes mine; one only they changed (or added) takes theirs;
// one I removed and they left alone goes; one they removed and I left alone goes. When a removal meets a change on the
// other side, the truck is KEPT - losing a loaded truck is worse than one extra card someone can remove.
const truckKey = (t) => (t && t.id != null ? "id:" + t.id : "j:" + JSON.stringify(t));
export function mergeTrucks(base, mine, theirs) {
  const arr = (v) => (Array.isArray(v) ? v : []);
  const sig = (t) => JSON.stringify(t);
  const baseM = new Map(arr(base).map((t) => [truckKey(t), t]));
  const mineM = new Map(arr(mine).map((t) => [truckKey(t), t]));
  const theirsM = new Map(arr(theirs).map((t) => [truckKey(t), t]));
  const out = [];
  arr(theirs).forEach((t) => {
    const k = truckKey(t);
    const b = baseM.get(k), m = mineM.get(k);
    // untouched by me → theirs; only I changed it → mine; both changed it → merged trip by trip, field by field (mergeTruck)
    if (m) out.push(b && sig(m) === sig(b) ? t : b && sig(t) !== sig(b) ? mergeTruck(b, m, t) : m);
    else if (!b) out.push(t);                       // added by them
    else if (sig(t) !== sig(b)) out.push(t);        // I removed it, they changed it meanwhile → keep
    // else: I removed it and they left it alone → gone
  });
  arr(mine).forEach((m) => {
    const k = truckKey(m);
    if (theirsM.has(k)) return;
    const b = baseM.get(k);
    if (!b) out.push(m);                     // added by me
    else if (sig(m) !== sig(b)) out.push(m); // they removed it, I changed it meanwhile → keep
    // else: they removed it and I left it alone → gone
  });
  return out;
}

// ── Both sides changed the same truck ── (review 2026-12-12, shared trucks: Sweta's head dispatches the run while Paarth's head
// loads 20 chairs on Paarth's copy - the dispatch must not put Paarth's load back to what Sweta's tab last saw) Field by field
// against the base: a field only one side changed takes that side; both changed it - a trip's per-department maps (loads, extra,
// custom, tools) merge per department the same way, anything else takes mine. Trips match by id, added / removed the way
// mergeTrucks does trucks.
const sigOf = (v) => JSON.stringify(v === undefined ? null : v);
const isPlain = (v) => v && typeof v === "object" && !Array.isArray(v);
function mergeFields(b, m, t, deep = new Set()) {
  const out = {};
  const keys = new Set([...Object.keys(b || {}), ...Object.keys(m || {}), ...Object.keys(t || {})]);
  keys.forEach((k) => {
    const bv = b?.[k], mv = m?.[k], tv = t?.[k];
    let v;
    if (sigOf(mv) === sigOf(bv)) v = tv;
    else if (sigOf(tv) === sigOf(bv)) v = mv;
    else if (deep.has(k) && isPlain(mv) && isPlain(tv)) v = mergeFields(isPlain(bv) ? bv : {}, mv, tv);
    else v = mv;
    if (v !== undefined) out[k] = v;
  });
  return out;
}
const TRIP_MAPS = new Set(["loads", "extra", "custom", "tools"]);
function mergeTrips(base, mine, theirs) {
  const arr = (v) => (Array.isArray(v) ? v : []);
  const id = (tr) => (tr && tr.id != null ? tr.id : JSON.stringify(tr));
  const baseM = new Map(arr(base).map((x) => [id(x), x]));
  const mineM = new Map(arr(mine).map((x) => [id(x), x]));
  const theirsIds = new Set(arr(theirs).map(id));
  const out = [];
  arr(theirs).forEach((t) => {
    const b = baseM.get(id(t)), m = mineM.get(id(t));
    if (m) out.push(!b ? m : sigOf(m) === sigOf(b) ? t : sigOf(t) === sigOf(b) ? m : mergeFields(b, m, t, TRIP_MAPS));
    else if (!b || sigOf(t) !== sigOf(b)) out.push(t);
  });
  arr(mine).forEach((m) => {
    if (theirsIds.has(id(m))) return;
    const b = baseM.get(id(m));
    if (!b || sigOf(m) !== sigOf(b)) out.push(m);
  });
  return out;
}
function mergeTruck(b, m, t) {
  // a legacy truck (no trips array) on any side: the whole truck, mine (as before)
  if (![b, m, t].every((x) => Array.isArray(x?.trips))) return m;
  const { trips: _b, ...bRest } = b, { trips: _m, ...mRest } = m, { trips: _t, ...tRest } = t;
  return { ...mergeFields(bRest, mRest, tRest), trips: mergeTrips(b.trips, m.trips, t.trips) };
}
