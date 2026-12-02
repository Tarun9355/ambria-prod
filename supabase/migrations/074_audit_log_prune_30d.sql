-- Audit log: keep 30 days of UPDATE history; INSERT / DELETE rows are kept forever (owner call 2026-12-02).
--
-- Why: audit_log reached 15 GB of a 16 GB database, and the project kept going "unhealthy". The live trigger was still the
-- column-level one (060/063) - every save of an event order / Studio deal copied the WHOLE `data` document twice (~1 MB a save,
-- even for a one-truck change). The nested-diff trigger (064) was re-applied by hand on 2026-12-02, so new rows are small again;
-- this clears what had built up.
--
--   a) audit_prune_progress - one row: where the pruning has got to (so a run can stop and the next one carries on).
--   b) audit_prune_cutoff_id() - the first audit row of the last 30 days, found by a binary search on the primary key (there is no
--      index on created_at alone, and a scan of 15 GB times out).
--   c) audit_prune_step(), two phases, ~45 s a minute from 00:30 to 05:29 IST:
--        1. PRUNE   - deletes UPDATE rows older than 30 days (below the cutoff id) in small id ranges;
--        2. COMPACT - shrinks the kept rows (the last 30 days) that the old trigger wrote as whole-document copies down to what
--                     actually changed (jsonb_diff_pair, 064) - same history, a fraction of the size. Nothing kept is lost.
--      The log only goes back to 27 Oct, so pruning alone frees ~15-20%; the compaction is what brings the 15 GB down.
--      Called every minute from 00:30 to 05:29 IST only, so daytime disk IO is untouched. When both are done it unschedules itself and arms the same
--      night chain as 063/064: pause auditing 02:55 IST, VACUUM FULL audit_log 03:00 IST (gives the disk space back), un-pause
--      when the vacuum has succeeded (or straight away if it failed). Auditing is never left paused through a working day.
--
-- Nothing else is touched: studio_sessions (Studio's saved sessions) and every other table stay as they are.

-- ── a) progress ──────────────────────────────────────────────────────────────────────────────
create table if not exists public.audit_prune_progress (
  id         int primary key default 1 check (id = 1),
  keep_days  int not null default 30,
  cutoff_id  bigint,
  last_id    bigint not null default 0,
  deleted    bigint not null default 0,
  phase      text not null default 'prune',   -- 'prune' -> 'compact' -> done
  compact_upto bigint,                        -- the last id the compaction covers (rows written after it are already small)
  compacted  bigint not null default 0,
  done       boolean not null default false,
  updated_at timestamptz default now()
);
insert into public.audit_prune_progress (id) values (1)
  on conflict (id) do update set keep_days = 30, cutoff_id = null, last_id = 0, deleted = 0, phase = 'prune', compact_upto = null, compacted = 0, done = false, updated_at = now();
-- (re-running this file on an older copy of the table adds the new columns)
alter table public.audit_prune_progress add column if not exists phase text not null default 'prune';
alter table public.audit_prune_progress add column if not exists compact_upto bigint;
alter table public.audit_prune_progress add column if not exists compacted bigint not null default 0;

-- 064's diff, (re)defined here so this file stands on its own: [old_part, new_part] of what differs, NULL when equal.
create or replace function public.jsonb_diff_pair(o jsonb, n jsonb)
returns jsonb language plpgsql immutable as $$
declare
  k  text;
  d  jsonb;
  od jsonb := '{}'::jsonb;
  nd jsonb := '{}'::jsonb;
begin
  if o is not distinct from n then
    return null;
  end if;
  if jsonb_typeof(o) = 'object' and jsonb_typeof(n) = 'object' then
    for k in select jsonb_object_keys(o) union select jsonb_object_keys(n) loop
      d := public.jsonb_diff_pair(o -> k, n -> k);
      if d is not null then
        od := od || jsonb_build_object(k, d -> 0);
        nd := nd || jsonb_build_object(k, d -> 1);
      end if;
    end loop;
    return jsonb_build_array(od, nd);
  end if;
  return jsonb_build_array(o, n);
end;
$$;

-- ── b) the first id of the kept window ───────────────────────────────────────────────────────
create or replace function public.audit_prune_cutoff_id(keep_days int default 30)
returns bigint
language plpgsql
as $$
declare
  lo  bigint;
  hi  bigint;
  mid bigint;
  t   timestamptz;
  cut timestamptz := now() - make_interval(days => keep_days);
begin
  select min(id), max(id) into lo, hi from public.audit_log;   -- both read off the primary key
  if lo is null then
    return null;
  end if;
  hi := hi + 1;   -- one past the end: everything is older than the cut -> prune it all
  while lo < hi loop
    mid := lo + (hi - lo) / 2;
    select created_at into t from public.audit_log where id >= mid order by id limit 1;
    if t is null or t >= cut then hi := mid; else lo := mid + 1; end if;
  end loop;
  return lo;
end;
$$;

-- ── c) one night step ────────────────────────────────────────────────────────────────────────
create or replace function public.audit_prune_step()
returns void
language plpgsql
as $$
declare
  p       public.audit_prune_progress%rowtype;
  upto    bigint;
  n       bigint;
  started timestamptz := clock_timestamp();
begin
  select * into p from public.audit_prune_progress where id = 1;
  if not found or p.done then
    return;
  end if;
  if p.cutoff_id is null then
    update public.audit_prune_progress
       set cutoff_id = coalesce(public.audit_prune_cutoff_id(p.keep_days), 0), updated_at = now()
     where id = 1
    returning * into p;
  end if;
  loop
    -- PRUNE finished: switch to COMPACT, from the cutoff to the newest row as of now
    if p.phase = 'prune' and p.last_id >= p.cutoff_id then
      update public.audit_prune_progress
         set phase = 'compact', last_id = p.cutoff_id, compact_upto = (select max(id) from public.audit_log), updated_at = now()
       where id = 1
      returning * into p;
    end if;
    -- COMPACT: 100 rows at a time (an old row can be ~1 MB) - each kept UPDATE row reduced to what actually changed; a row that changed nothing goes
    if p.phase = 'compact' and p.last_id <= coalesce(p.compact_upto, 0) then
      upto := least(p.last_id + 100, coalesce(p.compact_upto, 0) + 1);
      with d as (
        select a.id, public.jsonb_diff_pair(a.old_data - 'updated_at' - 'synced_at', a.new_data - 'updated_at' - 'synced_at') as pr
          from public.audit_log a
         where a.id >= p.last_id and a.id < upto
           and a.action = 'UPDATE' and a.old_data is not null and a.new_data is not null
      ),
      gone as (
        delete from public.audit_log a using d where a.id = d.id and d.pr is null returning 1
      )
      update public.audit_log a
         set old_data = d.pr -> 0, new_data = d.pr -> 1
        from d
       where a.id = d.id and d.pr is not null
         and (a.old_data is distinct from d.pr -> 0 or a.new_data is distinct from d.pr -> 1);
      get diagnostics n = row_count;
      update public.audit_prune_progress
         set last_id = upto, compacted = compacted + n, updated_at = now()
       where id = 1
      returning * into p;
      exit when clock_timestamp() > started + interval '45 seconds';
      continue;
    end if;
    -- both phases done: stop, and arm the night VACUUM FULL that gives the disk back
    if p.phase = 'compact' then
      update public.audit_prune_progress set done = true, updated_at = now() where id = 1;
      perform cron.unschedule('audit-prune');
      -- the night chain (063/064): pause 02:55 IST, VACUUM FULL 03:00 IST, then un-pause
      execute 'alter role postgres set statement_timeout = 0';
      perform cron.schedule('audit-pause-start', '25 21 * * *',
        $j$insert into public.audit_pause (id, paused_at) values (1, now())
             on conflict (id) do update set paused_at = now()$j$);
      perform cron.schedule('vacuum-audit-log', '30 21 * * *', 'vacuum full public.audit_log');
      perform cron.schedule('vacuum-audit-log-cleanup', '*/5 * * * *', $c$
        do $d$
        declare
          p timestamptz := (select paused_at from public.audit_pause);
        begin
          if exists (select 1 from cron.job_run_details d join cron.job j using (jobid)
                      where j.jobname = 'vacuum-audit-log' and d.status = 'succeeded') then
            delete from public.audit_pause;
            execute 'alter role postgres reset statement_timeout';
            perform cron.unschedule('audit-pause-start');
            perform cron.unschedule('vacuum-audit-log');
            perform cron.unschedule('vacuum-audit-log-cleanup');
          elsif p is not null and exists (
                  select 1 from cron.job_run_details d join cron.job j using (jobid)
                   where j.jobname = 'vacuum-audit-log' and d.status = 'failed' and d.start_time > p) then
            delete from public.audit_pause;
          end if;
        end $d$;
      $c$);
      return;
    end if;
    upto := least(p.last_id + 5000, p.cutoff_id);
    delete from public.audit_log where id >= p.last_id and id < upto and action = 'UPDATE';
    get diagnostics n = row_count;
    update public.audit_prune_progress
       set last_id = upto, deleted = deleted + n, updated_at = now()
     where id = 1
    returning * into p;
    exit when clock_timestamp() > started + interval '45 seconds';
  end loop;
end;
$$;

-- ── schedule ─────────────────────────────────────────────────────────────────────────────────
-- 064's re-compaction of old rows is pointless work now (the old rows are being deleted) - stop it if it is still scheduled.
do $$ begin perform cron.unschedule('compact-audit-log'); exception when others then null; end $$;
do $$ begin perform cron.unschedule('audit-prune'); exception when others then null; end $$;
-- every minute 19:00-23:59 UTC = 00:30-05:29 IST
select cron.schedule('audit-prune', '* 19-23 * * *', $$select public.audit_prune_step()$$);

-- ── check (in the morning) ───────────────────────────────────────────────────────────────────
--   select p.phase, p.done, p.deleted, p.compacted, p.last_id, p.cutoff_id, p.compact_upto,
--          (select string_agg(jobname, ', ') from cron.job
--            where jobname in ('audit-prune','audit-pause-start','vacuum-audit-log','vacuum-audit-log-cleanup')) as jobs,
--          pg_size_pretty(pg_total_relation_size('public.audit_log')) as audit_log_size,
--          pg_size_pretty(pg_database_size(current_database())) as db_size
--     from public.audit_prune_progress p;
-- Both phases finished when done = true (it can take more than one night - it carries on the next night by itself). The disk comes back after the 03:00 IST VACUUM FULL (jobs then shows nothing).
