-- 084: a stale Studio tab can no longer put a booked deal back to "ongoing" (review 2026-12-15).
--
-- merge_client_ledger_rows (034) merges `data` key by key but always overwrote the `status` column with whatever the
-- caller sent. Every Studio save sent the tab's own copy of the status, so a tab that had missed the booking (asleep,
-- realtime dropped) wrote "ongoing" back over "booked" with its next 15s autosave.
--
-- Studio now marks a save that did not change the status with "keep_status": true (and leaves status out of `data`).
-- This version keeps the row's current status for those rows. A row without the flag behaves exactly as before, so the
-- app and this migration can go live in either order: the old function simply ignores the flag.
-- Safe to re-run. Grants are kept by CREATE OR REPLACE (authenticated only since 048).

create or replace function public.merge_client_ledger_rows(p_rows jsonb)
returns void
language plpgsql
as $$
declare r jsonb;
begin
  for r in select * from jsonb_array_elements(p_rows) loop
    insert into public.client_ledger (id, name, phone, email, status, budget, created_by, data, updated_at)
    values (
      r->>'id', r->>'name', r->>'phone', r->>'email', coalesce(r->>'status', 'ongoing'),
      nullif(r->>'budget', '')::numeric, r->>'created_by',
      coalesce(r->'data', '{}'::jsonb),
      coalesce((r->>'updated_at')::timestamptz, now())
    )
    on conflict (id) do update set
      name       = excluded.name,
      phone      = excluded.phone,
      email      = excluded.email,
      status     = case when coalesce((r->>'keep_status')::boolean, false)
                        then coalesce(public.client_ledger.status, excluded.status)
                        else excluded.status end,
      budget     = excluded.budget,
      created_by = excluded.created_by,
      data       = coalesce(public.client_ledger.data, '{}'::jsonb) || excluded.data,
      updated_at = excluded.updated_at;
  end loop;
end;
$$;
