-- 085: Guest rental challan blocks stock (owner ask 2026-12-18: "block hona chaiye uss date ke liye build mai koi book na kr paye,
-- wahi logic jo baakiyo mai lagta hai ... lunch mai book hai toh dinner mai na ho ... inventory mai bhi dikhe ki kahan block hai").
--
-- A challan's items are now held in `blocks` through apply_block_ops, like a deal's: eventId = the challan's id ("gc_..."),
-- source "guest_challan", the challan's shift stored as the hold's own window (entry.slot, migration 078).
--
-- 1. guest_challans.shift - the challan's shift (Morning / Lunch / Sundowner / Dinner), so History's Open / PDF keep it.
-- 2. event_day_slot: a hold whose eventId is not an event order (a guest challan) used to return NO row, and apply_block_ops'
--    next-day check joins it with `cross join lateral` - so a challan's hold on the day before / after was never counted.
--    Now it returns one row of nulls instead: the hold's own stored window (entry.slot) is used and its venue is unknown (so it
--    is never "the same venue"). The own-booking read (`select ... into ... from event_day_slot(...)`) gets the same nulls it
--    got before from no row. Everything else is 081's body unchanged.
--    MIRRORED IN JS: blockEntriesWithVenueShift in src/lib/ims/fixedVenueSharing.js (an entry with no event order keeps its own
--    slot, venue null) - it already reads it this way.
-- Safe to re-run. Run in the Supabase SQL Editor.

ALTER TABLE public.guest_challans ADD COLUMN IF NOT EXISTS shift TEXT;

create or replace function public.event_day_slot(p_event_id text, p_date text)
returns table(venue text, start_rank int, end_rank int) language plpgsql stable set search_path = public as $$
declare
  v_data jsonb; v_fd jsonb; v_cnt int;
begin
  if coalesce(p_event_id, '') = '' then return; end if;
  select eo.data into v_data from public.event_orders eo where eo.id = p_event_id;
  -- not an event order (a guest challan's hold): one row of nulls, so the caller falls back to the hold's own slot
  if v_data is null then return query select null::text, null::int, null::int; return; end if;
  v_fd := case when jsonb_typeof(v_data->'functionsDetail') = 'array' then v_data->'functionsDetail' else '[]'::jsonb end;
  select count(*) into v_cnt from jsonb_array_elements(v_fd) fn where coalesce(nullif(fn->>'date', ''), fn->>'fnDate') = p_date;
  return query
    with pairs as (
      select public.venue_group_name(coalesce(nullif(fn->>'venue', ''), nullif(fn->>'fnVenue', ''), v_data->>'venue')) as v,
             public.shift_rank(coalesce(fn->>'shift', v_data->>'shift')) as r
        from jsonb_array_elements(v_fd) fn
       where v_cnt > 0 and coalesce(nullif(fn->>'date', ''), fn->>'fnDate') = p_date
      union all
      select public.venue_group_name(v_data->>'venue'), public.shift_rank(v_data->>'shift') where v_cnt = 0
    )
    select case when count(distinct v) = 1 then nullif(max(v), '') else null end,
           min(r),
           case when max(r) is null then null else 4 + public.shift_release(max(r)) end
      from pairs;
end;
$$;

revoke all on function public.event_day_slot(text, text) from public, anon;
grant execute on function public.event_day_slot(text, text) to authenticated;

-- Check: select column_name from information_schema.columns where table_name = 'guest_challans' and column_name = 'shift';  (1 row)
--        select * from public.event_day_slot('gc_not_an_event', '2026-12-20');   (one row: null, null, null = done)
