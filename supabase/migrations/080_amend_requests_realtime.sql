-- 080: amend_requests joins the realtime publication (2026-12-12).
-- IMS → Planning's "Changed in the last 48 hours" and the Activity log read amend_requests and subscribe to its changes
-- (IMS.jsx "realtime:amend_requests"), but the table was never added to supabase_realtime - every other shared table
-- was (001 and later migrations). Browser test 2026-12-12: event_orders changes arrived live, amend_requests rows
-- written by Studio did not; they showed only after a reload. Safe to re-run.
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.amend_requests;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- Check: select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'amend_requests';  (1 = done)
