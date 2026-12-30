import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { liveOrdersFor, cancelEventOrders, makeDeleteClient, makeDeleteClients } from "./clientDelete";

// A tiny stand-in for the supabase query builder: records every write, answers reads from `rows`.
function fakeDb({ rows = {}, fns = [], projects = {}, failUpdate = false } = {}) {
  const writes = [];
  const from = (table) => {
    const q = { table, op: "select", filters: {} };
    const b = {
      select() { return b; },
      eq(k, v) { q.filters[k] = v; return b.then ? b : b; },
      in(k, v) { q.filters[k] = v; return b; },
      contains(k, v) { q.filters.contains = v; return b; },
      update(v) { q.op = "update"; q.value = v; return b; },
      delete() { q.op = "delete"; return b; },
      maybeSingle() {
        if (table === "event_orders") return Promise.resolve({ data: rows[q.filters.id] ?? null, error: null });
        if (table === "projects") return Promise.resolve({ data: projects[q.filters.id] ?? null, error: null });
        return Promise.resolve({ data: null, error: null });
      },
      then(res, rej) {
        let out = { data: null, error: null };
        if (q.op === "update" || q.op === "delete") {
          if (failUpdate && table === "event_orders") out = { error: { message: "nope" } };
          else writes.push({ table, op: q.op, filters: q.filters, value: q.value });
        } else if (table === "functions") {
          out = { data: fns.filter((f) => f.eoId === q.filters.contains?.eventOrderId).map((f) => ({ id: f.id, project_id: f.project_id })), error: null };
        }
        return Promise.resolve(out).then(res, rej);
      },
    };
    return b;
  };
  return { from, writes };
}

const orders = [
  { id: "eo_live", clientId: "C1", status: "confirmed", functionsDetail: [{ date: "2027-01-05" }] },
  { id: "eo_gone", clientId: "C1", status: "cancelled" },
  { id: "eo_other", clientId: "C2", status: "confirmed" },
];

describe("liveOrdersFor", () => {
  it("lists only the client's orders that are not cancelled", () => {
    expect(liveOrdersFor(orders, ["C1"]).map((e) => e.id)).toEqual(["eo_live"]);
    expect(liveOrdersFor(orders, new Set(["C1", "C2"])).map((e) => e.id)).toEqual(["eo_live", "eo_other"]);
    expect(liveOrdersFor(null, ["C1"])).toEqual([]);
  });
});

describe("cancelEventOrders", () => {
  it("writes status cancelled on the row and its data, keeping the rest of the data, then clears its functions", async () => {
    const db = fakeDb({
      rows: { eo_live: { data: { clientName: "TAL", status: "confirmed", deptOps: { x: 1 } } } },
      fns: [{ id: "fn_a", project_id: "P1", eoId: "eo_live" }, { id: "fn_b", project_id: "P1", eoId: "eo_live" }],
      projects: { P1: { id: "P1", data: { name: "TAL", functions: ["fn_a", "fn_b", "fn_keep"] } } },
    });
    const failed = await cancelEventOrders([orders[0]], db);
    expect(failed).toEqual([]);
    const [eoW, fnW, projW] = db.writes;
    expect(eoW).toMatchObject({ table: "event_orders", op: "update", filters: { id: "eo_live" } });
    expect(eoW.value).toEqual({ status: "cancelled", data: { clientName: "TAL", status: "cancelled", deptOps: { x: 1 } } });
    expect(fnW).toMatchObject({ table: "functions", op: "delete", filters: { id: ["fn_a", "fn_b"] } });
    expect(projW.value.data.functions).toEqual(["fn_keep"]);
  });

  it("reports the order whose cancel failed", async () => {
    const db = fakeDb({ rows: { eo_live: { data: {} } }, failUpdate: true });
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await cancelEventOrders([orders[0]], db)).map((e) => e.id)).toEqual(["eo_live"]);
    console.error.mockRestore();
  });
});

function setup(extra = {}) {
  const saveClientLedger = vi.fn();
  const showMsg = vi.fn();
  const askConfirm = vi.fn();
  const ledger = [{ id: "C1", name: "TAL", sessions: [1] }, { id: "C2", name: "Other" }, { id: "C3", name: "No orders" }];
  return { saveClientLedger, showMsg, askConfirm, ledger, base: { clientLedger: ledger, saveClientLedger, eventOrders: orders, showMsg, askConfirm, ...extra } };
}

describe("makeDeleteClient", () => {
  it("a client with a live booking is asked: delete + cancel booking, or delete only", async () => {
    const askChoiceAsync = vi.fn().mockResolvedValue("cancel");
    const db = fakeDb({ rows: { eo_live: { data: { status: "confirmed" } } } });
    const t = setup({ askChoiceAsync, db });
    await makeDeleteClient(t.base)(t.ledger[0]);
    const [, opts] = askChoiceAsync.mock.calls[0];
    expect(opts.choices.map((c) => c.value)).toEqual(["cancel", "keep"]);
    expect(opts.note).toContain("Still live in IMS: IMS booking (5 Jan)");
    expect(db.writes[0].value.status).toBe("cancelled");
    expect(t.saveClientLedger).toHaveBeenCalledWith([t.ledger[1], t.ledger[2]], ["C1"]);
    expect(t.showMsg).toHaveBeenCalledWith("Deleted TAL and cancelled the IMS booking", "green");
    expect(t.askConfirm).not.toHaveBeenCalled();
  });

  it("Delete only deletes the client and leaves the booking alone", async () => {
    const db = fakeDb();
    const t = setup({ askChoiceAsync: vi.fn().mockResolvedValue("keep"), db });
    await makeDeleteClient(t.base)(t.ledger[0]);
    expect(db.writes).toEqual([]);
    expect(t.saveClientLedger).toHaveBeenCalledTimes(1);
    expect(t.showMsg).toHaveBeenCalledWith("Deleted TAL", "green");
  });

  it("Cancel in the dialog changes nothing", async () => {
    const db = fakeDb();
    const t = setup({ askChoiceAsync: vi.fn().mockResolvedValue(null), db });
    await makeDeleteClient(t.base)(t.ledger[0]);
    expect(db.writes).toEqual([]);
    expect(t.saveClientLedger).not.toHaveBeenCalled();
  });

  it("a failed cancel deletes nothing, so it can be tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const db = fakeDb({ rows: { eo_live: { data: {} } }, failUpdate: true });
    const t = setup({ askChoiceAsync: vi.fn().mockResolvedValue("cancel"), db });
    await makeDeleteClient(t.base)(t.ledger[0]);
    expect(t.saveClientLedger).not.toHaveBeenCalled();
    expect(t.showMsg.mock.calls[0][1]).toBe("red");
    console.error.mockRestore();
  });

  it("a client without a live booking keeps the plain confirm", () => {
    const askChoiceAsync = vi.fn();
    const t = setup({ askChoiceAsync });
    makeDeleteClient(t.base)(t.ledger[2]);
    expect(askChoiceAsync).not.toHaveBeenCalled();
    const [msg, onYes] = t.askConfirm.mock.calls[0];
    expect(msg).toBe('Delete "No orders" permanently?');
    onYes();
    expect(t.saveClientLedger).toHaveBeenCalledWith([t.ledger[0], t.ledger[1]], ["C3"]);
    expect(t.showMsg).toHaveBeenCalledWith("Deleted No orders", "green");
  });

  it("deleting the open deal closes it, so the auto-save cannot bring it back", async () => {
    const startNewDeal = vi.fn();
    const t = setup({ askChoiceAsync: vi.fn().mockResolvedValue("keep"), activeClientId: "C1", startNewDeal });
    await makeDeleteClient(t.base)(t.ledger[0]);
    expect(startNewDeal).toHaveBeenCalled();
  });
});

describe("makeDeleteClients", () => {
  it("one question and one ledger write for the batch; cancel covers every live booking", async () => {
    const askChoiceAsync = vi.fn().mockResolvedValue("cancel");
    const db = fakeDb({ rows: { eo_live: { data: {} }, eo_other: { data: {} } } });
    const onDeleted = vi.fn();
    const t = setup({ askChoiceAsync, db, onDeleted });
    await makeDeleteClients(t.base)([t.ledger[0], t.ledger[1]]);
    expect(askChoiceAsync).toHaveBeenCalledTimes(1);
    expect(askChoiceAsync.mock.calls[0][1].choices[0].label).toBe("Delete + cancel 2 bookings");
    expect(db.writes.filter((w) => w.table === "event_orders").map((w) => w.filters.id)).toEqual(["eo_live", "eo_other"]);
    expect(t.saveClientLedger).toHaveBeenCalledTimes(1);
    expect(t.saveClientLedger).toHaveBeenCalledWith([t.ledger[2]], ["C1", "C2"]);
    expect(onDeleted).toHaveBeenCalledWith([t.ledger[0], t.ledger[1]], { cancelled: true });
  });
});

describe("wiring", () => {
  it("both delete entry points get the choice dialog from ctx", () => {
    const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");
    expect(app).toMatch(/askConfirmAsync, askChoiceAsync, dealSentTrips/);
    for (const f of ["../../pages/studio/manage/ManageSettings.jsx", "../../pages/studio/views/StudioSummary.jsx"]) {
      const src = readFileSync(new URL(f, import.meta.url), "utf8");
      const calls = src.match(/makeDeleteClients?\(\{[^}]*\}/g) || [];
      expect(calls.length).toBeGreaterThan(0);
      for (const c of calls) expect(c).toContain("askChoiceAsync");
    }
  });
});
