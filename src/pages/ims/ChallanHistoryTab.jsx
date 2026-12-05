import { useMemo, useState } from "react";
import { challanTrips, filterChallanTrips, dayOf } from "../../lib/ims/challanHistory.js";
import { TRUCK_STATUS, TRUCK_STATUS_LABEL } from "../../lib/ims/eventTrucks.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { downloadTripChallanPdf } from "../../lib/ims/challanPdf.js";
import ChallanTripView from "./ChallanTripView.jsx";

// ── 📜 CHALLAN HISTORY ── (owner ask 2026-12-02) every truck trip of every event in one list, by the day the trip was started.
// Read-only: "Open challan" takes you to that event's Dept Ops with the truck and trip open, where the same Print challan /
// Download PDF buttons build it - one challan builder, so this list can never show a different challan (lib/ims/challanHistory).
const STATUS_PILL = {
  loading: "bg-amber-50 text-amber-800 ring-amber-200",
  dispatched: "bg-blue-50 text-blue-800 ring-blue-200",
  "at-site": "bg-violet-50 text-violet-800 ring-violet-200",
  returned: "bg-emerald-50 text-emerald-800 ring-emerald-200",
};
const fmtDay = (d) => {
  if (!d) return "No date";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric" });
};
const fmtTime = (ms) => (ms ? new Date(ms).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }) : "");
// when it left: the time, and the date too when that is not the day the trip was started (it is listed under that day)
const fmtLeft = (ms, day) => (ms ? (dayOf(ms) === day ? fmtTime(ms) : `${new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}, ${fmtTime(ms)}`) : "");

// eventId: Dept Ops' own "📜 Challan History" tab beside Going / Dismantle - only that event's trips, every date by default.
// One action per trip: Download PDF (owner ask 2026-12-02: "open truck hata do, sirf download").
export default function ChallanHistoryTab({ eventOrders, inventory = [], trussInv = null, authUser = null, eventId = null }) {
  const today = localToday();
  const shift = (days) => { const d = new Date(today + "T00:00:00"); d.setDate(d.getDate() + days); return dayOf(d.getTime()); };
  const RANGES = [
    { id: "today", label: "Today", from: today, to: today },
    { id: "yday", label: "Yesterday", from: shift(-1), to: shift(-1) },
    { id: "7d", label: "Last 7 days", from: shift(-6), to: today },
    { id: "30d", label: "Last 30 days", from: shift(-29), to: today },
    { id: "all", label: "All", from: "", to: "" },
  ];
  const [range, setRange] = useState(eventId ? "all" : "7d");
  const [from, setFrom] = useState(eventId ? "" : shift(-6));
  const [to, setTo] = useState(eventId ? "" : today);
  const [q, setQ] = useState("");
  // inside one event (Dept Ops): only the trips that have left - dispatched, at site or back (owner ask 2026-12-02); a trip still loading is not listed
  const [statuses, setStatuses] = useState(eventId ? ["dispatched", "at-site", "returned"] : []);
  // inside one event every dispatched trip shows, an empty one too (owner report 2026-12-02: "2 truck dispatch kre, dikha ek hi")
  const [showEmpty, setShowEmpty] = useState(!!eventId);
  const [busy, setBusy] = useState(null); // row key whose PDF is being made
  const [pdfErr, setPdfErr] = useState(null); // { key, msg }
  const [viewRow, setViewRow] = useState(null); // the trip open in the read-only View
  // "Download PDF" right here (owner ask 2026-12-02) - built from what is saved on the trip (lib/ims/challanPdf)
  const download = async (r) => {
    if (busy) return;
    setBusy(r.key); setPdfErr(null);
    try {
      const eo = (eventOrders || []).find((e) => e.id === r.eoId);
      const truck = (eo?.trucks || []).find((t) => t.id === r.truckId);
      await downloadTripChallanPdf({ eo, truck, tripId: r.tripId, truckNo: r.truckNo, tripNo: r.tripNo, inventory, trussInv, userName: authUser?.name || "" });
    } catch (e) {
      setPdfErr({ key: r.key, msg: e?.message || String(e) });
    } finally {
      setBusy(null);
    }
  };

  const pickRange = (r) => { setRange(r.id); setFrom(r.from); setTo(r.to); };
  const toggleStatus = (s) => setStatuses((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));

  const all = useMemo(() => { const rows = challanTrips(eventOrders); return eventId ? rows.filter((r) => r.eoId === eventId) : rows; }, [eventOrders, eventId]);
  const rows = useMemo(() => filterChallanTrips(all, { from, to, q, statuses, hideEmpty: !showEmpty }), [all, from, to, q, statuses, showEmpty]);
  const emptyHidden = useMemo(() => (showEmpty ? 0 : filterChallanTrips(all, { from, to, q, statuses }).length - rows.length), [all, from, to, q, statuses, showEmpty, rows.length]);
  // Trip 1 / Trip 2 / … tabs (owner ask 2026-12-03: "trip 1 and 2 alag alag krdo upar tab dedo") - a truck's first run vs its later runs
  const [tripTab, setTripTab] = useState("all");
  const tripNos = useMemo(() => [...new Set(rows.map((r) => Number(r.tripNo) || 1))].sort((a, b) => a - b), [rows]);
  const tabOn = tripTab !== "all" && tripNos.includes(tripTab) ? tripTab : "all";
  const shown = useMemo(() => (tabOn === "all" ? rows : rows.filter((r) => (Number(r.tripNo) || 1) === tabOn)), [rows, tabOn]);
  const byDay = useMemo(() => {
    const m = new Map();
    shown.forEach((r) => { const k = r.day || ""; if (!m.has(k)) m.set(k, []); m.get(k).push(r); });
    return [...m.entries()];
  }, [shown]);
  const trucksInView = new Set(rows.map((r) => `${r.eoId}|${r.truckId}`)).size;

  const chip = (active) => "h-8 px-3 rounded-full text-xs font-semibold ring-1 transition-colors whitespace-nowrap " + (active ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50");

  return (
    <div className="space-y-4">
      {/* Inside one event (Dept Ops) no heading or filters (owner ask 2026-12-02) - just that event's dispatched trips, every date, empty ones too */}
      {!eventId && <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-4 sm:p-5 space-y-3">
        <div>
          <h2 className={(eventId ? "text-base" : "text-xl") + " font-bold text-gray-900"}>📜 Challan History</h2>
          <p className="text-xs text-gray-500 mt-1">{eventId
            ? "This event's truck trips, by the day each was started. Download any trip's challan here."
            : "Every truck trip, by the day it was started. Download any trip's challan here."}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((r) => <button key={r.id} type="button" onClick={() => pickRange(r)} aria-pressed={range === r.id} className={chip(range === r.id)}>{r.label}</button>)}
          <div className="flex items-center gap-1.5">
            <label className="sr-only" htmlFor="ch-from">From</label>
            <input id="ch-from" type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setRange("custom"); }} className="h-8 px-2 border border-gray-300 rounded-lg text-xs" />
            <span className="text-xs text-gray-400">to</span>
            <label className="sr-only" htmlFor="ch-to">To</label>
            <input id="ch-to" type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setRange("custom"); }} className="h-8 px-2 border border-gray-300 rounded-lg text-xs" />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search client, vehicle no., driver, phone, dispatched by…" aria-label="Search challans"
            className="h-9 w-full sm:w-80 px-3 border border-gray-300 rounded-lg text-sm" />
          {TRUCK_STATUS.map((s) => <button key={s} type="button" onClick={() => toggleStatus(s)} aria-pressed={statuses.includes(s)} className={chip(statuses.includes(s))}>{TRUCK_STATUS_LABEL[s]}</button>)}
          <label className="inline-flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none">
            <input type="checkbox" checked={showEmpty} onChange={(e) => setShowEmpty(e.target.checked)} className="rounded border-gray-300" />
            Show empty trips
          </label>
        </div>
        <p className="text-xs text-gray-500 tabular-nums">
          {rows.length} trip{rows.length === 1 ? "" : "s"} · {trucksInView} truck{trucksInView === 1 ? "" : "s"}
          {emptyHidden > 0 && <> · {emptyHidden} empty hidden</>}
        </p>
      </div>}

      {tripNos.length > 1 && (
        <div role="tablist" aria-label="Trip" className="inline-flex flex-wrap gap-1 p-1 rounded-xl bg-gray-100">
          {["all", ...tripNos].map((t) => {
            const on = tabOn === t;
            return (
              <button key={t} type="button" role="tab" aria-selected={on} onClick={() => setTripTab(t)}
                className={"h-8 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 " + (on ? "bg-white text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900")}>
                {t === "all" ? "All trips" : `Trip ${t}`}
              </button>
            );
          })}
        </div>
      )}
      {byDay.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-6 text-center">
          <p className="text-sm text-gray-500">{eventId ? "No truck has been dispatched for this event yet." : "No truck trips match. Try a wider date range or clear the search."}</p>
        </div>
      ) : byDay.map(([day, list]) => (
        <section key={day} className="bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <h3 className="px-4 py-2.5 bg-gray-50 border-b border-gray-200 text-sm font-semibold text-gray-900 flex items-center justify-between">
            <span>{fmtDay(day)}</span>
            <span className="text-xs font-medium text-gray-500 tabular-nums">{list.length} trip{list.length === 1 ? "" : "s"}</span>
          </h3>
          <ul className="divide-y divide-gray-100">
            {list.map((r) => (
              <li key={r.key} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    {/* the dispatch's number among this event's dispatches: 1, 2, 3 in the order they left (a trip still loading has none yet) */}
                    {r.serial != null && <span title={`Dispatch no. ${r.serial} of this event`} className="min-w-7 h-6 px-1.5 inline-flex items-center justify-center rounded-md bg-gray-900 text-white text-xs font-bold tabular-nums">{r.serial}</span>}
                    <span className="text-sm font-semibold text-gray-900">{r.client || "Event"}</span>
                    <span className="text-xs text-gray-500">Truck {r.truckNo} · Trip {Number(r.tripNo) || 1}</span>
                    <span className={"text-[11px] font-semibold px-2 py-0.5 rounded-full ring-1 " + (STATUS_PILL[r.status] || "bg-gray-50 text-gray-700 ring-gray-200")}>{r.statusLabel}</span>
                    {r.restored && <span title="Brought back from the audit log after it was wiped by a save clash (2 Dec)" className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">Restored</span>}
                  </div>
                  <div className="mt-0.5 text-xs text-gray-600 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span className="tabular-nums">🚚 {r.vehicle || "No vehicle no."}</span>
                    <span>{r.driver || "No driver"}{r.phone ? <span className="tabular-nums"> · {r.phone}</span> : null}</span>
                    {r.goesTo && <span>→ {r.goesTo}</span>}
                    {r.eventDate && <span>Event {fmtDay(r.eventDate)}</span>}
                    {r.at && <span className="text-gray-400">started {fmtTime(r.at)}</span>}
                  </div>
                  {r.status !== "loading" && (
                    <div className="mt-0.5 text-xs text-gray-600">
                      {r.dispatchedBy
                        ? <>Dispatched by <span className="font-semibold text-gray-900">{r.dispatchedBy}</span>{r.dispatchedAt ? <span className="text-gray-500 tabular-nums"> · {fmtLeft(r.dispatchedAt, r.day)}</span> : null}</>
                        : <span title="This dispatch went out before the app recorded who sent it" className="text-gray-500">Dispatched by —</span>}
                    </div>
                  )}
                  <div className="mt-1 text-[11px] text-gray-500 tabular-nums">
                    {r.lines ? <>{r.lines} line{r.lines === 1 ? "" : "s"} · {r.pieces} pcs · {r.depts.join(", ")}</> : "Nothing loaded"}
                  </div>
                </div>
                <div className="shrink-0 self-start sm:self-center flex flex-col items-start sm:items-end gap-1">
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => setViewRow(r)}
                      className="h-9 px-3.5 rounded-lg bg-white ring-1 ring-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2">
                      👁 View
                    </button>
                    <button type="button" onClick={() => download(r)} disabled={!!busy} aria-busy={busy === r.key}
                      className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2">
                      {busy === r.key ? "Making PDF…" : "⬇ Download PDF"}
                    </button>
                  </div>
                  {pdfErr?.key === r.key && <p role="alert" className="text-[11px] text-red-600 max-w-xs">Could not make the PDF: {pdfErr.msg}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {viewRow && (
        <ChallanTripView row={viewRow} eventOrders={eventOrders} inventory={inventory} trussInv={trussInv}
          onClose={() => setViewRow(null)} onDownload={() => download(viewRow)} busy={busy === viewRow.key} err={pdfErr?.key === viewRow.key ? pdfErr.msg : ""} />
      )}
    </div>
  );
}
