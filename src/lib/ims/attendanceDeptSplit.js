// IMS → Attendance → Attendance Log (Daily): the day's staff split by department, for the donut
// (owner ask 2027-01-01: "interactive graph pie chart type dikhao").
//
// One person counts once, under the same department the list files them under: Admin first, then
// the user's primary department (the first of theirs that is a known department), else
// "Unassigned". "In now" = the person's last punch of the day is an In.

export function deptStaffSplit({ rows, deptByUserId = {}, isAdminByUserId = {}, depts = [] }) {
  const lastByUser = new Map();
  (rows || []).forEach((r) => {
    if (!r || r.user_id == null) return;
    const prev = lastByUser.get(r.user_id);
    if (!prev || String(r.at || "") >= String(prev.at || "")) lastByUser.set(r.user_id, r);
  });
  const known = new Set(depts);
  const byDept = new Map();
  lastByUser.forEach((last, uid) => {
    let d = "Unassigned";
    if (isAdminByUserId[uid]) d = "Admin";
    else {
      const ds = deptByUserId[uid];
      if (Array.isArray(ds) && ds.length) d = ds.find((x) => known.has(x)) || ds[0];
    }
    const cur = byDept.get(d) || { dept: d, staff: 0, inNow: 0 };
    cur.staff += 1;
    if (last.type === "in") cur.inNow += 1;
    byDept.set(d, cur);
  });
  // Biggest first (easiest to read round a ring); ties keep the departments' own order.
  const order = [...depts, "Admin", "Unassigned"];
  const rank = (d) => { const i = order.indexOf(d); return i < 0 ? order.length : i; };
  return [...byDept.values()].sort((a, b) => b.staff - a.staff || rank(a.dept) - rank(b.dept));
}

// SVG ring-segment paths for values (outer radius r, inner radius r0), starting at 12 o'clock and
// going clockwise. A single value makes a whole ring (two half arcs, since one arc can't close).
export function donutArcs(values, { cx = 0, cy = 0, r = 1, r0 = 0.6 } = {}) {
  const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
  if (!total) return values.map(() => null);
  const pt = (rad, a) => [cx + rad * Math.sin(a), cy - rad * Math.cos(a)];
  const f = (n) => Math.round(n * 1000) / 1000;
  const seg = (a0, a1) => {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(r, a0), [x1, y1] = pt(r, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
    return `M${f(x0)} ${f(y0)}A${r} ${r} 0 ${large} 1 ${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}A${r0} ${r0} 0 ${large} 0 ${f(x3)} ${f(y3)}Z`;
  };
  let a = 0;
  return values.map((v) => {
    if (!(v > 0)) return null;
    const a1 = a + (v / total) * Math.PI * 2;
    const d = v === total ? seg(0, Math.PI) + seg(Math.PI, Math.PI * 2) : seg(a, a1);
    const mid = (a + a1) / 2;
    a = a1;
    return { d, mid, share: v / total };
  });
}
