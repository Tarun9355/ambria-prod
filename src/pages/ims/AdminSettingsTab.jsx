import { userSubTabs } from "../../lib/ims/tabAccess";
import { useState, useEffect, useRef } from "react";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { supabase, updateRow as rawUpdateRow, deleteRow as rawDeleteRow } from "../../lib/supabase";
import { DEFAULT_AGENCY_FEE_PCT } from "../../lib/studio/agencyFee";
import { RC_SK_CATS } from "../../lib/studio/keys";
import { Tabs, AddInlineItem, FlowerPicker, Btn, useConfirm, DraftInput } from "../../components/ui";
import ClickablePhoto from "../../components/shared/ClickablePhoto.jsx";
import { canvaAuthUrl, canvaConnectionStatus, canvaClientId } from "../../lib/canva";
import { uploadToStorage, compressImageForUpload, STORAGE_FOLDERS } from "../../lib/storage";
import { saveVariantsFresh, variantDisplayPhoto } from "../../lib/ims/mandiVariants";
import MappingDetailModal from "../../components/shared/MappingDetailModal.jsx";
import { RateInput, RateHistory, AdminOnlyNote } from "./TrussRateControls.jsx";
import { resolveMandiFlower, computePatternSizeCost, effectiveMarkup, studioUnitLabel, genMandiFlowerId, mandiFlowerToRow, mandiFlowerPatchToRow, genFlowerPatternId, flowerPatternToRow, mirrorFlowerPick, mapPcsPerUnit } from "../../lib/ims/flowerHelpers";
import { labourTypePatchToRow } from "../../lib/ims/labourTypes";
import { priceForInvItem, phone10, flowerPaletteItemsOf } from "../../lib/ims/helpers";
import { MANPOWER_TYPES, SIT_MULT_DEFAULTS, SIT_MULT_TYPES, DUMPING_LEVELS, EVENT_TIMINGS, eventTimingMultFor, hasIMSPerm } from "../../lib/ims/constants";
import ImsTransportPanel from "./ImsTransportPanel.jsx";
import { INV_CATS } from "../../lib/inventory/constants";
import DihariTimingsPanel from "./DihariTimingsPanel.jsx";
import LabourRatesPanel from "./LabourRatesPanel.jsx"; // one rate table per crew type: in-house + its vendors (owner 2026-12-28)
import FloralReuseSeasonsPanel from "./FloralReuseSeasonsPanel.jsx";
import FixedVenuesEditor from "./FixedVenuesEditor.jsx";
import VenuesEditor from "./VenuesEditor.jsx";
import SupervisorVenuePicker, { useInhouseVenues } from "./SupervisorVenues.jsx";
import PlatformRiserConfig from "./PlatformRiserConfig.jsx";
import StructureFloorConfig from "./StructureFloorConfig.jsx";
import { getFloralMode } from "../../lib/rateCard";
import { RC_UNITS } from "../../lib/studio/constants";
import { DEFAULT_TRUSS_RATES, DEFAULT_MASKING_RATES, DEFAULT_PLATFORM_RATES, TRUSS_SHAPES, TRUSS_MATERIALS, DRAPE_DENSITIES } from "../../lib/studio/taxonomy";
import { GUEST_FABRIC_MULTIPLIER, guestFabricMultiplier } from "../../lib/studio/pricing";
import { paletteMatches } from "../../components/studio/filterUI.jsx";
import { platformMaterialOf, PLATFORM_MATERIAL_LABEL } from "../../lib/ims/platformEngine";
import { makeAmendRequest } from "../../lib/ims/amend.js";
import { affectedOrderIds } from "../../lib/ims/affectedOrders.js";
import { applyRecipeOverlay, settleRecipeOverlay, latestWriter } from "../../lib/ims/recipeOverlay.js";
import { DEPTS as OPS_DEPTS } from "../../lib/ims/deptClassify";
import { printingSalesList } from "../../lib/studio/printBuy";

// Same canonical unit list as the Mandi Prices panel's own flower-unit dropdown (below), plus two
// descriptive fallbacks ("pcs"/"made") that recipe ingredient rows have always defaulted their
// display label to — kept as options so existing rows' labels still render, not just new picks.
const FLOWER_UNIT_LABELS = ["pcs", "piece", "bundle", "gatthar", "kg", "dozen", "kodi", "pair", "made"];
// Options for a unit-label <select> — always includes FLOWER_UNIT_LABELS, plus the row's current
// value prepended if it's some other string (e.g. an IMS inventory item's own unit) so it never
// silently renders blank/wrong just because it isn't one of the canonical choices.
const unitLabelOptions = (current) => (current && !FLOWER_UNIT_LABELS.includes(current)) ? [current, ...FLOWER_UNIT_LABELS] : FLOWER_UNIT_LABELS;

// AdminSettingsTab — the keystone settings component (Admin → Settings, and via `mode`
// the Flowers mandi/recipes + Planning truss/fabric config sub-tabs).
//
// Built incrementally. LIVE this slice: Supervisors, Sub-Categories (read-only viewer),
// Synonyms. Placeholdered until their slices: Workforce (labour tiers), Venue Min Labour,
// Dihari Timings, and the mode-driven mandi / patterns / truss&batta / fabric stock panels.
function Placeholder({ name, note }) {
  return (
    <div className="text-center text-gray-400 py-16">
      <p className="text-lg mb-1">{name}</p>
      <p className="text-sm">Being rebuilt in a later slice of the Settings keystone{note ? ` (${note})` : ""}.</p>
    </div>
  );
}

// "Previous price" for a flower: the price it had before TODAY's first change. Typing a new price into
// the box changes it on every keystroke (8 → 80 → 150), and a history entry per keystroke filled the
// history with half-typed prices (₹1, ₹15) so "Prev price" showed one of those. One entry per day keeps
// the real previous price.
// What the photo viewer shows beside a mandi flower / variant: its prices and the rate Studio bills.
function mandiPhotoDetails(flower, v) {
  const price = Number((v || flower).currentPrice) || 0;
  const h = (v || flower).priceHistory;
  const prev = Array.isArray(h) && h.length ? h[h.length - 1].price : null;
  const markup = Number(flower.markup) || 0;
  return [
    ["Flower", flower.name],
    ...(v ? [["Colour / variant", v.name]] : []),
    ["Category", flower.flowerCat || "Other"],
    ["Unit", flower.unit || "—"],
    ["Mandi price today", `₹${price.toLocaleString("en-IN")}`],
    ...(prev != null ? [["Previous price", `₹${Number(prev).toLocaleString("en-IN")}`]] : []),
    ...(markup > 0 ? [["Markup", `${markup}% → Studio rate ₹${Math.round(price * (1 + markup / 100)).toLocaleString("en-IN")}`]] : []),
  ];
}

// The catalogue spelling of a typed colour: same letters in any case or spacing give back the catalogue's own name ("rose gold" -> "Rose Gold"); anything
// else gives "" (not a catalogue colour).
const catalogueColour = (typed, names) => {
  const key = String(typed || "").trim().replace(/\s+/g, " ").toLowerCase();
  return key ? (names.find((n) => String(n).trim().replace(/\s+/g, " ").toLowerCase() === key) || "") : "";
};

// A fabric colour's own name — free text, independent of the Colour Catalogue (owner ask 2026-12-04:
// users couldn't add a fabric colour that wasn't already a Colour Catalogue entry). The Catalogue's
// names are still offered as a `list` autocomplete for convenience, and typing one (any case/spacing)
// still snaps to the catalogue's own spelling so the two stay in sync when they happen to match — but
// a name that isn't in the catalogue is simply used as typed, not refused.
function CatalogueColourInput({ value, names, listId, className, onCommit }) {
  const [draft, setDraft] = useState(null);
  const settle = (raw) => {
    const typed = String(raw ?? "").trim();
    if (typed === String(value ?? "").trim()) { setDraft(null); return; }
    if (!typed) { setDraft(null); return; }
    onCommit(catalogueColour(typed, names) || typed);
    setDraft(null);
  };
  return (
    <input type="text" value={draft !== null ? draft : (value || "")} list={listId} placeholder="Type any fabric colour…" className={className}
      onChange={(e) => { const v = e.target.value; setDraft(v); if (names.includes(v)) settle(v); }}
      onBlur={(e) => settle(e.target.value)}
      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); settle(e.currentTarget.value); } else if (e.key === "Escape") setDraft(null); }} />
  );
}

function withPrevPrice(history, price) {
  const h = Array.isArray(history) ? history : [];
  const today = new Date().toISOString().split("T")[0];
  const last = h[h.length - 1];
  return last && last.date === today ? h : [...h, { price: price || 0, date: today }];
}

export default function AdminSettingsTab({ settings, setSettings: setSettingsProp, supervisors, setSupervisors, studio, mode, syncRecipeRatesToStudio, tier15LastSync, tier15Syncing, trussInv, setTrussInv: setTrussInvProp, inventory = [], rateCardCategories = [], onUpdateSubcatFactor, onUpdateSubcatCostPercent, onAddSubcat, onRenameSubcat, onUpdateSubcatCategory, onSyncSubcatsFromInventory, onDeleteSubcat, onUpdateSubcatFloralMode, onUpdateSubcatTagHidden, rcItems = [], rcCats = [], authUser, settingsLoaded = false, canEdit = true, saveTrussRate = null, eventOrders = [] }) {
  // Only meaningful for the handful of `forcedMode` mounts this task gates (Planning's Truss &
  // Batta Config / Platform Config / Fabric Stock / Truck, Flowers' Mandi Prices / Recipes) — every
  // other caller (Admin → Settings itself, Master Data, …) doesn't pass `canEdit` at all, so it
  // defaults to `true` and every write below behaves exactly as it always has. Shadowing the
  // mutators here (rather than adding `if (!canEdit)` at each of the ~30 call sites across this
  // file) is the one choke point for every write this component can make.
  const setTrussInv = canEdit ? setTrussInvProp : () => {};
  // Truss / fabric RATES: Admin only, one rate at a time through IMS's saveTrussRate (fresh row, logged with the name) - lib/ims/trussRates.
  const ratesAdmin = (authUser?.role || "").toLowerCase() === "admin" || authUser?.id === "u_admin";
  const canChangeRates = canEdit && ratesAdmin && typeof saveTrussRate === "function";
  const [rateLogTick, setRateLogTick] = useState(0);
  const saveRate = async (mat, key, v) => { const ok = await saveTrussRate(mat, key, v); if (ok) setRateLogTick((t) => t + 1); return ok; };
  const setSettings = canEdit ? setSettingsProp : () => {};
  const updateRow = canEdit ? rawUpdateRow : () => Promise.reject(new Error("View only — you don't have edit access here"));
  // ── A RECIPE EDIT SILENTLY CHANGED EVERY SOLD DEAL USING IT, WITH NO TRACE ──
  // A flower recipe is global master data — edit it here and every sold deal whose live floral plan
  // reads that recipe (lib/ims/liveFloralPlan.js) just shows different numbers next time anyone
  // opens Dept Ops, with nothing in that deal's own Activity log saying why (owner ask 2026-12-01:
  // "sab sold deal mai jo bhi changes hote hai sab dikhna chaiye" — every change to a sold deal
  // should be visible, not just the ones made inside that deal's own Build). affectedOrderIds (the
  // same lookup AutoPlanningSync already uses to decide which deals need a silent re-sync) finds
  // every synced deal whose saved data names this recipe's id; one "logged" amend_requests row per
  // affected deal reuses the exact mechanism/table a Build edit already writes through
  // (StudioApp.jsx's submitAmendRequest), so it shows up in that deal's Activity log the same way —
  // no new table, no new UI, best-effort (a failed write here never blocks the recipe save itself).
  // One "recipe changed" row per deal per editing session, not one per keystroke-commit (2026-12-27: every qty change wrote a
  // row to each of ~24 deals; the row names the recipe only, so ten in a minute said nothing more than one).
  const recipeLoggedAt = useRef({});
  const logRecipeChange = (pattern) => {
    try {
      if (!pattern?.id || !Array.isArray(eventOrders) || !eventOrders.length) return;
      const nowMs = Date.now();
      if (nowMs - (recipeLoggedAt.current[pattern.id] || 0) < 10 * 60 * 1000) return;
      recipeLoggedAt.current[pattern.id] = nowMs;
      const affected = affectedOrderIds({ changes: [{ table: "flower_patterns", ids: [pattern.id] }], eventOrders, flowerPatterns: settings.flowerPatterns || [] });
      if (!affected.length) return;
      const byId = new Map(eventOrders.map((eo) => [eo.id, eo]));
      affected.forEach((eoId) => {
        const eo = byId.get(eoId);
        if (!eo) return;
        const req = { ...makeAmendRequest({
          eventOrderId: eoId, clientId: eo.clientId || null, clientName: eo.clientName || "",
          fnIdx: 0, fnDate: eo.date || "", department: "Floral",
          items: [{ name: pattern.name || "Recipe", change: "recipe_changed" }],
          reason: "Auto-logged: flower recipe changed", requestedBy: authUser?.name || "—",
        }), status: "logged" };
        supabase.from("amend_requests").upsert({ id: req.id, status: req.status, data: req }).then(() => {}, () => {});
      });
    } catch { /* best-effort */ }
  };
  // ── SAME GAP, THE MANDI CATALOGUE (owner ask 2026-12-01: "sab Florals mai... choti se choti cheez") ──
  // A mandi flower's price/markup/name/category/etc. is ALSO global master data, read live by every
  // sold deal's floral plan the same way a recipe is — and, unlike recipes (one chokepoint,
  // mutatePattern), every field here was written by its own inline updateRow("mandi_flowers", ...)
  // call, so there was no single place to add this. One thin wrapper, used everywhere instead: logs
  // (affectedOrderIds already folds in every recipe that uses this flower, so a deal is found even
  // if it only reaches this flower through a recipe, never directly) then does the real write.
  const updateMandi = (id, patch) => {
    try {
      if (id && Array.isArray(eventOrders) && eventOrders.length) {
        const flower = (settings.mandiCatalogue || []).find((m) => String(m.id) === String(id));
        const affected = affectedOrderIds({ changes: [{ table: "mandi_flowers", ids: [id] }], eventOrders, flowerPatterns: settings.flowerPatterns || [] });
        if (affected.length) {
          const byId = new Map(eventOrders.map((eo) => [eo.id, eo]));
          affected.forEach((eoId) => {
            const eo = byId.get(eoId);
            if (!eo) return;
            const req = { ...makeAmendRequest({
              eventOrderId: eoId, clientId: eo.clientId || null, clientName: eo.clientName || "",
              fnIdx: 0, fnDate: eo.date || "", department: "Floral",
              items: [{ name: flower?.name || "Mandi flower", change: "mandi_changed" }],
              reason: "Auto-logged: mandi flower price/settings changed", requestedBy: authUser?.name || "—",
            }), status: "logged" };
            supabase.from("amend_requests").upsert({ id: req.id, status: req.status, data: req }).then(() => {}, () => {});
          });
        }
      }
    } catch { /* best-effort */ }
    return updateRow("mandi_flowers", id, patch);
  };
  const deleteRow = canEdit ? rawDeleteRow : () => Promise.reject(new Error("View only — you don't have edit access here"));
  // Recipes panel: local edits on top of the database copy until it catches up, one write at a time per recipe (lib/ims/recipeOverlay).
  const recipeOverlayRef = useRef({});
  const [recipeOverlayTick, setRecipeOverlayTick] = useState(0);
  const recipeSendRef = useRef(null);
  recipeSendRef.current = (id, { insert, row }) => (insert
    ? supabase.from("flower_patterns").insert(row).then(({ error }) => { if (error) throw error; })
    : updateRow("flower_patterns", id, row));
  const recipeWriter = useRef(null);
  if (!recipeWriter.current) {
    recipeWriter.current = latestWriter((id, payload) => recipeSendRef.current(id, payload), (id) => {
      const e = recipeOverlayRef.current[id];
      if (e) { recipeOverlayRef.current = { ...recipeOverlayRef.current, [id]: { ...e, idleAt: Date.now() } }; setRecipeOverlayTick((t) => t + 1); }
    });
  }
  useEffect(() => {
    const { overlay, nextMs } = settleRecipeOverlay(settings.flowerPatterns, recipeOverlayRef.current, Date.now(), flowerPatternToRow);
    if (Object.keys(overlay).length !== Object.keys(recipeOverlayRef.current).length) { recipeOverlayRef.current = overlay; setRecipeOverlayTick((t) => t + 1); }
    if (nextMs == null) return undefined;
    const t = setTimeout(() => setRecipeOverlayTick((x) => x + 1), nextMs + 50);
    return () => clearTimeout(t);
  }, [settings.flowerPatterns, recipeOverlayTick]);
  const flowerPatternsView = applyRecipeOverlay(settings.flowerPatterns, recipeOverlayRef.current);
  const freshRecipes = () => applyRecipeOverlay(settings.flowerPatterns, recipeOverlayRef.current);
  // Shows the whole recipe at once and queues its write (an older write for the same recipe still waiting is dropped).
  const pushRecipe = (next, insert) => {
    if (!canEdit || !next?.id) return;
    const prev = recipeOverlayRef.current[next.id];
    recipeOverlayRef.current = { ...recipeOverlayRef.current, [next.id]: { pat: next, idleAt: null, insert: !!(insert || prev?.insert) } };
    setRecipeOverlayTick((t) => t + 1);
    recipeWriter.current.push(next.id, { insert: !!insert, row: flowerPatternToRow(next) });
  };
  // One-time self-heal (owner report, 2026-11-11: "changing the qty in the mandi for a flower
  // changes its qty in the recipes"). A recipe's flower row freezes its own pieces/unit ratio
  // (fl.gsSnap, see renderSizeColumn below) the instant it's re-saved through the Recipes panel —
  // after that, correcting a flower's Pcs/Unit in the Mandi Catalogue (packaging/pricing reasons)
  // can never silently reinterpret what a recipe already says it needs. The actual cost math was
  // NEVER affected either way — computePatternSizeCost always read fl.qty (stored in the mandi
  // flower's own unit) directly, never gattharSize — but rows saved before gsSnap existed have none
  // yet, so their "pcs" readout still falls back to the catalogue's LIVE value, i.e. still visibly
  // drifts whenever that flower's Pcs/Unit changes elsewhere, for exactly this reason. Stamping
  // today's gattharSize onto every such row once (on first load, no user action needed) makes it
  // behave as if it had already been touched, closing the gap for every recipe that predates the
  // freeze instead of only the next one someone happens to re-open.
  const gsBackfillRan = useRef(false);
  useEffect(() => {
    if (!canEdit || gsBackfillRan.current || !settingsLoaded) return;
    const patterns = settings.flowerPatterns || [];
    const mandi = settings.mandiCatalogue || [];
    if (!patterns.length || !mandi.length) return;
    gsBackfillRan.current = true;
    patterns.forEach((p) => {
      let patChanged = false;
      const sizes = { ...(p.sizes || {}) };
      Object.keys(sizes).forEach((sz) => {
        const sd = sizes[sz];
        if (!sd?.flowers?.length) return;
        let sizeChanged = false;
        const flowers = sd.flowers.map((fl) => {
          if (!fl?.flowerId || fl.gsSnap != null) return fl;
          const flower = resolveMandiFlower(fl.flowerId, mandi)?.parent;
          if (!flower || flower.unit === "piece") return fl;
          const liveGS = Number(flower.gattharSize) || 0;
          if (liveGS <= 0) return fl;
          sizeChanged = true;
          return { ...fl, gsSnap: liveGS };
        });
        if (sizeChanged) { sizes[sz] = { ...sd, flowers }; patChanged = true; }
      });
      if (patChanged) updateRow("flower_patterns", p.id, flowerPatternToRow({ ...p, sizes })).catch(() => {});
    });
  }, [canEdit, settingsLoaded, settings.flowerPatterns, settings.mandiCatalogue, updateRow]);

  const canManageCategories = hasIMSPerm(authUser, "inv_categories");
  // Same live source as Build's Flower Palette picker (lib/ims/helpers.js) — a new "Artificial
  // Flower Bunch" colour added in IMS is immediately both pickable in Build AND taggable here on a
  // Mandi variant, instead of this chip list silently staying frozen on the old 4 names.
  const flowerPaletteNames = flowerPaletteItemsOf(inventory);
  // The "+ sub-category" quick-add lists below (Manpower's Tier-2 batches, Heavy Element Add-ons)
  // used to suggest from studio.subcats — the LEGACY Rate Card items list — so a sub-category with
  // real inventory but no matching old-style Rate Card row of the same name (Console Table,
  // Pedestals, anything added straight to Inventory) never appeared as a quick-add option at all.
  // rate_card_categories is the actual Sub-Categories master list every other screen already reads
  // from (same fix already applied to Truck Capacity Rules).
  // Kept to source "inventory" or "manual" only — the two values IMS.jsx ever actually writes to
  // this column (see addSubcat/syncSubcatsFromInventory there). "rate_card_only" is NEVER a real
  // stored value; it is only the fallback label the Sub-Categories tab's own badge shows for
  // anything that ISN'T inventory/manual, including rows with source left null/undefined by an old
  // migration. A prior version of this filter compared against that literal string and excluded
  // nothing, since no row's source field is ever actually set to it — the stale, often-typo'd names
  // (chowki, BTR, #TAGMDF, Sethi, ...) all have a non-inventory, non-manual source, so keeping the
  // two real values is what actually excludes them.
  const allSubcatLabels = [...new Set((rateCardCategories || []).filter((r) => r.source === "inventory" || r.source === "manual").map((r) => r.label).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const studioLoading = !!studio?.loading;
  const [subcatSearch, setSubcatSearch] = useState("");
  const [trussMatTab, setTrussMatTab] = useState("iron"); // Truss & Batta Config: active material (pole|iron|aluminium)
  const [platformMatTab, setPlatformMatTab] = useState("iron"); // Platform Config: active platform material (wood|iron) — independent of trussMatTab, a completely different axis (owner correction, 2026-11-05)
  const [subcatFactorEdits, setSubcatFactorEdits] = useState({});
  const [subcatCostPctEdits, setSubcatCostPctEdits] = useState({});
  const [subcatLabelEdits, setSubcatLabelEdits] = useState({});
  const [subcatActiveCat, setSubcatActiveCat] = useState("");
  const [subcatAddOpen, setSubcatAddOpen] = useState(false);
  const [subcatAddVal, setSubcatAddVal] = useState("");
  const [subcatSyncing, setSubcatSyncing] = useState(false);
  // Sub-category pairs that look like the same real-world category under different names on
  // either side of the Studio/IMS split — flagged for manual review, never auto-merged.
  const SUBCAT_NEAR_DUPES = {
    "glass panel 2d": ["3d glass panel"], "3d glass panel": ["glass panel 2d"],
    "3d candle walls": ["candle walls", "candle walls 2d"], "candle walls": ["3d candle walls"], "candle walls 2d": ["3d candle walls"],
    "takhat": ["table takhat"], "table takhat": ["takhat"],
  };
  // All venues (for the Venue Dumping tab) — from the Studio venue catalogue (synced as
  // venueParents) + any legacy venueMinLabour / venueDumping keys.
  const venueParentsObj = (() => { let p = settings?.venueParents; if (typeof p === "string") { try { p = JSON.parse(p); } catch { p = {}; } } return p || {}; })();
  const venueDumpingList = [...new Set([
    ...Object.keys(venueParentsObj),
    ...Object.keys(settings?.venueMinLabour || {}),
    ...Object.keys(settings?.venueDumping || {}),
  ])].sort((a, b) => a.localeCompare(b));
  const [synNewWords, setSynNewWords] = useState("");
  const [printMatNew, setPrintMatNew] = useState("");
  const addPrintMaterial = () => {
    const name = printMatNew.trim();
    if (!name) return;
    supabase.from("print_materials").insert({ id: "PM" + Date.now(), name, rate_per_sqft: 0 }).then(() => {}, () => {});
    setPrintMatNew("");
  };
  // Printing Sales (Master Data → Print Materials, under that list - owner 2026-12-31): name + ₹/sqft, like Print Materials, kept in the settings row `printingSales`
  // ([{ id, name, ratePerSqft }]) through IMS's settings writer - no table of its own. Nothing reads it yet.
  // Until it is first edited it starts as Print Materials' own rows and rates (owner 2026-12-31: "ye same table bna do"); the first
  // edit saves the whole list as its own, and from then on it no longer follows Print Materials (deleting every row leaves it empty).
  const [printSaleNew, setPrintSaleNew] = useState("");
  // the saved list, else Print Materials' rows and rates - the same rule Deal Check's P&L Buying line reads (lib/studio/printBuy)
  const printingSalesOf = (st) => printingSalesList(st?.printingSales, st?.printMaterials);
  const printingSales = printingSalesOf(settings);
  const savePrintingSales = (fn) => setSettings((s) => ({ ...s, printingSales: fn(printingSalesOf(s)) }));
  const addPrintingSale = () => {
    const name = printSaleNew.trim();
    if (!name) return;
    savePrintingSales((list) => [...list, { id: "PS" + Date.now(), name, ratePerSqft: 0 }]);
    setPrintSaleNew("");
  };
  const editPrintingSale = (id, patch) => savePrintingSales((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
  const [carpetMatNew, setCarpetMatNew] = useState("");
  const addCarpetMaterial = () => {
    const name = carpetMatNew.trim();
    if (!name) return;
    supabase.from("carpet_materials").insert({ id: "CM" + Date.now(), name, rate_per_sqft: 0 }).then(() => {}, () => {});
    setCarpetMatNew("");
  };
  // ── Platform heights (same panel as carpet — both price off the zone's floor area) ──
  // Settings may not hold the key yet, in which case the seeded rows are what's on screen and
  // the first edit writes the whole list. Resolving it once here keeps every handler below
  // working off the same array instead of each re-deriving the fallback.
  const platformRateRows = (Array.isArray(settings.platformRates) && settings.platformRates.length)
    ? settings.platformRates
    : DEFAULT_PLATFORM_RATES.map((d) => ({ ...d }));
  const [platRateNew, setPlatRateNew] = useState("");
  // In-app confirmation instead of window.confirm — see useConfirm in components/ui.
  const [confirm, confirmDialog] = useConfirm();
  const addPlatformRate = () => {
    const name = platRateNew.trim();
    if (!name) return;
    // A generated key, never a guessable one: "4in" is special-cased in the platform geometry
    // (fatta sits flush, no stands), so a new height must not accidentally claim that meaning.
    supabase.from("platform_rates").insert({ key: "PL" + Date.now().toString(36), name, rate_per_sqft: 0 }).then(() => {}, () => {});
    setPlatRateNew("");
  };
  // One-time migration: a zone's carpet (`cpT`) used to be picked from Print Materials by
  // "carpet" in the name — a real print-job material list, wrong master for a floor covering.
  // Copies those rows over (same id, so existing zones' cpT keeps resolving) into their own list.
  const importCarpetFromPrintMaterials = () => {
    const fromPrint = (settings.printMaterials || []).filter((m) => String(m.name || "").toLowerCase().includes("carpet"));
    if (!fromPrint.length) return;
    supabase.from("carpet_materials").upsert(
      fromPrint.map((m) => ({ id: m.id, name: m.name, rate_per_sqft: m.ratePerSqft || 0 })),
      { onConflict: "id", ignoreDuplicates: true },
    ).then(() => {}, () => {});
  };
  // TRUSS rates are a fixed grid — one row per (shape × material × density), all three lists live in
  // code because the truss geometry / wall-area formulas index into them. Rows can't be added or
  // removed here, only re-rated or reset. Seed from the code defaults until an admin actually
  // customizes one, so the panel never shows blank rows.
  const TRUSS_RATE_COLS = { ratePerSqft: "rate_per_sqft", ceilingRatePerSqft: "ceiling_rate_per_sqft", oversizeThresholdSqft: "oversize_threshold_sqft", oversizeRatePerSqft: "oversize_rate_per_sqft" };
  const updateTrussRate = (shape, material, density, field, value) => {
    supabase.from("truss_rates").upsert({ shape, material, density, [TRUSS_RATE_COLS[field]]: value }, { onConflict: "shape,material,density" }).then(() => {}, () => {});
  };
  // "Delete" on a truss row can only mean reset: drop the row and both the table and trussRateFor()
  // fall straight back to DEFAULT_TRUSS_RATES, so it would reappear at its seed rate anyway. Doing
  // it explicitly at least makes the outcome visible instead of looking like a no-op.
  const resetTrussRate = (shape, material, density) => {
    const def = DEFAULT_TRUSS_RATES.find((r) => r.shape === shape && r.material === material && r.density === density);
    if (!def) return;
    supabase.from("truss_rates").upsert({
      shape, material, density,
      rate_per_sqft: def.ratePerSqft, ceiling_rate_per_sqft: def.ceilingRatePerSqft ?? 0,
      oversize_threshold_sqft: null, oversize_rate_per_sqft: null,
    }, { onConflict: "shape,material,density" }).then(() => {}, () => {});
  };
  const trussRateIsCustom = (row, shape, material, density) => {
    const def = DEFAULT_TRUSS_RATES.find((r) => r.shape === shape && r.material === material && r.density === density);
    if (!def || !row) return false;
    return (Number(row.ratePerSqft) || 0) !== def.ratePerSqft || (Number(row.ceilingRatePerSqft) || 0) !== def.ceilingRatePerSqft
      || (Number(row.oversizeThresholdSqft) || 0) > 0;
  };
  // MASKING is a genuine list — types can be added and removed. The pickers in Studio (Build,
  // tagging, Library) all read it through maskingOptions(), so removing a type here takes it out of
  // circulation everywhere. Zones already priced against a removed type keep resolving through
  // maskingRateFor()'s default fallback rather than silently dropping to ₹0 — see taxonomy.js.
  const updateMaskingRate = (key, ratePerSqft) => {
    supabase.from("masking_rates").upsert({ key, rate_per_sqft: ratePerSqft }, { onConflict: "key" }).then(() => {}, () => {});
  };
  const updateMaskingName = (key, name) => {
    supabase.from("masking_rates").upsert({ key, name }, { onConflict: "key" }).then(() => {}, () => {});
  };
  const deleteMaskingRate = (key) => {
    const current = (settings.maskingRates && settings.maskingRates.length) ? settings.maskingRates : DEFAULT_MASKING_RATES;
    const row = current.find((r) => r.key === key);
    const isSeed = DEFAULT_MASKING_RATES.some((d) => d.key === key);
    if (!window.confirm(
      `Remove "${row?.name || key}" from the masking types?\n\n` +
      `It disappears from the Studio pickers, so no new zone can choose it. Zones already priced ` +
      `against it keep costing ${isSeed ? "the built-in default rate" : "₹0"} — this does not re-price live deals.`
    )) return;
    supabase.from("masking_rates").delete().eq("key", key).then(() => {}, () => {});
  };
  const [newMaskingName, setNewMaskingName] = useState("");
  const addMaskingRate = () => {
    const name = newMaskingName.trim();
    if (!name) return;
    const current = (settings.maskingRates && settings.maskingRates.length) ? settings.maskingRates : DEFAULT_MASKING_RATES;
    // Key is what zones persist, so it has to be stable and collision-free — slug the name, then
    // suffix if that slug is already taken (including by a seed type the admin deleted earlier).
    const base = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "masking";
    const taken = new Set([...current.map((r) => r.key), ...DEFAULT_MASKING_RATES.map((r) => r.key)]);
    let key = base, n = 2;
    while (taken.has(key)) key = `${base}-${n++}`;
    supabase.from("masking_rates").insert({ key, name, rate_per_sqft: 0 }).then(() => {}, () => {});
    setNewMaskingName("");
  };
  // Labour type config — `labour_types` TABLE (migration 041), one row per manpower type. Shared by
  // this panel (tier/minimum/dismantlingPct/subCatBatches) and DihariTimingsPanel.jsx
  // (rate/windows/defaultWindows) — a plain UPSERT works for both since a type not yet in the table
  // (one only ever configured on the other panel) just gets a fresh row.
  const upsertLabourType = (type, patch) => {
    supabase.from("labour_types").upsert({ type_name: type, ...labourTypePatchToRow(patch) }, { onConflict: "type_name" }).then(() => {}, () => {});
  };
  const [newVenueInput, setNewVenueInput] = useState("");
  const addVenueMin = () => {
    const name = newVenueInput.trim();
    if (!name) return;
    supabase.from("venue_labour_config").upsert({ venue_name: name, min_labour: 4 }, { onConflict: "venue_name" }).then(() => {}, () => {});
    setNewVenueInput("");
  };
  // Mandi panel state
  const [sArtSettingsOpen, setSArtSettingsOpen] = useState(false);
  const [sMandiSearch, setSMandiSearch] = useState("");
  const [sMandiCat, setSMandiCat] = useState("All");
  const [sMandiCatManage, setSMandiCatManage] = useState(false);
  const [sMandiCatNew, setSMandiCatNew] = useState("");
  const [sMandiExpanded, setSMandiExpanded] = useState(() => new Set());
  const [sMandiUploading, setSMandiUploading] = useState({});
  // Fabric Stock & Pricing's per-colour reference photo, keyed "<which>:<rowIdx>" (e.g.
  // "lizaStock:2") — same shape as sMandiUploading above, just a separate map since the two panels
  // never share a row.
  const [fabricPhotoUploading, setFabricPhotoUploading] = useState({});
  // Which stock row's Camera/Gallery picker is currently open (a "<which>:<rowIdx>" key, or null) —
  // mobile has no single file input that reliably offers both, so the "+" button opens this tiny
  // 2-option menu instead of a bare <input type=file>.
  const [fabricPhotoMenuOpen, setFabricPhotoMenuOpen] = useState(null);
  // The enlarge-on-hover preview for a fabric-stock photo ({ key, src, left, top } in viewport
  // coordinates, or null). `position: fixed` (not absolute) so it isn't clipped by the table's own
  // `overflow-x-auto` row-scroller or the card's `overflow-hidden` - both clip vertically too (an
  // ancestor with overflow-x set to anything but visible forces overflow-y to auto as well), which
  // cut the preview off against the first/last row or a one-colour search result.
  const [fabricPhotoPreview, setFabricPhotoPreview] = useState(null);
  const [fabricSearch, setFabricSearch] = useState({}); // per fabric table: { lizaStock: "ivo", ... }
  const [sMandiMapPicker, setSMandiMapPicker] = useState(null); // { flowerId } — inventory picker for a "Mapping" flower
  const [sMandiMapSub, setSMandiMapSub] = useState(""); // the Map picker's sub-category chip ("" = all)
  const [sMandiMapDetail, setSMandiMapDetail] = useState(null); // { flowerId } — the real flower ↔ its mapped artificial item, in full
  const [sMandiMapSearch, setSMandiMapSearch] = useState("");

  // Recipes panel (patterns) — add/rename/delete state for the underlying Rate Card Florals item
  // a recipe card is attached to. Recipe (flower-line) CRUD itself lives inline in each card
  // (renderSizeColumn) and needs no extra state.
  const [recipeAddSub, setRecipeAddSub] = useState(null); // sub-category currently showing the add-item form, or null
  const [recipeAddForm, setRecipeAddForm] = useState({ name: "", unit: "pc" });
  const [recipeRenameId, setRecipeRenameId] = useState(null); // studioItem name currently being renamed
  const [recipeRenameVal, setRecipeRenameVal] = useState("");
  const [recipeSubSearch, setRecipeSubSearch] = useState(""); // find-a-sub-category search, Recipes panel
  const [recipeSubOpen, setRecipeSubOpen] = useState({}); // { [sub]: true } — collapsed by default, click to expand
  const [recipeItemOpen, setRecipeItemOpen] = useState({}); // { [studioItem.id]: true } — collapsed by default, click to expand
  const [recipeImgUploading, setRecipeImgUploading] = useState({}); // { [studioItem.id+":"+sz]: true } — per-size reference photo upload

  const forcedMode = !!mode;

  // The catalogues and rate tables that everything else prices against. Grouped behind one tab
  // because the flat strip had grown to thirteen and wrapped onto two rows — the rate panels were
  // the hardest to find precisely because they sat between unrelated operational settings.
  // Named for both carpet and platform: the platform rate hiding under a tab called "Carpet
  // Materials" is exactly why nobody could find where it was set.
  const MASTER_DATA = [
    { id: "subcats", label: "📂 Sub-Categories" },
    { id: "venues", label: "🌆 Venues" },
    { id: "printmaterials", label: "🖨️ Print Materials" },
    { id: "carpetmaterials", label: "🟫 Carpet & Platform" },
    { id: "structurerates", label: "🏗️ Truss & Masking" },
    // The full Studio Transport & Power editor, which already owns truck capacity alongside venue
    // tiers, genset rates and buffer tiers — a separate Truck Capacity tab would have been a
    // second editor for one slice of the same blob.
    { id: "transport", label: "🚛 Transport & Power" },
    { id: "departments", label: "🏦 Departments" },
  ];

  const panels = forcedMode ? [] : [
    { id: "labourtiers", label: "👷 Workforce" },
    { id: "venuemin", label: "🏛️ Fixed Venues" },
    { id: "venuedumping", label: "🚛 Venue Dumping" },
    { id: "dihari", label: "💰 Dihari Timings" },
    { id: "labourrates", label: "🧾 Labour Rates" },
    { id: "supervisors", label: "👷 Supervisors" },
    { id: "synonyms", label: "🔤 AI Synonyms" },
    { id: "masterdata", label: "🗂️ Master Data" },
    { id: "canva", label: "🎨 Canva" },
  ];

  // Only reached via Admin → Settings (forcedMode is a different caller — FlowersTab/PlanningTab
  // mounting one specific panel directly, which was never gated by tab access and stays that way).
  // "Settings" and "Master Data" are role-restrictable exactly like every other tab's sub-tabs —
  // same subTabs map on the SAME roleTabs[role] shape (UsersTab.jsx), just two more keys on it
  // ("settings" for these 8 panels, "masterdata" for the 7 below) rather than a new data shape.
  // Same fallback rule as every other tab: no restriction recorded (or an empty result) means
  // everything shows, so a role saved before this existed is unaffected.
  const isAdmin = authUser?.role === "Admin" || authUser?.id === "u_admin";
  // the user's own Tab Access override (Admin → Users → Edit) on top of the role - userSubTabs (lib/ims/tabAccess); it read the role only
  const settingsSubs = userSubTabs(authUser, settings, "ims", "settings");
  const allowedPanels = isAdmin || !settingsSubs ? panels : panels.filter((p) => settingsSubs.includes(p.id));
  const panelsShown = allowedPanels.length > 0 ? allowedPanels : panels;
  const masterSubs = userSubTabs(authUser, settings, "ims", "masterdata");
  const allowedMasterData = isAdmin || !masterSubs ? MASTER_DATA : MASTER_DATA.filter((m) => masterSubs.includes(m.id));
  const masterDataShown = allowedMasterData.length > 0 ? allowedMasterData : MASTER_DATA;

  // "Supervisors" was always the default landing panel regardless of array order — keep that for
  // any role that still has it (unrestricted roles, i.e. almost everyone), only redirecting away
  // for a role deliberately restricted to not include it.
  const [panel, setPanel] = useState(forcedMode ? mode : (panelsShown.some((p) => p.id === "supervisors") ? "supervisors" : (panelsShown[0]?.id || "supervisors")));
  const [masterPanel, setMasterPanel] = useState(masterDataShown[0]?.id || MASTER_DATA[0].id);

  // `forcedMode` still addresses a panel by its own id (FlowersTab mounts this component with
  // mode="recipes"), so grouping must not change how those are reached — hence the group resolves
  // to its selected child rather than becoming a panel id of its own.
  const activePanel = forcedMode ? mode : (panel === "masterdata" ? masterPanel : panel);
  // the venues a supervisor can be fixed at - loaded only while the Supervisors panel is open
  const inhouseVenues = useInhouseVenues(activePanel === "supervisors");
  // supervisors.fixed_venues exists once migration 070 has run - every row read back carries it then
  const supervisorVenuesReady = (supervisors || []).some((s) => Array.isArray(s.fixedVenues));

  // Canva connect status — one shared account authorizes the integration for the whole team, so
  // this just reports whether that's been done, and re-checks whenever this panel opens (e.g.
  // right after the OAuth redirect banner in App.jsx completes the connect elsewhere in the tab).
  const [canvaConnected, setCanvaConnected] = useState(null); // null = loading
  const [canvaConnecting, setCanvaConnecting] = useState(false);
  const refreshCanvaStatus = () => { canvaConnectionStatus().then(setCanvaConnected).catch(() => setCanvaConnected(false)); };
  useEffect(() => { if (activePanel === "canva") refreshCanvaStatus(); }, [activePanel]);

  function addSupervisor() {
    // one past the highest S-number in use - a count reused a live id after a delete, and the upsert overwrote that supervisor
    const top = (supervisors || []).reduce((m, s) => { const n = /^S(\d+)$/.exec(String(s?.id || "")); return n ? Math.max(m, Number(n[1])) : m; }, 0);
    const id = "S" + String(top + 1).padStart(3, "0");
    setSupervisors([...supervisors, { id, name: "New Supervisor", phone: "", active: true }]);
  }
  function updateSupervisor(id, field, val) { setSupervisors((prev) => prev.map((s) => s.id === id ? { ...s, [field]: val } : s)); }
  function commitSubcatFactor(id) {
    const raw = subcatFactorEdits[id];
    if (raw === undefined) return;
    const val = Math.max(0, parseFloat(raw) || 1.0);
    onUpdateSubcatFactor?.(id, val);
    setSubcatFactorEdits((prev) => { const n = { ...prev }; delete n[id]; return n; });
  }
  function commitSubcatCostPct(id) {
    const raw = subcatCostPctEdits[id];
    if (raw === undefined) return;
    const val = Math.max(0, parseFloat(raw) || 0);
    onUpdateSubcatCostPercent?.(id, val);
    setSubcatCostPctEdits((prev) => { const n = { ...prev }; delete n[id]; return n; });
  }
  function commitSubcatLabel(id, currentLabel) {
    if (!canManageCategories) return;
    const raw = subcatLabelEdits[id];
    setSubcatLabelEdits((prev) => { const n = { ...prev }; delete n[id]; return n; });
    if (raw === undefined) return;
    const trimmed = raw.trim();
    if (!trimmed || trimmed === currentLabel) return;
    onRenameSubcat?.(id, trimmed);
  }
  function addNewSubcat(label, categoryLabel) {
    if (!canManageCategories) return;
    const trimmed = (label || "").trim();
    if (!trimmed) return;
    if (rateCardCategories.some((r) => r.id === trimmed.toLowerCase())) { alert(`"${trimmed}" already exists.`); return; }
    onAddSubcat?.(trimmed, categoryLabel);
  }
  function deleteSubcatRow(r) {
    if (!canManageCategories) return;
    const n = inventory.filter((it) => String(it.subCat ?? it.subcategory ?? "").trim().toLowerCase() === r.id).length;
    if (n > 0) { alert(`Cannot delete "${r.label}" — ${n} inventory item(s) still use this sub-category.\n\nMove them to another sub-category first: Inventory tab → 🔀 Move Sub-Category.`); return; }
    if (!window.confirm(`Delete sub-category "${r.label}"? This cannot be undone.`)) return;
    onDeleteSubcat?.(r.id);
  }
  // Deletes a CATEGORY (not a sub-category) from the live `ambria-rccats-v1` list the Category
  // dropdown reads (see VenuesEditor-adjacent investigation — this list is legacy/stale, has no
  // other editor anywhere, and nothing currently lets you prune it). Writes straight to the
  // settings row; IMS.jsx's own realtime subscription on that table re-applies it and refreshes
  // studioRcCats/rcCats everywhere, same as every other settings-row editor in this app (no local
  // state to sync by hand). Safe even if this guess turns out wrong: the sidebar's own catOrder
  // also pulls labels live from inventory (invSubToCat/studioCatLabels) independently of this
  // list, so a category any inventory item still actually uses reappears on its own — nothing
  // here can silently strand an item under a vanished category.
  async function deleteCategory(label) {
    if (!canManageCategories) return;
    if (!settingsLoaded) {
      // rcCats is sourced from the settings table (RC_SK_CATS) — if settings never genuinely
      // loaded this session, rcCats is sitting at its RC_CATS_DEFAULT fallback, and writing `next`
      // (filtered from that fallback) would overwrite the real category list. Refuse instead.
      alert("Settings haven't loaded yet — reload the page before deleting a category. Nothing was saved.");
      return;
    }
    const cat = rcCats.find((c) => c.l === label);
    if (!cat) return; // a synthesized label (e.g. "Uncategorized") has no real row to delete
    if (!window.confirm(`Delete category "${label}"? This cannot be undone.`)) return;
    const next = rcCats.filter((c) => c.id !== cat.id);
    const { error } = await supabase.from("settings").upsert({ key: RC_SK_CATS, value: JSON.stringify(next) }, { onConflict: "key" });
    if (error) alert("Delete failed: " + error.message);
  }
  async function syncMissingSubcats(missing) {
    if (!missing?.length || subcatSyncing) return;
    setSubcatSyncing(true);
    try { await onSyncSubcatsFromInventory?.(missing); } finally { setSubcatSyncing(false); }
  }
  function removeSupervisor(id) {
    const sup = supervisors.find((s) => s.id === id);
    if (!window.confirm(`Delete supervisor "${sup?.name || "this supervisor"}"?\n\nThis cannot be undone.`)) return;
    setSupervisors((prev) => prev.filter((s) => s.id !== id), [id]);
  }

  // Live artificial bunch rates, resolved the same way Studio resolves them (settings value, else
  // the same fallback the pricing code uses). ₹/bunch is what the Mandi table needs to turn a
  // flower's "art bunches/unit" into an actual rupee rate — see lib/ims/flowerHelpers.js.
  const artFlowerPerKg = Number(settings.artificialFlowerRatePerKg ?? 50);
  const artFlowerBPK = Number(settings.artificialFlowerBunchesPerKg ?? 16) || 16;
  const artGreenPerKg = Number(settings.artificialGreenRatePerKg ?? 40);
  const artGreenBPK = Number(settings.artificialGreenBunchesPerKg ?? 23) || 23;
  const artFlowerPerBunch = artFlowerPerKg / artFlowerBPK;
  const artGreenPerBunch = artGreenPerKg / artGreenBPK;
  const artStudioMarkup = Number(settings.defaultStudioMarkup ?? 3) || 3;
  // Same lowercased-label → scaling_factor map priceForInvItem reads everywhere else in Studio
  // (StudioApp.jsx's rcFactorByKey) — built here too so a Mapping flower's inventory item prices
  // through the identical factor, live, instead of a stale pre-factor snapshot.
  const adminFactorByKey = {};
  (rateCardCategories || []).forEach((r) => { if (r && r.id) adminFactorByKey[r.id] = Number(r.scaling_factor); });
  // Sourcing cost of replacing 1 unit of this real flower with artificial (before Studio markup).
  // null = not priceable yet (b/u blank, or a Mapping flower with no inventory item picked).
  const artUnitCost = (p) => {
    const t = p.flowerType || (p.isGreen ? "green" : "flower");
    if (t === "real_only") return { cost: null, kind: t };
    if (t === "mapping") {
      // Live-resolved from the mapped inventory item (price × its sub-category's scaling factor —
      // see priceForInvItem), not the artificialMapPrice/Cost snapshot: that snapshot is just the
      // item's raw pre-factor price captured once when it was mapped, and goes stale the moment
      // either number changes afterward. Falls back to the snapshot only if the item's gone.
      const mappedItem = p.artificialMapItemId ? (inventory || []).find((i) => i.id === p.artificialMapItemId) : null;
      const perPiece = mappedItem ? priceForInvItem(mappedItem, adminFactorByKey, inventory) : (Number(p.artificialMapCost) || Number(p.artificialMapPrice) || 0);
      const c = perPiece * mapPcsPerUnit(p); // per unit of the real flower = per piece × pieces per unit (migration 071, unset = 1)
      return { cost: c > 0 ? c : null, kind: t };
    }
    const bpu = Number(p.artificialBunchesPerUnit) || 0;
    if (bpu <= 0) return { cost: null, kind: t };
    return { cost: bpu * (t === "green" ? artGreenPerBunch : artFlowerPerBunch), kind: t };
  };

  return (
    <div className="space-y-4">
      {/* Edit Access/per-user override, Admin → Users & Roles — only ever false on a forcedMode
          mount (Planning's Truss & Batta / Platform / Fabric Stock / Truck, Flowers' Mandi /
          Recipes); Admin → Settings itself always passes the canEdit=true default. */}
      {forcedMode && !canEdit && (
        <div className="rounded-lg bg-gray-100 text-gray-500 text-xs font-semibold px-3 py-2 inline-flex items-center gap-1.5">👁 View only — your access here doesn't include editing</div>
      )}
      {!forcedMode && <Tabs tabs={panelsShown} active={panel} onChange={setPanel} />}
      {!forcedMode && panel === "masterdata" && (
        <div className="pl-1">
          <Tabs tabs={masterDataShown} active={masterPanel} onChange={setMasterPanel} />
        </div>
      )}

      {activePanel === "labourtiers" && (
        <div className="space-y-4">
          <div className="bg-white border rounded-2xl p-5">
            <p className="font-bold text-gray-900 mb-1">👷 Labour Tier Configuration</p>
            <p className="text-xs text-gray-500 mb-4">Assign each manpower type to a planning tier. Tier 2 types have configurable minimum and scaling rules.</p>
            <div className="space-y-2">
              {MANPOWER_TYPES.filter((t) => t !== "Drivers").map((type) => {
                const cfg = (settings.labourTiers || {})[type] || { tier: 1 };
                return (
                  <div key={type} className="bg-gray-50 border rounded-xl p-3">
                    <div className="flex items-center gap-3 flex-wrap">
                      <span className="font-medium text-gray-800 text-sm w-32">{type}</span>
                      <select value={cfg.tier} onChange={(e) => { const val = e.target.value; const tier = (val === "fixed" || val === "pillar-range" || val === "sqft-range") ? val : parseInt(val); upsertLabourType(type, { tier }); }} className="border rounded-lg px-2 py-1.5 text-xs bg-white w-44">
                        <option value={1}>⚡ Tier 1 — Element-driven</option>
                        <option value={2}>📊 Tier 2 — Min + Scaling</option>
                        <option value={3}>🏢 Tier 3 — Venue + Event</option>
                        <option value={4}>🤖 Tier 4 — AI + Past Ref</option>
                        <option value="pillar-range">🔩 Pillar-Range (Truss)</option>
                        <option value="sqft-range">📐 SqFt-Range (Fabric)</option>
                        <option value="fixed">📌 Fixed</option>
                      </select>
                      {cfg.tier === 2 && (
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-500">Min:</span>
                          {/* `|| 1` on both the display and the setter used to coerce a typed 0 straight
                              back to 1 — 0 is a valid minimum (some sub-categories need no floor crew
                              at all), so both need an explicit numeric check instead of falsy-coalescing. */}
                          <input type="number" min="0" max="20" value={typeof cfg.minimum === "number" ? cfg.minimum : 1}
                            onChange={(e) => { const n = parseInt(e.target.value, 10); upsertLabourType(type, { minimum: Number.isFinite(n) ? Math.max(0, n) : 1 }); }}
                            className="w-14 border rounded px-2 py-1 text-xs" />
                        </div>
                      )}
                      <div className="flex items-center gap-1 ml-auto">
                        <span className="text-xs text-gray-500">Dismantle:</span>
                        <input type="number" min="0" max="100" value={cfg.dismantlingPct ?? ""} onChange={(e) => { const v = e.target.value; const n = v === "" ? null : (parseInt(v) || 0); upsertLabourType(type, { dismantlingPct: n }); }} placeholder="—" className="w-14 border rounded px-2 py-1 text-xs text-center" />
                        <span className="text-xs text-gray-400">%</span>
                      </div>
                    </div>
                    {cfg.tier === 2 && type !== "Labours" && (
                      <div className="mt-2">
                        <p className="text-xs text-gray-500 mb-1.5">Sub-Categories & Batch Size <span className="text-gray-400">(click to add, set how many elements 1 worker handles)</span>:</p>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {Object.entries(cfg.subCatBatches || {}).map(([sc, batch]) => (
                            <div key={sc} className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1">
                              <span className="text-xs text-indigo-700 font-medium">{sc}</span>
                              <span className="text-xs text-gray-400">→ 1:</span>
                              <input type="number" min="1" max="50" value={batch} onChange={(e) => { const nb = { ...(cfg.subCatBatches || {}), [sc]: parseInt(e.target.value) || 1 }; upsertLabourType(type, { subCatBatches: nb }); }} className="w-10 border rounded px-1 py-0.5 text-xs text-center" />
                              <button onClick={() => { const nb = { ...(cfg.subCatBatches || {}) }; delete nb[sc]; upsertLabourType(type, { subCatBatches: nb }); }} className="text-red-400 hover:text-red-600 text-xs ml-0.5">×</button>
                            </div>
                          ))}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {allSubcatLabels.filter((sc) => !(cfg.subCatBatches || {})[sc]).map((sc) => (
                            <button key={sc} onClick={() => { const nb = { ...(cfg.subCatBatches || {}), [sc]: 3 }; upsertLabourType(type, { subCatBatches: nb }); }} className="text-xs px-2 py-0.5 rounded-full border bg-white border-gray-200 text-gray-500 hover:border-indigo-200 hover:text-indigo-600 transition-all">+ {sc}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    {type === "Labours" && (
                      <div className="mt-2 pt-2 border-t border-gray-200">
                        <p className="text-xs text-gray-500 mb-1.5">🏗️ Heavy Element Add-ons <span className="text-gray-400">(1 labour per N units of each sub-category — drives the headcount AND routes each sub-category's labour to its department. Summed across elements, rounded up once.)</span>:</p>
                        <div className="flex flex-wrap gap-1.5 mb-2">
                          {(settings.heavyElementRanges || []).map((her, hi) => {
                            const per = her.perCount ?? 10;
                            const upd = (patch) => {
                              const row = { sub_cat: her.subCat, free_up_to: null, legacy_ranges: null };
                              if ("perCount" in patch) row.per_count = patch.perCount;
                              supabase.from("heavy_element_ranges").upsert(row, { onConflict: "sub_cat" }).then(() => {}, () => {});
                            };
                            return (
                              <div key={hi} className="inline-flex items-center gap-1 bg-indigo-50 border border-indigo-200 rounded-lg px-2 py-1">
                                <span className="text-xs text-indigo-700 font-medium">{her.subCat || "(pick)"}</span>
                                <span className="text-xs text-gray-400">→ 1:</span>
                                <input type="number" min="1" value={per} onChange={(e) => upd({ perCount: parseInt(e.target.value) || 0 })} className="w-10 border rounded px-1 py-0.5 text-xs text-center" />
                                <button onClick={() => { supabase.from("heavy_element_ranges").delete().eq("sub_cat", her.subCat).then(() => {}, () => {}); }} className="text-red-400 hover:text-red-600 text-xs ml-0.5">×</button>
                              </div>
                            );
                          })}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {allSubcatLabels.filter((sc) => !(settings.heavyElementRanges || []).some((h) => h.subCat === sc)).map((sc) => (
                            <button key={sc} onClick={() => { supabase.from("heavy_element_ranges").insert({ sub_cat: sc, per_count: 10 }).then(() => {}, () => {}); }} className="text-xs px-2 py-0.5 rounded-full border bg-white border-gray-200 text-gray-500 hover:border-indigo-200 hover:text-indigo-600 transition-all">+ {sc}</button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Truss Labour — Pillar Range Table (nested under its own row) */}
                    {type === "Truss Labour" && (
                      <div className="mt-2 pt-2 border-t border-gray-200">
                        <div className="flex items-center justify-between mb-1.5">
                          <p className="text-xs text-gray-500">🔩 Pillar Range Table <span className="text-gray-400">(truss labours by total pillar count — set in the Manpower tab)</span></p>
                          <button onClick={() => { const ranges = settings.trussLabourRanges || []; const lastUpTo = ranges.length > 0 ? ranges[ranges.length - 1].upTo : 0; supabase.from("truss_labour_ranges").insert({ up_to: lastUpTo + 20, labour: (ranges[ranges.length - 1]?.labour || 6) + 2, label: "+20 pillars" }).then(() => {}, () => {}); }} className="text-xs bg-teal-600 hover:bg-teal-700 text-white px-2.5 py-1 rounded-lg font-medium">+ Add Range</button>
                        </div>
                        <div className="bg-white rounded-lg border border-teal-200 overflow-hidden">
                          <table className="w-full text-sm">
                            <thead className="bg-teal-100 text-xs text-teal-700"><tr><th className="px-3 py-2 text-left font-medium">Pillar Range</th><th className="px-3 py-2 text-center font-medium">Up To</th><th className="px-3 py-2 text-center font-medium">Truss Labour</th><th className="px-3 py-2 text-center font-medium w-12"></th></tr></thead>
                            <tbody>
                              {(settings.trussLabourRanges || []).map((r, i) => {
                                const prevMax = i > 0 ? (settings.trussLabourRanges[i - 1].upTo + 1) : 1;
                                return (
                                  <tr key={i} className="border-t border-teal-100">
                                    <td className="px-3 py-2 text-gray-600 text-xs">{prevMax} – {r.upTo > 9000 ? "∞" : r.upTo} pillars</td>
                                    <td className="px-3 py-2 text-center"><input type="number" min={i > 0 ? settings.trussLabourRanges[i - 1].upTo + 1 : 1} value={r.upTo > 9000 ? "" : r.upTo} placeholder="∞" onChange={(e) => { const v = parseInt(e.target.value) || 9999; supabase.from("truss_labour_ranges").update({ up_to: v }).eq("up_to", r.upTo).then(() => {}, () => {}); }} className="w-20 border border-teal-200 rounded px-2 py-1 text-xs text-center" /></td>
                                    <td className="px-3 py-2 text-center"><input type="number" min="1" value={r.labour} onChange={(e) => { const v = parseInt(e.target.value) || 1; supabase.from("truss_labour_ranges").update({ labour: v }).eq("up_to", r.upTo).then(() => {}, () => {}); }} className="w-16 border border-teal-200 rounded px-2 py-1 text-xs text-center font-bold" /></td>
                                    <td className="px-3 py-2 text-center">{(settings.trussLabourRanges || []).length > 1 && (<button onClick={() => { supabase.from("truss_labour_ranges").delete().eq("up_to", r.upTo).then(() => {}, () => {}); }} className="text-red-400 hover:text-red-600 text-xs">✕</button>)}</td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Fabric Bangali — SqFt Range Table + RFT (nested under its own row) */}
                    {type === "Fabric Bangali" && (
                      <div className="mt-2 pt-2 border-t border-gray-200 space-y-3">
                        <div>
                          <div className="flex items-center justify-between mb-1.5">
                            <p className="text-xs text-gray-500">📐 Box Truss SqFt Range Table <span className="text-gray-400">(sqft = L × W; height doesn't change fabric labour)</span></p>
                            <button onClick={() => { const ranges = settings.fabricBangaliRanges || []; const lastUpTo = ranges.length > 0 ? ranges[ranges.length - 1].upTo : 0; supabase.from("fabric_bangali_ranges").insert({ up_to: lastUpTo + 1000, labour: (ranges[ranges.length - 1]?.labour || 3) + 4, label: "" }).then(() => {}, () => {}); }} className="text-xs bg-orange-600 hover:bg-orange-700 text-white px-2.5 py-1 rounded-lg font-medium">+ Add Range</button>
                          </div>
                          <div className="bg-white rounded-lg border border-orange-200 overflow-hidden">
                            <table className="w-full text-sm">
                              <thead className="bg-orange-100 text-xs text-orange-700"><tr><th className="px-3 py-2 text-left font-medium">SqFt Range</th><th className="px-3 py-2 text-center font-medium">Up To</th><th className="px-3 py-2 text-center font-medium">Fabric Bangali</th><th className="px-3 py-2 text-left font-medium">Example</th><th className="px-3 py-2 text-center font-medium w-12"></th></tr></thead>
                              <tbody>
                                {(settings.fabricBangaliRanges || []).map((r, i) => {
                                  const prevMax = i > 0 ? (settings.fabricBangaliRanges[i - 1].upTo + 1) : 1;
                                  const side = Math.round(Math.sqrt(r.upTo > 9000 ? 5000 : r.upTo));
                                  return (
                                    <tr key={i} className="border-t border-orange-100">
                                      <td className="px-3 py-2 text-gray-600 text-xs">{prevMax} – {r.upTo > 9000 ? "∞" : r.upTo} sqft</td>
                                      <td className="px-3 py-2 text-center"><input type="number" min={i > 0 ? settings.fabricBangaliRanges[i - 1].upTo + 1 : 1} value={r.upTo > 9000 ? "" : r.upTo} placeholder="∞" onChange={(e) => { const v = parseInt(e.target.value) || 9999; supabase.from("fabric_bangali_ranges").update({ up_to: v }).eq("up_to", r.upTo).then(() => {}, () => {}); }} className="w-20 border border-orange-200 rounded px-2 py-1 text-xs text-center" /></td>
                                      <td className="px-3 py-2 text-center"><input type="number" min="1" value={r.labour} onChange={(e) => { const v = parseInt(e.target.value) || 1; supabase.from("fabric_bangali_ranges").update({ labour: v }).eq("up_to", r.upTo).then(() => {}, () => {}); }} className="w-16 border border-orange-200 rounded px-2 py-1 text-xs text-center font-bold" /></td>
                                      <td className="px-3 py-2 text-xs text-gray-400 italic">~{side}×{side}ft</td>
                                      <td className="px-3 py-2 text-center">{(settings.fabricBangaliRanges || []).length > 1 && (<button onClick={() => { supabase.from("fabric_bangali_ranges").delete().eq("up_to", r.upTo).then(() => {}, () => {}); }} className="text-red-400 hover:text-red-600 text-xs">✕</button>)}</td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 flex-wrap text-xs">
                          <span className="text-gray-600">📏 Side walls: 1 Fabric Bangali per</span>
                          <input type="number" min="10" max="500" value={settings.fabricRftPerWorker || 100} onChange={(e) => setSettings((s) => ({ ...s, fabricRftPerWorker: parseInt(e.target.value) || 100 }))} className="w-16 border border-orange-300 rounded px-2 py-1 text-xs font-bold text-orange-700 text-center" />
                          <span className="text-gray-600">RFT</span>
                          <span className="text-gray-300 mx-1">|</span>
                          <span className="text-gray-600">Half Box back depth</span>
                          <input type="number" min="1" max="20" value={settings.fabricBackDepthFt || 4} onChange={(e) => setSettings((s) => ({ ...s, fabricBackDepthFt: parseInt(e.target.value) || 4 }))} className="w-14 border border-orange-300 rounded px-2 py-1 text-xs font-bold text-orange-700 text-center" />
                          <span className="text-gray-600">ft</span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Carpet Fresh Markup */}
            <div className="mt-4 bg-rose-50 border border-rose-100 rounded-xl p-4 space-y-3">
              <p className="text-sm font-bold text-rose-800">🟥 Carpet Fresh Markup</p>
              <p className="text-xs text-rose-600">When a deal needs more carpet than is owned, the shortfall is bought fresh. Only a % of the fresh purchase price is charged to the event.</p>
              <div className="flex items-center gap-3 flex-wrap">
                <span className="text-sm text-gray-700">Charge</span>
                <input type="number" min="0" max="200" value={settings.carpetFreshMarkup ?? 40} onChange={(e) => setSettings((s) => ({ ...s, carpetFreshMarkup: parseFloat(e.target.value) || 0 }))} className="w-20 border border-rose-300 rounded-lg px-3 py-2 text-sm font-bold text-rose-700 text-center" />
                <span className="text-sm text-gray-700">% of fresh carpet purchase price</span>
              </div>
            </div>

            {/* Situational Multipliers */}
            <div className="mt-4 bg-amber-50 border border-amber-100 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-bold text-amber-800">⚡ Situational Multipliers</p>
                  <p className="text-xs text-amber-600 mt-0.5">Universal pressure factors applied on top of tier base counts.</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-xs text-gray-500">Combined Cap:</span>
                  <input type="number" step="0.1" min="1.5" max="2.5" value={settings.situationalMultiplierCap || 1.8} onChange={(e) => setSettings((s) => ({ ...s, situationalMultiplierCap: parseFloat(e.target.value) || 1.8 }))} className="w-16 border border-amber-300 rounded px-2 py-1 text-xs text-center font-bold" />
                  <span className="text-xs text-gray-400">×</span>
                </div>
              </div>
              {[
                { key: "heavySaya", label: "🔴 Heavy Saya", desc: "Date is marked Heavy Saya — competition for workers" },
                { key: "premium", label: "★ Premium Segment", desc: "Outdoor Premium events need higher quality/speed" },
                { key: "dayPrior", label: "📅 Day-Prior Setup", desc: "Extra time available — can REDUCE workers needed" },
                { key: "rush", label: "⚡ Rush / Last-Minute", desc: "Booking within 10 days — scramble premium" },
              ].map((factor) => {
                const vals = (settings.situationalMultipliers || {})[factor.key] || SIT_MULT_DEFAULTS[factor.key] || {};
                const defaults = SIT_MULT_DEFAULTS[factor.key] || {};
                return (
                  <div key={factor.key} className="bg-white border border-amber-200 rounded-lg p-3">
                    <div className="flex items-center justify-between mb-2">
                      <div><span className="text-xs font-bold text-gray-800">{factor.label}</span><span className="text-xs text-gray-400 ml-2">{factor.desc}</span></div>
                      <button onClick={() => setSettings((s) => ({ ...s, situationalMultipliers: { ...s.situationalMultipliers, [factor.key]: { ...defaults } } }))} className="text-xs text-amber-600 hover:text-amber-800">↩ Reset defaults</button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {MANPOWER_TYPES.filter((t) => t !== "Drivers").map((type) => {
                        const val = vals[type] || defaults[type] || 1.0;
                        const isDefault = val === (defaults[type] || 1.0);
                        const isReduction = val < 1;
                        return (
                          <div key={type} className={"flex items-center gap-1 border rounded-lg px-2 py-1 " + (isReduction ? "bg-green-50 border-green-200" : val > 1 ? "bg-amber-50 border-amber-200" : "bg-gray-50 border-gray-200")}>
                            <span className="text-xs text-gray-700 w-20 truncate" title={type}>{type}</span>
                            <input type="number" step="0.05" min="0.5" max="2.0" value={val} onChange={(e) => { const v = parseFloat(e.target.value) || 1.0; setSettings((s) => ({ ...s, situationalMultipliers: { ...s.situationalMultipliers, [factor.key]: { ...(s.situationalMultipliers || {})[factor.key], [type]: v } } })); }} className={"w-14 border rounded px-1.5 py-0.5 text-xs text-center font-bold " + (isReduction ? "border-green-300 text-green-700" : val > 1 ? "border-amber-300 text-amber-700" : "border-gray-200 text-gray-500")} />
                            {!isDefault && <span className="text-xs text-amber-500">•</span>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
              {/* Event Timing — now PER-TYPE (like Heavy Saya). Earlier events = tighter setup window;
                  each manpower type can carry its own ratio (e.g. Painters tighter than Flowerists at brunch). */}
              <div className="bg-white border border-amber-200 rounded-lg p-3">
                <div className="mb-2"><span className="text-xs font-bold text-gray-800">⏰ Event Timing</span><span className="text-xs text-gray-400 ml-2">Earlier events have a tighter setup window. Each timing carries a per-type ratio, just like Heavy Saya. Dinner & late-night stay at ×1.0.</span></div>
                <div className="space-y-2">
                  {EVENT_TIMINGS.filter((t) => t.id !== "dinner" && t.id !== "latenight").map((t) => (
                    <div key={t.id} className="border border-amber-100 rounded-lg p-2.5 bg-amber-50/40">
                      <div className="flex items-center justify-between mb-1.5">
                        <div><span className="text-xs font-bold text-gray-800">{t.label}</span><span className="text-xs text-gray-400 ml-2">setup window {t.setupWindow}</span></div>
                        <button onClick={() => setSettings((s) => ({ ...s, eventTimingMultipliers: { ...s.eventTimingMultipliers, [t.id]: Object.fromEntries(SIT_MULT_TYPES.map((ty) => [ty, t.mult])) } }))} className="text-xs text-amber-600 hover:text-amber-800">↩ Reset all to ×{t.mult}</button>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {SIT_MULT_TYPES.map((type) => {
                          const val = eventTimingMultFor(settings.eventTimingMultipliers, t.id, type, t.mult);
                          const isReduction = val < 1;
                          return (
                            <div key={type} className={"flex items-center gap-1 border rounded-lg px-2 py-1 " + (isReduction ? "bg-green-50 border-green-200" : val > 1 ? "bg-amber-50 border-amber-200" : "bg-gray-50 border-gray-200")}>
                              <span className="text-xs text-gray-700 w-20 truncate" title={type}>{type}</span>
                              <input type="number" step="0.05" min="0.5" max="2.0" value={val} onChange={(e) => {
                                const v = parseFloat(e.target.value) || 1.0;
                                setSettings((s) => {
                                  // Seed the full per-type map from current effective values so editing one type
                                  // never drops the others (legacy single-scalar expands cleanly too).
                                  const cur = Object.fromEntries(SIT_MULT_TYPES.map((ty) => [ty, eventTimingMultFor(s.eventTimingMultipliers, t.id, ty, t.mult)]));
                                  cur[type] = v;
                                  return { ...s, eventTimingMultipliers: { ...s.eventTimingMultipliers, [t.id]: cur } };
                                });
                              }} className={"w-14 border rounded px-1.5 py-0.5 text-xs text-center font-bold " + (isReduction ? "border-green-300 text-green-700" : val > 1 ? "border-amber-300 text-amber-700" : "border-gray-200 text-gray-500")} />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {activePanel === "venues" && (
        <div className="space-y-4">
          {/* Agency fee — a single global %, not per-venue, so it sits above the venue list rather
              than inside VenuesEditor itself. Billed to the guest on top of every deal's decor +
              transport + power total (Studio's eventGrandTotal / Deal Check's "Deal amount" / the
              cost sheet exports) — pure Ambria income, doesn't touch venue commission or internal cost. */}
          <div className="bg-white border rounded-2xl p-5">
            <p className="font-bold text-gray-900 mb-1">💵 Design and Management Fee</p>
            <p className="text-xs text-gray-500 mb-3">Flat % of every deal's client-facing total, billed to the guest on top of decor + transport + power. Applied everywhere the guest sees a total — Build, Summary, the cost sheet exports, and Deal Check's own Commission tab.</p>
            <div className="flex items-center gap-2">
              <input type="number" min="0" max="100" value={settings.agencyFeePct ?? DEFAULT_AGENCY_FEE_PCT} onChange={(e) => setSettings((s) => ({ ...s, agencyFeePct: parseFloat(e.target.value) || 0 }))} className="w-24 border border-teal-200 rounded-lg px-3 py-2 text-sm font-bold text-teal-700 text-center" />
              <span className="text-sm text-gray-600">%</span>
            </div>
          </div>
          <VenuesEditor />
        </div>
      )}
      {activePanel === "venuemin" && (
        <div className="space-y-4">
          <FixedVenuesEditor settings={settings} setSettings={setSettings} inventory={inventory} trussInv={trussInv} />
        </div>
      )}
      {activePanel === "venuedumping" && (
        <div className="bg-white border rounded-2xl p-5">
          <p className="font-bold text-gray-900 mb-1">🚛 Venue Dumping</p>
          <p className="text-xs text-gray-500 mb-4">Dumping-point distance per venue → labour multiplier. All venues are listed automatically; unset venues default to Nearby (×1.0).</p>
          <div className="space-y-2">
            {venueDumpingList.map((venue) => {
              const level = (settings.venueDumping || {})[venue] || "nearby";
              return (
                <div key={venue} className="flex items-center gap-3 bg-gray-50 border rounded-lg px-3 py-2.5 flex-wrap">
                  <span className="flex-1 text-sm font-medium text-gray-800 min-w-[140px]">{venue}</span>
                  <span className="text-xs text-gray-500">🚛 Dump:</span>
                  <select value={level} onChange={(e) => { supabase.from("venue_labour_config").upsert({ venue_name: venue, dumping_level: e.target.value }, { onConflict: "venue_name" }).then(() => {}, () => {}); }} className="border rounded px-2 py-1.5 text-xs bg-white">
                    {DUMPING_LEVELS.map((d) => <option key={d.id} value={d.id}>{d.label} (×{d.mult})</option>)}
                  </select>
                </div>
              );
            })}
            {venueDumpingList.length === 0 && <div className="text-xs text-gray-400 italic">No venues synced yet — open Studio once to populate the venue list.</div>}
          </div>
        </div>
      )}
      {activePanel === "dihari" && <DihariTimingsPanel settings={settings} />}
      {activePanel === "labourrates" && <LabourRatesPanel settings={settings} setSettings={canEdit ? setSettings : null} />}
      {activePanel === "mandi" && (
        <div className="space-y-5">
          {/* Artificial Flower Colours */}
          <div>
            <div className="bg-white border rounded-xl p-4">
              <label className="text-sm font-medium text-gray-700 block mb-2">🎨 Artificial Flower Colours</label>
              <div className="flex flex-wrap gap-1.5 mb-2">
                {(settings.artificialColours || []).map((c) => (
                  <span key={c} className="inline-flex items-center gap-1 bg-pink-50 border border-pink-200 text-pink-700 text-xs px-2 py-1 rounded-full">
                    {c}
                    <button onClick={() => setSettings((s) => ({ ...s, artificialColours: s.artificialColours.filter((x) => x !== c) }))} className="text-pink-400 hover:text-red-500 leading-none">×</button>
                  </span>
                ))}
              </div>
              <AddInlineItem placeholder="Add colour..." onAdd={(v) => setSettings((s) => ({ ...s, artificialColours: [...(s.artificialColours || []), v] }))} />
            </div>
          </div>

          {/* Mandi Price Multipliers */}
          <div className="bg-white border rounded-xl p-4">
            <label className="text-sm font-medium text-gray-700 block mb-1">🌺 Mandi Price Multipliers (by Date Category)</label>
            <p className="text-xs text-gray-500 mb-3">Flower prices fluctuate with wedding season demand. Heavy Saya prices surge, Non-Saya prices drop. Applied to shopping list estimates.</p>
            <div className="flex items-center gap-4">
              {[
                { key: "heavy_saya", label: "🔴 Heavy Saya" },
                { key: "competition", label: "🟡 Competition", locked: true },
                { key: "non_saya", label: "🟢 Non-Saya" },
              ].map((cat) => (
                <div key={cat.key} className="flex items-center gap-2">
                  <span className="text-xs font-medium text-gray-700">{cat.label}</span>
                  {cat.locked
                    ? <span className="w-16 text-center text-xs font-bold text-gray-400 border rounded-lg px-2 py-1.5 bg-gray-50">1.0×</span>
                    : <input type="number" step="0.05" min="0.5" max="2.0"
                        value={(settings.mandiPriceMultipliers || {})[cat.key] || 1}
                        onChange={(e) => setSettings((s) => ({ ...s, mandiPriceMultipliers: { ...s.mandiPriceMultipliers, [cat.key]: parseFloat(e.target.value) || 1 } }))}
                        className="w-16 border rounded-lg px-2 py-1.5 text-xs font-bold text-center" />
                  }
                  <span className="text-xs text-gray-400">×</span>
                </div>
              ))}
            </div>
          </div>

          <FloralReuseSeasonsPanel settings={settings} setSettings={setSettings} />

          {/* Artificial Bunch Cost Settings (collapsible) */}
          <div className="bg-pink-50 border border-pink-200 rounded-xl overflow-hidden">
            <button onClick={() => setSArtSettingsOpen((s) => !s)} className="w-full px-4 py-3 flex items-center justify-between hover:bg-pink-100/50">
              <div className="text-left">
                <h4 className="font-semibold text-pink-800">🌺 Artificial Bunch Cost Settings</h4>
                <p className="text-xs text-pink-600 mt-0.5">Used in Studio Deal Check to convert real-flower recipes into artificial bunch costs. Customize all 4 rates here.</p>
                {/* Live rates in the collapsed header too — the "Art ₹/Unit" column below is built
                    from these, so they need to be readable without expanding the card. */}
                <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-[11px]">
                  <span className="text-pink-800" title={`₹${artFlowerPerKg}/kg ÷ ${artFlowerBPK} bunches per kg`}>🌹 <b>₹{artFlowerPerBunch.toFixed(2)}</b>/flower bunch <span className="text-pink-400">(₹{artFlowerPerKg}/kg ÷ {artFlowerBPK})</span></span>
                  <span className="text-green-800" title={`₹${artGreenPerKg}/kg ÷ ${artGreenBPK} bunches per kg`}>🌿 <b>₹{artGreenPerBunch.toFixed(2)}</b>/green bunch <span className="text-green-500">(₹{artGreenPerKg}/kg ÷ {artGreenBPK})</span></span>
                  <span className="text-gray-500" title="Studio markup applied on top of the sourcing cost to get the client-facing rate (Settings → Studio markup)">× <b>{artStudioMarkup}</b> studio markup → client rate</span>
                </div>
              </div>
              <span className="text-pink-700 text-sm">{sArtSettingsOpen ? "▲ Hide" : "▼ Show"}</span>
            </button>
            {sArtSettingsOpen && (
              <div className="px-4 py-3 border-t border-pink-200 bg-white space-y-3">
                <div className="grid grid-cols-2 gap-4">
                  <div className="border rounded-lg p-3 bg-pink-50/30">
                    <div className="text-xs font-semibold text-pink-800 mb-2">🌹 Artificial Flowers</div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs text-gray-600">Rate per kg</label>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-500">₹</span>
                          <input type="number" min="0" step="1" value={settings.artificialFlowerRatePerKg ?? 50}
                            onChange={(e) => setSettings((s) => ({ ...s, artificialFlowerRatePerKg: parseFloat(e.target.value) || 0 }))}
                            className="w-20 border rounded px-2 py-1 text-xs text-right font-semibold" />
                          <span className="text-xs text-gray-500">/kg</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs text-gray-600">Bunches per kg</label>
                        <div className="flex items-center gap-1">
                          <input type="number" min="1" step="1" value={settings.artificialFlowerBunchesPerKg ?? 16}
                            onChange={(e) => setSettings((s) => ({ ...s, artificialFlowerBunchesPerKg: parseFloat(e.target.value) || 1 }))}
                            className="w-20 border rounded px-2 py-1 text-xs text-right font-semibold" />
                          <span className="text-xs text-gray-500">bunches/kg</span>
                        </div>
                      </div>
                      <div className="text-[10px] text-pink-700 italic pt-1">
                        → ₹{((settings.artificialFlowerRatePerKg || 50) / (settings.artificialFlowerBunchesPerKg || 16)).toFixed(2)} per flower bunch
                      </div>
                    </div>
                  </div>
                  <div className="border rounded-lg p-3 bg-green-50/40">
                    <div className="text-xs font-semibold text-green-800 mb-2">🌿 Artificial Greens</div>
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs text-gray-600">Rate per kg</label>
                        <div className="flex items-center gap-1">
                          <span className="text-xs text-gray-500">₹</span>
                          <input type="number" min="0" step="1" value={settings.artificialGreenRatePerKg ?? 40}
                            onChange={(e) => setSettings((s) => ({ ...s, artificialGreenRatePerKg: parseFloat(e.target.value) || 0 }))}
                            className="w-20 border rounded px-2 py-1 text-xs text-right font-semibold" />
                          <span className="text-xs text-gray-500">/kg</span>
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs text-gray-600">Bunches per kg</label>
                        <div className="flex items-center gap-1">
                          <input type="number" min="1" step="1" value={settings.artificialGreenBunchesPerKg ?? 23}
                            onChange={(e) => setSettings((s) => ({ ...s, artificialGreenBunchesPerKg: parseFloat(e.target.value) || 1 }))}
                            className="w-20 border rounded px-2 py-1 text-xs text-right font-semibold" />
                          <span className="text-xs text-gray-500">bunches/kg</span>
                        </div>
                      </div>
                      <div className="text-[10px] text-green-700 italic pt-1">
                        → ₹{((settings.artificialGreenRatePerKg || 40) / (settings.artificialGreenBunchesPerKg || 23)).toFixed(2)} per green bunch
                      </div>
                    </div>
                  </div>
                </div>
                <div className="text-[10px] text-gray-500 italic bg-gray-50 rounded p-2">
                  💡 Set 🌿 toggle + "bunches/unit" on each flower row below so Studio knows how to convert real-flower recipes into artificial bunches.
                </div>
              </div>
            )}
          </div>

          {/* Mapping details — the real flower and the artificial item it maps to, side by side, in full
              (owner ask 2026-11-20: clicking the "Mapped" chip should show everything, with photos). */}
          {sMandiMapDetail && (() => {
            const flower = (settings.mandiCatalogue || []).find((f) => f.id === sMandiMapDetail.flowerId);
            const item = flower?.artificialMapItemId ? (inventory || []).find((i) => i.id === flower.artificialMapItemId) : null;
            return (
              <MappingDetailModal flower={flower} item={item} artCost={flower ? artUnitCost(flower).cost : null}
                onClose={() => setSMandiMapDetail(null)}
                onChange={() => { setSMandiMapDetail(null); setSMandiMapSearch(""); setSMandiMapSub(""); setSMandiMapPicker({ flowerId: sMandiMapDetail.flowerId }); }} />
            );
          })()}

          {/* Mapping picker — choose the artificial inventory item a "Mapping" flower maps to */}
          {sMandiMapPicker && (() => {
            const flower = (settings.mandiCatalogue || []).find((f) => f.id === sMandiMapPicker.flowerId);
            const q = sMandiMapSearch.trim().toLowerCase();
            // Florals-category items first (what a real flower's artificial version is), then the rest
            // — the list used to open on cushions and fabric, the first 60 of all inventory.
            const isFloralItem = (it) => String(it.cat || it.category || "").toLowerCase() === "florals";
            const subOf = (it) => String(it.subCat || it.subcategory || "").trim();
            const searched = (inventory || [])
              .filter((it) => !q || String(it.name || "").toLowerCase().includes(q) || subOf(it).toLowerCase().includes(q));
            // Sub-category chips (owner ask 2026-11-20) — built from what the search leaves, Florals' own
            // first, each with its count; the open chip stays listed even when the search empties it.
            const subCounts = new Map();
            searched.forEach((it) => { const k = subOf(it); if (!k) return; const c = subCounts.get(k) || { n: 0, floral: false }; c.n += 1; c.floral = c.floral || isFloralItem(it); subCounts.set(k, c); });
            if (sMandiMapSub && !subCounts.has(sMandiMapSub)) subCounts.set(sMandiMapSub, { n: 0, floral: false });
            const subChips = [...subCounts.entries()].sort((a, b) => (b[1].floral - a[1].floral) || a[0].localeCompare(b[0]));
            const results = searched
              .filter((it) => !sMandiMapSub || subOf(it) === sMandiMapSub)
              .sort((a, b) => (isFloralItem(b) - isFloralItem(a)) || String(a.name || "").localeCompare(String(b.name || "")))
              .slice(0, 120);
            const pick = (it) => {
              const price = it ? (Number(it.price ?? it.rentalCost) || 0) : 0;   // client-facing rental → Studio artificial price
              const cost = it ? (Number(it.cost) || price) : 0;                    // purchase cost → Deal Check sourcing cost
              // pieces-per-unit belongs to the item it was set for — a different item (or no item) starts again at 1
              // (blank), re-picking the same item keeps it (test-agent finding R7, 2026-11-20)
              const keepPcs = !!it && it.id === flower?.artificialMapItemId;
              updateMandi(sMandiMapPicker.flowerId, mandiFlowerPatchToRow({ artificialMapItemId: it ? it.id : null, artificialMapName: it ? it.name : null, artificialMapPrice: price, artificialMapCost: cost, ...(keepPcs ? {} : { artificialMapPcsPerUnit: null }) })).catch(() => {});
              setSMandiMapPicker(null);
            };
            return (
              <div onClick={() => setSMandiMapPicker(null)} className="fixed inset-0 z-[9200] bg-black/60 flex items-center justify-center p-5">
                <div onClick={(e) => e.stopPropagation()} className="bg-white rounded-2xl w-[min(720px,100%)] max-h-[82vh] flex flex-col overflow-hidden shadow-2xl">
                  <div className="px-5 py-4 border-b flex items-center justify-between">
                    <div>
                      <p className="font-bold text-gray-800">🔗 Map "{flower?.name || "flower"}" → artificial inventory item</p>
                      <p className="text-xs text-gray-500 mt-0.5">Pick the specific artificial flower this real flower maps to in inventory.</p>
                    </div>
                    <button onClick={() => setSMandiMapPicker(null)} aria-label="Close" className="text-gray-400 hover:text-gray-700 text-xl leading-none">✕</button>
                  </div>
                  <div className="p-4 border-b">
                    <input autoFocus value={sMandiMapSearch} onChange={(e) => setSMandiMapSearch(e.target.value)} aria-label="Search inventory" placeholder="Search inventory by name or sub-category…" className="w-full border rounded-lg px-3 py-2 text-sm" />
                    {subChips.length > 0 && (
                      <div className="mt-3 flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                        <button type="button" aria-pressed={!sMandiMapSub} onClick={() => setSMandiMapSub("")}
                          className={"px-2.5 py-1 rounded-full text-xs border transition-colors " + (!sMandiMapSub ? "bg-blue-600 text-white border-blue-600" : "bg-white text-gray-600 border-gray-300 hover:border-blue-400")}>
                          All <span className={!sMandiMapSub ? "text-blue-100" : "text-gray-400"}>{searched.length}</span>
                        </button>
                        {subChips.map(([k, c]) => {
                          const on = sMandiMapSub === k;
                          return (
                            <button type="button" key={k} aria-pressed={on} onClick={() => setSMandiMapSub(on ? "" : k)} title={c.floral ? "Florals sub-category" : undefined}
                              className={"px-2.5 py-1 rounded-full text-xs border transition-colors " + (on ? "bg-blue-600 text-white border-blue-600" : c.floral ? "bg-pink-50 text-pink-700 border-pink-200 hover:border-pink-400" : "bg-white text-gray-600 border-gray-300 hover:border-blue-400")}>
                              {c.floral ? "🌸 " : ""}{k} <span className={on ? "text-blue-100" : "text-gray-400"}>{c.n}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {flower?.artificialMapItemId && <button onClick={() => pick(null)} className="mt-2 text-xs text-red-500 hover:text-red-700">✕ Clear current mapping</button>}
                  </div>
                  {/* The scroll box and the grid are two elements: as one, the grid was squeezed to the
                      modal's height and every tile collapsed into a thin strip with no name. */}
                  <div className="flex-1 min-h-0 overflow-y-auto p-4">
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 auto-rows-max">
                    {(inventory || []).length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">Inventory not loaded.</div>
                     : results.length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No inventory items match “{sMandiMapSearch}”.</div>
                     : results.map((it) => {
                        const photo = (Array.isArray(it.photoUrls) && it.photoUrls[0]) || it.img || "";
                        const isCur = it.id === flower?.artificialMapItemId;
                        const price = Number(it.price ?? it.rentalCost) || 0;
                        return (
                          <button type="button" key={it.id} onClick={() => pick(it)} title={it.name}
                            className={"text-left rounded-xl overflow-hidden border-2 bg-white flex flex-col transition-colors " + (isCur ? "border-blue-500 ring-2 ring-blue-200" : "border-gray-200 hover:border-blue-300")}>
                            <div className="relative w-full h-28 shrink-0 bg-gray-100">
                              {photo ? <img src={fitUrl(photo, 240)} loading="lazy" decoding="async" alt={it.name} className="w-full h-full object-cover" /> : <div className="w-full h-full flex items-center justify-center text-2xl text-gray-300">🌸</div>}
                              {isCur && <span className="absolute top-1.5 left-1.5 text-[10px] font-semibold bg-blue-600 text-white rounded px-1.5 py-0.5">✓ Current</span>}
                            </div>
                            <div className="px-2.5 py-2">
                              <div className="text-xs font-semibold text-gray-800 leading-snug line-clamp-2">{it.name}</div>
                              <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px] text-gray-400">
                                <span className="truncate">{it.subCat || it.subcategory || it.cat || ""}</span>
                                {price > 0 && <span className="shrink-0 tabular-nums text-gray-500">₹{price.toLocaleString("en-IN")}</span>}
                              </div>
                            </div>
                          </button>
                        );
                      })}
                  </div>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Mandi catalogue */}
          <div className="bg-white border rounded-xl overflow-hidden">
            <div className="px-4 py-3 bg-gray-50 border-b space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-semibold text-gray-800">🌸 Real Flower Mandi Catalogue</h4>
                  <p className="text-xs text-gray-500 mt-0.5">Update current prices regularly. Previous price always shown for comparison. <span className="text-pink-600">Art ₹/Unit</span> column = the artificial rate Studio uses for that flower.</p>
                  {/* Anything unpriceable silently becomes ₹0 in Studio's artificial blend, so surface
                      the count here rather than making someone scan 100+ rows for red ⚠ cells. */}
                  {(() => {
                    const gaps = (settings.mandiCatalogue || []).filter((f) => artUnitCost(f).cost == null && (f.flowerType || (f.isGreen ? "green" : "flower")) !== "real_only");
                    if (!gaps.length) return null;
                    return <p className="text-[11px] text-red-600 font-semibold mt-1" title={gaps.map((f) => f.name).join(", ")}>
                      ⚠ {gaps.length} flower{gaps.length === 1 ? "" : "s"} ka artificial rate ₹0 hai (bunches/unit ya mapping missing) — Studio unka artificial cost 0 lagata hai.
                    </p>;
                  })()}
                </div>
                <button onClick={() => {
                  if (!canEdit) return;
                  const newId = genMandiFlowerId();
                  const newVId = "V" + Date.now();
                  supabase.from("mandi_flowers").insert(mandiFlowerToRow({
                    id: newId, name: "New Flower", flowerCat: "Other", unit: "piece", gattharSize: null,
                    flowerType: "flower", isGreen: false, artificialBunchesPerUnit: null, currentPrice: 0, priceHistory: [],
                    colorVariants: [{ variantId: newVId, name: "New Variant", photoUrl: null, currentPrice: 0, priceHistory: [] }],
                  })).then(() => {}, () => {});
                  setSMandiExpanded((prev) => { const s = new Set(prev); s.add(newId); return s; });
                }} disabled={!canEdit} title={canEdit ? undefined : "View only — your access to Flowers doesn't include editing"} className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-sm disabled:opacity-50 disabled:cursor-not-allowed">+ Add Flower</button>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                <input value={sMandiSearch} onChange={(e) => setSMandiSearch(e.target.value)} placeholder="🔍 Search flowers..." className="border rounded-lg px-3 py-1.5 text-sm w-44" />
                <select value={sMandiCat} onChange={(e) => setSMandiCat(e.target.value)} className="border rounded-lg px-2 py-1.5 text-sm">
                  <option value="All">All Categories</option>
                  {[...new Set((settings.mandiCatalogue || []).map((f) => f.flowerCat || "Other"))].sort().map((c) => <option key={c}>{c}</option>)}
                </select>
                <span className="text-xs text-gray-400">
                  {(() => {
                    const all = settings.mandiCatalogue || [];
                    const totalVariants = all.reduce((s, p) => s + (p.colorVariants?.length || 0), 0);
                    const shown = all.filter((p) => {
                      const q = sMandiSearch.toLowerCase();
                      const matchParent = !q || (p.name || "").toLowerCase().includes(q) || (p.flowerCat || "").toLowerCase().includes(q);
                      const matchVariant = !q || (p.colorVariants || []).some((v) => (v.name || "").toLowerCase().includes(q));
                      return (matchParent || matchVariant) && (sMandiCat === "All" || (p.flowerCat || "Other") === sMandiCat);
                    });
                    const shownVariants = shown.reduce((s, p) => s + (p.colorVariants?.length || 0), 0);
                    return `${shown.length} of ${all.length} flowers · ${shownVariants} of ${totalVariants} variants`;
                  })()}
                </span>
              </div>
              <div className="flex flex-wrap gap-1 items-center">
                {["All", ...[...new Set((settings.mandiCatalogue || []).map((f) => f.flowerCat || "Other"))].sort()].map((c) => {
                  const cnt = c === "All" ? (settings.mandiCatalogue || []).length : (settings.mandiCatalogue || []).filter((f) => (f.flowerCat || "Other") === c).length;
                  return <button key={c} onClick={() => setSMandiCat(c)} className={"px-2.5 py-0.5 rounded-full text-xs font-medium transition-all " + (sMandiCat === c ? "bg-amber-500 text-white" : "bg-amber-50 text-amber-700 hover:bg-amber-100")}>{c} ({cnt})</button>;
                })}
                <button onClick={() => setSMandiCatManage((s) => !s)} className={"px-2.5 py-0.5 rounded-full text-xs font-medium transition-all border border-dashed " + (sMandiCatManage ? "bg-indigo-100 text-indigo-700 border-indigo-400" : "bg-white text-gray-500 border-gray-300 hover:border-indigo-400 hover:text-indigo-600")}>
                  {sMandiCatManage ? "✕ Close manage" : "⚙ Manage categories"}
                </button>
              </div>
              {sMandiCatManage && (
                <div className="bg-indigo-50/60 border border-indigo-200 rounded-lg p-3 space-y-2">
                  <div className="text-xs font-medium text-indigo-800">Manage Flower Categories</div>
                  <div className="text-[10px] text-indigo-700/80">Add new categories or remove unused ones. Deleting a category reassigns all its flowers to "Other".</div>
                  <div className="flex flex-wrap gap-1.5">
                    {(settings.flowerCategories || []).map((c) => {
                      const inUse = (settings.mandiCatalogue || []).filter((f) => (f.flowerCat || "Other") === c).length;
                      const isOther = c === "Other";
                      return (
                        <span key={c} className="inline-flex items-center gap-1 bg-white border border-indigo-200 rounded-full px-2.5 py-0.5 text-xs">
                          <span className="text-gray-800">{c}</span>
                          <span className="text-[9px] text-gray-400">({inUse})</span>
                          {!isOther && (
                            <button onClick={async () => {
                              if (!canEdit) return;
                              if (inUse > 0 && !(await confirm({ title: `Delete category "${c}"?`, body: `${inUse} flower${inUse === 1 ? " uses" : "s use"} it — they will move to "Other".` }))) return;
                              setSettings((s) => ({ ...s, flowerCategories: (s.flowerCategories || []).filter((x) => x !== c) }));
                              supabase.from("mandi_flowers").update({ flower_cat: "Other" }).eq("flower_cat", c).then(() => {}, () => {});
                              if (sMandiCat === c) setSMandiCat("All");
                            }} disabled={!canEdit} title={canEdit ? undefined : "View only"} className="text-red-400 hover:text-red-600 leading-none ml-0.5 disabled:opacity-40 disabled:cursor-not-allowed">×</button>
                          )}
                          {isOther && <span className="text-[9px] text-gray-300 ml-0.5" title="The 'Other' category cannot be removed.">🔒</span>}
                        </span>
                      );
                    })}
                  </div>
                  <div className="flex gap-1.5 items-center pt-1">
                    <input value={sMandiCatNew} onChange={(e) => setSMandiCatNew(e.target.value)} placeholder="New category name…"
                      onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault();
                        const v = sMandiCatNew.trim(); if (!v) return;
                        if ((settings.flowerCategories || []).some((x) => x.toLowerCase() === v.toLowerCase())) { alert(`"${v}" already exists`); return; }
                        setSettings((s) => ({ ...s, flowerCategories: [...(s.flowerCategories || []), v] }));
                        setSMandiCatNew("");
                      } }}
                      className="flex-1 border border-indigo-300 rounded px-2 py-1 text-xs bg-white" />
                    <button onClick={() => {
                      const v = sMandiCatNew.trim(); if (!v) return;
                      if ((settings.flowerCategories || []).some((x) => x.toLowerCase() === v.toLowerCase())) { alert(`"${v}" already exists`); return; }
                      setSettings((s) => ({ ...s, flowerCategories: [...(s.flowerCategories || []), v] }));
                      setSMandiCatNew("");
                    }} className="px-3 py-1 bg-indigo-600 text-white rounded text-xs hover:bg-indigo-700">+ Add</button>
                  </div>
                </div>
              )}
            </div>
            {/* Column header strip */}
            <div className="px-4 py-2 bg-gray-50 border-t border-b border-gray-200 text-[10px] uppercase tracking-wide font-semibold text-gray-500 select-none"
              style={{ display: "grid", gridTemplateColumns: "16px 56px 140px 110px 80px 70px 110px 70px 84px 70px 110px 64px 40px 20px", gap: "8px", alignItems: "center" }}>
              <span>&nbsp;</span>
              <span className="text-center" title="Parent photo. With variants: shows cheapest variant's photo. Without variants: upload directly.">Photo</span>
              <span>Flower Name</span>
              <span>Category</span>
              <span>Unit</span>
              <span className="text-center" title="How many pieces in 1 bundle / gatthar / dozen">Pcs/Unit</span>
              <span className="text-center" title="Flower vs Green vs Real-Only (toggle)">Type</span>
              <span className="text-center" title="Artificial bunches that replace 1 unit of this real flower">Art Bunches/Unit</span>
              <span className="text-center" title={`What 1 unit of this flower costs as artificial = bunches/unit × ₹/bunch (🌹 ₹${artFlowerPerBunch.toFixed(2)} · 🌿 ₹${artGreenPerBunch.toFixed(2)}). Mapping flowers use their mapped inventory item's cost instead. Studio charges this × ${artStudioMarkup} markup.`}>Art ₹/Unit</span>
              <span className="text-center" title="Previous price for trend comparison">Prev Price</span>
              <span className="text-center" title="Current price. Auto = lowest variant when variants exist; editable when no variants.">Current Price ₹</span>
              <span className="text-center" title="Selling markup % over mandi price. Give this a value to make the flower directly addable in Build (same as Loose Petals) — billed at mandi price × (1 + markup%). Leave blank for recipe-only flowers.">Markup %</span>
              <span className="text-center" title="Price trend vs previous">Trend</span>
              <span>&nbsp;</span>
            </div>
            <div className="divide-y">
              {(settings.mandiCatalogue || []).filter((p) => {
                const q = sMandiSearch.toLowerCase();
                const matchParent = !q || (p.name || "").toLowerCase().includes(q) || (p.flowerCat || "").toLowerCase().includes(q);
                const matchVariant = !q || (p.colorVariants || []).some((v) => (v.name || "").toLowerCase().includes(q));
                return (matchParent || matchVariant) && (sMandiCat === "All" || (p.flowerCat || "Other") === sMandiCat);
              }).map((p) => {
                const variants = Array.isArray(p.colorVariants) ? p.colorVariants : [];
                const variantCount = variants.length;
                const expanded = sMandiExpanded.has(p.id);
                const type = p.flowerType || (p.isGreen ? "green" : "flower");
                const nextType = type === "flower" ? "green" : type === "green" ? "real_only" : type === "real_only" ? "mapping" : "flower";
                const typeCfg = {
                  flower: { emoji: "🌹", label: "Flower", cls: "bg-pink-100 text-pink-700 border-pink-300", title: "Uses artificial-flower rate when blended" },
                  green: { emoji: "🌿", label: "Green", cls: "bg-green-100 text-green-700 border-green-300", title: "Uses artificial-green rate when blended" },
                  real_only: { emoji: "🔒", label: "Real Only", cls: "bg-amber-100 text-amber-800 border-amber-400", title: "Cannot be replaced — always 100% real regardless of element's blend setting" },
                  mapping: { emoji: "🔗", label: "Mapping", cls: "bg-blue-100 text-blue-700 border-blue-300", title: "Artificial version is a SPECIFIC inventory item — pick it with the search button" },
                }[type];
                const recalcParentLowest = (variantList) => {
                  let lo = null;
                  for (const cv of variantList) { const cp = Number(cv.currentPrice) || 0; if (cp > 0 && (lo === null || cp < lo)) lo = cp; }
                  return lo ?? 0;
                };
                // every variant edit goes through here: the list is read fresh from the database and only this change applied to it
                // (lib/ims/mandiVariants) - a stale copy on this screen can no longer write a variant photo / price / name away
                const saveVariants = (change, priced = false) => saveVariantsFresh({
                  flowerId: p.id, fallback: p.colorVariants, change, parentPrice: priced ? recalcParentLowest : null,
                  readFresh: async (id) => { const { data, error } = await supabase.from("mandi_flowers").select("color_variants").eq("id", id).single(); if (error) throw error; return data?.color_variants; },
                  // Not updateMandi here on purpose: this exact line is sliced verbatim into a sandboxed
                  // test harness (mandiVariants.agent.test.js - the confirmed-bug regression suite for
                  // concurrent variant edits/stale reads), which only ever injects `updateRow`, not the
                  // newer logging wrapper. Per-variant photo/price/name/add/delete edits made through
                  // this row editor are the one mandi write path the Activity log does not yet cover.
                  write: (id, patch) => updateRow("mandi_flowers", id, patch),
                }).catch(() => {});
                return (
                  <div key={p.id} className="bg-white">
                    <div className="px-4 py-3 hover:bg-gray-50 cursor-pointer"
                      style={{ display: "grid", gridTemplateColumns: "16px 56px 140px 110px 80px 70px 110px 70px 84px 70px 110px 64px 40px 20px", gap: "8px", alignItems: "center" }}
                      onClick={() => setSMandiExpanded((prev) => { const s = new Set(prev); if (s.has(p.id)) s.delete(p.id); else s.add(p.id); return s; })}>
                      <span className="text-xs text-gray-400 select-none">{expanded ? "▼" : "▶"}</span>
                      {/* Photo */}
                      {(() => {
                        const hasVariants = variantCount > 0;
                        let cheapestVariant = null;
                        if (hasVariants) {
                          const priced = variants.filter((v) => (Number(v.currentPrice) || 0) > 0);
                          const pool = priced.length ? priced : variants;
                          cheapestVariant = pool.reduce((min, v) => { if (!min) return v; return (Number(v.currentPrice) || 0) < (Number(min.currentPrice) || 0) ? v : min; }, null);
                        }
                        const displayUrl = hasVariants ? variantDisplayPhoto(cheapestVariant, variants, p.photoUrl) : (p.photoUrl || null);
                        const parentUploadKey = `parent:${p.id}`;
                        const parentUploading = !!sMandiUploading[parentUploadKey];
                        if (hasVariants) {
                          return (
                            <div onClick={(e) => e.stopPropagation()} title={cheapestVariant ? `Photo of cheapest variant: ${cheapestVariant.name} (₹${Number(cheapestVariant.currentPrice) || 0}). Expand to manage variant photos.` : "No variant photos yet. Expand to upload."}>
                              {displayUrl ? <ClickablePhoto src={displayUrl} thumbSize={48} alt={cheapestVariant?.name || p.name} className="w-12 h-12 rounded object-cover border" name={cheapestVariant?.name || p.name}
                                  details={[...mandiPhotoDetails(p, cheapestVariant), ["Note", "Photo of the cheapest variant — replace a photo from its own variant row below."]]} />
                                : <div className="w-12 h-12 rounded border border-dashed border-gray-300 flex items-center justify-center text-gray-300 text-xl">🌸</div>}
                            </div>
                          );
                        }
                        const replaceParentPhoto = async (file) => {
                          if (!canEdit) return;
                          setSMandiUploading((prev) => ({ ...prev, [parentUploadKey]: true }));
                          try {
                            const compressed = await compressImageForUpload(file);
                            const url = await uploadToStorage(compressed, STORAGE_FOLDERS.MANDI);
                            updateMandi(p.id, { photo_url: url }).catch(() => {});
                          } catch (err) { alert("Photo upload failed: " + (err?.message || err)); }
                          finally { setSMandiUploading((prev) => { const np = { ...prev }; delete np[parentUploadKey]; return np; }); }
                        };
                        // With a photo: click opens it in full (its Replace button is in that view). Without one:
                        // the + box picks a file straight away.
                        if (displayUrl) return (
                          <div onClick={(e) => e.stopPropagation()}>
                            <ClickablePhoto src={displayUrl} thumbSize={48} alt={p.name} className="w-12 h-12 rounded object-cover border" name={p.name}
                              details={mandiPhotoDetails(p)} action={{ label: "🔄 Replace photo", onFile: replaceParentPhoto }} />
                          </div>
                        );
                        return (
                          <label className="block cursor-pointer" onClick={(e) => e.stopPropagation()}>
                            {displayUrl ? <img src={thumbUrl(displayUrl, 48)} loading="lazy" decoding="async" alt={p.name} className="w-12 h-12 rounded object-cover border" title="Click to replace photo" />
                              : <div className="w-12 h-12 rounded border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-xl hover:border-indigo-400 hover:text-indigo-500" title="Upload parent flower photo">{parentUploading ? "…" : "+"}</div>}
                            <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                              const file = e.target.files?.[0]; if (!file) return;
                              await replaceParentPhoto(file);
                              e.target.value = "";
                            }} />
                          </label>
                        );
                      })()}
                      {/* Name */}
                      <DraftInput value={p.name} onClick={(e) => e.stopPropagation()}
                        onCommit={(v) => { updateMandi(p.id, { name: v }).catch(() => {}); }}
                        className="border rounded px-2 py-1 text-sm w-full font-semibold" />
                      {/* Category */}
                      <select value={p.flowerCat || "Other"} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => { const v = e.target.value; updateMandi(p.id, { flower_cat: v }).catch(() => {}); }}
                        className="border rounded px-1 py-1 text-xs w-full">
                        {(settings.flowerCategories || ["Other"]).map((c) => <option key={c}>{c}</option>)}
                      </select>
                      {/* Unit */}
                      <select value={p.unit} onClick={(e) => e.stopPropagation()}
                        onChange={(e) => { const v = e.target.value; updateMandi(p.id, { unit: v }).catch(() => {}); }}
                        className="border rounded px-2 py-1 text-xs w-full">
                        {["piece", "bundle", "gatthar", "kg", "dozen", "kodi", "pair"].map((u) => <option key={u}>{u}</option>)}
                      </select>
                      {/* Pcs/Unit */}
                      {p.unit !== "piece" ? (
                        <DraftInput type="number" min="1" value={p.gattharSize || ""} placeholder={"pcs/" + p.unit} onClick={(e) => e.stopPropagation()}
                          onCommit={(raw) => { const v = parseInt(raw) || null; updateMandi(p.id, { gatthar_size: v }).catch(() => {}); }}
                          className="border rounded px-2 py-1 text-xs text-center w-full" />
                      ) : <span className="text-center text-gray-300">—</span>}
                      {/* Type */}
                      <button onClick={(e) => { e.stopPropagation(); updateMandi(p.id, { flower_type: nextType, is_green: nextType === "green" }).catch(() => {}); }}
                        title={typeCfg.title} className={"text-xs px-2 py-1 rounded font-medium border w-full " + typeCfg.cls}>
                        {typeCfg.emoji} {typeCfg.label}
                      </button>
                      {/* Art Bunches/Unit — or, for a Mapping flower, the inventory picker button */}
                      {type === "mapping" ? (() => {
                        const mapped = p.artificialMapItemId ? (inventory || []).find((i) => i.id === p.artificialMapItemId) : null;
                        return (
                          <button onClick={(e) => { e.stopPropagation(); if (mapped) setSMandiMapDetail({ flowerId: p.id }); else { setSMandiMapSearch(""); setSMandiMapSub(""); setSMandiMapPicker({ flowerId: p.id }); } }}
                            title={mapped ? `Mapped to: ${mapped.name} — click for the full details` : "Pick the artificial inventory item this flower maps to"}
                            className={"text-xs px-1.5 py-1 rounded font-medium border w-full flex items-center justify-center gap-1 " + (mapped ? "bg-blue-50 text-blue-700 border-blue-300" : "bg-white text-gray-500 border-dashed border-gray-300 hover:border-blue-400")}>
                            {/* The column is 70px — far too narrow for an item's name ("Whi…"). The chip
                                shows the item's photo; the full name sits on its own line under the row. */}
                            {mapped ? (() => { const ph = mapped.img || mapped.photoUrls?.[0]; return <>{ph ? <img src={thumbUrl(ph, 20)} alt="" className="w-5 h-5 rounded object-cover shrink-0" /> : "🔗"}<span>Mapped</span></>; })() : "🔍 Map"}
                          </button>
                        );
                      })() : type !== "real_only" ? (
                        <DraftInput type="number" min="0" step="0.01" value={p.artificialBunchesPerUnit ?? ""} onClick={(e) => e.stopPropagation()} placeholder="art b/u"
                          onCommit={(raw) => { const v = parseFloat(raw); updateMandi(p.id, { artificial_bunches_per_unit: isNaN(v) ? null : v }).catch(() => {}); }}
                          title={`How many artificial ${type === "green" ? "green" : "flower"} bunches replace 1 ${p.unit} of ${p.name}`}
                          className="border rounded px-2 py-1 text-xs text-center w-full" />
                      ) : <span className="text-center text-gray-300">—</span>}
                      {/* Art ₹/Unit — the rupee rate behind "art b/u". Read-only: it's derived from
                          the bunch rates above × this flower's b/u, so there's nothing to type here. */}
                      {(() => {
                        const { cost } = artUnitCost(p);
                        if (type === "real_only") return <span className="text-center text-[10px] text-amber-600" title="Real Only — never substituted, so it has no artificial rate.">🔒 real</span>;
                        if (cost == null) return (
                          <span className="text-center text-[10px] text-red-500 font-semibold"
                            title={type === "mapping"
                              ? `No inventory item mapped yet — Studio prices this flower's artificial portion at ₹0. Click "🔍 Map flower" to fix.`
                              : `"Art Bunches/Unit" is blank — Studio prices this flower's artificial portion at ₹0. Enter bunches/unit to fix.`}>
                            ⚠ ₹0
                          </span>
                        );
                        const perBunch = type === "green" ? artGreenPerBunch : artFlowerPerBunch;
                        const mappedItem = type === "mapping" && p.artificialMapItemId ? (inventory || []).find((i) => i.id === p.artificialMapItemId) : null;
                        return (
                          <span className="text-center text-xs font-semibold text-pink-700"
                            title={type === "mapping"
                              ? `Mapped to "${p.artificialMapName || "inventory item"}" — live client rate ₹${cost.toLocaleString("en-IN")}/unit${mappedItem ? ` (₹${(Number(mappedItem.price ?? mappedItem.rentalCost) || 0).toLocaleString("en-IN")} base × ${(adminFactorByKey[String(mappedItem.subCat || mappedItem.subcategory || "").trim().toLowerCase()] || 1)}× sub-category factor)` : " — item no longer in inventory, showing last-known rate"}.`
                              : `${p.artificialBunchesPerUnit} bunch/${p.unit} × ₹${perBunch.toFixed(2)} = ₹${cost.toFixed(2)} sourcing cost per ${p.unit}.\nStudio client rate ≈ ₹${(cost * artStudioMarkup).toFixed(2)} (× ${artStudioMarkup} markup).\nReal mandi price today: ₹${(Number(p.currentPrice) || 0).toLocaleString("en-IN")}.`}>
                            ₹{cost < 10 ? cost.toFixed(2) : Math.round(cost).toLocaleString("en-IN")}
                          </span>
                        );
                      })()}
                      {/* Prev / Current / Trend */}
                      {(() => {
                        const hasVariants = variantCount > 0;
                        const parentPrev = p.priceHistory?.length ? p.priceHistory[p.priceHistory.length - 1].price : null;
                        const parentCurrent = Number(p.currentPrice) || 0;
                        const parentTrend = parentPrev === null ? "—" : parentCurrent > parentPrev ? "↑" : parentCurrent < parentPrev ? "↓" : "→";
                        const parentTrendCls = parentTrend === "↑" ? "text-red-500 font-bold" : parentTrend === "↓" ? "text-green-600 font-bold" : "text-gray-400";
                        return (
                          <>
                            <span className="text-center text-xs text-gray-400" title={hasVariants ? "Expand to see each variant's prev" : "Previous mandi price"}>
                              {hasVariants ? "see ▼" : (parentPrev != null ? `₹${parentPrev}` : "—")}
                            </span>
                            <div className="flex items-center justify-center gap-1" onClick={(e) => e.stopPropagation()}>
                              <span className="text-gray-500 text-xs">₹</span>
                              <DraftInput type="number" min="0" value={parentCurrent} readOnly={hasVariants} disabled={hasVariants}
                                title={hasVariants ? `Auto = lowest variant price (₹${parentCurrent}). Edit individual variants in expand.` : `Direct mandi price for ${p.name} (no variants).`}
                                onCommit={(raw) => {
                                  if (hasVariants) return;
                                  const nv = parseFloat(raw) || 0;
                                  updateMandi(p.id, { price_history: withPrevPrice(p.priceHistory, p.currentPrice), current_price: nv }).catch(() => {});
                                }}
                                className={"border rounded px-2 py-1 text-xs text-center w-20 font-semibold " + (hasVariants ? "bg-gray-100 text-gray-500 cursor-not-allowed" : "bg-white")} />
                            </div>
                            <div className="flex items-center justify-center gap-0.5" onClick={(e) => e.stopPropagation()}
                              title="Selling markup % over mandi price. Give this a value to make the flower directly addable in Build (same as Loose Petals) — billed at mandi price × (1 + markup%). Leave blank for recipe-only flowers.">
                              <DraftInput type="number" min="0" step="1" value={p.markup ?? ""} placeholder="0"
                                onCommit={(raw) => { const v = parseFloat(raw); updateMandi(p.id, { markup: isNaN(v) ? null : v }).catch(() => {}); }}
                                className="border rounded px-1.5 py-1 text-xs text-center w-12" />
                              <span className="text-gray-400 text-[10px]">%</span>
                            </div>
                            <span className={"text-center text-base " + (hasVariants ? "text-gray-300" : parentTrendCls)} title={hasVariants ? "Trend shown per variant on expand" : "Price trend vs previous"}>
                              {hasVariants ? "—" : parentTrend}
                            </span>
                          </>
                        );
                      })()}
                      {/* Delete */}
                        <button onClick={async (e) => { e.stopPropagation();
                          if (!(await confirm({ title: `Delete "${p.name}"?`, body: `Removes it and its ${variantCount} variant${variantCount === 1 ? "" : "s"} from the mandi catalogue. Recipes that use this flower will no longer be costed.` }))) return;
                          deleteRow("mandi_flowers", p.id).catch(() => {});
                        }} className="text-red-400 hover:text-red-600 text-base">×</button>
                    </div>
                    {/* A Mapping flower's artificial item, in full — photo and whole name (the Type
                        column's chip had room for "Whi…" only, so nobody could tell what it mapped to). */}
                    {type === "mapping" && (() => {
                      const mapped = p.artificialMapItemId ? (inventory || []).find((i) => i.id === p.artificialMapItemId) : null;
                      const ph = mapped ? (mapped.img || mapped.photoUrls?.[0]) : null;
                      return (
                        <div className="px-4 pb-2 -mt-1 pl-[88px] flex items-center gap-2 text-xs">
                          {mapped ? (
                            <>
                              <span className="text-gray-500">🔗 Artificial version:</span>
                              <button type="button" onClick={(e) => { e.stopPropagation(); setSMandiMapDetail({ flowerId: p.id }); }} title="Full details" className="flex items-center gap-2 rounded hover:bg-blue-50 pr-1">
                                {ph ? <img src={thumbUrl(ph, 40)} loading="lazy" decoding="async" alt={mapped.name} className="w-10 h-10 rounded object-cover border border-blue-200" /> : <span className="w-10 h-10 rounded border border-dashed border-gray-300 flex items-center justify-center text-gray-300">📦</span>}
                                <span className="font-semibold text-blue-700">{mapped.name}</span>
                              </button>
                              {(mapped.subCat || mapped.subcategory) && <span className="text-gray-400">· {mapped.subCat || mapped.subcategory}</span>}
                              <button onClick={(e) => { e.stopPropagation(); setSMandiMapSearch(""); setSMandiMapSub(""); setSMandiMapPicker({ flowerId: p.id }); }} className="ml-1 text-blue-500 hover:text-blue-700 underline">change</button>
                              {/* How many pieces of the item stand in for 1 unit of the real flower — what Floral's
                                  Inventory blocked list, the truck list and the stock reservation count in, and what
                                  every artificial price multiplies by (migration 071). Blank = 1, as before. */}
                              <span className="ml-3 flex items-center gap-1.5 text-gray-600" onClick={(e) => e.stopPropagation()}>
                                1 {p.unit || "unit"} =
                                <DraftInput type="number" min="0" step="0.01" value={p.artificialMapPcsPerUnit ?? ""} placeholder="1"
                                  onCommit={(raw) => { const v = parseFloat(raw); updateMandi(p.id, mandiFlowerPatchToRow({ artificialMapPcsPerUnit: v > 0 ? v : null })).catch(() => {}); }}
                                  title={`How many pieces of "${mapped.name}" replace 1 ${p.unit || "unit"} of ${p.name}. Blank = 1.`} aria-label={`Pieces of ${mapped.name} per ${p.unit || "unit"} of ${p.name}`}
                                  className="w-16 border rounded px-1.5 py-0.5 text-xs text-center" />
                                <span>{mapped.unit ? String(mapped.unit).toLowerCase() : "pcs"}</span>
                              </span>
                              {/* "100% inventory" (migration 077, owner call 2026-12-06): ON = always the whole quantity from the item, never
                                  bought (the Rajni chain flowers); OFF = follows each element's real / artificial % like any flower. */}
                              <button type="button" onClick={(e) => { e.stopPropagation(); updateMandi(p.id, mandiFlowerPatchToRow({ artificialMapFull: !p.artificialMapFull })).catch(() => {}); }}
                                aria-pressed={!!p.artificialMapFull}
                                title={p.artificialMapFull ? "ON: always 100% from this item, never bought at the mandi, whatever the element's real %. Tap to follow the real / artificial %." : "OFF: follows the element's real / artificial % - the real share is bought at the mandi, the rest comes from this item. Tap to make it always 100% from the item."}
                                className={"ml-3 px-2 py-0.5 rounded-full border text-[11px] font-semibold " + (p.artificialMapFull ? "bg-blue-600 border-blue-600 text-white" : "bg-white border-gray-300 text-gray-600 hover:border-blue-400")}>
                                {p.artificialMapFull ? "✓ 100% inventory" : "Follows real %"}
                              </button>
                            </>
                          ) : (
                            <button onClick={(e) => { e.stopPropagation(); setSMandiMapSearch(""); setSMandiMapSub(""); setSMandiMapPicker({ flowerId: p.id }); }} className="text-red-500 font-semibold hover:underline">
                              ⚠ Not mapped yet — pick the artificial inventory item (until then Studio prices its artificial part at ₹0)
                            </button>
                          )}
                        </div>
                      );
                    })()}
                    {/* Expanded variants */}
                    {expanded && (
                      <div className="px-6 pb-4 bg-gray-50/40">
                        <table className="w-full text-xs">
                          <thead className="text-gray-400">
                            <tr>
                              <th className="px-2 py-1.5 text-left font-medium w-16">📷</th>
                              <th className="px-2 py-1.5 text-left font-medium">Variant Name</th>
                              {(type === "flower" || type === "real_only") && (
                                <th className="px-2 py-1.5 text-left font-medium" title="Which Build Flower Palette colour(s) this variant counts as, for cross-function flower-reuse matching. A variant can match more than one.">Palette</th>
                              )}
                              <th className="px-2 py-1.5 text-center font-medium">Prev</th>
                              <th className="px-2 py-1.5 text-center font-medium">Current ₹</th>
                              <th className="px-2 py-1.5 text-center font-medium">Trend</th>
                              <th className="px-2 py-1.5 w-8"></th>
                            </tr>
                          </thead>
                          <tbody>
                            {variants.map((v) => {
                              const prev = v.priceHistory?.length ? v.priceHistory[v.priceHistory.length - 1].price : null;
                              const trend = prev === null ? "—" : v.currentPrice > prev ? "↑" : v.currentPrice < prev ? "↓" : "→";
                              const trendCls = trend === "↑" ? "text-red-500 font-bold" : trend === "↓" ? "text-green-600 font-bold" : "text-gray-400";
                              const uploadKey = `${p.id}:${v.variantId}`;
                              const uploading = !!sMandiUploading[uploadKey];
                              const replaceVariantPhoto = async (file) => {
                                if (!canEdit) return;
                                setSMandiUploading((prev) => ({ ...prev, [uploadKey]: true }));
                                try {
                                  const compressed = await compressImageForUpload(file);
                                  const url = await uploadToStorage(compressed, STORAGE_FOLDERS.MANDI);
                                  saveVariants((list) => list.map((cv) => cv.variantId === v.variantId ? { ...cv, photoUrl: url } : cv));
                                } catch (err) { alert("Photo upload failed: " + (err?.message || err)); }
                                finally { setSMandiUploading((prev) => { const np = { ...prev }; delete np[uploadKey]; return np; }); }
                              };
                              return (
                                <tr key={v.variantId} className="border-t border-gray-200 bg-white">
                                  <td className="px-2 py-1.5">
                                    {v.photoUrl ? (
                                      <ClickablePhoto src={v.photoUrl} thumbSize={48} alt={v.name} className="w-12 h-12 rounded object-cover border" name={v.name}
                                        details={mandiPhotoDetails(p, v)} action={{ label: "🔄 Replace photo", onFile: replaceVariantPhoto }} />
                                    ) : (
                                    <label className="block cursor-pointer">
                                      {v.photoUrl ? <img src={thumbUrl(v.photoUrl, 48)} loading="lazy" decoding="async" alt={v.name} className="w-12 h-12 rounded object-cover border" title="Click to replace" />
                                        : <div className="w-12 h-12 rounded border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-xl hover:border-indigo-400 hover:text-indigo-500" title="Upload variant photo">{uploading ? "…" : "+"}</div>}
                                      <input type="file" accept="image/*" className="hidden" onChange={async (e) => {
                                        const file = e.target.files?.[0]; if (!file) return;
                                        await replaceVariantPhoto(file);
                                        e.target.value = "";
                                      }} />
                                    </label>
                                    )}
                                  </td>
                                  <td className="px-2 py-1.5">
                                    <DraftInput value={v.name}
                                      onCommit={(nv) => { saveVariants((list) => list.map((cv) => cv.variantId === v.variantId ? { ...cv, name: nv } : cv)); }}
                                      className="border rounded px-2 py-1 text-xs w-44" />
                                  </td>
                                  {(type === "flower" || type === "real_only") && (() => {
                                    const vPalette = Array.isArray(v.palette) ? v.palette : [];
                                    const togglePalette = (c) => {
                                      // the toggle is applied to the STORED palette (two quick chips, or another person's change, are both kept)
                                      const on = vPalette.includes(c);
                                      saveVariants((list) => list.map((cv) => {
                                        if (cv.variantId !== v.variantId) return cv;
                                        const cur = Array.isArray(cv.palette) ? cv.palette : [];
                                        return { ...cv, palette: on ? cur.filter((x) => x !== c) : (cur.includes(c) ? cur : [...cur, c]) };
                                      }));
                                    };
                                    return (
                                      <td className="px-2 py-1.5">
                                        <div className="flex flex-wrap gap-1">
                                          {flowerPaletteNames.map((c) => {
                                            const on = vPalette.includes(c);
                                            return (
                                              <button key={c} type="button" onClick={() => togglePalette(c)}
                                                title={`${on ? "Remove" : "Mark"} this variant as ${c}, for cross-function flower-reuse matching`}
                                                className={"px-1.5 py-0.5 rounded-full text-[10px] font-medium border transition-colors " + (on ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-500 border-gray-300 hover:border-indigo-400")}>
                                                {c}
                                              </button>
                                            );
                                          })}
                                        </div>
                                      </td>
                                    );
                                  })()}
                                  <td className="px-2 py-1.5 text-center text-gray-400">{prev != null ? `₹${prev}` : "—"}</td>
                                  <td className="px-2 py-1.5 text-center">
                                    <div className="flex items-center justify-center gap-1">
                                      <span className="text-gray-500">₹</span>
                                      <DraftInput type="number" min="0" value={v.currentPrice}
                                        onCommit={(raw) => { const nv = parseFloat(raw) || 0;
                                          saveVariants((list) => list.map((cv) => cv.variantId === v.variantId ? { ...cv, priceHistory: withPrevPrice(cv.priceHistory, cv.currentPrice), currentPrice: nv } : cv), true);
                                        }}
                                        className="border rounded px-2 py-1 text-xs text-center w-16 font-semibold" />
                                    </div>
                                  </td>
                                  <td className={"px-2 py-1.5 text-center text-base " + trendCls}>{trend}</td>
                                  <td className="px-2 py-1.5">
                                    <button onClick={async () => {
                                      if (variantCount === 1) { alert(`Cannot delete the last variant of "${p.name}". Delete the whole flower instead.`); return; }
                                      if (await confirm({ title: `Delete variant "${v.name}"?`, body: `Removes this colour variant from "${p.name}". The flower's price becomes its cheapest remaining variant.` })) {
                                        // never the last one: checked on the stored list too (others may have been deleted elsewhere meanwhile)
                                        saveVariants((list) => { const rest = list.filter((cv) => cv.variantId !== v.variantId); return rest.length ? rest : list; }, true);
                                      }
                                    }} className="text-red-300 hover:text-red-500">×</button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                        <button onClick={() => {
                          const newVId = "V" + Date.now();
                          saveVariants((list) => [...list, { variantId: newVId, name: p.name + " New", photoUrl: null, currentPrice: 0, priceHistory: [] }]);
                        }} className="mt-2 text-xs px-3 py-1 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 rounded border border-indigo-200">+ Add Variant</button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
      {activePanel === "patterns" && (() => {
        const studioLoadingFlag = !!studio?.loading;
        const recipeSubs = settings.flowerRecipeSubcats || [];
        const squeezeKey = (s) => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();

        // Which sub-categories count as "Florals" — mirrors the Sub-Categories tab's own grouping
        // exactly (explicit admin category override → live-inventory-derived category → legacy
        // Rate-Card-item-derived category → "Other"; see the `activePanel === "subcats"` block's
        // groupLabelFor for the source of truth). Duplicated locally rather than shared, same as
        // that panel's own CAT_ALIAS_GROUPS, to avoid coupling two independently-working panels.
        // This used to come from studio.floralsSubcats (the legacy Studio Rate Card ITEMS list),
        // which could silently drift from whatever the Sub-Categories tab actually shows under
        // Florals — now it's the same rate_card_categories rows, filtered the same way.
        const CAT_ALIAS_GROUPS = [
          { test: (low) => /^(flowers?|florals?)$/.test(low), find: /floral|flower/i, fallback: "Florals" },
          { test: (low, raw) => /^(cloths?|fabrics?|kapda|kapra)$/.test(low) || /कपड़ा|कपडा/.test(raw), find: /fabric|cloth|कपड़ा/i, fallback: "Fabric" },
        ];
        const studioCatLabels = studio?.catLabels || [];
        const normInvCat = (value) => {
          const raw = String(value ?? "").trim();
          if (!raw) return "";
          const low = raw.toLowerCase();
          for (const g of CAT_ALIAS_GROUPS) {
            if (g.test(low, raw)) return studioCatLabels.find((l) => g.find.test(l)) || g.fallback;
          }
          let hit = studioCatLabels.find((l) => l.toLowerCase() === low);
          if (hit) return hit;
          const sing = (x) => x.replace(/s$/, "");
          hit = studioCatLabels.find((l) => sing(l.toLowerCase()) === sing(low));
          if (hit) return hit;
          return raw;
        };
        const invSubToCat = {};
        const invCountBySub = {};
        (inventory || []).forEach((it) => {
          const rawSub = it.subCat ?? it.subcategory;
          if (!rawSub) return;
          const subKey = String(rawSub).trim().toLowerCase();
          if (!subKey) return;
          invCountBySub[subKey] = (invCountBySub[subKey] || 0) + 1;
          if (invSubToCat[subKey]) return;
          const rawCat = it.cat ?? it.category;
          invSubToCat[subKey] = rawCat ? normInvCat(rawCat) : "Other";
        });
        const subToCatLabel = {};
        (rcItems || []).forEach((it) => {
          const catLabel = (rcCats || []).find((c) => c.id === it.cat)?.l || it.cat;
          if (!catLabel) return;
          const subKey = String(it.sub || "").trim().toLowerCase();
          const aliasKey = String(it.imsAlias || "").trim().toLowerCase();
          if (subKey) subToCatLabel[subKey] = catLabel;
          if (aliasKey) subToCatLabel[aliasKey] = catLabel;
        });
        const groupLabelFor = (r) => r.category_label || invSubToCat[r.id] || subToCatLabel[r.id] || "Other";
        const floralsRows = (rateCardCategories || []).filter((r) => groupLabelFor(r) === "Florals");
        const allFloralsSubcats = floralsRows.map((r) => r.label);
        // Chip count display — live inventory stock in each Florals sub-category.
        const floralsInvBySub = {};
        floralsRows.forEach((r) => { floralsInvBySub[squeezeKey(r.label)] = { count: invCountBySub[r.id] || 0 }; });

        // Recipes are IMS-native now — a recipe IS a flowerPatterns entry, full stop. No separate
        // Rate Card "studio item" needs to exist for a recipe to be creatable/renamable/deletable.
        // Group every existing pattern by its own sub-category (never dropped, even if that sub's
        // toggle above is off — a toggle only controls which EMPTY groups show up to add new items
        // into, it must never hide a recipe someone already built).
        const norm = (n) => (n || "").toLowerCase().trim();
        const groupedBySub = {};
        flowerPatternsView.forEach((p) => {
          const sub = (p.sub || "").trim() || "(uncategorized)";
          (groupedBySub[sub] = groupedBySub[sub] || []).push(p);
        });
        recipeSubs.forEach((sub) => {
          const trimmedSub = (sub || "").trim();
          if (trimmedSub && !groupedBySub[trimmedSub]) groupedBySub[trimmedSub] = [];
        });
        // Alphabetical within each group — these lists get long, and hunting for a recipe in
        // insertion order gets slow.
        Object.keys(groupedBySub).forEach((sub) => {
          groupedBySub[sub].sort((a, b) => (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }));
        });
        // List groups for sub-categories currently ticked above, PLUS any group that actually has
        // real patterns in it — a sub can lose its tick (or lose its matching Florals sub-category
        // entirely, e.g. after a rename/typo fix) while patterns still reference its old `sub` text.
        // Those patterns don't stop existing or stop being searchable in Studio — hiding their group
        // here just makes them permanently un-manageable "zombie" recipes nobody can find to fix or
        // delete. Only a TICKED-BUT-EMPTY group (seeded above so "+ Add Item" has somewhere to go)
        // is ever hidden by unticking — an empty group has nothing to orphan.
        // "(uncategorized)" has no toggle to control it, so it always stays visible — otherwise a
        // pattern with no sub-category would become permanently unreachable here.
        const recipeSubsTrimmed = new Set(recipeSubs.map((s) => (s || "").trim()));
        const sortedSubs = Object.keys(groupedBySub)
          .filter((sub) => sub === "(uncategorized)" || recipeSubsTrimmed.has(sub) || groupedBySub[sub].length > 0)
          .sort((a, b) => a.localeCompare(b));

        const toggleSub = (sub) => {
          setSettings((s) => { const cur = s.flowerRecipeSubcats || []; const next = cur.includes(sub) ? cur.filter((x) => x !== sub) : [...cur, sub]; return { ...s, flowerRecipeSubcats: next.sort((a, b) => a.localeCompare(b)) }; });
        };
        const mutatePattern = (studioItem, mutator) => {
          if (!canEdit) return;
          const norm = (x) => (x || "").toLowerCase().trim();
          const targetName = studioItem.name;
          // the freshest copy - this tab's own edits not yet echoed back included - so two quick edits build on each other
          const existing = freshRecipes().find((p) => norm(p.name) === norm(targetName));
          const m = existing?.mode === "smb" ? "smb" : existing?.mode === "flat" ? "flat" : (studioItem.inhouseMode === "smb" ? "smb" : "flat");
          const sizeKeys = m === "smb" ? ["small", "medium", "big"] : ["medium"];
          const emptyTemplate = sizeKeys.reduce((a, k) => ({ ...a, [k]: { flowers: [], totalPieces: 0 } }), {});
          if (existing) {
            const next = mutator(existing);
            pushRecipe(next, false);
            logRecipeChange(next);
            return;
          }
          const fresh = mutator({ id: genFlowerPatternId(), name: targetName, mode: m, sub: (studioItem.sub || "").trim(), unit: studioItem.unit || "pc", unitBasis: "per piece", sizes: emptyTemplate });
          pushRecipe(fresh, true);
        };
        const renderSizeColumn = (studioItem, sz, sizeLabel, sizeEmoji) => {
          const pat = flowerPatternsView.find((p) => (p.name || "").toLowerCase().trim() === (studioItem.name || "").toLowerCase().trim());
          const sizeData = pat?.sizes?.[sz] || { flowers: [], totalPieces: 0 };
          // the size as mutatePattern hands it over (the freshest copy), not the one drawn on screen: a qty committed on blur and a
          // "+ flower" click land in the same moment, before a redraw - built from the drawn copy, the add wiped the qty (2026-12-27)
          const sdOf = (p) => ({ flowers: [], totalPieces: 0, ...(p?.sizes?.[sz] || {}) });
          return (
            <div key={sz} className="p-3">
              <p className="text-xs font-semibold text-gray-600 uppercase tracking-wide mb-2">{sizeEmoji} {sizeLabel}</p>
              {/* Reference photo for THIS size — what the finished piece actually looks like, not a
                  raw flower stock photo (that's Mandi Prices' own per-flower photo, above). Shown in
                  Studio Build's element breakdown for whichever size is currently selected, with the
                  same hover-to-enlarge popup every other item thumbnail there already has. */}
              <div className="relative w-16 mb-2">
                <label className="block cursor-pointer">
                  {sizeData.img
                    ? <img src={thumbUrl(sizeData.img, 64)} loading="lazy" decoding="async" alt={sizeLabel} className="w-16 h-16 rounded object-cover border" title="Click to replace this size's reference photo" />
                    : <div className="w-16 h-16 rounded border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-xl hover:border-indigo-400 hover:text-indigo-500" title={`Upload a ${sizeLabel.toLowerCase()} reference photo`}>
                        {recipeImgUploading[`${studioItem.id}:${sz}`] ? "…" : "+"}
                      </div>}
                  <input type="file" accept="image/*" className="hidden" disabled={!canEdit} onChange={async (e) => {
                    if (!canEdit) return;
                    const file = e.target.files?.[0]; if (!file) return;
                    const key = `${studioItem.id}:${sz}`;
                    setRecipeImgUploading((prev) => ({ ...prev, [key]: true }));
                    try {
                      const compressed = await compressImageForUpload(file);
                      const url = await uploadToStorage(compressed, STORAGE_FOLDERS.RECIPE_REF);
                      mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...(p.sizes?.[sz] || sizeData), img: url } } }));
                    } catch (err) { alert("Photo upload failed: " + (err?.message || err)); }
                    finally { setRecipeImgUploading((prev) => { const np = { ...prev }; delete np[key]; return np; }); e.target.value = ""; }
                  }} />
                </label>
                {sizeData.img && (
                  <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...(p.sizes?.[sz] || sizeData), img: undefined } } }))}
                    title="Remove reference photo"
                    className="absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full bg-white border border-gray-300 text-red-400 hover:text-red-600 text-[10px] leading-none flex items-center justify-center shadow-sm">×</button>
                )}
              </div>
              {sizeData.flowers.map((fl, fi) => {
                const setRow = (patch) => mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), flowers: sdOf(p).flowers.map((x, i) => (i === fi ? { ...x, ...patch } : x)) } } }));
                // choosing a flower here puts it in the recipe's other sizes too, quantity empty (lib/ims/flowerHelpers mirrorFlowerPick)
                const pickFlower = (cand, fromPatch) => mutatePattern(studioItem, (p) => ({ ...p, sizes: mirrorFlowerPick({ sizes: p.sizes, mode: p.mode, fromSize: sz, fromIndex: fi, fromPatch, cand }) }));
                if (fl.invItemId) {
                  // Inventory-sourced ingredient (added via "Artificial included?") — plain qty in the
                  // item's own unit, no gatthar/piece conversion (that math only applies to mandi flowers).
                  const invItem = (inventory || []).find((i) => i.id === fl.invItemId);
                  return (
                    <div key={fi} className="flex items-center gap-1.5 mb-1.5">
                      <FlowerPicker value={fl.invItemId} valueSource="inventory" catalogue={settings.mandiCatalogue || []}
                        inventory={inventory}
                        onChange={(cand) => pickFlower(cand, cand.source === "inventory" ? { invItemId: cand.id, flowerId: undefined } : { flowerId: cand.id, invItemId: undefined })} />
                      <DraftInput type="number" min="0" step="1" value={fl.qty || ""} placeholder="qty"
                        onCommit={(raw) => setRow({ qty: parseFloat(raw) || 0 })}
                        className="w-14 border rounded px-1 py-1 text-xs text-center" />
                      <select value={fl.unitLabel ?? invItem?.unit ?? "pcs"} onChange={(e) => setRow({ unitLabel: e.target.value })}
                        title="Unit label — cosmetic only, doesn't change the qty or cost math"
                        className="w-16 border rounded px-1 py-1 text-[10px] text-gray-500 text-center">
                        {unitLabelOptions(fl.unitLabel ?? invItem?.unit).map((u) => <option key={u} value={u}>{u}</option>)}
                      </select>
                      <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), flowers: sdOf(p).flowers.filter((_, i) => i !== fi) } } }))}
                        className="text-red-400 hover:text-red-600 text-xs leading-none">×</button>
                    </div>
                  );
                }
                const flower = resolveMandiFlower(fl.flowerId, settings.mandiCatalogue)?.parent;
                return (
                  <div key={fi} className="flex items-center gap-1.5 mb-1.5">
                    <FlowerPicker value={fl.flowerId} valueSource="mandi" catalogue={settings.mandiCatalogue || []}
                      inventory={pat?.artificialIncluded ? inventory : undefined}
                      onChange={(cand) => pickFlower(cand, cand.source === "inventory" ? { invItemId: cand.id, flowerId: undefined, qty: 0, gsSnap: undefined } : { flowerId: cand.id, invItemId: undefined, gsSnap: undefined })} />
                    {(() => {
                      // gsSnap freezes this ROW's pieces/mandi-unit ratio at the moment its quantity
                      // was last typed in pieces here — a pcs/unit correction made later in the Mandi
                      // Catalogue (a different screen, meant to fix that flower's real packaging/
                      // pricing) no longer silently reinterprets what this recipe already says it
                      // needs; the stored mandi-unit qty (and so the cost math) never moved either
                      // way, only this "how many pieces is that" readout used to. A row with no
                      // snapshot yet (added before this fix, or never edited since) falls back to
                      // the live catalogue value, same as before.
                      const liveGS = flower?.unit === "piece" ? 1 : (Number(flower?.gattharSize) || 0);
                      const effGS = flower?.unit === "piece" ? 1 : (fl.gsSnap != null ? (Number(fl.gsSnap) || 0) : liveGS);
                      const isVariable = effGS === 0;
                      const setQty = (newStored) => setRow({ qty: newStored, gsSnap: flower?.unit === "piece" ? undefined : liveGS });
                      const fmtN = (n) => (n > 0 ? (n % 1 === 0 ? n.toString() : n.toFixed(1)) : "");
                      if (!isVariable) {
                        const pieces = (Number(fl.qty) || 0) * effGS;
                        return (
                          <>
                            <DraftInput type="number" min="0" step="1" value={fmtN(pieces)} placeholder="pcs"
                              onCommit={(raw) => { const p = parseFloat(raw) || 0; const div = flower?.unit === "piece" ? 1 : (liveGS > 0 ? liveGS : effGS); setQty(div > 0 ? p / div : 0); }}
                              className="w-14 border rounded px-1 py-1 text-xs text-center" title={`Stored: ${(Number(fl.qty) || 0).toFixed(3)} ${flower?.unit || ""}${fl.gsSnap != null && liveGS > 0 && Number(fl.gsSnap) !== liveGS ? ` — pcs/unit was ${fl.gsSnap} when last set here; catalogue now says ${liveGS}` : ""}`} />
                            <select value={fl.unitLabel ?? "pcs"} onChange={(e) => setRow({ unitLabel: e.target.value })}
                              title={(effGS > 1 ? `${effGS} pcs/${flower?.unit} — ` : "per-piece flower — ") + "unit label is cosmetic only, doesn't change the qty or cost math"}
                              className="w-16 border rounded px-1 py-1 text-[10px] text-gray-500 text-center">
                              {unitLabelOptions(fl.unitLabel).map((u) => <option key={u} value={u}>{u}</option>)}
                            </select>
                          </>
                        );
                      }
                      const stored = Number(fl.qty) || 0;
                      const patternsPerUnit = stored > 0 ? (1 / stored) : 0;
                      return (
                        <>
                          <span className="text-[10px] text-gray-400 whitespace-nowrap">1 {flower?.unit || "unit"} →</span>
                          <DraftInput type="number" min="0" step="1" value={fmtN(patternsPerUnit)} placeholder="N"
                            onCommit={(raw) => { const n = parseFloat(raw) || 0; setQty(n > 0 ? 1 / n : 0); }}
                            className="w-12 border rounded px-1 py-1 text-xs text-center" title={`Stored: ${stored.toFixed(3)} ${flower?.unit || ""}/pattern`} />
                          <select value={fl.unitLabel ?? "made"} onChange={(e) => setRow({ unitLabel: e.target.value })}
                            title="Unit label — cosmetic only, doesn't change the qty or cost math"
                            className="w-16 border rounded px-1 py-1 text-[10px] text-gray-500 text-center">
                            {unitLabelOptions(fl.unitLabel).map((u) => <option key={u} value={u}>{u}</option>)}
                          </select>
                        </>
                      );
                    })()}
                    <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), flowers: sdOf(p).flowers.filter((_, i) => i !== fi) } } }))}
                      className="text-red-400 hover:text-red-600 text-xs leading-none">×</button>
                  </div>
                );
              })}
              <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), flowers: [...sdOf(p).flowers, { flowerId: "", qty: 0 }] } } }))}
                className="text-xs text-indigo-500 hover:text-indigo-700 border border-dashed border-indigo-200 rounded px-2 py-0.5 w-full mt-1">+ flower</button>
              {/* Flowerist productivity — units one flowerist completes per dihari (8-hr shift)
                  for this size. Drives the Manpower Tier-1 flowerist headcount. */}
              <div className="mt-2">
                <label className="text-[10px] text-gray-500" title="Units one flowerist completes per dihari (8-hr shift) for this size. Used by Planning → Manpower (Tier 1) to compute flowerist headcount from the function's flower orders.">👷 1 flowerist / dihari</label>
                <div className="mt-1 flex items-center gap-1">
                  <DraftInput type="number" min="0" step="0.1" value={sizeData.unitsPerFlowerist ?? ""}
                    onCommit={(raw) => { const v = raw === "" ? undefined : (parseFloat(raw) || 0); mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), unitsPerFlowerist: v } } })); }}
                    placeholder="—"
                    className="flex-1 border rounded px-2 py-1 text-xs font-semibold text-blue-700 text-center" />
                  <span className="text-[9px] text-gray-400 w-12 truncate">{studioUnitLabel(pat?.unit ?? studioItem.unit) || "/unit"}</span>
                </div>
              </div>
              {/* Fixed extra cost (e.g. the pot/base/frame) added ON TOP of the flower cost, AFTER markup:
                  studio rate = flower cost × markup + extra. So a "Flower Pot Big" charges pot + flowers. */}
              <div className="mt-2">
                <label className="text-[10px] text-gray-500" title="Fixed extra cost for this size (pot / base / frame), added after markup: studio rate = flower cost × markup + extra.">➕ Extra cost (pot / base)</label>
                <div className="mt-1 flex items-center gap-1">
                  <span className="text-[9px] text-gray-400">₹</span>
                  <DraftInput type="number" min="0" value={sizeData.extraCost ?? ""} onCommit={(raw) => { const v = raw === "" ? undefined : (parseFloat(raw) || 0); mutatePattern(studioItem, (p) => ({ ...p, sizes: { ...p.sizes, [sz]: { ...sdOf(p), extraCost: v } } })); }} placeholder="0" className="flex-1 border rounded px-2 py-1 text-xs font-semibold text-amber-700 text-center" />
                </div>
              </div>
              {(() => {
                const cost = computePatternSizeCost(sizeData, settings.mandiCatalogue, inventory);
                if (cost === null) return <div className="mt-2 border-t border-dashed pt-2 text-[10px] text-gray-400 italic text-center">Empty — no cost</div>;
                const pat = flowerPatternsView.find((p) => (p.name || "").toLowerCase().trim() === (studioItem.name || "").toLowerCase().trim());
                const markup = effectiveMarkup(pat, settings);
                const extra = Number(sizeData.extraCost) || 0;
                const studioRate = Math.round(cost * markup) + extra;
                const unitLbl = studioUnitLabel(pat?.unit ?? studioItem.unit);
                // ── Where each rupee comes from ────────────────────────────────────────────────
                // Recipes are colour-agnostic by design (Tier 2.1): a row points at the PARENT
                // flower, and the parent's price is pinned by the Mandi panel to its CHEAPEST
                // variant. The salesperson picks the actual colour later in Deal Check → 🎨, which
                // overrides this base. That is all correct, but nothing here ever said so — so
                // editing a variant that isn't the cheapest left this number still and read as a
                // broken mandi→recipe sync. Spell out the basis instead of changing the maths.
                const basis = (sizeData.flowers || []).map((fl, bi) => {
                  if (fl?.invItemId) {
                    const item = (inventory || []).find((i) => i.id === fl.invItemId);
                    return { key: `i${bi}`, name: item?.name || "Inventory item", qty: Number(fl.qty) || 0,
                      price: item ? (Number(item.price ?? item.rentalCost) || 0) : 0, unit: item?.unit || "", variants: [] };
                  }
                  const res = resolveMandiFlower(fl?.flowerId, settings.mandiCatalogue);
                  const p = res?.parent;
                  return { key: `f${bi}`, name: p?.name || "— not in mandi —", qty: Number(fl.qty) || 0,
                    price: res ? res.price : 0, unit: p?.unit || "",
                    variants: (p?.colorVariants || []).filter((v) => (Number(v.currentPrice) || 0) > 0) };
                });
                const anyMultiVariant = basis.some((b) => b.variants.length > 1);
                return (
                  <div className="mt-2 border-t pt-2 space-y-0.5">
                    <div className="flex items-center justify-between text-[10px]"><span className="text-gray-500" title="Σ(qty × mandi price) for this size. For a flower with colour variants this is the base = cheapest variant.">💰 Mandi cost{anyMultiVariant ? " (base)" : ""}</span><span className="font-semibold text-gray-800">₹{cost.toLocaleString("en-IN", { maximumFractionDigits: 0 })}</span></div>
                    {/* Per-ingredient basis — which price was used, and for a multi-variant flower,
                        that it is the cheapest of N (tooltip lists every variant's price). */}
                    {basis.length > 0 && (
                      <div className="pl-1 space-y-0.5">
                        {basis.map((b) => (
                          <div key={b.key} className="flex items-start justify-between gap-1 text-[9px] text-gray-400 leading-tight">
                            <span className="truncate" title={b.name}>{b.name}</span>
                            <span className="whitespace-nowrap">
                              ×{b.qty % 1 === 0 ? b.qty : b.qty.toFixed(2)} @ ₹{b.price.toLocaleString("en-IN")}
                              {b.variants.length > 1 && (
                                <span className="text-amber-600 ml-1"
                                  title={`Base = cheapest of ${b.variants.length} variants:\n${b.variants.map((v) => `${v.name || "—"} ₹${Number(v.currentPrice) || 0}`).join("\n")}\n\nThe salesperson picks the colour in Studio Deal Check → 🎨, and that variant's price replaces this base.`}>
                                  ↓{b.variants.length}
                                </span>
                              )}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                    {extra > 0 && <div className="flex items-center justify-between text-[10px]"><span className="text-amber-700">➕ Extra (pot/base)</span><span className="font-semibold text-amber-700">₹{extra.toLocaleString("en-IN")}</span></div>}
                    <div className="flex items-center justify-between text-[10px]"><span className="text-emerald-700">→ Studio rate</span><span className="font-bold text-emerald-700">₹{studioRate.toLocaleString("en-IN")}<span className="text-[9px] text-emerald-600 font-normal ml-0.5">{unitLbl}</span></span></div>
                    <div className="text-[9px] text-gray-400 text-right italic">{markup}× markup{extra > 0 ? " + ₹" + extra : ""}</div>
                    {anyMultiVariant && (
                      <div className="mt-1 pt-1 border-t border-dashed text-[9px] text-amber-700 leading-snug">
                        ↓N = base is that flower's <strong>cheapest</strong> variant. Raising a costlier variant won't move this — the salesperson picks the colour in Deal Check → 🎨 and that sets the real rate.
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          );
        };
        const fmtSyncTime = (ts) => {
          if (!ts) return "never";
          const diff = Date.now() - ts;
          if (diff < 5000) return "just now";
          if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
          if (diff < 3600000) return `${Math.floor(diff / 60000)}m ago`;
          return new Date(ts).toLocaleString("en-IN", { dateStyle: "short", timeStyle: "short" });
        };

        // A recipe item IS its flowerPatterns entry — add/rename/delete act on it directly, no
        // Rate Card row involved.
        const addRecipeItem = (sub) => {
          if (!canEdit) return;
          const nm = (recipeAddForm.name || "").trim();
          if (!nm) { alert("Item needs a name"); return; }
          if (flowerPatternsView.some((p) => norm(p.name) === norm(nm))) { alert(`An item named "${nm}" already exists.`); return; }
          const fresh = { id: genFlowerPatternId(), name: nm, mode: "flat", sub, unit: recipeAddForm.unit || "pc", unitBasis: "per piece", sizes: { medium: { flowers: [], totalPieces: 0 } } };
          pushRecipe(fresh, true);
          setRecipeItemOpen((s) => ({ ...s, [fresh.id]: true }));
          setRecipeAddSub(null);
          setRecipeAddForm({ name: "", unit: "pc" });
        };
        const renameRecipeItem = (studioItem, newName) => {
          const nn = (newName || "").trim();
          if (!nn || nn === studioItem.name) { setRecipeRenameId(null); return; }
          if (flowerPatternsView.some((p) => p.id !== studioItem.id && norm(p.name) === norm(nn))) { alert(`An item named "${nn}" already exists.`); return; }
          const cur = freshRecipes().find((p) => p.id === studioItem.id);
          if (cur) pushRecipe({ ...cur, name: nn }, false);
          else updateRow("flower_patterns", studioItem.id, { name: nn }).catch(() => {});
          setRecipeRenameId(null);
        };
        const deleteRecipeItem = (studioItem) => {
          // Only an element directly linked to this recipe (its own patternId, or a kit's own
          // recipe add-on) gets the snapshot protection below — an inventory item priced by matching
          // this recipe's sub-category/name (the far more common path) isn't tracked by id at all, so
          // it just silently stops matching once this row is gone (falls to plain rental or whatever
          // other recipe still matches) with no warning. The confirm says so honestly rather than
          // promising blanket protection it can't actually give.
          if (!window.confirm(`Delete "${studioItem.name}" and its flower recipe? This cannot be undone. A Studio element explicitly linked to this recipe keeps its last known price and shows a ⚠ deleted warning in Build until swapped. An inventory item merely priced BY matching this recipe's sub-category/name gets no such warning — it will silently stop getting this recipe's blend price.`)) return;
          if (recipeOverlayRef.current[studioItem.id]) { const { [studioItem.id]: _gone, ...rest } = recipeOverlayRef.current; recipeOverlayRef.current = rest; setRecipeOverlayTick((t) => t + 1); }
          deleteRow("flower_patterns", studioItem.id).catch(() => {});
        };

        return (
          <div className="space-y-4">
            <div>
              <h4 className="font-semibold text-gray-800">🌺 Flower Pattern Matrix</h4>
              <p className="text-sm text-gray-500 mt-0.5">Recipes live directly here in IMS — add an item under a sub-category below, then edit the recipe (which flowers + how many).</p>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-xs text-emerald-800 font-semibold">🔒 Admin · Studio markup:</span>
                <input type="number" min="1" step="0.1" value={settings.defaultStudioMarkup ?? 3}
                  onChange={(e) => { const v = parseFloat(e.target.value) || 3; setSettings((s) => ({ ...s, defaultStudioMarkup: v })); }}
                  className="w-16 border border-emerald-300 rounded px-2 py-1 text-xs font-bold text-center text-emerald-900" />
                <span className="text-xs text-emerald-700">×</span>
              </div>
              <div className="flex items-center gap-2 border-l border-emerald-200 pl-3">
                <span className="text-xs text-emerald-800 font-semibold">🌸 Artificial mix:</span>
                <span className="text-xs text-emerald-700">₹</span>
                <input type="number" min="0" step="10" value={settings.artificialMixRatePerKg ?? 0}
                  onChange={(e) => { const v = parseFloat(e.target.value) || 0; setSettings((s) => ({ ...s, artificialMixRatePerKg: v })); }}
                  placeholder="0" className="w-20 border border-emerald-300 rounded px-2 py-1 text-xs font-bold text-center text-emerald-900" />
                <span className="text-xs text-emerald-700">/kg</span>
              </div>
              <div className="ml-auto flex items-center gap-2">
                <span className="text-[10px] text-emerald-600">Last sync: {fmtSyncTime(tier15LastSync)}</span>
                <button onClick={async () => { if (!canEdit || !syncRecipeRatesToStudio) return; const res = await syncRecipeRatesToStudio({ silent: false }); if (res?.error) alert(`Sync failed: ${res.error}`); else alert(`Synced to Studio: ${res?.updated || 0} updated, ${res?.cleared || 0} unlocked.`); }}
                  disabled={!!tier15Syncing || !canEdit} title={canEdit ? undefined : "View only — your access to Flowers doesn't include editing"} className={"text-xs px-3 py-1.5 rounded-lg font-semibold " + (tier15Syncing || !canEdit ? "bg-gray-300 text-gray-500" : "bg-emerald-600 hover:bg-emerald-700 text-white")}>
                  {tier15Syncing ? "⏳ Syncing…" : "📤 Sync to Studio"}
                </button>
              </div>
            </div>

            <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-3">
              <p className="text-xs font-semibold text-indigo-800 mb-2">Recipe-driven sub-categories <span className="font-normal text-indigo-600">— tick the Florals subs whose items use flower recipes for costing. Counts are live inventory stock.</span></p>
              {studioLoadingFlag && allFloralsSubcats.length === 0 && <p className="text-xs text-gray-400 italic">Loading from Studio…</p>}
              {!studioLoadingFlag && allFloralsSubcats.length === 0 && <p className="text-xs text-amber-600">No sub-categories are grouped under Florals yet — set that in Admin → Settings → 📂 Sub-Categories.</p>}
              {allFloralsSubcats.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {allFloralsSubcats.map((sub) => {
                    const on = recipeSubs.includes(sub);
                    const count = floralsInvBySub[squeezeKey(sub)]?.count ?? 0;
                    return (
                      <button key={sub} onClick={() => toggleSub(sub)} className={"text-xs px-2.5 py-1 rounded-full border transition-colors " + (on ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-600 border-gray-300 hover:border-indigo-400")}>
                        {on ? "✓ " : ""}{sub} <span className={on ? "opacity-80" : "text-gray-400"}>({count})</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {!studioLoadingFlag && sortedSubs.length === 0 && (
              <div className="text-center py-10 text-gray-400 text-sm border border-dashed rounded-xl">No patterns yet — tick a sub-category above to source patterns from Studio.</div>
            )}

            {sortedSubs.length > 0 && (
              <input value={recipeSubSearch} onChange={(e) => setRecipeSubSearch(e.target.value)} placeholder="🔍 Search sub-categories or recipes…"
                className="w-full border rounded-lg px-3 py-2 text-sm mb-1" />
            )}

            {(() => {
              const q = recipeSubSearch.trim().toLowerCase();
              // the search finds a sub-category by its name, or a recipe by its own name (then only the matching recipes show, opened)
              const itemHit = (it) => !!q && String(it?.name || "").toLowerCase().includes(q);
              const visibleSubs = q ? sortedSubs.filter((sub) => sub.toLowerCase().includes(q) || (groupedBySub[sub] || []).some(itemHit)) : sortedSubs;
              if (q && visibleSubs.length === 0) return <div className="text-center py-6 text-gray-400 text-xs italic">No sub-categories or recipes match "{recipeSubSearch}"</div>;
              return visibleSubs.map((sub) => {
              const byItem = !!q && !sub.toLowerCase().includes(q);
              const subOpen = recipeSubOpen[sub] ?? byItem;
              const toggleOpen = () => setRecipeSubOpen((s) => ({ ...s, [sub]: !(s[sub] ?? byItem) }));
              const isEmpty = groupedBySub[sub].length === 0;
              const isTracked = sub === "(uncategorized)" || recipeSubsTrimmed.has(sub);
              return (
              <div key={sub} className="space-y-2 border rounded-xl overflow-hidden">
                <div onClick={toggleOpen} className="flex items-center gap-2 px-3 py-2 bg-gray-50 cursor-pointer hover:bg-gray-100">
                  <span className="text-gray-400 text-xs w-3">{subOpen ? "▾" : "▸"}</span>
                  <h5 className="text-sm font-semibold text-gray-700">🌸 {sub}</h5>
                  <span className="text-xs text-gray-400">({groupedBySub[sub].length})</span>
                  {!isTracked && (
                    <span title="This sub-category isn't (or is no longer) a ticked Florals sub-category above — likely a rename/typo left these patterns behind. They're still fully live and searchable in Studio; delete the ones you don't want, or tick the sub-category above to keep tracking it."
                      className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-semibold">⚠ not tracked</span>
                  )}
                  <span className="ml-auto flex items-center gap-2">
                    {isEmpty && isTracked && sub !== "(uncategorized)" && (
                      <button onClick={(e) => { e.stopPropagation(); toggleSub(sub); }} title="Remove this empty group (untick it above) — nothing to delete since it has no recipes"
                        className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-red-200 text-red-500 hover:bg-red-50">🗑️ Remove empty group</button>
                    )}
                    <button onClick={(e) => { e.stopPropagation(); setRecipeAddSub(recipeAddSub === sub ? null : sub); setRecipeAddForm({ name: "", unit: "pc" }); if (!subOpen) toggleOpen(); }}
                      className="text-[11px] font-semibold px-2 py-1 rounded-lg border border-dashed border-indigo-300 text-indigo-600 hover:bg-indigo-50">+ Add Item</button>
                  </span>
                </div>
                {!subOpen ? null : (<div className="px-3 pb-3 space-y-2">
                {recipeAddSub === sub && (
                  <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex items-center gap-2 flex-wrap">
                    <input autoFocus value={recipeAddForm.name} onChange={(e) => setRecipeAddForm((f) => ({ ...f, name: e.target.value }))}
                      placeholder="New item name…" onKeyDown={(e) => { if (e.key === "Enter") addRecipeItem(sub); if (e.key === "Escape") setRecipeAddSub(null); }}
                      className="flex-1 min-w-[160px] border border-indigo-300 rounded-lg px-2 py-1.5 text-sm" />
                    <select value={recipeAddForm.unit} onChange={(e) => setRecipeAddForm((f) => ({ ...f, unit: e.target.value }))} className="border border-indigo-300 rounded-lg px-2 py-1.5 text-sm">
                      {RC_UNITS.map((u) => <option key={u.id} value={u.id}>{u.l}</option>)}
                    </select>
                    <button onClick={() => setRecipeAddSub(null)} className="text-xs px-3 py-1.5 rounded-lg bg-gray-100 text-gray-600">Cancel</button>
                    <button onClick={() => addRecipeItem(sub)} className="text-xs px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold">✓ Add</button>
                  </div>
                )}
                {groupedBySub[sub].filter((it) => !byItem || itemHit(it)).map((studioItem) => {
                  const pat = flowerPatternsView.find((p) => (p.name || "").toLowerCase().trim() === (studioItem.name || "").toLowerCase().trim());
                  const m = pat?.mode === "smb" ? "smb" : pat?.mode === "flat" ? "flat" : (studioItem.inhouseMode === "smb" ? "smb" : "flat");
                  const hasRecipe = !!pat && Object.values(pat.sizes || {}).some((sd) => (sd?.flowers || []).length > 0);
                  const itemOpen = recipeItemOpen[studioItem.id] ?? byItem;
                  const toggleItemOpen = () => setRecipeItemOpen((s) => ({ ...s, [studioItem.id]: !(s[studioItem.id] ?? byItem) }));
                  return (
                    <div key={studioItem.id} className="bg-white border rounded-xl overflow-hidden">
                      <div className="flex items-center gap-3 px-4 py-3 bg-gray-50 border-b flex-wrap">
                        <button onClick={toggleItemOpen} title={itemOpen ? "Collapse" : "Expand"} className="text-gray-400 hover:text-gray-600 text-xs w-3 flex-shrink-0">{itemOpen ? "▾" : "▸"}</button>
                        {recipeRenameId === studioItem.name ? (
                          <span className="flex items-center gap-1">
                            <input autoFocus value={recipeRenameVal} onChange={(e) => setRecipeRenameVal(e.target.value)}
                              onKeyDown={(e) => { if (e.key === "Enter") renameRecipeItem(studioItem, recipeRenameVal); if (e.key === "Escape") setRecipeRenameId(null); }}
                              className="border border-indigo-300 rounded px-2 py-0.5 text-sm font-semibold" />
                            <button onClick={() => renameRecipeItem(studioItem, recipeRenameVal)} title="Save" className="text-emerald-600 hover:text-emerald-800 text-xs">✓</button>
                            <button onClick={() => setRecipeRenameId(null)} title="Cancel" className="text-gray-400 hover:text-gray-600 text-xs">✕</button>
                          </span>
                        ) : (
                          <span className="flex items-center gap-1">
                            <span onClick={toggleItemOpen} title={itemOpen ? "Collapse" : "Expand"} className="text-sm font-semibold text-gray-800 cursor-pointer hover:text-indigo-600">{studioItem.name}</span>
                            <button onClick={(e) => { e.stopPropagation(); setRecipeRenameId(studioItem.name); setRecipeRenameVal(studioItem.name); }} title="Rename" className="text-gray-300 hover:text-indigo-500 text-xs">✏️</button>
                          </span>
                        )}
                        <div className="flex rounded-full overflow-hidden border border-gray-300">
                          {["flat", "smb"].map((mm) => (
                            <button key={mm} onClick={() => {
                              if (mm === m) return;
                              if (mm === "flat" && (pat?.sizes?.small?.flowers?.length > 0 || pat?.sizes?.big?.flowers?.length > 0)) {
                                if (!window.confirm("Switching to Flat will drop Small & Big recipes (keeps Medium only). Continue?")) return;
                              }
                              mutatePattern(studioItem, (p) => {
                                const np = { ...p, mode: mm };
                                if (mm === "smb") np.sizes = { ...(p.sizes || {}), small: p.sizes?.small || { flowers: [], totalPieces: 0 }, medium: p.sizes?.medium || { flowers: [], totalPieces: 0 }, big: p.sizes?.big || { flowers: [], totalPieces: 0 } };
                                else np.sizes = { medium: p.sizes?.medium || { flowers: [], totalPieces: 0 } };
                                return np;
                              });
                            }} className={"px-3 py-0.5 text-[10px] font-bold tracking-wide transition-colors " + (m === mm ? (mm === "smb" ? "bg-purple-600 text-white" : "bg-emerald-600 text-white") : "bg-white text-gray-500 hover:bg-gray-100")}>{mm === "flat" ? "FLAT" : "S/M/B"}</button>
                          ))}
                        </div>
                        <select value={pat?.unit ?? studioItem.unit ?? "pc"} onChange={(e) => mutatePattern(studioItem, (p) => ({ ...p, unit: e.target.value }))}
                          title="This recipe's own rate unit — overrides the Rate Card item's unit for how this recipe's cost is expressed"
                          className="text-[10px] px-2 py-0.5 rounded bg-gray-100 text-gray-600 font-mono border-none">
                          {RC_UNITS.map((u) => <option key={u.id} value={u.id}>{u.l}</option>)}
                        </select>
                        <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded-lg px-2 py-1">
                          <span className="text-[9px] text-emerald-800 font-semibold">Markup:</span>
                          <DraftInput type="number" min="0" step="0.1" value={pat?.studioMarkup ?? ""}
                            onCommit={(raw) => { const v = raw === "" ? undefined : (parseFloat(raw) || 0); mutatePattern(studioItem, (p) => { const np = { ...p }; if (v === undefined) delete np.studioMarkup; else np.studioMarkup = v; return np; }); }}
                            placeholder={String(settings.defaultStudioMarkup ?? 3)} className="w-12 border border-emerald-300 rounded px-1 py-0.5 text-[11px] font-bold text-center text-emerald-900" />
                          <span className="text-[9px] text-emerald-700">×</span>
                        </div>
                        <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, artificialIncluded: !p.artificialIncluded }))}
                          title="When on, the + flower picker in every size column also searches IMS inventory for artificial-flower items, added as a priced ingredient alongside mandi flowers"
                          className={"px-2 py-1 rounded-lg text-[10px] font-semibold border " + (pat?.artificialIncluded ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50")}>
                          🧵 Artificial included?
                        </button>
                        <button onClick={() => mutatePattern(studioItem, (p) => ({ ...p, taggable: p.taggable === false ? true : false }))}
                          title="When on (default), this recipe can be found and added directly from the + Add Element search, in Build and everywhere else it appears. Turn off for a recipe meant only as a sub-component of something else, never added on its own."
                          className={"px-2 py-1 rounded-lg text-[10px] font-semibold border " + (pat?.taggable !== false ? "bg-indigo-600 text-white border-indigo-600" : "bg-white text-gray-500 border-gray-300 hover:bg-gray-50")}>
                          🔍 Taggable
                        </button>
                        <span className="ml-auto flex items-center gap-2">
                          {!hasRecipe && <span className="text-[10px] text-amber-600 italic">Empty recipe</span>}
                          {hasRecipe && <span className="text-[10px] text-green-600">✓ Recipe set</span>}
                          <button onClick={() => deleteRecipeItem(studioItem)} title="Delete item + recipe" className="text-red-300 hover:text-red-600 text-xs">🗑️</button>
                        </span>
                      </div>
                      {itemOpen && (m === "smb" ? (
                        <div className="grid grid-cols-3 divide-x">
                          {renderSizeColumn(studioItem, "small", "Small", "🔹")}
                          {renderSizeColumn(studioItem, "medium", "Medium", "🔷")}
                          {renderSizeColumn(studioItem, "big", "Big", "🔵")}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1">{renderSizeColumn(studioItem, "medium", "Recipe", "🌼")}</div>
                      ))}
                    </div>
                  );
                })}
                </div>)}
              </div>
              );
              });
            })()}

            <div className="bg-pink-50 border border-pink-100 rounded-xl p-3 text-xs text-pink-800">
              <p className="font-semibold mb-1">💡 How patterns are used at function planning:</p>
              <p>Flower Head selects patterns + sizes + quantities for a function, then sets the artificial ratio %. System auto-calculates the real flower mandi shopping list at current prices and artificial kg needed. Pattern names match the Studio Rate Card exactly so Deal Check computes correctly.</p>
            </div>
          </div>
        );
      })()}
      {activePanel === "trussbatta" && trussInv && (() => {
        // Per-material truss inventory. Iron = the top-level trussInv (back-compat with all pricing
        // consumers). Pole/Aluminium = trussInv.materials[mat]. Batta is ALSO per-material now
        // (2026-11-01 owner ask — a Pole/Aluminium truss draws its wrap fabric from its own pool
        // instead of always sharing Iron's), falling back to Iron's batta independently of
        // pillars/beams until that material's own batta is configured (see trussInvForMaterial,
        // pricing.js). Liza stays genuinely shared across all materials — out of scope of that ask.
        const MAT_TABS = [{ k: "pole", l: "🪵 Pole" }, { k: "iron", l: "⛓️ Iron" }, { k: "aluminium", l: "⚙️ Aluminium" }];
        const isIron = trussMatTab === "iron";
        const TI = isIron ? trussInv : (trussInv.materials?.[trussMatTab] || {});
        const setTI = (updater) => {
          if (isIron) { setTrussInv(updater); return; }
          setTrussInv((ti) => ({ ...ti, materials: { ...(ti.materials || {}), [trussMatTab]: updater(ti.materials?.[trussMatTab] || {}) } }));
        };
        const matLabel = (MAT_TABS.find((m) => m.k === trussMatTab)?.l || "Iron").replace(/^\S+\s/, "");
        // Batta falls back to Iron's pool independently of pillars/beams (see trussInvForMaterial,
        // pricing.js, for the matching fallback used at quote time) — TI.batta is only ever set once
        // this material's own batta has actually been edited below.
        const battaInherited = !isIron && TI.batta == null;
        const battaTI = battaInherited ? trussInv.batta : TI.batta;
        const battaRate = battaInherited ? trussInv.rates?.battaRftRate : TI.rates?.battaRftRate;
        return (
        <div className="space-y-4">
          {canEdit && !canChangeRates && <AdminOnlyNote />}
          <RateHistory refreshKey={rateLogTick} keys={["pillarRftRate", "beamRftRate", "battaRftRate"]} />
          {/* ── Material tabs ── */}
          <div className="flex gap-2">
            {MAT_TABS.map((m) => (
              <button key={m.k} onClick={() => setTrussMatTab(m.k)} className={"px-5 py-2 rounded-xl text-sm font-semibold transition " + (trussMatTab === m.k ? "bg-indigo-600 text-white shadow" : "bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50")}>{m.l}</button>
            ))}
          </div>

          <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4">
            <div className="flex items-start gap-3">
              <span className="text-2xl">🏗️</span>
              <div className="flex-1">
                <p className="font-bold text-indigo-900">{matLabel} Truss Inventory · Batta{isIron ? " · Liza" : ""}</p>
                <p className="text-xs text-indigo-700 mt-0.5">Skeleton (pillars + beams) + batta wrap, per material. {isIron ? "Liza fabric is shared across all materials and configured here." : "Until this material's own batta is filled in below, its trusses draw from the Iron batta pool. Liza is shared — configure it in the Iron tab."} Rates start at ₹0 — fill in below.</p>
              </div>
            </div>
            <div className={"grid gap-3 mt-4 " + (isIron ? "grid-cols-4" : "grid-cols-3")}>
              <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-indigo-700">{Object.values(TI.pillars || {}).reduce((s, p) => s + (p.stock || 0), 0)}</div><div className="text-xs text-gray-500">Pillar pieces</div></div>
              <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-indigo-700">{Object.values(TI.beams || {}).reduce((s, b) => s + (b.stock || 0), 0)}</div><div className="text-xs text-gray-500">Beam pieces</div></div>
              <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-amber-700">{(battaTI?.stockRft || 0).toLocaleString("en-IN")}</div><div className="text-xs text-gray-500">Batta RFT pool{battaInherited && <span className="text-[9px] text-gray-400"> (from Iron)</span>}</div></div>
              {isIron && <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-rose-700">{(trussInv.liza?.stockKg || 0).toLocaleString("en-IN")}</div><div className="text-xs text-gray-500">Liza kg pool <span className="text-[9px] text-gray-400">(shared)</span></div></div>}
            </div>
          </div>

          {/* Pillars */}
          <div className="bg-white border border-indigo-100 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div><p className="font-bold text-indigo-800">🏛️ {matLabel} Pillars (load-bearing tops)</p><p className="text-xs text-gray-500">Standard heights 10/12/15 ft. Single piece, 0 joints.</p></div>
              <button onClick={() => { const sz = prompt("New pillar size (ft, e.g. 8 or 18):"); if (!sz) return; const key = String(parseInt(sz) || 0); if (!key || key === "0") { alert("Invalid size"); return; } if (TI.pillars?.[key]) { alert("Size already exists"); return; } setTI((ti) => ({ ...ti, pillars: { ...ti.pillars, [key]: { stock: 0, name: `Pillar ${key}ft` } } })); }} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium">+ Add Size</button>
            </div>
            {Object.keys(TI.pillars || {}).length === 0 ? (
              <div className="text-xs text-gray-500 italic border border-dashed border-indigo-200 rounded-xl p-4 text-center">No {matLabel} pillars yet — add sizes above. Until configured, {matLabel} trusses price using the Iron stock/rates.</div>
            ) : (
            <div className="overflow-hidden border border-indigo-100 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-indigo-50 text-xs text-indigo-700"><tr><th className="px-3 py-2 text-left font-medium">Size</th><th className="px-3 py-2 text-left font-medium">Display name</th><th className="px-3 py-2 text-center font-medium">Stock (pieces)</th><th className="px-3 py-2 text-right font-medium">Total RFT</th><th className="px-3 py-2 text-center font-medium w-12"></th></tr></thead>
                <tbody>
                  {Object.entries(TI.pillars || {}).sort(([a], [b]) => parseInt(b) - parseInt(a)).map(([size, p]) => {
                    const totalRft = (parseInt(size) || 0) * (p.stock || 0);
                    return (
                      <tr key={size} className="border-t border-indigo-50">
                        <td className="px-3 py-2 font-bold text-indigo-700">{size} ft</td>
                        <td className="px-3 py-2"><input type="text" value={p.name || ""} onChange={(e) => setTI((ti) => ({ ...ti, pillars: { ...ti.pillars, [size]: { ...p, name: e.target.value } } }))} className="w-full border border-indigo-200 rounded px-2 py-1 text-xs" /></td>
                        <td className="px-3 py-2 text-center"><input type="number" min="0" value={p.stock || 0} onChange={(e) => setTI((ti) => ({ ...ti, pillars: { ...ti.pillars, [size]: { ...p, stock: parseInt(e.target.value) || 0 } } }))} className="w-20 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                        <td className="px-3 py-2 text-right text-gray-500 text-xs">{totalRft.toLocaleString("en-IN")} ft</td>
                        <td className="px-3 py-2 text-center"><button onClick={() => { if (!confirm(`Delete ${size}ft pillar?`)) return; setTI((ti) => { const next = { ...ti.pillars }; delete next[size]; return { ...ti, pillars: next }; }); }} className="text-red-400 hover:text-red-600 text-xs">✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
            <div className="mt-3 bg-indigo-50 border border-indigo-100 rounded-xl p-3 flex items-center justify-between">
              <div><p className="text-sm font-bold text-indigo-800">💰 {matLabel} pillar rental rate</p><p className="text-xs text-indigo-600">Single rate for all pillar sizes (₹/RFT × height).</p></div>
              <div className="flex items-center gap-2"><span className="text-sm text-gray-700">₹</span><RateInput value={TI.rates?.pillarRftRate || 0} canChange={canChangeRates} onSave={(v) => saveRate(trussMatTab, "pillarRftRate", v)} ariaLabel={`${matLabel} pillar rental rate`} className="w-24 border border-indigo-300 rounded-lg px-3 py-1.5 text-sm font-bold text-indigo-700 text-center" /><span className="text-sm text-gray-700">/ RFT</span></div>
            </div>
          </div>

          {/* Beams */}
          <div className="bg-white border border-purple-100 rounded-2xl p-5">
            <div className="flex items-center justify-between mb-3">
              <div><p className="font-bold text-purple-800">🔗 {matLabel} Beams (horizontal spans)</p><p className="text-xs text-gray-500">Sizes 2/3/4/5/8/10/12/15 ft.</p></div>
              <button onClick={() => { const sz = prompt("New beam size (ft, e.g. 6 or 20):"); if (!sz) return; const key = String(parseInt(sz) || 0); if (!key || key === "0") { alert("Invalid size"); return; } if (TI.beams?.[key]) { alert("Size already exists"); return; } setTI((ti) => ({ ...ti, beams: { ...ti.beams, [key]: { stock: 0, name: `Beam ${key}ft` } } })); }} className="text-xs bg-purple-600 hover:bg-purple-700 text-white px-3 py-1.5 rounded-lg font-medium">+ Add Size</button>
            </div>
            {Object.keys(TI.beams || {}).length === 0 ? (
              <div className="text-xs text-gray-500 italic border border-dashed border-purple-200 rounded-xl p-4 text-center">No {matLabel} beams yet — add sizes above.</div>
            ) : (
            <div className="overflow-hidden border border-purple-100 rounded-xl">
              <table className="w-full text-sm">
                <thead className="bg-purple-50 text-xs text-purple-700"><tr><th className="px-3 py-2 text-left font-medium">Size</th><th className="px-3 py-2 text-left font-medium">Display name</th><th className="px-3 py-2 text-center font-medium">Stock (pieces)</th><th className="px-3 py-2 text-right font-medium">Total RFT</th><th className="px-3 py-2 text-center font-medium w-12"></th></tr></thead>
                <tbody>
                  {Object.entries(TI.beams || {}).sort(([a], [b]) => parseInt(b) - parseInt(a)).map(([size, b]) => {
                    const totalRft = (parseInt(size) || 0) * (b.stock || 0);
                    const isScarce = (b.stock || 0) < 10;
                    return (
                      <tr key={size} className="border-t border-purple-50">
                        <td className="px-3 py-2 font-bold text-purple-700">{size} ft{isScarce && <span className="ml-1 text-amber-500" title="Low stock">⚠️</span>}</td>
                        <td className="px-3 py-2"><input type="text" value={b.name || ""} onChange={(e) => setTI((ti) => ({ ...ti, beams: { ...ti.beams, [size]: { ...b, name: e.target.value } } }))} className="w-full border border-purple-200 rounded px-2 py-1 text-xs" /></td>
                        <td className="px-3 py-2 text-center"><input type="number" min="0" value={b.stock || 0} onChange={(e) => setTI((ti) => ({ ...ti, beams: { ...ti.beams, [size]: { ...b, stock: parseInt(e.target.value) || 0 } } }))} className="w-20 border border-purple-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                        <td className="px-3 py-2 text-right text-gray-500 text-xs">{totalRft.toLocaleString("en-IN")} ft</td>
                        <td className="px-3 py-2 text-center"><button onClick={() => { if (!confirm(`Delete ${size}ft beam?`)) return; setTI((ti) => { const next = { ...ti.beams }; delete next[size]; return { ...ti, beams: next }; }); }} className="text-red-400 hover:text-red-600 text-xs">✕</button></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            )}
            <div className="mt-3 bg-purple-50 border border-purple-100 rounded-xl p-3 flex items-center justify-between">
              <div><p className="text-sm font-bold text-purple-800">💰 {matLabel} beam rental rate</p><p className="text-xs text-purple-600">Single rate for all beam sizes (₹/RFT × length).</p></div>
              <div className="flex items-center gap-2"><span className="text-sm text-gray-700">₹</span><RateInput value={TI.rates?.beamRftRate || 0} canChange={canChangeRates} onSave={(v) => saveRate(trussMatTab, "beamRftRate", v)} ariaLabel={`${matLabel} beam rental rate`} className="w-24 border border-purple-300 rounded-lg px-3 py-1.5 text-sm font-bold text-purple-700 text-center" /><span className="text-sm text-gray-700">/ RFT</span></div>
            </div>
          </div>

          {/* Batta — per-material now (2026-11-01). Pole/Aluminium show the inherited Iron pool
              until their first edit here, at which point setTI seeds the new material-specific
              batta from whatever was showing (battaTI) rather than from empty. */}
          <div className="bg-white border border-amber-100 rounded-2xl p-5">
            <div className="mb-3"><p className="font-bold text-amber-800">🧵 {matLabel} Batta (truss wrap) {battaInherited && <span className="text-[10px] font-normal text-gray-400">· inherited from Iron until edited here</span>}</p><p className="text-xs text-gray-500">Bulk RFT pool — ops cuts to needed length. Wraps every pillar + beam.</p></div>
            <div className="grid md:grid-cols-3 gap-3">
              <div><label className="text-xs text-gray-600 font-medium">Total stock (RFT)</label><input type="number" min="0" value={battaTI?.stockRft || 0} onChange={(e) => setTI((ti) => ({ ...ti, batta: { ...(ti.batta || battaTI || {}), stockRft: parseInt(e.target.value) || 0 } }))} className="mt-1 w-full border border-amber-200 rounded-lg px-3 py-2 text-sm font-bold text-amber-700 text-center" /></div>
              <div><label className="text-xs text-gray-600 font-medium">Rental rate (₹/RFT)</label><RateInput value={battaRate || 0} canChange={canChangeRates} onSave={(v) => saveRate(trussMatTab, "battaRftRate", v)} ariaLabel="Batta rental rate" className="mt-1 w-full border border-amber-200 rounded-lg px-3 py-2 text-sm font-bold text-amber-700 text-center" /></div>
              <div><label className="text-xs text-gray-600 font-medium">Precautionary buffer (%)</label><input type="number" min="0" max="50" value={battaTI?.bufferPct ?? 10} onChange={(e) => setTI((ti) => ({ ...ti, batta: { ...(ti.batta || battaTI || {}), bufferPct: parseInt(e.target.value) || 0 } }))} className="mt-1 w-full border border-amber-200 rounded-lg px-3 py-2 text-sm font-bold text-amber-700 text-center" /></div>
            </div>
          </div>

          {/* Engineering settings */}
          <div className="bg-white border border-gray-200 rounded-2xl p-5">
            <p className="font-bold text-gray-800 mb-1">⚙️ {matLabel} engineering settings</p>
            <p className="text-xs text-gray-500 mb-4">Layer 1 topology rules. Change only if engineering practice changes.</p>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div><label className="text-xs text-gray-600 font-medium">Pillar width (ft)</label><input type="number" step="0.05" min="0" value={TI.settings?.pillarWidthFt || 0.75} onChange={(e) => setTI((ti) => ({ ...ti, settings: { ...ti.settings, pillarWidthFt: parseFloat(e.target.value) || 0.75 } }))} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-bold text-gray-700 text-center" /></div>
              <div><label className="text-xs text-gray-600 font-medium">Max span (ft)</label><input type="number" min="1" value={TI.settings?.maxSpanFt || 30} onChange={(e) => setTI((ti) => ({ ...ti, settings: { ...ti.settings, maxSpanFt: parseInt(e.target.value) || 30 } }))} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-bold text-gray-700 text-center" /></div>
              <div><label className="text-xs text-gray-600 font-medium">Default back depth (ft)</label><input type="number" min="1" value={TI.settings?.defaultBackDepthFt || 4} onChange={(e) => setTI((ti) => ({ ...ti, settings: { ...ti.settings, defaultBackDepthFt: parseInt(e.target.value) || 4 } }))} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-bold text-gray-700 text-center" /></div>
              <div><label className="text-xs text-gray-600 font-medium">Default truss type</label>
                <select value={TI.settings?.untaggedFallback || "half_box"} onChange={(e) => setTI((ti) => ({ ...ti, settings: { ...ti.settings, untaggedFallback: e.target.value } }))} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm font-bold text-gray-700">
                  <option value="u_only">🟢 U Truss (cheapest)</option>
                  <option value="half_box">🟡 Half Box (recommended)</option>
                  <option value="full_box">🔴 Full Box (overpriced safety)</option>
                </select>
              </div>
            </div>
          </div>
        </div>
        );
      })()}
      {activePanel === "platformconfig" && trussInv && (() => {
        // Deal Check cost now bills off this catalogue's stock-weighted ₹/sqft, blended across every
        // row here regardless of material (platformAvgRatePerSqft, platformEngine.js) — a zone still
        // just reads its own plH/floorDims for sqft, same as before this screen existed. Manpower and
        // transport don't read this catalogue at all yet.
        //
        // Platform material is each row's OWN `material` field (Wood/Iron) — a completely different
        // axis from a zone's TRUSS material (iron/pole/aluminium), and unrelated to trussMatTab
        // (confirmed bug closed 2026-11-05: this used to reuse trussMatTab/MAT_TABS and
        // trussInv.materials[mat].platforms, a structure platforms never actually populate — every
        // real platform row lives in the one flat trussInv.platforms array below). Tabs here are for
        // editing convenience only: nothing is deleted or restructured, every row stays in that one
        // array, just filtered by its own material per tab.
        const PLATFORM_MAT_TABS = [{ k: "wood", l: "🪵 Wood" }, { k: "iron", l: "⛓️ Iron" }];
        const matLabel = PLATFORM_MATERIAL_LABEL[platformMatTab];
        const allPlatforms = Array.isArray(trussInv.platforms) ? trussInv.platforms : [];
        const platforms = allPlatforms.filter((r) => platformMaterialOf(r) === platformMatTab);
        const updRow = (id, patch) => setTrussInv((ti) => ({ ...ti, platforms: (Array.isArray(ti.platforms) ? ti.platforms : []).map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
        const addRow = () => setTrussInv((ti) => ({ ...ti, platforms: [...(Array.isArray(ti.platforms) ? ti.platforms : []), { id: "plat_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), label: "", material: matLabel, lengthFt: 8, widthFt: 4, thicknessIn: 4, stock: 0, ratePerSqft: 0 }] }));
        const delRow = async (id, label) => {
          if (!(await confirm({ title: `Remove ${label ? `"${label}"` : "this platform"}?`, body: "It will no longer count towards platform stock." }))) return;
          setTrussInv((ti) => ({ ...ti, platforms: (Array.isArray(ti.platforms) ? ti.platforms : []).filter((r) => r.id !== id) }));
        };
        const totalPieces = platforms.reduce((s, r) => s + (Number(r.stock) || 0), 0);
        const totalSqft = platforms.reduce((s, r) => s + (Number(r.lengthFt) || 0) * (Number(r.widthFt) || 0) * (Number(r.stock) || 0), 0);
        const allSqft = allPlatforms.reduce((s, r) => s + (Number(r.lengthFt) || 0) * (Number(r.widthFt) || 0) * (Number(r.stock) || 0), 0);
        return (
          <div className="space-y-4">
            {/* ── Material tabs — the platform's OWN Wood/Iron, independent of Truss & Batta Config's pole/iron/aluminium tabs ── */}
            <div className="flex gap-2">
              {PLATFORM_MAT_TABS.map((m) => (
                <button key={m.k} onClick={() => setPlatformMatTab(m.k)} className={"px-5 py-2 rounded-xl text-sm font-semibold transition " + (platformMatTab === m.k ? "bg-indigo-600 text-white shadow" : "bg-white border border-indigo-200 text-indigo-700 hover:bg-indigo-50")}>{m.l}</button>
              ))}
            </div>
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4">
              <div className="flex items-start gap-3">
                <span className="text-2xl">🛏️</span>
                <div className="flex-1">
                  <p className="font-bold text-indigo-900">{matLabel} Platform Inventory</p>
                  <p className="text-xs text-indigo-700 mt-0.5">Each platform module's own dimensions, stock, and rental rate — one catalogue instead of typing these per zone. Booking checks Wood + Iron as one combined pool ({allSqft.toLocaleString("en-IN")} sqft total) — see the Structure Planning dashboard.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 mt-4">
                <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-indigo-700">{totalPieces}</div><div className="text-xs text-gray-500">Platform pieces</div></div>
                <div className="bg-white rounded-xl p-3 text-center"><div className="text-2xl font-bold text-indigo-700">{totalSqft.toLocaleString("en-IN")}</div><div className="text-xs text-gray-500">Total sqft</div></div>
              </div>
            </div>

            <div className="bg-white border border-indigo-100 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-3">
                <div><p className="font-bold text-indigo-800">🛏️ {matLabel} Platforms</p><p className="text-xs text-gray-500">Dimensions × stock give each row's own sqft, used for the total above.</p></div>
                <button onClick={addRow} className="text-xs bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 rounded-lg font-medium">+ Add Platform</button>
              </div>
              {platforms.length === 0 ? (
                <div className="text-xs text-gray-500 italic border border-dashed border-indigo-200 rounded-xl p-4 text-center">No {matLabel.toLowerCase()} platforms configured yet — add one above.</div>
              ) : (
                <div className="overflow-x-auto border border-indigo-100 rounded-xl">
                  <table className="w-full text-sm min-w-[860px]">
                    <thead className="bg-indigo-50 text-xs text-indigo-700">
                      <tr>
                        <th className="px-3 py-2 text-left font-medium">Label</th>
                        <th className="px-3 py-2 text-left font-medium">Material</th>
                        <th className="px-3 py-2 text-center font-medium">Length (ft)</th>
                        <th className="px-3 py-2 text-center font-medium">Width (ft)</th>
                        <th className="px-3 py-2 text-center font-medium">Thickness (in)</th>
                        <th className="px-3 py-2 text-center font-medium">Sqft / piece</th>
                        <th className="px-3 py-2 text-center font-medium">Stock (pieces)</th>
                        <th className="px-3 py-2 text-right font-medium">Total sqft</th>
                        <th className="px-3 py-2 text-right font-medium">Rate (₹/sqft)</th>
                        <th className="px-3 py-2 text-center font-medium w-12"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {platforms.map((r) => {
                        const sqftPerPiece = (Number(r.lengthFt) || 0) * (Number(r.widthFt) || 0);
                        const rowTotalSqft = sqftPerPiece * (Number(r.stock) || 0);
                        return (
                          <tr key={r.id} className="border-t border-indigo-50">
                            <td className="px-3 py-2"><input type="text" placeholder="e.g. 8×4 Deck" value={r.label || ""} onChange={(e) => updRow(r.id, { label: e.target.value })} className="w-40 border border-indigo-200 rounded px-2 py-1 text-xs" /></td>
                            <td className="px-3 py-2">
                              <select value={PLATFORM_MATERIAL_LABEL[platformMaterialOf(r)]} onChange={(e) => updRow(r.id, { material: e.target.value })} className="w-24 border border-indigo-200 rounded px-2 py-1 text-xs">
                                {PLATFORM_MAT_TABS.map((m) => <option key={m.k} value={PLATFORM_MATERIAL_LABEL[m.k]}>{PLATFORM_MATERIAL_LABEL[m.k]}</option>)}
                              </select>
                            </td>
                            <td className="px-3 py-2 text-center"><input type="number" min="0" step="0.5" value={r.lengthFt ?? 0} onChange={(e) => updRow(r.id, { lengthFt: parseFloat(e.target.value) || 0 })} className="w-20 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                            <td className="px-3 py-2 text-center"><input type="number" min="0" step="0.5" value={r.widthFt ?? 0} onChange={(e) => updRow(r.id, { widthFt: parseFloat(e.target.value) || 0 })} className="w-20 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                            <td className="px-3 py-2 text-center"><input type="number" min="0" step="0.5" value={r.thicknessIn ?? 0} onChange={(e) => updRow(r.id, { thicknessIn: parseFloat(e.target.value) || 0 })} className="w-20 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                            <td className="px-3 py-2 text-center text-gray-500">{sqftPerPiece.toLocaleString("en-IN")}</td>
                            <td className="px-3 py-2 text-center"><input type="number" min="0" value={r.stock || 0} onChange={(e) => updRow(r.id, { stock: parseInt(e.target.value) || 0 })} className="w-20 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                            <td className="px-3 py-2 text-right text-gray-500">{rowTotalSqft.toLocaleString("en-IN")}</td>
                            <td className="px-3 py-2 text-right"><input type="number" min="0" value={r.ratePerSqft || 0} onChange={(e) => updRow(r.id, { ratePerSqft: parseFloat(e.target.value) || 0 })} className="w-24 border border-indigo-200 rounded px-2 py-1 text-sm text-center font-bold" /></td>
                            <td className="px-3 py-2 text-center"><button onClick={() => delRow(r.id, r.label)} className="text-red-400 hover:text-red-600 text-xs">✕</button></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            <PlatformRiserConfig trussInv={trussInv} setTrussInv={setTrussInv} inventory={inventory} canEdit={canEdit} />
            <StructureFloorConfig trussInv={trussInv} setTrussInv={setTrussInv} inventory={inventory} canEdit={canEdit} />
          </div>
        );
      })()}
      {activePanel === "fabricstock" && trussInv && (() => {
        const colourCat = (settings.colourCatalogue || []).map((c) => c.name);
        const rates = trussInv.rates || {};
        // Owner ask 2026-11-26/27: a department head updates the stock QUANTITIES (Old / New kg or pcs), each colour's reference PHOTO,
        // adds / names / removes colours and deletes rows; the In Build switch, the Liza kg conversion factors and the rates are Admin only.
        const fabAdmin = canEdit && ratesAdmin;
        const setTrussInvAdmin = fabAdmin ? setTrussInv : () => {};
        // The row is found by its colour in whichever copy the change is applied to (the save applies it to the database's row as it is now,
        // where another device may have added or removed a colour) - by position only when the colour is not there.
        // The fresh row's own place when it is still the same colour (two rows can share a colour - a new "+ Add Colour" row, say - and the
        // first match would be the wrong one); else the first row of that colour; a blank-colour row only at its own place, and only while it
        // is still blank there (review 2026-11-27: deleting a blank row removed another device's row with stock).
        const ck = (c) => String(c || "").trim().toLowerCase();
        const freshIndexOf = (rows, idx, wasColour) => {
          const w = ck(wasColour);
          if (rows[idx] && ck(rows[idx].colour) === w) return idx;
          if (!w) return -1;
          return rows.findIndex((r) => ck(r?.colour) === w);
        };
        const updateStock = (which, idx, key, val) => {
          const wasColour = (Array.isArray(trussInv[which]) ? trussInv[which] : [])[idx]?.colour;
          ((key === "grade" || key === "hex") ? setTrussInvAdmin : setTrussInv)((ti) => {
            const next = [...(ti[which] || [])];
            const j = freshIndexOf(next, idx, wasColour);
            if (j < 0 || !next[j]) return ti;
            next[j] = { ...next[j], [key]: (key === "colour" || key === "grade" || key === "hex" || key === "photo") ? val : (parseFloat(val) || 0) };
            return { ...ti, [which]: next };
          });
        };
        // a new row takes the first catalogue colour this fabric does not have yet (never a second row of an existing colour); blank when all are in
        const addStockRow = (which, qtyField) => setTrussInv((ti) => {
          const rows = Array.isArray(ti[which]) ? ti[which] : [];
          const free = colourCat.find((c) => !rows.some((r) => ck(r?.colour) === ck(c)));
          return { ...ti, [which]: [...rows, { colour: free || "", [qtyField]: 0, [`${qtyField}New`]: 0 }] };
        });
        // One colour into all three fabrics at once: Liza (kg), Wall Masking and Velvet Curtains (pieces) share the same colour list, so a colour picked here
        // gets a row (0 old / 0 new) in each table that does not have it yet, with the reference photo of whichever table already has it.
        const FABRIC_TABLES = [["lizaStock", "stockKg"], ["maskingStock", "stockPieces"], ["curtainStock", "stockPieces"]];
        const sameColour = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
        const hasColour = (which, name) => (Array.isArray(trussInv[which]) ? trussInv[which] : []).some((r) => sameColour(r.colour, name));
        const inAllThree = (name) => FABRIC_TABLES.every(([which]) => hasColour(which, name));
        const addColourToAll = (rawName) => {
          const typed = String(rawName || "").trim();
          if (!typed) return;
          // Matches an existing Colour Catalogue entry -> snap to its spelling; otherwise this is a
          // brand-new fabric colour, used as typed (fabric colours aren't limited to the catalogue).
          const name = catalogueColour(typed, colourCat) || typed;
          setTrussInv((ti) => {
            const photo = FABRIC_TABLES.map(([w]) => (ti[w] || []).find((r) => sameColour(r.colour, name) && r.photo)?.photo).find(Boolean);
            const next = { ...ti };
            FABRIC_TABLES.forEach(([which, qtyField]) => {
              const rows = Array.isArray(ti[which]) ? ti[which] : [];
              if (rows.some((r) => sameColour(r.colour, name))) return;
              next[which] = [...rows, { colour: name, [qtyField]: 0, [`${qtyField}New`]: 0, ...(photo ? { photo } : {}) }];
            });
            return next;
          });
        };
        // Tapping a colour that is already in all three takes it out of all three again. Rows that hold stock are not dropped silently.
        const removeColourFromAll = async (name) => {
          const holding = FABRIC_TABLES.flatMap(([which, qtyField]) => (trussInv[which] || []).filter((r) => sameColour(r.colour, name) && ((Number(r[qtyField]) || 0) + (Number(r[`${qtyField}New`]) || 0)) > 0));
          if (holding.length && !(await confirm({ title: `Remove ${name} from all three fabrics?`, body: `${holding.length === 1 ? "One of its rows still holds" : "Some of its rows still hold"} stock; that stock will be gone from the count.` }))) return;
          setTrussInv((ti) => {
            const next = { ...ti };
            FABRIC_TABLES.forEach(([which]) => { next[which] = (ti[which] || []).filter((r) => !sameColour(r.colour, name)); });
            return next;
          });
        };
        // A department head can delete a stock row too (owner ask 2026-11-27) - always asked first. The row is found by its colour in the
        // row as it is in the database when the save runs (another device may have added or removed one), by position only for a blank one.
        const removeStockRow = async (which, idx) => {
          if (!canEdit) return;
          if (!(await confirm({ title: "Delete this stock row?", body: "Its stock will no longer be counted. This cannot be undone.", confirmLabel: "Yes, delete", cancelLabel: "No" }))) return;
          const wasColour = (Array.isArray(trussInv[which]) ? trussInv[which] : [])[idx]?.colour;
          setTrussInv((ti) => {
            const rows = Array.isArray(ti[which]) ? ti[which] : [];
            const at = freshIndexOf(rows, idx, wasColour);
            if (at < 0 || !rows[at]) return ti;
            return { ...ti, [which]: rows.filter((_, j) => j !== at) };
          });
        };
        // No more fresh-purchase-price / markup-% pair (2026-10-15): the salesperson now picks Old or
        // New fabric explicitly per truss (StudioBuild.jsx's Fabric toggle) and it bills flat at that
        // tier's own rental rate — New IS the "had to source this some other way" rate, so a separate
        // third purchase/markup tier was redundant on top of it.
        const renderFabric = (title, emoji, themeColor, which, qtyField, qtyLabel, rentalKey, rentalKeyNew) => {
          const stock = Array.isArray(trussInv[which]) ? trussInv[which] : [];
          // Smart search over the colour names (same matcher as Build's Fabric Palette): order-free, case- and punctuation-free, so "gold rose" finds "Rose Gold dark".
          const q = (fabricSearch[which] || "").trim();
          const matchCount = q ? stock.filter((r) => paletteMatches(r.colour, q)).length : stock.length;
          return (
            <div className={`bg-${themeColor}-50 border border-${themeColor}-200 rounded-2xl p-5 space-y-3`}>
              <div><p className={`font-bold text-${themeColor}-900`}>{emoji} {title}</p><p className={`text-xs text-${themeColor}-700 mt-0.5`}>Per-colour Old + New stock quantities + their two rental rates. Update the live quantities after each washing cycle.</p></div>
              <div className={`bg-white border border-${themeColor}-100 rounded-lg p-3 grid grid-cols-2 gap-3`}>
                <div><label className="text-xs text-gray-600">Old-stock rental (₹/{qtyLabel})</label><RateInput value={rates[rentalKey] || 0} canChange={canChangeRates} onSave={(v) => saveRate(null, rentalKey, v)} ariaLabel={`${title} old-stock rental`} className={"mt-1 w-full border rounded px-2 py-1 text-sm font-bold " + (!(Number(rates[rentalKey]) > 0) ? "border-red-300 text-red-700" : "border-gray-200")} />{!(Number(rates[rentalKey]) > 0) && <p className="text-[10px] font-semibold text-red-600 mt-0.5">{"₹0 - Old fabric is billed at nothing"}</p>}<p className="text-[10px] text-gray-400 mt-0.5">Default — what the guest build bills unless New is picked</p></div>
                <div><label className={`text-xs text-${themeColor}-700 font-medium`}>New-stock rental (₹/{qtyLabel})</label><RateInput value={rates[rentalKeyNew] || 0} canChange={canChangeRates} onSave={(v) => saveRate(null, rentalKeyNew, v)} ariaLabel={`${title} new-stock rental`} className={`mt-1 w-full border border-${themeColor}-300 rounded px-2 py-1 text-sm font-bold text-${themeColor}-800`} /><p className="text-[10px] text-gray-400 mt-0.5">Premium — billed when the salesperson picks New for this truss</p></div>
              </div>
              <p className={`text-[10px] text-${themeColor}-600`}>Old stock is billed first: once a colour's Old stock on that date is used up (after other deals that day), the rest bills at the New rate - in Build's guest price and Deal Check alike. A truss the salesperson marks New bills at the New rate in full.</p>
              <div className={`bg-white border border-${themeColor}-100 rounded-lg overflow-hidden`}>
                <div className={`flex items-center justify-between px-3 py-2 bg-${themeColor}-100`}>
                  <p className={`text-xs font-bold text-${themeColor}-800 shrink-0`}>Per-colour Stock{q && <span className="ml-1.5 font-medium text-gray-500">{matchCount} of {stock.length}</span>}</p>
                  {stock.length > 0 && (
                    <div className="relative flex-1 min-w-0 max-w-xs mx-3">
                      <input type="search" value={fabricSearch[which] || ""} onChange={(e) => setFabricSearch((p) => ({ ...p, [which]: e.target.value }))} placeholder="Search colours…" aria-label={`Search ${title} colours`}
                        className={`w-full border border-${themeColor}-200 rounded-lg bg-white pl-7 pr-2 py-1 text-xs placeholder:text-gray-400`} />
                      <span aria-hidden="true" className="absolute left-2 top-1/2 -translate-y-1/2 text-[11px] text-gray-400">🔍</span>
                    </div>
                  )}
                  {canEdit && <button onClick={() => addStockRow(which, qtyField)} className={`text-xs bg-${themeColor}-600 hover:bg-${themeColor}-700 text-white px-2.5 py-1 rounded font-medium`}>+ Add Colour</button>}
                </div>
                {stock.length === 0 ? (
                  <div className="px-3 py-4 text-xs text-gray-400 italic text-center">No colours added yet. Tap + Add Colour to start.</div>
                ) : (
                  // Fixed-width columns (Photo/Old/New/Total/delete) plus a flexible Colour name
                  // input used to all get crushed toward 0 on a phone-width `w-full` table — the
                  // Colour text input in particular shrank to showing a single letter, with no way
                  // to actually type a name. Scrolling sideways on a min-width table (same fix as
                  // the Floral mandi shopping list) keeps every column a real, usable size instead.
                  <div className="overflow-x-auto">
                  <table className="w-full text-xs min-w-[620px]">
                    <datalist id={`${which}-colours`}>{colourCat.map((cn) => <option key={cn} value={cn} />)}</datalist>
                    <thead className="text-gray-500"><tr><th className="px-2 py-1.5 text-left w-14">Photo</th><th className="px-2 py-1.5 text-left">Colour</th><th className="px-2 py-1.5 text-center w-20" title="Off = this colour is not offered for this fabric in Build's Fabric Palette">In Build</th><th className="px-2 py-1.5 text-center w-20">Old ({qtyLabel})</th><th className={`px-2 py-1.5 text-center text-${themeColor}-700 w-20`}>New ({qtyLabel})</th><th className="px-2 py-1.5 text-center w-16">Total</th><th className="px-2 py-1.5 w-10"></th></tr></thead>
                    <tbody>
                      {q && matchCount === 0 && <tr><td colSpan={7} className="px-3 py-4 text-center text-xs text-gray-400 italic">No colour matches "{q}"</td></tr>}
                      {stock.map((row, i) => {
                        if (q && !paletteMatches(row.colour, q)) return null;
                        const oldQ = Number(row[qtyField]) || 0;
                        const newQ = Number(row[`${qtyField}New`]) || 0;
                        const photoKey = `${which}:${i}`;
                        const photoUploading = !!fabricPhotoUploading[photoKey];
                        return (
                          <tr key={`${which}-${i}`} className={`border-t border-${themeColor}-50`}>
                            {/* A reference photo of the actual material — Build's own Fabric Palette
                                picker shows this next to the colour name, so a salesperson picks off
                                what the fabric really looks like instead of a generic colour swatch.
                                "+" opens a tiny Camera/Gallery menu rather than a bare file input —
                                on mobile, a plain <input type=file> with no `capture` attribute isn't
                                a reliable way to offer BOTH; `capture="environment"` forces the camera
                                straight open, so Camera and Gallery need their own separate inputs
                                (same two-option pattern InventoryTab's photo-scan already uses). */}
                            <td className="px-2 py-1.5 relative">
                              {(() => {
                                const onPick = async (file) => {
                                  if (!file || !canEdit) return;
                                  setFabricPhotoMenuOpen(null);
                                  setFabricPhotoUploading((prev) => ({ ...prev, [photoKey]: true }));
                                  try {
                                    const compressed = await compressImageForUpload(file);
                                    const url = await uploadToStorage(compressed, STORAGE_FOLDERS.INVENTORY);
                                    updateStock(which, i, "photo", url);
                                  } catch (err) { alert("Photo upload failed: " + (err?.message || err)); }
                                  finally { setFabricPhotoUploading((prev) => { const np = { ...prev }; delete np[photoKey]; return np; }); }
                                };
                                // A 36px swatch is too small to judge a fabric colour by - enlarge it on hover. `position: fixed`
                                // at a hand-tracked viewport coordinate (not `absolute`) because the table's own row-scroller
                                // (`overflow-x-auto` - which forces overflow-y to clip too, not just x) and the card around it
                                // (`overflow-hidden`) would otherwise cut the preview off against the first/last row or a
                                // one-colour search result. Clamped so it never runs off the right or bottom of the window.
                                const PREVIEW = 160;
                                const showPreview = (e) => {
                                  if (!row.photo) return;
                                  const r = e.currentTarget.getBoundingClientRect();
                                  let left = r.right + 8;
                                  if (left + PREVIEW > window.innerWidth) left = Math.max(8, r.left - PREVIEW - 8);
                                  const top = Math.min(Math.max(r.top + r.height / 2 - PREVIEW / 2, 8), window.innerHeight - PREVIEW - 8);
                                  setFabricPhotoPreview({ key: photoKey, src: row.photo, left, top });
                                };
                                const hidePreview = () => setFabricPhotoPreview((p) => (p?.key === photoKey ? null : p));
                                return (
                                  <>
                                    <button type="button"
                                      onClick={() => { if (!canEdit) return; setFabricPhotoMenuOpen((k) => k === photoKey ? null : photoKey); hidePreview(); }}
                                      onMouseEnter={showPreview} onMouseLeave={hidePreview}
                                      className="block cursor-pointer">
                                      {row.photo ? <img src={thumbUrl(row.photo, 36)} loading="lazy" decoding="async" alt={row.colour} className="w-9 h-9 rounded object-cover border border-gray-300" title="Click to replace" />
                                        : <div className={`w-9 h-9 rounded border-2 border-dashed border-gray-300 flex items-center justify-center text-gray-400 text-base hover:border-${themeColor}-400 hover:text-${themeColor}-500`} title="Upload a reference photo">{photoUploading ? "…" : "+"}</div>}
                                    </button>
                                    {fabricPhotoPreview?.key === photoKey && (
                                      <img src={thumbUrl(fabricPhotoPreview.src, 240)} loading="lazy" decoding="async" alt="" aria-hidden="true"
                                        style={{ left: fabricPhotoPreview.left, top: fabricPhotoPreview.top, width: PREVIEW, height: PREVIEW }}
                                        className={`fixed z-50 rounded-lg object-cover border-2 shadow-xl pointer-events-none border-${themeColor}-300`} />
                                    )}
                                    {fabricPhotoMenuOpen === photoKey && (
                                      <div className="absolute z-20 top-full left-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg py-1 w-32">
                                        <label className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-700 hover:bg-gray-50 cursor-pointer whitespace-nowrap">
                                          📷 Camera
                                          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
                                        </label>
                                        <label className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-gray-700 hover:bg-gray-50 cursor-pointer whitespace-nowrap">
                                          🖼️ Gallery
                                          <input type="file" accept="image/*" className="hidden" onChange={(e) => { onPick(e.target.files?.[0]); e.target.value = ""; }} />
                                        </label>
                                      </div>
                                    )}
                                  </>
                                );
                              })()}
                            </td>
                            <td className="px-2 py-1.5">
                              {canEdit
                                ? <CatalogueColourInput value={row.colour || ""} names={colourCat} listId={`${which}-colours`} onCommit={(v) => updateStock(which, i, "colour", v)} className={`w-full border border-${themeColor}-200 rounded px-2 py-1 text-xs`} />
                                : <span className="block px-2 py-1 text-xs font-medium text-gray-800">{row.colour || "—"}</span>}
                            </td>
                            <td className="px-2 py-1.5 text-center">
                              {/* Availability, per fabric: off keeps the row (stock, photo) but Build's Fabric Palette stops offering this colour for this fabric. */}
                              <button type="button" role="switch" disabled={!fabAdmin} aria-checked={!row.hideInBuild} aria-label={`${row.colour || "Colour"} available in Build`} onClick={() => setTrussInvAdmin((ti) => { const next = [...(ti[which] || [])]; const j = freshIndexOf(next, i, row.colour); if (j < 0) return ti; next[j] = { ...next[j], hideInBuild: !next[j].hideInBuild }; return { ...ti, [which]: next }; })}
                                title={row.hideInBuild ? "Hidden in Build — tap to show" : "Shown in Build — tap to hide"}
                                className={"relative inline-flex h-5 w-9 items-center rounded-full transition-colors disabled:opacity-50 disabled:cursor-not-allowed " + (row.hideInBuild ? "bg-gray-300" : `bg-${themeColor}-600`)}>
                                <span className={"inline-block h-4 w-4 rounded-full bg-white shadow transition-transform " + (row.hideInBuild ? "translate-x-0.5" : "translate-x-[18px]")} />
                              </button>
                            </td>
                            <td className="px-2 py-1.5 text-center"><DraftInput type="number" min="0" step={qtyField === "stockKg" ? "0.01" : "1"} inputMode="decimal" delay={700} disabled={!canEdit} aria-label={`${row.colour || "Colour"} old stock`} value={row[qtyField] || 0} onCommit={(v) => updateStock(which, i, qtyField, v)} className={`w-20 border border-gray-300 rounded px-2 py-1 text-xs font-bold text-center`} title="Old fabric in stock" /></td>
                            <td className="px-2 py-1.5 text-center"><DraftInput type="number" min="0" step={qtyField === "stockKg" ? "0.01" : "1"} inputMode="decimal" delay={700} disabled={!canEdit} aria-label={`${row.colour || "Colour"} new stock`} value={row[`${qtyField}New`] || 0} onCommit={(v) => updateStock(which, i, `${qtyField}New`, v)} className={`w-20 border border-${themeColor}-300 rounded px-2 py-1 text-xs font-bold text-center text-${themeColor}-800`} title="New fabric in stock" /></td>
                            <td className="px-2 py-1.5 text-center text-xs font-bold text-gray-700">{oldQ + newQ}</td>
                            <td className="px-2 py-1.5 text-center">{canEdit && <button type="button" onClick={() => removeStockRow(which, i)} aria-label={`Delete ${row.colour || "this row"}`} title="Delete this row" className="inline-flex items-center justify-center w-7 h-7 rounded-md text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors">
                              <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M5 4.5l.6 8.5h4.8l.6-8.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </button>}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  </div>
                )}
              </div>
            </div>
          );
        };
        return (
          <div className="space-y-4">
            {canEdit && !fabAdmin && <AdminOnlyNote text="Only an Admin can change rates, the conversion factors and the In Build switch - you can update stock, photos and colours" />}
            <RateHistory refreshKey={rateLogTick} keys={["lizaKgRate", "lizaKgRateNew", "maskingPieceRate", "maskingPieceRateNew", "curtainPieceRate", "curtainPieceRateNew"]} />
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-4">
              <p className="font-bold text-indigo-900">🧵 Fabric Stock & Pricing</p>
              <p className="text-xs text-indigo-700 mt-1">Three fabrics with per-colour inventory: <strong>Liza fabric</strong> (kg), <strong>Wall masking panels</strong> (pieces), <strong>Velvet curtains</strong> (pieces). The salesperson picks Old (default) or New fabric per truss in Build, billed flat at that tier's rental rate below — shows up directly in the guest's price, not just Deal Check's internal tracking.</p>
            </div>
            <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 space-y-3">
              <p className="font-bold text-rose-900">🧮 Liza kg Conversion Factors</p>
              <p className="text-xs text-rose-700">How much Liza fabric (kg) is needed per RFT of truss wrap, and per sqft of ceiling drape at each density.</p>
              <fieldset disabled={!fabAdmin} className="m-0 p-0 border-0 min-w-0 disabled:opacity-60">
              <div className="grid grid-cols-2 gap-3">
                <div className="bg-white border border-rose-100 rounded-lg p-3">
                  <p className="text-xs font-bold text-rose-800 mb-2">U Truss + Half Box (Frame wrap)</p>
                  <label className="text-xs text-gray-600">kg per RFT (pillars + beams)</label>
                  <input type="number" min="0" step="0.01" value={trussInv.fabricFactors?.kgPerRftWrap ?? 0.3} onChange={(e) => setTrussInvAdmin((ti) => ({ ...ti, fabricFactors: { ...(ti.fabricFactors || {}), kgPerRftWrap: parseFloat(e.target.value) || 0 } }))} className="mt-1 w-full border border-rose-200 rounded px-2 py-1 text-sm font-bold" />
                </div>
                <div className="bg-white border border-rose-100 rounded-lg p-3">
                  <p className="text-xs font-bold text-rose-800 mb-2">Full Box (Ceiling drape) — kg per sqft</p>
                  <div className="grid grid-cols-3 gap-2">
                    {[["Minimum", "kgPerSqftMinimum", 0.03], ["Moderate", "kgPerSqftModerate", 0.05], ["Dense", "kgPerSqftDense", 0.08]].map(([l, k, dv]) => (
                      <div key={k}><label className="text-[10px] text-gray-600">{l}</label><input type="number" min="0" step="0.01" value={trussInv.fabricFactors?.[k] ?? dv} onChange={(e) => setTrussInvAdmin((ti) => ({ ...ti, fabricFactors: { ...(ti.fabricFactors || {}), [k]: parseFloat(e.target.value) || 0 } }))} className="mt-1 w-full border border-rose-200 rounded px-2 py-1 text-xs font-bold text-center" /></div>
                    ))}
                  </div>
                </div>
              </div>
              </fieldset>
            </div>
            <div className="bg-white border border-indigo-200 rounded-2xl p-4 space-y-2.5">
              <div>
                <p className="font-bold text-indigo-900">🎨 Add a colour to all three fabrics</p>
                <p className="text-xs text-gray-500 mt-0.5">Tap a colour and it gets a row (0 old / 0 new) in Liza Fabric, Wall Masking Panels and Velvet Curtains together. A colour already in a table is left as it is. Tap a ticked colour to take it out of all three again. The chips are Colour Catalogue colours for convenience, but a fabric colour isn't limited to them — type any name below to add a new one.</p>
              </div>
              <fieldset disabled={!canEdit} className="m-0 p-0 border-0 min-w-0 space-y-2.5 disabled:opacity-60">
              {colourCat.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {(settings.colourCatalogue || []).map((c) => {
                    const done = inAllThree(c.name);
                    const partial = !done && FABRIC_TABLES.some(([which]) => hasColour(which, c.name));
                    return (
                      <button key={c.name} type="button" onClick={() => (done ? removeColourFromAll(c.name) : addColourToAll(c.name))}
                        title={done ? "In all three fabrics — tap to remove from all three" : partial ? "In some of the three — tap to add to the rest" : "Add to all three fabrics"}
                        className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium " + (done ? "border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-red-50 hover:border-red-300 hover:text-red-700" : partial ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100" : "border-indigo-200 bg-white text-indigo-800 hover:bg-indigo-50")}>
                        {c.hex && <span className="h-3 w-3 rounded-full border border-black/10" style={{ background: c.hex }} />}
                        {c.name}{done && <span aria-hidden="true"> ✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
              <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget; addColourToAll(f.elements.colourName.value); f.reset(); }}>
                <input name="colourName" type="text" list="all-three-colours" placeholder="Type any fabric colour…" className="flex-1 min-w-0 border border-gray-300 rounded-lg px-3 py-1.5 text-sm" />
                <datalist id="all-three-colours">{colourCat.map((cn) => <option key={cn} value={cn} />)}</datalist>
                <button type="submit" className="shrink-0 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-semibold">+ Add to all three</button>
              </form>
              </fieldset>
            </div>
            {renderFabric("Liza Fabric", "🧣", "rose", "lizaStock", "stockKg", "kg", "lizaKgRate", "lizaKgRateNew")}
            {renderFabric("Wall Masking Panels", "🧱", "orange", "maskingStock", "stockPieces", "pcs", "maskingPieceRate", "maskingPieceRateNew")}
            {renderFabric("Velvet Curtains", "🎀", "purple", "curtainStock", "stockPieces", "pcs", "curtainPieceRate", "curtainPieceRateNew")}
          </div>
        );
      })()}

      {/* ── Supervisors ── */}
      {activePanel === "supervisors" && (
        <div className="space-y-3">
          <div className="bg-white border rounded-xl px-4 py-3 flex items-center justify-between gap-3">
            <div>
              <h4 className="font-semibold text-gray-800">🔒 Actuals lock</h4>
              <p className="text-xs text-gray-500 mt-0.5">Hours after a booking's last scheduled day before Dept Ops and the Site tab's logged actuals (expenses, mandi spend, crew held) lock for editing. An admin can always reopen one for a correction.</p>
            </div>
            <div className="shrink-0 flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs font-semibold text-gray-700 cursor-pointer" title="Off: past events stay editable (no auto-lock)">
                <input type="checkbox" checked={settings.actualsAutoLock !== false}
                  onChange={(e) => setSettings((s) => ({ ...s, actualsAutoLock: e.target.checked }))}
                  className="w-4 h-4 accent-indigo-600" />
                Auto-lock {settings.actualsAutoLock !== false ? "on" : "off"}
              </label>
              <input type="number" min="0" max="168" value={settings.actualsLockGraceHours ?? 12} disabled={settings.actualsAutoLock === false}
                onChange={(e) => setSettings((s) => ({ ...s, actualsLockGraceHours: Math.max(0, parseFloat(e.target.value) || 0) }))}
                className="w-20 border rounded-lg px-2 py-1.5 text-sm text-center font-semibold disabled:opacity-50" />
              <span className="text-xs text-gray-500">hours</span>
            </div>
          </div>
          <div className="flex justify-between items-center">
            <h4 className="font-semibold text-gray-800">Supervisor Roster</h4>
            <button onClick={addSupervisor} className="bg-indigo-600 text-white px-3 py-1.5 rounded-lg text-sm">+ Add Supervisor</button>
          </div>
          {supervisors.map((s) => (
            <div key={s.id} className="bg-white border rounded-xl px-4 py-3 space-y-2">
            <div className="flex items-center gap-3">
              <input value={s.name} onChange={(e) => updateSupervisor(s.id, "name", e.target.value)} className="flex-1 border rounded-lg px-3 py-1.5 text-sm font-medium" />
              <input value={s.phone} onChange={(e) => updateSupervisor(s.id, "phone", phone10(e.target.value))} inputMode="numeric" maxLength={10} placeholder="Phone (10 digits)" className="w-40 border rounded-lg px-3 py-1.5 text-sm" />
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" checked={s.active} onChange={(e) => updateSupervisor(s.id, "active", e.target.checked)} />
                Active
              </label>
              <button onClick={() => removeSupervisor(s.id)} className="text-red-400 hover:text-red-600 text-sm">✕</button>
            </div>
            {/* which venue(s) this supervisor is fixed at (owner ask 2026-11-18) */}
            <SupervisorVenuePicker value={s.fixedVenues} onChange={(v) => updateSupervisor(s.id, "fixedVenues", v)} venues={inhouseVenues} disabled={!supervisorVenuesReady} />
            </div>
          ))}
          {supervisors.length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No supervisors yet. Add one above.</p>}
        </div>
      )}

      {/* ── Sub-Categories & Scaling Factors (IMS-owned — Rate Card → IMS migration Phase 1) ── */}
      {/* Layout mirrors RateCardPanel.jsx: a category sidebar + a single-category main list, so the
          two admin screens feel like one system instead of two different UI languages. */}
      {activePanel === "subcats" && (() => {
        // Legacy fallback grouping — derived from OLD Rate Card items (rcItems/rcCats), kept only
        // for the ~29 "rate_card_only" sub-categories that have no physical inventory row at all
        // (so there's nothing for invSubToCat below to match against). Everything with real
        // inventory presence is now grouped from live inventory data instead (see invSubToCat) —
        // that join was too sparse to be the primary source (most sub-cats have no matching
        // rate-card ITEM with the same sub/imsAlias, so they all fell into "Other").
        const subToCatLabel = {};
        rcItems.forEach((it) => {
          const catLabel = rcCats.find((c) => c.id === it.cat)?.l || it.cat;
          if (!catLabel) return;
          const subKey = String(it.sub || "").trim().toLowerCase();
          const aliasKey = String(it.imsAlias || "").trim().toLowerCase();
          if (subKey) subToCatLabel[subKey] = catLabel;
          if (aliasKey) subToCatLabel[aliasKey] = catLabel;
        });

        // Category/sub-category alias normalization — mirrors InventoryTab.jsx's ALIAS_GROUPS /
        // canonicalLabel exactly (kept as a local copy rather than a shared import to avoid
        // touching that already-working file), so a raw inventory `cat` value like "Flower" or
        // "Cloths" collapses onto the same canonical label ("Florals"/"Fabric") the Inventory tab's
        // own category chips show — otherwise this panel would grow near-duplicate category groups.
        const CAT_ALIAS_GROUPS = [
          { test: (low, raw) => /^(flowers?|florals?)$/.test(low), find: /floral|flower/i, fallback: "Florals" },
          { test: (low, raw) => /^(cloths?|fabrics?|kapda|kapra)$/.test(low) || /कपड़ा|कपडा/.test(raw), find: /fabric|cloth|कपड़ा/i, fallback: "Fabric" },
        ];
        const studioCatLabels = studio?.catLabels || [];
        const normInvCat = (value) => {
          const raw = String(value ?? "").trim();
          if (!raw) return "";
          const low = raw.toLowerCase();
          for (const g of CAT_ALIAS_GROUPS) {
            if (g.test(low, raw)) return studioCatLabels.find((l) => g.find.test(l)) || g.fallback;
          }
          let hit = studioCatLabels.find((l) => l.toLowerCase() === low);
          if (hit) return hit;
          const sing = (x) => x.replace(/s$/, "");
          hit = studioCatLabels.find((l) => sing(l.toLowerCase()) === sing(low));
          if (hit) return hit;
          return raw;
        };

        // Live inventory → sub-category-key → top-level-category map. This is the PRIMARY grouping
        // source (matches exactly what the Inventory tab's own category chips show).
        const invSubToCat = {};
        inventory.forEach((it) => {
          const rawSub = it.subCat ?? it.subcategory;
          if (!rawSub) return;
          const subKey = String(rawSub).trim().toLowerCase();
          if (!subKey || invSubToCat[subKey]) return;
          const rawCat = it.cat ?? it.category;
          invSubToCat[subKey] = rawCat ? normInvCat(rawCat) : "Other";
        });

        const groupLabelFor = (r) => r.category_label || invSubToCat[r.id] || subToCatLabel[r.id] || "Other";
        const invCount = rateCardCategories.filter((r) => r.source === "inventory").length;
        const rcOnlyCount = rateCardCategories.filter((r) => r.source === "rate_card_only").length;
        const groups = {};
        rateCardCategories.forEach((r) => { const label = groupLabelFor(r); (groups[label] = groups[label] || []).push(r); });
        Object.values(groups).forEach((rows) => rows.sort((a, b) => a.label.localeCompare(b.label)));

        // Inventory sub-categories that don't have a rate_card_categories row yet at all — "reflect
        // all cats/sub-cats from inventory here" means these need to be visible even before anyone
        // has set a factor for them.
        const existingIds = new Set(rateCardCategories.map((r) => r.id));
        const missingByKey = {};
        inventory.forEach((it) => {
          const rawSub = it.subCat ?? it.subcategory;
          if (!rawSub) return;
          const subKey = String(rawSub).trim().toLowerCase();
          if (!subKey || existingIds.has(subKey) || missingByKey[subKey]) return;
          missingByKey[subKey] = { id: subKey, label: String(rawSub).trim(), cat: invSubToCat[subKey] || "Other" };
        });
        const missingSubcats = Object.values(missingByKey);

        // Sidebar category order: live inventory categories first (in the order Inventory's own
        // chips would show them), then any legacy Rate Card categories with no inventory presence,
        // then "Other" last.
        const catOrder = [...new Set([...studioCatLabels, ...Object.values(invSubToCat), ...rcCats.map((c) => c.l)])];
        const sidebarCats = [...catOrder, "Other"].filter((c, i, arr) => arr.indexOf(c) === i);
        const allCatLabels = sidebarCats; // move-to dropdown target list — same universe as the sidebar

        const curCat = sidebarCats.includes(subcatActiveCat) ? subcatActiveCat : (sidebarCats[0] || "Other");
        const searchQ = subcatSearch.trim().toLowerCase();
        const matchesSearch = (label) => !searchQ || label.toLowerCase().includes(searchQ);
        const rowsForCat = (groups[curCat] || []).filter((r) => matchesSearch(r.label));
        const missingForCat = missingSubcats.filter((m) => m.cat === curCat && matchesSearch(m.label));

        const renderRow = (r) => {
          const dupes = SUBCAT_NEAR_DUPES[r.id] || [];
          const editVal = subcatFactorEdits[r.id];
          const costPctEditVal = subcatCostPctEdits[r.id];
          const labelEditVal = subcatLabelEdits[r.id];
          const isFlorals = groupLabelFor(r) === "Florals";
          // "Mixed today" hint — computed from each Florals item's OWN current effective mode
          // (getFloralMode with no 2nd arg, so it reflects today's per-item state, not this
          // sub-category's not-yet-applied default) so the admin can see before setting one.
          let floralMix = null;
          if (isFlorals) {
            const matches = rcItems.filter((it) => {
              if (String(it.cat || "").toLowerCase() !== "florals") return false;
              const subKey = String(it.sub || "").trim().toLowerCase();
              const aliasKey = String(it.imsAlias || "").trim().toLowerCase();
              return subKey === r.id || aliasKey === r.id;
            });
            if (matches.length) {
              const counts = {};
              matches.forEach((it) => { const m = getFloralMode(it); counts[m] = (counts[m] || 0) + 1; });
              if (Object.keys(counts).length > 1) floralMix = counts;
            }
          }
          return (
            <div key={r.id} className="flex items-center gap-3 bg-white px-4 py-2.5">
              <span className={"text-[10px] px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0 " + (r.source === "inventory" ? "bg-emerald-100 text-emerald-700" : r.source === "manual" ? "bg-sky-100 text-sky-700" : "bg-amber-100 text-amber-700")}>
                {r.source === "inventory" ? "📦 stock" : r.source === "manual" ? "✏️ manual" : "🏷️ rate-card only"}
              </span>
              <input value={labelEditVal !== undefined ? labelEditVal : r.label}
                onChange={(e) => setSubcatLabelEdits((prev) => ({ ...prev, [r.id]: e.target.value }))}
                onBlur={() => commitSubcatLabel(r.id, r.label)}
                onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                className="flex-1 min-w-0 text-sm text-gray-800 border border-transparent hover:border-gray-200 focus:border-indigo-300 rounded-lg px-2 py-1 -mx-2" />
              {dupes.length > 0 && (
                <span className="text-amber-500 text-xs flex-shrink-0" title={`May be the same category as: ${dupes.join(", ")} — review before setting factors`}>⚠ possible dup</span>
              )}
              <select value={groupLabelFor(r)}
                onChange={(e) => onUpdateSubcatCategory?.(r.id, e.target.value)}
                title="Move to another top-level category"
                className="flex-shrink-0 max-w-[130px] border rounded-lg px-1.5 py-1 text-xs text-gray-600 bg-white">
                {allCatLabels.map((l) => <option key={l} value={l}>{l}</option>)}
              </select>
              {isFlorals && (
                <div className="flex items-center gap-1 flex-shrink-0">
                  {[["ratio", "🌐 Ratio"], ["real", "🎯 Real"], ["artificial", "🎯 Art"]].map(([m, l]) => (
                    <button key={m} onClick={() => onUpdateSubcatFloralMode?.(r.id, m)}
                      title="Default floral pricing mode — applies to items in this sub-category that don't already have their own per-item override (Rate Card screen)"
                      className={"text-[10px] font-bold px-2 py-1 rounded whitespace-nowrap " + ((r.floral_mode || "ratio") === m ? "bg-pink-500 text-white" : "bg-gray-100 text-gray-500")}>{l}</button>
                  ))}
                  {floralMix && (
                    <span title={`Items here today: ${Object.entries(floralMix).map(([m, n]) => `${n} ${m}`).join(", ")} — setting a mode here only overrides items without their own explicit pin`}
                      className="text-amber-500 text-xs">⚠</span>
                  )}
                </div>
              )}
              <div className="flex items-center gap-1.5 flex-shrink-0" title="Scaling factor — multiplies every item's rental rate in this sub-category">
                <input type="number" step="0.05" min="0"
                  value={editVal !== undefined ? editVal : r.scaling_factor}
                  onChange={(e) => setSubcatFactorEdits((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  onBlur={() => commitSubcatFactor(r.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                  className="w-20 border rounded-lg px-2 py-1 text-sm font-bold text-center" />
                <span className="text-xs text-gray-400">×</span>
              </div>
              <div className="flex items-center gap-1.5 flex-shrink-0" title="Cost% — Deal Check bills a shortfall (qty beyond what's free in stock) at item cost × this %, instead of the rental rate">
                <input type="number" step="5" min="0"
                  value={costPctEditVal !== undefined ? costPctEditVal : (r.cost_percent ?? 100)}
                  onChange={(e) => setSubcatCostPctEdits((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  onBlur={() => commitSubcatCostPct(r.id)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.target.blur(); }}
                  className="w-16 border rounded-lg px-2 py-1 text-sm font-bold text-center" />
                <span className="text-xs text-gray-400">% cost</span>
              </div>
              <button onClick={() => onUpdateSubcatTagHidden?.(r.id, !r.tag_hidden)}
                title={r.tag_hidden ? "Hidden from AI photo-tagging AND un-addable in Build/Deal Check/Library's manual add-search — click to make taggable and addable again" : "Included in AI photo-tagging's vocabulary and addable everywhere — click to hide from both"}
                className={"text-[10px] font-semibold px-2 py-1 rounded-full whitespace-nowrap flex-shrink-0 " + (r.tag_hidden ? "bg-gray-200 text-gray-500" : "bg-emerald-100 text-emerald-700")}>
                {r.tag_hidden ? "🚫 Hidden" : "🏷️ Taggable"}
              </button>
              {canManageCategories && <button onClick={() => deleteSubcatRow(r)} title="Delete sub-category"
                className="text-red-400 hover:text-red-600 text-xs px-1 flex-shrink-0">🗑️</button>}
            </div>
          );
        };

        const renderMissingRow = (m) => (
          <div key={"missing::" + m.id} className="flex items-center gap-3 bg-amber-50/50 px-4 py-2.5">
            <span className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold flex-shrink-0 bg-amber-100 text-amber-700">📦 not configured</span>
            <span className="flex-1 min-w-0 text-sm text-gray-600 truncate">{m.label}</span>
            <button onClick={() => syncMissingSubcats([m])}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 px-2 py-1 rounded-lg border border-indigo-200 flex-shrink-0">+ Add</button>
          </div>
        );

        return (
          <div className="space-y-4">
            <div className="bg-white border rounded-2xl p-5">
              <div className="flex items-center justify-between flex-wrap gap-2 mb-4">
                <div>
                  <p className="font-bold text-gray-900 mb-1">📂 Sub-Categories & Scaling Factors</p>
                  <p className="text-xs text-gray-500">IMS is now the source of truth for sub-category pricing. Each sub-category's scaling factor multiplies the base rate of every item inside it. Cost% prices a Deal Check shortfall (not enough free stock for the date) at item cost × this % instead of the rental rate.</p>
                </div>
                <div className="flex items-center gap-3 text-xs text-gray-500 flex-shrink-0">
                  <span>{invCount} from inventory · {rcOnlyCount} rate-card-only · {rateCardCategories.length} total</span>
                  {missingSubcats.length > 0 && (
                    <button disabled={subcatSyncing} onClick={() => syncMissingSubcats(missingSubcats)}
                      title="Create a row here for every inventory sub-category that doesn't have one yet"
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-white disabled:opacity-50 whitespace-nowrap">
                      {subcatSyncing ? "Syncing…" : `🔄 Sync ${missingSubcats.length} from Inventory`}
                    </button>
                  )}
                </div>
              </div>

              {rateCardCategories.length === 0 && missingSubcats.length === 0 ? (
                <div className="text-center py-8 text-sm text-gray-400 border border-dashed rounded-xl">
                  No sub-categories loaded yet. Run the Phase 1 migration (012_rate_card_subcategory_scaling.sql) if this is a fresh environment.
                </div>
              ) : (
                <div className="grid grid-cols-[220px_1fr] gap-5">
                  {/* Category sidebar */}
                  <div>
                    <span className="text-xs font-bold text-gray-500 mb-2 block">Categories</span>
                    <div className="space-y-1">
                      {sidebarCats.map((label) => {
                        const color = rcCats.find((c) => c.l === label)?.c || "#9CA3AF";
                        const n = groups[label]?.length || 0;
                        const missingN = missingSubcats.filter((m) => m.cat === label).length;
                        // Only offer deletion for a REAL rcCats row (not a synthesized label like
                        // "Uncategorized"/"Other" with nothing behind it) that currently has zero
                        // sub-categories configured — exactly what you'd want to prune, never one
                        // still holding real pricing config.
                        const canDeleteCat = canManageCategories && n === 0 && rcCats.some((c) => c.l === label);
                        return (
                          <div key={label} onClick={() => setSubcatActiveCat(label)}
                            className={"px-3 py-2 rounded-lg cursor-pointer border text-sm flex items-center justify-between " + (curCat === label ? "bg-indigo-50 border-indigo-300" : "bg-white border-gray-200")}>
                            <span className="flex items-center gap-1.5 truncate">
                              <span className="w-1.5 h-3.5 rounded flex-shrink-0" style={{ background: color }} />
                              <span className={"truncate " + (curCat === label ? "font-semibold text-indigo-700" : "text-gray-700")}>{label}</span>
                            </span>
                            <span className="flex items-center gap-1 flex-shrink-0">
                              <span className="text-[10px] text-gray-400">{n}</span>
                              {missingN > 0 && <span title={`${missingN} inventory sub-categor${missingN === 1 ? "y" : "ies"} not yet configured`} className="w-1.5 h-1.5 rounded-full bg-amber-500" />}
                              {canDeleteCat && (
                                <button onClick={(e) => { e.stopPropagation(); deleteCategory(label); }}
                                  title={`Delete empty category "${label}"`}
                                  className="text-gray-300 hover:text-red-500 text-xs leading-none">🗑️</button>
                              )}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Sub-categories in the selected category */}
                  <div>
                    <div className="flex gap-2 mb-3">
                      <input value={subcatSearch} onChange={(e) => setSubcatSearch(e.target.value)}
                        placeholder="Search sub-categories…" className="flex-1 border rounded-lg px-3 py-2 text-sm" />
                      {canManageCategories && <button onClick={() => { setSubcatAddOpen(!subcatAddOpen); setSubcatAddVal(""); }}
                        className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap">+ Add Sub-Category</button>}
                    </div>

                    {subcatAddOpen && (
                      <div className="flex items-center gap-2 mb-3">
                        <input autoFocus value={subcatAddVal} onChange={(e) => setSubcatAddVal(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") { addNewSubcat(subcatAddVal, curCat); setSubcatAddVal(""); setSubcatAddOpen(false); }
                            if (e.key === "Escape") { setSubcatAddVal(""); setSubcatAddOpen(false); }
                          }}
                          placeholder={`New sub-category in ${curCat}…`} className="flex-1 border rounded-lg px-3 py-2 text-sm" />
                        <button onClick={() => { addNewSubcat(subcatAddVal, curCat); setSubcatAddVal(""); setSubcatAddOpen(false); }}
                          className="px-3 py-2 rounded-lg bg-indigo-600 text-white text-xs font-semibold whitespace-nowrap">Add</button>
                        <button onClick={() => { setSubcatAddVal(""); setSubcatAddOpen(false); }}
                          className="px-3 py-2 rounded-lg bg-gray-100 text-xs whitespace-nowrap">Cancel</button>
                      </div>
                    )}

                    <div className="border rounded-xl overflow-hidden divide-y">
                      {rowsForCat.map(renderRow)}
                      {missingForCat.map(renderMissingRow)}
                      {rowsForCat.length === 0 && missingForCat.length === 0 && (
                        <div className="text-center py-10 text-sm text-gray-400">{subcatSearch ? "No matches" : "No sub-categories in this category yet"}</div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── Synonym Dictionary ── */}
      {activePanel === "synonyms" && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-bold text-gray-900 mb-1">🔤 AI Synonym Dictionary</p>
              <p className="text-xs text-gray-500">Words in each group are treated as identical during AI inventory matching. Handles Hindi-English mix, abbreviations, and alternate names.</p>
            </div>
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs text-gray-500">Add synonym group (comma-separated words)</label>
              <input value={synNewWords} onChange={(e) => setSynNewWords(e.target.value)} placeholder="e.g. Flower, Floral, Phool"
                className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => {
                  if (e.key === "Enter" && synNewWords.trim()) {
                    const words = synNewWords.split(",").map((w) => w.trim()).filter(Boolean);
                    if (words.length < 2) { alert("Need at least 2 words in a synonym group"); return; }
                    const id = "SYN" + Date.now();
                    supabase.from("synonym_groups").insert({ id, words }).then(() => {}, () => {});
                    setSynNewWords("");
                  }
                }} />
            </div>
            <button onClick={() => {
              const words = synNewWords.split(",").map((w) => w.trim()).filter(Boolean);
              if (words.length < 2) { alert("Need at least 2 words in a synonym group"); return; }
              const id = "SYN" + Date.now();
              supabase.from("synonym_groups").insert({ id, words }).then(() => {}, () => {});
              setSynNewWords("");
            }} className="bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Group</button>
          </div>
          <div className="space-y-2">
            {(settings.synonymDictionary || []).map((group, gi) => (
              <div key={group.id} className="flex items-center gap-2 bg-white border rounded-lg px-3 py-2 group">
                <span className="text-xs text-gray-400 w-6 flex-shrink-0">#{gi + 1}</span>
                <div className="flex-1 flex flex-wrap gap-1.5">
                  {group.words.map((w, wi) => (
                    <span key={wi} className="inline-flex items-center gap-1 bg-violet-100 text-violet-800 text-xs px-2 py-1 rounded-full">
                      {w}
                      <button onClick={() => {
                        if (group.words.length <= 2) { alert("Synonym group must have at least 2 words. Delete the group instead."); return; }
                        supabase.from("synonym_groups").update({ words: group.words.filter((_, i) => i !== wi) }).eq("id", group.id).then(() => {}, () => {});
                      }} className="text-violet-400 hover:text-red-500 text-xs leading-none">×</button>
                    </span>
                  ))}
                  <input placeholder="+ word" className="text-xs border border-dashed border-violet-200 rounded-full px-2 py-1 w-20 focus:w-32 transition-all focus:border-violet-400 outline-none"
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && e.target.value.trim()) {
                        const nw = e.target.value.trim();
                        supabase.from("synonym_groups").update({ words: [...group.words, nw] }).eq("id", group.id).then(() => {}, () => {});
                        e.target.value = "";
                      }
                    }} />
                </div>
                <button onClick={() => { deleteRow("synonym_groups", group.id).catch(() => {}); }}
                  className="text-gray-300 hover:text-red-500 opacity-0 group-hover:opacity-100 transition-opacity text-sm">🗑</button>
              </div>
            ))}
            {(settings.synonymDictionary || []).length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No synonym groups yet. Add one above.</p>}
          </div>
        </div>
      )}
      {activePanel === "printmaterials" && (
        <div className="space-y-4">
          <div>
            <p className="font-bold text-gray-900 mb-1">🖨️ Print Materials</p>
            <p className="text-xs text-gray-500">₹/sqft rates for print jobs placed on a specific inventory element (Studio Library's per-element 🖨️ Print section). Studio reads these live.</p>
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs text-gray-500">Material name</label>
              <input value={printMatNew} onChange={(e) => setPrintMatNew(e.target.value)} placeholder="e.g. Sunboard"
                className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => { if (e.key === "Enter") addPrintMaterial(); }} />
            </div>
            <button onClick={addPrintMaterial} className="bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Material</button>
          </div>
          <div className="space-y-2">
            {(settings.printMaterials || []).map((m) => (
              <div key={m.id} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                <input value={m.name} onChange={(e) => updateRow("print_materials", m.id, { name: e.target.value }).catch(() => {})}
                  className="flex-1 border rounded-lg px-2 py-1 text-sm font-medium" />
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">₹</span>
                  <input type="number" min="0" value={m.ratePerSqft ?? 0} onChange={(e) => updateRow("print_materials", m.id, { rate_per_sqft: parseFloat(e.target.value) || 0 }).catch(() => {})}
                    className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                  <span className="text-xs text-gray-400">/sqft</span>
                </div>
                <button onClick={async () => { if (!(await confirm({ title: `Delete "${m.name}"?`, body: "Removes it from the Print Materials list. Anything already priced with it keeps its price, flagged ⚠ deleted in Studio Build so the salesperson knows to swap it." }))) return; deleteRow("print_materials", m.id).catch(() => {}); }}
                  className="text-gray-300 hover:text-red-500 text-sm">🗑</button>
              </div>
            ))}
            {(settings.printMaterials || []).length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No print materials yet — add one above (e.g. Flex, Vinyl, Sunboard).</p>}
          </div>
        </div>
      )}
      {/* Printing Sales: its own ₹/sqft list, inside the Print Materials tab under that list (owner 2026-12-31: "isko printing material ke
          andar hi bna do" - it was a tab of its own) */}
      {activePanel === "printmaterials" && (
        <div className="space-y-4 border-t border-gray-200 pt-6 mt-6">
          <div>
            <p className="font-bold text-gray-900 mb-1">🧾 Printing Sales</p>
            <p className="text-xs text-gray-500">₹/sqft rates for printing sales.</p>
          </div>
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs text-gray-500">Material name</label>
              <input value={printSaleNew} onChange={(e) => setPrintSaleNew(e.target.value)} placeholder="e.g. Sunboard" disabled={!canEdit}
                className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => { if (e.key === "Enter") addPrintingSale(); }} />
            </div>
            <button onClick={addPrintingSale} disabled={!canEdit} className="bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Material</button>
          </div>
          <div className="space-y-2">
            {printingSales.map((m) => (
              <div key={m.id} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                <input value={m.name} onChange={(e) => editPrintingSale(m.id, { name: e.target.value })} disabled={!canEdit}
                  className="flex-1 min-w-0 border rounded-lg px-2 py-1 text-sm font-medium" />
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">₹</span>
                  <input type="number" min="0" value={m.ratePerSqft ?? 0} onFocus={(e) => e.target.select()} disabled={!canEdit}
                    onChange={(e) => editPrintingSale(m.id, { ratePerSqft: Math.max(0, parseFloat(e.target.value) || 0) })}
                    className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                  <span className="text-xs text-gray-400">/sqft</span>
                </div>
                <button onClick={async () => { if (!(await confirm({ title: `Delete "${m.name}"?`, body: "Removes it from the Printing Sales list." }))) return; savePrintingSales((list) => list.filter((x) => x.id !== m.id)); }}
                  disabled={!canEdit} aria-label={`Delete ${m.name}`} className="text-gray-300 hover:text-red-500 text-sm disabled:opacity-40">🗑</button>
              </div>
            ))}
            {printingSales.length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No printing sales rates yet — add one above (e.g. Flex, Vinyl, Sunboard).</p>}
          </div>
        </div>
      )}
      {activePanel === "carpetmaterials" && (
        <div className="space-y-4">
          <div>
            <p className="font-bold text-gray-900 mb-1">🟫 Carpet Materials</p>
            <p className="text-xs text-gray-500">₹/sqft rates for floor carpet, picked per zone in Studio's Zone Structure panel. Its own master list — no longer pulled from Print Materials.</p>
          </div>
          {!(settings.carpetMaterials || []).length && (settings.printMaterials || []).some((m) => String(m.name || "").toLowerCase().includes("carpet")) && (
            <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              <p className="text-xs text-amber-800">Found carpet-named rows still in Print Materials — copy them here so existing zones keep pricing correctly.</p>
              <button onClick={importCarpetFromPrintMaterials} className="bg-amber-600 hover:bg-amber-700 text-white text-xs px-3 py-2 rounded-lg font-medium whitespace-nowrap">Import from Print Materials</button>
            </div>
          )}
          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <label className="text-xs text-gray-500">Material name</label>
              <input value={carpetMatNew} onChange={(e) => setCarpetMatNew(e.target.value)} placeholder="e.g. Carpet Old"
                className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => { if (e.key === "Enter") addCarpetMaterial(); }} />
            </div>
            <button onClick={addCarpetMaterial} className="bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Material</button>
          </div>
          <div className="space-y-2">
            {(settings.carpetMaterials || []).map((m) => (
              <div key={m.id} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                <input value={m.name} onChange={(e) => updateRow("carpet_materials", m.id, { name: e.target.value }).catch(() => {})}
                  className="flex-1 border rounded-lg px-2 py-1 text-sm font-medium" />
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">₹</span>
                  <input type="number" min="0" value={m.ratePerSqft ?? 0} onChange={(e) => updateRow("carpet_materials", m.id, { rate_per_sqft: parseFloat(e.target.value) || 0 }).catch(() => {})}
                    className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                  <span className="text-xs text-gray-400">/sqft</span>
                </div>
                <button onClick={async () => { if (!(await confirm({ title: `Delete "${m.name}"?`, body: "Zones already using this carpet keep their current price — it just stops being offered, flagged ⚠ deleted in Studio Build so the salesperson knows to swap it." }))) return; deleteRow("carpet_materials", m.id).catch(() => {}); }}
                  className="text-gray-300 hover:text-red-500 text-sm">🗑</button>
              </div>
            ))}
            {(settings.carpetMaterials || []).length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No carpet materials yet — add one above (e.g. Carpet Old, Carpet New).</p>}
          </div>

          {/* ── Platform, same panel ──────────────────────────────────────────────────────
              Platform and carpet are the two halves of one thing in Studio: both are charged
              on the zone's floor area and both live in the Platform card. Splitting them
              across two settings tabs is what made the platform rate hard to find at all.
              The list differs though — carpet is a free-form catalogue you add to, while the
              two platform heights are structural keys referenced by zoneConfig.plH on every
              saved quote, so those rows can only have their rate changed. */}
          <div className="pt-4 mt-2 border-t">
            <p className="font-bold text-gray-900 mb-1">🪵 Platform Rates</p>
            <p className="text-xs text-gray-500 mb-3">
              ₹/sqft per platform height, charged on the same floor area as the carpet above.
              Rename, re-rate, add or remove heights freely — a height already used on a saved quote
              keeps pricing at its old rate even after you delete it, so nothing re-prices behind you.
            </p>
            <div className="flex gap-2 items-end mb-3">
              <div className="flex-1">
                <label className="text-xs text-gray-500">Height name</label>
                <input value={platRateNew} onChange={(e) => setPlatRateNew(e.target.value)} placeholder="e.g. 2ft riser"
                  className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => { if (e.key === "Enter") addPlatformRate(); }} />
              </div>
              <button onClick={addPlatformRate} className="bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Height</button>
            </div>
            <div className="space-y-2">
              {platformRateRows.map((row) => {
                const def = DEFAULT_PLATFORM_RATES.find((d) => d.key === row.key);
                // `key` is never edited — zoneConfig.plH on every saved quote holds these keys
                // directly. Only the label and the rate change.
                const patch = (fields) => {
                  const row2 = {};
                  if ("name" in fields) row2.name = fields.name;
                  if ("ratePerSqft" in fields) row2.rate_per_sqft = fields.ratePerSqft;
                  supabase.from("platform_rates").upsert({ key: row.key, ...row2 }, { onConflict: "key" }).then(() => {}, () => {});
                };
                return (
                  <div key={row.key} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                    <input value={row.name} onChange={(e) => patch({ name: e.target.value })}
                      className="flex-1 border rounded-lg px-2 py-1 text-sm font-medium" />
                    {def && row.ratePerSqft !== def.ratePerSqft && (
                      <span className="text-[10px] text-gray-400 whitespace-nowrap">was ₹{def.ratePerSqft}</span>
                    )}
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-400">₹</span>
                      <input type="number" min="0" value={row.ratePerSqft ?? 0}
                        onChange={(e) => patch({ ratePerSqft: parseFloat(e.target.value) || 0 })}
                        className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                      <span className="text-xs text-gray-400">/sqft</span>
                    </div>
                    <button
                      onClick={async () => {
                        if (!(await confirm({
                          title: `Delete "${row.name}"?`,
                          body: "Zones already saved with this height keep their current price — it just stops being offered, flagged ⚠ deleted in Studio Build so the salesperson knows to swap it.",
                        }))) return;
                        supabase.from("platform_rates").delete().eq("key", row.key).then(() => {}, () => {});
                      }}
                      className="text-gray-300 hover:text-red-500 text-sm">🗑</button>
                  </div>
                );
              })}
              {platformRateRows.length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No platform heights — add one above, or Studio falls back to the seeded 4 inch / 1ft–3ft rates.</p>}
            </div>
          </div>
        </div>
      )}
      {activePanel === "canva" && (
        <div className="space-y-4">
          <div>
            <p className="font-bold text-gray-900 mb-1">🎨 Canva</p>
            <p className="text-xs text-gray-500">Connect ONE Canva account here to power Studio Summary's "Open in Canva" button — every salesperson's generated cost-sheet deck goes through this same connection. No Brand Template needed; it just imports the generated PPT as an editable Canva design.</p>
          </div>
          <div className="flex items-center justify-between gap-3 bg-gray-50 border rounded-xl px-4 py-3">
            <div className="flex items-center gap-2">
              {canvaConnected === null && <span className="text-sm text-gray-400">Checking…</span>}
              {canvaConnected === true && <span className="text-sm font-semibold text-emerald-700">✅ Connected</span>}
              {canvaConnected === false && <span className="text-sm font-semibold text-gray-500">Not connected</span>}
            </div>
            <div className="flex items-center gap-2">
              <button onClick={refreshCanvaStatus} className="text-xs text-gray-500 hover:text-gray-700 px-2 py-1">🔄 Refresh</button>
              <button
                disabled={canvaConnecting}
                onClick={() => { setCanvaConnecting(true); canvaAuthUrl().then((url) => { window.location.href = url; }).catch((e) => { alert("Couldn't start Canva connect: " + e.message); setCanvaConnecting(false); }); }}
                className="bg-violet-600 hover:bg-violet-700 disabled:opacity-50 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">
                {canvaConnecting ? "Redirecting…" : canvaConnected ? "🔄 Reconnect" : "Connect to Canva"}
              </button>
            </div>
          </div>
          <p className="text-xs text-gray-400">Connecting redirects to Canva to authorize, then back here automatically. Reconnecting is safe any time — it just re-authorizes the same shared account.</p>
          {/* If Canva answers "The client ID is invalid", the ID below is what it rejected — compare it
              with canva.com/developers → your integration → Client ID. It is baked in at build time, so
              changing it means updating the VITE_CANVA_CLIENT_ID repo secret and redeploying. */}
          <p className="text-xs text-gray-400">
            Client ID sent to Canva: <span className="font-mono text-gray-500">{canvaClientId() || "— not configured in this build —"}</span>
            {" "}· if Canva says the client ID is invalid, check it against canva.com/developers → your integration.
          </p>
        </div>
      )}
      {/* ═══ TRUCK CAPACITY ═══ How many of each sub-category fit in one truck. Studio's transport
          maths has always read this, but the only editor lived in Studio → Manage → Transport, so
          ops could not change a figure that is entirely an ops fact. IMS owns it now; Studio reads
          it live and shows the same table read-only, the way it already does for the rate card.
          Grouped by the rate-card category exactly as the Studio view groups it, off the same
          rcItems/rcCats this tab already receives. */}
      {/* Studio's own Transport & Power editor, mounted here via a data/theme adapter rather than
          rebuilt — one editor, so the two apps can never disagree about a rate. */}
      {activePanel === "transport" && <ImsTransportPanel rcItems={rcItems} rcCats={rcCats} rateCardCategories={rateCardCategories} inventory={inventory} />}
      {/* Truck Capacity Rules + Buffer Trucks by Budget — moved off this screen onto their own
          Planning → 🚚 Truck tab (owner ask, 2026-10-16), still the same ctx adapter/editor pair. */}
      {activePanel === "truck" && <ImsTransportPanel variant="truck" rcItems={rcItems} rcCats={rcCats} rateCardCategories={rateCardCategories} inventory={inventory} canEdit={canEdit} />}

      {/* Moved here from Studio → Manage → Settings, which no longer carries a Departments tab. */}
      {activePanel === "departments" && (() => {
        const DEPTS = OPS_DEPTS; // lib/ims/deptClassify - Others included
        // Studio writes this key as a JSON string, IMS writes it back as an object. Studio's loader
        // takes either (typeof v === "string" ? JSON.parse(v) : v), so neither side needs changing.
        const raw = settings.categoryDepartments;
        let map = {};
        if (raw && typeof raw === "object") map = raw;
        else if (typeof raw === "string") { try { map = JSON.parse(raw) || {}; } catch { map = {}; } }
        // Keyword fallback (mirrors Deal Check) — shown as the default when a category isn't set.
        const kw = (cat) => { const t = String(cat || "").toLowerCase(); if (t.includes("floral") || t.includes("flower")) return "Floral"; if (t.includes("light") || t.includes("chandel") || t.includes("led")) return "Lighting"; if (t.includes("truss")) return "Tenting"; if (t.includes("mask") || t.includes("fabric") || t.includes("drap") || t.includes("ceiling") || t.includes("liza") || t.includes("curtain")) return "Fabric"; if (t.includes("platform") || t.includes("carpet") || t.includes("tent")) return "Tenting"; if (t.includes("transport") || t.includes("truck")) return "Transport"; if (t.includes("furnitur") || t.includes("sofa") || t.includes("chair") || t.includes("couch")) return "Furniture"; return "Structure"; };
        // Studio rate-card categories + IMS inventory categories, deduped by name.
        const cats = [];
        const seen = new Set();
        [...(rcCats || []).map((c) => c?.l).filter(Boolean), ...INV_CATS].forEach((name) => {
          const k = String(name).toLowerCase().trim();
          if (k && !seen.has(k)) { seen.add(k); cats.push(name); }
        });
        const setCat = (name, dep) => {
          const k = String(name).toLowerCase().trim();
          const next = { ...map };
          if (dep) next[k] = dep; else delete next[k];
          setSettings((st) => ({ ...st, categoryDepartments: next }));
        };
        return (
          <div className="space-y-4 max-w-2xl">
            <div>
              <p className="font-bold text-gray-900 mb-1">🏦 Department Income mapping</p>
              <p className="text-xs text-gray-500">Set which department earns each category&rsquo;s income (used by Deal Check → Dept Income). &ldquo;Auto&rdquo; uses smart keyword matching. Manpower types &amp; truss/fabric follow fixed rules.</p>
            </div>
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              {cats.map((name, i) => {
                const k = String(name).toLowerCase().trim();
                return (
                  <div key={k} className={`flex items-center gap-3 px-4 py-2.5 bg-white ${i < cats.length - 1 ? "border-b border-gray-100" : ""}`}>
                    <span className="flex-1 text-sm font-semibold text-gray-900">{name}</span>
                    <select value={map[k] || ""} onChange={(e) => setCat(name, e.target.value)}
                      className="w-44 text-xs border border-gray-200 rounded-md px-2 py-1.5 bg-white">
                      <option value="">Auto ({kw(name)})</option>
                      {DEPTS.map((d) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  </div>
                );
              })}
            </div>
            <p className="text-[11px] text-gray-400 leading-relaxed">Tip: a sub-category inherits its category&rsquo;s department. Truss steel → Tenting · masking/drape fabric → Fabric · genset → Lighting · transport → Transport · manpower by worker type — all handled automatically.</p>
          </div>
        );
      })()}

      {activePanel === "structurerates" && (() => {
        const trussRatesList = (settings.trussRates && settings.trussRates.length) ? settings.trussRates : DEFAULT_TRUSS_RATES;
        const maskingRatesList = (settings.maskingRates && settings.maskingRates.length) ? settings.maskingRates : DEFAULT_MASKING_RATES;
        return (
          <div className="space-y-6">
            <div>
              <p className="font-bold text-gray-900 mb-1">🏗️ Truss & Masking Rates</p>
              <p className="text-xs text-gray-500">₹/sqft rates used to price truss structures and wall masking everywhere in Studio (Tagging, Build, Library). Truss rows are a fixed grid tied to the pricing formulas — one per shape × material × density, so only the rates are editable (↺ puts a row back to its default). Masking types can be added and removed.</p>
            </div>
            <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Truss</p>
            <div className="space-y-5">
              {TRUSS_SHAPES.map((shape) => (
                <div key={shape.key} className="border rounded-lg overflow-hidden">
                  <div className="bg-gray-50 px-3 py-2 border-b">
                    <span className="text-sm font-bold text-gray-800">{shape.label}</span>
                  </div>
                  <div className="divide-y">
                    <div className="flex items-center gap-3 px-3 py-1.5 bg-gray-50 text-xs text-gray-400 font-semibold">
                      <span className="flex-1">Material</span>
                      <span className="flex-1">Density</span>
                      <span className="w-32 text-center">Rate (₹/sqft)</span>
                      <span className="w-40 text-center">Ceiling portion (₹/sqft)</span>
                      <span className="w-32 text-center">Oversize at (sqft)</span>
                      <span className="w-32 text-center">Oversize rate (₹/sqft)</span>
                      <span className="w-8" />
                    </div>
                    {TRUSS_MATERIALS.map((material) => DRAPE_DENSITIES.map((density) => {
                      const row = trussRatesList.find((r) => r.shape === shape.key && r.material === material.key && r.density === density.key)
                        || DEFAULT_TRUSS_RATES.find((r) => r.shape === shape.key && r.material === material.key && r.density === density.key);
                      return (
                        <div key={material.key + ":" + density.key} className="flex items-center gap-3 px-3 py-2">
                          <span className="flex-1 text-sm font-medium">{material.label}</span>
                          <span className="flex-1 text-sm text-gray-500">{density.label}</span>
                          <div className="w-32 flex items-center justify-center gap-1">
                            <span className="text-xs text-gray-400">₹</span>
                            <input type="number" min="0" value={row?.ratePerSqft ?? 0}
                              onChange={(e) => updateTrussRate(shape.key, material.key, density.key, "ratePerSqft", parseFloat(e.target.value) || 0)}
                              className="w-16 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                          </div>
                          <div className="w-40 flex items-center justify-center gap-1">
                            <span className="text-xs text-gray-400">₹</span>
                            <input type="number" min="0" value={row?.ceilingRatePerSqft ?? 0}
                              onChange={(e) => updateTrussRate(shape.key, material.key, density.key, "ceilingRatePerSqft", parseFloat(e.target.value) || 0)}
                              className="w-16 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                          </div>
                          {/* Both blank/0 = no oversize rule at all — trussRateFor only switches to the
                              oversize rate once a threshold is actually set, so every row stays priced
                              exactly as before until an admin opts in here. */}
                          <div className="w-32 flex items-center justify-center gap-1">
                            <input type="number" min="0" placeholder="—" value={row?.oversizeThresholdSqft || ""}
                              title="Above this many sqft, switch to the oversize rate instead"
                              onChange={(e) => { const v = e.target.value; updateTrussRate(shape.key, material.key, density.key, "oversizeThresholdSqft", v === "" ? 0 : (parseInt(v, 10) || 0)); }}
                              className="w-16 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                          </div>
                          <div className="w-32 flex items-center justify-center gap-1">
                            <span className="text-xs text-gray-400">₹</span>
                            <input type="number" min="0" placeholder="—" value={row?.oversizeRatePerSqft ?? ""}
                              title="Rate charged once the structure crosses the oversize threshold"
                              onChange={(e) => { const v = e.target.value; updateTrussRate(shape.key, material.key, density.key, "oversizeRatePerSqft", v === "" ? null : (parseFloat(v) || 0)); }}
                              className="w-16 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                          </div>
                          {/* Only offered once the row differs from its seed — a reset that would do
                              nothing reads as a broken button. */}
                          <div className="w-8 flex justify-center">
                            {trussRateIsCustom(row, shape.key, material.key, density.key) && (
                              <button type="button" onClick={() => resetTrussRate(shape.key, material.key, density.key)}
                                title={`Reset to the default ₹${DEFAULT_TRUSS_RATES.find((r) => r.shape === shape.key && r.material === material.key && r.density === density.key)?.ratePerSqft ?? 0}/sqft`}
                                aria-label={`Reset ${material.label} ${density.label} to default`}
                                className="text-gray-300 hover:text-amber-600 text-sm">↺</button>
                            )}
                          </div>
                        </div>
                      );
                    }))}
                  </div>
                </div>
              ))}
              <p className="text-xs text-gray-500 italic">"Ceiling portion" is the slice of the rate that's specifically the fabric ceiling drape — when a zone does its ceiling via a printed panel instead ("Ceiling via print" on that truss), this portion is subtracted from the rate instead of charging for both.</p>
            </div>
            </div>
            {/* Drape fabric (Liza, velvet curtains, wall fabric panels) is billed from the fabric
                stock's rental rates, then × this for the guest. Studio reads it live
                (settings.fabricMultiplier → guestFabricMultiplier); blank = the 3× default. */}
            <div>
              <p className="text-sm font-semibold text-gray-700 mb-2">Liza / Velvet</p>
              <div className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                <span className="flex-1 text-sm font-medium">Liza / Velvet drape fabric</span>
                <div className="flex items-center gap-1">
                  <span className="text-xs text-gray-400">×</span>
                  <input type="number" min="0" step="0.1" value={settings.fabricMultiplier ?? ""} placeholder={String(GUEST_FABRIC_MULTIPLIER)}
                    onChange={(e) => setSettings((s) => ({ ...s, fabricMultiplier: e.target.value === "" ? null : (parseFloat(e.target.value) || 0) }))}
                    aria-label="Liza / Velvet guest multiplier"
                    className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                </div>
              </div>
              <p className="text-xs text-gray-500 italic mt-2">The guest pays {guestFabricMultiplier(settings)}× the fabric's rental cost for Liza, velvet curtains and wall fabric panels. Deal Check still shows Ambria's own cost (1×).</p>
            </div>
            <div>
              <p className="text-sm font-semibold text-gray-700 mb-2">Masking</p>
              <p className="text-xs text-gray-500 mb-2">Unlike truss, this is a real list — add or remove types and the Studio pickers (Build, tagging, Library) follow. Removing one takes it out of circulation for new zones; deals already priced against it are not re-priced.</p>
              <div className="space-y-2">
                {maskingRatesList.map((r) => (
                  <div key={r.key} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2">
                    <input value={r.name} onChange={(e) => updateMaskingName(r.key, e.target.value)}
                      aria-label="Masking type name"
                      className="flex-1 border rounded-lg px-2 py-1 text-sm font-medium" />
                    <div className="flex items-center gap-1">
                      <span className="text-xs text-gray-400">₹</span>
                      <input type="number" min="0" value={r.ratePerSqft ?? 0} onChange={(e) => updateMaskingRate(r.key, parseFloat(e.target.value) || 0)}
                        className="w-20 border rounded-lg px-2 py-1 text-sm text-center font-semibold" />
                      <span className="text-xs text-gray-400">/sqft</span>
                    </div>
                    <button type="button" onClick={() => deleteMaskingRate(r.key)}
                      title={`Remove ${r.name}`} aria-label={`Remove ${r.name}`}
                      className="text-gray-300 hover:text-red-500 text-sm">🗑</button>
                  </div>
                ))}
                {maskingRatesList.length === 0 && <p className="text-sm text-gray-400 italic text-center py-4">No masking types yet — add one above (e.g. Fabric, Acrylic, Flex).</p>}
              </div>
              <div className="flex gap-2 items-end mt-3">
                <div className="flex-1">
                  <label className="text-xs text-gray-500">Masking type name</label>
                  <input value={newMaskingName} onChange={(e) => setNewMaskingName(e.target.value)}
                    placeholder="e.g. Mirror Panel"
                    className="w-full border rounded-lg px-3 py-2 text-sm" onKeyDown={(e) => { if (e.key === "Enter") addMaskingRate(); }} />
                </div>
                <button onClick={addMaskingRate} className="bg-violet-600 hover:bg-violet-700 text-white text-sm px-4 py-2 rounded-lg font-medium whitespace-nowrap">+ Add Material</button>
              </div>
            </div>
          </div>
        );
      })()}
      {confirmDialog}
    </div>
  );
}
