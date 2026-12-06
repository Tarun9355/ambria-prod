-- ═══ NEXT-DAY SHIFT RULE FOR STOCK BOOKINGS (owner ask, 2026-12-06) ═══
-- Until now a hold only competed with other events on the SAME date (plus 067's Fixed Venue day/night
-- sharing). A piece held for Dinner on Day 1 at one venue could be granted to another event for Morning
-- on Day 2 at a different venue, though it cannot move in time. Agreed rule (shift order Morning < Lunch
-- < Sundowner < Dinner), Day 1 (rows) -> Day 2 (columns):
--
--              Morning  Lunch  Sundowner  Dinner
--   Morning      ok      ok       ok        ok
--   Lunch        no      ok       ok        ok
--   Sundowner    no      no       ok        ok
--   Dinner       no      no       ok        ok
--
-- Both directions; Day 3+ never competes; same day unchanged. Same venue = no next-day rule (the item
-- stays there); an unknown/blank shift on either side = no next-day rule.
-- Model: a hold on day d at shift rank r spans [4d + r, 4d + 4 + shift_release(r)); holds compete where
-- those windows overlap. One event with several functions on a day spans earliest start .. latest end.
--
-- MIRRORS src/lib/ims/shiftWindows.js (shiftRank / releaseRank / eventDaySlot) and othersWithAdjacent in
-- src/lib/ims/fixedVenueSharing.js. Keep them in step (shiftWindows.test.js checks the tables).
--
-- Only the `v_others` step of apply_block_ops changes; everything else is 067's body unchanged.
-- Safe to run more than once. Run in the Supabase SQL Editor.

-- ── shift -> rank: Morning 0, Brunch/Lunch 1, Sundowner/Evening 2, Dinner/Night/Late night 3, else null ──
create or replace function public.shift_rank(p_shift text)
returns int language sql immutable as $$
  select case trim(regexp_replace(lower(trim(coalesce(p_shift, ''))), '^[^a-z]+', ''))
    when 'morning' then 0
    when 'brunch' then 1 when 'lunch' then 1
    when 'sundowner' then 2 when 'evening' then 2
    when 'dinner' then 3 when 'night' then 3 when 'latenight' then 3 when 'late night' then 3
    else null end
$$;

-- ── the next day's first free shift rank after rank r: Morning 0, Lunch 1, Sundowner/Dinner 2 ──
create or replace function public.shift_release(p_rank int)
returns int language sql immutable as $$
  select case when p_rank is null then null else least(p_rank, 2) end
$$;

-- ── one event's hold window on one date: (normalised venue or null when its functions that day span more
--    than one venue, start rank, end = 4 + release(latest rank)); start/end null when no shift is known.
--    Same resolution as eventDaySlot (shiftWindows.js): the order's functionsDetail rows on that date
--    (date/fnDate, venue/fnVenue falling back to the order's venue, shift falling back to the order's
--    shift), or the order's own venue/shift when none falls on it. No row for an unknown event. ──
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
      select public.norm_venue_name(coalesce(nullif(fn->>'venue', ''), nullif(fn->>'fnVenue', ''), v_data->>'venue')) as v,
             public.shift_rank(coalesce(fn->>'shift', v_data->>'shift')) as r
        from jsonb_array_elements(v_fd) fn
       where v_cnt > 0 and coalesce(nullif(fn->>'date', ''), fn->>'fnDate') = p_date
      union all
      select public.norm_venue_name(v_data->>'venue'), public.shift_rank(v_data->>'shift') where v_cnt = 0
    )
    select case when count(distinct v) = 1 then nullif(max(v), '') else null end,
           min(r),
           case when max(r) is null then null else 4 + public.shift_release(max(r)) end
      from pairs;
end;
$$;

revoke all on function public.shift_rank(text) from public, anon;
revoke all on function public.shift_release(int) from public, anon;
revoke all on function public.event_day_slot(text, text) from public, anon;
grant execute on function public.shift_rank(text) to authenticated;
grant execute on function public.shift_release(int) to authenticated;
grant execute on function public.event_day_slot(text, text) to authenticated;

create or replace function public.apply_block_ops(p_ops jsonb, p_on_short text default 'reject')
returns jsonb language plpgsql security invoker set search_path = public as $$
declare
  v_ids text[]; v_work jsonb := '{}'::jsonb; v_id text; v_data jsonb;
  v_op jsonb; v_item text; v_event text; v_kept jsonb; v_removed jsonb; v_date text;
  v_owned numeric; v_others numeric; v_prior numeric; v_requested numeric;
  v_free numeric; v_grant numeric; v_left numeric; v_add jsonb; v_q numeric; v_take numeric;
  v_excess numeric; v_prod numeric; v_dropped numeric; v_prod_total numeric; v_created jsonb;
  v_report jsonb := '[]'::jsonb; v_any_short boolean := false; v_rows jsonb;
  v_now_ms bigint := floor(extract(epoch from clock_timestamp()) * 1000)::bigint;
  -- Fixed Venue same-day shift-pair sharing (see the per-date loop's own comment)
  v_own_venue text; v_own_shift text; v_own_group text; v_own_fv text;
  v_own_standing numeric; v_own_day numeric; v_own_night numeric; v_free_zone numeric;
  -- next-day shift rule (076)
  v_own_slot_venue text; v_own_s int; v_own_e int; v_prev_date text; v_next_date text;
  v_same_j jsonb; v_nb_j jsonb; v_t int; v_at numeric; v_nb_at numeric; v_nb_competes boolean;
begin
  if p_on_short is null or p_on_short not in ('reject','cap','force') then
    raise exception 'apply_block_ops: p_on_short must be reject|cap|force (got %)', p_on_short using errcode = '22023';
  end if;
  if p_ops is null or jsonb_typeof(p_ops) <> 'array' then
    raise exception 'apply_block_ops: p_ops must be a JSON array' using errcode = '22023';
  end if;

  select array_agg(distinct o->>'item_id') into v_ids from jsonb_array_elements(p_ops) o
  where coalesce(o->>'item_id','') <> '' and coalesce(o->>'event_id','') <> '';
  if v_ids is null then
    return jsonb_build_object('ok', true, 'applied', false, 'items', '[]'::jsonb, 'rows', '[]'::jsonb);
  end if;

  insert into public.blocks (id, item_id, data) select x, x, '[]'::jsonb from unnest(v_ids) x
  on conflict (id) do nothing;
  for v_id, v_data in
    select b.id, case when jsonb_typeof(b.data) = 'array' then b.data else '[]'::jsonb end
      from public.blocks b where b.id = any(v_ids) order by b.id for update
  loop
    v_work := v_work || jsonb_build_object(v_id, v_data);
  end loop;

  for v_op in select o from jsonb_array_elements(p_ops) o loop
    v_item := v_op->>'item_id'; v_event := v_op->>'event_id';
    if coalesce(v_item,'') = '' or coalesce(v_event,'') = '' then continue; end if;

    select coalesce(jsonb_agg(t.e order by t.ord) filter (where not t.m), '[]'::jsonb),
          coalesce(jsonb_agg(t.e order by t.ord) filter (where t.m), '[]'::jsonb)
      into v_kept, v_removed
      from (select a.e, a.ord,
                  (a.e->>'eventId' = v_event and exists (
                      select 1 from jsonb_array_elements(coalesce(v_op->'remove','[]'::jsonb)) r
                      where (r->>'source' = '*' or coalesce(a.e->>'source','') = coalesce(r->>'source',''))
                        and (r->>'date' is null or a.e->>'date' = r->>'date'))) as m
              from jsonb_array_elements(v_work->v_item) with ordinality a(e, ord)) t;

    v_owned := null;
    select (coalesce(i.qty,0) - coalesce(i.blocked,0))::numeric into v_owned from public.inventory i where i.id = v_item;

    for v_date in select distinct a->>'date' from jsonb_array_elements(coalesce(v_op->'add','[]'::jsonb)) a
                  where coalesce(a->>'date','') <> '' loop
      -- ── Fixed Venue same-day shift-pair sharing (owner ask, 2026-11-15) ──
      -- Two steps, both mirroring src/lib/ims/fixedVenueSharing.js exactly (keep both in sync):
      --   1. Classify every OTHER kept live entry on this date by (Fixed Venue property, day/night
      --      shift group) and combine per property — same-group demand sums, cross-group demand
      --      reuses up to the standing qty there, anything that doesn't resolve to a Fixed Venue (or
      --      has an unrecognized/blank/mixed shift) sums in full. This alone (v_others_raw) is
      --      symmetric for every op (regression review, 2026-11-15, finding 3: an earlier draft only
      --      computed this when the CURRENT op's own event itself resolved to a shared property).
      --   2. A MARGINAL free-zone credit for THIS op's own specific request (sharingFreeZone in the
      --      JS module): resolve this op's own (property, shift group); if both resolve to a safe,
      --      standing Fixed Venue pairing, the first `least(opposite-group-total, standing) -
      --      same-group-total` units of this op's own request cost NOTHING — they're already fully
      --      absorbed by an existing opposite-group commitment there — only units beyond that compete
      --      for headroom same as an unshared item would (regression review, 2026-11-15, finding 4:
      --      v_others_raw alone, with no op-specific credit, still read NP's existing Lunch hold as
      --      full competing demand against Sahej's brand-new Dinner request, when physically the two
      --      fully share the same standing units and cost nothing extra together).
      v_own_venue := null; v_own_shift := null; v_own_group := null; v_own_fv := null; v_own_standing := 0;
      select evs.venue, evs.shift into v_own_venue, v_own_shift
        from public.event_fn_venue_shift(v_event, v_date) evs;
      v_own_group := public.shift_group(v_own_shift);
      if v_own_group is not null then
        select fvp.id into v_own_fv from public.fixed_venue_property_for(v_own_venue) fvp;
        if v_own_fv is not null then
          v_own_standing := public.fixed_venue_standing_qty(v_own_fv, v_item);
        end if;
      end if;

      with classified as (
        select public.block_entry_qty(e) as q,
              fvp.id as fv_id,
              public.shift_group(evs.shift) as grp
          from jsonb_array_elements(v_kept) e
          left join lateral public.event_fn_venue_shift(e->>'eventId', v_date) evs on true
          left join lateral public.fixed_venue_property_for(evs.venue) fvp on true
        where e->>'date' = v_date and public.block_entry_is_live(e)
      ),
      by_property as (
        select fv_id,
              public.fixed_venue_standing_qty(fv_id, v_item) as standing,
              sum(case when grp = 'day' then q else 0 end) as day_total,
              sum(case when grp = 'night' then q else 0 end) as night_total,
              sum(case when grp is null then q else 0 end) as other_total
          from classified
        where fv_id is not null
        group by fv_id
      )
      select
        coalesce((select sum(q) from classified where fv_id is null), 0)
          + coalesce((select sum(day_total + night_total - least(day_total, night_total, standing) + other_total) from by_property), 0),
        coalesce((select day_total from by_property where fv_id = v_own_fv), 0),
        coalesce((select night_total from by_property where fv_id = v_own_fv), 0)
      into v_others, v_own_day, v_own_night;

      -- ── Next-day shift rule (owner ask 2026-12-06, migration 076) ──
      -- Mirrors othersWithAdjacent in src/lib/ims/fixedVenueSharing.js EXACTLY (keep both in sync).
      -- A booking on day d at shift rank r holds [4d + r, 4d + 4 + shift_release(r)); another event's
      -- hold the day before / after competes only where those windows overlap, only with a known shift
      -- on both sides and a different venue. `others` becomes the most held at any one moment of this
      -- event's window (not a sum: a hold the day before and one the day after can be the same pieces).
      -- No competing neighbour hold leaves v_others exactly as computed above.
      v_own_slot_venue := null; v_own_s := null; v_own_e := null; v_nb_competes := false;
      select sl.venue, sl.start_rank, sl.end_rank into v_own_slot_venue, v_own_s, v_own_e
        from public.event_day_slot(v_event, v_date) sl;
      if v_own_s is not null then
        begin
          v_prev_date := to_char(v_date::date - 1, 'YYYY-MM-DD');
          v_next_date := to_char(v_date::date + 1, 'YYYY-MM-DD');
        exception when others then v_prev_date := null; v_next_date := null;
        end;
        select coalesce(jsonb_agg(jsonb_build_object('q', x.q, 's', x.s0, 'e', x.e0)), '[]'::jsonb) into v_nb_j
          from (
            select public.block_entry_qty(n.e) as q, sl.start_rank + n.off as s0, sl.end_rank + n.off as e0
              from (
                select e, -4 as off, v_prev_date as d from jsonb_array_elements(v_kept) e where v_prev_date is not null and e->>'date' = v_prev_date
                union all
                select e, 4 as off, v_next_date as d from jsonb_array_elements(v_kept) e where v_next_date is not null and e->>'date' = v_next_date
              ) n
              cross join lateral public.event_day_slot(n.e->>'eventId', n.d) sl
             where public.block_entry_is_live(n.e)
               and coalesce(n.e->>'eventId', '') <> v_event
               and public.block_entry_qty(n.e) > 0
               and sl.start_rank is not null
               and not (v_own_slot_venue is not null and sl.venue is not null and sl.venue = v_own_slot_venue)
          ) x
         where x.e0 > v_own_s and x.s0 < v_own_e;
        if jsonb_array_length(v_nb_j) > 0 then
          v_nb_competes := true;
          select coalesce(jsonb_agg(jsonb_build_object('q', public.block_entry_qty(e), 'fv', fvp.id, 'grp', public.shift_group(evs.shift),
                                                       's', sl.start_rank, 'e', sl.end_rank)), '[]'::jsonb) into v_same_j
            from jsonb_array_elements(v_kept) e
            left join lateral public.event_fn_venue_shift(e->>'eventId', v_date) evs on true
            left join lateral public.fixed_venue_property_for(evs.venue) fvp on true
            left join lateral public.event_day_slot(e->>'eventId', v_date) sl on true
           where e->>'date' = v_date and public.block_entry_is_live(e);
          for v_t in v_own_s .. (v_own_e - 1) loop
            with act as (
              select (x->>'q')::numeric as q, x->>'fv' as fv_id, x->>'grp' as grp
                from jsonb_array_elements(v_same_j) x
               where (x->>'s') is null or ((x->>'s')::int <= v_t and v_t < (x->>'e')::int)
            ),
            by_property as (
              select fv_id,
                     public.fixed_venue_standing_qty(fv_id, v_item) as standing,
                     sum(case when grp = 'day' then q else 0 end) as day_total,
                     sum(case when grp = 'night' then q else 0 end) as night_total,
                     sum(case when grp is null then q else 0 end) as other_total
                from act where fv_id is not null and q > 0 group by fv_id
            )
            select coalesce((select sum(q) from act where fv_id is null and q > 0), 0)
                 + coalesce((select sum(day_total + night_total - least(day_total, night_total, standing) + other_total) from by_property), 0)
              into v_at;
            select coalesce(sum((x->>'q')::numeric), 0) into v_nb_at
              from jsonb_array_elements(v_nb_j) x
             where (x->>'s')::int <= v_t and v_t < (x->>'e')::int;
            v_others := greatest(v_others, v_at + v_nb_at);
          end loop;
        end if;
      end if;

      v_free_zone := 0;
      if v_own_group = 'day' and v_own_fv is not null and v_own_standing > 0 then
        v_free_zone := greatest(0, least(v_own_night, v_own_standing) - v_own_day);
      elsif v_own_group = 'night' and v_own_fv is not null and v_own_standing > 0 then
        v_free_zone := greatest(0, least(v_own_day, v_own_standing) - v_own_night);
      end if;
      -- 076: a competing day-before / day-after hold may need the very pieces the free zone would reuse, so no credit then
      -- (mirrors getSharingAwareAvailable / ledgerPreflightShortfalls)
      if v_nb_competes then v_free_zone := 0; end if;
      -- v_free_zone is UNCONDITIONAL slack — it costs nothing regardless of whether v_others already
      -- exceeds v_owned (an existing over-commitment that is some OTHER op's doing, not this one's),
      -- so it is added on top of whatever headroom is left after `others`, never netted into `others`
      -- first (regression review, 2026-11-15, round 2, finding M3: owned - (others - free_zone) can
      -- under-state free capacity once `others` alone already exceeds owned — see v_free below).

      select coalesce(sum(public.block_entry_qty(e)),0) into v_prior
        from jsonb_array_elements(v_removed) e where e->>'date' = v_date and public.block_entry_is_live(e);
      select coalesce(sum(public.block_entry_qty(a)),0) into v_requested
        from jsonb_array_elements(v_op->'add') a where a->>'date' = v_date;

      v_free := case when v_owned is null then v_requested else greatest(greatest(v_owned - v_others, 0) + v_free_zone, v_prior, 0) end;
      v_grant := case when p_on_short = 'force' then v_requested else least(v_requested, v_free) end;
      v_left := v_grant; v_dropped := 0; v_prod_total := 0;

      for v_add in select t.a from jsonb_array_elements(v_op->'add') with ordinality t(a, ord)
                    where t.a->>'date' = v_date order by t.ord loop
        v_q := public.block_entry_qty(v_add);
        v_take := least(v_q, v_left); v_left := v_left - v_take; v_excess := v_q - v_take;
        if v_excess > 0 and coalesce((v_add->>'allowOver')::boolean, false) then
          v_prod := v_excess; v_prod_total := v_prod_total + v_excess;
        else
          v_prod := 0; v_dropped := v_dropped + v_excess;
        end if;
        if v_take > 0 or v_prod > 0 then
          v_created := null;
          select e->'createdAt' into v_created from jsonb_array_elements(v_removed) e
          where e->>'date' = v_date and coalesce(e->>'source','') = coalesce(v_add->>'source','') limit 1;
          v_kept := v_kept || jsonb_build_array(
            (case when jsonb_typeof(v_add->'extra') = 'object' then v_add->'extra' else '{}'::jsonb end)
            || jsonb_strip_nulls(jsonb_build_object(
                'date', v_date, 'eventId', v_event, 'qty', v_take,
                'status', coalesce(nullif(v_add->>'status',''), 'confirmed'),
                'source', nullif(v_add->>'source',''),
                'createdAt', coalesce(v_add->'createdAt', v_created, to_jsonb(v_now_ms)),
                'qtyToProduce', case when v_prod > 0 then v_prod end)));
        end if;
      end loop;

      if v_dropped > 0 then v_any_short := true; end if;
      v_report := v_report || jsonb_build_array(jsonb_build_object(
        'item_id', v_item, 'event_id', v_event, 'date', v_date, 'requested', v_requested, 'prior_own', v_prior,
        'owned', v_owned, 'others', v_others, 'free', v_free,
        'granted', v_requested - v_dropped - v_prod_total, 'to_produce', v_prod_total,
        'short', case when p_on_short = 'force' then greatest(v_requested - v_free, 0) else v_dropped end));
    end loop;

    v_work := jsonb_set(v_work, array[v_item], v_kept);
  end loop;

  if p_on_short = 'reject' and v_any_short then
    return jsonb_build_object('ok', false, 'applied', false, 'items', v_report, 'rows', '[]'::jsonb);
  end if;

  update public.blocks b set data = v_work->b.id, item_id = b.id
  where b.id = any(v_ids) and b.data is distinct from v_work->b.id;

  select coalesce(jsonb_agg(jsonb_build_object('item_id', b.id, 'data', b.data) order by b.id), '[]'::jsonb)
    into v_rows from public.blocks b where b.id = any(v_ids);
  return jsonb_build_object('ok', not v_any_short, 'applied', true, 'items', v_report, 'rows', v_rows);
end;
$$;

revoke all on function public.apply_block_ops(jsonb, text) from public, anon;
grant execute on function public.apply_block_ops(jsonb, text) to authenticated;

-- ─────────────────────────────────────────────────────────────────────────────────────────────
-- MANUAL VERIFICATION (read-only, safe):
--   select public.shift_rank('Night'), public.shift_rank('🌆 Sundowner'), public.shift_rank(''), public.shift_release(3);
--     -- expect 3, 2, null, 2
--   select * from public.event_day_slot('<an event_orders id>', '<one of its function dates YYYY-MM-DD>');
--     -- expect its venue, earliest shift rank, 4 + release(latest shift rank)
--   select pg_get_functiondef('public.apply_block_ops(jsonb,text)'::regprocedure) like '%event_day_slot%';
--     -- expect true once this migration has run
-- ─────────────────────────────────────────────────────────────────────────────────────────────
