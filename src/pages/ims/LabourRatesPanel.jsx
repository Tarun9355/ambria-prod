import { useState } from "react";
import { DEPTS } from "../../lib/ims/deptClassify";
import { emptyLabourRates, labourRatesOf, setInHouseRate, setVendorRate, addVendor, renameVendor, removeVendor } from "../../lib/ims/labourRates";

// Admin → Settings → Labour Rates (owner 2026-12-28: "inhouse walo ke liye ek table banani hai jisme hum inhouse ka bhi set krenge
// and outside vendors ka bhi"). In-house labour first, then every vendor: each with every department and its rate (₹ per dihari).
// Vendors are added, renamed and deleted here ("manually edit and delete ka bhi option hona chaiye"). Saved in the settings row
// labourRates through IMS's settings writer; the rules live in lib/ims/labourRates.
const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };

function RateTable({ title, icon, rates, onRate, canEdit, idPrefix, header }) {
  const filled = DEPTS.filter((d) => rates[d] != null).length;
  return (
    <div className="bg-white border rounded-xl overflow-hidden">
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b flex-wrap">
        {header || (
          <span className="text-sm font-bold text-gray-800">{icon} {title}</span>
        )}
        <span className="text-[11px] text-gray-500 tabular-nums">{filled} of {DEPTS.length} set</span>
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
  const [newName, setNewName] = useState("");
  const [nameErr, setNameErr] = useState("");
  const [editing, setEditing] = useState(null); // { id, name } while a vendor is being renamed
  const [confirmRemove, setConfirmRemove] = useState("");

  // every change goes through the settings writer on the latest settings (s), so two quick edits never overwrite each other
  const save = (fn) => { if (canEdit) setSettings((s) => ({ ...s, labourRates: fn(labourRatesOf(s?.labourRates || emptyLabourRates())) })); };

  const add = () => {
    const r = addVendor(data, newName);
    if (r.error) { setNameErr(r.error); return; }
    save((cur) => addVendor(cur, newName).next || cur);
    setNewName(""); setNameErr("");
  };
  const commitRename = () => {
    if (!editing) return;
    const r = renameVendor(data, editing.id, editing.name);
    if (r.error) { setNameErr(r.error); return; }
    save((cur) => renameVendor(cur, editing.id, editing.name).next || cur);
    setEditing(null); setNameErr("");
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-gray-900">🧾 Labour Rates</h3>
        <p className="text-xs text-gray-500 mt-0.5">What we pay per dihari in each department - our own in-house labour first, then each outside vendor. A blank rate is not set yet.</p>
      </div>

      {canEdit && (
        <div className="flex items-start gap-2 flex-wrap">
          <div className="flex flex-col gap-1">
            <label htmlFor="lr-new-vendor" className="sr-only">New vendor name</label>
            <input id="lr-new-vendor" value={newName} onChange={(e) => { setNewName(e.target.value); setNameErr(""); }}
              onKeyDown={(e) => { if (e.key === "Enter") add(); }} placeholder="Vendor name"
              className="w-60 border rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            {nameErr && !editing && <span role="alert" className="text-xs text-red-600">{nameErr}</span>}
          </div>
          <button type="button" onClick={add} disabled={!newName.trim()}
            className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-40 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
            + Add vendor
          </button>
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 items-start">
        <RateTable title="In-house labour" icon="🏠" rates={data.inHouse} canEdit={canEdit} idPrefix="lr-inhouse"
          onRate={(d, v) => save((cur) => setInHouseRate(cur, d, v))} />

        {data.vendors.map((v) => {
          const isEditing = editing && editing.id === v.id;
          const header = (
            <div className="flex items-center gap-2 flex-wrap min-w-0">
              {isEditing ? (
                <>
                  <label htmlFor={`lr-rename-${v.id}`} className="sr-only">Vendor name</label>
                  <input id={`lr-rename-${v.id}`} autoFocus value={editing.name} onChange={(e) => { setEditing({ id: v.id, name: e.target.value }); setNameErr(""); }}
                    onKeyDown={(e) => { if (e.key === "Enter") commitRename(); if (e.key === "Escape") { setEditing(null); setNameErr(""); } }}
                    className="w-44 border rounded px-2 py-1 text-sm font-bold focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                  <button type="button" onClick={commitRename} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2.5 py-1 rounded font-semibold">Save</button>
                  <button type="button" onClick={() => { setEditing(null); setNameErr(""); }} className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-2.5 py-1 rounded font-semibold">Cancel</button>
                  {nameErr && <span role="alert" className="basis-full text-xs text-red-600">{nameErr}</span>}
                </>
              ) : confirmRemove === v.id ? (
                <>
                  <span className="text-sm font-bold text-gray-800">👷 {v.name}</span>
                  <span className="text-xs text-red-600 font-medium">Delete this vendor and its rates?</span>
                  <button type="button" onClick={() => { save((cur) => removeVendor(cur, v.id)); setConfirmRemove(""); }} className="text-xs bg-red-600 hover:bg-red-700 text-white px-2.5 py-1 rounded font-semibold">Yes, delete</button>
                  <button type="button" onClick={() => setConfirmRemove("")} className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-2.5 py-1 rounded font-semibold">Cancel</button>
                </>
              ) : (
                <>
                  <span className="text-sm font-bold text-gray-800 break-words">👷 {v.name}</span>
                  {canEdit && (
                    <span className="inline-flex items-center gap-1 shrink-0">
                      <button type="button" onClick={() => { setEditing({ id: v.id, name: v.name }); setConfirmRemove(""); setNameErr(""); }} aria-label={`Rename ${v.name}`}
                        className="text-xs text-gray-500 hover:text-indigo-700 px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">✏️ Edit</button>
                      <button type="button" onClick={() => { setConfirmRemove(v.id); setEditing(null); }} aria-label={`Delete ${v.name}`}
                        className="text-xs text-gray-500 hover:text-red-600 px-2 py-1 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">🗑 Delete</button>
                    </span>
                  )}
                </>
              )}
            </div>
          );
          return (
            <RateTable key={v.id} header={header} rates={v.rates} canEdit={canEdit} idPrefix={`lr-${v.id}`}
              onRate={(d, val) => save((cur) => setVendorRate(cur, v.id, d, val))} />
          );
        })}
      </div>

      {data.vendors.length === 0 && (
        <div className="text-center py-6 text-gray-400 text-sm border border-dashed rounded-xl">No vendors yet{canEdit ? " - add one above" : ""}.</div>
      )}
    </div>
  );
}
