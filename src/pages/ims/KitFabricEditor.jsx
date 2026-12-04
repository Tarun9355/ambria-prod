import { KIT_FABRIC_UNIT } from "../../lib/studio/kitFabric.js";

// IMS kit editor: how much Fabric Stock cloth ONE kit takes (owner ask 2026-12-04: Buffet table Masking = 1.25 kg). Only
// the qty is set here (owner pick: one qty, in kg); the cloth is always Liza (owner ask 2026-12-04), its colour the
// salesperson picks in Studio Build (components/studio/KitFabricPicker.jsx). Counted in Fabric Stock and planning,
// never priced - the cloth is in the kit's own rate.
// rows / onChange(next): editForm.kitFabric ([{ qty }], one row).
export default function KitFabricEditor({ rows: rowsIn, onChange }) {
  const rows = Array.isArray(rowsIn) ? rowsIn : [];
  const qty = rows[0]?.qty ?? "";
  return (
    <div className="border-t border-indigo-200 pt-2 mt-1">
      <label className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold text-indigo-800">🧵 Liza cloth from Fabric Stock</span>
        <input type="number" inputMode="decimal" min="0" step="any" value={qty} placeholder="0"
          onChange={(e) => onChange(e.target.value === "" ? [] : [{ ...(rows[0] || {}), qty: e.target.value }])}
          className="w-20 px-2 py-1 text-xs text-right border border-indigo-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" />
        <span className="text-xs text-gray-600">{KIT_FABRIC_UNIT} per kit</span>
      </label>
      <p className="text-xs text-gray-600 italic mt-1">Always Liza; the salesperson picks its colour in Studio Build. Counted in Fabric Stock and planning, not priced.</p>
    </div>
  );
}
