import { useState } from "react";
import { supabase } from "../../lib/supabase";

// Faithful copy of the reference IMS DihariTimingsPanel (Admin → Settings → Dihari Timings).
// Writes go to the `labour_types` TABLE (migration 041) now — one row per manpower type, shared
// with the Labour Tiers panel (AdminSettingsTab.jsx) which owns that same row's tier/minimum/
// subCatBatches columns. Row-level upserts here only ever touch the dihari_rate/dihari_windows/
// default_windows columns, so they never clobber that other panel's config for the same type.
export default function DihariTimingsPanel({ settings, setSettings = null }) {
  const schemes = settings.dihariSchemes || {};
  // Vendor labour (the labour_types rows below) or In-house labour: our own staff's price per dihari and dihari timings for each of
  // the same types (owner 2026-12-28), kept in the settings row inHouseDihari = { [type]: { rate?, windows?, defaults? } } - no
  // windows = the vendor timings. Planning's Manpower plan bills the in-house count of a shift's In-house / Vendor split at this
  // price, one dihari per in-house window the shift's hours touch (lib/ims/helpers.js mpInHouseDelta / inHouseDihariMult).
  const [mode, setMode] = useState("vendor");
  const defaults = settings.defaultWindowsByPhase || {};
  const inHouse = (settings.inHouseDihari && typeof settings.inHouseDihari === "object") ? settings.inHouseDihari : {};
  // One type's in-house entry, written back through the settings writer (one settings row, only that key changes). A type left
  // with nothing of its own is dropped, so it reads the vendor price and timings again.
  const updInHouse = (type, mutator) => {
    if (!setSettings) return;
    setSettings((s) => {
      const cur = { ...((s.inHouseDihari && typeof s.inHouseDihari === "object") ? s.inHouseDihari : {}) };
      const next = mutator({ ...(cur[type] || {}) });
      Object.keys(next).forEach((k) => { if (next[k] == null) delete next[k]; });
      if (Object.keys(next).length) cur[type] = next; else delete cur[type];
      return { ...s, inHouseDihari: cur };
    });
  };
  const setInHouseRate = (type, raw) => updInHouse(type, (x) => ({ ...x, rate: raw === "" || raw == null ? null : Math.max(0, parseInt(raw, 10) || 0) }));
  // Timings: the first edit starts from a copy of the vendor timings (same window ids, so the default ticks carry over).
  const ihWins = (type) => (Array.isArray(inHouse[type]?.windows) ? inHouse[type].windows : (schemes[type]?.windows || []));
  const ihDefaults = (type) => (inHouse[type]?.defaults && typeof inHouse[type].defaults === "object" ? inHouse[type].defaults : (defaults[type] || { minusOne: [], event: [], dismantle: [] }));
  const ownTimings = (type) => Array.isArray(inHouse[type]?.windows);
  const updInHouseTimings = (type, mutator) => updInHouse(type, (x) => {
    const base = { windows: (Array.isArray(x.windows) ? x.windows : (schemes[type]?.windows || [])).map((w) => ({ ...w })),
      defaults: JSON.parse(JSON.stringify(x.defaults || defaults[type] || { minusOne: [], event: [], dismantle: [] })) };
    return { ...x, ...mutator(base) };
  });
  const resetInHouseTimings = (type) => updInHouse(type, (x) => ({ ...x, windows: null, defaults: null }));
  const [ihDraft, setIhDraft] = useState({});
  const addInHouseWindow = (type) => {
    const label = (ihDraft[type] || "").trim();
    if (!label) return;
    const id = "h" + Date.now().toString(36).slice(-5);
    updInHouseTimings(type, (b) => ({ ...b, windows: [...b.windows, { id, label }] }));
    setIhDraft((prev) => ({ ...prev, [type]: "" }));
  };
  const removeInHouseWindow = (type, id) => updInHouseTimings(type, (b) => (b.windows.length <= 1 ? b : {
    windows: b.windows.filter((w) => w.id !== id),
    defaults: Object.fromEntries(Object.entries(b.defaults).map(([ph, ids]) => [ph, (Array.isArray(ids) ? ids : []).filter((z) => z !== id)])),
  }));
  const toggleInHousePhase = (type, phase, id) => updInHouseTimings(type, (b) => {
    const cur = Array.isArray(b.defaults[phase]) ? b.defaults[phase] : [];
    return { ...b, defaults: { ...b.defaults, [phase]: cur.includes(id) ? cur.filter((z) => z !== id) : [...cur, id] } };
  });
  const types = Object.keys(schemes);
  const inHouseSet = types.filter((t) => inHouse[t] && (inHouse[t].rate != null || Array.isArray(inHouse[t].windows))).length;

  const [newTypeName, setNewTypeName] = useState("");
  const [winDraft, setWinDraft] = useState({});
  const [confirmRemove, setConfirmRemove] = useState("");

  const PHASES = [
    { id: "minusOne", label: "-1 Day (Early Setup)", emoji: "⏮️" },
    { id: "event", label: "Function Day", emoji: "🎉" },
    { id: "dismantle", label: "Dismantle Day", emoji: "🧹" },
  ];

  const upsertType = (type, row) => {
    supabase.from("labour_types").upsert({ type_name: type, ...row }, { onConflict: "type_name" }).then(() => {}, () => {});
  };
  const updScheme = (type, mutator) => {
    const ex = schemes[type] || { rate: 500, windows: [] };
    const next = mutator({ ...ex, windows: [...(ex.windows || [])] });
    upsertType(type, { dihari_rate: next.rate, dihari_windows: next.windows });
  };
  const updDefault = (type, phase, windowIds) => {
    const ex = defaults[type] || { minusOne: [], event: [], dismantle: [] };
    upsertType(type, { default_windows: { ...ex, [phase]: windowIds } });
  };
  const togglePhaseWindow = (type, phase, winId) => {
    const cur = (defaults[type] || {})[phase] || [];
    updDefault(type, phase, cur.includes(winId) ? cur.filter((x) => x !== winId) : [...cur, winId]);
  };
  const addLabourType = () => {
    const clean = (newTypeName || "").trim();
    if (!clean) return;
    if (schemes[clean]) { setNewTypeName(""); return; }
    upsertType(clean, {
      dihari_rate: 500, dihari_windows: [{ id: "m", label: "9 AM – 5 PM" }],
      default_windows: { minusOne: [], event: ["m"], dismantle: [] },
    });
    setNewTypeName("");
  };
  const removeLabourType = (type) => {
    // Clears only the dihari-side columns — a type can still hold labourTiers config (tier/
    // minimum/subCatBatches, the OTHER admin panel's columns on this same row), so this must never
    // delete the row outright.
    supabase.from("labour_types").update({ dihari_rate: null, dihari_windows: null, default_windows: null }).eq("type_name", type).then(() => {}, () => {});
    setConfirmRemove("");
  };
  const addWindowForType = (type) => {
    const label = (winDraft[type] || "").trim();
    if (!label) return;
    const id = "w" + Date.now().toString(36).slice(-5);
    updScheme(type, (x) => ({ ...x, windows: [...x.windows, { id, label }] }));
    setWinDraft((prev) => ({ ...prev, [type]: "" }));
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="font-semibold text-gray-800">💰 Dihari Timings</h4>
        <p className="text-sm text-gray-500 mt-0.5">{mode === "vendor"
          ? "Define dihari windows + rate for each labour type. Pre-tick which windows apply per phase. Studio Deal Check uses these for booking-level day-wise manpower forecast."
          : "Our own staff's price per dihari and dihari timings for each labour type."}</p>
      </div>

      <div role="tablist" aria-label="Labour" className="flex flex-wrap gap-2">
        {[["vendor", "🧑‍🔧 Vendor labour", types.length], ["inhouse", "🏠 In-house labour", inHouseSet]].map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={mode === id} onClick={() => setMode(id)}
            className={"text-sm px-4 py-2 rounded-full border font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 " + (mode === id ? "bg-indigo-600 border-indigo-700 text-white" : "bg-white border-gray-200 text-gray-600 hover:bg-gray-50")}>
            {label}{id === "inhouse" && <span className={"ml-1.5 text-xs " + (mode === id ? "text-indigo-200" : "text-gray-400")}>{n}/{types.length}</span>}
          </button>
        ))}
      </div>

      {mode === "inhouse" && (
        <>
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
            <p className="font-semibold mb-1">📖 How this works</p>
            <ol className="list-decimal list-inside space-y-0.5">
              <li><b>Price</b> — ₹ per dihari per person for our own staff of that type.</li>
              <li><b>Where it is used</b> — Planning → Dept Ops → Manpower plan: split a shift into In-house / Vendor. The in-house count is billed at this price, the vendor count at the vendor price.</li>
              <li><b>Blank</b> — the vendor price is used. A shift nobody split stays at the vendor price.</li>
              <li><b>Windows</b> — in-house dihari timings. Until you change one they are the vendor timings. A split shift is billed one in-house dihari per in-house window its hours touch (vendor 9 AM – 6 PM over in-house 9 AM – 5 PM and 5 PM – 11 PM = 2 dihari).</li>
            </ol>
          </div>
          {types.length === 0 && <div className="text-center py-10 text-gray-400 text-sm border border-dashed rounded-xl">No labour types yet. Add them under Vendor labour first.</div>}
          {types.map((type) => {
            const sc = schemes[type] || { rate: 0, windows: [] };
            const ih = inHouse[type] && inHouse[type].rate != null ? inHouse[type].rate : "";
            const wins = ihWins(type);
            const ihd = ihDefaults(type);
            return (
              <div key={type} className="bg-white border rounded-xl overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b flex-wrap">
                  <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-sm font-bold text-gray-800">🏠 {type}</span>
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-500">₹</span>
                      <input type="number" min="0" step="50" value={ih} placeholder={String(sc.rate || 0)} disabled={!setSettings}
                        aria-label={`In-house ${type} price per dihari`}
                        onChange={(e) => setInHouseRate(type, e.target.value)}
                        className="w-24 border rounded px-2 py-1 text-sm font-bold text-indigo-700 text-center placeholder:text-gray-300 placeholder:font-normal disabled:opacity-50" />
                      <span className="text-xs text-gray-500">/ dihari</span>
                    </div>
                    <span className="text-xs text-gray-400">{ih === "" ? `uses the vendor price ₹${Number(sc.rate || 0).toLocaleString("en-IN")}` : `vendor ₹${Number(sc.rate || 0).toLocaleString("en-IN")}`}</span>
                  </div>
                  {ih !== "" && setSettings && <button onClick={() => setInHouseRate(type, "")} className="text-gray-400 hover:text-red-500 text-sm">✕ Clear</button>}
                </div>
                <div className="px-4 py-3 border-b">
                  <div className="flex items-center justify-between gap-2 mb-2 flex-wrap">
                    <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide">⏰ Dihari Windows {!ownTimings(type) && <span className="normal-case font-normal text-gray-400 tracking-normal">· same as vendor until you change one</span>}</p>
                    {ownTimings(type) && setSettings && <button onClick={() => resetInHouseTimings(type)} className="text-xs text-gray-400 hover:text-indigo-700">↺ Use vendor timings</button>}
                  </div>
                  <div className="flex flex-wrap gap-2 items-center">
                    {wins.map((w, wi) => (
                      <div key={w.id} className="flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1">
                        <input value={w.label} disabled={!setSettings} aria-label={`In-house ${type} window ${wi + 1}`}
                          onChange={(e) => updInHouseTimings(type, (bb) => ({ ...bb, windows: bb.windows.map((x) => (x.id === w.id ? { ...x, label: e.target.value } : x)) }))}
                          className="text-xs bg-transparent border-none outline-none w-28 font-medium text-indigo-800" />
                        {wins.length > 1 && setSettings && <button onClick={() => removeInHouseWindow(type, w.id)} aria-label={`Remove ${w.label}`} className="text-indigo-400 hover:text-red-500 text-xs leading-none">×</button>}
                      </div>
                    ))}
                    {wins.length === 0 && <span className="text-xs text-gray-300 italic">No windows defined</span>}
                    {setSettings && (
                      <div className="flex items-center gap-1">
                        <input value={ihDraft[type] || ""} onChange={(e) => setIhDraft((prev) => ({ ...prev, [type]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") addInHouseWindow(type); }}
                          placeholder="+ Window label (Enter)" className="text-xs border border-dashed border-indigo-300 rounded-lg px-2 py-1 w-40 focus:w-48 transition-all focus:border-indigo-400 outline-none placeholder-indigo-300" />
                        {(ihDraft[type] || "").trim() && <button onClick={() => addInHouseWindow(type)} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-1 rounded font-bold">✓</button>}
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-gray-400 mt-2">Write times like "9 AM – 5 PM". A split shift is billed one in-house dihari per window its hours touch.</p>
                </div>
                <div className="px-4 py-3">
                  <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">✅ Default Windows Per Phase</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                    {PHASES.map((ph) => (
                      <div key={ph.id} className="border border-gray-200 bg-gray-50 rounded-lg p-2">
                        <p className="text-xs font-bold text-gray-700 mb-1">{ph.emoji} {ph.label}</p>
                        <div className="flex flex-wrap gap-1">
                          {wins.map((w) => {
                            const on = (ihd[ph.id] || []).includes(w.id);
                            return (
                              <button key={w.id} onClick={() => toggleInHousePhase(type, ph.id, w.id)} disabled={!setSettings}
                                className={"text-[10px] px-2 py-0.5 rounded-full border font-medium " + (on ? "bg-indigo-600 border-indigo-700 text-white" : "bg-white border-gray-200 text-gray-400")}>
                                {on ? "✓ " : ""}{w.label}
                              </button>
                            );
                          })}
                          {wins.length === 0 && <span className="text-[10px] text-gray-300 italic">No windows defined</span>}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })}
        </>
      )}

      {mode === "vendor" && (<>

      <div className="flex gap-2 items-end bg-indigo-50 border border-indigo-200 rounded-xl p-3">
        <div className="flex-1">
          <label className="text-xs text-indigo-700 font-medium">+ Add labour type</label>
          <input value={newTypeName} onChange={(e) => setNewTypeName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") addLabourType(); }}
            placeholder="e.g. Tent House Worker" className="w-full border border-indigo-300 rounded-lg px-3 py-2 text-sm bg-white" />
        </div>
        <button onClick={addLabourType} disabled={!newTypeName.trim()} className="bg-indigo-600 hover:bg-indigo-700 disabled:bg-gray-300 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add</button>
      </div>

      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs text-amber-800">
        <p className="font-semibold mb-1">📖 How this works</p>
        <ol className="list-decimal list-inside space-y-0.5">
          <li><b>Rate</b> — ₹ paid per dihari (one time-window block) per person.</li>
          <li><b>Windows</b> — each touched window = 1 dihari. e.g. work 9 AM – 2 AM crossing 3 Fabric Bangali windows = 3 dihari.</li>
          <li><b>Default ticks</b> — pre-tick when salesperson opens a booking. Still untickable per day in Studio Deal Check.</li>
        </ol>
      </div>

      {types.length === 0 && <div className="text-center py-10 text-gray-400 text-sm border border-dashed rounded-xl">No labour types yet. Add one above.</div>}

      {types.map((type) => {
        const sc = schemes[type] || { rate: 500, windows: [] };
        const d = defaults[type] || { minusOne: [], event: [], dismantle: [] };
        const wins = sc.windows || [];
        const pendingRemove = confirmRemove === type;
        return (
          <div key={type} className="bg-white border rounded-xl overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-50 border-b flex-wrap">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm font-bold text-gray-800">👷 {type}</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-500">₹</span>
                  <input type="number" min="0" step="50" value={sc.rate} onChange={(e) => updScheme(type, (x) => ({ ...x, rate: parseInt(e.target.value) || 0 }))} className="w-24 border rounded px-2 py-1 text-sm font-bold text-indigo-700 text-center" />
                  <span className="text-xs text-gray-500">/ dihari</span>
                </div>
              </div>
              {pendingRemove ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-red-600 font-medium">Remove this type?</span>
                  <button onClick={() => removeLabourType(type)} className="text-xs bg-red-600 hover:bg-red-700 text-white px-3 py-1 rounded font-medium">Yes, remove</button>
                  <button onClick={() => setConfirmRemove("")} className="text-xs bg-gray-200 hover:bg-gray-300 text-gray-700 px-3 py-1 rounded font-medium">Cancel</button>
                </div>
              ) : (
                <button onClick={() => setConfirmRemove(type)} className="text-gray-300 hover:text-red-500 text-sm">🗑 Remove</button>
              )}
            </div>

            <div className="px-4 py-3 border-b">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">⏰ Dihari Windows</p>
              <div className="flex flex-wrap gap-2 items-center">
                {wins.map((w, wi) => (
                  <div key={w.id} className="flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1">
                    <input value={w.label} onChange={(e) => updScheme(type, (x) => { const ws = [...x.windows]; ws[wi] = { ...ws[wi], label: e.target.value }; return { ...x, windows: ws }; })}
                      className="text-xs bg-transparent border-none outline-none w-28 font-medium text-indigo-800" />
                    <button onClick={() => {
                      if (wins.length <= 1) return;
                      updScheme(type, (x) => ({ ...x, windows: x.windows.filter((_, i) => i !== wi) }));
                      PHASES.forEach((p) => { const cur = (defaults[type] || {})[p.id] || []; if (cur.includes(w.id)) updDefault(type, p.id, cur.filter((z) => z !== w.id)); });
                    }} className="text-indigo-400 hover:text-red-500 text-xs leading-none">×</button>
                  </div>
                ))}
                <div className="flex items-center gap-1">
                  <input value={winDraft[type] || ""} onChange={(e) => setWinDraft((prev) => ({ ...prev, [type]: e.target.value }))} onKeyDown={(e) => { if (e.key === "Enter") addWindowForType(type); }}
                    placeholder="+ Window label (Enter)" className="text-xs border border-dashed border-indigo-300 rounded-lg px-2 py-1 w-40 focus:w-48 transition-all focus:border-indigo-400 outline-none placeholder-indigo-300" />
                  {(winDraft[type] || "").trim() && <button onClick={() => addWindowForType(type)} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-2 py-1 rounded font-bold">✓</button>}
                </div>
              </div>
            </div>

            <div className="px-4 py-3">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">✅ Default Windows Per Phase</p>
              <p className="text-[10px] text-gray-400 mb-2">Pre-ticked when salesperson opens a booking. Still untickable per day.</p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                {PHASES.map((ph) => (
                  <div key={ph.id} className="border border-gray-200 bg-gray-50 rounded-lg p-2">
                    <p className="text-xs font-bold text-gray-700 mb-1">{ph.emoji} {ph.label}</p>
                    <div className="flex flex-wrap gap-1">
                      {wins.map((w) => {
                        const on = (d[ph.id] || []).includes(w.id);
                        return (
                          <button key={w.id} onClick={() => togglePhaseWindow(type, ph.id, w.id)}
                            className={"text-[10px] px-2 py-0.5 rounded-full border font-medium " + (on ? "bg-indigo-600 border-indigo-700 text-white" : "bg-white border-gray-200 text-gray-400")}>
                            {on ? "✓ " : ""}{w.label}
                          </button>
                        );
                      })}
                      {wins.length === 0 && <span className="text-[10px] text-gray-300 italic">No windows defined</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        );
      })}

      <div className="bg-green-50 border border-green-100 rounded-xl p-3 text-xs text-green-800">
        <p className="font-semibold mb-1">💡 Studio integration</p>
        <p>Studio Deal Check fetches this on booking open. For each type, Studio computes people count per ceremony, takes cumulative MAX across days, multiplies by ticked windows × rate. Salesperson can untick any window for any day to model gaps.</p>
      </div>
      </>)}
    </div>
  );
}
