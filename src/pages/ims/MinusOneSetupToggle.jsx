import { useState, useEffect } from "react";
import { supabase } from "../../lib/supabase";

// ── −1 DAY EARLY SETUP, SET FROM PLANNING (owner ask 2026-12-13) ──
// The same switch as Studio Deal Check → Manpower's "−1 day early setup" (client_ledger data.dcMpIncludeMinusOne), so ops can
// turn it on / off from IMS Planning → Manpower without opening the deal in Studio. The crew plan here is Deal Check's snapshot
// (event_orders.manpowerDetail / mpPhases), so after saving the switch the deal is re-run in a hidden Studio - the same one-event
// sync as "Sync this event" (#/studio?sweep=1&order=…&force=1) - and the plan below refreshes through the live subscription.
// Only that one key is merged into the client row (merge_client_ledger_rows, migration 034); lastSavedAt is stamped so a Studio
// tab with the deal open takes the new value instead of writing its old one back.
const TIMEOUT_MS = 120000;

export default function MinusOneSetupToggle({ eo }) {
  const on = !!eo?.mpPhases?.minusOne; // what the plan below is built with
  const [busy, setBusy] = useState(null); // { next, tag } while the hidden Studio re-runs the deal
  const [note, setNote] = useState("");

  useEffect(() => {
    if (!busy) return undefined;
    const onMsg = (e) => {
      const d = e.data;
      if (e.origin !== window.location.origin || !d || d.type !== "ambria-planning-sweep" || d.tag !== busy.tag || d.phase !== "done") return;
      setBusy(null);
      setNote(d.error || !(Number(d.total) > 0) ? "Saved, but the plan could not be updated - use Sync this event" : "");
    };
    window.addEventListener("message", onMsg);
    const t = setTimeout(() => { setBusy(null); setNote("Saved - the plan is taking long to update, use Sync this event if it does not change"); }, TIMEOUT_MS);
    return () => { window.removeEventListener("message", onMsg); clearTimeout(t); };
  }, [busy]);

  const toggle = async () => {
    if (busy) return;
    const next = !on;
    setNote("");
    if (!eo?.clientId) { setNote("This event has no Studio deal linked"); return; }
    try {
      const { data: row, error } = await supabase.from("client_ledger")
        .select("id,name,phone,email,status,budget,created_by").eq("id", eo.clientId).maybeSingle();
      if (error) throw error;
      if (!row) { setNote("The Studio deal for this event was not found"); return; }
      const { error: e2 } = await supabase.rpc("merge_client_ledger_rows", { p_rows: [{
        ...row, data: { dcMpIncludeMinusOne: next, lastSavedAt: Date.now() },
      }] });
      if (e2) throw e2;
      setBusy({ next, tag: `minus1-${eo.id}-${Date.now()}` });
    } catch (err) {
      setNote(`Could not save: ${err?.message || err}`);
    }
  };

  const shown = busy ? busy.next : on;
  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button type="button" onClick={toggle} disabled={!!busy} aria-pressed={shown}
        title="Book the crew one day before the first function too (the same switch as Studio Deal Check → Manpower)"
        className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 min-h-[32px] text-[12.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 "
          + (shown ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50")
          + (busy ? " opacity-70 cursor-wait" : " cursor-pointer")}>
        <span aria-hidden="true" className={"inline-flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border text-[10px] leading-none "
          + (shown ? "border-amber-500 bg-amber-500 text-white" : "border-gray-300 bg-white")}>{shown ? "✓" : ""}</span>
        ⏮️ −1 day early setup
      </button>
      {busy && (
        <span role="status" className="inline-flex items-center gap-1.5 text-[11.5px] text-blue-700">
          <span aria-hidden="true" className="w-3 h-3 rounded-full border-2 border-blue-200 border-t-blue-600 animate-spin" />
          Updating the crew plan…
        </span>
      )}
      {!busy && note && <span role="status" className="text-[11.5px] text-red-600">{note}</span>}
      {busy && (
        <iframe key={busy.tag} title="minus-one-setup-sync" aria-hidden="true" tabIndex={-1}
          src={`${window.location.origin}${window.location.pathname}#/studio?sweep=1&order=${encodeURIComponent(eo.id)}&force=1&tag=${encodeURIComponent(busy.tag)}`}
          className="fixed top-0 -left-[20000px] w-[1400px] h-[900px] opacity-0 pointer-events-none" />
      )}
    </div>
  );
}
