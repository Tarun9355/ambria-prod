import { useEffect, useMemo, useState } from "react";
import { Modal } from "../../components/ui";
import { itemPhotoOf } from "../../components/shared/MappingDetailModal.jsx";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { venueWithParent } from "../../lib/ims/fixedVenues.js";
import { subscribeTable, supabase } from "../../lib/supabase.js";
import { fetchGuestChallans, saveGuestChallan, guestChallanRecord, guestChallanFromRecord, recentGuestChallans, filterGuestChallans, guestChallanErrorText, GUEST_CHALLAN_KEEP_DAYS, GUEST_CHALLAN_TABLE } from "../../lib/ims/guestChallanStore.js";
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

// A challan row's item photo: a small square (an empty one keeps the rows lined up when the name has no photo / no match yet);
// hovering it shows the same photo big.
function RowPhoto({ src, name }) {
  if (!src) return <span aria-hidden="true" className="w-9 h-9 rounded-md bg-gray-50 ring-1 ring-gray-200 shrink-0" />;
  return (
    <span className="group relative shrink-0">
      <img src={thumbUrl(src, 72)} alt={name || ""} loading="lazy" className="w-9 h-9 rounded-md object-cover bg-gray-100 ring-1 ring-gray-200 cursor-zoom-in" />
      <span className="pointer-events-none hidden group-hover:block absolute left-full top-1/2 -translate-y-1/2 ml-2 z-30 w-56 rounded-xl bg-white p-1.5 shadow-xl ring-1 ring-gray-200">
        <img src={thumbUrl(src, 256)} alt="" className="w-full aspect-square rounded-lg object-cover bg-gray-100" />
        <span className="block px-1 pt-1.5 pb-0.5 text-xs font-semibold text-gray-800 truncate">{name}</span>
      </span>
    </span>
  );
}

const cell = "w-full h-9 rounded-md ring-1 ring-gray-200 bg-white px-2.5 text-sm text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-500";

const fmtWhen = (iso) => { const d = new Date(iso); return isNaN(d) ? "-" : d.toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };
const fmtDay = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-");

// The History list: every challan made in the last 30 days, newest first - make its PDF again, or open it in the form.
function GuestChallanHistory({ list, state, err, pdfBusyId, onPdf, onOpen }) {
  // filters on top: the challan date and the guest name (owner ask 2026-12-15)
  const [fDate, setFDate] = useState("");
  const [fGuest, setFGuest] = useState("");
  const filtered = !!(fDate || fGuest.trim());
  const rows = filterGuestChallans(list, { date: fDate, guest: fGuest });
  return (
    <div className="space-y-3">
      <div className="flex items-end gap-3 flex-wrap">
        <label className="block w-full sm:w-48">
          <span className="block text-xs font-semibold text-gray-600 mb-1">Date</span>
          <input className={field + " tabular-nums"} type="date" value={fDate} onChange={(e) => setFDate(e.target.value)} />
        </label>
        <label className="block w-full sm:w-72">
          <span className="block text-xs font-semibold text-gray-600 mb-1">Guest name</span>
          <input className={field} value={fGuest} onChange={(e) => setFGuest(e.target.value)} placeholder="Type a name" />
        </label>
        {filtered && <button type="button" onClick={() => { setFDate(""); setFGuest(""); }} className="px-3 h-10 rounded-full text-xs font-semibold text-gray-600 hover:bg-gray-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Clear filters</button>}
      </div>
      {err && <p className="text-sm font-medium text-red-600" role="alert">{err}</p>}
      {state === "loading" ? <p className="text-sm text-gray-500 py-8 text-center">Loading…</p>
        : state === "error" ? null
        : !rows.length ? <p className="text-sm text-gray-500 py-8 text-center">{list.length ? "No challan for that date / name." : "No challans yet. Each one you download shows here."}</p>
        : (
          <div className="rounded-xl ring-1 ring-gray-200 overflow-hidden">
            <div className="hidden md:grid grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_minmax(0,0.9fr)_9.5rem] gap-3 px-3 py-2 bg-gray-50 text-[11px] font-semibold text-gray-500">
              <span>Date</span><span>Guest</span><span>Venue</span><span>Truck</span><span className="text-right">Total</span><span>Made by</span><span />
            </div>
            <ul className="divide-y divide-gray-100">
              {rows.map((r) => (
                <li key={r.id} className="grid grid-cols-1 md:grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_minmax(0,0.9fr)_9.5rem] gap-x-3 gap-y-1 items-center px-3 py-2.5 text-sm">
                  <span className="tabular-nums text-gray-900 font-semibold">{fmtDay(r.challan_date)}</span>
                  <span className="min-w-0"><span className="block truncate font-semibold text-gray-900">{r.guest || "-"}</span><span className="block text-xs text-gray-500 tabular-nums">{r.phone}</span></span>
                  <span className="min-w-0 truncate text-gray-700">{r.venue || "-"}</span>
                  <span className="min-w-0"><span className="block truncate text-gray-700">{r.vehicle || "-"}</span><span className="block truncate text-xs text-gray-500">{r.driver}</span></span>
                  <span className="md:text-right tabular-nums font-semibold text-gray-900">{inr(r.total)}<span className="block text-xs font-normal text-gray-500">{(Array.isArray(r.lines) ? r.lines.length : 0)} item{(Array.isArray(r.lines) ? r.lines.length : 0) === 1 ? "" : "s"}</span></span>
                  <span className="min-w-0"><span className="block truncate text-gray-700">{r.created_by || "-"}</span><span className="block text-xs text-gray-500">{fmtWhen(r.created_at)}</span></span>
                  <span className="flex items-center gap-1.5 md:justify-end">
                    <button type="button" onClick={() => onOpen(r)} className="px-3 h-8 rounded-full text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Open</button>
                    <button type="button" onClick={() => onPdf(r)} disabled={!!pdfBusyId} className="px-3 h-8 rounded-full text-xs font-semibold text-white bg-gray-900 hover:bg-gray-700 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">{pdfBusyId === r.id ? "Making…" : "⬇ PDF"}</button>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      {state === "ok" && <p className="text-xs text-gray-400">Kept for {GUEST_CHALLAN_KEEP_DAYS} days, then deleted automatically.</p>}
    </div>
  );
}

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
  // History (owner ask 2026-12-15): every challan made is saved (guest_challans, migration 083) and listed here for 30 days.
  const [view, setView] = useState("new"); // "new" | "history"
  const [history, setHistory] = useState([]);
  const [histState, setHistState] = useState("loading"); // loading | ok | error
  const [histErr, setHistErr] = useState("");
  const [saveNote, setSaveNote] = useState("");
  const [pdfBusyId, setPdfBusyId] = useState("");

  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    fetchGuestChallans().then((rows) => { if (live) { setHistory(rows); setHistState("ok"); } })
      .catch((e) => { if (live) { setHistState("error"); setHistErr(guestChallanErrorText(e)); } });
    // a challan made on another screen shows here too; a deleted one (the nightly 30-day clean-up) drops out
    const ch = subscribeTable(GUEST_CHALLAN_TABLE, ({ eventType, new: n, old: o }) => {
      setHistory((list) => {
        if (eventType === "DELETE") return list.filter((r) => r.id !== o?.id);
        return n?.id ? [n, ...list.filter((r) => r.id !== n.id)] : list;
      });
    });
    return () => { live = false; supabase.removeChannel(ch); };
  }, [open]);
  const shown = recentGuestChallans(history);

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
  const fill = (f) => { setGuest(f.guest); setPhone(f.phone); setDate(f.date || localToday()); setVenue(f.venue); setDriver(f.driver); setDriverPhone(f.driverPhone); setVehicle(f.vehicle); setSenderPhone(f.senderPhone); setRows(f.rows.length ? f.rows.map((r) => ({ ...blankRow(), ...r, qty: String(r.qty), price: String(r.price) })) : [blankRow()]); setErr(""); setTried(false); setSaveNote(""); };
  const reset = () => { setSaveNote(""); setGuest(""); setPhone(""); setDate(localToday()); setVenue(""); setDriver(""); setDriverPhone(""); setVehicle(""); setSenderPhone(""); setRows([blankRow(), blankRow(), blankRow()]); setErr(""); setTried(false); };
  const close = () => { if (!busy) onClose?.(); };

  const download = async () => {
    setTried(true);
    if (problem || busy) return;
    setBusy(true); setErr("");
    setSaveNote("");
    const form = { guest, phone, date, venue, driver, driverPhone, vehicle, senderPhone, rows };
    try { await downloadGuestChallanPdf({ ...form, userName: authUser?.name || "" }); }
    catch (e) { setErr(e?.message || "Could not make the PDF - try again"); setBusy(false); return; }
    // the PDF is made: keep it in History. A failed save never blocks the PDF - it just says so.
    try {
      const saved = await saveGuestChallan(guestChallanRecord(form, authUser?.name || ""));
      if (saved?.id) setHistory((list) => [saved, ...list.filter((r) => r.id !== saved.id)]);
      setSaveNote("saved");
    } catch (e) { setSaveNote("PDF made, but not saved to History: " + guestChallanErrorText(e)); }
    finally { setBusy(false); }
  };
  const pdfAgain = async (r) => {
    if (pdfBusyId) return;
    setPdfBusyId(r.id);
    try { await downloadGuestChallanPdf({ ...guestChallanFromRecord(r), userName: r.created_by || "" }); }
    catch (e) { setHistErr(e?.message || "Could not make the PDF - try again"); }
    finally { setPdfBusyId(""); }
  };

  return (
    <Modal open={open} onClose={close} title="🧾 Guest rental challan" wide="xl">
      <div className="space-y-5">
        <div className="flex items-center gap-2" role="tablist" aria-label="Guest challan">
          {[["new", "🧾 New challan"], ["history", `🕘 History${histState === "ok" ? ` (${shown.length})` : ""}`]].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={"px-3.5 h-9 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 " + (view === k ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>{label}</button>
          ))}
        </div>

        {view === "history" ? (
          <GuestChallanHistory list={shown} state={histState} err={histErr} pdfBusyId={pdfBusyId} onPdf={pdfAgain}
            onOpen={(r) => { fill(guestChallanFromRecord(r)); setView("new"); }} />
        ) : (<>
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
                    {/* the picked item's photo beside its name (owner ask 2026-12-15); hover = the same photo, big */}
                    <div className="flex items-center gap-2 min-w-0">
                      <RowPhoto src={photoOf(String(r.name || "").trim())} name={r.name} />
                      <div className="flex-1 min-w-0">
                        <ItemNameInput className={cell} names={names} photoOf={photoOf} value={r.name} onChange={(v) => setRow(r.id, "name", v)} label={`Item name, line ${i + 1}`} />
                      </div>
                    </div>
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
        {saveNote === "saved" && <p className="text-sm font-medium text-emerald-700" role="status">✓ PDF made and saved to History</p>}
        {saveNote && saveNote !== "saved" && <p className="text-sm font-medium text-amber-700" role="alert">{saveNote}</p>}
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
        </>)}
      </div>
    </Modal>
  );
}
