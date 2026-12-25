// Deal Check's Tenting lines for one truss row's resolved stock pieces (DealCheckOverlay's Tenting rollup).
//
// pieces: resolvePillarHeight / resolveBeamSegment output, flattened - each { kind: "pillar" | "beam", role, size, qty }:
//   a pillar's own top piece is kind "pillar"; the beam set at the ground under a pillar to make up its height (14 ft = 12 ft
//   pillar + 2 ft beam) is kind "beam", role "base"; a beam segment is kind "beam", role "segment".
// One line per stock item and size (owner ask 2026-11-18): a 2 ft beam is the same beam from the same stock whether it is a
// segment or a pillar's base, so both land on one "Truss beam 2ft" line (8 + 1 = 9). Each piece keeps the rate it is billed at -
// a base beam is inside the pillar's height, so the pillar rate; a segment the beam rate - and the line's total is the sum,
// its unit their per-piece average (total = unit x qty).
// A truss piece line's name says its material (owner ask 2026-12-12): "Iron Truss pillar 10ft", "Pole Truss beam 8ft",
// "Aluminium Truss pillar 12ft" - each is its own stock, so a deal using two materials gets two lines. No material = Iron
// (trussInvForMaterial's default). Deal Check's Tenting lines and IMS Dept Ops' Truss plan edits both name pieces with this.
const TRUSS_MATERIAL_NAME = { iron: "Iron", pole: "Pole", aluminium: "Aluminium" };
export const trussMaterialName = (material) => {
  const m = String(material || "iron").trim().toLowerCase();
  return TRUSS_MATERIAL_NAME[m] || (m ? m[0].toUpperCase() + m.slice(1) : "Iron");
};
export const trussPieceName = (kind, ft, material) => `${trussMaterialName(material)} Truss ${kind} ${ft}ft`;
// The name a line had before the material was added ("Truss pillar 10ft") - for lists IMS saved before 2026-12-12.
export const legacyTrussPieceName = (name) => String(name || "").replace(/^\S+ (Truss (?:pillar|beam) )/, "$1");

// A truss line has no inventory id, so IMS keys what is saved against it by name (deptLoadList's truckKeyOf: "nm:truss pillar 10ft") -
// truck loads / spares (truck and trip loads[dept], extra[dept]) and Site receipts (receiving.trucks[id].items[dept]). When the
// new list (material in the name) replaces the old one, those keys move to the new name with it, or a deal already loading would
// lose its truss loads and receipts. Only when exactly one new line had that old name - a deal with Iron and Pole 10ft pillars had
// one combined old line, which cannot be split, so it is left as it was. Returns `data` itself when nothing is renamed.
const nmKey = (name) => "nm:" + String(name || "").trim().toLowerCase();
export function renameLegacyTrussKeys(data, deptInventory) {
  if (!data || typeof data !== "object") return data;
  const targets = new Map(); // old key -> Set of new keys
  Object.values(deptInventory || {}).forEach((rows) => (Array.isArray(rows) ? rows : []).forEach((r) => {
    if (!r || r.invId || r.imsId) return;
    const name = String(r.name || "");
    const old = legacyTrussPieceName(name);
    if (old === name) return;
    const k = nmKey(old);
    if (!targets.has(k)) targets.set(k, new Set());
    targets.get(k).add(nmKey(name));
  }));
  const rename = new Map([...targets].filter(([, s]) => s.size === 1).map(([k, s]) => [k, [...s][0]]));
  if (!rename.size) return data;
  let changed = false;
  // { key: value } -> the same with old keys renamed; a number already under the new key is added to, anything else kept as it is
  const renameIn = (obj) => {
    if (!obj || typeof obj !== "object" || Array.isArray(obj) || !Object.keys(obj).some((k) => rename.has(k))) return obj;
    const out = { ...obj };
    Object.keys(obj).forEach((k) => {
      const to = rename.get(k);
      if (!to) return;
      const v = out[k];
      delete out[k];
      if (!(to in out)) out[to] = v;
      else if (typeof out[to] === "number" && typeof v === "number") out[to] += v;
    });
    changed = true;
    return out;
  };
  const perDept = (byDept) => {
    if (!byDept || typeof byDept !== "object" || Array.isArray(byDept)) return byDept;
    let any = false;
    const out = {};
    Object.entries(byDept).forEach(([d, m]) => { out[d] = renameIn(m); if (out[d] !== m) any = true; });
    return any ? out : byDept;
  };
  const loadsOf = (t) => {
    if (!t || typeof t !== "object") return t;
    const loads = perDept(t.loads), extra = perDept(t.extra);
    return loads === t.loads && extra === t.extra ? t : { ...t, ...(t.loads ? { loads } : {}), ...(t.extra ? { extra } : {}) };
  };
  const trucks = Array.isArray(data.trucks) ? data.trucks.map((t) => {
    const t2 = loadsOf(t);
    if (!Array.isArray(t2?.trips)) return t2;
    const trips = t2.trips.map(loadsOf);
    return trips.some((tr, i) => tr !== t2.trips[i]) ? { ...t2, trips } : t2;
  }) : data.trucks;
  const rt = data.receiving?.trucks;
  let receiving = data.receiving;
  if (rt && typeof rt === "object") {
    const next = {};
    let any = false;
    Object.entries(rt).forEach(([id, t]) => {
      const items = t && typeof t === "object" ? perDept(t.items) : undefined;
      next[id] = items !== undefined && items !== t.items ? { ...t, items } : t;
      if (next[id] !== t) any = true;
    });
    if (any) receiving = { ...data.receiving, trucks: next };
  }
  return changed ? { ...data, ...(data.trucks ? { trucks } : {}), ...(data.receiving ? { receiving } : {}) } : data;
}

export function trussPieceLines({ pillars = {}, beams = {}, bases = {} } = {}, pillarRftRate = 0, beamRftRate = 0, material) {
  const out = [];
  const each = (ft, rate) => Math.round(Number(ft) * (Number(rate) || 0));
  Object.entries(pillars).forEach(([ft, n]) => {
    if (!(n > 0)) return;
    const unit = each(ft, pillarRftRate);
    out.push({ name: trussPieceName("pillar", ft, material), qty: n, unit, total: unit * n });
  });
  [...new Set([...Object.keys(beams), ...Object.keys(bases)])].forEach((ft) => {
    const nb = Number(beams[ft]) || 0, ns = Number(bases[ft]) || 0, n = nb + ns;
    if (!(n > 0)) return;
    // the line's rate is the two rates' per-piece average, and its total that rate x qty - so IMS Dept Ops' "rate x qty = total"
    // check holds (a rupee or two of rounding against the zone's billed truss, as every truss line already has)
    const unit = Math.round((nb * each(ft, beamRftRate) + ns * each(ft, pillarRftRate)) / n);
    out.push({ name: trussPieceName("beam", ft, material), qty: n, unit, total: unit * n });
  });
  return out;
}

// A zone's truss lines (its pillar / beam pieces and its Batta) carry the zone's BILLED truss between them, so Tenting's list holds
// what Deal Check charges Tenting for truss (QA RC-311 follow-up, 2026-12-25: Kamal's list was Rs2,361 under its truss income). The
// pieces are priced at the plain per-foot rate, but the zone is billed after a venue's standing discount, at the Repeat rate on a
// Repeat zone (whose pieces were listed at Rs0), and a half box at the U / box average - so each line takes its share of the billed
// figure by its plain value, the rounding rupees going to the biggest line. Lines with no plain value (or nothing billed) stay as they are.
export function fitTrussLinesToBilled(lines, billed) {
  const list = Array.isArray(lines) ? lines : [];
  const target = Math.round(Number(billed) || 0);
  const plain = list.reduce((s, l) => s + (Number(l.total) || 0), 0);
  if (!list.length || !(plain > 0) || target < 0 || target === plain) return list;
  const out = list.map((l) => {
    const total = Math.round((Number(l.total) || 0) * target / plain);
    const qty = Number(l.qty) || 0;
    return { ...l, total, unit: qty > 0 ? Math.round(total / qty) : total };
  });
  const diff = target - out.reduce((s, l) => s + l.total, 0);
  if (diff) {
    const big = out.reduce((b, l, i) => (l.total > out[b].total ? i : b), 0);
    out[big] = { ...out[big], total: out[big].total + diff };
  }
  return out;
}
