// Planning's overlay / cushion-cover decision (deptOps.Fabric.itemChoice, lib/ims/elementPlan) moves the STOCK, not just the label.
// Sales' 1st design is what Deal Check prices and what Studio's reconcile first reserves; once the Fabric head decides another design
// (or "arranged separately") for an element, the reservation follows it: the pieces leave the 1st design's `blocks` entry (and the
// function's items) and land on the decided design, so the other deals see the right design free / held on that date.
// Owner report 2026-12-10: "2nd choose kra hai but inventory block mai update ni hora".
//
// Everything here is pure except syncChoiceStock (the IMS side's live write). Two callers, one rule:
//   - Studio's reconcileSoldInventoryBlocks applies the swaps to its per-function requirement before it plans the blocks, so every sync
//     keeps the decision (dcReservedInventory stays the RAW, un-swapped requirement - what Build / Deal Check say - so the change log
//     never reads a Planning decision as an edit by sales).
//   - IMS's Dept Ops calls syncChoiceStock the moment a decision is saved, from that same raw baseline, so the stock moves live
//     without anyone opening Studio.

import { choiceElementsOf } from "./elementPlan.js";
import { validDecision } from "./carpetPlan.js";
import { reqByDateFrom, slotReqFrom, planStudioBlocks, planToOps, ownedIds, SRC_STUDIO_CARD } from "../studio/soldBlocksPlan.js";
import { shortfallsOf } from "./blocksRpc.js";

const round6 = (n) => Math.round(n * 1e6) / 1e6;

// The decisions that put stock on a design other than sales' 1st: [{ fnIdx, date, from, to|null, qty, key }]. `to` null = "arranged
// separately" (bought / hired / made outside stock: nothing reserved). A decision still on the default, or one that no longer applies
// (another date / function type, a design that is no longer a choice and not a hand pick), moves nothing - the same tests planElements
// makes before it calls a row decided.
export function choiceSwapsOf(functionsDetail, choice) {
  const out = [];
  if (!choice || typeof choice !== "object") return out;
  choiceElementsOf(functionsDetail).forEach((row) => {
    const d = validDecision(choice[row.key], row);
    if (!d) return;
    const first = String(row.prefs?.[0]?.id ?? "");
    if (!first) return;
    if (d.other) { out.push({ fnIdx: row.fi, date: row.date, from: first, to: null, qty: row.qty, key: row.key }); return; }
    const to = String(d.id);
    if (!(d.manual || row.prefs.some((p) => String(p.id) === to))) return;
    if (to === first) return;
    out.push({ fnIdx: row.fi, date: row.date, from: first, to, qty: row.qty, key: row.key });
  });
  return out;
}

// Every design a Planning decision could have put stock on or taken it from: all of sales' choices of every element, and any hand-picked
// design already saved. These are the only items the live sync ever touches.
export function choiceCandidateIds(functionsDetail, choice) {
  const ids = new Set();
  choiceElementsOf(functionsDetail).forEach((row) => {
    (row.prefs || []).forEach((p) => { if (p?.id != null) ids.add(String(p.id)); });
    const d = choice?.[row.key];
    if (d?.id && d.manual) ids.add(String(d.id));
  });
  return [...ids];
}

// byFn: { [fnIdx]: { [itemId]: qty } } (a function's requirement). Returns { eff, away }: eff = the same map with each swap applied
// (qty moved from the 1st design to the decided one - never more than the function actually holds of it), away = what was moved off
// each 1st design, per function (the release signal for an old untagged hold, see planChoiceStock).
export function applyChoiceSwaps(byFn, swaps) {
  const eff = {};
  Object.entries(byFn || {}).forEach(([fi, m]) => { eff[fi] = { ...(m || {}) }; });
  const away = {};
  (swaps || []).forEach((s) => {
    const m = eff[s.fnIdx];
    if (!m) return;
    const have = Number(m[s.from]) || 0;
    const q = Math.min(Number(s.qty) || 0, have);
    if (!(q > 0)) return;
    const left = round6(have - q);
    if (left > 0) m[s.from] = left; else delete m[s.from];
    if (s.to) m[s.to] = round6((Number(m[s.to]) || 0) + q);
    const a = away[s.fnIdx] || (away[s.fnIdx] = {});
    a[s.from] = round6((a[s.from] || 0) + q);
  });
  return { eff, away };
}

// The department's load list, split the way the stock now is: of a line for sales' 1st design (Emerald Green Velvet ×16), the pieces a
// decision moved to another design (15) become a line of their own for THAT design (Golden Sitara Premium ×15) and the 1st design's line
// keeps the rest (×1). Money follows the pieces (Deal Check priced them on the 1st design, so the deal's total is unchanged). Owner report
// 2026-12-10: "iski jagah dusra select kra toh kyu ni dikhra" - a partly swapped line used to keep the 1st design's name with a note.
// rows: the list's lines; swaps: choiceSwapsOf(); itemOf(id): the inventory item. Returns a new list (the rows given are not changed);
// a split-off line says where it came from (choiceFrom). "Arranged separately" swaps (to null) leave the list as it is.
export function splitRowsByChoice(rows, swaps, itemOf) {
  const live = (swaps || []).filter((s) => s && s.to && (Number(s.qty) || 0) > 0);
  if (!live.length) return rows;
  let out = rows.map((r) => r);
  live.forEach((s) => {
    const toItem = itemOf(s.to);
    if (!toItem) return;
    let left = Number(s.qty) || 0;
    for (let i = 0; i < out.length && left > 0; i++) {
      const r = out[i];
      if (!r || r.isKit || r.prodOrBuy || r.foc || r.choiceFrom || r.invId == null || String(r.invId) !== String(s.from)) continue;
      const have = Number(r.qty) || 0;
      const fnHave = r.byFn && Object.keys(r.byFn).length ? Number(r.byFn[s.fnIdx]?.qty) || 0 : have;
      const t = Math.min(left, have, fnHave);
      if (!(t > 0)) continue;
      const ratio = (n) => (have > 0 ? n * (have - t) / have : 0);
      const moved = (Number(r.total) || 0) * (t / have);
      const byFnA = r.byFn ? { ...r.byFn } : null;
      let byFnB = null;
      if (byFnA && byFnA[s.fnIdx]) {
        const e = byFnA[s.fnIdx];
        const eq = Number(e.qty) || 0;
        byFnB = { [s.fnIdx]: { qty: t, rentalQty: t, total: (Number(e.total) || 0) * (eq > 0 ? t / eq : 0), calc: null } };
        if (eq - t > 0) byFnA[s.fnIdx] = { qty: eq - t, rentalQty: Math.max(0, (Number(e.rentalQty ?? e.qty) || 0) - t), total: (Number(e.total) || 0) * (eq - t) / eq, calc: null };
        else delete byFnA[s.fnIdx];
      }
      const rest = have - t;
      const photo = toItem.img || (Array.isArray(toItem.photoUrls) && toItem.photoUrls[0]) || "";
      const split = {
        ...r, id: `${r.id}~${s.to}`, invId: s.to, name: toItem.name, photo, qty: t, rentalQty: t, total: moved, byFn: byFnB, calc: null, pieceRow: true,
        components: null, recipeParts: null, kitPartsTotal: 0, parts: null, shortQty: 0, shortCost: 0, outOfStock: false, isSwapped: false, swappedFrom: null,
        choiceFrom: r.name,
      };
      const kept = rest > 0 ? { ...r, qty: rest, rentalQty: Math.max(0, (Number(r.rentalQty ?? r.qty) || 0) - t), total: ratio(Number(r.total) || 0), byFn: byFnA, calc: null, pieceRow: true } : null;
      out = [...out.slice(0, i), ...(kept ? [kept] : []), split, ...out.slice(i + 1)];
      i += kept ? 1 : 0;
      left -= t;
    }
  });
  return out;
}

// reqByDateFrom needs fn.fnIdx / fnDate / fnVenue - what an event order's saved layout calls fnIdx / date / venue.
export const fnsOfEventOrder = (eo) => (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).map((fn, i) => ({ fnIdx: fn?.fnIdx ?? i, fnDate: fn?.date || "", fnVenue: fn?.venue || "", fnShift: fn?.shift ?? eo?.shift ?? "", fnType: fn?.type || fn?.name || "" }));

const restrictTo = (byFn, idSet) => {
  const out = {};
  Object.entries(byFn || {}).forEach(([fi, m]) => {
    out[fi] = Object.fromEntries(Object.entries(m || {}).filter(([id]) => idSet.has(String(id))));
  });
  return out;
};

// The blocks ops that make this event's Studio-owned holds on the candidate designs match the decisions.
//   eo         the event order (id, functionsDetail, deptOps)
//   rawByFn    dcReservedInventory: what Build / Deal Check need per function, BEFORE any Planning decision
//   rowsById   Map<itemId, blocks entries[]> for the candidate designs (every event's entries, as the planner expects)
// Only the dates of functions that have a choice are looked at, and only those designs: nothing else the event holds is touched.
// An old untagged / auto-confirm hold on a design a decision moved away from is released (the FOC path of the planner: a positive
// "not for this event" signal, applied only when the event needs none of that design on that date any more).
export function planChoiceStock({ eo, rawByFn, rowsById, inventory, now = Date.now(), choice }) {
  const choiceMap = choice || eo?.deptOps?.Fabric?.itemChoice || {};
  const fd = eo?.functionsDetail;
  const ids = choiceCandidateIds(fd, choiceMap);
  const idSet = new Set(ids);
  const swaps = choiceSwapsOf(fd, choiceMap);
  const { eff, away } = applyChoiceSwaps(rawByFn, swaps);
  const fns = fnsOfEventOrder(eo);
  const rows = choiceElementsOf(fd);
  const choiceDates = new Set(rows.map((r) => r.date).filter(Boolean));
  const fnsHere = fns.filter((f) => f.fnDate);
  // everything outside the dates that carry a choice is "live, not processed": left exactly as it is
  const liveDates = new Set(fnsHere.map((f) => f.fnDate));
  rowsById.forEach((arr) => (arr || []).forEach((b) => { if (b?.eventId === eo.id && b.date) liveDates.add(b.date); }));
  const processedDates = new Set([...choiceDates].filter((d) => liveDates.has(d)));
  // every function, as the reconcile passes them (an undated one is skipped inside; a venue-less one shares the first function's bucket)
  const cardReq = reqByDateFrom(fns, restrictTo(eff, idSet));
  const focReq = reqByDateFrom(fns, restrictTo(away, idSet));
  const plan = planStudioBlocks({
    eventId: eo.id, rowsById, cardReq, manualReq: {}, focReq, processedDates, liveDates,
    legacyScopeIds: new Set(), manualReady: false, freezeCard: false, now,
    // each hold's own window (the functions the design is in), the same one Studio's reconcile stores
    cardSlots: slotReqFrom(fns, restrictTo(eff, idSet)),
  });
  const allowOver = (id) => {
    const item = (inventory || []).find((x) => String(x.id) === String(id));
    return item?.canBeMade === true || !(Number(item?.qty) > 0);
  };
  const ops = planToOps({ eventId: eo.id, rowsById, plan, allowOver });
  return { ops, eff, swaps, ids, ownedCardIds: ownedIds(rowsById, eo.id, SRC_STUDIO_CARD), processedDates };
}

const canonItems = (items) => (items || []).map((x) => JSON.stringify(x)).sort().join("\n");

// The functions rows' `items` (what IMS's date view and Planning's inventory count) brought in line: for each function, each candidate
// design that Studio owns for it (it is in the requirement, or the event holds a Studio card block on it) takes the requirement's qty -
// out of the list at zero. Same rule and shape as the reconcile's own functions.items sync; an item put there by ops' manual Block (no card
// block, not in the requirement) is never touched. Returns [{ id, data }] for the rows that actually change.
export function choiceItemsPatches({ fnRows, eo, rawByFn, eff, ids, ownedCardIds, inventory }) {
  const fns = fnsOfEventOrder(eo);
  const rowKey = (date, type) => `${date}||${type || ""}`;
  const byKey = new Map((fnRows || []).map((r) => [rowKey(r.date || r.data?.date, r.data?.type || r.name), r]));
  const out = [];
  fns.forEach((fn) => {
    if (!fn.fnDate) return;
    const row = byKey.get(rowKey(fn.fnDate, fn.fnType));
    if (!row) return;
    const raw = rawByFn?.[fn.fnIdx] || {};
    const now = eff?.[fn.fnIdx] || {};
    const sync = ids.filter((id) => id in raw || id in now || ownedCardIds.has(id));
    if (!sync.length) return;
    const existing = Array.isArray(row.data?.items) ? row.data.items : [];
    const next = [];
    sync.forEach((id) => {
      const qty = Number(now[id]) || 0;
      if (qty <= 0) return;
      const prev = existing.find((it) => String(it.invId) === id);
      const item = (inventory || []).find((x) => String(x.id) === id);
      next.push(prev ? { ...prev, qty } : { invId: id, qty, remark: "", dept: item?.cat || item?.category || "", sizeClass: "M" });
    });
    const kept = existing.filter((it) => !sync.includes(String(it.invId)));
    const items = [...kept, ...next];
    if (canonItems(items) === canonItems(existing)) return;
    out.push({ id: row.id, data: { ...row.data, items } });
  });
  return out;
}

// IMS's live write: the decision was just saved - read the event's raw requirement (Studio's last reconcile) and the candidates' blocks,
// move the holds through the locked RPC ('cap': what is really free is held, the rest reported), then the functions' items.
// Nothing happens for an event Studio never reconciled (no baseline yet: Studio's own first sync applies the decision), a cancelled
// event, or one with no choices. Returns { ok, ops, short, error?, skipped? } - never throws.
export async function syncChoiceStock({ supabase, applyBlocksRpc, eo, inventory, now = Date.now() }) {
  try {
    if (!eo?.id || !eo.clientId || eo.status === "cancelled") return { ok: true, skipped: "no-event" };
    const choice = eo.deptOps?.Fabric?.itemChoice || {};
    const ids = choiceCandidateIds(eo.functionsDetail, choice);
    if (!ids.length) return { ok: true, skipped: "no-choices" };
    const led = await supabase.from("client_ledger").select("r:data->dcReservedInventory").eq("id", eo.clientId).maybeSingle();
    if (led.error) return { ok: false, error: led.error };
    const raw = led.data?.r;
    if (!raw || typeof raw !== "object" || !Object.keys(raw).length) return { ok: true, skipped: "no-baseline" };
    const blk = await supabase.from("blocks").select("*").in("item_id", ids);
    if (blk.error) return { ok: false, error: blk.error };
    const rowsById = new Map(ids.map((id) => [id, []]));
    (blk.data || []).forEach((r) => { rowsById.set(String(r.item_id ?? r.id), Array.isArray(r.data) ? r.data : []); });
    const plan = planChoiceStock({ eo, rawByFn: raw, rowsById, inventory, now, choice });
    let short = [];
    if (plan.ops.length) {
      const res = await applyBlocksRpc(plan.ops, { onShort: "cap" });
      if (res?.error) return { ok: false, error: res.error, ops: plan.ops };
      short = shortfallsOf(res);
    }
    const fr = await supabase.from("functions").select("*").contains("data", { eventOrderId: eo.id });
    if (!fr.error) {
      const patches = choiceItemsPatches({ fnRows: fr.data || [], eo, rawByFn: raw, eff: plan.eff, ids: plan.ids, ownedCardIds: plan.ownedCardIds, inventory });
      for (const p of patches) {
        const { error } = await supabase.from("functions").update({ data: p.data }).eq("id", p.id);
        if (error) console.warn("[choiceStock] functions.items sync failed for", p.id, error.message);
      }
    }
    return { ok: true, ops: plan.ops, short };
  } catch (e) {
    console.warn("[choiceStock] sync failed:", e?.message || e);
    return { ok: false, error: e };
  }
}
