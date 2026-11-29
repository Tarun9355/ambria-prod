-- ═══ ORPHANED TRUSS/PLATFORM/BATTA ALLOCATIONS ON EVENT-ORDER CANCEL ═══
-- Sibling of 065 (blocks) and 058 (structure allocations on DELETE) — this is the missing third leg:
-- `truss_allocations`/`platform_allocations`/`batta_allocations` never had a cancel-release at all.
-- IMS's promote effects (src/pages/ims/IMS.jsx) write a `state:"hard"` entry for every event_orders
-- row that is not "pending", and until this session's fix that included "cancelled" — so a cancelled
-- order's structure demand kept getting (re-)written on every single IMS load, exactly like the
-- blocks bug 065 fixed, but for truss/platform/batta instead.
--
-- Confirmed live via SQL, 2026-11-29: real (non-test) cancelled deals still holding real near-term
-- dates — eo_mv25eoo6 (pradeep singh & Dil bahadur singh) on 2026-12-01/02, eo_mv2fr01k (Pramathyu
-- Awasthi) on 2026-12-05/06 — plus several internal test deals on later 2027 dates. Studio's own
-- pre-"mark Sold" gate (scanTrussStockShortage, StudioApp.jsx) sums every OTHER event's entries on a
-- date and can hard-refuse marking a deal Sold because of phantom demand from a cancelled order; IMS's
-- Structure Planning tab also still lists/counts the dead client.
--
-- Code-side fix (same commit as this migration): IMS's 3 promote effects + 3 one-time backfill
-- effects now exclude "cancelled" explicitly, and every Studio/IMS reader of these three tables
-- (src/lib/ims/liveStructAlloc.js's liveAllocEvents/liveAllocDateEntry) filters cancelled-order hard
-- entries out at read time — same belt-and-braces relationship as liveBlocks.js has to 065. This
-- migration is the DB-side backstop: a one-time backfill for what's already orphaned, plus a trigger
-- so a FUTURE cancel (through any path — the Cancel button, a direct DB edit, an LMS sync overwrite)
-- can never recreate this gap.
--
-- Same structural differences from 065 that 058 already had to handle: the array column is `events`
-- not `data`, keyed by `eoId` not `eventId`; a "soft" entry (a provisional hold, not tied to any
-- event_orders id) must NEVER be touched; `pool.stockSummary` can go stale once an entry is stripped
-- on a date that still has OTHER live demand, since nothing here recomputes the pool allocator's own
-- material-aware feasibility math in SQL — so this migration flags `pool.stockSummaryStale: true` on
-- a mixed date instead. StructurePlanningTab.jsx's reader-side recompute checks that flag explicitly
-- (not just "did the events array change") so the stock bars don't silently over-count forever on a
-- date this migration only partially cleared; the next real write of that date (an IMS
-- promote/override/simulation-apply) replaces `pool` wholesale and the flag disappears on its own.
--
-- ── BEFORE RUNNING ANYTHING: back these up ──
-- truss_allocations is covered by 037's audit_log trigger (old/new values saved automatically).
-- platform_allocations and batta_allocations are NOT — export dry-run query below to CSV first.
--
-- ── Rollout order matters ── deploy the code fix first, have IMS users hard-reload, THEN run part
-- (a) below. If the backfill runs while an IMS tab is still on the OLD code, that tab's next promote
-- pass sees the entry is now missing (so it no longer counts as "unchanged") and re-writes the
-- cancelled order's hold right back. Part (b) (the trigger) is safe to create at any time.
--
-- ── Dry-run: every entry this migration will strip (export to CSV before running part (a)) ──
-- select 'truss' as domain, a.date, e->>'eoId' as eo_id, eo.client_name, e->>'state' as state,
--        e as full_entry
-- from public.truss_allocations a, jsonb_array_elements(a.events) e
-- join public.event_orders eo on eo.id = e->>'eoId'
-- where jsonb_typeof(a.events) = 'array' and eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft'
-- union all
-- select 'platform', a.date, e->>'eoId', eo.client_name, e->>'state', e
-- from public.platform_allocations a, jsonb_array_elements(a.events) e
-- join public.event_orders eo on eo.id = e->>'eoId'
-- where jsonb_typeof(a.events) = 'array' and eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft'
-- union all
-- select 'batta', a.date, e->>'eoId', eo.client_name, e->>'state', e
-- from public.batta_allocations a, jsonb_array_elements(a.events) e
-- join public.event_orders eo on eo.id = e->>'eoId'
-- where jsonb_typeof(a.events) = 'array' and eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft'
-- order by 2, 1;
--
-- ── Status casing sanity check (065/liveBlocks and this migration all match exact lowercase
--    'cancelled' — if any other casing/variant is in use, it would silently NOT be caught here) ──
-- select status, count(*) from public.event_orders group by 1;

-- ── a) Backfill: drop every non-soft entry whose eoId belongs to a cancelled event_orders row ──
update public.truss_allocations a
set events = coalesce((
      select jsonb_agg(e) from jsonb_array_elements(a.events) e
      where coalesce(e->>'state','') = 'soft'
         or not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
    ), '[]'::jsonb),
    pool = case when exists (
             select 1 from jsonb_array_elements(a.events) e
             where coalesce(e->>'state','') <> 'soft'
               and not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
           ) then coalesce(a.pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
where jsonb_typeof(a.events) = 'array'
  and exists (select 1 from jsonb_array_elements(a.events) e
              join public.event_orders eo on eo.id = e->>'eoId'
              where eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft');

update public.platform_allocations a
set events = coalesce((
      select jsonb_agg(e) from jsonb_array_elements(a.events) e
      where coalesce(e->>'state','') = 'soft'
         or not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
    ), '[]'::jsonb),
    pool = case when exists (
             select 1 from jsonb_array_elements(a.events) e
             where coalesce(e->>'state','') <> 'soft'
               and not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
           ) then coalesce(a.pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
where jsonb_typeof(a.events) = 'array'
  and exists (select 1 from jsonb_array_elements(a.events) e
              join public.event_orders eo on eo.id = e->>'eoId'
              where eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft');

update public.batta_allocations a
set events = coalesce((
      select jsonb_agg(e) from jsonb_array_elements(a.events) e
      where coalesce(e->>'state','') = 'soft'
         or not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
    ), '[]'::jsonb),
    pool = case when exists (
             select 1 from jsonb_array_elements(a.events) e
             where coalesce(e->>'state','') <> 'soft'
               and not exists (select 1 from public.event_orders eo where eo.id = e->>'eoId' and eo.status = 'cancelled')
           ) then coalesce(a.pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
where jsonb_typeof(a.events) = 'array'
  and exists (select 1 from jsonb_array_elements(a.events) e
              join public.event_orders eo on eo.id = e->>'eoId'
              where eo.status = 'cancelled' and coalesce(e->>'state','') <> 'soft');

-- ── b) Going forward: an AFTER UPDATE OF status trigger releases all three tables' entries at once,
--      in the same transaction as the status change — same "one function covers all three" reasoning
--      as 058's delete trigger (a date can never end up released in truss but not batta).
create or replace function public.release_structure_allocations_for_cancelled_event()
returns trigger
language plpgsql
as $$
begin
  update public.truss_allocations
  set events = coalesce((
        select jsonb_agg(e) from jsonb_array_elements(events) e
        where e->>'eoId' is distinct from new.id or coalesce(e->>'state','') = 'soft'
      ), '[]'::jsonb),
      pool = case when exists (
               select 1 from jsonb_array_elements(events) e
               where coalesce(e->>'state','') <> 'soft' and e->>'eoId' is distinct from new.id
             ) then coalesce(pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
  where jsonb_typeof(events) = 'array'
    and exists (select 1 from jsonb_array_elements(events) e
                where e->>'eoId' = new.id and coalesce(e->>'state','') <> 'soft');

  update public.platform_allocations
  set events = coalesce((
        select jsonb_agg(e) from jsonb_array_elements(events) e
        where e->>'eoId' is distinct from new.id or coalesce(e->>'state','') = 'soft'
      ), '[]'::jsonb),
      pool = case when exists (
               select 1 from jsonb_array_elements(events) e
               where coalesce(e->>'state','') <> 'soft' and e->>'eoId' is distinct from new.id
             ) then coalesce(pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
  where jsonb_typeof(events) = 'array'
    and exists (select 1 from jsonb_array_elements(events) e
                where e->>'eoId' = new.id and coalesce(e->>'state','') <> 'soft');

  update public.batta_allocations
  set events = coalesce((
        select jsonb_agg(e) from jsonb_array_elements(events) e
        where e->>'eoId' is distinct from new.id or coalesce(e->>'state','') = 'soft'
      ), '[]'::jsonb),
      pool = case when exists (
               select 1 from jsonb_array_elements(events) e
               where coalesce(e->>'state','') <> 'soft' and e->>'eoId' is distinct from new.id
             ) then coalesce(pool,'{}'::jsonb) || '{"stockSummaryStale": true}'::jsonb else '{}'::jsonb end
  where jsonb_typeof(events) = 'array'
    and exists (select 1 from jsonb_array_elements(events) e
                where e->>'eoId' = new.id and coalesce(e->>'state','') <> 'soft');

  return new;
end;
$$;

drop trigger if exists trg_release_structure_allocs_on_event_order_cancel on public.event_orders;
create trigger trg_release_structure_allocs_on_event_order_cancel
after update of status on public.event_orders
for each row
when (new.status = 'cancelled' and old.status is distinct from 'cancelled')
execute function public.release_structure_allocations_for_cancelled_event();
