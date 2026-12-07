import { useState } from "react";
import { phone10 } from "../../lib/ims/helpers";
import { trucksToSite, truckLines, newTransferTruck, addTransferTruck, removeTransferTruck, dispatchTransferTruck, printTransferChallan } from "../../lib/ims/transferTrucks";

const CARD = "bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden";
const stamp = (ms) => { try { return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };

// The Site page's 🔁 Dismantle → a transfer site's tab: the trucks carrying this event's stock to that site (owner ask 2026-12-07:
// "same add truck banao ... load krke bhej sake and challan print krke dispatch kr sake"). Add a truck (our fleet, or typed), load
// each department's items on it in the lists below, print the challan, dispatch - the receiving site's Receiving then shows it.
//   sel: the sending event order;  toEventId / toLabel: the site;  writeSel(fn): applies fn to sel (the caller gates who may)
//   fleet: our own trucks [{ id, vehicle, driver, phone }];  confirm(opts) → Promise<boolean>
export default function SiteTransferTrucks({ sel, toEventId, toLabel, eventOrders = [], fleet = [], canEdit, writeSel, confirm, authUser }) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState({ vehicle: "", driver: "", phone: "" });
  const trucks = trucksToSite(sel, toEventId);
  const toEo = (eventOrders || []).find((e) => e.id === toEventId) || null;
  const by = authUser?.name || "—";
  const add = () => {
    if (!draft.vehicle.trim()) return;
    writeSel((e) => addTransferTruck(e, newTransferTruck({ toEventId, toEventName: toEo?.clientName || toLabel, ...draft, by })));
    setDraft({ vehicle: "", driver: "", phone: "" }); setAdding(false);
  };
  const dispatch = async (t, lines) => {
    const pcs = lines.reduce((s, l) => s + l.qty, 0);
    const ok = await confirm({ title: `Dispatch ${t.vehicle || "this truck"} to ${toLabel}?`, body: `${lines.length} item${lines.length === 1 ? "" : "s"} (${pcs} pc). The truck is marked dispatched and ${toLabel}'s site supervisor sees it under Receiving, with its challan.`, confirmLabel: "🚚 Yes, dispatch", danger: false });
    if (ok) writeSel((e) => dispatchTransferTruck(e, t.id, by));
  };
  return (
    <div className={CARD}>
      <div className="px-4 py-3 flex items-center gap-3 border-b border-gray-100">
        <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-sky-50 ring-1 ring-sky-100 flex items-center justify-center text-base leading-none">🚚</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-gray-900 truncate">Trucks to {toLabel}</div>
          <div className="text-[11px] text-gray-500">Add a truck, load each department&apos;s items on it below, print the challan, then dispatch.</div>
        </div>
        {canEdit && !adding && (
          <button type="button" onClick={() => setAdding(true)} className="shrink-0 h-9 px-3 rounded-lg text-[13px] font-semibold bg-blue-600 hover:bg-blue-700 text-white">+ Add truck</button>
        )}
      </div>
      {adding && (
        <div className="px-4 py-3 bg-sky-50/60 space-y-2 border-b border-gray-100">
          {fleet.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {fleet.map((f) => { const on = draft.vehicle === f.vehicle && draft.driver === f.driver; return (
                <button key={f.id} type="button" onClick={() => setDraft({ vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "" })} aria-pressed={on}
                  className={"h-8 text-[12px] font-semibold px-2.5 rounded-lg ring-1 " + (on ? "bg-blue-600 ring-blue-600 text-white" : "bg-white ring-gray-200 text-gray-700 hover:bg-blue-50")}>🚛 <span data-no-hi>{f.vehicle || f.driver}{f.vehicle && f.driver ? ` · ${f.driver}` : ""}</span></button>
              ); })}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input value={draft.vehicle} onChange={(e) => setDraft((d) => ({ ...d, vehicle: e.target.value }))} placeholder="Vehicle no." aria-label="Vehicle no." className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            <input value={draft.driver} onChange={(e) => setDraft((d) => ({ ...d, driver: e.target.value }))} placeholder="Driver" aria-label="Driver" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
            <input value={draft.phone} onChange={(e) => setDraft((d) => ({ ...d, phone: phone10(e.target.value) }))} inputMode="numeric" maxLength={10} placeholder="Phone (10 digits)" aria-label="Phone" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAdding(false)} className="h-8 px-3 rounded-lg text-[12px] font-semibold text-gray-600 hover:bg-gray-100">Cancel</button>
            <button type="button" onClick={add} disabled={!draft.vehicle.trim()} className="h-8 px-3 rounded-lg text-[12px] font-semibold bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-40 disabled:cursor-not-allowed">Add truck</button>
          </div>
        </div>
      )}
      {trucks.length === 0 && !adding && (
        <div className="px-4 py-4 text-center text-xs text-gray-500">No truck yet for this site.{canEdit ? " Add one, then load items on it below." : ""}</div>
      )}
      {trucks.map((t, i) => {
        const lines = truckLines(sel, t.id);
        const pcs = lines.reduce((s, l) => s + l.qty, 0);
        const byDept = lines.reduce((m, l) => { m[l.dept] = (m[l.dept] || 0) + 1; return m; }, {});
        const sent = t.status === "dispatched";
        return (
          <div key={t.id} className={"px-4 py-3 space-y-2 " + (i ? "border-t border-gray-100" : "")}>
            <div className="flex items-center gap-2 flex-wrap">
              <div className="min-w-0 flex-1">
                <div className="text-[13.5px] font-semibold text-gray-900 truncate">🚚 <span data-no-hi>{[t.vehicle, t.driver, t.phone].filter(Boolean).join(" · ") || "Truck"}</span></div>
                <div className="mt-0.5 flex items-center gap-1.5 text-[11px] flex-wrap">
                  <span className={"font-bold px-1.5 py-0.5 rounded-full " + (sent ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700")}>{sent ? `Dispatched${t.serial ? " · #" + t.serial : ""}` : "Loading"}</span>
                  <span className="text-gray-500 tabular-nums">{lines.length} item{lines.length === 1 ? "" : "s"} · {pcs} pc</span>
                  {Object.keys(byDept).length > 0 && <span className="text-gray-400">({Object.entries(byDept).map(([d, n]) => `${d} ${n}`).join(", ")})</span>}
                  {sent && <span className="text-gray-400">· {t.dispatchedBy || "—"}{t.dispatchedAt ? ` · ${stamp(t.dispatchedAt)}` : ""}</span>}
                </div>
              </div>
              <button type="button" onClick={() => printTransferChallan({ fromEo: sel, toEo, truck: t, lines })} disabled={!lines.length}
                className="shrink-0 h-8 px-3 rounded-lg bg-white ring-1 ring-blue-200 text-blue-700 hover:bg-blue-50 text-[12px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed">🖨 Print challan</button>
              {canEdit && !sent && (
                <button type="button" onClick={() => dispatch(t, lines)} disabled={!lines.length} title={lines.length ? undefined : "Load items on this truck first"}
                  className="shrink-0 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[12px] font-semibold disabled:opacity-40 disabled:cursor-not-allowed">🚚 Dispatch</button>
              )}
              {canEdit && !sent && !lines.length && (
                <button type="button" onClick={() => writeSel((e) => removeTransferTruck(e, t.id))} aria-label={`Remove truck ${t.vehicle || ""}`} title="Remove this truck"
                  className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                </button>
              )}
            </div>
            {lines.length > 0 && (
              <div className="rounded-lg bg-gray-50 px-2.5 py-1.5 text-[12px] text-gray-700 flex flex-wrap gap-x-3 gap-y-0.5">
                {lines.map((l) => <span key={l.movementId}><b className="tabular-nums">{l.qty}×</b> {l.name} <span className="text-gray-400">({l.dept})</span></span>)}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
