import { useMemo, useState } from "react";
import { Modal } from "../../components/ui";
import { itemPhotoOf } from "../../components/shared/MappingDetailModal.jsx";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { venueWithParent } from "../../lib/ims/fixedVenues.js";
import { guestChallanLines, guestChallanProblem, downloadGuestChallanPdf } from "../../lib/ims/guestChallanPdf.js";

// ── 🧾 GUEST RENTAL CHALLAN ── (owner ask 2026-12-03) Opened from Planning's "Pick an event to plan" header. Guest name, phone and
// date on top, then the challan rows: Item name | Qty | Rental price (each). Makes a PDF; nothing is saved to the database.
// Venue on top (mandatory, owner ask 2026-12-15) and a Truck section (driver name, vehicle no., sender's phone) added 2026-12-15 - the truck details are
// mandatory and sit above the items: they are filled first (owner ask 2026-12-15).
const blankRow = () => ({ id: Math.random().toString(36).slice(2), name: "", qty: "", price: "" });
const inr = (n) => "₹" + Math.round(Number(n) || 0).toLocaleString("en-IN");
const field = "w-full h-10 rounded-lg ring-1 ring-gray-200 bg-white px-3 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500";
// Item name with our own suggestions (owner report 2026-12-03: the browser's datalist opened every inventory item - 600+ rows, dark,
// over the whole screen - before anything was typed). Nothing shows until something is typed; then the 8 best matches, names that
// start with it first. Arrow keys + Enter pick, Esc closes; any name can still be typed as it is.
export function matchItemNames(names, q, max = 8) {
  const t = String(q || "").trim().toLowerCase();
  if (!t) return [];
  const words = t.split(/\s+/);
  const hits = (names || []).filter((n) => { const l = n.toLowerCase(); return words.every((w) => l.includes(w)) && l !== t; });
  const rank = (n) => (n.toLowerCase().startsWith(t) ? 0 : n.toLowerCase().split(/[\s-]+/).some((w) => w.startsWith(words[0])) ? 1 : 2);
  return hits.sort((a, b) => rank(a) - rank(b) || a.length - b.length || a.localeCompare(b)).slice(0, max);
}

// The venues offered in the Venue box (owner ask 2026-12-15: type, a list drops down, pick from it): every venue a booking uses,
// named with its property in front ("Manaktala › Alstonia", as Planning shows it), plus each property on its own (settings.venueParents).
export function guestChallanVenues(eventOrders, settings) {
  const out = new Set();
  const add = (v) => { const n = venueWithParent(settings, v); if (n) out.add(n); };
  (eventOrders || []).forEach((eo) => { add(eo?.venue); (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).forEach((f) => add(f?.venue)); });
  let p = settings?.venueParents || {};
  if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } }
  Object.entries(p || {}).forEach(([hall, prop]) => { add(hall); const n = String(prop || "").trim(); if (n) out.add(n); });
  return [...out].sort((a, b) => a.localeCompare(b));
}

// placeholder: the item boxes say "Type to search items"; the Venue box reuses this with its own. No photoOf = no thumbnails.
function ItemNameInput({ value, onChange, names, photoOf, className, label, placeholder = "Type to search items", invalid = false }) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(0);
  const [zoom, setZoom] = useState(null); // the name whose photo is hovered - shown big beside the list
  const list = open ? matchItemNames(names, value) : [];
  const zoomPhoto = zoom && list.includes(zoom) ? photoOf?.(zoom) : "";
  const pick = (n) => { onChange(n); setOpen(false); };
  const onKey = (e) => {
    if (!list.length) return;
    if (e.key === "ArrowDown") { e.preventDefault(); setHi((h) => (h + 1) % list.length); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHi((h) => (h - 1 + list.length) % list.length); }
    else if (e.key === "Enter") { e.preventDefault(); pick(list[Math.min(hi, list.length - 1)]); }
    else if (e.key === "Escape") { e.preventDefault(); setOpen(false); }
  };
  return (
    <div className="relative min-w-0">
      <input className={className} value={value} onChange={(e) => { onChange(e.target.value); setOpen(true); setHi(0); }} onKeyDown={onKey}
        onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} placeholder={placeholder} aria-label={label} autoComplete="off" aria-invalid={invalid || undefined}
        role="combobox" aria-expanded={list.length > 0} aria-autocomplete="list" />
      {list.length > 0 && (
        <ul role="listbox" className="absolute left-0 right-0 top-full mt-1 z-20 max-h-64 overflow-y-auto rounded-lg bg-white shadow-lg ring-1 ring-gray-200 py-1">
          {list.map((n, k) => (
            <li key={n} role="option" aria-selected={k === hi} onMouseDown={(e) => { e.preventDefault(); pick(n); }} onMouseEnter={() => setHi(k)}
              className={"flex items-center gap-2.5 px-2 py-1.5 text-sm cursor-pointer " + (k === hi ? "bg-blue-50 text-blue-900" : "text-gray-800")}>
              {!photoOf ? null : photoOf(n)
                ? <img src={thumbUrl(photoOf(n), 40)} alt="" loading="lazy" onMouseEnter={() => setZoom(n)} onMouseLeave={() => setZoom(null)}
                    className="cursor-zoom-in w-10 h-10 rounded-md object-cover bg-gray-100 ring-1 ring-gray-200 shrink-0" />
                : <span aria-hidden="true" className="w-10 h-10 rounded-md bg-gray-100 ring-1 ring-gray-200 shrink-0 flex items-center justify-center text-gray-300 text-base">▢</span>}
              <span className="truncate">{n}</span>
            </li>
          ))}
        </ul>
      )}
      {/* hover a photo: the same photo, big, beside the list (owner ask 2026-12-03) */}
      {zoomPhoto && (
        <div className="pointer-events-none absolute left-full top-full mt-1 ml-2 z-30 w-64 rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-gray-200">
          <img src={thumbUrl(zoomPhoto, 256)} alt={zoom} className="w-full aspect-square rounded-lg object-cover bg-gray-100" />
          <div className="px-1 pt-1.5 pb-0.5 text-xs font-semibold text-gray-800 truncate">{zoom}</div>
        </div>
      )}
    </div>
  );
}

const cell = "w-full h-9 rounded-md ring-1 ring-gray-200 bg-white px-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500";

export default function GuestChallanForm({ open, onClose, inventory = [], eventOrders = [], settings = null, authUser = null }) {
  const [guest, setGuest] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState(localToday());
  const [venue, setVenue] = useState("");
  const [driver, setDriver] = useState("");
  const [driverPhone, setDriverPhone] = useState("");
  const [vehicle, setVehicle] = useState("");
  const [senderPhone, setSenderPhone] = useState("");
  const [rows, setRows] = useState(() => [blankRow(), blankRow(), blankRow()]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [tried, setTried] = useState(false);

  // item names from inventory, offered as suggestions - any name can still be typed
  const names = useMemo(() => [...new Set((inventory || []).map((i) => String(i?.name || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b)), [inventory]);
  // each name's photo (the first item of that name that has one) - shown beside it in the search list
  const photos = useMemo(() => { const m = new Map(); (inventory || []).forEach((i) => { const n = String(i?.name || "").trim(); const p = itemPhotoOf(i); if (n && p && !m.has(n)) m.set(n, p); }); return m; }, [inventory]);
  const venues = useMemo(() => guestChallanVenues(eventOrders, settings), [eventOrders, settings]);
  const photoOf = (n) => photos.get(n) || "";
  const lines = guestChallanLines(rows);
  const total = lines.reduce((s, l) => s + l.amount, 0);
  const problem = guestChallanProblem({ guest, phone, date, venue, rows, driver, driverPhone, vehicle, senderPhone });
  // guest name, phone (10 digits) and date are mandatory - each shows red once Download was pressed with it missing
  const bad = { guest: tried && !guest.trim(), phone: tried && phone.length !== 10, date: tried && !date, venue: tried && !venue.trim(), driver: tried && !driver.trim(), driverPhone: tried && driverPhone.length !== 10, vehicle: tried && !vehicle.trim(), senderPhone: tried && senderPhone.length !== 10 };
  const req = <span className="text-red-600" aria-hidden="true"> *</span>;
  const ring = (b) => (b ? " ring-red-400 bg-red-50/40" : "");

  const setRow = (id, k, v) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v } : r)));
  const removeRow = (id) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : [blankRow()]));
  const reset = () => { setGuest(""); setPhone(""); setDate(localToday()); setVenue(""); setDriver(""); setDriverPhone(""); setVehicle(""); setSenderPhone(""); setRows([blankRow(), blankRow(), blankRow()]); setErr(""); setTried(false); };
  const close = () => { if (!busy) onClose?.(); };

  const download = async () => {
    setTried(true);
    if (problem || busy) return;
    setBusy(true); setErr("");
    try { await downloadGuestChallanPdf({ guest, phone, date, venue, driver, driverPhone, vehicle, senderPhone, rows, userName: authUser?.name || "" }); }
    catch (e) { setErr(e?.message || "Could not make the PDF - try again"); }
    finally { setBusy(false); }
  };

  return (
    <Modal open={open} onClose={close} title="🧾 Guest rental challan" wide>
      <div className="space-y-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Guest name{req}</span>
            <input className={field + ring(bad.guest)} required aria-required="true" aria-invalid={bad.guest || undefined} value={guest} onChange={(e) => setGuest(e.target.value)} placeholder="e.g. Rohan Mehta" autoFocus />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Phone number{req}</span>
            <input className={field + " tabular-nums" + ring(bad.phone)} required aria-required="true" aria-invalid={bad.phone || undefined} type="tel" inputMode="numeric" maxLength={10} value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98xxxxxxxx" />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Date{req}</span>
            <input className={field + " tabular-nums" + ring(bad.date)} required aria-required="true" aria-invalid={bad.date || undefined} type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="block">
            <span className="block text-xs font-semibold text-gray-600 mb-1">Venue{req}</span>
            <ItemNameInput className={field + ring(bad.venue)} names={venues} value={venue} onChange={setVenue} label="Venue" placeholder="Type to search venues" invalid={bad.venue} />
          </label>
        </div>

        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-2">Truck</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block">
              <span className="block text-xs font-semibold text-gray-600 mb-1">Driver name{req}</span>
              <input className={field + ring(bad.driver)} required aria-required="true" aria-invalid={bad.driver || undefined} value={driver} onChange={(e) => setDriver(e.target.value)} placeholder="e.g. Ramesh" />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-gray-600 mb-1">Driver phone{req}</span>
              <input className={field + " tabular-nums" + ring(bad.driverPhone)} required aria-required="true" aria-invalid={bad.driverPhone || undefined} type="tel" inputMode="numeric" maxLength={10} value={driverPhone} onChange={(e) => setDriverPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="98xxxxxxxx" />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-gray-600 mb-1">Vehicle no.{req}</span>
              <input className={field + " uppercase placeholder:normal-case" + ring(bad.vehicle)} required aria-required="true" aria-invalid={bad.vehicle || undefined} value={vehicle} onChange={(e) => setVehicle(e.target.value.toUpperCase())} placeholder="e.g. DL 01 AB 1234" autoComplete="off" />
            </label>
            <label className="block">
              <span className="block text-xs font-semibold text-gray-600 mb-1">Sender phone{req}</span>
              <input className={field + " tabular-nums" + ring(bad.senderPhone)} required aria-required="true" aria-invalid={bad.senderPhone || undefined} type="tel" inputMode="numeric" maxLength={10} value={senderPhone} onChange={(e) => setSenderPhone(e.target.value.replace(/\D/g, "").slice(0, 10))} placeholder="Who is sending it" />
            </label>
          </div>
        </div>

        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-2">Challan</div>
          <div className="rounded-xl ring-1 ring-gray-200">
            <div className="hidden sm:grid grid-cols-[2rem_minmax(0,1fr)_6rem_8rem_7rem_2.25rem] gap-2 items-center px-3 py-2 rounded-t-xl bg-gray-50 text-[11px] font-semibold text-gray-500">
              <span>#</span><span>Item name</span><span className="text-right">Qty</span><span className="text-right">Rental price (each)</span><span className="text-right">Amount</span><span />
            </div>
            <ul className="divide-y divide-gray-100">
              {rows.map((r, i) => {
                const amt = (Number(r.qty) || 0) * (Number(r.price) || 0);
                return (
                  <li key={r.id} className="grid grid-cols-[2rem_minmax(0,1fr)_2.25rem] sm:grid-cols-[2rem_minmax(0,1fr)_6rem_8rem_7rem_2.25rem] gap-2 items-center px-3 py-2">
                    <span className="text-xs text-gray-400 tabular-nums">{i + 1}</span>
                    <ItemNameInput className={cell} names={names} photoOf={photoOf} value={r.name} onChange={(v) => setRow(r.id, "name", v)} label={`Item name, line ${i + 1}`} />
                    <button type="button" onClick={() => removeRow(r.id)} title="Remove this line" aria-label={`Remove line ${i + 1}`}
                      className="sm:order-last w-9 h-9 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">×</button>
                    <div className="col-span-3 sm:col-span-1 grid grid-cols-3 sm:contents gap-2 pl-10 sm:pl-0">
                      <input className={cell + " text-right tabular-nums"} type="number" min="0" inputMode="numeric" value={r.qty} onChange={(e) => setRow(r.id, "qty", e.target.value)} placeholder="Qty" aria-label={`Qty, line ${i + 1}`} />
                      <input className={cell + " text-right tabular-nums"} type="number" min="0" inputMode="decimal" value={r.price} onChange={(e) => setRow(r.id, "price", e.target.value)} placeholder="₹ each" aria-label={`Rental price, line ${i + 1}`} />
                      <span className="text-right text-sm font-semibold text-gray-900 tabular-nums self-center">{amt ? inr(amt) : "-"}</span>
                    </div>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-b-xl bg-gray-50 border-t border-gray-200">
              <button type="button" onClick={() => setRows((rs) => [...rs, blankRow()])}
                className="px-3 h-9 rounded-full text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">+ Add item</button>
              <div className="text-sm text-gray-600 tabular-nums">Total <span className="ml-1 text-base font-bold text-gray-900">{inr(total)}</span></div>
            </div>
          </div>
        </div>

        {(tried && problem) && <p className="text-sm font-medium text-amber-700" role="alert">{problem}</p>}
        {err && <p className="text-sm font-medium text-red-600" role="alert">{err}</p>}
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <button type="button" onClick={reset} disabled={busy} className="px-3 h-9 rounded-full text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors disabled:opacity-50">Clear form</button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={close} disabled={busy} className="px-4 h-10 rounded-full text-sm font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors disabled:opacity-50">Close</button>
            <button type="button" onClick={download} disabled={busy}
              className="px-4 h-10 rounded-full text-sm font-semibold text-white bg-gray-900 hover:bg-gray-700 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1">
              {busy ? "Making PDF…" : "⬇ Download challan PDF"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
