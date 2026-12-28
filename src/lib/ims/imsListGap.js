// What IMS Planning's Inventory blocked list holds beyond the income Deal Check synced, per department - the real part of the
// "+₹X extra in list" / "−₹X less in list" beside IMS's Inventory blocked figure (DepartmentOpsTab invTileNote). Deal Check's
// P&L counts it in the Inventory rental actual, never the planned (owner 2026-12-28: "add on wala total aayega actuals mai and
// planned mai bina add on ke total"; Simran Tenting: ₹80,017 in income, the Truss plan edited in IMS, ₹77,737 in IMS).
// Two things count:
//   - a Truss plan edit made in IMS (pillars / beams changed): the list with the edits less the list without them;
//   - a Custom ceiling / masking panel picked in Build: on the list at its rent, but in no income head (Deal Check's cost split
//     leaves it out), so it was missing from the P&L altogether.
// The rest of a list-vs-income difference is not counted: a deal synced before 25 Dec 2026 carries its truss pieces at ₹0 on the
// list (KAMAL 14 Dec: −₹7,013 "less in list" is the whole truss steel, still really used), and the remainder is rounding.
import { blockedGroupedFor } from "./deptLoadList";

const listSum = (rows) => (rows || []).reduce((s, x) => s + (Number(x?.total) || 0), 0);
const isPanel = (x) => !!(x && (x.customCeilingZone || x.customMaskingZone));

// sel = the event order's data (expanded) with its id; trussZones = makeEventPlans(...).trussPlanOf() (needed for Tenting's
// Truss plan edits). Returns { [dept]: { listGap, trussPlanGap, panels, panelRows } } for each department with something to add.
export function imsListGapsOf({ sel, inventory, catToDept, trussInv, trussZones = null, depts = [] }) {
  const out = {};
  if (!sel || !sel.deptInventory) return out;
  depts.forEach((d) => {
    const snap = sel.deptInventory[d];
    if (!Array.isArray(snap) || !snap.length) return;
    let trussPlanGap = 0;
    if (d === "Tenting" && trussZones) {
      const opts = { sel, inventory, blocks: {}, catToDept, trussInv };
      trussPlanGap = Math.round(listSum(blockedGroupedFor(d, { ...opts, trussZones })) - listSum(blockedGroupedFor(d, opts)));
    }
    const panelRows = snap.filter((x) => isPanel(x) && (Number(x.total) || 0) > 0)
      .map((x) => ({ name: x.name, qty: Number(x.qty) || 0, total: Math.round(Number(x.total) || 0), kind: x.customCeilingZone ? "ceiling" : "masking" }));
    const panels = panelRows.reduce((s, r) => s + r.total, 0);
    const listGap = trussPlanGap + panels;
    if (!listGap) return;
    out[d] = { listGap, trussPlanGap, panels, panelRows };
  });
  return out;
}
