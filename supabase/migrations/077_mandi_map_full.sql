-- ═══ MAPPING FLOWER: "100% INVENTORY" SWITCH (owner call, 2026-12-06) ═══
-- A Mandi Prices flower set to 🔗 Mapping has one specific inventory item as its artificial version. Since 2026-12-06 it
-- follows each element's real / artificial % like any flower (guldavari hanging at 30% real: 30% bought at the mandi, 70%
-- from "Artificial Guldavari Ladi with Tessle"). Some Mapping flowers are never bought (the Rajni chain flowers, owner ask
-- 2026-12-02: "hamesha inventory block mein"): this switch keeps those at 100% from their item, whatever the %.
-- Read as `artificialMapFull` (src/lib/ims/flowerHelpers.js rowToMandiFlower / mapIsFull); toggled in IMS → Admin →
-- Settings → Mandi Prices, on the Mapping flower's "Artificial version" line. Safe to re-run.
ALTER TABLE public.mandi_flowers ADD COLUMN IF NOT EXISTS artificial_map_full BOOLEAN NOT NULL DEFAULT false;

-- The Rajni chain flowers (Rajnigandha 3ft / 2ft Ladi -> Rajni chain 4ft, Rajnitussle -> Rajni chain tussle) start ON, as before.
UPDATE public.mandi_flowers SET artificial_map_full = true
 WHERE flower_type = 'mapping' AND name ILIKE '%rajni%' AND artificial_map_full = false;

-- MANUAL VERIFICATION (read-only):
--   select name, flower_type, artificial_map_full from public.mandi_flowers where flower_type = 'mapping' order by name;
--     -- Rajni... = true, guldavari hanging = false
