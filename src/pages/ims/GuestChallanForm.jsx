import { useCallback, useEffect, useMemo, useState } from "react";
import { Modal, useConfirm } from "../../components/ui";
import { itemPhotoOf } from "../../components/shared/MappingDetailModal.jsx";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { venueWithParent, assembleFixedVenuesFromRows } from "../../lib/ims/fixedVenues.js";
import { subscribeTable, supabase, fetchAll } from "../../lib/supabase.js";
import { fetchGuestChallans, saveGuestChallan, guestChallanRecord, guestChallanFromRecord, recentGuestChallans, filterGuestChallans, guestChallanErrorText, newGuestChallanId, GUEST_CHALLAN_KEEP_DAYS, GUEST_CHALLAN_TABLE } from "../../lib/ims/guestChallanStore.js";
import { GUEST_CHALLAN_SHIFTS, blocksDetailOn, challanFreeOf, challanNeeds, challanStock, challanBlockOps, challanReleaseOps, challanHoldsOf } from "../../lib/ims/guestChallanBlocks.js";
import { shortfallsOf } from "../../lib/ims/blocksRpc.js";
import { cancelledEventIds } from "../../lib/ims/liveBlocks.js";
import { guestChallanLines, guestChallanProblem, downloadGuestChallanPdf } from "../../lib/ims/guestChallanPdf.js";

// ── 🧾 GUEST RENTAL CHALLAN ── (owner ask 2026-12-03) Opened from Planning's "Pick an event to plan" header. Guest name, phone and
// date on top, then the challan rows: Item name | Qty | Rental price (each). Makes a PDF and keeps it in History.
// Since 2026-12-18 (owner ask: "block hona chaiye uss date ke liye build mai koi book na kr paye") a line picked from inventory HOLDS that
// stock for the challan's date and shift, through the same locked writer deals use (apply_block_ops) - lib/ims/guestChallanBlocks.js. Each
// line shows what is free (Sold out / Out of stock the same way Build counts it, next-day shift rule included); a challan short of stock
// can't be made. A line typed by hand (not an inventory item) holds nothing.
// Venue on top (mandatory, owner ask 2026-12-15) and a Truck section (driver name, vehicle no., sender's phone) added 2026-12-15 - the truck details are
// mandatory and sit above the items: they are filled first (owner ask 2026-12-15).
const blankRow = () => ({ id: Math.random().toString(36).slice(2), name: "", qty: "", price: "", itemId: "" });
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
const TONE = { ok: "text-emerald-700", warn: "text-amber-700", bad: "text-red-600", muted: "text-gray-400" };
function ItemNameInput({ value, onChange, names, photoOf, metaOf, className, label, placeholder = "Type to search items", invalid = false }) {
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
              {(() => { const m = metaOf?.(n); return m ? <span className={"ml-auto pl-2 shrink-0 text-xs font-semibold tabular-nums " + (TONE[m.tone] || TONE.muted)}>{m.text}</span> : null; })()}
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
// heldOf(id): the challan's live holds in `blocks` ([{itemId, date, qty}]) - a challan still holding stock shows "🔒 N blocked" and a Release
// button (the guest brought it back early, or the challan was cancelled).
function GuestChallanHistory({ list, state, err, pdfBusyId, onPdf, onOpen, heldOf, onRelease, releasingId, canRelease }) {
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
            <div className="hidden md:grid grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_minmax(0,0.9fr)_minmax(9.5rem,auto)] gap-3 px-3 py-2 bg-gray-50 text-[11px] font-semibold text-gray-500">
              <span>Date</span><span>Guest</span><span>Venue</span><span>Truck</span><span className="text-right">Total</span><span>Made by</span><span />
            </div>
            <ul className="divide-y divide-gray-100">
              {rows.map((r) => (
                <li key={r.id} className="grid grid-cols-1 md:grid-cols-[7rem_minmax(0,1.3fr)_minmax(0,1.2fr)_minmax(0,1fr)_6.5rem_minmax(0,0.9fr)_minmax(9.5rem,auto)] gap-x-3 gap-y-1 items-center px-3 py-2.5 text-sm">
                  <span className="tabular-nums text-gray-900 font-semibold">{fmtDay(r.challan_date)}{r.shift ? <span className="block text-xs font-normal text-gray-500">{r.shift}</span> : null}</span>
                  <span className="min-w-0"><span className="block truncate font-semibold text-gray-900">{r.guest || "-"}</span><span className="block text-xs text-gray-500 tabular-nums">{r.phone}</span></span>
                  <span className="min-w-0 truncate text-gray-700">{r.venue || "-"}</span>
                  <span className="min-w-0"><span className="block truncate text-gray-700">{r.vehicle || "-"}</span><span className="block truncate text-xs text-gray-500">{r.driver}</span></span>
                  <span className="md:text-right tabular-nums font-semibold text-gray-900">{inr(r.total)}<span className="block text-xs font-normal text-gray-500">{(Array.isArray(r.lines) ? r.lines.length : 0)} item{(Array.isArray(r.lines) ? r.lines.length : 0) === 1 ? "" : "s"}</span></span>
                  <span className="min-w-0"><span className="block truncate text-gray-700">{r.created_by || "-"}</span><span className="block text-xs text-gray-500">{fmtWhen(r.created_at)}</span></span>
                  <span className="flex items-center gap-1.5 md:justify-end flex-wrap">
                    {(() => {
                      const held = heldOf?.(r.id) || [];
                      if (!held.length) return null;
                      const pcs = held.reduce((t, h) => t + h.qty, 0);
                      return (<>
                        <span className="px-2 h-6 inline-flex items-center rounded-full text-[11px] font-semibold text-amber-800 bg-amber-50 ring-1 ring-amber-200 tabular-nums" title={`Holding ${pcs} piece${pcs === 1 ? "" : "s"} of ${held.length} item${held.length === 1 ? "" : "s"} in inventory`}>🔒 {pcs} blocked</span>
                        {canRelease && <button type="button" onClick={() => onRelease(r)} disabled={!!releasingId} className="px-3 h-8 rounded-full text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 transition-colors disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">{releasingId === r.id ? "Releasing…" : "Release"}</button>}
                      </>);
                    })()}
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

// The words on a row's stock line / a suggestion's right side, from challanStock's kind.
export function stockText(st) {
  if (!st) return null;
  if (st.kind === "oos") return { text: "Out of stock", tone: "bad" };
  if (st.kind === "soldout") return { text: "Sold out", tone: "bad" };
  if (st.kind === "short") return { text: `Only ${st.left} free`, tone: "bad" };
  return { text: `${st.left} free`, tone: "ok" };
}

// blocks: IMS's live { itemId: entries } map; applyBlocksRpc: IMS's locked writer (apply_block_ops); canBlock: Planning edit access.
export default function GuestChallanForm({ open, onClose, inventory = [], eventOrders = [], settings = null, authUser = null, blocks = {}, applyBlocksRpc = null, canBlock = false }) {
  const [guest, setGuest] = useState("");
  const [phone, setPhone] = useState("");
  const [date, setDate] = useState(localToday());
  const [shift, setShift] = useState("");
  // the challan's id: set when one is opened from History (Download then saves over it and moves its holds), or at the first Download
  // (a retry after a failed PDF reuses it, so its holds are replaced, never doubled)
  const [challanId, setChallanId] = useState("");
  const [editing, setEditing] = useState(false);
  const [releasingId, setReleasingId] = useState("");
  const [fvRows, setFvRows] = useState(null);
  const [confirm, confirmDialog] = useConfirm();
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
  // stock kept at Fixed Venues is not free for a guest elsewhere (as in Build)
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    fetchAll("fixed_venues").then((rows) => { if (live && Array.isArray(rows)) setFvRows(rows); }).catch(() => {});
    return () => { live = false; };
  }, [open]);
  const shown = recentGuestChallans(history);

  // item names from inventory, offered as suggestions - any name can still be typed. Two items with one name are told apart by their
  // category ("Gold Chair · Furniture"), so a picked name always points at ONE item - the one its line holds.
  const { names, idOfName, nameOfId } = useMemo(() => {
    const items = (inventory || []).filter((i) => i?.id && String(i?.name || "").trim());
    const count = new Map();
    items.forEach((i) => { const n = String(i.name).trim().toLowerCase(); count.set(n, (count.get(n) || 0) + 1); });
    const idOf = new Map(), nameOf = new Map();
    items.forEach((i) => {
      const n = String(i.name).trim();
      let label = count.get(n.toLowerCase()) > 1 ? `${n} · ${String(i.cat || i.category || i.id).trim()}` : n;
      if (idOf.has(label.toLowerCase())) label = `${n} · ${i.id}`;
      idOf.set(label.toLowerCase(), i.id); nameOf.set(i.id, label);
    });
    return { names: [...nameOf.values()].sort((a, b) => a.localeCompare(b)), idOfName: idOf, nameOfId: nameOf };
  }, [inventory]);
  const itemById = useMemo(() => new Map((inventory || []).map((i) => [i.id, i])), [inventory]);
  // each name's photo - shown beside it in the search list
  const photos = useMemo(() => { const m = new Map(); (inventory || []).forEach((i) => { const n = nameOfId.get(i?.id); const p = itemPhotoOf(i); if (n && p && !m.has(n)) m.set(n, p); }); return m; }, [inventory, nameOfId]);
  const venues = useMemo(() => guestChallanVenues(eventOrders, settings), [eventOrders, settings]);
  const photoOf = (n) => photos.get(n) || "";
  const lines = guestChallanLines(rows);
  const total = lines.reduce((s, l) => s + l.amount, 0);

  // ── stock: what each line can have on this date + shift (lib/ims/guestChallanBlocks) ──
  const fvCfg = useMemo(() => ({ ...(settings || {}), fixedVenues: fvRows ? assembleFixedVenuesFromRows(fvRows) : (settings?.fixedVenues || []) }), [settings, fvRows]);
  const cancelled = useMemo(() => cancelledEventIds(eventOrders), [eventOrders]);
  const detailFor = useMemo(() => { const cache = new Map(); return (d) => { if (!cache.has(d)) cache.set(d, blocksDetailOn(blocks, d, cancelled)); return cache.get(d); }; }, [blocks, cancelled]);
  const hall = String(venue || "").split("›").pop().trim(); // "Manaktala › Alstonia" -> the hall, as Fixed Venues are named
  const freeOf = useCallback((item) => challanFreeOf(item, { detailFor, date, shift, venue: hall, eventOrders, settings: fvCfg, excludeIds: challanId ? [challanId] : [] }),
    [detailFor, date, shift, hall, eventOrders, fvCfg, challanId]);
  const stockReady = !!(date && shift);
  const stock = useMemo(() => (stockReady ? challanStock(rows, inventory, freeOf) : null), [stockReady, rows, inventory, freeOf]);
  const needs = useMemo(() => challanNeeds(rows, inventory), [rows, inventory]);
  const holdsSomething = Object.keys(needs).length > 0;
  // a suggestion's own free count (as if it were the only line) - Sold out / Out of stock show while picking
  const metaOf = useCallback((label) => {
    if (!stockReady) return null;
    const it = itemById.get(idOfName.get(String(label).toLowerCase()));
    if (!it) return null;
    return stockText(challanStock([{ id: "x", itemId: it.id, qty: 1 }], inventory, freeOf).byRow.x);
  }, [stockReady, itemById, idOfName, inventory, freeOf]);
  const shortText = stock?.short?.length
    ? "Not enough stock: " + stock.short.map((x) => `${x.name} (${x.free} free, needs ${x.need})`).join(", ") + ". Lower the qty or pick another item."
    : "";
  const problem = guestChallanProblem({ guest, phone, date, shift, venue, rows, driver, driverPhone, vehicle, senderPhone });
  // guest name, phone (10 digits) and date are mandatory - each shows red once Download was pressed with it missing
  const bad = { guest: tried && !guest.trim(), phone: tried && phone.length !== 10, date: tried && !date, venue: tried && !venue.trim(), driver: tried && !driver.trim(), driverPhone: tried && driverPhone.length !== 10, vehicle: tried && !vehicle.trim(), senderPhone: tried && senderPhone.length !== 10 };
  const req = <span className="text-red-600" aria-hidden="true"> *</span>;
  const ring = (b) => (b ? " ring-red-400 bg-red-50/40" : "");

  const setRow = (id, k, v) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [k]: v, ...(k === "name" ? { itemId: idOfName.get(String(v).trim().toLowerCase()) || "" } : {}) } : r)));
  const removeRow = (id) => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== id) : [blankRow()]));
  const fill = (f) => { setGuest(f.guest); setPhone(f.phone); setDate(f.date || localToday()); setShift(f.shift || ""); setVenue(f.venue); setDriver(f.driver); setDriverPhone(f.driverPhone); setVehicle(f.vehicle); setSenderPhone(f.senderPhone); setRows(f.rows.length ? f.rows.map((r) => ({ ...blankRow(), ...r, qty: String(r.qty), price: String(r.price), itemId: r.itemId || idOfName.get(String(r.name || "").trim().toLowerCase()) || "" })) : [blankRow()]); setErr(""); setTried(false); setSaveNote(""); };
  const reset = () => { setChallanId(""); setEditing(false); setShift(""); setSaveNote(""); setGuest(""); setPhone(""); setDate(localToday()); setVenue(""); setDriver(""); setDriverPhone(""); setVehicle(""); setSenderPhone(""); setRows([blankRow(), blankRow(), blankRow()]); setErr(""); setTried(false); };
  const close = () => { if (!busy) onClose?.(); };

  const download = async () => {
    setTried(true);
    if (problem || busy || shortText) return;
    setBusy(true); setErr("");
    setSaveNote("");
    const form = { guest, phone, date, shift, venue, driver, driverPhone, vehicle, senderPhone, rows };
    const id = challanId || newGuestChallanId();
    if (!challanId) setChallanId(id);
    // 1. hold the stock first, through the same locked check deals use - someone may have booked it since this screen last looked.
    //    Nothing is held / no PDF is made when anything is short.
    const ops = challanBlockOps({ id, date, shift, needs, guest, venue, blocks });
    if (ops.length) {
      if (!applyBlocksRpc || !canBlock) { setErr("Blocking stock needs Planning edit access - ask an admin."); setBusy(false); return; }
      let res;
      try { res = await applyBlocksRpc(ops, { onShort: "reject" }); }
      catch (e) { res = { ok: false, error: e }; }
      if (!res?.ok || res?.error) {
        const sh = shortfallsOf(res);
        setErr(sh.length
          ? "Booked elsewhere just now - not enough free: " + sh.map((x) => `${nameOfId.get(x.item_id) || x.item_id} (${Math.max(0, Math.floor(Number(x.free) || 0))} free, needs ${x.requested})`).join(", ") + ". Nothing was blocked."
          : "Could not block the stock: " + (res?.error?.message || "try again") + ". Nothing was made.");
        setBusy(false); return;
      }
    }
    // 2. the PDF
    try { await downloadGuestChallanPdf({ ...form, userName: authUser?.name || "" }); }
    catch (e) { setErr((e?.message || "Could not make the PDF") + (ops.length ? " - the stock is blocked; press Download again" : " - try again")); setBusy(false); return; }
    // 3. keep it in History (same id when it was opened from there). A failed save never blocks the PDF - it just says so.
    try {
      const saved = await saveGuestChallan(guestChallanRecord(form, authUser?.name || "", id));
      setEditing(true);
      if (saved?.id) setHistory((list) => [saved, ...list.filter((r) => r.id !== saved.id)]);
      setSaveNote("saved");
    } catch (e) { setSaveNote("PDF made, but not saved to History: " + guestChallanErrorText(e)); }
    finally { setBusy(false); }
  };
  // Release: frees everything a challan holds (the guest brought it back early, or it was cancelled). The challan stays in History.
  const release = async (r) => {
    if (releasingId || !applyBlocksRpc) return;
    const held = challanHoldsOf(blocks, r.id);
    const ok = await confirm({ title: `Release ${r.guest || "this guest"}'s blocked stock?`, body: `${held.reduce((t, h) => t + h.qty, 0)} piece(s) of ${held.length} item(s) go back to free stock for ${fmtDay(r.challan_date)}. The challan stays in History.`, confirmLabel: "Release" });
    if (!ok) return;
    setReleasingId(r.id); setHistErr("");
    try {
      const res = await applyBlocksRpc(challanReleaseOps(blocks, r.id));
      if (!res?.ok || res?.error) setHistErr("Could not release: " + (res?.error?.message || "try again"));
    } catch (e) { setHistErr("Could not release: " + (e?.message || "try again")); }
    finally { setReleasingId(""); }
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
      {confirmDialog}
      <div className="space-y-5">
        <div className="flex items-center gap-2" role="tablist" aria-label="Guest challan">
          {[["new", "🧾 New challan"], ["history", `🕘 History${histState === "ok" ? ` (${shown.length})` : ""}`]].map(([k, label]) => (
            <button key={k} type="button" role="tab" aria-selected={view === k} onClick={() => setView(k)}
              className={"px-3.5 h-9 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 " + (view === k ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>{label}</button>
          ))}
        </div>

        {view === "history" ? (
          <GuestChallanHistory list={shown} state={histState} err={histErr} pdfBusyId={pdfBusyId} onPdf={pdfAgain}
            heldOf={(id) => challanHoldsOf(blocks, id)} onRelease={release} releasingId={releasingId} canRelease={!!applyBlocksRpc && canBlock}
            onOpen={(r) => { fill(guestChallanFromRecord(r)); setChallanId(r.id); setEditing(true); setView("new"); }} />
        ) : (<>
        {editing && challanId && (
          <div className="flex items-center gap-3 flex-wrap rounded-lg bg-blue-50 ring-1 ring-blue-200 px-3 py-2 text-sm text-blue-900" role="status">
            <span className="min-w-0">Editing a saved challan - Download saves over it and moves its blocked stock to what this form shows.</span>
            <button type="button" onClick={() => { setChallanId(""); setEditing(false); setSaveNote(""); }}
              className="ml-auto px-3 h-8 rounded-full text-xs font-semibold text-blue-800 bg-white ring-1 ring-blue-200 hover:bg-blue-100 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">Make a new challan from it instead</button>
          </div>
        )}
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

        {/* Shift (owner ask 2026-12-18): the stock is held for this date and shift - the same day is never shared with another booking,
            and the next-day rule (a Dinner hold can't reach a Morning booking the next day) reads it, as for deals */}
        <div>
          <span id="gc-shift" className="block text-xs font-semibold text-gray-600 mb-1">Shift{req}</span>
          <div role="radiogroup" aria-labelledby="gc-shift" aria-invalid={(tried && !shift) || undefined} className={"inline-flex flex-wrap gap-2 rounded-full" + (tried && !shift ? " ring-2 ring-red-300 ring-offset-2" : "")}>
            {GUEST_CHALLAN_SHIFTS.map((sh) => (
              <button key={sh} type="button" role="radio" aria-checked={shift === sh} onClick={() => setShift(sh)}
                className={"px-3.5 h-9 rounded-full text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 " + (shift === sh ? "bg-gray-900 text-white" : "bg-gray-100 text-gray-700 hover:bg-gray-200")}>{sh}</button>
            ))}
          </div>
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
            <div className="hidden sm:grid grid-cols-[2rem_minmax(0,1fr)_6.5rem_6rem_8rem_7rem_2.25rem] gap-2 items-center px-3 py-2 rounded-t-xl bg-gray-50 text-[11px] font-semibold text-gray-500">
              <span>#</span><span>Item name</span><span className="text-right">Available</span><span className="text-right">Qty</span><span className="text-right">Rental price (each)</span><span className="text-right">Amount</span><span />
            </div>
            <ul className="divide-y divide-gray-100">
              {rows.map((r, i) => {
                const amt = (Number(r.qty) || 0) * (Number(r.price) || 0);
                return (
                  <li key={r.id} className="grid grid-cols-[2rem_minmax(0,1fr)_2.25rem] sm:grid-cols-[2rem_minmax(0,1fr)_6.5rem_6rem_8rem_7rem_2.25rem] gap-2 items-center px-3 py-2">
                    <span className="text-xs text-gray-400 tabular-nums">{i + 1}</span>
                    {/* the picked item's photo beside its name (owner ask 2026-12-15); hover = the same photo, big */}
                    <div className="flex items-center gap-2 min-w-0">
                      <RowPhoto src={photoOf(String(r.name || "").trim())} name={r.name} />
                      <div className="flex-1 min-w-0">
                        <ItemNameInput className={cell} names={names} photoOf={photoOf} metaOf={metaOf} value={r.name} onChange={(v) => setRow(r.id, "name", v)} label={`Item name, line ${i + 1}`} />
                        {/* under the name, only what the Available column can't say: a line that holds nothing, the shift still to pick, a short line */}
                        {(() => {
                          if (!String(r.name || "").trim()) return null;
                          if (!r.itemId) return <p className="mt-1 text-[11px] text-gray-400">Not an inventory item - nothing is blocked for it</p>;
                          if (!stockReady) return <p className="mt-1 text-[11px] text-gray-400">{date ? "Pick the shift to see what is free" : "Pick the date to see what is free"}</p>;
                          const st = stock?.byRow?.[r.id];
                          if (st?.kind !== "short") return null;
                          return <p className="mt-1 text-[11px] font-semibold tabular-nums text-red-600">⚠ Only {st.left} free on {fmtDay(date)}, {shift} - this line needs {st.need}</p>;
                        })()}
                      </div>
                    </div>
                    <button type="button" onClick={() => removeRow(r.id)} title="Remove this line" aria-label={`Remove line ${i + 1}`}
                      className="sm:order-last w-9 h-9 rounded-full text-gray-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">×</button>
                    <div className="col-span-3 sm:col-span-1 grid grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)_auto] sm:contents gap-2 pl-10 sm:pl-0">
                      {/* Available (owner ask 2026-12-18: "item ke sath dikha bhi do ki kitne available hai"): free for this line on the date + shift,
                          after the other lines - green when enough, red when short / Sold out / Out of stock */}
                      {(() => {
                        const st = r.itemId && stockReady ? stock?.byRow?.[r.id] : null;
                        if (!st) return <span className="text-right text-sm text-gray-300 self-center" title={!r.itemId ? "Not an inventory item" : "Pick the date and shift to see what is free"}>-</span>;
                        const bad = st.kind !== "ok";
                        const label = st.kind === "oos" ? "Out of stock" : st.kind === "soldout" ? "Sold out" : `${st.left} free`;
                        return (
                          <span className="justify-self-end self-center min-w-0">
                            <span title={`${st.left} free for this line on ${fmtDay(date)}, ${shift}`}
                              className={"inline-flex items-center h-7 px-2.5 rounded-full text-xs font-semibold tabular-nums whitespace-nowrap ring-1 " + (bad ? "bg-red-50 text-red-700 ring-red-200" : "bg-emerald-50 text-emerald-700 ring-emerald-200")}>{label}</span>
                          </span>
                        );
                      })()}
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
        {shortText && <p className="text-sm font-medium text-red-600" role="alert">{shortText}</p>}
        {!shortText && holdsSomething && stockReady && <p className="text-xs text-gray-500">The inventory lines are blocked for {fmtDay(date)}, {shift} when you download - Studio can't book them for that time.</p>}
        {err && <p className="text-sm font-medium text-red-600" role="alert">{err}</p>}
        {saveNote === "saved" && <p className="text-sm font-medium text-emerald-700" role="status">✓ PDF made and saved to History{holdsSomething ? " - stock blocked" : ""}</p>}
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
