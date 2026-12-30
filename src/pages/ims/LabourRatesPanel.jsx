import { useEffect, useState } from "react";
import { DEPTS } from "../../lib/ims/deptClassify";
import { fetchOpsVendors } from "../../lib/ims/opsVendors";
import { LABOUR_RATES_KEY, labourRatesIn, emptyLabourRates, labourRatesOf, crewTypesOf, mergeOpsVendors, typeRows, setInHouseRate, setVendorRate, addToType, removeFromType, unplacedOpsVendors, groupTypesBySize } from "../../lib/ims/labourRates";

// Admin → Settings → Labour Rates (owner 2026-12-28: "jese carpenter hai toh ek table banegi usme pehla column mai inhouse labor
// hoga aur niche fir baaki carpenter vendor ke naam saare, fir next table bhi aese hi banenge"). One table per crew type from
// Dihari Timings; first row In-house labour, then that type's vendors from Ambria Ops (placed by name - lib/ims/labourRates),
// each with its rate per dihari. A table can add a vendor (from Ops' list or a typed name) and remove one, with a confirm.
// Saved in the settings row labourRates (labourRatesDev on localhost) through IMS's settings writer. Nothing reads these rates yet.
const OPS_DEPTS = DEPTS.filter((d) => d !== "Others"); // Ambria Ops has no "Others" category

// The tables are drawn only once Ops' vendor list is in, so they appear whole instead of in-house rows first and the vendors a moment
// later (owner 2026-12-30: "ye ek baar mai load nhi hota ... pehle adha hota hai fir puri tables"). The list is kept for the session
// (10 minutes), so reopening the tab is instant; one slow Ops call gives up after 8 seconds instead of holding the page.
const OPS_CACHE_MS = 10 * 60 * 1000;
const OPS_WAIT_MS = 8000;
let opsCache = null; // { at, list }
const withTimeout = (p, ms) => Promise.race([p, new Promise((res) => setTimeout(() => res([]), ms))]);
function loadOpsVendorsOnce(now = Date.now()) {
  if (opsCache && now - opsCache.at < OPS_CACHE_MS) return Promise.resolve(opsCache.list);
  return Promise.all(OPS_DEPTS.map((d) => withTimeout(fetchOpsVendors(d), OPS_WAIT_MS))).then((lists) => {
    const list = mergeOpsVendors(Object.fromEntries(OPS_DEPTS.map((d, i) => [d, lists[i]])));
    if (list.length) opsCache = { at: Date.now(), list }; // an empty (failed) answer is not kept, so the next open tries again
    return list;
  });
}
const cachedOps = () => (opsCache && Date.now() - opsCache.at < OPS_CACHE_MS ? opsCache.list : null);
const TYPE_ICON = { Carpenters: "🪚", Painters: "🎨", Welders: "🔥", Labours: "👷", Electricians: "💡", Flowerists: "🌸", "Truss Labour": "🏗️", "Fabric Bangali": "🧵", Drivers: "🚚", Supervisors: "🧑‍💼" };
const slug = (s) => String(s).replace(/[^a-z0-9]+/gi, "-");

function RateInput({ id, value, onChange, canEdit, label }) {
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-xs text-gray-400" aria-hidden="true">₹</span>
      <input id={id} type="number" inputMode="numeric" min="0" step="50" placeholder="—" disabled={!canEdit} aria-label={label}
        value={value ?? ""} onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => { if (["e", "E", "+", "-"].includes(e.key)) e.preventDefault(); }}
        className="w-24 border rounded px-2 py-1 text-sm font-semibold text-right tabular-nums text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-gray-50 disabled:text-gray-500" />
    </span>
  );
}

function TypeTable({ type, data, ops, types, canEdit, save }) {
  const [draft, setDraft] = useState("");
  const [err, setErr] = useState("");
  const [confirmKey, setConfirmKey] = useState("");
  const rows = typeRows(data, type, ops, types);
  const inHouse = data.types[type]?.inHouse;
  const filled = (inHouse != null ? 1 : 0) + rows.filter((r) => r.rate != null).length;
  const pick = ops.filter((o) => !rows.some((r) => r.key === o.key));
  const sid = slug(type);

  const add = () => {
    const r = addToType(data, type, draft, ops, types);
    if (r.error) { setErr(r.error); return; }
    save((cur) => addToType(cur, type, draft, ops, types).next || cur);
    setDraft(""); setErr("");
  };

  return (
    <div className="bg-white border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b">
        <h4 className="text-sm font-bold text-gray-800"><span aria-hidden="true">{TYPE_ICON[type] || "👷"}</span> {type}</h4>
        <span className="text-[11px] text-gray-500 tabular-nums">{filled} of {rows.length + 1} set</span>
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-gray-500">
            <th scope="col" className="text-left font-semibold px-4 py-2">Name</th>
            <th scope="col" className="text-right font-semibold px-2 py-2">Rate (₹ / dihari)</th>
            <th scope="col" className="w-9"><span className="sr-only">Remove</span></th>
          </tr>
        </thead>
        <tbody>
          <tr className="border-t border-gray-100 bg-indigo-50/40">
            <th scope="row" className="text-left font-semibold text-gray-900 px-4 py-1.5">
              <label htmlFor={`lr-${sid}-inhouse`} className="cursor-pointer">🏠 In-house labour</label>
            </th>
            <td className="px-2 py-1.5 text-right">
              <RateInput id={`lr-${sid}-inhouse`} value={inHouse} canEdit={canEdit} onChange={(v) => save((cur) => setInHouseRate(cur, type, v))} />
            </td>
            <td />
          </tr>
          {rows.map((r) => (confirmKey === r.key ? (
            <tr key={r.key} className="border-t border-red-100 bg-red-50" onKeyDown={(e) => { if (e.key === "Escape") setConfirmKey(""); }}>
              <td colSpan={3} className="px-4 py-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs text-red-700 font-medium">Remove {r.name} from {type}?</span>
                  <span className="inline-flex items-center gap-1.5 ml-auto">
                    <button type="button" onClick={() => { save((cur) => removeFromType(cur, type, r.key)); setConfirmKey(""); }}
                      className="text-xs bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">Yes, remove</button>
                    <button type="button" onClick={() => setConfirmKey("")} autoFocus
                      className="text-xs bg-white border hover:bg-gray-100 text-gray-700 px-2.5 py-1 rounded font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">Cancel</button>
                  </span>
                </div>
              </td>
            </tr>
          ) : (
            <tr key={r.key} className="border-t border-gray-100">
              <th scope="row" className="text-left font-medium text-gray-800 px-4 py-1.5 w-full">
                <label htmlFor={`lr-${sid}-${slug(r.key)}`} className="block break-words leading-snug cursor-pointer">{r.name}</label>
              </th>
              <td className="px-2 py-1.5 text-right">
                <RateInput id={`lr-${sid}-${slug(r.key)}`} value={r.rate} canEdit={canEdit} label={`${r.name} rate`}
                  onChange={(v) => save((cur) => setVendorRate(cur, type, r.key, r.name, v))} />
              </td>
              <td className="pr-2 py-1.5 text-center">
                {canEdit && (
                  <button type="button" onClick={() => setConfirmKey(r.key)} aria-label={`Remove ${r.name} from ${type}`} title="Remove"
                    className="text-gray-400 hover:text-red-600 hover:bg-red-50 rounded w-7 h-7 inline-flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">🗑</button>
                )}
              </td>
            </tr>
          )))}
          {rows.length === 0 && (
            <tr className="border-t border-gray-100"><td colSpan={3} className="px-4 py-2 text-xs text-gray-400">No vendors yet{canEdit ? " - add one below" : ""}</td></tr>
          )}
        </tbody>
      </table>
      {canEdit && (
        <div className="border-t px-4 py-2.5 bg-gray-50/60">
          <div className="flex items-center gap-2">
            <label htmlFor={`lr-${sid}-add`} className="sr-only">Add a vendor to {type}</label>
            <input id={`lr-${sid}-add`} list={`lr-${sid}-ops`} value={draft} onChange={(e) => { setDraft(e.target.value); setErr(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Pick or type a vendor"
              className="flex-1 min-w-0 border rounded-lg px-2.5 py-1 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            <datalist id={`lr-${sid}-ops`}>{pick.map((o) => <option key={o.key} value={o.name} />)}</datalist>
            <button type="button" onClick={add} disabled={!draft.trim()}
              className="shrink-0 px-2.5 py-1 rounded-lg text-xs font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">+ Add</button>
          </div>
          {err && <p role="alert" className="text-xs text-red-600 mt-1">{err}</p>}
        </div>
      )}
    </div>
  );
}

export default function LabourRatesPanel({ settings, setSettings }) {
  const canEdit = typeof setSettings === "function";
  const data = labourRatesOf(labourRatesIn(settings));
  const types = crewTypesOf(settings?.dihariSchemes);
  const [ops, setOps] = useState(() => { const c = cachedOps(); return c ? { state: "ok", list: c } : { state: "loading", list: [] }; }); // Ambria Ops' vendors, merged across departments
  const [showUnplaced, setShowUnplaced] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (cachedOps()) return undefined;
    loadOpsVendorsOnce().then((list) => {
      if (cancelled) return;
      setOps({ state: list.length ? "ok" : "empty", list });
    });
    return () => { cancelled = true; };
  }, []);

  // every change goes through the settings writer on the latest settings (s), so two quick edits never overwrite each other
  const save = (fn) => { if (canEdit) setSettings((s) => ({ ...s, [LABOUR_RATES_KEY]: fn(labourRatesOf(labourRatesIn(s) || emptyLabourRates())) })); };
  const unplaced = ops.state === "ok" ? unplacedOpsVendors(data, ops.list, types) : [];
  const groups = groupTypesBySize(data, ops.list, types);
  const table = (t) => <TypeTable key={t} type={t} data={data} ops={ops.list} types={types} canEdit={canEdit} save={save} />;

  return (
    <div className="space-y-4">
      {ops.state === "loading" && (
        // placeholders in the tables' own grid until the vendor list is in - then every table appears at once
        <div role="status" aria-label="Loading the vendor list from Ambria Ops" className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">
          {Array.from({ length: Math.max(3, Math.min(types.length, 9)) }, (_, i) => (
            <div key={i} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3 motion-safe:animate-pulse">
              <div className="h-4 w-32 rounded bg-gray-100" />
              {[0, 1, 2, 3].map((j) => <div key={j} className="h-7 rounded bg-gray-50" />)}
            </div>
          ))}
          <span className="sr-only">Loading the vendor list from Ambria Ops…</span>
        </div>
      )}
      {ops.state === "empty" && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2" role="status">
          Ambria Ops&apos; vendor list didn&apos;t load right now - showing the vendors saved here. Reload the page to try again.
        </p>
      )}
      {ops.state !== "loading" && types.length === 0 && (
        <div className="text-center py-6 text-gray-400 text-sm border border-dashed rounded-xl">No crew types yet - add them in 💰 Dihari Timings</div>
      )}

      {ops.state !== "loading" && [["small", groups.small], ["big", groups.big]].filter(([, g]) => g.length).map(([k, g]) => (
        <div key={k} className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">{g.map(table)}</div>
      ))}

      {unplaced.length > 0 && (
        <div className="text-xs text-gray-500">
          <button type="button" onClick={() => setShowUnplaced((x) => !x)} aria-expanded={showUnplaced}
            className="font-semibold text-indigo-700 hover:underline rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">
            {showUnplaced ? "▾" : "▸"} Ops vendors not in any table ({unplaced.length})
          </button>
          {showUnplaced && (
            <>
              <p className="mt-1">Their names don&apos;t say the trade. Add any of them to a table with its “Pick or type a vendor” box.</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {unplaced.map((o) => (
                  <li key={o.key} className="bg-white border rounded-full px-3 py-0.5 text-gray-700" title={`In Ambria Ops under ${o.depts.join(", ")}`}>{o.name}</li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
    </div>
  );
}
