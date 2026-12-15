// Also imported directly (relative path) by the `lms-relink` Supabase Edge Function (Deno) via
// lmsRelinkRun.js — keep this plain JS, no non-relative or extensionless imports.

// ═══ Client ledger ↔ `client_ledger` TABLE mapper (migrated off the settings blob) ═══
// Full client object in `data`; typed columns (name/phone/email/status/budget/created_by) mirrored.
export function rowToClient(row) {
  if (!row) return null;
  const d = (row.data && typeof row.data === "object" && !Array.isArray(row.data) && Object.keys(row.data).length) ? row.data : null;
  const base = d ? { ...d, id: row.id } : { id: row.id, name: row.name, phone: row.phone, email: row.email, budget: row.budget };
  // A tab's in-memory "Deal Check fields fetched" mark that older code saved into the row (review 2026-12-15): kept, it made every
  // reload skip fetching the heavy fields, so Deal Check opened without its saved cards and draft.
  delete base._heavyFetched;
  // sessions defaults to [] because the blob no longer carries them (see clientToRow) — they are
  // filled in from studio_sessions by the loader. Without this a freshly-read client would have
  // `sessions: undefined` between the two steps, and every `c.sessions.length` in the app would
  // throw rather than read as "no saves yet".
  return { sessions: [], ...base, id: row.id, status: base.status || row.status || "ongoing", createdBy: base.createdBy || row.created_by || "—" };
}

// ═══ Status is written only by the tab that changed it (review 2026-12-15) ═══
// Every client save used to send the tab's own copy of `status`, and the merge RPC wrote it straight over the row. A tab that
// had missed a booking (asleep, realtime dropped) put "booked" back to "ongoing" with its next autosave.
// baseJson is the JSON of the copy this tab last had from the server or last saved (saveClientLedger's baseline). No baseline
// (a new client, or no baseline seeded yet) means the status is written, as before.
export function statusChangedSinceBase(client, baseJson) {
  if (typeof baseJson !== "string") return true;
  let base;
  try { base = JSON.parse(baseJson); } catch { return true; }
  return (base?.status || "ongoing") !== (client?.status || "ongoing");
}
// A row whose status this tab did not change: status leaves `data` (the merge keeps the row's key) and keep_status tells
// merge_client_ledger_rows (migration 084) to keep the status column. The column value is still sent, so the RPC from before
// 084, which ignores the flag, behaves exactly as it always did.
export function keepRowStatus(row) {
  if (!row) return row;
  let data = row.data;
  if (data && typeof data === "object" && !Array.isArray(data) && "status" in data) {
    // eslint-disable-next-line no-unused-vars
    const { status: _s, ...rest } = data;
    data = rest;
  }
  return { ...row, data, keep_status: true };
}
