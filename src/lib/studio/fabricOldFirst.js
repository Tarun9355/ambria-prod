// Drape fabric bills Old stock first, then the New rate (owner ask 2026-12-09). Ivory Liza with 35 kg Old stock:
// 35 kg booked bills 35 x Old; 40 kg booked is still allowed and bills 35 x Old + 5 x New. Owner decisions:
//  - Old stock left = the colour's IMS Old stock - what OTHER live deals on the same date already take as Old-tier fabric;
//    deals take it in the order they were SOLD (fix 2026-12-11): a sold deal counts only the deals sold before it, a deal still
//    being quoted counts every sold deal. Before this each deal subtracted every other deal's Old, so two deals over the stock
//    together were both billed New for the same missing kg, and a deal sold earlier changed when a later one was booked;
//  - inside this deal (same date) it is used up in order - functions, zones in Build order, truss rows - so the New rate lands on
//    the zone that crosses the limit;
//  - the extra is billed at the IMS New rate (blank New = Old, fabricRentalRate) x the same guest fabric multiplier.
// A truss with New ticked stays all-New and takes no Old stock. A kit's own cloth is in the kit's rate (never billed) but does use
// Old stock in its zone's turn. Fabric with no colour yet ("(unassigned)") stays at the Old rate - no stock to check it against.
// ♻ Repeat and FOC fabric pull nothing (buildDealFabricPlan already leaves them out).
// The plan's rows (buildDealFabricPlan .rows) carry the same colour auto-fill Deal Check and IMS use, so all three agree.
import { colourKey, fabricStockIndex, eoDate } from "../ims/fabricShortfall.js";

const KINDS = ["liza", "masking", "curtain"];
const UNASSIGNED = colourKey("(unassigned)");

// When an event order was first sold: createdAt (kept on every re-push), else the time in its "eo_<base36 ms>" id.
export const soldAtOf = (eo) => {
  const t = Number(eo?.createdAt) || parseInt(String(eo?.id || "").replace(/^eo_/, ""), 36) || 0;
  return Number.isFinite(t) ? t : Number.MAX_SAFE_INTEGER; // a giant id never reads as "not sold" (Infinity)
};
// Is `eo` sold before a deal sold at `mySoldAt` (Infinity = not sold yet)? A same-instant tie goes by id, so of two deals exactly
// one counts the other.
const soldBefore = (eo, mySoldAt, myId) => {
  if (!Number.isFinite(mySoldAt)) return true;
  const t = soldAtOf(eo);
  return t < mySoldAt || (t === mySoldAt && String(eo?.id || "") < String(myId || ""));
};

// The date of function `fi` of an event order: its functionsDetail slot for that fnIdx (else that position), else the event's date.
const fnDateOf = (eo, fi) => {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  const hit = fns.find((f, i) => (f?.fnIdx ?? i) === fi);
  return hit?.date || hit?.fnDate || eoDate(eo);
};

// { date: { kind: Map(colourKey -> Old-tier qty) } } that OTHER live deals take on the given dates - read from the fabric plan
// Studio's Deal Check pushes to IMS (event_orders.fabricPlan): its per-row list (rows, each with its function), else its per-colour
// totals on the event's date.
// mySoldAt / myId: when this deal was sold and its event order id (soldAtOf of its own order; leave out when not sold) - only deals
// sold before it are counted.
export function othersOldOnDate({ eventOrders, exclIds = [], dates = [], mySoldAt = Infinity, myId = "" } = {}) {
  const mine = mySoldAt === null || mySoldAt === undefined || !Number.isFinite(Number(mySoldAt)) ? Infinity : Number(mySoldAt);
  const want = new Set((dates || []).filter(Boolean));
  const excl = new Set((exclIds || []).filter(Boolean));
  const out = {};
  if (!want.size) return out;
  const add = (date, kind, colour, qty) => {
    const q = Number(qty) || 0;
    if (!want.has(date) || !KINDS.includes(kind) || q <= 0) return;
    const ck = colourKey(colour);
    if (!ck || ck === UNASSIGNED) return;
    const byKind = (out[date] = out[date] || {});
    const m = (byKind[kind] = byKind[kind] || new Map());
    m.set(ck, (m.get(ck) || 0) + q);
  };
  (Array.isArray(eventOrders) ? eventOrders : []).forEach((eo) => {
    // every sold deal counts, also one still "pending"/"review" (waiting for IMS auto-confirm) - only a cancelled one gives its
    // fabric back (review 2026-12-11: a freshly sold deal used to count for nothing until IMS confirmed it)
    if (!eo || excl.has(eo.id) || !eo.status || eo.status === "cancelled") return;
    if (!soldBefore(eo, mine, myId)) return; // sold after this deal: takes what is left
    const plan = eo.fabricPlan;
    if (!plan || typeof plan !== "object") return;
    if (Array.isArray(plan.rows) && plan.rows.length) {
      plan.rows.forEach((r) => { if (r && r.tier !== "new") add(fnDateOf(eo, Number(r.fi) || 0), r.kind, r.colour, r.realQty ?? r.qty); });
      return;
    }
    const d = eoDate(eo);
    KINDS.forEach((kind) => (Array.isArray(plan[kind]) ? plan[kind] : []).forEach((c) => add(d, kind, c?.colour, c?.qtyOld)));
  });
  return out;
}

// Zone keys of one function in Build order (zoneOrder first, then baseOrder, then the rest) - the same ranking carpetNewShares uses.
const zoneRank = (fn, baseOrder) => {
  const all = Object.keys(fn?.zoneConfig || {});
  const order = Array.isArray(fn?.zoneOrder) ? fn.zoneOrder : [];
  const base = [...(baseOrder || []), ...(Array.isArray(fn?.customZones) ? fn.customZones.map((c) => c?.id).filter(Boolean) : [])];
  return (k) => {
    const i = order.indexOf(k); if (i >= 0) return i - 1e6;
    const j = base.indexOf(k); if (j >= 0) return j;
    return 1e6 + all.indexOf(k);
  };
};

// fns: every function of this deal ({ fnDate, zoneConfig, zoneOrder, customZones }, in function order - the index is the plan rows' fi);
// planRows: buildDealFabricPlan(...).rows for those same fns; trussInv: the Fabric Stock blob; othersOld: othersOldOnDate(...).
// Returns { [fi]: { "<zoneKey>|<rowIdx>": { liza, masking, curtain, oldQty: { liza, masking, curtain } } } } - for each Old-tier truss
// row that spills over: the qty past the Old stock (billed at the New rate) and the qty that stays at Old.
export function fabricNewOverflow({ fns = [], planRows = [], trussInv, othersOld = {}, baseOrder = [] } = {}) {
  const out = {};
  if (!trussInv || !Array.isArray(planRows) || !planRows.length) return out;
  const stock = fabricStockIndex(trussInv);
  const ranks = (fns || []).map((fn) => zoneRank(fn, baseOrder));
  const riNum = (ri) => (ri === "kit" ? 1e6 : Number(ri) || 0);
  const rows = planRows
    .map((r, i) => ({ r, i }))
    .filter(({ r }) => r && KINDS.includes(r.kind) && (Number(r.qty) || 0) > 0)
    .sort((a, b) => {
      const fa = Number(a.r.fi) || 0, fb = Number(b.r.fi) || 0;
      if (fa !== fb) return fa - fb;
      const rk = ranks[fa] || (() => 0);
      const za = rk(a.r.zk), zb = rk(b.r.zk);
      if (za !== zb) return za - zb;
      const ra = riNum(a.r.ri), rb = riNum(b.r.ri);
      if (ra !== rb) return ra - rb;
      return a.i - b.i;
    });
  const left = new Map(); // "date|kind|colourKey" -> Old stock still free for this deal
  const acc = {}; // fi -> "zk|ri" -> { over: {kind}, oldQty: {kind} }
  const slot = (fi, r) => {
    const fnAcc = (acc[fi] = acc[fi] || {});
    const rk = `${r.zk}|${Number(r.ri) || 0}`;
    return (fnAcc[rk] = fnAcc[rk] || { over: { liza: 0, masking: 0, curtain: 0 }, oldQty: { liza: 0, masking: 0, curtain: 0 } });
  };
  rows.forEach(({ r }) => {
    if (r.tier === "new") return; // New ticked: its own stock, takes no Old
    const kit = !!r.inKit || r.ri === "kit"; // a kit's cloth is in the kit's rate - it only uses the stock up
    const fi = Number(r.fi) || 0;
    // the real need, not the whole-kg figure the plan rounds up to for allocation (review 2026-12-11: 2 x 17.6 kg on 35 kg Old
    // billed 0.6 kg New, not 0.2)
    const qty = Number(r.realQty ?? r.qty) || 0;
    const ck = colourKey(r.colour);
    if (!ck || ck === UNASSIGNED) { if (!kit) slot(fi, r).oldQty[r.kind] += qty; return; } // no colour yet: stays Old
    const date = fns[fi]?.fnDate || "";
    const key = `${date}|${r.kind}|${ck}`;
    if (!left.has(key)) {
      const s = stock[r.kind]?.get(ck);
      const taken = date ? (othersOld[date]?.[r.kind]?.get(ck) || 0) : 0;
      left.set(key, Math.max(0, (Number(s?.old) || 0) - taken));
    }
    const have = left.get(key);
    const fromOld = Math.min(have, qty);
    left.set(key, have - fromOld);
    if (kit) return;
    const sl = slot(fi, r);
    sl.oldQty[r.kind] += fromOld;
    sl.over[r.kind] += qty - fromOld;
  });
  // Only rows that actually spill over. `oldQty` is what the row bills at Old (its Old stock + any colour not picked yet): the plan's
  // quantities are rounded UP to whole kg / pieces, so the bill takes the New part as (its real qty - oldQty), never more than `over`.
  Object.entries(acc).forEach(([fi, byRow]) => Object.entries(byRow).forEach(([rk, v]) => {
    if (!KINDS.some((k) => v.over[k] > 0)) return;
    const fnOut = (out[fi] = out[fi] || {});
    fnOut[rk] = { ...v.over, oldQty: v.oldQty };
  }));
  return out;
}
