import { KIT_FABRIC_KINDS, kitFabricKindMeta } from "../../lib/studio/kitFabric.js";

// IMS kit editor: the cloth this kit takes from Fabric Stock (owner ask 2026-12-04: Buffet table Masking = 1.25 kg of
// masking cloth). Kind + default colour + qty per ONE kit. Studio asks the salesperson for the colour when the kit is
// added (components/studio/KitFabricPicker.jsx); the kg / pcs are counted in Fabric Stock and planning, never priced -
// the cloth is in the kit's own rate.
// rows / onChange(next): editForm.kitFabric. trussInv: IMS Fabric Stock (lizaStock / maskingStock / curtainStock).
export default function KitFabricEditor({ rows: rowsIn, onChange, trussInv }) {
  const rows = Array.isArray(rowsIn) ? rowsIn : [];
  const upd = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const colourOpts = (kind) => {
    const meta = kitFabricKindMeta(kind);
    const seen = new Map();
    (trussInv?.[meta?.stockKey] || []).forEach((r) => {
      const c = String(r?.colour || "").trim();
      if (c && !seen.has(c.toLowerCase())) seen.set(c.toLowerCase(), c);
    });
    return [...seen.values()].sort((a, b) => a.localeCompare(b));
  };
  return (
    <div className="border-t border-indigo-200 pt-2 mt-1 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-indigo-800">🧵 Cloth from Fabric Stock</span>
        <button type="button" onClick={() => onChange([...rows, { kind: "masking", colour: "", qty: "" }])}
          className="text-xs font-semibold text-indigo-700 hover:text-indigo-900 px-2 py-1 rounded-lg hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300">+ Add cloth</button>
      </div>
      {rows.length === 0 && <p className="text-xs text-gray-500 italic">None. Add the cloth one kit uses (e.g. masking 1.25). Studio asks for the colour; it is counted in Fabric Stock, not priced.</p>}
      {rows.map((r, i) => {
        const meta = kitFabricKindMeta(r.kind) || KIT_FABRIC_KINDS[0];
        const opts = colourOpts(meta.key);
        return (
          <div key={i} className="flex flex-wrap items-center gap-2 bg-white border border-indigo-100 rounded-lg p-2">
            <div role="radiogroup" aria-label="Fabric" className="flex gap-1">
              {KIT_FABRIC_KINDS.map((k) => {
                const on = k.key === meta.key;
                return (
                  <button key={k.key} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) upd(i, { kind: k.key, colour: "" }); }}
                    className={`px-2.5 py-1 rounded-full text-xs border focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 ${on ? "bg-indigo-600 text-white border-indigo-600 font-semibold" : "bg-white text-gray-700 border-gray-200 hover:border-indigo-300"}`}>
                    {k.label}
                  </button>
                );
              })}
            </div>
            <select value={r.colour || ""} onChange={(e) => upd(i, { colour: e.target.value })} aria-label="Default colour"
              className="flex-1 min-w-[8rem] px-2 py-1 text-xs border border-gray-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300">
              <option value="">Default colour (Studio picks)</option>
              {r.colour && !opts.includes(r.colour) && <option value={r.colour}>{r.colour} (not in stock list)</option>}
              {opts.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs text-gray-600">
              <input type="number" min="0" step="any" value={r.qty ?? ""} onChange={(e) => upd(i, { qty: e.target.value })} aria-label={`Qty in ${meta.unit} per kit`}
                className="w-16 px-2 py-1 text-xs text-right border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-300" />
              {meta.unit} / kit
            </label>
            <button type="button" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove this cloth"
              className="text-red-500 hover:text-red-700 px-1.5 py-0.5 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-red-300">✕</button>
          </div>
        );
      })}
    </div>
  );
}
