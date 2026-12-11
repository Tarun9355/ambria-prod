import { normalizeReuseSeasons, reusePctForDate, monthsLabel, MONTH_SHORT, DEFAULT_FLOWER_REUSE_PCT } from "../../lib/studio/floralReuseSeasons";

// IMS → Admin → Settings → 🌸 Mandi Prices: the share of the flowers of the function right before that a
// function reuses, by month (owner ask 2026-12-11: in summer flowers wilt and can't be reused).
// Saved as settings key "floralReuseSeasons"; the floral engine (floralCost.js) reads it in Studio Build,
// Deal Check and the IMS floral plan.
const pctOf = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 0; };

export default function FloralReuseSeasonsPanel({ settings, setSettings }) {
  const cfg = normalizeReuseSeasons(settings.floralReuseSeasons);
  const save = (next) => setSettings((s) => ({ ...s, floralReuseSeasons: next }));
  const setRule = (i, patch) => save({ ...cfg, rules: cfg.rules.map((r, j) => (j === i ? { ...r, ...patch } : r)) });
  const takenBy = new Map();
  cfg.rules.forEach((r, i) => r.months.forEach((m) => takenBy.set(m, i)));
  const freeMonths = MONTH_SHORT.map((_, k) => k + 1).filter((m) => !takenBy.has(m));

  return (
    <div className="bg-white border rounded-xl p-4">
      <label className="text-sm font-medium text-gray-700 block mb-1">♻️ Flower reuse % by season</label>
      <p className="text-xs text-gray-500 mb-3">
        When a function uses the same flower colour as the function right before it (same or previous day), this share of that
        function's flowers is counted as reused and not bought again. Set a lower % for months when flowers don't last (summer).
        A month not in any season uses the default.
      </p>

      <div className="flex items-center gap-2 mb-3">
        <span className="text-xs text-gray-600">Default (all other months)</span>
        <input type="number" min="0" max="100" step="5" value={cfg.defaultPct} aria-label="Default reuse percent"
          onChange={(e) => save({ ...cfg, defaultPct: pctOf(e.target.value) })}
          className="w-16 border rounded-lg px-2 py-1.5 text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-green-400" />
        <span className="text-xs text-gray-400">%</span>
      </div>

      <div className="space-y-2">
        {cfg.rules.map((r, i) => (
          <div key={i} className="border rounded-lg p-3 bg-green-50/40">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className="text-xs font-semibold text-green-800">{monthsLabel(r.months) || "Pick months"}</span>
              <span className="text-xs text-gray-400">→</span>
              <input type="number" min="0" max="100" step="5" value={r.pct} aria-label={`Reuse percent for ${monthsLabel(r.months) || "this season"}`}
                onChange={(e) => setRule(i, { pct: pctOf(e.target.value) })}
                className="w-16 border rounded-lg px-2 py-1.5 text-xs font-bold text-center focus:outline-none focus:ring-2 focus:ring-green-400" />
              <span className="text-xs text-gray-400">% reused</span>
              <button type="button" onClick={() => save({ ...cfg, rules: cfg.rules.filter((_, j) => j !== i) })}
                className="ml-auto text-xs text-gray-400 hover:text-red-600 px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-red-300">
                Remove
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {MONTH_SHORT.map((name, k) => {
                const m = k + 1;
                const on = r.months.includes(m);
                const other = takenBy.has(m) && takenBy.get(m) !== i;
                return (
                  <button type="button" key={m} aria-pressed={on} disabled={other}
                    title={other ? `${name} is already in another season` : undefined}
                    onClick={() => setRule(i, { months: on ? r.months.filter((x) => x !== m) : [...r.months, m].sort((a, b) => a - b) })}
                    className={"px-2.5 py-1 rounded-full text-xs border transition-colors focus:outline-none focus:ring-2 focus:ring-green-400 " +
                      (on ? "bg-green-600 text-white border-green-600"
                        : other ? "bg-gray-50 text-gray-300 border-gray-200 cursor-not-allowed"
                          : "bg-white text-gray-600 border-gray-300 hover:border-green-400")}>
                    {name}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      <button type="button" disabled={!freeMonths.length}
        onClick={() => save({ ...cfg, rules: [...cfg.rules, { months: [], pct: DEFAULT_FLOWER_REUSE_PCT }] })}
        className="mt-2 text-xs font-medium text-green-700 hover:text-green-900 disabled:text-gray-300 px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-green-400">
        + Add season
      </button>

      {/* What each month ends up with */}
      <div className="grid grid-cols-6 sm:grid-cols-12 gap-1 mt-3">
        {MONTH_SHORT.map((name, k) => {
          const pct = reusePctForDate(cfg, `2000-${String(k + 1).padStart(2, "0")}-01`);
          return (
            <div key={name} className={"text-center rounded py-1 " + (takenBy.has(k + 1) ? "bg-green-50" : "bg-gray-50")}>
              <div className="text-[10px] text-gray-500">{name}</div>
              <div className="text-xs font-semibold text-gray-800 tabular-nums">{pct}%</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
