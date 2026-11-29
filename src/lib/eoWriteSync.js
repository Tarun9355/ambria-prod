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

export function createEchoGuard({ windowMs = 15000, now = () => Date.now() } = {}) {
  const pending = new Map(); // id -> [timestamps of our writes whose echo hasn't come back]
  const live = (id) => {
    const t = now();
    const list = (pending.get(id) || []).filter((at) => t - at < windowMs);
    if (list.length) pending.set(id, list); else pending.delete(id);
    return list;
  };
  return {
    /** this tab is about to write order `id` */
    wrote(id) { const list = live(id); list.push(now()); pending.set(id, list); },
    /** the write failed - no echo will come for it */
    failed(id) { const list = live(id); list.pop(); if (list.length) pending.set(id, list); else pending.delete(id); },
    /** a realtime change for `id` arrived: true = skip it (more of our own echoes still to come) */
    shouldSkip(id) {
      const list = live(id);
      if (!list.length) return false;
      list.shift();
      if (list.length) { pending.set(id, list); return true; }
      pending.delete(id);
      return false;
    },
  };
}
