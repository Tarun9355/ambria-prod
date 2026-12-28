import { useEffect, useState } from "react";
import { DEPTS } from "../../lib/ims/deptClassify";
import { emptyLabourRates, labourRatesOf, mergeOpsVendors, vendorTables, setInHouseRate, setTableRate, addVendor, renameVendor, removeVendor, hideOpsVendor, showOpsVendor } from "../../lib/ims/labourRates";
import { fetchOpsVendors } from "../../lib/ims/opsVendors";

// Admin → Settings → Labour Rates (owner 2026-12-28: "inhouse walo ke liye ek table banani hai jisme hum inhouse ka bhi set krenge
// and outside vendors ka bhi"). In-house labour first, then one table per vendor - every vendor in Ambria Ops' list (the names the
// Manpower split's "Vendor name" box offers: "jo vendors ki list yahan aati hai vo unn sabke liye ek ek table banegi") plus any added
// here - each with every department and its rate (₹ per dihari). Vendors can be added, renamed (hand-added ones) and removed
// ("manually edit and delete ka bhi option hona chaiye"); an Ops vendor is only taken off this page and can be brought back.
// Saved in the settings row labourRates through IMS's settings writer; the rules live in lib/ims/labourRates.
const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };

const OPS_DEPTS = DEPTS.filter((d) => d !== "Others"); // Ambria Ops has no "Others" category

function RateTable({ title, icon, rates, onRate, canEdit, idPrefix, header, sub }) {
  const filled = DEPTS.filter((d) => rates[d] != null).length;
  return (
    <div className="bg-white border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b flex-wrap">
        {header || (
          <span className="text-sm font-bold text-gray-800">{icon} {title}</span>
        )}
        <span className="text-[11px] text-gray-500 tabular-nums">{filled} of {DEPTS.length} set</span>
        {sub}
      </div>
      <table className="w-full text-sm">
        <thead>
          <tr className="text-[11px] uppercase tracking-wide text-gray-500">
            <th scope="col" className="text-left font-semibold px-4 py-2">Department</th>
            <th scope="col" className="text-right font-semibold px-4 py-2">Rate (₹ / dihari)</th>
          </tr>
        </thead>
        <tbody>
          {DEPTS.map((d) => (
            <tr key={d} className="border-t border-gray-100">
              <th scope="row" className="text-left font-medium text-gray-800 px-4 py-1.5">
                <label htmlFor={`${idPrefix}-${d}`} className="flex items-center gap-2 cursor-pointer">
                  <span aria-hidden="true">{DEPT_ICON[d] || "📦"}</span>{d}
                </label>
              </th>
              <td className="px-4 py-1.5 text-right">
                <span className="inline-flex items-center gap-1">
                  <span className="text-xs text-gray-400">₹</span>
                  <input id={`${idPrefix}-${d}`} type="number" inputMode="numeric" min="0" step="50" placeholder="—" disabled={!canEdit}
                    value={rates[d] ?? ""} onChange={(e) => onRate(d, e.target.value)}
                    className="w-28 border rounded px-2 py-1 text-sm font-semibold text-right tabular-nums text-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-300 disabled:bg-gray-50 disabled:text-gray-500" />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function LabourRatesPanel({ settings, setSettings }) {
  const canEdit = typeof setSettings === "function";
  const data = labourRatesOf(settings?.labourRates);
  const [ops, setOps] = useState({ state: "loading", list: [] }); // Ambria Ops' vendors, merged across departments
  const [newName, setNewName] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [note, setNote] = useState("");
  const [editing, setEditing] = useState(null); // { key, id, name } while a hand-added vendor is being renamed
  const [confirmRemove, setConfirmRemove] = useState("");
  const [query, setQuery] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [showHidden, setShowHidden] = useState(false);

  useEffect(() => {
    let cancelled = false;
    Promise.all(OPS_DEPTS.map((d) => fetchOpsVendors(d))).then((lists) => {
      if (cancelled) return;
      const list = mergeOpsVendors(Object.fromEntries(OPS_DEPTS.map((d, i) => [d, lists[i]])));
      setOps({ state: list.length ? "ok" : "empty", list });
    });
    return () => { cancelled = true; };
  }, []);

  // every change goes through the settings writer on the latest settings (s), so two quick edits never overwrite each other
  const save = (fn) => { if (canEdit) setSettings((s) => ({ ...s, labourRates: fn(labourRatesOf(s?.labourRates || emptyLabourRates())) })); };

  const tables = vendorTables(data, ops.list);
  const hiddenOps = ops.list.filter((o) => data.hiddenOps.includes(o.opsId));
  const deptChips = OPS_DEPTS.filter((d) => ops.list.some((o) => o.depts.includes(d)));
  const q = query.trim().toLowerCase();
  const shown = tables.filter((t) => (!q || t.name.toLowerCase().includes(q)) && (!deptFilter || t.depts.includes(deptFilter) || t.rates[deptFilter] != null));

  const add = () => {
    const r = addVendor(data, newName, ops.list);
    if (r.error) { setNameErr(r.error); setNote(""); return; }
    save((cur) => addVendor(cur, newName, ops.list).next || cur);
    setNote(r.restored ? `${r.restored} is back on the list` : "");
    setNewName(""); setNameErr("");
  };
  const commitRename = () => {
    if (!editing) return;
    const r = renameVendor(data, editing.id, editing.name, ops.list);
    if (r.error) { setNameErr(r.error); return; }
    save((cur) => renameVendor(cur, editing.id, editing.name, ops.list).next || cur);
    setEditing(null); setNameErr("");
  };
  const remove = (t) => {
    save((cur) => (t.opsId ? hideOpsVendor(cur, t.opsId) : removeVendor(cur, t.entryId)));
    setConfirmRemove("");
  };

  const chip = (on) => "px-2.5 py-1 rounded-full text-xs font-semibold border transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 " +
    (on ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-gray-200 text-gray-600 hover:border-indigo-300 hover:text-indigo-700");

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-gray-900">🧾 Labour Rates</h3>
        <p className="text-xs text-gray-500 mt-0.5">What we pay per dihari in each department - our own in-house labour first, then every vendor from Ambria Ops and any added here. A blank rate is not set yet.</p>
      </div>

      <div className="flex items-start gap-2 flex-wrap">
        {canEdit && (
          <>
            <div className="flex flex-col gap-1">
              <label htmlFor="lr-new-vendor" className="sr-only">New vendor name</label>
              <input id="lr-new-vendor" value={newName} onChange={(e) => { setNewName(e.target.value); setNameErr(""); setNote(""); }}
                onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Vendor not in Ops? Type the name"
                className="w-64 max-w-full border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
              {nameErr && !editing && <span role="alert" className="text-xs text-red-600">{nameErr}</span>}
              {note && <span role="status" className="text-xs text-emerald-700">{note}</span>}
            </div>
            <button type="button" onClick={add} disabled={!newName.trim()}
              className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
              + Add vendor
            </button>
          </>
        )}
        <div className="sm:ml-auto">
          <label htmlFor="lr-search" className="sr-only">Find a vendor</label>
          <input id="lr-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="🔍 Find a vendor"
            className="w-56 max-w-full border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
        </div>
      </div>

      {deptChips.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap" role="group" aria-label="Show vendors of a department">
          <button type="button" onClick={() => setDeptFilter("")} aria-pressed={!deptFilter} className={chip(!deptFilter)}>All vendors</button>
          {deptChips.map((d) => (
            <button key={d} type="button" onClick={() => setDeptFilter(deptFilter === d ? "" : d)} aria-pressed={deptFilter === d} className={chip(deptFilter === d)}>
              {DEPT_ICON[d]} {d}
            </button>
          ))}
        </div>
      )}

      {ops.state === "loading" && <p className="text-xs text-gray-500" role="status">Loading the vendor list from Ambria Ops…</p>}
      {ops.state === "empty" && (
        <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2" role="status">
          Ambria Ops&apos; vendor list didn&apos;t load right now - showing the vendors saved here. Reload the page to try again.
        </p>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">
        <RateTable title="In-house labour" icon="🏠" rates={data.inHouse} canEdit={canEdit} idPrefix="lr-inhouse"
          onRate={(d, v) => save((cur) => setInHouseRate(cur, d, v))} />

        {shown.map((t) => {
          const isEditing = editing && editing.key === t.key;
          const header = (
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {isEditing ? (
                <>
                  <label htmlFor={`lr-rename-${t.key}`} className="sr-only">Vendor name</label>
                  <input id={`lr-rename-${t.key}`} autoFocus value={editing.name} onChange={(e) => { setEditing({ ...editing, name: e.target.value }); setNameErr(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") { setEditing(null); setNameErr(""); } }}
                    className="w-44 border rounded px-2 py-1 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                  <button type="button" onClick={commitRename} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded font-semibold">Save</button>
                  <button type="button" onClick={() => { setEditing(null); setNameErr(""); }} className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-2.5 py-1 rounded font-semibold">Cancel</button>
                  {nameErr && <span role="alert" className="basis-full text-xs text-red-600">{nameErr}</span>}
                </>
              ) : confirmRemove === t.key ? (
                <>
                  <span className="text-sm font-bold text-gray-800">👷 {t.name}</span>
                  <span className="text-xs text-red-600 font-medium">{t.opsId ? "Remove from this page? It stays in Ambria Ops" : "Delete this vendor and its rates?"}</span>
                  <span className="inline-flex items-center gap-1.5">
                    <button type="button" onClick={() => remove(t)} className="text-xs bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded font-semibold">{t.opsId ? "Yes, remove" : "Yes, delete"}</button>
                    <button type="button" onClick={() => setConfirmRemove("")} className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-2.5 py-1 rounded font-semibold">Cancel</button>
                  </span>
                </>
              ) : (
                <>
                  <span className="text-sm font-bold text-gray-800 break-words">👷 {t.name}</span>
                  {canEdit && (
                    <span className="inline-flex items-center gap-1 shrink-0">
                      {!t.opsId && (
                        <button type="button" onClick={() => { setEditing({ key: t.key, id: t.entryId, name: t.name }); setConfirmRemove(""); setNameErr(""); }} aria-label={`Rename ${t.name}`}
                          className="text-xs text-gray-500 hover:text-indigo-700 px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">✏️ Edit</button>
                      )}
                      <button type="button" onClick={() => { setConfirmRemove(t.key); setEditing(null); }} aria-label={`${t.opsId ? "Remove" : "Delete"} ${t.name}`}
                        className="text-xs text-gray-500 hover:text-red-600 px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">🗑 {t.opsId ? "Remove" : "Delete"}</button>
                    </span>
                  )}
                </>
              )}
            </div>
          );
          const sub = (
            <span className="basis-full text-[11px] text-gray-500">
              {t.depts.length ? <>In Ambria Ops under {t.depts.join(", ")}</> : t.opsId ? "From Ambria Ops (not in its list right now)" : "Added here"}
            </span>
          );
          return (
            <RateTable key={t.key} header={header} sub={sub} rates={t.rates} canEdit={canEdit} idPrefix={`lr-${t.key}`}
              onRate={(d, val) => save((cur) => setTableRate(cur, t, d, val))} />
          );
        })}
      </div>

      {shown.length === 0 && ops.state !== "loading" && (
        <div className="text-center py-6 text-gray-400 text-sm border border-dashed rounded-xl">
          {tables.length ? "No vendor matches" : `No vendors yet${canEdit ? " - add one above" : ""}`}
        </div>
      )}

      {hiddenOps.length > 0 && (
        <div className="text-xs text-gray-500">
          <button type="button" onClick={() => setShowHidden((x) => !x)} aria-expanded={showHidden}
            className="font-semibold text-indigo-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 rounded">
            {showHidden ? "▾" : "▸"} Removed from this page ({hiddenOps.length})
          </button>
          {showHidden && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {hiddenOps.map((o) => (
                <li key={o.opsId} className="inline-flex items-center gap-1.5 bg-white border rounded-full pl-3 pr-1 py-0.5">
                  <span className="text-gray-700">{o.name}</span>
                  {canEdit && (
                    <button type="button" onClick={() => save((cur) => showOpsVendor(cur, o.opsId))}
                      className="text-[11px] font-semibold text-indigo-700 hover:bg-indigo-50 rounded-full px-2 py-0.5 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">Bring back</button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
