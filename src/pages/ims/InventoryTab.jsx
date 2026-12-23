import KitFabricEditor from "./KitFabricEditor.jsx";
import React, { useState, useRef, useMemo, useEffect } from "react";
import { supabase, fetchAll } from "../../lib/supabase";
import { DEFAULT_KIT_ID, normKitParts, kitPool } from "../../lib/studio/kitVariants";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { Badge, TypeBadge, Modal, useConfirm } from "../../components/ui";
import { fmt } from "../../lib/format";
import { INV_CATS, INV_LOCATIONS, DEPTS, INV_TYPES, PRICING_CAT_STYLES, SUBCAT_OTHER } from "../../lib/inventory/constants";
import { findAlternatives, getEffectivePricing, resolveDateCategory } from "../../lib/inventory/helpers";
import { DATE_PRICING_LABELS, hasIMSPerm } from "../../lib/ims/constants";
import { useInventoryReviews, needsCheck, lastChangeAt, changeKind, canCheckInventory } from "../../lib/ims/inventoryReviews";
import { uploadToStorage, compressImageForUpload, STORAGE_FOLDERS } from "../../lib/storage";
import { callClaudeStreaming } from "../../lib/ai";
import { locationBreakdown, assembleFixedVenuesFromRows } from "../../lib/ims/fixedVenues";
import { studioUnitLabel } from "../../lib/ims/flowerHelpers";
import { itemDimsText } from "../../lib/ims/helpers";
import { catToDept, canSeeDept } from "../../lib/ims/deptClassify";
import ItemHoverThumb from "../../components/shared/ItemHoverThumb";
import { getAvailableQty } from "../../lib/ims/eventAutoConfirm";
import { filterLiveBlocks, heldForEventOnDate, isLiveBlockStatus, blockEntryQty } from "../../lib/ims/liveBlocks";
import { logWrite } from "../../lib/studio/userActions";
import { localToday } from "../../lib/studio/pastFunctionLock.js";
import { effectiveBlockedTotal, collapseVenueShift } from "../../lib/ims/fixedVenueSharing";
import { appendOp, shortfallsOf } from "../../lib/ims/blocksRpc";
import { asksKgPerPiece, kgPerPieceOf } from "../../lib/studio/artStockFallback";
import { challanHoldsOnDate } from "../../lib/ims/guestChallanBlocks.js";

export default function InventoryTab({ inventory, setInventory, functions, setFunctions, categories, setCategories, settings, studio, rateCardCategories = [], authUser, eventOrders = [], blocks, applyBlocksRpc }) {
  const canAdd = hasIMSPerm(authUser, "inv_add");
  const canDelete = hasIMSPerm(authUser, "inv_delete");
  const canImages = hasIMSPerm(authUser, "inv_images");
  const canBlock = hasIMSPerm(authUser, "block_single");
  const studioLoading = !!studio?.loading;
  // A cancelled event_order's own hold must never read as "stock already taken" when deciding
  // whether THIS block can go through, or what the Block modal's availability preview shows — see
  // lib/ims/liveBlocks.js's own header for why. Read-only, for display/preview only — blockItem/
  // submitBulk below write through applyBlocksRpc (the locked, availability-checking RPC, Phase 2b
  // of the 2026-11-14 inventory-blocks audit), never this local snapshot.
  const readBlocks = useMemo(() => filterLiveBlocks(blocks, eventOrders), [blocks, eventOrders]);
  // Which (eventId, date) combos have ANY live blocks entry, for ANY item — scanned once across
  // every item's own array, so a per-deal/per-function check elsewhere can tell "this deal HAS been
  // reconciled for this date (just not for this particular item — trust that as a genuine zero)"
  // apart from "never reconciled for this date at all (no information — the stale `functions`
  // snapshot is the only thing available)". Without this, an item removed from a deal after its
  // functions-table snapshot was taken kept showing its old qty forever: heldForEventOnDate only
  // looks at ONE item's own entries, which an edit that dropped that item leaves empty for this
  // date — indistinguishable, until now, from a deal that was simply never reconciled (owner
  // report, 2026-11-15: Sahej Singh's deal no longer holds "Ivory 2 Seater Sofa" — confirmed via a
  // direct blocks query — yet it kept showing "×3" here because the deal HAD been reconciled, with
  // other items, on this same date).
  const reconciledEventDates = useMemo(() => {
    const out = new Set();
    Object.values(readBlocks || {}).forEach((entries) => {
      (entries || []).forEach((b) => { if (b?.eventId && b?.date) out.add(b.eventId + "|" + b.date); });
    });
    return out;
  }, [readBlocks]);
  // Tier 1.2 — Studio cat labels. Top-level categories (Florals/Fabric/Structure/...) are a
  // small, stable set still sourced from Studio's live Rate-Card categories — only the
  // SUB-category list moves to rate_card_categories below (see studioSubcats/studioSubcatsByCat).
  const studioCatLabels = studio?.catLabels || [];
  // A category "needs migration" only if it can't be resolved to a CURRENT Studio category
  // (the live rate-card cats). The old hardcoded legacy list wrongly flagged names like
  // Lighting / Furniture / Fabric that are now real Studio categories — false "needs migration"
  // warnings. Empty list = cats not loaded yet → don't flag anything. normCat() is defined below
  // but only referenced at call time (render), by which point it exists.
  const isLegacyCat = (cat) => {
    const raw = String(cat ?? "").trim();
    if (!raw || !studioCatLabels || studioCatLabels.length === 0) return false;
    return !studioCatLabels.includes(normCat(raw));
  };

  // ── Category/sub-cat normalization (non-destructive display layer) ─────────
  // Inventory imported from the old Supabase carries spellings that diverge from the current
  // Studio categories: "Cloths"/"कपड़ा" (should be Fabric), "Furnitures" (plural of Furniture),
  // "Flower" (should be Florals). We canonicalise on read so old + new rows collapse onto ONE chip
  // matching Studio, and searching/filtering finds them all. The same function powers the one-click
  // migration, so fixing the rules here fixes both the display AND the permanent rewrite.
  //
  // Semantic alias groups: { test = raw values that belong to this group, find = how to locate the
  // current Studio label for it, fallback = label to use if Studio has no such category yet }.
  const ALIAS_GROUPS = [
    { test: (low, raw) => /^(flowers?|florals?)$/.test(low), find: /floral|flower/i, fallbackCat: "Florals", fallbackSub: "Floral" },
    { test: (low, raw) => /^(cloths?|fabrics?|kapda|kapra)$/.test(low) || /कपड़ा|कपडा/.test(raw), find: /fabric|cloth|कपड़ा/i, fallbackCat: "Fabric", fallbackSub: "Fabric" },
  ];
  // Generic matcher: alias group → exact (case-insensitive, whitespace-squeezed) → singular/plural
  // tolerance → raw. Squeezing internal whitespace (not just trim) catches manual-entry doubled
  // spaces ("Cocktail  Ceremic  Accessories") that otherwise render identically to the clean
  // single-spaced label but compare as a different string — producing a phantom duplicate filter
  // chip with its own (wrong) 0-item count instead of merging into the real one.
  const squeeze = (s) => String(s ?? "").trim().replace(/\s+/g, " ");
  const canonicalLabel = (value, labels, isSub) => {
    const raw = squeeze(value);
    if (!raw) return "";
    const low = raw.toLowerCase();
    for (const g of ALIAS_GROUPS) {
      if (g.test(low, raw)) return labels.find((l) => g.find.test(l)) || (isSub ? g.fallbackSub : g.fallbackCat);
    }
    let hit = labels.find((l) => squeeze(l).toLowerCase() === low);
    if (hit) return hit;
    const sing = (x) => x.replace(/s$/, ""); // "Furnitures" → "Furniture"
    hit = labels.find((l) => sing(squeeze(l).toLowerCase()) === sing(low));
    if (hit) return hit;
    return raw;
  };
  const normCat = (c) => canonicalLabel(c, studioCatLabels, false);
  const normSub = (s) => canonicalLabel(s, studioSubcats, true);

  // Sub-categories: sourced from the canonical rate_card_categories table (IMS's admin-managed
  // source of truth, Settings → Sub-Categories) — NOT the legacy Rate-Card-item-derived list this
  // used to read. A sub-category created or renamed there now shows up here immediately; before,
  // this list came from Studio's Rate Card, which the Sub-Categories admin panel never touched, so
  // a manual add/rename there was invisible in Inventory's dropdowns and filter pills.
  const invSubToRcCat = {};
  inventory.forEach((it) => {
    const rawSub = it.subCat ?? it.subcategory;
    if (!rawSub) return;
    const subKey = String(rawSub).trim().toLowerCase();
    if (!subKey || invSubToRcCat[subKey]) return;
    const rawCat = it.cat ?? it.category;
    invSubToRcCat[subKey] = rawCat ? normCat(rawCat) : "Other";
  });
  const studioSubcatsByCat = {};
  const studioSubcats = [];
  (rateCardCategories || []).forEach((r) => {
    if (!r || !r.label) return;
    const catLabel = r.category_label || invSubToRcCat[r.id] || "Other";
    (studioSubcatsByCat[catLabel] = studioSubcatsByCat[catLabel] || []).push(r.label);
    studioSubcats.push(r.label);
  });
  // Returns the sub-categories actually assigned to a given category label (IMS → Settings →
  // Sub-Categories' "move to category" control sets category_label; see studioSubcatsByCat
  // above) — empty when none have been assigned to it yet. Used to fall back to the ENTIRE flat
  // list across every category whenever a category's own scope was empty, which is
  // indistinguishable from "cascading just doesn't work" — a category nobody has assigned
  // sub-categories to yet now honestly shows none, with a hint to go assign some.
  const subcatsForCat = (catLabel) => studioSubcatsByCat[catLabel] || [];
  // ── CATEGORIES THIS USER CAN ADD TO ──
  // The list only shows the departments a user may see (canSeeDept). An item added under a category of another department (a Tenting head adding a
  // rug under "Furniture") was saved, then vanished from the adder's own list — it looked like the add had failed, so it was added again and again.
  // The add forms therefore offer only categories the user can see, and start on the first of them. Unrestricted users see every category.
  const addCatLabels = (() => {
    const base = studioCatLabels.length > 0 ? studioCatLabels : INV_CATS;
    // Categories the items already use but the list above lacks (e.g. "Tenting": carpets, trusses and platforms are filed there, yet it is not in
    // the standard list — so a Tenting head had no category of their own to add a rug under). A near-duplicate spelling (Florals / Floral,
    // Structure / Structural) is not added again.
    const stem = (c) => String(c).toLowerCase().slice(0, 5);
    const have = new Set(base.map(stem));
    const extra = [...new Set((inventory || []).map((i) => String(i.cat || "").trim()).filter(Boolean))]
      .filter((c) => !/^uncategori[sz]ed$/i.test(c) && !have.has(stem(c)));
    const all = [...base, ...extra];
    const mine = all.filter((c) => canSeeDept(authUser, catToDept(c, settings?.categoryDepartments)));
    return mine.length ? mine : all;
  })();
  const defaultAddCat = addCatLabels.includes("Florals") ? "Florals" : (addCatLabels[0] || "Florals");
  // Sub-categories to offer in an add form: the standard list for the category PLUS those the inventory already files under it (the filter chips
  // list those, e.g. "Rug carpet" under Tenting, but the standard list may not) and the form's current one — so what you can filter by you can add to.
  const addSubcatsFor = (cat, current) => {
    const out = [...subcatsForCat(cat)];
    const seen = new Set(out.map((x) => String(x).toLowerCase().trim()));
    (inventory || []).forEach((i) => {
      const sc = String(i.subCat || i.subcategory || "").trim();
      if (sc && normCat(i.cat) === normCat(cat) && !seen.has(sc.toLowerCase())) { seen.add(sc.toLowerCase()); out.push(sc); }
    });
    if (current && !seen.has(String(current).toLowerCase().trim())) out.push(current);
    return out;
  };

  const [subOtherAdd, setSubOtherAdd] = useState(false); // Add modal "Other" mode
  // In-app confirmation instead of the browser's "localhost says" box (useConfirm in components/ui)
  const [confirm, confirmDialog] = useConfirm();
  const [search, setSearch] = useState("");
  const [filterCat, setFilterCat] = useState("All");
  const [filterSubCat, setFilterSubCat] = useState("All");
  const [subChipSearch, setSubChipSearch] = useState(""); // live-filters the sub-category pill row below
  const [filterType, setFilterType] = useState("All");
  // "New / edited" (owner ask 2026-11-17): every item added or edited since it went live, until an Admin marks it checked
  const { reviews: invReviews, ready: invReviewsReady, markChecked } = useInventoryReviews();
  const [filterToCheck, setFilterToCheck] = useState(false);
  const canCheck = canCheckInventory(authUser);
  const [filterNeedsReview, setFilterNeedsReview] = useState(false); // Tier 1.2 — show only items flagged for cat-migration review
  const [availDate, setAvailDate] = useState(""); // check availability AS OF a specific date (YYYY-MM-DD)
  // item popup: with a date picked, its "Blocked for Functions" lists that day only unless this is on (back off for each item opened)
  const [selAllDates, setSelAllDates] = useState(false);
  const [availOnly, setAvailOnly] = useState("all"); // when a date is set: "all" | "blocked" | "free" on that date
  const [availOpen, setAvailOpen] = useState(false); // phone only: the Availability panel folds behind one button until opened (or a date is set)
  // Phone: the category chips scroll sideways on one line. A fade alone didn't say "scroll" (owner: "ye pta kese
  // chlega scroll krna hai?"), so the row shows "+N ›" for the chips still out of view at the right (and "‹" once
  // scrolled), each a button that scrolls it. catScroll is what is hidden on each side right now.
  const catRowRef = useRef(null);
  const [catScroll, setCatScroll] = useState({ left: false, rightCount: 0 });
  const measureCatRow = () => {
    const el = catRowRef.current;
    if (!el) return;
    const box = el.getBoundingClientRect();
    const rightCount = [...el.children].filter((c) => c.getBoundingClientRect().right > box.right + 1).length;
    setCatScroll((p) => (p.left === el.scrollLeft > 2 && p.rightCount === rightCount ? p : { left: el.scrollLeft > 2, rightCount }));
  };
  useEffect(() => {
    measureCatRow();
    window.addEventListener("resize", measureCatRow);
    return () => window.removeEventListener("resize", measureCatRow);
  }); // every render: the chips (and their counts) change with the filters
  const scrollCatRow = (dir) => catRowRef.current?.scrollBy({ left: dir * Math.max(160, (catRowRef.current?.clientWidth || 300) * 0.7), behavior: "smooth" });
  // Which of the 3 date-pricing tiers is TODAY, per the live config — same resolver the Calendar
  // and Block modal use (markedDates override > auto-synced LMS category > Filler), so the Price
  // column's highlight can never drift from what Date Pricing Config actually says is active now.
  const todayPricingCat = useMemo(() => resolveDateCategory(new Date().toISOString().slice(0, 10), settings), [settings]);
  const [invPage, setInvPage] = useState(0);
  const [justAddedId, setJustAddedId] = useState(null); // briefly highlight the row we just added so it's never "invisible"
  const INV_PAGE_SIZE = 30;
  const [detailItem, setDetailItem] = useState(null);
  const [addModal, setAddModal] = useState(false);
  const [blockModal, setBlockModal] = useState(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState(null);
  const [deleteTyped, setDeleteTyped] = useState(""); // the second step: type DELETE (owner ask 2026-12-02, after 11 platform items went in seconds on 27 Nov)
  const [bulkModal, setBulkModal] = useState(false);
  const [importModal, setImportModal] = useState(false);
  const [moveSubcatModal, setMoveSubcatModal] = useState(false);
  const [moveFromSub, setMoveFromSub] = useState("");
  const [moveToSub, setMoveToSub] = useState("");
  const [kitCompSearch, setKitCompSearch] = useState("");
  const [blockForm, setBlockForm] = useState({ fnId: "", qty: 1, dept: "Flower", remark: "", sizeClass: "M" });
  // Bulk block state
  const [bulkFnId, setBulkFnId] = useState("");
  const [bulkSearch, setBulkSearch] = useState("");
  const [bulkSel, setBulkSel] = useState({}); // {invId: {qty, dept, remark}}
  // Excel import state
  const [importStep, setImportStep] = useState(1);
  const [importRows, setImportRows] = useState([]);
  const [importMap, setImportMap] = useState({});
  const [importChecked, setImportChecked] = useState({});
  const [importMode, setImportMode] = useState("both");
  const [importDone, setImportDone] = useState({ added: 0, updated: 0, skipped: 0 });

  const [form, setForm] = useState({ name: "", cat: defaultAddCat, subCat: "", type: "Budgeted", itemClass: "discrete", qty: "", unit: "Piece", loc: "", price: "", cost: "", breakagePct: 0, truckLoadQty: "", notes: "", img: "" });
  const voiceRef = useRef(null);
  const [listening, setListening] = useState(false);

  // ── Edit Item state ──────────────────────────────────────────────────────
  const [editModal, setEditModal] = useState(null); // item id being edited, or null
  // The edit form as it was opened - to tell whether there is anything unsaved before jumping to another item's kit
  const editFormAtOpenRef = useRef("");
  const [editForm, setEditForm] = useState({});
  // The Fixed Venues - the `fixed_venues` TABLE (migration 038), loaded live, as Dept Ops does. The LOCATION column read IMS's
  // settings.fixedVenues, the old copy nothing writes any more, so a standing-stock change made in the Fixed Venues editor never
  // showed here (owner report 2026-11-06: locations changed the day before, the list still showed the old ones).
  const [fvRows, setFvRows] = useState(null);
  useEffect(() => {
    let cancelled = false;
    const load = async () => { const rows = await fetchAll("fixed_venues").catch(() => null); if (!cancelled && rows) setFvRows(rows); };
    load();
    const ch = supabase.channel("realtime:fixed_venues:inventory")
      .on("postgres_changes", { event: "*", schema: "public", table: "fixed_venues" }, load)
      .subscribe();
    return () => { cancelled = true; try { supabase.removeChannel(ch); } catch { /* ignore */ } };
  }, []);
  // until the table answers, the old copy (never an empty list, which would hide every 🏛 row for a moment)
  const fvSettings = useMemo(() => (fvRows ? { ...(settings || {}), fixedVenues: assembleFixedVenuesFromRows(fvRows) } : settings), [settings, fvRows]);
  const [editPhotoUploading, setEditPhotoUploading] = useState(false);
  const editPhotoInputRef = useRef(null);
  const [bigImg, setBigImg] = useState(null); // full-size inventory photo preview

  // ── Photo Scan state ──────────────────────────────────────────────────────
  const [photoModal, setPhotoModal] = useState(false);
  const [photoImg, setPhotoImg] = useState(null);
  const [photoLoading, setPhotoLoading] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [photoReady, setPhotoReady] = useState(false);
  const photoInputRef = useRef(null);

  function openPhotoScan() {
    setPhotoImg(null); setPhotoError(""); setPhotoReady(false);
    setForm({ name: "", cat: defaultAddCat, subCat: "", type: "Budgeted", itemClass: "discrete", qty: "1", unit: "Piece", loc: "", price: "", cost: "", breakagePct: 0, truckLoadQty: "", notes: "", img: "" });
    setPhotoModal(true);
    setTimeout(() => photoInputRef.current?.click(), 200);
  }

  function handlePhotoCapture(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const dataUrl = ev.target.result;
      setPhotoImg(dataUrl);
      setForm((f) => ({ ...f, img: dataUrl }));
      await runPhotoAI(dataUrl);
    };
    reader.readAsDataURL(file);
  }

  async function runPhotoAI(dataUrl) {
    setPhotoLoading(true); setPhotoError(""); setPhotoReady(false);
    try {
      const mediaType = dataUrl.split(";")[0].split(":")[1];
      const base64 = dataUrl.split(",")[1];
      const catList = (studioCatLabels.length > 0 ? studioCatLabels : INV_CATS).join(", ");
      const photoBlocks = [
        { type: "image", source: { type: "base64", media_type: mediaType, data: base64 } },
        { type: "text", text: `You are helping a godown team at an event decoration company log inventory by photo.

SUB-CATEGORIES (pick one, exact match):
${studioSubcats.join(", ")}

Look at this photo and identify the decoration/inventory item. Return ONLY JSON (no markdown, no explanation):
{
  "name": "specific item name e.g. Rose Arch Large or Crystal Chandelier or Silk Drape Set",
  "cat": "one of: ${catList}",
  "subCat": "matching sub-category from the structure above",
  "type": "Budgeted or Premium",
  "itemClass": "discrete or bulk",
  "unit": "Piece or Set or Kg or Metre or Bundle or Roll or Rft",
  "qty": 1,
  "loc": "",
  "price": 0,
  "cost": 0,
  "breakagePct": 5,
  "notes": "colour, size, condition observed",
  "confidence": "High or Medium or Low"
}
Rules:
- name: specific — include size/colour if visible
- cat: pick the closest match from the cat list above based on what the item physically is
- subCat: pick the most specific sub-category from the structure above that matches
- type: Premium if expensive/delicate, else Budgeted
- itemClass: discrete if countable (1 arch), bulk if by weight/length (kg roses, metres ribbon)
- confidence: Low if unclear` },
      ];
      const text = await callClaudeStreaming({ contentBlocks: photoBlocks, model: "claude-sonnet-4-6", maxTokens: 600 });
      const clean = text.replace(/```json|```/g, "").trim();
      const ai = JSON.parse(clean);
      // The AI's category guess is used only if this user can see that category's department; otherwise the item would be saved and then drop out of
      // their own list. Fall back to the category the guessed sub-category sits under, then to the user's first category.
      const catForSub = addCatLabels.find((c) => (studioSubcatsByCat[c] || []).some((sc) => String(sc).toLowerCase() === String(ai.subCat || "").toLowerCase()));
      setForm((f) => ({
        ...f,
        name: ai.name || f.name,
        cat: addCatLabels.includes(ai.cat) ? ai.cat : (catForSub || addCatLabels[0] || "Florals"),
        subCat: ai.subCat || "",
        type: ["Budgeted", "Premium", "In-house"].includes(ai.type) ? ai.type : "Budgeted",
        itemClass: ai.itemClass === "bulk" ? "bulk" : "discrete",
        unit: ai.unit || "Piece",
        qty: String(ai.qty || 1),
        loc: ai.loc || "",
        price: String(ai.price || ""),
        cost: String(ai.cost || ""),
        breakagePct: ai.breakagePct || 5,
        notes: ai.notes || "",
        img: f.img,
        _aiConfidence: ai.confidence || "Medium",
      }));
      setPhotoReady(true);
    } catch (err) {
      setPhotoError("AI could not read the photo: " + err.message + ". Please fill in details manually.");
      setPhotoReady(true);
    }
    setPhotoLoading(false);
  }

  // Tier 1.2 — sub-cat options scoped to the selected filter cat (falls back to flat list when "All" or unknown)
  const subCatOptions = (filterCat === "All" || !studioSubcatsByCat[filterCat]) ? studioSubcats : studioSubcatsByCat[filterCat];
  const needsReviewCount = inventory.filter((i) => i?._needsCatMigration).length;

  // ── One-click category/sub-cat normalisation (permanent DB rewrite) ────────
  // Computes the rows whose stored cat/sub-cat spelling differs from the current canonical one
  // (e.g. "Flower" → "Florals"/"Floral"). Conservative: a row is listed ONLY when normalisation
  // actually changes a value, so untouched/unknown categories are never disturbed.
  const normaliseTargets = inventory.filter((i) => {
    const nc = normCat(i.cat), ns = normSub(i.subCat);
    const catChanged = nc && nc !== String(i.cat ?? "");
    const subChanged = ns && ns !== String(i.subCat ?? "");
    return catChanged || subChanged;
  });
  async function normaliseCategories() {
    if (normaliseTargets.length === 0) { alert("✅ All categories already match the current spellings — nothing to normalise."); return; }
    // Build a short preview of the distinct mappings so the user sees exactly what will change.
    const mapSet = new Map();
    for (const i of normaliseTargets) {
      const nc = normCat(i.cat), ns = normSub(i.subCat);
      if (nc && nc !== String(i.cat ?? "")) mapSet.set(`cat:${i.cat}»${nc}`, `Category "${i.cat}" → "${nc}"`);
      if (ns && ns !== String(i.subCat ?? "")) mapSet.set(`sub:${i.subCat}»${ns}`, `Sub-category "${i.subCat}" → "${ns}"`);
    }
    const preview = [...mapSet.values()].slice(0, 12).join("\n");
    const more = mapSet.size > 12 ? `\n…and ${mapSet.size - 12} more mapping(s)` : "";
    if (!(await confirm({
      title: `Update ${normaliseTargets.length} item(s) to the current spellings?`,
      body: `${preview}${more}\n\nThis rewrites the database rows (reports/exports will use the new spellings). Cannot be auto-undone.`,
      confirmLabel: "Update", danger: false,
    }))) return;
    const ids = new Set(normaliseTargets.map((i) => i.id));
    setInventory((prev) => prev.map((i) => {
      if (!ids.has(i.id)) return i;
      const nc = normCat(i.cat) || i.cat;
      const ns = normSub(i.subCat);
      const next = { ...i, cat: nc, category: nc };
      if (ns) { next.subCat = ns; next.subcategory = ns; }
      // A normalised cat is, by definition, no longer a legacy spelling needing review.
      if (!isLegacyCat(nc)) { delete next._needsCatMigration; delete next._legacyCat; delete next._catAutoMigrated; }
      return next;
    }));
    alert(`✅ Normalised ${normaliseTargets.length} item(s) to current spellings.`);
  }
  // Smart search: tokenised (every word must hit somewhere) + null-safe across all useful fields.
  // The old code did i.name.toLowerCase() unguarded — a single imported row with a missing name
  // threw inside .filter() and broke typing-search entirely. String(v ?? "") makes it crash-proof.
  const searchTokens = search.toLowerCase().split(/\s+/).filter(Boolean);
  // ── Date-specific availability ── The `blocked` column on an item is cumulative across ALL functions
  // (date-agnostic), which over-states unavailability for any single day. When a date is picked we
  // instead count only the qty committed to functions happening ON that date → true blocked / available
  // for that day. Map: { [invId]: qtyBlockedOnDate }, plus which functions block it (for the tooltip).
  // A function row whose deal was cancelled no longer holds stock (cancelling releases `blocks` but never touches `functions`) -
  // left out of the date count the same way the item popup's list already left it out.
  const fnCancelled = (f) => !!f?.eventOrderId && (eventOrders || []).find((e) => e.id === f.eventOrderId)?.status === "cancelled";
  const dateBlock = useMemo(() => {
    if (!availDate) return null;
    // One deal's functions on the same day share the same pieces (set up once at the venue), so per deal an item counts at the MOST
    // any one of its functions needs, not the sum - the rule Studio's own reservation (`blocks`) uses. Summing made a deal with two
    // rows on one date read 110 blocked of 55 (owner report 2026-11-13). Different deals still add up.
    const perDeal = {}; // dealKey -> { invId -> { qty, names[] } }
    const dealPairs = {}; // dealKey -> [{venueName,shift}] — every function of the deal on availDate, regardless of item
    (functions || []).forEach((f) => {
      if (f.date !== availDate || fnCancelled(f)) return;
      const dealKey = f.eventOrderId || f.projectId || f.id;
      const d = perDeal[dealKey] || (perDeal[dealKey] = {});
      // A `functions` row's own venue can be a plain string OR a {type,name,fullAddress} object
      // (regression review, 2026-11-15 — treating the object itself as a venue NAME made
      // fixedVenueFor never match anything, silently turning every entry into "outdoor" and leaving
      // the old flat sum in place). THIS function's own venue is the most direct source and is
      // preferred first; the event_order's functionsDetail entry for this exact date is the next-best
      // (authoritative per-date) source; the event_order's own TOP-LEVEL venue is only function 0's
      // venue and is a last resort for a multi-function deal, never preferred over either of the
      // above (regression review, 2026-11-15, round 2, finding M2 — preferring it unconditionally
      // could misclassify a later function's own, different venue/date).
      const eo = f.eventOrderId ? (eventOrders || []).find((e) => e.id === f.eventOrderId) : null;
      const ownVenueRaw = f.venue;
      const ownVenueName = typeof ownVenueRaw === "string" ? ownVenueRaw : (ownVenueRaw?.name || "");
      const fdMatch = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail.find((x) => x?.date === f.date && (!f.type || x?.fnType === f.type || x?.type === f.type)) : null;
      const eoVenueRaw = eo?.venue;
      const eoVenueName = typeof eoVenueRaw === "string" ? eoVenueRaw : (eoVenueRaw?.name || "");
      const venueName = ownVenueName || fdMatch?.venue || fdMatch?.fnVenue || eoVenueName || "";
      const shift = f.shift || fdMatch?.shift || "";
      // Tracked per DEAL, not per item — a Lunch function that doesn't even touch this item still
      // occupies the day window for whatever IS standing there, so credit-eligibility is decided once
      // per deal+date for the whole event, matching event_fn_venue_shift's own per-EVENT (not
      // per-item) ambiguity check in migration 067 (regression review, 2026-11-15, round 2, finding
      // M1 — a per-item collapse here disagreed with the RPC's own per-event collapse).
      (dealPairs[dealKey] = dealPairs[dealKey] || []).push({ venueName, shift });
      (f.items || []).forEach((it) => {
        if (it.invId == null) return;
        const q = Number(it.qty) || 0; if (q <= 0) return;
        const cur = d[it.invId] || (d[it.invId] = { qty: 0, names: [] });
        cur.qty = Math.max(cur.qty, q);
        cur.names.push(f.name || "Function");
      });
    });
    const byItemEntries = {}; // invId -> [{ qty, venueName, shift }], one per competing deal
    const byItem = {};
    Object.entries(perDeal).forEach(([dealKey, d]) => {
      // Collapse this deal's own functions on this date to ONE representative {venueName,shift} —
      // credit-eligible with ANOTHER deal only when this deal's own functions all agree on exactly
      // one venue and one safe shift group. A deal spanning more than one venue or shift group already
      // needs its own units in more than one window and has nothing left to share (regression review,
      // 2026-11-15 — tagging "whichever function set the max" let a deal already using an item in both
      // windows also look free for an unrelated deal to share with: a real overbook, not just display).
      const { venueName, shift } = collapseVenueShift(dealPairs[dealKey] || []);
      Object.entries(d).forEach(([invId, { qty, names }]) => {
        // The live `blocks` ledger, not this deal's own static per-function snapshot, whenever there's
        // a real entry to read it from — same reasoning as the item popup's own fix (Phase 5):
        // `functions`' own qty is a point-in-time snapshot taken once at auto-confirm time, never
        // corrected as a LATER writer (Studio's reconcile, a re-block, a release) changes the real
        // `blocks` entries. No per-function ambiguity to guard against here the way the popup's fix
        // had to (that one showed one row per FUNCTION of a deal) — blocks entries have no function
        // granularity at all, only per (item, event, date), which is already exactly the per-DEAL
        // total this grouping computes, so it's a clean, unambiguous substitution.
        const live = heldForEventOnDate(readBlocks[invId], dealKey, availDate);
        const everReconciledThisDate = reconciledEventDates.has(dealKey + "|" + availDate);
        const liveQty = live.found ? live.qty : (everReconciledThisDate ? 0 : qty);
        (byItemEntries[invId] = byItemEntries[invId] || []).push({ qty: liveQty, venueName, shift });
        (byItem[invId] = byItem[invId] || []).push({ name: [...new Set(names)].join(" + "), qty: liveQty });
      });
    });
    // Guest rental challans (owner ask 2026-12-18, lib/ims/guestChallanBlocks): held straight in `blocks` with no function row, so they are
    // read from there - a challan's stock reads blocked on its date, named in the hover like a deal.
    Object.entries(readBlocks || {}).forEach(([invId, arr]) => {
      challanHoldsOnDate(arr, availDate).forEach((h) => {
        (byItemEntries[invId] = byItemEntries[invId] || []).push({ qty: h.qty, venueName: "", shift: "" });
        (byItem[invId] = byItem[invId] || []).push({ name: `🧾 Guest challan · ${h.guest || "guest"}`, qty: h.qty });
      });
    });
    // Cross-deal total: different deals at the SAME Fixed Venue property, in a safe day/night shift
    // pairing, share the same standing units rather than each counting in full (owner ask, 2026-11-15
    // — see lib/ims/fixedVenueSharing.js). Everything else (outdoor bookings, same-shift siblings,
    // Sundowner/Evening/unrecognized shifts) still sums exactly as before.
    const m = {};
    Object.entries(byItemEntries).forEach(([invId, entries]) => {
      const ownedQty = Number((inventory || []).find((x) => x.id === invId)?.qty) || 0;
      m[invId] = effectiveBlockedTotal(entries, fvSettings, invId, ownedQty);
    });
    return { qty: m, fns: byItem };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [availDate, functions, eventOrders, readBlocks, fvSettings, inventory, reconciledEventDates]);
  const blockedOf = (i) => dateBlock ? (dateBlock.qty[i.id] || 0) : (i.blocked || 0);
  const availOf = (i) => (Number(i.qty) || 0) - blockedOf(i);

  const filtered = inventory.filter((i) => {
    const haystack = [i.name, i.cat, i.subCat, i.subcategory, i.code, i.id, i.loc, i.location, i.notes, i.unit, i.type]
      .map((v) => String(v ?? "").toLowerCase()).join(" ");
    const matchSearch = searchTokens.every((t) => haystack.includes(t));
    const matchCat = filterCat === "All" || normCat(i.cat) === filterCat;
    const matchSubCat = filterSubCat === "All" || !filterSubCat || normSub(i.subCat) === normSub(filterSubCat);
    const matchType = filterType === "All" || i.type === filterType;
    const matchReview = !filterNeedsReview || i?._needsCatMigration;
    const matchToCheck = !filterToCheck || (invReviewsReady && needsCheck(i, invReviews));
    const matchAvail = !availDate || availOnly === "all"
      || (availOnly === "blocked" && blockedOf(i) > 0)
      || (availOnly === "free" && blockedOf(i) === 0);
    // Department gate — a Furniture-only Dept Head shouldn't see Lighting inventory unless
    // explicitly granted more departments (userDepartments/canSeeDept, lib/ims/deptClassify.js).
    // Unrestricted for everyone until a user actually has a scoped department, same as before this
    // existed. catToDept is a keyword guess, not a stored fact — the admin override map (IMS ->
    // Admin -> Settings -> Master Data -> Sub-Categories -> Departments) is the fix path for a
    // miscategorised item, same override this already leans on for reporting elsewhere.
    const matchDept = canSeeDept(authUser, catToDept(i.cat, settings?.categoryDepartments));
    return matchSearch && matchCat && matchType && matchSubCat && matchReview && matchToCheck && matchAvail && matchDept;
  });
  // the check list reads newest change first
  if (filterToCheck) filtered.sort((a, b) => lastChangeAt(b) - lastChangeAt(a));
  const toCheckCount = invReviewsReady ? inventory.filter((i) => canSeeDept(authUser, catToDept(i.cat, settings?.categoryDepartments)) && needsCheck(i, invReviews)).length : 0;
  const fmtWhen = (ms) => new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  // The list row's own dims+unit, read LIVE off dims_LxWxH (never the separately-cached `size`
  // string — see the render's own comment for why the two can drift). Same L/W/H order `size` was
  // always built in (dimL, dimW, dimH — "Depth, Width, Height" by this form's own field names,
  // despite its label reading "Width × Depth × Height"); re-ordering which axis prints where is a
  // separate question from the unit going stale, so this only fixes the latter.
  const dimsLiveStr = (it) => {
    const d = it?.dims_LxWxH;
    if (!d) return it?.size || "";
    const nums = [d.l, d.w, d.h].filter((v) => v !== "" && v != null);
    return nums.length ? nums.join(" × ") + (d.unit ? ` ${d.unit}` : "") : (it?.size || "");
  };
  const checkItem = async (i) => {
    const err = await markChecked(i, authUser?.name || "");
    if (err) alert("Could not mark it checked: " + err);
  };
  // Rank matches so a name that actually says what was typed surfaces first, instead of filtered
  // results sitting in whatever order `inventory` happened to already be in — an item literally
  // named "Artificial White" used to show BELOW items that only matched via their category/sub-cat/
  // notes containing those words. Array.prototype.sort is stable (spec-guaranteed), so items tied on
  // rank keep their original relative order rather than reshuffling on every keystroke.
  const searchPhrase = search.trim().toLowerCase();
  if (searchPhrase) {
    const rankOf = (i) => {
      const name = String(i.name ?? "").toLowerCase();
      if (name === searchPhrase) return 0;
      if (name.startsWith(searchPhrase)) return 1;
      if (name.includes(searchPhrase)) return 2;
      if (searchTokens.every((t) => name.includes(t))) return 3;
      return 4; // matched only via cat/sub-cat/code/location/notes/unit/type
    };
    filtered.sort((a, b) => rankOf(a) - rankOf(b));
  }
  const totalPages = Math.ceil(filtered.length / INV_PAGE_SIZE);
  const safePage = Math.min(invPage, Math.max(0, totalPages - 1));
  const paged = filtered.slice(safePage * INV_PAGE_SIZE, (safePage + 1) * INV_PAGE_SIZE);

  function startVoice() {
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) return;
    const r = new SR(); r.lang = "en-IN"; r.continuous = false;
    r.onstart = () => setListening(true);
    r.onend = () => setListening(false);
    r.onresult = (e) => setForm((f) => ({ ...f, name: e.results[0][0].transcript }));
    r.start(); voiceRef.current = r;
  }

  function handleImg(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => setForm((f) => ({ ...f, img: ev.target.result }));
    reader.readAsDataURL(file);
  }

  async function addItem() {
    if (!canAdd) return;
    // An item in another department's category would be saved but never show in this user's list (it looks like the add failed): stop and say so.
    const addDept = catToDept(form.cat, settings?.categoryDepartments);
    if (!canSeeDept(authUser, addDept)) {
      window.alert(`"${form.cat}" belongs to the ${addDept} department, which you can't open, so the item would disappear from your list. Pick a category from your own departments.`);
      return;
    }
    let img = form.img || "";
    // Upload base64 to Storage instead of storing raw (prevents 413 payload-too-large)
    if (img && img.startsWith("data:")) {
      try {
        img = await uploadToStorage(img, STORAGE_FOLDERS.INVENTORY);
      } catch (err) { console.warn("[addItem] photo upload error:", err); img = ""; }
    }
    const dims_LxWxH = (form.dimL || form.dimW || form.dimH) ? { l: form.dimL || "", w: form.dimW || "", h: form.dimH || "", unit: form.dimUnit || "Feet" } : null;
    const printable_LxW = (form.printL || form.printW) ? { l: form.printL || "", w: form.printW || "", unit: form.printUnit || "Feet" } : null;
    const size = dims_LxWxH ? [form.dimL, form.dimW, form.dimH].filter(Boolean).join(" × ") + " " + (form.dimUnit || "Feet") : "";
    const qtyNum = parseInt(form.qty) || 0;
    const priceNum = parseFloat(form.price) || 0;
    const costNum = parseFloat(form.cost) || 0;
    const breakNum = parseFloat(form.breakagePct) || 0;
    // Blank = no override, use the sub-category's own cost% (see saveEdit's matching comment).
    const oosRaw = form.oosCostPct;
    const oosNum = (oosRaw === "" || oosRaw === null || oosRaw === undefined) ? undefined : Math.max(0, Number(oosRaw) || 0);
    // Blank = not yet filled in, not "zero fit in a truck" — not used anywhere yet, just captured for later.
    const truckRaw = form.truckLoadQty;
    const truckNum = (truckRaw === "" || truckRaw === null || truckRaw === undefined) ? undefined : Math.max(0, parseInt(truckRaw) || 0);
    const paintNum = form.paintCost ? (parseFloat(form.paintCost) || 0) : 0;
    // OFF unless ticked (owner ask 2026-10-31): no item is paintable because of its category or a colour on file -
    // the department head turns it on per item.
    const paintableFlag = form.paintable === true;
    // Append against the CANONICAL list (prev), not the stale `inventory` closure, and mint a
    // collision-proof id. The old "I"+(length+10) scheme reused ids after deletes — and gave two
    // people adding at once the SAME id — so the upsert (onConflict:"id") silently OVERWROTE an
    // existing row instead of inserting, and the new item "showed as added" but never appeared in
    // the list. A unique id guarantees a real INSERT every time.
    let newId = null;          // captured from the (synchronous) updater so we can reveal the row after
    let newTotal = 0;
    setInventory((prev) => {
      const taken = new Set(prev.map((i) => String(i.id)));
      const mint = () => "I" + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 10) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase();
      let id = mint(); while (taken.has(id)) id = mint();
      newId = id;
      newTotal = prev.length + 1;
      const maxCodeNum = prev.reduce((m, i) => { const n = parseInt(String(i.code || "").split("-")[1], 10); return Number.isFinite(n) && n > m ? n : m; }, 0);
      const code = form.cat.slice(0, 3).toUpperCase() + "-" + String(maxCodeNum + 1).padStart(5, "0");
      return [...prev, {
        id, code, img,
        // Superset schema — write BOTH legacy + new field names (matches saveEdit)
        name: form.name,
        cat: form.cat, category: form.cat,
        subCat: form.subCat, subcategory: form.subCat,
        type: form.type, tier: form.type,
        itemClass: form.itemClass,
        qty: qtyNum, qtyOwned: qtyNum,
        unit: form.unit,
        loc: form.loc, location: form.loc,
        price: priceNum, rentalCost: priceNum,
        cost: costNum,
        breakagePct: breakNum,
        oosCostPct: oosNum,
        truckLoadQty: truckNum,
        canBeMade: form.canBeMade === true, // OFF unless ticked - the department head turns production on per item
        noRepeatDiscount: !!form.noRepeatDiscount,
        baseColour: form.baseColour || "",
        paintCost: paintNum,
        paintable: paintableFlag,
        notes: form.notes || "",
        blocked: 0,
        source: "manual",
        dims_LxWxH, printable_LxW, size,
        photoUrls: img ? [img] : [],
      }];
    });
    setForm({ name: "", cat: defaultAddCat, subCat: "", type: "Budgeted", itemClass: "discrete", qty: "", unit: "Piece", loc: "Production House", price: "", cost: "", breakagePct: 0, oosCostPct: "", truckLoadQty: "", canBeMade: true, noRepeatDiscount: false, dimL: "", dimW: "", dimH: "", dimUnit: "Feet", printL: "", printW: "", printUnit: "Feet", baseColour: "", paintCost: "", notes: "", img: "" });
    setAddModal(false);
    // Reveal the new row: the item is appended at the END, so with active filters or while on
    // page 1 of 20+ it would be off-screen — making a successful save look like "added but not
    // shown". Clear filters and jump to the last page (where it lands), then highlight it.
    // Reset only the filters the new item would not pass; one it passes stays, so adding inside Tenting > Rug carpet keeps you there.
    const catOk = filterCat === "All" || normCat(form.cat) === normCat(filterCat);
    if (!catOk) { setFilterCat("All"); setFilterSubCat("All"); }
    else if (filterSubCat !== "All" && normSub(form.subCat) !== normSub(filterSubCat)) setFilterSubCat("All");
    if (filterType !== "All" && form.type !== filterType) setFilterType("All");
    if (search && !String(form.name || "").toLowerCase().includes(String(search).toLowerCase().trim())) setSearch("");
    setFilterNeedsReview(false);
    setInvPage(Math.max(0, Math.ceil(newTotal / INV_PAGE_SIZE) - 1));
    setJustAddedId(newId);
    setTimeout(() => setJustAddedId((cur) => (cur === newId ? null : cur)), 6000);
  }

  function deleteItem(id) {
    if (!canDelete) return;
    setDeleteTyped("");
    setDeleteConfirmId(id);
  }
  function confirmDeleteItem() {
    if (!canDelete) return;
    if (deleteTyped.trim().toUpperCase() !== "DELETE") return; // the button is disabled until then; this refuses the write too
    const id = deleteConfirmId;
    const it = inventory.find((i) => i.id === id);
    setDeleteConfirmId(null);
    setDeleteTyped("");
    if (!id) return;
    setInventory((prev) => prev.filter((i) => i.id !== id), [id]);
    // who deleted what - the audit log keeps the row, but not the person (owner ask 2026-12-02: "delete kisne kiya")
    logWrite(authUser, "inventory.delete", { targetType: "inventory", targetId: id, targetName: it?.name || id, ok: true,
      detail: { qty: Number(it?.qty) || 0, cat: it?.cat || it?.category || "", subCat: it?.subCat || it?.subcategory || "" } });
  }

  // ── Edit handlers ────────────────────────────────────────────────────────
  // kitIdx: open straight on that kit's tab (the sub-category's kit list below the tabs jumps here).
  function openEdit(itemId, kitIdx = 0) {
    const it = inventory.find((i) => i.id === itemId);
    if (!it) return;
    const ownParts = Array.isArray(it.subItems) ? it.subItems.map((s) => (s.patternId ? { patternId: s.patternId, qty: Number(s.qty) || 1 } : { itemId: s.itemId, qty: Number(s.qty) || 1 })) : [];
    const kitsAll = [{ id: DEFAULT_KIT_ID, name: it.kitName || "Kit 1", subItems: ownParts },
      ...(Array.isArray(it.altKits) ? it.altKits : []).map((k) => ({ id: k.id, name: k.name || "", subItems: normKitParts(k.subItems) }))];
    const tab = Math.max(0, Math.min(Number(kitIdx) || 0, kitsAll.length - 1));
    // Pre-populate form from item, reading BOTH legacy + new spec field names per superset schema
    const form = {
      id: it.id,
      name: it.name || "",
      cat: it.cat || it.category || "Floral",
      subCat: it.subCat || it.subcategory || "",
      type: it.type || it.tier || "Budgeted",
      itemClass: it.itemClass || "discrete",
      qty: String(it.qty ?? it.qtyOwned ?? ""),
      unit: it.unit || "Piece",
      loc: it.loc || it.location || "",
      price: String(it.price ?? it.rentalCost ?? ""),
      cost: String(it.cost ?? ""),
      breakagePct: it.breakagePct ?? 0,
      oosCostPct: it.oosCostPct ?? "",
      truckLoadQty: it.truckLoadQty ?? "",
      canBeMade: it.canBeMade === true, // shown as it really is: an item nobody ticked is not made
      noRepeatDiscount: !!it.noRepeatDiscount,
      // kg in ONE piece of an artificial flower / green item counted in pieces (lib/studio/artStockFallback.js) - blank = not known
      kgPerPiece: kgPerPieceOf(it) > 0 ? String(it.kgPerPiece) : "",
      notes: it.notes || "",
      img: it.img || (Array.isArray(it.photoUrls) && it.photoUrls[0]) || "",
      dimL: it.dims_LxWxH?.l ?? "",
      dimW: it.dims_LxWxH?.w ?? "",
      dimH: it.dims_LxWxH?.h ?? "",
      dimUnit: it.dims_LxWxH?.unit || "Feet",
      baseColour: it.baseColour || "",
      paintCost: String(it.paintCost ?? ""),
      paintable: it.paintable,   // undefined for legacy items → display falls back to keyword/data default
      printL: it.printable_LxW?.l ?? "",
      printW: it.printable_LxW?.w ?? "",
      printUnit: it.printable_LxW?.unit || "Feet",
      isKit: Array.isArray(it.subItems) && it.subItems.length > 0,
      kitFabric: Array.isArray(it.kitFabric) ? it.kitFabric.map((p) => ({ ...p, qty: p.qty ?? "" })) : [], // cloth from Fabric Stock (lib/studio/kitFabric.js)
      kitBase: it.kitBase ?? 0,
      // Every kit of the item, Kit 1 (its own subItems) first; the tab being edited is the one in subItems (kitsOf).
      subItems: kitsAll[tab].subItems,
      kits: kitsAll,
      kitTab: tab,
    };
    setEditForm(form);
    editFormAtOpenRef.current = editFormSig(form);
    setEditModal(itemId);
    setDetailItem(null); // close detail modal if it was open
    setKitCompSearch("");
  }

  async function handleEditPhoto(e) {
    if (!canImages) return;
    const file = e.target.files?.[0]; if (!file) return;
    setEditPhotoUploading(true);
    try {
      const compressed = await compressImageForUpload(file);
      const url = await uploadToStorage(compressed, STORAGE_FOLDERS.INVENTORY);
      setEditForm((f) => ({ ...f, img: url }));
    } catch (err) {
      alert("Photo upload failed: " + (err.message || "unknown error"));
    } finally {
      setEditPhotoUploading(false);
      if (editPhotoInputRef.current) editPhotoInputRef.current.value = ""; // allow re-pick of same file
    }
  }

  // §7.9.5 — kit price = base rental (the kit's own assembly/shell charge) + Σ(component rental × qty).
  // Flower-recipe add-ons (si.patternId) contribute nothing here — a pure denotation that this kit
  // includes flowers; their studio rate is added separately wherever the kit is priced
  // (getElPriceFromInventory in StudioApp.jsx), not into this rental total.
  // A component that is itself a kit prices live via this same function (recursively) instead of
  // its own stale `price` column, so a kit nested inside another kit stays correct everywhere —
  // mirrors kitTotalFromInventory in lib/ims/helpers.js. `ancestry` (kit ids on the current
  // recursion path, not shared across sibling branches) stops a genuine cycle from looping forever.
  function kitPriceFrom(subItems, base = 0, ancestry) {
    const b = Number(base) || 0;
    if (!Array.isArray(subItems)) return b;
    const path = ancestry ? new Set(ancestry) : new Set();
    return b + subItems.reduce((sum, si) => {
      if (si.patternId) return sum;
      const c = inventory.find((i) => i.id === si.itemId);
      if (!c) return sum;
      const cIsKit = Array.isArray(c.subItems) && c.subItems.length > 0;
      if (cIsKit && path.has(c.id)) return sum;
      const r = cIsKit ? kitPriceFrom(c.subItems, Number(c.kitBase) || 0, new Set(path).add(c.id)) : (Number(c.price ?? c.rentalCost) || 0);
      return sum + r * (Number(si.qty) || 0);
    }, 0);
  }

  // ── MORE THAN ONE KIT ── (lib/studio/kitVariants.js) The editor works on one kit at a time: the open tab's parts are editForm.subItems,
  // so every existing component control edits whichever kit is open; kitsOf folds them back into the full list.
  const kitsOf = (f) => {
    const base = Array.isArray(f.kits) && f.kits.length ? f.kits : [{ id: DEFAULT_KIT_ID, name: "Kit 1", subItems: [] }];
    const t = Math.min(Number(f.kitTab) || 0, base.length - 1);
    return base.map((k, i) => (i === t ? { ...k, subItems: f.subItems || [] } : k));
  };
  // What the form holds, whichever kit tab is open - switching tabs is not a change.
  const editFormSig = (f) => JSON.stringify({ ...f, kits: kitsOf(f), subItems: undefined, kitTab: undefined });
  const openKitTab = (i) => setEditForm((f) => { const kits = kitsOf(f); return { ...f, kits, kitTab: i, subItems: kits[i].subItems }; });
  // A new kit starts empty - the user builds it part by part (owner ask 2026-11-07; it used to copy the open kit). A kit left
  // empty is dropped on save.
  const addKit = () => setEditForm((f) => {
    const kits = kitsOf(f);
    const k = { id: "k" + Date.now().toString(36), name: `Kit ${kits.length + 1}`, subItems: [] };
    return { ...f, kits: [...kits, k], kitTab: kits.length, subItems: k.subItems };
  });
  // Open another item's kit from the sub-category list. Unsaved edits here are saved first, after asking; nothing to save, it just goes.
  const jumpToKit = async (itemId, kitId) => {
    const other = inventory.find((x) => x.id === itemId);
    const kitIdx = Math.max(0, [DEFAULT_KIT_ID, ...(Array.isArray(other?.altKits) ? other.altKits.map((k) => k.id) : [])].indexOf(kitId));
    if (editFormSig(editForm) !== editFormAtOpenRef.current) {
      const ok = await confirm({ title: `Save ${editForm.name || "this item"} first?`, body: `Your changes here are saved, then ${other?.name || "the other item"} opens.`, confirmLabel: "Save & open", danger: false });
      if (!ok) return;
      saveEdit();
    }
    openEdit(itemId, kitIdx);
  };
  const renameKit = (i, name) => setEditForm((f) => ({ ...f, kits: kitsOf(f).map((k, j) => (j === i ? { ...k, name } : k)) }));
  const removeKit = (i) => setEditForm((f) => {
    if (!(i > 0)) return f;
    const kits = kitsOf(f).filter((_, j) => j !== i);
    const cur = Number(f.kitTab) || 0;
    const t = cur === i ? 0 : cur > i ? cur - 1 : cur;
    return { ...f, kits, kitTab: t, subItems: kits[t].subItems };
  });

  function saveEdit() {
    if (!canAdd) return;
    const f0 = editForm;
    // Kit 1 is the item's own subItems (its price and what it blocks); the others go to altKits, empty ones dropped.
    const allKits = kitsOf(f0);
    const f = { ...f0, subItems: allKits[0].subItems };
    if (!f.id) return;
    const lNum = parseFloat(f.dimL), wNum = parseFloat(f.dimW), hNum = parseFloat(f.dimH);
    const hasDims = !isNaN(lNum) || !isNaN(wNum) || !isNaN(hNum);
    const dimsObj = hasDims ? {
      l: isNaN(lNum) ? null : lNum,
      w: isNaN(wNum) ? null : wNum,
      h: isNaN(hNum) ? null : hNum,
      unit: f.dimUnit || "Feet",
    } : null;
    const sizeStr = hasDims
      ? [f.dimL, f.dimW, f.dimH].filter((v) => v !== "" && v !== null && v !== undefined).join(" × ") + (f.dimUnit ? " " + f.dimUnit : "")
      : "";
    const qtyNum = parseInt(f.qty) || 0;
    const isKit = !!f.isKit && Array.isArray(f.subItems) && f.subItems.length > 0;
    const cleanSubItems = isKit ? f.subItems.filter((s) => s.itemId || s.patternId).map((s) => (s.patternId ? { patternId: s.patternId, qty: Number(s.qty) || 1 } : { itemId: s.itemId, qty: Number(s.qty) || 1 })) : [];
    // When item is a kit, rental price = auto-summed component cost (overrides manual field)
    const kitBaseNum = isKit ? (Number(f.kitBase) || 0) : 0;
    const priceNum = isKit ? kitPriceFrom(cleanSubItems, kitBaseNum) : (parseFloat(f.price) || 0);
    const costNum = parseFloat(f.cost) || 0;
    const breakNum = parseFloat(f.breakagePct) || 0;
    // Blank = "no override, use the sub-category's own cost%" — not 0, which would mean "free when
    // short". Only a number the admin actually typed gets stored.
    const oosRaw = f.oosCostPct;
    const oosNum = (oosRaw === "" || oosRaw === null || oosRaw === undefined) ? undefined : Math.max(0, Number(oosRaw) || 0);
    // Blank = not yet filled in, not "zero fit in a truck" — not used anywhere yet, just captured for later.
    const truckRaw = f.truckLoadQty;
    const truckNum = (truckRaw === "" || truckRaw === null || truckRaw === undefined) ? undefined : Math.max(0, parseInt(truckRaw) || 0);
    setInventory((prev) => prev.map((i) => {
      if (i.id !== f.id) return i;
      const next = {
        ...i,
        name: f.name,
        cat: f.cat, category: f.cat,
        subCat: f.subCat, subcategory: f.subCat,
        type: f.type, tier: f.type,
        itemClass: f.itemClass,
        qty: qtyNum, qtyOwned: qtyNum,
        unit: f.unit,
        loc: f.loc, location: f.loc || null,
        price: priceNum, rentalCost: priceNum,
        cost: costNum,
        breakagePct: breakNum,
        oosCostPct: oosNum,
        truckLoadQty: truckNum,
        canBeMade: f.canBeMade === true,
        noRepeatDiscount: !!f.noRepeatDiscount,
        // blank / 0 / not a number clears it - the artificial stock rule then puts no limit on this item (never a guess)
        kgPerPiece: kgPerPieceOf({ kgPerPiece: f.kgPerPiece }) || undefined,
        notes: f.notes,
        img: f.img,
        photoUrls: f.img ? [f.img] : [],
        baseColour: f.baseColour || "",
        paintCost: f.paintCost !== "" && f.paintCost != null ? (parseFloat(f.paintCost) || 0) : (i.paintCost ?? 0),
        paintable: f.paintable === true, // OFF unless ticked (2026-10-31) - never inferred from the category
        subItems: cleanSubItems,
        // cloth this item takes from Fabric Stock, per one (lib/studio/kitFabric.js) - counted in Fabric Stock / planning, not priced
        kitFabric: !isKit ? undefined : (() => { const rows = (Array.isArray(f.kitFabric) ? f.kitFabric : []).map((p) => ({ qty: Number(p.qty) || 0 })).filter((p) => p.qty > 0); return rows.length ? rows : undefined; })(),
        kitName: isKit && allKits.length > 1 ? (String(allKits[0].name || "").trim() || undefined) : undefined,
        altKits: isKit ? (() => { const alts = allKits.slice(1).map((k, j) => ({ id: k.id, name: String(k.name || "").trim() || `Kit ${j + 2}`, subItems: normKitParts(k.subItems) })).filter((k) => k.subItems.length); return alts.length ? alts : undefined; })() : undefined,
        kitBase: kitBaseNum,
        printable_LxW: (f.printL || f.printW) ? { l: f.printL || "", w: f.printW || "", unit: f.printUnit || "Feet" } : (i.printable_LxW || null),
      };
      if (hasDims) {
        next.dims_LxWxH = dimsObj;
        next.size = sizeStr;
      }
      // Auto-strip flags: any save = approval; price/dims clears the corresponding flag
      if (priceNum > 0 && i._needsPricing) delete next._needsPricing;
      if (hasDims && i._dimUnitMismatch) delete next._dimUnitMismatch;
      if (i._pendingApproval) delete next._pendingApproval;
      const stillLegacy = f.cat === "Stage" || f.cat === "Structural" || f.cat === "Consumable" || f.cat === "Floral" || f.cat === "Lighting" || f.cat === "Furniture" || f.cat === "Fabric" || f.cat === "Props";
      if (!stillLegacy) {
        if (i._needsCatMigration) delete next._needsCatMigration;
        if (i._legacyCat) delete next._legacyCat;
        if (i._catAutoMigrated) delete next._catAutoMigrated;
      }
      return next;
    }));
    setEditModal(null);
    setEditForm({});
  }

  // Blocks the item for the SELECTED FUNCTION'S OWN DATE only, via the real dated `blocks` table —
  // not the flat `inventory.blocked` counter. `blocked` has no date and nothing ever decrements it
  // (see getAvailableQty/getStudioAvailable, which subtract it unconditionally on every date,
  // forever), so a block made here for one function used to sit there reducing availability for
  // every OTHER date too, with no way to release it short of editing the row directly. Writing a
  // dated entry instead makes this indistinguishable from any other reservation (confirmed/held,
  // same table Studio/Deal Check/Calendar already read) — scoped to this one date, and releasable
  // the same way (releaseBlocks, or the block's own status flipping to "released").
  //
  // Writes through applyBlocksRpc (apply_block_ops, migration 066) — Phase 2b of the 2026-11-14
  // inventory-blocks audit: this used to be a plain local read-modify-write (addBlock + setBlocks),
  // racy against any other writer touching the same item in the same few seconds, with its own
  // availability check against the (possibly already-stale) local readBlocks snapshot. 'cap' — not
  // 'reject' — to actually deliver what the submit button has always promised ("🔒 Block Item
  // (partial)" when isShort): reserve whatever real stock covers, report the rest, rather than
  // either silently succeeding for the full requested qty or hard-refusing the whole action.
  async function blockItem() {
    if (!canBlock) return;
    const inv = inventory.find((i) => i.id === blockModal);
    const fn = functions.find((f) => f.id === blockForm.fnId);
    if (!inv || !fn) return;
    const qty = parseInt(blockForm.qty) || 1;
    const sizeClass = String(blockForm.sizeClass || "M").toUpperCase();
    // Tagged "ims-manual" — a deliberate human ops decision, outside Studio's build entirely. Studio's
    // own sold-deal reconcile (reconcileSoldInventoryBlocks) reads this tag and must never release it
    // just because Studio's own build doesn't need this item.
    const res = await applyBlocksRpc([appendOp({ itemId: blockModal, eventId: fn.eventOrderId || fn.id, date: fn.date, qty, source: "ims-manual" })], { onShort: "cap" });
    if (res.error || !res.applied) return; // genuine write failure — applyBlocksRpc already surfaced it
    const short = shortfallsOf(res)[0];
    const grantedQty = short ? Math.max(0, qty - Number(short.short || 0)) : qty;
    if (grantedQty <= 0) { alert("Insufficient available qty for this function's date — nothing was reserved."); return; }
    if (short) alert(`Only ${grantedQty} of ${qty} requested were available and have been reserved.`);
    setFunctions((prev) => prev.map((f) => f.id === blockForm.fnId ? { ...f, items: [...f.items, { invId: blockModal, qty: grantedQty, dept: blockForm.dept, remark: blockForm.remark, sizeClass }] } : f));
    setBlockModal(null);
    setBlockForm({ fnId: "", qty: 1, dept: "Flower", remark: "", sizeClass: "M" });
  }

  // ── Bulk Block ──────────────────────────────────────────────────────────────
  function toggleBulkItem(id) {
    setBulkSel((prev) => {
      const n = { ...prev };
      if (n[id]) delete n[id];
      else { const inv = inventory.find((i) => i.id === id); n[id] = { qty: 1, dept: "Flower", remark: "", max: inv.qty - (inv.blocked || 0) }; }
      return n;
    });
  }
  function updateBulkItem(id, field, val) { setBulkSel((prev) => ({ ...prev, [id]: { ...prev[id], [field]: val } })); }

  // Same fix as blockItem above — dated `blocks` entries for bulkFnId's own date, not the
  // permanent, date-less `inventory.blocked` counter. One RPC call covers every selected item (its
  // own row lock per item, same transaction) — 'cap' so one short item never blocks the rest of the
  // batch; any items that came up short are reported in a single summary afterward.
  async function submitBulk() {
    if (!bulkFnId) return;
    const fn = functions.find((f) => f.id === bulkFnId);
    if (!fn) return;
    const entries = Object.entries(bulkSel);
    if (!entries.length) return;
    const eventId = fn.eventOrderId || fn.id;
    // Tagged "ims-manual" — see blockItem's identical comment.
    const ops = entries.map(([invId, e]) => appendOp({ itemId: invId, eventId, date: fn.date, qty: parseInt(e.qty || 1), source: "ims-manual" }));
    const res = await applyBlocksRpc(ops, { onShort: "cap" });
    if (res.error || !res.applied) return; // genuine write failure — applyBlocksRpc already surfaced it
    const shortByItem = new Map(shortfallsOf(res).map((s) => [s.item_id, Number(s.short) || 0]));
    const granted = entries.map(([invId, e]) => {
      const requested = parseInt(e.qty || 1);
      const short = shortByItem.get(invId) || 0;
      return [invId, e, Math.max(0, requested - short)];
    });
    if (shortByItem.size) {
      const summary = granted.filter(([invId]) => shortByItem.has(invId))
        .map(([invId, , grantedQty]) => { const it = inventory.find((i) => i.id === invId); return `${it?.name || invId} (${grantedQty}/${parseInt(bulkSel[invId]?.qty || 1)})`; })
        .join(", ");
      alert(`Some items couldn't be fully reserved — reserved as available: ${summary}`);
    }
    setFunctions((prev) => prev.map((f) => f.id === bulkFnId ? { ...f, items: [...f.items, ...granted.filter(([, , g]) => g > 0).map(([invId, e, g]) => ({ invId, qty: g, dept: e.dept, remark: e.remark }))] } : f));
    setBulkModal(false); setBulkFnId(""); setBulkSel({}); setBulkSearch("");
  }

  const bulkFiltered = inventory.filter((i) => {
    const avail = i.qty - (i.blocked || 0);
    return avail > 0 && (!bulkSearch || i.name.toLowerCase().includes(bulkSearch.toLowerCase()));
  });

  // ── Excel Import ─────────────────────────────────────────────────────────────
  function handleExcelFile(e) {
    const file = e.target.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const XLSX = window.XLSX;
        if (!XLSX) { alert("Excel library not loaded yet, try again"); return; }
        const wb = XLSX.read(ev.target.result, { type: "binary" });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: "" });
        setImportRows(rows);
        // Auto-map columns
        const cols = rows.length ? Object.keys(rows[0]) : [];
        const map = {};
        cols.forEach((c) => {
          const cl = c.toLowerCase();
          if (/name|item|product|description/.test(cl)) map.name = c;
          else if (/category|type|group/.test(cl) && !map.cat) map.cat = c;
          else if (/segment|tier|inventory/.test(cl)) map.type = c;
          else if (/qty|quantity|stock|count/.test(cl)) map.qty = c;
          else if (/unit|uom/.test(cl)) map.unit = c;
          else if (/location|warehouse|godown/.test(cl)) map.loc = c;
          else if (/box|container|carton/.test(cl)) map.boxId = c;
          else if (/note|remark/.test(cl)) map.notes = c;
          else if (/price|rental/.test(cl)) map.price = c;
          else if (/cost|purchase/.test(cl)) map.cost = c;
        });
        setImportMap(map);
        const checked = {};
        rows.forEach((_, i) => { checked[i] = true; });
        setImportChecked(checked);
        setImportStep(2);
      } catch (err) { alert("Error reading file: " + err.message); }
    };
    reader.readAsBinaryString(file);
  }

  function doImport() {
    let added = 0, updated = 0, skipped = 0;
    // Collision-proof id minting (same scheme as addItem). The old "I"+(length+added+10)
    // scheme reused ids after deletes and collided with existing rows, so the upsert
    // (onConflict:"id") silently OVERWROTE a real row instead of inserting — the import
    // reported "added" but the item never appeared. `taken` accumulates across this run so
    // duplicates within one import can't clash either.
    const taken = new Set(inventory.map((i) => String(i.id)));
    const mintId = () => "I" + (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 10) : Date.now().toString(36) + Math.random().toString(36).slice(2, 6)).toUpperCase();
    importRows.forEach((row, i) => {
      if (!importChecked[i]) return;
      const name = String(row[importMap.name] || "").trim();
      if (!name) { skipped++; return; }
      const qty = parseInt(row[importMap.qty] || 0) || 0;
      const existing = inventory.find((inv) => inv.name.toLowerCase() === name.toLowerCase());
      if (existing) {
        if (importMode === "add") return;
        setInventory((prev) => prev.map((inv) => inv.id === existing.id ? { ...inv, qty: inv.qty + qty } : inv));
        updated++;
      } else {
        if (importMode === "update") return;
        let id = mintId(); while (taken.has(id)) id = mintId();
        taken.add(id);
        const newItem = {
          id, name, cat: String(row[importMap.cat] || "Floral"), type: String(row[importMap.type] || "Budgeted"), itemClass: "discrete",
          qty, unit: String(row[importMap.unit] || "Piece"), loc: String(row[importMap.loc] || ""), boxId: String(row[importMap.boxId] || ""),
          notes: String(row[importMap.notes] || ""), price: parseFloat(row[importMap.price] || 0) || 0, cost: parseFloat(row[importMap.cost] || 0) || 0,
          breakagePct: 0, blocked: 0, img: "", source: "import",
        };
        setInventory((prev) => [...prev, newItem]);
        added++;
      }
    });
    setImportDone({ added, updated, skipped });
    setImportStep(4);
  }

  // Scoped to departments this user may see (canSeeDept/deptClassify.js) — the per-row table below
  // already gates on this (matchDept, in `filtered`); the chip counts must match, or a Furniture-only
  // dept head learns Structure's exact stock count from the tab itself despite never being able to
  // open a single Structure row.
  const visibleInventory = inventory.filter((i) => canSeeDept(authUser, catToDept(i.cat, settings?.categoryDepartments)));
  // Category chips: normalised + counted so "Flower"/"Floral"/"Florals" collapse to one chip.
  const catCounts = {};
  for (const i of visibleInventory) { const c = normCat(i.cat) || "Uncategorised"; catCounts[c] = (catCounts[c] || 0) + 1; }
  const catChips = Object.keys(catCounts).sort((a, b) => catCounts[b] - catCounts[a]); // busiest first
  const selItem = inventory.find((i) => i.id === detailItem);
  useEffect(() => { setSelAllDates(false); }, [detailItem]);
  const blockInv = inventory.find((i) => i.id === blockModal);
  const deleteConfirmInv = inventory.find((i) => i.id === deleteConfirmId);
  // what this item is still held for from today on - said in the delete box, so nobody removes stock an event is counting on
  const deleteHeld = (() => {
    if (!deleteConfirmId) return { events: 0, qty: 0 };
    const today = localToday();
    const live = (blocks?.[deleteConfirmId] || []).filter((b) => isLiveBlockStatus(b) && String(b?.date || "") >= today);
    return { events: new Set(live.map((b) => b?.eventId || b?.eoId || "")).size, qty: live.reduce((m, b) => Math.max(m, blockEntryQty(b)), 0) };
  })();

  // Distinct sub-categories across ALL inventory (not scoped to the active category filter) —
  // powers the "Move Sub-Category" bulk-reassign modal below.
  const allSubCounts = {};
  for (const i of inventory) {
    const s = String(i.subCat ?? i.subcategory ?? "").trim();
    if (s) allSubCounts[s] = (allSubCounts[s] || 0) + 1;
  }
  const allSubOptions = Object.keys(allSubCounts).sort((a, b) => a.localeCompare(b));
  async function moveSubcatItems() {
    const from = moveFromSub;
    const to = moveToSub.trim();
    if (!from || !to || from === to) return;
    const n = allSubCounts[from] || 0;
    if (!(await confirm({ title: `Move ${n} item(s)?`, body: `From "${from}" to "${to}".`, confirmLabel: "Move", danger: false }))) return;
    setInventory((prev) => prev.map((i) => {
      const cur = String(i.subCat ?? i.subcategory ?? "").trim();
      return cur === from ? { ...i, subCat: to, subcategory: to } : i;
    }));
    setMoveSubcatModal(false); setMoveFromSub(""); setMoveToSub("");
    alert(`✅ Moved ${n} item(s) to "${to}".`);
  }

  return (
    <div className="space-y-4">
      {confirmDialog}
      {/* Toolbar — smart search + chip filters.
          Phone layout (owner ask 2026-11-20, "use ui laws"): one job per row, in the order they are used —
          find (search, with the count inside it), act (Add / Move as two equal buttons, Add the primary),
          narrow (the filter toggles, then the date, then category and type). Fewer things at once (Hick):
          the date panel folds behind one button, category chips scroll on one line instead of four, the
          four types are one segmented control. Every phone tap target is ≥ 40px tall (Fitts). md and up
          keep the desktop layout: one wrapping row, every chip visible. */}
      <div className="space-y-2.5">
        {/* Row 1: search box + result count + filter toggles + actions */}
        <div className="flex flex-col gap-2.5 md:flex-row md:flex-wrap md:items-center md:gap-2">
          <div className="relative w-full md:w-72 md:max-w-full">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-sm pointer-events-none">🔍</span>
            {/* text-base on a phone: iOS zooms the page into any input under 16px */}
            <input value={search} onChange={(e) => { setSearch(e.target.value); setInvPage(0); }}
              placeholder="Search name, code, location, notes…" aria-label="Search inventory"
              className="w-full border border-gray-300 rounded-xl pl-9 pr-24 md:pr-8 py-2.5 md:py-2 text-base md:text-sm bg-white focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100 outline-none" />
            <span className="md:hidden absolute right-9 top-1/2 -translate-y-1/2 text-[11px] text-gray-400 font-medium tabular-nums pointer-events-none">{filtered.length}/{visibleInventory.length}</span>
            {search && (
              <button onClick={() => { setSearch(""); setInvPage(0); }} title="Clear search" aria-label="Clear search"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 flex items-center justify-center rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 text-sm">✕</button>
            )}
          </div>
          <span className="hidden md:inline text-xs text-gray-500 font-medium">{filtered.length} of {visibleInventory.length}</span>
          {/* Actions — on a phone, two equal buttons under the search (Add is the primary); desktop: pushed right */}
          <div className="grid grid-cols-2 gap-2 md:flex md:order-last md:ml-auto">
            <button onClick={() => { setMoveFromSub(""); setMoveToSub(""); setMoveSubcatModal(true); }}
              className="bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-3 md:px-4 py-2.5 md:py-2 rounded-xl md:rounded-lg text-sm font-medium whitespace-nowrap">🔀 Move Sub-Category</button>
            {canAdd && <button onClick={() => { setPhotoModal(false); setBulkModal(false); setImportModal(false); { const fc = filterCat !== "All" ? addCatLabels.find((c) => normCat(c) === normCat(filterCat)) : null; setForm({ name: "", cat: fc || defaultAddCat, subCat: fc && filterSubCat !== "All" ? filterSubCat : "", type: "Budgeted", itemClass: "discrete", qty: "", unit: "Piece", loc: "Production House", price: "", cost: "", breakagePct: 0, dimL: "", dimW: "", dimH: "", dimUnit: "Feet", printL: "", printW: "", printUnit: "Feet", baseColour: "", paintCost: "", notes: "", img: "" }); } setPhotoImg(null); setPhotoReady(false); setPhotoError(""); setAddModal(true); }} className="bg-indigo-600 hover:bg-indigo-700 text-white px-4 py-2.5 md:py-2 rounded-xl md:rounded-lg text-sm font-semibold whitespace-nowrap shadow-sm">+ Add Item</button>}
          </div>
          {/* Filter toggles — one scrolling line on a phone; inline with the search on desktop (md:contents) */}
          <div className="flex gap-2 items-center overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:contents">
            {invReviewsReady && (
              <button onClick={() => { setFilterToCheck(!filterToCheck); setInvPage(0); }} aria-pressed={filterToCheck}
                title="Items added or edited, newest first - they leave this list once an Admin marks them checked"
                className={"shrink-0 px-3 py-2 md:py-1.5 rounded-full text-sm font-medium transition-all border-2 whitespace-nowrap " + (filterToCheck ? "bg-emerald-600 text-white border-emerald-700" : toCheckCount ? "bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100" : "bg-white text-gray-500 border-gray-200 hover:bg-gray-50")}>
                🆕 New / edited ({toCheckCount})
              </button>
            )}
            {needsReviewCount > 0 && (
              <button onClick={() => { setFilterNeedsReview(!filterNeedsReview); setInvPage(0); }} aria-pressed={filterNeedsReview}
                className={"shrink-0 px-3 py-2 md:py-1.5 rounded-full text-sm font-medium transition-all border-2 whitespace-nowrap " + (filterNeedsReview ? "bg-amber-500 text-white border-amber-600" : "bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100")}>
                🏷️ Needs Review ({needsReviewCount})
              </button>
            )}
            {normaliseTargets.length > 0 && (
              <button onClick={normaliseCategories} title="Permanently rewrite old spellings (e.g. Flower → Florals) to the current Studio categories"
                className="shrink-0 px-3 py-2 md:py-1.5 rounded-full text-sm font-medium transition-all border-2 bg-emerald-50 text-emerald-800 border-emerald-300 hover:bg-emerald-100 whitespace-nowrap">
                ✨ Normalise categories ({normaliseTargets.length})
              </button>
            )}
            {(search || filterCat !== "All" || filterSubCat !== "All" || filterType !== "All" || filterNeedsReview || filterToCheck) && (
              <button onClick={() => { setSearch(""); setFilterCat("All"); setFilterSubCat("All"); setFilterType("All"); setFilterNeedsReview(false); setFilterToCheck(false); setSubChipSearch(""); setInvPage(0); }}
                className="shrink-0 px-2 py-2 md:py-0 text-xs font-medium text-indigo-600 hover:underline whitespace-nowrap">Clear all filters</button>
            )}
          </div>
        </div>

        {/* Row 1.5: Availability as of a date — see what's blocked / free for a specific day.
            Phone: folded behind one button (it is used now and then, and the open panel took a fifth of the
            screen); open while a date is set. Desktop: always open, as before. */}
        {!availDate && (
          <button type="button" onClick={() => setAvailOpen((o) => !o)} aria-expanded={availOpen}
            className={"md:hidden w-full flex items-center justify-between gap-2 bg-sky-50 border border-sky-200 px-3 py-2.5 text-sm font-semibold text-sky-800 " + (availOpen ? "rounded-t-xl border-b-0" : "rounded-xl")}>
            <span>📅 Availability on date</span>
            <span aria-hidden="true" className={"text-sky-500 text-xs transition-transform " + (availOpen ? "rotate-90" : "")}>▸</span>
          </button>
        )}
        <div className={(availDate || availOpen ? "flex" : "hidden") + " md:flex flex-wrap items-center gap-2 bg-sky-50 border border-sky-200 px-3 py-2.5 md:py-2 md:rounded-lg md:mt-0 " + (availOpen && !availDate ? "rounded-b-xl border-t-0 -mt-2.5 md:border-t" : "rounded-xl")}>
          <span className={(availDate ? "" : "hidden md:inline ") + "text-xs font-semibold text-sky-800"}>📅 Availability on date</span>
          <input type="date" value={availDate} onChange={(e) => { setAvailDate(e.target.value); setInvPage(0); }} aria-label="Availability on date" className="border border-sky-300 rounded-lg px-2 py-1.5 md:py-1 text-base md:text-sm bg-white" />
          {availDate ? (<>
            <div className="flex gap-1">
              {[["all", "All"], ["blocked", "🔒 Blocked"], ["free", "✅ Fully free"]].map(([k, l]) => (
                <button key={k} onClick={() => { setAvailOnly(k); setInvPage(0); }} aria-pressed={availOnly === k}
                  className={"px-2.5 py-1.5 md:py-1 rounded-full text-xs font-medium transition-all " + (availOnly === k ? "bg-sky-600 text-white" : "bg-white text-sky-700 border border-sky-200 hover:bg-sky-100")}>{l}</button>
              ))}
            </div>
            <span className="text-[11px] text-sky-700">Avail & Blkd columns now show <b>this date only</b> — {inventory.reduce((s, i) => s + (blockedOf(i) > 0 ? 1 : 0), 0)} item(s) blocked</span>
            <button onClick={() => { setAvailDate(""); setAvailOnly("all"); setInvPage(0); }} className="text-xs text-sky-600 hover:underline ml-1">Clear date</button>
          </>) : (
            <span className="text-[11px] text-sky-600">Pick a date to see exactly what's committed that day (otherwise columns show all-time blocked).</span>
          )}
        </div>

        {/* Row 2: Category chips (replaces the dropdown). Phone: one line that scrolls sideways instead of four
            wrapped lines before the first item, with "+N ›" / "‹" buttons on its edges saying there is more (catScroll). */}
        <div className="relative">
        {catScroll.left && (
          <button type="button" onClick={() => scrollCatRow(-1)} aria-label="Show earlier categories"
            className="md:hidden absolute left-0 top-0 bottom-0 z-10 pr-4 pl-0.5 flex items-center bg-gradient-to-r from-gray-50 via-gray-50 to-transparent">
            <span className="w-8 h-8 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-600 text-base leading-none">‹</span>
          </button>
        )}
        {catScroll.rightCount > 0 && (
          <button type="button" onClick={() => scrollCatRow(1)} aria-label={`${catScroll.rightCount} more categories`}
            className="md:hidden absolute right-0 top-0 bottom-0 z-10 pl-6 pr-0.5 flex items-center bg-gradient-to-l from-gray-50 via-gray-50 to-transparent">
            <span className="h-8 pl-2.5 pr-2 rounded-full bg-white border border-indigo-200 shadow-sm flex items-center gap-1 text-xs font-semibold text-indigo-600 whitespace-nowrap">+{catScroll.rightCount} <span className="text-base leading-none">›</span></span>
          </button>
        )}
        <div ref={catRowRef} onScroll={measureCatRow} role="group" aria-label="Category" className="flex flex-nowrap md:flex-wrap gap-1.5 items-center overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden scroll-smooth">
          <button onClick={() => { setFilterCat("All"); setFilterSubCat("All"); setSubChipSearch(""); setInvPage(0); }} aria-pressed={filterCat === "All"}
            className={"shrink-0 whitespace-nowrap px-3 md:px-2.5 py-2 md:py-1 rounded-full text-xs font-semibold transition-all " + (filterCat === "All" ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>
            All ({visibleInventory.length})
          </button>
          {catChips.map((c) => (
            <button key={c} onClick={() => { setFilterCat(c); setFilterSubCat("All"); setSubChipSearch(""); setInvPage(0); }} aria-pressed={filterCat === c}
              className={"shrink-0 whitespace-nowrap px-3 md:px-2.5 py-2 md:py-1 rounded-full text-xs font-medium transition-all " + (filterCat === c ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200")}>
              {c} <span className="opacity-60">({catCounts[c]})</span>
            </button>
          ))}
        </div>
        </div>

        {/* Row 3: Type. Phone: one segmented control, four equal parts, the count under each name (a choice of
            one-of-four reads as a switch, not four more chips). Desktop: chips, as before. */}
        <div role="group" aria-label="Type" className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-gray-100 md:flex md:flex-wrap md:gap-1.5 md:p-0 md:bg-transparent md:rounded-none">
          {INV_TYPES.map((t) => {
            const on = filterType === t;
            const n = t === "All" ? inventory.length : inventory.filter((i) => i.type === t).length;
            const icon = t === "Premium" ? "★ " : t === "In-house" ? "🏠 " : t === "Budgeted" ? "$ " : "";
            return (
              <button key={t} onClick={() => { setFilterType(t); setInvPage(0); }} aria-pressed={on}
                className={"min-w-0 rounded-lg md:rounded-full px-1 md:px-3 py-1.5 md:py-1 text-xs font-medium transition-all flex flex-col items-center md:inline-block "
                  + (on ? "bg-white text-violet-700 shadow-sm md:bg-violet-600 md:text-white md:shadow-none" : "text-gray-600 md:bg-gray-100 md:hover:bg-gray-200")}>
                <span className="truncate max-w-full">{icon}{t}</span>
                <span className={"text-[10px] md:text-xs tabular-nums md:ml-1 " + (on ? "" : "text-gray-400 md:text-gray-600")}><span className="hidden md:inline">(</span>{n}<span className="hidden md:inline">)</span></span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-Category filter strip — Studio sub-cats + any normalised ones actually present */}
      {filterCat !== "All" && (() => {
        const itemsInCat = visibleInventory.filter((i) => normCat(i.cat) === filterCat);
        const subCounts = {};
        for (const i of itemsInCat) { const s = normSub(i.subCat); if (s) subCounts[s] = (subCounts[s] || 0) + 1; }
        // Studio sub-cats first (in order), then any extra spellings present in the data.
        const ordered = [...subCatOptions, ...Object.keys(subCounts).filter((s) => !subCatOptions.includes(s))];
        // Dedupe by whitespace-squeezed/case-folded key, not literal string — Studio's own
        // sub-category list (subCatOptions) can itself carry two Rate-Card-entered spellings that
        // differ only by internal whitespace (e.g. a doubled space), which a literal-string Set
        // wouldn't catch, producing a phantom 0-count chip alongside the real one.
        // Also require a canonical rate_card_categories row to exist — a stray/typo'd sub_cat value
        // on an inventory item shouldn't produce its own phantom filter pill (the item itself still
        // shows under "All <cat>" regardless; only the pill-list display is scoped down here).
        const rcSubIds = new Set((rateCardCategories || []).map((r) => squeeze(r.id).toLowerCase()));
        const seen = new Set();
        const allChips = ordered.filter((s) => { const key = squeeze(s).toLowerCase(); if (seen.has(key)) return false; seen.add(key); return rcSubIds.has(key); });
        if (allChips.length === 0) return null;
        // Alphabetical (not seed/discovery order) so a long list is actually scannable, plus a
        // live text filter — with 20-30+ sub-cats under one category, hunting through an unsorted
        // pill row for one specific name was the friction point being fixed here.
        const q = subChipSearch.trim().toLowerCase();
        const chips = allChips
          .filter((s) => !q || s.toLowerCase().includes(q))
          .sort((a, b) => a.localeCompare(b));
        return (
          <div className="flex flex-wrap gap-1.5 items-center">
            <div className="relative">
              <input value={subChipSearch} onChange={(e) => setSubChipSearch(e.target.value)}
                placeholder={`🔍 Filter ${filterCat} sub-cats…`}
                className="text-xs border border-violet-200 rounded-full pl-3 pr-6 py-1 w-44 focus:border-violet-400 outline-none" />
              {subChipSearch && (
                <button onClick={() => setSubChipSearch("")} title="Clear"
                  className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700 text-xs">✕</button>
              )}
            </div>
            <button onClick={() => setFilterSubCat("All")}
              className={"px-2.5 py-1 rounded-full text-xs font-medium transition-all " + (filterSubCat === "All" ? "bg-violet-600 text-white" : "bg-violet-50 text-violet-600 hover:bg-violet-100 border border-violet-200")}>
              All {filterCat}
            </button>
            {chips.map((sc) => {
              const count = subCounts[sc] || 0;
              return (
                <button key={sc} onClick={() => setFilterSubCat(sc)}
                  className={"px-2.5 py-1 rounded-full text-xs font-medium transition-all " + (filterSubCat === sc ? "bg-violet-600 text-white" : "bg-white text-gray-600 hover:bg-violet-50 border border-gray-200 hover:border-violet-300")}>
                  {sc} {count > 0 && <span className="opacity-60">({count})</span>}
                </button>
              );
            })}
            {chips.length === 0 && <span className="text-xs text-gray-400 italic">No sub-cats match "{subChipSearch}"</span>}
          </div>
        );
      })()}

      {/* Table */}
      <div className="bg-white border rounded-2xl overflow-hidden overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-xs text-gray-500 uppercase">
            <tr>{["Photo", "Item", "Type", "Category", "Sub-Cat", "Qty", availDate ? "Avail ●" : "Avail", availDate ? "Blkd ●" : "Blkd", "Location", "Price", ""].map((h) => <th key={h} className="px-2.5 py-2 text-left font-medium align-bottom" title={availDate ? "● = for " + availDate : ""}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {paged.map((i) => {
              const avail = availOf(i);
              const zero = avail <= 0;
              const low = avail > 0 && avail <= 2;
              return (
                <React.Fragment key={i.id}>
                  <tr className={"border-t cursor-pointer " + (i.id === justAddedId ? "bg-green-100 ring-2 ring-green-400 ring-inset animate-pulse" : zero ? "bg-red-50 hover:bg-red-100" : low ? "bg-amber-50 hover:bg-amber-100" : "hover:bg-gray-50")} onClick={() => setDetailItem(i.id)}>
                    <td className="px-3 py-2">
                      {i.img
                        ? <div className="relative w-14 h-14">
                            <img src={thumbUrl(i.img, 56)} loading="lazy" decoding="async" alt={i.name} title="Click to view full size" onClick={(e) => { e.stopPropagation(); setBigImg(i.img); }} className="w-14 h-14 rounded-xl object-cover border shadow-sm cursor-zoom-in hover:opacity-90" onError={(e) => { e.target.style.display = "none"; e.target.parentElement.querySelector(".img-fallback").style.display = "flex"; }} />
                            <div className="img-fallback w-14 h-14 rounded-xl border bg-gray-100 flex-col items-center justify-center text-gray-300 absolute top-0 left-0" style={{ display: "none" }}>
                              <span className="text-2xl leading-none">📷</span>
                            </div>
                          </div>
                        : <div className="w-14 h-14 rounded-xl border bg-gray-100 flex flex-col items-center justify-center text-gray-300">
                            <span className="text-2xl leading-none">📷</span>
                            <span className="text-xs mt-0.5">No photo</span>
                          </div>
                      }
                    </td>
                    <td className="px-2.5 py-2">
                      {/* 🎨 Paint: the item's Paintable toggle is on (Edit → "This item can be painted") - Build can order it painted */}
                      <p className="font-medium text-gray-900">{i.name}{i.paintable === true && <span title={`Paintable${i.baseColour ? ` - base colour ${i.baseColour}` : ""}`} className="ml-2 inline-flex items-center gap-0.5 align-middle px-1.5 py-0.5 rounded-full text-[10px] font-semibold bg-pink-50 text-pink-700 border border-pink-200 whitespace-nowrap">🎨 Paint</span>}</p>
                      {/* Dims + unit read LIVE off dims_LxWxH, never the separately-cached `size` string — the two are
                          only ever written together (add/saveEdit, same form submit), but a dims_LxWxH.unit corrected
                          outside that path (a data-fix pass, a direct DB edit) left `size` stale with the OLD unit
                          word, same numbers, so the list kept reading "... inches" long after the item's own dims
                          were actually in feet (owner report, 2026-12-03). Same L/W/H order the cached string always
                          used - only the staleness is fixed here, not which axis prints where. */}
                      <p className="text-xs text-gray-400">{i.code || i.id} · {i.unit}{dimsLiveStr(i) ? ` · ${dimsLiveStr(i)}` : ""}</p>
                      {/* who added / edited it and when - on the check list, or on any row still waiting for its check */}
                      {invReviewsReady && needsCheck(i, invReviews) && (
                        <p className="text-xs mt-0.5 text-emerald-700 font-medium">🆕 {changeKind(i)}{i.updatedBy ? ` by ${i.updatedBy}` : ""} · {fmtWhen(lastChangeAt(i))}</p>
                      )}
                    </td>
                    <td className="px-2.5 py-2"><TypeBadge type={i.type} /></td>
                    <td className="px-2.5 py-2"><Badge color="gray">{i.cat}</Badge></td>
                    <td className="px-2.5 py-2">{i.subCat ? <span className="text-xs text-violet-600 font-medium">{i.subCat}</span> : <span className="text-xs text-gray-300">—</span>}</td>
                    <td className="px-2.5 py-2 font-medium">{i.qty}</td>
                    <td className="px-2.5 py-2">
                      {zero
                        ? <span className="inline-flex items-center gap-1 font-bold text-red-600 text-xs bg-red-100 px-2 py-0.5 rounded-full">🚫 Out of stock</span>
                        : low
                          ? <span className="inline-flex items-center gap-1 font-bold text-amber-700 text-xs bg-amber-100 px-2 py-0.5 rounded-full">⚠️ {avail} left</span>
                          : <span className="font-medium text-green-700">{avail}</span>
                      }
                    </td>
                    <td className="px-2.5 py-2 text-amber-700" title={availDate && dateBlock?.fns[i.id] ? dateBlock.fns[i.id].map((x) => `${x.qty}× → ${x.name}`).join("\n") : ""}>{blockedOf(i)}{availDate && blockedOf(i) > 0 ? <span className="ml-1 inline-block w-1.5 h-1.5 rounded-full bg-sky-500 align-middle" title={"blocked on " + availDate} /> : null}</td>
                    <td className="px-2.5 py-2 text-gray-500">{(() => { const b = locationBreakdown(fvSettings, i); if (b.length <= 1) return b[0]?.loc || i.loc || "—"; return <div className="space-y-0.5">{b.map((x, k) => <div key={k} className="text-xs whitespace-nowrap">{x.fixed && <span title="Installed / standing at this venue">🏛️ </span>}{x.loc}: <b className="text-gray-700">{x.qty}</b></div>)}</div>; })()}</td>
                    <td className="px-2 py-2 align-top">
                      {i.price ? (() => {
                        const dp = settings?.datePricing;
                        const tiers = dp ? Object.entries(dp.categories || {}).map(([k, cat]) => ({ k, label: DATE_PRICING_LABELS[k] || cat.label, price: Math.round(i.price * cat.multiplier), mult: cat.multiplier })) : [];
                        return (<div className="flex flex-col gap-0.5 items-start">
                          <span className="text-[10px] text-gray-400 font-medium whitespace-nowrap">Base {fmt(i.price)}</span>
                          {tiers.map((t) => {
                            const isToday = t.k === todayPricingCat;
                            return (
                              <span key={t.k} title={isToday ? "Today's active date-pricing tier" : undefined}
                                className={"text-[10px] px-1.5 py-0.5 rounded whitespace-nowrap border " + PRICING_CAT_STYLES[t.k] + (isToday ? " ring-2 ring-offset-1 ring-current font-bold" : "")}>
                                {isToday ? "● " : ""}{t.mult}× {fmt(t.price)}
                              </span>
                            );
                          })}
                        </div>);
                      })()
                        : i.itemClass === "bulk" ? <span className="text-gray-600 text-sm">{i.usageChargePct || 5}% usage</span> : <span className="text-gray-400">-</span>}
                    </td>
                    <td className="px-2.5 py-2">
                      <div className="flex gap-2" onClick={(e) => e.stopPropagation()}>
                        {canCheck && invReviewsReady && needsCheck(i, invReviews) && (
                          <button onClick={() => checkItem(i)} title="Cross-checked - take it off the New / edited list (it comes back if edited again)"
                            className="text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-md px-2 py-0.5 whitespace-nowrap">✓ Checked</button>
                        )}
                        {canBlock && <button onClick={() => { setBlockModal(i.id); setBlockForm({ fnId: "", qty: 1, dept: "Flower", remark: "", sizeClass: "M" }); }}
                          className={"text-xs hover:underline whitespace-nowrap " + (zero ? "text-gray-400" : "text-indigo-600")}>🔒 Block</button>}
                        {canAdd && <button onClick={() => openEdit(i.id)} className="text-xs text-violet-600 hover:underline whitespace-nowrap">✏️ Edit</button>}
                        {canDelete && <button onClick={() => deleteItem(i.id)} className="text-xs text-red-500 hover:underline">Delete</button>}
                      </div>
                    </td>
                  </tr>
                </React.Fragment>
              );
            })}
            {filtered.length === 0 && <tr><td colSpan="10" className="px-4 py-10 text-center text-gray-400">No items found</td></tr>}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between px-2 py-3">
          <p className="text-sm text-gray-500">Showing {safePage * INV_PAGE_SIZE + 1}–{Math.min((safePage + 1) * INV_PAGE_SIZE, filtered.length)} of {filtered.length} items</p>
          <div className="flex items-center gap-1">
            <button onClick={() => setInvPage(0)} disabled={safePage === 0} className="px-2 py-1 rounded text-sm disabled:opacity-30 hover:bg-gray-100">«</button>
            <button onClick={() => setInvPage((p) => Math.max(0, p - 1))} disabled={safePage === 0} className="px-2 py-1 rounded text-sm disabled:opacity-30 hover:bg-gray-100">‹ Prev</button>
            {Array.from({ length: Math.min(7, totalPages) }, (_, i) => {
              let pg;
              if (totalPages <= 7) pg = i;
              else if (safePage < 4) pg = i;
              else if (safePage > totalPages - 5) pg = totalPages - 7 + i;
              else pg = safePage - 3 + i;
              return <button key={pg} onClick={() => setInvPage(pg)} className={"px-2.5 py-1 rounded text-sm font-medium " + (pg === safePage ? "bg-indigo-600 text-white" : "hover:bg-gray-100 text-gray-600")}>{pg + 1}</button>;
            })}
            <button onClick={() => setInvPage((p) => Math.min(totalPages - 1, p + 1))} disabled={safePage >= totalPages - 1} className="px-2 py-1 rounded text-sm disabled:opacity-30 hover:bg-gray-100">Next ›</button>
            <button onClick={() => setInvPage(totalPages - 1)} disabled={safePage >= totalPages - 1} className="px-2 py-1 rounded text-sm disabled:opacity-30 hover:bg-gray-100">»</button>
          </div>
        </div>
      )}

      {/* ── Hidden camera input (triggered by openPhotoScan) ─────────── */}
      <input ref={photoInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoCapture} />

      {/* ── Photo Scan & Add Modal ───────────────────────────────────────── */}
      <Modal open={photoModal} onClose={() => setPhotoModal(false)} title="📷 Scan & Add to Inventory" wide>
        <div className="space-y-4">
          {/* Photo preview + retake */}
          <div className="flex items-start gap-4">
            {photoImg
              ? <div className="relative flex-shrink-0">
                  <img src={photoImg} alt="Captured" className="w-36 h-36 rounded-2xl object-cover border-2 border-green-400 shadow-md" />
                  {photoLoading && (
                    <div className="absolute inset-0 rounded-2xl bg-black/50 flex flex-col items-center justify-center">
                      <div className="w-8 h-8 border-4 border-white/30 border-t-white rounded-full animate-spin mb-2"></div>
                      <span className="text-white text-xs font-medium">AI Reading...</span>
                    </div>
                  )}
                  {!photoLoading && photoReady && (
                    <div className="absolute -top-2 -right-2 w-7 h-7 bg-green-500 rounded-full flex items-center justify-center text-white text-sm shadow">✓</div>
                  )}
                </div>
              : <div className="w-36 h-36 rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 flex flex-col items-center justify-center gap-2 flex-shrink-0">
                  <span className="text-4xl">📷</span>
                  <span className="text-xs text-gray-400">Photo will appear here</span>
                </div>
            }
            <div className="flex-1 min-w-0">
              {!photoImg && !photoLoading && (
                <div className="bg-green-50 border border-green-200 rounded-xl p-4">
                  <p className="font-bold text-green-800 text-sm">How it works</p>
                  <p className="text-xs text-green-700 mt-1 leading-relaxed">Point your camera at any inventory item — arch, chair, chandelier, fabric roll, anything. AI will identify it and auto-fill the form. You just confirm qty and location.</p>
                  <label className="mt-3 inline-flex items-center gap-2 cursor-pointer bg-green-600 hover:bg-green-700 text-white text-sm px-4 py-2 rounded-lg font-medium">
                    📷 Open Camera
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoCapture} />
                  </label>
                  <span className="mx-2 text-gray-400 text-xs">or</span>
                  <label className="cursor-pointer text-sm text-green-700 underline">
                    Upload from gallery
                    <input type="file" accept="image/*" className="hidden" onChange={handlePhotoCapture} />
                  </label>
                </div>
              )}
              {photoLoading && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4">
                  <p className="font-semibold text-amber-800 text-sm">🤖 AI is identifying the item...</p>
                  <p className="text-xs text-amber-700 mt-1">Detecting item type · Suggesting category · Estimating details</p>
                </div>
              )}
              {photoError && (
                <div className="bg-red-50 border border-red-200 rounded-xl p-3 text-xs text-red-700">⚠️ {photoError}</div>
              )}
              {photoReady && !photoLoading && (
                <div className={`border rounded-xl p-3 text-sm ${form._aiConfidence === "High" ? "bg-green-50 border-green-200" : form._aiConfidence === "Low" ? "bg-amber-50 border-amber-200" : "bg-blue-50 border-blue-200"}`}>
                  <p className={`font-bold text-sm ${form._aiConfidence === "High" ? "text-green-800" : form._aiConfidence === "Low" ? "text-amber-800" : "text-blue-800"}`}>
                    {form._aiConfidence === "High" ? "✅ High confidence — looks good!" : form._aiConfidence === "Low" ? "⚠️ Low confidence — please verify fields" : "ℹ️ Medium confidence — review details"}
                  </p>
                  <p className={`text-xs mt-1 ${form._aiConfidence === "High" ? "text-green-700" : form._aiConfidence === "Low" ? "text-amber-700" : "text-blue-700"}`}>
                    Review the auto-filled fields below. Update qty, location and price before saving.
                  </p>
                  <label className="mt-2 inline-flex items-center gap-1.5 cursor-pointer text-xs text-gray-500 underline">
                    📷 Retake photo
                    <input type="file" accept="image/*" capture="environment" className="hidden" onChange={handlePhotoCapture} />
                  </label>
                </div>
              )}
            </div>
          </div>

          {/* Pre-filled form — shown once photo is taken */}
          {(photoImg || photoReady) && (
            <div className={`space-y-3 transition-opacity ${photoLoading ? "opacity-30 pointer-events-none" : ""}`}>
              <div className="grid grid-cols-2 gap-3">
                <div className="col-span-2">
                  <label className="text-xs font-semibold text-gray-600">Item Name *</label>
                  <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                    className="mt-1 w-full border-2 border-indigo-300 focus:border-indigo-500 rounded-lg px-3 py-2 text-sm font-medium outline-none"
                    placeholder="e.g. Rose Arch Large" />
                </div>
                {[["Category", "cat", "select", addCatLabels], ["Type", "type", "select", ["Budgeted", "Premium", "In-house"]], ["Class", "itemClass", "select", ["discrete", "bulk"]], ["Unit", "unit", "select", ["Piece", "Set", "Kg", "Metre", "Bundle", "Roll", "Rft", "Sqft"]]].map(([l, k, t, opts]) => (
                  <div key={k}>
                    <label className="text-xs text-gray-500">{l}</label>
                    <select value={form[k]} onChange={(e) => { setForm({ ...form, [k]: e.target.value, ...(k === "cat" ? { subCat: "" } : {}) }); setSubOtherAdd(false); }}
                      className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white">
                      {opts.map((o) => <option key={o}>{o}</option>)}
                    </select>
                  </div>
                ))}
                {/* Sub-Category — Tier 1.2 · scoped by selected Studio cat · Other-custom for orphans */}
                <div>
                  <label className="text-xs text-gray-500">Sub-Category</label>
                  <select
                    value={subOtherAdd ? SUBCAT_OTHER : (form.subCat || "")}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v === SUBCAT_OTHER) { setSubOtherAdd(true); setForm({ ...form, subCat: "" }); }
                      else { setSubOtherAdd(false); setForm({ ...form, subCat: v }); }
                    }}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white">
                    <option value="">— Select —</option>
                    {addSubcatsFor(form.cat, subOtherAdd ? "" : form.subCat).map((sc) => <option key={sc} value={sc}>{sc}</option>)}
                    <option value={SUBCAT_OTHER}>✏️ Other (custom)…</option>
                  </select>
                  {subOtherAdd && (
                    <input value={form.subCat || ""} onChange={(e) => setForm({ ...form, subCat: e.target.value })}
                      autoFocus placeholder="Type custom sub-cat (Tarun: add to Studio later)"
                      className="mt-1 w-full border-2 border-amber-300 rounded-lg px-3 py-2 text-sm" />
                  )}
                  {studioSubcats.length === 0 && (
                    <p className="text-[10px] text-gray-400 mt-1">Loading sub-categories…</p>
                  )}
                  {studioSubcats.length > 0 && form.cat && subcatsForCat(form.cat).length === 0 && (
                    <p className="text-[10px] text-amber-600 mt-1">No sub-categories assigned to "{form.cat}" yet — set it in Settings → Sub-Categories, or pick "Other (custom)" above.</p>
                  )}
                </div>
                <div>
                  <label className="text-xs font-semibold text-orange-600">Quantity * (verify!)</label>
                  <input type="number" value={form.qty} onChange={(e) => setForm({ ...form, qty: e.target.value })}
                    className="mt-1 w-full border-2 border-orange-300 focus:border-orange-500 rounded-lg px-3 py-2 text-sm font-bold outline-none" />
                </div>
                <div>
                  <label className="text-xs font-semibold text-orange-600">Location * (verify!)</label>
                  <input value={form.loc} onChange={(e) => setForm({ ...form, loc: e.target.value })}
                    className="mt-1 w-full border-2 border-orange-300 focus:border-orange-500 rounded-lg px-3 py-2 text-sm outline-none"
                    placeholder="e.g. Rack A1 or Yard" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Rental Price ₹</label>
                  <input type="number" value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Cost Price ₹</label>
                  <input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: e.target.value })}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div className="col-span-2">
                  <label className="text-xs text-gray-500">Notes / AI Description</label>
                  <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm text-gray-600" />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <button onClick={() => { addItem(); setPhotoModal(false); }} disabled={!form.name || !form.qty}
                  className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-40 text-white rounded-lg py-3 text-sm font-bold">
                  ✅ Add to Inventory
                </button>
                <button onClick={() => setPhotoModal(false)}
                  className="px-2.5 py-2 border rounded-lg text-sm text-gray-600 hover:bg-gray-50">
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>

      {/* ── Add Item Modal (with inline photo scan) ─────────────────────── */}
      <Modal open={addModal} onClose={() => { setAddModal(false); setPhotoImg(null); setPhotoReady(false); setPhotoError(""); setSubOtherAdd(false); }} title="Add Inventory Item" wide>
        <div className="space-y-4">

          {/* ── Photo Capture Section ───────────────────────────────────── */}
          <div className="bg-gradient-to-r from-green-50 to-emerald-50 border border-green-200 rounded-2xl p-4">
            <div className="flex items-start gap-4">
              {/* Photo preview */}
              <div className="flex-shrink-0">
                {form.img
                  ? <div className="relative">
                      <img src={thumbUrl(form.img, 96)} loading="lazy" decoding="async" alt="Item" className="w-24 h-24 rounded-xl object-cover border-2 border-green-400 shadow" onError={(e) => { e.target.onerror = null; e.target.style.display = "none"; }} />
                      {photoLoading && (
                        <div className="absolute inset-0 rounded-xl bg-black/50 flex flex-col items-center justify-center">
                          <div className="w-6 h-6 border-white/30 border-t-white rounded-full animate-spin mb-1" style={{ borderWidth: "3px" }}></div>
                          <span className="text-white text-xs">Reading...</span>
                        </div>
                      )}
                      {!photoLoading && photoReady && (
                        <div className="absolute -top-1.5 -right-1.5 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center text-white text-xs shadow">✓</div>
                      )}
                    </div>
                  : <div className="w-24 h-24 rounded-xl border-2 border-dashed border-green-300 bg-white flex flex-col items-center justify-center gap-1 text-green-400">
                      <span className="text-3xl leading-none">📷</span>
                      <span className="text-xs">No photo</span>
                    </div>
                }
              </div>

              {/* Camera controls */}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-green-800 mb-1">📷 Click Photo → AI Auto-fills</p>
                <p className="text-xs text-green-700 mb-3 leading-relaxed">Take a photo of the item — AI will identify it and fill Name, Category, Type, Unit and Notes automatically.</p>
                <div className="flex flex-wrap gap-2">
                  <label className="cursor-pointer inline-flex items-center gap-1.5 bg-green-600 hover:bg-green-700 text-white text-xs px-3 py-2 rounded-lg font-semibold transition-colors">
                    📸 Camera
                    <input type="file" accept="image/*" capture="environment" className="hidden"
                      onChange={(e) => { const file = e.target.files[0]; if (!file) return; const r = new FileReader(); r.onload = async (ev) => { const d = ev.target.result; setPhotoImg(d); setForm((f) => ({ ...f, img: d })); await runPhotoAI(d); }; r.readAsDataURL(file); }} />
                  </label>
                  <label className="cursor-pointer inline-flex items-center gap-1.5 bg-white border border-green-400 hover:bg-green-50 text-green-700 text-xs px-3 py-2 rounded-lg font-medium transition-colors">
                    🖼️ Gallery
                    <input type="file" accept="image/*" className="hidden"
                      onChange={(e) => { const file = e.target.files[0]; if (!file) return; const r = new FileReader(); r.onload = async (ev) => { const d = ev.target.result; setPhotoImg(d); setForm((f) => ({ ...f, img: d })); await runPhotoAI(d); }; r.readAsDataURL(file); }} />
                  </label>
                  {form.img && <button onClick={() => { setPhotoImg(null); setPhotoReady(false); setForm((f) => ({ ...f, img: "" })); }} className="text-xs text-red-400 hover:text-red-600 px-2 py-2">✕ Clear</button>}
                </div>

                {/* AI status */}
                {photoLoading && <p className="text-xs text-amber-700 font-medium mt-2 animate-pulse">🤖 AI identifying item...</p>}
                {photoError && <p className="text-xs text-red-600 mt-2">⚠️ {photoError}</p>}
                {photoReady && !photoLoading && !photoError && (
                  <div className={`mt-2 text-xs font-medium px-2 py-1 rounded-lg inline-block ${form._aiConfidence === "High" ? "bg-green-100 text-green-700" : form._aiConfidence === "Low" ? "bg-amber-100 text-amber-700" : "bg-blue-100 text-blue-700"}`}>
                    {form._aiConfidence === "High" ? "✅ High confidence — form filled!" : form._aiConfidence === "Low" ? "⚠️ Low confidence — please verify" : "ℹ️ Medium confidence — review fields"}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* ── Fields (dimmed while AI loading) ──────────────────────── */}
          <div className={`grid grid-cols-2 gap-3 transition-opacity ${photoLoading ? "opacity-40 pointer-events-none" : ""}`}>
            {/* Item Name + Voice */}
            <div className="col-span-2">
              <label className="text-xs text-gray-500">Item Name *</label>
              <div className="flex gap-2 mt-1">
                <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={"flex-1 border rounded-lg px-3 py-2 text-sm " + (photoReady && form.name ? "border-green-400 bg-green-50" : "")}
                  placeholder="e.g. Rose Arch Large" />
                <button onClick={startVoice} title="Voice input"
                  className={"px-3 py-2 rounded-lg border text-sm " + (listening ? "bg-red-100 border-red-300 text-red-600 animate-pulse" : "bg-gray-100 hover:bg-gray-200")}>
                  🎙️
                </button>
              </div>
            </div>

            {/* Selects */}
            {[["Category", "cat", "select", addCatLabels], ["Type", "type", "select", ["Budgeted", "Premium", "In-house"]], ["Class", "itemClass", "select", ["discrete", "bulk"]], ["Unit", "unit", "select", ["Piece", "Set", "Kg", "Metre", "Bundle", "Roll", "Rft", "Sqft"]]].map(([l, k, t, opts]) => (
              <div key={k}>
                <label className="text-xs text-gray-500">{l}</label>
                <select value={form[k]} onChange={(e) => { setForm({ ...form, [k]: e.target.value, ...(k === "cat" ? { subCat: "" } : {}) }); }}
                  className={"mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white " + (photoReady ? "border-green-300" : "")}>
                  {opts.map((o) => <option key={o}>{o}</option>)}
                </select>
              </div>
            ))}
            {/* Sub-Category — Tier 1.2 · scoped by selected Studio cat (AI-driven flow, no orphan custom) */}
            <div>
              <label className="text-xs text-gray-500">Sub-Category</label>
              <select value={form.subCat || ""} onChange={(e) => setForm({ ...form, subCat: e.target.value })}
                className={"mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white " + (photoReady ? "border-green-300" : "")}>
                <option value="">— Select —</option>
                {subcatsForCat(form.cat).map((sc) => <option key={sc} value={sc}>{sc}</option>)}
                {form.subCat && !subcatsForCat(form.cat).includes(form.subCat) && <option value={form.subCat}>{form.subCat} (AI guess)</option>}
              </select>
              {form.cat && subcatsForCat(form.cat).length === 0 && (
                <p className="text-[10px] text-amber-600 mt-1">No sub-categories assigned to "{form.cat}" yet — set it in Settings → Sub-Categories.</p>
              )}
            </div>

            {/* Number / text fields */}
            {[["Quantity *", "qty", "number"], ["Rental Price ₹", "price", "number"], ["Cost Price ₹", "cost", "number"], ["Breakage %", "breakagePct", "number"], ["Out of Stock Cost %", "oosCostPct", "number"], ["Qty per Truck Load", "truckLoadQty", "number"]].map(([l, k, t]) => (
              <div key={k}>
                <label className="text-xs text-gray-500">{l}{k === "oosCostPct" && <span className="text-gray-400"> (blank = sub-category default)</span>}</label>
                <input type={t} value={form[k] ?? ""} onChange={(e) => setForm({ ...form, [k]: e.target.value })}
                  className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
              </div>
            ))}
            {/* Can be made — gates whether a shortfall on THIS item bills at the Out of Stock Cost %
                above at all. Unticked, a short unit never gets a production-cost price: Build/Deal
                Check instead flag it "Out of stock" and the availability picker won't let it be
                picked while it's short — see canFulfillShortfall (lib/rateCard.js). A new item starts
                ticked; only a ticked item is ever produced. */}
            <div className="col-span-2">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={form.canBeMade === true} onChange={(e) => setForm({ ...form, canBeMade: e.target.checked })} className="w-4 h-4 accent-indigo-600" />
                <span className="text-xs font-medium text-gray-700">🛠️ Can be made in production</span>
                <span className="text-xs text-gray-400">— only a ticked item is ever produced, and only when the event is 10+ days away; otherwise a short unit shows "Out of stock"</span>
              </label>
            </div>
              <div className="col-span-2 flex items-center gap-3">
                <button type="button" role="switch" aria-checked={!!form.noRepeatDiscount} onClick={() => setForm({ ...form, noRepeatDiscount: !form.noRepeatDiscount })}
                  className={"relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors " + (form.noRepeatDiscount ? "bg-amber-500" : "bg-gray-300")}>
                  <span className={"inline-block h-4 w-4 rounded-full bg-white shadow transition-transform " + (form.noRepeatDiscount ? "translate-x-4" : "translate-x-0.5")} />
                </button>
                <div>
                  <div className="text-xs font-medium text-gray-700">🚫 No repeat discount on this item</div>
                  <div className="text-xs text-gray-400">ON: this item never gets the repeat discount (Repeat zone, already at the venue, or used in an earlier function). It is always charged the full rate. OFF: normal, the repeat discount can apply.</div>
                </div>
              </div>
            {/* Location dropdown */}
            <div>
              <label className="text-xs text-gray-500">Location</label>
              <select value={form.loc || ""} onChange={(e) => setForm({ ...form, loc: e.target.value })}
                className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white">
                {INV_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                {form.loc && !INV_LOCATIONS.includes(form.loc) && <option value={form.loc}>{form.loc}</option>}
              </select>
            </div>
            {/* Dimensions (Width × Depth × Height) — matches Edit form */}
            <div className="col-span-2">
              <label className="text-xs text-gray-500">Dimensions (Width × Depth × Height)</label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                <input type="number" min="0" step="0.1" value={form.dimW || ""} onChange={(e) => setForm({ ...form, dimW: e.target.value })} placeholder="Width" className="border rounded-lg px-3 py-2 text-sm" />
                <input type="number" min="0" step="0.1" value={form.dimL || ""} onChange={(e) => setForm({ ...form, dimL: e.target.value })} placeholder="Depth" className="border rounded-lg px-3 py-2 text-sm" />
                <input type="number" min="0" step="0.1" value={form.dimH || ""} onChange={(e) => setForm({ ...form, dimH: e.target.value })} placeholder="Height" className="border rounded-lg px-3 py-2 text-sm" />
                <select value={form.dimUnit || "Feet"} onChange={(e) => setForm({ ...form, dimUnit: e.target.value })} className="border rounded-lg px-3 py-2 text-sm">
                  <option>Feet</option><option>Inches</option><option>Cm</option><option>Metre</option>
                </select>
              </div>
            </div>

            {/* Printable dimensions (optional) */}
            <div className="col-span-2">
              <label className="text-xs text-gray-500">Printable Area (Width × Depth) — <span className="italic">optional, for items with hollow/print space</span></label>
              <div className="grid grid-cols-4 gap-2 mt-1">
                <input type="number" min="0" step="0.1" value={form.printW || ""} onChange={(e) => setForm({ ...form, printW: e.target.value })} placeholder="Width" className="border rounded-lg px-3 py-2 text-sm" />
                <input type="number" min="0" step="0.1" value={form.printL || ""} onChange={(e) => setForm({ ...form, printL: e.target.value })} placeholder="Depth" className="border rounded-lg px-3 py-2 text-sm" />
                <div></div>
                <select value={form.printUnit || "Feet"} onChange={(e) => setForm({ ...form, printUnit: e.target.value })} className="border rounded-lg px-3 py-2 text-sm">
                  <option>Feet</option><option>Inches</option><option>Cm</option><option>Metre</option>
                </select>
              </div>
            </div>

            {/* Paint Override — manual per-item toggle */}
            {(() => {
              // OFF unless ticked (2026-10-31) - no longer inferred from the category or a colour on file.
              const paintable = form.paintable === true;
              const colours = (settings?.colourCatalogue || []).map((c) => c.name);
              return (
                <div className="col-span-2 bg-pink-50 border border-pink-200 rounded-xl p-3 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={paintable} onChange={(e) => setForm({ ...form, paintable: e.target.checked })} className="w-4 h-4 accent-pink-600" />
                    <span className="text-xs font-bold text-pink-800">🎨 This item can be painted</span>
                    <span className="text-xs text-pink-600">— tick to set base colour + repaint cost</span>
                  </label>
                  {paintable && (
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-gray-600">Base Colour</label>
                        <select value={form.baseColour || ""} onChange={(e) => setForm({ ...form, baseColour: e.target.value })}
                          className="mt-1 w-full border border-pink-200 rounded-lg px-3 py-2 text-sm">
                          <option value="">— Not set —</option>
                          {colours.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-gray-600">Repaint Cost (₹)</label>
                        <input type="number" min="0" step="50" value={form.paintCost || ""} onChange={(e) => setForm({ ...form, paintCost: e.target.value })}
                          placeholder={String(settings?.defaultPaintCostPerItem || 400)}
                          className="mt-1 w-full border border-pink-200 rounded-lg px-3 py-2 text-sm" />
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Notes */}
            <div className="col-span-2">
              <label className="text-xs text-gray-500">Notes {photoReady && form.notes && <span className="text-green-600 text-xs">(AI filled)</span>}</label>
              <input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={"mt-1 w-full border rounded-lg px-3 py-2 text-sm " + (photoReady && form.notes ? "border-green-300 bg-green-50" : "")} />
            </div>
          </div>
        </div>

        <button onClick={addItem} disabled={!form.name}
          className="w-full mt-4 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white rounded-lg py-2.5 text-sm font-semibold">
          + Add to Inventory
        </button>
      </Modal>

      {/* ── Item Detail Modal ─────────────────────────────────────────── */}
      <Modal open={!!detailItem} onClose={() => setDetailItem(null)} title={selItem?.name || ""} wide>
        {selItem && (() => {
          // A kit's displayed price is always the LIVE total (kitBase + Σ current component
          // price×qty) — same formula Edit's "Rental Price" field computes — never the possibly
          // stale stored `.price` snapshot, so this modal can't disagree with Edit or Build/Deal
          // Check (see priceForInvItem in src/lib/ims/helpers.js for the Studio-side mirror).
          const selIsKit = Array.isArray(selItem.subItems) && selItem.subItems.length > 0;
          const selPrice = selIsKit ? kitPriceFrom(selItem.subItems, selItem.kitBase) : selItem.price;
          const _d = selItem.dims_LxWxH;
          const dimsText = selItem.size || (_d ? [_d.l, _d.w, _d.h].filter((x) => x !== "" && x != null).join(" × ") + " " + (_d.unit || "Feet") : "—");
          const _p = selItem.printable_LxW;
          const printText = _p && (_p.l || _p.w) ? [_p.l, _p.w].filter((x) => x !== "" && x != null).join(" × ") + " " + (_p.unit || "Feet") : "—";
          return <div className="space-y-4">
          <div className="flex gap-4">
            {selItem.img
              ? <img src={thumbUrl(selItem.img, 112)} loading="lazy" decoding="async" alt="" className="w-28 h-28 rounded-xl object-cover border shadow" onError={(e) => { e.target.onerror = null; e.target.src = ""; e.target.style.display = "none"; }} />
              : <div className="w-28 h-28 rounded-xl border bg-gray-100 flex flex-col items-center justify-center text-gray-300 flex-shrink-0"><span className="text-4xl">📷</span><span className="text-xs mt-1">No photo</span></div>
            }
            <div className="grid grid-cols-3 gap-x-6 gap-y-2 text-sm flex-1">
              {[["Category", selItem.cat], ["Type", selItem.type], ["Class", selItem.itemClass], ["Qty", selItem.qty + " " + selItem.unit], [availDate ? "Available on date" : "Available", availOf(selItem) + " " + selItem.unit], [availDate ? "Blocked on date" : "Blocked", blockedOf(selItem) + " " + selItem.unit], ["Location", selItem.loc], ["Rental Price", selPrice ? fmt(selPrice) : "—"], ["Cost", fmt(selItem.cost)], ["Breakage", selItem.breakagePct + "%"], ["Out of Stock Cost %", typeof selItem.oosCostPct === "number" ? selItem.oosCostPct + "%" : "— (sub-category default)"], ["Dimensions", dimsText], ["Printable Area", printText]].map(([l, v]) => (
                <div key={l}><span className="text-gray-400">{l}: </span><span className="font-medium text-gray-800">{v}</span></div>
              ))}
            </div>
          </div>
          {selIsKit && (
            <div>
              <h4 className="font-semibold text-gray-700 mb-2 text-sm">📦 Kit contents{(Number(selItem.kitBase) || 0) > 0 ? ` · kit base ${fmt(selItem.kitBase)}` : ""}:</h4>
              <div className="border rounded-lg overflow-hidden">
                {selItem.subItems.map((s, idx) => {
                  const ci = inventory.find((x) => x.id === s.itemId);
                  const cq = Number(s.qty) || 1;
                  return (
                    <div key={idx} className="flex items-center gap-2 text-sm px-3 py-2 border-b last:border-b-0">
                      {ci?.img ? <img src={thumbUrl(ci.img, 32)} loading="lazy" decoding="async" alt="" className="w-8 h-8 rounded object-cover flex-shrink-0" onError={(e) => { e.target.style.display = "none"; }} /> : <div className="w-8 h-8 rounded bg-gray-100 flex-shrink-0 flex items-center justify-center text-gray-300 text-xs">📷</div>}
                      <span className="font-medium text-gray-800">{ci?.name || `⚠ ${s.itemId} (not in inventory)`}</span>
                      <span className="ml-auto text-gray-500">×{cq}{ci ? ` · ${fmt((Number(ci.price) || 0) * cq)}` : ""}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <div>
            {/* With a date picked above, only that day's functions (owner ask 2026-11-13: it listed every function from August
                on whatever date was picked); "All dates" shows the full list again. */}
            <div className="flex items-center gap-2 mb-2">
              <h4 className="font-semibold text-gray-700 text-sm">Blocked for Functions{availDate && !selAllDates ? ` on ${availDate.split("-").reverse().join("-")}` : ""}:</h4>
              {availDate && (
                <button onClick={() => setSelAllDates(v => !v)} className="ml-auto text-xs font-medium text-sky-700 hover:text-sky-900 px-2 py-1 rounded-md hover:bg-sky-50">
                  {selAllDates ? "Only this date" : "All dates"}
                </button>
              )}
            </div>
            {(() => {
              // A function row's own event_order can be cancelled (a duplicate booking, say)
              // without the function row itself ever being cleaned up — cancelStudioEvent only
              // releases `blocks` and flips the order's own status, it never touches `functions`.
              // Without this check, a cancelled duplicate's orphaned function row kept listing
              // here forever as if it were still blocking real stock (owner report, 2026-11-02 —
              // Sangeeta's cancelled duplicates all still showed after the blocks table itself was
              // already clean). Sorted date-wise so duplicates/near-duplicates sit next to each
              // other instead of in whatever order the functions table happened to return them.
              const blockedFns = functions
                .filter((f) => {
                  if (!f.items?.some((it) => it.invId === selItem.id)) return false;
                  if (availDate && !selAllDates && f.date !== availDate) return false;
                  return !fnCancelled(f);
                })
                .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
              // The live `blocks` ledger has no per-function granularity — one entry covers the WHOLE
              // event on one date, however many of this SAME deal's functions share that date (two
              // functions, same night, different venues, is exactly why the shift chip above exists).
              // Substituting the live figure into every such row showed the SAME day-level total on
              // each one, letting ops double- (or N-) count it (confirmed regression, 2026-11-14,
              // second review pass). Only trust it for a row that's the SOLE one of its (event, date)
              // pair in this list; otherwise fall back to each row's own static snapshot, and surface
              // the real combined live total once, as a shared note, instead of silently per row.
              const eventDateCounts = new Map();
              blockedFns.forEach((f) => { const k = `${f.eventOrderId || f.id}|${f.date}`; eventDateCounts.set(k, (eventDateCounts.get(k) || 0) + 1); });
              const shownGroupNotes = new Set();
              const rows = blockedFns.map((f) => {
                  const it = f.items.find((it) => it.invId === selItem.id);
                  const groupKey = `${f.eventOrderId || f.id}|${f.date}`;
                  const soleInGroup = eventDateCounts.get(groupKey) === 1;
                  // Guest name + venue — read from the linked event_order when there is one (the
                  // authoritative, always-plain-string copy), since a functions row's own blob carries
                  // neither reliably (only brideGroom + a {type,name,fullAddress} venue object on some
                  // creation paths, nothing at all on others).
                  const eo = f.eventOrderId ? eventOrders.find((e) => e.id === f.eventOrderId) : null;
                  const guestName = eo?.clientName || f.brideGroom || f.clientName || "";
                  const venueRaw = eo?.venue ?? f.venue;
                  const venueName = typeof venueRaw === "string" ? venueRaw : (venueRaw?.name || "");
                  // The session (Day / Night / Lunch …) beside the date (owner ask 2026-11-13): two functions on one date read the same
                  // without it. The row's own shift, else the deal's function on that date and type.
                  const shiftRaw = f.shift || (Array.isArray(eo?.functionsDetail) ? eo.functionsDetail.find((x) => x?.date === f.date && (!f.type || x?.fnType === f.type || x?.type === f.type))?.shift : "") || "";
                  const shift = String(shiftRaw).trim();
                  // The live `blocks` ledger, not this row's own static qty, whenever there's a real
                  // entry to read it from AND this row is the sole function of its deal on this date
                  // (bug 10/15, 2026-11-14 audit; see this block's own comment above for the
                  // multi-function-same-date caveat) — see heldForEventOnDate's own comment for why.
                  // Falls back to f.items' snapshot otherwise (several functions sharing the entry, or
                  // no live record matching at all — the known fallback-id gap, liveBlocks.js's own
                  // header comment).
                  const live = heldForEventOnDate(readBlocks[selItem.id], f.eventOrderId || f.id, f.date);
                  // Same "was this deal ever reconciled for this date at all" check as dateBlock above
                  // — a deal whose Build no longer includes THIS item still gets a genuine zero here
                  // (not the stale f.items snapshot) once it's confirmed the deal WAS reconciled, with
                  // other items, on this exact date (owner report, 2026-11-15: this exact row is what
                  // showed Sahej Singh's stale "×3" for an item his deal no longer holds at all).
                  const everReconciledThisDate = reconciledEventDates.has((f.eventOrderId || f.id) + "|" + f.date);
                  const shownQty = soleInGroup ? (live.found ? live.qty : (everReconciledThisDate ? 0 : it.qty)) : it.qty;
                  // Never drop a row that still needs units PRODUCED (qty can be genuinely 0 while
                  // qtyToProduce > 0 — a made-to-order item, or one capped past real stock with
                  // allowOver — this list is the one place ops sees that 🏭 chip at all).
                  if (soleInGroup && shownQty <= 0 && !(live.found && live.qtyToProduce > 0)) return null;
                  const showGroupNote = !soleInGroup && live.found && !shownGroupNotes.has(groupKey);
                  if (showGroupNote) shownGroupNotes.add(groupKey);
                  return <React.Fragment key={f.id}>
                    {showGroupNote && (
                      <div className="w-full text-[11px] text-gray-400 italic -mb-1">
                        📦 {live.qty} actually held for {f.date} across {eventDateCounts.get(groupKey)} functions of this deal{live.qtyToProduce > 0 ? ` (+${live.qtyToProduce} to produce)` : ""} — each function below shows its own planned qty, not a share of this total
                      </div>
                    )}
                    <div className="flex items-center gap-3 py-2 border-b text-sm flex-wrap">
                      <span className="font-medium">{f.name}</span><span className="text-gray-500">{f.date}</span>
                      {shift && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 ring-1 ring-amber-200">{shift}</span>}
                      {guestName && <span className="text-gray-700">{guestName}</span>}
                      {venueName && <span className="text-gray-500 text-xs">{venueName}</span>}
                      <Badge color="indigo">{it.dept}</Badge><span className="text-gray-500 text-xs">{it.remark}</span>
                      {soleInGroup && live.qtyToProduce > 0 && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-orange-50 text-orange-700 ring-1 ring-orange-200" title="Allowed past real stock — still needs to be produced, not pulled from stock on hand">🏭 {live.qtyToProduce} to produce</span>}
                      <span className="ml-auto font-medium">×{shownQty}</span>
                    </div>
                  </React.Fragment>;
                });
              const visibleRows = rows.filter(Boolean);
              // Guest rental challans holding this item (owner ask 2026-12-18: "inventory mai bhi dikhe ki kahan block hai") - from `blocks`
              const challanRows = challanHoldsOnDate(readBlocks[selItem.id], availDate && !selAllDates ? availDate : "").map((h) => (
                <div key={h.id + "|" + h.date} className="flex items-center gap-3 py-2 border-b text-sm flex-wrap">
                  <span className="font-medium">🧾 Guest challan</span><span className="text-gray-500">{h.date}</span>
                  {h.shift && <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-50 text-amber-800 ring-1 ring-amber-200">{h.shift}</span>}
                  {h.guest && <span className="text-gray-700">{h.guest}</span>}
                  {h.venue && <span className="text-gray-500 text-xs">{h.venue}</span>}
                  <span className="ml-auto font-medium">×{h.qty}</span>
                </div>
              ));
              if (visibleRows.length === 0 && !challanRows.length) return <p className="text-sm text-gray-400 italic">{availDate && !selAllDates ? "Not blocked for any function on this date" : "Not blocked for any function"}</p>;
              return <>{visibleRows}{challanRows}</>;
            })()}
          </div>
          {(() => {
            // FOC — functions.data.focItems, a separate key Studio fully owns (see
            // reconcileSoldInventoryBlocks' focByFn split): an item logically part of a function
            // but never blocking, trucked or billed, because it's already sitting at this venue
            // from an earlier event. Shown as its own sub-block, never folded into "Blocked for
            // Functions" above — that heading means blocking, and an FOC row isn't.
            const focFns = functions
              .filter((f) => {
                if (!f.focItems?.some((it) => it.invId === selItem.id)) return false;
                if (availDate && !selAllDates && f.date !== availDate) return false;
                return !fnCancelled(f);
              })
              .sort((a, b) => String(a.date || "").localeCompare(String(b.date || "")));
            if (!focFns.length) return null;
            return (
              <div className="mt-1">
                <h4 className="font-semibold text-gray-700 text-sm mb-2">Left at venue — FOC, not blocked:</h4>
                {focFns.map((f) => {
                  const it = f.focItems.find((it) => it.invId === selItem.id);
                  const eo = f.eventOrderId ? eventOrders.find((e) => e.id === f.eventOrderId) : null;
                  const guestName = eo?.clientName || f.brideGroom || f.clientName || "";
                  const venueRaw = eo?.venue ?? f.venue;
                  const venueName = typeof venueRaw === "string" ? venueRaw : (venueRaw?.name || "");
                  return <div key={f.id} className="flex items-center gap-3 py-2 border-b text-sm flex-wrap">
                    <span className="font-medium">{f.name}</span><span className="text-gray-500">{f.date}</span>
                    {guestName && <span className="text-gray-700">{guestName}</span>}
                    {venueName && <span className="text-gray-500 text-xs">{venueName}</span>}
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 ring-1 ring-violet-200">🎁 FOC – leave at venue, do not pick up</span>
                    <span className="ml-auto font-medium">×{it.qty}</span>
                  </div>;
                })}
              </div>
            );
          })()}
          <div className="flex justify-end pt-3 border-t">
            <button onClick={() => openEdit(selItem.id)}
              className="text-xs bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 rounded-lg font-medium">
              ✏️ Edit Item
            </button>
          </div>
        </div>;
        })()}
      </Modal>

      {/* ── Edit Item Modal ─────────────────────────────────────────────── */}
      <Modal open={!!editModal} onClose={() => { setEditModal(null); setEditForm({}); }} title={`✏️ Edit — ${editForm.name || ""}`} wide>
        {editModal && (() => {
          const orig = inventory.find((i) => i.id === editModal);
          const flags = [];
          if (orig?._pendingApproval) flags.push({ k: "approval", label: "Pending approval", color: "amber" });
          if (orig?._needsPricing) flags.push({ k: "pricing", label: "Needs pricing", color: "red" });
          if (orig?._dimUnitMismatch) flags.push({ k: "dim", label: "Dim unit mismatch", color: "orange" });
          if (orig?._needsCatMigration) flags.push({ k: "catmig", label: "Category needs migration", color: "amber" });
          const subOpts = subcatsForCat(editForm.cat);
          // Every category is offered here, unlike the Add-new-item form's dept-restricted list: that restriction exists so a dept head doesn't
          // lose track of an item they just added under another department's category (it vanishes from their own filtered view). Editing an
          // EXISTING item is the opposite case — often the whole point is correcting a miscategorized item onto its real (possibly other-dept)
          // category, so restricting the options here only blocked that fix (owner report 2026-12-08: a Structure item mis-filed as Florals
          // couldn't be moved to Structure/Tenting/Transport/Fabric by a Florals/Lighting/Furniture-restricted user).
          // studioCatLabels only ever holds Studio's RATE CARD pricing categories (e.g. "Florals", "Lighting", "Furniture") — it has no
          // concept of the 7 ops departments (DEPTS: Furniture/Floral/Structure/Tenting/Transport/Lighting/Fabric) an inventory item's own
          // `cat` field can carry, so "Structure"/"Tenting"/etc. were still missing from the list even after the dept-restriction fix above,
          // on EVERY user including Admins. Same "extra" fallback addCatLabels already uses for Add-new-item (line ~146): supplement with
          // whatever categories real inventory rows actually use, so a real, already-in-use category is never unselectable.
          const catOpts = (() => {
            const base = studioCatLabels.length > 0 ? studioCatLabels : (categories || INV_CATS);
            const stem = (c) => String(c).toLowerCase().slice(0, 5);
            const have = new Set(base.map(stem));
            const extra = [...new Set((inventory || []).map((i) => String(i.cat || "").trim()).filter(Boolean))]
              .filter((c) => !/^uncategori[sz]ed$/i.test(c) && !have.has(stem(c)));
            return [...base, ...extra];
          })();
          const isLegacy = isLegacyCat(editForm.cat);
          // kitPrice: Kit 1's - the item's rental; openKitPrice: the kit open in the editor
          const editKits = kitsOf(editForm);
          const kitTabNow = Math.min(Number(editForm.kitTab) || 0, editKits.length - 1);
          const kitPrice = kitPriceFrom(editKits[0].subItems, Number(editForm.kitBase) || 0);
          const openKitPrice = kitPriceFrom(editForm.subItems, Number(editForm.kitBase) || 0);
          const kitComponentOpts = inventory.filter((i) => i.id !== editForm.id && !(editForm.subItems || []).some((s) => s.itemId === i.id));
          // Flower recipes addable as kit "add-ons" — a pure denotation that this kit includes a
          // flower recipe, contributing ₹0 to Kit rental price (auto). Its studio rate gets added
          // on top wherever the kit is priced (getElPriceFromInventory), not here.
          const kitPatternOpts = (settings.flowerPatterns || []).filter((p) => !(editForm.subItems || []).some((s) => s.patternId === p.id));
          return (
            <div className="space-y-4">
              {/* Cat-migration banner — Tier 1.2 manual review */}
              {(orig?._needsCatMigration || isLegacy) && (
                <div className="bg-amber-100 border-2 border-amber-400 rounded-xl p-3 text-xs">
                  <p className="font-bold text-amber-900 mb-0.5">⚠ Category needs migration</p>
                  <p className="text-amber-800">
                    This item still uses the legacy category <span className="font-mono bg-white/60 px-1 rounded">{editForm.cat || "—"}</span>.
                    Pick the correct Studio category below — saving will update it permanently.
                  </p>
                </div>
              )}

              {/* Status banner — flags + auto-clear hint */}
              {flags.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className="font-bold text-amber-800">Flags on this item:</span>
                    {flags.map((fl) => <Badge key={fl.k} color={fl.color}>{fl.label}</Badge>)}
                  </div>
                  <p className="text-amber-700 italic">
                    Saving will clear flags automatically — Pending approval clears on any save; Needs pricing clears when price &gt; 0; Dim unit mismatch clears when L/W/H + unit are set; Category migration clears when you pick a Studio cat.
                  </p>
                </div>
              )}

              {/* Photo */}
              <div className="flex gap-4 items-start">
                <div className="relative">
                  {editForm.img
                    ? <img src={thumbUrl(editForm.img, 128)} loading="lazy" decoding="async" alt="" title="Click to view full size" onClick={() => setBigImg(editForm.img)} className="w-32 h-32 rounded-xl object-cover border shadow cursor-zoom-in hover:opacity-90" onError={(e) => { e.target.style.display = "none"; }} />
                    : <div className="w-32 h-32 rounded-xl border bg-gray-100 flex flex-col items-center justify-center text-gray-300"><span className="text-4xl">📷</span><span className="text-xs mt-1">No photo</span></div>
                  }
                  {editForm.img && <div className="absolute bottom-1 right-1 bg-black/55 text-white text-[9px] px-1.5 py-0.5 rounded pointer-events-none">🔍 Click to enlarge</div>}
                  {editPhotoUploading && (
                    <div className="absolute inset-0 bg-black/40 rounded-xl flex items-center justify-center text-white text-xs">
                      Uploading…
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-2 flex-1">
                  {canImages && <input ref={editPhotoInputRef} type="file" accept="image/*" onChange={handleEditPhoto} className="hidden" />}
                  {canImages && <button onClick={() => editPhotoInputRef.current?.click()} disabled={editPhotoUploading}
                    className={"text-xs px-3 py-2 rounded-lg font-medium " + (editPhotoUploading ? "bg-gray-200 text-gray-400" : "bg-indigo-100 text-indigo-700 hover:bg-indigo-200")}>
                    {editPhotoUploading ? "Uploading…" : editForm.img ? "🔄 Change photo" : "📤 Upload photo"}
                  </button>}
                  {/* "Remove photo" is gone (owner ask 2026-11-20): one button, which says Change once there is a photo */}
                  <p className="text-xs text-gray-400">{editForm.img ? "Pick a new photo - it uploads on pick and replaces the current one." : "Pick a photo - it uploads on pick."}</p>
                </div>
              </div>

              {/* Core identity */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500">Name</label>
                  <input type="text" value={editForm.name || ""} onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Item ID</label>
                  <input type="text" value={editForm.id || ""} disabled
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-400" />
                </div>
              </div>

              {/* Category / Sub-cat / Type */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-gray-500">Category {isLegacy && <span className="text-amber-600 font-bold">⚠</span>}</label>
                  <select value={editForm.cat || ""} onChange={(e) => setEditForm((f) => ({ ...f, cat: e.target.value, subCat: "" }))}
                    className={"mt-1 w-full border rounded-lg px-3 py-2 text-sm " + (isLegacy ? "border-2 border-amber-400 bg-amber-50" : "")}>
                    {catOpts.map((c) => <option key={c} value={c}>{c}</option>)}
                    {editForm.cat && !catOpts.includes(editForm.cat) && <option value={editForm.cat}>{editForm.cat} (legacy — pick new)</option>}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">Sub-Category</label>
                  {subOpts.length > 0
                    ? <select value={editForm.subCat || ""} onChange={(e) => setEditForm((f) => ({ ...f, subCat: e.target.value }))}
                        className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                        <option value="">— none —</option>
                        {subOpts.map((s) => <option key={s} value={s}>{s}</option>)}
                        {editForm.subCat && !subOpts.includes(editForm.subCat) && <option value={editForm.subCat}>{editForm.subCat} (current)</option>}
                      </select>
                    : <input type="text" value={editForm.subCat || ""} onChange={(e) => setEditForm((f) => ({ ...f, subCat: e.target.value }))}
                        placeholder="(no sub-cats configured)"
                        className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                  }
                </div>
                <div>
                  <label className="text-xs text-gray-500">Type</label>
                  <select value={editForm.type || "Budgeted"} onChange={(e) => setEditForm((f) => ({ ...f, type: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                    <option>Budgeted</option><option>Premium</option><option>In-house</option><option>Indoor</option><option>Outdoor</option>
                  </select>
                </div>
              </div>

              {/* Class / Qty / Unit */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-gray-500">Class</label>
                  <select value={editForm.itemClass || "discrete"} onChange={(e) => setEditForm((f) => ({ ...f, itemClass: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                    <option value="discrete">Discrete (countable)</option>
                    <option value="bulk">Bulk (kg/m/etc)</option>
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">Qty Owned</label>
                  <input type="number" min="0" value={editForm.qty || ""} onChange={(e) => setEditForm((f) => ({ ...f, qty: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Unit</label>
                  <select value={editForm.unit || "Piece"} onChange={(e) => setEditForm((f) => ({ ...f, unit: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                    <option>Piece</option><option>Pieces</option><option>Set</option><option>Kg</option><option>Metre</option><option>Bundle</option><option>Roll</option><option>Rft</option><option>Sqft</option>
                  </select>
                </div>
              </div>

              {/* Kg per piece - only for an Artificial Flower / Green Bunch item counted in pieces: lets its stock be compared
                  with the kg a function needs (lib/studio/artStockFallback.js). Blank = not known = no limit, never a guess. */}
              {asksKgPerPiece(editForm) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                  <label htmlFor="inv-kg-per-piece" className="text-xs font-medium text-gray-700">Kg per piece</label>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <input id="inv-kg-per-piece" type="number" min="0" step="0.01" inputMode="decimal" placeholder="e.g. 0.5"
                      value={editForm.kgPerPiece ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, kgPerPiece: e.target.value }))}
                      className="w-32 border rounded-lg px-3 py-2 text-sm bg-white" />
                    <span className="text-xs text-gray-600">
                      {kgPerPieceOf(editForm) > 0
                        ? `${Number(editForm.qty) || 0} ${editForm.unit || "Piece"} = ${Math.round((Number(editForm.qty) || 0) * kgPerPieceOf(editForm) * 100) / 100} kg`
                        : "Not set: Studio puts no stock limit on this item"}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 mt-1">How many kg one piece of this item holds. Once filled, Studio checks its free stock against the kg a function needs, and buys only the shortfall as real flowers.</div>
                </div>
              )}

              {/* Pricing */}
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-gray-500">Rental Price (₹){editForm.isKit && <span className="text-indigo-600 font-bold"> · total = own + add-ons</span>}</label>
                  <input type="number" min="0" value={editForm.isKit ? kitPrice : (editForm.price || "")} disabled={editForm.isKit} onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                    className={"mt-1 w-full border rounded-lg px-3 py-2 text-sm " + (editForm.isKit ? "bg-indigo-50 text-indigo-700 font-semibold" : (orig?._needsPricing ? "border-red-300 bg-red-50" : ""))} />
                  {editForm.isKit && (
                    <div className="mt-1.5">
                      <label className="text-[10px] text-gray-500">This item's OWN rental (₹) <span className="text-gray-400">— e.g. the console table itself; add-on elements below are charged on top, and this stays fixed even if a salesperson swaps the add-ons</span></label>
                      <input type="number" min="0" value={editForm.kitBase || ""} onChange={(e) => setEditForm((f) => ({ ...f, kitBase: e.target.value }))} placeholder="0"
                        className="mt-0.5 w-full border rounded-lg px-3 py-1.5 text-sm" />
                      <div className="text-[10px] text-indigo-600 mt-0.5">own {fmt(Number(editForm.kitBase) || 0)} + add-ons {fmt(kitPrice - (Number(editForm.kitBase) || 0))} = <b>{fmt(kitPrice)}</b>/unit total</div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="text-xs text-gray-500">Cost (₹)</label>
                  <input type="number" min="0" value={editForm.cost || ""} onChange={(e) => setEditForm((f) => ({ ...f, cost: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Breakage %</label>
                  <input type="number" min="0" max="100" value={editForm.breakagePct || 0} onChange={(e) => setEditForm((f) => ({ ...f, breakagePct: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
                <div>
                  <label className="text-xs text-gray-500">Out of Stock Cost %</label>
                  <input type="number" min="0" max="100" value={editForm.oosCostPct ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, oosCostPct: e.target.value }))}
                    placeholder={"Sub-category default"} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                  <div className="text-[10px] text-gray-400 mt-0.5">When this item is short for a booking, Studio bills the shortfall at Cost × this % — leave blank to use the sub-category's own default (Admin → Settings → Sub-Categories).</div>
                </div>
                <div>
                  <label className="text-xs text-gray-500">Qty per Truck Load</label>
                  <input type="number" min="0" value={editForm.truckLoadQty ?? ""} onChange={(e) => setEditForm((f) => ({ ...f, truckLoadQty: e.target.value }))}
                    placeholder="e.g. 20" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                  <div className="text-[10px] text-gray-400 mt-0.5">How many of this item fit in one truck load. Not used anywhere yet.</div>
                </div>
                {/* Can be made — gates whether a shortfall on THIS item bills at the Out of Stock
                    Cost % above at all. Unticked, Build/Deal Check flag a short unit "Out of stock"
                    instead of a cost% price, and the availability picker won't offer it while
                    short — see canFulfillShortfall (lib/rateCard.js). Only a ticked item is ever produced. */}
                <div className="col-span-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input type="checkbox" checked={editForm.canBeMade === true} onChange={(e) => setEditForm((f) => ({ ...f, canBeMade: e.target.checked }))} className="w-4 h-4 accent-indigo-600" />
                    <span className="text-xs font-medium text-gray-700">🛠️ Can be made in production</span>
                    <span className="text-xs text-gray-400">— only a ticked item is ever produced, and only when the event is 10+ days away; otherwise a short unit shows "Out of stock"</span>
                  </label>
                </div>
              <div className="col-span-2 flex items-center gap-3">
                <button type="button" role="switch" aria-checked={!!editForm.noRepeatDiscount} onClick={() => setEditForm((f) => ({ ...f, noRepeatDiscount: !f.noRepeatDiscount }))}
                  className={"relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors " + (editForm.noRepeatDiscount ? "bg-amber-500" : "bg-gray-300")}>
                  <span className={"inline-block h-4 w-4 rounded-full bg-white shadow transition-transform " + (editForm.noRepeatDiscount ? "translate-x-4" : "translate-x-0.5")} />
                </button>
                <div>
                  <div className="text-xs font-medium text-gray-700">🚫 No repeat discount on this item</div>
                  <div className="text-xs text-gray-400">ON: this item never gets the repeat discount (Repeat zone, already at the venue, or used in an earlier function). It is always charged the full rate. OFF: normal, the repeat discount can apply.</div>
                </div>
              </div>
              </div>

              {/* Dimensions */}
              <div>
                <label className="text-xs text-gray-500">Dimensions (Width × Depth × Height)</label>
                <div className={"grid grid-cols-4 gap-2 mt-1 " + (orig?._dimUnitMismatch ? "p-2 border border-orange-300 bg-orange-50 rounded-lg" : "")}>
                  <input type="number" min="0" step="0.1" placeholder="Width" value={editForm.dimW || ""} onChange={(e) => setEditForm((f) => ({ ...f, dimW: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm" />
                  <input type="number" min="0" step="0.1" placeholder="Depth" value={editForm.dimL || ""} onChange={(e) => setEditForm((f) => ({ ...f, dimL: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm" />
                  <input type="number" min="0" step="0.1" placeholder="Height" value={editForm.dimH || ""} onChange={(e) => setEditForm((f) => ({ ...f, dimH: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm" />
                  <select value={editForm.dimUnit || "Feet"} onChange={(e) => setEditForm((f) => ({ ...f, dimUnit: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm">
                    <option>Feet</option><option>Inches</option><option>Cm</option><option>Metre</option>
                  </select>
                </div>
                {orig?._dimUnitMismatch && <p className="text-xs text-orange-700 mt-1 italic">⚠ Original had mixed units. Pick one and re-enter values.</p>}
              </div>

              {/* Printable area (optional) */}
              <div>
                <label className="text-xs text-gray-500">Printable Area (Width × Depth) — <span className="italic">optional</span></label>
                <div className="grid grid-cols-4 gap-2 mt-1">
                  <input type="number" min="0" step="0.1" placeholder="Width" value={editForm.printW || ""} onChange={(e) => setEditForm((f) => ({ ...f, printW: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm" />
                  <input type="number" min="0" step="0.1" placeholder="Depth" value={editForm.printL || ""} onChange={(e) => setEditForm((f) => ({ ...f, printL: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm" />
                  <div></div>
                  <select value={editForm.printUnit || "Feet"} onChange={(e) => setEditForm((f) => ({ ...f, printUnit: e.target.value }))}
                    className="border rounded-lg px-3 py-2 text-sm">
                    <option>Feet</option><option>Inches</option><option>Cm</option><option>Metre</option>
                  </select>
                </div>
              </div>

              {/* §23 Phase 2.9 — Paint override (manual per-item toggle) */}
              {(() => {
                // OFF unless ticked (owner ask 2026-10-31): an item is paintable only when its department head has
                // turned it on - not because of its category or a colour on file.
                const paintable = editForm.paintable === true;
                const colours = (settings.colourCatalogue || []).map((c) => c.name);
                return (
                  <div className="bg-pink-50 border border-pink-200 rounded-xl p-3 space-y-2">
                    <label className="flex items-center gap-2 cursor-pointer">
                      <input type="checkbox" checked={paintable} onChange={(e) => setEditForm((f) => ({ ...f, paintable: e.target.checked }))} className="w-4 h-4 accent-pink-600" />
                      <span className="text-xs font-bold text-pink-800">🎨 This item can be painted</span>
                      <span className="text-xs text-pink-600">— tick to set base colour + per-event repaint cost</span>
                    </label>
                    {paintable && (
                      <>
                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="text-xs text-gray-600">Base Colour (shipped as)</label>
                            <select value={editForm.baseColour || ""} onChange={(e) => setEditForm((f) => ({ ...f, baseColour: e.target.value }))}
                              className="mt-1 w-full border border-pink-200 rounded-lg px-3 py-2 text-sm">
                              <option value="">— Not set —</option>
                              {colours.map((c) => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-gray-600">Repaint Cost (₹ per item, if overridden)</label>
                            <input type="number" min="0" step="50" value={editForm.paintCost || ""} onChange={(e) => setEditForm((f) => ({ ...f, paintCost: e.target.value }))}
                              placeholder={String(settings.defaultPaintCostPerItem || 400)}
                              className="mt-1 w-full border border-pink-200 rounded-lg px-3 py-2 text-sm" />
                          </div>
                        </div>
                        <p className="text-xs text-gray-500 italic">Salespeople ship base colour by default. If they override (via Studio Build), Ops paints the item and this cost is added to the event.</p>
                      </>
                    )}
                  </div>
                );
              })()}

              {/* §7.9.5 — Kit / Composite builder */}
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 space-y-2">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input type="checkbox" checked={!!editForm.isKit} onChange={(e) => setEditForm((f) => ({ ...f, isKit: e.target.checked, subItems: e.target.checked ? (f.subItems || []) : f.subItems, kitBase: e.target.checked && !f.kitBase ? (f.price || 0) : f.kitBase }))} className="w-4 h-4 accent-indigo-600" />
                  <span className="text-xs font-bold text-indigo-800">📦 This item is a kit</span>
                  <span className="text-xs text-indigo-600">— blocking it auto-blocks the components below</span>
                </label>

                {editForm.isKit && (
                  <div className="space-y-2">
                    {/* Kits of this item - Kit 1 is what Build starts with; with two or more, Build offers Exchange Kit. */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {editKits.map((k, i) => (
                        <button key={k.id} type="button" onClick={() => openKitTab(i)}
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold border focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${i === kitTabNow ? "bg-indigo-600 border-indigo-600 text-white" : "bg-white border-indigo-200 text-indigo-700 hover:bg-indigo-100"}`}>
                          {k.name || `Kit ${i + 1}`}{i === 0 && editKits.length > 1 ? " · default" : ""}
                        </button>
                      ))}
                      <button type="button" onClick={addKit} title="Another kit for this item - starts empty, add its parts below (an empty kit is not saved)"
                        className="px-2.5 py-1 rounded-full text-xs font-semibold border border-dashed border-indigo-300 text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">+ Add More Kit</button>
                    </div>
                    {/* Every other kit of this sub-category - the same list Build's Exchange Kit offers (kitPool). A click opens that
                        item's editor on that kit, so all of a sub-category's kits are edited from here. */}
                    {(() => {
                      const me = inventory.find((x) => x.id === editForm.id);
                      const others = [];
                      kitPool(me ? { ...me, subCat: editForm.subCat } : null, inventory).forEach(({ item, kit }) => {
                        if (item.id === editForm.id) return;
                        const g = others[others.length - 1];
                        if (g && g.item.id === item.id) g.kits.push(kit); else others.push({ item, kits: [kit] });
                      });
                      if (!others.length) return null;
                      const total = others.reduce((s, g) => s + g.kits.length, 0) + editKits.length;
                      return (
                        <div className="rounded-lg border border-indigo-100 bg-white/70 p-2.5">
                          <p className="text-[11px] font-semibold text-indigo-800 mb-2">All {editForm.subCat || "sub-category"} kits · {total} <span className="font-normal text-indigo-500">— click one to edit it</span></p>
                          <div className="space-y-1.5 max-h-48 overflow-y-auto">
                            {others.map(({ item, kits }) => (
                              <div key={item.id} className="flex items-center gap-2">
                                {item.img
                                  ? <img src={item.img} alt="" className="w-6 h-6 rounded object-cover border border-gray-200 shrink-0" />
                                  : <span className="w-6 h-6 rounded bg-gray-100 shrink-0 flex items-center justify-center text-[11px]">📦</span>}
                                <span className="text-xs font-medium text-gray-700 w-44 shrink-0 truncate" title={item.name}>{item.name}</span>
                                {kits.map((k) => (
                                  <button key={k.id} type="button" onClick={() => jumpToKit(item.id, k.id)} title={`Edit ${item.name} - ${k.name}`}
                                    className="px-2 py-0.5 rounded-full text-[11px] font-semibold border border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                                    {k.name}
                                  </button>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}
                    {editKits.length > 1 && (
                      <div className="flex items-center gap-2">
                        <label className="text-xs text-indigo-800 font-semibold shrink-0" htmlFor="kit-name-input">Kit name</label>
                        <input id="kit-name-input" value={editKits[kitTabNow].name} onChange={(e) => renameKit(kitTabNow, e.target.value)} placeholder={`Kit ${kitTabNow + 1}`}
                          className="flex-1 min-w-0 px-2 py-1 text-xs border border-indigo-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                        {kitTabNow > 0 && (
                          <button type="button" onClick={async () => { const t = kitTabNow; if (await confirm({ title: `Remove ${editKits[t].name || "this kit"}?`, body: "Deals already using it keep their parts.", confirmLabel: "Remove" })) removeKit(t); }}
                            className="text-xs font-semibold text-red-600 hover:text-red-700 px-2 py-1 rounded-lg hover:bg-red-50 shrink-0">Remove kit</button>
                        )}
                      </div>
                    )}
                    {(editForm.subItems || []).length === 0 && (
                      <p className="text-xs text-gray-500 italic">No components yet — add the items this kit contains (e.g. Console Table ×1, Flower Pot ×3, Candle ×6).</p>
                    )}
                    {(editForm.subItems || []).map((si, idx) => {
                      if (si.patternId) {
                        // Flower-recipe add-on — ₹0 in Kit rental price (auto) below; its studio
                        // rate (× this qty, in the recipe's OWN unit) is added separately wherever
                        // this kit is priced (getElPriceFromInventory), which now honors si.size /
                        // si.realPct as this add-on's own SMB size and real/artificial ratio
                        // override (undefined = element size / sub-category default, unchanged).
                        const pat = (settings.flowerPatterns || []).find((p) => p.id === si.patternId);
                        const sizeOpts = pat?.sizes ? Object.keys(pat.sizes) : [];
                        const hasSizes = sizeOpts.length > 1;
                        const szLabel = (sk) => sk === "small" ? "S" : (sk === "big" || sk === "large") ? "B" : "M";
                        return (
                          <div key={idx} className="bg-pink-50 border border-pink-200 rounded-lg px-2 py-1.5 space-y-1.5">
                            <div className="flex items-center gap-2">
                              <div className="w-7 h-7 rounded bg-pink-100 flex-shrink-0 flex items-center justify-center text-sm">🌸</div>
                              <span className="flex-1 text-xs font-medium text-gray-700 truncate">{pat ? pat.name : `⚠ ${si.patternId} (recipe missing)`}</span>
                              <input type="number" min="0" step="any" value={si.qty ?? 1} onChange={(e) => { const q = e.target.value; setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, qty: q } : s) })); }}
                                className="w-14 border border-pink-300 rounded-md px-2 py-1 text-xs text-center" />
                              <span className="text-[10px] text-pink-600 w-14">{studioUnitLabel(pat?.unit)}</span>
                              <button onClick={() => setEditForm((f) => ({ ...f, subItems: f.subItems.filter((_, i) => i !== idx) }))}
                                className="text-red-400 hover:text-red-600 text-sm px-1" title="Remove">×</button>
                            </div>
                            <div className="flex items-center gap-2 flex-wrap pl-9 text-[9px]">
                              {hasSizes && (
                                <span className="flex items-center gap-1">
                                  <span className="text-pink-500">Size:</span>
                                  {sizeOpts.map((sk) => (
                                    <button key={sk} onClick={() => setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, size: sk } : s) }))}
                                      className={`px-1.5 py-0.5 rounded border ${(si.size || "medium") === sk ? "bg-pink-600 text-white border-pink-600" : "bg-white text-pink-600 border-pink-300"}`}>{szLabel(sk)}</button>
                                  ))}
                                </span>
                              )}
                              <span className="flex items-center gap-1">
                                <span className="text-pink-500">Ratio:</span>
                                <button onClick={() => setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, realPct: undefined } : s) }))} title="Use this sub-category's default real/artificial ratio"
                                  className={`px-1.5 py-0.5 rounded border ${si.realPct == null ? "bg-pink-600 text-white border-pink-600" : "bg-white text-pink-600 border-pink-300"}`}>🌐 Default</button>
                                <button onClick={() => setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, realPct: 100 } : s) }))} title="Price this recipe at 100% real, overriding the default"
                                  className={`px-1.5 py-0.5 rounded border ${si.realPct === 100 ? "bg-pink-600 text-white border-pink-600" : "bg-white text-pink-600 border-pink-300"}`}>🎯 100%</button>
                                <input type="number" min="0" max="100" value={si.realPct ?? ""} placeholder="%"
                                  onChange={(e) => { const v = e.target.value; setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, realPct: v === "" ? undefined : Math.max(0, Math.min(100, parseFloat(v) || 0)) } : s) })); }}
                                  className="w-12 border border-pink-300 rounded px-1 py-0.5 text-center" />
                              </span>
                              <span className="text-pink-500 italic ml-auto">no rental, priced separately</span>
                            </div>
                          </div>
                        );
                      }
                      const child = inventory.find((i) => i.id === si.itemId);
                      const childIsKit = child && Array.isArray(child.subItems) && child.subItems.length > 0;
                      const childRental = child ? (childIsKit ? kitPriceFrom(child.subItems, Number(child.kitBase) || 0, new Set([editForm.id])) : (Number(child.price ?? child.rentalCost) || 0)) : 0;
                      const lineTotal = childRental * (Number(si.qty) || 0);
                      const childImg = child?.img || (Array.isArray(child?.photoUrls) && child.photoUrls[0]) || "";
                      return (
                        <React.Fragment key={idx}>
                          <div className="flex items-center gap-2 bg-white border border-indigo-100 rounded-lg px-2 py-1.5">
                            {childImg
                              ? <img src={thumbUrl(childImg, 28)} loading="lazy" decoding="async" alt="" className="w-7 h-7 rounded object-cover flex-shrink-0" onError={(e) => { e.target.style.display = "none"; }} />
                              : <div className="w-7 h-7 rounded bg-gray-100 flex-shrink-0" />}
                            <span className="flex-1 text-xs font-medium text-gray-700 truncate">{child ? child.name : `⚠ ${si.itemId} (missing)`}{childIsKit && <span className="ml-1 text-[10px] text-indigo-600 font-semibold">📦 kit</span>}</span>
                            <span className="text-xs text-gray-400">₹{childRental.toLocaleString("en-IN")} ea</span>
                            {/* step any: a part measured in kg / metre can go in at 1.25 a kit (owner ask 2026-12-04, masking kapda) */}
                            <input type="number" min="0" step="any" value={si.qty} onChange={(e) => { const q = e.target.value; setEditForm((f) => ({ ...f, subItems: f.subItems.map((s, i) => i === idx ? { ...s, qty: q } : s) })); }}
                              className="w-14 border rounded-md px-2 py-1 text-xs text-center" />
                            <span className="text-xs font-semibold text-indigo-700 w-20 text-right">₹{lineTotal.toLocaleString("en-IN")}</span>
                            <button onClick={() => setEditForm((f) => ({ ...f, subItems: f.subItems.filter((_, i) => i !== idx) }))}
                              className="text-red-400 hover:text-red-600 text-sm px-1" title="Remove">×</button>
                          </div>
                          {/* This component is itself a kit — show what's INSIDE it too (read-only; edit
                              its own recipe from its own Edit screen), so nothing about what you're
                              actually renting is hidden behind a single "📦 kit" line. */}
                          {childIsKit && (
                            <div className="ml-6 pl-2 border-l-2 border-indigo-200 space-y-1">
                              {(child.subItems || []).map((cs, cidx) => {
                                if (cs.patternId) {
                                  const pat = (settings.flowerPatterns || []).find((p) => p.id === cs.patternId);
                                  return (
                                    <div key={cidx} className="flex items-center gap-2 text-[11px] text-pink-500 italic">
                                      <span>🌸</span>
                                      <span className="flex-1 truncate">{pat ? pat.name : `⚠ ${cs.patternId}`}</span>
                                      <span>{cs.qty ?? 1}{studioUnitLabel(pat?.unit)}</span>
                                    </div>
                                  );
                                }
                                const gc = inventory.find((i) => i.id === cs.itemId);
                                const gcIsKit = gc && Array.isArray(gc.subItems) && gc.subItems.length > 0;
                                const gcRate = gc ? (gcIsKit ? kitPriceFrom(gc.subItems, Number(gc.kitBase) || 0, new Set([child.id])) : (Number(gc.price ?? gc.rentalCost) || 0)) : 0;
                                return (
                                  <div key={cidx} className="flex items-center gap-2 text-[11px] text-gray-500">
                                    {gc?.img ? <img src={thumbUrl(gc.img, 16)} loading="lazy" decoding="async" alt="" className="w-4 h-4 rounded object-cover flex-shrink-0" /> : <div className="w-4 h-4 rounded bg-gray-100 flex-shrink-0" />}
                                    <span className="flex-1 truncate">{gc ? gc.name : `⚠ ${cs.itemId} (missing)`}{gcIsKit && " 📦"}</span>
                                    <span>×{cs.qty ?? 1}</span>
                                    <span className="w-16 text-right">₹{(gcRate * (Number(cs.qty) || 1)).toLocaleString("en-IN")}</span>
                                  </div>
                                );
                              })}
                              {!(child.subItems || []).length && <div className="text-[11px] text-gray-400 italic">no components in this kit</div>}
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })}

                    {/* Add component — custom search dropdown (native <datalist> can't show thumbnails).
                        Searches inventory items AND flower recipes together — a recipe result adds
                        a denotation-only add-on (🌸, no rental) instead of a priced component. */}
                    <div className="relative">
                      <input value={kitCompSearch} onChange={(e) => setKitCompSearch(e.target.value)} placeholder="🔍 Search by item name, sub-category, or flower recipe…"
                        className="w-full border rounded-lg px-3 py-2 text-sm" />
                      {kitCompSearch.trim() && (() => {
                        // Token AND-match (every typed word must appear somewhere in the name, any
                        // order) — "candle 3d" should still find "3D iron candle wall".
                        const tokens = kitCompSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
                        const matches = kitComponentOpts.filter((i) => { const n = (i.name + " " + (i.subCat || i.subcategory || "")).toLowerCase(); return tokens.every((t) => n.includes(t)); }).slice(0, 40);
                        const patternMatches = kitPatternOpts.filter((p) => { const n = (p.name + " " + (p.sub || "")).toLowerCase(); return tokens.every((t) => n.includes(t)); }).slice(0, 20);
                        return (
                          <div className="absolute z-50 mt-1 w-full max-h-72 overflow-y-auto bg-white border border-gray-200 rounded-lg shadow-lg">
                            {matches.length === 0 && patternMatches.length === 0 && <div className="px-3 py-2 text-xs text-gray-400">No matches</div>}
                            {patternMatches.map((p) => (
                              <div key={"pat-" + p.id} onClick={() => {
                                setEditForm((f) => (f.subItems || []).some((s) => s.patternId === p.id) ? f : ({ ...f, subItems: [...(f.subItems || []), { patternId: p.id, qty: 1 }] }));
                                setKitCompSearch("");
                              }} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-pink-50 border-b border-gray-100 last:border-b-0">
                                <div className="w-8 h-8 rounded bg-pink-100 flex-shrink-0 flex items-center justify-center text-sm">🌸</div>
                                <div className="flex-1 min-w-0">
                                  <div className="text-sm text-gray-800 truncate">{p.name}</div>
                                  <div className="text-xs text-pink-500">flower recipe{p.sub ? ` · ${p.sub}` : ""} — no rental, priced separately</div>
                                </div>
                              </div>
                            ))}
                            {matches.map((i) => {
                              const img = i.img || (Array.isArray(i.photoUrls) && i.photoUrls[0]) || "";
                              const iIsKit = Array.isArray(i.subItems) && i.subItems.length > 0;
                              return (
                                <div key={i.id} onClick={() => {
                                  setEditForm((f) => (f.subItems || []).some((s) => s.itemId === i.id) ? f : ({ ...f, subItems: [...(f.subItems || []), { itemId: i.id, qty: 1 }] }));
                                  setKitCompSearch("");
                                }} className="flex items-center gap-2 px-3 py-2 cursor-pointer hover:bg-gray-50 border-b border-gray-100 last:border-b-0">
                                  <ItemHoverThumb src={img} size={32} rounded={6} name={i.name} sub={(i.subCat || i.subcategory) ? (i.subCat || i.subcategory) + " › " + (i.cat || i.category || "") : (i.cat || i.category || "")} dims={itemDimsText(i)} border="#e5e7eb" cardBg="#fff" textP="#1f2937" textS="#6b7280" emptyBg="#f3f4f6" />
                                  <div className="flex-1 min-w-0">
                                    <div className="text-sm text-gray-800 truncate">{i.name}{iIsKit && <span className="ml-1 text-[10px] text-indigo-600 font-semibold">📦 kit — priced live from its {i.subItems.length} components</span>}</div>
                                    <div className="text-xs text-gray-400">₹{(Number(i.price ?? i.rentalCost) || 0)} · {(i.subCat || i.subcategory) ? (i.subCat || i.subcategory) + " › " : ""}{i.cat || i.category || ""}{itemDimsText(i) ? ` · 📐 ${itemDimsText(i)}` : ""}</div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        );
                      })()}
                    </div>

                    <KitFabricEditor rows={editForm.kitFabric} onChange={(next) => setEditForm((f) => ({ ...f, kitFabric: next }))} />

                    {/* Live kit price */}
                    <div className="flex items-center justify-between border-t border-indigo-200 pt-2 mt-1">
                      <span className="text-xs font-bold text-indigo-800">Kit rental price (auto){editKits.length > 1 ? ` - ${editKits[kitTabNow].name || `Kit ${kitTabNow + 1}`}` : ""}</span>
                      <span className="text-sm font-bold text-indigo-700">₹{openKitPrice.toLocaleString("en-IN")}</span>
                    </div>
                    {editKits.length > 1 && kitTabNow > 0 && <p className="text-xs text-gray-500 italic">The item's own rental is Kit 1's (₹{kitPrice.toLocaleString("en-IN")}); a deal on this kit is priced at its own parts.</p>}
                    <p className="text-xs text-gray-500 italic">Auto-summed from each component's rental × qty. Editing a component's rental anywhere updates this automatically.</p>
                  </div>
                )}
              </div>

              {/* Location / Notes */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-500">Location</label>
                  <select value={editForm.loc || ""} onChange={(e) => setEditForm((f) => ({ ...f, loc: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm bg-white">
                    <option value="">— Select —</option>
                    {INV_LOCATIONS.map((l) => <option key={l} value={l}>{l}</option>)}
                    {editForm.loc && !INV_LOCATIONS.includes(editForm.loc) && <option value={editForm.loc}>{editForm.loc} (legacy)</option>}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-500">Notes</label>
                  <input type="text" value={editForm.notes || ""} onChange={(e) => setEditForm((f) => ({ ...f, notes: e.target.value }))}
                    className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
                </div>
              </div>

              {/* Save / Cancel */}
              <div className="flex justify-end gap-2 pt-3 border-t">
                <button onClick={() => { setEditModal(null); setEditForm({}); }}
                  className="text-xs px-4 py-2 rounded-lg text-gray-600 hover:bg-gray-100">Cancel</button>
                <button onClick={saveEdit}
                  className="text-xs px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white font-medium">
                  💾 Save Changes
                </button>
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* ── Single Block Modal ────────────────────────────────────────── */}
      <Modal open={!!blockModal} onClose={() => setBlockModal(null)} title={`🔒 Block — ${blockInv?.name || ""}`}>
        <div className="space-y-3">
          {(() => {
            const selFn = blockForm.fnId ? functions.find((f) => f.id === blockForm.fnId) : null;
            // Date-aware — not blockInv.qty - blocked. Before a function is picked there's no date
            // to check yet, so this falls back to the item's un-dated baseline (whole stock minus
            // only the permanent, date-less `blocked` count) as a neutral preview.
            const avail = blockInv ? getAvailableQty(blockInv, readBlocks, selFn?.date || "") : 0;
            const needed = parseInt(blockForm.qty) || 1;
            const isShort = avail < needed;
            const isZero = avail <= 0;
            const alts = blockInv ? findAlternatives(blockInv, inventory, needed, blockInv.id) : [];
            const pricing = blockInv && selFn ? getEffectivePricing(blockInv.price || 0, selFn.date, settings) : null;
            return (<>
              {/* Stock status */}
              <div className={"rounded-xl px-3 py-2.5 flex items-center justify-between " + (isZero ? "bg-red-50 border border-red-200" : isShort ? "bg-amber-50 border border-amber-200" : "bg-green-50 border border-green-200")}>
                <div>
                  <p className={"text-sm font-semibold " + (isZero ? "text-red-700" : isShort ? "text-amber-700" : "text-green-700")}>
                    {isZero ? "🚫 Out of stock" : isShort ? "⚠️ Insufficient stock" : "✅ In stock"}
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Available: <strong>{avail}</strong> {blockInv?.unit} · Requesting: <strong>{needed}</strong>
                    {isShort && !isZero && <span className="text-red-600"> · Shortfall: {needed - avail}</span>}
                  </p>
                </div>
                {isZero && <span className="text-2xl">❌</span>}
                {isShort && !isZero && <span className="text-2xl">⚠️</span>}
                {!isShort && <span className="text-2xl">✅</span>}
              </div>
              {/* Effective price box — shown when function is selected */}
              {pricing && blockInv?.price > 0 && (
                <div className={"rounded-xl px-3 py-2.5 border " + (PRICING_CAT_STYLES[pricing.category] || "bg-gray-50 border-gray-200")}>
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wide opacity-70">{pricing.label}</p>
                      <p className="text-sm mt-0.5">
                        Base <span className="font-medium">{fmt(blockInv.price)}</span>
                        <span className="mx-1.5 opacity-50">×</span>
                        <span className="font-medium">{pricing.multiplier}</span>
                        <span className="mx-1.5 opacity-50">=</span>
                        <span className="text-base font-bold">{fmt(pricing.effectivePrice)}</span>
                        <span className="text-xs opacity-60 ml-1">per {blockInv.unit}</span>
                      </p>
                      <p className="text-xs opacity-60 mt-0.5">{pricing.reason}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs opacity-60">Total ({needed} units)</p>
                      <p className="text-lg font-bold">{fmt(pricing.effectivePrice * needed)}</p>
                    </div>
                  </div>
                </div>
              )}

              {/* Alternatives — shown when short or zero */}
              {(isShort || isZero) && alts.length > 0 && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                  <p className="text-xs font-bold text-amber-800 mb-2">💡 Similar items with available stock:</p>
                  <div className="space-y-1.5">
                    {alts.map((alt) => (
                      <button key={alt.id}
                        onClick={() => { setBlockModal(alt.id); setBlockForm({ ...blockForm, qty: 1 }); }}
                        className="w-full flex items-center gap-3 bg-white hover:bg-amber-100 border border-amber-200 hover:border-amber-400 rounded-lg px-3 py-2.5 text-left transition-all group">
                        {alt.img
                          ? <img src={thumbUrl(alt.img, 40)} loading="lazy" decoding="async" alt="" className="w-10 h-10 rounded-lg object-cover flex-shrink-0 border" />
                          : <div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 flex-shrink-0">📦</div>
                        }
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-semibold text-gray-800 group-hover:text-amber-800 truncate">{alt.name}</p>
                          <p className="text-xs text-gray-500">{alt.cat} · {alt.type}</p>
                        </div>
                        <div className="text-right flex-shrink-0">
                          <p className="text-sm font-bold text-green-600">{alt._avail} avail</p>
                          <p className="text-xs text-indigo-500 group-hover:text-indigo-700 font-medium">Switch →</p>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {(isShort || isZero) && alts.length === 0 && (
                <div className="bg-gray-50 border border-gray-200 rounded-xl p-3 text-center">
                  <p className="text-xs text-gray-500">No similar items found in inventory</p>
                </div>
              )}

              <div><label className="text-xs text-gray-500">Function</label>
                <select value={blockForm.fnId} onChange={(e) => setBlockForm({ ...blockForm, fnId: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                  <option value="">Select function...</option>
                  {functions.map((f) => <option key={f.id} value={f.id}>{f.name} — {f.date}</option>)}
                </select></div>
              <div><label className="text-xs text-gray-500">Quantity</label>
                <input type="number" min="1" value={blockForm.qty} onChange={(e) => setBlockForm({ ...blockForm, qty: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></div>
              {/* S/M/B dropdown for SMB Lighting items only */}
              {(() => {
                const isLighting = blockInv && String(blockInv.cat || "").toLowerCase() === "lighting";
                if (!isLighting) return null;
                const sub = blockInv?.subCat || "";
                const prod = (settings?.electricianProductivity || {})[sub];
                const isSMB = prod?.mode === "smb";
                if (!isSMB) return null;
                return (
                  <div><label className="text-xs text-gray-500">Size class <span className="text-[10px] text-purple-600 ml-1">(electrician productivity lookup)</span></label>
                    <select value={blockForm.sizeClass || "M"} onChange={(e) => setBlockForm({ ...blockForm, sizeClass: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                      <option value="S">Small</option>
                      <option value="M">Medium</option>
                      <option value="B">Big</option>
                    </select>
                  </div>
                );
              })()}
              <div><label className="text-xs text-gray-500">Department</label>
                <select value={blockForm.dept} onChange={(e) => setBlockForm({ ...blockForm, dept: e.target.value })} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
                  {DEPTS.map((d) => <option key={d}>{d}</option>)}
                </select></div>
              <div><label className="text-xs text-gray-500">Remark / Instructions</label>
                <textarea value={blockForm.remark} onChange={(e) => setBlockForm({ ...blockForm, remark: e.target.value })} rows={2} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" /></div>
              <button onClick={blockItem} disabled={isZero}
                className={"w-full rounded-lg py-2 text-sm " + (isZero ? "bg-gray-300 text-gray-500 cursor-not-allowed" : "bg-indigo-600 hover:bg-indigo-700 text-white")}>
                {isZero ? "🚫 Cannot Block — Out of Stock" : "🔒 Block Item" + (isShort ? " (partial)" : "")}
              </button>
            </>);
          })()}
        </div>
      </Modal>

      {/* ── Delete Confirmation Modal ────────────────────────────────────── */}
      <Modal open={!!deleteConfirmId} onClose={() => { setDeleteConfirmId(null); setDeleteTyped(""); }} title="🗑 Delete item?">
        <div className="space-y-4">
          <div className="rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2.5">
            <div className="text-sm font-semibold text-gray-900">{deleteConfirmInv?.name || "this item"}</div>
            <div className="mt-0.5 text-xs text-gray-500 tabular-nums">
              {[deleteConfirmInv?.cat || deleteConfirmInv?.category, deleteConfirmInv?.subCat || deleteConfirmInv?.subcategory].filter(Boolean).join(" · ")}
              {deleteConfirmInv ? ` · ${Number(deleteConfirmInv.qty) || 0} in stock` : ""}
            </div>
          </div>
          {deleteHeld.events > 0 && (
            <p role="alert" className="text-sm rounded-lg bg-red-50 ring-1 ring-red-200 text-red-800 px-3 py-2">
              ⚠ Still blocked for <b>{deleteHeld.events} upcoming event{deleteHeld.events === 1 ? "" : "s"}</b> (up to {deleteHeld.qty} on one date). Deleting it leaves those events without this stock.
            </p>
          )}
          <p className="text-sm text-gray-700">
            This permanently removes it from inventory. A Studio quote already using it keeps its last known price and shows a ⚠ deleted warning in Build until the salesperson swaps it for a current item.
          </p>
          <div>
            <label htmlFor="inv-del-typed" className="block text-xs font-semibold text-gray-700 mb-1">Type <span className="font-mono text-red-700">DELETE</span> to confirm</label>
            <input id="inv-del-typed" value={deleteTyped} onChange={(e) => setDeleteTyped(e.target.value)} autoComplete="off" autoFocus
              onKeyDown={(e) => { if (e.key === "Enter" && deleteTyped.trim().toUpperCase() === "DELETE") confirmDeleteItem(); }}
              className="w-full h-10 px-3 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-red-400/40 focus:border-red-400" placeholder="DELETE" />
          </div>
          <div className="flex gap-2 justify-end">
            <button onClick={() => { setDeleteConfirmId(null); setDeleteTyped(""); }} className="px-4 py-2 rounded-lg text-sm border text-gray-600 hover:bg-gray-50">Cancel</button>
            <button onClick={confirmDeleteItem} disabled={deleteTyped.trim().toUpperCase() !== "DELETE"}
              className="px-4 py-2 rounded-lg text-sm bg-red-600 hover:bg-red-700 disabled:bg-red-300 disabled:cursor-not-allowed text-white font-medium">Delete permanently</button>
          </div>
        </div>
      </Modal>

      {/* ── Move Sub-Category Modal ──────────────────────────────────────── */}
      <Modal open={moveSubcatModal} onClose={() => setMoveSubcatModal(false)} title="🔀 Move Sub-Category">
        <div className="space-y-3">
          <p className="text-xs text-gray-500">Move every item from one sub-category to another — useful for merging duplicates or fixing a typo across the whole inventory at once.</p>
          <div>
            <label className="text-xs text-gray-500">From sub-category</label>
            <select value={moveFromSub} onChange={(e) => setMoveFromSub(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              <option value="">Select…</option>
              {allSubOptions.map((s) => <option key={s} value={s}>{s} ({allSubCounts[s]})</option>)}
            </select>
          </div>
          <div>
            <label className="text-xs text-gray-500">To sub-category</label>
            <input value={moveToSub} onChange={(e) => setMoveToSub(e.target.value)} list="ims-inv-move-sub-list"
              placeholder="Pick an existing one or type a new name…" className="mt-1 w-full border rounded-lg px-3 py-2 text-sm" />
            <datalist id="ims-inv-move-sub-list">{allSubOptions.map((s) => <option key={s} value={s} />)}</datalist>
          </div>
          {moveFromSub && moveToSub.trim() && moveFromSub === moveToSub.trim() && (
            <p className="text-xs text-amber-600">From and To are the same — nothing to move.</p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <button onClick={() => setMoveSubcatModal(false)} className="px-3 py-2 rounded-lg text-sm text-gray-600 bg-gray-100">Cancel</button>
            <button onClick={moveSubcatItems} disabled={!moveFromSub || !moveToSub.trim() || moveFromSub === moveToSub.trim()}
              className="px-4 py-2 rounded-lg text-sm text-white bg-indigo-600 font-semibold disabled:opacity-50 disabled:cursor-not-allowed">Move Items</button>
          </div>
        </div>
      </Modal>

      {/* ── Bulk Block Modal ──────────────────────────────────────────── */}
      <Modal open={bulkModal} onClose={() => setBulkModal(false)} title="📋 Bulk Block Items" wide>
        <div className="space-y-4">
          <div><label className="text-xs text-gray-500">Select Function</label>
            <select value={bulkFnId} onChange={(e) => setBulkFnId(e.target.value)} className="mt-1 w-full border rounded-lg px-3 py-2 text-sm">
              <option value="">Select function...</option>
              {functions.map((f) => <option key={f.id} value={f.id}>{f.name} — {f.date}</option>)}
            </select></div>
          {bulkFnId && <>
            <input value={bulkSearch} onChange={(e) => setBulkSearch(e.target.value)} placeholder="🔍 Search items..." className="w-full border rounded-lg px-3 py-2 text-sm" />
            <div className="max-h-72 overflow-y-auto space-y-2 pr-1">
              {bulkFiltered.map((i) => {
                const sel = bulkSel[i.id];
                const avail = i.qty - (i.blocked || 0);
                return (
                  <div key={i.id} className={"border rounded-xl p-3 transition-colors " + (sel ? "border-indigo-300 bg-indigo-50" : "hover:bg-gray-50")}>
                    <div className="flex items-center gap-3">
                      <input type="checkbox" checked={!!sel} onChange={() => toggleBulkItem(i.id)} className="w-4 h-4" />
                      {i.img && <img src={thumbUrl(i.img, 40)} loading="lazy" decoding="async" alt="" className="w-10 h-10 rounded-lg object-cover border" />}
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium text-gray-900 truncate">{i.name}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          <TypeBadge type={i.type} />
                          <span className="text-xs text-gray-500">{i.cat} · {avail} available</span>
                        </div>
                      </div>
                    </div>
                    {sel && (
                      <div className="grid grid-cols-3 gap-2 mt-3 pl-7">
                        <div><label className="text-xs text-gray-500">Qty (max {avail})</label>
                          <input type="number" min="1" max={avail} value={sel.qty}
                            onChange={(e) => updateBulkItem(i.id, "qty", Math.min(parseInt(e.target.value) || 1, avail))}
                            className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm" /></div>
                        <div><label className="text-xs text-gray-500">Department</label>
                          <select value={sel.dept} onChange={(e) => updateBulkItem(i.id, "dept", e.target.value)} className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm">
                            {DEPTS.map((d) => <option key={d}>{d}</option>)}
                          </select></div>
                        <div><label className="text-xs text-gray-500">Remark</label>
                          <input value={sel.remark} onChange={(e) => updateBulkItem(i.id, "remark", e.target.value)} className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm" placeholder="Optional..." /></div>
                      </div>
                    )}
                  </div>
                );
              })}
              {bulkFiltered.length === 0 && <p className="text-sm text-gray-400 text-center py-6">No available items</p>}
            </div>
            <div className="flex items-center justify-between pt-2 border-t">
              <p className="text-sm text-gray-600">{Object.keys(bulkSel).length} items selected</p>
              <button onClick={submitBulk} disabled={!Object.keys(bulkSel).length}
                className="bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-white px-5 py-2 rounded-lg text-sm font-medium">
                🔒 Block All Selected
              </button>
            </div>
          </>}
          {!bulkFnId && <p className="text-sm text-gray-400 italic text-center py-4">Select a function first to see available items</p>}
        </div>
      </Modal>

      {/* ── Excel Import Wizard ───────────────────────────────────────── */}
      <Modal open={importModal} onClose={() => setImportModal(false)} title="📥 Import from Excel" wide>
        {/* Step indicator */}
        <div className="flex items-center gap-2 mb-5">
          {["Upload", "Map Columns", "Review", "Done"].map((s, i) => (
            <React.Fragment key={s}>
              <div className={"flex items-center gap-1.5 text-sm " + (importStep > i + 1 ? "text-green-600" : importStep === i + 1 ? "text-indigo-700 font-semibold" : "text-gray-400")}>
                <span className={"w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold " + (importStep > i + 1 ? "bg-green-100 text-green-700" : importStep === i + 1 ? "bg-indigo-600 text-white" : "bg-gray-100 text-gray-400")}>
                  {importStep > i + 1 ? "✓" : i + 1}
                </span>
                {s}
              </div>
              {i < 3 && <div className="flex-1 h-px bg-gray-200" />}
            </React.Fragment>
          ))}
        </div>

        {/* Step 1: Upload */}
        {importStep === 1 && (
          <div className="space-y-4">
            <div className="border-2 border-dashed border-gray-300 rounded-xl p-8 text-center">
              <p className="text-4xl mb-2">📊</p>
              <p className="text-sm text-gray-600 mb-3">Upload an Excel (.xlsx / .xls) or CSV file</p>
              <label className="cursor-pointer bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm hover:bg-indigo-700">
                Choose File
                <input type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={handleExcelFile} />
              </label>
            </div>
            <p className="text-xs text-gray-400 text-center">Supported columns: Item Name, Category, Type, Quantity, Unit, Location, Box ID, Notes, Price, Cost</p>
          </div>
        )}

        {/* Step 2: Column Map */}
        {importStep === 2 && (
          <div className="space-y-4">
            <p className="text-sm text-gray-600">{importRows.length} rows found. Review and adjust column mappings:</p>
            <div className="grid grid-cols-2 gap-3">
              {[["Item Name", "name"], ["Category", "cat"], ["Inventory Type", "type"], ["Quantity", "qty"], ["Unit", "unit"], ["Location", "loc"], ["Box ID", "boxId"], ["Notes", "notes"], ["Rental Price", "price"], ["Cost Price", "cost"]].map(([label, key]) => {
                const cols = importRows.length ? ["(skip)", ...Object.keys(importRows[0])] : ["(skip)"];
                return (
                  <div key={key}><label className="text-xs text-gray-500">{label}</label>
                    <select value={importMap[key] || "(skip)"} onChange={(e) => setImportMap((m) => ({ ...m, [key]: e.target.value === "(skip)" ? undefined : e.target.value }))}
                      className="mt-1 w-full border rounded-lg px-2 py-1.5 text-sm">
                      {cols.map((c) => <option key={c}>{c}</option>)}
                    </select></div>
                );
              })}
            </div>
            {/* Preview */}
            {importMap.name && (
              <div className="overflow-x-auto">
                <p className="text-xs text-gray-500 mb-1">Preview (first 3 rows):</p>
                <table className="text-xs w-full border rounded-lg overflow-hidden">
                  <thead className="bg-gray-50"><tr>
                    {["Name", "Category", "Type", "Qty", "Unit", "Location"].map((h) => <th key={h} className="px-2 py-1.5 text-left text-gray-500">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {importRows.slice(0, 3).map((row, i) => (
                      <tr key={i} className="border-t">
                        {[importMap.name, importMap.cat, importMap.type, importMap.qty, importMap.unit, importMap.loc].map((col, j) => (
                          <td key={j} className="px-2 py-1.5 text-gray-700">{col ? String(row[col] || "") : "-"}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <div className="flex justify-between pt-2">
              <button onClick={() => setImportStep(1)} className="text-sm border rounded-lg px-4 py-2 text-gray-600">← Back</button>
              <button onClick={() => setImportStep(3)} disabled={!importMap.name} className="bg-indigo-600 disabled:opacity-40 text-white px-4 py-2 rounded-lg text-sm">Next →</button>
            </div>
          </div>
        )}

        {/* Step 3: Review */}
        {importStep === 3 && (
          <div className="space-y-4">
            <div className="flex items-center gap-3 flex-wrap">
              <p className="text-sm text-gray-600">Import mode:</p>
              {[["both", "Update + Add New"], ["update", "Update Existing Only"], ["add", "Add New Only"]].map(([v, l]) => (
                <button key={v} onClick={() => setImportMode(v)}
                  className={"px-3 py-1.5 rounded-lg text-sm border " + (importMode === v ? "border-indigo-500 bg-indigo-50 text-indigo-700 font-medium" : "border-gray-200 text-gray-600")}>
                  {l}
                </button>
              ))}
            </div>
            <div className="max-h-64 overflow-y-auto space-y-1">
              {importRows.map((row, i) => {
                const name = String(row[importMap.name] || "").trim();
                const existing = inventory.find((inv) => inv.name.toLowerCase() === name.toLowerCase());
                const isNew = !existing;
                const qty = parseInt(row[importMap.qty] || 0) || 0;
                return (
                  <label key={i} className="flex items-center gap-3 bg-white border rounded-lg px-3 py-2 cursor-pointer hover:bg-gray-50">
                    <input type="checkbox" checked={!!importChecked[i]} onChange={(e) => setImportChecked((c) => ({ ...c, [i]: e.target.checked }))} />
                    <span className={"text-xs px-2 py-0.5 rounded-full font-medium " + (isNew ? "bg-blue-100 text-blue-700" : "bg-green-100 text-green-700")}>{isNew ? "🆕 New" : "✅ Match"}</span>
                    <span className="text-sm text-gray-800 flex-1">{name || "(no name)"}</span>
                    <span className="text-xs text-gray-500">qty: {qty}</span>
                    {existing && <span className="text-xs text-gray-400">current: {existing.qty}</span>}
                  </label>
                );
              })}
            </div>
            <p className="text-xs text-gray-500">{Object.values(importChecked).filter(Boolean).length} of {importRows.length} rows selected</p>
            <div className="flex justify-between pt-2">
              <button onClick={() => setImportStep(2)} className="text-sm border rounded-lg px-4 py-2 text-gray-600">← Back</button>
              <button onClick={doImport} className="bg-indigo-600 text-white px-4 py-2 rounded-lg text-sm">Import Now →</button>
            </div>
          </div>
        )}

        {/* Step 4: Done */}
        {importStep === 4 && (
          <div className="text-center py-6 space-y-4">
            <p className="text-5xl">✅</p>
            <p className="text-lg font-bold text-gray-900">Import Complete!</p>
            <div className="flex justify-center gap-6">
              {[["🆕 Added", importDone.added, "blue"], ["✅ Updated", importDone.updated, "green"], ["⏭ Skipped", importDone.skipped, "gray"]].map(([l, v, c]) => (
                <div key={l} className="text-center">
                  <p className={`text-3xl font-bold text-${c}-600`}>{v}</p>
                  <p className="text-xs text-gray-500 mt-1">{l}</p>
                </div>
              ))}
            </div>
            <button onClick={() => setImportModal(false)} className="bg-indigo-600 text-white px-6 py-2 rounded-lg text-sm">Done</button>
          </div>
        )}
      </Modal>

      {/* Full-size inventory photo preview — opens above the edit modal */}
      {bigImg && (
        <div onClick={() => setBigImg(null)} className="fixed inset-0 z-[100001] bg-black/85 flex items-center justify-center p-6 cursor-zoom-out">
          <img src={fitUrl(bigImg, 700, 75)} loading="lazy" decoding="async" alt="Inventory photo" className="max-w-[92vw] max-h-[92vh] rounded-xl object-contain shadow-2xl" onClick={(e) => e.stopPropagation()} />
          <button onClick={() => setBigImg(null)} className="absolute top-4 right-5 text-white/90 hover:text-white text-3xl leading-none">×</button>
        </div>
      )}
    </div>
  );
}
