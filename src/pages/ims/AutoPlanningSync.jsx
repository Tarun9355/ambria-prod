import { useState, useEffect, useRef } from "react";
import { onPlanningInputChange } from "../../lib/planningInputBus";
import { affectedOrderIds } from "../../lib/ims/affectedOrders";
import { supabase } from "../../lib/supabase";
import { latestPlanningInputStamp, planningNeedsSync } from "../../lib/studio/planningSync.js";
import { takeSettingsLock } from "../../lib/ims/settingsLock.js";

// ── THE WHOLE "SYNC PLANNING" SWEEP, BY ITSELF (owner ask 2026-11-11) ──
// Every few minutes one open IMS screen - the first to take the lock - runs the same sweep "Sync planning · N events" runs,
// so stale deals catch up without anyone pressing it. The button stays for doing it at once (it still runs 3 hidden Studios
// side by side, uncapped - a person pressing it is watching and waiting, and it's rare). The lock is a settings row ({ by,
// at }): a screen runs only when nobody took it in the last LOCK_MS, and checks after writing that the lock is still its
// own - forty open screens make one sweep, not forty. A visible tab only (a background tab's frames are slowed to a crawl).
// Can't write the lock (no access): it simply never auto-runs.
//
// ONE hidden Studio at a time, capped to SWEEP_PASS_CAP deals, repeated with a FRESH iframe for however many passes it
// takes to clear the backlog (OOM stopgap, 2026-12-14): a large stale count used to mean 3 simultaneous hidden Studio
// instances each accumulating an unbounded number of deals' worth of Deal Check state before any of them were torn down -
// alongside the per-save cascade fixed in 9f8699a4, this was the other open path to the same Out-of-Memory crash, and it
// fires on its own 5-minute timer regardless of what anyone is doing (reported again 2026-12-14, "came out of nowhere" on
// the Inventory tab - this component runs in the background no matter which IMS tab is open, see IMS.jsx's render). Each
// pass gets its own iframe (a new `tag`, so a stray late "done" from a torn-down pass can't be mistaken for the new one's),
// so whatever one Studio instance piles up in memory is released between passes rather than across the whole backlog.
const SWEEP_LOCK_KEY = "planningSweepLock";
const LOCK_MS = 20 * 60 * 1000;
const SWEEP_CHECK_MS = 5 * 60 * 1000;
const SWEEP_PASS_CAP = 10;
const SWEEP_CAP_MS = 15 * 60 * 1000;
const myTab = `tab-${Math.random().toString(36).slice(2)}-${Date.now()}`;
// The button's own memory (PlanningSyncButton): when a sweep last finished, and the deals it found it cannot sync (no saved build,
// not booked) - read and written the same way, so neither counts those deals again until they change.
const SWEPT_KEY = "ambria-planning-swept-at-v2";
const SKIPPED_KEY = "ambria-planning-skipped-v1";
const readSwept = () => { try { return Number(localStorage.getItem(SWEPT_KEY)) || 0; } catch { return 0; } };
const readSkipped = () => { try { return JSON.parse(localStorage.getItem(SKIPPED_KEY) || "{}") || {}; } catch { return {}; } };
const takeSweepLock = () => takeSettingsLock(SWEEP_LOCK_KEY, LOCK_MS, myTab);

// ── PLANNING FOLLOWS EVERY CHANGE BY ITSELF (owner ask 2026-11-11) ──
// An inventory item, flower recipe, mandi flower or fixed venue saved in this tab (lib/planningInputBus) re-syncs, in the
// background, every booked deal that uses it - the same hidden Deal Check run as "Sync this event" (#/studio?sweep=1&order=…
// &force=1), one deal at a time, no button to press. A sold deal's agreed price is not touched by a sync (it only refreshes
// what Planning shows; the deal value stays until someone Applies a build change in Studio).
// Only this tab (where the edit was made) runs it - other open IMS screens get the rows by realtime and run nothing.
// A change touching more than MAX_AUTO deals (a bulk edit) is left to the "Sync planning" button, which already lists them.
const MAX_AUTO = 25;
const PER_DEAL_TIMEOUT = 120000;
const DEBOUNCE = 2500;
// ── NOT WHILE SOMEONE IS TYPING (owner report 2026-12-27) ──
// The hidden Studio runs on this page's own thread: started in the middle of a run of recipe edits, every key and click
// waited behind a whole deal's Deal Check ("receipe mai delay chlra hai"). A deal (or a background sweep) now starts only
// once nobody has typed or clicked on this page for QUIET_MS; one already running finishes.
const QUIET_MS = 6000;
let lastInputAt = 0;
if (typeof window !== "undefined") {
  ["keydown", "pointerdown", "input"].forEach((ev) => window.addEventListener(ev, () => { lastInputAt = Date.now(); }, { capture: true, passive: true }));
}
const busyFor = () => Math.max(0, lastInputAt + QUIET_MS - Date.now());

export default function AutoPlanningSync({ eventOrders, flowerPatterns }) {
  const [queue, setQueue] = useState([]);
  const [current, setCurrent] = useState(null); // { id, tag }
  const [note, setNote] = useState("");
  // { tag, skippedIds, count } while a background sweep (one pass, or a chain of them) is running —
  // declared up here, not down by its own effects, so the per-save effects below (which run earlier in
  // source order but not necessarily earlier at runtime) can read sweepRef too (OOM stopgap: the two
  // paths never run their own hidden Studio at the same time — see the two effects right below).
  const [sweep, setSweep] = useState(null);
  const pendingRef = useRef([]);
  const timerRef = useRef(null);
  const ordersRef = useRef(eventOrders); ordersRef.current = eventOrders;
  const patternsRef = useRef(flowerPatterns); patternsRef.current = flowerPatterns;
  const currentRef = useRef(null); currentRef.current = current;
  const queueRef = useRef(queue); queueRef.current = queue;
  const sweepRef = useRef(null); sweepRef.current = sweep;

  // Changes arriving together (one save writes several rows) settle into one look-up.
  useEffect(() => onPlanningInputChange((change) => {
    pendingRef.current.push(change);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(async () => {
      const changes = pendingRef.current; pendingRef.current = [];
      let fixedVenues = [];
      const fvIds = changes.filter((c) => c.table === "fixed_venues").flatMap((c) => c.ids);
      if (fvIds.length) { try { const { data } = await supabase.from("fixed_venues").select("id,name").in("id", fvIds); fixedVenues = data || []; } catch { /* venue names unknown: those deals wait for the button */ } }
      const ids = affectedOrderIds({ changes, eventOrders: ordersRef.current, flowerPatterns: patternsRef.current, fixedVenues });
      if (!ids.length) return;
      if (ids.length > MAX_AUTO) { setNote(`${ids.length} events use this - press "Sync planning" to update them`); setTimeout(() => setNote(""), 12000); return; }
      setQueue((q) => [...q, ...ids.filter((id) => !q.includes(id) && currentRef.current?.id !== id)]);
    }, DEBOUNCE);
  }), []);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  // One deal at a time — and not while the background sweep has its own hidden Studio open (OOM
  // stopgap: never more than one hidden Studio instance at once). Re-checked when the sweep ends too
  // (its own `sweep` state is in this effect's deps for exactly that), so a save made mid-sweep still
  // gets its own quick sync right after, instead of waiting for the next 5-minute sweep check.
  const [quietTick, setQuietTick] = useState(0);
  useEffect(() => {
    if (current || !queue.length || sweepRef.current) return undefined;
    const wait = busyFor();
    if (wait > 0) { const t = setTimeout(() => setQuietTick((x) => x + 1), wait + 100); return () => clearTimeout(t); }
    const [id, ...rest] = queue;
    setQueue(rest);
    setCurrent({ id, tag: `auto-${id}-${Date.now()}` });
    return undefined;
  }, [current, queue, sweep, quietTick]); // eslint-disable-line react-hooks/exhaustive-deps

  // The hidden Studio says "done" (or goes quiet past the timeout): next deal.
  useEffect(() => {
    if (!current) return undefined;
    const onMsg = (e) => {
      const d = e.data;
      if (e.origin !== window.location.origin || !d || d.type !== "ambria-planning-sweep" || d.tag !== current.tag) return;
      if (d.phase === "done") setCurrent(null);
    };
    window.addEventListener("message", onMsg);
    const t = setTimeout(() => setCurrent(null), PER_DEAL_TIMEOUT);
    return () => { window.removeEventListener("message", onMsg); clearTimeout(t); };
  }, [current]);

  // ── The whole sweep, every few minutes, by one screen — one hidden Studio at a time, capped passes ──
  // Decides whether a NEW series should start (nothing else already running, including the per-save
  // path above). `startedAt` is stamped once, when the SERIES starts, and carried unchanged through
  // every pass — it's what keeps the series as a whole inside SWEEP_CAP_MS/LOCK_MS (second-round
  // regression review, Confirmed finding #1: without a series-wide clock, a chain of passes that each
  // legitimately find `more: true` — a backlog that outlasts one pass, or a deal that's stale for a
  // reason a sweep run can never actually fix, e.g. its OWN build changed rather than any shared input,
  // so it comes right back to the head of the queue every pass — had no limit at all, could run for
  // hours, and could outlive the lock, letting a second tab start its OWN series over the same deals).
  useEffect(() => {
    let alive = true;
    const check = async () => {
      if (!alive || sweepRef.current || currentRef.current || queueRef.current.length || document.visibilityState !== "visible" || busyFor() > 0) return;
      try {
        const latest = await latestPlanningInputStamp();
        const sweptAt = readSwept(), skipped = readSkipped();
        const stale = (ordersRef.current || []).filter((eo) => planningNeedsSync(eo, latest, sweptAt) && skipped[eo.id] !== (eo.deptSyncedAt || 0)).length;
        if (!stale || !alive || sweepRef.current) return;
        if (!(await takeSweepLock())) return;
        // Re-check right before committing to a sweep — latestPlanningInputStamp and takeSweepLock both
        // await (the lock alone sleeps 1.5s to let a same-moment write from another tab land first), long
        // enough for a per-save sync to have started in the meantime (second-round regression review,
        // Confirmed finding #2: without this, both hidden Studios could end up mounted at once).
        if (alive && !currentRef.current && !queueRef.current.length) setSweep({ tag: `autosweep-${Date.now()}`, skippedIds: [], count: stale, startedAt: Date.now() });
      } catch { /* the button still works */ }
    };
    const first = setTimeout(check, 20000); // let the page settle first
    const t = setInterval(check, SWEEP_CHECK_MS);
    return () => { alive = false; clearTimeout(first); clearInterval(t); };
  }, []);
  // One pass's hidden Studio reports "done" (or goes quiet past its own watchdog below): if it says
  // there's more left (it only took SWEEP_PASS_CAP deals) AND the series still has time left AND the
  // per-save path hasn't queued up meanwhile, start the NEXT pass with a fresh tag — a fresh iframe, so
  // whatever the finished pass's Studio instance accumulated is released rather than carried into the
  // next one. Giving way to a per-save sync between passes (rather than only at a pass's own start,
  // which already does this) keeps a long series from holding off someone's own just-saved edit for its
  // entire length. Ending a series early this way does NOT write SWEPT_KEY — only a pass that reports
  // nothing left over (`!d.more`) does, so check() simply tries again later for whatever remains.
  useEffect(() => {
    if (!sweep) return undefined;
    const onMsg = (e) => {
      const d = e.data;
      if (e.origin !== window.location.origin || !d || d.type !== "ambria-planning-sweep" || d.tag !== sweep.tag || d.phase !== "done") return;
      const skippedIds = [...(sweep.skippedIds || []), ...(Array.isArray(d.skipped) ? d.skipped : [])];
      // An error'd pass (StudioApp's own catch-all) carries no `more` either way — treat it the same as
      // "give way", not as "finished": a network blip on one pass of a many-pass series must not hide
      // the rest from check() behind a SWEPT_KEY write it never earned (second-round regression review,
      // Plausible finding #3).
      if (d.error) { setSweep(null); return; }
      const timeLeft = sweep.startedAt + SWEEP_CAP_MS - Date.now();
      if (d.more && timeLeft > 0 && !currentRef.current && !queueRef.current.length) {
        setSweep({ tag: `autosweep-${Date.now()}`, skippedIds, count: sweep.count, startedAt: sweep.startedAt });
        return;
      }
      if (d.more) { setSweep(null); return; } // out of time, or giving way to a per-save sync — try again later, nothing is "swept"
      try {
        localStorage.setItem(SWEPT_KEY, String(Date.now()));
        const next = {};
        skippedIds.forEach((id) => { const eo = (ordersRef.current || []).find((x) => x.id === id); if (eo) next[id] = eo.deptSyncedAt || 0; });
        localStorage.setItem(SKIPPED_KEY, JSON.stringify(next));
      } catch { /* private mode */ }
      setSweep(null);
    };
    window.addEventListener("message", onMsg);
    // Per-pass watchdog, but bounded by what's left of the SERIES' own budget (not a fresh SWEEP_CAP_MS
    // every pass) — a pass that never reports back ends the whole series here (no `more` to go on, same
    // as before), and a series already past its own budget ends on its very next pass almost at once
    // rather than getting a brand new 15 minutes (second-round regression review, Confirmed finding #1).
    const cap = setTimeout(() => setSweep(null), Math.max(0, sweep.startedAt + SWEEP_CAP_MS - Date.now()));
    return () => { window.removeEventListener("message", onMsg); clearTimeout(cap); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sweep?.tag]);

  if (!current && !note && !sweep && !queue.length) return null;
  const left = queue.length + (current ? 1 : 0);
  return (
    <>
      {sweep && (
        <iframe key={sweep.tag} title="planning-auto-sweep" aria-hidden="true" tabIndex={-1}
          src={`${window.location.origin}${window.location.pathname}#/studio?sweep=1&max=${SWEEP_PASS_CAP}&tag=${encodeURIComponent(sweep.tag)}`}
          className="fixed top-0 -left-[20000px] w-[1400px] h-[900px] opacity-0 pointer-events-none" />
      )}
      {current && (
        <iframe key={current.tag} title="planning-auto-sync" aria-hidden="true" tabIndex={-1}
          src={`${window.location.origin}${window.location.pathname}#/studio?sweep=1&order=${encodeURIComponent(current.id)}&force=1&tag=${encodeURIComponent(current.tag)}`}
          className="fixed top-0 -left-[20000px] w-[1400px] h-[900px] opacity-0 pointer-events-none" />
      )}
      <div role="status" aria-live="polite" className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg border border-blue-200 bg-white/95 px-3 py-2 text-xs font-semibold text-blue-700 shadow-md">
        {(current || sweep) && <span aria-hidden="true" className="w-3 h-3 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />}
        {current ? `Updating planning · ${left} event${left === 1 ? "" : "s"}` : queue.length ? `Planning updates once you pause · ${left} event${left === 1 ? "" : "s"}` : sweep ?`Updating planning · ${sweep.count} event${sweep.count === 1 ? "" : "s"} in the background` : note}
      </div>
    </>
  );
}
