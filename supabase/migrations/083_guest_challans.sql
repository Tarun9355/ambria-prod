-- 083: Guest rental challan history (owner ask 2026-12-15: "upar ek history ka button do jisme challan add hote rahenge jo bane hai
-- saare and 30 din ke baad auto delete honge").
-- IMS → Planning → 🧾 Guest challan. Every challan whose PDF is made is saved here; the form's History list reads it (everyone sees
-- the same list) and can make the PDF again. Rows older than 30 days are deleted every night by pg_cron (enabled on this project
-- since 031); the app also only ever lists the last 30 days, so nothing older shows even before the nightly run. Safe to re-run.

CREATE TABLE IF NOT EXISTS public.guest_challans (
  id            TEXT PRIMARY KEY,
  guest         TEXT NOT NULL,
  phone         TEXT,
  challan_date  DATE,
  venue         TEXT,
  driver        TEXT,
  driver_phone  TEXT,
  vehicle       TEXT,
  sender_phone  TEXT,
  lines         JSONB NOT NULL DEFAULT '[]',   -- [{name, qty, price, amount}] - the challan's rows, nested list
  total         NUMERIC NOT NULL DEFAULT 0,
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_guest_challans_created ON public.guest_challans (created_at DESC);

-- RLS: same convention as every other table since 048 - logged-in session only.
ALTER TABLE public.guest_challans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS ambria_authenticated_all ON public.guest_challans;
CREATE POLICY ambria_authenticated_all ON public.guest_challans FOR ALL TO authenticated USING (true) WITH CHECK (true);

-- Realtime: a challan made on one screen shows in everyone's open History list.
DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.guest_challans;
EXCEPTION WHEN duplicate_object THEN NULL; WHEN undefined_object THEN NULL;
END $$;

-- Nightly 30-day clean-up, 02:15 IST (20:45 UTC). Guarded unschedule-then-schedule so a re-run doesn't add a second job.
DO $$
BEGIN
  PERFORM cron.unschedule('guest-challans-30d');
EXCEPTION WHEN OTHERS THEN NULL;
END $$;
SELECT cron.schedule('guest-challans-30d', '45 20 * * *', $$DELETE FROM public.guest_challans WHERE created_at < now() - interval '30 days'$$);

-- Check: select count(*) from public.guest_challans;  (0 rows, no error = done)
--        select jobname, schedule from cron.job where jobname = 'guest-challans-30d';  (1 row = clean-up scheduled)
