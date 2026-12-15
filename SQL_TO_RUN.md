# SQL & Ops to run (Ambria rebuild)

Collected commands to run in the **Supabase SQL Editor** (and CLI) — batched so you can
run them in one sitting. Items are ordered; safe to re-run (idempotent).

> Status legend: ⬜ = pending you to run · ✅ = confirmed already run

---

## 1. Base schema (migration 001) — ✅ already run
`supabase/migrations/001_initial_schema.sql` (25 tables). Confirmed live (inventory,
users, vendors, etc. all responding).

## 2. Admin seed (tarun) — ✅ already run
```sql
insert into public.users (id, name, username, password, role, active)
values ('u_admin','Tarun','tarun','ambria@admin','Admin',true)
on conflict (id) do update set name=excluded.name, username=excluded.username,
  password=excluded.password, role=excluded.role, active=excluded.active;
```

## 3. LMS contract cache (migration 002) — ✅ done (verified: table live + contracts synced)
Enables instant Calendar loads (server-side LMS sync → table).
```sql
CREATE TABLE IF NOT EXISTS lms_contracts (
  id TEXT PRIMARY KEY,
  dept TEXT,
  entry_no TEXT,
  guest_name TEXT,
  data JSONB NOT NULL DEFAULT '{}',
  synced_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lms_contracts_synced ON lms_contracts (synced_at);
ALTER PUBLICATION supabase_realtime ADD TABLE lms_contracts;
```

## 4. LMS decor lead cache (migration 009) — ⬜ pending
Fixes Studio's Event Info guest search missing fresh decor LEADS (pre-contract enquiries).
Decor leads live in a different LMS list (and numbering sequence) than decor contracts —
this table is kept separate so leads never get counted into the Calendar's season/demand math.
```sql
CREATE TABLE IF NOT EXISTS lms_decor_leads (
  id TEXT PRIMARY KEY,
  entry_no TEXT,
  guest_name TEXT,
  data JSONB NOT NULL DEFAULT '{}',
  synced_at TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lms_decor_leads_synced ON lms_decor_leads (synced_at);
```
Then redeploy the `lms` Edge Function (op=sync now also paginates decor leads into this table)
and run a manual "🔄 Refresh" in Studio's Event Info (or wait for the 30-min auto pre-warm).

---

## Edge Functions (CLI)
- `lms` — ✅ deployed (verified live) — ⬜ needs redeploy for migration 003 (decor lead sync)
- `season` — ✅ deployed + `SEASON_EXPORT_KEY` set (verified live)
- `anthropic` — ⬜ NOT deployed. Needed for ALL AI features: Inventory photo-scan, Production
  finished-vs-reference photo comparison, and **Events → AI Scan** (Claude Vision deck → decor
  element extraction → inventory auto-match). These paths fail gracefully until it's deployed:
```bash
supabase functions deploy anthropic
supabase secrets set ANTHROPIC_API_KEY=sk-ant-...
```

> Note: Events also renders PPT/PDF decks to slides client-side via pdf.js (loaded from CDN at
> runtime, like the reference) — no install or SQL needed. No new tables for Phase 10/11; the
> `event_orders`, `truss_allocations`, `production_requests`, `blocks` tables are all in
> migration 001. Truss override/simulation/audit + the blocks document live as JSON blobs in
> the existing `settings` table (faithful to the reference's Redis-blob model).

## Per-user app access (migration 003) — ⬜ optional
Adds a `users.apps text[]` column so a user can be granted Studio, IMS, or both. The
in-app header switcher + route gating work WITHOUT this (access is derived from role:
Admin → both, Sales → studio, ops → ims). Run only when you want explicit per-user control:
```sql
ALTER TABLE public.users ADD COLUMN IF NOT EXISTS apps text[] DEFAULT NULL;
-- grant a specific user both apps:
UPDATE public.users SET apps = ARRAY['studio','ims'] WHERE username = 'tarun';
```

## Studio Rate Card seed — ✅ done (155 items; superseded, see below)
`rate_card` auto-seeds on first boot if empty (`RC_D` in `src/lib/studio/constants.js`), which also
populates IMS → Admin → Sub-Categories and Flowers → Recipes. **Ownership has since moved to IMS**
(Rate Card → IMS migration, see `RATE_CARD_MIGRATION_PLAN.md`) — item/category pricing is now edited
in **IMS → Admin → Settings → 💰 Rate Card / 📂 Sub-Categories**, not Studio's Pricing page (now
read-only).

## Rate Card → IMS migration, Phase 1 (migration 012) — ✅ done
`supabase/migrations/012_rate_card_subcategory_scaling.sql` — redefines the (previously dead)
`rate_card_categories` table as one row per sub-category with a `scaling_factor` column (103 rows
seeded), and trims whitespace drift on `rate_card.sub`. Confirmed run and working.

---

## Library → row-per-photo table migration — ⬜ RUN AFTER restoring the 29-Jun backup
The Studio library moved off the `ambria-library-v2` settings blob (whole-array saves caused mass
data loss) to the row-per-photo `library` table. The table + realtime already exist (migration 001);
this only adds a `data` JSONB catch-all for fields without typed columns (_verified, _aiTagged,
lightCount, unrecognized, etc.). Run this ONCE in the SQL editor, then tell Claude to run the backfill.
```sql
ALTER TABLE public.library ADD COLUMN IF NOT EXISTS data JSONB DEFAULT '{}'::jsonb;
```
Then: (1) Claude backfills `library` rows from the restored blob, (2) Claude merges the branch to
deploy the app, (3) redeploy the tagger: `supabase functions deploy batch-tagger`.

---

## Library status/tag-source/tagged-at columns (migration 008) — ⬜ RUN THEN TELL CLAUDE TO BACKFILL
Server-side pagination for the Library browse page needs to filter/sort by verified status,
nightly-vs-manual tag source, and tagging timestamp WITHOUT unpacking the `data` JSONB blob on
every query. Adds three typed mirror columns + indexes. Run this ONCE in the SQL editor, then
tell Claude to backfill existing rows from `data`.
```sql
ALTER TABLE public.library
  ADD COLUMN IF NOT EXISTS status TEXT,       -- 'verified' | 'review' | 'untagged'
  ADD COLUMN IF NOT EXISTS tag_source TEXT,   -- 'nightly' | 'manual' | NULL
  ADD COLUMN IF NOT EXISTS tagged_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_library_status_tagged ON public.library (status, tagged_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_library_tag_source ON public.library (tag_source);
CREATE INDEX IF NOT EXISTS idx_library_created ON public.library (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_library_tags_gin ON public.library USING GIN (tags);
```
After running: (1) Claude backfills `status`/`tag_source`/`tagged_at` for existing rows from
`data`, (2) redeploy the tagger so nightly runs keep the columns in sync:
`supabase functions deploy batch-tagger`.

---

## Library zone-config-by-type column (migration 021) — ⬜ RUN
Build's "Correct & update master" saves the full zone build spec (dims, truss, masking, plinth,
carpet, custom ceiling/masking) back to the master photo, but the zone-matching queries
(`fetchZoneLibraryPhotos`/`fetchRecentLibraryPhotos`) only select light typed columns for payload
size — so the correction landed in the `data` JSONB blob but was silently dropped whenever the
photo got reselected in Build. Adds a typed mirror column (same pattern as migration 008) and
backfills it from any corrections already saved into `data`.
```sql
ALTER TABLE public.library
  ADD COLUMN IF NOT EXISTS zone_config_by_type JSONB DEFAULT '{}'::jsonb;

UPDATE public.library
SET zone_config_by_type = COALESCE(data->'zoneConfigByType', '{}'::jsonb)
WHERE zone_config_by_type IS NULL OR zone_config_by_type = '{}'::jsonb;
```
No redeploy needed — this column is only read/written by the client (`src/lib/studio/libraryQueries.js`), not the batch-tagger.

## Appended automatically as the build proceeds
(New tables/migrations for later phases are added below as they're created.)

## "Changed in the last 48 hours" live in IMS (migration 080) — ✅ run 2026-12-12 (check query returned 1)
Kanishk's gaps list / browser test 2026-12-12: `amend_requests` was never in the realtime publication, so a change Studio
logs (inventory, Build, palette) reached an open IMS screen only after a reload. One line, safe to re-run.
Run the whole file in the SQL Editor: `supabase/migrations/080_amend_requests_realtime.sql`.
Check: `select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'amend_requests';` (1 = done).
Nothing in the app needs to change after it runs - IMS already subscribes.

## Mapping flower "100% inventory" switch (migration 077) — ⬜ pending (run BEFORE the push that ships it)
Run the whole file in the SQL Editor: `supabase/migrations/077_mandi_map_full.sql`. Adds `mandi_flowers.artificial_map_full`
and turns it ON for the Rajni chain Mapping flowers (name contains "rajni"). Other Mapping flowers (e.g. guldavari hanging)
follow each element's real / artificial %. Until it runs, every Mapping flower follows the % (Rajni included) and the
switch in Mandi Prices can't save.

## Next-day shift rule: each hold's own window (migration 078) — ✅ run 2026-12-10 (check query returned true)
Owner report 2026-12-10 (Yastika): 076 held an item for the event's WHOLE day (earliest function's start to latest
function's end), so an item used only at a Night function was held from the Morning and read short against another
deal's Sundowner the day before. Studio now stores each hold's own window (`slot`, the shifts of only the functions
that need the item); 078 teaches `apply_block_ops` to read it (this booking's window from the adds' `extra.slot`,
another deal's from its stored `slot`, else the event's whole day as before). Needs 076. Safe to re-run.
Run the whole file in the SQL Editor: `supabase/migrations/078_item_hold_window.sql`.
Check: `select pg_get_functiondef('public.apply_block_ops(jsonb,text)'::regprocedure) ilike '%block_entry_slot_rank%';` (true = done).
Until it runs, Studio's screens and gates already use the item's own window; the server keeps the whole-day window
(it still never takes away a hold a deal already has).

## Next-day shift rule for stock bookings (migration 076) — ✅ run 2026-12-10 (check query returned true)
Owner decision 2026-12-10: the rule applies to BOOKED deals too (it was exempt from 2026-12-07), so run 076 - it is what makes IMS manual
blocks, auto-confirm and a booked deal's reconcile apply the rule server-side. Check if it is already live: `select pg_get_functiondef('public.apply_block_ops(jsonb,text)'::regprocedure) ilike '%event_day_slot%';` (true = nothing to run).
Run the whole file in the SQL Editor: `supabase/migrations/076_adjacent_day_shift_rule.sql`.
Adds `shift_rank`, `shift_release`, `event_day_slot` and re-declares `apply_block_ops` so another event's hold on the
day before / after also competes when the item can't move in time (Dinner Day 1 -> Morning/Lunch Day 2 at a
different venue, etc.). Until it runs, Studio still applies the rule (Build, Deal Check and the Sold gate); only IMS
manual blocks / auto-confirm don't. Safe to re-run.

## Mapping flower pieces-per-unit (migration 071) — ✅ run 2026-11-20
`supabase/migrations/071_mandi_map_pcs_per_unit.sql` — one nullable column on `mandi_flowers`:
```sql
ALTER TABLE public.mandi_flowers ADD COLUMN IF NOT EXISTS artificial_map_pcs_per_unit NUMERIC;
```
Flowers → Mandi Prices' "1 kg = ___ pcs" box (on a Mapping flower) writes it. Until it is run, that box can't
save (everything else works, and an unset value means 1 — the same as before). No backfill needed.

## LMS relink moved server-side (migration 056) — ⬜ pending
The LMS lead→contract auto-relink (fixes "Sangeeta"-style cases: a booked deal stuck pointing at its
old LMS lead number so Ambria Ops' real on-site expenses never show up in Dept Ops' Actuals tab) used
to only run inside an open, focused Studio browser tab. Moved entirely server-side via pg_cron +
pg_net (already enabled on this project, migration 031) — a new `lms-relink` Edge Function, called on
a schedule, does the same matching/write logic that used to live in StudioApp.jsx (now deleted there).

Steps, in order:
1. In the SQL editor, generate a secret: `select encode(extensions.gen_random_bytes(32),'hex');` — copy it.
2. Create the Vault secrets (SQL editor, one-time, NOT part of the migration file):
   ```sql
   select vault.create_secret('https://taalribntdkowoqltvqw.supabase.co', 'ambria_project_url');
   select vault.create_secret('<your VITE_SUPABASE_ANON_KEY value>', 'ambria_anon_key');
   select vault.create_secret('<the secret from step 1>', 'lms_relink_cron_secret');
   ```
3. Set the matching Edge Function secret: `supabase secrets set LMS_RELINK_CRON_SECRET=<same secret from step 1>`
4. Deploy the new function: `supabase functions deploy lms-relink`
   - If this errors with something like "Module not found" about a `src/...` import, tell Claude —
     there's a documented fallback (moving the shared modules into `supabase/functions/_shared/`).
5. Run `supabase/migrations/056_lms_relink_cron.sql` in the SQL editor.
6. Run it once by hand instead of waiting for the schedule: `select public.trigger_lms_relink();`
   then check `select * from lms_relink_runs order by id desc limit 1;` after ~10 seconds — `status`
   should be `ok` (or `tripped`/`partial` if something needs a look, with the reason in that same row).
7. Later, confirm the schedule itself is firing: `select * from cron.job_run_details order by start_time desc limit 10;`

Until this is deployed, the old client-side relink is simply gone (deleted from StudioApp.jsx as part
of this same change) — so stale LMS lead numbers will NOT self-correct until steps 1-6 above are done.

## Labour group punch (migration 033) — ✅ run 2026-10-02 (verified: all 3 tables live)
Attendance → **Labour Punch**: a guard/supervisor punches a department's labours in and out (one
photo each). Creates `labours`, `labour_attendance`, `labour_punch_access` (open anon policy +
realtime, same as every other table) and an 18h auto-close cron for forgotten punch-outs (needs the
`pg_cron` extension that migration 031 already uses).
Run the whole file in the SQL Editor: `supabase/migrations/033_labour_attendance.sql`.
Until it runs, the Labour Punch screen shows a "relation … does not exist" error; the staff punch
in/out is unaffected.

## Next-day rule: halls of one property = same venue (migration 081) — ✅ run 2026-12-13
Owner ask 2026-12-13. A Night hold at Aura on day 1 no longer blocks a Morning booking at Poolside / Valencia on day 2 —
they are all Exotica halls (settings.venueParents). Studio's picker and pre-Sold check already follow the new rule; this
migration makes the sell-time hold (apply_block_ops) agree. Until it runs, Studio can show such a piece as free and the
sale is still refused at the hold step.
Run the whole file in the SQL Editor: `supabase/migrations/081_next_day_rule_same_property.sql`.
Check: `select public.venue_group_name('Aura'), public.venue_group_name('Poolside');` → `exotica | exotica`.

## Admin "Reset Password" force-logout (migration 082) — ✅ run + deployed 2026-12-14
Owner ask 2026-12-13. Resetting a user's password (Admin → Users → Reset Password) now also logs
them out everywhere — previously the old session kept working on the old password until it expired
on its own. Adds `admin_force_logout_user(target_auth_id uuid)`, a SECURITY DEFINER function the
`user-admin` edge function calls right after the password update (service-role only).
Run the whole file in the SQL Editor: `supabase/migrations/082_admin_force_logout_user.sql`.
Then deploy the updated edge function: `supabase functions deploy user-admin`.
Until both are done, a password reset changes the password but does NOT log the user out elsewhere.

## Guest challan History (migration 083) — ✅ run 2026-12-15 (verified: table live, cron job guest-challans-30d at 45 20 * * *)
Owner ask 2026-12-15. IMS → Planning → 🧾 Guest challan gets a **History** tab: every challan whose PDF is made is saved to a
new `guest_challans` table (everyone sees the same list, can make the PDF again or open it in the form). Rows older than 30 days
are deleted every night at 02:15 IST by a pg_cron job (`guest-challans-30d`); the app only lists the last 30 days anyway.
Run the whole file in the SQL Editor: `supabase/migrations/083_guest_challans.sql`.
Check: `select count(*) from public.guest_challans;` (no error = done) and
`select jobname, schedule from cron.job where jobname = 'guest-challans-30d';` (1 row).
Until it runs, the challan PDF still downloads; the History tab says "History is not switched on yet" and nothing is saved.
