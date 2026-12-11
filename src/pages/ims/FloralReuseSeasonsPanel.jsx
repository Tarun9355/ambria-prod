import { normalizeReuseSeasons, MONTH_SHORT, DEFAULT_FLOWER_REUSE_PCT } from "../../lib/studio/floralReuseSeasons";

// IMS → Admin → Settings → 🌸 Mandi Prices: for each month, how much of the flowers of the function right before can be
// used again (owner ask 2026-12-11: in summer flowers wilt and can't be reused). One box per month, nothing else.
// Saved as settings key "floralReuseSeasons" = { byMonth }; the floral engine (floralCost.js) reads it in Studio Build,
// Deal Check and the IMS floral plan.
export default function FloralReuseSeasonsPanel({ settings, setSettings }) {
  const { byMonth } = normalizeReuseSeasons(settings.floralReuseSeasons);
  const setMonth = (m, raw) => {
    const n = parseFloat(raw);
    const pct = Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0;
    setSettings((s) => ({ ...s, floralReuseSeasons: { byMonth: { ...normalizeReuseSeasons(s.floralReuseSeasons).byMonth, [m]: pct } } }));
  };
  const allDefault = MONTH_SHORT.every((_, k) => byMonth[k + 1] === DEFAULT_FLOWER_REUSE_PCT);

  return (
    <div className="bg-white border rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <label className="text-sm font-medium text-gray-700">♻️ Flower reuse % (month-wise)</label>
        {!allDefault && (
          <button type="button" onClick={() => setSettings((s) => ({ ...s, floralReuseSeasons: { byMonth: {} } }))}
            className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-green-400">
            Reset all to {DEFAULT_FLOWER_REUSE_PCT}%
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 mb-3">
        How much of the previous function's flowers can be used again. Example: <b className="text-gray-700">80%</b> — the previous
        function used 10 kg roses, so 8 kg are reused and only the rest is bought. In summer flowers wilt, so keep it low.
      </p>
      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
        {MONTH_SHORT.map((name, k) => {
          const m = k + 1;
          const changed = byMonth[m] !== DEFAULT_FLOWER_REUSE_PCT;
          return (
            <label key={name} className={"rounded-lg border px-2 py-2 text-center " + (changed ? "bg-amber-50 border-amber-300" : "bg-gray-50 border-gray-200")}>
              <span className="block text-xs font-medium text-gray-600 mb-1">{name}</span>
              <span className="inline-flex items-center gap-0.5">
                <input type="number" min="0" max="100" step="5" value={byMonth[m]} aria-label={`${name} reuse percent`}
                  onChange={(e) => setMonth(m, e.target.value)}
                  className="w-12 border rounded px-1 py-1 text-sm font-bold text-center bg-white focus:outline-none focus:ring-2 focus:ring-green-400" />
                <span className="text-xs text-gray-400">%</span>
              </span>
            </label>
          );
        })}
      </div>
    </div>
  );
}
