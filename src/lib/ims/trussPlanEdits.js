// ═══ TRUSS PLAN EDITS → INVENTORY BLOCKED ═══
//
// Owner ask (2026-12-02): a pillar / beam change made by hand in IMS Dept Ops' Truss plan
// (deptOps.Tenting.trussPlan[zoneKey].pillars / .beams) has to change Tenting's Inventory blocked
// list too. The list's truss lines ("Truss pillar 12ft", "Truss beam 10ft") come from Deal Check's
// snapshot, which never sees an IMS edit, so they kept Deal Check's own counts.
//
// For every zone the department edited, this works out the pieces Deal Check listed for it (the same
// resolver rule as Deal Check's Tenting lines and the Truss plan's own tiles) and the pieces the edit
// asks for, and moves each line by the difference: its qty, its rupees (that zone's own per-RFT rate x
// the piece's length - nothing for a Truss Repeat zone, which Deal Check lists at Rs 0) and that
// function's share (byFn). A size the snapshot did not have gets a line of its own; a line that drops
// to nothing goes.
//
// Pure: no React, no Supabase. Used by Dept Ops' list (and so its trucks, challans and PDF) and its
// "Calculation" breakdown, so the two can never disagree.

import { resolveBeamSegment, resolvePillarHeight } from "./trussEngine";
import { trussInvForMaterial, repeatCatFor } from "../studio/pricing";
import { isTrussFoc } from "../studio/foc.js";
import { trussPieceName, legacyTrussPieceName } from "../studio/trussLines.js";

const TRUSS_SUB = "truss structure";

// Is this zone one whose truss Deal Check puts on the Tenting list at all?
const zoneLoads = (z) => !!(z && z.row && z.pv?.topology && !isTrussFoc(z.row) && z.row.trussQty !== 0);

/**
 * One zone's truss pieces, as list lines.
 * `ed` = deptOps.Tenting.trussPlan[z.key] (or null): an array `pillars` replaces the pillar pieces (and the
 * beams set at the ground under them, `beam: true`), an array `beams` replaces the beam pieces.
 * @returns {{ name: string, ft: number, n: number, rateKind: "pillar" | "beam" }[]}
 */
export function trussZonePieces(z, ed, trussInv) {
  if (!zoneLoads(z)) return [];
  const matInv = trussInvForMaterial(trussInv, z.row.trussMaterial);
  const topo = z.pv.topology;
  const out = [];
  const push = (kind, ft, n, rateKind) => {
    const f = Number(ft) || 0, q = Number(n) || 0;
    if (!(f > 0) || !(q > 0)) return;
    out.push({ name: trussPieceName(kind, f, z.row.trussMaterial), ft: f, n: q, rateKind });
  };
  // pillars (a beam at the ground under a pillar joins its size's beam line, priced inside the pillar - lib/studio/trussLines)
  if (Array.isArray(ed?.pillars)) ed.pillars.forEach((g) => push(g?.beam ? "beam" : "pillar", g?.len, g?.n, "pillar"));
  else (topo.pillars || []).forEach((p) => (resolvePillarHeight(p.H, matInv).pieces || []).forEach((pc) => push(pc.type === "beam" ? "beam" : "pillar", pc.size, pc.qty, "pillar")));
  if (Array.isArray(ed?.beams)) ed.beams.forEach((g) => push("beam", g?.len, g?.n, "beam"));
  else (topo.beams || []).forEach((b) => (resolveBeamSegment(b.lengthFt, matInv).pieces || []).forEach((pc) => push("beam", pc.size, pc.qty, "beam")));
  return out;
}

// { name: { n, total } } for a zone's pieces, at that zone's own per-RFT rates
function sumPieces(pieces, z) {
  const c = z.pv.costs || {};
  const repeat = repeatCatFor(z.fn?.zones?.[z.zk], "truss");
  const rate = {
    pillar: !repeat && c.pillarRft > 0 ? c.pillarCost / c.pillarRft : 0,
    beam: !repeat && c.beamRft > 0 ? c.beamCost / c.beamRft : 0,
  };
  const m = {};
  pieces.forEach((p) => {
    const cur = m[p.name] || (m[p.name] = { n: 0, total: 0 });
    cur.n += p.n;
    cur.total += p.n * Math.round(p.ft * rate[p.rateKind]);
  });
  return m;
}

/**
 * The truss layout drawing's bay resolver (lib/ims/trussDiagramSvg's resolveBay) with the Truss plan's beam edit applied
 * (owner ask 2026-12-02: "diagram mai bhi changes"). Each bay is drawn from the edited beam sizes: pieces that add up to the
 * bay exactly if the edited sizes allow it (longest first), else the edited sizes laid end to end until the bay is covered.
 * No beam edit: `fallback` (the stock resolver) as before.
 * @param editedBeams deptOps.Tenting.trussPlan[key].beams - [{ n, len }]
 * @param fallback    (lengthFt) => number[]
 */
export function editedBayResolver(editedBeams, fallback) {
  const stock = {};
  (Array.isArray(editedBeams) ? editedBeams : []).forEach((g) => {
    const L = Number(g?.len) || 0, n = Number(g?.n) || 0;
    if (L > 0 && n > 0) stock[L] = (stock[L] || 0) + n;
  });
  const sizes = Object.keys(stock).map(Number).sort((a, b) => b - a);
  if (!sizes.length) return fallback;
  const c = (x) => Math.round(x * 100); // hundredths of a foot - a 7.5 ft piece stays exact
  return (lengthFt) => {
    const target = c(Number(lengthFt) || 0);
    if (!(target > 0)) return fallback ? fallback(lengthFt) : [];
    // 1. an exact fit from the edited sizes (no more of a size than the edit holds)
    let exact = null;
    const acc = [];
    const dfs = (i, left) => {
      if (exact) return;
      if (left === 0) { exact = acc.slice(); return; }
      if (i >= sizes.length || acc.length > 24) return;
      const s = c(sizes[i]);
      for (let k = Math.min(stock[sizes[i]], Math.floor(left / s)); k >= 0 && !exact; k--) {
        for (let j = 0; j < k; j++) acc.push(sizes[i]);
        dfs(i + 1, left - k * s);
        acc.length -= k;
      }
    };
    dfs(0, target);
    if (exact && exact.length) return exact;
    // 2. none: the longest edited piece that still fits, again and again, then the shortest one that covers what is left
    const out = [];
    let left = target;
    while (left > 0 && out.length < 24) {
      const fit = sizes.find((s) => c(s) <= left);
      const pick = fit ?? sizes[sizes.length - 1];
      out.push(pick);
      left -= c(pick);
    }
    return out;
  };
}

/** true when the department has a pillar / beam edit on any zone */
export const hasTrussPlanEdits = (trussPlan) => Object.values(trussPlan || {}).some((ed) => Array.isArray(ed?.pillars) || Array.isArray(ed?.beams));

/**
 * Tenting's list rows (blockedGroupedFor's shape) with the Truss plan's edits applied.
 * @param rows      the list rows
 * @param zones     trussPlanOf() (lib/ims/eventPlans): { key, fi, zk, row, pv, fn }
 * @param trussPlan deptOps.Tenting.trussPlan
 * @param trussInv  IMS truss stock (sizes held, per material)
 */
export function applyTrussPlanEdits(rows, { zones, trussPlan, trussInv }) {
  if (!Array.isArray(rows) || !hasTrussPlanEdits(trussPlan) || !Array.isArray(zones)) return rows;
  let out = rows.slice();
  const isTruss = (r) => String(r?.sub || "").trim().toLowerCase() === TRUSS_SUB;
  zones.forEach((z) => {
    const ed = trussPlan[z.key];
    if (!(Array.isArray(ed?.pillars) || Array.isArray(ed?.beams)) || !zoneLoads(z)) return;
    const was = sumPieces(trussZonePieces(z, null, trussInv), z);
    const now = sumPieces(trussZonePieces(z, ed, trussInv), z);
    const fk = String(z.fi);
    [...new Set([...Object.keys(was), ...Object.keys(now)])].forEach((name) => {
      const dn = (now[name]?.n || 0) - (was[name]?.n || 0);
      const dt = (now[name]?.total || 0) - (was[name]?.total || 0);
      if (!dn && !dt) return;
      // a list Deal Check saved before the material was in the name ("Truss pillar 10ft") still takes the edit
      let i = out.findIndex((r) => isTruss(r) && r.name === name);
      if (i < 0) i = out.findIndex((r) => isTruss(r) && r.name === legacyTrussPieceName(name));
      if (i >= 0) {
        const r = out[i];
        const qty = (Number(r.qty) || 0) + dn;
        const total = Math.max(0, (Number(r.total) || 0) + dt);
        const byFn = r.byFn ? { ...r.byFn } : null;
        if (byFn) {
          const f = byFn[fk] || { qty: 0, rentalQty: 0, total: 0 };
          byFn[fk] = { ...f, qty: Math.max(0, (Number(f.qty) || 0) + dn), rentalQty: Math.max(0, (Number(f.rentalQty ?? f.qty) || 0) + dn), total: Math.max(0, (Number(f.total) || 0) + dt) };
        }
        out[i] = { ...r, qty, rentalQty: Math.max(0, (Number(r.rentalQty ?? r.qty) || 0) + dn), total, unit: qty > 0 ? Math.round(total / qty) : r.unit, ...(byFn ? { byFn } : {}), trussPlanEdited: true };
      } else if (dn > 0) {
        // a size Deal Check did not list - its own line, right after the last truss line
        const row = { id: `${name}|plan`, invId: null, refInvId: null, name, photo: "", qty: dn, rentalQty: dn, unit: Math.round(Math.max(0, dt) / dn), total: Math.max(0, dt), sub: TRUSS_SUB, qtyUnit: "", byFn: { [fk]: { qty: dn, rentalQty: dn, total: Math.max(0, dt) } }, fnIdx: z.fi, parts: null, components: null, trussPlanEdited: true };
        let at = -1;
        out.forEach((r, j) => { if (isTruss(r)) at = j; });
        out = at < 0 ? [row, ...out] : [...out.slice(0, at + 1), row, ...out.slice(at + 1)];
      }
    });
  });
  return out.filter((r) => !(r.trussPlanEdited && !(Number(r.qty) > 0)));
}
