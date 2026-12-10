-- ═══ NEXT-DAY SHIFT RULE: EACH HOLD'S OWN WINDOW (owner report, 2026-12-10) ═══
-- 076 gave each event ONE window per day: its earliest function's start to its latest function's end. Yastika's
-- 11 Dec has Haldi (Morning) and Mehendi (Night) at the same hotel, so an item used ONLY at the Night function was
-- held from the Morning and read short against another deal's Sundowner / Lunch the day before (China x lamp,
-- Cushion Cover Black Shimmer, Terracotta Floral Accessories), and a Morning-only item was held into the next
-- day (Terracotta Matka against a 12 Dec Morning booking).
--
-- Now a hold can carry its own window: entry.slot = [start, end] in that day's ranks (start 0..3, end 4..6, the
-- same coordinates as 076), worked out by Studio from only the functions that need the item that date
-- (lib/studio/soldBlocksPlan.js slotReqFrom). Studio sends it as extra.slot on each add; apply_block_ops already
-- stores `extra` on the entry as it is (066), so the entry keeps it.
--   * THIS booking's window: extra.slot of the op's adds for the date (only when every add for that date has one),
--     else the event's whole day (event_day_slot), as before.
--   * Another deal's hold (day before / after, or the same day): its stored slot when it has one, else its
--     event's whole day, as before. Venue is still the event's (same venue = no next-day rule).
-- A hold written by IMS (manual Block, auto-confirm, truck extras) has no slot and keeps the whole-day window.
--
-- MIRRORS src/lib/ims/shiftWindows.js (entrySlotRanks, dealDaySlot / itemDaySlot) and
-- src/lib/ims/fixedVenueSharing.js (blockEntriesWithVenueShift). Only those three steps change; everything else is
-- 076's apply_block_ops unchanged. Needs 076 (shift_rank, shift_release, event_day_slot). Safe to run more than
-- once. Run in the Supabase SQL Editor.

-- ── a hold's own window rank: i = 0 start (0..3), i = 1 end (4..6); null when it has no valid slot ──
create or replace function public.block_entry_slot_rank(e jsonb, i int)
returns int language sql immutable as $$
  select case
    when jsonb_typeof(e->'slot') = 'array' and jsonb_array_length(e->'slot') = 2
         and (e->'slot'->>0) ~ '^[0-3]$' and (e->'slot'->>1) ~ '^[4-6]$'
         and i in (0, 1)
    then (e->'slot'->>i)::int
    else null end
$$;

revoke all on function public.block_entry_slot_rank(jsonb, int) from public, anon;
grant execute on function public.block_entry_slot_rank(jsonb, int) to authenticated;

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
  -- the item's own window (078): what the op's adds for the date carry in extra.slot
  v_hint_s int; v_hint_e int; v_hint_n int; v_add_n int;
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
      -- 078: this booking's own window - the shifts of only the functions that need the item (Studio sends it as
      -- extra.slot on every add). Used only when every add for the date carries one; otherwise the event's whole day.
      select min(public.block_entry_slot_rank(a->'extra', 0)), max(public.block_entry_slot_rank(a->'extra', 1)),
             count(public.block_entry_slot_rank(a->'extra', 0)), count(*)
        into v_hint_s, v_hint_e, v_hint_n, v_add_n
        from jsonb_array_elements(coalesce(v_op->'add', '[]'::jsonb)) a
       where a->>'date' = v_date;
      if v_add_n > 0 and v_hint_n = v_add_n then
        v_own_s := v_hint_s; v_own_e := v_hint_e;
      end if;
      if v_own_s is not null then
        begin
          v_prev_date := to_char(v_date::date - 1, 'YYYY-MM-DD');
          v_next_date := to_char(v_date::date + 1, 'YYYY-MM-DD');
        exception when others then v_prev_date := null; v_next_date := null;
        end;
        select coalesce(jsonb_agg(jsonb_build_object('q', x.q, 's', x.s0, 'e', x.e0)), '[]'::jsonb) into v_nb_j
          from (
            select public.block_entry_qty(n.e) as q,
                   coalesce(public.block_entry_slot_rank(n.e, 0), sl.start_rank) + n.off as s0,
                   coalesce(public.block_entry_slot_rank(n.e, 1), sl.end_rank) + n.off as e0
              from (
                select e, -4 as off, v_prev_date as d from jsonb_array_elements(v_kept) e where v_prev_date is not null and e->>'date' = v_prev_date
                union all
                select e, 4 as off, v_next_date as d from jsonb_array_elements(v_kept) e where v_next_date is not null and e->>'date' = v_next_date
              ) n
              cross join lateral public.event_day_slot(n.e->>'eventId', n.d) sl
             where public.block_entry_is_live(n.e)
               and coalesce(n.e->>'eventId', '') <> v_event
               and public.block_entry_qty(n.e) > 0
               and coalesce(public.block_entry_slot_rank(n.e, 0), sl.start_rank) is not null
               and not (v_own_slot_venue is not null and sl.venue is not null and sl.venue = v_own_slot_venue)
          ) x
         where x.e0 > v_own_s and x.s0 < v_own_e;
        if jsonb_array_length(v_nb_j) > 0 then
          v_nb_competes := true;
          select coalesce(jsonb_agg(jsonb_build_object('q', public.block_entry_qty(e), 'fv', fvp.id, 'grp', public.shift_group(evs.shift),
                                                       's', coalesce(public.block_entry_slot_rank(e, 0), sl.start_rank),
                                                       'e', coalesce(public.block_entry_slot_rank(e, 1), sl.end_rank))), '[]'::jsonb) into v_same_j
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
--   select public.block_entry_slot_rank('{"slot":[3,6]}'::jsonb, 0), public.block_entry_slot_rank('{"slot":[3,6]}'::jsonb, 1),
--          public.block_entry_slot_rank('{"slot":[5,6]}'::jsonb, 0), public.block_entry_slot_rank('{}'::jsonb, 0);
--     -- expect 3, 6, null, null
--   select pg_get_functiondef('public.apply_block_ops(jsonb,text)'::regprocedure) ilike '%block_entry_slot_rank%';
--     -- expect true once this migration has run
-- ─────────────────────────────────────────────────────────────────────────────────────────────
