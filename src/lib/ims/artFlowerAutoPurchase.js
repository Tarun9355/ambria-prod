// Artificial-flower (Mapping-flower) shortfalls → purchase orders, fully automatic — the single-tier
// sibling of fabricAutoPurchase.js, same idea: no one raises this PO by hand and no one manually adds
// it back to stock. A PO is created the moment a sold deal's mapped-item need exceeds what's on the
// shelf, and the quantity is credited back into `inventory.qty` the moment the function it was for has
// actually happened.
//
// Structural simplification vs fabric: `inventory` is one row PER ITEM, not a single shared JSONB blob
// (`truss_inventory`) every tab races to rewrite in full. Crediting one item's qty only ever touches
// that ONE row, so the stock write itself is a plain conditional UPDATE (read-current, write-if-
// unchanged, retry on a lost race) — no settings-lock-guarded JSONB merge needed for it. The PO-row
// lifecycle (raise/resize/cancel across every mapped item) still goes through the SAME settings-lock
// idiom as fabric (a different lock key, so the two passes never block each other), since that part —
// deciding what to create/resize/cancel off a point-in-time snapshot of `purchase` — has the identical
// stale-snapshot race fabric's own regression rounds found and fixed.
import { useEffect, useRef } from "react";
import { supabase } from "../supabase";
import { takeSettingsLock } from "./settingsLock.js";
import { artFlowerDemandByDate, artFlowerStockIndex, eoDate, eoLastDate } from "./artFlowerShortfall.js";
import { isLiveEventOrder } from "./helpers.js";
import { isPastFunction, localToday } from "../studio/pastFunctionLock.js";
import { logWrite } from "../studio/userActions";

const round = (n) => Math.round((Number(n) || 0) * 100) / 100;
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "x";

// Deterministic id: exactly one row ever exists for one (item, date-needed) — re-running the planner
// rewrites the SAME row instead of duplicating it. No colour/tier dimension, so this is simpler than
// fabric's id — one item is already a specific, unambiguous thing to buy.
export const artFlowerPoId = (itemId, needDate) => `PO_ARTFLOWAUTO_${slug(itemId)}_${needDate}`;
export const artFlowerPoNumber = (itemId, needDate) => `PO-ARTF-${String(needDate).replace(/-/g, "")}-${slug(itemId).slice(0, 10)}`;

// Is this purchase_orders row one of ours.
export const isArtFlowerAutoPO = (p) => p?.requestType === "artflower-auto";

// What item/date a PO (ours) actually targets.
export function artFlowerPOTarget(p) {
  if (!p?.artFlower?.itemId) return null;
  return { itemId: p.artFlower.itemId, needDate: p.artFlower.needDate || null };
}

function poCreate({ itemId, name, needDate, qty, dayDemand, today, unit }) {
  const events = (dayDemand.events || []).map((e) => ({ eoId: e.eoId, client: e.client, date: e.date, qty: round(e.qty) }));
  const who = events.map((e) => `${e.client} (${e.date})`).join(", ") || "a sold deal";
  return {
    id: artFlowerPoId(itemId, needDate),
    poNumber: artFlowerPoNumber(itemId, needDate),
    requestType: "artflower-auto", source: "artflower-auto", buildType: "artflower-auto",
    artFlower: { itemId, needDate },
    events,
    item: `${name} (artificial-flower auto)`,
    qty: round(qty), unit: unit || "Piece", cat: "Florals",
    reason: `Auto: artificial-flower shortfall for ${who}`,
    requestedBy: "System (artificial-flower auto-PO)", date: today,
    status: "Open",
    history: [{ at: Date.now(), action: "raised", qty: round(qty) }],
  };
}
// `_priorStatus` — same conditional-write guard fabricAutoPurchase.js's poResize/poCancel/poReopen use:
// the status the planner read `existing` as having, not part of the PO's real schema, stripped before
// any write lands. Protects a person's concurrent Cancel/Bill on this exact row from being clobbered
// by a stale planner snapshot.
const poResize = (existing, need, dayDemand) => ({
  ...existing, qty: round(need),
  events: (dayDemand.events || []).map((e) => ({ eoId: e.eoId, client: e.client, date: e.date, qty: round(e.qty) })),
  history: [...(existing.history || []), { at: Date.now(), action: "resized", qty: round(need) }],
  _priorStatus: "Open",
});
const poCancel = (existing, by, reason) => ({ ...existing, status: "Cancelled", cancelled: { at: Date.now(), by, reason }, history: [...(existing.history || []), { at: Date.now(), action: "cancelled", by, reason }], _priorStatus: "Open" });
const poReopen = (existing, need, dayDemand) => ({
  ...existing, status: "Open", cancelled: null, qty: round(need),
  events: (dayDemand.events || []).map((e) => ({ eoId: e.eoId, client: e.client, date: e.date, qty: round(e.qty) })),
  history: [...(existing.history || []), { at: Date.now(), action: "reopened", qty: round(need) }],
  _priorStatus: "Cancelled",
});

// Same lenient "is this past-due PO's backing deal still pending, not gone" check fabricAutoPurchase's
// stillPendingAnyEvent uses — an Open PO past its own needDate has simply fallen out of forward demand
// because time passed (demand is forward-looking-only), not because anything about the deal changed;
// only treat it as genuinely gone once none of its backing events is still live on that exact date.
const stillPendingAnyEvent = (po, eoById, today) => {
  const needDate = po.artFlower?.needDate;
  if (!needDate || !(needDate < today)) return false;
  const events = Array.isArray(po.events) ? po.events : [];
  if (!events.length) return false;
  return events.some((e) => { const eo = eoById.get(e.eoId); return eo && isLiveEventOrder(eo) && eoDate(eo) === needDate; });
};

// The planner: walks each mapped item's dates in order, working out the real cumulative shortfall per
// date (a purchase for an earlier date already covers a later one). Pure — takes the current demand/
// stock/PO snapshot, returns what to create/update; writes nothing itself. Same person-cancel/billed-
// freeze/credited-retired rules as planFabricAutoPOs, single-tier (no Old/New split).
export function planArtFlowerAutoPOs({ demand, stockIdx, purchase, eventOrders, today }) {
  const eoById = new Map((eventOrders || []).map((eo) => [eo.id, eo]));
  const openByKey = new Map();
  const cancelledSystemByKey = new Map();
  const personCancelledIds = new Set();
  const creditedIds = new Set();
  (purchase || []).forEach((p) => {
    if (!isArtFlowerAutoPO(p)) return;
    if (p.status === "Open" || p.status === "Crediting") openByKey.set(p.id, p);
    else if (p.status === "Credited") creditedIds.add(p.id);
    else if (p.status === "Cancelled" && p.cancelled?.by === "system") cancelledSystemByKey.set(p.id, p);
    else if (p.status === "Cancelled") personCancelledIds.add(p.id);
  });

  const creates = [], updates = [];
  const touchedIds = new Set();

  // Past-due, not-yet-credited Open POs count as stock "very soon to be real" — same reasoning
  // fabricAutoPurchase's pastDueCoverByKey gives, only for a PO that will actually SURVIVE this same
  // pass's cancel-sweep (a past-due PO whose backing deal moved/died provides no real cover).
  const pastDueCoverByKey = new Map();
  openByKey.forEach((po) => {
    const needDate = po.artFlower?.needDate;
    if (!needDate || !(needDate < today)) return;
    if (!stillPendingAnyEvent(po, eoById, today)) return;
    const k = po.artFlower.itemId;
    pastDueCoverByKey.set(k, (pastDueCoverByKey.get(k) || 0) + (Number(po.qty) || 0));
  });

  (demand || new Map()).forEach((entry) => {
    const { itemId } = entry;
    const stock = stockIdx?.get(itemId) || { name: entry.name, qty: 0 };
    const dates = [...entry.byDate.keys()].sort();
    let cumCover = pastDueCoverByKey.get(itemId) || 0;
    dates.forEach((D) => {
      const dayDemand = entry.byDate.get(D);
      const need = Math.max(0, dayDemand.Q - stock.qty - cumCover);
      const id = artFlowerPoId(itemId, D);
      touchedIds.add(id);
      const existing = openByKey.get(id);
      let coverQty = 0;
      if (existing?.billed) {
        coverQty = Number(existing.billed.actualQty ?? existing.qty) || 0; // frozen — real money already spent
      } else if (need > 0) {
        if (existing) {
          if (existing.status === "Open" && round(existing.qty) !== round(need)) updates.push(poResize(existing, need, dayDemand));
          coverQty = need;
        } else if (personCancelledIds.has(id) || creditedIds.has(id)) {
          // permanently retired under this exact (item, date) slot — never recreated
        } else {
          const reopenable = cancelledSystemByKey.get(id);
          if (reopenable) updates.push(poReopen(reopenable, need, dayDemand));
          else creates.push(poCreate({ itemId, name: entry.name, needDate: D, qty: need, dayDemand, today, unit: stock.unit }));
          coverQty = need;
        }
      } else if (existing && existing.status === "Open") {
        updates.push(poCancel(existing, "system", "need gone"));
      }
      cumCover += coverQty;
    });
  });
  // An Open auto-PO whose item has no demand left anywhere is cancelled — only once its backing deal
  // is genuinely gone, not merely because its date has passed the forward-looking demand window.
  openByKey.forEach((po, id) => {
    if (po.status !== "Open" || po.billed || touchedIds.has(id)) return;
    if (stillPendingAnyEvent(po, eoById, today)) return;
    updates.push(poCancel(po, "system", "need gone"));
  });

  return { creates, updates };
}

// Read-only: what (if anything) has already happened for one (item, needDate) slot — for
// ArtFlowerBlocksTab.jsx's "has this already been turned into a PO" label. Single-tier version of
// fabricPOStatusFor; this plan's v1 scope skips an "effective stock with earlier-PO cover folded in"
// view (fabric's fabricEffectiveStockIndex) — the planner's own date-walk already nets that internally
// when it decides what to raise, this is purely a simpler display of raw stock vs this date's demand.
export function artFlowerPOStatusFor({ purchase, itemId, needDate, need = 0 }) {
  const id = artFlowerPoId(itemId, needDate);
  const po = (purchase || []).find((p) => isArtFlowerAutoPO(p) && p.id === id);
  if (po) {
    if (po.status === "Cancelled" && po.cancelled?.by !== "system") return { state: "cancelled", po };
    if (po.status === "Crediting") return { state: "crediting", po };
    if (po.status === "Credited") return { state: "credited", po };
    if (po.status === "Open") return { state: po.billed ? "billed" : "raised", po };
  }
  // "covered": no PO of its own, but every earlier-needDate PO for the SAME item, summed, adds up to
  // at least this slot's own need.
  let sum = 0, latest = null;
  (purchase || []).forEach((p) => {
    if (!isArtFlowerAutoPO(p) || (p.status !== "Open" && p.status !== "Crediting")) return;
    const f = p.artFlower;
    if (!f || f.itemId !== itemId) return;
    const d = f.needDate;
    if (!d || !(d < needDate)) return;
    sum += Number(p.billed ? (p.billed.actualQty ?? p.qty) : p.qty) || 0;
    if (!latest || d > latest.artFlower.needDate) latest = p;
  });
  if (latest && sum >= (Number(need) || 0)) return { state: "covered", po: latest };
  return { state: "none", po: null };
}

// A PO is due for crediting once the LAST function of at least one of its (still live) events is over.
// A BILLED PO is due early, bypassing the live-event wait, only once none of its backing events is live
// any more — same escape-hatch reasoning as fabric's duePOsForCredit.
export function duePOsForCredit({ purchase, eventOrders, today = localToday() }) {
  const byId = new Map((eventOrders || []).map((eo) => [eo.id, eo]));
  return (purchase || []).filter((p) => isArtFlowerAutoPO(p) && p.status === "Open").filter((p) => {
    const events = Array.isArray(p.events) ? p.events : [];
    const anyLive = events.some((e) => { const eo = byId.get(e.eoId); return eo && isLiveEventOrder(eo); });
    if (p.billed && !anyLive) return true;
    return events.some((e) => {
      const eo = byId.get(e.eoId);
      if (!eo || !isLiveEventOrder(eo)) return false;
      return isPastFunction(eoLastDate(eo), today);
    });
  });
}

// A PO stuck in "Crediting" (a tab closed mid-write) for longer than this is picked back up.
const STUCK_MS = 10 * 60 * 1000;
export function stuckCrediting(purchase, now = Date.now()) {
  return (purchase || []).filter((p) => isArtFlowerAutoPO(p) && p.status === "Crediting" && now - Number(p.creditingAt || 0) > STUCK_MS);
}

// ─── Credit step — conditional single-row UPDATE on `inventory`, no settings lock needed ───
// Unlike fabric's trussInv (one shared JSONB blob every tab writes in full), `inventory` is one row
// per item — crediting item X's qty only ever touches X's own row, so a plain read-current /
// write-if-unchanged / retry-on-lost-race loop is race-safe without a global lock. Bounded retries:
// another tab touching this EXACT item's qty in the same narrow window is rare (a specific SKU, not a
// shared document), and the next scheduled pass will finish the job if every retry here is lost.
async function creditInventoryQty(itemId, deltaQty, { setInventory }) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const { data, error } = await supabase.from("inventory").select("qty").eq("id", itemId).maybeSingle();
    if (error || !data) return false; // item deleted since — nothing to credit into
    const current = Number(data.qty) || 0;
    const next = current + deltaQty;
    const { data: landed, error: writeErr } = await supabase.from("inventory").update({ qty: next }).eq("id", itemId).eq("qty", current).select("id");
    if (!writeErr && landed && landed.length) {
      setInventory((prev) => (prev || []).map((i) => (i.id === itemId ? { ...i, qty: next } : i)));
      return true;
    }
    // lost the race — another tab changed qty in between; re-read and retry
  }
  return false;
}

// Returns the PO's new in-memory shape on any state change, or null if the claim itself failed
// (another tab got there first). Same claim-first idiom as fabricAutoPurchase's creditOnePO.
async function creditOnePO(po, { inventory, setInventory, setPurchase }) {
  const { data: claimedRows, error: claimErr } = await supabase.from("purchase_orders").update({ status: "Crediting" }).eq("id", po.id).eq("status", "Open").select("id, data");
  if (claimErr || !claimedRows || !claimedRows.length) return null;
  const freshData = claimedRows[0]?.data || po;
  const creditingAt = Date.now();
  const claimedPo = { ...freshData, id: po.id, status: "Crediting", creditingAt };
  setPurchase((prev) => (prev || []).map((p) => (p.id === po.id ? claimedPo : p)));

  const target = artFlowerPOTarget(claimedPo);
  if (!target?.itemId) {
    await supabase.from("purchase_orders").update({ status: "Open" }).eq("id", po.id);
    const reverted = { ...claimedPo, status: "Open" };
    setPurchase((prev) => (prev || []).map((p) => (p.id === po.id ? reverted : p)));
    return reverted;
  }
  const qty = round(claimedPo.billed?.actualQty ?? claimedPo.qty);
  const ok = await creditInventoryQty(target.itemId, qty, { setInventory });
  if (!ok) {
    await supabase.from("purchase_orders").update({ status: "Open" }).eq("id", po.id);
    const reverted = { ...claimedPo, status: "Open" };
    setPurchase((prev) => (prev || []).map((p) => (p.id === po.id ? reverted : p)));
    return reverted;
  }
  await supabase.from("purchase_orders").update({ status: "Credited" }).eq("id", po.id);
  const credited = { ...claimedPo, status: "Credited", credited: { at: Date.now(), qty }, history: [...(claimedPo.history || []), { at: Date.now(), action: "credited", qty }] };
  setPurchase((prev) => (prev || []).map((p) => (p.id === po.id ? credited : p)));
  logWrite({ name: "System (artificial-flower auto-PO)" }, "purchase.artflower_credited", { targetType: "purchase_orders", targetId: po.id, targetName: credited.item, ok: true, detail: { qty } });
  return credited;
}

// A PO stuck in "Crediting" for STUCK_MS (10 minutes — a tab closing in the few-hundred-ms gap
// between the inventory write and the status write, then staying closed that long): unlike fabric,
// `inventory` is typed SQL columns with no JSONB field to stash a same-write "already credited"
// marker in (truss_inventory IS a JSONB blob, which is exactly how fabricCredits works there) — so
// there's no race-free way to tell FROM HERE whether the stock write actually landed before the tab
// died. Between the two possible recoveries, this picks the one that fails safely:
//   - Flip straight to Credited WITHOUT touching inventory again (this function's choice): if the
//     stock write in fact already landed, correct. If it didn't, the item under-reports its stock by
//     this one PO's qty — self-healing, since the NEXT time this item is actually short, a fresh PO
//     for a later date is raised against the real shortfall (this exact (item, date) id just stays
//     retired, same as any other Credited id).
//   - Reopen to Open and let the next pass re-credit (the alternative, NOT taken): if the stock write
///    had already landed, this double-credits — phantom stock that silently masks a REAL shortfall
//     later, a worse and harder-to-notice failure than under-crediting.
// Given the vanishingly narrow window this can even apply to (STUCK_MS is generous), under-crediting
// is the one failure mode this function is willing to risk.
async function recoverStuck(po, setPurchase) {
  const { data: landed } = await supabase.from("purchase_orders").update({ status: "Credited" }).eq("id", po.id).eq("status", "Crediting").select("id");
  if (!landed || !landed.length) return null;
  const qty = round(po.billed?.actualQty ?? po.qty);
  const credited = { ...po, status: "Credited", credited: { at: Date.now(), qty, recoveredFromStuck: true }, history: [...(po.history || []), { at: Date.now(), action: "credited", qty }] };
  setPurchase((prev) => (prev || []).map((p) => (p.id === po.id ? credited : p)));
  logWrite({ name: "System (artificial-flower auto-PO)" }, "purchase.artflower_stuck_recovered", { targetType: "purchase_orders", targetId: po.id, targetName: credited.item, ok: true, detail: { qty } });
  return credited;
}

// Applies ONE planner resize/cancel/reopen update, conditionally — only if the row's status is still
// what the planner read it as (`_priorStatus`), same guard as fabricAutoPurchase's applyPlannerUpdate.
async function applyPlannerUpdate(p, setPurchase) {
  const { _priorStatus, ...clean } = p;
  const { data: landed, error } = await supabase.from("purchase_orders").update({ status: clean.status, data: clean }).eq("id", clean.id).eq("status", _priorStatus).is("data->billed", null).select("id");
  if (error || !landed || !landed.length) return null;
  setPurchase((prev) => (prev || []).map((x) => (x.id === clean.id ? clean : x)));
  return clean;
}

// ─── The hook — call once, unconditionally, in IMS.jsx right after useFabricAutoPurchase ───
const LOCK_KEY = "artFlowerAutoPoLock"; // separate key from fabric's own lock — the two passes never block each other
const LOCK_MS = 3 * 60 * 1000;
const CHECK_MS = 5 * 60 * 1000;
const DEBOUNCE_MS = 5000;
const myTab = `artftab-${Math.random().toString(36).slice(2)}-${Date.now()}`;
const LOCK_ATTEMPT_MIN_GAP_MS = 60 * 1000;

export function useArtFlowerAutoPurchase({ eventOrders, inventory, setInventory, purchase, setPurchase, ready = true }) {
  const runningRef = useRef(false);
  const lastAttemptRef = useRef(0);
  const latestRef = useRef({});
  latestRef.current = { eventOrders, inventory, purchase };

  const runPass = async () => {
    if (runningRef.current || !ready) return;
    const now = Date.now();
    if (now - lastAttemptRef.current < LOCK_ATTEMPT_MIN_GAP_MS) return;
    lastAttemptRef.current = now;
    const { eventOrders, inventory, purchase } = latestRef.current;
    if (!Array.isArray(eventOrders) || !Array.isArray(inventory)) return;
    runningRef.current = true;
    try {
      if (!(await takeSettingsLock(LOCK_KEY, LOCK_MS, myTab))) return;
      const today = localToday();

      // ── 1. CREDIT PASS first, folded into a local snapshot so step 2 plans off what THIS pass
      // actually did, not a stale pre-pass closure (same reasoning fabricAutoPurchase's own hook
      // comment gives). Inventory qty credits DO land in the live `inventory` state via setInventory,
      // so unlike fabric's trussInv there's no separate "liveTrussInv" to thread through — step 2's
      // own stockIdx is built fresh off whatever setInventory has already applied this pass.
      const live = new Map((purchase || []).map((p) => [p.id, p]));
      for (const po of stuckCrediting(purchase)) {
        const r = await recoverStuck(po, setPurchase);
        if (r) live.set(r.id, r);
      }
      const afterStuck = [...live.values()];
      let liveInventory = inventory;
      for (const po of duePOsForCredit({ purchase: afterStuck, eventOrders, today })) {
        const r = await creditOnePO(po, { inventory: liveInventory, setInventory, setPurchase });
        if (r) {
          live.set(r.id, r);
          if (r.status === "Credited") {
            const target = artFlowerPOTarget(r);
            if (target?.itemId) {
              const qty = round(r.billed?.actualQty ?? r.qty);
              liveInventory = liveInventory.map((i) => (i.id === target.itemId ? { ...i, qty: (Number(i.qty) || 0) + qty } : i));
            }
          }
        }
      }
      const livePurchase = [...live.values()];

      // ── 2. RAISE / RESIZE / CANCEL, off demand and the just-folded purchase + stock snapshots. ──
      const demand = artFlowerDemandByDate({ eventOrders, today });
      const stockIdx = artFlowerStockIndex(liveInventory);
      const { creates, updates } = planArtFlowerAutoPOs({ demand, stockIdx, purchase: livePurchase, eventOrders, today });
      if (creates.length) {
        setPurchase((prev) => {
          const byId = new Map((prev || []).map((p) => [p.id, p]));
          creates.forEach((p) => byId.set(p.id, p));
          return [...byId.values()];
        });
        creates.forEach((p) => logWrite({ name: "System (artificial-flower auto-PO)" }, "purchase.artflower_raised", { targetType: "purchase_orders", targetId: p.id, targetName: p.item, ok: true, detail: { qty: p.qty } }));
      }
      for (const p of updates) {
        const applied = await applyPlannerUpdate(p, setPurchase);
        if (applied) logWrite({ name: "System (artificial-flower auto-PO)" }, "purchase.artflower_updated", { targetType: "purchase_orders", targetId: applied.id, targetName: applied.item, ok: true, detail: { status: applied.status, qty: applied.qty } });
      }
    } catch (e) {
      // eslint-disable-next-line no-console
      console.error("[artflower-auto-po] pass failed", e);
    } finally {
      runningRef.current = false;
    }
  };

  useEffect(() => {
    if (!ready) return undefined;
    const t = setTimeout(runPass, DEBOUNCE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventOrders, inventory, purchase, ready]);

  useEffect(() => {
    if (!ready) return undefined;
    const first = setTimeout(runPass, 25000); // staggered a few seconds after fabric's own 20s so the two first-passes don't both fight for a lock at once
    const iv = setInterval(runPass, CHECK_MS);
    return () => { clearTimeout(first); clearInterval(iv); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
}
