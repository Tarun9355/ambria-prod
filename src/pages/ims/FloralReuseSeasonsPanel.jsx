import { useState } from "react";
import { normalizeReuseSeasons, monthsInRange, MONTH_SHORT, DEFAULT_FLOWER_REUSE_PCT } from "../../lib/studio/floralReuseSeasons";

// IMS → Admin → Settings → 🌸 Mandi Prices: for each month, how much of the flowers of the function right before can be
// used again (owner ask 2026-12-11: in summer flowers wilt and can't be reused). Set a range of months in one go
// (From → To → %), or fix one month in its own box. Saved as settings key "floralReuseSeasons" = { byMonth }; the floral
// engine (floralCost.js) reads it in Studio Build, Deal Check and the IMS floral plan.
const toPct = (raw) => { const n = parseFloat(raw); return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0; };

export default function FloralReuseSeasonsPanel({ settings, setSettings }) {
  const { byMonth } = normalizeReuseSeasons(settings.floralReuseSeasons);
  const [from, setFrom] = useState(4);
  const [to, setTo] = useState(6);
  const [pct, setPct] = useState("30");
  const [done, setDone] = useState("");
  const range = monthsInRange(from, to);
  const rangeLabel = from === to ? MONTH_SHORT[from - 1] : `${MONTH_SHORT[from - 1]} – ${MONTH_SHORT[to - 1]}`;

  const saveMonths = (months, value) => setSettings((s) => {
    const cur = normalizeReuseSeasons(s.floralReuseSeasons).byMonth;
    const next = { ...cur };
    months.forEach((m) => { next[m] = value; });
    return { ...s, floralReuseSeasons: { byMonth: next } };
  });
  const apply = () => { const v = toPct(pct); saveMonths(range, v); setDone(`${rangeLabel} set to ${v}%`); };
  const allDefault = MONTH_SHORT.every((_, k) => byMonth[k + 1] === DEFAULT_FLOWER_REUSE_PCT);
  const selectCls = "border rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-400";

  return (
    <div className="bg-white border rounded-xl p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-1">
        <label className="text-sm font-medium text-gray-700">♻️ Flower reuse % (month-wise)</label>
        {!allDefault && (
          <button type="button" onClick={() => { setSettings((s) => ({ ...s, floralReuseSeasons: { byMonth: {} } })); setDone(`All months set to ${DEFAULT_FLOWER_REUSE_PCT}%`); }}
            className="text-xs text-gray-500 hover:text-gray-800 px-2 py-1 rounded focus:outline-none focus:ring-2 focus:ring-green-400">
            Reset all to {DEFAULT_FLOWER_REUSE_PCT}%
          </button>
        )}
      </div>
      <p className="text-xs text-gray-500 mb-3">
        How much of the previous function's flowers can be used again. Example: <b className="text-gray-700">80%</b> — the previous
        function used 10 kg roses, so 8 kg are reused and only the rest is bought. In summer flowers wilt, so keep it low.
      </p>

      {/* Set a range of months at once */}
      <div className="flex flex-wrap items-center gap-2 mb-3 p-3 rounded-lg bg-green-50 border border-green-200">
        <span className="text-sm text-gray-700">From</span>
        <select value={from} onChange={(e) => { setFrom(Number(e.target.value)); setDone(""); }} aria-label="From month" className={selectCls}>
          {MONTH_SHORT.map((n, k) => <option key={n} value={k + 1}>{n}</option>)}
        </select>
        <span className="text-sm text-gray-700">to</span>
        <select value={to} onChange={(e) => { setTo(Number(e.target.value)); setDone(""); }} aria-label="To month" className={selectCls}>
          {MONTH_SHORT.map((n, k) => <option key={n} value={k + 1}>{n}</option>)}
        </select>
        <span className="text-sm text-gray-700">→</span>
        <input type="number" min="0" max="100" step="5" value={pct} aria-label="Reuse percent for these months"
          onChange={(e) => { setPct(e.target.value); setDone(""); }}
          onKeyDown={(e) => { if (e.key === "Enter") apply(); }}
          className="w-16 border rounded-lg px-2 py-1.5 text-sm font-bold text-center bg-white focus:outline-none focus:ring-2 focus:ring-green-400" />
        <span className="text-sm text-gray-500">%</span>
        <button type="button" onClick={apply}
          className="px-3 py-1.5 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 focus:outline-none focus:ring-2 focus:ring-green-400 focus:ring-offset-1">
          Apply to {range.length === 1 ? rangeLabel : `${rangeLabel} (${range.length} months)`}
        </button>
        {done && <span className="text-xs text-green-700" role="status">✓ {done}</span>}
      </div>

      {/* Result per month - each box can still be changed on its own */}
      <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-2">
        {MONTH_SHORT.map((name, k) => {
          const m = k + 1;
          const changed = byMonth[m] !== DEFAULT_FLOWER_REUSE_PCT;
          const inRange = range.includes(m);
          return (
            <label key={name} className={"rounded-lg border px-2 py-2 text-center " + (changed ? "bg-amber-50 border-amber-300" : "bg-gray-50 border-gray-200") + (inRange ? " ring-2 ring-green-400" : "")}>
              <span className="block text-xs font-medium text-gray-600 mb-1">{name}</span>
              <span className="inline-flex items-center gap-0.5">
                <input type="number" min="0" max="100" step="5" value={byMonth[m]} aria-label={`${name} reuse percent`}
                  onChange={(e) => { saveMonths([m], toPct(e.target.value)); setDone(""); }}
                  className="w-12 border rounded px-1 py-1 text-sm font-bold text-center bg-white focus:outline-none focus:ring-2 focus:ring-green-400" />
                <span className="text-xs text-gray-400">%</span>
              </span>
            </label>
          );
        })}
      </div>
      <p className="text-[11px] text-gray-400 mt-2">Green outline = the months picked above. Amber = changed from {DEFAULT_FLOWER_REUSE_PCT}%.</p>
    </div>
  );
}
