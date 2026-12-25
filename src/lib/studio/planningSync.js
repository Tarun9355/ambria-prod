import { supabase } from "../supabase";

// IMS settings + inventory that feed a booked deal's Dept Ops snapshot (crew, kit parts, fabric, mandi…).
// A snapshot older than the newest change to any of them is stale: the auto-sync on opening a deal,
// the background planning sweep and IMS's "Sync planning" button all test exactly this.
export const PLANNING_SETTING_KEYS = ["heavyElementRanges", "categoryDepartments", "labourTiers", "dihariSchemes", "defaultWindowsByPhase", "venueMinLabour", "defaultMinLabour", "eventTypeMultipliers", "eventTimingMultipliers", "fabricBangaliRanges", "trussLabourRanges", "fabricRftPerWorker", "flowerPatterns", "mandiCatalogue", "mandiPriceMultipliers", "fixedVenues", "fixedVenueSubcatDiscount", "trussRates", "maskingRates", "fabricMultiplier", "carpetMaterials", "platformRates", "venueParents", "situationalMultipliers", "situationalMultiplierCap", "agencyFeePct", "rcCategories", "datePricing", "seasonMap", "eventTimingMultipliers"];

// Newest change (ms) to any planning setting or inventory row; 0 when nothing could be read.
// Recipes, mandi flowers and fixed venues moved out of `settings` into tables of their own (migrations 038-040), so their
// settings keys above stopped changing - a recipe edited in IMS never made a booked deal's planning stale (owner report
// 2026-11-11). Each table's newest row change counts now, as inventory's does.
// truss_inventory: truss / Liza / curtain / masking stock and their Old / New rates (IMS Planning -> Fabric Stock). A rate change there
// never made a booked deal stale, so deals synced while the Old rates were 0 kept Rs 0 fabric after the rates came back (owner report
// 2026-11-26: Liza / curtain / masking Rs 0 on ~50 deals).
export const PLANNING_INPUT_TABLES = ["inventory", "flower_patterns", "mandi_flowers", "fixed_venues", "truss_inventory"];
export async function latestPlanningInputStamp() {
  const newest = (table) => supabase.from(table).select("updated_at").order("updated_at", { ascending: false }).limit(1);
  const [{ data: srows }, ...tableRows] = await Promise.all([
    supabase.from("settings").select("key,updated_at").in("key", PLANNING_SETTING_KEYS),
    // a table that cannot be read (or has no updated_at) just adds nothing - never fails the check
    ...PLANNING_INPUT_TABLES.map((t) => newest(t).then((r) => r, () => ({ data: null }))),
  ]);
  const stamps = [...(srows || []), ...tableRows.flatMap((r) => r?.data || [])].map(r => Date.parse(r.updated_at)).filter(Number.isFinite);
  return stamps.length ? Math.max(...stamps) : 0;
}

// An order still has something ahead of it: its last function date (or the order's own) is today or later.
export function planningUpcoming(eo, now = Date.now()) {
  const yesterday = new Date(now - 86400000).toLocaleDateString("en-CA");
  const last = [eo?.date, ...((Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : []).map(f => f?.date))]
    .filter(Boolean).map(d => String(d).slice(0, 10)).sort().pop();
  return !!last && last >= yesterday;
}

// Shape of what a sync writes into the order (event_orders.data). Bump it when Deal Check starts
// recording something Dept Ops reads (v2: each labour usage row carries the department it was charged
// to; v3: crew counts carry the situational multiplier — King's date / shift timing), and every order
// synced under an older shape counts as stale until it is synced again. v4: rental totals take only the
// biggest of the date discount and the Fixed-Venue / reuse discount, so every figure moves. v5: the
// situational multiplier no longer applies to crew counts at all (temporarily disabled), Supervisors
// is no longer costed/shown anywhere, and Furniture's/Fabric's Labours share now pools into
// Structure's/Tenting's instead of its own — every manpower figure moves again. v6: each shared-crew
// day's schedule entry also carries shareByDept (every department's own share that day, not just
// this one's), so Dept Ops can show the full cross-department bifurcation, not only "mine". v7: the
// fabric colour follows the function's Fabric Palette (a colour saved on a truss row that the palette no
// longer allows is ignored) and each truss row's colour is recorded (fabricPlan.rows), so Dept Ops shows
// the colour per zone - orders synced before still show the old colours until synced again. v8: a heavy
// item's department (for the Labours usage split) is classified by its own sub-category, not its broad
// top-level category — fixes Carpet (and anything else filed under a category name that doesn't itself
// contain the matching keyword) never crediting Tenting. v9: Truss's pillar count and Platform's
// piece count now feed the Labours usage floor too (tentingZoneUsage) — neither is ever a zone
// element, so they were invisible to the split before this, even though both were configured in
// Heavy Element Add-ons; Tenting's Labours share can finally be nonzero. v10: the Florals detail
// also lists the artificial bunches per zone (floralDetail[fn].artZones), for the Dept Ops PDF's zone pages.
// v11: each shared-crew day's schedule entry also carries shareAbsByDept (every department's own
// RAW, un-normalized need that day) — Dept Ops now ceils that directly instead of multiplying the
// shareByDept FRACTION by the day's crew count, which over-counted once that count became a sum of
// independently-ceiled department counts rather than a single raw total.
// v12: the Florals detail also carries each element row's REAL flower lines (floralDetail[fn].realZones) — Deal Check's
// own amounts (real share, real-only flowers, reuse credit) — so the Dept Ops PDF prints exactly what Deal Check shows.
// v13: Fabric Bangali's wrap feet (manpowerDetail fabricBangali zones / count) no longer include the truss batta - fabric only.
// v14: Carpet's billed sqft (floorSqftOf) now feeds the Labours usage floor too, same as v9's Truss/
// Platform fix — Carpet is also never a zone element, so a Heavy Element Add-ons entry for it was
// silently contributing nothing; every deal with carpet needs its crew count recomputed.
// v15: poolLabourDept (deptClassify.js) widened from just Furniture->Structure/Fabric->Tenting to
// every non-Floral department -> Structure (owner ask, 2026-11-07) — Tenting/Fabric/Lighting/
// Transport's Labours share now pools into Structure's instead of its own, and since a shared crew's
// fractional need is ceiled once PER POOL, merging more departments into one pool can also change the
// total headcount/cost, not just which department's row it shows under — every manpower figure moves
// again, same as v5.
// v16 (2026-11-11): Fabric Bangali counts a U / half-box truss's span when it carries Liza or velvet curtains, masked or not
// (manpowerCount fabricBangaliZone) - an Entertainment Stage U with fabric but no masking was missing from the crew and its
// zone table. A flower-recipe element's name follows the recipe's (a recipe renamed in IMS). Every booked deal re-syncs.
// RULE: any change to how a crew count, a zone breakdown or another planning figure is worked out bumps this version (and the
// date below) in the same commit - without it, deals already synced keep the old figures until someone happens to save them.
// v17 (2026-11-11): the per-function Fabric Bangali zone table (Deal Check's manpowerDetail trace) uses the same rule as the
// count - v16 synced the count with the new rule but the table from an old masking-only copy, so it still left the zone out.
// v18 (2026-11-11): Labours' department split takes a sub-category's department from its category when the sub-category has
// no keyword or map entry of its own (deptClassify makeSubcatDept) - a "Console Table" filed under Floral counted in Structure's
// crew; each usage row also records the item's own department (ownDept) for Dept Ops' department headings.
// v19 (2026-11-11): each arrangement's artificial bunches (floralDetail[fn].artZones) carry its real share (realPct), so the
// Floral book's card for an arrangement shown only by its bunches says its split, as every other flower card does.
// v20 (2026-11-13): Wall Masking goes in the colour the salesperson picked on the truss in Build (zc.mkColour) when there is one,
// instead of being split over the Fabric Palette's colours (fabricPlan masking colours, Planning, the Setup Book).
// v21 (2026-11-14): Liza and velvet curtains likewise go in the colour picked on the Fabric card (zc.lizaColour / zc.curtainColour).
// v22 (2026-11-14): Liza / curtains split over several colours by the ratio picked on the Fabric card ("Ivory:60, Gold:40").
// v23 (2026-11-15): a part of another department's kit no longer merges with the same item placed loose (Pillar Candle ×180 → 90 + 90).
// v24 (2026-11-17): a truss marked FOC (already at the venue) carries no truss / fabric / masking need, crew or truck.
// v25 (2026-11-17): the guest's 25% structure discount (truss / platform / carpet / print) is Repeat only - a Fixed
// Venue with a Fresh chip no longer takes it, so those deals' income per department goes up.
// v26 (2026-11-18): carpet is laid on a 10 ft roll - the shorter side counts up to the next 10 ft (24 x 6 -> 24 x 10), for
// the bill, the carpet stock plan and the carpet labour alike. And a Carpet New roll (1500 sqft) opened by one floor is used by
// the function's next floors before another is billed (taxonomy.carpetNewShares).
// v27 (2026-11-18): a beam set at the ground under a pillar (14 ft = 12 ft pillar + 2 ft beam) is its own Tenting line,
// "Truss beam 2ft (pillar base)", not a "Truss pillar 2ft".
// v28 (2026-11-18): that ground beam joins the same size's "Truss beam Nft" line instead (one line per beam size, 8 + 1 = 9).
// v29 (2026-11-22): the Florals detail also carries each element row's MAPPED artificial lines (floralDetail[fn].mappedZones)
// - a "mapping" flower's pieces, one line per mapped inventory item, summed across every recipe ingredient that maps to it -
// so the Dept Ops PDF's card for an element doesn't print the same physical piece twice under two different flower names.
// v30 (2026-11-27): each Platform / carpet floor (the line's parts) says when its zone's Platform chip is on ♻ Repeat, so IMS lists that floor
// as already at the venue instead of to load (site audit).
// v31 (2026-12-02): a zone's Truss & Masking chip on ♻ Repeat no longer drops its pillars / beams / batta from Tenting's list - they are
// listed at ₹0, each piece's trussUse marked repeat, so IMS shows them as standing (a setup there just before) or loads them (nothing
// standing - lib/repeatGuard). Owner report, "pratik test".
// v32 (2026-12-02): truss is always new - a same-named zone in the previous function no longer makes the next function's truss
// Repeat (Repeat-rate cost, pieces dropped from Tenting's list); only the zone's own Truss & Masking Repeat chip does.
// v33 (2026-12-02): a Flex floor (not a stock carpet) no longer gets a line in Tenting's inventory list - its cost stays.
// v34 (2026-12-12): a truss pillar / beam line names its material - "Iron Truss pillar 10ft", "Pole Truss beam 8ft", "Aluminium
// Truss pillar 12ft" (a deal with two materials gets two lines); and the Florals plan Deal Check pushes is fully artificial (no stock limit).
// v35 (2026-12-25): a zone's truss lines in Tenting's list (pieces + Batta) carry the zone's billed truss - a Repeat zone's at the Repeat rate
// instead of Rs0, venue standing discount and half-box average taken in - so the list matches Tenting's truss income (QA RC-311 follow-up).
export const PLANNING_SNAPSHOT_VERSION = 35;
const PLANNING_SNAPSHOT_SHIPPED_AT = Date.parse("2026-12-02T10:00:00Z");
export const planningSnapshotOutdated = (eo) => (Number(eo?.deptSnapVer) || 1) < PLANNING_SNAPSHOT_VERSION;

// A booked deal whose Deal Check never reached IMS at all (no deptSyncedAt): Planning shows 0 crew and no income for it.
// The run at Sold is the only one that writes the first snapshot, and when it did not finish (tab closed, a slow load) nothing
// tried again - the auto-sync on open, the sweep and IMS's automatic sync all skipped never-synced orders (owner report
// 2026-11-26: Jahdev, 27 Nov, Floral manpower 0 until someone pressed "Sync now"). Upcoming events only (an old order never
// synced is history, not work), from a Studio deal (a client), not cancelled.
export function planningNeverSynced(eo, now = Date.now()) {
  if (!eo || eo.deptSyncedAt) return false;
  if (!(eo.clientId || eo.clientName)) return false;
  if (String(eo.status || "").toLowerCase() === "cancelled") return false;
  return planningUpcoming(eo, now);
}

// A booked deal's OWN Build changed after its last sync, even though nothing SHARED (inventory,
// settings, recipes) did — the "latest" check below has no way to see this, since it only watches
// those shared inputs. autoSaveBuild (StudioApp.jsx) stamps `buildUpdatedAt` onto the order the
// moment an edit is detected, independent of whether the sync chain that follows (wake Deal Check,
// regenerate, persistDeptSnapshot) ever actually lands — so this still catches a tab closed mid-sync,
// not only a completed one. Same minute of slack as below: a normal edit's own chain finishes well
// inside it, so this never flags a sync that's merely still in flight (owner report 2026-12-01: a
// kit edited on a sold deal left its Setup Book printing removed items two days later with no
// warning anywhere in IMS, because nothing shared had changed for the old check to notice).
export function buildChangedSinceSync(eo) {
  if (!eo || !eo.buildUpdatedAt || !eo.deptSyncedAt) return false;
  return Number(eo.buildUpdatedAt) > Number(eo.deptSyncedAt) + 60000;
}

// Synced before, and a planning input changed after that sync (a minute of slack: the sync's own write
// lands moments after the run it belongs to). An outdated snapshot shape counts as a change made when
// it shipped. Past events count too (owner ask) — their dates having gone by is no reason to leave
// their planning on old rules. `since` lets a finished sweep that skipped the order (no saved build)
// stop flagging it until something changes again.
export function planningNeedsSync(eo, latest, since = 0, now = Date.now()) {
  if (!eo) return false;
  if (planningNeverSynced(eo, now)) return true;
  if (buildChangedSinceSync(eo)) return true;
  if (!eo.deptSyncedAt || !latest) return false;
  const changed = planningSnapshotOutdated(eo) ? Math.max(latest, PLANNING_SNAPSHOT_SHIPPED_AT) : latest;
  return changed > Math.max(Number(eo.deptSyncedAt), Number(since) || 0) + 60000;
}
