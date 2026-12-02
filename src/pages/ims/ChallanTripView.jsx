import { Modal } from "../../components/ui";
import ClickablePhoto from "../../components/shared/ClickablePhoto.jsx";
import { tripsOf } from "../../lib/ims/eventTrucks.js";
import { challanLinesOfTrip, challanToolsOfTrip, challanHeadOfTrip } from "../../lib/ims/challanPdf.js";

// ── 👁 VIEW ONE DISPATCHED TRIP ── (owner ask 2026-12-02: "view daba ke modal khulega jo loading ke time hota hai, bs edit ni hoga")
// Challan History's read-only look at a trip: the truck, where it went, and everything on it, department by department - the same
// lines the challan PDF prints (lib/ims/challanPdf), so the screen and the PDF never disagree. Nothing here can be changed.
export default function ChallanTripView({ row, eventOrders, inventory, trussInv, onClose, onDownload, busy = false, err = "" }) {
  const eo = (eventOrders || []).find((e) => e.id === row?.eoId);
  const truck = (eo?.trucks || []).find((t) => t.id === row?.truckId);
  const trip = truck ? tripsOf(truck).find((t) => t.id === row.tripId) : null;
  const title = `Truck ${row?.truckNo || ""}${row?.tripsOnTruck > 1 ? ` · Trip ${row.tripNo}` : ""}`;
  if (!row) return null;
  if (!eo || !truck || !trip) {
    return (
      <Modal open onClose={onClose} title={title}>
        <p className="text-sm text-gray-500">This trip is no longer on the event.</p>
      </Modal>
    );
  }
  const head = challanHeadOfTrip(eo, trip);
  const lines = challanLinesOfTrip(trip, inventory, trussInv);
  const tools = challanToolsOfTrip(trip);
  const depts = [...new Set(lines.map((l) => l.dept))];
  const qtyOf = (l) => `${l.qty}${l.unit ? ` ${l.unit}` : ""}`;
  return (
    <Modal open onClose={onClose} title={title} wide>
      <div className="space-y-4">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full ring-1 bg-blue-50 text-blue-800 ring-blue-200">{row.statusLabel}</span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gray-500"><span aria-hidden="true">🔒</span>View only</span>
        </div>
        {/* the event band, as the challan prints it */}
        <div className="rounded-lg bg-indigo-50 border-l-4 border-indigo-600 px-3 py-2">
          <div className="text-sm font-bold text-indigo-950">{eo.clientName || "Event"} <span className="font-semibold text-indigo-800">· {head.event}</span></div>
          {head.goesTo && <div className="mt-0.5 text-xs font-semibold text-indigo-900">Goes to: {head.goesTo}</div>}
        </div>
        <div className="rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2.5 flex items-center gap-x-4 gap-y-1 flex-wrap text-sm">
          <span className="font-semibold text-gray-900 tabular-nums">🚚 {truck.vehicle || "No vehicle no."}</span>
          <span className="text-gray-700 capitalize">{String(truck.driver || "No driver").toLowerCase()}</span>
          {String(truck.phone || "").trim() && <a href={"tel:" + truck.phone} className="text-emerald-700 font-semibold tabular-nums hover:underline">📞 {truck.phone}</a>}
        </div>

        {lines.length === 0 ? (
          <p className="text-sm text-gray-500">Nothing was loaded on this trip.</p>
        ) : depts.map((d) => (
          <section key={d} className="rounded-xl ring-1 ring-gray-200 overflow-hidden">
            <h4 className="px-3 py-2 bg-gray-50 border-b border-gray-200 text-xs font-bold uppercase tracking-wide text-gray-600 flex items-center justify-between">
              <span>{d}</span>
              <span className="font-semibold tabular-nums normal-case tracking-normal text-gray-400">{lines.filter((l) => l.dept === d).length} items</span>
            </h4>
            <ul className="divide-y divide-gray-100">
              {lines.filter((l) => l.dept === d).map((l, i) => (
                <li key={i} className="px-3 py-2 flex items-center gap-3 text-sm">
                  {/* the item's photo (owner ask 2026-12-02) - tap for the full one */}
                  {l.photo
                    ? <ClickablePhoto src={l.photo} thumbSize={80} alt={l.name} name={l.name} className="shrink-0 w-10 h-10 rounded-lg object-cover ring-1 ring-gray-200" />
                    : <span aria-hidden="true" className="shrink-0 w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-base">📦</span>}
                  <span className="min-w-0 flex-1 text-gray-900">{l.name}{l.added && <span className="ml-1.5 text-[11px] font-semibold text-amber-700">added, not in Build</span>}</span>
                  <span className="shrink-0 font-semibold text-gray-900 tabular-nums">{qtyOf(l)}</span>
                  {l.extra > 0 && <span className="shrink-0 text-xs font-semibold text-gray-500 tabular-nums">+{l.extra} extra</span>}
                </li>
              ))}
            </ul>
          </section>
        ))}

        {tools.length > 0 && (
          <section className="rounded-xl ring-1 ring-gray-200 overflow-hidden">
            <h4 className="px-3 py-2 bg-gray-50 border-b border-gray-200 text-xs font-bold uppercase tracking-wide text-gray-600">Essentials / tools</h4>
            <ul className="divide-y divide-gray-100">
              {tools.map((t, i) => (
                <li key={i} className="px-3 py-2 flex items-center gap-3 text-sm">
                  <span className="min-w-0 flex-1 text-gray-900">{t.name}</span>
                  <span className="shrink-0 text-xs text-gray-500">{t.dept}</span>
                  <span className="shrink-0 font-semibold text-gray-900 tabular-nums">{t.qty}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {err && <p role="alert" className="text-xs text-red-600 text-right">Could not make the PDF: {err}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onClose} className="h-9 px-3.5 rounded-lg bg-white ring-1 ring-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors">Close</button>
          <button type="button" onClick={onDownload} disabled={busy} aria-busy={busy}
            className="h-9 px-3.5 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-xs font-semibold transition-colors">
            {busy ? "Making PDF…" : "⬇ Download PDF"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
