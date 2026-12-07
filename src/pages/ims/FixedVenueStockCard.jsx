import { useEffect, useState } from "react";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { fixedVenueFor } from "../../lib/ims/fixedVenues";

// Read-only: what stands permanently at each Fixed Venue, for THIS department (owner ask 2026-11-02) - so a department's crew knows what is
// already at a venue and is not to be loaded. Read from Settings → Fixed Venues (the only place it is edited); an item belongs to the
// department its inventory category maps to. Folded by default; opened, one small card per venue (the open event's venue first and marked), and a card opens that venue's list.
// qty = the venue's discounted standing qty + its full-rate standing qty (both are physically there).
const ring = " focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400";
const standingOf = (it) => (Number(it?.qty) || 0) + (Number(it?.fullQty) || 0);
const photoOf = (inv) => (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || inv?.img || "";

// dept: one department's items - or null / "all" for every department's, each tagged with its department (the Site page, owner ask
//   2026-12-07: "site supervisor ko jo venue assign hoga usse uss venue ke fixed item dikhenge jese planning mai dept heads ko dikhte hai")
// onlyVenues: venue names to show (a supervisor's own venues); null = every venue;  title: the header's words
export default function FixedVenueStockCard({ fixedVenues, inventory, dept, catToDept, settings, eventVenue, onZoom, onlyVenues = null, title = "📌 Fixed at venues", className = "mb-4" }) {
  const allDepts = !dept || dept === "all";
  const only = Array.isArray(onlyVenues) ? new Set(onlyVenues.map((n) => String(n || "").trim().toLowerCase())) : null;
  const invById = new Map((inventory || []).map((i) => [String(i.id), i]));
  const here = fixedVenueFor(settings, eventVenue)?.name || "";
  const venues = (Array.isArray(fixedVenues) ? fixedVenues : [])
    .map((v) => ({
      name: v?.name || "",
      items: (v?.items || [])
        .map((it) => { const inv = invById.get(String(it?.invId)); return { inv, qty: standingOf(it), dept: inv ? catToDept(inv.category || inv.cat) : "" }; })
        .filter(({ inv, qty, dept: d }) => inv && qty > 0 && (allDepts || d === dept))
        .sort((a, b) => String(a.inv.name).localeCompare(String(b.inv.name))),
    }))
    .filter((v) => v.name && v.items.length && (!only || only.has(v.name.trim().toLowerCase())))
    .sort((a, b) => (b.name === here) - (a.name === here) || a.name.localeCompare(b.name));
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(null); // the venue whose list is open in the popup
  // Esc closes the popup, like the app's other dialogs.
  useEffect(() => {
    if (!shown) return undefined;
    const onKey = (e) => { if (e.key === "Escape") setShown(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [shown]);
  if (!venues.length) return null;
  const total = venues.reduce((sum, v) => sum + v.items.length, 0);
  const venueShown = shown ? venues.find((v) => v.name === shown) : null;

  return (
    <div className={"rounded-xl border border-gray-200 bg-white shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_12px_-2px_rgba(16,24,40,0.10)] transition-[transform,box-shadow] duration-200 ease-out " + (open ? "" : "hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_14px_28px_-8px_rgba(16,24,40,0.22)] active:translate-y-0 active:shadow-[0_1px_2px_rgba(16,24,40,0.08)] motion-reduce:transform-none ") + className}>
      {/* Folded by default: a header line with the totals; opening it shows one small card per venue, and a card opens that venue's list. */}
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="group w-full flex items-center gap-3 px-4 py-3 text-left cursor-pointer hover:bg-gray-50 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
        {/* the title on its own line, the counts and "this venue" under it - on a phone they wrapped into a ragged block (owner report 2026-12-07) */}
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] font-semibold text-[#1A1A2E]">{title}</span>
          <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[13px] text-gray-500 tabular-nums">{`${total} ${total === 1 ? "item" : "items"} · ${venues.length} ${venues.length === 1 ? "venue" : "venues"}`}</span>
            {here && venues.some((v) => v.name === here) && <span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{here}{": "}{venues.find((v) => v.name === here).items.length}{" here"}</span>}
          </span>
        </span>
        <svg width="14" height="14" viewBox="0 0 15 15" fill="none" aria-hidden="true" className={"shrink-0 text-gray-400 transition-transform duration-200 group-hover:text-gray-600 " + (open ? "rotate-90" : "group-hover:translate-x-0.5 motion-reduce:transform-none")}>
          <path d="M5.5 3.5 L10 7.5 L5.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {open && (
        <div className="px-4 pb-4">
          <div className="text-[13px] text-gray-500 leading-relaxed mb-3">Standing permanently at these venues - already there, not to be loaded. Tap a venue for its list. Set in Settings → Fixed Venues.</div>
          <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {venues.map((v) => (
              <button type="button" key={v.name} onClick={() => setShown(v.name)}
                className={"text-left rounded-lg border p-3 cursor-pointer shadow-[0_1px_2px_rgba(16,24,40,0.05),0_3px_8px_-2px_rgba(16,24,40,0.10)] transition-[transform,box-shadow,background-color] duration-200 ease-out hover:-translate-y-1 hover:shadow-[0_2px_4px_rgba(16,24,40,0.06),0_16px_30px_-10px_rgba(16,24,40,0.25)] active:translate-y-0 active:shadow-[0_1px_2px_rgba(16,24,40,0.08)] motion-reduce:transform-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 " + (v.name === here ? "border-emerald-300 bg-emerald-50/40 hover:bg-emerald-50" : "border-gray-200 bg-white hover:bg-gray-50")}>
                <div className="flex items-center gap-2">
                  <span className="text-[15px] font-semibold text-[#1A1A2E] truncate">{v.name}</span>
                  <span className="ml-auto shrink-0 text-[13px] text-gray-500 tabular-nums">{`${v.items.length} ${v.items.length === 1 ? "item" : "items"}`}</span>
                </div>
                {v.name === here && <div className="mt-1"><span className="text-[12px] font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">This event's venue</span></div>}
                <div className="flex gap-1.5 mt-2.5">
                  {v.items.slice(0, 5).map(({ inv }) => { const ph = photoOf(inv); return ph
                    ? <img key={inv.id} src={thumbUrl(ph, 80)} loading="lazy" decoding="async" alt="" className="w-10 h-10 rounded-md object-cover border border-gray-200" />
                    : <span key={inv.id} className="w-10 h-10 rounded-md bg-gray-100" />; })}
                  {v.items.length > 5 && <span className="w-10 h-10 rounded-md bg-gray-100 text-[12px] font-semibold text-gray-500 flex items-center justify-center">+{v.items.length - 5}</span>}
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
      {venueShown && (
        <div className="fixed inset-0 z-[9000] bg-black/50 flex items-center justify-center p-4" onClick={() => setShown(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-2xl max-h-[88vh] flex flex-col" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label={venueShown.name}>
            <div className="flex items-center gap-2.5 px-5 py-4 border-b border-gray-100">
              <span className="text-[18px] font-semibold text-[#1A1A2E]">📌 {venueShown.name}</span>
              {venueShown.name === here && <span className="text-[12.5px] font-semibold px-2 py-0.5 rounded bg-emerald-100 text-emerald-700">This event's venue</span>}
              <span className="text-[14px] text-gray-500">{`${venueShown.items.length} ${venueShown.items.length === 1 ? "item" : "items"}`}</span>
              <button type="button" onClick={() => setShown(null)} aria-label="Close" className="ml-auto -mr-2 w-10 h-10 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 text-[22px] leading-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">×</button>
            </div>
            <div className="px-5 py-3 overflow-y-auto flex flex-col divide-y divide-gray-100">
              {venueShown.items.map(({ inv, qty, dept: d }) => {
                    const ph = photoOf(inv);
                    return (
                      <div key={inv.id} className="flex items-center gap-3.5 py-2.5">
                        {ph
                          ? onZoom
                            ? <button type="button" onClick={() => onZoom(ph)} aria-label={`Enlarge ${inv.name}`} className={"shrink-0 rounded-md cursor-zoom-in" + ring}>
                                <img src={thumbUrl(ph, 112)} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-200" />
                              </button>
                            : <img src={thumbUrl(ph, 112)} loading="lazy" decoding="async" alt="" className="w-14 h-14 rounded-lg object-cover border border-gray-200 shrink-0" />
                          : <span className="w-14 h-14 rounded-lg bg-gray-100 shrink-0" />}
                        <span className="flex-1 min-w-0 text-[16px] font-medium text-[#1A1A2E] leading-snug">{inv.name}{allDepts && d ? <span className="block text-[13px] font-normal text-gray-500">{d}</span> : null}</span>
                        <span className="text-[17px] font-bold text-gray-800 tabular-nums whitespace-nowrap">×{qty}{inv.unit ? <span className="ml-1 text-[13px] font-normal text-gray-500">{inv.unit}</span> : null}</span>
                      </div>
                    );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
