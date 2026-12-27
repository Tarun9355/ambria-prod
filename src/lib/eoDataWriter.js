// ── ONE BOOKING ROW: ONE WRITE AT A TIME, AND NEVER OVER SOMEONE ELSE'S ── (2026-12-27, mehak 27th Dec)
// event_orders.data is one JSON blob that several Studio writers each read whole, change one part of and write back whole (the
// department snapshot, the zone layout, the deal value, the "build edited" stamp, a function removal). Two of them a moment apart
// wrote back the copy they had read before the other landed: one Build save's layout write put buildUpdatedAt back to its old
// value, and the stamp write 0.4 s later put the old layout back (mehak, 09:17 and 09:24).
//
// The writer this makes runs those writes one at a time per order, and writes only if the row is still the one it read
// (updated_at, which a trigger moves on every write); if anyone - another tab, IMS - wrote in between, the update matches no row,
// so it reads again and applies its change to the fresh row.
//
// update(eoId, mutate, opts):
//   mutate(data) returns the whole next data (not compacted) or null to write nothing. It can run more than once (once per read),
//   so it must only compute - anything to do after the save goes in the caller, on the result.
//   opts: writeWithRetry's options, or a function returning them (read after mutate, for a caller whose options depend on what
//   it found).
// Resolves { ok: true } | { ok: true, skipped: true } | { ok: false, missing: true } (no row) | { ok: false, conflict: true }
// (changed under it on every one of `maxReads` reads) | { ok: false, error } | writeWithRetry's own failure.
export function makeEoDataWriter({ supabase, writeWithRetry, compact = (d) => d, maxReads = 5 }) {
  const chains = new Map();
  return function updateEoData(eoId, mutate, opts = {}) {
    const run = (chains.get(eoId) || Promise.resolve()).catch(() => {}).then(async () => {
      for (let attempt = 0; attempt < maxReads; attempt++) {
        const { data: row, error: readError } = await supabase.from("event_orders").select("data, updated_at").eq("id", eoId).maybeSingle();
        if (readError) return { ok: false, error: readError };
        if (!row || !row.data) return { ok: false, missing: true };
        const next = mutate(row.data);
        if (!next) return { ok: true, skipped: true };
        const res = await writeWithRetry(
          () => {
            let q = supabase.from("event_orders").update({ data: compact(next) }).eq("id", eoId);
            if (row.updated_at) q = q.eq("updated_at", row.updated_at);
            return q.select("id");
          },
          { target: `event_orders:${eoId}`, label: "event_orders row", retryable: false, ...(typeof opts === "function" ? opts() : opts) },
        );
        if (!res?.ok) return res || { ok: false };
        if (row.updated_at && Array.isArray(res.data) && res.data.length === 0) continue; // changed since the read: read again
        return { ok: true };
      }
      return { ok: false, conflict: true };
    });
    chains.set(eoId, run);
    run.finally(() => { if (chains.get(eoId) === run) chains.delete(eoId); }).catch(() => {});
    return run;
  };
}
