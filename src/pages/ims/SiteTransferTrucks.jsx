import { useState } from "react";
import { createPortal } from "react-dom";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { phone10 } from "../../lib/ims/helpers";
import { DraftInput } from "../../components/ui";
import { FLAG_REASONS } from "../../lib/ims/receiving";
import { downloadTransferChallanPdf } from "../../lib/ims/transferChallanPdf";
import { transferTrucksOf, transferReceiptOf, trucksToSite, truckLines, newTransferTruck, addTransferTruck, removeTransferTruck, dispatchTransferTruck, printTransferChallan, setTransferTruckDetails, truckMissing, siteLoadRows, loadOnTransferTruck } from "../../lib/ims/transferTrucks";

const CARD = "bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden";
const stamp = (ms) => { try { return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
const QTY_BOX = "shrink-0 w-16 h-10 rounded-lg px-2 text-base text-center font-semibold tabular-nums placeholder:font-normal focus:outline-none focus:ring-2 disabled:opacity-60 disabled:cursor-not-allowed";
const X_ICON = <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>;

function Photo({ src, onZoom }) {
  return src
    ? <img src={thumbUrl(src, 48)} loading="lazy" decoding="async" alt="" onClick={() => onZoom && onZoom(src)} className="w-12 h-12 rounded-lg object-cover cursor-zoom-in shrink-0" onError={(e) => { e.target.style.display = "none"; }} />
    : <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-base shrink-0">📦</div>;
}

// The Site page's 🔁 Dismantle → a transfer site's tab: the trucks carrying this event's stock to that site, loaded the way a department
// head loads a truck in Dept Ops → Trucks (owner ask 2026-12-07: "loading ka same dikhao jese dept head krte hai"). + Add truck makes a
// truck card; pick it from the fleet (or type it); every item going to this site, from every department, is a row on it with
// "X of Y loaded" and an on-this-truck box (capped at what is still to go; the amber + box takes extra pieces once it is all loaded);
// Print challan, Dispatch - the receiving site's Receiving then shows it.
//   sel: the sending event order;  toEventId / toLabel: the site;  deptLists: [{ d, items, deptData }]
//   writeSel(fn): fn(eo) → eo;  writeDept(dept, fn): fn(deptData, eo) → a patch for eo.deptOps[dept] or null (the caller gates who may)
//   fleet: our own trucks [{ id, vehicle, driver, phone }];  confirm(opts) → Promise<boolean>;  onZoom(photo)
export default function SiteTransferTrucks({ sel, toEventId, toLabel, deptLists = [], eventOrders = [], fleet = [], canEdit, writeSel, writeDept, confirm, authUser, onZoom: onZoomProp }) {
  const [openId, setOpenId] = useState(null);
  const [othersOpen, setOthersOpen] = useState({}); // per truck: the items no department planned for this site, opened

  const [zoomed, setZoomed] = useState(null);
  const onZoom = onZoomProp || setZoomed;
  const trucks = trucksToSite(sel, toEventId);
  const loading = trucks.filter((t) => t.status !== "dispatched");
  const sent = trucks.filter((t) => t.status === "dispatched");
  const toEo = (eventOrders || []).find((e) => e.id === toEventId) || null;
  const by = authUser?.name || "—";
  // every item: what the departments planned for this site, and (unplanned) the rest still at the venue - a next-day site with no
  // plan of its own can be loaded straight from here (owner ask 2026-12-07)
  const allRows = siteLoadRows(deptLists, toEventId, { eventOrders, anyItem: true });
  const rows = allRows.filter((r) => !r.unplanned);
  const otherRows = allRows.filter((r) => r.unplanned);
  const leftRows = rows.filter((r) => r.left > 0);
  // the truck open: the one tapped, else the newest still loading
  // (openId "" = the person shut it)
  const openTruck = openId === "" ? null : trucks.find((t) => t.id === openId) ? openId : (loading[loading.length - 1]?.id || null);

  const addTruck = () => {
    const t = newTransferTruck({ toEventId, toEventName: toEo?.clientName || toLabel, by });
    writeSel((e) => addTransferTruck(e, t));
    setOpenId(t.id);
  };
  const setDetails = (t, patch) => writeSel((e) => setTransferTruckDetails(e, t.id, patch));
  const setLoad = (r, t, val, extra = false) => {
    const items = deptLists.find((x) => x.d === r.dept)?.items || [];
    writeDept(r.dept, (deptData, e) => {
      const mv = loadOnTransferTruck({ eo: e, dept: r.dept, items, toEventId, truckId: t.id, itemKey: r.itemKey, qty: val, extra, eventOrders, by, anyItem: true });
      return mv ? { movements: mv } : null;
    });
  };
  const dispatch = async (t, lines) => {
    const pcs = lines.reduce((s, l) => s + l.qty, 0);
    const body = (
      <span className="block space-y-2">
        <span className="block rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2 text-gray-800">
          <span className="block text-sm font-semibold tabular-nums text-gray-900">🚚 <span data-no-hi>{t.vehicle || "-"}</span></span>
          <span className="block text-xs capitalize">{String(t.driver || "-").toLowerCase()}{t.phone ? <span className="normal-case tabular-nums"> · 📞 <span data-no-hi>{t.phone}</span></span> : null}</span>
          <span className="block mt-1 text-xs text-gray-600 tabular-nums">{lines.length} line{lines.length === 1 ? "" : "s"} · {pcs} pc</span>
        </span>
        <span className="block">{toLabel}&apos;s site supervisor sees it under Receiving, with its challan.</span>
      </span>
    );
    if (await confirm({ title: `Dispatch this truck to ${toLabel}?`, body, confirmLabel: "Dispatch", danger: false })) writeSel((e) => dispatchTransferTruck(e, t.id, by));
  };

  const truckCard = (t, n) => {
    const lines = truckLines(sel, t.id);
    const pcs = lines.reduce((s, l) => s + l.qty, 0);
    const isSent = t.status === "dispatched";
    const missing = truckMissing(t);
    const locked = isSent || !canEdit || missing.length > 0;
    const open = openTruck === t.id;
    // a loading truck lists what still has to go and what is on it; a dispatched one only what it carried
    const visible = rows.filter((r) => { const b = r.byTruck[t.id]; return (b && (b.qty > 0 || b.extra > 0)) || (!isSent && r.left > 0); });
    return (
      <div key={t.id} className={"rounded-xl ring-1 p-3 space-y-2.5 " + (open ? "ring-blue-200" : "ring-gray-200")}>
        <div className="flex items-start justify-between gap-2">
          <button type="button" onClick={() => setOpenId(open ? "" : t.id)} aria-expanded={open} className="min-w-0 flex-1 text-left cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">
            <div className="flex items-center gap-2 min-w-0">
              <span aria-hidden="true" className={"shrink-0 text-gray-400 transition-transform duration-150 " + (open ? "rotate-90" : "")}>
                <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M5 3.5 L8.5 7 L5 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </span>
              <span className="text-[15px] font-semibold text-gray-900 shrink-0">Truck {n}</span>
              <span className="min-w-0 truncate text-[14px] text-gray-600" data-no-hi>{[t.vehicle, t.driver].filter(Boolean).join(" · ") || "no vehicle yet"}</span>
              {missing.length > 0 && !isSent && <span className="shrink-0 ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 ring-1 ring-red-200">Details needed</span>}
            </div>
            <div className="mt-1.5 pl-5 flex items-center gap-2 flex-wrap">
              <span className={"shrink-0 text-[12px] font-bold px-2 py-0.5 rounded ring-1 " + (isSent ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-amber-50 text-amber-700 ring-amber-200")}>{isSent ? `Dispatched${t.serial ? " · #" + t.serial : ""}` : "Loading"}</span>
              <span className="text-[13px] text-gray-600 tabular-nums">{lines.length ? `${lines.length} item${lines.length === 1 ? "" : "s"} · ${pcs} pc on it` : "nothing on it yet"}</span>
              {isSent && <span className="text-[13px] text-gray-500">{t.dispatchedBy || "—"}{t.dispatchedAt ? ` · ${stamp(t.dispatchedAt)}` : ""}</span>}
              {t.phone && <span className="text-[13px] text-gray-600 tabular-nums">📞 <span data-no-hi>{t.phone}</span></span>}
            </div>
          </button>
          {canEdit && !isSent && (
            <button type="button" onClick={() => writeSel((e) => removeTransferTruck(e, t.id))} disabled={lines.length > 0}
              aria-label={`Remove truck ${n}`} title={lines.length ? "Loaded - can't be removed" : "Remove truck"}
              className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-300 disabled:cursor-not-allowed transition-colors">{X_ICON}</button>
          )}
        </div>
        {open && (<>
          {/* the truck's details: picked from our fleet or typed while nothing is on it; locked once loaded (only an empty phone fills) */}
          {!isSent && canEdit && (lines.length > 0 ? (
            <div className="rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2.5">
              <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm">
                <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900 tabular-nums"><span aria-hidden="true">🔒</span><span data-no-hi>{t.vehicle}</span></span>
                <span className="text-gray-700 capitalize">{String(t.driver || "").toLowerCase()}</span>
                {String(t.phone || "").trim()
                  ? <a href={"tel:" + t.phone} className="text-emerald-700 font-semibold tabular-nums hover:underline">📞 <span data-no-hi>{t.phone}</span></a>
                  : <DraftInput value="" delay={600} onCommit={(v) => { const p = phone10(v); if (p.length === 10) setDetails(t, { phone: p }); }} inputMode="numeric" maxLength={10} placeholder="add phone · 10 digits" aria-label="Phone"
                      className="h-8 w-40 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />}
              </div>
              <div className="mt-1 text-[11px] text-gray-500">Locked — this truck is loaded. A different vehicle? Use “+ Add truck”.</div>
            </div>
          ) : (<>
            {fleet.length > 0 && (
              <div>
                <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">Pick from fleet</span>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {fleet.map((f) => { const on = t.vehicle === f.vehicle && t.driver === f.driver; return (
                    <button key={f.id} type="button" onClick={() => setDetails(t, { vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "" })} aria-pressed={on}
                      className={"text-left min-h-10 px-2.5 py-1.5 rounded-lg ring-1 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 " + (on ? "bg-blue-50 ring-blue-300" : "bg-white ring-gray-200 hover:bg-gray-50")}>
                      <span data-no-hi className={"block text-[11px] font-semibold tabular-nums " + (on ? "text-blue-700" : "text-gray-800")}>{f.vehicle || f.driver}</span>
                      {f.vehicle && f.driver && <span className={"block text-[10px] capitalize " + (on ? "text-blue-600" : "text-gray-500")}>{String(f.driver).toLowerCase()}</span>}
                    </button>
                  ); })}
                </div>
              </div>
            )}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {[["Vehicle no.", "vehicle"], ["Driver", "driver"], ["Phone", "phone"]].map(([l, k]) => {
                const miss = missing.includes(l);
                return (
                  <div key={k} className={k === "phone" ? "col-span-2 sm:col-span-1" : ""}>
                    <label className={"block text-[10px] font-semibold uppercase tracking-[0.06em] " + (miss ? "text-red-600" : "text-gray-500")}>{l}{miss && " *"}</label>
                    <DraftInput value={t[k] || ""} delay={600} onCommit={(v) => setDetails(t, { [k]: k === "phone" ? phone10(v) : v })} aria-label={l}
                      {...(k === "phone" ? { inputMode: "numeric", maxLength: 10, placeholder: "optional · 10 digits" } : { placeholder: k === "vehicle" ? "outside vehicle?" : "" })}
                      className={"mt-1 w-full h-9 rounded-lg bg-white ring-1 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 " + (miss ? "ring-red-300 bg-red-50/40" : "ring-gray-200")} />
                  </div>
                );
              })}
            </div>
          </>))}
          {!isSent && missing.length > 0 && canEdit && (
            <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 ring-1 ring-red-200 px-3 py-2 text-xs text-red-800">
              <span aria-hidden="true" className="leading-none mt-px">🚫</span>
              <span><b>{"Fill these first:"} {missing.join(", ")}</b>{" — "}{"nothing can be loaded on this truck until they are filled."}</span>
            </div>
          )}
          <div className="flex items-center gap-2 flex-wrap">
            {!isSent ? (canEdit && (
              <button type="button" onClick={() => dispatch(t, lines)} disabled={!lines.length || missing.length > 0} title={missing.length ? `Fill ${missing.join(", ")} first` : lines.length ? undefined : "Load items on this truck first"}
                className="h-10 inline-flex items-center gap-1.5 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:hover:bg-emerald-600 disabled:cursor-not-allowed text-white text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">🚚 Dispatch</button>
            )) : <span className="h-10 inline-flex items-center text-sm font-bold px-3 rounded-lg ring-1 bg-emerald-50 text-emerald-700 ring-emerald-200">Dispatched{t.serial ? ` · Challan #${t.serial}` : ""}</span>}
            {t.phone && <a href={"tel:" + t.phone} className="h-10 inline-flex items-center text-sm font-semibold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200 rounded-lg px-2.5 hover:bg-emerald-100" title={"Call " + (t.driver || "driver") + " · " + t.phone}>Call <span data-no-hi className="ml-1">{t.phone}</span></a>}
            <button type="button" onClick={() => printTransferChallan({ fromEo: sel, toEo, truck: t, lines })} disabled={!lines.length}
              className="h-10 ml-auto text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white px-4 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">Print challan</button>
          </div>
          {(() => {
            // one line per item, as Dept Ops' truck: name over "X of Y loaded", the on-this-truck box at the right
            const row = (r) => {
                const b = r.byTruck[t.id] || { qty: 0, extra: 0 };
                const maxHere = b.qty + r.left;
                const cls = r.loaded === r.need ? "text-emerald-600" : r.loaded > r.need ? "text-red-600" : r.loaded > 0 ? "text-amber-600" : "text-gray-400";
                const extraAll = Object.values(r.byTruck).reduce((s, x) => s + x.extra, 0);
                return (
                  <div key={r.dept + r.itemKey} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                    <Photo src={r.it.photo} onZoom={onZoom} />
                    <div className="min-w-[9rem] flex-1">
                      <div className="text-[15px] font-semibold text-gray-900 leading-snug line-clamp-2" title={r.it.name}>{r.it.name}</div>
                      <div className="text-[12px] text-gray-500 truncate">{r.dept}</div>
                      {r.unplanned ? (
                        <div className="mt-0.5 text-[13px] font-semibold tabular-nums text-gray-500">{r.loaded > 0 ? `${r.loaded} sent here · ` : ""}{r.left} more at the venue <span className="font-normal">· not planned for this site</span></div>
                      ) : (
                      <div className={"mt-0.5 text-[13px] font-semibold tabular-nums " + cls}>
                        {r.loaded} of {r.need} loaded{r.loaded > r.need ? " · too many" : r.loaded === r.need ? " ✓" : ""}
                        {extraAll > 0 && <span className="text-amber-600"> · +{extraAll} extra</span>}
                      </div>
                      )}
                    </div>
                    <div className="ml-auto flex items-center gap-2">
                    <DraftInput type="number" min="0" max={maxHere} inputMode="numeric" value={b.qty || ""} delay={600} disabled={locked} placeholder="0"
                      onCommit={(v) => setLoad(r, t, v === "" ? 0 : Math.min(maxHere, Math.max(0, Number(v) || 0)))}
                      aria-label={`${r.it.name} on this truck`} title={`On this truck (up to ${maxHere})`}
                      className={QTY_BOX + " bg-white ring-1 ring-gray-200 placeholder:text-gray-300 focus:ring-blue-400"} />
                    {!r.unplanned && (r.loaded >= r.need || b.extra > 0) && (
                      <label className="shrink-0 inline-flex items-center gap-1 text-sm font-bold text-amber-700" title="Extra pieces on this truck beyond what the site needs">
                        +
                        <DraftInput type="number" min="0" inputMode="numeric" value={b.extra || ""} delay={600} disabled={locked} placeholder="extra"
                          onCommit={(v) => setLoad(r, t, v === "" ? 0 : Math.max(0, Number(v) || 0), true)} aria-label={`${r.it.name} extra on this truck`}
                          className={QTY_BOX + " bg-amber-50 ring-1 ring-amber-300 px-1.5 text-amber-800 placeholder:text-xs placeholder:text-amber-400 focus:ring-amber-400"} />
                      </label>
                    )}
                    </div>
                  </div>
                );
            };
            const onThisOther = otherRows.filter((r) => { const b = r.byTruck[t.id]; return b && (b.qty > 0 || b.extra > 0); });
            const moreOther = isSent ? [] : otherRows.filter((r) => r.left > 0 && !onThisOther.includes(r));
            const shown = [...visible, ...onThisOther];
            const openOthers = !!othersOpen[t.id];
            return (<>
              {shown.length > 0 ? (
                <div className="rounded-lg bg-gray-50 divide-y divide-gray-100">{shown.map(row)}</div>
              ) : <div className="text-sm text-gray-500">{isSent ? "Nothing was on this truck." : rows.length ? "Nothing left to load — it's all on another truck." : `No department planned anything for ${toLabel} - load from the items below.`}</div>}
              {moreOther.length > 0 && !locked && (
                <div className="space-y-2">
                  <button type="button" onClick={() => setOthersOpen((o) => ({ ...o, [t.id]: !openOthers }))} aria-expanded={openOthers}
                    className="w-full min-h-11 px-3 py-2 inline-flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-blue-300 bg-blue-50 text-blue-700 hover:bg-blue-100 text-[14px] font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400">
                    {openOthers ? "Hide the other items" : `+ Send other items here (${moreOther.length})`}
                  </button>
                  {openOthers && <div className="rounded-lg bg-gray-50 divide-y divide-gray-100">{moreOther.map(row)}</div>}
                </div>
              )}
            </>);
          })()}
        </>)}
      </div>
    );
  };

  return (
    <div className={CARD}>
      <div className="px-4 py-3 flex items-center gap-3 border-b border-gray-100">
        <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-sky-50 ring-1 ring-sky-100 flex items-center justify-center text-base leading-none">🚚</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-gray-900 truncate">Trucks to {toLabel}</div>
          <div className={"text-[13px] tabular-nums " + (leftRows.length ? "text-amber-700" : rows.length ? "text-emerald-600" : "text-gray-500")}>
            {leftRows.length ? `${leftRows.length} item${leftRows.length === 1 ? "" : "s"} still to load` : rows.length ? "✓ Everything is on a truck" : "Nothing planned for this site - you can still send items"}
          </div>
        </div>
        {canEdit && (
          <button type="button" onClick={addTruck} className="shrink-0 h-9 px-3 rounded-lg text-[13px] font-semibold bg-blue-600 hover:bg-blue-700 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">+ Add truck</button>
        )}
      </div>
      <div className="p-3 space-y-3">
        {trucks.length === 0 && (
          <div className="space-y-2">
            <div className="text-sm text-gray-600">{rows.length ? `No truck yet for this site.${canEdit ? " Add one, then load these on it:" : ""}` : `No department planned anything for this site.${canEdit && otherRows.some((r) => r.left > 0) ? " Add a truck to send items from the venue here." : ""}`}</div>
            {leftRows.length > 0 && (
              <div className="rounded-lg bg-gray-50 divide-y divide-gray-100">
                {leftRows.map((r) => (
                  <div key={r.dept + r.itemKey} className="flex items-center gap-3 px-3 py-2.5">
                    <Photo src={r.it.photo} onZoom={onZoom} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[15px] font-semibold text-gray-900 leading-snug line-clamp-2" title={r.it.name}>{r.it.name}</div>
                      <div className="text-[12px] text-gray-500 truncate">{r.dept}</div>
                    </div>
                    <span className="shrink-0 text-[14px] font-semibold tabular-nums text-amber-700">{r.left} to load</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        {loading.map((t) => truckCard(t, trucks.indexOf(t) + 1))}
        {/* a dispatched truck leaves the loading list (owner ask 2026-12-07, as Dept Ops' trucks) - its challan is in the 📜 Challan history tab */}
        {trucks.length > 0 && loading.length === 0 && (
          <div className="px-1 py-2 text-sm text-gray-600">Every truck is dispatched - their challans are in the 📜 Challan history tab.{canEdit && leftRows.length ? " Add a truck for what is still to load." : ""}</div>
        )}
      </div>
      {zoomed && createPortal(
        <div className="fixed inset-0 z-[9999] bg-black/80 flex items-center justify-center p-4 cursor-zoom-out" onClick={() => setZoomed(null)}>
          <img src={fitUrl(zoomed, 900)} alt="" className="max-w-full max-h-full rounded-lg" />
        </div>, document.body)}
    </div>
  );
}

// 📜 Challan history (owner ask 2026-12-07: "challan history dikhao route ki jagah") - every transfer truck this event dispatched, newest
// first: challan number, the truck, the site, what was on it, who / when, Print challan and Download PDF.
export function TransferChallanHistory({ sel, eventOrders = [], authUser }) {
  const [pdfBusy, setPdfBusy] = useState(null);
  const sent = transferTrucksOf(sel).filter((t) => t.status === "dispatched").sort((a, b) => (Number(b.dispatchedAt) || 0) - (Number(a.dispatchedAt) || 0));
  const by = authUser?.name || "—";
  return (
    <div className={CARD}>
      <div className="px-4 py-3 flex items-center gap-3 border-b border-gray-100">
        <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-sky-50 ring-1 ring-sky-100 flex items-center justify-center text-base leading-none">📜</span>
        <div className="min-w-0 flex-1">
          <div className="text-[15px] font-semibold text-gray-900">Challan history</div>
          <div className="text-[13px] text-gray-500 tabular-nums">{sent.length ? `${sent.length} truck${sent.length === 1 ? "" : "s"} dispatched to other sites` : "No truck dispatched yet"}</div>
        </div>
      </div>
      {sent.length === 0 ? (
        <div className="px-4 py-5 text-sm text-gray-500 text-center">A truck sent to another site shows here once it is dispatched, with its challan to print or download.</div>
      ) : (
        <div className="divide-y divide-gray-100">
          {sent.map((t) => {
            const lines = truckLines(sel, t.id);
            const pcs = lines.reduce((s, l) => s + l.qty, 0);
            const toEo = (eventOrders || []).find((e) => e.id === t.toEventId) || null;
            const download = async () => {
              if (pdfBusy) return;
              setPdfBusy(t.id);
              try { await downloadTransferChallanPdf({ fromEo: sel, toEo, truck: t, lines, userName: by }); }
              catch (e) { console.error("[transfer-challan] pdf:", e); }
              finally { setPdfBusy(null); }
            };
            return (
              <div key={t.id} className="px-4 py-3 flex items-center gap-3 flex-wrap">
                <div className="min-w-0 basis-full sm:basis-0 sm:flex-1">
                  <div className="text-[15px] font-semibold text-gray-900">Challan #{t.serial || "-"} <span className="font-normal text-gray-600">→ {toEo?.clientName || t.toEventName || "site"}</span></div>
                  <div className="mt-0.5 text-[13px] text-gray-600 tabular-nums">🚚 <span data-no-hi>{[t.vehicle, t.driver].filter(Boolean).join(" · ") || "-"}</span> · {lines.length} item{lines.length === 1 ? "" : "s"} · {pcs} pc</div>
                  <div className="mt-0.5 text-[12px] text-gray-500">dispatched by {t.dispatchedBy || "—"}{t.dispatchedAt ? ` · ${stamp(t.dispatchedAt)}` : ""}</div>
                  <div className="mt-0.5 text-[12px] text-gray-500 line-clamp-2">{lines.map((l) => `${l.qty}× ${l.name}`).join(", ")}</div>
                  {/* what the receiving site logged (its Receiving → Coming from another site) */}
                  {(() => {
                    const rc = transferReceiptOf(toEo, lines);
                    const pill = { waiting: ["⏳ Not received yet", "bg-gray-100 text-gray-600"], partial: [`✓ ${rc.got} of ${lines.length} received`, "bg-amber-50 text-amber-700"], received: ["✓ Received at site", "bg-emerald-50 text-emerald-700"], issue: [`⚑ ${rc.issues.length} issue${rc.issues.length === 1 ? "" : "s"} at site`, "bg-red-50 text-red-700"] }[rc.status];
                    return (
                      <div className="mt-1.5 space-y-1">
                        <span className={"inline-block text-[12px] font-bold px-2 py-0.5 rounded-full " + pill[1]}>{pill[0]}</span>
                        {rc.issues.map((x, k) => (
                          <div key={k} className="rounded-lg bg-red-50 ring-1 ring-red-100 px-2.5 py-1.5 text-[13px] text-red-800">
                            <b>{x.name}</b> · {FLAG_REASONS.find((f) => f.key === x.flag)?.label || "Issue"}{x.got != null ? <span className="tabular-nums"> · {x.got} of {x.qty} arrived</span> : null}
                            {x.note && <div className="text-[12px] italic text-red-700">"{x.note}"</div>}
                            {(x.by || x.at) && <div className="text-[11px] text-red-600/80">{x.by}{x.at ? ` · ${stamp(x.at)}` : ""}</div>}
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
                <button type="button" onClick={download} disabled={!!pdfBusy}
                  className="flex-1 sm:flex-none shrink-0 h-10 px-4 rounded-lg text-sm font-semibold bg-white ring-1 ring-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">{pdfBusy === t.id ? "Making PDF…" : "Download PDF"}</button>
                <button type="button" onClick={() => printTransferChallan({ fromEo: sel, toEo, truck: t, lines })}
                  className="flex-1 sm:flex-none shrink-0 h-10 px-4 rounded-lg text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-1">Print challan</button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
