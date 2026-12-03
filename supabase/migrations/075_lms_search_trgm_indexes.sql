-- 075: trigram indexes for Studio Event Info's LMS lead search (owner report 2026-12-03: "bahut loading time leta hai").
-- searchLmsLeads (src/lib/ims/lms.js) matches each word with `guest_name ILIKE '%w%' OR data->>'contactNo' ILIKE '%w%'`.
-- A leading-% ILIKE cannot use a btree, so both tables were scanned in full on every keystroke search. With a trigram GIN
-- index on BOTH sides of the OR, Postgres uses a BitmapOr of the two (verified with EXPLAIN ANALYZE: 0.2 ms).
-- Already applied by hand in the Supabase SQL editor on 2026-12-03; kept here so a fresh environment gets them too.
create extension if not exists pg_trgm;

create index if not exists lms_contracts_guest_trgm   on public.lms_contracts   using gin (guest_name gin_trgm_ops);
create index if not exists lms_decor_leads_guest_trgm on public.lms_decor_leads using gin (guest_name gin_trgm_ops);
create index if not exists lms_contracts_phone_trgm   on public.lms_contracts   using gin ((data->>'contactNo') gin_trgm_ops);
create index if not exists lms_decor_leads_phone_trgm on public.lms_decor_leads using gin ((data->>'contactNo') gin_trgm_ops);

analyze public.lms_contracts;
analyze public.lms_decor_leads;
