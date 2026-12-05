import { useState } from "react";
import { qtyShown } from "../../lib/ims/qtyShown";
import { thumbUrl } from "../../lib/studio/thumb.js";

// The Fabric department's inventory block, folded to what a planner reads: three fabrics (Liza, Velvet,
// Wall Masking), each with its image and total, collapsed by default. Opening one (the one that was open closes) shows the colour(s)
// allocated and a zone-by-zone breakdown — how many units each zone takes, how the fabric is applied there, and the zone's own photo.
// Data comes from lib/ims/fabricGroups.js. `fmt` (₹) is left out on the Site page, where no money is shown: then no amounts at all. When the booking's functions fall on two or more dates (fnDates[fi] = the date of function fi), each
// fabric also shows how much of it is used on each date - a total per date on its card, and one column per date beside every zone.

// A segment colour per zone, shared by the allocation bar and the zone rows so the two read together.
const ZONE_TONES = ["bg-indigo-500", "bg-rose-500", "bg-amber-500", "bg-emerald-500", "bg-sky-500", "bg-violet-500", "bg-orange-500", "bg-teal-500"];
// A fill colour per event-date column (header, each zone row and the "Per date" footer), cycling if
// there are more dates than colours — stable by position (dates is sorted), with a black divider
// between columns, matching the same per-date treatment in the Inventory blocked list
// (DepartmentOpsTab.jsx) — owner ask 2026-12-01 ("same here also"), dates only, not the Total column.
const DATE_COL_TINTS = ["bg-blue-50", "bg-violet-50", "bg-amber-50", "bg-emerald-50", "bg-rose-50"];

// The photo when there is one, else the colour's own swatch (a dynamic fill, so inline), else the emoji.
function Thumb({ photo, hex, emoji, size = 48, onZoom, label }) {
  const box = { width: size, height: size };
  if (photo) {
    return (
      <img src={thumbUrl(photo, size * 2)} loading="lazy" decoding="async" alt={label || ""} style={box}
        onClick={onZoom ? (e) => { e.stopPropagation(); onZoom(photo); } : undefined}
        className={"rounded-lg object-cover border border-gray-200 shrink-0 self-center " + (onZoom ? "cursor-zoom-in" : "")} />
    );
  }
  return (
    <span aria-hidden="true" style={hex ? { ...box, background: hex } : box}
      className={"rounded-lg border border-gray-200 shrink-0 self-center inline-flex items-center justify-center text-lg " + (hex ? "" : "bg-gray-50")}>
      {hex ? "" : emoji}
    </span>
  );
}

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const dayLabel = (d) => { try { return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return d; } };

// One fabric's opened detail: its colours, then where it goes zone by zone.
function FabricDetail({ cur, fmt, onZoom, dates = [], dateOf = () => "" }) {
  // the colour tapped for its details (owner ask 2026-12-05: "inpe click kru toh inki details show ho")
  const [pick, setPick] = useState(null);
  const picked = pick ? cur.colours.find((c) => c.colour === pick) : null;
  const showDates = dates.length > 1;
  // a tapped colour narrows the zone list to the zones that take it (owner ask 2026-12-05); the tone dot keeps each zone's own index
  const hasPicked = (z) => !picked || (z.colours || []).some((c) => c.colour === picked.colour);
  const zoneCount = new Set(cur.zones.map((z) => `${z.fi}|${z.zoneKey}`)).size;
  return (
    <div className="space-y-3 rounded-xl bg-gray-50/60 ring-1 ring-gray-100 p-2.5" role="region" aria-label={`${cur.label} details`}>
      {/* Colour(s) allocated to this fabric, each with its own stock photo. */}
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-1.5">Colour for {cur.label}</div>
        {cur.colours.length ? (
          <div className="flex flex-wrap gap-2">
            {cur.colours.map((c) => (
              <button key={c.colour} type="button" aria-expanded={pick === c.colour} onClick={() => setPick((p) => (p === c.colour ? null : c.colour))}
                className={"flex items-center gap-2 pr-3 rounded-xl ring-1 bg-white p-1.5 text-left cursor-pointer transition-colors hover:bg-gray-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 " + (pick === c.colour ? "ring-2 ring-blue-500" : "ring-gray-200")}>
                <Thumb photo={c.photo} hex={c.hex} emoji={cur.emoji} size={40} label={`${c.colour} ${cur.label}`} />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-gray-900 truncate">{c.colour}</span>
                  <span className="block text-[11px] text-gray-500 tabular-nums">
                    {qtyShown(c.qty, cur.unit)} {cur.unit}{(c.qtyOld > 0 && c.qtyNew > 0) ? ` · ${qtyShown(c.qtyOld, cur.unit)} old + ${qtyShown(c.qtyNew, cur.unit)} new` : (c.qtyNew > 0 ? " · new stock" : "")}
                  </span>
                </span>
                <span aria-hidden="true" className="ml-1 text-[10px] text-gray-400">{pick === c.colour ? "▴" : "▾"}</span>
              </button>
            ))}
          </div>
        ) : cur.standingOnly ? (
          <div className="text-[12px] text-gray-500">Every zone is on ♻ Repeat — this fabric is already standing, so nothing new is pulled from stock. Each zone's colour is below.</div>
        ) : (
          <div className="text-[12px] text-gray-500">No colour has been picked for this fabric yet — it is chosen in Deal Check, under Fabric allocation.</div>
        )}
        {picked && (() => {
          const stockAll = r2((picked.stockOld || 0) + (picked.stockNew || 0));
          const after = r2(stockAll - (picked.qty || 0));
          return (
            <div className="mt-2 rounded-xl bg-white ring-1 ring-blue-200 p-3 flex flex-col sm:flex-row gap-3" role="region" aria-label={`${picked.colour} ${cur.label} details`}>
              {picked.photo ? (
                <button type="button" onClick={onZoom ? () => onZoom(picked.photo) : undefined} className={"shrink-0 self-start rounded-lg overflow-hidden " + (onZoom ? "cursor-zoom-in" : "cursor-default")} aria-label={`${picked.colour} photo, larger`}>
                  <img src={thumbUrl(picked.photo, 240)} alt={`${picked.colour} ${cur.label}`} loading="lazy" decoding="async" className="w-28 h-28 object-cover border border-gray-200 rounded-lg" />
                </button>
              ) : <Thumb hex={picked.hex} emoji={cur.emoji} size={112} label={picked.colour} />}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-[15px] font-semibold text-gray-900">{picked.colour} <span className="text-[12px] font-normal text-gray-500">{cur.label}</span></div>
                  <button type="button" onClick={() => setPick(null)} className="shrink-0 text-[11px] font-semibold text-gray-500 hover:text-gray-800 px-2 py-1 rounded-md hover:bg-gray-100">Close</button>
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Needed</div>
                    <div className="text-sm font-bold text-gray-900 tabular-nums">{qtyShown(picked.qty, cur.unit)} {cur.unit}</div>
                    {(picked.qtyOld > 0 || picked.qtyNew > 0) && <div className="text-[10.5px] text-gray-500 tabular-nums">{qtyShown(picked.qtyOld || 0, cur.unit)} old · {qtyShown(picked.qtyNew || 0, cur.unit)} new</div>}
                  </div>
                  <div className="rounded-lg bg-gray-50 px-2 py-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">In Fabric Stock</div>
                    <div className="text-sm font-bold text-gray-900 tabular-nums">{picked.inStock ? `${qtyShown(stockAll, cur.unit)} ${cur.unit}` : "—"}</div>
                    {picked.inStock && picked.stockNew > 0 && <div className="text-[10.5px] text-gray-500 tabular-nums">{qtyShown(picked.stockOld || 0, cur.unit)} old · {qtyShown(picked.stockNew, cur.unit)} new</div>}
                  </div>
                  <div className={"rounded-lg px-2 py-1.5 " + (!picked.inStock || after < 0 ? "bg-red-50" : "bg-emerald-50")}>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">After this event</div>
                    <div className={"text-sm font-bold tabular-nums " + (!picked.inStock || after < 0 ? "text-red-700" : "text-emerald-700")}>{picked.inStock ? `${qtyShown(after, cur.unit)} ${cur.unit}` : "Not in stock"}</div>
                  </div>
                </div>
                <p className="text-[10.5px] text-gray-400">Stock is the whole Fabric Stock for this colour, before other events on the same dates.</p>
              </div>
            </div>
          );
        })()}
      </div>

      {/* Where it goes: one stacked bar for the split, then a row per zone. */}
      <div>
        <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-1.5">
          {qtyShown(cur.qty, cur.unit)} {cur.unit} across {zoneCount} zone{zoneCount === 1 ? "" : "s"}
          {/* why the card's figure differs from the zones' total - said by its cause */}
          {cur.standingQty > 0 && <span className="normal-case tracking-normal font-medium"> · {qtyShown(cur.standingQty, cur.unit)} {cur.unit} already standing (♻ Repeat)</span>}
          {!cur.standingOnly && cur.pullQty != null && qtyShown(cur.pullQty, cur.unit) !== qtyShown(cur.qty, cur.unit) && (
            <span className="normal-case tracking-normal font-medium"> · {qtyShown(cur.pullQty, cur.unit)} {cur.unit} to pull{cur.roundedUp && qtyShown(cur.pullQty, cur.unit) !== qtyShown(cur.freshQty, cur.unit) ? " - each colour rounded up" : ""}</span>
          )}
        </div>
        {cur.colours.length > 1 && cur.zones.some((z) => !(z.colours?.length)) && (
          <p className="text-[11px] text-gray-400 mb-1.5">Which colour goes in which zone shows once this event is synced again from Deal Check.</p>
        )}
        <div className="flex h-2.5 rounded-full overflow-hidden bg-gray-100" role="img"
          aria-label={cur.zones.map((z) => `${z.name} ${qtyShown(z.qty, cur.unit)} ${cur.unit}`).join(", ")}>
          {cur.zones.map((z, i) => (
            <span key={`${z.fi}|${z.zoneKey}|${z.name}`} className={ZONE_TONES[i % ZONE_TONES.length]}
              style={{ width: `${cur.qty > 0 ? (z.qty / cur.qty) * 100 : 0}%` }} title={`${z.name} · ${qtyShown(z.qty, cur.unit)} ${cur.unit}`} />
          ))}
        </div>
        {picked && (
          <div className="mt-2 flex items-center gap-2 text-[12px] text-blue-800 bg-blue-50 rounded-lg px-2.5 py-1.5">
            <span className="min-w-0 flex-1">Showing only zones with <b>{picked.colour}</b></span>
            <button type="button" onClick={() => setPick(null)} className="shrink-0 font-semibold text-blue-700 hover:text-blue-900 px-2 py-0.5 rounded-md hover:bg-blue-100">Show all</button>
          </div>
        )}
        {showDates && (
          // sticky top-[61px], not top-0: IMS's own app bar (IMS.jsx) is itself `sticky top-0 z-40` —
          // at top-0 this header would stick at the exact same spot and lose to it (lower z-index),
          // the same collision already fixed on the Inventory blocked list's own header
          // (DepartmentOpsTab.jsx, owner report 2026-12-01). Solid background + a touch of shadow so
          // it reads as a header once stuck, not a translucent row the zone cards show through.
          <div className="hidden sm:flex items-stretch gap-2.5 mt-2 px-2 py-1 sticky top-[61px] z-10 bg-white shadow-sm text-[11px] font-bold uppercase tracking-[0.06em] text-gray-700">
            <span className="flex-1" />
            {/* Each date column carries its own colour fill + black divider, header through every
                zone row and the "Per date" footer (owner ask 2026-12-01: "same here also", dates
                only, not Total). */}
            {dates.map((d, i) => <span key={d} className={"w-16 text-right flex flex-col justify-center -my-1 px-1.5 border-l border-black " + DATE_COL_TINTS[i % DATE_COL_TINTS.length]}>{dayLabel(d)}</span>)}
            <span className="w-24 text-right self-center">Total</span>
          </div>
        )}
        <div className={showDates ? "mt-1 space-y-1.5" : "mt-2 space-y-1.5"}>
          {(() => {
            // ── GROUPED BY FUNCTION, NOT ONE INTERLEAVED LIST ──
            // "All functions" folds every function's zones into one biggest-first list - Centrelounge
            // (Cocktail), Entry & Passage (Wedding), Centrelounge (Wedding), Entry & Passage
            // (Cocktail), ... - reading as one random-looking list instead of "this function's zones,
            // then that function's" (owner ask 2026-12-01). fnLabel is only ever set when zones span
            // more than one function (fabricGroups.js), so grouping only kicks in exactly when there's
            // more than one function to tell apart; a single-function view is unaffected.
            const renderZone = (z, i) => {
              const share = cur.qty > 0 ? Math.round((z.qty / cur.qty) * 100) : 0;
              return (
                <div key={`${z.fi}|${z.zoneKey}|${z.name}`} className="flex items-stretch gap-2.5 rounded-xl ring-1 ring-gray-100 bg-white p-2 overflow-hidden">
                  <Thumb photo={z.photo} emoji="📍" size={48} onZoom={onZoom} label={`${z.name} photo`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span aria-hidden="true" className={"shrink-0 w-2 h-2 rounded-full " + ZONE_TONES[i % ZONE_TONES.length]} />
                      <span className="min-w-0 text-sm font-semibold text-gray-900 break-words">{z.name}</span>
                      {z.fnLabel && <span className="text-[11px] text-gray-400 truncate">· {z.fnLabel}</span>}
                      {z.tier && <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">{z.tier} stock</span>}
                      {z.standing && <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700" title="Repeat zone: this fabric is already standing - nothing new is pulled from stock">♻ Repeat<span className="hidden sm:inline"> · standing</span></span>}
                      {/* ♻ Repeat in Build but nothing was set up at the venue just before: new fabric is pulled (lib/repeatGuard) - still marked */}
                      {z.repeatLoaded && <span className="shrink-0 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-100 text-amber-800" title="Set to Repeat in Build, but nothing was set up at this venue just before - new fabric is pulled">♻ Repeat<span className="hidden sm:inline"> · loaded</span></span>}
                    </div>
                    <div className="text-[12px] text-gray-500 mt-0.5">{z.application || "—"}</div>
                    {z.dims && <div className="text-[12px] text-gray-700 mt-0.5 tabular-nums"><span className="text-gray-400">Truss </span>{z.dims}</div>}
                    {!z.colours?.length && cur.colours.length > 1 && z.fi != null && <div className="text-[12px] text-gray-400 mt-0.5">Colour: not recorded for this zone yet - sync the event from Deal Check</div>}
                    {/* the colour(s) this zone's fabric goes in: a square of the colour's own photo (tap to see it large), its name and how much */}
                    {z.colours?.length > 0 && (
                      <div className="flex flex-wrap gap-x-3 gap-y-1.5 mt-1.5">
                        {z.colours.map((c) => (
                          <div key={c.colour} className="flex items-center gap-1.5 min-w-0">
                            <Thumb photo={c.photo} hex={c.hex} emoji={cur.emoji} size={28} onZoom={onZoom} label={`${c.colour} ${cur.label}`} />
                            <span className="text-[12px] text-gray-700 truncate"><span className="font-semibold">{c.colour}</span><span className="text-gray-400 tabular-nums"> · {qtyShown(r2(c.qty), cur.unit)} {cur.unit}</span></span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  {showDates && dates.map((d, di) => (
                    <div key={d} className={"hidden sm:flex flex-col justify-center shrink-0 w-16 text-right tabular-nums -my-2 px-1.5 border-l border-black " + DATE_COL_TINTS[di % DATE_COL_TINTS.length]} title={`${dayLabel(d)}${z.fnLabel ? " · " + z.fnLabel : ""}`}>
                      {dateOf(z) === d ? <span className="text-sm font-semibold text-gray-700">{r2(z.qty)}</span> : <span className="text-sm text-gray-300">—</span>}
                    </div>
                  ))}
                  <div className={"shrink-0 text-right tabular-nums self-center " + (showDates ? "sm:w-24" : "")}>
                    {showDates && dateOf(z) && <div className="sm:hidden text-[11px] text-gray-400">{dayLabel(dateOf(z))}</div>}
                    <div className="text-sm font-bold text-gray-900">{qtyShown(z.qty, cur.unit)} {cur.unit}</div>
                    <div className="text-[11px] text-gray-400">{share}%{fmt && z.amount > 0 ? ` · ${fmt(z.amount)}` : ""}</div>
                  </div>
                </div>
              );
            };
            const byFn = cur.zones.every((z) => z.fnLabel) && new Set(cur.zones.map((z) => z.fi)).size > 1;
            const shown = cur.zones.map((z, i) => [z, i]).filter(([z]) => hasPicked(z));
            if (picked && !shown.length) return <div className="text-[12px] text-gray-400 px-1">No zone has {picked.colour} recorded yet - sync the event from Deal Check.</div>;
            if (!byFn) return shown.map(([z, i]) => renderZone(z, i));
            const groups = new Map();
            shown.forEach(([z, i]) => {
              if (!groups.has(z.fi)) groups.set(z.fi, { fi: z.fi, fnLabel: z.fnLabel, date: dateOf(z), items: [] });
              groups.get(z.fi).items.push([z, i]);
            });
            return [...groups.values()].sort((a, b) => (a.fi ?? 0) - (b.fi ?? 0)).map((g) => (
              <div key={g.fi} className="space-y-1.5">
                <div className="text-[13px] font-bold uppercase tracking-[0.05em] text-indigo-700 bg-indigo-50 rounded-lg px-2.5 py-1 inline-block">
                  {g.fnLabel}{g.date ? ` · ${dayLabel(g.date)}` : ""}
                </div>
                {g.items.map(([z, i]) => renderZone(z, i))}
              </div>
            ));
          })()}
          {showDates && (
            <div className="hidden sm:flex items-stretch gap-2.5 rounded-xl bg-white ring-1 ring-gray-100 px-2 py-1.5 overflow-hidden">
              <span className="flex-1 text-[12px] font-semibold text-gray-600 self-center">Per date{picked ? ` · ${picked.colour}` : ""}</span>
              {dates.map((d, i) => <span key={d} className={"w-16 text-right text-sm font-bold text-gray-900 tabular-nums flex flex-col justify-center -my-1.5 px-1.5 border-l border-black " + DATE_COL_TINTS[i % DATE_COL_TINTS.length]}>{r2(cur.zones.filter((z) => dateOf(z) === d && hasPicked(z)).reduce((a, z) => a + (picked ? Number((z.colours || []).find((c) => c.colour === picked.colour)?.qty) || 0 : z.qty), 0)) || "—"}</span>)}
              <span className="w-24 text-right text-sm font-bold text-gray-900 tabular-nums self-center">{qtyShown(picked ? r2(cur.zones.reduce((a, z) => a + (Number((z.colours || []).find((c) => c.colour === picked.colour)?.qty) || 0), 0)) : cur.qty, cur.unit)} {cur.unit}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function FabricBlock({ groups, fmt, onZoom, fnDates }) {
  // The fabric whose detail is open — none at first; opening one closes the one that was open, and tapping the open one closes it.
  const [open, setOpen] = useState(() => new Set());
  if (!groups || !groups.length) return null;
  // the dates fabric is used on (only worth showing from two dates up), and a zone's date through its function
  const dateOf = (z) => (z.fi != null && fnDates ? String(fnDates[z.fi] || "").slice(0, 10) : "");
  const dates = [...new Set(groups.flatMap((g) => g.zones.map(dateOf)).filter(Boolean))].sort();
  const toggle = (key) => setOpen((prev) => (prev.has(key) ? new Set() : new Set([key])));

  return (
    <div className="rounded-xl bg-white ring-1 ring-gray-100 shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-2.5 space-y-3">
      {/* The fabrics, folded. Tap one to open or close its colours and zones. */}
      <div className="grid gap-2 sm:grid-cols-3 items-start">
        {groups.map((g) => {
          const on = open.has(g.key);
          return (
            <div key={g.key} className="space-y-2">
              <button type="button" onClick={() => toggle(g.key)} aria-expanded={on}
                className={"w-full flex items-center gap-2.5 p-2 rounded-xl text-left ring-1 transition-colors cursor-pointer " + (on ? "ring-indigo-400 bg-indigo-50" : "ring-gray-200 bg-white hover:bg-gray-50")}>
                <Thumb photo={g.photo} hex={g.hex} emoji={g.emoji} size={52} label={g.label} />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-gray-900 truncate">{g.label}</span>
                  <span className="block text-[11px] text-gray-500 truncate">{g.colourText}</span>
                  {/* The card's figure is always what is pulled from stock (new fabric only). When every zone is on ♻ Repeat that is 0 -
                      the standing fabric is said beside it, as the curtains' card leaves its Repeat zones out (owner report 2026-11-27:
                      Wall Masking all on Repeat still read "7 pcs" to send). */}
                  <span className="block text-[13px] font-bold text-gray-900 tabular-nums">
                    {qtyShown(g.standingOnly ? 0 : (g.pullQty ?? g.qty), g.unit)} {g.unit}
                    {g.standingOnly && <span className="font-medium text-emerald-700"> · {qtyShown(g.qty, g.unit)} {g.unit} standing (♻ Repeat)</span>}
                    {fmt && <span className="font-medium text-gray-400"> · {fmt(g.amount)}</span>}
                  </span>
                  {dates.length > 1 && (
                    <span className="block text-[11px] text-gray-500 tabular-nums truncate" title={dates.map((d) => `${dayLabel(d)}: ${qtyShown(r2(g.zones.filter((z) => dateOf(z) === d).reduce((a, z) => a + z.qty, 0)), g.unit)} ${g.unit}`).join("  ·  ")}>
                      {dates.map((d) => `${dayLabel(d)} ${qtyShown(r2(g.zones.filter((z) => dateOf(z) === d).reduce((a, z) => a + z.qty, 0)), g.unit)}`).join(" · ")} {g.unit}
                    </span>
                  )}
                </span>
                <span aria-hidden="true" className={"shrink-0 text-gray-400 transition-transform duration-150 " + (on ? "rotate-180" : "")}>
                  <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M3.5 5 L7 8.5 L10.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                </span>
              </button>
            </div>
          );
        })}
      </div>

      {/* The opened fabrics' details, one after another under the row of cards. */}
      {groups.filter((g) => open.has(g.key)).map((g) => <FabricDetail key={g.key} cur={g} fmt={fmt} onZoom={onZoom} dates={dates} dateOf={dateOf} />)}
    </div>
  );
}
