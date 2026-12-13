-- 081: next-day shift rule - halls of one property count as the same venue (owner ask 2026-12-13).
-- Until now the rule (076 / 078) compared hall names: Pankaj Mittal's 8 Wooden Texture Consoles held Night at Aura on
-- 12 Dec blocked a Morning booking at Poolside on 13 Dec - but Aura, Poolside and Valencia are all halls of Exotica, and
-- the pieces move between them in time. Now a venue resolves to its property (settings.venueParents, hall -> property;
-- a name with no parent is its own property) before the comparison.
--
-- Only event_day_slot changes: its venue column is read by nothing but the "same venue" test inside apply_block_ops, so
-- returning the property there is the whole fix. A day whose functions are in two halls of one property now has one
-- venue (the property) instead of none.
--
-- MIRRORED IN JS: src/lib/ims/shiftWindows.js (venueGroupOf / slotGroup) and competingNeighbours in
-- src/lib/ims/fixedVenueSharing.js. Keep both in step. Safe to re-run.

-- ── a venue name -> its property, normalised (norm_venue_name, migration 067). A malformed venueParents string never
--    aborts a write - it just means no parent. ──
create or replace function public.venue_group_name(p_name text)
returns text language plpgsql stable set search_path = public as $$
declare
  v_n text; v_text text; v_json jsonb; v_key text; v_val text;
begin
  v_n := public.norm_venue_name(p_name);
  if coalesce(v_n, '') = '' then return v_n; end if;
  select s.value #>> '{}' into v_text from public.settings s where s.key = 'venueParents';
  begin
    v_json := case when v_text is not null then v_text::jsonb else null end;
  exception when others then v_json := null;
  end;
  if v_json is null or jsonb_typeof(v_json) <> 'object' then return v_n; end if;
  for v_key, v_val in select key, value from jsonb_each_text(v_json) loop
    if public.norm_venue_name(v_key) = v_n and coalesce(public.norm_venue_name(v_val), '') <> '' then
      return public.norm_venue_name(v_val);
    end if;
  end loop;
  return v_n;
end;
$$;

-- ── one event's hold window on one date (as 076), its venue now the PROPERTY: the property when every function that
--    day is in one, else null. ──
create or replace function public.event_day_slot(p_event_id text, p_date text)
returns table(venue text, start_rank int, end_rank int) language plpgsql stable set search_path = public as $$
declare
  v_data jsonb; v_fd jsonb; v_cnt int;
begin
  if coalesce(p_event_id, '') = '' then return; end if;
  select eo.data into v_data from public.event_orders eo where eo.id = p_event_id;
  if v_data is null then return; end if;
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

revoke all on function public.venue_group_name(text) from public, anon;
grant execute on function public.venue_group_name(text) to authenticated;
revoke all on function public.event_day_slot(text, text) from public, anon;
grant execute on function public.event_day_slot(text, text) to authenticated;

-- Check: select public.venue_group_name('Aura'), public.venue_group_name('Poolside'), public.venue_group_name('Pushpanjali');
--        (exotica | exotica | pushpanjali = done)
--        select * from public.event_day_slot('eo_mxd7torn', '2026-12-12');   (venue exotica, 3, 6)
