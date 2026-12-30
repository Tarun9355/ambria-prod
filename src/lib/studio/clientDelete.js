// ═══ DELETE A CLIENT (admin) ═══
//
// Shared by the Client Tracker (Manage → Settings → Clients) and the Summary footer, because two
// hand-written copies of an irreversible operation drift — and the copy that drifts is the one
// that forgets a guard.
//
// This is a HARD delete: the row leaves `client_ledger` and takes the client's sessions, draft and
// history with it. saveClientLedger's second argument is the deleted-id list it turns into
// deleteRow calls; the plumbing had existed unused until this.
//
// Event orders are IMS's copy of the job and outlive the row (matched by clientId). Deleting only
// the client left a deal's IMS booking live — still holding its stock, still listed in Planning and
// Transport — with no client behind it (TAL, 2026-12-30: "ye deal mai hata chuka hu studio se but ims
// pe kyu dikhri hai"). So when the client still has a live booking the confirm asks: delete and
// cancel the booking too (the same cancel IMS's Calendar does), or delete the client only.
import { supabase } from "../supabase";

const isLive = (e) => !!e && String(e.status || "").toLowerCase() !== "cancelled";

/** The live (not cancelled) event orders of the given client ids. */
export function liveOrdersFor(eventOrders, ids) {
  const set = ids instanceof Set ? ids : new Set(ids || []);
  return (eventOrders || []).filter((e) => isLive(e) && set.has(e.clientId));
}

/**
 * Cancel event orders the way IMS's Calendar "Cancel booking" does (CalendarTab cancelStudioEvent):
 * status "cancelled" on the row and in its data — migration 065's trigger releases the order's
 * `blocks` in the same transaction — then the ops-side `functions` rows it created are deleted and
 * pruned off their projects. Only status is written, read fresh from the row, so nothing IMS changed
 * meanwhile is written back over. Returns the orders whose cancel failed.
 */
export async function cancelEventOrders(orders, db = supabase) {
  const failed = [];
  for (const eo of orders || []) {
    if (!eo?.id) continue;
    try {
      const { data: row, error } = await db.from("event_orders").select("data").eq("id", eo.id).maybeSingle();
      if (error) throw error;
      if (!row) continue; // already gone
      const { error: upErr } = await db.from("event_orders")
        .update({ status: "cancelled", data: { ...(row.data || {}), status: "cancelled" } }).eq("id", eo.id);
      if (upErr) throw upErr;
    } catch (e) {
      console.error("[cancelEventOrders]", eo.id, e?.message || e);
      failed.push(eo);
      continue;
    }
    // The stock is released by now; the functions cleanup is best-effort, as in IMS.
    try {
      const { data: fnRows, error: fnErr } = await db.from("functions").select("id, project_id").contains("data", { eventOrderId: eo.id });
      if (fnErr) throw fnErr;
      if (!fnRows?.length) continue;
      const fnIds = fnRows.map((r) => r.id);
      const { error: delErr } = await db.from("functions").delete().in("id", fnIds);
      if (delErr) throw delErr;
      for (const pid of [...new Set(fnRows.map((r) => r.project_id).filter(Boolean))]) {
        const { data: proj } = await db.from("projects").select("id, data").eq("id", pid).maybeSingle();
        if (!proj) continue;
        const nextFns = (proj.data?.functions || []).filter((id) => !fnIds.includes(id));
        await db.from("projects").update({ data: { ...proj.data, functions: nextFns } }).eq("id", pid);
      }
    } catch (e) {
      console.error("[cancelEventOrders] functions cleanup failed:", e?.message || e);
    }
  }
  return failed;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The dates a booking is for, for the confirm: "3 Jan, 5 Jan".
function datesOf(orders) {
  const ds = new Set();
  for (const e of orders) {
    const fns = Array.isArray(e.functionsDetail) ? e.functionsDetail : [];
    (fns.length ? fns.map((f) => f?.date) : [e.date]).forEach((d) => { if (d) ds.add(String(d).slice(0, 10)); });
  }
  return [...ds].sort().map((d) => {
    const t = new Date(`${d}T00:00:00`);
    return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  });
}

/**
 * The shared ask-then-delete. With live bookings and a choice dialog on hand it asks
 * "Delete + cancel IMS booking" / "Delete only"; otherwise the plain confirm, as before.
 * A failed cancel stops the delete, so the client is still there to try again.
 */
function askAndDelete({ title, bits, live, orphanNote, deadNote, yesLabel, askConfirm, askChoiceAsync, showMsg, db, doDelete, doneMsg }) {
  if (!live.length || !askChoiceAsync) {
    askConfirm(title, () => doDelete(false), { yesLabel, note: `${[...bits, ...(orphanNote ? [orphanNote] : [])].join(" · ")}. This cannot be undone — ${deadNote}.` });
    return;
  }
  const n = live.length;
  const dates = datesOf(live);
  const booking = n === 1 ? "IMS booking" : `${n} IMS bookings`;
  const note = [
    `${bits.join(" · ")}.`,
    `Still live in IMS: ${booking}${dates.length ? ` (${dates.join(", ")})` : ""}, holding its stock and showing in Planning and Transport.`,
    `Cancel it too to release the stock and clear it from IMS. Delete only leaves it in IMS without a client.`,
    `This cannot be undone — ${deadNote}.`,
  ].join("\n");
  return askChoiceAsync(title, {
    note,
    choices: [
      { value: "cancel", label: `Delete + cancel ${n === 1 ? "booking" : `${n} bookings`}`, primary: true },
      { value: "keep", label: "Delete only" },
    ],
  }).then(async (pick) => {
    if (pick !== "cancel" && pick !== "keep") return;
    if (pick === "cancel") {
      const failed = await cancelEventOrders(live, db);
      if (failed.length) {
        showMsg?.(`Couldn't cancel the ${failed.length === 1 ? "IMS booking" : `${failed.length} IMS bookings`}, nothing deleted - try again`, "red");
        return;
      }
    }
    doDelete(pick === "cancel");
    showMsg?.(pick === "cancel" ? `${doneMsg} and cancelled the ${booking}` : doneMsg, "green");
  });
}

/**
 * The same delete, for a selection.
 *
 * Not a loop over makeDeleteClient: that would ask N times, and — worse — write the ledger N times.
 * Each write is a full save, so ten deletes would be ten racing saves of a list each copy believed
 * it knew the shape of, and the last one home would restore whatever the others had removed. One
 * confirm, one write, one deleted-id list.
 */
export function makeDeleteClients({
  clientLedger,
  saveClientLedger,
  eventOrders,
  activeClientId,
  setActiveClientId,
  startNewDeal,
  askConfirm,
  askChoiceAsync,
  showMsg,
  onDeleted,
  db,
}) {
  return (list) => {
    const clients = (list || []).filter((c) => c?.id);
    if (!clients.length) return;
    const ids = new Set(clients.map((c) => c.id));
    const n = clients.length;

    const sessions = clients.reduce((sum, c) => sum + (c.sessions || []).length, 0);
    const booked = clients.filter((c) => c.status === "booked").length;
    const orders = (eventOrders || []).filter((e) => ids.has(e.clientId)).length;
    const live = liveOrdersFor(eventOrders, ids);

    const bits = [sessions ? `${plural(sessions, "saved session")} in total` : "no saved sessions"];
    // Booked means signed. Deleting one in a batch is the mistake this line exists to catch.
    if (booked) bits.push(`${booked} of them ${booked === 1 ? "is" : "are"} marked BOOKED`);

    return askAndDelete({
      title: `Delete ${plural(n, "client")} permanently?`,
      bits, live,
      orphanNote: orders ? `${plural(orders, "event order")} will be left without a client` : "",
      deadNote: "mark them Dead instead if you only want them out of the way",
      yesLabel: `Delete ${n} forever`,
      askConfirm, askChoiceAsync, showMsg, db,
      doneMsg: `Deleted ${plural(n, "client")}`,
      doDelete: (cancelled) => {
        // Same resurrection guard as the single delete: if the open deal is in the batch, the deal
        // has to be CLOSED, not just unlinked, or the auto-save mints it straight back.
        if (ids.has(activeClientId)) {
          if (startNewDeal) startNewDeal(); else setActiveClientId?.(null);
        }
        saveClientLedger((clientLedger || []).filter((x) => !ids.has(x.id)), [...ids]);
        if (!askChoiceAsync || !live.length) showMsg?.(`Deleted ${plural(n, "client")}`, "green");
        onDeleted?.(clients, { cancelled });
      },
    });
  };
}

export function makeDeleteClient({
  clientLedger,
  saveClientLedger,
  eventOrders,
  activeClientId,
  setActiveClientId,
  startNewDeal,
  askConfirm,
  askChoiceAsync,
  showMsg,
  onDeleted,
  db,
}) {
  return (c) => {
    if (!c?.id) return;
    const sessions = (c.sessions || []).length;
    const orders = (eventOrders || []).filter((e) => e.clientId === c.id).length;
    const live = liveOrdersFor(eventOrders, [c.id]);

    const bits = [sessions ? plural(sessions, "saved session") : "no saved sessions"];
    if (c.status === "booked") bits.push("this client is marked BOOKED");

    return askAndDelete({
      title: `Delete "${c.name}" permanently?`,
      bits, live,
      orphanNote: orders ? `${plural(orders, "event order")} will be left without a client` : "",
      deadNote: "mark the client Dead instead if you only want it out of the way",
      yesLabel: "Delete forever",
      askConfirm, askChoiceAsync, showMsg, db,
      doneMsg: `Deleted ${c.name}`,
      doDelete: (cancelled) => {
        // Deleting the client the builder is sitting on has to close the DEAL, not merely drop the
        // id. Clearing activeClientId alone was a resurrection: the background auto-save runs off
        // clientName plus the loaded build, and with no id to find, saveSession treats it as a
        // brand-new deal and mints a fresh CLI_ row carrying the same name, details and build —
        // fifteen seconds later the client is back in the tracker, which is what it looked like.
        //
        // The reset lives on ctx (startNewDeal) so both call sites share one copy. The bare
        // setActiveClientId is the fallback for a caller that has not been given it.
        if (activeClientId === c.id) {
          if (startNewDeal) startNewDeal(); else setActiveClientId?.(null);
        }
        saveClientLedger((clientLedger || []).filter((x) => x.id !== c.id), [c.id]);
        if (!askChoiceAsync || !live.length) showMsg?.(`Deleted ${c.name}`, "green");
        onDeleted?.(c, { cancelled });
      },
    });
  };
}
