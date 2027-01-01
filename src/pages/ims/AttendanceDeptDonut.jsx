import { useState } from "react";
import { deptStaffSplit, donutArcs } from "../../lib/ims/attendanceDeptSplit";

// IMS → Attendance → Attendance Log (Daily): the day's staff as a donut by department, with a
// list beside it (owner ask 2027-01-01: "interactive graph pie chart type dikhao"). Hover / focus
// a slice or a row to read it in the centre; click to show only that department in the log below
// (click again to show all). Slices keep each department's own colour (the group-header dot).
const SIZE = 168;
const C = SIZE / 2;

export default function AttendanceDeptDonut({ rows, deptByUserId, isAdminByUserId, depts, swatchOf, selected, onSelect, selectable }) {
  const [hover, setHover] = useState(null);
  const split = deptStaffSplit({ rows, deptByUserId, isAdminByUserId, depts });
  const total = split.reduce((s, x) => s + x.staff, 0);
  if (!total) return null;
  const arcs = donutArcs(split.map((x) => x.staff), { cx: C, cy: C, r: C - 6, r0: C - 34 });
  const totalIn = split.reduce((s, x) => s + x.inNow, 0);
  const picked = selected && selected !== "all" ? selected : null;
  const focus = split.find((x) => x.dept === (hover || picked)) || null;
  const canPick = (d) => !selectable || selectable.has(d);
  const pick = (d) => { if (canPick(d)) onSelect(picked === d ? "all" : d); };
  const pct = (n) => `${Math.round((n / total) * 100)}%`;

  return (
    <div className="mx-5 mt-3 rounded-xl ring-1 ring-gray-100 bg-white px-4 py-4">
      <div className="flex items-baseline justify-between gap-3">
        <h4 className="text-xs font-semibold text-gray-700">Staff by department</h4>
        <p className="text-[11px] text-gray-500 truncate">{picked ? `Showing ${picked} only · tap again for all` : "Tap a department to show only it"}</p>
      </div>
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
        <div className="relative mx-auto sm:mx-0 shrink-0 w-[168px] h-[168px]" onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="w-full h-full overflow-visible" role="img"
            aria-label={`${total} staff today: ${split.map((x) => `${x.dept} ${x.staff}`).join(", ")}`}>
            {split.map((x, i) => {
              const a = arcs[i];
              if (!a) return null;
              const lit = focus ? focus.dept === x.dept : true;
              return (
                <path key={x.dept} d={a.d} aria-hidden="true"
                  onMouseEnter={() => setHover(x.dept)} onClick={() => pick(x.dept)}
                  className={"stroke-white stroke-2 [transform-box:view-box] origin-center transition-[scale,opacity] duration-200 ease-out motion-reduce:transition-none "
                    + swatchOf(x.dept).fill + (canPick(x.dept) ? " cursor-pointer" : "")
                    + (focus?.dept === x.dept ? " scale-[1.04]" : "") + (lit ? "" : " opacity-30")} />
              );
            })}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center px-10" aria-live="polite">
            {focus ? (
              <>
                <span className="text-2xl font-semibold text-gray-900 tabular-nums leading-none">{focus.staff}</span>
                <span className="mt-1 text-[11px] font-semibold text-gray-700 truncate max-w-full">{focus.dept}</span>
                <span className="mt-0.5 text-[10px] text-gray-500 tabular-nums">{pct(focus.staff)} · {focus.inNow} in now</span>
              </>
            ) : (
              <>
                <span className="text-2xl font-semibold text-gray-900 tabular-nums leading-none">{total}</span>
                <span className="mt-1 text-[11px] font-semibold text-gray-700">staff</span>
                <span className="mt-0.5 text-[10px] text-gray-500 tabular-nums">{totalIn} in now</span>
              </>
            )}
          </div>
        </div>
        <ul className="flex-1 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-1" aria-label="Staff by department">
          {split.map((x) => {
            const on = picked === x.dept;
            const dim = focus && focus.dept !== x.dept;
            const sw = swatchOf(x.dept);
            return (
              <li key={x.dept}>
                <button type="button" onClick={() => pick(x.dept)} disabled={!canPick(x.dept)} aria-pressed={on}
                  onMouseEnter={() => setHover(x.dept)} onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(x.dept)} onBlur={() => setHover(null)}
                  title={canPick(x.dept) ? (on ? "Show all departments" : `Show only ${x.dept}`) : "Not a department filter"}
                  className={"w-full min-h-10 flex items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left transition-[background-color,opacity] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-default "
                    + (on ? "bg-gray-100 ring-1 ring-gray-200" : "hover:bg-gray-50") + (dim ? " opacity-50" : "")}>
                  <span aria-hidden="true" className={"w-2.5 h-2.5 rounded-full shrink-0 " + sw.dot} />
                  <span className="flex-1 min-w-0 truncate text-xs font-medium text-gray-800">{x.dept}</span>
                  <span className="text-[11px] text-gray-500 tabular-nums">{x.inNow} in</span>
                  <span className="w-7 text-right text-xs font-semibold text-gray-900 tabular-nums">{x.staff}</span>
                  <span className="w-9 text-right text-[11px] text-gray-500 tabular-nums">{pct(x.staff)}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
