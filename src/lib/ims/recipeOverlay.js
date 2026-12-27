// ── RECIPE EDITS SHOW AT ONCE AND NEVER OVERWRITE EACH OTHER (owner report 2026-12-27) ──
// "receipe mai delay chlra hai ... qty wapas se purani set hri hai kuch bhi save nahi hora": the Recipes panel wrote each
// edit as the WHOLE recipe built from what the screen showed, and the screen only changed once the realtime echo + refetch
// came back. A second edit made before that echo (a qty, then "+ flower") was built from the old copy and wrote it back
// over the first - the qty went back to the old number, an added row vanished, a removed row came back.
// Now every edit is kept locally (the overlay) the moment it is made, the next edit builds on it, and the writes for one
// recipe go out one at a time, only the latest waiting (latestWriter). The overlay entry is dropped once the database
// shows the same recipe, or a while after the last write finished (a failed write, or someone else's edit since: the
// database is the truth again).

export const OVERLAY_SETTLE_MS = 15000;

// Key order does not matter (jsonb re-orders object keys), array order does.
export function stableKey(v) {
  if (Array.isArray(v)) return `[${v.map(stableKey).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${stableKey(v[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

// base patterns with the local edits on top; a recipe created here and not yet in the database is added at the end.
export function applyRecipeOverlay(base, overlay) {
  const list = Array.isArray(base) ? base : [];
  const ov = overlay || {};
  const ids = new Set(list.map((p) => p?.id));
  const out = list.map((p) => (ov[p?.id] ? ov[p.id].pat : p));
  Object.values(ov).forEach((e) => { if (e?.insert && e.pat && !ids.has(e.pat.id)) out.push(e.pat); });
  return out;
}

// Which overlay entries can go: only ones with no write still going (idleAt set), and then when the database already
// shows the same recipe (`toRow` gives the stored shape) or OVERLAY_SETTLE_MS have passed. Returns the overlay to keep and
// in how many ms to look again (null: nothing waiting on time).
export function settleRecipeOverlay(base, overlay, now, toRow = (p) => p) {
  const byId = new Map((Array.isArray(base) ? base : []).map((p) => [p?.id, p]));
  const keep = {};
  let nextMs = null;
  Object.entries(overlay || {}).forEach(([id, e]) => {
    if (!e || e.idleAt == null) { keep[id] = e; return; }
    const db = byId.get(id);
    if (db && stableKey(toRow(db)) === stableKey(toRow(e.pat))) return;
    const left = e.idleAt + OVERLAY_SETTLE_MS - now;
    if (left <= 0) return;
    keep[id] = e;
    nextMs = nextMs == null ? left : Math.min(nextMs, left);
  });
  return { overlay: keep, nextMs };
}

// One write at a time per key; while one is going only the LATEST waiting payload is kept (each payload is the whole
// recipe, so an older one waiting is simply out of date). onIdle(key) once a key has nothing left going.
export function latestWriter(send, onIdle) {
  const going = new Set();
  const waiting = new Map();
  const run = (key, payload) => {
    going.add(key);
    Promise.resolve()
      .then(() => send(key, payload))
      .catch(() => {})
      .then(() => {
        going.delete(key);
        if (waiting.has(key)) { const p = waiting.get(key); waiting.delete(key); run(key, p); }
        else if (onIdle) onIdle(key);
      });
  };
  return {
    push(key, payload) { if (going.has(key)) waiting.set(key, payload); else run(key, payload); },
    busy: (key) => going.has(key) || waiting.has(key),
  };
}
