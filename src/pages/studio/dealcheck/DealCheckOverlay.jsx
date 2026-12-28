// ═══════════════════════════════════════════════════════════════
// DEAL CHECK FULL-PAGE OVERLAY — structural shell (Studio slice).
// VERBATIM port of the reference overlay frame, tab nav, shared cost
// rollup, sidebar, bottom strip, and the GYV + Inventory Status tab
// bodies. The 7 large sub-tabs (inventory / truss / florals / manpower /
// production / buying / transport) are placeholders pending later slices.
// ═══════════════════════════════════════════════════════════════
import { Fragment, useState, useEffect, useRef } from "react";
import NumField from "../../../components/ui/NumField.jsx";
import { dealAgencyFeePct } from "../../../lib/studio/agencyFee";
import { floralPlanByFn, buildArtFlowerPlan } from "../../../lib/studio/floralCost";
import { trussPieceLines, fitTrussLinesToBilled } from "../../../lib/studio/trussLines";
import { prefsOf, prefsPatch, setPrefsPatch, clearPrefsPatch, assignCarpets, floorSqftOf, CARPET_PREF_LABELS, CARPET_PREF_MAX } from "../../../lib/studio/carpetPrefs";
import { validDecision } from "../../../lib/ims/carpetPlan";
import { elementChoices, ELEMENT_PREF_LABELS } from "../../../lib/studio/elementPrefs";
import DeptPdfButton from "../../../components/studio/DeptPdfButton.jsx";
import { LayoutButton } from "../../../components/studio/LayoutViewer.jsx";
import { createPortal } from "react-dom";
import DCFloralsTab from "./tabs/DCFloralsTab.jsx";
import DCManpowerTab from "./tabs/DCManpowerTab.jsx";
import DCTrussTab from "./tabs/DCTrussTab.jsx";
// Shared Deal Check surfaces/inks — the same source DCManpowerTab draws from, so the
// two tabs cannot drift the way this file's own `IV` object and Manpower's private
// block already had. NUM is deliberately not imported: this file declares an
// identical one at line 43 and importing it would be a redeclare.
import { CARD_SHADOW, CARD_BG, CARD_BORDER, HAIRLINE, TILE_BG, TILE_BORDER, CHIP_BG, INK, INK_2, INK_3, GOLD, GOLD_SOFT, BAD, BAD_SOFT, GOOD, GOOD_SOFT, DC_CSS, deptAccent } from "../../../lib/studio/dcTokens";
import { thumbUrl } from "../../../lib/studio/thumb";
import { matchFlowerPattern } from "../../../lib/ims/flowerHelpers";
import { DEPTS as OPS_DEPTS, catToDept as sharedCatToDept, poolLabourDept, makeSubcatDept } from "../../../lib/ims/deptClassify";
import ItemHoverThumb from "../../../components/shared/ItemHoverThumb.jsx";
import { WASH_BANDS, GRAIN_URL } from "../../../lib/studio/pageWash";
import { newSplitGroupId, reconcileDealCheckIntoBuild } from "../../../lib/studio/dealCheckSync.js";
import { eventOrderFor, ownEventOrderIds } from "../../../lib/studio/eventOrderFor.js";
import { tripsOf } from "../../../lib/ims/eventTrucks";
import { sentTripsSummary, transportFromPlan } from "../../../lib/ims/sentTrips"; // trips IMS actually sent (= Challan History) - shown beside the Transport estimate // a truck's trips (or its one legacy trip) - for the items IMS added on trucks
import { makeEventPlans } from "../../../lib/ims/eventPlans"; // Tenting's Truss plan (its IMS edits move the list) - for imsListGapsOf
import { imsListGapsOf } from "../../../lib/ims/imsListGap"; // IMS's Inventory blocked list vs the synced income, per department (P&L rental actual)
import { truckExtraRowsOf, truckExtraElements, withTruckExtraZone, truckExtraFnIdx } from "../../../lib/ims/truckExtraBlocks"; // those items as rows: shown on the Inventory tab, costed in the internal cost; and counted in the crew
import { reindexFnIdxPrefixedSet } from "../../../lib/studio/dealCheckReindex.js";
import { isMandiExpense, isConveyanceExpense, isGensetExpense, isCasualLabourExpense, isPurchaseExpense } from "../../../lib/ims/opsExpenses"; // flower-mandi rows from Ambria Ops = the Floral mandi actual (owner 2026-12-18); Conveyance & Cartage = the Transport actual (owner 2026-12-21); Rental Genset = the Power actual (QA 2026-12-21)
import { lateChargesByDept } from "../../../lib/ims/lateChanges"; // the 48 hours before the event: removed, cut or swapped-out items still cost their rental
import { buildDealFabricPlan } from "../../../lib/studio/dealFabricPlan.js";
import { kitClothHomeDept } from "../../../lib/studio/kitFabric.js"; // a kit carrying Fabric Stock cloth files under its main part's department // same fabric-demand aggregation IMS's fabricNeed/fabricGroups read, now shared instead of a second copy
import { artFlowerBuyLinesFromNeed, artFlowerStockIndex } from "../../../lib/ims/artFlowerShortfall.js"; // mapping-flower sibling of fabricBuyLinesFromNeed/fabricStockIndex — buildArtFlowerPlan above is pushed to event_orders.artFlowerPlan for IMS's artFlowerAutoPurchase
import { customMaskingDemandOf } from "../../../lib/ims/customMaskingDemand.js";
import { fabricStockIndex, fabricBuyLinesFromNeed, colourKey as fabricColourKey } from "../../../lib/ims/fabricShortfall"; // the Buying tab's own live "beyond stock" preview - same maths the auto-purchase engine buys against

// ══ THE PAGE'S GROUND ══
// A glob, not an import, for the same reason every other background in this app uses one: if the file
// is not there the glob resolves to {}, DC_BG is null, and the CSS wash below carries the page as it
// did before. An import of a missing asset fails the whole build instead.
// Drop the artwork in as src/assets/ambria-dealcheck-bg.(jpg|png|webp|jpeg) and it takes over on the
// next reload — nothing else has to change.
const DC_BG = Object.values(
  import.meta.glob("../../../assets/ambria-dealcheck-bg.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" })
)[0] || null;
// The zone-row action marks, taken from Build so one action does not have two pictures.
import { IconFactory, IconCart, IconPlatform, IconCheck, IconAlert, IconChevron, IconBox, IconRepeat, IconSparkle, IconGift } from "../../../components/icons.jsx";
import { cardIsFoc, isTrussFoc, isPlatformFoc } from "../../../lib/studio/foc.js";
import { todayStr } from "../../../lib/ims/attendance";

// ═══ SURFACES ═══
// Deal Check sits on a wedding-artwork ground, so a translucent fill reads as a different colour on
// every event type and washes the figures out — the same finding that drove Florals and the Truss
// tab onto opaque cards. Three depths only: white card → grey tile → chip, all opaque hex.
// ── HOVER TO ENLARGE A THUMBNAIL ──
// The same control the Build screen gives every element thumbnail, brought to Deal
// Check: the thumbnails here run 22–54px, which is enough to tell two items apart
// only if you already know what you are looking for.
//
// Two things are load-bearing and easy to get wrong:
//  · The popup is portaled to <body>. Cards lift on :hover via a CSS transform, and
//    a transformed ancestor makes position:fixed resolve against THAT ancestor
//    instead of the viewport — the popup would be placed by coordinates that no
//    longer mean what they measured. Escaping the subtree is the fix.
//  · It flips above the thumbnail when there is no room below, so a card near the
//    bottom of the page does not open a preview off-screen.
// pointerEvents:none so the preview can never sit between the cursor and the thing
// being hovered, which would make it flicker.
function HoverZoom({ src, children }) {
  const [pos, setPos] = useState(null);
  if (!src) return children;
  const POP = 164;
  return (
    <span
      style={{ display: "inline-flex", flexShrink: 0, cursor: "zoom-in" }}
      onMouseEnter={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const openUp = window.innerHeight - r.bottom < POP + 8 && r.top > POP + 8;
        setPos({
          top: openUp ? undefined : r.bottom + 4,
          bottom: openUp ? window.innerHeight - r.top + 4 : undefined,
          left: Math.min(r.left, window.innerWidth - 168),
        });
      }}
      onMouseLeave={() => setPos(null)}
    >
      {children}
      {pos && createPortal(
        <div style={{position:"fixed",top:pos.top,bottom:pos.bottom,left:pos.left,zIndex:10000,width:160,height:160,borderRadius:10,overflow:"hidden",border:"2px solid #FFFFFF",boxShadow:"0 10px 30px rgba(36,30,53,0.34)",pointerEvents:"none",background:"#FFFFFF"}}>
          <img src={src} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}} />
        </div>,
        document.body
      )}
    </span>
  );
}

const IV = {
  card: "#FFFFFF", border: "#E4E6EA", tile: "#F5F6F8", chip: "#EBEDF2",
  shadow: "0 1px 2px rgba(26,26,46,0.06), 0 4px 12px rgba(26,26,46,0.06)",
  // Three ink levels. Everything here had been flattened to one #1A1A2E, so a unit label carried the
  // same weight as the rupee figure beside it. Both greys clear 4.5:1 on white.
  ink: "#1A1A2E", ink2: "#5A6076", ink3: "#7C8296",
  gold: "#8A6A32", green: "#059669", amber: "#B45309", red: "#DC2626",
};
// Money and counts are read down a column and compared, so they need fixed-width digits.
const NUM = { fontVariantNumeric: "tabular-nums" };
import { heavyExtraLabour, eventTimingMultFor, SIT_MULT_DEFAULTS } from "../../../lib/ims/constants";
import PLCostHow from "./PLCostHow";
import FnSectionHead from "./FnSectionHead";
import OpsStatusNote from "./OpsStatusNote";
// Tabs that show one function at a time and so offer "🗂️ All functions" in the sidebar (owner 2026-12-22: "sab tabs mai hona
// chaiye"). Commission, GYV & Buffer, P&L and Inventory Status are deal-wide already.
const ALL_FNS_TABS = ["inventory", "truss", "florals", "manpower", "production", "buying", "transport", "power"]; // P&L cost line "how" panel (owner 2026-12-22)
import { plCostHow, plCostLines } from "../../../lib/studio/plCostHow";
import { buildDeptCrew } from "../../../lib/ims/deptCrew"; // Planning's own crew engine, so Deal Check's crew = Planning's (owner 2026-12-22)
import { deptMpReconciled, itemImsSubcat, lookupBySubcat, itemDimsText, walkKitUnits } from "../../../lib/ims/helpers";
import { rentalSplit, availableAtVenue, isStandingAt, fixedVenueFor, standingReductionBySubcat, fixedVenueDealDiscount, reservedByVenueToday, venueSlackFor, combineAvailability, fixedVenueOverlap, fixedVenueOverlapOnDate } from "../../../lib/ims/fixedVenues";
import { getSharingAwareAvailable, collapsedDealShiftFor, adjacentBlocksArg } from "../../../lib/ims/fixedVenueSharing";
import { itemDaySlot } from "../../../lib/ims/shiftWindows";
import { calcZoneFabric, platformLizaKg, resolveFabricAllocation, fabricAnchorsForRow, anchorsForPalette, anchorsForPaletteByMaterial, resolveTrussConfig, zoneTrussStandingDiscountDetail, trussDiscountedCosts, repeatCatFor, freshFnForManpower , dcFabricMultOf, trussInvForMaterial, platformStandingDiscount, scaleTrussPreview, fabricRentalRate, fabricNewPart, looseFabricQty } from "../../../lib/studio/pricing";
import { resolveBeamSegment, resolvePillarHeight } from "../../../lib/ims/trussEngine";
import { platformAvgRatePerSqft } from "../../../lib/ims/platformEngine";
import { platformRisersOf, riserDemandOfParts, PLATFORM_SUPPORT_NAME, PLATFORM_RISER_SUB, LEGACY_PLATFORM_SUPPORT_SUB } from "../../../lib/ims/platformRisers";
import { carpetPricingFor, CARPET_OFF, carpetTakesStockPick, trussBaseArea } from "../../../lib/studio/taxonomy";
import { structureFloorOfRow, structureFloorItemsOf } from "../../../lib/ims/structureFloor.js";
import { qtyUsedElsewhereInDealCheck } from "../../../lib/studio/dealAvailability";
import { isHiddenSubcat, oosCostPctFor, canFulfillShortfall } from "../../../lib/rateCard";
import { matchKit } from "../../../lib/studio/kitVariants";
import { findCrossFnReuseSource, computeFnInvQty, groupConsecutiveFns } from "../../../lib/studio/crossFnReuse";
import { computePeopleRaw, computePeople, situationalFactorsFor, heavySayaMultFor as sharedHeavySayaMultFor, tentingZoneUsage, fabricBangaliZone } from "../../../lib/studio/manpowerCount";
import { dcRentalCost } from "../../../lib/studio/repeatPricing.js";
import { kitShortfallSplit } from "../../../lib/studio/kitShortfallSplit";
import { kitPartRentalFn } from "../../../lib/studio/kitPartRepeat.js";
import { kitRecipeParts } from "../../../lib/studio/kitRecipeParts";
import { withSetupSlot } from "../../../lib/studio/dihariWindows.js";

// Print's own Deal-Check-side Repeat discount — same 25% as elements (dcRentalCost), truss
// (trussDiscountedCosts) and the client's own guest-facing print discount (GUEST_STRUCT_DISCOUNT_PCT,
// StudioApp.jsx). Local to this file, same convention as those: each pricing surface keeps its own
// constant rather than importing one shared value.
const PRINT_REPEAT_DISCOUNT_PCT = 25;

// Commission override box (one per venue, Commission tab below) — its OWN local draft state, not
// a slice of DealCheckOverlay's. That component recomputes dcCostRollup (florals, manpower
// schedules, department splits — genuinely heavy) fresh on every render, so a draft keyed into
// its state re-ran all of that on every keystroke, which is what read as the field "glitching"
// while typing. Isolating the draft here means a keystroke only re-renders this one input; the
// parent only re-renders (and only then recomputes the rollup) once, on blur/Enter commit.
function CommissionOverrideInput({ defaultAmt, overrideVal, border, onCommit }) {
  const [draft, setDraft] = useState(overrideVal != null ? String(overrideVal) : "");
  // Follow an external change (switching venues shows the same input slot with different props,
  // or another tab/device committed a new override) — but never while this box has an in-progress
  // edit of its own, or a value arriving mid-type would stomp on what's being typed.
  const editingRef = useRef(false);
  useEffect(() => {
    if (!editingRef.current) setDraft(overrideVal != null ? String(overrideVal) : "");
  }, [overrideVal]);
  const commit = () => {
    editingRef.current = false;
    const raw = draft.trim();
    if (raw === "") { onCommit(null); return; }
    const n = Number(raw);
    onCommit(isFinite(n) ? n : null);
  };
  return (
    <input
      type="number"
      value={draft}
      placeholder={String(Math.round(defaultAmt))}
      onFocus={() => { editingRef.current = true; }}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && e.target.blur()}
      style={{ width: 110, padding: "5px 8px", borderRadius: 6, border: `1px solid ${border}`, fontSize: 13, textAlign: "right", fontVariantNumeric: "tabular-nums" }}
    />
  );
}

// Shown over the main column until prices have settled (dcPriceSettled) — the same shape as what loads
// (zone cards with item cards; the sidebar keeps its real names and skeletons only its figures), so the page
// fills in rather than jumping. Shimmer comes from .dc-sk in the overlay's own stylesheet.
function DealCheckSkeleton() {
  const bar = (w, h = 10, extra) => <span className="dc-sk" style={{ display: "block", width: w, height: h, borderRadius: 6, ...extra }} />;
  const card = { background: "rgba(255,255,255,0.85)", border: "1px solid rgba(26,26,46,0.08)", borderRadius: 14 };
  return (
    <div role="status" aria-label="Loading prices" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 220, zIndex: 20, display: "flex", background: "#FAF9F6" }}>
      <div style={{ flex: 1, minWidth: 0, padding: "22px 22px", display: "flex", flexDirection: "column", gap: 14, overflow: "hidden" }}>
        {bar(220, 9)}
        {[3, 2].map((n, z) => (
          <div key={z} style={{ ...card, padding: 16, display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {bar(22, 22, { borderRadius: 6 })}{bar(46, 34, { borderRadius: 6 })}{bar(110, 16)}{bar(90, 22, { borderRadius: 999 })}
            </div>
            {bar("100%", 64, { borderRadius: 12 })}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill,minmax(260px,1fr))", gap: 12 }}>
              {Array.from({ length: n }, (_, i) => (
                <div key={i} style={{ ...card, borderRadius: 12, padding: 13, display: "flex", gap: 12 }}>
                  {bar(54, 54, { borderRadius: 8, flexShrink: 0 })}
                  <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 8 }}>{bar("70%", 12)}{bar("50%", 10)}{bar(26, 20, { borderRadius: 6 })}</div>
                  {bar(64, 16, { flexShrink: 0 })}
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function DealCheckOverlay({ ctx }) {
  // ── THE APP'S NAVBAR STAYS ON SCREEN ──
  // This overlay was inset:0 at z-index 9000, so it covered the header — and with it the step nav, the
  // Studio/IMS switcher and the way out of the deal. Deal Check is a STEP of the Summary, not a
  // separate application, and the reference has the bar sitting above it.
  // Measured rather than assumed, and observed with a ResizeObserver, because the header's height is
  // not a constant: it wraps to a second row on a narrow window and grows again when the function row
  // appears. A hardcoded offset is right until the bar changes shape and then leaves a gap or hides
  // a row. Same approach Browse and Build already use for the same measurement.
  const [navH, setNavH] = useState(0);
  useEffect(() => {
    const el = document.querySelector(".sa-header");
    if (!el) return undefined;
    const read = () => setNavH(el.getBoundingClientRect().height || 0);
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const [dcDept, setDcDept] = useState("Furniture"); // active Department-Income sub-tab
  // Salesperson-facing "what is each department earning off this deal" modal — opened from a
  // button near the FUNCTIONS sidebar, so it's reachable from whichever tab is open rather than
  // requiring a trip to the (removed-from-the-strip) Dept Income tab. Owner ask: a salesperson
  // negotiating with a department head over a discount needs to see that department's OWN share
  // of the deal, not the whole project total, to know what room that head actually has to give.
  const [dcDeptModalOpen, setDcDeptModalOpen] = useState(false);
  const deptSyncRef = useRef(""); // dedupe auto-push of the dept snapshot to IMS
  const deptSyncTimerRef = useRef(null); // the one pending auto-push: a newer snapshot replaces it, so only the last fires
  const [dcKitAddSearch, setDcKitAddSearch] = useState({}); // per-kit-card "add component" search text, keyed by editKey
  const [dcPrintForm, setDcPrintForm] = useState({ zoneKey: "", material: "", areaW: "", areaD: "", qty: 1 }); // Buying tab's own "+ Add print" row
  const {
    // chrome / theme
    border, textS, textP, accent, fmt,
    // fixed-venue cross-venue slack (venueSlackFor) needs this to resolve a block's eventId → venue
    eventOrders,
    // client + auth
    clientLedger, activeClientId, activeClient, clientName, clientDate, authUser, eventGrandTotal, eventGrandTotalBilled,
    lastFnRemoval,
    // deal check state
    dcActiveTab, setDcActiveTab, dcGenerating, dcGenStatus,
    dcCards, dcInventoryCache, dcCarpetPick, setDcCarpetPick, dcCarpetSplit, setDcCarpetSplit,
    dcKitEdits, setDcKitEdits, dcManualItems, setDcManualItems, dcManualSearch, setDcManualSearch,
    dcCollapsedZones, setDcCollapsedZones, setDcBrowseAllOpen, dcBrowseAllOpen, setDcCustomModal,
    dcCustomItems, setDcCustomItems, elSelectedPhoto, dcDedupOverrides, setDcDedupOverrides,
    dcArtFlowerAlloc,
    // photoKnowledge / saveKnowledgeEntry / dcKnowledgeKey were destructured here for the
    // "Set as correct match for this photo" control. That control is gone, and nothing else in
    // this file read them — re-add all three if the teach action comes back.
    dcDesiredMargin, setDcDesiredMargin, closeDealCheck, dcHeadless, finishDcHeadless,
    dcSaveBaselineRef, dcConflictWarnedAtRef, flushDcAutosaveRef, dcStateReadyForClientRef,
    dcZoneState, dcMpOverrides, dcMpWinCount, dcMpIncludeMinusOne, dcMpIncludeDismantle,
    setDcResolved, setDcCards, setDcZoneState, setDcPhotoOverrides, setDcSkipped, setDcProductionAccepted,
    dealCheckData, imsPaletteCatalogue, imsPrintMaterials, imsCarpetMaterials, fabricOverflow,
    // build / fn state
    activeFnIdx: activeFnIdxCommitted, fnPending, switchActiveFn, dcShowAllFns, setDcShowAllFns, dcCollapsedFnBlocks, setDcCollapsedFnBlocks,
    // Deal-Check-into-Build sync (ongoing deals only — see the effect below and dealCheckSync.js)
    zoneElements, setZoneElements, fnBuilds, setFnBuilds, isFnSwitching,
    // Genset counts — the SAME per-function override Build's own Transport section reads
    // (customGensets/genset62; null = follow the venue's default). Editing them here writes
    // straight into that one field rather than a separate Deal-Check-only copy, so Build and
    // Deal Check can never disagree about how many gensets a function is actually carrying.
    customGensets, setCustomGensets, genset62, setGenset62,
    // zoneConfig — prints (Buying tab's "add a print job") live on zoneConfig[zoneKey].prints,
    // the exact same field Build's own Print tile writes.
    zoneConfig, setZoneConfig,
    // pricing helpers
    collectAllFunctionData, calcFnFloralSourcingCost, calcFnFloralDetail, calcFunctionBreakdown, calcFunctionCost, dateCategoryMultiplierFor,
    // Shared availability picker — the same one Build's IconBox control opens.
    openAvailModal,
    calcZoneTrussPreview, calcZoneFabricCost, calcZoneCarpet, buildPlatformPlan, imsField,
    libItems, rcItems, rcSubcatFactors, normalizePaintAllocation, paintFor, ensureLibItemsByUrl,
    // deal check inventory-tab module helpers
    isZoneDirty, parseCardKey,
    // Settings → Zones' own drag-ordered priority (Object.keys(zoneMeta), same list Build sorts by)
    zoneKeys, zoneLabelsD,
    // misc
    showMsg, askConfirm, saveClientLedger, manpowerPlanForBooking, persistDeptSnapshot, dcEoActuals, refreshDcEoActuals, dcOpsExpenses, dcOpsStatus, refreshDcOpsExpenses, dcActualsKey, amendRequests,
    // Pre-Sold/pre-reserve hard gate (StudioApp.jsx) — same scan markSold/applyBookedChanges run,
    // reused here so the explicit "📤 push to IMS" button can't push a department breakdown for a
    // build that's actually out of stock either (defense in depth; see syncToOps below).
    scanOutOfStockElements, setOosGateModal, setOosGateReason, oosGatePushAnywayRef,
  } = ctx;
  // What Deal Check shows AND pushes to IMS Planning (mandi list, artificial-item plan, Dept florals) is fully artificial -
  // calcFnFloralSourcingCost here is StudioApp's plain one (owner call 2026-12-12: only Build bills the short part real).
  const fnFloralForIms = calcFnFloralSourcingCost;

  // Effective per-unit rental for a card's item — the ONE answer to "what does this cost", used by
  // every rental path below so they cannot disagree.
  //
  // A kit is always priced LIVE: kit base + Σ(component rentals), taking the edited components when
  // the salesperson has customised them and the master list otherwise. It used to fall back to the
  // item's stored `price` whenever the kit was untouched, on the assumption that price already
  // equalled base + parts. IMS does set it that way on save, but nothing rewrites it when a
  // component's rental later changes — 31 of 74 kits had drifted, by up to ₹700 a unit in both
  // directions. Recomputing means changing a component's rental in IMS re-prices every kit at once.
  // ── WHICH FUNCTION THIS OVERLAY IS SHOWING ── (BUG-11)
  // Clicking a function card in the sidebar did nothing on a multi-function deal. switchActiveFn
  // fires correctly, but it commits setActiveFnIdx inside a useTransition — a low-priority,
  // interruptible update. Build's pill nav has always read `fnPending ?? activeFnIdx` so the pill
  // lights up on the click itself; this overlay was never handed `fnPending`, so its sidebar
  // highlight AND its panels hung entirely on the deferred value landing. Deal Check is ~2,900
  // lines that recompute full cost rollups every render, and the 1.5s debounced plus 15s periodic
  // autosaves keep interrupting while it is open — so the transition can be restarted repeatedly
  // and the commit the overlay was waiting on may never arrive.
  //
  // Reading the pending index is SAFE for the data too, not just the highlight, because of how
  // collectAllFunctionData resolves a function: `idx === activeFnIdx` takes the LIVE build state,
  // anything else takes `fnBuilds[idx]`. Mid-switch the committed index is still the old function,
  // so the clicked one is served from fnBuilds — which already holds its build, because it was the
  // non-active function a moment ago. The figures therefore do not change when the transition
  // finally lands: restoreBuildState restores that same snapshot.
  //
  // Shadowing the name rather than patching each read: there are seven, all display/selection, and
  // one missed would leave the sidebar and the panel disagreeing about which function is open.
  const activeFnIdx = fnPending ?? activeFnIdxCommitted;

  // ── CARPET SHORT ── (same rule as Build's Platform card)
  // A function's carpeted floors in page order (dragged zone order first, then the admin order;
  // inside a zone floor 1, then its extra platforms). Each picked carpet's free sqft (cpInvFree,
  // recorded when it was picked) is handed out in that order; what a floor can't get is short.
  // Returns { [zoneKey]: shortSqft } for the zone's floors added together.
  const carpetShortByZone = (fn) => {
    const zc = fn?.zoneConfig || {}, en = fn?.enabledEls || {};
    const all = [...(zoneKeys || []), ...((fn?.customZones || []).map(c => c.id))];
    const rank = {}; all.forEach((k, i) => { rank[k] = i; });
    const zo = Array.isArray(fn?.zoneOrder) ? fn.zoneOrder : [];
    zo.forEach((k, i) => { rank[k] = i - zo.length; });
    const keys = Object.keys(zc).filter(k => en[k] && zc[k]).sort((a, b) => (rank[a] ?? 1e6) - (rank[b] ?? 1e6));
    // Each floor takes its best carpet preference that still has room; short only when none of its three does
    // (lib/studio/carpetPrefs — the same rule Build uses).
    const floors = [];
    keys.forEach(k => {
      const z = zc[k];
      [z, ...(z.extraPlatformRows || [])].forEach((r, ri) => {
        if (!r || r.cpT === CARPET_OFF) return;
        const f = r.floorDims || {};
        floors.push({ key: `${k}|${ri}`, zone: k, area: floorSqftOf(r), prefs: prefsOf(r) });
      });
    });
    const { short } = assignCarpets(floors);
    const out = {};
    floors.forEach(f => { if (short[f.key] > 0) out[f.zone] = (out[f.zone] || 0) + short[f.key]; });
    return out;
  };
  const effKitRental = (item, fnIdx, cardKey) => {
    if (!item || !Array.isArray(item.subItems) || !item.subItems.length) return imsField.rentalCost(item);
    const edited = dcKitEdits?.[fnIdx]?.[cardKey];
    const parts = Array.isArray(edited) ? edited : item.subItems;
    return (Number(item.kitBase) || 0) + parts.reduce((s, cp) => {
      const ci = dcInventoryCache.find(x => x.id === (cp.itemId ?? cp.id));
      if (!ci) return s;
      // An explicit 0 means the component was removed; a missing qty on a master row means one.
      const q = cp.qty == null ? 1 : (Number(cp.qty) || 0);
      // A component that is ITSELF a kit (kit-inside-a-kit) recurses through this same function —
      // its own kitBase + its own components — instead of a flat imsField.rentalCost lookup, which
      // used to silently ignore everything a nested kit is actually built from and price it as one
      // bare rental line. No cardKey to look up a Deal-Check-specific per-instance override at this
      // nested level (dcKitEdits only tracks the outer card's own edits), so a nested kit always
      // prices off its own live default recipe here — same limitation StudioApp.jsx's own
      // priceForInvItem has for a component with no subOverrides of its own.
      const ciRental = (Array.isArray(ci.subItems) && ci.subItems.length) ? effKitRental(ci, fnIdx, null) : imsField.rentalCost(ci);
      return s + ciRental * q;
    }, 0);
  };

  // Repeat-billed rental for ONE line — the single formula every rental display below uses, so
  // they can't drift the way three separate copies of a flat "Repeat = subcat %, applied to the
  // whole qty" formula used to (bottom-bar rollup, sidebar per-fn chip, Inventory tab zone pill).
  //
  // rentalSplit (lib/ims/fixedVenues.js) was built to do exactly this — net an item's REAL
  // standing qty at THIS specific venue, at that item's own IMS-configured discount (edited in
  // IMS → Admin → Fixed Venues) — but had zero callers anywhere in the app until now; the old
  // formula ignored which venue, which item, and how many units were actually standing, applying
  // one global sub-category % to every unit of a Repeat zone regardless.
  //
  // Standing qty here at this venue for this item → those units at its own discount (or the
  // sub-category default, if the item has no override — same fallback the IMS screen itself now
  // shows), anything beyond that qty at full rate. If the item isn't registered standing at this
  // venue at all — including a Repeat zone at a venue that isn't a configured Fixed Venue —
  // Repeat still applies (a reused setup can happen anywhere), just without a venue-specific cap:
  // the whole line at the sub-category default, same as before Fixed Venues data was read here.
  // fnDate (optional) — folds in dateCategoryMultiplierFor (StudioApp.jsx), the SAME King's/
  // Perfect/Filler market-pricing multiplier the guest build always applies to element rental
  // (getElPrice/getElPriceForFn), which Deal Check never read at all: "Base price × multiplier =
  // effective rental price charged to client" is a real fact about what will actually be billed,
  // not a discount Ambria eats, so Deal Check's own margin figures were wrong by exactly this
  // amount on any date marked King's/Perfect/Filler. Applied to baseRental BEFORE the existing
  // Fixed-Venue/Repeat discount math below, which is untouched — this only changes the starting
  // rate that math runs on, never its own logic. Omitting fnDate multiplies by 1 (no behavior
  // change), so every call site not yet passing a date is still exactly as before.
  // crossFnReuseQty (optional, default 0): units of THIS same item (by invId) already used in the
  // immediately-preceding function of this same deal, same venue, within 24h
  // (findCrossFnReuseSource/computeFnInvQty, lib/studio/crossFnReuse.js — the SAME definition
  // Build's own guest-facing cross-function discount and Ambria's internal-cost truck/truss
  // carryover already share). Physically, these units are already trucked in and set up — the same
  // fact a Fixed-Venue standing item represents, just sourced from a sibling function instead of
  // the venue's permanent registry — so they're discounted the same way: at the sub-category's own
  // Repeat %, since there's no venue-specific registered rate for "reused from yesterday" the way
  // Fixed-Venue standing has its own. Only ever eats into freshUnits (whatever the Fixed-Venue
  // standing split above didn't already claim), so the same physical unit is never discounted twice.
  const repeatAdjustedRental = (isRepeatZone, venueName, item, qty, baseRentalIn, fnDate, crossFnReuseQty = 0) => {
    const dateMult = fnDate ? dateCategoryMultiplierFor(fnDate) : 1;
    // The arithmetic is dcRentalCost (lib/studio/repeatPricing.js, tested): a date below ×1 (Filler,
    // last-minute) is itself a discount, so it competes with a unit's Fixed-Venue / reuse discount instead
    // of stacking, and an item with IMS "No repeat discount" ON is billed at its full (date-adjusted) rate.
    if (!item) return dcRentalCost({ qty, baseRentalIn, dateMult, hasItem: false });
    // fixedVenueSubcatDiscount rides along here too — standingDiscountPct falls back to it when
    // a standing item has no per-item override of its own, so that fallback needs it on the
    // same object rentalSplit passes through, not just the two keys fixedVenueFor itself reads.
    const fvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {}, fixedVenueSubcatDiscount: dealCheckData?.fixedVenueSubcatDiscount || {} };
    // A Fixed-Venue standing item is discounted UNCONDITIONALLY — it's physically standing at this
    // venue whether or not the salesperson happened to flag this zone "Repeat". Gating it behind
    // isRepeatZone used to mean the exact same standing bench billed full rate in a zone nobody
    // marked Repeat, and only got its real discount if they also (redundantly) flagged Repeat.
    const { discUnits, fullStandingUnits, freshUnits, discountPct } = rentalSplit(fvCfg, venueName, item.id, qty, dcInventoryCache);
    const key = String(imsField.subcategory(item) || "").toLowerCase().trim();
    const sc = key ? Number((dealCheckData?.fixedVenueSubcatDiscount || {})[key]) : NaN;
    const subcatPct = Number.isFinite(sc) && sc > 0 ? sc : 0;
    // Not a specifically-registered standing item, so there's nothing "always there" about it — the
    // sub-category-level Repeat discount only makes sense when THIS event's own setup is being
    // reused across days, which is exactly what isRepeatZone means (dcRentalCost keeps it gated on it).
    return dcRentalCost({ qty, baseRentalIn, dateMult, noDiscount: item.noRepeatDiscount === true, isRepeatZone, standingUnits: discUnits, fullStandingUnits, freshUnits, discountPct, subcatPct, crossFnReuseQty });
  };

  // A kit card whose parts were set ♻ Repeat / ✨ Fresh one by one in Build (el.kitPartRepeat, owner ask 2026-12-18): the card's
  // own Build element (only while it is still this kit) and the rental function kitShortfallSplit takes, splitting the kit's line
  // so a flipped part is costed by its own setting - the same split Build bills the guest by (kitPartRepeatSplit).
  const cardKitEl = (fnObj, ck, kitItem) => {
    const parsed = parseCardKey(ck);
    const zk = parsed?.zoneKey || String(ck || "").split("::")[1];
    const el = zk && parsed?.idx != null ? fnObj?.zoneElements?.[zk]?.[parsed.idx] : null;
    return el && kitItem && el.invId === kitItem.id ? el : null;
  };
  const kitCardRentalFn = (rep, venue, fnDate, fnIdx, ck, kitItem, fnObj) => kitPartRentalFn({
    kitItem, parts: dcKitEdits?.[fnIdx]?.[ck], el: cardKitEl(fnObj, ck, kitItem), kitRepeat: rep, inventory: dcInventoryCache,
    rental: (r, it, q, br, cf) => repeatAdjustedRental(r, venue, it, q, br, fnDate, cf),
    partRate: (ci) => ((Array.isArray(ci.subItems) && ci.subItems.length) ? effKitRental(ci, fnIdx, null) : imsField.rentalCost(ci)),
  });

  // One function's print jobs (Flex/Vinyl/Sunboard etc., zoneConfig[zk].prints) priced out — the
  // exact same read Build's own zone-header Print tile total uses. Shared by the Buying tab's own
  // list AND the tab-strip's per-tab cost, so the two can't show two different numbers for the
  // same thing. `pi` (the print's own index within its zone's array) is what a later remove keys
  // off — same as Build's own removePrint — not the synthetic `id` this list assigns for React keys.
  const printJobsForFn = (fnData) => {
    if (!fnData) return [];
    const zc = fnData.zoneConfig || {};
    const en = fnData.enabledEls || {};
    const printMats = imsPrintMaterials || [];
    // Print's own Deal-Check-side Repeat discount (owner correction, 2026-11-13): this had NO
    // discount logic at all before — a repeated print job always billed Ambria's own cost view at
    // full rate, unlike elements (repeatAdjustedRental/dcRentalCost) and truss (trussDiscountedCosts),
    // which already discount this same cost-basis number when their zone is Repeat. Same 25% as
    // everywhere else, same gating (the zone's own Print chip, or a Fixed Venue unconditionally).
    const fvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
    const fvHere = !!fixedVenueFor(fvCfg, fnData.fnVenue || "");
    const jobs = [];
    Object.keys(zc).forEach(zk => {
      if (!en[zk] || !zc[zk]) return;
      const printRepeat = fvHere || repeatCatFor(zc[zk], "print");
      (zc[zk].prints || []).forEach((p, pi) => {
        const m = printMats.find(x => x.id === p.material);
        const area = (Number(p.areaW) || 0) * (Number(p.areaD) || 0);
        const qty = Math.max(1, Math.round(Number(p.qty) || 1));
        const rate = m?.ratePerSqft || 0;
        const fullUnitCost = area * rate;
        if (fullUnitCost * qty <= 0) return;
        const unitCost = printRepeat ? Math.round(fullUnitCost * (1 - PRINT_REPEAT_DISCOUNT_PCT / 100)) : fullUnitCost;
        jobs.push({ id: `print:${zk}:${pi}`, zoneKey: zk, pi, matName: m?.name || "Print material", size: `${p.areaW || 0}×${p.areaD || 0}ft`, qty, unitCost, total: unitCost * qty });
      });
    });
    return jobs;
  };

  // Writes a new print job straight into zoneConfig[zoneKey].prints — the SAME field Build's own
  // Print tile writes (StudioBuild.jsx) — so a print added here shows up there identically, no
  // separate Deal-Check-only copy to drift out of sync. Mirrors the active-vs-not duality the
  // Deal-Check→Build sync effect and the Power tab's genset steppers already use: live state when
  // this is the function currently open in Build, that function's fnBuilds snapshot otherwise.
  const addPrintToZone = (fi, zoneKey, entry) => {
    if (fi === activeFnIdxCommitted) {
      setZoneConfig(p => ({ ...p, [zoneKey]: { ...(p[zoneKey] || {}), prints: [...((p[zoneKey] || {}).prints || []), entry] } }));
    } else {
      setFnBuilds(prev => {
        const fb = prev[fi] || {};
        const zc = fb.zoneConfig || {};
        const zEntry = zc[zoneKey] || {};
        return { ...prev, [fi]: { ...fb, zoneConfig: { ...zc, [zoneKey]: { ...zEntry, prints: [...(zEntry.prints || []), entry] } } } };
      });
    }
  };
  // Removes one print job by its index within that zone's prints array — same key Build's own
  // removePrint filters on, not the synthetic id printJobsForFn assigns for React's sake.
  const removePrintFromZone = (fi, zoneKey, pi) => {
    if (fi === activeFnIdxCommitted) {
      setZoneConfig(p => ({ ...p, [zoneKey]: { ...(p[zoneKey] || {}), prints: (p[zoneKey]?.prints || []).filter((_, i) => i !== pi) } }));
    } else {
      setFnBuilds(prev => {
        const fb = prev[fi] || {};
        const zc = fb.zoneConfig || {};
        const zEntry = zc[zoneKey] || {};
        return { ...prev, [fi]: { ...fb, zoneConfig: { ...zc, [zoneKey]: { ...zEntry, prints: (zEntry.prints || []).filter((_, i) => i !== pi) } } } };
      });
    }
  };

  // Live soft-blocking: how much of an inventory item is left for THIS deal, netting out both
  // other events' commitments (getStudioAvailable, per fnDate) and whatever sibling
  // functions/zones/cards of this same deal have already used (qtyUsedElsewhereInDealCheck).
  // exclude = { fnIdx, zoneKey? } for whole-zone exclusion, or { fnIdx, cardKey } / { fnIdx, manualId }
  // to exclude just one row. Returns null when nothing else in the deal touches this item (no badge).
  const dcRemainingForItem = (imsId, fnIdx, exclude, fnDate) => {
    const it = (dcInventoryCache || []).find(i => i.id === imsId);
    if (!it || !collectAllFunctionData) return null;
    const fns = collectAllFunctionData();
    const targetDate = fnDate || fns[fnIdx]?.fnDate || clientDate;
    const usedElsewhere = qtyUsedElsewhereInDealCheck(imsId, fns, dcCards, dcManualItems, dcKitEdits, dcInventoryCache, { fnIdx, ...exclude }, targetDate);
    if (usedElsewhere <= 0) return null;
    // Net this SAME deal's own already-recorded reservation out first — see getSharingAwareAvailable's
    // own excludeEventIds param (replaces netOwnReservedBlocksLive here).
    const cliForAvail = clientLedger.find(c => c.id === activeClientId);
    const eoForAvail = eventOrderFor(eventOrders, activeClientId, cliForAvail?.name);
    const blocksDetail = (dealCheckData?.blocksDetailByDate || {})[targetDate] || {};
    // getSharingAwareAvailable (not getStudioAvailable) — Fixed Venue day/night sharing (owner ask,
    // 2026-11-15, src/lib/ims/fixedVenueSharing.js), same as dcAvailable below (regression review,
    // 2026-11-15, round 2, finding H1). Credit-eligibility decided once per deal per date via
    // collapsedDealShiftFor, not per function (round 3 regression review, 2026-11-15, finding H2).
    const fvCfgHere = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
    const _dealShift = collapsedDealShiftFor(fns, targetDate);
    const otherEventsAvail = getSharingAwareAvailable(it, blocksDetail, eventOrders, fvCfgHere, targetDate, _dealShift.venueName, _dealShift.shift, [eoForAvail?.id, ...ownEventOrderIds(eventOrders, activeClientId, cliForAvail?.name)], adjacentBlocksArg((d) => (dealCheckData?.blocksDetailByDate || {})[d], targetDate, itemDaySlot(fns, targetDate, imsId, fnIdx)));
    return Math.max(0, otherEventsAvail - usedElsewhere);
  };

  // Pull the latest dept-head actuals (IMS) whenever Deal Check opens for this client.
  // The overlay is position:fixed over the whole viewport and scrolls its own body, but the Build
  // page underneath was never frozen — so the browser kept showing ITS scrollbar too, and you got
  // two side by side, the outer one dragging content you cannot even see. Freeze the page while the
  // overlay is mounted and restore exactly what was there before (not a hardcoded "visible", which
  // would clobber any lock another overlay had set).
  useEffect(() => {
    if (dcHeadless) return; // the unseen run (Summary's Apply) must not freeze the page it runs under
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  // again when the deal's event order or its Ops contracts change, not only the client: opened before the orders had loaded, the
  // one fetch found no order and Pradeep's P&L showed no actuals at all (QA RC-307 - StudioApp's dcActualsKey)
  useEffect(() => { refreshDcEoActuals && refreshDcEoActuals(); refreshDcOpsExpenses && refreshDcOpsExpenses(); }, [activeClientId, dcActualsKey]);

  // Truss/masking calcs across every function look up a zone's selected photo by URL to read its
  // drapeDensity tag (libItems.find(l => l.url === photoUrl), in DCTrussTab and the rollup below).
  // `libItems` is a lazy cache now — prefetch every function's selected-photo URLs once per client
  // so those lookups aren't silently missing a photo that just hasn't been touched this session.
  useEffect(() => {
    if (!ensureLibItemsByUrl || !collectAllFunctionData) return;
    const fns = collectAllFunctionData();
    const urls = [...new Set(fns.flatMap(f => Object.values(f.elSelectedPhoto || {}))
      .map(p => (typeof p === "string" ? p : p?.src)).filter(Boolean))];
    if (urls.length) ensureLibItemsByUrl(urls);
  }, [activeClientId, collectAllFunctionData, ensureLibItemsByUrl]);

  // ═══ Sync Deal Check's own edits into Build — ONGOING deals only ═══
  // While a deal is still being planned, Deal Check and Build are meant to describe the same
  // build — swap an item, edit a kit's components, add a manual item, or split a card's qty
  // across two, and Build should show it too. Once a deal is booked/sold, Build freezes as "what
  // was sold to the guest" — reconcileSoldInventoryBlocks (StudioApp.jsx) owns everything that
  // happens to a booked deal's inventory from here on, so this effect must never touch anything
  // once isSold. See dealCheckSync.js for the actual reconciliation logic; this effect only
  // decides WHETHER to run it and WHERE the result lands (the live, active function's zoneElements
  // vs. a non-active function's snapshot in fnBuilds — the same duality collectAllFunctionData
  // already resolves, mirrored here via the same activeFnIdx/fnPending signals).
  const isSoldForSync = activeClient?.status === "booked";
  // "fnIdx::cardKey" of every kit whose parts were edited by hand in the kit editor below this session (lib/studio/dealCheckSync.js)
  const kitHandEditsRef = useRef(new Set());
  // Local to this component, so removeFunction (StudioEventInfo.jsx) can't reach it directly to
  // reindex it the way it does every other piece of Deal Check's own per-function state (see
  // reindexDealCheckStateForRemoval's own comment, StudioApp.jsx) — watches lastFnRemoval instead,
  // a fresh {idx} object StudioApp sets every time a function is removed, regardless of whether
  // Deal Check happens to be open. Worst case if this were left unfixed: a kit's "don't let IMS's
  // own definition changes overwrite my hand swap" flag drifts onto the wrong function after a
  // removal — cosmetic/low-risk (never cross-function decor corruption), but fixed anyway.
  useEffect(() => {
    if (!lastFnRemoval) return;
    kitHandEditsRef.current = reindexFnIdxPrefixedSet(kitHandEditsRef.current, lastFnRemoval.idx);
  }, [lastFnRemoval]);
  useEffect(() => {
    if (isSoldForSync) return;
    if (isFnSwitching) return;
    if (!activeClientId) return;
    const fnIdx = activeFnIdx; // Deal Check's own resolved index (fnPending ?? activeFnIdxCommitted)
    // The LIVE zoneElements state actually reflects activeFnIdxCommitted (StudioApp's own,
    // real active function) regardless of fnPending — fnPending is only Deal Check's own faster
    // sidebar highlight while a switch is still in flight. So fnIdx matches the live state only
    // when there's no such mismatch, i.e. when it equals activeFnIdxCommitted.
    const isActiveFn = fnIdx === activeFnIdxCommitted;
    const currentZE = isActiveFn ? zoneElements : (fnBuilds[fnIdx]?.zoneElements || {});
    // See dcStateReadyForClientRef's own comment (StudioApp.jsx) — this effect can (and does) fire
    // before openDealCheck has reset-or-restored dcManualItems for activeClientId, so the destructive
    // stale-manual-item prune must stay off until the ref confirms it's actually caught up.
    const manualItemsReady = dcStateReadyForClientRef?.current === activeClientId;
    const handEdited = new Set([...kitHandEditsRef.current].filter(s => s.startsWith(`${fnIdx}::`)).map(s => s.slice(String(fnIdx).length + 2)));
    const next = reconcileDealCheckIntoBuild(currentZE, dcCards[fnIdx], dcKitEdits[fnIdx], dcManualItems.filter(m => m.fnIdx === fnIdx), dcInventoryCache, parseCardKey, manualItemsReady, handEdited);
    if (next === currentZE) return;
    if (isActiveFn) setZoneElements(next);
    else setFnBuilds(prev => ({ ...prev, [fnIdx]: { ...(prev[fnIdx] || {}), zoneElements: next } }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dcCards, dcKitEdits, dcManualItems, isSoldForSync, isFnSwitching, activeFnIdx, activeFnIdxCommitted, activeClientId]);

  // ── NO PRICES UNTIL THEY HAVE SETTLED ── (same rule as Browse's saved-session card)
  // pricingReady only says the rate tables are in; stock availability, inventory and the other
  // functions' builds keep landing after it and each one moves the figures — so the sidebar read one
  // total and then another a second later. The body stays covered until pricing is ready, no function
  // switch / generate is in flight, AND the rollup's figures (dcPriceSigRef, written during render
  // below) have not moved for 1.5s. "Ready" also waits for this open's IMS fetch (openDealCheck
  // clears dealCheckData and refetches it on every open) and the auto-fill generate that follows it —
  // without those the figures sat still on the PREVIOUS data for 1.5s mid-fetch, the skeleton lifted,
  // and then every price jumped. It loads ONCE per open: the rollup already prices every function in
  // one pass, so after settling nothing re-covers it — not a qty edit, a function switch or a tab.
  const dcPriceSigRef = useRef(null);
  const dcSettleRef = useRef({ sig: undefined, timer: null });
  const [dcSettledFor, setDcSettledFor] = useState(null);
  const dcPriceSettled = dcSettledFor === activeClientId;
  useEffect(() => {
    if (dcPriceSettled) return;
    const s = dcSettleRef.current;
    const ready = ctx.pricingReady && dealCheckData && !ctx.dealCheckLoading && !isFnSwitching && !dcGenerating;
    const sig = ready ? dcPriceSigRef.current : null;
    if (sig === s.sig) return;
    s.sig = sig;
    clearTimeout(s.timer);
    if (sig == null) return;
    const clientId = activeClientId;
    s.timer = setTimeout(() => setDcSettledFor(clientId), 1500);
  });
  useEffect(() => () => clearTimeout(dcSettleRef.current.timer), []);
  // ── THE UNSEEN RUN ENDS ITSELF ──
  // Once prices have settled the department push below has gone out with the final figures (it fires
  // 200ms after any change in the totals); the extra wait covers that push and its write. A run that
  // never settles still ends after a minute rather than staying mounted.
  //
  // !dcGenerating (Phase 2, 2026-11-16): a direct background call (requestBookedSync's "direct"
  // branch, used once a headless instance is already mounted — its own one-shot auto-fill already
  // spent) can land AFTER prices first settled, while this instance is already counting down to
  // unmount. Without re-checking dcGenerating, that run's own result could finish reconciling after
  // the instance unmounted, with nothing left mounted to push it to Dept Ops until the next wake. This
  // timer now restarts on every dcGenerating flip, so a generate in flight always gets to finish (and
  // push) before the 2.5s countdown toward unmount starts again. The 60s hard cap below is unchanged
  // and NOT re-armed by dcGenerating — a generate that never clears it (a thrown body skips
  // runDealCheckGenerate's own `finally`-reset in some paths) must not keep this instance alive
  // indefinitely; it stays the one unconditional backstop, same budget the planning sweep's own
  // per-deal timing already assumes.
  useEffect(() => {
    if (!dcHeadless || !dcPriceSettled || dcGenerating) return;
    const t = setTimeout(() => finishDcHeadless?.(), 2500);
    return () => clearTimeout(t);
  }, [dcHeadless, dcPriceSettled, dcGenerating]);
  useEffect(() => {
    if (!dcHeadless) return;
    const t = setTimeout(() => finishDcHeadless?.(), 60000);
    return () => clearTimeout(t);
  }, [dcHeadless]);

  if (!(authUser && true)) return null;

  return (() => {
        const cli = clientLedger.find(c => c.id === activeClientId);
        const isSold = cli?.status === "booked";
        // This deal's own event_order — resolved once, same lookup used everywhere else a caller
        // needs "the sold event_order this client maps to" (StudioApp.jsx's persistDeptSnapshot etc).
        const eoForAvail = eventOrderFor(eventOrders, activeClientId, cli?.name);
        // Every availability check below must net out THIS deal's own already-recorded reservation
        // first (netOwnReservedBlocksLive) — otherwise a SOLD deal's own held stock counts as someone
        // else's demand against itself the moment reconcileSoldInventoryBlocks (or IMS's own auto-
        // confirm engine, which reserves a deal's very FIRST stock the moment it's sold) writes its
        // real `blocks` table rows, and previously-free stock reads "short" (billed at cost%, not the
        // rental rate) purely because the deal got booked. Reads the live per-event blocks detail
        // instead of the dcReservedInventory cache (which only this component's own reconcile keeps
        // in sync, and never gets a first write at all until it runs once) — correct the instant a
        // reservation exists, whichever of the app's two reservation paths wrote it. Single choke
        // point for every getStudioAvailable() call in this component from here down.
        const dcAvailable = (item, fnBlocks, fnIdx) => {
          if (!item) return 0;
          const fns = collectAllFunctionData ? collectAllFunctionData() : [];
          // A function with no date of its own falls back to clientDate (function 0's date) — same
          // fallback the OLD fnBlocks lookup used (`fn.fnDate || clientDate`, see lines 860/2949/4365
          // in this same file) and dcRemainingForItem's own targetDate, so a dateless function doesn't
          // silently see "nothing blocked anywhere" instead of function 0's real holds (round 3
          // regression review, 2026-11-15, LOW finding).
          const fnDate = fns[fnIdx]?.fnDate || clientDate;
          const blocksDetail = fnDate ? (dealCheckData?.blocksDetailByDate || {})[fnDate] || {} : {};
          // getSharingAwareAvailable (not getStudioAvailable) — Fixed Venue day/night sharing (owner
          // ask, 2026-11-15, src/lib/ims/fixedVenueSharing.js): the same credit Build's own pricing,
          // apply_block_ops (migration 067) and the pre-Sold ledger gate already apply, so Deal Check
          // never disagrees with Build about how much of a shared item is really free (regression
          // review, 2026-11-15, round 2, finding H1). Credit-eligibility decided once per deal per
          // date via collapsedDealShiftFor, not per function (round 3, finding H2).
          const fvCfgHere = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
          const _dealShift = collapsedDealShiftFor(fns, fnDate);
          return getSharingAwareAvailable(item, blocksDetail, eventOrders, fvCfgHere, fnDate, _dealShift.venueName, _dealShift.shift, [eoForAvail?.id, ...ownEventOrderIds(eventOrders, activeClientId, cli?.name)], adjacentBlocksArg((d) => (dealCheckData?.blocksDetailByDate || {})[d], fnDate, itemDaySlot(fns, fnDate, item.id, fnIdx)));
        };
        // combineAvailability's overlap correction (confirmed bug, 2026-11-11 — "Emerald Green"
        // couldn't add an item with real free stock): a Fixed Venue's own event using its OWN
        // standing stock on a date gets counted in BOTH dcAvailable's block reduction AND
        // availableAtVenue's lock at once. Mirrors dcAvailable's own (item, fnBlocks, fnIdx)
        // resolution of fnDate exactly, so the two always agree on which date they're reading.
        // `fvCfg` is whichever Fixed-Venue settings object the call site already built for its own
        // availableAtVenue call — reused here rather than rebuilt, so both always see the same config.
        const dcOwnIdsForAvail = [eoForAvail?.id, ...ownEventOrderIds(eventOrders, activeClientId, cli?.name)];
        const dcOverlap = (item, fnIdx, venueName, fvCfg) => {
          if (!item) return 0;
          const fns = collectAllFunctionData ? collectAllFunctionData() : [];
          const fnDate = fns[fnIdx]?.fnDate;
          if (!fnDate) return 0;
          const entries = ((dealCheckData?.blocksDetailByDate || {})[fnDate] || {})[item.id];
          return fixedVenueOverlapOnDate(fvCfg, venueName, item, entries, eventOrders, { excludeEventIds: dcOwnIdsForAvail, date: fnDate });
        };
        // Deal Check's own per-candidate availability, for its two openAvailModal swap pickers (a
        // card's own "alternatives" swap button, and a kit component's own swap button). Build's
        // openAvailModal only recognises a real Build zoneElements row for excluding "this row's own
        // current draw" from its candidates' free count — neither of Deal Check's rows ever was one
        // (the card swap passes a fake idx of 0; the kit component swap passes the kit's own card,
        // not the one component actually changing), so each picker's own current pick was silently
        // counting against itself, and openAvailModal's own "used elsewhere in this deal" tally only
        // ever walks Build's live zoneElements, never dcCards — a swap/split made here and never
        // written back to Build (deliberately — see dcCards' own comments) was invisible to it either
        // way (regression review, 2026-11-15). Passed as opts.availFn, which bypasses openAvailModal's
        // own composition entirely in favour of this one — same composition the card's own pricing
        // and shortfall check already use elsewhere in this file (dcAvailable/availableAtVenue/
        // dcOverlap, e.g. `_cardAvail`/kitShortfallSplit's own availFor), which is what decides
        // "short" after a pick lands, so the picker now agrees with the thing it needs to agree with
        // (round 3 regression review, 2026-11-15, finding F2 — this does NOT mirror the separate
        // "Browse all" modal further below, which also folds in idle stock at OTHER Fixed Venues;
        // that's a different, more generous question than "is this candidate short here"). fnIdx is
        // this card/component's OWN function (not necessarily Build's active one), so the date/venue
        // read are always the right ones for whichever card opened the picker.
        // exclude: a whole dcCards row to leave out of "used elsewhere" — correct for the card swap
        // (the WHOLE card is being replaced). addBack ({itemId, qty}): for the kit-component swap,
        // where only ONE part of the kit is changing — exclude nothing (every sibling part's own
        // continuing draw on a candidate is real demand that doesn't go away), and instead add back
        // this one slot's own qty, but only for the part's current item's own candidate card (round 3
        // regression review, 2026-11-15, finding F1 — excluding the whole kit card showed a candidate
        // free that a sibling part's own demand would immediately re-flag as short).
        const dcAvailFnFor = (fnIdx, exclude, addBack) => (it) => {
          const fns = collectAllFunctionData ? collectAllFunctionData() : [];
          const fn = fns[fnIdx] || {};
          const fnDate = fn.fnDate || clientDate;
          const fnVenue = fn.fnVenue || "";
          const _fvCfgHere = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
          // addBack.qty is only real if the kit's own card (addBack.cardKey) was actually counted by
          // qtyUsedElsewhereInDealCheck's own gates — a date mismatch against targetDate (fnDate,
          // same resolution that function itself applies) or the card itself being FOC. Otherwise the
          // kit's own draw was never subtracted to begin with, and unconditionally adding it back
          // invents stock that isn't there (round 4 regression review, 2026-11-15 — same shape of bug
          // as Build's own openAvailModal _addBack, StudioApp.jsx).
          const addBackCounted = !!addBack && (fn?.fnDate || "") === fnDate && !cardIsFoc(fn?.zoneElements, addBack.cardKey);
          const usedElsewhereInDeal = qtyUsedElsewhereInDealCheck(it.id, fns, dcCards, dcManualItems, dcKitEdits, dcInventoryCache, { fnIdx, ...exclude }, fnDate) - ((addBack && addBackCounted && it.id === addBack.itemId) ? (Number(addBack.qty) || 0) : 0);
          return Math.max(0, combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, dcAvailable(it, null, fnIdx), availableAtVenue(_fvCfgHere, fnVenue, it), dcOverlap(it, fnIdx, fnVenue, _fvCfgHere)) - usedElsewhereInDeal);
        };
        // The 2-run counter came out with the Generate button — nothing starts a run from this
        // screen any more, so there is no allowance left to display. dcRunCounter is still written
        // by runDealCheckGenerate in StudioApp; only this read of it is gone.
        // P&L has nothing to show before a function has actually happened — Ops only starts
        // logging real mandi bills / on-site expenses / crew changes once that function's day
        // arrives (IMS Dept Ops, the Site tab). Hidden rather than shown empty, same as every
        // other gated affordance in this strip.
        const _plFns = collectAllFunctionData ? collectAllFunctionData() : [];
        const _plToday = new Date().toLocaleDateString("en-CA");
        const anyFnPassedForPL = _plFns.some(f => f.fnDate && f.fnDate <= _plToday);
        // Tab definitions — only Inventory/Florals/Transport are functional in Deploy 1
        const TABS = [
          { id: "inventory", label: "Inventory",        icon: "📦", live: true  },
          { id: "truss",     label: "Truss",            icon: "🏗️", live: true  },
          { id: "florals",   label: "Florals",          icon: "🌸", live: true  },
          { id: "manpower",  label: "Manpower",         icon: "👷", live: true  },
          { id: "production",label: "Production",       icon: "🏭", live: true  },
          { id: "buying",    label: "Buying",           icon: "🛒", live: true  },
          { id: "transport", label: "Transport",        icon: "🚚", live: true  },
          { id: "power",     label: "Power",            icon: "⚡", live: true  },
          { id: "commission",label: "Commission",       icon: "🤝", live: true  },
          { id: "gyv",       label: "GYV & Buffer",     icon: "💰", live: true  },
          ...(anyFnPassedForPL ? [{ id: "pl", label: "P&L", icon: "💹", live: true }] : []),
          { id: "status",    label: "Inventory Status", icon: "📊", live: true  },
          // Dept Income removed from the tab strip. Its body below is left in place and still
          // renders if dcActiveTab is somehow "depts" — the department split is also pushed to
          // IMS Dept Ops from persistDeptSnapshot, which does not depend on this tab.
        ];
        const activeTabDef = TABS.find(t => t.id === dcActiveTab) || TABS[0];
        // P&L is hidden (not just disabled) before any function has passed — switching FROM a
        // booking where it was open TO one where it isn't left dcActiveTab stuck at "pl" with no
        // tab chip showing selected and the P&L body still rendering underneath a strip that no
        // longer offers it. The tab render chain below still switches on the raw dcActiveTab (not
        // activeTabDef.id), so this corrects the state itself rather than every branch.
        useEffect(() => {
          if (dcActiveTab === "pl" && !anyFnPassedForPL) setDcActiveTab("inventory");
        }, [dcActiveTab, anyFnPassedForPL]);

        // ═══ Shared cost rollup — single computation used by GYV tab + bottom strip (§26.19) ═══
        // Items IMS ops added on the trucks (not in the deal) need crew too - counted on the first function (truckExtraBlocks.js).
        const dcTruckExtraEls = (() => { try { return truckExtraElements(eventOrderFor(eventOrders, activeClientId)?.trucks, tripsOf); } catch { return []; } })();
        const dcCostRollup = (() => {
          const fns = collectAllFunctionData ? collectAllFunctionData() : [];
          let rental = 0, florals = 0, transport = 0, manpower = 0, truss = 0, genset = 0, printCost = 0;
          let estTrucks = 0; // the truck ESTIMATE across the booking (transportFromSent below)
          let floralsArtificial = 0; // the artificial (our own stock) part of florals - counted under Inventory rental (RC-299), shown in the Florals note
          // Per-function breakdown, one bucket per fn for every category that genuinely splits by
          // function — the FUNCTIONS sidebar reads this to show whichever amount matches the active
          // tab (truss cost while on Truss, transport while on Transport, etc.) instead of always
          // showing rental. Manpower/commission/GYV-buffer have no clean per-function split (shared
          // crew across overlapping days, deal-wide fee/margin) so they're left out here on purpose.
          const byFn = fns.map(() => ({ rental: 0, truss: 0, florals: 0, transport: 0, genset: 0, production: 0, buying: 0, art: 0 }));
          // Unavailable-shortfall pricing: a matched card's qty beyond what's actually free in
          // stock for the event date bills at item.cost × this sub-category's cost% instead of
          // the rental rate (rate_card_categories.cost_percent, IMS-owned). Default 100 (full
          // production cost) when a sub-category has no row yet.
          const costPctByKey = {};
          (rcSubcatFactors || []).forEach((r) => { if (r && r.id) costPctByKey[r.id] = Number(r.cost_percent); });
          const costPctFor = (subcat) => {
            const key = String(subcat || "").trim().toLowerCase();
            const v = key ? costPctByKey[key] : undefined;
            return (typeof v === "number" && isFinite(v) && v >= 0) ? v : 100;
          };
          // ═══ §Department income (7 depts) — every rupee tagged to a department ═══
          const DEPTS = OPS_DEPTS;
          const dept = {}; DEPTS.forEach(d => { dept[d] = { rental: 0, florals: 0, truss: 0, fabric: 0, transport: 0, power: 0, manpower: 0, production: 0, buying: 0, total: 0 }; });
          const deptInv = {}; DEPTS.forEach(d => { deptInv[d] = []; }); // per-dept blocked-inventory detail (name/photo/qty/unit/total)
          const mpByType = {}; // manpower cost per labour type (distributed to depts at the end)
          let mpRateByType = {}; // rate per type (for editable, reconciling crew rows in Dept Ops)
          const deptMp = {}; DEPTS.forEach(d => { deptMp[d] = {}; }); // per-dept, per-type manpower cost (sums to dept.manpower)
          let dcMpPhases = null; // {minusOne, eventDays, gapDays, dismantle} — the day phases crew is booked across
          const mpSchedule = {}; // type → [{date, phase, count, windows}] — the working-dihari schedule per crew
          const mpSharedTotals = {}; // type → global cost (for shared crew split explanation)
          const deptDirectMap = {}; // dept → direct income (drives the shared split %)
          // Usage-based Labour: 1 labour per N of each sub-category (labourTiers.Labours.subCatBatches),
          // each sub-category's labour charged to ITS department. Populated in the manpower block below.
          const labourUsageByDept = {}; DEPTS.forEach(d => { labourUsageByDept[d] = 0; });
          let labourUsageTotal = 0, labourUsageMode = false;
          // Per-function usage totals ({ [fi]: { byDept, total } }), populated in the manpower block
          // below — declared up here (like labourUsageTotal/labourUsageMode above it) purely so
          // calcTier3/traceOf's per-function usage-mode floor can close over it before it's assigned;
          // nothing reads it before that assignment runs.
          let labourUsageByFn = {};
          // Per-DAY usage split: each day's Labour cost is routed to departments by THAT day's element
          // usage. labourDeptCost = Σ-over-days(dayCost × dayFrac[dept]); labourShareByDayDept exposes
          // the per-day fraction so Dept Ops can show each day's bifurcation + this dept's share.
          const labourDeptCost = {}; DEPTS.forEach(d => { labourDeptCost[d] = 0; });
          const labourShareByDayDept = {};
          // Per-day ABSOLUTE department need (not normalized to a fraction) — Dept Ops ceils each
          // department's own number directly (same as the per-function row), instead of multiplying
          // a fraction-of-raw-total by the day's crew count. That reconstruction broke once the day's
          // crew count became a SUM of independently-ceiled department counts (owner ask, 2026-10-30):
          // a fraction built from raw (pre-ceil) shares, multiplied by that now-inflated sum, could
          // push a department over an integer boundary it never actually crossed on its own.
          const labourAbsByDayDept = {};
          const addD = (d, key, amt) => { if (!d || !dept[d] || !amt || !(amt > 0)) return; dept[d][key] += amt; };
          // How a rental line's total is reached, as parts that ADD UP to it (so lines can be summed across
          // functions and zones): base rent of the units we own, the date category's effect on it (Filler ×0.75,
          // King's ×1.2…), whatever discount applied on top (Repeat / standing at the venue / reuse — only the
          // biggest one counts), and the units we are short of, priced at production cost. `disc` is the
          // remainder, so the parts always sum to the line's total exactly. IMS shows this under each item.
          const calcParts = (ownedQty, baseRate, fnDate, lineTotal, shortCostAmt) => {
            const dm = fnDate ? dateCategoryMultiplierFor(fnDate) : 1;
            const full = Math.round(ownedQty * baseRate);
            const dateAdj = Math.round(ownedQty * baseRate * (dm - 1));
            const short = Math.round(shortCostAmt || 0);
            return { full, dateAdj, disc: Math.round(lineTotal) - full - dateAdj - short, short, dms: [dm] };
          };
          const addCalc = (a, b) => !b ? a : !a ? { ...b, dms: [...(b.dms || [])] }
            : { full: a.full + b.full, dateAdj: a.dateAdj + b.dateAdj, disc: a.disc + b.disc, short: a.short + b.short, dms: [...new Set([...(a.dms || []), ...(b.dms || [])])] };
          // Category (rate-card OR inventory) → department. First the admin-editable map
          // (Settings → Departments); else keyword matching. Sub-cat already implies its category.
          const catDeptCfg = dealCheckData?.categoryDepartments || {};
          const catToDept = (cat) => sharedCatToDept(cat, catDeptCfg);
          // a SUB-category's department: its own map entry / keyword, else its category's (makeSubcatDept) - for Labours, which
          // classifies by sub-category; a sub with no keyword ("Console Table") used to fall to Structure whatever its category
          const subcatDept = makeSubcatDept(dcInventoryCache, catDeptCfg);
          // poolLabourDept (shared, lib/ims/deptClassify.js): every department except Floral's
          // Labours usage pools into Structure's (widened 2026-11-07 from just Furniture/Fabric,
          // owner decision — Structure/Furniture/Tenting/Fabric/Lighting/Transport are now run as one
          // shared crew) — applied below, at its one call site. Each department's own direct income
          // (rental, production, buying — catToDept used elsewhere in this file) is untouched.
          // Fixed-venue "Repeat" rental — see repeatAdjustedRental above for the actual formula
          // (venue-specific standing qty + that item's own IMS discount, falling back to the
          // sub-category default at any other venue). This just says WHICH zones are Repeat.
          // A card's own manually-set Repeat/Fresh chip (el.repeatOverride, on the originating
          // zoneElement — parseCardKey's own `idx` is that element's index within zoneElements[zk],
          // the same backlink isZoneDirty already relies on) wins over the zone's section-level
          // toggle, matching Build's own repeatAdjustedLineCost. Falls back to the zone-level flag
          // whenever the override is unset or the card key isn't a matched-element one at all.
          const zoneIsRepeat = (fn, ck) => {
            const parsed = parseCardKey(ck);
            const zk = parsed?.zoneKey || String(ck || "").split("::")[1];
            if (!zk) return false;
            const override = parsed?.idx != null ? fn.zoneElements?.[zk]?.[parsed.idx]?.repeatOverride : undefined;
            return typeof override === "boolean" ? override : repeatCatFor(fn.zoneConfig?.[zk], "elements");
          };
          // ── Cross-function reuse pool, shared across a WHOLE connected group, not rebuilt per function ──
          // fnGroupFrontier[groupId] tracks, per invId, the biggest qty any function processed SO FAR
          // in that group has needed — a running peak, mutated in function-processing order as the
          // loop below works through fns. groupConsecutiveFns (lib/studio/crossFnReuse.js) groups every
          // function at the same venue with no gap day anywhere along the chain into one component —
          // three same-day functions land in ONE group, not three independent pairwise pools.
          //
          // This replaces a per-function pool built fresh from findCrossFnReuseSource's OWN eligible-
          // siblings list (every other function in the group, unconditionally) — which, with only two
          // functions in a group, happened to behave correctly, but with three or more sharing a day
          // over-credited reuse in every direction at once: function A's pool counted B's and C's full
          // need as "already installed and free to reuse", B's pool counted A's and C's, and C's
          // counted A's and B's — the SAME physical units credited two or three times over instead of
          // once, netting every function's own billed qty toward zero (and its displayed "blocked"
          // qty along with it) even though nothing was actually overbought. A running peak, consumed
          // in order, grants each unit of reuse credit exactly once: the first function in the group to
          // need an item bills it in full (nothing stood yet), and each later function reuses up to
          // whatever the group's peak need has reached so far, with only its own excess over that peak
          // (if any) billing as genuinely fresh — which also raises the peak for whichever function
          // comes after it.
          const fnGroupIds = groupConsecutiveFns(fns);
          const fnGroupFrontier = {};
          fns.forEach((fn, fi) => {
            const cards = dcCards[fi] || {};
            const frontierMap = (fnGroupFrontier[fnGroupIds[fi]] ||= new Map());
            // consumablePool is seeded ONCE from the frontier as it stood before this function started
            // (so it reflects exactly what earlier functions in the group contributed, no more — this
            // function's own cards never inflate it for each other), but then DECREMENTS as this
            // function's own cards draw from it. A read-only frozen snapshot here (an earlier version
            // of this fix) let every card in a multi-card function see the SAME leftover credit and
            // each claim it in full — a couch split across two zones in one function (two cards, qty 1
            // each) both drew the one real unit a sibling function had already installed, crediting it
            // twice over for a single physical piece. Decrementing the pool as each card consumes it
            // keeps that credit from being spent more than once, the same way normal stock
            // availability already works — this is just a second, cross-function stock of the same kind.
            const consumablePool = new Map(frontierMap);
            // thisFnDemand accumulates the REAL qty this function's own cards actually asked crossFnTake
            // for, per invId — the bump below advances the frontier by exactly this, not by a second,
            // independently-sourced "raw need" figure (computeFnInvQty off zoneElements). Those two
            // numbers can legitimately disagree — a zone element Deal Check never matched into a
            // priced card, a disabled zone, a stale element left over from an earlier edit — and
            // bumping off the raw one let a function's peak advance past what anyone ever actually
            // billed for, stealing reuse credit a LATER function's real card never had a chance to
            // draw against (it showed as "reused" against a demand that was never genuinely there).
            // Grounding the bump in the exact same qty values that pass through crossFnTake keeps the
            // frontier self-consistent with billing by construction, not by coincidence.
            const thisFnDemand = new Map();
            const crossFnTake = (invId, qty) => {
              if (!invId || !(Number(qty) > 0)) return 0;
              thisFnDemand.set(invId, (thisFnDemand.get(invId) || 0) + qty);
              const avail = consumablePool.get(invId) || 0;
              const reused = Math.min(qty, avail);
              if (reused > 0) consumablePool.set(invId, avail - reused);
              return reused;
            };
            // Same blocksByDate resolution the Inventory Status tab already uses (line ~1690) —
            // one lookup per function, reused for every card's availability check below.
            const fnBlocks = (dealCheckData?.blocksByDate || {})[fn.fnDate || clientDate] || {};
            // a kit part's free stock on this function's date, worked out once per part (every kit card of the function asks again)
            const partFreeMemo = new Map();
            Object.entries(cards).forEach(([ck, c]) => {
              // FOC — resolved the same way the per-card chip above does, live off this card's own
              // zoneKey/idx backlink into fn.zoneElements. Bypasses rental/shortfall/crossFnTake
              // entirely (adds no rental, never touches the reuse frontier) but still shows up in
              // deptInv — ops needs to know the item is logically part of this function (so Dept Ops
              // can label it "leave at venue") even though nothing is billed, trucked or blocked for it.
              const _cardFoc = cardIsFoc(fn.zoneElements, ck);
              if (_cardFoc) {
                // Not gated on c.imsId — a split-fulfilled FOC card (qty spread across several
                // simple items, c.split) must be caught here too, same as a plain one, or it falls
                // through to the splitArr branch below and gets billed for real (regression review
                // 2026-11-14: the original `_cardFoc && c.imsId` condition missed this).
                const splitForFoc = Array.isArray(c.split) ? c.split.filter(s => s && s.imsId && (Number(s.qty) || 0) > 0) : [];
                if (splitForFoc.length) {
                  splitForFoc.forEach(s => {
                    const focItem = dcInventoryCache.find(x => x.id === s.imsId); if (!focItem) return;
                    const focQty = Number(s.qty) || 0;
                    const focDept = catToDept(imsField.category(focItem));
                    if (deptInv[focDept]) deptInv[focDept].push({ name: focItem.name, photo: imsField.photos(focItem)[0] || "", qty: focQty, rentalQty: focQty, unit: 0, total: 0, sub: imsField.subcategory(focItem) || "", imsId: focItem.id, fnIdx: fi, foc: true });
                  });
                } else if (c.imsId) {
                  const focItem = dcInventoryCache.find(x => x.id === c.imsId);
                  if (focItem) {
                    const focQty = c.qty || 1;
                    const focDept = catToDept(imsField.category(focItem));
                    if (deptInv[focDept]) deptInv[focDept].push({ name: focItem.name, photo: imsField.photos(focItem)[0] || "", qty: focQty, rentalQty: focQty, unit: 0, total: 0, sub: imsField.subcategory(focItem) || "", imsId: focItem.id, fnIdx: fi, foc: true, ...(Array.isArray(focItem.subItems) && focItem.subItems.length > 0 ? { isKit: true } : {}) });
                  }
                }
                return;
              }
              // Split fulfilment: the card's qty is spread across several simple items ({imsId,qty}) — each
              // bills + reserves as its own line (repeat discount per its own sub-category). Overrides the single item.
              const splitArr = Array.isArray(c.split) ? c.split.filter(s => s && s.imsId && (Number(s.qty) || 0) > 0) : [];
              if (splitArr.length) {
                const _rep = zoneIsRepeat(fn, ck);
                splitArr.forEach(s => {
                  const it = dcInventoryCache.find(x => x.id === s.imsId); if (!it) return;
                  const q = Number(s.qty) || 0; const br = imsField.rentalCost(it);
                  // Same physical units this deal's own preceding function already has installed need
                  // no second block for THIS function — reused is subtracted from the shown qty below,
                  // same as the non-split branch, so Dept Ops' "inventory blocked" shows the true
                  // incremental need (e.g. 50 total across 2 back-to-back functions, not 65).
                  const reused = crossFnTake(it.id, q);
                  const line = repeatAdjustedRental(_rep, fn.fnVenue, it, q, br, fn.fnDate, reused);
                  rental += line; byFn[fi].rental += line;
                  const dd = catToDept(imsField.category(it));
                  addD(dd, "rental", line);
                  if (line > 0 && deptInv[dd]) deptInv[dd].push({ name: it.name, photo: imsField.photos(it)[0] || "", qty: Math.max(0, q - reused), rentalQty: q, unit: br, total: Math.round(line), sub: imsField.subcategory(it) || "", imsId: it.id, fnIdx: fi, calc: calcParts(q, br, fn.fnDate, line, 0) });
                });
                return;
              }
              if (!c.imsId) return;
              const item = dcInventoryCache.find(x => x.id === c.imsId);
              if (!item) return;
              // Fixed-venue rental discount: standing units (already installed here) bill at a
              // discount; fresh units / other venues / swapped designs bill full rate-card.
              // Kit pricing lives in effKitRental — this used to carry its own copy of that logic,
              // which is how the charge and the kit breakdown line came to disagree on screen.
              const baseR = effKitRental(item, fi, ck);
              const qty = c.qty || 1;
              const _rep = zoneIsRepeat(fn, ck);
              // Unavailable-shortfall pricing: qty beyond what's actually free in stock for this
              // function's date bills at item.cost × sub-category cost%, not the rental rate.
              // Kits now recurse into their OWN components (and kits-inside-kits) for exactly the
              // portion that can't be covered by the kit's own pre-assembled stock — kitShortfallSplit
              // (lib/studio/kitShortfallSplit.js) walks the tree once, pricing each node's owned share
              // at its normal rate (all discounts intact) and each node's true-shortfall share flat at
              // its own cost%, same rule a plain item gets.
              const isKit = Array.isArray(item.subItems) && item.subItems.length > 0;
              let lineRental, shortQty = 0, shortCost = 0, reusedQty = 0;
              if (isKit) {
                const _fvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                const split = kitShortfallSplit(item, qty, ck, {
                  inventoryCache: dcInventoryCache,
                  kitEditsFor: (ck2) => dcKitEdits?.[fi]?.[ck2],
                  availFor: (it) => combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, dcAvailable(it, fnBlocks, fi), availableAtVenue(_fvCfg, fn.fnVenue, it), dcOverlap(it, fi, fn.fnVenue, _fvCfg)),
                  crossFnTake,
                  costPctFor,
                  repeatAdjustedRentalFn: kitCardRentalFn(_rep, fn.fnVenue, fn.fnDate, fi, ck, item, fn),
                  rentalRateFor: (it, ck2) => effKitRental(it, fi, ck2),
                  fnDate: fn.fnDate,
                });
                lineRental = split.ownedCost + split.shortCost;
                shortCost = split.shortCost;
                // Display-only: how many WHOLE kits are short (badge/Dept-Ops copy) — the kit's own
                // top-level owned/short split kitShortfallSplit already computed, not a re-derivation.
                shortQty = split.shortQty;
                // Same cross-function reuse credit the plain-item branch applies to its displayed qty
                // below — kitShortfallSplit's own top-level crossFnTake call for THIS kit id/qty.
                reusedQty = split.reusedQty || 0;
              } else {
                // Owner ask: fixed venues keep a permanent standing allocation of certain items —
                // that stock furnishes THOSE venues, not an outdoor (non-fixed-venue) deal. Folding
                // availableAtVenue in as a second ceiling means an outdoor deal that needs more than
                // what's left un-locked falls straight into the existing shortfall/cost% pricing
                // below — a deal actually AT a fixed venue is exempted from its own venue's lock
                // (availableAtVenue already excludes "this venue" from what counts as locked).
                // combineAvailability, not Math.min — see lib/ims/fixedVenues.js's own comment: each
                // ceiling here is computed independently off the full owned qty, so Math.min silently
                // ignored whichever reduction (today's date-blocks vs. the venue lock) was smaller.
                const _fvCfgPlain = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                const available = combineAvailability(Number(item?.qty ?? item?.qtyOwned) || 0, dcAvailable(item, fnBlocks, fi), availableAtVenue(_fvCfgPlain, fn.fnVenue, item), dcOverlap(item, fi, fn.fnVenue, _fvCfgPlain));
                // Cross-function reuse also counts as "not truly short" — that many units are already
                // physically installed from the deal's own preceding function, so they're priced like
                // any other owned/reused unit (Repeat/date-category/standing rules all apply
                // normally via repeatAdjustedRental below), NOT at flat production cost. Drawn
                // against the full originally-needed qty so no eligible credit is wasted.
                const crossFnAvail = crossFnTake(item.id, qty);
                reusedQty = crossFnAvail;
                // Reuse is not extra stock: the date's free count (dcAvailable) already leaves this deal's own pieces out, so a sibling function's pieces that can stay are inside it - and ones another deal holds that day are not (owner report 2026-12-17, Pawan chawala: 8 consoles from Mehendi counted on 18 Dec while PANKAJ MALHAN held all 12). The reuse credit stays for the discount and the qty to load.
                const ownedQty = Math.min(qty, available);
                shortQty = Math.max(0, qty - ownedQty); // TRUE shortfall — genuinely nothing left to reuse; new units must be produced/bought
                const ownedRental = repeatAdjustedRental(_rep, fn.fnVenue, item, ownedQty, baseR, fn.fnDate, crossFnAvail);
                // Owner ask: a TRUE shortfall (new units genuinely being produced/purchased) bills at
                // flat production cost × sub-category cost% only — no date-category multiplier, no
                // Repeat discount. Both of those are about market/zone-reuse status, neither of which
                // changes what it actually costs Ambria to produce or buy a brand-new unit.
                // Floor: cost%-of-production must never undercut what the item would've sold for if
                // it were simply in stock (StudioApp.jsx's getElPrice applies the same floor).
                // fn.fnDate gates the production lead-time check inside oosCostPctFor/canFulfillShortfall
                // (lib/rateCard.js) — no asOfDate here (defaults to the live "today" countdown); the
                // frozen-at-commitment version (el.addedAt) is applied in Build's own getElPriceFromInventory,
                // which has direct access to the originating element — this rollup only has the
                // already-matched Deal Check card, not that element, to read a stamp off.
                shortCost = shortQty * Math.max(baseR, (Number(item.cost) || 0) * (oosCostPctFor(item, costPctFor, fn.fnDate) / 100));
                lineRental = ownedRental + shortCost;
              }
              rental += lineRental; byFn[fi].rental += lineRental;
              let dD = catToDept(imsField.category(item) || c.cat);
              // A kit's own components each carry their OWN category — a stage kit filed under
              // Structure but built from carpentry/fabric/floral sub-parts used to put 100% of its
              // cost, and the ONLY Dept Ops visibility of those parts, under Structure alone.
              // Carpentry/Fabric/Floral never saw their share of the money OR the physical item in
              // their own blocked-inventory list. Each component now charges its OWN department,
              // scaled by whatever discount applied to the kit as a whole (proportional to its share
              // of the kit's undiscounted base cost) — the kit's own dD only keeps its own base share.
              let components;
              // A kit can also hold flower RECIPES (Tree: Flower Trail, Flower Bunch) — not inventory, so they have
              // no component row (and no money here: Build/floral cost already price them). They are carried on the
              // kit's row as recipeParts so the Dept PDF's kit page can name them with their quantity.
              let recipeParts = [];
              if (isKit) {
                const edited = dcKitEdits[fi]?.[ck];
                const comps = Array.isArray(edited) ? edited : item.subItems.map(s => ({ itemId: s.itemId, patternId: s.patternId, qty: Number(s.qty) || 1 }));
                recipeParts = kitRecipeParts(comps, dealCheckData?.flowerPatterns, Math.max(0, qty - reusedQty), dcInventoryCache);
                components = comps.map(cp => {
                  const ci = dcInventoryCache.find(x => x.id === cp.itemId);
                  if (!ci) return null;
                  const perKit = Number(cp.qty) || 1;
                  const cq = perKit * qty;   // component qty × number of kits — the $ WEIGHT below (and
                  // the scale it feeds) stays keyed to this raw figure on purpose: lineRental already
                  // prices the kit net of reuse, so scale (lineRental ÷ fullBase, fullBase also raw)
                  // correctly nets the dollars back down regardless.
                  // ── A COMPONENT IS ONLY "ALREADY STANDING" IF ITS OWN ID IS ──
                  // This used to shrink every component by the KIT's own (qty - reusedQty) — the
                  // Round Table itself genuinely carries over day to day, but a colour-specific part
                  // of its dressing (a bow tie, an overlay, a design pref) does NOT just because the
                  // table underneath it does: each function can pick its own colour for the same slot
                  // (owner report 2026-12-01: Cocktail's "Dark blue weaving bow tie" showed 24 of a
                  // real 72 because Mehendi's own 8 Rose-gold-dressed tables were treated as already
                  // covering 8 of Cocktail's 12 Dark-blue ones — a different physical item, wrongly
                  // credited). A component now draws its OWN reuse credit from the SAME cross-function
                  // pool (crossFnTake) the kit's own id and every plain element already use, keyed to
                  // its OWN id — so a part that's genuinely identical across functions (the chair, the
                  // same-coloured underlay) still nets down correctly, and a part that differs (a
                  // different colour/design each time, never contributed to this id's own pool by an
                  // earlier function) shows its true, full per-function qty instead.
                  // Rounded — a component's per-kit qty can be fractional now (a user directly
                  // edited a kit's "× Kits = total" column), and this physical count is what Dept
                  // Ops/the Dept PDF print verbatim, so raw floating-point noise (15/11*11 style)
                  // must not reach ops as e.g. "14.999999999999998".
                  const compReused = crossFnTake(ci.id, cq);
                  const cqNet = Math.round(Math.max(0, cq - compReused) * 100) / 100;
                  const cr = imsField.rentalCost(ci);
                  // How many of THIS part are not free on the date (the same free-stock figure a plain element uses). The kit's own
                  // shortfall split above only judges the kit's stock, so a part used up elsewhere (40 Maroon cushion covers for
                  // 20 kits, 30 in stock) showed nothing; Dept Ops tags the part with it. Display only - no price change.
                  const _fvPart = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                  let partFree = partFreeMemo.get(ci.id);
                  if (partFree === undefined) {
                    partFree = Math.max(0, combineAvailability(Number(ci?.qty ?? ci?.qtyOwned) || 0, dcAvailable(ci, fnBlocks, fi), availableAtVenue(_fvPart, fn.fnVenue, ci), dcOverlap(ci, fi, fn.fnVenue, _fvPart)));
                    partFreeMemo.set(ci.id, partFree);
                  }
                  const partShort = Math.round(Math.max(0, cqNet - partFree) * 100) / 100;
                  return { ci, name: ci.name, imsId: ci.id, qty: cqNet, unit: cr, total: cr * cq, sub: imsField.subcategory(ci) || "", photo: imsField.photos(ci)[0] || "", ...(partShort > 0 ? { shortQty: partShort } : {}) };
                }).filter(Boolean);
              }
              // a kit carrying Fabric Stock cloth files under its main part's department, not Fabric (lib/studio/kitFabric.js)
              if (isKit && components && components.length) dD = kitClothHomeDept(item, components, (x) => catToDept(imsField.category(x) || imsField.subcategory(x))) || dD;
              if (isKit && components && components.length) {
                const fullBase = baseR * qty;
                const compBaseTotal = components.reduce((s, cp) => s + cp.total, 0);
                const scale = fullBase > 0 ? lineRental / fullBase : 0;
                const kitOwnShare = (fullBase - compBaseTotal) * scale;
                addD(dD, "rental", kitOwnShare);
                components.forEach(cp => {
                  const compDept = catToDept(imsField.category(cp.ci) || cp.sub);
                  const compShare = cp.total * scale;
                  addD(compDept, "rental", compShare);
                  // A component filed under the SAME department as the kit itself already shows up
                  // via the kit's own nested `components` list below — no separate card needed.
                  // a part with no rental of its own (₹0) still goes to its own department when the kit is billed - it was left under the
                  // kit's department (site audit 2026-11-27: a ₹0 Pillar Candle of a Lighting kit listed under Lighting, not Floral)
                  if ((compShare > 0 || (lineRental > 0 && !(cp.total > 0) && cp.qty > 0)) && compDept !== dD && deptInv[compDept]) {
                    deptInv[compDept].push({ name: cp.name, photo: cp.photo, qty: cp.qty, unit: cp.unit, total: Math.round(compShare), sub: cp.sub, imsId: cp.imsId, fromKit: item.name || c.name || "Item" });
                  }
                });
              } else {
                addD(dD, "rental", lineRental);
              }
              if (lineRental > 0 && deptInv[dD]) {
                // shortQty > 0 means part (or all) of this line is priced at cost% because stock ran
                // out for this event's date — Dept Ops badges it so a head knows to flag/chase it
                // rather than assuming the full qty is sitting reserved and ready. outOfStock (item's
                // own "Can be made" checkbox, canFulfillShortfall/lib/rateCard.js) — false means this
                // was never actually priced at cost% at all (oosCostPctFor floors to the plain rate
                // for it), so Dept Ops needs a different badge: nothing to chase/produce, pick an
                // alternative in Build instead. Approximated at the kit's OWN flag for a kit line —
                // kitShortfallSplit doesn't currently say which specific component was short.
                // qty shown is net of cross-function reuse (owner-reported: a 15-then-50 Warm LED
                // pair of back-to-back functions at the same venue was showing 65 blocked, not the
                // true 50 — the same physical units carried from function 1 into function 2 were
                // being counted twice). A kit's own top-level qty gets the same treatment now —
                // kitShortfallSplit's own crossFnTake call for the kit's own id/qty is surfaced as
                // split.reusedQty above (previously only its internal component-level shortfall
                // accounting saw the reuse credit, so a reused KIT's displayed qty still summed
                // across its sibling functions instead of showing the true peak).
                deptInv[dD].push({ name: item.name || c.name || "Item", photo: imsField.photos(item)[0] || "", qty: Math.max(0, qty - reusedQty), rentalQty: qty, unit: baseR, total: Math.round(lineRental), sub: imsField.subcategory(item) || "", imsId: c.imsId, fnIdx: fi, calc: calcParts(Math.max(0, qty - shortQty), baseR, fn.fnDate, lineRental, shortCost), ...(components && components.length ? { isKit: true, components: components.map(({ci, ...rest}) => ({ ...rest, total: Math.round(rest.total) })) } : {}), ...(recipeParts.length ? { isKit: true, recipeParts } : {}), ...(shortQty > 0 ? { shortQty, shortCost: Math.round(shortCost), outOfStock: !canFulfillShortfall(item, fn.fnDate) } : {}) });
              }
            });
            // Manually-added inventory blocks (dcManualItems) — the salesperson added these directly in
            // Deal Check; they must reserve + show in Dept Ops just like matched cards (they were being
            // dropped from the snapshot entirely, so Dept Ops never saw them).
            (dcManualItems || []).filter(mi => mi.fnIdx === fi).forEach(mi => {
              const item = dcInventoryCache.find(x => x.id === mi.imsId);
              if (!item) return;
              const q = Number(mi.qty) || 1;
              // A manually added item can be a kit too — price it the same way as a matched card.
              const baseR = effKitRental(item, fi, null);
              const _rep = typeof mi.repeatOverride === "boolean" ? mi.repeatOverride : (mi.zoneKey ? repeatCatFor(fn.zoneConfig?.[mi.zoneKey], "elements") : false);
              // Same per-component department split as matched cards above — a manually-added kit
              // used to have no components list AT ALL (not even for display), so its parts' cost and
              // Dept Ops visibility went entirely to the kit's own department.
              const miIsKit = Array.isArray(item.subItems) && item.subItems.length > 0;
              // Reuse pool is top-level-item-only (computeFnInvQty doesn't walk kit components) —
              // matches the matched-card branch above.
              const miReused = miIsKit ? 0 : crossFnTake(item.id, q);
              const lineRental = repeatAdjustedRental(_rep, fn.fnVenue, item, q, baseR, fn.fnDate, miReused);
              rental += lineRental; byFn[fi].rental += lineRental;
              let dD = catToDept(imsField.category(item));
              let miComponents;
              const miRecipeParts = miIsKit ? kitRecipeParts(item.subItems, dealCheckData?.flowerPatterns, q, dcInventoryCache) : [];
              if (miIsKit) {
                miComponents = item.subItems.map(s => {
                  const ci = dcInventoryCache.find(x => x.id === s.itemId);
                  if (!ci) return null;
                  const cq = (Number(s.qty) || 1) * q;
                  const cr = imsField.rentalCost(ci);
                  return { ci, name: ci.name, imsId: ci.id, qty: cq, unit: cr, total: cr * cq, sub: imsField.subcategory(ci) || "", photo: imsField.photos(ci)[0] || "" };
                }).filter(Boolean);
              }
              if (miIsKit && miComponents && miComponents.length) dD = kitClothHomeDept(item, miComponents, (x) => catToDept(imsField.category(x) || imsField.subcategory(x))) || dD;
              if (miIsKit && miComponents && miComponents.length) {
                const fullBase = baseR * q;
                const compBaseTotal = miComponents.reduce((s, cp) => s + cp.total, 0);
                const scale = fullBase > 0 ? lineRental / fullBase : 0;
                addD(dD, "rental", (fullBase - compBaseTotal) * scale);
                miComponents.forEach(cp => {
                  const compDept = catToDept(imsField.category(cp.ci) || cp.sub);
                  const compShare = cp.total * scale;
                  addD(compDept, "rental", compShare);
                  if ((compShare > 0 || (lineRental > 0 && !(cp.total > 0) && cp.qty > 0)) && compDept !== dD && deptInv[compDept]) { // ₹0 part: see above
                    deptInv[compDept].push({ name: cp.name, photo: cp.photo, qty: cp.qty, unit: cp.unit, total: Math.round(compShare), sub: cp.sub, imsId: cp.imsId, fromKit: item.name || "Item" });
                  }
                });
              } else {
                addD(dD, "rental", lineRental);
              }
              if (deptInv[dD]) deptInv[dD].push({ name: item.name || "Item", photo: imsField.photos(item)[0] || "", qty: Math.max(0, q - miReused), rentalQty: q, unit: baseR, total: Math.round(lineRental), sub: imsField.subcategory(item) || "", imsId: mi.imsId, fnIdx: fi, calc: calcParts(q, baseR, fn.fnDate, lineRental, 0), ...(miComponents && miComponents.length ? { isKit: true, components: miComponents.map(({ci, ...rest}) => ({ ...rest, total: Math.round(rest.total) })) } : {}), ...(miRecipeParts.length ? { isKit: true, recipeParts: miRecipeParts } : {}) });
            });
            // Advance the GROUP's shared frontier now that this function is done drawing against it —
            // by its own total ACTUAL demand (thisFnDemand, accumulated above from every crossFnTake
            // call its own cards/manual items made), so a function matched to 3 separate cards for the
            // same item still only ever bumps the peak by its true combined billed need, once — and
            // never by more than that.
            thisFnDemand.forEach((q, invId) => {
              const cur = frontierMap.get(invId) || 0;
              if (q > cur) frontierMap.set(invId, q);
            });
            // Florals here are the real (mandi) flowers only; the artificial flowers are our own stock and count under Inventory - the
            // tab pills, the FUNCTIONS sidebar and the P&L lines (Decor head's rule, QA RC-299, 2026-12-24). The department buckets
            // (addD) are as before: what IMS gets per department did not change.
            try { const fc = calcFnFloralSourcingCost(fn); const fl = fc.grandTotal; const art = Math.max(0, Math.min(fl, Number(fc.totalArtificial) || 0));
              florals += fl - art; byFn[fi].florals += fl - art; rental += art; byFn[fi].rental += art; byFn[fi].art += art; addD("Floral", "florals", fl); floralsArtificial += art; } catch {}
            // `genset` (used only for the Power tab's own nav-pill amount) reads gensetCostOurs —
            // OUR real cost — not gensetCost (client-billed), so the pill agrees with the Power
            // tab body it summarizes.
            // `transport`/the "Transport" nav pill now reads bd.transport.truckTotal — pure truck
            // cost — instead of bd.transportTotal, which bundles in gensetCost (what the CLIENT is
            // billed for genset, revenue with margin baked in, not a cost). That bundling made the
            // "Transport" pill disagree with the Transport tab's own summary bar (which has always
            // totalled truckTotal only — it has no genset line at all) by exactly the genset revenue
            // amount, and inflated `grand`/profit's cost side with a revenue figure. bd.gensetTotal
            // (the old "add genset to Lighting dept income" branch below this) never existed on
            // calcFunctionBreakdown's return at all — confirmed no writer anywhere in the codebase —
            // so it never once ran; removed rather than left as dead code that looks intentional.
            try { const bd = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; const truckTotal = Number(bd?.transport?.truckTotal) || 0; estTrucks += Number(bd?.transport?.trucks) || 0; if (truckTotal > 0) { transport += truckTotal; byFn[fi].transport += truckTotal; addD("Transport", "transport", truckTotal); } const gO = Number(bd?.transport?.gensetCostOurs) || 0; genset += gO; byFn[fi].genset += gO; addD("Lighting", "power", gO); } catch {}
            try {
              const tInv = dealCheckData?.trussInv;
              if (tInv) {
                const zc = fn.zoneConfig || {};
                const en = fn.enabledEls || {};
                const fnPalette = fn.fnPalette || "Custom";
                const anchors = anchorsForPalette(imsPaletteCatalogue, fnPalette);
                Object.keys(zc).forEach(zk => {
                  if (!en[zk] || !zc[zk]) return;
                  // ♻️ Repeat zone: the structure and its fabric are already standing from a prior
                  // day, but reusing them isn't truly free — someone still has to check/re-tension
                  // the rig and steam/re-hang or spot-repair the drape, rather than the ₹0 they used
                  // to drop to entirely. One flat 25% discount (billed at 75% — owner correction,
                  // 2026-11-13: was 30%/billed-at-70%, unified down to match trussDiscountedCosts'
                  // own default and every other category's Deal-Check-side Repeat rate) across
                  // truss/pillar/beam/batta (structure) AND masking/liza/curtain (fabric) — a single
                  // rate for both. The pillar/beam loadable-line listing below stays fully excluded for a
                  // repeat zone — there's nothing NEW to source/haul in for a rig that isn't moving,
                  // which is a separate question from what it costs to reuse it.
                  // TRUSS IS ALWAYS NEW (owner rule 2026-12-02: "truss hamesha new hi lagegi, reuse nahi hogi"). Only the
                  // salesperson's own Truss & Masking Repeat chip makes a zone's truss a Repeat - billed at the Repeat rate and
                  // listed marked repeat, IMS then deciding standing vs load (lib/repeatGuard). A same-named zone in the
                  // previous function (cross-function reuse) no longer counts as standing: it used to make the next function's
                  // truss Repeat-priced and, for an identical rig, drop its pillars/beams/batta from Tenting's list entirely.
                  const isRepeatManual = repeatCatFor(zc[zk], "truss");
                  const isRepeat = isRepeatManual;
                  const skipTrussPull = isRepeatManual;
                  // A manual Repeat's pillars/beams/batta are still LISTED (owner report 2026-12-02, "pratik test"), each line
                  // marked repeat (trussUse[].repeat) at ₹0 - the zone's truss is billed once, above, at the Repeat rate.
                  const listRepeatTruss = isRepeatManual;
                  const repeatFabMult = isRepeat ? 0.75 : 1;
                  const photoUrl = (fn.elSelectedPhoto || {})[zk];
                  let density = "moderate";
                  if (photoUrl) { const li = libItems.find(l => l.url === photoUrl); if (li?.dims?.drapeDensity) density = li.dims.drapeDensity; }
                  // A zone can carry more than one truss structure (row 0 = the zone's own scalar
                  // fields, plus any zc[zk].extraTrussRows added via "+ Add Truss") — sum cost per row.
                  // Fixed-venue pillar/beam discount — this IS the detailed model
                  // zoneTrussStandingDiscount was built against, so no bridging needed here (unlike
                  // calcStructCost's area-based total, where the same helper's output has to be
                  // subtracted from a completely different formula).
                  const _venueTrussHere = fixedVenueFor({ fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} }, fn.fnVenue || "")?.truss;
                  [zc[zk], ...(zc[zk].extraTrussRows || [])].forEach((row, ri) => {
                    if (isTrussFoc(row)) {
                      // FOC - left at the venue: no cost, no Tenting pull-list, no custom ceiling block. The platform's own
                      // Liza is still billed (calcZoneFabricCost gives only that for a FOC truss), as the guest price does.
                      if (ri === 0) {
                        const platFab = calcZoneFabricCost(row, tInv, anchors, row.drapeDensity || density, row.dcFabricMult) * repeatFabMult;
                        const platKg = platformLizaKg(row);
                        if (platFab > 0 && platKg > 0) {
                          truss += platFab; byFn[fi].truss += platFab; addD("Fabric", "fabric", platFab);
                          if (deptInv["Fabric"]) deptInv["Fabric"].push({ name: `Liza (${row.useNewFabric ? "New" : "Old"})`, photo: "", qty: platKg, unit: Math.round(platFab / platKg), total: Math.round(platFab), sub: `kg · ${zk} · platform`, fnIdx: fi });
                        }
                      }
                      return;
                    }
                    // Scaled by this row's own Truss Qty — calcZoneTrussPreview describes ONE truss
                    // unit; without this, raising Truss Qty above 1 in Build never reached this
                    // rollup's truss cost, the Tenting pull-list pillar/beam/batta quantities below, or
                    // (transitively) Deal Check's Truss tab total.
                    const pv = scaleTrussPreview(calcZoneTrussPreview(row, tInv), row.trussQty);
                    let rowTrussBilled = 0; // what this zone's truss is billed - its list lines below carry exactly this (fitTrussLinesToBilled)
                    if (pv?.costs?.actual) {
                      // The venue's standing-truss discount and a Repeat zone's do not stack: each part
                      // takes only the bigger of the two (trussDiscountedCosts, pricing.js) — same as
                      // the Truss tab, so the rollup and the tab agree.
                      const _detail = _venueTrussHere ? zoneTrussStandingDiscountDetail(row, tInv, _venueTrussHere) : null;
                      const netActual = trussDiscountedCosts(pv.costs, _detail, isRepeat).actual;
                      truss += netActual; byFn[fi].truss += netActual; addD("Tenting", "truss", netActual); // truss steel → Tenting
                      rowTrussBilled = netActual;
                    }
                    // Truss requirement → loadable line items grouped BY SIZE (e.g. "Truss pillar 15ft").
                    // Pushed per-zone here; the size-keyed names merge across all zones below. Still
                    // skipped for a repeat zone — nothing NEW needs sourcing/hauling for a rig that
                    // isn't moving, independent of what it costs to reuse it (handled above/below) —
                    // and skipped for an explicit 0 Truss Qty the same way: no physical truss is being
                    // built, so there is nothing for Tenting to load/haul even though the dims still
                    // drive the Liza/Curtain fabric lines pushed further below.
                    if ((!skipTrussPull || listRepeatTruss) && row.trussQty !== 0 && pv?.topology && deptInv["Tenting"]) {
                      // Real stock pieces, not the ideal pre-stock-rounding topology length — a
                      // pillar/beam named by a length no stock size can make in one piece (e.g. a
                      // 23ft beam segment when the longest in stock is 15ft) used to go straight onto
                      // this loadable list, telling Tenting to load something that doesn't exist.
                      // Same resolveBeamSegment/resolvePillarHeight resolver DCTrussTab.jsx's own
                      // Pillars/Beams tiles already use (see that file's realBeamSizeCounts comment).
                      const matInv = trussInvForMaterial(tInv, row.trussMaterial);
                      // smap: a beam set at the ground under a pillar to make up its height (resolvePillarHeight - 14 ft = 12 ft pillar
                      // + 2 ft beam). It was listed as "Truss pillar 2ft" (owner report 2026-11-18) - it is the same beam from the same
                      // beam stock, so it joins that size's "Truss beam Nft" line (one line, 8 + 1 = 9), whatever its role. It is priced
                      // inside the pillar's height at the pillar rate, so the line's total keeps both parts and its rate is their average.
                      const pmap = {}, bmap = {}, smap = {};
                      const _trMode = trussBaseArea(row).mode;
                      const _trType = [_trMode === "box" ? "Box" : _trMode === "singleU" ? "Single U" : (_trMode || ""), Number(row.trussQty) > 1 ? `×${row.trussQty}` : "", row.trussMaterial ? String(row.trussMaterial) : ""].filter(Boolean).join(" ");
                      const _trZone = zoneLabelsD?.[zk]?.label || (fn.customZones || []).find(cz => cz.id === zk)?.name || zk;
                      const trussUseOf = (q) => ({ zone: _trZone, type: _trType, qty: Number(q) || 0 });
                      (pv.topology.pillars || []).forEach(p => { (resolvePillarHeight(p.H, matInv).pieces || []).forEach(pc => { const m = pc.type === "beam" ? smap : pmap; m[pc.size] = (m[pc.size] || 0) + pc.qty; }); });
                      (pv.topology.beams || []).forEach(b => { (resolveBeamSegment(b.lengthFt, matInv).pieces || []).forEach(pc => { bmap[pc.size] = (bmap[pc.size] || 0) + pc.qty; }); });
                      // Per-piece rate = this zone's own effective ₹/RFT (cost ÷ total RFT, already
                      // material-aware via trussInvForMaterial inside calcZoneTrussPreview) × the
                      // piece's own length — e.g. a 12ft pillar at ₹20/RFT prices at ₹240 each. Used to
                      // show the "how" here, not to re-derive it — the zone's actually-billed truss
                      // cost (netActual, added to `truss` above) stays the source of truth; for a
                      // half_box zone that cost is a U/box hybrid average - so the lines are then fitted to
                      // the zone's billed truss (fitTrussLinesToBilled, below), and their sum equals it.
                      const pillarRftRateEff = pv.costs.pillarRft > 0 ? pv.costs.pillarCost / pv.costs.pillarRft : 0;
                      const beamRftRateEff = pv.costs.beamRft > 0 ? pv.costs.beamCost / pv.costs.beamRft : 0;
                      // one line per stock item and size - a ground beam joins its size's "Truss beam Nft" line (lib/studio/trussLines)
                      const _trLines = trussPieceLines({ pillars: pmap, beams: bmap, bases: smap }, pillarRftRateEff, beamRftRateEff, row.trussMaterial)
                        // fnIdx: which function this truss is in — kept per function on the merged line (byFn), so IMS Dept Ops'
                        // one-function view lists it; without it the truss read as "not in any of this function's zones" and was
                        // hidden there (owner report 2026-11-21: "haldi mai truss kyu ni aari, build mai toh hai")
                        // trussUse: which zone's truss these pieces are for and what kind it is ("Single U ×2 pole") - the merged
                        // line only said "truss structure", while the setup book names the type (owner report 2026-11-21:
                        // "inventory block mai single u double u nahi dikhara jabki pdf mai hai")
                        .map((l) => ({ ...l, photo: "", sub: "truss structure", fnIdx: fi, trussUse: [{ ...trussUseOf(l.qty), fnIdx: fi, ...(listRepeatTruss ? { repeat: true } : {}) }] }));
                      if (pv.batta?.rftWithBuffer > 0 && pv.costs.battaCost > 0) {
                        _trLines.push({ name: "Batta", photo: "", qtyUnit: "rft", qty: pv.batta.rftWithBuffer, unit: Math.round(pv.costs.battaCost / pv.batta.rftWithBuffer), total: Math.round(pv.costs.battaCost), sub: "truss structure", fnIdx: fi, trussUse: [{ ...trussUseOf(pv.batta.rftWithBuffer), fnIdx: fi, ...(listRepeatTruss ? { repeat: true } : {}) }] });
                      }
                      // The zone's lines carry what its truss is billed (QA RC-311 follow-up, 2026-12-25): a Repeat zone's pieces at the Repeat
                      // rate instead of Rs0, a venue's standing discount and a half box's U / box average taken in - so Tenting's list matches
                      // its truss income. IMS still decides a Repeat piece standing vs load from trussUse[].repeat (lib/repeatGuard), not from its Rs.
                      fitTrussLinesToBilled(_trLines, rowTrussBilled).forEach((l) => deptInv["Tenting"].push(l));
                    }
                    // Old stock first, then New (owner ask 2026-12-09) - the same per-row share the guest price bills (StudioApp fabricOverflow)
                    const fabCost = calcZoneFabricCost(row, tInv, anchors, row.drapeDensity || density, row.dcFabricMult, fabricOverflow?.[fn.fnIdx ?? fi]?.[`${zk}|${ri}`]) * repeatFabMult;
                    truss += fabCost; byFn[fi].truss += fabCost; addD("Fabric", "fabric", fabCost); // truss/masking fabric → Fabric
                    // Line items for the Fabric dept's own planning view (IMS Dept Ops) — this never
                    // ── CUSTOM CEILING ── the inventory panel picked in Build's Custom Ceiling picker (row.customCeilingItemId),
                    // with its own count (row.customCeilingQty, else one per truss - the same count Build prices). It never
                    // reached Deal Check's department lists, so the department pulling it (and IMS Dept Ops / its PDF) never
                    // saw it (owner ask 2026-10-31). Listed under the item's own department, like any inventory line; a
                    // Repeat zone's ceiling is already up, so nothing to pull - same rule as the truss pieces above.
                    if (row.customCeilingItemId && !skipTrussPull) {
                      const ceilItem = (dcInventoryCache || []).find(x => x.id === row.customCeilingItemId);
                      const ceilDept = ceilItem ? catToDept(imsField.category(ceilItem)) : null;
                      if (ceilItem && deptInv[ceilDept]) {
                        const cq = Number(row.customCeilingQty) > 0 ? Number(row.customCeilingQty) : Math.max(1, row.trussQty || 1);
                        const cu = Math.round(Number(ceilItem.price ?? ceilItem.rentalCost) || 0);
                        deptInv[ceilDept].push({ name: ceilItem.name, photo: imsField.photos(ceilItem)[0] || "", qty: cq, rentalQty: cq, unit: cu, total: cu * cq,
                          sub: imsField.subcategory(ceilItem) || "custom ceiling", imsId: ceilItem.id, fnIdx: fi, customCeilingZone: zk });
                      }
                    }
                    // ── CUSTOM MASKING ── the inventory panel(s) picked in Build's Custom Masking picker
                    // (row.customMaskingItemId whole-truss, row.mkWallMat[wallId].customItemId per-wall) —
                    // same gap as Custom Ceiling had until 2026-10-31, confirmed live 2026-11-30 (client
                    // Mayank/Shubhangi, CLI_mv0v5025): a real fabric panel picked for Stage's masking never
                    // reached a single IMS department list, truck, or PDF beyond the printed label
                    // (deptBookHtml.js). customMaskingDemandOf (customMaskingDemand.js) is the one place
                    // that reads these fields; filtered to masking/per-wall sources only here since ceiling
                    // is already pushed above (reading it again would duplicate that row).
                    if (!skipTrussPull) {
                      customMaskingDemandOf(row).filter(d => d.source !== "ceiling").forEach(({ invId, qty, source }) => {
                        const maskItem = (dcInventoryCache || []).find(x => x.id === invId);
                        const maskDept = maskItem ? catToDept(imsField.category(maskItem)) : null;
                        if (!maskItem || !deptInv[maskDept]) return;
                        const mu = Math.round(Number(maskItem.price ?? maskItem.rentalCost) || 0);
                        deptInv[maskDept].push({ name: maskItem.name, photo: imsField.photos(maskItem)[0] || "", qty, rentalQty: qty, unit: mu, total: mu * qty,
                          sub: imsField.subcategory(maskItem) || "custom masking", imsId: maskItem.id, fnIdx: fi, customMaskingZone: zk, customMaskingSource: source });
                      });
                    }
                    // existed before (addD above only ever fed a dollar total, nothing a warehouse team
                    // could actually shop/pull against). Old vs New in the name so whoever's pulling
                    // stock knows which tier this zone was billed at, straight from the salesperson's
                    // own Build toggle (row.useNewFabric) — not a guess.
                    if (deptInv["Fabric"]) {
                      const fab = calcZoneFabric(row, tInv, row.drapeDensity || density);
                      const tierLabel = row.useNewFabric ? "New" : "Old";
                      const rateFor = (oldKey, newKey, asNew = row.useNewFabric) => {
                        const oldR = Number(tInv.rates?.[oldKey]) || 0;
                        const newRaw = tInv.rates?.[newKey];
                        const newR = (newRaw === undefined || newRaw === null || newRaw === "") ? oldR : (Number(newRaw) || 0);
                        return asNew ? newR : oldR;
                      };
                      // Old stock first, then New: the qty past the colour's Old stock is its own "(New)" line at the New rate - the same
                      // split the cost above bills (fabricOverflow), so these lines add up to it.
                      const fabShare = fabricOverflow?.[fn.fnIdx ?? fi]?.[`${zk}|${ri}`];
                      const pushFab = (qty, unitLabel, name, oldKey, newKey, part) => {
                        if (!(qty > 0)) return;
                        // qty is the row's whole fabric of this kind (its own + loose) - the figure the cost bills on, so the Old/New lines add up
                        const atNewQty = row.useNewFabric ? 0 : Math.min(qty, fabricNewPart(fabShare, part, qty));
                        const line = (q, label, asNew) => {
                          if (!(q > 0)) return;
                          const unit = rateFor(oldKey, newKey, asNew) * dcFabricMultOf(row, part);
                          deptInv["Fabric"].push({ name: `${name} (${label})`, photo: "", qty: Math.round(q * 100) / 100, unit: Math.round(unit * repeatFabMult), total: Math.round(q * unit * repeatFabMult), sub: `${unitLabel} · ${zk}`, fnIdx: fi }); // fnIdx: listed in its own function's view (see the truss lines)
                        };
                        line(qty - atNewQty, tierLabel, !!row.useNewFabric);
                        line(atNewQty, "New", true);
                      };
                      // + the row's loose fabric (Build's "Loose fabric" rows, billed with it - calcZoneFabricCost), which had no line here
                      // before (browser QA 2026-12-12); a kit's cloth is in the kit's rate and stays out (looseFabricQty)
                      const looseQ = looseFabricQty(row);
                      pushFab(fab.maskingPieces + looseQ.masking, "pc", "Wall Masking", "maskingPieceRate", "maskingPieceRateNew", "masking");
                      pushFab(fab.lizaKg + looseQ.liza, "kg", "Liza Fabric", "lizaKgRate", "lizaKgRateNew", "liza");
                      pushFab(fab.curtainPieces + looseQ.curtain, "pc", "Velvet Curtains", "curtainPieceRate", "curtainPieceRateNew", "curtain");
                    }
                  });
                });
              }
            } catch {}
          });
          // Platform → rental. Owner call (2026-11-01): platform is no longer tracked via the
          // TEN-00008/TEN-00009 Fatta/Stand inventory items at all (those are being deleted) —
          // every zone's platform sqft (floorDims.L × W × plQty, only when a Height band is picked)
          // now costs off Platform Config's own stock-weighted ₹/sqft, BLENDED across all configured
          // rows regardless of material (platformAvgRatePerSqft with no material arg,
          // platformEngine.js) — a zone's TRUSS material (iron/pole/aluminium) has nothing to do with
          // which PLATFORM material (Wood/Iron) it draws from, and there's no per-booking signal for
          // the latter (confirmed bug closed 2026-11-05: this used to key the rate off the zone's
          // truss material, so a Pole/Aluminium zone's platform never resolved to any real stock
          // bucket). One row total, not per material — there's only one blended pool now.
          try {
            const sqftByFn = {};
            const venueByFn = {};
            // each zone's platform floor, per function - the IMS line's "how?" (which zone, its size, sqft × rate)
            const partsByFn = {};
            fns.forEach((fn, fnIdx) => {
              if (!fn?.zoneConfig || !fn?.enabledEls) return;
              venueByFn[fnIdx] = fn.fnVenue || "";
              Object.keys(fn.enabledEls).filter(k => fn.enabledEls[k]).forEach(zk => {
                const zc = fn.zoneConfig[zk]; if (!zc) return;
                const zoneLbl = zoneLabelsD?.[zk]?.label || (fn.customZones || []).find(cz => cz.id === zk)?.name || zk;
                const rowsP = [{ plH: zc.plH, plHft: zc.plHft ?? null, floorDims: zc.floorDims || {}, plQty: zc.plQty, platformFoc: zc.platformFoc }, ...(zc.extraPlatformRows || [])];
                rowsP.forEach((row, rIdx) => {
                  if (!row.plH || isPlatformFoc(row)) return; // FOC floor: already laid at the venue
                  const L = Number(row.floorDims?.L) || 0, W = Number(row.floorDims?.W) || 0;
                  if (L <= 0 || W <= 0) return;
                  const qty = Math.max(1, Math.round(Number(row.plQty) || 1));
                  const sqft = L * W * qty;
                  sqftByFn[fnIdx] = (sqftByFn[fnIdx] || 0) + sqft;
                  // floorL/floorW/copies: the real numbers, alongside the pre-existing formatted `dims`
                  // string — platformEngine.js's platformFloorsFromParts reads these to attempt a real
                  // geometric tiling of the actual floor, not just match its sqft (billing is untouched;
                  // this is a physical-pieces display only, the same invariant as `dims` always was).
                  // repeat: the zone's Platform chip is on Repeat - the floor is already laid at the venue; IMS lists it as standing,
                  // not to load (site audit 2026-11-27). Billing is untouched.
                  (partsByFn[fnIdx] ||= []).push({ zone: rowsP.length > 1 ? `${zoneLbl} · floor ${rIdx + 1}` : zoneLbl, fn: fns.length > 1 ? (fn.fnType || "") : "", fnIdx, dims: `${L} × ${W}${qty > 1 ? ` ×${qty}` : ""}`, floorL: L, floorW: W, copies: qty, plH: row.plH, plHft: row.plHft ?? null, qty: Math.round(sqft * 100) / 100, ...(repeatCatFor(zc, "platform") ? { repeat: true } : {}) });
                });
              });
            });
            const rate = platformAvgRatePerSqft(dealCheckData?.trussInv);
            const fvCfgForPlatform = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
            // Platform Config's riser mapping (height -> real item + which side it stands on) -
            // read once, same object every function reads, so they can never see two different
            // mappings mid-rollup (lib/ims/platformRisers.js).
            const riserCfg = platformRisersOf(dealCheckData?.trussInv);
            Object.entries(sqftByFn).forEach(([fnIdx, sqft]) => {
              // Fixed-venue standing platform sqft nets off this function's own platform cost — same
              // "min(needed, standing) × discount%" rule the Truss tab's own standing pillar/beam
              // discount uses (zoneTrussStandingDiscountDetail's header comment), pooled per function
              // since Platform's own internal cost already is (see the comment above).
              const venueTrussHere = fixedVenueFor(fvCfgForPlatform, venueByFn[fnIdx] || "")?.truss;
              const discount = platformStandingDiscount(sqft, rate, venueTrussHere);
              const pc = Math.max(0, Math.round(sqft * rate) - discount);
              rental += pc; if (byFn[fnIdx]) byFn[fnIdx].rental += pc; addD("Tenting", "rental", pc);
              // One line per function, carrying its fnIdx (they merge into one "Platform" line with a per-function share, byFn) and its
              // zones as parts - a platform used to go as one event-wide line, so IMS Dept Ops' one-function view never listed it and the
              // All-functions date columns put it under "Other" (owner ask 2026-11-21: "a zone with a platform and no truss might not be
              // reflecting correctly"); same as the truss lines (commit 016e68c8).
              if (deptInv["Tenting"] && sqft > 0) {
                const parts = (partsByFn[fnIdx] || []).map(p => ({ ...p, rate: Math.round(rate), total: Math.round(p.qty * rate) }));
                // (a fixed venue's standing-platform discount shows as the line's "≠ rate × qty" note)
                deptInv["Tenting"].push({ name: "Platform", photo: "", qtyUnit: "sqft", qty: Math.round(sqft * 100) / 100, unit: Math.round(rate), total: pc, sub: "platform structure (blended Wood+Iron rate)", fnIdx: Number(fnIdx), parts });
                // Risers (Chhota box / Stand) under these floors - a real inventory item once an
                // admin has mapped this exact height in Platform Config → 🪜 Risers, reserved and
                // stock-checked like any other item, but still ₹0 to the CLIENT (achieved here by
                // simply never adding its qty into `rental`/`addD` - the Platform sqft line above
                // already carries the whole cost, owner call 2026-12-02/03). A height with nothing
                // mapped yet falls back to the old, unbilled, unreserved count-only line, so this
                // ships with no visible change until an admin actually sets the mapping.
                const fi = Number(fnIdx);
                // trussInv (2026-12-03 fix): couples the stand/riser count to the real board layout
                // (platformSupportCount's own fix) instead of its geometry-only guess - a real,
                // reproducible undercount on an awkward floor like 40×16 otherwise (owner investigation).
                const { mapped: riserItems } = riserDemandOfParts(partsByFn[fnIdx], riserCfg, dcInventoryCache, { trussInv: dealCheckData?.trussInv });
                // The UNMAPPED gap alone is recomputed with skipRepeat so a Repeat floor's count never
                // grows on this line while nothing is mapped yet - riserDemandOfParts' own default now
                // deliberately widens Repeat INTO reservation for a MAPPED item (owner call, see the
                // module's own header), but this fallback line is supposed to be byte-for-byte the old
                // generic count, which always skipped Repeat (regression review 2026-12-03: an unmapped
                // height on a Repeat platform was a silent "ships with a visible change" miss).
                const { unmapped: riserGap } = riserDemandOfParts(partsByFn[fnIdx], riserCfg, dcInventoryCache, { skipRepeat: true, trussInv: dealCheckData?.trussInv });
                riserItems.forEach(({ invId, qty, parts: rParts }) => {
                  const rItem = dcInventoryCache.find(x => x.id === invId);
                  if (!rItem) return; // mapped to an item no longer in inventory - same as unmapped, nothing to push
                  const rDept = (deptInv[catToDept(imsField.category(rItem))] ? catToDept(imsField.category(rItem)) : "Tenting");
                  if (!deptInv[rDept]) return;
                  const fnHere = fns[fi];
                  const avail = combineAvailability(Number(rItem?.qty ?? rItem?.qtyOwned) || 0, dcAvailable(rItem, null, fi), availableAtVenue(fvCfgForPlatform, fnHere?.fnVenue, rItem), dcOverlap(rItem, fi, fnHere?.fnVenue, fvCfgForPlatform));
                  const shortQty = Math.max(0, qty - avail);
                  deptInv[rDept].push({ name: rItem.name, photo: imsField.photos(rItem)[0] || "", qtyUnit: "pc", qty, rentalQty: qty, unit: 0, total: 0, sub: PLATFORM_RISER_SUB, imsId: rItem.id, fnIdx: fi, platformRiser: true, parts: rParts, ...(shortQty > 0 ? { shortQty, shortCost: 0, outOfStock: !canFulfillShortfall(rItem, fnHere?.fnDate) } : {}) });
                });
                if (riserGap.qty > 0) deptInv["Tenting"].push({ name: PLATFORM_SUPPORT_NAME, photo: "", qtyUnit: "pc", qty: riserGap.qty, unit: 0, total: 0, sub: LEGACY_PLATFORM_SUPPORT_SUB, fnIdx: fi, platformRiser: true, riserUnmapped: true, unmappedHeightsFt: riserGap.heightsFt, parts: riserGap.parts });
              }
            });
          } catch {}
          try {
            const carpetMarkup = dealCheckData?.carpetFreshMarkup ?? 40;
            const sFloorUsed = {}; // Acrylic / Flex floor: what this deal's earlier floors already took, per function + item
            fns.forEach((fn, fi) => {
              const zc = fn.zoneConfig || {};
              const en = fn.enabledEls || {};
              const picks = dcCarpetPick[fi] || {};
              Object.keys(zc).forEach(zk => {
                if (!en[zk] || !zc[zk]) return; // each platform row checks its own carpet below
                // ═══ CARPET COST — the picked IMS carpet's own rental, else the Build material ═══
                // (Updated 2026-10-20: a picked carpet now costs its own rental — see below. The
                // history that follows is why the Build material is still the fallback.)
                // The zone already carries a carpet material (zc.cpT, e.g. "Carpet Old · ₹5/sqft")
                // and Build charges area × that rate. Deal Check used to ignore it and cost from
                // whichever IMS carpet was picked, at that item's own rental — ₹400/sqft against
                // Build's ₹5. On a 384 sqft floor that is ₹1,920 quoted against ₹16,800+ costed, so
                // margin collapsed on any zone with carpet.
                // Worse, with NO pick it returned early and carpet cost nothing at all.
                // The IMS pick still matters — it says WHICH carpet ops should pull, and drives the
                // stock/availability checks — but the money now comes from the same place the quote
                // does, so the two agree.
                const zcz = zc[zk];
                // Every platform row of the zone, not just its own floor: a zone can carry extra
                // platforms ("+ Add Platform", zcz.extraPlatformRows), each with its own floor and
                // carpet. Build's quote (calcStructCost's platformRows) charges them all; this only
                // read row 0, so a stage's second 40x55 platform carpet cost nothing and never
                // reached IMS. Row 0 uses Deal Check's carpet pick (picks[zk]) or Build's cpInvId;
                // an extra row its own cpInvId.
                const rows = [{ ...zcz, _pick: zcz.cpInvId ?? picks[zk] ?? null }, ...((zcz.extraPlatformRows || []).map(r => ({ ...r, _pick: r?.cpInvId ?? null })))];
                const zoneLbl = zoneLabelsD?.[zk]?.label || (fn.customZones || []).find(cz => cz.id === zk)?.name || zk;
                rows.forEach((row, rIdx) => {
                  if (!row || !row.cpT || row.cpT === CARPET_OFF) return;
                  const fd = row.floorDims || {}; // no truss-dims fallback — see calcStructCost's own comment (StudioApp.jsx)
                  // floorSqftOf: the 10 ft roll x Qty - the same sqft the Planning carpet plan (carpetPlan.floorSqftOf), the
                  // bill and the stock check use; IMS pairs this line with its plan floor by exactly this figure
                  const area = floorSqftOf(row);
                  if (!(area > 0)) return;
                  const carpetItem = row._pick ? dcInventoryCache.find(x => x.id === row._pick) : null;
                  // Ambria's own cost: a specific carpet picked from IMS costs ITS rental per sqft
                  // (what that carpet actually costs us — e.g. ₹4); with no pick (or a pick with no
                  // rental set) it falls back to the Build material's rate. The guest quote is
                  // untouched — it always bills the Build material (calcStructCost).
                  const cpInfo = carpetPricingFor(row.cpT, imsCarpetMaterials);
                  const itemRate = carpetItem ? imsField.rentalCost(carpetItem) : 0;
                  const cRate = itemRate > 0 ? itemRate : (cpInfo.rate || 0);
                  const cc = area * cRate;
                  // Acrylic / Flex floor (owner ask 2026-12-04, lib/ims/structureFloor.js): a Structure item, not carpet.
                  // Same cost as before (cc, untouched) - only its department and its ops line change: Acrylic in 8×4
                  // sheets, Flex in sqft, against the Structure item mapped in Platform Config (none mapped: named by
                  // the material, nothing reserved). Replaces the 2026-12-02 rule that left a Flex floor off the list.
                  // Listed even at ₹0 (a material with no rate): the sheets are still reserved, so ops must see them.
                  const sFloor = structureFloorOfRow(row, imsCarpetMaterials);
                  if (sFloor) {
                    if (cc > 0) { rental += cc; byFn[fi].rental += cc; addD("Structure", "rental", cc); }
                    const sInvId = structureFloorItemsOf(dealCheckData?.trussInv)[sFloor.kind];
                    const sItem = sInvId ? dcInventoryCache.find(x => x.id === sInvId) : null;
                    // Stock check, like a riser: free on this date at this venue, less what this deal's earlier floors took.
                    let sShort = null;
                    if (sItem) {
                      const sFv = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                      const sKey = `${fi}|${sItem.id}`;
                      const sAvail = combineAvailability(Number(sItem?.qty ?? sItem?.qtyOwned) || 0, dcAvailable(sItem, null, fi), availableAtVenue(sFv, fn.fnVenue, sItem), dcOverlap(sItem, fi, fn.fnVenue, sFv)) - (sFloorUsed[sKey] || 0);
                      sFloorUsed[sKey] = (sFloorUsed[sKey] || 0) + sFloor.qty;
                      const sq = Math.max(0, sFloor.qty - Math.max(0, sAvail));
                      if (sq > 0) sShort = { shortQty: sq, shortCost: 0, outOfStock: !canFulfillShortfall(sItem, fn.fnDate) };
                    }
                    if (deptInv["Structure"]) deptInv["Structure"].push({
                      ...(sShort || {}),
                      name: sItem?.name || (sFloor.kind === "acrylic" ? `${cpInfo.label || "Acrylic"} sheet 8×4` : (cpInfo.label || "Flex")),
                      photo: sItem ? imsField.photos(sItem)[0] || "" : "",
                      qty: sFloor.qty, rentalQty: sFloor.qty, qtyUnit: sFloor.unit,
                      // unit unrounded: unit × qty must equal the total exactly, else Dept Ops flags the line "≠"
                      unit: sFloor.qty > 0 ? cc / sFloor.qty : 0, total: Math.round(cc),
                      parts: [{ zone: rows.length > 1 ? `${zoneLbl} · floor ${rIdx + 1}` : zoneLbl, fn: fns.length > 1 ? (fn.fnType || "") : "", fnIdx: fi, dims: `${sFloor.L} × ${sFloor.W}${sFloor.n > 1 ? ` × ${sFloor.n}` : ""}`, qty: sFloor.qty, rate: sFloor.qty > 0 ? Math.round(cc / sFloor.qty) : 0, total: Math.round(cc), ...(repeatCatFor(zcz, "platform") ? { repeat: true } : {}) }],
                      sub: sFloor.kind === "acrylic" ? "acrylic floor · 8×4 sheets" : "flex floor",
                      imsId: sItem?.id,
                      fnIdx: fi,
                    });
                    return;
                  }
                  if (!(cc > 0)) return;
                  rental += cc; byFn[fi].rental += cc;
                  addD("Tenting", "rental", cc);
                  if (deptInv["Tenting"]) deptInv["Tenting"].push({
                    name: carpetItem?.name || cpInfo.label || "Carpet",
                    // A stock carpet's own photo, else - only for a Carpet New floor - the one uploaded in Build. A zone
                    // switched away from Carpet New to another material keeps cpPhoto set (Build never clears it), so
                    // using it unconditionally would show a stale photo for a material that was never meant to carry one.
                    photo: carpetItem ? imsField.photos(carpetItem)[0] || "" : (/new/i.test(cpInfo.label || "") ? row.cpPhoto || "" : ""),
                    qty: Math.round(area), unit: cRate, total: Math.round(cc), qtyUnit: "sqft",
                    // Where these sqft come from, for IMS's "how?" on the merged line.
                    parts: [{ zone: rows.length > 1 ? `${zoneLbl} · floor ${rIdx + 1}` : zoneLbl, fn: fns.length > 1 ? (fn.fnType || "") : "", fnIdx: fi, dims: `${Number(fd.L) || Number(fd.S) || 0} × ${Number(fd.W) || Number(fd.S) || 0}`, qty: Math.round(area), rate: cRate, total: Math.round(cc), ...(repeatCatFor(zcz, "platform") ? { repeat: true } : {}) }],
                    sub: carpetItem ? imsField.subcategory(carpetItem) || "carpet" : "carpet",
                    imsId: carpetItem?.id,
                    fnIdx: fi, // listed in its own function's view in IMS (see the truss lines)
                  });
                });
              });
            });
          } catch {}
          // Print jobs (zc[zk].prints — Flex/Vinyl/Sunboard etc, StudioBuild.jsx's Print tile). Own
          // try block, no tInv gating (unlike the truss block above) since print pricing doesn't
          // depend on truss inventory. Build's Live Estimate, Summary, and every export all read
          // calcStructCost's own .print (via structRates.printMaterials) — but dcCostRollup computes
          // its own cost engine from scratch rather than calling calcStructCost, so it never priced
          // print at all: clientRevenue (quote, via calcFunctionCost → calcStructCost) charged for
          // it, while `base`/`grand` (cost, margin) silently treated it as free.
          // A print job IS a buying action (a vendor prints the flex/vinyl/sunboard, it's not pulled
          // from truss stock), so it's costed into `printCost` → folded into `buyTotal` below, and
          // shown as its own line in the Buying tab — not buried inside the Truss cost bucket where
          // nothing ever surfaced it as a line item.
          try {
            // Routed through printJobsForFn (regression review, 2026-11-13) rather than its own
            // from-scratch area×rate×qty sum: that bypassed printJobsForFn's Repeat/Fixed-Venue 25%
            // discount entirely, so a Repeat zone's print showed discounted in the Buying tab/its
            // pill (printJobsForFn, read there) but FULL rate here — which feeds byFn[].buying,
            // buyTotal, margin, and this same Dept Ops "🖨 Print / signage" line. Two numbers for the
            // same print job disagreeing is exactly what this block's own comment above says must
            // never happen (it already explains the clientRevenue-vs-cost gap this block was added to
            // close) — grouping printJobsForFn's output back by zoneKey keeps that one guarantee.
            fns.forEach((fn, fi) => {
              const jobsByZone = {};
              printJobsForFn(fn).forEach(pj => {
                if (!jobsByZone[pj.zoneKey]) jobsByZone[pj.zoneKey] = [];
                jobsByZone[pj.zoneKey].push(pj);
              });
              Object.values(jobsByZone).forEach(jobs => {
                const pc = jobs.reduce((sum, pj) => sum + pj.total, 0);
                if (pc > 0) {
                  printCost += pc; byFn[fi].buying += pc;
                  addD("Structure", "buying", pc);
                  if (deptInv["Structure"]) deptInv["Structure"].push({ name: "🖨 Print / signage", photo: "", qty: jobs.length, unit: 0, total: Math.round(pc), sub: "print", prodOrBuy: "buying", fnIdx: fi });
                }
              });
            });
          } catch {}
          // Merge duplicate inventory lines (same item across zones) into ONE line with summed qty +
          // total — Dept Ops shows combined totals, not zone-wise rows.
          DEPTS.forEach(dn => {
            const seen = {}, merged = [];
            (deptInv[dn] || []).forEach(it => {
              // prodOrBuy in the key too — a Production/Buying item can reference the SAME imsId as
              // a genuinely rented item (CustomItemModal now requires a real inventory match), and
              // those are different transactions (make/buy new vs. reserve the stocked one) that
              // must never blend into one merged line. foc too, for the same reason: a FOC row and an
              // ordinary row of the same item (a different zone/function) are a different transaction
              // (nothing billed/blocked vs. a real reservation) — merging them under whichever row
              // happened to be seen first would wrongly stamp the whole combined qty with one row's
              // foc value, telling ops to either load billed stock or leave blocked stock at the venue.
              // fromKit too (owner report 2026-11-15): a part of another department's kit (Pillar Candle of the 3D candle wall) and the
              // same item placed loose (Pillar Candle on a table) are two lines - merged, the loose ones read "part of" the kit and the qty doubled.
              // With no imsId (Carpet New bought fresh, an unmatched custom item…) there is no real stock
              // identity tying two rows together — only the name says so, and two floors can share a name
              // ("Carpet New") while being two different colours (Build's per-floor cpPhoto/c.photo). Folding
              // the photo into the key here too keeps those apart instead of silently keeping whichever row
              // was seen first and summing the other's qty under its photo. An imsId'd row is the same real
              // stock item regardless of which zone's photo happened to be attached, so it is left out of the
              // key there, same as before.
              const key = (it.name || "") + "|" + (it.sub || "") + "|" + (it.imsId || "") + "|" + (it.prodOrBuy || "") + "|" + (it.foc ? "foc" : "") + "|" + String(it.fromKit || "").trim().toLowerCase() + (it.imsId ? "" : "|" + (it.photo || ""));
              // rentalQty: the raw per-function qty this line was actually billed against, summed
              // straight across every function with NO cross-function dedup — unlike `qty` ("to
              // load"), which nets out the same physical units a sibling function already reuses.
              // Falls back to `qty` for push sites that never claimed a cross-fn reuse credit (truss,
              // platform, print, custom items) — there, to-load and rental-basis are identical anyway.
              const rq = it.rentalQty != null ? it.rentalQty : (it.qty || 0);
              if (seen[key]) {
                seen[key].qty += (it.qty || 0); seen[key].rentalQty += rq; seen[key].total += (it.total || 0);
                // a Repeat zone's truss pieces come in at ₹0 (listed, billed once at the Repeat rate): a fresh zone's rate wins the line's rate
                if (!(Number(seen[key].unit) > 0) && Number(it.unit) > 0) seen[key].unit = it.unit;
                if (it.shortQty) { seen[key].shortQty = (seen[key].shortQty || 0) + it.shortQty; seen[key].shortCost = (seen[key].shortCost || 0) + (it.shortCost || 0); }
                if (it.calc) seen[key].calc = addCalc(seen[key].calc, it.calc);
                if (Array.isArray(it.parts)) seen[key].parts = [...(seen[key].parts || []), ...it.parts];
                if (Array.isArray(it.trussUse)) seen[key].trussUse = [...(seen[key].trussUse || []), ...it.trussUse];
                if (Array.isArray(it.components)) { // merge kit sub-elements too (same kit across zones)
                  const base = seen[key].components || (seen[key].components = []);
                  it.components.forEach(cp => {
                    const ck2 = (cp.name || "") + "|" + (cp.imsId || "");
                    const ex = base.find(b => ((b.name || "") + "|" + (b.imsId || "")) === ck2);
                    if (ex) { ex.qty += (cp.qty || 0); ex.total += (cp.total || 0); if (cp.shortQty) ex.shortQty = Math.min(ex.qty, Math.round(((ex.shortQty || 0) + cp.shortQty) * 100) / 100); } else base.push({ ...cp });
                  });
                }
              }
              else { seen[key] = { ...it, rentalQty: rq, calc: it.calc ? addCalc(null, it.calc) : undefined, components: Array.isArray(it.components) ? it.components.map(c => ({ ...c })) : undefined, parts: Array.isArray(it.parts) ? [...it.parts] : undefined, trussUse: Array.isArray(it.trussUse) ? [...it.trussUse] : undefined }; merged.push(seen[key]); }
              // Per-function truth, kept alongside the merged line — Dept Ops' own scoped-to-one-
              // function view used to ESTIMATE a function's share by scaling the merged total
              // proportionally to its qty (qty ÷ merged qty), which only happens to be right when
              // every function in the group pays the same per-unit rate. The whole point of cross-
              // function reuse billing a later function's repeat-discounted units differently from
              // the first function's full-rate units is that they DON'T — two functions needing the
              // identical qty would both show qty÷qty = 100% share and so both display the FULL
              // merged total as if it were theirs alone. Reading the real per-function total back out
              // here instead removes the guesswork. Not set for lines with no fnIdx (truss/fabric/
              // platform/print/custom items) — those never claim cross-fn reuse credit in the first
              // place, so the proportional estimate is exact for them and needs no override.
              if (it.fnIdx != null) {
                const bf = seen[key].byFn || (seen[key].byFn = {});
                const cur = bf[it.fnIdx] || (bf[it.fnIdx] = { qty: 0, rentalQty: 0, total: 0 });
                cur.qty += (it.qty || 0); cur.rentalQty += rq; cur.total += (it.total || 0);
                if (it.calc) cur.calc = addCalc(cur.calc, it.calc);
              }
            });
            deptInv[dn] = merged;
          });
          // Manpower — full booking-level day-wise computation (mirrors Manpower tab)
          try {
            const dihariSchemes = dealCheckData?.dihariSchemes || {};
            const defaultWindowsByPhase = dealCheckData?.defaultWindowsByPhase || {};
            const labourTiers = dealCheckData?.labourTiers || {};
            const venueMinLabour = dealCheckData?.venueMinLabour || {};
            const defaultMinLabour = dealCheckData?.defaultMinLabour || 4;
            const eventTypeMultipliers = dealCheckData?.eventTypeMultipliers || { outdoor_budgeted:1.0 };
            const eventTimingMultipliers = dealCheckData?.eventTimingMultipliers || {};
            const heavyElementRanges = dealCheckData?.heavyElementRanges || [];
            const fabricBangaliRanges = dealCheckData?.fabricBangaliRanges || [];
            const trussLabourRanges = dealCheckData?.trussLabourRanges || [];
            const flowerPatternsMP = dealCheckData?.flowerPatterns || [];
            const electricianProdMP = dealCheckData?.electricianProductivity || {};
            const seasonMapMP = dealCheckData?.seasonMap || {};
            // Heavy Saya (King's-season, per-role pressure factor) — MUST match DCManpowerTab's
            // heavySayaMultFor exactly, else a King's date bumps crew in the tab but not here. This
            // rollup previously had NO such wrap at all for Flowerists/Electricians/Fabric Bangali/
            // Truss Labour/tier-2 types (only Labours read a King's flag, and via the OLD flat
            // sayaMultiplier below rather than this per-type config) — every other role's headcount
            // silently ignored a King's date entirely, undercounting the bottom-bar Manpower total
            // relative to the tab whenever one of those roles' pressure factor exceeded 1.
            const situMultCap = dealCheckData?.situationalMultiplierCap || 1.8;
            const sitMultsMP = dealCheckData?.situationalMultipliers || SIT_MULT_DEFAULTS;
            const heavySayaMultFor = (fn, type) => sharedHeavySayaMultFor(fn, type, seasonMapMP, sitMultsMP, dealCheckData?.datePricing);
            // Supervisors removed entirely 2026-10-27 (owner ask) — never costed, never shown, here
            // or in the Manpower tab / IMS Dept Ops' Manpower plan. See DCManpowerTab.jsx's matching
            // filter for the full note.
            const labourTypes = Object.keys(dihariSchemes).filter((t) => t !== "Supervisors");
            if (labourTypes.length && fns.length) {
              // Rate per type MUST match the Manpower tab exactly (else the bottom bar diverges from the tab):
              // fixed Manpower-Contractor vendors matched by labourType (storedRate), else the house rate.
              const vendorsMP = (dealCheckData?.vendors || []).filter(v => v && v.active && v.type === "Manpower Contractor" && v.isFixed && v.labourType && Number(v?.storedRate?.amount) > 0);
              const rateByType = {};
              labourTypes.forEach(t => { const matches = vendorsMP.filter(v => v.labourType === t); rateByType[t] = matches.length > 0 ? Math.round(matches.reduce((s, v) => s + Number(v.storedRate.amount || 0), 0) / matches.length) : Number(dihariSchemes[t]?.rate || 0); });
              mpRateByType = rateByType;
              // MUST match DCManpowerTab.jsx's shiftToTiming/sizeFromMode exactly (else the bottom
              // bar and the tab derive different sizeKeys off the same element and disagree on
              // recipe unitsPerFlowerist/unitsPerElectrician). The previous copies here diverged:
              // shiftToTiming returned morning/evening/day instead of brunch/lunch/sundowner/dinner,
              // and sizeFromMode returned the raw lowercase size string instead of small/big/medium
              // for an "smb" item — so `sizes["b"]` missed and silently fell back to `sizes.medium`.
              const shiftToTiming = (shift) => {
                const s = String(shift||"").toLowerCase();
                if (s.includes("morning") || s.includes("brunch")) return "brunch";
                if (s.includes("lunch")) return "lunch";
                if (s.includes("sundowner")) return "sundowner";
                if (s.includes("night")) return "dinner";
                return "dinner";
              };
              const sizeFromMode = (inhouseMode, elSize) => {
                if (inhouseMode === "smb") {
                  const s = (elSize || "M").toUpperCase();
                  if (s === "S") return "small";
                  if (s === "B") return "big";
                  return "medium";
                }
                return "medium";
              };
              // Same resolution as DCManpowerTab.jsx's walkFnElements (MUST match — this bottom-bar
              // Manpower figure and the tab's own numbers are supposed to agree, and didn't: an
              // exact-only rate-card name match dropped anything IMS-inventory-sourced (el.invId —
              // the normal path for anything added via "+ Add element" today) or recipe-only
              // (el.patternId), silently undercounting crew for most of a real build. This copy was
              // ALSO missing the tab's loose florals-name fallback (dropping elements the tab counts)
              // and used a looser qty gate (`el.qty || el.count || 1`, defaulting missing/zero qty to
              // 1) instead of the tab's `el.qty || 0` + skip — both directions of drift.
              const walkFn = (fn0, cb) => {
                const fn = fn0 === fns[truckExtraFnIdx(fns)] ? withTruckExtraZone(fn0, dcTruckExtraEls, fn0) : fn0; // the "how" traces see the truck items too
                const en = fn.enabledEls || {};
                const ze = fn.zoneElements || {};
                Object.keys(en).forEach(zk => { if (!en[zk]) return; (ze[zk]||[]).forEach(el => {
                  // An element's identity for manpower purposes comes ONLY from live IMS — el.invId
                  // (Inventory) or el.patternId (a pure flower-recipe element). No Rate-Card name-
                  // match fallback: Rate Card's own `.sub` is a separate, older vocabulary that
                  // doesn't track IMS's live Sub-Categories master.
                  const qty = el.qty || 0;
                  if (qty <= 0) return;
                  if (el.foc) return; // left at the venue — no crew needed (MUST match manpowerCount.js's shared walkFnElements)
                  if (el.invId) {
                    const invItem = (dcInventoryCache || []).find(i => i.id === el.invId);
                    if (invItem) {
                      // A kit's components each carry their OWN cat/sub — a stage kit built from
                      // carpentry/paint/fabric sub-parts used to count entirely under whatever the
                      // kit itself is filed as. walkKitUnits (same node-walker Transport/Florals
                      // already use) visits the kit's own node plus every component, so each feeds
                      // crew-hours into its own bucket instead of one — MUST match DCManpowerTab's
                      // own walkFnElements, which already had this; this copy never did, so Carpenters/
                      // Painters (tier-2 sub-category types, the common home for kit components) came
                      // in lower here than the tab whenever a kit had carpentry/paint sub-parts.
                      if (Array.isArray(invItem.subItems) && invItem.subItems.length > 0) {
                        walkKitUnits(invItem, qty, dcInventoryCache, el.kitOverrides, (node, nodeQty) => {
                          cb({ rc: { name: node.name, cat: node.cat || node.category || "", sub: node.subCat || node.subcategory || "" }, el, qty: nodeQty, zk });
                        });
                      } else {
                        cb({ rc: { name: invItem.name, cat: invItem.cat || invItem.category || "", sub: invItem.subCat || invItem.subcategory || "" }, el, qty, zk });
                      }
                      return;
                    }
                  }
                  if (el.patternId) cb({ rc: { name: el.name || "", cat: "florals", sub: "" }, el, qty, zk });
                }); });
              };
              // "Repeat" model (ANY venue): a repeat zone reuses an existing setup → no build labour, so we
              // drop repeat zones from the computation. Then, ONLY at configured fixed venues, FLOOR each crew
              // type at the venue's fixed crew (max(fixedCrew[type], computed-over-fresh-zones)). Non-fixed
              // venues have no configured floor → just the computed crew over the fresh (non-repeat) zones.
              const fvCfgMP = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
              // Per category, not only the zone toggle: a repeated Elements or Truss & Masking chip drops
              // just that part's crew (freshFnForManpower, lib/studio/pricing.js — shared with the tab).
              // ...and the first function also carries the items added on the trucks (withTruckExtraZone).
              const freshFnMP = (fn) => { const src = fn?.__mpSrc || fn; const f = freshFnForManpower(fn); return src === fns[truckExtraFnIdx(fns)] ? withTruckExtraZone(f, dcTruckExtraEls, src) : f; };
              const fixedCrewFloor = (fv, type) => { const c = fv.fixedCrew || {}; if (c[type] != null && c[type] !== "") return Number(c[type]) || 0; if (type === "Labours") return Number(fv.minLabour) || 0; return 0; };
              // ═══ Shared manpower count engine (src/lib/studio/manpowerCount.js) ═══
              // Used to be a hand-rolled copy here, a near-identical one in DCManpowerTab.jsx
              // (calcPeopleXxx/calcPeopleForType), and a THIRD, already-stale one in StudioApp.jsx's
              // manpowerPlanForBooking — three implementations of "how many of this crew type does
              // this function need" that drifted apart repeatedly (every comment above this used to
              // read "MUST match DCManpowerTab.calcPeopleXxx exactly"). The exact bug that forced this
              // extraction: the usage-mode Labours floor compared a function's own need against the
              // WHOLE BOOKING's combined usage instead of its own share, confirmed live inflating
              // every function (even a 20-minute puja) to the busiest day's entire crew count. All
              // three sites now call the one engine, so the number can't drift again — only the
              // "how" trace stays per-file, since DCManpowerTab's technical breakdown and IMS Dept
              // Ops' plain-language one are deliberately different presentations for different
              // readers, not duplicate computation.
              const mpCtxFor = (fn) => ({
                dcInventoryCache, flowerPatterns: flowerPatternsMP, electricianProd: electricianProdMP,
                labourTiers, eventTypeMultipliers, eventTimingMultipliers, dcMpIncludeMinusOne,
                seasonMap: seasonMapMP, sitMults: sitMultsMP, situMultCap, datePricing: dealCheckData?.datePricing,
                venueDumping: dealCheckData?.venueDumping || {}, fixedVenues: dealCheckData?.fixedVenues || [],
                venueParents: dealCheckData?.venueParents || {}, heavyElementRanges,
                cardsForFn: (dcCards || {})[fns.indexOf(fn?.__mpSrc || fn)], inventory: dealCheckData?.inventory || [],
                trussInv: dealCheckData?.trussInv, fabricBangaliRanges,
                fabricRftPerWorker: Number(dealCheckData?.fabricRftPerWorker) || 100, trussLabourRanges,
                categoryDepartments: dealCheckData?.categoryDepartments || {}, // Labours' department split (manpowerCount makeSubcatDept)
              });
              const calcPplRaw = (fn, type) => computePeopleRaw(fn, type, mpCtxFor(fn));
              const calcPpl = (fn, type) => computePeople(fn, type, mpCtxFor(fn));
              // Per-function calculation trace (the "how" for each day) — mirrors manpowerPlanForBooking's
              // trace shapes so Dept Ops' renderMpTrace can show each day's own bifurcation table.
              // Shared by the Truss Labour and Fabric Bangali traces below — both derive crew from
              // a zone's truss shape, and dept heads asked to see that shape/size/masking alongside
              // the pillar or sqft numbers instead of just a bare zone name.
              const zoneShapeMeta = (z, config, spanFt) => {
                const cfgLabel = config === "u_only" ? "U Truss" : config === "half_box" ? "Half Box" : "Full Box";
                const dL = Number(z.dims?.L) || 0, dW = Number(z.dims?.W) || 0, dH = Number(z.dims?.H) || 0;
                const dims = config === "full_box"
                  ? `${dL}×${dW}${dH ? "×" + dH : ""} ft`
                  : `${Math.round((spanFt || dL || dW) * 100) / 100} ft span${dH ? ` × ${dH} ft high` : ""}`;
                const mw = z.mkWalls || {};
                let masking = null;
                if (z.mkOn) {
                  const walls = config === "u_only" ? (mw.back ? ["back"] : []) : [mw.back && "back", mw.left && "left", mw.right && "right"].filter(Boolean);
                  if (walls.length) masking = `Masking: ${walls.join(", ")}`;
                }
                return { shape: cfgLabel, dims, masking: masking || "No masking" };
              };
              const traceOf = (fn, type) => {
                if (type === "Flowerists") {
                  const agg = {}; walkFn(fn, ({ rc, el, qty }) => {
                    if (String(rc.cat || "").toLowerCase() !== "florals") return;
                    // Same patternId-first / matchFlowerPattern resolution as calcPpl above — this
                    // "how" trace must explain the same number, not a differently-resolved one.
                    let pattern = el.patternId ? flowerPatternsMP.find(p => p.id === el.patternId) : null;
                    if (!pattern) pattern = matchFlowerPattern({ subcategory: rc.sub, name: rc.name }, flowerPatternsMP);
                    if (!pattern) return; const sz = pattern.sizes || {}; const sk = sizeFromMode(rc.inhouseMode, el.size);
                    let c = sz[sk] || sz.medium; if (!c && sk === "big" && sz.large) c = sz.large;
                    const upf = Number(c?.unitsPerFlowerist || 0); if (upf > 0) { const k = (rc.name || "flower") + "|" + upf; if (!agg[k]) agg[k] = { sub: rc.name || "flower", batch: upf, count: 0 }; agg[k].count += qty; }
                  });
                  const rows = Object.values(agg).map(r => ({ ...r, need: r.count / r.batch })); const t = Math.ceil(rows.reduce((s, r) => s + r.need, 0)); // ceil ONCE over the total (matches calcPpl + the tab)
                  return rows.length ? { kind: "tier2", perRow: true, rows, need: rows.reduce((s, r) => s + r.need, 0), min: 0, result: t, countLabel: "arrangements", batchLabel: "÷per flowerist" } : null;
                }
                if (type === "Electricians") {
                  // Grouped by sub-category, same as manpowerPlanForBooking's own Electricians calc
                  // (StudioApp.jsx) — this per-day trace used to ceil a bare fraction with no rows at
                  // all, the one crew type that never got the per-item breakdown Flowerists has here.
                  const agg = {};
                  walkFn(fn, ({ rc, el, qty }) => { if (String(rc.cat || "").toLowerCase() !== "lighting") return; const pr = electricianProdMP[rc.sub || ""]; if (!pr) return; const sk = sizeFromMode(rc.inhouseMode, el.size); const upe = Number(pr.sizes?.[sk]) || Number(pr.sizes?.medium) || 0; if (upe > 0) { const k = (rc.sub || "lighting") + "|" + upe; if (!agg[k]) agg[k] = { sub: rc.sub || "lighting", batch: upe, count: 0 }; agg[k].count += qty; } });
                  const rows = Object.values(agg).map(r => ({ ...r, need: r.count / r.batch }));
                  const need = rows.reduce((s, r) => s + r.need, 0); const t = Math.ceil(need); // ceil ONCE (matches calcPpl + the tab)
                  return rows.length ? { kind: "tier2", rows, need, min: 0, result: t, countLabel: "lighting units" } : null;
                }
                if (type === "Labours") {
                  const venueName = fn.fnVenue || "";
                  const fvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                  const fv = fixedVenueFor(fvCfg, venueName);
                  const vm = fv ? (fv.minLabour ?? defaultMinLabour) : 0; // min only for fixed venues
                  const em = eventTypeMultipliers["outdoor_budgeted"] || 1; const base = Math.ceil(vm * em);
                  // The same factors the engine multiplies the crew by — see StudioApp's manpowerPlanForBooking trace.
                  const sit = situationalFactorsFor(fn, "Labours", mpCtxFor(fn));
                  // Situational multiplier disabled 2026-10-27 (see manpowerCount.js's computePeople,
                  // same owner ask) — this trace explains calcPpl's headline count, which no longer
                  // applies it, so neither does this. sit.mult/winner/parts stay available for
                  // reference in the returned `situational` object below; they just no longer move
                  // `adj`/`result`.
                  const sm = 1.0;
                  const adj = Math.ceil(base * sm); const sc = {}; walkFn(fn, ({ rc, qty }) => { const _s = itemImsSubcat(rc); sc[_s] = (sc[_s] || 0) + qty; });
                  // Truss pillar count / Platform piece count / Carpet sqft — never a zone element,
                  // so the walk above can never find them (tentingZoneUsage's own comment,
                  // manpowerCount.js). Added here so the "Heavy items (...)" aside below can name
                  // them too. fn here (not freshFnMP(fn)) to match walkFn(fn, ...) just above.
                  const _tuFn = tentingZoneUsage(fn, mpCtxFor(fn));
                  if (_tuFn.truss > 0) sc["Truss"] = (sc["Truss"] || 0) + _tuFn.truss;
                  if (_tuFn.platform > 0) sc["Platform"] = (sc["Platform"] || 0) + _tuFn.platform;
                  if (_tuFn.carpet > 0) sc["Carpet"] = (sc["Carpet"] || 0) + _tuFn.carpet;
                  const reduction = standingReductionBySubcat(fvCfg, venueName, (dcCards || {})[fns.indexOf(fn)], dealCheckData?.inventory || [], fn.zoneElements);
                  // Per-sub-category rows for the heavy-element add-on, same as manpowerPlanForBooking's
                  // heavyRows — the base figure above stays a flat venue-min line (nothing item-level to
                  // break down there), only the add-on is item-driven.
                  const heavyRows = []; let he = 0;
                  heavyElementRanges.forEach(her => { const count = Math.max(0, (lookupBySubcat(sc, her.subCat) || 0) - (lookupBySubcat(reduction, her.subCat) || 0)); const extra = heavyExtraLabour(her, count); if (extra > 0) heavyRows.push({ sub: her.subCat, count, extra }); he += extra; });
                  // Same per-function usage-mode floor calcTier3 applies (see its own comment) — without
                  // this, the "how" shown here stayed stuck at the small un-floored venueMin+heavy number
                  // while the real headcount actually billed (calcPpl, floored at this function's own
                  // usage total) was a different, usually much bigger, figure — the derivation on screen
                  // didn't explain the number next to it at all.
                  const fnUsageTotal = (labourUsageByFn[fns.indexOf(fn)] || {}).total || 0;
                  const usageRows = (labourUsageByFn[fns.indexOf(fn)] || {}).items || [];
                  const usageFloor = labourUsageMode ? Math.ceil(fnUsageTotal) : 0;
                  const beforeSit = Math.max(he, usageFloor);
                  const result = Math.max(adj + he, Math.ceil(beforeSit * sm - 1e-9));
                  return { kind: "labours", venueMin: vm, mult: sm, situational: { mult: sm, winner: sit.winner, parts: sit.parts.map(p => ({ label: p.label, mult: p.mult })), cap: sit.cap, capped: sit.capped, before: beforeSit, after: result }, heavy: he, heavyRows, usageRows, result, ...(usageFloor > adj + he ? { usageFloor, usageTotal: Math.round(fnUsageTotal * 100) / 100 } : {}) };
                }
                if (type === "Fabric Bangali") {
                  // Was grouped by individual FABRIC ELEMENTS (anything whose sub-category name says
                  // "wall masking"/"fabric"/"draping" and carries its own L×W) — but Fabric Bangali crew
                  // is actually driven by the ZONE's own truss/tenting structure (its shape, dimensions,
                  // which masking walls are switched on - fabric only, never the truss batta), not
                  // by picking individual decor items with dimensions of their own. Real bookings rarely
                  // have any such "element" at all, so this almost always returned sq<=0 → null — the
                  // trace explained nothing while calcPplRaw (the real headcount engine, same file,
                  // "Fabric Bangali" case above) was already computing a real number from the zones.
                  // Rewritten to mirror that exact per-zone formula instead.
                  const zc = fn.zoneConfig || {}, en = fn.enabledEls || {};
                  const engBackDepth = Number(dealCheckData?.trussInv?.settings?.defaultBackDepthFt) || 4;
                  const fabricRftPerWorker = Number(dealCheckData?.fabricRftPerWorker) || 100;
                  const tInv = dealCheckData?.trussInv;
                  let topTotal = 0, rftTotal = 0; const zones = [];
                  Object.keys(zc).forEach(zk => {
                    if (!en[zk] || !zc[zk]) return; const z = zc[zk];
                    // the one per-zone rule the crew count and Studio's breakdown use (lib/studio/manpowerCount fabricBangaliZone) - this
                    // copy kept the old masking-only rule, so the per-function zone table left out a U / half box carrying Liza or curtains
                    const w = fabricBangaliZone(z, tInv, fabricBangaliRanges, engBackDepth); if (!w) return;
                    const zoneTop = w.top, zoneRft = w.rft;
                    if (zoneTop > 0 || zoneRft > 0) { const zLabel = zoneLabelsD[zk]?.label || (fn.customZones || []).find(cz2 => cz2.id === zk)?.name || zk; zones.push({ zone: zLabel, topSqft: Math.round(w.topSqft), topLabour: zoneTop, rft: Math.round(zoneRft), ...zoneShapeMeta(z, w.config, w.spanFt) }); }
                    topTotal += zoneTop; rftTotal += zoneRft;
                  });
                  if (topTotal <= 0 && rftTotal <= 0) return null;
                  const rftLabour = rftTotal > 0 ? Math.ceil(rftTotal / fabricRftPerWorker) : 0;
                  return { kind: "fabricBangali", topTotal, rftTotal: Math.round(rftTotal), rftPerWorker: fabricRftPerWorker, rftLabour, zones, result: topTotal + rftLabour };
                }
                if (type === "Truss Labour") {
                  // Same per-contributor rows as manpowerPlanForBooking's own Truss Labour calc
                  // (StudioApp.jsx) — which build elements and which zones (via the truss tool) each
                  // added how many pillars, summing to the total the range lookup runs against.
                  const recipeAgg = {};
                  walkFn(fn, ({ rc, qty }) => { const s = String(rc.sub || "").toLowerCase(); if (s.includes("pillar") || s.includes("column") || s.includes("truss")) { const k = rc.name || rc.sub || "item"; recipeAgg[k] = (recipeAgg[k] || 0) + qty; } });
                  let recipeP = 0; Object.values(recipeAgg).forEach(v => { recipeP += v; });
                  const zoneRows = []; let zoneP = 0;
                  try { const tInv = dealCheckData?.trussInv; if (tInv) { const zc = fn.zoneConfig || {}, en = fn.enabledEls || {}; Object.keys(zc).forEach(zk => { if (!en[zk] || !zc[zk]) return; const z = zc[zk]; [z, ...(z.extraTrussRows || [])].forEach((row, ri) => { const pv = scaleTrussPreview(calcZoneTrussPreview(row, tInv), row.trussQty); const n = (pv?.topology?.pillars || []).length; if (n > 0) { const zLabel = zoneLabelsD[zk]?.label || (fn.customZones || []).find(cz => cz.id === zk)?.name || zk; zoneRows.push({ sub: `${zLabel} (truss tool)${ri > 0 ? ` #${ri + 1}` : ""}`, count: n, ...zoneShapeMeta(row, pv.config, pv.spanFt) }); zoneP += n; } }); }); } } catch {}
                  const p = recipeP + zoneP; if (p <= 0 || !trussLabourRanges.length) return null;
                  let lab = trussLabourRanges[trussLabourRanges.length - 1]?.labour || 0; for (const r of trussLabourRanges) { if (p <= r.upTo) { lab = r.labour || 0; break; } }
                  const rows = [...Object.entries(recipeAgg).map(([name, count]) => ({ sub: name, count })), ...zoneRows];
                  return { kind: "pillars", recipeP, zoneP, total: p, result: lab, rows };
                }
                const cfg = labourTiers[type];
                if (cfg && cfg.tier === 2) {
                  const batches = cfg.subCatBatches || {}; const sc = {};
                  walkFn(fn, ({ rc, qty }) => { const _s = itemImsSubcat(rc); if (lookupBySubcat(batches, _s) != null) sc[_s] = (sc[_s] || 0) + qty; });
                  const rows = Object.entries(sc).map(([k, v]) => ({ sub: k, count: v, batch: lookupBySubcat(batches, k) || 3, need: v / (lookupBySubcat(batches, k) || 3) }));
                  const need = rows.reduce((s, r) => s + r.need, 0); const count = Math.max(cfg.minimum || 1, Math.ceil(need));
                  return { kind: "tier2", rows, need, min: cfg.minimum || 1, result: count };
                }
                if (type === "Supervisors") return { kind: "fixed", note: "1 supervisor per booking", result: 1 };
                return null;
              };
              // Usage-based labour split, computed PER FUNCTION (drives the per-day split): for each fn,
              // 1 labour per N units of each sub-category, charged to that sub's department (catToDept).
              // Department usage-split uses the SAME "Heavy Element Add-ons" ratios (subCat → 1 labour
              // per perCount) that drive the Labours headcount — one source of truth; no separate
              // subCatBatches config needed. Each sub-category's labour is routed to its dept via catToDept.
              const _labBatches = {}; (heavyElementRanges || []).forEach(her => { if (her && her.subCat && Number(her.perCount) > 0) _labBatches[her.subCat] = Number(her.perCount); });
              labourUsageMode = Object.keys(_labBatches).length > 0;
              labourUsageByFn = {};
              fns.forEach((fn, fi) => {
                const byDept = {}; let total = 0;
                // Per-ELEMENT rows (name, not just sub-category) behind this total — a sub-category's
                // fractional need (e.g. 10 Roman Fibre Pot Small ÷ 40-per-labour = 0.25) never shows up
                // in heavyRows below at all (that's an independent per-sub-category FLOOR, so anything
                // under its own perCount silently rounds to 0 there) even though it's exactly what
                // feeds this pooled total — kept here so "why is this function's Labours count what it
                // is" can show every contributing item, not just the few that independently cross 1.
                const itemAgg = {};
                if (labourUsageMode) walkFn(freshFnMP(fn), ({ rc, qty }) => {
                  const sub = itemImsSubcat(rc);
                  const b = lookupBySubcat(_labBatches, sub);
                  if (!b) return;
                  const need = (Number(qty) || 0) / b;
                  if (need <= 0) return;
                  // Classify by the SUB-category that just matched this heavy-element batch (Carpet,
                  // Sofa, Truss, …), not the item's broad top-level category — catToDept(rc.cat) was
                  // the bug: most categories (Furniture, Lighting, Florals) happen to contain their
                  // own keyword so it looked right, but a Carpet item filed under a generic category
                  // name (e.g. "Flooring") never matched "carpet" and silently fell to the Structure
                  // catch-all, so Tenting never got credit for it. Matches the pattern every other
                  // heavy-item dept lookup in this app already uses (usageDept, DepartmentOpsTab's
                  // heavy-rows filters) — classify by .sub, not .cat.
                  const own = subcatDept(sub); // per sub-category, as the crew engine (manpowerCount) splits it - the two must agree
                  const dp = poolLabourDept(own);
                  byDept[dp] = (byDept[dp] || 0) + need; total += need;
                  const key = rc.name || sub;
                  // dept: the department Deal Check actually charged this item's labour to (pooled); ownDept: the item's own, for Dept Ops' department headings
                  if (!itemAgg[key]) itemAgg[key] = { name: rc.name || sub, sub, dept: dp, ownDept: own, qty: 0, per: b, need: 0 };
                  itemAgg[key].qty += Number(qty) || 0; itemAgg[key].need += need;
                });
                // Truss pillar count / Platform piece count / Carpet sqft — never a zone element,
                // so the walkFn above can never find them (tentingZoneUsage's own comment,
                // manpowerCount.js). Classified as Tenting, then pooled (poolLabourDept) the same as
                // everything else — added here so the department split and the engine's own usage
                // floor (computePeopleRaw) always agree.
                if (labourUsageMode) {
                  const tu = tentingZoneUsage(freshFnMP(fn), mpCtxFor(fn));
                  [["Truss", tu.truss], ["Platform", tu.platform], ["Carpet", tu.carpet]].forEach(([sub, count]) => {
                    const b = lookupBySubcat(_labBatches, sub);
                    if (!b || !(count > 0)) return;
                    const need = count / b;
                    const own = subcatDept(sub);
                    const dp = poolLabourDept(own);
                    byDept[dp] = (byDept[dp] || 0) + need; total += need;
                    itemAgg[sub] = { name: sub, sub, dept: dp, ownDept: own, qty: count, per: b, need };
                  });
                }
                labourUsageByFn[fi] = { byDept, total, items: Object.values(itemAgg) };
                Object.entries(byDept).forEach(([dp, n]) => { labourUsageByDept[dp] = (labourUsageByDept[dp] || 0) + n; });
                labourUsageTotal += total;
              });
              const fnDates = fns.map(f => f.fnDate).filter(Boolean).sort();
              if (fnDates.length) {
                const addDays = (iso, n) => { const d = new Date(iso+"T00:00:00Z"); d.setUTCDate(d.getUTCDate()+n); return d.toISOString().slice(0,10); };
                const earliest = fnDates[0]; const latest = fnDates[fnDates.length-1];
                const dayList = [];
                if (dcMpIncludeMinusOne) dayList.push({date:addDays(earliest,-1),phase:"minusOne",fns:[]});
                let cur = earliest;
                while (cur <= latest) { const fd = fns.filter(f => f.fnDate === cur); dayList.push({date:cur,phase:fd.length?"event":"gap",fns:fd}); cur = addDays(cur,1); }
                // MUST match DCManpowerTab's own dismantle-day construction exactly — a dismantle day
                // after EVERY function, not just once at the very end of the booking. This rollup used
                // to only ever push ONE dismantle day at `latest+1`, so a booking with a gap between
                // functions (e.g. dates 24/26/28) silently missed the dismantle days after 24 and 26 —
                // undercounting the bottom-bar Manpower total against the tab's own "whole booking"
                // figure on any booking that isn't every function on consecutive calendar days.
                // Back-to-back functions (next day IS itself another event, e.g. 24/25/26) have no real
                // calendar day between them for a standalone dismantle day — the crew still strikes the
                // first day's setup before the next one's (owner ask, 2026-10-26), via a dismantle entry
                // keyed `${date}:btwdismantle` (a string that is never a real calendar date, but sorts
                // correctly between the two — see DCManpowerTab's own comment on this same construction
                // for why). `afterDate` names the function day a dismantle entry belongs to — every
                // attribution reads THAT, never re-derives "the day after" by parsing `date`.
                if (dcMpIncludeDismantle) {
                  const eventDatesSet = new Set(dayList.filter(d => d.phase === "event").map(d => d.date));
                  dayList.filter(d => d.phase === "event").forEach(d => {
                    const nextDate = addDays(d.date, 1);
                    if (eventDatesSet.has(nextDate)) { dayList.push({ date: `${d.date}:btwdismantle`, phase: "dismantle", fns: [], afterDate: d.date }); return; }
                    const existing = dayList.find(x => x.date === nextDate);
                    if (existing) { existing.phase = "dismantle"; existing.afterDate = d.date; }
                    else dayList.push({ date: nextDate, phase: "dismantle", fns: [], afterDate: d.date });
                  });
                  dayList.sort((a, b) => a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
                }
                dcMpPhases = { minusOne: dayList.some(d=>d.phase==="minusOne"), eventDays: dayList.filter(d=>d.phase==="event").length, gapDays: dayList.filter(d=>d.phase==="gap").length, dismantle: dayList.some(d=>d.phase==="dismantle") };
                const peopleByFn = {}; labourTypes.forEach(t => { peopleByFn[t] = {}; fns.forEach((fn, fi) => { const fv = fixedVenueFor(fvCfgMP, fn.fnVenue || ""); const computed = calcPpl(freshFnMP(fn), t) || 0; peopleByFn[t][fi] = fv ? Math.max(fixedCrewFloor(fv, t), computed) : computed; }); });
                // Default labour split fraction (used for leading / no-element days) = aggregate usage share.
                const _aggFrac = {}; if (labourUsageMode && labourUsageTotal > 0) DEPTS.forEach(dp => { _aggFrac[dp] = (labourUsageByDept[dp] || 0) / labourUsageTotal; });
                let _lastFrac = Object.keys(_aggFrac).length ? _aggFrac : null;
                let running = {}; labourTypes.forEach(t => { running[t] = 0; });
                dayList.forEach(d => {
                  if (d.phase === "minusOne") { labourTypes.forEach(t => { let mx = 0; fns.forEach((fn, fi) => { if ((peopleByFn[t][fi]||0) > mx) mx = peopleByFn[t][fi]; }); running[t] = Math.max(running[t], mx); }); }
                  else if (d.phase === "event") { labourTypes.forEach(t => { let need = 0; d.fns.forEach(fn => { const fi = fns.indexOf(fn); if ((peopleByFn[t][fi]||0) > need) need = peopleByFn[t][fi]; }); running[t] = Math.max(running[t], need); }); }
                  // Dismantle day: reduce each type by its dismantlingPct (MUST mirror the Manpower tab, else
                  // the bottom-bar rollup carries full crew here and over-counts vs the tab). No pct → carry full.
                  else if (d.phase === "dismantle") { labourTypes.forEach(t => { const pct = (labourTiers[t] || {}).dismantlingPct; if (typeof pct === "number") running[t] = pct > 0 ? Math.ceil(running[t] * pct / 100) : 0; }); }
                  // This day's labour usage fractions: event day = sum of its functions; else carry forward.
                  let dayFrac = _lastFrac;
                  if (labourUsageMode && labourUsageTotal > 0 && d.phase === "event") {
                    const byDept = {}; let total = 0;
                    d.fns.forEach(fn => { const u = labourUsageByFn[fns.indexOf(fn)]; if (!u) return; Object.entries(u.byDept).forEach(([dp, n]) => { byDept[dp] = (byDept[dp] || 0) + n; }); total += u.total; });
                    if (total > 0) { dayFrac = {}; DEPTS.forEach(dp => { dayFrac[dp] = (byDept[dp] || 0) / total; }); _lastFrac = dayFrac; labourAbsByDayDept[d.date] = byDept; }
                  }
                  if (dayFrac) labourShareByDayDept[d.date] = dayFrac;
                  labourTypes.forEach(t => {
                    const ppl = running[t] || 0; if (ppl <= 0) return;
                    // Event day: the setup shift before the first function is added to the defaults
                    // (withSetupSlot) — same as DCManpowerTab's getWindowsForDayType.
                    const _defWins = (defaultWindowsByPhase[t]||{})[d.phase] || [];
                    const wins = dcMpOverrides[`${d.date}|${t}`] || (d.phase === "event" ? withSetupSlot(_defWins, dihariSchemes[t]?.windows, d.fns) : _defWins);
                    // Per-shift crew: a worked window uses its own dcMpWinCount ONLY if the ops manager set one,
                    // else the day's crew count. Cost = Σ(perWindowCount) × rate (MUST match the Manpower tab).
                    // Only EXPLICIT per-shift edits go into winCountMap → schedule, so a dept-head day-count edit
                    // in Dept Ops still applies to the untouched shifts (effShift/mpDayCost fall through).
                    const _wc = dcMpWinCount?.[t]?.[d.date] || null;
                    let winCountMap = null, daySlots = 0;
                    wins.forEach(id => {
                      const explicit = _wc && _wc[id] != null && _wc[id] !== "";
                      const c = explicit ? (Number(_wc[id]) || 0) : ppl;
                      daySlots += c;
                      if (explicit) { if (!winCountMap) winCountMap = {}; winCountMap[id] = c; }
                    });
                    const mpCost = daySlots * (rateByType[t] || 0);
                    manpower += mpCost;
                    mpByType[t] = (mpByType[t] || 0) + mpCost;
                    // Per-day labour cost → departments by THIS day's usage fractions.
                    if (t === "Labours" && labourUsageMode && labourUsageTotal > 0 && dayFrac && mpCost > 0) { DEPTS.forEach(dp => { labourDeptCost[dp] += mpCost * (dayFrac[dp] || 0); }); }
                    if (wins.length > 0) {
                      if (!mpSchedule[t]) mpSchedule[t] = [];
                      // Controlling function's trace for this day's "how" (event: busiest fn; -1 setup: peak fn).
                      let trace = null, drivenBy = null;
                      if (d.phase === "event" && d.fns.length) { let bf = d.fns[0], bc = -1; d.fns.forEach(fn => { const c = peopleByFn[t][fns.indexOf(fn)] || 0; if (c > bc) { bc = c; bf = fn; } }); trace = traceOf(bf, t); drivenBy = bf?.fnType || null; }
                      else if (d.phase === "minusOne") { let bf = fns[0], bc = -1; fns.forEach((fn, fi) => { const c = peopleByFn[t][fi] || 0; if (c > bc) { bc = c; bf = fn; } }); trace = traceOf(bf, t); drivenBy = bf?.fnType || null; }
                      // Every function behind this day, each with its own rows — Dept Ops shows them
                      // side by side (one column per function), not just the busiest one's.
                      // Display-only extra, so its own try: a failure here must never take down the
                      // enclosing manpower rollup (whose catch would zero every department's crew).
                      // Every crew type, not just the per-item (tier2) ones: tier2 columns carry their
                      // rows directly, any other kind carries that function's whole trace.
                      if (trace) {
                        try {
                          const dayFns = d.phase === "event" ? (d.fns || []) : d.phase === "minusOne" ? (fns || []) : [];
                          // A function with nothing for this crew type still gets its (empty) column.
                          const byFn = dayFns.map(fn => {
                            const tr = traceOf(fn, t);
                            const base = { fn: fn.fnType || "Function", shift: fn.fnShift || "", result: Number(tr?.result) || 0 };
                            return trace.kind === "tier2" ? { ...base, rows: tr && tr.kind === "tier2" ? tr.rows : [] } : { ...base, trace: tr || null };
                          });
                          if (byFn.length) trace = { ...trace, byFn };
                        } catch (e) { console.warn("[mpSchedule] per-function trace failed", e); }
                      }
                      // winCount → snapshot so Dept Ops + On-Site inherit the same per-shift crew (they fall
                      // back to schedule.winCount until a head overrides it).
                      mpSchedule[t].push({ date: d.date, phase: d.phase, afterDate: d.afterDate || null, count: ppl, windows: wins.length, windowIds: wins, winCount: winCountMap, trace, drivenBy });
                    }
                  });
                });
              }
            }
          } catch {}
          const buyTotal = dcCustomItems.filter(c=>c.type==="buying").reduce((s,c)=>s+(c.manualPrice||c.refPrice||0)*(Number(c.qty)||1),0) + printCost;
          const produceTotal = dcCustomItems.filter(c=>c.type==="production").reduce((s,c)=>s+(c.manualPrice||c.refPrice||0)*(Number(c.qty)||1),0);
          // Production / Buying → department by the item's category/sub-category. Also listed as a
          // line item in deptInv (previously only folded into the department's income total — Dept
          // Ops' "Inventory blocked for X" list never showed these at all, so a head had no idea a
          // Production/Buying item existed until the aggregate ₹ moved).
          dcCustomItems.forEach(c => {
            const amt = (c.manualPrice || c.refPrice || 0) * (Number(c.qty) || 1);
            if (amt <= 0) return;
            if (byFn[c.fnIdx]) byFn[c.fnIdx][c.type === "buying" ? "buying" : "production"] += amt;
            const d = catToDept(c.cat || c.subCat);
            addD(d, c.type === "buying" ? "buying" : "production", amt);
            if (deptInv[d]) deptInv[d].push({ name: c.subCat || c.name || c.cat || "Custom item", photo: c.photo || "", qty: Number(c.qty) || 1, unit: c.manualPrice || c.refPrice || 0, total: Math.round(amt), sub: c.subCat || "", imsId: c.refItemId || null, prodOrBuy: c.type === "buying" ? "buying" : "production",
              // the function it was added in: Planning loads it on that function's date instead of "Other" (owner ask 2026-12-05:
              // "deal check mai jo item add hore hai vo ussi function mai ... sedha uss date mai dikhao")
              ...(c.fnIdx != null ? { fnIdx: c.fnIdx, byFn: { [c.fnIdx]: { qty: Number(c.qty) || 1, rentalQty: Number(c.qty) || 1, total: Math.round(amt) } } } : {}) });
          });
          // ── Distribute manpower per type to departments ──
          const MP_DEPT = { "Flowerists": "Floral", "Carpenters": "Structure", "Painters": "Tenting", "Truss Labour": "Tenting", "Fabric Bangali": "Tenting", "Electricians": "Lighting", "Drivers": "Transport" };
          // Direct-income share per dept (rental+florals+truss+fabric+production+buying) — drives the
          // proportional split of general Labours + Supervisors across all departments.
          const directOf = (d) => dept[d].rental + dept[d].florals + dept[d].truss + dept[d].fabric + dept[d].production + dept[d].buying;
          const directTotal = DEPTS.reduce((s, d) => s + directOf(d), 0);
          DEPTS.forEach(d => { deptDirectMap[d] = directOf(d); });
          Object.entries(mpByType).forEach(([t, amt]) => {
            if (!(amt > 0)) return;
            const target = MP_DEPT[t];
            if (target) { addD(target, "manpower", amt); deptMp[target][t] = (deptMp[target][t] || 0) + amt; return; }
            // Labours → split PER DAY by sub-category usage (labourDeptCost, already summed over days)
            // when configured; Supervisors (and any unmapped) → split by direct-income share.
            mpSharedTotals[t] = (mpSharedTotals[t] || 0) + amt;
            if (t === "Labours" && labourUsageMode && labourUsageTotal > 0) {
              DEPTS.forEach(d => { const sh = labourDeptCost[d] || 0; if (sh > 0) { addD(d, "manpower", sh); deptMp[d][t] = (deptMp[d][t] || 0) + sh; } });
            } else if (directTotal > 0) DEPTS.forEach(d => { const sh = amt * (directOf(d) / directTotal); addD(d, "manpower", sh); deptMp[d][t] = (deptMp[d][t] || 0) + sh; });
            else { addD("Structure", "manpower", amt); deptMp["Structure"][t] = (deptMp["Structure"][t] || 0) + amt; }
          });
          // ── THE TRANSPORT COST FOLLOWS THE TRUCKS SENT (owner decision 2026-12-27) ── "deal check mai 23 nahi dikhna chaiye jab
          // yahan 10 hai": once IMS has sent a trip for this booking, transport = the trips going x the estimate's own rate per truck
          // (lib/ims/sentTrips transportFromSent). Every function's and department's share scales by the same factor so they still
          // add up. Internal cost only - clientRevenue reads calcFunctionCost, never this. transportEstimate keeps the estimate.
          const transportEstimate = { trucks: estTrucks, cost: transport };
          const transportSent = (() => {
            // transportFromPlan rounds the estimate the way the push stores it (transportPlan), so IMS Planning, which works this out
            // again from the pushed plan and the trips on the booking now (withSentTransport), lands on the same rupee.
            try { return transportFromPlan({ totalTrucks: estTrucks, truckTotal: transport }, eventOrderFor(eventOrders, activeClientId)?.trucks); } catch { return null; }
          })();
          if (transportSent) {
            transport = transportSent.cost;
            byFn.forEach((b) => { b.transport *= transportSent.factor; });
            if (dept.Transport) dept.Transport.transport *= transportSent.factor;
          }
          DEPTS.forEach(d => { dept[d].total = dept[d].rental + dept[d].florals + dept[d].truss + dept[d].fabric + dept[d].transport + dept[d].power + dept[d].manpower + dept[d].production + dept[d].buying; });
          // ── Per-dept manpower detail (the exact crew rows the head edits in IMS Dept Ops). Built here
          // so the actuals delta below reconciles head edits — count/rate overrides AND day-wise labour —
          // via the SAME formula IMS uses (deptMpReconciled). Reused by buildDeptSnapshot. ──
          let dcMpPlan = []; try { dcMpPlan = manpowerPlanForBooking ? manpowerPlanForBooking(fns, dcTruckExtraEls) : []; } catch {}
          const dcPlanByType = {}; dcMpPlan.forEach(p => { dcPlanByType[p.type] = p; });
          const SHARED = new Set(["Labours", "Supervisors"]);
          const manpowerDetail = {};
          DEPTS.forEach(d => { manpowerDetail[d] = Object.entries(deptMp[d] || {}).filter(([, c]) => c > 0).map(([type, cost]) => {
            const pl = dcPlanByType[type]; const rate = (mpRateByType || {})[type] || pl?.rate || 0; const shared = SHARED.has(type);
            const usageMode = type === "Labours" && labourUsageMode && (labourUsageTotal || 0) > 0;
            const splitInfo = shared ? (usageMode
              ? { total: Math.round(mpSharedTotals[type] || 0), byUsage: true, perDay: true, deptUsage: +(labourUsageByDept[d] || 0).toFixed(2), usageTotal: +(labourUsageTotal || 0).toFixed(2) }
              : { total: Math.round(mpSharedTotals[type] || 0), deptDirect: Math.round(deptDirectMap[d] || 0), directTotal: Math.round(directTotal || 0) }) : null;
            // For usage-mode Labours, stamp each day with THIS dept's per-day share so Dept Ops can show
            // the day-by-day bifurcation (count × share) and reconcile cost = Σ(count × share × shifts × rate).
            // shareByDept carries the FULL per-department map for that day (every dept, not just this
            // one) so Dept Ops can also show what every OTHER department is using that same shared
            // crew for, not only this dept's own slice.
            const sched = mpSchedule[type] || null;
            const schedule = (usageMode && Array.isArray(sched)) ? sched.map(s => ({ ...s, share: (labourShareByDayDept[s.date] && labourShareByDayDept[s.date][d] != null) ? labourShareByDayDept[s.date][d] : ((labourUsageTotal > 0) ? (labourUsageByDept[d] || 0) / labourUsageTotal : 0), shareByDept: labourShareByDayDept[s.date] || null, shareAbsByDept: labourAbsByDayDept[s.date] || null })) : sched;
            return { type, cost: Math.round(cost), count: shared ? null : (pl?.count || 0), rate, basis: pl?.basis || "", shared, trace: pl?.trace || null, splitInfo, schedule };
          }); });
          // ── ACTUALS overlay (entered by dept heads in IMS) → exact cost. Real mandi replaces the
          // projected florals; on-site expenses are added. Margin recomputes on the exact figure. ──
          const aDeptOps = dcEoActuals?.deptOps || {};
          // Mandi actual = the flower-mandi rows logged in Ambria Ops (owner 2026-12-18: "ops se"). IMS Dept Ops' mandi list
          // (realMandi) only stands in while Ops has none. Before this both were added - realMandi on the Florals line AND the
          // same Ops rows as an on-site expense (Kamal Guest: ₹72,832 + ₹71,730 for one mandi).
          // Once mandi is logged it is the WHOLE Florals actual: the artificial flowers from our own stock (floralsArtificial) are
          // no longer carried into it (owner 2026-12-21, QA P&L Defect - Kamal: "Artificial hata do" - the P&L actual comes from
          // Ops data only). Until mandi is logged the planned florals, artificial included, stand in.
          const opsMandiTotal = (dcOpsExpenses || []).filter(isMandiExpense).reduce((s, e) => s + (Number(e.amount) || 0), 0);
          const actualMandi = opsMandiTotal > 0 ? opsMandiTotal : (Number(aDeptOps?.Floral?.realMandi) || 0);
          const mandiSource = opsMandiTotal > 0 ? "ops" : actualMandi > 0 ? "ims" : null;
          const floralsWithMandi = (plannedFlorals) => (actualMandi > 0 ? actualMandi : plannedFlorals);
          // Transport actual = the Conveyance & Cartage rows logged in Ambria Ops (owner 2026-12-21, P&L Defect - Event Leak,
          // defect 2: "han"). Before this the planned truck cost stayed on the Transport line as if it were the actual, AND the
          // same trucks' Ops conveyance was added on top as an on-site expense - the trucks were counted twice. The planned
          // trucks only stand in while Ops has none, the same way the mandi list stands in for Ops mandi above.
          const opsConveyanceTotal = (dcOpsExpenses || []).filter(isConveyanceExpense).reduce((s, e) => s + (Number(e.amount) || 0), 0);
          const effTransport = opsConveyanceTotal > 0 ? opsConveyanceTotal : transport;
          const transportSource = opsConveyanceTotal > 0 ? "ops" : null;
          // Power actual = the Rental Genset rows logged in Ambria Ops (QA, P&L Defect - Kamal, 2026-12-21). The planned genset
          // cost stayed on the Power line AND the same genset's Ops bill was added again as an on-site expense (Kamal: ₹22,000
          // planned + ₹25,125 Ops). The planned figure only stands in while Ops has none - the Transport rule above.
          const opsGensetTotal = (dcOpsExpenses || []).filter(isGensetExpense).reduce((s, e) => s + (Number(e.amount) || 0), 0);
          const effGenset = opsGensetTotal > 0 ? opsGensetTotal : genset;
          const gensetSource = opsGensetTotal > 0 ? "ops" : null;
          // Casual Labour rows from Ops are the crew's own dihari paid through Ops (owner 2026-12-27: "crew ki dihari hi hai ops se,
          // double count mat karo"). On their department's Manpower line the cost is the larger of the crew and what was paid: paid
          // inside the crew figure adds nothing; paid beyond it (Fabric with no crew planned) is real extra. Not an on-site expense
          // either. A row with no known department stays an on-site expense.
          const isCrewLabour = (e) => isCasualLabourExpense(e) && !isMandiExpense(e) && !isConveyanceExpense(e) && !isGensetExpense(e) && DEPTS.includes(e?.department);
          const casualByDept = {};
          let opsCasualTotal = 0;
          (dcOpsExpenses || []).forEach(e => {
            if (!isCrewLabour(e)) return;
            const amt = Number(e.amount) || 0;
            const c = casualByDept[e.department] || (casualByDept[e.department] = { total: 0, rows: [] });
            c.total += amt; c.rows.push(e); opsCasualTotal += amt;
          });
          // Real on-site spend from the separate Ambria Ops app (fuel/labour/vendor/mandi, with
          // receipts/approvals) — grouped by department so it folds into each department's own
          // actuals below, the same way the hand-typed IMS expense rows already do. Previously this
          // never reached Deal Check at all: IMS only pulled it in for its own on-screen display
          // (owner report 2026-12-04: "ops expenses not syncing to actuals").
          const opsExpByDept = {};
          // Mandi rows are the Florals line, Conveyance & Cartage rows the Transport line (effTransport) and Rental Genset rows the
          // Power line (effGenset), so none of them is an on-site expense too.
          (dcOpsExpenses || []).forEach(e => { const d = e?.department; if (!d || isMandiExpense(e) || isConveyanceExpense(e) || isGensetExpense(e) || isCrewLabour(e)) return; (opsExpByDept[d] || (opsExpByDept[d] = [])).push(e); });
          // What each department ACTUALLY SPENT, worked out exactly the way IMS Planning's Dept Ops "Actual cost" card is (owner ask
          // 2026-12-21: "jo planning mai hai wahi dikhne chaiye deal check mai bhi"): that department's Ops rows (already homed -
          // Conveyance & Cartage under Transport, mandi under Floral), the expense rows typed in Dept Ops, and for Floral the mandi
          // list only while Ops has no mandi row (DepartmentOpsTab's mandiSpend). Logged spend only - rental, crew, truss and fabric
          // are not in it; the cost lines above (deptActual) stay the full cost the margin is worked out on.
          const spentByDept = {};
          DEPTS.forEach(d => {
            const ops = (dcOpsExpenses || []).filter(e => e?.department === d).reduce((s, e) => s + (Number(e.amount) || 0), 0);
            const typed = (Array.isArray(aDeptOps?.[d]?.expenses) ? aDeptOps[d].expenses : []).reduce((s, e) => s + (Number(e.amount) || 0), 0);
            const mandiList = d === "Floral" && !(opsMandiTotal > 0) ? (Number(aDeptOps?.Floral?.realMandi) || 0) : 0;
            spentByDept[d] = { ops, typed, mandiList, total: ops + typed + mandiList, logged: ops > 0 || typed > 0 || mandiList > 0 };
          });
          let actualExpenses = 0;
          Object.values(aDeptOps).forEach(o => { (o?.expenses || []).forEach(e => { actualExpenses += Number(e.amount) || 0; }); });
          (dcOpsExpenses || []).forEach(e => { if (!isMandiExpense(e) && !isConveyanceExpense(e) && !isGensetExpense(e) && !isCrewLabour(e)) actualExpenses += Number(e.amount) || 0; });
          // A department's crew cost exactly as IMS Planning → Dept Ops works it out: the same buildDeptCrew (lib/ims/deptCrew)
          // over the event order's synced crew snapshot (dcEoActuals, expanded so its crew traces are back) + the head's edits.
          // deptMpReconciled skips Planning's function-driven per-shift defaults, the setup shift and the edit-basis check, so Deal
          // Check read a different crew than Planning shows (owner check 2026-12-22, Kamal 00342: Tenting ₹72,750 here vs ₹84,300
          // in Planning). Falls back to deptMpReconciled on the live plan when the order has no snapshot yet (never synced).
          const crewSel = dcEoActuals?.manpowerDetail && Object.keys(dcEoActuals.manpowerDetail).length
            ? { deptOps: aDeptOps, functionsDetail: dcEoActuals.functionsDetail || [], manpowerDetail: dcEoActuals.manpowerDetail, manpowerPlan: dcEoActuals.manpowerPlan || [] }
            : null;
          const crewSettings = { dihariSchemes: dealCheckData?.dihariSchemes || {}, defaultWindowsByPhase: dealCheckData?.defaultWindowsByPhase || {}, categoryDepartments: dealCheckData?.categoryDepartments || {} };
          const crewInv = (dealCheckData?.inventory?.length > 0) ? dealCheckData.inventory : (dcInventoryCache || []);
          // Manpower override: dept heads' edited crew (count/rate + day-wise) → actual manpower delta.
          let mpDelta = 0;
          // Tracked alongside mpDelta (not just `mpDelta !== 0`) so a crew edit that happens to net to
          // exactly ₹0 still counts as "has actuals" here — the same test deptActual's own per-dept
          // `mpEdited` already uses, just rolled up to the whole deal instead of one department.
          let anyMpEdited = false;
          // So an IMS head's manual −1 day (deptOps[dept].mpManualMinusOne) counts here too — see
          // withManualMinusOne's comment in lib/ims/helpers.js for why the deptMpReconciled fallback
          // below needs these (buildDeptCrew, the crewSel path, already threads them through itself).
          const mpFirstFnDate = fns.map(f => f.fnDate).filter(Boolean).sort()[0] || null;
          // Worked out once per department (every caller passes that department's own aDeptOps row): the crew cost and the part
          // of it that is our own staff (mpInHouseCost - the P&L's Manpower · in-house row, owner 2026-12-28).
          const planningCrewMemo = {};
          const planningCrew = (d, dd) => {
            if (planningCrewMemo[d]) return planningCrewMemo[d];
            let out = null;
            if (crewSel) {
              try { const c = buildDeptCrew({ sel: crewSel, dept: d, settings: crewSettings, inventory: crewInv, flowerPatterns: dealCheckData?.flowerPatterns || [], catToDept }); out = { cost: c.mpCost, inHouse: c.mpInHouseCost || 0 }; } catch { /* fall back below */ }
            }
            if (!out) out = { cost: deptMpReconciled(manpowerDetail[d], dd, mpFirstFnDate, dealCheckData?.defaultWindowsByPhase), inHouse: 0 };
            return (planningCrewMemo[d] = out);
          };
          const planningCrewCost = (d, dd) => planningCrew(d, dd).cost;
          DEPTS.forEach(d => {
            const dd = aDeptOps?.[d];
            // With the order's crew snapshot, every department's crew is billed as Planning works it out - edited or not (owner
            // 2026-12-22: "han P&L mein bhi planning wala crew le lo"; Kamal Floral ₹20,860 Studio plan vs ₹29,860 in Planning,
            // nobody edited it - Planning's per-shift defaults put more crew on than the Studio plan did). Only used once the deal has
            // actuals (effGrand = hasActuals ? grandActual : grand), so a deal before its event keeps the projected total.
            if (crewSel) {
              mpDelta += (planningCrewCost(d, dd) - (dept[d]?.manpower || 0));
              if (dd && ((dd.mpOverrides && Object.keys(dd.mpOverrides).length) || (Array.isArray(dd.mpExtra) && dd.mpExtra.length) || (dd.mpDay && Object.keys(dd.mpDay).length) || (dd.mpWin && Object.keys(dd.mpWin).length) || (dd.mpWinCount && Object.keys(dd.mpWinCount).length) || (Array.isArray(dd.mp) && dd.mp.length))) anyMpEdited = true;
              return;
            }
            if (!dd) return;
            // mpWinCount (a per-shift crew count) is a crew edit too - IMS Planning's own mpEdited counts it; without it a head who only changed shift counts (Kamal Floral / Structure) never reached the P&L (owner check 2026-12-22).
            const edited = (dd.mpOverrides && Object.keys(dd.mpOverrides).length) || (Array.isArray(dd.mpExtra) && dd.mpExtra.length) || (dd.mpDay && Object.keys(dd.mpDay).length) || (dd.mpWin && Object.keys(dd.mpWin).length) || (dd.mpWinCount && Object.keys(dd.mpWinCount).length) || (Array.isArray(dd.mp) && dd.mp.length);
            if (!edited) return;
            anyMpEdited = true;
            mpDelta += (planningCrewCost(d, dd) - (dept[d]?.manpower || 0));
          });
          // ── Per-department actuals (Deal Check → P&L tab) ── Same reconciliation as mpDelta
          // above, just kept broken out by department instead of collapsed into one deal-wide
          // delta, so the P&L tab can show each department's own planned → actual, not just one
          // deal-wide number.
          // Taken out of a department's plan in the 48 hours before the event (removed, cut, or swapped
          // out for something else) still costs its rental — the stock was already held regardless
          // (owner ask 2026-11-27/28; lib/ims/lateChanges). This is the EXACT same figure IMS Planning's
          // own Inventory blocked tile/section add, computed by the same shared function, so the two
          // can never disagree. Only the P&L tab reads deptActual, and it only shows once a function's
          // day has arrived (anyFnPassedForPL) — nothing to work out before that.
          const lateByDept = anyFnPassedForPL ? (() => {
            try {
              const inv = (dealCheckData?.inventory?.length > 0) ? dealCheckData.inventory : (dcInventoryCache || []);
              return lateChargesByDept({ sel: eoForAvail, depts: DEPTS, amendRequests, inventory: inv });
            } catch { return {}; }
          })() : {};
          const deptActual = {};
          DEPTS.forEach(d => {
            const dd = aDeptOps?.[d] || null;
            const planned = dept[d];
            const realMandi = d === "Floral" ? actualMandi : 0;
            const florals = realMandi > 0 ? floralsWithMandi(planned.florals) : planned.florals;
            const realTransport = d === "Transport" ? opsConveyanceTotal : 0;
            const transportActual = realTransport > 0 ? realTransport : planned.transport;
            // Planned genset sits in Lighting (dept.power), so the Ops genset bill replaces it there.
            const realPower = d === "Lighting" ? opsGensetTotal : 0;
            const powerActual = realPower > 0 ? realPower : planned.power;
            const mpEdited = !!(dd && ((dd.mpOverrides && Object.keys(dd.mpOverrides).length) || (Array.isArray(dd.mpExtra) && dd.mpExtra.length) || (dd.mpDay && Object.keys(dd.mpDay).length) || (dd.mpWin && Object.keys(dd.mpWin).length) || (dd.mpWinCount && Object.keys(dd.mpWinCount).length) || (Array.isArray(dd.mp) && dd.mp.length)));
            const mpCost = (crewSel || mpEdited) ? planningCrewCost(d, dd) : planned.manpower; // Planning's crew whenever the snapshot is there (owner 2026-12-22)
            const casualLabour = casualByDept[d]?.total || 0; // Ops Casual Labour, on this Manpower line (owner 2026-12-27)
            const typedExpenses = Array.isArray(dd?.expenses) ? dd.expenses : [];
            const expenses = [...typedExpenses, ...(opsExpByDept[d] || [])];
            // Ops Purchase bills - the P&L's Buying actual (owner 2026-12-28); still inside expenses for every other total
            const purchaseRows = (opsExpByDept[d] || []).filter(isPurchaseExpense);
            const expenseTotal = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
            const late = lateByDept[d];
            const lateChargesTotal = Number(late?.total) || 0;
            const rentalActual = planned.rental + lateChargesTotal;
            const crewActual = Math.max(mpCost, casualLabour); // casual labour is crew dihari: only what is paid beyond the crew adds
            const total = rentalActual + florals + planned.truss + planned.fabric + transportActual + powerActual + crewActual + planned.production + planned.buying + expenseTotal;
            deptActual[d] = {
              rental: rentalActual, florals, truss: planned.truss, fabric: planned.fabric, transport: transportActual,
              power: powerActual, manpower: crewActual, crewManpower: mpCost, casualLabour, casualOver: crewActual - mpCost, casualRows: casualByDept[d]?.rows || [],
              production: planned.production, buying: planned.buying,
              crewInHouse: (crewSel || mpEdited) ? Math.min(mpCost, planningCrew(d, dd).inHouse) : 0,
              typedExpenses, typedExpenseTotal: typedExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0),
              purchaseRows, purchaseTotal: purchaseRows.reduce((s, e) => s + (Number(e.amount) || 0), 0),
              expenses, expenseTotal, lateCharges: late?.rows || [], lateChargesTotal, total,
              hasActuals: realMandi > 0 || realTransport > 0 || realPower > 0 || expenseTotal > 0 || casualLabour > 0 || mpEdited || lateChargesTotal > 0,
            };
          });
          // Rolled up across every department so the DEAL-WIDE actual cost (baseActual/grandActual
          // below) bills the same late-removed/cut/swapped inventory each department's own
          // deptActual.rental already does above — without this, a function whose only logged
          // "actual" was a late change showed hasActuals=false and baseActual=base (planned),
          // silently dropping a real, already-billed cost from the GYV tab's and P&L's own
          // deal-wide Net profitability (QA agent catch, 2026-12-01).
          const lateChargesTotalAll = Object.values(deptActual).reduce((s, da) => s + (da?.lateChargesTotal || 0), 0);
          // Crew dihari Ops paid beyond each department's crew - the only part of Casual Labour that is a cost on top (owner 2026-12-27).
          const casualOverAll = Object.values(deptActual).reduce((s, da) => s + (da?.casualOver || 0), 0);
          // What the Department Income panel shows: the same income, but with each department's manpower as
          // IMS Planning works it out (planningCrewCost - head edits and Planning's own per-shift defaults)
          // instead of the Studio plan, so a department's income here equals IMS Dept Ops' Total income card
          // (owner 2026-12-22, Kamal 00342: Tenting ₹1,48,452 here vs ₹1,87,002 in Planning, all of it crew).
          // Display only: the IMS sync (buildDeptSnapshot) still sends `dept`, which IMS re-bases on its own
          // live crew. The P&L bills the same Planning crew (deptActual / mpDelta).
          const deptIncomeShown = {};
          DEPTS.forEach(d => {
            const p = dept[d] || {};
            const mp = crewSel ? planningCrewCost(d, aDeptOps?.[d]) : (deptActual[d] ? deptActual[d].crewManpower : (p.manpower || 0)); // crew only - Casual Labour is a cost, not income
            deptIncomeShown[d] = { ...p, manpower: mp, planManpower: p.manpower || 0, total: (p.total || 0) - (p.manpower || 0) + mp };
          });
          const effManpower = manpower + mpDelta;
          const hasActuals = actualMandi > 0 || opsConveyanceTotal > 0 || opsGensetTotal > 0 || actualExpenses > 0 || opsCasualTotal > 0 || anyMpEdited || lateChargesTotalAll > 0;
          const effFlorals = floralsWithMandi(florals);
          // genset (our genset cost, the Power tab) is part of what the deal costs us - it was worked out for the Power tab's
          // pill only and left out of the total (owner report 2026-11-03: "power is not added in the overall cost"). It sits in
          // the Lighting department (dept.power), so the departments still add up to this base.
          // Items IMS ops added on a truck at dispatch (not in the deal) - their rent is a cost of doing this event, so it is in
          // the internal cost (and so in the margin), never in what the client is billed (owner ask 2026-11-25: "internal cost
          // mai jod do"). Same rows the Inventory tab's "Added on trucks at dispatch" box lists (lib/ims/truckExtraBlocks).
          const truckExtraRowsAll = (() => {
            try {
              const eoTrucks = eventOrderFor(eventOrders, activeClientId)?.trucks;
              const inv = (dealCheckData?.inventory?.length > 0) ? dealCheckData.inventory : (dcInventoryCache || []);
              return truckExtraRowsOf(eoTrucks, inv, tripsOf, dealCheckData?.trussInv);
            } catch { return []; }
          })();
          const truckExtrasCost = truckExtraRowsAll.reduce((s, r) => s + r.total, 0);
          // Per department too, for the P&L's Inventory rental actual (owner 2026-12-28: "jo extra addons hai vo bhi p&l mai add
          // hoke dikhao") - IMS's Inventory blocked tile counts each department's own (₹35,890 in income + ₹10,800 added on trucks).
          // Kept beside deptActual's total, which stays as it was (the deal-wide actual already has truckExtrasCost).
          truckExtraRowsAll.forEach((r) => {
            const da = deptActual[r.dept];
            if (!da) return;
            da.truckExtras = (da.truckExtras || 0) + (Number(r.total) || 0);
            (da.truckExtraRows || (da.truckExtraRows = [])).push(r);
          });
          // What IMS's Inventory blocked list adds to or takes off the income it was synced with ("+₹X extra in list" / "−₹X less
          // in list" on IMS's tile) - a Truss plan edit in IMS, a Custom ceiling / masking panel no income head carries. The P&L's
          // Inventory rental actual counts it (owner 2026-12-28: "add on wala total aayega actuals mai and planned mai bina add on
          // ke total"), so a department reads IMS's figure: Simran Tenting ₹80,017 in income, ₹77,737 in IMS. P&L only, like the
          // truck extras above; worked out once a function's day has come (the P&L shows from then).
          if (anyFnPassedForPL && dcEoActuals?.deptInventory) {
            try {
              const inv = (dealCheckData?.inventory?.length > 0) ? dealCheckData.inventory : (dcInventoryCache || []);
              const tInv = dealCheckData?.trussInv;
              const sel = { ...dcEoActuals, id: dcEoActuals.id || eventOrderFor(eventOrders, activeClientId)?.id };
              let trussZones = null;
              try { trussZones = makeEventPlans({ sel, inventory: inv, blocks: {}, eventOrders: null, settings: {}, trussInv: tInv }).trussPlanOf(); } catch { trussZones = null; }
              const gaps = imsListGapsOf({ sel, inventory: inv, catToDept: (c) => sharedCatToDept(c, dealCheckData?.categoryDepartments || {}), trussInv: tInv, trussZones, depts: DEPTS });
              Object.entries(gaps).forEach(([d, g]) => { if (deptActual[d]) Object.assign(deptActual[d], g); });
            } catch (e) { console.warn("[deal-check] IMS list gaps", e); }
          }
          const base = rental + florals + transport + genset + manpower + truss + buyTotal + produceTotal + truckExtrasCost;
          // the artificial flowers sit in rental now (RC-299), and stay there once mandi is logged - our own stock's rental, as IMS's
          // Inventory blocked has it (owner 2026-12-27: "artificial ka alg mat dikha add krke dikha"; was left out from 2026-12-21)
          const rentalActualAll = rental;
          const baseActual = rentalActualAll + effFlorals + effTransport + effGenset + effManpower + casualOverAll + truss + buyTotal + produceTotal + actualExpenses + truckExtrasCost + lateChargesTotalAll;
          const gyvFixed = Math.round((hasActuals ? baseActual : base) * 0.05);
          const bufferCost = Math.round((hasActuals ? baseActual : base) * 0.03);
          const grand = base + Math.round(base * 0.05) + Math.round(base * 0.03);
          const grandActual = baseActual + gyvFixed + bufferCost;
          // The P&L reads IMS Planning's figures only, never Build's (owner 2026-12-27: "p&L mai hmesha planning wala"): planned
          // = Build's cost with each department's crew as Planning works it out (mpDelta); actual = baseActual (Ops bills where
          // logged, Planning's figure where not) - with nothing logged yet it is that same planned figure, not Build's projection.
          const plBasePlanned = base + mpDelta;
          const plGrandPlanned = plBasePlanned + Math.round(plBasePlanned * 0.05) + Math.round(plBasePlanned * 0.03);
          const plGrandActual = baseActual + Math.round(baseActual * 0.05) + Math.round(baseActual * 0.03);
          // The negotiated amount (captured on Summary before/at sale — see StudioSummary.jsx) is
          // what the client is ACTUALLY being booked at. Cost/margin here mean nothing measured
          // against the system's list-price estimate once a deal has been discounted or upsold in
          // negotiation — every margin figure in Deal Check should reflect the real deal.
          let clientRevenue = 0;
          if (Number(cli?.negotiatedAmount) > 0) {
            clientRevenue = Number(cli.negotiatedAmount);
          } else {
            try { fns.forEach(fn => { clientRevenue += calcFunctionCost(fn).grand; }); } catch {}
          }
          // Fixed-venue discount — % off THIS venue's own share of the deal amount, when a function's
          // venue is one of the Fixed Venues configured with a discount (Admin → Settings → Fixed
          // Venues). Applied to the pre-fee amount, before the agency fee is added on top — see
          // fixedVenueDealDiscount for the per-venue proration (same mechanism commission uses).
          // Deliberately kept OUT of clientRevenue/commission's own base, same reasoning as the agency
          // fee below: commission stays exactly what it was before either of these existed.
          const fvCfgForDiscount = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
          const venueDiscount = fixedVenueDealDiscount(fvCfgForDiscount, fns, (fn) => calcFunctionCost(fn).grand, clientRevenue);
          const discountedRevenue = Math.max(0, clientRevenue - venueDiscount);
          // Agency fee — flat % of the (post-discount) deal amount, billed to the guest on top of
          // everything else (Admin → Settings, default 25%). Pure Ambria income, so it always applies
          // — negotiated or not — rather than being read as an expense; the owner's own framing is
          // "this is income, not a cost".
          //
          // BUT: when negotiated, clientRevenue is already negotiatedAmount — the FINAL, all-inclusive
          // figure the salesperson typed on Summary (it directly replaces eventGrandTotal there, which
          // is itself system-total-plus-fee). Adding agencyFee on top of that a second time inflated a
          // ₹1,50,000 negotiated deal into a ₹1,87,500 "Client Quote"/"Deal amount" — a real bug, not
          // extra revenue. When negotiated, the fee is instead backed OUT of the already-final total
          // (still shown as its own figure below, just not added again), so dealAmount stays exactly
          // what was negotiated.
          const isNegotiated = Number(cli?.negotiatedAmount) > 0;
          // The deal's own fee (Event Information sidebar) when it has one, else the house rate — the same % Build and Summary bill.
          const agencyFeePct = dealAgencyFeePct(cli?.agencyFeePct, dealCheckData?.agencyFeePct);
          const agencyFee = isNegotiated
            ? Math.round(discountedRevenue - discountedRevenue / (1 + agencyFeePct / 100))
            : Math.round(discountedRevenue * agencyFeePct / 100);
          // dealAmount — what the guest is ACTUALLY billed. Un-negotiated: clientRevenue (pre-fee) +
          // agencyFee, same as eventGrandTotal's own formula. Negotiated: discountedRevenue itself —
          // it's already the final billed figure, agencyFee above is just its fee share for display.
          const dealAmount = isNegotiated ? discountedRevenue : discountedRevenue + agencyFee;
          const effGrand = hasActuals ? grandActual : grand;
          // ═══ Commission — % of the deal amount set aside per venue (IMS → Admin → Master Data →
          // Venues, one row per in-house property or outdoor venue). A booking spanning more than one
          // venue splits dealAmount across them by each venue's own share of the system cost
          // (fns.length===1 just gets 100% of it, no proration needed). Salespeople can override the
          // computed amount per venue (cli.commissionOverrides), same pattern as negotiatedAmount.
          // Computed BEFORE profitPct below — it is a real payout out of this deal's revenue, so the
          // margin/profit figure has to come out net of it, not just net of production cost + GYV/
          // buffer. It stays OUT of `grand`/`base` (production cost) itself: those feed department
          // income splits and IMS's per-department project total, and commission isn't a department's
          // production cost — it is a company-level venue payout, so it is subtracted only where
          // profit is actually measured.
          //
          // Based on dealAmount (fee-INCLUSIVE — what the guest is actually billed), not the pre-fee
          // clientRevenue: a venue's commission agreement is a cut of the total money changing hands
          // through the deal, and this is exactly what every other "Deal amount"/"Client Quote" figure
          // in Deal Check (the bottom strip, the GYV tab) already means by that name — clientRevenue
          // here would have been the one place quietly showing something smaller under the same label.
          const venueCommissionRates = dealCheckData?.venueCommission || {};
          const venueParentsForComm = dealCheckData?.venueParents || {};
          const resolveCommVenue = (vn) => venueParentsForComm[vn] || vn;
          let totalFnGrandForComm = 0;
          const fnGrandByVenue = {};
          fns.forEach(fn => {
            const vKey = resolveCommVenue(fn.fnVenue || "");
            if (!vKey) return;
            let g = 0; try { g = calcFunctionCost(fn).grand; } catch {}
            fnGrandByVenue[vKey] = (fnGrandByVenue[vKey] || 0) + g;
            totalFnGrandForComm += g;
          });
          const commissionOverrides = cli?.commissionOverrides || {};
          let commissionTotal = 0;
          const venueKeys = Object.keys(fnGrandByVenue);
          const commissionByVenue = venueKeys.map(vKey => {
            const share = totalFnGrandForComm > 0 ? fnGrandByVenue[vKey] / totalFnGrandForComm : (venueKeys.length === 1 ? 1 : 0);
            const revenueShare = dealAmount * share;
            const pct = Number(venueCommissionRates[vKey]) || 0;
            const defaultAmt = Math.round(revenueShare * pct / 100);
            const overrideVal = commissionOverrides[vKey];
            const hasOverride = typeof overrideVal === "number" && isFinite(overrideVal);
            const finalAmt = hasOverride ? overrideVal : defaultAmt;
            commissionTotal += finalAmt;
            return { venue: vKey, revenueShare, pct, defaultAmt, overrideVal: hasOverride ? overrideVal : null, finalAmt };
          });
          // Profit measured against dealAmount (fee included) — the fee is pure additional revenue
          // with no offsetting cost, so it flows straight through to profit, same as the owner asked.
          const profitPct = dealAmount > 0 ? Math.round(((dealAmount - effGrand - commissionTotal) / dealAmount) * 100) : 0;
          // ── SMART-QUOTE-DRIVEN LIVE FIGURES (shared) ──
          // Computed once here, off the SAME effGrand/commissionTotal/dealAmount every other field
          // above already uses, so every tab that reads it (GYV & Buffer's profitability chips,
          // Commission's own summary) sees one number instead of each re-deriving its own copy that
          // can drift. Mirrors GYV & Buffer's own quote-calculator formula exactly. isSold gates it
          // the same way that calculator does — a booked deal's quote is negotiated and done.
          const smartQuoteActive = !isSold && dcDesiredMargin !== null;
          const smartInternalCost = effGrand + commissionTotal;
          const smartOrigProfitPct = dealAmount > 0 ? Math.round(((dealAmount - smartInternalCost) / dealAmount) * 100) : 0;
          const smartDesiredPct = dcDesiredMargin !== null ? dcDesiredMargin : smartOrigProfitPct;
          // Commission is a % of the deal amount, so it SCALES with the revised quote (see
          // liveCommissionTotal below) rather than staying fixed at commissionTotal's original
          // rupee value. Solving smartInternalCost/(1-desiredPct/100) treated commission as fixed
          // while liveCommissionTotal still scales it against whatever quote that solve produces —
          // so the Net Profit chip (liveQuote - effGrand - liveCommissionTotal) always undershot the
          // desiredPct the salesperson picked, by exactly the extra commission the higher quote
          // pulls in (confirmed: 15% chosen showed as 14% actual). Solving
          // quote − effGrand − commRate·quote = (desiredPct/100)·quote for quote instead gives
          // effGrand / (1 − commRate − desiredPct/100), which folds the scaling into the solve
          // itself so the realized margin matches what was picked.
          const commRate = dealAmount > 0 ? commissionTotal / dealAmount : 0;
          const smartRevisedQuoteDenom = 1 - commRate - smartDesiredPct / 100;
          const smartRevisedQuote = !smartQuoteActive ? dealAmount
            : (smartRevisedQuoteDenom > 0 ? Math.round(effGrand / smartRevisedQuoteDenom) : smartInternalCost);
          // liveQuote/liveCommissionTotal: what any "what does this deal look like right now" display
          // should read instead of dealAmount/commissionTotal when the calculator is engaged. Commission
          // scales proportionally with the live quote at the SAME blended rate (commissionTotal/dealAmount)
          // — a one-way "quote moved, so commission follows" step, not fed back into the solve above.
          const liveQuote = smartQuoteActive ? smartRevisedQuote : dealAmount;
          const liveCommissionTotal = (smartQuoteActive && dealAmount > 0) ? Math.round(commissionTotal * (liveQuote / dealAmount)) : commissionTotal;
          return { rental, florals, transport, genset, manpower, truss, buyTotal, produceTotal, truckExtrasCost, base, gyvFixed, bufferCost, grand, clientRevenue, venueDiscount, agencyFee, agencyFeePct, dealAmount, profitPct, fns, dept, DEPTS, deptInv, deptMp, mpRateByType, byFn,
            mpPhases: dcMpPhases, mpSchedule, mpSharedTotals, deptDirectMap, directTotal, labourUsageByDept, labourUsageTotal, manpowerDetail, manpowerPlan: dcMpPlan,
            hasActuals, plGrandPlanned, plGrandActual, actualMandi, opsMandiTotal, mandiSource, actualExpenses, rentalActualAll, effFlorals, effTransport, transportSource, opsConveyanceTotal, floralsArtificial, effGenset, gensetSource, opsGensetTotal, opsCasualTotal, casualOverAll, transportEstimate, transportSent, spentByDept, baseActual, grandActual, lateChargesTotalAll, projFlorals: florals, effManpower, mpDelta, deptActual, deptIncomeShown,
            commissionByVenue, commissionTotal,
            smartQuoteActive, smartOrigProfitPct, smartDesiredPct, liveQuote, liveCommissionTotal };
        })();
        // Read by the settle effect above — every figure the sidebar, tab pills and project total show.
        dcPriceSigRef.current = [dcCostRollup.grand, dcCostRollup.grandActual, dcCostRollup.dealAmount, dcCostRollup.commissionTotal, dcCostRollup.manpower, dcCostRollup.florals,
          ...(dcCostRollup.byFn || []).map(b => b.rental + b.truss + b.florals + b.transport + b.genset + b.production + b.buying)]
          .map(n => Math.round(Number(n) || 0)).join("|");

        // Deal Check's own live "fabric beyond stock" preview (Buying tab) — built off the SAME
        // aggregation (buildDealFabricPlan) that gets pushed to IMS as event_orders.fabricPlan below,
        // so the Buying tab can never show a different shortfall than what Deal Check itself prices on
        // the Truss tab (DCTrussTab's own per-zone warning) or what the auto-purchase engine buys
        // against once sold. No same-day contention with other deals here (Studio has no visibility
        // into other events' demand) — that's IMS Dept Ops' own job (eventFabricBuyLines).
        // Deliberately NOT folded into dcPriceSigRef above: this never changes a billed number (D10 —
        // the shortfall ₹ shown is informational only, "already in Truss cost"), so it must never be
        // part of what triggers the settle effect / Apply-changes diffing.
        const dcFabricBuy = (() => {
          const emptyPlan = { liza: [], masking: [], curtain: [] };
          const tInv = dealCheckData?.trussInv;
          if (!tInv) return { plan: emptyPlan, lines: [], unassigned: [] };
          let plan = emptyPlan;
          try { plan = buildDealFabricPlan({ fns: dcCostRollup.fns || [], trussInv: tInv, libItems, paletteCatalogue: imsPaletteCatalogue, inventory: dcInventoryCache }); }
          catch { return { plan: emptyPlan, lines: [], unassigned: [] }; }
          try { return { plan, ...fabricBuyLinesFromNeed(plan, fabricStockIndex(tInv)) }; }
          catch { return { plan, lines: [], unassigned: [] }; }
        })();

        // Deal Check's own live "artificial flowers beyond stock" preview (Buying tab) — the Mapping-
        // flower sibling of dcFabricBuy above, built off the SAME per-function mappedItems
        // (calcFnFloralSourcingCost, already called for the florals cost rollup this render — no
        // second floral-engine pass) that gets pushed to IMS as event_orders.artFlowerPlan below, so
        // this can never disagree with what the artificial-flower auto-purchase engine buys against
        // once sold. No same-day contention with other deals here, same reasoning as dcFabricBuy.
        const dcArtFlowerBuy = (() => {
          let plan = { byItem: [] };
          try { plan = buildArtFlowerPlan(dcCostRollup.fns || [], fnFloralForIms); }
          catch { return { plan, lines: [] }; }
          try { return { plan, ...artFlowerBuyLinesFromNeed(plan, artFlowerStockIndex(dcInventoryCache)) }; }
          catch { return { plan, lines: [] }; }
        })();

        // ── Build + auto-push the department snapshot to IMS whenever Deal Check is open (any tab),
        // so Dept Ops mirrors Studio without anyone navigating to the Dept Income tab. ──
        const dcSeasonMap = dealCheckData?.seasonMap || {};
        const dcMandiMult = dealCheckData?.mandiPriceMultipliers || {};
        const dcBookingDate = (dcCostRollup.fns || []).map(f => f.fnDate).filter(Boolean).sort()[0] || "";
        const dcSeasonKey = dcSeasonMap[dcBookingDate] || "non_saya";
        const dcSeasonInfo = { key: dcSeasonKey, mult: dcMandiMult[dcSeasonKey] || 1, label: (dcSeasonKey === "kings" || dcSeasonKey === "heavy_saya") ? "Saya" : dcSeasonKey === "competition" ? "Competition" : "Non-Saya" };
        // The Florals tab's figures for every function, pushed along with the snapshot (built only when one is
        // actually being saved — it re-runs the floral engine once per function).
        const floralDetailAll = () => {
          try {
            const out = {};
            (collectAllFunctionData ? collectAllFunctionData() : []).forEach(fn => { const d = calcFnFloralDetail ? calcFnFloralDetail(fn) : null; if (d) out[fn.fnIdx] = d; });
            return Object.keys(out).length ? out : null;
          } catch { return null; }
        };
        // ── NEVER PUSH A HALF-LOADED DEAL CHECK ──
        // openDealCheck clears dealCheckData and refetches it on every open, but this overlay renders (and its totals move) all the while. The crew
        // plan, truss and labour rules all come from that data: pushed before it arrived, the department snapshot had no manpower at all, and
        // IMS showed ₹0 manpower and no truss for the event until the next push. So nothing goes to IMS until the fetch is done and the
        // labour schemes are in; the push that follows once they are carries the real figures.
        const dcDataReady = !!dealCheckData && !ctx.dealCheckLoading && Object.keys(dealCheckData.dihariSchemes || {}).length > 0;
        const persistWithDetail = (snap) => (dcDataReady ? persistDeptSnapshot(snap && !snap.floralDetail ? { ...snap, floralDetail: floralDetailAll() } : snap) : Promise.resolve(false));
        const buildDeptSnapshot = () => {
          let floralPlan = { projected: 0, flowers: [] };
          // Artificial flowers/greens used to exist only inside floralPlan (the Deal Check breakdown
          // panel's own read) — never as a line in deptInv, so Dept Ops' Floral truck-loading list and
          // Planning never saw them as an actual item to load/count (owner report, 2026-11-12: Deal
          // Check shows 974 bunches / 60.88kg of artificial flowers, but Floral's truck screen has no
          // row for it at all — only the real inventory props like vases/stands). Built here (qty in
          // BUNCHES, the physical countable unit — matches TruckCapacityEditor's own "bunch" unit for
          // this pseudo-sub, not the derived kg figure) and folded into `inventory` below, non-
          // mutating: buildDeptSnapshot can run more than once per render (two different "push to IMS"
          // buttons both call it against the same render's dcCostRollup), so a `.push()` straight onto
          // dcCostRollup.deptInv.Floral would duplicate the row on a second push in the same render.
          let floralArtificialExtra = null;
          try {
            // Artificial sourcing rates (bunches→kg→₹) — captured so IMS Dept Ops can show the "how".
            const afBPK = Number(dealCheckData?.artificialFlowerBunchesPerKg ?? 16) || 16;
            const agBPK = Number(dealCheckData?.artificialGreenBunchesPerKg ?? 23) || 23;
            const afRate = Number(dealCheckData?.artificialFlowerRatePerKg ?? 50);
            const agRate = Number(dealCheckData?.artificialGreenRatePerKg ?? 40);
            const agg = {}; let artTotal = 0, afBunches = 0, agBunches = 0, incReal = 0, incArt = 0;
            // Which SPECIFIC artificial-bunch colour(s) to actually pull — the salesperson's own
            // manual Color Split (dcArtFlowerAlloc, Deal Check's Florals tab), keyed by imsId so it's
            // a real, pickable inventory item. Without this, IMS only ever saw one lump "artificial
            // flowers" ₹ total with no colour breakdown — the Color Split itself never left Studio.
            const colorSplitAgg = {};
            (dcCostRollup.fns || []).forEach((fn, fi) => {
              const r = fnFloralForIms(fn);
              artTotal += r.totalArtificial || 0;
              afBunches += r.artFlowerBunches || 0; agBunches += r.artGreenBunches || 0;
              incReal += r.income?.real || 0; incArt += r.income?.art || 0;
              // Keyed across every function by flower name + COLOUR, not name alone — two functions
              // commonly share a species (e.g. Haldi + Mehendi both using carnation himachal), but
              // keying by name alone used to merge them into one bucket: whichever function's row got
              // iterated FIRST permanently decided the colour for every later function's rows of that
              // same flower too, silently folding a different colour's qty/cost in uncredited. This is
              // the live snapshot-push path for an already-booked deal, the one that runs every time
              // Deal Check is open (unlike markSold, which only runs once at booking) — confirmed
              // live, 2026-11-02 (Sangeeta): Haldi's yellow guldavari star and Wedding's white both
              // showed as one yellow-only line.
              (r.breakdown || []).forEach(f => {
                const colourKey = f.colorVariant?.label || (Array.isArray(f.colorPrefs) ? f.colorPrefs.map(p => p.label).join("/") : "") || "";
                const key = colourKey ? `${f.name}¦${colourKey}` : f.name;
                if (!agg[key]) agg[key] = { name: f.name, qty: 0, cost: 0, unit: f.unit, colorVariant: f.colorVariant || null, colorPrefs: f.colorPrefs || null };
                agg[key].qty += f.qty; agg[key].cost += f.cost;
              });
              // rate: the true per-unit price (qty is already whole-unit-respecting, from
              // calcFnFloralSourcingCost's own breakdown) — IMS's mandi list seeds its ₹/unit field
              // from this directly now, instead of back-deriving one from cost÷qty.
              (dcArtFlowerAlloc?.[fi] || []).forEach(a => {
                if (!a?.id || !(Number(a.qty) > 0)) return;
                if (!colorSplitAgg[a.id]) colorSplitAgg[a.id] = { imsId: a.id, name: a.name || "", qty: 0 };
                colorSplitAgg[a.id].qty += Number(a.qty) || 0;
              });
            });
            const flowers = Object.values(agg).map(f => ({ ...f, rate: f.qty > 0 ? Math.round((f.cost / f.qty) * 100) / 100 : 0 })).sort((a, b) => b.cost - a.cost);
            if (artTotal >= 1) flowers.push({ name: "Artificial flowers / greens", qty: 0, cost: Math.round(artTotal), unit: "per kg", artificial: true });
            const flowerKg = afBunches / afBPK, greenKg = agBunches / agBPK;
            const colorSplit = Object.values(colorSplitAgg).map(c => ({ ...c, qty: Math.round(c.qty * 100) / 100 }));
            // Full artificial derivation (bunches ÷ bunches-per-kg = kg × ₹/kg = cost), flowers + greens.
            const artificial = (afBunches + agBunches) > 0 ? { flowerBunches: Math.round(afBunches), greenBunches: Math.round(agBunches), flowerBPK: afBPK, greenBPK: agBPK, flowerRate: afRate, greenRate: agRate, flowerKg: Math.round(flowerKg * 100) / 100, greenKg: Math.round(greenKg * 100) / 100, flowerCost: Math.round(flowerKg * afRate), greenCost: Math.round(greenKg * agRate), total: Math.round(artTotal), ...(colorSplit.length ? { colorSplit } : {}) } : null;
            // Billed floral income split (what the client pays at real vs artificial rates).
            const income = { real: Math.round(incReal), artificial: Math.round(incArt), total: Math.round(incReal + incArt) };
            // byFn — see floralPlanByFn's own header (lib/studio/floralCost.js): Dept Ops' Mandi
            // Shopping List reads this to show one tab per function instead of one combined total.
            // Mirrors StudioApp.jsx's identical persistBuildLayoutSnapshot-area wiring exactly (same
            // iteration this block's own agg loop above already runs, same calcFn signature) so the
            // two floralPlan builders stay unable to drift, per this file's own established rule.
            const byFn = floralPlanByFn(dcCostRollup.fns || [], fnFloralForIms);
            floralPlan = { projected: Math.round(flowers.reduce((s, f) => s + f.cost, 0)), flowers, artificial, income, byFn, season: dcSeasonInfo, capturedAt: Date.now() };
            // `sub: "Artificial Flowers"` on BOTH rows (greens included) — Studio's own guest-facing
            // truck/transport cost (StudioApp.jsx's addSub call sites) already lumps flower + green
            // bunches into that ONE sub-category's capacity; a separate "Artificial Greens" capacity
            // would only ever be read by IMS's own truck count here, never by Studio's, so the two
            // would silently disagree on how many trucks a Floral load needs (caught by review,
            // 2026-11-12). Sharing the one sub keeps both sides reading the same number.
            // total/unit are deliberately 0 — DepartmentOpsTab.jsx's `invBlockedTotal` already adds
            // this SAME ₹ figure on top of deptInv's own sum via its own `artStockTotal` (owner ask
            // 2026-11-11, reads floralPlan.artificial.total directly) specifically because these
            // weren't deptInv rows at all yet; giving these new rows a real ₹ total too would double
            // it. The point of adding these rows is only the physical qty (bunches) — for the truck-
            // loading checklist and its per-truck capacity math — not the cost, which is already
            // tracked and shown correctly elsewhere (Deal Check's own Floral breakdown).
            // qty rounds UP from the raw (pre-display-rounded) bunch count, not artificial.flowerBunches/
            // greenBunches (Math.round) — a 10.4-bunch total rounds down to 10 there, but genuinely
            // needs an 11th bunch physically pulled and loaded (same "round up, never down" rule the
            // Dept PDF's own artBunches already applies, deptBookHtml.js, 2026-10-31 owner ask). This
            // ceils the WHOLE-EVENT sum, not per-ARRANGEMENT like the PDF's own artBunches does (that
            // needs floralDetailAll()'s artZones, too costly to re-derive here on every render) — so it
            // can still undercount slightly versus the PDF's own more precise per-arrangement total
            // (e.g. ten 10.4-bunch arrangements ceils to 104 here but 110 there), but it is strictly no
            // WORSE than the plain Math.round this replaces, never better to round down and short a load.
            // stockOnly: true — flags the row to DepartmentOpsTab.jsx so its card hides Rate/Total
            // (both genuinely 0 here) and its "💡 How" popup, instead of showing a confusing
            // "Rate ₹0 × 974 … synced before the breakdown existed" that reads as a bug it isn't
            // (review finding, 2026-11-12).
            // qty is in KG (owner ask, 2026-11-13 — truck planning reads kg, not bunches, same unit
            // the Deal Check breakdown panel's own kg figure already uses). qtyUnit carries the label
            // through for any card that reads it, matching artificial.flowerKg/greenKg exactly (both
            // already rounded to 2dp there) — no separate rounding/ceiling needed here the way the
            // whole-bunch count used to (a kg amount doesn't round up to a "whole bunch" unit).
            if (artificial) {
              const rows = [];
              if (artificial.flowerKg > 0) rows.push({ name: "Artificial flowers", photo: "", qty: artificial.flowerKg, qtyUnit: "kg", unit: 0, total: 0, sub: "Artificial Flowers", stockOnly: true });
              if (artificial.greenKg > 0) rows.push({ name: "Artificial greens", photo: "", qty: artificial.greenKg, qtyUnit: "kg", unit: 0, total: 0, sub: "Artificial Flowers", stockOnly: true });
              if (rows.length) floralArtificialExtra = rows;
            }
          } catch {}
          // Manpower plan + per-dept detail are computed once in dcCostRollup (so the actuals delta and
          // this snapshot stay identical). Reuse them here rather than recomputing.
          const manpowerPlan = dcCostRollup.manpowerPlan || [];
          const manpowerDetail = dcCostRollup.manpowerDetail || {};
          const incomeRounded = {}; Object.entries(dcCostRollup.dept || {}).forEach(([d, v]) => { incomeRounded[d] = {}; Object.entries(v || {}).forEach(([k, n]) => { incomeRounded[d][k] = typeof n === "number" ? Math.round(n) : n; }); });
          // Fabric demand per type + colour (for the Fabric head's stock-vs-requirement / reorder panel).
          // Same aggregation the Buying tab's own live preview already computed this render
          // (dcFabricBuy, above) — reused here rather than recomputed, so the two can never disagree.
          const fabricPlan = dcFabricBuy.plan;
          // Mapped-item (artificial-flower) demand — same reuse reasoning as fabricPlan just above.
          const artFlowerPlan = dcArtFlowerBuy.plan;
          // Deal value: the negotiated amount stays frozen once booked (owner decision — no silent
          // auto-update); this only surfaces the delta so a salesperson can see and choose to apply
          // it. bookedSystemTotal is the live-build baseline captured at booking (or the last Apply);
          // missing it (a deal booked before this existed) means "no known baseline yet" — treated as
          // zero pending rather than a false-positive full-total delta.
          const negotiatedAmount = Number(activeClient?.negotiatedAmount) || 0;
          const hasNegotiated = negotiatedAmount > 0;
          // Build's billed total (StudioApp dcPlainPricing eventGrandTotalBilled): the quote, incl. artificial stock billed real -
          // Deal Check's own eventGrandTotal is the plain display figure
          const quotedTotal = eventGrandTotalBilled ?? eventGrandTotal;
          const dealValue = hasNegotiated
            ? { amount: Math.round(negotiatedAmount), pending: activeClient?.bookedSystemTotal != null ? Math.round(quotedTotal - activeClient.bookedSystemTotal) : 0 }
            : { amount: Math.round(quotedTotal || 0), pending: 0 };
          // ── PER-DEPARTMENT TRUCK ROWS, FOR THE IMS SETUP BOOK ──
          // The Transport tab groups its truck-capacity rows by department while it DRAWS them,
          // and nothing ever wrote that grouping down. The only transport figure reaching IMS was
          // the booking's whole truck cost, filed to the Transport department wholesale by the
          // addD("Transport", …) call in dcCostRollup — so every other department's book showed
          // transport as zero and could not say which trucks its own props account for.
          // Classified exactly as the tab classifies it, so the two can never disagree: the
          // contributing inventory item's own category first, then the Sub-Categories tab's
          // admin-set grouping, then keyword-matching the row's own label.
          let transportPlan = null;
          try {
            const subcatCatLabelById = {};
            (rcSubcatFactors || []).forEach(r => { if (r?.id && r.category_label) subcatCatLabelById[r.id] = r.category_label; });
            const byDept = {}; const tiers = new Set();
            let totalTrucks = 0, totalCost = 0;
            (dcCostRollup.fns || []).forEach((fn, fi) => {
              let bd = null; try { bd = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ }
              const tr = bd?.transport; if (!tr) return;
              totalTrucks += Number(tr.trucks) || 0;
              totalCost += Number(tr.truckTotal) || 0;
              if (tr.tierLabel) tiers.add(String(tr.tierLabel));
              const fnLabel = [fn?.type || `Function ${fi + 1}`, fn?.date].filter(Boolean).join(" · ");
              (tr.breakdown || []).forEach(r => {
                const subcatCat = subcatCatLabelById[r.subKey];
                const classifyText = r.invCat || ((subcatCat && subcatCat !== "Other") ? subcatCat : r.label);
                const d = r.isBuffer ? "Buffer" : sharedCatToDept(classifyText, dealCheckData?.categoryDepartments);
                const slot = byDept[d] = byDept[d] || { trucks: 0, rows: [] };
                const t = Number(r.trucks) || 0;
                slot.trucks += t;
                slot.rows.push({ fn: fnLabel, label: r.label, qty: Number(r.qty) || 0, unit: r.unit || "", perTruck: Number(r.perTruck) || 0, trucks: Math.round(t * 100) / 100, buffer: !!r.isBuffer, ...(r.flat > 0 ? { flat: Number(r.flat) } : null) });
              });
            });
            Object.values(byDept).forEach(v => { v.trucks = Math.round(v.trucks * 100) / 100; });
            transportPlan = { byDept, totalTrucks: Math.round(totalTrucks * 100) / 100, truckTotal: Math.round(totalCost), tierLabel: [...tiers].join(", "), capturedAt: Date.now() };
          } catch { /* a book extra — never fail the whole department sync over it */ }
          const inventory = floralArtificialExtra
            ? { ...dcCostRollup.deptInv, Floral: [...(dcCostRollup.deptInv.Floral || []), ...floralArtificialExtra] }
            : dcCostRollup.deptInv;
          return { income: incomeRounded, inventory, floralPlan, manpowerPlan, manpowerDetail, season: dcSeasonInfo, fabricPlan, artFlowerPlan, mpPhases: dcCostRollup.mpPhases || null, dealValue, transportPlan };
        };
        // Deliberately NOT gated on scanOutOfStockElements, unlike syncToOps/markSold/
        // applyBookedChanges/the sold-deal reconcile above: confirmed by reading persistDeptSnapshot
        // in full (StudioApp.jsx) — this silent, 200ms-debounced push only ever writes the
        // deptIncome/deptInventory DISPLAY snapshot into event_orders.data (what IMS Dept Ops shows);
        // it never touches the real `blocks` reservation (reconcileSoldInventoryBlocks's job alone,
        // triggered separately). Gating it would mean a stale display with no warning the moment
        // someone opens Deal Check on a deal with a shortage, for no correctness gain — and popping
        // the hard-block modal out of nowhere while this fires mid-typing would be its own regression.
        if (isSold && persistDeptSnapshot) {
          // Department $ totals alone miss a flower SWAP that happens to leave a department's
          // rounded total unchanged (two similarly-priced flowers) — the mandi list's actual
          // composition (which flower ops should shop for) genuinely changed, but nothing here
          // would have noticed it, so IMS kept showing the pre-swap flower indefinitely. Folding
          // the floral plan's own flower names/qty into the signature catches that too. Computed
          // once here (rather than only inside the setTimeout below, which used to build it a
          // second time either way) so the signature and the persisted snapshot can never disagree
          // about what floralPlan actually looked like at this render.
          const _deptSnap = buildDeptSnapshot();
          const _sig = JSON.stringify([
            (dcCostRollup.DEPTS || []).map(d => Math.round(dcCostRollup.dept?.[d]?.total || 0)),
            (_deptSnap.floralPlan?.flowers || []).map(f => `${f.name}:${Math.round((f.qty || 0) * 100)}:${f.colorVariant?.label || ""}:${(f.colorPrefs || []).map(p => p.label).join("/")}`),
            // Catches a Color Split edit on its own — same dept totals and flower names/qty, just a
            // different artificial-bunch colour mix — which the two lines above wouldn't notice.
            (_deptSnap.floralPlan?.artificial?.colorSplit || []).map(c => `${c.imsId}:${c.qty}`),
            // the deal value / pending (Build's billed total): artificial stock running short moves it with no department total changing
            [_deptSnap.dealValue?.amount ?? null, _deptSnap.dealValue?.pending ?? null],
          ]);
          // dcPriceSettled too (2026-12-27, mehak 27th Dec): a fresh open passes through a state with no Deal Check cards for well
          // under a second (Furniture/Lighting ₹0, Floral rental 13,894 of 73,118) and that state went to IMS first, the right one
          // 0.7 s later - every IMS background sync of the deal wrote both, and the sweep counts a deal done at the FIRST write.
          // IMS now gets the figures once they have stood still for 1.5 s - the same moment this screen stops covering its prices.
          if (dcDataReady && dcPriceSettled && deptSyncRef.current !== _sig) { deptSyncRef.current = _sig; clearTimeout(deptSyncTimerRef.current); deptSyncTimerRef.current = setTimeout(() => { try { persistWithDetail(_deptSnap); } catch {} }, 200); }
        }

        return (
          // The background here is a FALLBACK. .dc-wash covers it with an opaque fill of its own, so
          // the colour that shows is the one on .dc-wash in the stylesheet. Left as the app's own
          // cream so that if the wash ever fails to render, what shows through is the page colour.
          // top starts BELOW the measured navbar, and the z-index drops under the header's own 50 (set in
          // lib/studio/styles.js) so the bar is not merely visible but REACHABLE — Manage, the step nav
          // and the avatar all still take clicks. inset:0 at 9000 gave neither.
          // 45 rather than something small: it still has to cover the Summary page underneath, whose
          // rails sit at 40. Between the page and the header is the whole available room.
          // The modals inside Deal Check keep their 9100/9200 and are meant to: a focused dialog should
          // cover the navbar, which is exactly what those still do.
          <div className="dc-root" style={{position:"fixed",left:0,right:0,bottom:0,top:navH,zIndex:45,background:"#FAF9F6",display:"flex",flexDirection:"column"}}>
            {/* data-img, not a conditional tree: the artwork and the CSS wash are the same LAYER, so
                one attribute switching which of them paints keeps a single element to reason about.
                The blobs, bands and grain stay in the markup and are hidden by CSS when the image is
                present — the artwork already carries its own waves and gold line-work, and laying the
                generated wash over it would only muddy both. */}
            <div className="dc-wash" data-img={DC_BG?"1":"0"} aria-hidden="true"
              style={DC_BG?{backgroundImage:`url(${DC_BG})`}:undefined}>
              <span className="dc-wash-a"/><span className="dc-wash-b"/><span className="dc-wash-c"/>
              <svg className="dc-bands" viewBox="0 0 1200 960" preserveAspectRatio="none" focusable="false">
                {WASH_BANDS.map((b,i)=>(
                  <path key={i} d={b.d} fill="none" stroke={b.c}
                    strokeOpacity={b.o} strokeWidth={b.w} strokeLinecap="round"/>
                ))}
              </svg>
              <i className="dc-grain"/>
            </div>
            {/* Hover layer. Everything here is inline-styled, and inline styles cannot express
                :hover — so the tab strip and the cost chips had no feedback at all and read as
                labels rather than things you can point at. */}
            <style>{`
@keyframes dcSk{0%{background-position:100% 0}100%{background-position:-100% 0}}
.dc-sk{background:linear-gradient(90deg,rgba(26,26,46,0.06) 25%,rgba(26,26,46,0.12) 37%,rgba(26,26,46,0.06) 63%);background-size:200% 100%;animation:dcSk 1.3s ease-in-out infinite}
.dc-sk-inv{background:linear-gradient(90deg,rgba(255,255,255,0.10) 25%,rgba(255,255,255,0.22) 37%,rgba(255,255,255,0.10) 63%);background-size:200% 100%}
@media (prefers-reduced-motion:reduce){.dc-sk{animation:none}}
.dc-tab{transition:background .14s ease,color .14s ease,border-color .14s ease}
/* Navy IS the selected state (see the inline style on the button), so hover must not also be navy —
   two tabs reading as chosen at once is worse than no hover at all. A cold tab warms toward navy
   instead: a pale ink wash with ink text, which says "this is where you are pointing" and still
   leaves the filled tab as the only selected one.
   Was rgba(26,26,46,0.05) — 5% black, invisible over the overlay's artwork. !important because both
   properties are set inline on the button and would otherwise win. */
.dc-tab[data-on="0"]:hover{background:#EAE7F2 !important;color:#221C42 !important;border-color:rgba(34,28,66,0.30) !important}
/* The selected tab deepens a step rather than sitting inert — without this the one tab you cannot
   press is also the only one that ignores the pointer entirely. */
.dc-tab[data-on="1"]:hover{background:#171233 !important}
.dc-chip{transition:background .14s ease,box-shadow .16s ease,transform .12s ease}
.dc-chip:hover{background:rgba(26,26,46,0.09) !important;box-shadow:0 3px 10px -6px rgba(26,26,46,0.5);transform:translateY(-1px)}
/* ── INVENTORY TAB ──
   Shadow rules carry !important: these elements set boxShadow inline, and an inline property beats a
   stylesheet rule without it. Buttons darken by filter instead, so one rule covers every base colour.
   Hover only on what you can act on — a static tile that lights up teaches nothing. */
.dci-card{transition:box-shadow .18s ease,border-color .18s ease}
.dci-card:hover{box-shadow:0 2px 6px rgba(26,26,46,.09),0 10px 26px rgba(26,26,46,.11) !important}
.dci-row{transition:background .14s ease}
.dci-row:hover{background:#FAFBFC !important}
.dci-btn{transition:filter .15s ease,transform .12s ease}
.dci-btn:hover{filter:brightness(.94)}
.dci-btn:active{transform:translateY(1px)}
.dci-thumb{transition:transform .14s ease,box-shadow .14s ease}
.dci-thumb:hover{transform:translateY(-2px);box-shadow:0 6px 14px -6px rgba(26,26,46,.45)}
/* Item cards, two to a row. GRID, not flex-wrap: with flex the last card in an odd row grows to
   fill the width, so a zone with three items showed two normal cards and one stretched to double
   — it read as a different, more important kind of card rather than the leftover of a pair.
   A grid column keeps its width whether or not anything sits beside it. minmax(0,1fr) rather than
   1fr so a long item name can't push a column past its share. */
.dci-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;align-items:stretch}
/* Stepping down rather than dropping straight to one: at three columns a card is ~33% of the width,
   so the point where the split editor's dropdown, qty box and "5 avail" stop sharing a line arrives
   sooner. Two columns from 1400px, one from 980px — the same threshold the two-column layout used. */
@media (max-width:1400px){.dci-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:980px){.dci-grid{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion: reduce){
  .dci-card,.dci-row,.dci-btn,.dci-thumb{transition:none}
  .dci-btn:active,.dci-thumb:hover{transform:none}
}
@media (prefers-reduced-motion: reduce){
  .dc-tab,.dc-chip{transition:none}
  .dc-chip:hover{transform:none}
}
/* ═══ THE APP'S GROUND ═══
   Same wash every other screen has, from the same lib. Deal Check was a flat #FAF9F6 fill, which is
   the right colour and nothing else — opening it stepped out of the app and into a plain document.
   The wash paints its OWN opaque colour, so it covers the root's fill: the ground you actually see is
   set here, not on the overlay. (That cost two commits to learn on the cost sheet.)
   translateZ + backface + contain:paint keep it on its own layer and keep its repaints from escaping.
   No mix-blend-mode on the blobs: they drift, and a blended moving element re-composites against its
   backdrop every frame — the thing that was flickering the other pages on Mac. Over a near-white
   ground multiply returns the colour anyway, so there is nothing to miss. */
/* TURNED DOWN, AND WARMED. The base was #F3F1F8 — a violet-grey — under a rose blob at 0.26 and a
   violet one at 0.18, and the three together read as a pink-and-blue wash rather than as the app's
   ground. On the other pages that same wash sits behind photographs and cream cards; here it sits
   behind a table of rupee figures, and a coloured ground competes with the only thing on screen that
   matters.
   Base moved to a warm off-white (near the app's own #FAF9F6, a shade deeper so the glass panes still
   have something to read against), and every blob roughly halved. Enough left that the surface is not
   a flat fill — the panes still catch a difference across their width — without any of it being a
   colour you notice. */
.dc-wash{position:absolute;inset:0;z-index:0;pointer-events:none;overflow:hidden;
  transform:translateZ(0);backface-visibility:hidden;contain:paint;background:#F7F5F1}
.dc-wash span{position:absolute;display:block;filter:blur(80px)}
.dc-wash-a{width:760px;height:700px;top:-190px;left:-120px;
  border-radius:62% 38% 46% 54% / 54% 47% 53% 46%;
  background:radial-gradient(circle,rgba(201,169,110,0.15) 0%,rgba(201,169,110,0) 70%)}
.dc-wash-b{width:640px;height:700px;top:90px;right:-170px;
  border-radius:41% 59% 66% 34% / 38% 62% 38% 62%;
  background:radial-gradient(circle,rgba(214,158,140,0.10) 0%,rgba(214,158,140,0) 72%)}
.dc-wash-c{width:740px;height:660px;top:520px;left:18%;
  border-radius:55% 45% 33% 67% / 61% 39% 61% 39%;
  background:radial-gradient(circle,rgba(124,92,214,0.07) 0%,rgba(124,92,214,0) 74%)}
.dc-bands{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:blur(24px)}
/* ── THE ARTWORK, WHEN THERE IS ONE ──
   cover + center, and NOT background-attachment:fixed. Fixed makes the browser re-composite the image
   against the scroll position on every frame, which is the same per-frame cost that was flickering
   these pages on Mac — and it buys nothing here, because this layer does not scroll. The costing table
   scrolls inside its own pane; the ground stays put either way.
   The generated wash is hidden rather than removed, so pulling the file out restores it untouched. */
.dc-wash[data-img="1"]{background-size:cover;background-position:center;background-repeat:no-repeat}
.dc-wash[data-img="1"] span,
.dc-wash[data-img="1"] .dc-bands,
.dc-wash[data-img="1"] .dc-grain{display:none}
.dc-grain{position:absolute;inset:0;pointer-events:none;opacity:.5;mix-blend-mode:multiply;
  background-image:${GRAIN_URL};background-size:220px 220px}
/* Static, so this blend is composited once — it is the moving ones that cost. */
.dc-root > *:not(.dc-wash){position:relative;z-index:1}
/* ═══ GLASS ═══
   Painted, not sampled — no backdrop-filter, for the reason in the wash note above.
   Translucency is judged against what each pane SITS ON, not against the ground: the zone rows lie on
   the body, which is already glass, so two panes at the same strength would composite to opaque and
   the pair would read as one white slab. The rows are therefore much clearer than the shell. */
/* CHROME KEEPS ITS GLASS. dc-glass is the tab bar, the function sidebar and the bottom total strip
   — furniture that frames the page rather than content read off it. Nothing is measured against
   these, they sit over the artwork by design, and they are single panes with nothing stacked
   inside. Only the CONTENT surfaces below went opaque. */
.dc-glass{background:linear-gradient(148deg,rgba(255,255,255,0.78) 0%,rgba(250,249,255,0.58) 100%);
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.9)}
/* No !important: the inline background and border were removed from the row so this rule is the only
   thing painting it. An inline value left behind for a class to override is a contradiction sitting in
   the file waiting to be believed. */
/* ── CONTENT SURFACES ARE OPAQUE ──
   These two were 0.52 and 0.62 white over the artwork, each set clearer than the layer it sat in so
   they could be told apart. That works as an effect and fails as a surface: the ground behind is a
   photograph, so the same card is a different colour on every event type, and stacking them means
   the innermost one reads rupee figures through two washes. Same nesting, now as opaque steps —
   the depth comes from the values differing, not from what shows through. Truss and Florals went
   opaque for this reason; the chrome above deliberately did not. */
.dc-zone{background:#F7F5F2;border:1px solid #E7E2DA;transition:background .16s ease}
.dc-zone:hover{background:#FBFAF8}
/* One step lighter than the zone shell it sits in, so the nesting still reads. */
.dc-item{background:#FFFFFF}
/* ── THE PANEL CURVES BELONG TO THE STEP UNDERNEATH, NOT TO THIS SCREEN ──
   Browse and Build draw the gold edge of their side panel at z-index 51 — above the header's 50, which
   is deliberate: the curve runs the whole height of the window and the bar sits over it. This overlay
   is at 45 so the navbar stays usable, so that gold line came through it as a stray stroke down the
   left. It only started showing because the navbar is reachable now: the step nav is clickable while
   Deal Check is open, so Build or Browse can be the mounted step behind it.
   Hidden rather than re-stacked, because there is nothing to re-stack — a curve belonging to a panel
   nobody can see has no business being drawn. These rules live in THIS stylesheet, which mounts and
   unmounts with the overlay, so the edges come straight back the moment Deal Check closes. */
${dcHeadless ? "" : ".sb-rail-edge,.bd-rail-edge{display:none !important}"}
/* ── ONE FUNCTION SWITCHER ON SCREEN, NOT TWO ──
   The navbar carries a row of function pills, and Deal Check has its own FUNCTIONS column with the
   per-function cost on each card. Both switch the same thing, so two of them is two answers to "which
   function am I on" sitting a few pixels apart — and the sidebar is the one that belongs to this
   screen, because it is the one that shows what each function costs.
   Hidden from the BAR, not from the sidebar. Same mechanism as the rail edges above: the rule lives in
   this stylesheet, which mounts and unmounts with the overlay, so the navbar row is back the moment
   Deal Check closes. Nothing in StudioApp had to learn that Deal Check exists. */
${/* only while Deal Check is OPEN: its unseen background run (dcHeadless) mounts this sheet too, and hid the Function chips on Browse / Build for seconds after every edit (owner recording 2026-11-13) */ dcHeadless ? "" : ".sa-fnrow{display:none !important}"}
/* Close reveals its intent on hover rather than wearing it at rest: a permanently red ring in the
   corner of a screen that is fine reads as an error. Quiet until you reach for it. */
/* Chrome and Safari want the pseudo-element; scrollbarWidth on the element covers Firefox. Ten pills
   in a scrolling row with a bar under them looks like a rendering fault, and there is nothing to
   discover by dragging it that the wheel does not already do. */
.dc-x{-webkit-tap-highlight-color:transparent;transition:background .14s ease,border-color .14s ease,color .14s ease}
.dc-x:hover{background:rgba(225,29,72,0.10) !important;border-color:rgba(225,29,72,0.45) !important;color:#E11D48 !important}
/* Save Draft. The gold edge brightens and the shadow deepens — the button itself stays navy, because
   a control that changes colour on hover reads as changing what it will do. */
/* ── THE BOTTOM STRIP ON A TABLET ──
   Ten cost tiles plus the project total plus Save Draft do not fit one line below
   about 1200px, and the row was set to flex-wrap — so on an iPad it folded into
   two rows and ate ~110px of a short screen, pushing the zone list up and reading
   as a broken bar rather than as a bar that ran out of room.
   Scroll the tiles instead of wrapping them: the strip keeps ONE row at every
   width, the project total and Save Draft stay pinned where they are (they are
   the two things you always need), and the tiles you are not looking at slide
   out of the way. -webkit-overflow-scrolling for momentum on iPadOS; the
   scrollbar is hidden because the tiles are visibly cut off at the edge, which is
   its own affordance — unlike the tab strip, where a hidden scrollbar left a tab
   looking clipped rather than continued. */
@media (max-width:1200px){
  .dc-bottom{padding:8px 12px !important;gap:10px !important}
  .dc-bottomchips{flex-wrap:nowrap !important;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;gap:8px !important;padding-bottom:2px}
  .dc-bottomchips::-webkit-scrollbar{display:none}
  .dc-bottomtotal .dc-money{font-size:20px !important}
  .dc-chip{padding:5px 9px !important;min-width:66px !important}
  .dc-chip .dc-money{font-size:13px !important}
}
@media (max-width:760px){
  .dc-bottomtotal .dc-money{font-size:17px !important}
}
/* ── THE TAB STRIP ON A TABLET ── (QA 2026-12-15)
   Between the 200px title column and the language / PDF / close group the strip was left ~300px on an iPad, so the eleven
   tabs stacked one per row and the header took ~480px of a 1024px screen. Below 1100 the strip gets a full-width row of its
   own under the title and scrolls sideways - with a thin VISIBLE scrollbar, so a tab past the edge reads as more to come
   (the reason the desktop strip wraps instead of scrolling). */
@media (max-width:1100px){
  .dc-topbar{flex-wrap:wrap;row-gap:10px}
  .dc-topbar > .dc-tabs{order:3;flex-basis:100% !important;flex-wrap:nowrap !important;overflow-x:auto;
    scrollbar-width:thin;-webkit-overflow-scrolling:touch;padding-bottom:6px;scroll-snap-type:x proximity}
  .dc-topbar > .dc-tabs > *{flex-shrink:0;scroll-snap-align:start}
}
/* The sidebar's "Margin 36% · ₹18,72,407 quote" was cut off at the 220px column: let it wrap. */
.dc-bottomtotal{min-width:0;max-width:100%}
.dc-bottomtotal .dc-money{overflow-wrap:anywhere}
/* ═══ TYPOGRAPHY ═══
   FIGURES LINE UP. This is a costing screen — six zone rentals in a column, ten totals along the
   bottom — and proportional digits make a 1 narrower than a 7, so nothing stacks and the eye cannot
   compare two numbers without reading both. tabular-nums is what a price list is set in, and it is
   the difference between a screen of numbers and a screen of figures. Both properties, because
   font-feature-settings is what older Safari honours and font-variant-numeric is the modern one.
   Applied at the root so every tab inherits it — the sub-tabs are separate files and would each have
   had to remember. */
.dc-root{font-variant-numeric:tabular-nums;font-feature-settings:"tnum" 1,"lnum" 1;
  -webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale}
/* THE DISPLAY SERIF, AND WHY IT MUST BE A CLASS. StudioApp sets font-family on the UNIVERSAL selector
   with !important, and a stylesheet !important beats a plain inline style — so declaring this font in a
   style prop does nothing at all, silently, which is exactly what happened the first time. It has to
   carry its own !important from a rule (see .bd-hero-face in StudioBuild for the same answer).
   Cormorant because it is the face Browse, Build and the cost sheet set their headings in. A screen
   that introduces a fourth voice is how an app stops reading as one product. */
.dc-title{font-family:'Cormorant Garamond','Playfair Display',Georgia,serif !important;
  font-style:italic;font-weight:600;letter-spacing:-0.3px;line-height:1.04}
/* Labels: small, wide, and quiet. A caption at the same tracking as body text reads as body text set
   small; the extra letter-spacing is what makes it read as a LABEL and lets it drop to 10px without
   turning into noise. */
.dc-cap{font-size:10px;font-weight:700;letter-spacing:1.7px;text-transform:uppercase}
/* Money. Slightly negative tracking because tabular figures are set on a wide advance and a rupee
   total at 18px+ looks loose without it.
   LINING as well as tabular, and both properties spell out both features. This rule used to declare
   font-feature-settings:"tnum" 1 alone, which does not add to the root's declaration — it REPLACES it,
   so the "lnum" set there was switched back off for every figure this class touched. A serif with
   old-style figures as its default then set ₹5,32,725 with the 3, 5 and 7 hanging below the line, which
   is correct for a paragraph and wrong for a total. */
.dc-money{font-variant-numeric:tabular-nums lining-nums;letter-spacing:-0.3px;
  font-feature-settings:"tnum" 1,"lnum" 1}
`}</style>
            {/* TOP BAR */}
            {/* Back to the reference: light ground, close on the left, title ranged left. The navy bar
                with the title centred was a different idea and it is gone — the mockup this is being
                matched to has neither. */}
            {/* gap 0 between the three zones: the title's column width already sets where the tabs
                start, and a flex gap on top of it would push them past the content column's edge by
                however much the gap was. The close keeps its own breathing room from its group's gap. */}
            <div className="dc-glass dc-topbar" style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:0,padding:"13px 20px",borderBottom:`1px solid ${border}`}}>
              {/* ── THE TITLE HOLDS A COLUMN, NOT JUST ITS OWN WIDTH ──
                  200px is the 220px sidebar below minus this header's own 20px of left padding, so the
                  title sits over the FUNCTIONS column and the tabs begin exactly where the main
                  content column begins. Hugging the text instead let the strip start at whatever x the
                  client's name happened to end at — which is a different x for every deal, and lined
                  up with nothing.
                  flexShrink:0 so the column holds when the tab row is full and wants the room. */}
              <div style={{display:"flex",alignItems:"center",gap:14,width:200,flexShrink:0,minWidth:0}}>
                {/* ── TWO LINES, TWO JOBS ──
                    Both were sans: 21px bold over 10px caps at 55% ink. That is a heading and a
                    subtitle in the same voice, so the pair read as one grey block and neither carried.
                    The title takes the display serif — it is the name of a screen, not a control — and
                    the client goes GOLD rather than faded ink. Faded ink says "less important";
                    the accent says "different kind of thing", which is what a client's name is next to
                    a screen title. Warmth against the serif's ink, and the eye lands on the name
                    without the title giving up any size.
                    The rule between them is 1px of gold at low alpha — enough to bind the two lines
                    into one lockup, not enough to be seen as a divider. */}
                <div style={{minWidth:0}}>
                  <div className="dc-title" style={{fontSize:28,color:"#1A1A2E"}}>Deal Check</div>
                  <div className="dc-cap" style={{color:accent,marginTop:4,paddingTop:4,letterSpacing:2,borderTop:`1px solid ${accent}33`,display:"inline-block",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",maxWidth:"100%"}}>
                    {cli?.name || clientName || "(no client)"}{isSold?" · Booked":""}
                  </div>
                  {/* Passive heads-up for the two-people-same-client case: whoever opens this second
                      sees who last touched it and when, BEFORE they start editing — the only warning
                      this screen gives ahead of time (the conflict check above only fires once an
                      autosave/Save Draft actually collides). */}
                  {cli?.dcDraftSavedBy && cli?.dcDraftSavedAt && (
                    <div style={{fontSize:10.5,color:"#1A1A2E",opacity:0.55,marginTop:3}}>
                      Deal Check last saved by <strong>{cli.dcDraftSavedBy}</strong> · {(() => {
                        const ms = Date.now() - cli.dcDraftSavedAt;
                        const min = Math.floor(ms / 60000);
                        if (min < 1) return "just now";
                        if (min < 60) return `${min}m ago`;
                        const hr = Math.floor(min / 60);
                        if (hr < 24) return `${hr}h ago`;
                        return `${Math.floor(hr / 24)}d ago`;
                      })()}
                    </div>
                  )}
                </div>
              </div>
              {/* ── THE TABS SHARE THE TITLE'S LINE ──
                  They were a row of their own under the header, which cost a second border, a second
                  band of padding and a strip of empty ground between the two — a lot of vertical room
                  spent on nothing, on a screen whose whole job is to fit a costing table.
                  flex:1 with overflowX:auto is what makes it safe: the tabs take the room left between
                  the title and the close, and scroll inside it rather than squashing the title or
                  pushing the close off the edge. minWidth:0 is required for that — without it a flex
                  child refuses to shrink below its content and the overflow never engages.
                  scrollbarWidth:none because a scrollbar under ten pills reads as a broken element;
                  the row scrolls by wheel, trackpad and drag regardless. */}
              {/* gap 7, not 2. At 2 the pills were touching and the row read as one long bar with
                  colour changes in it rather than as ten separate things to press — which is the same
                  complaint the platform control had. The gap is what makes them countable. */}
              {/* ── THE STRIP WRAPS; IT DOES NOT SCROLL ──
                  Eleven tabs do not fit one line at most window widths. This was
                  overflowX:auto with scrollbarWidth:none — so the row DID scroll, but with
                  the scrollbar hidden nothing said so, and the last tab sat cut off
                  mid-word against the close button looking like a rendering fault rather
                  than like content continuing. Wrapping shows every tab at every width;
                  the header grows by one row only when it has to, which is a cheaper
                  price than a navigation item you cannot see. */}
              <div className="dc-tabs" style={{display:"flex",flexWrap:"wrap",gap:6,rowGap:7,flex:"1 1 auto",minWidth:0,alignContent:"flex-start"}}>
                {/* inline-flex with a gap rather than a marginRight on the emoji: the pair centres as
                    one object instead of the glyph hanging off the label's baseline. */}
                {/* OPAQUE, both states. These were `transparent` when cold and `${accent}1F` — 12%
                    gold — when selected, which was fine over a flat panel and is not over the
                    overlay's artwork: the flowers read straight through the row and the pills
                    stopped looking like controls.
                    THE SELECTED TAB IS THE NAVY ONE. A filled dark pill against white ones is the
                    strongest contrast available here, and it is the same ink the app's header and
                    card headings already wear — so "where am I" is answered from across the room
                    rather than by spotting which pill is a slightly warmer cream. */}
                {(() => {
                  // Per-tab cost, under each tab's own label — the bottom strip used to repeat these
                  // as a separate row of chips; the strip now only shows the overall Project Total,
                  // and a tab's own group total lives right on the tab itself instead.
                  // Build's figures on every pill (owner 2026-12-27: "ye jo total dikhata hai isme build wala hi dikhana sab") - the plan,
                  // not Ops bills, not Planning's crew. Transport is the trucks sent once one has left (dcCostRollup.transport, the
                  // owner's choice the same day), the estimate before. Actuals and Planning's figures are the P&L's.
                  const { rental, genset, truss, gyvFixed, bufferCost, florals, transport, manpower, commissionTotal } = dcCostRollup;
                  const power = genset;
                  // Print jobs are a Buying cost too (see printJobsForFn) but live on zoneConfig, not
                  // as a dcCustomItems row, so they were missing from this total entirely — the tab
                  // pill read ₹0 while the tab body itself, which pulls printJobs in separately,
                  // showed the real number right below it.
                  const bookingPrintTotal = (collectAllFunctionData ? collectAllFunctionData() : [])
                    .reduce((s, fnd) => s + printJobsForFn(fnd).reduce((s2, p) => s2 + p.total, 0), 0);
                  const buyTotal = dcCustomItems.filter(c => c.type === "buying").reduce((s, c) => s + (c.manualPrice || c.refPrice || 0) * (Number(c.qty) || 1), 0) + bookingPrintTotal;
                  const produceTotal = dcCustomItems.filter(c => c.type === "production").reduce((s, c) => s + (c.manualPrice || c.refPrice || 0) * (Number(c.qty) || 1), 0);
                  // "—" (not generated yet) vs "₹0" (generated, genuinely zero) — same distinction the
                  // old bottom strip drew, using the same signal (any card matched, on any function).
                  const hasGenerated = Object.values(dcCards || {}).some((fnCards) => fnCards && Object.keys(fnCards).length > 0);
                  const fmtTab = (n) => n > 0 ? "₹" + Math.round(n).toLocaleString("en-IN") : hasGenerated ? "₹0" : "—";
                  const TAB_AMOUNTS = {
                    inventory: fmtTab(rental), truss: fmtTab(truss), florals: fmtTab(florals),
                    manpower: fmtTab(manpower), production: fmtTab(produceTotal), buying: fmtTab(buyTotal),
                    transport: fmtTab(transport), power: fmtTab(power),
                    commission: fmtTab(commissionTotal), gyv: fmtTab(gyvFixed + bufferCost),
                  };
                  return TABS.map(t => {
                    // Every pill reserves the same second line, even a tab with no cost of its own
                    // (Inventory Status) — a mix of one- and two-line pills in the same wrapped row
                    // left them sitting at different heights next to each other.
                    const amount = TAB_AMOUNTS[t.id];
                    const on = dcActiveTab === t.id;
                    // Truss = steel + the cloth on it (owner 2026-12-28: ₹67,678 here vs ₹22,697 "truss" in the P&L was confusing)
                    const trussSteel = t.id === "truss" ? Object.values(dcCostRollup.dept || {}).reduce((s, x) => s + (Number(x?.truss) || 0), 0) : 0;
                    const pillTitle = t.id === "truss" && truss > trussSteel && trussSteel > 0
                      ? `Truss ₹${Math.round(truss).toLocaleString("en-IN")} = ₹${Math.round(trussSteel).toLocaleString("en-IN")} steel + ₹${Math.round(truss - trussSteel).toLocaleString("en-IN")} cloth (Liza / masking / curtains)`
                      : undefined;
                    return (
                      <button key={t.id} className="dc-tab" data-on={on?"1":"0"} onClick={()=>setDcActiveTab(t.id)} title={pillTitle} style={{padding:"6px 11px 5px",borderRadius:999,border:on?"1px solid #221C42":"1px solid rgba(26,26,46,0.10)",cursor:"pointer",fontSize:13,fontWeight:on?700:500,background:on?"#221C42":"#FFFFFF",color:on?"#F5F1E7":textS,whiteSpace:"nowrap",letterSpacing:0.2,position:"relative",display:"inline-flex",flexDirection:"column",alignItems:"flex-start",gap:1,lineHeight:1,flexShrink:0}}>
                        <span style={{display:"inline-flex",alignItems:"center",gap:6}}>
                          <span style={{fontSize:14,lineHeight:1}}>{t.icon}</span>{t.label}
                          {!t.live && <span style={{marginLeft:6,fontSize:10,padding:"2px 5px",borderRadius:4,background:"rgba(245,158,11,0.18)",color:"#F59E0B",fontWeight:700,letterSpacing:0.4}}>{t.ship}</span>}
                          {t.id === "buying" && dcFabricBuy.lines.length > 0 && <span title="Fabric beyond stock — will be bought (see Buying)" style={{marginLeft:4,fontSize:9.5,padding:"2px 5px",borderRadius:4,background:"#FCEFD2",color:"#946417",fontWeight:800}}>🧵{dcFabricBuy.lines.length}</span>}
                          {t.id === "buying" && dcArtFlowerBuy.lines.length > 0 && <span title="Artificial flowers beyond stock — will be bought (see Buying)" style={{marginLeft:4,fontSize:9.5,padding:"2px 5px",borderRadius:4,background:"#FBD5E8",color:"#9D174D",fontWeight:800}}>🌸{dcArtFlowerBuy.lines.length}</span>}
                        </span>
                        <span style={{display:"inline-flex",alignItems:"center",gap:4,marginTop:1}}><span className="dc-money" style={{fontSize:10.5,fontWeight:700,opacity:amount?(on?0.85:0.55):0}}>{!dcPriceSettled && amount ? <span aria-label="Loading price" className="dc-sk" style={{display:"inline-block",width:46,height:9,borderRadius:4,verticalAlign:"-1px"}}/> : amount || " "}</span></span>
                      </button>
                    );
                  });
                })()}
              </div>
              <div style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:10,flexShrink:0,paddingLeft:14}}>
                {/* The "Cached · <time>", "↻ Regenerate" and run-counter badges are gone from this
                    header. Generate below is the one control that matters, and it already states
                    what it will do ("4 zones changed…" / "no changes — uses cache") plus the run
                    count on its own line — this row was restating that in three more chips.
                    The live progress text stays: it is the only thing here that is not a repeat. */}
                {dcGenerating && <div style={{fontSize:12,color:accent,fontWeight:600}}>{dcGenStatus || "Working…"}</div>}
                {/* Close, in the corner. On the left it sat where a BACK control sits, and it is not
                    one — it discards the screen. Top-right is where a window's close lives, so it
                    needs no label to be understood.
                    A ring, not a filled box, and red only on HOVER: a permanently red control in the
                    corner of a screen that is fine reads as an error rather than as an exit. */}
                {/* the venue layout(s) uploaded in Build beside the Flower Palette, one per function (owner ask 2026-11-17) */}
                {!dcHeadless && <LayoutButton border={border} layouts={(collectAllFunctionData ? collectAllFunctionData() : [])
                  .filter(f => f && f.fnLayoutUrl)
                  .map(f => ({ key: f.fnIdx, label: [f.fnType || `Function ${(f.fnIdx || 0) + 1}`, f.fnDate].filter(Boolean).join(" · "), url: f.fnLayoutUrl }))} />}
                {!dcHeadless && isSold && <DeptPdfButton eventOrderId={eoForAvail?.id} clientKey={activeClientId} border={border} />}
                <button onClick={()=>closeDealCheck()} className="dc-x" title="Close Deal Check"
                  style={{width:36,height:36,padding:0,borderRadius:999,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:16,cursor:"pointer",lineHeight:1,display:"inline-flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>✕</button>
              </div>
            </div>
            {/* BODY (left sidebar column · main content). The sidebar column now stacks the function
                list above the Project-total strip so the strip's own 220px width no longer leaves a
                bottom-right gap — main content stretches the full column height beside it instead. */}
            <div style={{flex:1,display:"flex",overflow:"hidden",position:"relative"}}>
              {!dcPriceSettled && <DealCheckSkeleton/>}
              {/* LEFT COLUMN — function sidebar (scrolls) + Project total strip pinned under it */}
              <div style={{width:220,flexShrink:0,display:"flex",flexDirection:"column",borderRight:`1px solid ${border}`,overflow:"hidden"}}>
              {/* LEFT SIDEBAR — function tabs + per-fn cost (skeletal in Patch 3, populated in Patch 5) */}
              <div className="dc-glass" style={{flex:1,minHeight:0,padding:"14px 12px",overflowY:"auto"}}>
                <div style={{fontSize:11,color:"#1A1A2E",letterSpacing:1.4,textTransform:"uppercase",marginBottom:10,fontWeight:700}}>Functions</div>
                {/* Reachable from any tab, not just the (removed-from-the-strip) Dept Income one —
                    a salesperson mid-negotiation with a department head shouldn't have to first
                    figure out which tab used to hold this. */}
                <button onClick={()=>setDcDeptModalOpen(true)}
                  style={{width:"100%",textAlign:"left",padding:"9px 12px",borderRadius:10,marginBottom:10,cursor:"pointer",
                    border:`1px solid ${border}`,background:"#fff",fontSize:12.5,fontWeight:700,color:"#1A1A2E",
                    display:"flex",alignItems:"center",gap:7}}>
                  🏦 Dept income
                </button>
                {/* Manpower/Transport/Power are booking-wide rollups — everywhere else (Inventory,
                    Production, Buying) already scopes to whichever function is selected below, so
                    this pill only needs to exist on the three tabs that used to ignore the
                    selection entirely and dump every function's numbers on screen at once. */}
                {ALL_FNS_TABS.includes(dcActiveTab) && (
                  <button onClick={()=>setDcShowAllFns(true)} data-on={dcShowAllFns?"1":"0"}
                    style={{width:"100%",textAlign:"left",padding:"9px 12px",borderRadius:10,marginBottom:6,cursor:dcShowAllFns?"default":"pointer",
                      border:dcShowAllFns?"1px solid transparent":`1px solid ${border}`,
                      background:dcShowAllFns?"linear-gradient(150deg,#1F1A33,#2C2350)":"#fff",
                      fontSize:13,fontWeight:700,color:dcShowAllFns?"#fff":"#1A1A2E"}}>
                    🗂️ All functions
                  </button>
                )}
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {(() => {
                    const fns = collectAllFunctionData ? collectAllFunctionData() : [];
                    if (fns.length === 0) return <div style={{padding:"10px 12px",borderRadius:8,background:"rgba(26, 26, 46,0.03)",border:`1px solid ${border}`,fontSize:13,color:"#1A1A2E",fontStyle:"italic"}}>No functions yet</div>;
                    // Per-fn amount follows the active tab — Truss shows that fn's truss cost,
                    // Transport shows its truck cost, Power its genset cost, etc — sourced from
                    // dcCostRollup.byFn, which accumulates every category per-fn as it already loops
                    // fn-by-fn for the booking-wide totals (one calc, not a second copy that can drift
                    // — this sidebar used to run its own rental-only recompute here, which is why
                    // switching tabs never changed what it showed). Manpower/Commission/GYV/Inventory
                    // Status have no clean per-function split (shared crew across overlapping days,
                    // deal-wide fee/margin) — those show "—" (byFnKey null) rather than silently
                    // falling back to rental, which read as "Manpower's own per-fn cost" when it was
                    // really just Inventory's rental figure reappearing under a different tab.
                    const BYFN_KEY = { inventory: "rental", truss: "truss", florals: "florals", transport: "transport", power: "genset", production: "production", buying: "buying" };
                    const byFnKey = BYFN_KEY[dcActiveTab] || null;
                    return fns.map((fn, fi) => {
                      const fnDecor = byFnKey ? (dcCostRollup.byFn?.[fi]?.[byFnKey] || 0) : null;
                      const isActive = fi === activeFnIdx && !(dcShowAllFns && ALL_FNS_TABS.includes(dcActiveTab)); // a tab without the All view still marks its function
                      return (
                        // THE SELECTED FUNCTION IS INKED, NOT TINTED. A gold-tinted card next to plain
                        // ones told you which was chosen only if you compared them; the sidebar's whole
                        // job is to answer that at a glance. Dark ground and light type inverts it
                        // outright, and the figure — the one number anyone came to this column for —
                        // goes gold on it, which it could not do while sitting on a gold tint.
                        <button key={fi} onClick={()=>{ setDcShowAllFns(false); switchActiveFn(fi); }} className="dc-fn" data-on={isActive?"1":"0"} style={{padding:"11px 12px",borderRadius:10,border:isActive?"1px solid transparent":`1px solid ${border}`,background:isActive?"linear-gradient(150deg,#1F1A33,#2C2350)":"#fff",cursor:isActive?"default":"pointer",textAlign:"left",display:"flex",flexDirection:"column",gap:3,boxShadow:isActive?"0 10px 24px -14px rgba(26,26,46,0.6)":"none"}}>
                          {/* The function's NAME is a name — Wedding, Sangeet, Haldi — so it takes the
                              display serif, the same voice the screen's own title uses. The date under
                              it is a label, so it goes to caps with tracking at a much smaller size.
                              Both were 13/11px bold sans at the same weight, which is why the card read
                              as three stacked data points rather than a name with its details.
                              (These two still carried pure black after the first ink pass: that pass
                              matched only the plain literal form, and these set their colour through a
                              conditional. Swept separately.) */}
                          <div className="dc-title" style={{fontSize:17,color:isActive?"#fff":"#1A1A2E"}}>{fn?.fnType || `Function ${fi+1}`}</div>
                          <div className="dc-cap" style={{fontSize:9.5,color:isActive?"rgba(255,255,255,0.6)":"#1A1A2E",opacity:isActive?1:0.5,letterSpacing:1.3}}>{fn?.fnDate || "—"}{fn?.fnShift?` · ${fn.fnShift}`:""}</div>
                          <div className="dc-money" style={{fontSize:15,fontWeight:700,color:fnDecor>0?(isActive?accent:"#1A1A2E"):(isActive?"rgba(255,255,255,0.5)":textS),marginTop:3}}>{!dcPriceSettled ? <span className={isActive?"dc-sk dc-sk-inv":"dc-sk"} aria-label="Loading price" style={{display:"block",width:76,height:15,borderRadius:5,marginTop:2}}/> : fnDecor>0?`₹${Math.round(fnDecor).toLocaleString("en-IN")}`:"—"}</div>
                        </button>
                      );
                    });
                  })()}
                </div>
              </div>
              {/* BOTTOM STRIP — Project total only, pinned under the sidebar column. The per-group
                  chips that used to sit beside it (Rental/Truss/Florals/Manpower/Buy/Produce/Genset/
                  GYV/Buffer) now live on their own tab pill instead (see the tab strip above) —
                  owner decision, so a group's number is right where you'd click to see the detail
                  behind it, not repeated in a second row. */}
              {(() => {
                // ═══ Reads from shared dcCostRollup (§26.19) ═══
                const { dealAmount: stripRevenue, profitPct: stripProfitPct, hasActuals, grandActual, grand: grandProj, commissionTotal } = dcCostRollup;
                // Project total = production cost + GYV/buffer + venue commission — same definition as
                // the GYV & Buffer tab's own "Project total" tile, so this strip can never disagree with it.
                const grandWithOverheads = (hasActuals ? grandActual : grandProj) + commissionTotal;
                const stripProfitColor = stripProfitPct >= 20 ? "#10B981" : stripProfitPct >= 10 ? "#F59E0B" : "#EF4444";
                // Until Generate has run there are no matched cards, so every rollup figure is 0 and a
                // department that genuinely costs nothing looked identical to one that was never
                // calculated — both rendered "—". Split the two: "—" means not calculated yet, "₹0"
                // means calculated and empty. Same source of truth the Inventory tab's empty state
                // uses (dcCards), but across ALL functions, since this strip sums all of them.
                const hasGenerated = Object.values(dcCards || {}).some(
                  (fnCards) => fnCards && Object.keys(fnCards).length > 0
                );
                const fmt = (n) => n > 0
                  ? "₹" + Math.round(n).toLocaleString("en-IN")
                  : hasGenerated ? "₹0" : "—";
                // ── SAVE DRAFT REMOVED ──
                // The button it drove did nothing the background autosave was not already doing,
                // and it did it worse. Three reasons it went:
                //  · It wrote a SUBSET. The autosave persists dcDraft (the full snapshot: resolved,
                //    photoOverrides, skipped, manualItems, dedupOverrides, productionAccepted,
                //    artFlowerAlloc, floralColorPrefs, customItems) alongside the top-level fields.
                //    This wrote only the top-level fields and bumped dcDraftSavedAt, leaving dcDraft
                //    stale against fresh cards until the next autosave tick repaired it.
                //  · It skipped the guards. The autosave refuses to write an empty dcCards (see the
                //    ROOT-CAUSE GUARD in StudioApp.jsx) and refuses to write mid-Generate. This had
                //    neither, so pressing it before a restore finished would persist an empty card
                //    set over a good draft — exactly the corruption that guard exists to prevent.
                //  · Nothing was ever unsaved. The autosave fires 2.5s after edits settle and
                //    flushes on unmount (route switch, client change, close), and the header already
                //    reports "Deal Check last saved by <name> · <when>".
                // If a deliberate save action is ever wanted back, it must reuse the autosave's own
                // doSave rather than reimplement a second, weaker write path.
                return (
                  <div className="dc-glass dc-bottom" style={{display:"flex",alignItems:"center",flexShrink:0,boxSizing:"border-box",padding:"10px 18px",borderTop:`1px solid ${border}`,gap:14}}>
                    <div className="dc-bottomtotal" style={{flexShrink:0}}><div className="dc-cap" style={{color:"#1A1A2E",opacity:0.62}}>Project total</div><div className="dc-money" style={{fontSize:25,fontWeight:800,color:"#1A1A2E",marginTop:1,lineHeight:1.1}}>{dcPriceSettled ? fmt(grandWithOverheads) : <span className="dc-sk" aria-label="Loading price" style={{display:"block",width:140,height:26,borderRadius:6,marginTop:2}}/>}</div>{!dcPriceSettled ? <span className="dc-sk" style={{display:"block",width:170,height:10,borderRadius:4,marginTop:5}}/> : stripRevenue > 0 && <div className="dc-money" style={{fontSize:11,color:stripProfitColor,fontWeight:700,marginTop:2,letterSpacing:0.1}}>Margin {stripProfitPct}% · {fmt(stripRevenue)} quote</div>}</div>
                  </div>
                );
              })()}
              </div>
              {/* MAIN CONTENT */}
              <div style={{flex:1,overflowY:"auto",padding:"18px 22px"}}>
                {/* Last-minute changes to a SOLD deal used to require a department-head-approved
                    amendment request here before the item actually reserved (AmendRequestPanel).
                    Owner decision: remove that gate — a salesperson can add/remove/change items on a
                    booked deal exactly like any other deal, no waiting. Inventory now reserves
                    immediately (reconcileSoldInventoryBlocks in StudioApp.jsx); department heads are
                    informed afterward, not gated beforehand — see the "Recent changes" panel in
                    IMS → Planning → Dept Ops instead of this now-removed panel. */}
                {(dcActiveTab === "pl" || dcActiveTab === "gyv") && <OpsStatusNote status={dcOpsStatus} onRetry={refreshDcOpsExpenses} />}
                {!activeTabDef.live ? (
                  <div style={{padding:"60px 30px",textAlign:"center",color:"#1A1A2E"}}>
                    <div style={{fontSize:42,marginBottom:14}}>{activeTabDef.icon}</div>
                    <div style={{fontSize:17.5,fontWeight:600,color:"#1A1A2E",marginBottom:8}}>{activeTabDef.label}</div>
                    <div style={{fontSize:13.5,marginBottom:4}}>Coming in {activeTabDef.ship}</div>
                    <div style={{fontSize:12,opacity:0.6}}>Spec: §7.9.{activeTabDef.id==="manpower"?"13":activeTabDef.id==="production"?"14":activeTabDef.id==="buying"?"15":"2.A + 7.9.18 + 7.9.19"}</div>
                  </div>
                ) : dcActiveTab === "inventory" ? (() => {
                  // ═══ INVENTORY TAB BODY (Patch 4) — with Generate bar (Patch 6) ═══
                  // One function's inventory. "🗂️ All functions" in the sidebar lists every function's one after another
                  // (owner 2026-12-22); the Generate bar and the whole-event truck extras show once, on top.
                  const renderInvFn = (fnIdx, isFirst, head = null) => {
                  const cardsByKey = dcCards[fnIdx] || {};
                  const allCardKeys = Object.keys(cardsByKey);
                  const totalCards = allCardKeys.length;
                  const dealCheckInventory = (dealCheckData?.inventory?.length > 0)
                    ? dealCheckData.inventory
                    : (dcInventoryCache || []);
                  const fns = collectAllFunctionData ? collectAllFunctionData() : [];
                  const platformPlan = buildPlatformPlan(fns, dealCheckData);
                  // §7.9.19 — Precompute reuse count per imsId for ♻ chip on cards. Walks into kit
                  // components too (walkKitUnits) — a kit card used to only ever register its OWN
                  // id, so a component used directly (not as part of a kit) in a sibling function
                  // never showed as reused/shared stock between the two.
                  const reuseFnCount = {};
                  fns.forEach((_, fi) => {
                    const cs = dcCards[fi] || {};
                    Object.entries(cs).forEach(([ck, c]) => {
                      if (!c.imsId) return;
                      const item = dealCheckInventory.find(x => x.id === c.imsId);
                      const qty = Number(c.qty) || 1;
                      const mark = (id) => { if (!reuseFnCount[id]) reuseFnCount[id] = new Set(); reuseFnCount[id].add(fi); };
                      if (item) walkKitUnits(item, qty, dealCheckInventory, dcKitEdits?.[fi]?.[ck], (node) => mark(node.id));
                      else mark(c.imsId);
                    });
                  });
                  const fnBlocksForChip = (dealCheckData?.blocksByDate || {})[(fns[fnIdx]||{}).fnDate || clientDate] || {};
                  // Group by zoneKey
                  const byZone = {};
                  for (const k of allCardKeys) {
                    const c = cardsByKey[k]; if (!c) continue;
                    const zk = c.zoneKey || "(unzoned)";
                    if (!byZone[zk]) byZone[zk] = [];
                    byZone[zk].push({ ...c, _cardKey: k });
                  }
                  if (platformPlan) {
                    Object.keys(platformPlan.perZone).forEach(k => {
                      const [pfi, pzk] = k.split("|");
                      if (Number(pfi) === fnIdx && !byZone[pzk]) byZone[pzk] = [];
                    });
                  }
                  // A manually-added item (dcManualItems) is only ever rendered NESTED inside its own
                  // zone's card (manualItemsInZone below, filtered by zoneKey === zk) — unlike cards
                  // and platform above, nothing force-adds an entry for its zoneKey if that zone was
                  // since renamed or removed. Without this, such an item is fully counted into
                  // dcCostRollup's rental/byFn totals (that loop only filters by fnIdx, never checks
                  // the zone still exists) while being completely invisible here — the sidebar and
                  // this tab's own visible zones silently disagree by exactly that item's cost.
                  (dcManualItems || []).forEach(mi => {
                    if (mi.fnIdx !== fnIdx) return;
                    const zk = mi.zoneKey || "(unzoned)";
                    if (!byZone[zk]) byZone[zk] = [];
                  });
                  // Same gap for Production / Buying custom items (dcCustomItems). The §26.13 block
                  // further down renders them nested under each zone card, keyed by fnIdx + zoneKey —
                  // but zoneList comes from Object.keys(byZone), so a zone whose ONLY content is a
                  // Production/Buying item (zero inventory cards, no platform, no manual item, no
                  // carpet, no note) was never added to byZone and dropped out of the zone list
                  // entirely. The custom item then didn't render anywhere in Deal Check — reported
                  // by the owner 2026-11-30 ("Build mai add kiya, Deal Check mai gayab"). Its cost
                  // was still being counted into the total (lines 2040-2052 above don't require a
                  // byZone entry), so the sidebar's figure and the list silently disagreed too —
                  // exactly the dcManualItems symptom.
                  (dcCustomItems || []).forEach(ci => {
                    if (ci.fnIdx !== fnIdx) return;
                    const zk = ci.zoneKey || "(unzoned)";
                    if (!byZone[zk]) byZone[zk] = [];
                  });
                  // Same gap, found live: a zone with carpet configured but NO cards/platform/manual
                  // items of its own (dcCostRollup's carpet loop walks zoneConfig directly and charges
                  // for ANY enabled zone whose cpT isn't explicitly CARPET_OFF — an unset/undefined
                  // cpT still prices at carpetPricingFor's default rate, it is NOT free) was fully
                  // counted into the sidebar total while never getting a byZone entry. First attempt
                  // at this fix required `cpT` to be truthy, which is stricter than the cost loop's
                  // own gate (`cpT === CARPET_OFF` to skip) — an undefined cpT zone with real carpet
                  // cost (e.g. "centrelounge") passed the cost loop but failed this truthy check and
                  // never got force-added. Matching the exact same condition here fixes that.
                  const activeFnForFlorals = fns[fnIdx];
                  if (activeFnForFlorals?.zoneConfig) {
                    Object.keys(activeFnForFlorals.zoneConfig).forEach(zk => {
                      if (!activeFnForFlorals.enabledEls?.[zk]) return;
                      const zc = activeFnForFlorals.zoneConfig[zk];
                      if (zc && zc.cpT !== CARPET_OFF && !byZone[zk]) byZone[zk] = [];
                    });
                  }
                  // Same for a switched-on zone with a Build note but no cards of its own (a truss-only zone, say): it is listed
                  // so its note shows - the note is the one thing on it the team needs to read.
                  Object.entries(activeFnForFlorals?.elNotes || {}).forEach(([zk, note]) => {
                    if (String(note || "").trim() && activeFnForFlorals.enabledEls?.[zk] && !byZone[zk]) byZone[zk] = [];
                  });
                  const recipeSubcatsLC = (dealCheckData?.flowerRecipeSubcats || ["Flower Pattern"]).map(s => String(s||"").toLowerCase());
                  const flowerPatternsForCheck = dealCheckData?.flowerPatterns || [];
                  const findPatternByName = (name) => {
                    if (!name) return null;
                    const target = String(name).toLowerCase().trim();
                    if (!target) return null;
                    let p = flowerPatternsForCheck.find(x => String(x?.name||"").toLowerCase().trim() === target);
                    if (p) return p;
                    p = flowerPatternsForCheck.find(x => {
                      const n = String(x?.name||"").toLowerCase().trim();
                      return n && (n.includes(target) || target.includes(n));
                    });
                    return p || null;
                  };
                  const isRecipeDrivenFloral = (rcItem) => {
                    if (!rcItem) return false;
                    if (String(rcItem.cat||"").toLowerCase() !== "florals") return false;
                    if (recipeSubcatsLC.includes(String(rcItem.sub||"").toLowerCase())) return true;
                    return !!findPatternByName(rcItem.name);
                  };
                  const recipeFloralsByZone = {};
                  if (activeFnForFlorals?.zoneElements && activeFnForFlorals?.enabledEls) {
                    Object.entries(activeFnForFlorals.zoneElements).forEach(([zk, elems]) => {
                      if (!activeFnForFlorals.enabledEls[zk]) return;
                      const collected = [];
                      (elems || []).forEach(el => {
                        const rc = rcItems.find(i => i.name.toLowerCase().trim() === (el.name || "").toLowerCase().trim());
                        if (!isRecipeDrivenFloral(rc)) return;
                        collected.push({ name: el.name, qty: el.qty || 1, sub: rc.sub || "", size: el.size || "", unit: rc.unit || "pc" });
                      });
                      if (collected.length > 0) {
                        recipeFloralsByZone[zk] = collected;
                        if (!byZone[zk]) byZone[zk] = [];
                      }
                    });
                  }
                  // ── TWO ORDERINGS, LAYERED ──
                  // Settings → Zones is the house default: a drag-ordered priority list that every
                  // deal follows, and the same list Build sorts by. A zone missing from it (e.g.
                  // "(unzoned)") sorts after every known zone, keeping its original relative order.
                  //
                  // On top of that, ONE deal can arrange its own zones by dragging them in Build.
                  // That per-function zoneOrder wins where it has an opinion — a salesperson who
                  // has deliberately arranged this client's zones should not have Settings reorder
                  // them back. Zones they never dragged keep their Settings position behind the
                  // dragged ones, so a partial arrangement is safe and nothing can drop out.
                  const zoneList = (() => {
                    const keys = Object.keys(byZone);
                    const bySettings = keys.slice().sort((a, b) => {
                      const ia = zoneKeys.indexOf(a), ib = zoneKeys.indexOf(b);
                      if (ia === -1 && ib === -1) return 0;
                      if (ia === -1) return 1;
                      if (ib === -1) return -1;
                      return ia - ib;
                    });
                    const dragged = Array.isArray(fns[fnIdx]?.zoneOrder) ? fns[fnIdx].zoneOrder : [];
                    if (!dragged.length) return bySettings;
                    const rank = {};
                    bySettings.forEach((k, i) => { rank[k] = i; });
                    dragged.forEach((k, i) => { rank[k] = i - dragged.length; });
                    return bySettings.slice().sort((a, b) => (rank[a] ?? Infinity) - (rank[b] ?? Infinity));
                  })();
                  const autoCollapse = totalCards > 30;  // §7.9.2 — auto-collapse when > 30 cards
                  // ═══ Patch 6 — Generate bar computation (event-wide scope · sidebar wired) ═══
                  // `activeFn` lived here to feed the function-context header; that header is gone
                  // (see genBar below) and nothing else read it.
                  let dirtyCount = 0;
                  let totalEnabledZones = 0;
                  fns.forEach((f, fi) => {
                    if (!f?.enabledEls) return;
                    const enabledZoneKeys = Object.keys(f.enabledEls).filter(k => f.enabledEls[k]);
                    for (const zk of enabledZoneKeys) {
                      const zoneElems = f.zoneElements?.[zk] || [];
                      if (zoneElems.length === 0) continue;
                      totalEnabledZones += 1;
                      if (isZoneDirty(dcZoneState, dcCards, fi, zk)) dirtyCount += 1;
                    }
                  });
                  // ── AND NOW THE HEADER IS GONE TOO ──
                  // The Generate button went first, and the run counter with it; the function-context
                  // header was what remained. It carried three facts and owned none of them: the
                  // sidebar prints this function's TYPE at 17px and highlights it while it is active,
                  // prints its DATE and shift directly underneath, and the meta line above the zones
                  // already ends "· FUNCTION 2". The sidebar is a fixed column, so it stays on screen
                  // while this content scrolls — meaning it was the reliable answer even before, and
                  // this bar was the copy that scrolled away.
                  // What is left is the one thing nothing else says: that a generate run is in flight.
                  // So the bar renders only then, instead of standing empty the rest of the time.
                  const genBar = !dcGenerating ? null : (
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",padding:"10px 12px",borderRadius:9,background:"rgba(201,169,110,0.06)",border:`1px solid ${border}`,marginBottom:14,gap:10,flexWrap:"wrap"}}>
                      <div style={{fontSize:12,color:IV.ink2,fontWeight:600,letterSpacing:0.2}}>
                        Matching this function against IMS inventory…
                      </div>
                      <div style={{fontSize:12,color:accent,fontWeight:700}}>Generating…</div>
                    </div>
                  );
                  // ── ADDED ON TRUCKS AT DISPATCH ── (owner ask 2026-11-25) items IMS ops put on a truck with "Add an item not in this
                  // deal" (event_orders.trucks[].trips[].custom[dept]) - so sales sees them too: which item, how many, on which
                  // vehicle / trip, by which department, at its rent. Read-only; not part of this deal's price (IMS blocks them in stock).
                  const truckExtras = truckExtraRowsOf(eventOrderFor(eventOrders, activeClientId)?.trucks, dealCheckInventory, tripsOf, dealCheckData?.trussInv);
                  const truckExtrasTotal = truckExtras.reduce((s, r) => s + r.total, 0);
                  // shown on every function's tab, also one with nothing matched yet - it is the whole event's, not one function's
                  const truckExtrasPanel = truckExtras.length > 0 ? (
                        <div style={{border:"1px solid #BFDBFE",borderRadius:12,background:"#F5F9FF",overflow:"hidden"}}>
                          <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",padding:"9px 12px",background:"#EFF6FF",borderBottom:"1px solid #DBEAFE"}}>
                            <span aria-hidden="true">🚚</span>
                            <span style={{fontSize:13,fontWeight:700,color:"#1E3A8A"}}>Added on trucks at dispatch</span>
                            <span style={{fontSize:11,color:"#3B5BA9"}}>whole event · by IMS ops · not in this deal · blocked in stock</span>
                            <span style={{marginLeft:"auto",fontSize:13,fontWeight:700,color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>₹{truckExtrasTotal.toLocaleString("en-IN")}</span>
                          </div>
                          {truckExtras.map(r => (
                            <div key={r.key} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderTop:"1px solid #E5EDFB"}}>
                              {r.photo ? <img src={r.photo} alt="" loading="lazy" style={{width:36,height:36,borderRadius:8,objectFit:"cover",flexShrink:0}} onError={e => { e.target.style.display = "none"; }} />
                                : <div style={{width:36,height:36,borderRadius:8,background:"#F1F5F9",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0,fontSize:14}}>📦</div>}
                              <div style={{minWidth:0,flex:1}}>
                                <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{r.name}</div>
                                <div style={{fontSize:11,color:"#64748B",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{[r.sub, r.dept, r.where, r.status !== "loading" ? r.status : ""].filter(Boolean).join(" · ")}</div>
                              </div>
                              <span style={{fontSize:13,fontWeight:600,color:"#334155",fontVariantNumeric:"tabular-nums",flexShrink:0}}>×{r.qty}</span>
                              <span style={{width:72,textAlign:"right",fontSize:12,color:"#64748B",fontVariantNumeric:"tabular-nums",flexShrink:0}}>{r.rate > 0 ? `₹${r.rate.toLocaleString("en-IN")}` : "—"}</span>
                              <span style={{width:84,textAlign:"right",fontSize:13,fontWeight:700,color:"#1A1A2E",fontVariantNumeric:"tabular-nums",flexShrink:0}}>{r.rate > 0 ? `₹${r.total.toLocaleString("en-IN")}` : "—"}</span>
                            </div>
                          ))}
                        </div>
                  ) : null;
                  if (totalCards === 0) {
                    return (
                      <div>
                        {isFirst && genBar}
                        {isFirst && truckExtrasPanel}
                        {head}
                        <div style={{padding:"40px 30px",textAlign:"center",color:"#1A1A2E"}}>
                          <div style={{fontSize:38,marginBottom:14}}>📦</div>
                          <div style={{fontSize:15.5,fontWeight:600,color:"#1A1A2E",marginBottom:6}}>No inventory matched yet</div>
                          {/* Was "Click Generate above" — that button no longer exists, so pointing
                              at it would send people looking for a control that is not there. */}
                          <div style={{fontSize:13}}>Nothing has been matched to IMS inventory for this function yet.</div>
                        </div>
                      </div>
                    );
                  }
                  // gap 12 → 10 between the cards, but they now carry their own radius and lift, so the
                  // air between them reads. The old rows butted onto each other and the gap was doing
                  // all the separating on its own — which is why they looked like one striped block
                  // rather than a stack of cards.
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:10}}>
                      {isFirst && genBar}
                      {isFirst && truckExtrasPanel}
                      {head}
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:4}}>
                        {/* A caption, set as one. At 13px full-ink it had the same presence as the zone
                            names below it, so the eye stopped here on the way to the actual list. Caps
                            with tracking at 10px reads as a summary line — which is all it is — and the
                            two counts stay full-strength so the numbers are still the part you see. */}
                        <div className="dc-cap" style={{color:"#1A1A2E",opacity:0.5,letterSpacing:1.4}}>
                          {totalCards} card{totalCards===1?"":"s"} · {zoneList.length} zone{zoneList.length===1?"":"s"} · function {fnIdx + 1}
                        </div>
                        {/* Same count, said as a state rather than as a word. "7 dirty" was grey text
                            at the same weight as everything around it — the one line on this header
                            that means SOMETHING NEEDS DOING, and it was the quietest thing there.
                            Red with a warning glyph when there is something, green when there is not.
                            Only the presentation moved; dirtyCount is untouched. */}
                        <div style={{display:"flex",alignItems:"center",gap:8}}>
                          {/* Same figure the nav-pill/sidebar already show for this function — reading
                              dcCostRollup.byFn directly rather than re-summing the zone cards below
                              means this can't drift from either of those the way a second, independent
                              total would (see this whole file's history of exactly that bug). */}
                          <div title="This function's total rental" style={{fontSize:11,fontWeight:700,letterSpacing:0.6,color:accent,display:"inline-flex",alignItems:"center",gap:5,padding:"4px 9px",borderRadius:999,background:"rgba(201,169,110,0.14)",border:"1px solid rgba(201,169,110,0.3)"}}>₹{Math.round(dcCostRollup.byFn?.[fnIdx]?.rental || 0).toLocaleString("en-IN")} rental</div>
                          {(dcCostRollup.byFn?.[fnIdx]?.art || 0) >= 1 && <div title="Artificial flowers and greens from our own stock - counted under Inventory, not Florals" style={{fontSize:11,fontWeight:600,color:"#9D174D",display:"inline-flex",alignItems:"center",gap:4,padding:"4px 9px",borderRadius:999,background:"#FCE7F3",border:"1px solid rgba(157,23,77,0.18)",whiteSpace:"nowrap"}}>incl. 🌸 artificial ₹{Math.round(dcCostRollup.byFn[fnIdx].art).toLocaleString("en-IN")}</div>}
                          {dirtyCount>0
                            ? <div style={{fontSize:11,fontWeight:700,letterSpacing:0.6,color:"#E11D48",display:"inline-flex",alignItems:"center",gap:5,padding:"4px 9px",borderRadius:999,background:"rgba(225,29,72,0.10)",border:"1px solid rgba(225,29,72,0.22)"}}><span style={{fontSize:11,lineHeight:1}}>⚠</span>{dirtyCount} {dirtyCount===1?"issue":"issues"}</div>
                            : <div style={{fontSize:11,fontWeight:700,letterSpacing:0.6,color:"#059669",display:"inline-flex",alignItems:"center",gap:5,padding:"4px 9px",borderRadius:999,background:"rgba(16,185,129,0.10)",border:"1px solid rgba(16,185,129,0.22)"}}><span style={{fontSize:11,lineHeight:1}}>✓</span>All clean</div>}
                        </div>
                      </div>
                      {zoneList.map(zk => {
                        const collapseKey = `${fnIdx}|${zk}`;
                        const userOverride = dcCollapsedZones[collapseKey];
                        const collapsed = userOverride === undefined ? autoCollapse : userOverride;
                        // ── PLAIN CARDS FIRST, POPULATED KITS LAST ──
                        // A kit card carries its whole component list and runs several times the
                        // height of a plain two-line one. Grid rows stretch to their tallest cell,
                        // so a kit placed early leaves every short card beside it standing over a
                        // column of dead space. Kits last packs the short cards together and puts
                        // the tall ones where their height costs nothing.
                        // Counts the EFFECTIVE components, not item.subItems: a kit can be edited
                        // per deal (dcKitEdits), so a card can carry a kit in IMS and show an empty
                        // one here. Reading the same source the panel renders from is what makes
                        // "empty" mean the same thing to the sort as it does on screen.
                        // Array.sort is stable in V8, so order within each group is still the order
                        // the generator produced.
                        const zoneCardsRaw = byZone[zk];
                        const kitSize = (c) => {
                          const it = c.imsId ? dcInventoryCache.find(x => x.id === c.imsId) : null;
                          if (!it) return 0;
                          const edited = dcKitEdits[fnIdx]?.[c._cardKey];
                          if (Array.isArray(edited)) return edited.length;
                          return Array.isArray(it.subItems) ? it.subItems.length : 0;
                        };
                        const zoneCards = [...zoneCardsRaw].sort((a, b) => (kitSize(a) > 0 ? 1 : 0) - (kitSize(b) > 0 ? 1 : 0));
                        const matchedCount = zoneCards.filter(c => c.imsId).length;
                        const unmatchedCount = zoneCards.length - matchedCount;
                        // A zone can carry more than one platform row (row 0 = `${fnIdx}|${zk}`, plus
                        // any extraPlatformRows keyed `${fnIdx}|${zk}|${rowIdx}` by buildPlatformPlan).
                        const platformEntriesForZone = Object.entries(platformPlan?.perZone || {})
                          .filter(([k]) => k === `${fnIdx}|${zk}` || k.startsWith(`${fnIdx}|${zk}|`))
                          .map(([k, pi]) => ({ k, pi, rowIdx: k === `${fnIdx}|${zk}` ? 0 : Number(k.split("|")[2]) }))
                          .sort((a, b) => a.rowIdx - b.rowIdx);
                        const hasPlatform = platformEntriesForZone.length > 0;
                        const recipeFlorals = recipeFloralsByZone[zk] || [];
                        const manualItemsInZone = dcManualItems.filter(mi => mi.fnIdx === fnIdx && mi.zoneKey === zk);
                        // Production/Buying custom items in this zone also render below (§26.13), so
                        // they must count toward the chip's "N cards" tally — otherwise a zone with
                        // only a Production item showed "0 cards" under a header that visibly held one.
                        const customItemsInZone = dcCustomItems.filter(ci => ci.fnIdx === fnIdx && ci.zoneKey === zk);
                        const totalRowCount = zoneCards.length + platformEntriesForZone.length + recipeFlorals.length + manualItemsInZone.length + customItemsInZone.length;
                        const zonePhoto = fns[fnIdx]?.elSelectedPhoto?.[zk]?.src || null;
                        const zonePhotoName = fns[fnIdx]?.elSelectedPhoto?.[zk]?.eventName || "";
                        // ♻️ Repeat vs ✨ Fresh — set in Build's own zone toggle (zoneConfig[k].repeat,
                        // fixed-venue "reuse the standing setup" vs a build from scratch). Read-only
                        // here — mirrors Build's badge exactly, this screen just displays what was set.
                        const zoneIsRepeatTag = !!fns[fnIdx]?.zoneConfig?.[zk]?.repeat;
                        // Total rental of every matched item in this zone — mirrors the sidebar/bottom-bar
                        // rollup math exactly (split-fulfilment lines, unavailable-shortfall cost%, the
                        // fixed-venue Repeat discount) instead of a naive qty × rate sum, which is why this
                        // pill used to run well under both of those. Also folds in this zone's own share of
                        // platform (fatta/stand) and carpet — real rental cost that already shows as its own
                        // card below but was never added into the "X rental" total above it.
                        // Same per-element override precedence as the main rollup's own zoneIsRepeat.
                        const _zoneIsRepeat = (ck) => {
                          const parsed = parseCardKey(ck);
                          const zzk = parsed?.zoneKey || String(ck || "").split("::")[1];
                          if (!zzk) return false;
                          const override = parsed?.idx != null ? fns[fnIdx]?.zoneElements?.[zzk]?.[parsed.idx]?.repeatOverride : undefined;
                          return typeof override === "boolean" ? override : repeatCatFor(fns[fnIdx]?.zoneConfig?.[zzk], "elements");
                        };
                        const _costPctFor = (subcat) => { const key = String(subcat || "").trim().toLowerCase(); const row = (rcSubcatFactors || []).find(r => r?.id === key); const v = row ? Number(row.cost_percent) : undefined; return (typeof v === "number" && isFinite(v) && v >= 0) ? v : 100; };
                        const _fnVenueForRepeat = fns[fnIdx]?.fnVenue;
                        const _fnDateForRepeat = fns[fnIdx]?.fnDate;
                        // Cross-function reuse — same previously-matched function (findCrossFnReuseSource)
                        // the main rollup reads, so this pill agrees with it. Each independent pass below
                        // (and the per-card display further down) builds its OWN fresh pool from this same
                        // lookup rather than sharing one across passes — the same "fresh pool per
                        // independent view" approximation Build's own per-card display already accepts,
                        // since this pill is a display total, not the actual billed figure.
                        const _crossFnPrevFnZone = findCrossFnReuseSource(fns[fnIdx], fns);
                        const _crossFnPoolPill = _crossFnPrevFnZone ? new Map(Object.entries(computeFnInvQty(_crossFnPrevFnZone, dcInventoryCache))) : null;
                        const _crossFnTakePill = (invId, qty) => { if (!_crossFnPoolPill || !invId) return 0; const t = Math.min(qty, _crossFnPoolPill.get(invId) || 0); if (t > 0) _crossFnPoolPill.set(invId, (_crossFnPoolPill.get(invId) || 0) - t); return t; };
                        let zoneRentalTotal = 0;
                        zoneCards.forEach(c => {
                          // FOC — same cardKey backlink as the main rollup's own FOC branch; adds nothing
                          // to the zone's rental pill, same reason it adds nothing to the main total.
                          if (cardIsFoc(fns[fnIdx]?.zoneElements, c._cardKey)) return;
                          const splitArr = Array.isArray(c.split) ? c.split.filter(s => s && s.imsId && (Number(s.qty) || 0) > 0) : [];
                          if (splitArr.length) {
                            const _rep = _zoneIsRepeat(c._cardKey);
                            splitArr.forEach(s => { const it = dcInventoryCache.find(x => x.id === s.imsId); if (!it) return; const q = Number(s.qty) || 0; const br = imsField.rentalCost(it); zoneRentalTotal += repeatAdjustedRental(_rep, _fnVenueForRepeat, it, q, br, _fnDateForRepeat, _crossFnTakePill(it.id, q)); });
                            return;
                          }
                          if (!c.imsId) return;
                          const it = dcInventoryCache.find(x => x.id === c.imsId);
                          if (!it) return;
                          const baseR = effKitRental(it, fnIdx, c._cardKey);
                          const qty = Number(c.qty) || 1;
                          const _rep = _zoneIsRepeat(c._cardKey);
                          const isKit = Array.isArray(it.subItems) && it.subItems.length > 0;
                          if (isKit) {
                            // Same component-level (kits-inside-kits included) shortfall split as the
                            // main rollup's kitShortfallSplit, so this pill agrees with it.
                            const _fvCfgP = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                            const splitP = kitShortfallSplit(it, qty, c._cardKey, {
                              inventoryCache: dcInventoryCache,
                              kitEditsFor: (ck2) => dcKitEdits?.[fnIdx]?.[ck2],
                              availFor: (x) => combineAvailability(Number(x?.qty ?? x?.qtyOwned) || 0, dcAvailable(x, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgP, _fnVenueForRepeat, x), dcOverlap(x, fnIdx, _fnVenueForRepeat, _fvCfgP)),
                              crossFnTake: _crossFnTakePill,
                              costPctFor: _costPctFor,
                              repeatAdjustedRentalFn: kitCardRentalFn(_rep, _fnVenueForRepeat, _fnDateForRepeat, fnIdx, c._cardKey, it, fns[fnIdx]),
                              rentalRateFor: (x, ck2) => effKitRental(x, fnIdx, ck2),
                              fnDate: _fnDateForRepeat,
                            });
                            zoneRentalTotal += splitP.ownedCost + splitP.shortCost;
                            return;
                          }
                          // Mirrors the main rollup's own fixed-venue standing-stock ceiling AND its
                          // cross-function-reuse/true-shortfall split (see repeatAdjustedRental's own
                          // call site comment) — this pill must agree with it.
                          const _fvCfgPlain2 = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                          const available = combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, dcAvailable(it, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgPlain2, _fnVenueForRepeat, it), dcOverlap(it, fnIdx, _fnVenueForRepeat, _fvCfgPlain2));
                          const _crossFnAvail = _crossFnTakePill(it.id, qty);
                          const ownedQty = Math.min(qty, available); // reuse is not extra stock - see the main rollup
                          const shortQty = Math.max(0, qty - ownedQty);
                          const shortRate = Math.max(baseR, (Number(it.cost) || 0) * (oosCostPctFor(it, _costPctFor, _fnDateForRepeat) / 100));
                          zoneRentalTotal += repeatAdjustedRental(_rep, _fnVenueForRepeat, it, ownedQty, baseR, _fnDateForRepeat, _crossFnAvail) + shortQty * shortRate;
                        });
                        manualItemsInZone.forEach(mi => { const it = dcInventoryCache.find(x => x.id === mi.imsId); if (!it) return; const q = Number(mi.qty) || 1; const baseR = effKitRental(it, fnIdx, null); const _rep = typeof mi.repeatOverride === "boolean" ? mi.repeatOverride : (mi.zoneKey ? repeatCatFor(fns[fnIdx]?.zoneConfig?.[mi.zoneKey], "elements") : false); zoneRentalTotal += repeatAdjustedRental(_rep, _fnVenueForRepeat, it, q, baseR, _fnDateForRepeat, _crossFnTakePill(it.id, q)); });
                        // NOT net of a fixed-venue's standing-platform discount (platformStandingDiscount,
                        // pricing.js) — that discount is pooled per FUNCTION (every zone's platform sqft
                        // shares one standing allowance), so there's no single well-defined "this zone's
                        // share" to subtract here without an arbitrary allocation rule. The main rollup
                        // (dcCostRollup's own Platform block, above) IS net of it — this pill can read
                        // slightly higher than that total at a venue with standing platform sqft configured.
                        // No venue has one configured yet, so this has zero live impact today.
                        platformEntriesForZone.forEach(({ pi }) => { zoneRentalTotal += pi.cost || 0; });
                        {
                          const zcz = fns[fnIdx]?.zoneConfig?.[zk];
                          if (zcz && zcz.cpT !== CARPET_OFF) {
                            const fd = zcz.floorDims || {}; // no truss-dims fallback — see calcStructCost's own comment (StudioApp.jsx)
                            const area = (Number(fd.L) || Number(fd.S) || 0) * (Number(fd.W) || Number(fd.S) || 0);
                            const cRate = carpetPricingFor(zcz.cpT, imsCarpetMaterials).rate || 0;
                            if (area > 0 && cRate > 0) zoneRentalTotal += area * cRate;
                          }
                        }
                        zoneRentalTotal = Math.round(zoneRentalTotal);
                        // Fresh cross-function-reuse pools for the two passes rendered below (the
                        // matched-card grid and the manual-block list) — each its own pass, same
                        // "fresh pool per independent view" reasoning as the pill above.
                        const _crossFnPoolCards = _crossFnPrevFnZone ? new Map(Object.entries(computeFnInvQty(_crossFnPrevFnZone, dcInventoryCache))) : null;
                        const _crossFnTakeCards = (invId, qty) => { if (!_crossFnPoolCards || !invId) return 0; const t = Math.min(qty, _crossFnPoolCards.get(invId) || 0); if (t > 0) _crossFnPoolCards.set(invId, (_crossFnPoolCards.get(invId) || 0) - t); return t; };
                        const _crossFnPoolManual = _crossFnPrevFnZone ? new Map(Object.entries(computeFnInvQty(_crossFnPrevFnZone, dcInventoryCache))) : null;
                        const _crossFnTakeManual = (invId, qty) => { if (!_crossFnPoolManual || !invId) return 0; const t = Math.min(qty, _crossFnPoolManual.get(invId) || 0); if (t > 0) _crossFnPoolManual.set(invId, (_crossFnPoolManual.get(invId) || 0) - t); return t; };
                        // ── A CARD, NOT A BAND ──
                        // These read as flat grey strips: the shadow was almost nothing, the radius was
                        // small against their width, and every row butted onto the next. A card needs
                        // three things and it had none of them — a lift you can see, a radius you can
                        // see, and air between it and its neighbour.
                        // The shadow is still soft, deliberately. These are LIST rows: if each one
                        // floats hard the list reads as a scattered pile instead of an ordered set.
                        // Enough to separate, not enough to detach.
                        return (
                          <div key={zk} className="dc-zone" style={{borderRadius:14,overflow:"hidden",boxShadow:"0 1px 2px rgba(26,26,46,0.05), 0 10px 22px -14px rgba(26,26,46,0.28)"}}>
                            <div onClick={()=>setDcCollapsedZones(p=>({...p,[collapseKey]:!collapsed}))} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"13px 16px",cursor:"pointer",borderBottom:collapsed?"none":`1px solid ${border}`}}>
                              <div style={{display:"flex",alignItems:"center",gap:11,minWidth:0}}>
                                {/* The set's own chevron, rotated, rather than a ▼ glyph — the triangle
                                    was a font character, so it sat at whatever weight and baseline the
                                    system font gave it and never quite matched the row. */}
                                <span style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:22,height:22,borderRadius:6,flexShrink:0,color:collapsed?textS:"#1A1A2E",background:collapsed?"transparent":"rgba(26,26,46,0.05)",transition:"transform .16s ease,background .16s ease",transform:collapsed?"rotate(-90deg)":"rotate(0)"}}><IconChevron size={13}/></span>
                                {zonePhoto && <img loading="lazy" decoding="async" src={thumbUrl(zonePhoto, 160)} alt={zonePhotoName||zk} onClick={e=>{e.stopPropagation();window.open(zonePhoto,"_blank");}} title={zonePhotoName?`${zonePhotoName} — click to enlarge`:"Zone reference photo — click to enlarge"} style={{width:46,height:34,objectFit:"cover",borderRadius:6,border:`1px solid ${border}`,cursor:"zoom-in",flexShrink:0}} />}
                                {/* Zone names stay in the SANS, deliberately. They are the thing you scan
                                    a list of — five or six of them, read in order, looking for one — and
                                    a text serif slows that down for no gain. Premium here is negative
                                    tracking and a heavier weight at a slightly larger size, which is how
                                    a sans reads as set rather than as default.
                                    "10 cards" drops to a caps micro-label: it qualifies the name, and at
                                    12px full-ink it was competing with it. */}
                                <span style={{fontSize:15.5,fontWeight:700,color:IV.ink,letterSpacing:-0.25,textTransform:"capitalize"}}>{zk}</span>
                                <span className="dc-cap" style={{color:IV.ink3,letterSpacing:1.2}}>{totalRowCount} card{totalRowCount===1?"":"s"}</span>
                                {zoneRentalTotal>0 && <span title="Total rental of all inventory in this zone" style={{fontSize:13,padding:"3px 9px",borderRadius:5,background:"rgba(201,169,110,0.15)",color:accent,fontWeight:700}}>₹{zoneRentalTotal.toLocaleString("en-IN")} rental</span>}
                                <span title={zoneIsRepeatTag?"Reusing an existing setup — discounted rental, no build labour (set in Build)":"New build this time — full rental + labour + transport (set in Build)"} style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:10,fontWeight:700,padding:"3px 9px",borderRadius:10,border:`1px solid ${zoneIsRepeatTag?"#059669":border}`,background:zoneIsRepeatTag?"#05966918":"transparent",color:zoneIsRepeatTag?"#059669":textS}}>{zoneIsRepeatTag?<IconRepeat size={11}/>:<IconSparkle size={11}/>}{zoneIsRepeatTag?"Repeat":"Fresh"}</span>
                              </div>
                              <div style={{display:"flex",gap:6,alignItems:"center"}}>
                                {/* ── THE SAME MARKS BUILD USES, FOR THE SAME ACTIONS ──
                                    These were emoji-plus-sign labels — 🏭+ and 🛒+ — while Build draws
                                    the identical two buttons as IconFactory and IconCart in 26px tinted
                                    squares. Two different pictures for one action is the kind of thing
                                    that makes an app feel assembled rather than designed, and the emoji
                                    version could not be size-matched anyway.
                                    Copied down to the colours and the box: #7E22CE on violet, #B45309 on
                                    amber, 26×26, radius 7. If Build's change, these should follow. */}
                                {hasPlatform && <span title="Structural platform (Platform Config)" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",gap:3,height:26,padding:"0 8px",borderRadius:7,background:"rgba(16,185,129,0.14)",color:"#059669",fontWeight:700,fontSize:11}}><IconPlatform size={13}/>✓</span>}
                                {fnIdx === activeFnIdx && <>
                                  <span onClick={e=>{e.stopPropagation();setDcCustomModal({fnIdx,zoneKey:zk,type:"production"});}} title="Add Production item" style={{cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:26,color:"#7E22CE",borderRadius:7,background:"rgba(168,85,247,0.10)"}}><IconFactory size={14}/></span>
                                  <span onClick={e=>{e.stopPropagation();setDcCustomModal({fnIdx,zoneKey:zk,type:"buying"});}} title="Add Buying item" style={{cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:26,color:"#B45309",borderRadius:7,background:"rgba(245,158,11,0.12)"}}><IconCart size={14}/></span>
                                </>}
                                {matchedCount>0 && <span title={`${matchedCount} matched to stock`} style={{display:"inline-flex",alignItems:"center",gap:4,height:26,padding:"0 9px",borderRadius:7,background:"rgba(16,185,129,0.14)",color:"#059669",fontWeight:700,fontSize:11}}><IconCheck size={12}/>{matchedCount}</span>}
                                {unmatchedCount>0 && <span title={`${unmatchedCount} not matched`} style={{display:"inline-flex",alignItems:"center",gap:4,height:26,padding:"0 9px",borderRadius:7,background:"rgba(239,68,68,0.14)",color:"#DC2626",fontWeight:700,fontSize:11}}><IconAlert size={12}/>{unmatchedCount}</span>}
                              </div>
                            </div>
                            {/* Build's note for this zone (owner ask 2026-11-03) - shown even when the zone is folded, it is what the team needs to know about it. */}
                            {(() => { const note = String(fns[fnIdx]?.elNotes?.[zk] || "").trim(); return note ? (
                              <div style={{display:"flex",gap:8,alignItems:"flex-start",padding:"9px 16px",background:"#FFFBEB",borderBottom:"1px solid #FDE68A",fontSize:12.5,lineHeight:1.45,color:"#78350F"}}>
                                <span aria-hidden="true">📝</span>
                                <span style={{whiteSpace:"pre-wrap",minWidth:0,overflowWrap:"anywhere"}}><b style={{fontWeight:700}}>Note:</b> {note}</span>
                              </div>
                            ) : null; })()}
                            {!collapsed && (
                              <div style={{padding:"10px 14px",display:"flex",flexDirection:"column",gap:10}}>
                                {/* Platform card(s), one per platform row — re-based onto Platform Config
                                    (2026-11-01, see buildPlatformPlan's own comment, pricing.js): no more
                                    live fatta/stand availability (those items are retired), just the
                                    sqft/material/cost this row computes. Real stock feasibility is
                                    checked once, date-aware, at Sold time (scanTrussStockShortage,
                                    StudioApp.jsx) and in IMS's Structure Planning dashboard — not here. */}
                                {platformEntriesForZone.map(({ k: piKey, pi, rowIdx }) => {
                                  const heightLabel = pi.plH === "4in" ? "4 inch raise" : "1ft–3ft";
                                  return (
                                    <div key={piKey} className="dc-item" style={{padding:"12px 13px",borderRadius:10,border:"1px solid rgba(255,255,255,0.85)",display:"flex",flexDirection:"column",gap:8}}>
                                      <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                                        <span style={{fontSize:13,fontWeight:700,color:IV.ink,letterSpacing:-0.1}}>🏗️ Platform{rowIdx>0?` #${rowIdx+1}`:""} ({heightLabel})</span>
                                        <span className="dc-cap" style={{fontSize:10,padding:"2px 7px",borderRadius:999,border:"1px solid rgba(100,116,139,0.32)",color:"#64748B",letterSpacing:1.1}}>Structural</span>
                                        <span className="dc-money" style={{fontSize:12,color:IV.ink2}}>{pi.L}×{pi.W}{pi.qty>1?`×${pi.qty}`:""} = {pi.sqft} sqft</span>
                                      </div>
                                      {/* Real pieces/stands this row resolves to (owner ask, 2026-12-03) — the same
                                          tiling solve the pull list/riser reservation already use, not a second guess.
                                          Blank until trussInv loads, same as the cost line below. */}
                                      {pi.pieces?.length > 0 && (
                                        <div style={{fontSize:11.5,color:IV.ink2,display:"flex",flexWrap:"wrap",gap:5,alignItems:"center"}}>
                                          <span style={{fontWeight:600}}>Pieces:</span>
                                          {pi.pieces.map((p,i) => (
                                            <span key={p.id || i} style={p.overStock > 0 ? {color:"#B45309",fontWeight:600} : undefined}>
                                              {p.qty}× {p.label}{p.overStock > 0 ? ` (${p.overStock} short)` : ""}{i < pi.pieces.length-1 ? "," : ""}
                                            </span>
                                          ))}
                                        </div>
                                      )}
                                      {pi.plH !== "4in" && pi.standCount > 0 && (
                                        <div style={{fontSize:11.5,color:IV.ink2}}><span style={{fontWeight:600}}>Stands/boxes:</span> {pi.standCount}</div>
                                      )}
                                      {pi.cost > 0 ? (
                                        <div style={{display:"flex",justifyContent:"space-between",gap:12,alignItems:"baseline",paddingTop:5,borderTop:"1px solid rgba(26,26,46,0.07)"}}>
                                          <span className="dc-cap" style={{color:IV.ink2,letterSpacing:1.3}}>₹{Math.round(pi.rate).toLocaleString("en-IN")}/sqft · Platform rental (avg)</span>
                                          <span className="dc-money" style={{fontSize:14,fontWeight:800,color:IV.ink}}>₹{pi.cost.toLocaleString("en-IN")}</span>
                                        </div>
                                      ) : (
                                        <div style={{fontSize:12,color:"#F59E0B",fontStyle:"italic"}}>⚠ Set ₹/sqft rates in IMS → Platform Config for cost to appear</div>
                                      )}
                                    </div>
                                  );
                                })}
                                {/* §26.18 + §26.19 — Carpet block with visual tile picker */}
                                {(()=>{
                                  const zc = fns[fnIdx]?.zoneConfig?.[zk];
                                  // An unset cpT is NOT the same as the explicit OFF sentinel —
                                  // carpetPricingFor (taxonomy.js) defaults an unset cpT to "Carpet
                                  // Old" and charges for it, same as dcCostRollup's carpet loop. This
                                  // card used to require cpT to be truthy to render at all, which hid
                                  // it for exactly the floors that are silently being charged the
                                  // default rate — the zone showed a rental total with no card behind
                                  // it. Only the explicit "— None —" pick (CARPET_OFF) should hide this.
                                  if (!zc || zc.cpT === CARPET_OFF) return null;
                                  const fd = zc.floorDims || {}; // no truss-dims fallback — see calcStructCost's own comment (StudioApp.jsx)
                                  const neededSqft = Math.round(floorSqftOf(zc)); // footprint × Qty, the same figure the carpet is billed on
                                  if (neededSqft <= 0) return null;
                                  // Exact match, not .includes("carpet") — that substring match used to
                                  // also pull in items filed under a DIFFERENT sub-category that merely
                                  // contains the word "carpet" (e.g. "Rug Carpet"), leaking the wrong
                                  // stock into this picker. "carpet" is also the literal fallback string
                                  // below and what openAvailModal itself needs as an exact sub-category
                                  // to search within, so this now matches that same string precisely.
                                  const carpetOpts = dcInventoryCache.filter(x => String(imsField.subcategory(x)||"").trim().toLowerCase() === "carpet");
                                  // Falls back to Build's own stock pick (zc.cpInvId, set via the same
                                  // IconBox control on the Platform card's Carpet row) when this zone
                                  // has no Deal-Check-specific override yet — so a carpet picked in
                                  // Build is already reflected here the first time Deal Check runs,
                                  // instead of showing "no carpet picked" until someone repicks it here.
                                  // ONE pick, shared with Build: the zone's own zc.cpInvId (Build's 📦 on the
                                  // Platform card). A pick made here is written there too (setPick below), so
                                  // Build and Deal Check always show the same carpet. dcCarpetPick is only read
                                  // for an older deal whose pick was made here before this and never in Build.
                                  const pickedId = zc.cpInvId ?? dcCarpetPick[fnIdx]?.[zk] ?? null;
                                  const carpetItem = pickedId ? dcInventoryCache.find(x=>x.id===pickedId) : null;
                                  const markup = dealCheckData?.carpetFreshMarkup ?? 40;
                                  const calc = carpetItem ? calcZoneCarpet(zc, carpetItem, markup) : null;
                                  // What the rollup actually charges — area × the zone's carpet
                                  // material rate, the same figure Build shows. Displayed here so the
                                  // card cannot state one number while the total is built on another.
                                  // The rate the guest is billed — the material's (the picked carpet's rental is our cost).
                                  const cPrice = carpetPricingFor(zc.cpT, imsCarpetMaterials);
                                  const chargedCarpet = neededSqft * (cPrice.rate || 0);
                                  const carpetShort = Math.round(carpetShortByZone(fns[fnIdx])[zk] || 0);
                                  // Writes the carpet as the zone's 1st preference (and clears the rest when emptied) — the same
                                  // fields Build's three preference slots write, so Build and Deal Check always agree.
                                  const setPick = (id, free)=> {
                                    const it = id ? dcInventoryCache.find(x=>x.id===id) : null;
                                    const apply = (z) => ({ ...(z || {}), ...(id ? prefsPatch(z, 0, { id, name: it?.name || "", free: free ?? prefsOf(z).find(p => p.id === id)?.free ?? null }) : clearPrefsPatch()) });
                                    // Same live-vs-snapshot split every other Deal Check → Build write uses.
                                    if (fnIdx === activeFnIdxCommitted) setZoneConfig(prev => ({ ...prev, [zk]: apply(prev[zk]) }));
                                    else setFnBuilds(prev => { const snap = prev[fnIdx] || {}; const curZc = snap.zoneConfig || {}; return { ...prev, [fnIdx]: { ...snap, zoneConfig: { ...curZc, [zk]: apply(curZc[zk]) } } }; });
                                    // Drop the old Deal-Check-only pick so it can't shadow Build's from now on.
                                    setDcCarpetPick(prev => { const f = { ...(prev[fnIdx] || {}) }; delete f[zk]; return { ...prev, [fnIdx]: f }; });
                                  };
                                  // ── SPLIT: the needed sqft divided across 2+ carpet designs, each ──
                                  // carrying its OWN sqft — never equal, since one design covers what
                                  // stock it actually has and the rest comes from another. Mirrors the
                                  // regular item card's split (card.split): the availability modal's
                                  // Split button seeds an even starting allocation across the items you
                                  // pick, and this inline editor is the only place to rebalance or undo
                                  // it afterward — same two-step shape, different unit (sqft, not qty).
                                  const rawSplit = Array.isArray(dcCarpetSplit[fnIdx]?.[zk]) ? dcCarpetSplit[fnIdx][zk] : [];
                                  const splitLines = rawSplit.filter(s => s && s.imsId);
                                  const isSplitActive = splitLines.length >= 2;
                                  const setSplitLines = (lines) => setDcCarpetSplit(prev => { const fn = { ...(prev[fnIdx] || {}) }; if (Array.isArray(lines) && lines.length) fn[zk] = lines; else delete fn[zk]; return { ...prev, [fnIdx]: fn }; });
                                  const clearSplit = () => setSplitLines(null);
                                  // Per-line reused/fresh, same formula as calcZoneCarpet — just against
                                  // that line's own sqft allocation instead of the zone's whole neededSqft.
                                  const splitCalc = isSplitActive ? splitLines.reduce((acc, s) => {
                                    const it2 = dcInventoryCache.find(x => x.id === s.imsId);
                                    const sqft = Number(s.sqft) || 0;
                                    if (!it2 || sqft <= 0) return acc;
                                    const owned = imsField.qtyOwned(it2);
                                    const reused = Math.min(sqft, owned);
                                    const fresh = Math.max(0, sqft - owned);
                                    const purchaseRate = Number(it2.cost ?? it2.purchaseCost ?? 0) || 0;
                                    acc.reused += reused; acc.fresh += fresh; acc.allocated += sqft;
                                    acc.cost += reused * imsField.rentalCost(it2) + fresh * purchaseRate * (markup / 100);
                                    return acc;
                                  }, { reused: 0, fresh: 0, allocated: 0, cost: 0 }) : null;
                                  // The SAME availability picker Build's IconBox control opens (and
                                  // regular Deal Check item cards, just above) — free counts, holds
                                  // and dimensions in one list, rather than a bespoke search-and-thumbnail
                                  // grid duplicating that same question just for carpets. Falls back to
                                  // whichever sub-category an already-known carpet item carries (either
                                  // the one currently picked, or the first of the exact "carpet"
                                  // set above) since openAvailModal needs a concrete sub-category
                                  // to search within, not a substring. Also offers Split (opts.splitQty/
                                  // onSplit) so the modal's own "pick 2+ items" flow seeds splitLines —
                                  // exactly how a regular item card's split starts.
                                  const carpetSubcatFallback = carpetItem ? imsField.subcategory(carpetItem) : (carpetOpts[0] ? imsField.subcategory(carpetOpts[0]) : "carpet");
                                  const openCarpetPicker = () => openAvailModal?.(
                                    zk, 0,
                                    { invId: pickedId || null, imsId: pickedId || null, name: carpetItem?.name || "" },
                                    { sub: carpetSubcatFallback },
                                    (pick) => { if (pick) { setPick(pick.id, Number(pick.free) || 0); clearSplit(); } },
                                    {
                                      pickHint: neededSqft >= 2
                                        ? "Pick one item to swap this card to — or Split to divide the needed sqft across 2 or more designs."
                                        : "Pick which carpet to reuse — free counts and holds shown below.",
                                      priceMode: "rental",
                                      hidePrice: true, // the carpet's own rental is Ambria's cost, not something shown on the pick
                                      neededLabel: `${neededSqft} sqft needed for this zone`,
                                      // Carpet items commonly carry a generic inventory `unit` like
                                      // "Piece" (how they're counted on the shelf) even though every
                                      // carpet cost calc here — calcZoneCarpet, the split editor's own
                                      // "sqft avail" — treats their qty as total sqft already. Without
                                      // this override the modal showed "42 Piece free" for exactly the
                                      // same number the rest of this card calls 42 sqft.
                                      unitLabel: "sqft",
                                      splitQty: neededSqft,
                                      onSplit: (alloc) => { setSplitLines(alloc.map(a => ({ imsId: a.imsId, sqft: a.qty }))); setPick(null); },
                                    },
                                  );
                                  return (
                                    <div style={{padding:"10px 12px",borderRadius:11,background:CARD_BG,border:`1px solid ${carpetShort>0?"#EF4444":CARD_BORDER}`,borderBottom:carpetShort>0?"3px solid #EF4444":undefined,display:"flex",flexDirection:"column",gap:8}}>
                                      <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                                        <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:26,borderRadius:8,flexShrink:0,fontSize:13,background:"#F6E9E6"}}>🟥</span>
                                        <span style={{fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase"}}>Carpet</span>
                                        <span style={{fontSize:9.5,padding:"2px 7px",borderRadius:999,background:CHIP_BG,color:INK_2,fontWeight:700,letterSpacing:0.4}}>{carpetPricingFor(zc.cpT, imsCarpetMaterials).label.toLowerCase().includes("old")?"REUSED PREF":"FLOOR"}</span>
                                        <span style={{fontSize:11,color:INK_3,...NUM}}>{neededSqft} sqft needed</span>
                                        {carpetShort > 0 && <span title="The picked carpet's free stock runs out before this zone (handed out zone by zone, top to bottom)" style={{fontSize:10.5,fontWeight:700,color:"#fff",background:"#EF4444",padding:"2px 8px",borderRadius:999,...NUM}}>⚠ short {carpetShort} sqft</span>}
                                        {/* The charged figure, from the zone's carpet material —
                                            the same basis Build quotes on. The picker chooses
                                            WHICH carpet ops pulls, not what it costs. */}
                                        {chargedCarpet > 0 && (
                                          <span style={{marginLeft:"auto",fontSize:13.5,fontWeight:750,color:INK,letterSpacing:-0.3,...NUM}}>
                                            {fmt(chargedCarpet)}
                                            <span style={{fontWeight:500,fontSize:10,color:INK_3,marginLeft:6}}>
                                              {cPrice.label || "carpet"} · ₹{cPrice.rate}/sqft
                                            </span>
                                          </span>
                                        )}
                                      </div>
                                      {isSplitActive ? (
                                        <div style={{display:"flex",alignItems:"center",gap:8,padding:"7px 9px",borderRadius:9,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,fontSize:11}}>
                                          <span style={{fontWeight:650,color:INK}}>✂️ Split across {splitLines.length} designs</span>
                                          {splitCalc.fresh > 0
                                            ? <span style={{color:GOLD,fontWeight:600,...NUM}}>⚠ {splitCalc.reused} reused + {splitCalc.fresh} fresh sqft · ₹{Math.round(splitCalc.cost).toLocaleString("en-IN")}</span>
                                            : <span style={{color:GOOD,fontWeight:600,...NUM}}>✓ {splitCalc.reused} sqft in stock · ₹{Math.round(splitCalc.cost).toLocaleString("en-IN")} rental</span>}
                                        </div>
                                      ) : carpetItem && calc ? (
                                        <div style={{display:"flex",gap:9,alignItems:"center",padding:"7px 9px",borderRadius:9,background:TILE_BG,border:`1px solid ${TILE_BORDER}`}}>
                                          {(()=>{const cp=imsField.photos(carpetItem)[0]; return cp ? <HoverZoom src={thumbUrl(cp, 320)}><img loading="lazy" decoding="async" src={thumbUrl(cp, 72)} alt="" style={{width:36,height:36,borderRadius:8,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}}/></HoverZoom> : <div style={{width:36,height:36,borderRadius:8,background:CARD_BG,border:`1px solid ${CARD_BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:15,flexShrink:0}}>🟥</div>;})()}
                                          <div style={{flex:1,minWidth:0}}>
                                            <div style={{fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{carpetItem.name}</div>
                                            <div style={{fontSize:11,marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                              {calc.fresh>0
                                                ? <span style={{color:GOLD,fontWeight:600}}>⚠ {calc.reused} reused + {calc.fresh} fresh sqft · ₹{Math.round(calc.cost).toLocaleString("en-IN")}</span>
                                                : <span style={{color:GOOD}}>✓ {calc.needed} sqft in stock · ₹{Math.round(calc.cost).toLocaleString("en-IN")} rental</span>}
                                            </div>
                                            {calc.rentalRate<=0 && <div style={{color:BAD,fontSize:10.5,marginTop:2,fontStyle:"italic"}}>⚠ No rental rate in IMS (₹0/sqft)</div>}
                                          </div>
                                          <button onClick={openCarpetPicker}
                                            className="dc2-ghost"
                                            style={{flexShrink:0,fontSize:10.5,fontWeight:650,padding:"4px 10px",borderRadius:999,border:`1px solid ${TILE_BORDER}`,background:CARD_BG,color:INK_2,cursor:"pointer",whiteSpace:"nowrap"}}>
                                            Change
                                          </button>
                                          <span onClick={()=>setPick(null)} style={{color:BAD,cursor:"pointer",fontSize:15,fontWeight:700,flexShrink:0}} title="Clear">×</span>
                                        </div>
                                      ) : (
                                        <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                                          <span style={{fontSize:11.5,color:INK_2}}>{carpetOpts.length} option{carpetOpts.length===1?"":"s"} in IMS.</span>
                                          <button type="button" onClick={openCarpetPicker}
                                            style={{display:"inline-flex",alignItems:"center",gap:6,fontSize:11.5,fontWeight:650,padding:"5px 11px",borderRadius:999,border:`1px solid ${TILE_BORDER}`,background:TILE_BG,color:INK,cursor:"pointer"}}>
                                            <IconBox size={13}/> Check availability &amp; pick a carpet
                                          </button>
                                        </div>
                                      )}
                                      {/* ── CARPET PREFERENCES (from Build) ── the salesperson ranks up to three stock carpets; Planning
                                          decides which one is used from what is free on the day. Shown here so the deal check sees all
                                          three, and can change them — same fields Build writes. */}
                                      {!isSplitActive && carpetTakesStockPick(carpetPricingFor(zc.cpT, imsCarpetMaterials).label) && (()=>{
                                        const prefs = prefsOf(zc);
                                        // One picker for all three (tap in the order wanted); Save replaces this zone's preferences.
                                        const openSlot = () => openAvailModal?.(
                                          zk, 0,
                                          { invId: null, imsId: null, name: "Carpet" },
                                          { sub: carpetSubcatFallback },
                                          null,
                                          { pickHint: `the first you tap is the 1st choice. Planning decides which of the ${CARPET_PREF_MAX} is used.`, priceMode: "rental", hidePrice: true, neededLabel: `${neededSqft} sqft needed for this zone`, unitLabel: "sqft",
                                            multi: { max: CARPET_PREF_MAX, need: neededSqft, current: prefs.map(p => p.id), onSave: (picks) => {
                                              const apply = (z) => ({ ...(z || {}), ...setPrefsPatch(picks.map(p => ({ id: p.id, name: dcInventoryCache.find(x => x.id === p.id)?.name || p.name || "", free: Number(p.free) || 0 }))) });
                                              if (fnIdx === activeFnIdxCommitted) setZoneConfig(prev => ({ ...prev, [zk]: apply(prev[zk]) }));
                                              else setFnBuilds(prev => { const snap = prev[fnIdx] || {}; const curZc = snap.zoneConfig || {}; return { ...prev, [fnIdx]: { ...snap, zoneConfig: { ...curZc, [zk]: apply(curZc[zk]) } } }; });
                                            } } },
                                        );
                                        if (!prefs.length) return null; // nothing picked yet: the pick button above is the way in; the three show once a carpet is chosen
                                        const decRaw = (eventOrderFor(eventOrders, activeClientId)?.deptOps?.Tenting?.carpetChoice || {})[`${fnIdx}|${zk}|0`];
                                        // the decision counts only while it still belongs to this function (same date and type), and is one of the choices, a hand pick, or "arranged separately"
                                        const dec = validDecision(decRaw, { date: fns[fnIdx]?.fnDate, fnLabel: fns[fnIdx]?.fnType }) && (decRaw.other || decRaw.manual || prefs.some(p => p.id === decRaw.id)) ? decRaw : null;
                                        return (
                                          <div style={{display:"flex",flexDirection:"column",gap:5}}>
                                            <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                                              <span className="dc-cap" style={{color:INK_2,letterSpacing:1.1}}>Carpet preferences</span>
                                              <span style={{fontSize:10.5,fontWeight:650,color:prefs.length>=CARPET_PREF_MAX?GOOD:GOLD}}>{prefs.length} of {CARPET_PREF_MAX}{dec?"":prefs.length>=CARPET_PREF_MAX?" · Planning decides":" — sales should pick "+CARPET_PREF_MAX}</span>
                                              {dec && <span style={{fontSize:10.5,fontWeight:700,color:GOOD}}>✓ Planning chose: {dec.other ? "arranged separately (not from stock)" : dec.name}</span>}
                                            </div>
                                            <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                                              {Array.from({length:CARPET_PREF_MAX},(_,slot)=>{
                                                const pk = prefs[slot];
                                                const it2 = pk ? dcInventoryCache.find(x => x.id === pk.id) : null;
                                                const ph = it2 ? imsField.photos(it2)[0] : null;
                                                const low = pk && pk.free != null && neededSqft > 0 && pk.free < neededSqft;
                                                return pk ? (
                                                  <button key={slot} type="button" onClick={()=>openSlot()} title={`${CARPET_PREF_LABELS[slot]}: ${pk.name} — click to change`}
                                                    style={{display:"inline-flex",alignItems:"center",gap:6,maxWidth:"100%",padding:"4px 9px 4px 5px",borderRadius:999,border:`1px solid ${TILE_BORDER}`,background:TILE_BG,color:INK,cursor:"pointer",fontSize:11.5,fontWeight:600}}>
                                                    <span style={{flexShrink:0,width:17,height:17,borderRadius:9,background:GOLD,color:"#fff",fontSize:10,fontWeight:800,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{slot+1}</span>
                                                    {ph && <img loading="lazy" decoding="async" src={thumbUrl(ph, 24)} alt="" style={{width:20,height:20,borderRadius:5,objectFit:"cover",flexShrink:0}}/>}
                                                    <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",maxWidth:170}}>{pk.name}</span>
                                                    {pk.free != null && <span style={{fontSize:10.5,fontWeight:500,color:low?GOLD:INK_3,...NUM,whiteSpace:"nowrap"}}>{Math.round(pk.free)} sqft free</span>}
                                                  </button>
                                                ) : null;
                                              })}
                                              {prefs.length < CARPET_PREF_MAX && (
                                                <button type="button" onClick={()=>openSlot()} title={`Add more of your ${CARPET_PREF_MAX} carpet choices`}
                                                  style={{display:"inline-flex",alignItems:"center",gap:6,padding:"4px 11px",borderRadius:999,border:`1px dashed ${TILE_BORDER}`,background:"transparent",color:INK_3,cursor:"pointer",fontSize:11.5,fontWeight:600}}>
                                                  + Pick more
                                                </button>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })()}
                                      {/* ── SPLIT EDITOR ──
                                          Once a split exists it is the only thing that shows what the
                                          sqft was divided into, and the only way to adjust or undo it —
                                          same reasoning as the regular item card's own split editor. Free
                                          sqft per design is shown so a design with less stock than its own
                                          allocation is visibly over, not just a number that doesn't add up. */}
                                      {splitLines.length > 0 && (() => {
                                        const remSqft = neededSqft - splitCalc.allocated;
                                        const updLine = (si, patch) => setSplitLines(splitLines.map((x, i) => i === si ? { ...x, ...patch } : x));
                                        const removeLine = (si) => {
                                          const next = splitLines.filter((_, i) => i !== si);
                                          if (next.length < 2) {
                                            // Down to 0 or 1 line — a "split" of one thing isn't a split.
                                            // Collapse back to the single-pick view, carrying that one
                                            // design over as the plain pick so nothing is silently dropped.
                                            clearSplit();
                                            if (next.length === 1) setPick(next[0].imsId);
                                          } else setSplitLines(next);
                                        };
                                        return (
                                          <div style={{padding:"8px 10px",borderRadius:8,background:"rgba(16,185,129,0.05)",border:"1px solid rgba(16,185,129,0.25)"}}>
                                            <div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
                                              <span style={{fontSize:12,fontWeight:700,color:"#34D399"}}>✂️ Split {neededSqft} sqft across designs</span>
                                              <span onClick={clearSplit} style={{fontSize:11,color:INK,cursor:"pointer",textDecoration:"underline"}}>use single item</span>
                                            </div>
                                            <div style={{display:"flex",flexDirection:"column",gap:4}}>
                                              {splitLines.map((s, si) => {
                                                const it2 = dcInventoryCache.find(x => x.id === s.imsId);
                                                const owned = it2 ? imsField.qtyOwned(it2) : 0;
                                                const sqft = Number(s.sqft) || 0;
                                                const over = sqft > owned;
                                                return (
                                                  <div key={si} style={{display:"flex",alignItems:"center",gap:6,fontSize:13}}>
                                                    {(()=>{const p=it2?imsField.photos(it2)[0]:null; return p?<img loading="lazy" decoding="async" src={thumbUrl(p, 24)} alt="" style={{width:20,height:20,borderRadius:4,objectFit:"cover",flexShrink:0}}/>:<span style={{width:20,height:20,borderRadius:4,background:"rgba(26, 26, 46,0.06)",flexShrink:0,display:"inline-block"}}/>;})()}
                                                    <select value={s.imsId} onChange={e=>updLine(si,{imsId:e.target.value})} style={{flex:1,minWidth:0,fontSize:12,padding:"3px 6px",borderRadius:5,border:`1px solid ${border}`,background:"#FFFFFF",color:IV.ink}}>
                                                      {carpetOpts.map(x=><option key={x.id} value={x.id}>{x.name} ({imsField.qtyOwned(x)} sqft)</option>)}
                                                      {!carpetOpts.some(x=>x.id===s.imsId) && it2 && <option value={s.imsId}>{it2.name}</option>}
                                                    </select>
                                                    <NumField value={sqft} min={0} onCommit={(n)=>updLine(si,{sqft:n})} style={{width:56,fontSize:13,padding:"3px 4px",borderRadius:5,border:`1px solid ${over?"#EF4444":border}`,background:"transparent",color:over?"#EF4444":"#1A1A2E",textAlign:"center"}}/>
                                                    <span style={{color:over?"#EF4444":"#10B981",fontSize:11,whiteSpace:"nowrap"}}>{owned} sqft avail</span>
                                                    <button type="button" aria-label="Remove line" onClick={()=>removeLine(si)} style={{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(239,68,68,0.35)",borderRadius:7,background:"#fff",color:"#EF4444",fontSize:15,lineHeight:1,cursor:"pointer",padding:0,marginLeft:6,flexShrink:0,touchAction:"manipulation"}}>×</button>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                            <div style={{marginTop:5,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                                              <span onClick={()=>setSplitLines([...splitLines,{imsId:(carpetOpts.find(o=>!splitLines.some(s=>s.imsId===o.id))||carpetOpts[0])?.id||"",sqft:0}])} style={{fontSize:11,color:accent,fontWeight:600,cursor:"pointer",textDecoration:"underline"}}>+ add design</span>
                                              <span style={{fontSize:11,fontWeight:600,color:remSqft===0?"#10B981":(remSqft>0?"#F59E0B":"#EF4444")}}>{remSqft===0?`✓ allocated ${neededSqft} sqft`:remSqft>0?`${remSqft} sqft unallocated`:`over by ${-remSqft} sqft`}</span>
                                            </div>
                                          </div>
                                        );
                                      })()}
                                    </div>
                                  );
                                })()}
                                {/* ── ITEM CARDS RUN TWO-UP ──
                                    Flex-wrap rather than grid, so they stack on a tablet without a
                                    media query and an odd trailing card grows to fill its row instead
                                    of leaving a half-width hole. Matched cards and manual blocks share
                                    the one flow: they are both "an item in this zone", and splitting
                                    them into two grids would put a ragged gap between the groups.
                                    minWidth 430 is the point below which the split editor's dropdown,
                                    qty box and "5 avail" stop fitting on one line. */}
                                <div className="dci-grid">
                                {zoneCards.map(card => {
                                  const item = card.imsId ? dcInventoryCache.find(x => x.id === card.imsId) : null;
                                  const photo = item ? imsField.photos(item)[0] : null;
                                  const rental = item ? effKitRental(item, fnIdx, card._cardKey) : 0;
                                  // Repeat/standing discount context for this card — computed once so
                                  // every display below (the "rate × qty" caption and the right-aligned
                                  // total) reads the same discounted figures instead of drifting apart.
                                  // Same per-element override precedence as the main rollup's zoneIsRepeat.
                                  const _repParsed = parseCardKey(card._cardKey);
                                  const _repOverride = _repParsed?.idx != null ? fns[fnIdx]?.zoneElements?.[card.zoneKey]?.[_repParsed.idx]?.repeatOverride : undefined;
                                  const _rep = typeof _repOverride === "boolean" ? _repOverride : repeatCatFor(fns[fnIdx]?.zoneConfig?.[card.zoneKey], "elements");
                                  const _venue = fns[fnIdx]?.fnVenue;
                                  const _cardQty = Number(card.qty) || 1;
                                  // Resolved the same way _repOverride is, live off the card's own zoneKey/idx backlink —
                                  // FOC wins over everything below: short-circuits the whole owned/shortfall/repeat split
                                  // before it runs, same way StudioApp.jsx's own pricing guards put the FOC check first.
                                  const _cardFoc = cardIsFoc(fns[fnIdx]?.zoneElements, card._cardKey);
                                  // This card's own total used to price its WHOLE qty at the plain owned
                                  // rate regardless of the ⚠ shortage badge right next to it — the badge
                                  // was purely decorative, never affecting the number shown. Same owned/
                                  // true-shortfall split as the main cost rollup and its zone-header pill
                                  // (see repeatAdjustedRental's own call site comment there) — a kit now
                                  // recurses into its own components (kitShortfallSplit), same as both.
                                  const _isCardKit = item && Array.isArray(item.subItems) && item.subItems.length > 0;
                                  let _lineTotal = 0;
                                  if (_cardFoc) {
                                    // left at the venue — nothing to add, owned or short
                                  } else if (item && _isCardKit) {
                                    const _kitCostPctForC = (subcat) => { const key = String(subcat || "").trim().toLowerCase(); const row = (rcSubcatFactors || []).find(r => r?.id === key); const v = row ? Number(row.cost_percent) : undefined; return (typeof v === "number" && isFinite(v) && v >= 0) ? v : 100; };
                                    const _fvCfgC = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                    const splitC = kitShortfallSplit(item, _cardQty, card._cardKey, {
                                      inventoryCache: dcInventoryCache,
                                      kitEditsFor: (ck2) => dcKitEdits?.[fnIdx]?.[ck2],
                                      availFor: (x) => combineAvailability(Number(x?.qty ?? x?.qtyOwned) || 0, dcAvailable(x, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgC, _venue, x), dcOverlap(x, fnIdx, _venue, _fvCfgC)),
                                      crossFnTake: _crossFnTakeCards,
                                      costPctFor: _kitCostPctForC,
                                      repeatAdjustedRentalFn: kitCardRentalFn(_rep, _venue, _fnDateForRepeat, fnIdx, card._cardKey, item, fns[fnIdx]),
                                      rentalRateFor: (x, ck2) => effKitRental(x, fnIdx, ck2),
                                      fnDate: _fnDateForRepeat,
                                    });
                                    _lineTotal = splitC.ownedCost + splitC.shortCost;
                                  } else if (item) {
                                    const _fvCfgPlain3 = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                    const _cardAvail = combineAvailability(Number(item?.qty ?? item?.qtyOwned) || 0, dcAvailable(item, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgPlain3, _venue, item), dcOverlap(item, fnIdx, _venue, _fvCfgPlain3));
                                    const _cardCrossFn = _crossFnTakeCards(item.id, _cardQty);
                                    const _cardOwnedQty = Math.min(_cardQty, _cardAvail); // reuse is not extra stock - see the main rollup
                                    const _cardShortQty = Math.max(0, _cardQty - _cardOwnedQty);
                                    const _cardCostPctFor = (subcat) => { const key = String(subcat || "").trim().toLowerCase(); const row = (rcSubcatFactors || []).find(r => r?.id === key); const v = row ? Number(row.cost_percent) : undefined; return (typeof v === "number" && isFinite(v) && v >= 0) ? v : 100; };
                                    const _cardShortRate = Math.max(rental, (Number(item.cost) || 0) * (oosCostPctFor(item, _cardCostPctFor, _fnDateForRepeat) / 100));
                                    _lineTotal = repeatAdjustedRental(_rep, _venue, item, _cardOwnedQty, rental, _fnDateForRepeat, _cardCrossFn) + _cardShortQty * _cardShortRate;
                                  }
                                  // The per-unit rate shown next to "×" — the discounted equivalent, not
                                  // the list rate, so the line's own arithmetic (rate × qty) reproduces
                                  // the total sitting right next to it instead of looking wrong.
                                  const _effRate = _cardQty > 0 ? Math.round(_lineTotal / _cardQty) : rental;
                                  const dims = item ? imsField.sizeText(item) : "";
                                  const sourceMeta = {
                                    "name-match": { icon: "📋", color: "#64748B", label: "name match" },
                                    "knowledge":  { icon: "🧠", color: "#22C55E", label: "learned" },
                                    "manual-swap":{ icon: "✋", color: "#7C3AED", label: "swapped" },
                                    "photo":      { icon: "📷", color: "#38BDF8", label: "photo AI" },
                                    "list":       { icon: "📋", color: "#64748B", label: "list AI" },
                                    "floral":     { icon: "🌸", color: "#EC4899", label: "floral" },
                                    "no-match":   { icon: "⚠",  color: "#EF4444", label: "no match" },
                                  }[card.source] || { icon: "·", color:IV.ink, label: "" };
                                  return (
                                    <div key={card._cardKey} className="dci-card" style={{padding:"12px 13px",borderRadius:10,background:IV.card,border:`1px solid ${IV.border}`,boxShadow:IV.shadow,display:"flex",flexWrap:"wrap",gap:11,alignItems:"flex-start"}}>
                                      {photo ? <HoverZoom src={thumbUrl(photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(photo, 56)} alt="" style={{width:54,height:54,borderRadius:7,objectFit:"cover",flexShrink:0,background:"#FFFFFF"}}/></HoverZoom> : <div style={{width:54,height:54,borderRadius:7,background:"#FFFFFF",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:IV.ink,flexShrink:0}}>?</div>}
                                      <div style={{flex:1,minWidth:0}}>
                                        <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",marginBottom:3}}>
                                          <span style={{fontSize:14,fontWeight:700,letterSpacing:-0.1,color:IV.ink}}>{item?.name || card.rcName || "(unnamed)"}</span>
                                          <span title={sourceMeta.label} style={{fontSize:11,padding:"2px 6px",borderRadius:4,background:`${sourceMeta.color}22`,color:sourceMeta.color,fontWeight:700,letterSpacing:0.4}}>{sourceMeta.icon} {sourceMeta.label}</span>
                                          {/* Per-element Repeat/Fresh override — same field (el.repeatOverride) and
                                              3-state cycle (inherit → Repeat → Fresh → inherit) as Build's own chip on
                                              this card's originating element; editing it here writes back to whichever
                                              function actually owns the live canvas (isActiveFn) or its fnBuilds snapshot
                                              otherwise, same pattern DCTrussTab's own per-fn zoneConfig writes use. */}
                                          {_repParsed?.idx != null && (
                                            <span onClick={() => {
                                              const isActiveFn = fnIdx === activeFnIdxCommitted;
                                              const cur = _repOverride;
                                              const next = cur === undefined ? true : cur === true ? false : undefined;
                                              if (isActiveFn) {
                                                setZoneElements(prev => { const arr = [...(prev[card.zoneKey] || [])]; if (!arr[_repParsed.idx]) return prev; arr[_repParsed.idx] = { ...arr[_repParsed.idx], repeatOverride: next }; return { ...prev, [card.zoneKey]: arr }; });
                                              } else {
                                                setFnBuilds(prev => { const snap = prev[fnIdx] || {}; const curZE = snap.zoneElements || {}; const arr = [...(curZE[card.zoneKey] || [])]; if (!arr[_repParsed.idx]) return prev; arr[_repParsed.idx] = { ...arr[_repParsed.idx], repeatOverride: next }; return { ...prev, [fnIdx]: { ...snap, zoneElements: { ...curZE, [card.zoneKey]: arr } } }; });
                                              }
                                            }}
                                              title={typeof _repOverride === "boolean"
                                                ? `Manually set: ${_rep ? "Repeat (discounted)" : "Fresh (full price)"} for just this element. Click to ${_rep ? "set Fresh" : "follow the zone default"}.`
                                                : `Following the zone/section default: ${_rep ? "Repeat (discounted)" : "Fresh (full price)"}. Click to override for just this element.`}
                                              style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:20,height:20,borderRadius:6,flexShrink:0,cursor:"pointer",color:_rep?"#059669":IV.ink,background:_rep?"rgba(5,150,105,0.15)":"transparent",border:typeof _repOverride==="boolean"?`1px solid ${_rep?"#059669":IV.ink}66`:`1px solid transparent`,opacity:typeof _repOverride==="boolean"?1:0.55}}>
                                              {_rep ? <IconRepeat size={11}/> : <IconSparkle size={11}/>}
                                            </span>
                                          )}
                                          {/* FOC — same cardKey zoneKey/idx backlink as the Repeat chip above, so toggling it
                                              here works post-sale too (Deal Check is the editing surface once a deal is sold).
                                              Same write pattern: active function writes zoneElements live, any other function
                                              writes its fnBuilds snapshot. */}
                                          {_repParsed?.idx != null && (
                                            <span onClick={() => {
                                              const isActiveFn = fnIdx === activeFnIdxCommitted;
                                              const was = _cardFoc;
                                              const patch = (el) => was ? (({ foc: _f, focAt: _a, focBy: _b, ...rest }) => rest)(el) : { ...el, foc: true, focAt: todayStr(), focBy: authUser?.name || "" };
                                              if (isActiveFn) {
                                                setZoneElements(prev => { const arr = [...(prev[card.zoneKey] || [])]; if (!arr[_repParsed.idx]) return prev; arr[_repParsed.idx] = patch(arr[_repParsed.idx]); return { ...prev, [card.zoneKey]: arr }; });
                                              } else {
                                                setFnBuilds(prev => { const snap = prev[fnIdx] || {}; const curZE = snap.zoneElements || {}; const arr = [...(curZE[card.zoneKey] || [])]; if (!arr[_repParsed.idx]) return prev; arr[_repParsed.idx] = patch(arr[_repParsed.idx]); return { ...prev, [fnIdx]: { ...snap, zoneElements: { ...curZE, [card.zoneKey]: arr } } }; });
                                              }
                                            }}
                                              title={_cardFoc ? "FOC — free, not blocked, left at venue. Click to bill it normally again." : "Mark FOC (free of cost) — not billed, no cost/manpower/transport, and NOT blocked: it's already at the venue from an earlier event."}
                                              style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:20,height:20,borderRadius:6,flexShrink:0,cursor:"pointer",color:_cardFoc?"#7C3AED":IV.ink,background:_cardFoc?"rgba(124,58,237,0.15)":"transparent",border:_cardFoc?"1px solid #7C3AED66":"1px solid transparent",opacity:_cardFoc?1:0.55}}>
                                              <IconGift size={11}/>
                                            </span>
                                          )}
                                          {item && !_cardFoc && (()=>{ const cq=Number(card.qty)||1; const _fvCfgPlain4={ fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} }; const av=combineAvailability(Number(item?.qty ?? item?.qtyOwned) || 0, dcAvailable(item, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgPlain4, fns[fnIdx]?.fnVenue, item), dcOverlap(item, fnIdx, fns[fnIdx]?.fnVenue, _fvCfgPlain4)); if (cq<=av) return null; const canMake = canFulfillShortfall(item, fns[fnIdx]?.fnDate); return <span title={canMake?undefined:"Out of stock and can't be made in production"} style={{fontSize:11,padding:"2px 6px",borderRadius:4,background:"rgba(239,68,68,0.18)",color:"#EF4444",fontWeight:700,letterSpacing:0.4}}>{canMake?`⚠ ${av}`:"⚠ out of stock"}</span>; })()}
                                          {card.imsId && reuseFnCount[card.imsId]?.size >= 2 && <span style={{fontSize:11,padding:"2px 6px",borderRadius:4,background:"rgba(16,185,129,0.18)",color:"#10B981",fontWeight:700,letterSpacing:0.4}}>♻ {reuseFnCount[card.imsId].size} fns</span>}
                                          <span onClick={()=>setDcCards(prev=>{const fn={...(prev[fnIdx]||{})}; delete fn[card._cardKey]; return {...prev,[fnIdx]:fn};})} title="Remove from Deal Check" style={{marginLeft:"auto",cursor:"pointer",color:"#EF4444",fontSize:15.5,fontWeight:700,padding:"0 4px",lineHeight:1,flexShrink:0,opacity:0.6,transition:"opacity 0.15s"}} onMouseEnter={e=>e.currentTarget.style.opacity=1} onMouseLeave={e=>e.currentTarget.style.opacity=0.6}>×</span>
                                        </div>
                                        {card.imsId && item ? (() => {
                                          // The title above already shows the resolved item's name
                                          // (item?.name, falling back to card.rcName only when
                                          // unmatched) — repeating it here with a "→" was pure
                                          // duplication for the common case (an exact name-match
                                          // resolves to an item literally called the same thing).
                                          // Only worth an arrow when it resolved to something ELSE —
                                          // a genuine swap/AI pick the salesperson should notice.
                                          const resolvedName = item.name || card.imsName;
                                          const sameName = String(resolvedName || "").trim().toLowerCase() === String(card.rcName || "").trim().toLowerCase();
                                          return (
                                            <div style={{fontSize:12,lineHeight:1.5,color:IV.ink2,marginBottom:7}}>
                                              {!sameName && <>→ <span style={{color:IV.ink,fontWeight:700}}>{resolvedName}</span>{" "}</>}
                                              {_cardFoc ? (
                                                <span style={{...NUM,marginLeft:sameName?0:8,color:"#7C3AED",fontWeight:700,background:"rgba(124,58,237,0.12)",padding:"1px 7px",borderRadius:5}}>FOC · ₹0</span>
                                              ) : (
                                                // Green whenever the discounted rate actually differs from list — a quiet
                                                // "this line got a discount" signal, not just a caption that happens to
                                                // add up.
                                                <span style={{...NUM,marginLeft:sameName?0:8,color:_effRate<rental?"#10B981":IV.ink,fontWeight:700}}>₹{_effRate.toLocaleString("en-IN")}{card.qty>1?` × ${card.qty} = ₹${_lineTotal.toLocaleString("en-IN")}`:""}</span>
                                              )}
                                              {dims && <span style={{marginLeft:8,color:IV.ink3}}>· {dims}</span>}
                                            </div>
                                          );
                                        })() : (
                                          <div style={{fontSize:12,color:IV.red,marginBottom:7,fontStyle:"italic"}}>No IMS match — pick from alternatives below or browse subcategory</div>
                                        )}
                                        {/* ── CHOICES (overlays / cushion covers, from Build) ── sales named up to four designs for this element; Planning decides
                                            the one design used for the whole quantity. Shown read-only so the deal check sees them all. */}
                                        {(()=>{
                                          const el = _repParsed?.idx != null ? fns[fnIdx]?.zoneElements?.[card.zoneKey]?.[_repParsed.idx] : null;
                                          const ch = elementChoices(el);
                                          if (ch.length < 2) return null;
                                          const decRaw = el.pid ? (eventOrderFor(eventOrders, activeClientId)?.deptOps?.Fabric?.itemChoice || {})[`${fnIdx}|${card.zoneKey}|${el.pid}`] : null;
                                          const dec = validDecision(decRaw, { date: fns[fnIdx]?.fnDate, fnLabel: fns[fnIdx]?.fnType }) && (decRaw.other || decRaw.manual || ch.some(p => p.id === decRaw.id)) ? decRaw : null;
                                          return (
                                            <div style={{display:"flex",flexDirection:"column",gap:5,marginBottom:8}}>
                                              <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                                                <span className="dc-cap" style={{color:IV.ink2,letterSpacing:1.1}}>Choices</span>
                                                <span style={{fontSize:11,fontWeight:dec?700:650,color:dec?IV.green:IV.gold}}>{dec ? `✓ Planning chose: ${dec.other ? "arranged separately (not from stock)" : dec.name}` : "Planning decides"}</span>
                                              </div>
                                              {ch.map((p, i) => {
                                                const it2 = dcInventoryCache.find(x => x.id === p.id);
                                                const ph = it2 ? imsField.photos(it2)[0] : null;
                                                return (
                                                  <div key={p.id} title={`${ELEMENT_PREF_LABELS[i]}: ${p.name}${p.free != null ? ` — ${Math.round(p.free)} free when picked` : ""}`}
                                                    style={{display:"flex",alignItems:"center",gap:9,minWidth:0,padding:"5px 10px",borderRadius:8,border:`1px solid ${i===0?IV.green:IV.border}`,background:i===0?"rgba(5,150,105,0.07)":IV.tile,color:i===0?IV.green:IV.ink,fontSize:12.5,fontWeight:i===0?700:550}}>
                                                    <span style={{flexShrink:0,width:18,height:18,borderRadius:9,background:i===0?IV.green:IV.gold,color:"#fff",fontSize:10.5,fontWeight:800,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{i+1}</span>
                                                    {ph ? <HoverZoom src={thumbUrl(ph, 320)}><img loading="lazy" decoding="async" src={thumbUrl(ph, 64)} alt="" style={{width:32,height:32,borderRadius:6,objectFit:"cover",flexShrink:0,background:"#FFFFFF"}}/></HoverZoom>
                                                      : <span style={{width:32,height:32,borderRadius:6,flexShrink:0,background:IV.chip}}/>}
                                                    <span style={{flex:1,minWidth:0,overflowWrap:"anywhere",lineHeight:1.3}}>{p.name}</span>
                                                  </div>
                                                );
                                              })}
                                            </div>
                                          );
                                        })()}
                                        {/* The "Set as correct match for this photo" link stood here, with its "learned for
                                            this photo" counterpart. Removed on request. Worth recording what went with it: this
                                            was the ONLY place a person could correct the knowledge set. saveKnowledgeEntry still
                                            runs automatically whenever the AI or a name-match resolves a card (StudioApp.jsx), so
                                            the set keeps being written to — there is simply no longer a way to overrule it when it
                                            is wrong, and no indicator that a photo has been learned. If that bites, the natural
                                            home for it now is the availability picker, which is where swapping happens. */}
                                        {/* ── AVAILABILITY CONTROL SITS ABOVE THE KIT ──
                                            It used to render after the kit panel, so on a kit card it
                                            was pushed below six component rows and a search box — a
                                            control about THIS card, parked underneath the card's
                                            contents, in a different place on every card depending on
                                            how many components the kit had. Above the kit it sits at a
                                            fixed spot right under the item line on every card, kit or
                                            not, which is where Build puts it too. */}
                                        {(()=>{
                                          // Always show the card's sub-category options — computed live from current inventory
                                          // so it works even on cached cards (no regenerate needed) and can never be blank when
                                          // the sub-category has items. The card's true sub-category comes from its live matched
                                          // IMS item — never from Rate Card (a separate, older vocabulary that doesn't track
                                          // IMS's live Sub-Categories master).
                                          const cardAlts = Array.isArray(card.alternatives) ? card.alternatives : [];
                                          const inferredSub = item ? imsField.subcategory(item)
                                            : (cardAlts.map(a => dcInventoryCache.find(x => x.id === a.imsId)).find(Boolean) ? imsField.subcategory(cardAlts.map(a => dcInventoryCache.find(x => x.id === a.imsId)).find(Boolean)) : "");
                                          // zoneCardsRaw, not the kit-sorted copy: this is a fallback
                                          // sub-category hint taken from "the zone's first card", and
                                          // reordering for layout must not change which card that is.
                                          const subToUse = inferredSub || (zoneCardsRaw[0]?.subcategory || "");
                                          const allSubItems = subToUse ? dcInventoryCache.filter(x => String(imsField.subcategory(x)||"").toLowerCase().trim() === String(subToUse).toLowerCase().trim()) : [];
                                          const seenIds = new Set();
                                          const mergedAlts = [];
                                          for (const alt of cardAlts) { if (alt && alt.imsId && !seenIds.has(alt.imsId)) { seenIds.add(alt.imsId); mergedAlts.push(alt); } }
                                          for (const itm of allSubItems) { if (!seenIds.has(itm.id)) { seenIds.add(itm.id); mergedAlts.push({imsId: itm.id, name: itm.name}); } }
                                          if (mergedAlts.length === 0) return null;
                                          const subTotal = allSubItems.length;
                                          // ── THE SAME AVAILABILITY CONTROL BUILD HAS ──
                                          // This was a bespoke "N alternatives" toggle opening an inline strip of 82px
                                          // thumbnails. Build already answers this exact question — what else is in this
                                          // sub-category, how much of each is free on this date, which are on someone's
                                          // hold — through openAvailModal, and it answers it better: free counts,
                                          // dimensions, holds and the split option in one list, instead of ten tiles you
                                          // hover one at a time. Same call Build's IconBox control makes, so the two
                                          // screens open the same picker and cannot drift apart.
                                          // onPick is REQUIRED here: without it saveAvailPick writes the choice into
                                          // Build's zoneElements, which is the wrong state for a Deal Check card.
                                          // priceMode:"rental" — Deal Check rents, unlike CustomItemModal which asks the
                                          // same picker for production cost, but "rental" here means OUR flat rental
                                          // cost (imsField.rentalCost), not Build's client-facing RENTAL figure — the
                                          // default mode runs that through priceForInvItem's Rate-Card scaling factor,
                                          // which is a sale-price markup that has no place in Deal Check's own cost view.
                                          const availEl = { invId: card.imsId || null, imsId: card.imsId || null, name: item?.name || card.rcName || "" };
                                          // Icon only. The picker's own header names the sub-category and what it is for, so a
                                          // word here was labelling a control the user is about to see labelled again — and this
                                          // row sits under an item name and a price line that matter more. title + aria-label
                                          // carry the meaning for hover and for a screen reader, which a bare glyph otherwise loses.
                                          // "Browse all N in <sub>" sat beside it and opened a second, weaker list of the same
                                          // sub-category — no free counts, no holds. The picker answers that question properly,
                                          // so the button is gone rather than left as a worse route to the same place.
                                          return (
                                          <div style={{marginTop:7,display:"flex",gap:7,alignItems:"center",flexWrap:"wrap"}}>
                                            <button type="button" className="dci-btn"
                                              onClick={()=>openAvailModal?.(zk, 0, availEl, null, (pick)=>{
                                                if (!pick) return;
                                                setDcCards(prev => ({ ...prev, [fnIdx]: { ...(prev[fnIdx] || {}),
                                                  [card._cardKey]: { ...(prev[fnIdx]?.[card._cardKey] || {}), imsId: pick.id, imsName: pick.name || "", source: "manual-swap" } } }));
                                                // Flush the durable draft right away rather than trusting the 2.5s debounce —
                                                // a booked deal's swap lives ONLY in this draft (Build is deliberately never
                                                // touched), so a refresh landing inside that window reverted straight back to
                                                // whatever Build still shows, with no other copy anywhere to restore from.
                                                setTimeout(() => flushDcAutosaveRef?.current?.(), 0);
                                              }, {
                                                // Pratik's Split, now offered here too. The picker cannot read this qty from
                                                // zoneElements — a Deal Check card keeps its own — so it is declared, and the
                                                // allocation is committed to card.split, the same field the card's own
                                                // "✂️ Split ×N across items" editor writes and prices from.
                                                pickHint: (Number(card.qty) || 0) >= 2
                                                  ? "Pick one item to swap this card to — or Split to divide its qty across 2 or more."
                                                  : "Pick an item to swap this card to.",
                                                splitQty: Number(card.qty) || 0,
                                                onSplit: (alloc) => { setDcCards(prev => { const prevCard = prev[fnIdx]?.[card._cardKey] || {}; return { ...prev, [fnIdx]: { ...(prev[fnIdx] || {}),
                                                  [card._cardKey]: { ...prevCard,
                                                    split: alloc.map(a => ({ imsId: a.imsId, qty: a.qty })),
                                                    // Persists once created (see dealCheckSync.js's newSplitGroupId) so the
                                                    // ongoing-deal Build sync can find every entry a given split produced
                                                    // even after array indices shift.
                                                    splitGroupId: prevCard.splitGroupId || newSplitGroupId(),
                                                    source: "manual-swap" } } }; }); setTimeout(() => flushDcAutosaveRef?.current?.(), 0); },
                                                // This card's own function's real date/venue (not whatever Build's active
                                                // function happens to be) and its own correctly-excluded free count — see
                                                // dcAvailFnFor's own note (regression review, 2026-11-15).
                                                date: _fnDateForRepeat || clientDate, venue: _venue, strictAvail: true,
                                                availFn: dcAvailFnFor(fnIdx, { cardKey: card._cardKey }),
                                                priceMode: "rental",
                                                // Same discount this card itself already shows (_effRate above) — Fixed-
                                                // Venue/Repeat/date-category, always on regardless of Build's guest-discount
                                                // checkbox, since this is Deal Check's own cost basis. Without it a
                                                // candidate's price here could differ from what the card shows the instant
                                                // it's actually picked.
                                                rateFn: (it) => repeatAdjustedRental(_rep, _venue, it, 1, effKitRental(it, fnIdx, null), _fnDateForRepeat, _crossFnTakeCards(it.id, 1)),
                                              })}
                                              title={`Check stock availability & pick an item${subToUse ? ` — ${subTotal} in ${subToUse}` : ""}`}
                                              aria-label="Check stock availability and pick an item"
                                              style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:28,height:28,borderRadius:7,
                                                border:`1px solid ${IV.border}`,background:IV.tile,color:IV.ink2,cursor:"pointer",padding:0}}>
                                              <IconBox size={13}/>
                                            </button>
                                          </div>
                                          );
                                        })()}
                                        {/* ═══ Paint Allocation Ops handoff — show salesperson's colour request ═══ */}
                                        {(()=>{
                                          const cardSpec = parseCardKey(card._cardKey);
                                          if (!cardSpec || cardSpec.kind !== "el") return null;
                                          const fnEls = fns[fnIdx]?.zoneElements?.[cardSpec.zoneKey];
                                          const origEl = fnEls ? fnEls.find(e => (e?.name||"").toLowerCase().trim() === (cardSpec.rcName||"").toLowerCase().trim()) || fnEls[cardSpec.idx] : null;
                                          if (!origEl) return null;
                                          const baseCol = item?.baseColour || "Ivory";
                                          const allocs = normalizePaintAllocation(origEl, baseCol);
                                          if (allocs.length === 0) return null;
                                          const allocLabel = allocs.map(a => `${a.colour} ×${a.qty}`).join(", ");
                                          const itemPaintCost = Number(item?.paintCost || 0);
                                          // what the repaint adds to the bill - the same rule as Build's zone total and Summary
                                          const paintCharge = paintFor ? Math.round(paintFor(origEl, null)) : 0;
                                          const isNonPaintable = item && itemPaintCost <= 0;
                                          return (
                                            <div style={{marginBottom:5}}>
                                              <div style={{display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
                                                <span style={{fontSize:12,padding:"2px 7px",borderRadius:5,background:"rgba(236,72,153,0.15)",color:"#EC4899",fontWeight:700}}>🖌 {allocLabel}{paintCharge > 0 ? ` · ₹${paintCharge.toLocaleString("en-IN")}` : ""}</span>
                                                <span style={{fontSize:11,color:"#BE1D62",fontWeight:600}}>salesperson requested</span>
                                              </div>
                                              {isNonPaintable && (
                                                <div style={{marginTop:4,padding:"5px 8px",borderRadius:6,background:"rgba(239,68,68,0.12)",border:"1px solid rgba(239,68,68,0.25)"}}>
                                                  <div style={{fontSize:12,color:"#EF4444",fontWeight:700}}>⚠ This item cannot be repainted</div>
                                                  <div style={{fontSize:11,color:IV.red,lineHeight:1.5,marginTop:2}}>
                                                    {(()=>{
                                                      const sub = item ? (imsField.subcategory(item)||"") : "";
                                                      if (!sub) return "No paintable alternatives found in this subcategory.";
                                                      const paintableAlts = (dcInventoryCache||[]).filter(x =>
                                                        String(imsField.subcategory(x)||"").toLowerCase().trim() === sub.toLowerCase().trim()
                                                        && Number(x.paintCost||0) > 0
                                                        && x.id !== item.id
                                                      );
                                                      if (paintableAlts.length === 0) return "No paintable alternatives found in " + sub + ".";
                                                      return "Try: " + paintableAlts.slice(0,3).map(a => a.name).join(", ") + (paintableAlts.length > 3 ? ` (+${paintableAlts.length-3} more)` : "");
                                                    })()}
                                                  </div>
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })()}
                                        {/* ═══ SPLIT across multiple items (8 = 6+2) ═══ */}
                                        {card.imsId && (()=>{
                                          const cQty = Number(card.qty)||1;
                                          const split = Array.isArray(card.split) ? card.split.filter(s=>s&&s.imsId) : [];
                                          const setSplit = (next)=> { setDcCards(prev=>{ const prevCard = prev[fnIdx]?.[card._cardKey] || {}; const hasNext = Array.isArray(next) && next.length; return {...prev,[fnIdx]:{...(prev[fnIdx]||{}),[card._cardKey]:{...prevCard, split: hasNext ? next : undefined, ...(hasNext ? { splitGroupId: prevCard.splitGroupId || newSplitGroupId() } : {}) }}}; }); setTimeout(() => flushDcAutosaveRef?.current?.(), 0); };
                                          // Live IMS sub-category only — never Rate Card (see the sub-category note above).
                                          const subS = item ? imsField.subcategory(item) : "";
                                          const subItems = subS ? dcInventoryCache.filter(x=>String(imsField.subcategory(x)||"").toLowerCase().trim()===String(subS).toLowerCase().trim()) : [];
                                          // ── NO SPLIT YET: NOTHING TO SHOW ──
                                          // This used to be the "✂️ Split ×N across items" link that STARTED a split.
                                          // The availability picker now does that (Pratik's Split, wired through
                                          // opts.splitQty/onSplit), and it does it better: it divides across items you
                                          // pick with their free counts and holds in front of you, rather than seeding a
                                          // one-line editor you then fill in blind. Two entry points to one field would
                                          // also be two places to keep in step.
                                          // The editor BELOW stays: once a split exists it is the only thing that shows
                                          // what the qty was divided into, and the only way to adjust or undo it.
                                          if (!split.length) return null;
                                          const allocated = split.reduce((s,x)=>s+(Number(x.qty)||0),0);
                                          const rem = cQty - allocated;
                                          return (
                                            <div style={{marginTop:6,padding:"8px 10px",borderRadius:8,background:"rgba(16,185,129,0.05)",border:"1px solid rgba(16,185,129,0.25)"}}>
                                              <div style={{display:"flex",justifyContent:"space-between",marginBottom:5}}>
                                                <span style={{fontSize:12,fontWeight:700,color:"#34D399"}}>✂️ Split ×{cQty} across items</span>
                                                <span onClick={()=>setSplit(undefined)} style={{fontSize:11,color:IV.ink,cursor:"pointer",textDecoration:"underline"}}>use single item</span>
                                              </div>
                                              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                                                {split.map((s,si)=>{
                                                  const it2 = dcInventoryCache.find(x=>x.id===s.imsId);
                                                  // Real venue/date-aware ceiling, not raw owned qty — this used to show "owned"
                                                  // with no max/clamp at all, so a split line could be typed past what's
                                                  // actually free (Fixed-Venue lock + today's real blocks) with only a cosmetic
                                                  // red color, never a hard stop, unlike every other qty input in this overlay.
                                                  const _fvCfgPlain5 = it2 ? { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} } : null;
                                                  const avail2 = it2 ? combineAvailability(Number(it2?.qty ?? it2?.qtyOwned) || 0, dcAvailable(it2, fnBlocksForChip, fnIdx), availableAtVenue(_fvCfgPlain5, fns[fnIdx]?.fnVenue, it2), dcOverlap(it2, fnIdx, fns[fnIdx]?.fnVenue, _fvCfgPlain5)) : 0;
                                                  const q = Number(s.qty)||0; const over = q>avail2;
                                                  const upd=(patch)=>setSplit(split.map((x,i)=>i===si?{...x,...patch}:x));
                                                  return (
                                                    <div key={si} style={{display:"flex",alignItems:"center",gap:6,fontSize:13}}>
                                                      {(()=>{const p=it2?imsField.photos(it2)[0]:null; return p?<img loading="lazy" decoding="async" src={thumbUrl(p, 24)} alt="" style={{width:20,height:20,borderRadius:4,objectFit:"cover",flexShrink:0}}/>:<span style={{width:20,height:20,borderRadius:4,background:"rgba(26, 26, 46,0.06)",flexShrink:0,display:"inline-block"}}/>;})()}
                                                      <select value={s.imsId} onChange={e=>upd({imsId:e.target.value})} style={{flex:1,minWidth:0,fontSize:12,padding:"3px 6px",borderRadius:5,border:`1px solid ${border}`,background:"#FFFFFF",color:IV.ink}}>
                                                        {subItems.map(x=><option key={x.id} value={x.id}>{x.name} ({imsField.qtyOwned(x)})</option>)}
                                                        {!subItems.some(x=>x.id===s.imsId) && it2 && <option value={s.imsId}>{it2.name}</option>}
                                                      </select>
                                                      <NumField value={q} min={0} allowDecimal={false} onCommit={(n)=>{
                                                        const raw = Math.round(n);
                                                        upd({qty: avail2>0 ? Math.min(raw, avail2) : raw});
                                                      }} style={{width:46,fontSize:13,padding:"3px 4px",borderRadius:5,border:`1px solid ${over?"#EF4444":border}`,background:"transparent",color:over?"#EF4444":"#1A1A2E",textAlign:"center"}}/>
                                                      <span style={{color:over?"#EF4444":"#10B981",fontSize:11,whiteSpace:"nowrap"}}>{avail2} avail</span>
                                                      {split.length>1 && <button type="button" aria-label="Remove line" onClick={()=>setSplit(split.filter((_,i)=>i!==si))} style={{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(239,68,68,0.35)",borderRadius:7,background:"#fff",color:"#EF4444",fontSize:15,lineHeight:1,cursor:"pointer",padding:0,marginLeft:6,flexShrink:0,touchAction:"manipulation"}}>×</button>}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                              <div style={{marginTop:5,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                                                <span onClick={()=>setDcBrowseAllOpen({fnIdx, cardKey: card._cardKey, subcategory: subS, splitAdd: true, splitQty: Math.max(0, rem)})} style={{fontSize:11,color:accent,fontWeight:600,cursor:"pointer",textDecoration:"underline"}}>+ add item</span>
                                                <span style={{fontSize:11,fontWeight:600,color:rem===0?"#10B981":(rem>0?"#F59E0B":"#EF4444")}}>{rem===0?`✓ allocated ${cQty}`:rem>0?`${rem} unallocated`:`over by ${-rem}`}</span>
                                              </div>
                                            </div>
                                          );
                                        })()}
                                      </div>
                                      {/* Right-aligned line total (split-aware: sum of split lines, else single item × qty).
                                          Repeat/standing-adjusted (repeatAdjustedRental) — this used to be a flat
                                          rate × qty, so a Repeat zone's own card showed full price while the zone
                                          header/rollup right above it had already applied the discount to the same
                                          line, disagreeing with its own total. */}
                                      {card.imsId && (()=>{
                                        const splitArr = Array.isArray(card.split) ? card.split.filter(s=>s&&s.imsId&&(Number(s.qty)||0)>0) : [];
                                        // Non-split reuses _lineTotal (computed once above, alongside the
                                        // "rate × qty" caption) rather than re-deriving it here.
                                        const tot = splitArr.length
                                          ? splitArr.reduce((s,x)=>{ const it3=dcInventoryCache.find(y=>y.id===x.imsId); const q=Number(x.qty)||0; return s+(it3?repeatAdjustedRental(_rep,_venue,it3,q,imsField.rentalCost(it3),_fnDateForRepeat,_crossFnTakeCards(it3.id,q)):0); },0)
                                          : _lineTotal;
                                        if (tot <= 0) return null;
                                        // alignSelf flex-start, not center: at half width the card grows tall
                                        // when the alternatives strip or the split editor opens, and a centred
                                        // figure drifted into the middle of all that while the item name it
                                        // belongs to stayed at the top.
                                        return (
                                          <div style={{flexShrink:0,alignSelf:"flex-start",textAlign:"right",minWidth:74}}>
                                            <div style={{...NUM,fontSize:15.5,fontWeight:700,color:IV.ink}}>₹{tot.toLocaleString("en-IN")}</div>
                                            <div style={{fontSize:11,color:IV.ink3,marginTop:1,letterSpacing:0.4,textTransform:"uppercase",fontWeight:600}}>rental{splitArr.length?" · split":""}</div>
                                          </div>
                                        );
                                      })()}
                                       {/* ── THE KIT IS A CARD-WIDTH ROW, NOT A TEXT-COLUMN ONE ──
                                           It used to live inside the middle column, which is one of THREE
                                           flex children (thumbnail · text · price). So it began past the
                                           54px thumb and stopped short of the price column — the densest
                                           thing on the card, squeezed into the narrowest part of it, and no
                                           negative margin could fix the right-hand side because the price
                                           column is content-sized and its width is not knowable here.
                                           Moved out to be the card's own last child with flexWrap on the
                                           card and width:100% here, it spans the full card, edge to edge,
                                           with no magic numbers to drift. */}
                                        {/* §7.9.5 — Kit composite: expand to components, per-deal editable */}
                                        {item && Array.isArray(item.subItems) && item.subItems.length > 0 && (()=>{
                                          const editKey = card._cardKey;
                                          const editedSub = dcKitEdits[fnIdx]?.[editKey];
                                          const comps = Array.isArray(editedSub) ? editedSub : item.subItems.map(s=>({itemId:s.itemId, qty:Number(s.qty)||1}));
                                          const isEdited = Array.isArray(editedSub);
                                          const cardQty = Number(card.qty)||1;
                                          // a hand edit: this card's kit becomes the deal's own, kept when the kit is edited in IMS (kitHandEditsRef)
                                          const setComps = (next)=> { kitHandEditsRef.current.add(`${fnIdx}::${editKey}`); setDcKitEdits(prev=>({...prev,[fnIdx]:{...(prev[fnIdx]||{}),[editKey]: next}})); };
                                          // Explicit `null`, not delete — reconcileDealCheckIntoBuild (dealCheckSync.js) needs a
                                          // real, stored "this card was deliberately reset" marker to sync the reset into Build,
                                          // distinct from a key that was simply never touched (undefined) — see its own comment
                                          // for the live bug this ambiguity caused (a Build-set kitOverrides silently wiped the
                                          // instant Deal Check first opened, before anyone touched this card's kit editor at all).
                                          // Every other reader here still checks Array.isArray(edited), so null reads exactly
                                          // like undefined everywhere except that one reconcile call.
                                          const resetKit = ()=> setDcKitEdits(prev=>({...prev,[fnIdx]:{...(prev[fnIdx]||{}),[editKey]: null}}));
                                          const kitBase = Number(item.kitBase) || 0;  // kit's own charge, added on top of parts
                                          const partsTotal = comps.reduce((s,c)=>{ const ci=dcInventoryCache.find(x=>x.id===c.itemId); return s + (ci?imsField.rentalCost(ci):0)*(Number(c.qty)||0); },0);
                                          const kitTotal = kitBase + partsTotal;
                                          // A part is short against what is FREE on this function's date (other events' holds, fixed-venue stock taken
                                          // off), not its total stock - 40 cushion covers needed with 30 free is short even if 100 are owned and 70 are out.
                                          const _fvPartCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                          const _partVenue = fns[fnIdx]?.fnVenue;
                                          const freeFor = (it) => Math.max(0, combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, dcAvailable(it, fnBlocksForChip, fnIdx), availableAtVenue(_fvPartCfg, _partVenue, it), dcOverlap(it, fnIdx, _partVenue, _fvPartCfg)));
                                          const shortPartCount = comps.filter((c) => { const ci = dcInventoryCache.find((x) => x.id === c.itemId); return ci && (Number(c.qty) || 0) * cardQty > freeFor(ci); }).length;
                                          return (
                                            /* ── FULL CARD WIDTH, NOT TEXT-COLUMN WIDTH ──
                                                The kit lives inside the card's text column, which starts
                                                past the 54px thumbnail and the card's 11px gap — so it was
                                                inset 65px from the left while being the widest, densest
                                                thing on the card. Six component rows each carrying a name,
                                                a stepper and three figures need every pixel. marginLeft:-65
                                                pulls it back to the card's own content edge (thumb 54 + gap
                                                11); if either of those changes, this number changes with
                                                them. */
                                            <div style={{width:"100%",marginTop:2,padding:"9px 11px",borderRadius:9,background:"rgba(99,102,241,0.05)",border:"1px solid rgba(99,102,241,0.25)"}}>
                                              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:5}}>
                                                <span style={{fontSize:12,fontWeight:700,color:"#4338CA",letterSpacing:0.3}}>📦 Kit — blocks these together:{isEdited && (()=>{ const pk = matchKit(comps, item, dcInventoryCache); return pk ? <span style={{marginLeft:5}}>· {pk.label}</span> : <span style={{color:"#F59E0B",marginLeft:5}}>· edited</span>; })()}</span>
                                                {shortPartCount > 0 && <span style={{fontSize:11,fontWeight:700,color:"#EF4444",whiteSpace:"nowrap"}}>⚠ {shortPartCount} part{shortPartCount === 1 ? "" : "s"} short on this date</span>}
                                                {/* Asks first (review 2026-12-15): one stray tap used to wipe every kit edit with no undo. */}
                                                {isEdited && <button type="button" onClick={()=>askConfirm("Undo all edits to this kit and go back to its default parts?", resetKit, { yesLabel: "Reset kit" })} style={{fontSize:11,color:IV.ink,cursor:"pointer",textDecoration:"underline",background:"none",border:"none",padding:"6px 4px"}}>reset to default</button>}
                                              </div>
                                              <div style={{display:"flex",flexDirection:"column",gap:4}}>
                                                {/* ── RESOLVED COMPONENTS FIRST, BROKEN ONES LAST ──
                                                    A component whose itemId is no longer in IMS renders as
                                                    "⚠ <id> not in IMS" with no photo, no price and no stock —
                                                    a dead row in the middle of a costed list. Sorted to the
                                                    bottom, the kit reads as its real contents first and its
                                                    problems after.
                                                    Note the pairing with the ORIGINAL index: every control in
                                                    this row (the − / + steppers, the swap, the remove) mutates
                                                    comps BY INDEX via `i===ci`. Sorting the array itself would
                                                    leave those indices pointing at whatever now sits in that
                                                    slot, so a stepper would silently edit a different
                                                    component. Only the display order changes; ci is always the
                                                    position in the real array. */}
                                                {comps.map((c,ci)=>({c,ci}))
                                                  .sort((a,b)=>{
                                                    const live = (x)=> dcInventoryCache.find(y=>y.id===x.c.itemId) ? 0 : 1;
                                                    return live(a) - live(b);
                                                  })
                                                  .map(({c,ci})=>{
                                                  const cItem = dcInventoryCache.find(x=>x.id===c.itemId);
                                                  const qtyEach = Number(c.qty)||0;
                                                  const needed = qtyEach * cardQty;
                                                  const owned = cItem ? freeFor(cItem) : 0; // free on this date (named "owned" for the lines below)
                                                  const short = cItem && needed > owned;
                                                  const unavailable = !cItem || short;
                                                  const swapComp = (id)=> setComps(comps.map((x,i)=>i===ci?{...x,itemId:id}:x));
                                                  return (
                                                    <div key={ci} style={unavailable?{padding:"3px 5px",borderRadius:6,background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.3)"}:null}>
                                                    <div style={{display:"flex",alignItems:"center",gap:6,fontSize:13}}>
                                                      {(() => { const cp = cItem ? imsField.photos(cItem)[0] : null; return cp ? <HoverZoom src={thumbUrl(cp, 320)}><img loading="lazy" decoding="async" src={thumbUrl(cp, 48)} alt="" style={{width:22,height:22,borderRadius:4,objectFit:"cover",flexShrink:0}} /></HoverZoom> : <span style={{width:22,height:22,borderRadius:4,background:"rgba(26, 26, 46,0.06)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,flexShrink:0}}>🌸</span>; })()}
                                                      <span style={{color:cItem?(short?"#EF4444":"#1A1A2E"):"#EF4444",fontWeight:600,flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{cItem?cItem.name:`⚠ ${c.itemId} not in IMS`}</span>
                                                      <div style={{display:"flex",alignItems:"center",gap:2}} title="per kit">
                                                        <button type="button" aria-label="One less per kit" onClick={()=>setComps(comps.map((x,i)=>i===ci?{...x,qty:Math.max(1,qtyEach-1)}:x))} style={{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(0,0,0,0.14)",borderRadius:7,background:"#fff",color:IV.ink,fontSize:15.5,lineHeight:1,cursor:"pointer",padding:0,userSelect:"none",touchAction:"manipulation"}}>−</button>
                                                        <span style={{color:IV.ink,minWidth:20,textAlign:"center"}}>×{qtyEach}</span>
                                                        <button type="button" aria-label="One more per kit" onClick={()=>setComps(comps.map((x,i)=>i===ci?{...x,qty:qtyEach+1}:x))} style={{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(0,0,0,0.14)",borderRadius:7,background:"#fff",color:IV.ink,fontSize:15.5,lineHeight:1,cursor:"pointer",padding:0,userSelect:"none",touchAction:"manipulation"}}>+</button>
                                                      </div>
                                                      <button type="button" aria-label="Remove component" onClick={()=>setComps(comps.filter((_,i)=>i!==ci))} style={{width:30,height:30,display:"inline-flex",alignItems:"center",justifyContent:"center",border:"1px solid rgba(239,68,68,0.35)",borderRadius:7,background:"#fff",color:"#EF4444",fontSize:15,lineHeight:1,cursor:"pointer",padding:0,marginLeft:6,flexShrink:0,touchAction:"manipulation"}} title="Remove component">×</button>
                                                    </div>
                                                    {/* ── THE ARITHMETIC GOES ON ITS OWN LINE ──
                                                        Thumb, name, stepper, "× 8 kits = 8", "₹200 × 8 = ₹1,600" and
                                                        "✓ 23 avail" were six things on ONE nowrap row. That fitted while
                                                        item cards were full width; at three-up the row is ~500px and the
                                                        run overflowed the card. Identity and the control people actually
                                                        press stay on line one; the sums — which are read, not clicked —
                                                        wrap underneath, indented to the name so they read as its detail. */}
                                                    {/* ── FIXED COLUMNS, NOT A FLOWING RUN ──
                                                        These three figures were laid out with a plain gap, so each one
                                                        started wherever the previous ended — and since component names
                                                        and prices differ in width, no two rows in the kit lined up.
                                                        Fixed minWidths make them read as columns down the block: how
                                                        many, what they cost, whether there is stock. Right-aligning the
                                                        availability pins it to the same edge as the ✕ above it. */}
                                                    <div style={{display:"flex",alignItems:"center",gap:8,paddingLeft:28,paddingRight:2,fontSize:11.5,marginTop:2,flexWrap:"wrap"}}>
                                                      <span style={{minWidth:74,color:IV.ink3,whiteSpace:"nowrap",...NUM}}>
                                                        {cardQty>1 ? <>× {cardQty} kits = <b style={{color:IV.ink}}>{needed}</b></> : <>× {needed}</>}
                                                      </span>
                                                      {cItem && (()=>{ const cr=imsField.rentalCost(cItem); return <span style={{...NUM,flex:"1 1 auto",minWidth:108,color:IV.ink3,whiteSpace:"nowrap"}}>₹{cr.toLocaleString("en-IN")} × {needed} = <b style={{color:"#4338CA"}}>₹{(cr*needed).toLocaleString("en-IN")}</b></span>; })()}
                                                      {cItem && (short
                                                        ? <span style={{color:"#EF4444",fontWeight:700,whiteSpace:"nowrap",textAlign:"right",...NUM}}>{canFulfillShortfall(cItem,_fnDateForRepeat) ? `⚠ need ${needed}, only ${owned} free` : `⚠ out of stock (need ${needed}, only ${owned} free)`}</span>
                                                        : <span style={{color:"#10B981",whiteSpace:"nowrap",textAlign:"right",...NUM}}>✓ {owned} free</span>)}
                                                    </div>
                                                    {unavailable && (
                                                      <div style={{marginTop:4,paddingLeft:28}}>
                                                        {/* Same availability picker Build's IconBox control opens (and the
                                                            main card's own swap button above uses) — photo, dims, real free
                                                            counts, search — instead of this row's own bespoke "N alternatives"
                                                            pill list, which only ever showed a bare name and raw stock qty
                                                            (not netted against what else this deal is already using). */}
                                                        <button type="button" className="dci-btn"
                                                          onClick={()=>openAvailModal?.(card.zoneKey || editKey, ci, { invId: c.itemId, imsId: c.itemId, name: cItem?.name || c.itemId }, null, (pick)=>{
                                                            if (!pick) return;
                                                            swapComp(pick.id);
                                                          }, {
                                                            pickHint: `Pick a replacement for this kit component — need ${needed}.`,
                                                            priceMode: "rental",
                                                            // Same Fixed-Venue/Repeat/date discount as the main card's own swap
                                                            // button — this used to have no priceMode at all, silently falling
                                                            // through to Build's guest-facing formula (wrong venue/date context
                                                            // entirely for a Deal Check picker).
                                                            rateFn: (it) => repeatAdjustedRental(_rep, _venue, it, 1, effKitRental(it, fnIdx, null), _fnDateForRepeat, _crossFnTakeCards(it.id, 1)),
                                                            // The real total need (per-kit × kit count, already shown above as
                                                            // "need ${needed}") plus this card's own real date/venue and a
                                                            // correctly-excluded free count — see dcAvailFnFor's own note
                                                            // (regression review, 2026-11-15). No cardKey exclusion here — a
                                                            // sibling component of THIS SAME kit can need the very candidate
                                                            // being considered, and that demand is real; only this ONE
                                                            // component's own qty (c.itemId, needed) is added back for its own
                                                            // current item's candidate card (round 3 regression review,
                                                            // 2026-11-15, finding F1 — excluding the whole kit card showed a
                                                            // candidate free that a sibling component's own demand would
                                                            // immediately re-flag as short the instant it was picked).
                                                            need: needed, date: _fnDateForRepeat || clientDate, venue: _venue, strictAvail: true,
                                                            availFn: dcAvailFnFor(fnIdx, {}, { itemId: c.itemId, qty: needed, cardKey: editKey }),
                                                          })}
                                                          style={{display:"inline-flex",alignItems:"center",gap:5,padding:"3px 9px",borderRadius:6,border:"1px solid rgba(239,68,68,0.35)",background:"rgba(239,68,68,0.08)",color:"#EF4444",fontSize:11,fontWeight:600,cursor:"pointer"}}>
                                                          <IconBox size={12}/> {cItem ? `⚠ need ${needed}, only ${owned} — swap` : "⚠ not in IMS — pick one"}
                                                        </button>
                                                      </div>
                                                    )}
                                                    </div>
                                                  );
                                                })}
                                              </div>
                                              <div style={{marginTop:5,position:"relative"}}>
                                                <input value={dcKitAddSearch[editKey]||""} onChange={e=>setDcKitAddSearch(prev=>({...prev,[editKey]:e.target.value}))} placeholder="🔍 Search by name or sub-category to add…" style={{width:"100%",fontSize:12,padding:"4px 8px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:IV.ink}} />
                                                {(dcKitAddSearch[editKey]||"").trim() && (()=>{
                                                  const tokens = dcKitAddSearch[editKey].trim().toLowerCase().split(/\s+/).filter(Boolean);
                                                  const matches = dcInventoryCache.filter(x=>x.id!==item.id && !comps.some(c=>c.itemId===x.id) && !isHiddenSubcat(x,rcSubcatFactors) && tokens.every(t=>(x.name+" "+(imsField.subcategory(x)||"")+" "+(x.cat||x.category||"")).toLowerCase().includes(t))).slice(0,40);
                                                  return (
                                                    <div style={{position:"absolute",zIndex:50,top:"100%",left:0,right:0,marginTop:2,background:"#F4F2EC",border:`1px solid ${border}`,borderRadius:8,maxHeight:220,overflowY:"auto",boxShadow:"0 8px 24px rgba(0,0,0,0.4)"}}>
                                                      {matches.length===0 && <div style={{padding:"6px 8px",fontSize:12,color:IV.ink}}>No matches</div>}
                                                      {matches.map(x=>{
                                                        const src = imsField.photos(x)[0];
                                                        const remaining = dcRemainingForItem(x.id, fnIdx, { cardKey: editKey });
                                                        const isBlocked = remaining != null && remaining <= 0;
                                                        return (
                                                          <div key={x.id} onClick={()=>{ if(isBlocked) return; setComps(comps.some(c=>c.itemId===x.id)?comps:[...comps,{itemId:x.id,qty:1}]); setDcKitAddSearch(prev=>({...prev,[editKey]:""})); }}
                                                            style={{display:"flex",alignItems:"center",gap:6,padding:"5px 8px",cursor:isBlocked?"not-allowed":"pointer",borderBottom:`1px solid ${border}`,opacity:isBlocked?0.45:1}}>
                                                            <ItemHoverThumb src={src} size={22} rounded={4} name={x.name} sub={imsField.subcategory(x) ? imsField.subcategory(x)+" › "+(x.cat||x.category||"") : (x.cat||x.category||"")} dims={itemDimsText(x)} border={border} cardBg="#FFFFFF" textP="#1A1A2E" textS={textS} emptyBg="rgba(26, 26, 46,0.06)" />
                                                            <div style={{flex:1,minWidth:0}}>
                                                              <div style={{fontSize:13,color:IV.ink,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                                                                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{x.name}</span>
                                                                {isBlocked && <span style={{fontSize:10,padding:"1px 4px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700,flexShrink:0}}>🚫 fully used in this event</span>}
                                                                {!isBlocked && remaining!=null && <span style={{fontSize:10,padding:"1px 4px",borderRadius:3,background:"rgba(245,158,11,0.15)",color:"#F59E0B",fontWeight:700,flexShrink:0}}>{remaining} left for this event</span>}
                                                              </div>
                                                              <div style={{fontSize:11,color:IV.ink}}>{imsField.subcategory(x) ? imsField.subcategory(x)+" › " : ""}{x.cat||x.category||""}{itemDimsText(x) ? ` · 📐 ${itemDimsText(x)}` : ""}</div>
                                                            </div>
                                                          </div>
                                                        );
                                                      })}
                                                    </div>
                                                  );
                                                })()}
                                              </div>
                                              {/* The working was one long sentence sharing a line with the
                                                  total, so in a three-up card it wrapped and stranded "× 8"
                                                  on a line of its own under the money. Total on its own line,
                                                  working underneath it as a caption — same figures, but the
                                                  number the card is about no longer competes with its recipe. */}
                                              <div style={{marginTop:6,paddingTop:6,borderTop:"1px solid rgba(99,102,241,0.2)"}}>
                                                <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8}}>
                                                  <span style={{fontSize:10,fontWeight:700,color:IV.ink2,letterSpacing:0.7,textTransform:"uppercase",whiteSpace:"nowrap"}}>Kit rental</span>
                                                  <span style={{fontSize:13.5,color:"#4338CA",fontWeight:750,letterSpacing:-0.3,whiteSpace:"nowrap",...NUM}}>₹{(kitTotal*cardQty).toLocaleString("en-IN")}</span>
                                                </div>
                                                <div style={{fontSize:10.5,color:IV.ink3,marginTop:2,...NUM}}>
                                                  {kitBase>0?`console ₹${kitBase.toLocaleString("en-IN")} + `:""}add-ons ₹{partsTotal.toLocaleString("en-IN")} = ₹{kitTotal.toLocaleString("en-IN")}{cardQty>1?` × ${cardQty}`:""}
                                                </div>
                                              </div>
                                            </div>
                                          );
                                        })()}
                                    </div>
                                  );
                                })}
                                {/* ═══ MANUAL BLOCKS — zone-scoped manual inventory adds ═══ */}
                                {manualItemsInZone.map(mi => {
                                  const item = dealCheckInventory.find(i => i.id === mi.imsId);
                                  const photo = item ? imsField.photos(item)[0] : null;
                                  // Same figure the rollup charges, so the row cannot show one price
                                  // while the total is built from another — rental is the base rate
                                  // (shown as the "× rate" reference below); lineTotal below is what
                                  // actually gets billed, Repeat/standing-adjusted like the rollup.
                                  const rental = item ? effKitRental(item, fnIdx, null) : 0;
                                  const dims = item ? imsField.sizeText(item) : "";
                                  const sub = item ? imsField.subcategory(item) : "";
                                  // Hard cap: you can't block more than is available at this venue.
                                  const _vName = (fns[fnIdx] || {}).fnVenue || "";
                                  const _rep = typeof mi.repeatOverride === "boolean" ? mi.repeatOverride : (mi.zoneKey ? repeatCatFor(fns[fnIdx]?.zoneConfig?.[mi.zoneKey], "elements") : false);
                                  const lineTotal = item ? repeatAdjustedRental(_rep, _vName, item, mi.qty, rental, _fnDateForRepeat, _crossFnTakeManual(item.id, mi.qty)) : 0;
                                  // Discounted equivalent of "rental" for the "× qty" caption below — so
                                  // that line's own arithmetic reproduces lineTotal instead of looking
                                  // like it doesn't add up (list rate × qty ≠ the discounted lineTotal).
                                  const _effRate = mi.qty > 0 ? Math.round(lineTotal / mi.qty) : rental;
                                  const _mFvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                  // Genuine same-date cross-venue slack (owner ask) — a Fixed Venue's
                                  // unused standing allocation is real, bookable stock, not permanently
                                  // locked, so this feeds availableAtVenue's own qty cap AND is shown
                                  // broken out per venue below instead of vanishing into one opaque number.
                                  const _mReserved = item ? reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_fnDateForRepeat]?.[item.id], eventOrders) : {};
                                  const _mSlack = item ? venueSlackFor(_mFvCfg, _vName, item, _mReserved) : [];
                                  // Own-excluded map for the actual availability math (never the display-only _mSlack
                                  // above) — this deal's own same-venue reservation must never read as "someone else's
                                  // genuine same-date usage" when computing combineAvailability's overlap correction.
                                  const _mReservedNet = item ? reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_fnDateForRepeat]?.[item.id], eventOrders, { excludeEventIds: dcOwnIdsForAvail }) : {};
                                  const _avail = item ? combineAvailability(Number(item?.qty ?? item?.qtyOwned) || 0, dcAvailable(item, fnBlocksForChip, fnIdx), availableAtVenue(_mFvCfg, _vName, item, _mReservedNet), fixedVenueOverlap(_mFvCfg, _vName, item, _mReservedNet)) : 0;
                                  return (
                                    <div key={mi.manualId} className="dci-card" style={{padding:"12px 13px",borderRadius:10,boxShadow:IV.shadow,background:IV.card,border:`1px solid rgba(193,154,107,0.30)`,display:"flex",gap:11,alignItems:"flex-start"}}>
                                      {photo ? <HoverZoom src={thumbUrl(photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(photo, 56)} alt="" style={{width:54,height:54,borderRadius:7,objectFit:"cover",flexShrink:0,background:"#FFFFFF"}}/></HoverZoom> : <div style={{width:54,height:54,borderRadius:7,background:"#FFFFFF",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,color:IV.ink,flexShrink:0}}>?</div>}
                                      <div style={{flex:1,minWidth:0}}>
                                        <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap",marginBottom:3}}>
                                          <span style={{fontSize:14,fontWeight:700,letterSpacing:-0.1,color:IV.ink}}>{item?.name || mi.imsId}</span>
                                          <span style={{fontSize:11,padding:"2px 6px",borderRadius:4,background:"rgba(193,154,107,0.22)",color:"#C19A6B",fontWeight:700,letterSpacing:0.4}}>✋ MANUAL</span>
                                          {sub && <span style={{fontSize:11,color:IV.ink}}>· {sub}</span>}
                                        </div>
                                        <div style={{display:"flex",alignItems:"center",gap:6,fontSize:12,lineHeight:1.5,color:IV.ink2,flexWrap:"wrap"}}>
                                          <span>Qty:</span>
                                          <NumField value={mi.qty} min={1} allowDecimal={false} onCommit={(n)=>{
                                            const raw = Math.max(1, Math.round(n));
                                            const v = _avail > 0 ? Math.min(raw, _avail) : raw;
                                            if (raw > v) showMsg && showMsg(`Only ${_avail} available — capped at ${_avail}`, "orange");
                                            setDcManualItems(prev => prev.map(x => x.manualId === mi.manualId ? {...x, qty: v} : x));
                                          }} style={{width:60,padding:"3px 6px",borderRadius:4,border:`1px solid ${mi.qty>=_avail&&_avail>0?"#F59E0B":border}`,background:"rgba(26, 26, 46,0.04)",color:IV.ink,fontSize:13}}/>
                                          <span style={{...NUM,color:IV.ink2}}>of {_avail} avail · <span style={{color:_effRate<rental?"#10B981":IV.ink2,fontWeight:_effRate<rental?700:400}}>₹{_effRate.toLocaleString("en-IN")} × {mi.qty} = ₹{lineTotal.toLocaleString("en-IN")}</span></span>
                                          {dims && <span style={{color:IV.ink3}}>· {dims}</span>}
                                        </div>
                                        {/* Cross-venue slack (owner ask) — _avail above already folds this in, so it's not
                                            extra stock beyond what's pickable; this just shows WHERE it's coming from,
                                            since "100 avail" alone gives no reason to believe more than the outdoor pool
                                            is actually usable. */}
                                        {_mSlack.length > 0 && (
                                          <div style={{fontSize:11,color:IV.ink3,marginTop:2}}>
                                            + idle stock at other Fixed Venues: {_mSlack.map(s => `${s.slack} ${s.name}`).join(" · ")}
                                          </div>
                                        )}
                                        {/* Same-subcategory alternatives + Browse (with per-item availability) — swap a manual block to another item */}
                                        {sub && (()=>{
                                          const mAlts = dcInventoryCache.filter(x => x.id !== mi.imsId && String(imsField.subcategory(x)||"").toLowerCase().trim() === sub.toLowerCase().trim());
                                          if (!mAlts.length) return null;
                                          const _fvC = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                          const altAvail = (a) => {
                                            const r = reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_fnDateForRepeat]?.[a.id], eventOrders, { excludeEventIds: dcOwnIdsForAvail });
                                            return combineAvailability(Number(a?.qty ?? a?.qtyOwned) || 0, dcAvailable(a, fnBlocksForChip, fnIdx), availableAtVenue(_fvC, _vName, a, r), fixedVenueOverlap(_fvC, _vName, a, r));
                                          };
                                          return (
                                            <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center",marginTop:6}}>
                                              <span style={{fontSize:11,color:IV.ink,letterSpacing:0.6,textTransform:"uppercase",fontWeight:600}}>Alternatives:</span>
                                              {mAlts.slice(0,5).map(a=>{ const ao=altAvail(a); const ap=imsField.photos(a)[0]; return (
                                                <span key={a.id} onClick={()=>setDcManualItems(prev=>prev.map(x=>x.manualId===mi.manualId?{...x,imsId:a.id}:x))} title={`${a.name} · ${ao} free`} style={{display:"inline-flex",alignItems:"center",gap:4,cursor:"pointer",padding:"2px 7px 2px 3px",borderRadius:12,border:`1px solid ${border}`,background:"rgba(26, 26, 46,0.03)",fontSize:11}}>
                                                  {ap?<img loading="lazy" decoding="async" src={thumbUrl(ap, 20)} alt="" style={{width:16,height:16,borderRadius:4,objectFit:"cover"}}/>:<span style={{width:16,height:16,borderRadius:4,background:"rgba(26, 26, 46,0.06)",display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:11}}>?</span>}
                                                  <span style={{color:IV.ink,maxWidth:82,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{a.name}</span>
                                                  <span style={{color:ao>0?"#10B981":"#EF4444",fontWeight:800}}>{ao}</span>
                                                </span>
                                              );})}
                                              <button onClick={()=>setDcBrowseAllOpen({fnIdx, manualId: mi.manualId, subcategory: sub})} style={{padding:"3px 8px",borderRadius:6,border:`1px dashed ${border}`,background:"transparent",color:accent,fontSize:11,fontWeight:600,cursor:"pointer",letterSpacing:0.3,whiteSpace:"nowrap"}}>Browse all {mAlts.length+1} in {sub} ↗</button>
                                            </div>
                                          );
                                        })()}
                                      </div>
                                      <button onClick={()=>setDcManualItems(prev => prev.filter(x => x.manualId !== mi.manualId))} title="Remove manual block" style={{background:"transparent",border:"none",color:"#EF4444",cursor:"pointer",fontSize:18,padding:"0 4px",lineHeight:1}}>×</button>
                                    </div>
                                  );
                                })}
                                </div>
                                {/* ═══ MANUAL SEARCH INPUT — always visible at zone bottom ═══ */}
                                {(() => {
                                  const searchKey = `${fnIdx}|${zk}`;
                                  const searchText = dcManualSearch[searchKey] || "";
                                  const showResults = searchText.trim().length >= 2;
                                  const lcSearch = searchText.toLowerCase().trim();
                                  const matches = showResults
                                    ? dealCheckInventory.filter(i => {
                                        if (isHiddenSubcat(i, rcSubcatFactors)) return false;
                                        const n = String(i?.name || "").toLowerCase();
                                        const s = String(imsField.subcategory(i) || "").toLowerCase();
                                        return n.includes(lcSearch) || s.includes(lcSearch);
                                      }).slice(0, 10)
                                    : [];
                                  return (
                                    <div style={{marginTop:6,position:"relative"}}>
                                      <input
                                        type="text"
                                        placeholder="🔍 Search inventory to add manually (type 2+ letters)…"
                                        value={searchText}
                                        onChange={e=>setDcManualSearch(prev => ({...prev, [searchKey]: e.target.value}))}
                                        style={{width:"100%",padding:"9px 12px",borderRadius:8,border:`1px dashed ${border}`,background:"rgba(193,154,107,0.04)",color:"#1A1A2E",fontSize:13,outline:"none",boxSizing:"border-box"}}
                                      />
                                      {showResults && matches.length === 0 && (
                                        <div style={{marginTop:6,padding:"10px 12px",fontSize:13,color:"#1A1A2E",fontStyle:"italic",textAlign:"center",borderRadius:7,background:"rgba(26, 26, 46,0.02)"}}>No matches in IMS for "{searchText}"</div>
                                      )}
                                      {showResults && matches.length > 0 && (
                                        <div style={{marginTop:6,borderRadius:8,border:`1px solid ${border}`,background:"#F4F2EC",boxShadow:"0 8px 24px rgba(0,0,0,0.15)",maxHeight:280,overflowY:"auto"}}>
                                          {matches.map(item => {
                                            const itemPhoto = imsField.photos(item)[0];
                                            const itemSub = imsField.subcategory(item);
                                            const _venueName = (fns[fnIdx] || {}).fnVenue || "";
                                            const _fvCfg = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                                            const _searchDate = (fns[fnIdx]||{}).fnDate || clientDate;
                                            const _searchReserved = reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_searchDate]?.[item.id], eventOrders);
                                            const itemQty = availableAtVenue(_fvCfg, _venueName, item, _searchReserved); // venue-scoped total, PLUS genuine same-date slack idle at other Fixed Venues
                                            const _searchSlack = venueSlackFor(_fvCfg, _venueName, item, _searchReserved);
                                            const itemBlocked = Number(item?.blocked) || 0;
                                            const free = Math.max(0, itemQty - itemBlocked);
                                            const usedElsewhereInDeal = qtyUsedElsewhereInDealCheck(item.id, fns, dcCards, dcManualItems, dcKitEdits, dcInventoryCache, { fnIdx, zoneKey: zk }, (fns[fnIdx]||{}).fnDate || clientDate);
                                            const remaining = Math.max(0, free - usedElsewhereInDeal);
                                            const isBlocked = usedElsewhereInDeal > 0 && remaining <= 0;
                                            const _standing = isStandingAt(_fvCfg, _venueName, item.id);
                                            const _dims = item?.dims_LxWxH || item?.size || item?.dims?.lxwxh || item?.dims?.size || "";
                                            return (
                                              <div key={item.id} onClick={()=>{
                                                if (isBlocked) return;
                                                // repeatOverride:false when the zone is already Repeat — same fix as
                                                // Build's own add-search (StudioBuild.jsx): a manual block just added
                                                // here was never actually installed/reused, so it can't inherit the
                                                // zone's Repeat discount (review finding, 2026-11-13).
                                                const newItem = {
                                                  manualId: `m-${Date.now()}-${Math.random().toString(36).slice(2,7)}`,
                                                  imsId: item.id,
                                                  qty: 1,
                                                  note: "",
                                                  fnIdx,
                                                  zoneKey: zk,
                                                  ...(repeatCatFor(fns[fnIdx]?.zoneConfig?.[zk], "elements") ? { repeatOverride: false } : {}),
                                                };
                                                setDcManualItems(prev => [...prev, newItem]);
                                                setDcManualSearch(prev => ({...prev, [searchKey]: ""}));
                                              }} style={{display:"flex",gap:10,padding:"8px 10px",alignItems:"center",cursor:isBlocked?"not-allowed":"pointer",borderBottom:`1px solid rgba(26, 26, 46,0.04)`,opacity:isBlocked?0.45:1}}
                                              title={_searchSlack.length ? `+ idle stock at other Fixed Venues: ${_searchSlack.map(s=>`${s.slack} ${s.name}`).join(" · ")}` : undefined}
                                              onMouseEnter={e=>{ if(!isBlocked) e.currentTarget.style.background="rgba(193,154,107,0.10)"; }}
                                              onMouseLeave={e=>e.currentTarget.style.background="transparent"}>
                                                <ItemHoverThumb src={itemPhoto} size={36} rounded={5} name={item.name} sub={itemSub} dims={_dims} border="rgba(26, 26, 46,0.15)" cardBg="#FFFFFF" textP="#1a1a2e" textS={textS} emptyBg="#F4F2EC" placeholder="?" />
                                                <div style={{flex:1,minWidth:0}}>
                                                  <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{item.name}{_standing && <span style={{marginLeft:6,fontSize:10,padding:"1px 5px",borderRadius:3,background:"rgba(16,185,129,0.2)",color:"#10B981",fontWeight:700,letterSpacing:0.3}}>🏛️ INSTALLED HERE</span>}{isBlocked && <span style={{marginLeft:6,fontSize:10,padding:"1px 5px",borderRadius:3,background:"rgba(239,68,68,0.2)",color:"#EF4444",fontWeight:700,letterSpacing:0.3}}>🚫 fully used in this event</span>}</div>
                                                  <div style={{fontSize:11,color:"#1A1A2E",marginTop:1}}>{itemSub || "—"}{_dims ? ` · 📐 ${_dims}` : ""} · {free} free of {itemQty}{usedElsewhereInDeal>0 ? ` · ${remaining} left for this event` : ""}{_searchSlack.length>0 ? ` · +${_searchSlack.reduce((s,x)=>s+x.slack,0)} idle at other Fixed Venues` : ""}</div>
                                                </div>
                                                <span style={{fontSize:12,color:"#C19A6B",fontWeight:700,letterSpacing:0.3}}>+ ADD</span>
                                              </div>
                                            );
                                          })}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                                {/* §26.13 — Production/Buying custom items in this zone */}
                                {dcCustomItems.filter(ci => ci.fnIdx === fnIdx && ci.zoneKey === zk).map(ci => {
                                  const isP = ci.type === "production";
                                  const ciColor = isP ? "#A855F7" : "#F59E0B";
                                  const ciIcon = isP ? "🏭" : "🛒";
                                  const refItem = ci.refItemId ? (dcInventoryCache || []).find(x => x.id === ci.refItemId) : null;
                                  const refPhoto = refItem ? imsField.photos(refItem)[0] : null;
                                  const ciZonePhoto = elSelectedPhoto[ci.zoneKey]?.src || null;
                                  const photo = ci.photo || ciZonePhoto || refPhoto || null;
                                  const unitCost = ci.manualPrice || ci.refPrice || 0;
                                  return (
                                    <div key={ci.id} style={{padding:"10px 12px",borderRadius:8,border:`1px solid ${ciColor}40`,background:`${ciColor}08`,display:"flex",gap:10,alignItems:"center"}}>
                                      {photo ? <img loading="lazy" decoding="async" src={thumbUrl(photo, 56)} alt="" style={{width:44,height:44,borderRadius:6,objectFit:"cover"}} /> : <div style={{width:44,height:44,borderRadius:6,background:`${ciColor}15`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18}}>{ciIcon}</div>}
                                      <div style={{flex:1,minWidth:0}}>
                                        <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E"}}>{ciIcon} {ci.subCat || ci.name || "Custom"} <span style={{fontSize:11,padding:"1px 5px",borderRadius:4,background:`${ciColor}20`,color:ciColor,fontWeight:700,marginLeft:4}}>{isP?"PRODUCTION":"BUYING"}</span></div>
                                        <div style={{fontSize:11,color:"#1A1A2E",marginTop:2}}>× {ci.qty} · {ci.dims.w||"?"}W × {ci.dims.l||"?"}D × {ci.dims.h||"?"}H ft{ci.notes?` · ${ci.notes}`:""}</div>
                                      </div>
                                      <div style={{textAlign:"right"}}>
                                        <div style={{fontSize:13.5,fontWeight:700,color:ciColor}}>₹{Math.round(unitCost * ci.qty).toLocaleString("en-IN")}</div>
                                        <div style={{fontSize:11,color:"#1A1A2E"}}>₹{Math.round(unitCost).toLocaleString("en-IN")} × {ci.qty}</div>
                                      </div>
                                      <button onClick={()=>setDcCustomItems(prev=>prev.filter(x=>x.id!==ci.id))} style={{padding:"4px 6px",borderRadius:4,border:"none",background:"rgba(239,68,68,0.12)",color:"#EF4444",fontSize:12,cursor:"pointer",fontWeight:700}}>✕</button>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                  };
                  const invFns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (!dcShowAllFns || invFns.length < 2) return renderInvFn(activeFnIdx || 0, true);
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:26}}>
                      {invFns.map((f, fi) => (
                        <section key={fi} aria-label={`Function ${fi + 1} inventory`}>
                          {renderInvFn(fi, fi === 0, <FnSectionHead fn={f} fi={fi} first={fi === 0} amount={dcCostRollup.byFn?.[fi]?.rental || 0} />)}
                        </section>
                      ))}
                    </div>
                  );
                })() : dcActiveTab === "florals" ? (
                  <DCFloralsTab ctx={ctx} />
                ) : dcActiveTab === "manpower" ? (
                  <DCManpowerTab ctx={{ ...ctx, manpowerDetail: dcCostRollup.manpowerDetail, truckExtraEls: dcTruckExtraEls }} />
                ) : dcActiveTab === "truss" ? (
                  <DCTrussTab ctx={ctx} />
                ) : dcActiveTab === "transport" ? (() => {
                  // ═══ TRANSPORT TAB BODY ═══
                  // Four levels deep: function → department → sub-category → the actual items
                  // that filled the truck. The old layout expressed all four with indentation and
                  // right-aligned text alone, so three different magnitudes ("0.03 trucks",
                  // "6 pc · 0.03 trucks", "6 pc") stacked into one ragged column jammed against
                  // the page edge. Same data, same maths — the hierarchy is now carried by
                  // surface (card → tile → row) and the figures sit in fixed columns.
                  const allFns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (allFns.length === 0) return <div style={{padding:"50px 30px",textAlign:"center",color:INK_3,fontSize:13}}>No functions configured yet.</div>;
                  // Scoped to the selected function unless "All functions" is on — this used to
                  // always dump every function's trucks on screen no matter which one was selected.
                  const fns = dcShowAllFns ? allFns.map((fn,fi)=>({fn,fi})) : allFns.map((fn,fi)=>({fn,fi})).filter(x=>x.fi===(activeFnIdx||0));
                  const DEPT_TRANSPORT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };
                  // IMS Settings → Sub-Categories' own top-level grouping (rate_card_categories.
                  // category_label, admin-set — e.g. "Console Table"/"Coffee Table"/"Pedestals" are
                  // filed under Florals there) is the source of truth for which department a
                  // sub-category belongs to. Classifying by the sub-category's OWN name instead (e.g.
                  // running the Furniture/Floral/Structure keyword matcher on "Console Table" itself)
                  // matches no keyword and silently falls through to Structure's catch-all — which is
                  // how a florals-owned prop like Console Table ended up filed under 🏛️ Structure here.
                  const subcatCatLabelById = {};
                  (rcSubcatFactors || []).forEach(r => { if (r?.id && r.category_label) subcatCatLabelById[r.id] = r.category_label; });
                  // Booking-level figures for the summary bar. Computed from the same
                  // calcFunctionBreakdown the cards above are drawn from, so the bar cannot
                  // disagree with the sum of what is on screen.
                  let sumCost = 0, sumTrucks = 0, fnsWithTrucks = 0, sumShare = 0, sumRoundUp = 0, sumBuf = 0;
                  const tierSeen = new Set();
                  fns.forEach(({fn}) => {
                    let b = null; try { b = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ }
                    const t = b?.transport || null;
                    sumCost += Number(t?.truckTotal) || 0;
                    sumTrucks += Number(t?.trucks) || 0;
                    // Booking-wide reconciliation for the "Trucks" figure (RC-298): the tiles'
                    // truck shares, each function's round-up to whole trucks, and its buffer.
                    const share = (t?.breakdown || []).reduce((s, r) => s + (r.isBuffer ? 0 : (Number(r.trucks) || 0)), 0);
                    sumShare += share;
                    sumRoundUp += Math.max(0, (Number(t?.itemTrucks) || 0) - share);
                    sumBuf += Number(t?.bufferTrucks) || 0;
                    if ((Number(t?.trucks) || 0) > 0) fnsWithTrucks += 1;
                    if (t?.tierLabel) tierSeen.add(t.tierLabel);
                  });
                  // What IMS actually sent for this booking (the trips Challan History lists) beside
                  // the estimate above (owner ask 2026-12-27). Trips are often set to "all functions",
                  // so it is compared with the WHOLE booking's estimate, even when one function is
                  // selected. Once a trip has left, the transport cost follows the trips (dcCostRollup.transportSent, owner decision
                  // 2026-12-27) and the summary bar and the cards show them; the estimate count is not shown once a truck has left.
                  const sentInfo = (() => { try { return sentTripsSummary(eventOrderFor(eventOrders, activeClientId)?.trucks); } catch { return { sent: 0, loading: 0, vehicles: 0 }; } })();
                  const tSent = dcCostRollup.transportSent || null;
                  const rupees = (n) => `₹${Math.round(n).toLocaleString("en-IN")}`;
                  let bookingTrucks = sumTrucks;
                  if (!dcShowAllFns && (sentInfo.sent > 0 || sentInfo.loading > 0)) {
                    bookingTrucks = 0;
                    allFns.forEach((fn) => { let b = null; try { b = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ } bookingTrucks += Number(b?.transport?.trucks) || 0; });
                  }
                  // Fixed-width figure columns. Narrow enough to survive a third-width card,
                  // wide enough that "1.00 trucks" and "0.03 trucks" still land on the same
                  // right edge — which is the whole reason these are columns and not text.
                  const NUMCOL = { minWidth: 72, textAlign: "right", flexShrink: 0, ...NUM };
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>
                      {fns.map(({fn, fi}) => {
                        let bd = null; try { bd = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ }
                        const tr = bd?.transport || null;
                        const truckTotal = Number(tr?.truckTotal) || 0;
                        const trucks = Number(tr?.trucks) || 0;
                        const rows = tr?.breakdown || [];
                        // Group the truck-capacity rows (one per sub-category, e.g. "Chandelier",
                        // "vedi", "Tenting Accessories") by department — the same Floral/Structure/
                        // Furniture/Lighting/... classifier every other dept-facing screen in this
                        // app already uses, so "vedi" lands in the same bucket here as it does in
                        // Dept Ops. The buffer row isn't tied to a real category, so it gets its own
                        // pseudo-group at the end rather than being forced into one.
                        const deptGroupsMap = {};
                        rows.forEach(r => {
                          // r.invCat is the CONTRIBUTING INVENTORY ITEM's own top-level category
                          // (item.cat, set directly on the item in IMS Inventory) — the real answer
                          // to "what department owns this," not a guess from the sub-category's own
                          // name. Falls back to the Sub-Categories tab's admin-set grouping (when the
                          // row has no live inventory item behind it, e.g. Truss/Platform/Carpet),
                          // then to keyword-matching the row's own label as the last resort.
                          const subcatCat = subcatCatLabelById[r.subKey];
                          const classifyText = r.invCat || ((subcatCat && subcatCat !== "Other") ? subcatCat : r.label);
                          const dg = r.isBuffer ? "Buffer" : sharedCatToDept(classifyText, dealCheckData?.categoryDepartments);
                          (deptGroupsMap[dg] = deptGroupsMap[dg] || []).push(r);
                        });
                        const deptGroups = [...OPS_DEPTS, "Buffer"].filter(d => deptGroupsMap[d]?.length).map(d => ({ dept: d, rows: deptGroupsMap[d] }));
                        // Collapsible so "All functions" doesn't force scrolling past every other
                        // function's truck list to reach the one you actually want — expanded by
                        // default when one function is selected (nothing else to scroll past),
                        // collapsed by default under "All" (fi picks the true absolute index).
                        const blockKey = `transport:${fi}`;
                        const isOpen = dcCollapsedFnBlocks[blockKey] !== undefined ? dcCollapsedFnBlocks[blockKey] : !dcShowAllFns;
                        const toggleOpen = () => setDcCollapsedFnBlocks(prev => ({ ...prev, [blockKey]: !isOpen }));
                        return (
                          <div key={fi} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                            {/* The same violet a ceremony day wears in the Manpower tab, so a
                                function reads as the same object across both screens. */}
                            <div aria-hidden="true" style={{width:4,flexShrink:0,background:trucks>0?"#6F63A8":"#D8D3E0"}} />
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div onClick={rows.length?toggleOpen:undefined} className={rows.length?"dc2-hd":undefined}
                                style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:(rows.length?isOpen:true)?`1px solid ${HAIRLINE}`:"none",cursor:rows.length?"pointer":"default"}}>
                                <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:"#EBE8F4"}}>🚚</span>
                                <div style={{flex:"1 1 auto",minWidth:0}}>
                                  <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>{fn?.fnType || `Function ${fi+1}`}</div>
                                  <div style={{fontSize:11.5,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                    {fn?.fnDate || "—"} · {fn?.fnVenue || "—"}{fn?.fnShift ? ` · ${fn.fnShift}` : ""}
                                  </div>
                                </div>
                                {/* Tier is a property of how this function was priced, not a
                                    number — so it reads as a chip, not as more digits in the
                                    money column it used to be appended to. */}
                                {tr?.tierLabel && (
                                  <span style={{flexShrink:0,fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 9px",borderRadius:999,background:CHIP_BG,color:INK_2,whiteSpace:"nowrap"}}>{tr.tierLabel}</span>
                                )}
                                <div style={{textAlign:"right",flexShrink:0}}>
                                  {/* trucks have left: this function's share of the cost of the trips sent, no estimate count shown (owner 2026-12-27: "estimate 23 kyu likha aara hai") */}
                                  <div style={{fontSize:17,fontWeight:750,color:truckTotal>0?INK:INK_3,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>
                                    {truckTotal > 0 ? `₹${Math.round(tSent ? truckTotal * tSent.factor : truckTotal).toLocaleString("en-IN")}` : "—"}
                                  </div>
                                  {trucks > 0 && <div style={{fontSize:11,color:INK_3,marginTop:2,...NUM}}>
                                    {tSent
                                      ? (allFns.length === 1 ? `${tSent.trips} truck${tSent.trips===1?"":"s"} sent` : `share of ${tSent.trips} truck${tSent.trips===1?"":"s"} sent`)
                                      : `${trucks} truck${trucks===1?"":"s"}`}
                                  </div>}
                                </div>
                                {rows.length > 0 && <span aria-hidden="true" style={{fontSize:11,color:INK_3,flexShrink:0,display:"inline-block",transform:isOpen?"rotate(90deg)":"none",transition:"transform 0.16s ease"}}>▸</span>}
                              </div>
                              {/* ♻️ Repeat zones are dropped from the truck-capacity count above (see
                                  calcFunctionBreakdown's repeatZonesExcluded) — said here so a lower
                                  truck count reads as "these zones didn't need a truck", not as a bug.
                                  Not gated on isOpen, same reasoning as the empty state below it. */}
                              {tr?.repeatZonesExcluded?.length > 0 && (
                                <div style={{padding:"9px 15px",fontSize:11.5,color:"#059669",background:"#0596690D",borderBottom:`1px solid ${HAIRLINE}`,display:"flex",alignItems:"center",gap:6}}>
                                  <span aria-hidden="true">♻️</span>
                                  {/* A zone repeated only in part names the parts (RC-30): "BTR (Truss & Masking)". */}
                                  <span><b>{tr.repeatZonesExcluded.map(z => z.whole === false && z.cats?.length ? `${z.label} (${z.cats.join(", ")})` : z.label).join(", ")}</b> {tr.repeatZonesExcluded.length===1?"is":"are"} marked Repeat — excluded from this trip's truck count.</span>
                                </div>
                              )}
                              {/* Same-venue carryover — an item this function needs that's already sitting at the
                                  venue from the immediately preceding function isn't re-trucked (internal cost only;
                                  see calcFunctionBreakdown's carriedOver/carriedOverFromFn). */}
                              {tr?.carriedOver?.length > 0 && (
                                <div style={{padding:"9px 15px",fontSize:11.5,color:"#4F46E5",background:"#4F46E50D",borderBottom:`1px solid ${HAIRLINE}`,display:"flex",alignItems:"center",gap:6}}>
                                  <span aria-hidden="true">🔁</span>
                                  <span><b>{tr.carriedOver.map(c => `${c.qty} ${c.label}`).join(", ")}</b> already at this venue from {tr.carriedOverFromFn || "the previous function"} — not re-trucked.</span>
                                </div>
                              )}
                              {/* Items IMS added straight to a truck (not in this deal) whose sub-category has no
                                  truck-capacity row set up yet (Admin → Settings → Transport & Power → Truck) — left
                                  out of the truck count/bill above, same as any of Build's own un-configured sub-
                                  categories, but said here so it reads as "needs a capacity row", not a silent gap
                                  (RC-236, calcFunctionBreakdown's truckExtrasUncounted). */}
                              {tr?.truckExtrasUncounted?.length > 0 && (
                                <div style={{padding:"9px 15px",fontSize:11.5,color:"#B45309",background:"#B453090D",borderBottom:`1px solid ${HAIRLINE}`,display:"flex",alignItems:"center",gap:6}}>
                                  <span aria-hidden="true">⚠️</span>
                                  <span><b>{tr.truckExtrasUncounted.map(l => `${Math.round(l.qty * 100) / 100} ${l.name || l.sub}`).join(", ")}</b> added on a truck but not counted — {tr.truckExtrasUncounted[0].sub ? `"${tr.truckExtrasUncounted[0].sub}"` : "its category"} has no truck capacity set up yet.</span>
                                </div>
                              )}
                              {/* ── NOTHING TO TRANSPORT IS NOT NOTHING TO SAY ──
                                  This tab scopes to the function selected in the sidebar, so picking
                                  a ceremony that carries no trucks used to leave a header with a dash
                                  and a blank page under it — indistinguishable from the tab being
                                  broken, which is exactly how it got reported.
                                  Deliberately NOT gated on isOpen: under "All functions" isOpen
                                  defaults to false, and a function with no rows renders no chevron
                                  and no click handler — so it can never be opened. Gating the empty
                                  state behind that collapse is how it stayed invisible in exactly
                                  the case it exists for. There is nothing to collapse anyway. */}
                              {deptGroups.length === 0 && (
                                <div style={{padding:"16px 15px",fontSize:12.5,color:INK_2}}>
                                  <div style={{fontWeight:600,marginBottom:3,color:INK}}>No transport for this function.</div>
                                  <div style={{fontSize:11.5,color:INK_3}}>
                                    Nothing in {fn?.fnType || "this function"} needs a truck yet.
                                    {!dcShowAllFns && <> Use <b>🗂️ All functions</b> in the sidebar to see the whole booking’s trucks.</>}
                                  </div>
                                </div>
                              )}
                              {/* Departments sit four-to-a-row rather than stacked full width.
                                  A dept group is a short list — often one sub-category — so at
                                  full width each one spent a whole screen line on two figures and
                                  left two thirds of the row empty. Three up puts a function's
                                  whole transport plan in one or two lines. */}
                              {isOpen && deptGroups.length > 0 && (
                                <div className="dc2-grid" style={{padding:"12px 15px 14px"}}>
                                  {deptGroups.map(({dept, rows: gRows}) => {
                                    const groupTrucks = gRows.reduce((s, r) => s + (Number(r.trucks) || 0), 0);
                                    const groupFlat = gRows.reduce((s, r) => s + (Number(r.flat) || 0), 0);
                                    const groupKey = `transport:${fi}:dept:${dept}`;
                                    // Open by default — the point of this grouping is to see at a glance
                                    // what each department needs, not to hide it behind another click.
                                    const groupOpen = dcCollapsedFnBlocks[groupKey] !== undefined ? dcCollapsedFnBlocks[groupKey] : true;
                                    const toggleGroup = () => setDcCollapsedFnBlocks(prev => ({ ...prev, [groupKey]: !groupOpen }));
                                    // Six identical ivory tiles are six things you have to READ to
                                    // tell apart. The department's hue goes on the card's left edge
                                    // and its icon square — the same two places a phase colours a
                                    // day card in Manpower — so the set becomes findable by colour.
                                    const da = deptAccent(dept);
                                    return (
                                      <div key={dept} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex"}}>
                                        <div aria-hidden="true" style={{width:3,flexShrink:0,background:da.stripe}} />
                                        <div style={{flex:"1 1 auto",minWidth:0}}>
                                        <div onClick={toggleGroup} style={{display:"flex",alignItems:"center",gap:9,padding:"9px 11px",cursor:"pointer"}}>
                                          {/* Tinted rather than white, and a size up: at 26px on a
                                              white square the glyph was the only differentiator and
                                              it was too small to act as one. */}
                                          <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:29,height:29,borderRadius:9,flexShrink:0,fontSize:14,lineHeight:1,background:da.tile}}>
                                            {dept === "Buffer" ? "🧯" : (DEPT_TRANSPORT_ICON[dept] || "📦")}
                                          </span>
                                          <span style={{flex:"1 1 auto",minWidth:0,fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase"}}>{dept}</span>
                                          <span style={{...NUMCOL}}>
                                            {groupFlat > 0 && groupTrucks === 0
                                              ? <><span style={{fontSize:11.5,fontWeight:650,color:INK_2,...NUM}}>₹{Math.round(groupFlat).toLocaleString("en-IN")}</span><span style={{fontSize:9.5,color:INK_3,marginLeft:3}}>flat</span></>
                                              : <><span style={{fontSize:11.5,fontWeight:650,color:INK_2,...NUM}}>{groupTrucks.toFixed(2)}</span>
                                                <span style={{fontSize:9.5,color:INK_3,marginLeft:3}}>truck{groupTrucks===1?"":"s"}</span>{groupFlat > 0 && <span style={{fontSize:9.5,color:INK_3,marginLeft:6,...NUM}}>+ ₹{Math.round(groupFlat).toLocaleString("en-IN")} flat</span>}</>}
                                          </span>
                                          <span aria-hidden="true" style={{fontSize:10,color:INK_3,flexShrink:0,display:"inline-block",transform:groupOpen?"rotate(90deg)":"none",transition:"transform 0.16s ease"}}>▸</span>
                                        </div>
                                        {groupOpen && (
                                          <div style={{padding:"0 11px 10px",display:"flex",flexDirection:"column",gap:7}}>
                                            {gRows.map((r, ri) => {
                                              // ── THE ITEM BREAKDOWN FOLDS AWAY ──
                                              // Every sub-category listed each zone line that filled it, so a
                                              // department with five sub-categories ran to twenty-odd rows —
                                              // and since grid rows stretch to the tallest card, one long
                                              // department left every short one beside it standing over a
                                              // screen of dead space. The figures people come here for are on
                                              // the sub-category line itself; the zone lines are the audit
                                              // trail behind them. Closed by default, one click away, and the
                                              // row says how many are hidden so nothing is a surprise.
                                              const itemsKey = `transport:${fi}:${dept}:${ri}`;
                                              const nItems = Array.isArray(r.items) ? r.items.length : 0;
                                              const itemsOpen = dcCollapsedFnBlocks[itemsKey] === true;
                                              const toggleItems = () => setDcCollapsedFnBlocks(prev => ({ ...prev, [itemsKey]: !itemsOpen }));
                                              return (
                                              <div key={ri} style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:9,padding:"8px 10px"}}>
                                                {/* ── THE SUB-CATEGORY LINE ──
                                                    Qty and trucks were one run-on string ("6 pc · 0.03
                                                    trucks") right-aligned, so neither figure sat at a
                                                    predictable x and no two rows could be compared.
                                                    Two fixed columns now: what is being moved, then how
                                                    much of a truck it fills. */}
                                                <div onClick={nItems?toggleItems:undefined} style={{display:"flex",alignItems:"baseline",gap:10,cursor:nItems?"pointer":"default"}}>
                                                  <span style={{flex:"1 1 auto",minWidth:0,fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                                                    {r.isBuffer ? `Buffer${r.tierLabel?` — ${r.tierLabel}`:""}` : r.label}
                                                    {nItems > 0 && <span style={{fontSize:9.5,fontWeight:600,color:INK_3,marginLeft:6,whiteSpace:"nowrap"}}>{itemsOpen ? "▾" : `▸ ${nItems}`}</span>}
                                                  </span>
                                                  {!r.isBuffer && <span style={{...NUMCOL}}>
                                                    <span style={{fontSize:11.5,fontWeight:600,color:INK_2,...NUM}}>{r.qty}</span>
                                                    <span style={{fontSize:9.5,color:INK_3,marginLeft:3}}>{r.unit}</span>
                                                  </span>}
                                                  <span style={{...NUMCOL}}>
                                                    {r.flat > 0
                                                      ? <><span style={{fontSize:12.5,fontWeight:700,color:INK,letterSpacing:-0.2,...NUM}}>₹{Math.round(r.flat).toLocaleString("en-IN")}</span><span style={{fontSize:9.5,color:INK_3,marginLeft:3}}>flat</span></>
                                                      : <><span style={{fontSize:12.5,fontWeight:700,color:INK,letterSpacing:-0.2,...NUM}}>{r.trucks.toFixed(2)}</span>
                                                        <span style={{fontSize:9.5,color:INK_3,marginLeft:3}}>truck{r.trucks===1?"":"s"}</span></>}
                                                  </span>
                                                </div>
                                                {itemsOpen && nItems > 0 && (
                                                  <div style={{marginTop:6,paddingTop:6,borderTop:`1px solid ${HAIRLINE}`,display:"flex",flexDirection:"column",gap:3}}>
                                                    {r.items.map((it, ii) => (
                                                      <div key={ii} style={{display:"flex",alignItems:"baseline",gap:10,fontSize:11.5,color:INK_3}}>
                                                        <span style={{flex:"1 1 auto",minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
                                                          {it.zoneKey ? <span style={{color:INK_3,opacity:0.8}}>{it.zoneKey === "__truckExtras" ? "Added on truck" : it.zoneKey} · </span> : null}{it.name}
                                                        </span>
                                                        {/* Item quantities land in the SAME column as
                                                            the sub-category qty above them, so a row and
                                                            its parts line up instead of stepping in. */}
                                                        <span style={{...NUMCOL}}>
                                                          <span style={{...NUM}}>{Math.round((it.qty || 0) * 100) / 100}</span>
                                                          <span style={{fontSize:9.5,opacity:0.85,marginLeft:3}}>{r.unit}</span>
                                                        </span>
                                                        <span style={{...NUMCOL}} aria-hidden="true" />
                                                      </div>
                                                    ))}
                                                  </div>
                                                )}
                                              </div>
                                              );
                                            })}
                                          </div>
                                        )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                              {/* ── HOW THE TILES BECOME THE TRUCK COUNT (RC-298) ──
                                  Department tiles show each one's share of a truck (0.42, 0.03…),
                                  but a function is billed whole trucks: the item share is rounded
                                  up once, then the buffer is added (calcFunctionBreakdown's
                                  itemTrucks = ceil(Σ shares), trucks = itemTrucks + bufferTrucks).
                                  Summing the tiles therefore came out lower than the header and the
                                  booking's "Trucks" figure, with nothing on screen saying why. */}
                              {isOpen && trucks > 0 && !tSent && (() => {
                                const itemShare = rows.reduce((s, r) => s + (r.isBuffer ? 0 : (Number(r.trucks) || 0)), 0);
                                const itemWhole = Number(tr?.itemTrucks) || 0;
                                const buf = Number(tr?.bufferTrucks) || 0;
                                const roundUp = Math.max(0, itemWhole - itemShare);
                                return (
                                  <div style={{padding:"9px 15px",fontSize:11.5,color:INK_2,borderTop:`1px solid ${HAIRLINE}`,display:"flex",flexWrap:"wrap",alignItems:"baseline",columnGap:6,rowGap:2,...NUM}}>
                                    <span>Departments <b style={{color:INK}}>{itemShare.toFixed(2)}</b>{buf > 0 ? " (without Buffer)" : ""}</span>
                                    {roundUp > 0.004 && <span>+ <b style={{color:INK}}>{roundUp.toFixed(2)}</b> rounded up to whole trucks</span>}
                                    <span style={{whiteSpace:"nowrap"}}>{buf > 0 && <>= <b style={{color:INK}}>{itemWhole} + {buf} buffer</b> </>}= <b style={{color:INK}}>{trucks} truck{trucks===1?"":"s"}</b></span>
                                  </div>
                                );
                              })()}
                            </div>
                          </div>
                        );
                      })}

                      {(sentInfo.sent > 0 || sentInfo.loading > 0) && (() => {
                        return (
                          <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:11,boxShadow:CARD_SHADOW,padding:"10px 14px",fontSize:12,color:INK_2,display:"flex",alignItems:"baseline",flexWrap:"wrap",columnGap:6,rowGap:3,...NUM}}>
                            <span aria-hidden="true">🚛</span>
                            <span><b style={{color:INK}}>Actually sent: {sentInfo.sent} trip{sentInfo.sent===1?"":"s"}</b>{sentInfo.vehicles > 0 ? ` on ${sentInfo.vehicles} vehicle${sentInfo.vehicles===1?"":"s"}` : ""}{sentInfo.loading > 0 ? ` · ${sentInfo.loading} still loading` : ""}</span>
                            <span style={{color:INK_3}}>(IMS Challan History, whole booking)</span>
                            {!tSent && <span>· Estimate <b style={{color:INK}}>{bookingTrucks} truck{bookingTrucks===1?"":"s"}</b></span>}
                            {tSent
                              ? <span>· Transport cost counts the <b style={{color:INK}}>{tSent.trips} trip{tSent.trips===1?"":"s"}</b>{tSent.loading > 0 ? " going" : ""} at {rupees(tSent.rate)} a truck = <b style={{color:INK}}>{rupees(tSent.cost)}</b></span>
                              : <span style={{color:INK_3}}>· the estimate counts until a truck leaves</span>}
                          </div>
                        );
                      })()}

                      {/* ── SUMMARY BAR ──
                          The tab had no total of its own: the only booking-wide transport figure
                          lived in the bottom cost bar, mixed in with rental and florals. Four
                          figures rather than one, because a total alone does not say whether it is
                          large for the right reason — ₹8,000 over four functions and ₹8,000 over
                          one are different conversations. */}
                      <div className="dc2-sum">
                        {[
                          { label: dcShowAllFns ? "Functions counted" : "Function", value: fns.length, foot: fnsWithTrucks === fns.length ? "all carry trucks" : `${fnsWithTrucks} with trucks` },
                          // trips sent (whole booking) once one has left - no estimate count beside it (owner 2026-12-27)
                          tSent
                            ? { label: "Trucks sent", value: tSent.trips, foot: `IMS Challan History${!dcShowAllFns && allFns.length > 1 ? " · whole booking" : ""}` }
                            : { label: "Trucks", value: sumTrucks, foot: (sumBuf > 0 || sumRoundUp > 0.004) ? `${sumShare.toFixed(2)} dept + ${sumRoundUp.toFixed(2)} round-up${sumBuf > 0 ? ` + ${sumBuf} buffer` : ""}` : "billed across the booking" },
                          { label: "Tier", value: tierSeen.size === 1 ? [...tierSeen][0] : (tierSeen.size === 0 ? "—" : `${tierSeen.size} tiers`), foot: tierSeen.size > 1 ? "varies by function" : "venue rate band" },
                          tSent
                            ? { label: "Transport total", value: rupees(tSent.cost), foot: `${tSent.trips} × ${rupees(tSent.rate)}`, tone: GOLD }
                            : { label: "Transport total", value: `₹${Math.round(sumCost).toLocaleString("en-IN")}`, foot: sumTrucks > 0 ? `≈ ₹${Math.round(sumCost / sumTrucks).toLocaleString("en-IN")} / truck` : null, tone: GOLD },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:11,boxShadow:CARD_SHADOW,padding:"9px 13px",minWidth:0}}>
                            <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:INK_2,marginBottom:4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.label}</div>
                            <div style={{fontSize:16.5,fontWeight:700,letterSpacing:-0.4,lineHeight:1.15,color:s.tone||INK,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.value}</div>
                            {s.foot ? <div title={s.foot} style={{fontSize:10,color:INK_3,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.foot}</div> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })() : dcActiveTab === "power" ? (() => {
                  // ═══ POWER TAB BODY — per-function genset plan, split out of Transport so genset
                  // units/rates/cost have their own home instead of being buried inside one lump sum.
                  // The plan has real structure the old single line hid: two generator sizes, a rate
                  // each, and a venue default that the deal may be overriding. All three were run
                  // together into one sentence — "1 × 125 KVA @ ₹28,000" — which is unreadable as
                  // soon as both sizes are in play, and silently buried the one fact worth noticing,
                  // that someone has departed from what the venue normally needs. ═══
                  const allFns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (allFns.length === 0) return <div style={{padding:"50px 30px",textAlign:"center",color:INK_3,fontSize:13}}>No functions configured yet.</div>;
                  // Scoped to the selected function unless "All functions" is on — see Transport tab above.
                  const fns = dcShowAllFns ? allFns.map((fn,fi)=>({fn,fi})) : allFns.map((fn,fi)=>({fn,fi})).filter(x=>x.fi===(activeFnIdx||0));
                  // Writes straight into the SAME field Build's own genset plan reads (customGensets /
                  // genset62 — null means "follow the venue default"), the live state when this is the
                  // function currently open in Build, or that function's fnBuilds snapshot otherwise —
                  // the identical active-vs-not duality the Deal-Check→Build sync effect already uses.
                  // Clamped at 0: a generator count has no meaningful negative.
                  const setGensetCount = (fi, field, nextVal) => {
                    const val = Math.max(0, Math.round(nextVal) || 0);
                    if (fi === activeFnIdxCommitted) { if (field === "genset125") setCustomGensets(val); else setGenset62(val); }
                    else setFnBuilds(prev => ({ ...prev, [fi]: { ...(prev[fi] || {}), [field === "genset125" ? "customGensets" : "genset62"]: val } }));
                  };
                  // Booking-level figures for the summary bar, off the same breakdown the cards use.
                  // gensetCostOurs — OUR real cost per genset (Admin → Settings → Transport &
                  // Power's genset "our cost" fields), not gensetCost (what's billed to the
                  // client) — this tab is Deal Check's own internal cost tool, same as Transport's.
                  let sumCost = 0, sumUnits = 0, sumKva = 0, fnsPowered = 0;
                  fns.forEach(({fn}) => {
                    let b = null; try { b = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ }
                    const t = b?.transport || null;
                    const a = Number(t?.gensets) || 0, c = Number(t?.genset62) || 0;
                    sumCost += Number(t?.gensetCostOurs) || 0;
                    sumUnits += a + c;
                    sumKva += a * 125 + c * 62;
                    if (a + c > 0) fnsPowered += 1;
                  });
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>
                      {fns.map(({fn, fi}) => {
                        let bd = null; try { bd = calcFunctionBreakdown ? calcFunctionBreakdown(fn) : null; } catch { /* ignore */ }
                        const tr = bd?.transport || null;
                        // OUR cost (gensetCostOurs/gensetCostRate) — never the client-billed
                        // gensetCost/gensetRate, which is what Build/Summary show the guest.
                        const gensetCost = Number(tr?.gensetCostOurs) || 0;
                        const g125 = Number(tr?.gensets) || 0;
                        const g62 = Number(tr?.genset62) || 0;
                        const v125 = Number(tr?.venueGensets) || 0;
                        const v62 = Number(tr?.venueGenset62) || 0;
                        const r125 = Number(tr?.gensetCostRate) || 0;
                        const r62 = Number(tr?.gensetCostRate62) || 0;
                        // Always both sizes, not just whichever is already non-zero — the steppers
                        // below exist so a size at 0 can be raised while the other is lowered, which
                        // needs it on screen to raise in the first place. Cost per size was never
                        // shown at all before — only the function's lump sum — so with both sizes
                        // running you could not tell which one the money was going to, either.
                        // Gated on `tr` existing (a real venue + decor cost to price against) rather
                        // than either count being non-zero.
                        const units = tr ? [
                          { kva: 125, n: g125, rate: r125, venue: v125, field: "genset125" },
                          { kva: 62,  n: g62,  rate: r62,  venue: v62,  field: "genset62"  },
                        ] : [];
                        const totalKva = g125 * 125 + g62 * 62;
                        return (
                          <div key={fi} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                            {/* Gold for power — and grey when a venue needs no generator, so an
                                unpowered function is visibly a different kind of row. */}
                            <div aria-hidden="true" style={{width:4,flexShrink:0,background:units.length?"#C6A55E":"#DED7CB"}} />
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:`1px solid ${HAIRLINE}`}}>
                                <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:"#F7F1E0"}}>⚡</span>
                                <div style={{flex:"1 1 auto",minWidth:0}}>
                                  <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>{fn?.fnType || `Function ${fi+1}`}</div>
                                  <div style={{fontSize:11.5,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                    {fn?.fnDate || "—"} · {fn?.fnVenue || "—"}{fn?.fnShift ? ` · ${fn.fnShift}` : ""}
                                  </div>
                                </div>
                                {/* Total load as a chip. It is the number an electrician asks for and
                                    it was nowhere on this screen — you had to multiply it yourself. */}
                                {totalKva > 0 && (
                                  <span style={{flexShrink:0,fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 9px",borderRadius:999,background:CHIP_BG,color:INK_2,whiteSpace:"nowrap",...NUM}}>{totalKva} KVA total</span>
                                )}
                                <div style={{textAlign:"right",flexShrink:0}}>
                                  <div style={{fontSize:17,fontWeight:750,color:gensetCost>0?INK:INK_3,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>
                                    {gensetCost > 0 ? `₹${Math.round(gensetCost).toLocaleString("en-IN")}` : "—"}
                                  </div>
                                  {units.length > 0 && <div style={{fontSize:11,color:INK_3,marginTop:2,...NUM}}>{g125+g62} genset{(g125+g62)===1?"":"s"}</div>}
                                </div>
                              </div>
                              {units.length === 0 ? (
                                <div style={{padding:"16px 15px",fontSize:12.5,color:INK_2}}>
                                  <div style={{fontWeight:600,marginBottom:3,color:INK}}>No genset needed at this venue.</div>
                                  <div style={{fontSize:11.5,color:INK_3}}>{fn?.fnVenue || "This venue"} supplies its own power, so nothing is billed here.</div>
                                </div>
                              ) : (
                                // auto-fit rather than a fixed column count: there are only ever one
                                // or two sizes, and a lone 125 KVA card stranded in a third of the
                                // row would look like something failed to load.
                                <div style={{padding:"12px 15px 14px",display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(240px,1fr))",gap:12}}>
                                  {units.map(u => {
                                    const cost = u.n * u.rate;
                                    const overridden = u.n !== u.venue;
                                    return (
                                      <div key={u.kva} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex"}}>
                                        <div aria-hidden="true" style={{width:3,flexShrink:0,background:u.kva===125?"#C6A55E":"#B9A87E"}} />
                                        <div style={{flex:"1 1 auto",minWidth:0,padding:"10px 12px"}}>
                                          <div style={{display:"flex",alignItems:"baseline",gap:10}}>
                                            <span style={{flex:"1 1 auto",minWidth:0,fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase"}}>{u.kva} KVA</span>
                                            {/* Steppers, not just a number — the whole point is being
                                                able to move a unit from one size to the other (drop
                                                a 125 to add a 62, say) to trim the trip's cost without
                                                leaving this tab. */}
                                            <span style={{flexShrink:0,display:"flex",alignItems:"center",gap:6}}>
                                              <button onClick={() => setGensetCount(fi, u.field, u.n - 1)} disabled={u.n <= 0}
                                                title={`Remove one ${u.kva} KVA unit`}
                                                style={{width:20,height:20,borderRadius:5,border:`1px solid ${TILE_BORDER}`,background:"#fff",color:u.n<=0?INK_3:INK,fontSize:13,fontWeight:700,lineHeight:1,cursor:u.n<=0?"default":"pointer",display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>−</button>
                                              <span style={{minWidth:16,textAlign:"center",fontSize:13,fontWeight:700,color:INK,...NUM}}>{u.n}</span>
                                              <button onClick={() => setGensetCount(fi, u.field, u.n + 1)}
                                                title={`Add one ${u.kva} KVA unit`}
                                                style={{width:20,height:20,borderRadius:5,border:`1px solid ${TILE_BORDER}`,background:"#fff",color:INK,fontSize:13,fontWeight:700,lineHeight:1,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",padding:0}}>+</button>
                                            </span>
                                          </div>
                                          <div style={{display:"flex",alignItems:"baseline",gap:8,marginTop:7}}>
                                            <span style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>₹{Math.round(cost).toLocaleString("en-IN")}</span>
                                            <span style={{fontSize:10,color:INK_3,letterSpacing:0.4,textTransform:"uppercase",fontWeight:600,...NUM}}>{u.n} × ₹{u.rate.toLocaleString("en-IN")}</span>
                                          </div>
                                          {/* ── THE ONE THING WORTH INTERRUPTING FOR ──
                                              A count that departs from what the venue normally needs
                                              was a parenthetical in grey inside a longer sentence.
                                              It is the only fact on this card that implies someone
                                              made a decision, so it gets the gold treatment the
                                              "adjusted" badge uses in Manpower — same meaning, same
                                              look. Matching the default says nothing and shows
                                              nothing. */}
                                          {overridden && (
                                            <div title={`This venue normally needs ${u.venue} × ${u.kva} KVA. The deal is carrying ${u.n}.`}
                                              style={{marginTop:8,display:"inline-flex",alignItems:"center",gap:5,fontSize:9.5,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 8px",borderRadius:999,background:GOLD_SOFT,color:GOLD,border:`1px solid ${GOLD}33`,cursor:"help",...NUM}}>
                                              <span aria-hidden="true" style={{width:4,height:4,borderRadius:"50%",background:GOLD,display:"inline-block"}} />
                                              venue default {u.venue}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}

                      {/* Booking-level figures. Power had no total of its own — the only genset
                          number lived in the bottom cost bar next to rental and florals. */}
                      <div className="dc2-sum">
                        {[
                          { label: dcShowAllFns ? "Functions counted" : "Function", value: fns.length, foot: fnsPowered === fns.length ? "all need power" : `${fnsPowered} need power` },
                          { label: "Gensets", value: sumUnits, foot: "units across the booking" },
                          { label: "Total load", value: sumKva ? `${sumKva} KVA` : "—", foot: "combined generator capacity" },
                          { label: "Power cost", value: `₹${Math.round(sumCost).toLocaleString("en-IN")}`, foot: sumUnits > 0 ? `our cost · ≈ ₹${Math.round(sumCost / sumUnits).toLocaleString("en-IN")} / unit` : "our cost", tone: GOLD },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:11,boxShadow:CARD_SHADOW,padding:"9px 13px",minWidth:0}}>
                            <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:INK_2,marginBottom:4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.label}</div>
                            <div style={{fontSize:16.5,fontWeight:700,letterSpacing:-0.4,lineHeight:1.15,color:s.tone||INK,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.value}</div>
                            {s.foot ? <div style={{fontSize:10,color:INK_3,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.foot}</div> : null}
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })() : (dcActiveTab === "production" || dcActiveTab === "buying") ? (() => {
                  // One function's Production / Buying list; "🗂️ All functions" lists every function's (owner 2026-12-22).
                  const renderCiFn = (fnIdx, isFirst = true) => { // isFirst: the whole-booking fabric / artificial-flower buys show once
                  const isP = dcActiveTab === "production";
                  const items = dcCustomItems.filter(c => c.fnIdx === fnIdx && c.type === dcActiveTab);
                  const fnForPrints = (collectAllFunctionData ? collectAllFunctionData() : [])[fnIdx];
                  // Print jobs (zc[zk].prints — Flex/Vinyl/Sunboard etc) are a Buying action — a
                  // vendor prints them, nothing is pulled from truss stock — but they live on
                  // zoneConfig, not as a dcCustomItems row, so they don't show up in the `items`
                  // filter above and need pulling in separately here. Buying-only: Production has
                  // nothing to do with them. Shared with the tab-strip's own total (printJobsForFn),
                  // so the two figures can't drift apart.
                  const printJobs = (!isP && fnForPrints) ? printJobsForFn(fnForPrints) : [];
                  const printTotal = printJobs.reduce((s, p) => s + p.total, 0);
                  // Zones this function actually has enabled — the only valid targets for a new
                  // print, same restriction Build's own Print tile is scoped to (one zone's header).
                  const printZoneOptions = (!isP && fnForPrints) ? Object.keys(fnForPrints.enabledEls || {}).filter(zk => fnForPrints.enabledEls[zk]) : [];
                  const total = items.reduce((s, c) => s + (c.manualPrice || c.refPrice || 0) * (Number(c.qty) || 1), 0) + printTotal;
                  // Production and Buying are the same shape of thing — a short list of one-off
                  // items added per zone — so they share this branch and differ only by accent.
                  // Warm-palette equivalents of the old #A855F7 / #F59E0B.
                  const ciInk  = isP ? "#6F63A8" : "#C6A55E";
                  const ciTile = isP ? "#EBE8F4" : "#F7F1E0";
                  const fnName = fnForPrints?.fnType || `Function ${fnIdx+1}`;
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>
                      <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                        <div aria-hidden="true" style={{width:4,flexShrink:0,background:(items.length + printJobs.length)?ciInk:"#DED7CB"}} />
                        <div style={{flex:"1 1 auto",minWidth:0}}>
                          <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:`1px solid ${HAIRLINE}`}}>
                            <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:ciTile}}>{isP?"🏭":"🛒"}</span>
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>{isP ? "Production items" : "Buying items"}</div>
                              <div style={{fontSize:11.5,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                {fnName} · {items.length + printJobs.length} item{(items.length + printJobs.length)===1?"":"s"} · {isP ? "one-offs added from zone headers on Build" : "one-offs from Build, plus prints added here"}
                              </div>
                            </div>
                            <div style={{textAlign:"right",flexShrink:0}}>
                              <div style={{fontSize:17,fontWeight:750,color:total>0?INK:INK_3,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>₹{Math.round(total).toLocaleString("en-IN")}</div>
                              <div style={{fontSize:11,color:INK_3,marginTop:2}}>{isP ? "to produce" : "to buy"}</div>
                            </div>
                          </div>
                          {items.length === 0 && printJobs.length === 0 ? (
                            <div style={{padding:"16px 15px",fontSize:12.5,color:INK_2}}>
                              <div style={{fontWeight:600,marginBottom:3,color:INK}}>No {isP ? "production" : "buying"} items in {fnName}.</div>
                              <div style={{fontSize:11.5,color:INK_3}}>Add them with the {isP ? "🏭" : "🛒"} icon in a zone header on the Build screen{!isP ? ", or add a print job below" : ""}.</div>
                            </div>
                          ) : (
                            <div className="dc2-grid4" style={{padding:"12px 15px 14px"}}>
                              {items.map(ci => {
                                const unitCost = ci.manualPrice || ci.refPrice || 0;
                                const refItem = ci.refItemId ? (dcInventoryCache || []).find(x => x.id === ci.refItemId) : null;
                                const refPhoto = refItem ? imsField.photos(refItem)[0] : null;
                                const zonePhoto = elSelectedPhoto[ci.zoneKey]?.src || null;
                                const photo = ci.photo || zonePhoto || refPhoto || null;
                                const qty = Number(ci.qty) || 1;
                                const dims = ci.dims?.l ? `${ci.dims.w}W × ${ci.dims.l}D × ${ci.dims.h}H ft` : null;
                                return (
                                  <div key={ci.id} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex",flexDirection:"column"}}>
                                    <div style={{display:"flex",gap:10,padding:"11px 12px"}}>
                                      {photo
                                        ? <HoverZoom src={thumbUrl(photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(photo, 96)} alt="" style={{width:46,height:46,borderRadius:9,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}} /></HoverZoom>
                                        : <div style={{width:46,height:46,borderRadius:9,background:ciTile,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>{isP?"🏭":"🛒"}</div>}
                                      <div style={{flex:"1 1 auto",minWidth:0}}>
                                        {/* Category is context, the sub-category is the thing — they
                                            used to run together at one weight as "Florals → Flower
                                            Pot Small", so the name you scan for was the tail of a
                                            longer string. */}
                                        {ci.cat && <div style={{fontSize:9.5,fontWeight:700,letterSpacing:0.7,textTransform:"uppercase",color:INK_3,marginBottom:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ci.cat}</div>}
                                        <div title={ci.subCat || ci.name} style={{fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,lineHeight:1.25,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{ci.subCat || ci.name || "Custom"}</div>
                                        <div style={{fontSize:10.5,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                          {ci.zoneKey}{dims ? ` · ${dims}` : ""}
                                        </div>
                                      </div>
                                    </div>
                                    {(refItem || ci.notes) && (
                                      <div style={{padding:"0 12px",fontSize:10.5,color:INK_3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}} title={[refItem?`Ref: ${refItem.name}`:null, ci.notes].filter(Boolean).join(" · ")}>
                                        {refItem ? `Ref: ${refItem.name}` : ""}{refItem && ci.notes ? " · " : ""}{ci.notes || ""}
                                      </div>
                                    )}
                                    {/* marginTop:auto pins the money row to the card foot, so it
                                        lands at the same height across a stretched grid row. */}
                                    <div style={{marginTop:"auto",display:"flex",alignItems:"flex-end",gap:8,padding:"10px 12px 11px"}}>
                                      <div style={{flex:"1 1 auto",minWidth:0}}>
                                        <div style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>₹{Math.round(unitCost * qty).toLocaleString("en-IN")}</div>
                                        <div style={{fontSize:9.5,color:INK_3,marginTop:2,letterSpacing:0.4,textTransform:"uppercase",fontWeight:600,...NUM}}>₹{Math.round(unitCost).toLocaleString("en-IN")} × {qty}</div>
                                      </div>
                                      <button onClick={()=>setDcCustomItems(prev=>prev.filter(x=>x.id!==ci.id))}
                                        title={`Remove ${ci.subCat || ci.name || "item"} from ${isP ? "production" : "buying"}`}
                                        className="dc2-ghost"
                                        style={{flexShrink:0,width:26,height:26,borderRadius:8,border:`1px solid ${TILE_BORDER}`,background:CARD_BG,color:INK_3,fontSize:12,lineHeight:1,cursor:"pointer"}}>✕</button>
                                    </div>
                                  </div>
                                );
                              })}
                              {printJobs.map(pj => (
                                <div key={pj.id} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex",flexDirection:"column"}}>
                                  <div style={{display:"flex",gap:10,padding:"11px 12px"}}>
                                    <div style={{width:46,height:46,borderRadius:9,background:ciTile,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>🖨</div>
                                    <div style={{flex:"1 1 auto",minWidth:0}}>
                                      <div style={{fontSize:9.5,fontWeight:700,letterSpacing:0.7,textTransform:"uppercase",color:INK_3,marginBottom:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>Print / signage</div>
                                      <div title={pj.matName} style={{fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,lineHeight:1.25,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pj.matName}</div>
                                      <div style={{fontSize:10.5,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}}>
                                        {pj.zoneKey} · {pj.size}
                                      </div>
                                    </div>
                                  </div>
                                  <div style={{marginTop:"auto",display:"flex",alignItems:"flex-end",gap:8,padding:"10px 12px 11px"}}>
                                    <div style={{flex:"1 1 auto",minWidth:0}}>
                                      <div style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>₹{Math.round(pj.total).toLocaleString("en-IN")}</div>
                                      <div style={{fontSize:9.5,color:INK_3,marginTop:2,letterSpacing:0.4,textTransform:"uppercase",fontWeight:600,...NUM}}>₹{Math.round(pj.unitCost).toLocaleString("en-IN")} × {pj.qty}</div>
                                    </div>
                                    <button onClick={() => removePrintFromZone(fnIdx, pj.zoneKey, pj.pi)}
                                      title={`Remove this ${pj.matName} print job`}
                                      className="dc2-ghost"
                                      style={{flexShrink:0,width:26,height:26,borderRadius:8,border:`1px solid ${TILE_BORDER}`,background:CARD_BG,color:INK_3,fontSize:12,lineHeight:1,cursor:"pointer"}}>✕</button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                          {/* Buying-only: Teal/Rose Gold/whatever colour Build's Truss tab says is
                              beyond physical stock — read-only, computed live off the SAME aggregation
                              (buildDealFabricPlan) pushed to IMS, so this can never disagree with the
                              Truss tab's own per-zone shortfall warning or what the auto-purchase
                              engine actually buys once the deal sells. The ₹ shown here is purely
                              informational (D10) — it is ALREADY inside the Truss cost above, never
                              added to this tab's own `total`/`buyTotal`, so showing it can't double-bill
                              the client. No ✕: fixed by changing the fabric colour/stock in Truss or
                              Build, not by dismissing the card. */}
                          {!isP && isFirst && dcFabricBuy.lines.length > 0 && (
                            <div style={{padding:"12px 15px 14px",borderTop:`1px solid ${HAIRLINE}`}}>
                              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                                <div style={{fontSize:10.5,fontWeight:700,letterSpacing:0.6,textTransform:"uppercase",color:INK_2}}>🧵 Fabric beyond stock</div>
                                <span style={{fontSize:9,fontWeight:800,letterSpacing:0.4,color:"#946417",background:"#FCEFD2",padding:"2px 7px",borderRadius:6}}>AUTO-DETECTED</span>
                                {(collectAllFunctionData ? collectAllFunctionData() : []).length > 1 && <span style={{fontSize:10.5,color:INK_3}}>· Whole booking · all functions</span>}
                              </div>
                              <div style={{fontSize:11,color:INK_3,marginBottom:10,lineHeight:1.4}}>
                                From the Truss tab's own fabric: more than Ambria's shelf holds. {isSold ? "IMS raises the purchase order for this automatically." : "Will be bought automatically once this deal is SOLD."} Compared against physical stock only — IMS works out the final amount (another booking on the same day can raise it, an earlier purchase can lower it).
                              </div>
                              <div className="dc2-grid4">
                                {dcFabricBuy.lines.map((line) => {
                                  const zoneRows = (dcFabricBuy.plan.rows || []).filter(r => r.kind === line.kind && fabricColourKey(r.colour) === line.colourKey);
                                  const byZone = new Map();
                                  zoneRows.forEach(r => { const k = `${r.fi}|${r.zk}`; const cur = byZone.get(k) || { fi: r.fi, zk: r.zk, qty: 0 }; cur.qty += r.qty; byZone.set(k, cur); });
                                  const zoneText = [...byZone.values()].map(z => {
                                    const fnLabel = (collectAllFunctionData ? collectAllFunctionData() : [])[z.fi]?.fnType;
                                    return `${z.zk}${fnLabel ? ` · ${fnLabel}` : ""} ${z.qty}`;
                                  }).join(" · ");
                                  const useNew = line.needNew > line.needOld;
                                  return (
                                    <div key={`${line.kind}|${line.colourKey}`} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex",flexDirection:"column"}}>
                                      <div style={{display:"flex",gap:10,padding:"11px 12px"}}>
                                        {line.photo
                                          ? <HoverZoom src={thumbUrl(line.photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(line.photo, 96)} alt="" style={{width:46,height:46,borderRadius:9,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}} /></HoverZoom>
                                          : <div style={{width:46,height:46,borderRadius:9,background:line.hex || "#F7F1E0",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>{line.emoji}</div>}
                                        <div style={{flex:"1 1 auto",minWidth:0}}>
                                          <div style={{fontSize:9.5,fontWeight:700,letterSpacing:0.7,textTransform:"uppercase",color:INK_3,marginBottom:2}}>{line.label}</div>
                                          <div title={line.colour} style={{fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,lineHeight:1.25,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{line.colour}</div>
                                          <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:4}}>
                                            {line.needOld > 0 && <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:6,background:CHIP_BG,color:INK_2}}>Old {line.needOld}</span>}
                                            {line.needNew > 0 && <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:6,background:"#EDE7FB",color:"#7C3AED"}}>New {line.needNew}</span>}
                                            {!line.inStock && <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:6,background:BAD_SOFT,color:BAD}}>Not in Fabric Stock</span>}
                                            {line.hiddenInBuild && <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:6,background:CHIP_BG,color:INK_3}}>Hidden in Build</span>}
                                          </div>
                                        </div>
                                      </div>
                                      {zoneText && <div style={{padding:"0 12px",fontSize:10,color:INK_3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",...NUM}} title={zoneText}>{zoneText}</div>}
                                      <div style={{marginTop:"auto",padding:"10px 12px 11px"}}>
                                        <div style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>{line.buy} {line.unit} <span style={{fontSize:11,fontWeight:600,color:INK_3}}>to buy</span></div>
                                        <div style={{fontSize:10,color:INK_3,marginTop:3,...NUM}}>needs {line.qty} {line.unit} · in stock {line.stockOld} old + {line.stockNew} new</div>
                                        <div style={{fontSize:9.5,color:INK_3,marginTop:4,fontStyle:"italic"}}>≈ ₹{Math.round(line.buy * fabricRentalRate(dealCheckData?.trussInv?.rates, line.kind, useNew ? "new" : "old")).toLocaleString("en-IN")} rental at the {useNew ? "New" : "Old"} rate · already in Truss cost</div>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                              {dcFabricBuy.unassigned.map((u, i) => (
                                <div key={i} style={{fontSize:11,color:INK_3,marginTop:8}}>{u.qty} {u.unit} of {u.label} has no colour picked — it can't be bought until one is picked (Deal Check → Truss).</div>
                              ))}
                            </div>
                          )}
                          {/* Buying-only: Mapping-flower (artificial flower) items beyond physical
                              stock — the mapped-item sibling of the fabric card just above. Read-only,
                              computed off the SAME aggregation (buildArtFlowerPlan) pushed to IMS, so
                              this can never disagree with what the artificial-flower auto-purchase
                              engine actually buys once the deal sells. The ₹ for these is already
                              inside the Florals tab's cost (a Mapping flower's artRate — see
                              floralCost.js's mapping branch), never added to this tab's own total. */}
                          {!isP && isFirst && dcArtFlowerBuy.lines.length > 0 && (
                            <div style={{padding:"12px 15px 14px",borderTop:`1px solid ${HAIRLINE}`}}>
                              <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6,flexWrap:"wrap"}}>
                                <div style={{fontSize:10.5,fontWeight:700,letterSpacing:0.6,textTransform:"uppercase",color:INK_2}}>🌸 Artificial flowers beyond stock</div>
                                <span style={{fontSize:9,fontWeight:800,letterSpacing:0.4,color:"#9D174D",background:"#FBD5E8",padding:"2px 7px",borderRadius:6}}>AUTO-DETECTED</span>
                                {(collectAllFunctionData ? collectAllFunctionData() : []).length > 1 && <span style={{fontSize:10.5,color:INK_3}}>· Whole booking · all functions</span>}
                              </div>
                              <div style={{fontSize:11,color:INK_3,marginBottom:10,lineHeight:1.4}}>
                                Mapping-flower recipes sourced from a specific IMS inventory item: more than Ambria's shelf holds. {isSold ? "IMS raises the purchase order for this automatically." : "Will be bought automatically once this deal is SOLD."} Compared against physical stock only — IMS works out the final amount (another booking on the same day can raise it, an earlier purchase can lower it).
                              </div>
                              <div className="dc2-grid4">
                                {dcArtFlowerBuy.lines.map((line) => (
                                  <div key={line.itemId} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex",flexDirection:"column"}}>
                                    <div style={{display:"flex",gap:10,padding:"11px 12px"}}>
                                      {line.photo
                                        ? <HoverZoom src={thumbUrl(line.photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(line.photo, 96)} alt="" style={{width:46,height:46,borderRadius:9,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}} /></HoverZoom>
                                        : <div style={{width:46,height:46,borderRadius:9,background:"#FBD5E8",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,flexShrink:0}}>🌸</div>}
                                      <div style={{flex:"1 1 auto",minWidth:0}}>
                                        <div style={{fontSize:9.5,fontWeight:700,letterSpacing:0.7,textTransform:"uppercase",color:INK_3,marginBottom:2}}>Mapping flower</div>
                                        <div title={line.name} style={{fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,lineHeight:1.25,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{line.name}</div>
                                        <div style={{display:"flex",flexWrap:"wrap",gap:4,marginTop:4}}>
                                          {!line.inStock && <span style={{fontSize:9,fontWeight:700,padding:"2px 6px",borderRadius:6,background:BAD_SOFT,color:BAD}}>Not in Inventory</span>}
                                        </div>
                                      </div>
                                    </div>
                                    <div style={{marginTop:"auto",padding:"10px 12px 11px"}}>
                                      <div style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>{line.buy} pcs <span style={{fontSize:11,fontWeight:600,color:INK_3}}>to buy</span></div>
                                      <div style={{fontSize:10,color:INK_3,marginTop:3,...NUM}}>needs {line.need} pcs · in stock {line.stockQty}</div>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                          {/* Buying-only: a print job is priced from material + area, not picked
                              from stock, so it gets its own small form here rather than reusing the
                              zone-header "+ item" flow items.map above came from (which needs a
                              Rate-Card/inventory match — a print doesn't have one). Writes straight
                              into zoneConfig[zoneKey].prints (addPrintToZone), the same field Build's
                              own Print tile writes, so it shows up there identically. */}
                          {!isP && (
                            <div style={{padding:"12px 15px 14px",borderTop:items.length||printJobs.length?`1px solid ${HAIRLINE}`:"none"}}>
                              <div style={{fontSize:10.5,fontWeight:700,letterSpacing:0.6,textTransform:"uppercase",color:INK_2,marginBottom:8}}>+ Add a print job</div>
                              {printZoneOptions.length === 0 ? (
                                <div style={{fontSize:11.5,color:INK_3}}>No zones enabled on {fnName} yet — enable one in Build first.</div>
                              ) : (() => {
                                const form = dcPrintForm;
                                const mat = (imsPrintMaterials || []).find(m => m.id === form.material);
                                const sqft = (Number(form.areaW) || 0) * (Number(form.areaD) || 0);
                                const qty = Math.max(1, Math.round(Number(form.qty) || 1));
                                const cost = sqft * (mat?.ratePerSqft || 0) * qty;
                                const canAdd = !!(form.zoneKey && form.material && sqft > 0);
                                const doAdd = () => {
                                  if (!canAdd) return;
                                  addPrintToZone(fnIdx, form.zoneKey, {
                                    id: "PR" + Date.now() + Math.floor(Math.random() * 1000),
                                    material: form.material, areaW: Number(form.areaW) || 0, areaD: Number(form.areaD) || 0,
                                    qty, refImageUrl: "", invId: null,
                                  });
                                  setDcPrintForm(f => ({ ...f, areaW: "", areaD: "", qty: 1 }));
                                };
                                return (
                                  <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:8}}>
                                    <select value={form.zoneKey} onChange={e => setDcPrintForm(f => ({ ...f, zoneKey: e.target.value }))}
                                      style={{padding:"5px 8px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,fontSize:12,background:"#fff",color:INK,textTransform:"capitalize"}}>
                                      <option value="">Zone…</option>
                                      {printZoneOptions.map(zk => <option key={zk} value={zk} style={{textTransform:"capitalize"}}>{zk}</option>)}
                                    </select>
                                    <select value={form.material} onChange={e => setDcPrintForm(f => ({ ...f, material: e.target.value }))}
                                      style={{padding:"5px 8px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,fontSize:12,background:"#fff",color:INK,maxWidth:180}}>
                                      <option value="">Material…</option>
                                      {(imsPrintMaterials || []).map(m => <option key={m.id} value={m.id}>{m.name} (₹{m.ratePerSqft}/sqft)</option>)}
                                    </select>
                                    <input type="number" min="0" step="0.1" value={form.areaW} onChange={e => setDcPrintForm(f => ({ ...f, areaW: e.target.value }))}
                                      placeholder="W ft" style={{width:56,padding:"5px 6px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,fontSize:12,textAlign:"center"}} />
                                    <span style={{fontSize:12,color:INK_3}}>×</span>
                                    <input type="number" min="0" step="0.1" value={form.areaD} onChange={e => setDcPrintForm(f => ({ ...f, areaD: e.target.value }))}
                                      placeholder="D ft" style={{width:56,padding:"5px 6px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,fontSize:12,textAlign:"center"}} />
                                    <NumField value={form.qty} min={1} allowDecimal={false} onCommit={(n) => setDcPrintForm(f => ({ ...f, qty: Math.max(1, Math.round(n)) }))}
                                      title="Qty" style={{width:48,padding:"5px 6px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,fontSize:12,textAlign:"center"}} />
                                    {cost > 0 && <span style={{fontSize:12.5,fontWeight:700,color:INK,...NUM}}>₹{Math.round(cost).toLocaleString("en-IN")}</span>}
                                    <button onClick={doAdd} disabled={!canAdd}
                                      style={{marginLeft:"auto",padding:"6px 14px",borderRadius:8,border:"none",background:canAdd?ciInk:"#DED7CB",color:"#fff",fontSize:12,fontWeight:700,cursor:canAdd?"pointer":"default"}}>+ Add</button>
                                  </div>
                                );
                              })()}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                  };
                  const ciFns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (!dcShowAllFns || ciFns.length < 2) return renderCiFn(activeFnIdx || 0);
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:26}}>
                      {ciFns.map((f, fi) => (
                        <section key={fi} aria-label={`Function ${fi + 1} ${dcActiveTab}`}>
                          <FnSectionHead fn={f} fi={fi} first={fi === 0} />
                          {renderCiFn(fi, fi === 0)}
                        </section>
                      ))}
                    </div>
                  );
                })() : dcActiveTab === "status" ? (() => {
                  // ═══ INVENTORY STATUS TAB — Deploy 3 · §7.9.2.A + §7.9.18 + §7.9.19 ═══
                  const fns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (fns.length === 0) return <div style={{padding:"50px 30px",textAlign:"center",color:"#1A1A2E",fontSize:13}}>No functions configured yet.</div>;
                  const blocksByDate = dealCheckData?.blocksByDate || {};

                  // ── §7.9.18 Calendar Conflicts ──
                  // Scan all fns/cards: detect items where needed > available or held by another salesperson
                  const conflicts = [];
                  const conflictSeen = new Set();
                  fns.forEach((fn, fi) => {
                    const fnDate = fn.fnDate || clientDate;
                    const fnBlocks = blocksByDate[fnDate] || {};
                    const cards = dcCards[fi] || {};
                    Object.entries(cards).forEach(([ck, card]) => {
                      if (!card.imsId) return;
                      const item = dcInventoryCache.find(x => x.id === card.imsId);
                      if (!item) return;
                      const cardQty = Number(card.qty) || 1;
                      // walkKitUnits visits the item itself (a plain item just once, same as before)
                      // AND every kit component — a kit's own shortfall used to hide a COMPONENT
                      // that's independently oversubscribed (e.g. also used as its own direct card
                      // in another function), since only the kit's own imsId was ever checked here.
                      walkKitUnits(item, cardQty, dcInventoryCache, dcKitEdits?.[fi]?.[ck], (node, nodeQty) => {
                        // Same fixed-venue standing-stock ceiling as the main rollup — otherwise an
                        // outdoor deal could bill at cost% for a real shortfall while this conflict
                        // scan stayed silent about it.
                        const _fvCfgPlain6 = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
                        const available = combineAvailability(Number(node?.qty ?? node?.qtyOwned) || 0, dcAvailable(node, fnBlocks, fi), availableAtVenue(_fvCfgPlain6, fn.fnVenue, node), dcOverlap(node, fi, fn.fnVenue, _fvCfgPlain6));
                        const isShort = nodeQty > available;
                        if (!isShort) return;
                        const dedup = `${node.id}::${fnDate}`;
                        if (conflictSeen.has(dedup)) return;
                        conflictSeen.add(dedup);
                        const photo = imsField.photos(node)[0];
                        // fi is carried so a row can be matched against the sidebar selection —
                        // this tab is booking-wide, and without the index there was no way to say
                        // which conflicts belong to the function you are actually looking at.
                        conflicts.push({ imsId: node.id, name: node.name || card.imsName, photo, needed: nodeQty, available, isShort, outOfStock: isShort && !canFulfillShortfall(node, fnDate), fnDate, fi, fnLabel: fn.fnType || `Function ${fi+1}`, item: node });
                      });
                    });
                  });

                  // ── §7.9.19 Cross-Function Reuse ──
                  // Find items appearing in 2+ functions (by imsId). Walks into kit components too
                  // (walkKitUnits) — a component only ever registered under the OUTER kit's own
                  // imsId before, so the same chandelier used directly as its own card in one
                  // function and inside a console kit in another never showed as shared/reused
                  // stock between the two.
                  const itemFnMap = {};  // { imsId: { name, photo, rental, fns: Set<fnIdx>, totalQty } }
                  const markReuse = (fi, id, name, photo, rental, qty) => {
                    if (!itemFnMap[id]) itemFnMap[id] = { name: name || "?", photo, rental, fns: new Set(), totalQty: 0, fnLabels: {} };
                    const m = itemFnMap[id];
                    m.fns.add(fi);
                    m.totalQty += qty;
                    m.fnLabels[fi] = fns[fi]?.fnType || `Fn ${fi+1}`;
                  };
                  fns.forEach((fn, fi) => {
                    const cards = dcCards[fi] || {};
                    Object.entries(cards).forEach(([ck, card]) => {
                      if (!card.imsId) return;
                      const item = dcInventoryCache.find(x => x.id === card.imsId);
                      const qty = Number(card.qty) || 1;
                      if (item) {
                        // Aggregated across functions, so the master component list is the right
                        // basis here — no single function's kit edits apply to rental/photo.
                        walkKitUnits(item, qty, dcInventoryCache, dcKitEdits?.[fi]?.[ck], (node, nodeQty) => {
                          markReuse(fi, node.id, node.name, imsField.photos(node)[0], effKitRental(node, null, null), nodeQty);
                        });
                      } else {
                        markReuse(fi, card.imsId, card.imsName, null, 0, qty);
                      }
                    });
                  });
                  const reuseItems = Object.entries(itemFnMap)
                    .filter(([_, m]) => m.fns.size >= 2)
                    .map(([imsId, m]) => {
                      const isSeparate = dcDedupOverrides[imsId] === "separate";
                      const saving = isSeparate ? 0 : m.rental * m.totalQty * (m.fns.size - 1) / m.fns.size;
                      return { imsId, ...m, fnCount: m.fns.size, saving, isSeparate, fnNames: [...m.fns].map(fi => m.fnLabels[fi]).join(", ") };
                    });
                  const totalSaving = reuseItems.reduce((s, r) => s + r.saving, 0);

                  const conflictCount = conflicts.length;
                  const reuseCount = reuseItems.length;

                  // ── WHY SWITCHING FUNCTIONS SEEMED TO DO NOTHING ──
                  // This tab is booking-wide and always has been: a conflict is a clash on a DATE,
                  // and cross-function reuse is by definition a fact about several functions at
                  // once — neither can be scoped to one ceremony. But the sidebar keeps a function
                  // highlighted here (Inventory Status is not in the "All functions" pill list),
                  // so the page looked like it was filtered and simply refusing to update.
                  // Two answers, both needed: say the scope out loud, and mark the rows that DO
                  // belong to the selected function so switching produces visible feedback instead
                  // of apparent deadness. Sorting those rows first is what makes the change
                  // impossible to miss — the list visibly reorders as you move down the sidebar.
                  const activeFi = activeFnIdx || 0;
                  const activeFnName = fns[activeFi]?.fnType || `Function ${activeFi + 1}`;
                  const inActiveFn = (c) => c.fi === activeFi;
                  const sortedConflicts = [...conflicts].sort((a, b) => (inActiveFn(b) ? 1 : 0) - (inActiveFn(a) ? 1 : 0));
                  const sortedReuse = [...reuseItems].sort((a, b) => (b.fns.has(activeFi) ? 1 : 0) - (a.fns.has(activeFi) ? 1 : 0));
                  const activeConflictCount = conflicts.filter(inActiveFn).length;

                  if (conflictCount === 0 && reuseCount === 0) {
                    return (
                      <div style={{display:"flex",justifyContent:"center",padding:"36px 20px"}}>
                        <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,padding:"26px 30px",textAlign:"center",maxWidth:440}}>
                          <style>{DC_CSS}</style>
                          <div aria-hidden="true" style={{width:44,height:44,borderRadius:12,background:GOOD_SOFT,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:20,marginBottom:12}}>✓</div>
                          <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.3}}>Inventory clean</div>
                          <div style={{fontSize:12,color:INK_3,marginTop:5,lineHeight:1.5}}>Every booked item has free stock on its date. No item repeats across functions, so there is nothing to share.</div>
                        </div>
                      </div>
                    );
                  }

                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>

                      {/* ── SCOPE, STATED ──
                          Without this the tab reads as broken: you pick Cocktail, every row still
                          says Wedding, and nothing explains why. */}
                      <div style={{display:"flex",alignItems:"center",gap:9,padding:"9px 13px",borderRadius:11,background:CHIP_BG,border:`1px solid ${CARD_BORDER}`,flexWrap:"wrap"}}>
                        <span aria-hidden="true" style={{fontSize:13}}>🗂️</span>
                        <span style={{fontSize:11.5,color:INK_2}}>
                          <strong style={{color:INK,fontWeight:700}}>Whole booking</strong> — conflicts are date clashes and reuse spans ceremonies, so neither can be filtered to one function.
                        </span>
                        <span style={{marginLeft:"auto",fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 9px",borderRadius:999,background:CARD_BG,border:`1px solid ${CARD_BORDER}`,color:INK_2,whiteSpace:"nowrap"}}>
                          {activeConflictCount > 0 ? `${activeConflictCount} in ${activeFnName}` : `none in ${activeFnName}`}
                        </span>
                      </div>

                      {/* ── SUMMARY BAR, FIRST ──
                          This tab is an exceptions list: everything on it is either a problem or
                          money on the table. It opened straight into rows, so "how bad is it" took
                          counting. Two figures answer that before any row is read. */}
                      <div className="dc2-sum dc2-sum2">
                        {[
                          { label: "Conflicts", value: conflictCount, foot: conflictCount ? "not enough free stock" : "none", tone: conflictCount ? BAD : INK },
                          { label: "Reuse savings", value: `₹${Math.round(totalSaving).toLocaleString("en-IN")}`, foot: reuseCount ? `${reuseCount} item${reuseCount===1?"":"s"} shared` : "nothing shared yet", tone: totalSaving > 0 ? GOOD : INK },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:11,boxShadow:CARD_SHADOW,padding:"9px 13px",minWidth:0}}>
                            <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:INK_2,marginBottom:4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.label}</div>
                            <div style={{fontSize:16.5,fontWeight:700,letterSpacing:-0.4,lineHeight:1.15,color:s.tone,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.value}</div>
                            <div style={{fontSize:10,color:INK_3,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.foot}</div>
                          </div>
                        ))}
                      </div>

                      {/* ── CALENDAR CONFLICTS ── */}
                      {conflictCount > 0 && (
                        <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                          <div aria-hidden="true" style={{width:4,flexShrink:0,background:BAD}} />
                          <div style={{flex:"1 1 auto",minWidth:0}}>
                            <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:`1px solid ${HAIRLINE}`}}>
                              <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:BAD_SOFT}}>⚠</span>
                              <div style={{flex:"1 1 auto",minWidth:0}}>
                                <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>Calendar conflicts</div>
                                <div style={{fontSize:11.5,color:INK_3,marginTop:3}}>Booked on a date where the stock is short.</div>
                              </div>
                              <span style={{flexShrink:0,fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 9px",borderRadius:999,background:BAD_SOFT,color:BAD,whiteSpace:"nowrap",...NUM}}>{conflictCount} item{conflictCount===1?"":"s"}</span>
                            </div>
                            <div className="dc2-grid" style={{padding:"12px 15px 14px"}}>
                              {sortedConflicts.map((c, ci) => {
                                const mine = inActiveFn(c);
                                return (
                                <div key={ci} className="dc2-row" title={mine?undefined:`Belongs to ${c.fnLabel}, not the function selected in the sidebar.`}
                                  style={{borderRadius:12,background:mine?CARD_BG:TILE_BG,border:`1px solid ${mine?INK_3+"55":TILE_BORDER}`,overflow:"hidden",display:"flex"}}>
                                  <div aria-hidden="true" style={{width:3,flexShrink:0,background:c.isShort?BAD:GOLD}} />
                                  <div style={{flex:"1 1 auto",minWidth:0,padding:"10px 12px",display:"flex",gap:10}}>
                                    {c.photo
                                      ? <HoverZoom src={thumbUrl(c.photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(c.photo, 88)} alt="" style={{width:44,height:44,borderRadius:9,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}}/></HoverZoom>
                                      : <div style={{width:44,height:44,borderRadius:9,background:CARD_BG,border:`1px solid ${CARD_BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>📦</div>}
                                    <div style={{flex:"1 1 auto",minWidth:0}}>
                                      <div style={{display:"flex",alignItems:"flex-start",gap:8}}>
                                        <span title={c.name} style={{flex:"1 1 auto",minWidth:0,fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.name}</span>
                                        {/* SHORT and HELD are different problems with different
                                            owners, so they keep different colours rather than being
                                            flattened into one "conflict" badge. */}
                                        <span style={{flexShrink:0,fontSize:9,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 7px",borderRadius:999,whiteSpace:"nowrap",background:c.isShort?BAD_SOFT:GOLD_SOFT,color:c.isShort?BAD:GOLD}}>{c.isShort?(c.outOfStock?"out of stock":"short"):"held"}</span>
                                      </div>
                                      {/* The function name is the field that tells you whether a
                                          row is the one you selected, so on a match it takes full
                                          ink and a dot rather than staying in the quiet grey every
                                          other row uses. */}
                                      <div style={{fontSize:11,color:INK_3,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",display:"flex",alignItems:"center",gap:5,...NUM}}>
                                        {mine && <span aria-hidden="true" style={{width:5,height:5,borderRadius:"50%",background:INK,flexShrink:0}} />}
                                        <span style={{color:mine?INK:INK_3,fontWeight:mine?650:400}}>{c.fnLabel}</span>
                                        <span>· {c.fnDate}</span>
                                      </div>
                                      {c.isShort && (
                                        <div style={{marginTop:6,fontSize:11.5,color:INK_2,...NUM}}>
                                          need <strong style={{color:BAD,fontWeight:700}}>{c.needed}</strong>, only <strong style={{color:INK,fontWeight:700}}>{c.available}</strong> free
                                          {c.outOfStock && <span style={{color:BAD,fontWeight:600}}> — can't be made in production, pick an alternative</span>}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </div>
                                );
                              })}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* ── CROSS-FUNCTION REUSE ── */}
                      {reuseCount > 0 && (
                        <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                          <div aria-hidden="true" style={{width:4,flexShrink:0,background:GOOD}} />
                          <div style={{flex:"1 1 auto",minWidth:0}}>
                            <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:`1px solid ${HAIRLINE}`}}>
                              <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:GOOD_SOFT}}>♻️</span>
                              <div style={{flex:"1 1 auto",minWidth:0}}>
                                <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>Cross-function reuse</div>
                                <div style={{fontSize:11.5,color:INK_3,marginTop:3}}>The same item is booked in more than one ceremony, so it is only charged once.</div>
                              </div>
                              <div style={{textAlign:"right",flexShrink:0}}>
                                <div style={{fontSize:17,fontWeight:750,color:totalSaving>0?GOOD:INK_3,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>₹{Math.round(totalSaving).toLocaleString("en-IN")}</div>
                                <div style={{fontSize:11,color:INK_3,marginTop:2,...NUM}}>saved · {reuseCount} item{reuseCount===1?"":"s"}</div>
                              </div>
                            </div>
                            <div className="dc2-grid" style={{padding:"12px 15px 14px"}}>
                              {sortedReuse.map((r, ri) => (
                                <div key={ri} className="dc2-row" title={r.fns.has(activeFi)?undefined:`Not used in ${activeFnName}.`}
                                  style={{borderRadius:12,background:r.fns.has(activeFi)?CARD_BG:TILE_BG,border:`1px solid ${r.fns.has(activeFi)?INK_3+"55":TILE_BORDER}`,overflow:"hidden",display:"flex"}}>
                                  <div aria-hidden="true" style={{width:3,flexShrink:0,background:r.isSeparate?GOLD:GOOD}} />
                                  <div style={{flex:"1 1 auto",minWidth:0,padding:"10px 12px",display:"flex",flexDirection:"column",gap:8}}>
                                    <div style={{display:"flex",gap:10}}>
                                      {r.photo
                                        ? <HoverZoom src={thumbUrl(r.photo, 320)}><img loading="lazy" decoding="async" src={thumbUrl(r.photo, 88)} alt="" style={{width:44,height:44,borderRadius:9,objectFit:"cover",flexShrink:0,border:`1px solid ${CARD_BORDER}`}}/></HoverZoom>
                                        : <div style={{width:44,height:44,borderRadius:9,background:CARD_BG,border:`1px solid ${CARD_BORDER}`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:16,flexShrink:0}}>📦</div>}
                                      <div style={{flex:"1 1 auto",minWidth:0}}>
                                        <div style={{display:"flex",alignItems:"baseline",gap:6}}>
                                          <span title={r.name} style={{flex:"1 1 auto",minWidth:0,fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.name}</span>
                                          <span style={{flexShrink:0,fontSize:11,fontWeight:700,color:INK_2,...NUM}}>×{r.totalQty}</span>
                                        </div>
                                        <div title={r.fnNames} style={{fontSize:11,color:r.fns.has(activeFi)?INK_2:INK_3,fontWeight:r.fns.has(activeFi)?600:400,marginTop:3,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",display:"flex",alignItems:"center",gap:5}}>
                                          {r.fns.has(activeFi) && <span aria-hidden="true" style={{width:5,height:5,borderRadius:"50%",background:INK,flexShrink:0}} />}
                                          {r.fnNames}
                                        </div>
                                        {/* The money is the reason this row exists, so it is the
                                            biggest thing on it — it used to be a 12px grey sentence
                                            below two other 12px grey sentences. */}
                                        <div style={{marginTop:6,display:"flex",alignItems:"baseline",gap:7,flexWrap:"wrap"}}>
                                          {r.isSeparate ? (
                                            <span style={{fontSize:11.5,color:GOLD,fontWeight:650}}>Blocked separately — no sharing</span>
                                          ) : (
                                            <>
                                              <span style={{fontSize:16,fontWeight:750,color:GOOD,letterSpacing:-0.35,lineHeight:1.1,...NUM}}>₹{Math.round(r.saving).toLocaleString("en-IN")}</span>
                                              <span style={{fontSize:9.5,color:INK_3,letterSpacing:0.5,textTransform:"uppercase",fontWeight:600,...NUM}}>saved · {r.fnCount} fns</span>
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    </div>
                                    <button onClick={()=>setDcDedupOverrides(prev=>({...prev,[r.imsId]: prev[r.imsId]==="separate"?undefined:"separate"}))}
                                      className="dc2-ghost"
                                      title={r.isSeparate ? "Share this item across the functions again and take the saving" : "Block a separate unit per function — no saving, but each function gets its own"}
                                      style={{alignSelf:"flex-start",marginTop:"auto",fontSize:10.5,padding:"4px 10px",borderRadius:999,cursor:"pointer",border:`1px solid ${r.isSeparate?`${GOOD}44`:TILE_BORDER}`,background:r.isSeparate?GOOD_SOFT:"transparent",color:r.isSeparate?GOOD:INK_2,fontWeight:650,letterSpacing:0.3,whiteSpace:"nowrap"}}>
                                      {r.isSeparate?"♻ Share again":"✂ Block separately"}
                                    </button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })() : dcActiveTab === "gyv" ? (() => {
                  // ═══ GYV FIXED & BUFFER COST TAB — reads from shared dcCostRollup ═══
                  const { rental, florals, transport, genset, manpower, truss, buyTotal, produceTotal, truckExtrasCost, base: baseProj, gyvFixed: gyvCost, bufferCost, commissionTotal, grand: grandProj, venueDiscount, dealAmount, fns, hasActuals, actualMandi, actualExpenses, effFlorals, effTransport, baseActual, grandActual, lateChargesTotalAll, projFlorals, effManpower, mpDelta, opsCasualTotal, casualOverAll = 0, smartQuoteActive, smartOrigProfitPct, smartDesiredPct, liveQuote, liveCommissionTotal } = dcCostRollup;
                  const baseCost = hasActuals ? baseActual : baseProj;
                  // Project total = production cost + GYV/buffer + venue commission. Commission used
                  // to be excluded here (a "company-level payout" kept out of "what building this event
                  // costs") and only folded in for profit — but it IS a real cost of doing the deal, so
                  // it now belongs in the headline total the owner watches, not just in profit's math.
                  const grandWithOverheads = (hasActuals ? grandActual : grandProj) + commissionTotal;
                  const fmt = (n) => n > 0 ? "₹" + Math.round(n).toLocaleString("en-IN") : "₹0";
                  const gyvPct = 5;
                  const bufferPct = 3;

                  // Icon split out of the label so it can sit in a tile rather than inline in the
                  // text, and `flag` marks a line that has departed from its projection — an actual
                  // mandi bill, or crew a dept head changed. Those are the only lines on this screen
                  // where a person or a real invoice overrode the system, which is exactly what GOLD
                  // means everywhere else in Deal Check.
                  const rows = [
                    { icon: "📦", label: "Rental",     value: hasActuals ? dcCostRollup.rentalActualAll : rental,
                      note: dcCostRollup.floralsArtificial > 0 ? (hasActuals && actualMandi > 0 ? `artificial flowers ${fmt(dcCostRollup.floralsArtificial)} (own stock) not counted once mandi is logged · projected ${fmt(rental)}` : `incl. artificial flowers ${fmt(dcCostRollup.floralsArtificial)} (own stock)`) : null },
                    { icon: "🏗️", label: "Truss",      value: truss },
                    { icon: "🌸", label: "Florals",    value: effFlorals,
                      flag: actualMandi > 0 ? "actual" : null,
                      note: actualMandi > 0 ? `mandi ${fmt(actualMandi)} (${dcCostRollup.mandiSource === "ops" ? "Ops" : "IMS"}) · projected ${fmt(projFlorals)}` : dcCostRollup.floralsArtificial > 0 ? "real flowers · artificial is under Rental" : null },
                    { icon: "🚚", label: "Transport",  value: effTransport,
                      flag: dcCostRollup.transportSource ? "actual" : null,
                      note: dcCostRollup.transportSource ? `vehicle bills (Ops) · projected ${fmt(transport)}` : null },
                    ...(dcCostRollup.effGenset > 0 ? [{ icon: "⚡", label: "Power", value: dcCostRollup.effGenset,
                      flag: dcCostRollup.gensetSource ? "actual" : null,
                      note: dcCostRollup.gensetSource ? `rental genset (Ops) · projected ${fmt(genset)}` : "gensets, our cost" }] : []),
                    // + Casual Labour paid through Ops (owner 2026-12-27: it is manpower, not an on-site expense)
                    { icon: "👷", label: "Manpower",   value: (mpDelta ? effManpower : manpower) + (casualOverAll || 0),
                      flag: mpDelta ? "adjusted" : null,
                      note: [mpDelta ? `dept heads changed the crew · projected ${fmt(manpower)}` : null, opsCasualTotal > 0 ? `${fmt(opsCasualTotal)} dihari paid through Ops${casualOverAll > 0 ? ` · ${fmt(casualOverAll)} more than the crew` : ""}` : null].filter(Boolean).join(" · ") || null },
                    { icon: "🛒", label: "Buying",     value: buyTotal },
                    { icon: "🏭", label: "Production", value: produceTotal },
                    // items IMS ops added on trucks at dispatch (not in the deal): our cost, not the client's
                    ...(truckExtrasCost > 0 ? [{ icon: "🚛", label: "Added on trucks", value: truckExtrasCost, note: "items ops added at dispatch · not billed" }] : []),
                    ...(actualExpenses > 0 ? [{ icon: "🧾", label: "On-site expenses", value: actualExpenses, flag: "actual", note: "billed on site" }] : []),
                    // Inventory removed, cut or swapped out in the 48 hours before the event still
                    // bills its rental — the Rental row above is always the PLANNED figure, so this is
                    // the add-on that makes the rows sum to the actual total below, instead of falling
                    // short by this amount (QA agent catch, 2026-12-01: baseActual/grandActual started
                    // counting this, but this list never did).
                    ...(lateChargesTotalAll > 0 ? [{ icon: "⏱️", label: "Late changes", value: lateChargesTotalAll, flag: "actual", note: "rental still billed for inventory changed in the last 48 hours" }] : []),
                    // GYV fixed + buffer used to sit in their own "Overheads" card further down —
                    // moved in as ordinary lines here so the whole cost side (production cost AND
                    // overheads) reads as one list summing to one total, same reasoning the rows
                    // above it already follow. Commission is NOT here — it's a payout, not a
                    // production cost, and now lives only in the profitability chips below.
                    { icon: "🏢", label: "GYV fixed", value: gyvCost, note: `${gyvPct}% of base cost` },
                    { icon: "🧯", label: "Buffer",    value: bufferCost, note: `${bufferPct}% of base cost` },
                  ];
                  // projectCost — base cost + GYV + buffer, commission deliberately excluded (see rows
                  // above). This IS dcCostRollup's own grand/grandActual: that field was already
                  // computed as exactly this sum before grandWithOverheads bolted commission on top of
                  // it, so reading it directly here can never drift from the rows' own total.
                  const projectCost = hasActuals ? grandActual : grandProj;

                  // ── ONE QUOTE FIGURE, NOT TWO ──
                  // dealAmount is dcCostRollup's own copy (clientRevenue + agencyFee, same negotiated-
                  // amount override) — read that directly rather than re-deriving it a second time here,
                  // so this and the quote calculator below can never drift against each other.
                  const quote = dealAmount;
                  // grandWithOverheads (Project total) already includes commission above, so this is
                  // simply that figure — kept as its own name because "what profit is measured
                  // against" and "what building this event costs" are conceptually different things
                  // that happen to be numerically equal now that commission counts as both.
                  const internalCostForProfit = grandWithOverheads;
                  const netProfit = quote - internalCostForProfit;
                  const profitPct = quote > 0 ? Math.round((netProfit / quote) * 100) : 0;
                  // Health bands: the thresholds were already in the code, only the palette changes.
                  const health = profitPct >= 20
                    ? { ink: GOOD, soft: GOOD_SOFT, label: "Healthy" }
                    : profitPct >= 10
                      ? { ink: GOLD, soft: GOLD_SOFT, label: "Moderate" }
                      : profitPct >= 0
                        ? { ink: BAD, soft: BAD_SOFT, label: "Low" }
                        : { ink: BAD, soft: BAD_SOFT, label: "Loss" };
                  const overheads = gyvCost + bufferCost;
                  // ── SMART-QUOTE-DRIVEN LIVE FIGURES ──
                  // smartQuoteActive/smartDesiredPct/liveQuote/liveCommissionTotal come straight off
                  // dcCostRollup (computed once, shared with the Commission tab — see its own comment
                  // there) instead of being re-derived here, so the two tabs can't show two different
                  // "live" numbers for the same slider position. Only what's specific to THIS tab's own
                  // display — the tone color and the resulting net profit/margin — is computed locally.
                  const smartTone = smartDesiredPct >= 20 ? GOOD : smartDesiredPct >= 10 ? GOLD : BAD;
                  const liveCommission = liveCommissionTotal;
                  const liveNetProfit = liveQuote - projectCost - liveCommission;
                  const liveProfitPct = liveQuote > 0 ? Math.round((liveNetProfit / liveQuote) * 100) : 0;

                  // ── COLLAPSE STATE, ONE FACTORY ──
                  // Four sections need the same open/toggle pair, and four hand-rolled copies is
                  // four chances to key one wrong or default one differently. State lives in
                  // dcCollapsedFnBlocks — the same store every other collapsible block in Deal
                  // Check uses — so it persists with the deal rather than resetting on every tab
                  // switch. All default open: each section keeps its own total in its header while
                  // collapsed, so folding one away costs nothing, but nothing here should be hidden
                  // until the reader chooses to hide it.
                  const sect = (key) => {
                    const open = dcCollapsedFnBlocks[key] !== undefined ? dcCollapsedFnBlocks[key] : true;
                    return { open, toggle: () => setDcCollapsedFnBlocks(prev => ({ ...prev, [key]: !open })) };
                  };
                  const sBreak  = sect("gyv:breakdown");
                  const sProfit = sect("gyv:profit");
                  const sQuote  = sect("gyv:quote");

                  const SUM_TILE = { background:CARD_BG, border:`1px solid ${CARD_BORDER}`, borderRadius:11, boxShadow:CARD_SHADOW, padding:"9px 13px", minWidth:0 };
                  const EYEBROW = { fontSize:9.5, fontWeight:700, letterSpacing:1, textTransform:"uppercase", color:INK_2, marginBottom:4, whiteSpace:"nowrap", overflow:"hidden", textOverflow:"ellipsis" };
                  const SECT_HEAD = { display:"flex", alignItems:"center", gap:12, padding:"13px 15px", borderBottom:`1px solid ${HAIRLINE}` };
                  const SECT_TITLE = { fontSize:15.5, fontWeight:700, color:INK, letterSpacing:-0.35, lineHeight:1.2 };
                  const SECT_SUB = { fontSize:11.5, color:INK_3, marginTop:3 };
                  const ICON_TILE = (bg) => ({ display:"inline-flex", alignItems:"center", justifyContent:"center", width:36, height:36, borderRadius:10, flexShrink:0, fontSize:17, lineHeight:1, background:bg });
                  // Defined AFTER SECT_HEAD, not beside the sect() factory above: headStyle reads
                  // SECT_HEAD, and a const referenced before its declaration line has executed is a
                  // temporal-dead-zone throw. It happened to work up there because it is only ever
                  // called from JSX — i.e. after every const has initialised — but that is a
                  // property of where it is called from, not of the code, and the next caller would
                  // not know that. The chevron sits here too: it is the only affordance saying a
                  // header is clickable, so it is built once rather than retyped per section.
                  const chev = (open) => (
                    <span aria-hidden="true" style={{fontSize:11,color:INK_3,flexShrink:0,display:"inline-block",transform:open?"rotate(90deg)":"none",transition:"transform 0.16s ease"}}>▸</span>
                  );
                  const headStyle = (open) => ({ ...SECT_HEAD, borderBottom: open ? SECT_HEAD.borderBottom : "none" });

                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>

                      {/* ── THE FOUR NUMBERS THIS SCREEN EXISTS FOR ──
                          They were previously the last line of four separate panels, so answering
                          "what is the margin" meant scrolling to the bottom of the page. */}
                      <div className="dc2-sum">
                        {[
                          { label: "Base cost", value: fmt(baseCost), foot: "before GYV and buffer" },
                          { label: `Overheads · ${gyvPct}% + ${bufferPct}%`, value: fmt(overheads), foot: "GYV fixed + buffer" },
                          { label: "Project total", value: fmt(grandWithOverheads), foot: "what the deal costs us" },
                          { label: "Net profit", value: `${netProfit < 0 ? "−" : ""}${fmt(Math.abs(netProfit))}`, foot: `${health.label} · ${profitPct}% margin`, tone: health.ink },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={SUM_TILE}>
                            <div style={EYEBROW}>{s.label}</div>
                            <div style={{fontSize:16.5,fontWeight:700,letterSpacing:-0.4,lineHeight:1.15,color:s.tone||INK,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.value}</div>
                            <div style={{fontSize:10,color:INK_3,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.foot}</div>
                          </div>
                        ))}
                      </div>

                      {/* ── COST BREAKDOWN ──
                          Deliberately NOT a card grid. This is an ordered list of amounts that sum
                          to a total, and a total only reads as a total when its parts sit in one
                          column above it. Cards would scatter eight figures across three columns
                          and break the one relationship that matters here. */}
                      <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                        <div aria-hidden="true" style={{width:4,flexShrink:0,background:"#6F63A8"}} />
                        <div style={{flex:"1 1 auto",minWidth:0}}>
                          {/* Collapsible: the eight cost lines are the longest block on this tab,
                              and once you have read them the figure you keep coming back for is the
                              base cost — which stays in the header while collapsed, so folding it
                              away costs you nothing. Keyed in dcCollapsedFnBlocks like every other
                              collapsible block in Deal Check, so the state persists with the deal
                              rather than resetting on every tab switch. Open by default: this is
                              the section the tab is named after. */}
                          <div onClick={sBreak.toggle} className="dc2-hd" style={headStyle(sBreak.open)}>
                            <span aria-hidden="true" style={ICON_TILE("#EBE8F4")}>💰</span>
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div style={SECT_TITLE}>Project cost breakdown</div>
                              <div style={SECT_SUB}>What the booking costs Ambria, GYV and buffer included — commission excluded (see profitability below). {rows.length} line{rows.length===1?"":"s"}.</div>
                            </div>
                            <div style={{textAlign:"right",flexShrink:0}}>
                              <div style={{fontSize:17,fontWeight:750,color:INK,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>{fmt(projectCost)}</div>
                              <div style={{fontSize:11,color:INK_3,marginTop:2}}>project cost</div>
                            </div>
                            {chev(sBreak.open)}
                          </div>
                          {sBreak.open && <div style={{padding:"10px 15px 12px",display:"flex",flexDirection:"column",gap:2}}>
                            {rows.map((r, i) => (
                              <div key={i} className="dc2-hd" style={{display:"flex",alignItems:"center",gap:10,padding:"7px 8px",borderRadius:9,cursor:"default"}}>
                                <span aria-hidden="true" style={{width:24,height:24,borderRadius:7,flexShrink:0,display:"inline-flex",alignItems:"center",justifyContent:"center",fontSize:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`}}>{r.icon}</span>
                                <div style={{flex:"1 1 auto",minWidth:0}}>
                                  <div style={{display:"flex",alignItems:"center",gap:7,flexWrap:"wrap"}}>
                                    <span style={{fontSize:12.5,fontWeight:600,color:INK,letterSpacing:-0.1}}>{r.label}</span>
                                    {r.flag && (
                                      <span title={r.note || undefined} style={{fontSize:9,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"2px 7px",borderRadius:999,background:GOLD_SOFT,color:GOLD,border:`1px solid ${GOLD}33`,whiteSpace:"nowrap",cursor:"help"}}>{r.flag}</span>
                                    )}
                                  </div>
                                  {r.note && <div style={{fontSize:10.5,color:INK_3,marginTop:2,...NUM}}>{r.note}</div>}
                                </div>
                                <span style={{flexShrink:0,fontSize:13,fontWeight:650,color:r.value>0?INK:INK_3,letterSpacing:-0.2,...NUM}}>{fmt(r.value)}</span>
                              </div>
                            ))}
                            <div style={{display:"flex",alignItems:"center",gap:10,padding:"11px 8px 3px",marginTop:4,borderTop:`1px solid ${HAIRLINE}`}}>
                              <span style={{flex:"1 1 auto",fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase"}}>Project cost</span>
                              <span style={{fontSize:15,fontWeight:750,color:INK,letterSpacing:-0.35,...NUM}}>{fmt(projectCost)}</span>
                            </div>
                          </div>}
                        </div>
                      </div>

                      {/* ── PROFITABILITY ── */}
                      <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                        <div aria-hidden="true" style={{width:4,flexShrink:0,background:health.ink}} />
                        <div style={{flex:"1 1 auto",minWidth:0}}>
                          <div onClick={sProfit.toggle} className="dc2-hd" style={headStyle(sProfit.open)}>
                            <span aria-hidden="true" style={ICON_TILE(health.soft)}>📊</span>
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div style={SECT_TITLE}>Net profitability</div>
                              <div style={SECT_SUB}>{smartQuoteActive ? "Live against the smart quote calculator's proposed quote below." : "What is left after the project cost and commission come out of the client quote."}</div>
                            </div>
                            <span style={{flexShrink:0,fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"4px 10px",borderRadius:999,background:health.soft,color:health.ink,whiteSpace:"nowrap",...NUM}}>{health.label} · {profitPct}%</span>
                            {chev(sProfit.open)}
                          </div>
                          {sProfit.open && <div style={{padding:"12px 15px 14px",display:"flex",flexDirection:"column",gap:12}}>
                            {/* Exactly 4 chips, always — Commission used to live in its own
                                "Overheads" card; it's a payout against the quote, not a production
                                cost, so it belongs here instead. Client Quote and Commission track
                                the smart quote calculator below when it's engaged (same one-way
                                "quote moved, so commission follows" step, not fed back into its own
                                solve); Internal Cost is what building the event actually costs
                                Ambria and never moves with it. Fixed-venue discount (when any) is
                                folded into the Client Quote chip's own footnote instead of a 5th
                                chip — it's already netted into that figure either way. */}
                            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
                              {[
                                { k: "Client quote", sub: smartQuoteActive ? `at ${smartDesiredPct}% margin` : (venueDiscount > 0 ? `after −${fmt(venueDiscount)} venue discount` : (Number(cli?.negotiatedAmount) > 0 ? "negotiated" : "from Build screen")), v: fmt(liveQuote), tone: smartQuoteActive ? smartTone : INK },
                                { k: "Internal cost", sub: "base + GYV + buffer, no commission", v: fmt(projectCost), tone: INK },
                                { k: "Commission", sub: smartQuoteActive ? "scaled with the quote above" : "set per venue in IMS", v: fmt(liveCommission), tone: INK },
                                { k: "Net profit", sub: `${liveProfitPct}% margin`, v: `${liveNetProfit < 0 ? "−" : ""}${fmt(Math.abs(liveNetProfit))}`, tone: smartQuoteActive ? smartTone : health.ink },
                              ].map(x => (
                                <div key={x.k} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,padding:"10px 12px"}}>
                                  <div style={{fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase"}}>{x.k}</div>
                                  <div style={{fontSize:17,fontWeight:750,color:x.tone,letterSpacing:-0.45,lineHeight:1.1,marginTop:6,...NUM}}>{x.v}</div>
                                  <div style={{fontSize:10,color:INK_3,marginTop:3}}>{x.sub}</div>
                                </div>
                              ))}
                            </div>
                            {/* The bar is the only thing on this tab that shows margin as a
                                magnitude rather than a number — worth keeping, but it needs to say
                                what full width MEANS, which it never did. */}
                            <div>
                              <div style={{height:7,borderRadius:999,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden"}}>
                                <div style={{height:"100%",background:(smartQuoteActive?smartTone:health.ink),width:`${Math.min(100,Math.max(0,liveProfitPct))}%`,transition:"width 0.3s ease"}}/>
                              </div>
                              <div style={{display:"flex",justifyContent:"space-between",gap:10,marginTop:7,fontSize:11,color:INK_3,flexWrap:"wrap",...NUM}}>
                                <span>Most a salesperson can discount before this deal stops making money: <strong style={{color:health.ink,fontWeight:700}}>{Math.max(0, profitPct)}%</strong></span>
                                <span>Bar is margin against a 100% scale</span>
                              </div>
                            </div>
                          </div>}
                        </div>
                      </div>

                      {/* ═══ Smart Quote Calculator — salesperson adjusts margin to get revised quote ═══
                          Booked deals only: the quote is negotiated and the sale is done, so there is
                          nothing left to pick a margin FOR — this stays for ongoing deals, where it's
                          still a live "what should I quote" tool. */}
                      {!isSold && (()=>{
                        // origProfitPct/desiredPct/rev come straight off dcCostRollup (as
                        // smartOrigProfitPct/smartDesiredPct/smartTone) — the same shared fields the
                        // Net profitability chips further up and the Commission tab both read, so this
                        // calculator can't show a different "live" number than either of them.
                        const internalCost = internalCostForProfit;
                        const origQuote = quote;
                        const origProfitPct = smartOrigProfitPct;
                        const desiredPct = smartDesiredPct;
                        // At "actual" (calculator untouched), show the real quote — not a value
                        // rebuilt from origProfitPct. origProfitPct is origQuote's margin ROUNDED to
                        // a whole percent (e.g. 30.75% → 31%), and inverting that rounded percent back
                        // into a quote does not round-trip to origQuote: internalCost / (1-0.31) is a
                        // few thousand rupees higher than the ₹816,755 that actually produces a 30.75%
                        // margin. Only once the user picks an ACTUAL desired margin should this invert
                        // the formula — that's the deliberate "what quote hits this round number"
                        // question the calculator exists to answer, not a math error.
                        // liveQuote, not a separately-hoisted "smartRevisedQuote": this card only ever
                        // renders while !isSold (see the guard above), so smartQuoteActive reduces to
                        // exactly "dcDesiredMargin !== null" here — the same condition this used to
                        // gate on directly — making liveQuote identical to what this card needs.
                        const revisedQuote = liveQuote;
                        const discount = origQuote - revisedQuote;
                        const discountPct = origQuote > 0 ? Math.round((discount / origQuote) * 100) : 0;
                        const rev = smartTone;
                        const revSoft = desiredPct >= 20 ? GOOD_SOFT : desiredPct >= 10 ? GOLD_SOFT : BAD_SOFT;
                        const presets = [5, 10, 15, 20, 25, 30];
                        return (
                          <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                            <div aria-hidden="true" style={{width:4,flexShrink:0,background:rev}} />
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div onClick={sQuote.toggle} className="dc2-hd" style={headStyle(sQuote.open)}>
                                <span aria-hidden="true" style={ICON_TILE(revSoft)}>🧮</span>
                                <div style={{flex:"1 1 auto",minWidth:0}}>
                                  <div style={SECT_TITLE}>Smart quote calculator</div>
                                  <div style={SECT_SUB}>Pick the margin you want to hold and see what the client would have to be quoted.</div>
                                </div>
                                {/* The live margin stays visible while collapsed — it is the one
                                    figure this section exists to set, and hiding it would make the
                                    fold lose information rather than merely save space. */}
                                <span style={{flexShrink:0,fontSize:15,fontWeight:750,color:rev,letterSpacing:-0.4,...NUM}}>{desiredPct}%</span>
                                {chev(sQuote.open)}
                              </div>
                              {sQuote.open && <div style={{padding:"12px 15px 14px",display:"flex",flexDirection:"column",gap:12}}>
                                <div style={{display:"flex",gap:6,flexWrap:"wrap",alignItems:"center"}}>
                                  {presets.map(p => {
                                    const on = desiredPct === p;
                                    return (
                                      <button key={p} onClick={()=>setDcDesiredMargin(p)} className="dc2-ghost"
                                        style={{padding:"5px 12px",borderRadius:999,cursor:"pointer",border:`1px solid ${on?INK:TILE_BORDER}`,background:on?INK:"transparent",color:on?"#FFFFFF":INK_2,fontSize:11.5,fontWeight:on?700:600,...NUM}}>{p}%</button>
                                    );
                                  })}
                                  {dcDesiredMargin !== null && (
                                    <button onClick={()=>setDcDesiredMargin(null)} className="dc2-ghost"
                                      style={{marginLeft:"auto",padding:"5px 11px",borderRadius:999,border:`1px solid ${TILE_BORDER}`,background:"transparent",color:INK_3,fontSize:11,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>↺ Back to actual</button>
                                  )}
                                </div>
                                <div style={{display:"flex",alignItems:"center",gap:12}}>
                                  <span style={{fontSize:10.5,fontWeight:700,color:INK_2,letterSpacing:0.8,textTransform:"uppercase",whiteSpace:"nowrap"}}>Margin</span>
                                  {/* Used to cap at origProfitPct + 5 — with a 10% original margin
                                      that maxed out at 15%, silently below every preset pill past
                                      "15%" even though clicking one worked fine. The slider's own
                                      ceiling now matches the presets/manual field (60%, the same
                                      hard cap this already enforced further down). */}
                                  <input type="range" min={0} max={60} value={desiredPct} onChange={e=>setDcDesiredMargin(Number(e.target.value))} style={{flex:1,accentColor:rev}} />
                                  <NumField value={desiredPct} min={-100} allowDecimal={false}
                                    onCommit={(v)=>setDcDesiredMargin(Math.max(-100, Math.min(200, Math.round(v))))}
                                    style={{width:60,fontSize:15,fontWeight:750,color:rev,textAlign:"right",padding:"4px 6px",borderRadius:8,border:`1px solid ${TILE_BORDER}`,background:TILE_BG,...NUM}}/>
                                  <span style={{fontSize:19,fontWeight:750,color:rev,letterSpacing:-0.5,...NUM}}>%</span>
                                </div>
                                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:12}}>
                                  {[
                                    { k: "Internal cost", sub: "fixed", v: fmt(internalCost), tone: INK },
                                    { k: "Original quote", sub: origProfitPct + "% margin", v: fmt(origQuote), tone: INK },
                                    { k: `Revised at ${desiredPct}%`, sub: discount === 0 ? "same as original" : (discount > 0 ? `−${fmt(Math.abs(discount))} (${Math.abs(discountPct)}%) discount` : `+${fmt(Math.abs(discount))} (${Math.abs(discountPct)}%) increase`), v: fmt(revisedQuote), tone: rev },
                                  ].map(x => (
                                    <div key={x.k} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,padding:"10px 12px"}}>
                                      <div style={{fontSize:10.5,fontWeight:700,color:INK,letterSpacing:0.8,textTransform:"uppercase",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{x.k}</div>
                                      <div style={{fontSize:17,fontWeight:750,color:x.tone,letterSpacing:-0.45,lineHeight:1.1,marginTop:6,...NUM}}>{x.v}</div>
                                      <div style={{fontSize:10,color:INK_3,marginTop:3,...NUM}}>{x.sub}</div>
                                    </div>
                                  ))}
                                </div>
                                {desiredPct < 0 ? (
                                  <div style={{padding:"9px 12px",borderRadius:10,background:BAD_SOFT,border:`1px solid ${BAD}33`,fontSize:11.5,color:BAD,fontWeight:650}}>🚨 Loss-making — the quote is below what the deal costs us.</div>
                                ) : desiredPct < 5 ? (
                                  <div style={{padding:"9px 12px",borderRadius:10,background:BAD_SOFT,border:`1px solid ${BAD}33`,fontSize:11.5,color:BAD,fontWeight:650}}>⚠ Very low margin — this may not cover operational risk.</div>
                                ) : null}
                              </div>}
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })() : dcActiveTab === "pl" ? (() => {
                  // ═══ P&L TAB — planned vs. actual cost & margin, by department ═══
                  // Income/planned cost = dcCostRollup.dept (same split "Dept Income" already
                  // shows — a department's income IS its allocated share of project cost here,
                  // not a separate quoted price). Actual cost = dcCostRollup.deptActual, built
                  // the exact same way the GYV tab's own deal-wide actuals overlay is (real mandi
                  // bill replaces projected florals, a dept head's edited crew replaces planned
                  // manpower, on-site expenses add on top, and inventory removed/cut/swapped out
                  // in the 48 hours before the event still bills its rental — lib/ims/lateChanges,
                  // owner ask 2026-11-28) — just kept per department instead of collapsed into one
                  // number.
                  // Floral's artificial flowers shown under Inventory rental, not Florals (QA RC-299) - only here, for the lines: the
                  // department buckets IMS reads are unchanged, and so is every total. The artificial stays in the actual rental once
                  // mandi is logged too (owner 2026-12-27: "artificial ka alg mat dikha add krke dikha" - IMS's Inventory blocked has it);
                  // then the Floral actual's florals are the mandi alone, so only the rental (and the total) gain it.
                  const plArt = Number(dcCostRollup.floralsArtificial) || 0; // not rounded here, so Inventory rental lands on the Inventory pill's rupee
                  const plShift = (b, isActual) => (!b || !plArt) ? b
                    : (isActual && (dcCostRollup.actualMandi || 0) > 0)
                      ? { ...b, rental: (Number(b.rental) || 0) + plArt, total: (Number(b.total) || 0) + plArt }
                      : { ...b, florals: Math.max(0, (Number(b.florals) || 0) - plArt), rental: (Number(b.rental) || 0) + plArt };
                  // Planned = Build's figures, each department as the Studio plan has it (owner 2026-12-27: "in planned column show the
                  // data from build and in actuals show the data from ims"); Actual = each line as IMS Planning has it (deptActual, below).
                  const plBase = dcCostRollup.dept || {};
                  const plDept = plBase.Floral ? { ...plBase, Floral: plShift(plBase.Floral, false) } : plBase;
                  const plActual = dcCostRollup.deptActual?.Floral ? { ...dcCostRollup.deptActual, Floral: plShift(dcCostRollup.deptActual.Floral, true) } : (dcCostRollup.deptActual || {});
                  const plDepts = dcCostRollup.DEPTS || [];
                  const fmt = (n) => n < 0 ? "−₹" + Math.round(Math.abs(n)).toLocaleString("en-IN") : "₹" + Math.round(n).toLocaleString("en-IN");
                  const pctStr = (n) => (n < 0 ? "−" : "") + (Math.abs(Math.round(n * 10) / 10)).toFixed(1) + "%";
                  const deltaTone = (d) => d > 0 ? BAD : d < 0 ? GOOD : INK_3;

                  const dcDealAmount = dcCostRollup.dealAmount || 0; // what the client is actually billed
                  // The split's own denominator is Σ dept[d].total, NOT dcCostRollup.base — the two
                  // can disagree by a few rupees (a bundle-discounted kit's own share can go
                  // negative and gets dropped rather than subtracted, see addD/kitOwnShare above),
                  // and dividing by the wrong one meant department income shares didn't actually
                  // sum back to the deal amount. Dividing by the departments' own sum guarantees
                  // Σ incomeOf(d) === dcDealAmount exactly, whatever that drift is upstream.
                  const plannedTotalAll = plDepts.reduce((s, d) => s + (plDept[d]?.total || 0), 0);
                  // Each department's income is a revenue SHARE — dealAmount split by planned-cost
                  // share, the same proportional-split logic this file already uses for shared
                  // labour/supervisors (deptDirectMap, above). GYV fixed, buffer and commission are
                  // deliberately left out of the split (same reasoning as the GYV tab's own "commission
                  // isn't a department's production cost") — they're company-level, not any one
                  // department's to earn or spend against.
                  const incomeOf = (d) => plannedTotalAll > 0 ? dcDealAmount * ((plDept[d]?.total || 0) / plannedTotalAll) : 0;
                  const rows = plDepts
                    .map((d) => ({ d, planned: plDept[d]?.total || 0, income: incomeOf(d), actual: plActual[d] }))
                    // A department with $0 planned cost but a real on-site expense or crew row (e.g.
                    // an unplanned truck a dept head still logged a bill for) must still show up, or
                    // its actual cost silently vanishes from this tab while the GYV tab still counts it.
                    // A Planning crew on a department the Studio plan left at ₹0 is billed deal-wide too (mpDelta), so it shows here.
                    .filter((r) => r.planned > 0 || r.actual?.hasActuals || (r.actual?.manpower || 0) > 0 || (r.actual?.truckExtras || 0) > 0);
                  const totIncome = rows.reduce((s, r) => s + r.income, 0);
                  // One cost line per category, pooled across every department (lib/studio/plCostHow plCostLines - owner 2026-12-28, P&L
                  // note): Inventory rental = IMS's Inventory blocked (truss / fabric / production / bought items folded in) Build vs IMS
                  // Planning, Ops Purchase bills standing in for the bought items once logged; florals / transport / power IMS Planning vs
                  // the Ops bills; Manpower split into in-house (Planning, no Ops) and vendor (Planning vs Ops Casual Labour); on-site
                  // expenses IMS typed vs those + Ops bills. A line with no Ops bill yet reads "—" and the totals use its planned figure.
                  const plCtx = { depts: rows.map(({ d }) => d), plDept, plActual, opsRows: dcOpsExpenses || [], artificial: dcCostRollup.floralsArtificial || 0,
                    ops: { mandi: dcCostRollup.opsMandiTotal || 0, conveyance: dcCostRollup.opsConveyanceTotal || 0, genset: dcCostRollup.opsGensetTotal || 0 }, fmt };
                  const catTotals = plCostLines(plCtx);
                  const totPlanned = catTotals.reduce((s, r) => s + r.planned, 0);
                  const totActual = catTotals.reduce((s, r) => s + r.forTotal, 0);
                  const anyActuals = rows.some((r) => r.actual?.hasActuals);
                  const pendingCount = rows.filter((r) => !r.actual?.hasActuals).length;
                  const projMargin = totIncome > 0 ? ((totIncome - totPlanned) / totIncome) * 100 : 0;
                  const finalMargin = totIncome > 0 ? ((totIncome - totActual) / totIncome) * 100 : 0;

                  // ── NET PROFITABILITY (deal-wide, not the department income-share view above) ──
                  // What the owner actually asks after an event: what did the deal clear against
                  // real cost, not the projection. Reads the same deal-wide fields the GYV & Buffer
                  // tab's own "Net profitability" card does (dcCostRollup.grand/grandActual/
                  // commissionTotal/dealAmount) rather than the plDept/plActual rollup above — GYV
                  // fixed and buffer are company-level overhead, never split to a department, so
                  // they're invisible to that rollup.
                  // Planning's figures only (plGrandPlanned / plGrandActual): with nothing logged yet the actual is Planning's, not Build's projection.
                  const { plGrandPlanned: projInternalCost, plGrandActual: actualInternalCost, hasActuals: dealHasActuals, commissionTotal, venueDiscount } = dcCostRollup;
                  const netProfitActual = dcDealAmount - commissionTotal - actualInternalCost;
                  const profitPctActual = dcDealAmount > 0 ? Math.round((netProfitActual / dcDealAmount) * 100) : 0;
                  const health2 = profitPctActual >= 20
                    ? { ink: GOOD, soft: GOOD_SOFT, label: "Healthy" }
                    : profitPctActual >= 10
                      ? { ink: GOLD, soft: GOLD_SOFT, label: "Moderate" }
                      : profitPctActual >= 0
                        ? { ink: BAD, soft: BAD_SOFT, label: "Low" }
                        : { ink: BAD, soft: BAD_SOFT, label: "Loss" };

                  const SUM_TILE = { background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 11, boxShadow: CARD_SHADOW, padding: "9px 13px", minWidth: 0 };
                  const EYEBROW = { fontSize: 9.5, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: INK_2, marginBottom: 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };
                  const lateKindLabel = { removed: { text: "Removed", ink: BAD, soft: BAD_SOFT }, swapped: { text: "Swapped out", ink: GOLD, soft: GOLD_SOFT }, cut: { text: "Qty cut", ink: INK_2, soft: CHIP_BG } };
                  const lateWhen = (at) => at ? new Date(at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";
                  const totDelta = totActual - totPlanned;
                  const allLateCharges = rows.flatMap(({ d }) => (plActual[d]?.lateCharges || []).filter((r) => (Number(r.total) || 0) > 0).map((r) => ({ ...r, dept: d })));
                  const allExpenses = rows.flatMap(({ d }) => (plActual[d]?.expenses || []).filter((e) => (Number(e.amount) || 0) > 0).map((e) => ({ ...e, dept: d })));
                  const breakdownKey = "pl:breakdown";
                  const breakdownOpen = dcCollapsedFnBlocks[breakdownKey] !== undefined ? dcCollapsedFnBlocks[breakdownKey] : true;
                  const toggleBreakdown = () => setDcCollapsedFnBlocks((prev) => ({ ...prev, [breakdownKey]: !breakdownOpen }));
                  const lateKey = "pl:latecharges";
                  const lateOpen = dcCollapsedFnBlocks[lateKey] !== undefined ? dcCollapsedFnBlocks[lateKey] : true;
                  const toggleLate = () => setDcCollapsedFnBlocks((prev) => ({ ...prev, [lateKey]: !lateOpen }));
                  // On-site expenses list: closed by default (owner 2026-12-22), header keeps the count + total.
                  const expKey = "pl:onsiteexp";
                  const expOpen = dcCollapsedFnBlocks[expKey] === true;
                  const toggleExp = () => setDcCollapsedFnBlocks((prev) => ({ ...prev, [expKey]: !expOpen }));
                  const expTotal = allExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
                  // Actually spent per department - the same figure IMS Planning's Dept Ops "Actual cost" card shows (spentByDept).
                  const spentAll = dcCostRollup.spentByDept || {};
                  const spentRows = plDepts.map((d) => ({ d, s: spentAll[d] })).filter((r) => r.s && (r.s.logged || (plDept[r.d]?.total || 0) > 0));
                  const spentTotal = spentRows.reduce((t, r) => t + (r.s.logged ? r.s.total : 0), 0);
                  const spentLogged = spentRows.filter((r) => r.s.logged).length;
                  const spentKey = "pl:spent";
                  const spentOpen = dcCollapsedFnBlocks[spentKey] !== undefined ? dcCollapsedFnBlocks[spentKey] : true;
                  const toggleSpent = () => setDcCollapsedFnBlocks((prev) => ({ ...prev, [spentKey]: !spentOpen }));
                  const SPENT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };
                  const profitKey = "pl:profit";
                  const profitOpen = dcCollapsedFnBlocks[profitKey] !== undefined ? dcCollapsedFnBlocks[profitKey] : true;
                  const toggleProfit = () => setDcCollapsedFnBlocks((prev) => ({ ...prev, [profitKey]: !profitOpen }));

                  return (
                    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                      <style>{DC_CSS}</style>

                      <div className="dc2-sum">
                        {[
                          { label: "Deal amount", value: fmt(dcDealAmount), foot: "sum of department income shares" },
                          { label: "Planned cost", value: fmt(totPlanned), foot: `${pctStr(projMargin)} projected margin` },
                          { label: "Actual cost", value: fmt(totActual), foot: anyActuals ? `${pendingCount} dept${pendingCount === 1 ? "" : "s"} nothing logged yet` : "nothing logged yet" },
                          { label: "Margin · projected → final", value: pctStr(finalMargin), foot: `planned ${pctStr(projMargin)}`, tone: deltaTone(totDelta) },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={SUM_TILE}>
                            <div style={EYEBROW}>{s.label}</div>
                            <div style={{ fontSize: 16.5, fontWeight: 700, letterSpacing: -0.4, lineHeight: 1.15, color: s.tone || INK, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", ...NUM }}>{s.value}</div>
                            <div style={{ fontSize: 10, color: INK_3, marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.foot}</div>
                          </div>
                        ))}
                      </div>

                      {!anyActuals && (
                        <div className="dc2-card" style={{ background: GOLD_SOFT, border: `1px solid ${GOLD}33`, borderRadius: 12, padding: "11px 14px", fontSize: 12, color: GOLD, fontWeight: 600 }}>
                          Nothing logged yet - lines waiting for an Ambria Ops bill show "—" and count their planned figure
                        </div>
                      )}

                      {/* ── PROJECT COST BREAKDOWN ── Same card the GYV & Buffer tab shows (one flat
                          list of cost lines, icon tile + label, left accent stripe, collapsible), just
                          with Planned/Actual/Δ instead of one value — department detail lives in the
                          per-department "Dept income" view, not duplicated here as its own set of cards. */}
                      <div className="dc2-card" style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 14, boxShadow: CARD_SHADOW, overflow: "hidden", display: "flex" }}>
                        <div aria-hidden="true" style={{ width: 4, flexShrink: 0, background: "#6F63A8" }} />
                        <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                          <div onClick={toggleBreakdown} className="dc2-hd" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 15px", cursor: "pointer", borderBottom: breakdownOpen ? `1px solid ${HAIRLINE}` : "none" }}>
                            <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 10, flexShrink: 0, fontSize: 17, lineHeight: 1, background: "#EBE8F4" }}>💰</span>
                            <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                              <div style={{ fontSize: 15.5, fontWeight: 700, color: INK, letterSpacing: -0.35, lineHeight: 1.2 }}>Project cost breakdown</div>
                              <div style={{ fontSize: 11.5, color: INK_3, marginTop: 3 }}>Build or IMS Planning vs IMS Planning or Ops bills - open "how" on a line</div>
                            </div>
                            <div style={{ textAlign: "right", flexShrink: 0 }}>
                              <div style={{ fontSize: 17, fontWeight: 750, color: INK, letterSpacing: -0.45, lineHeight: 1.1, ...NUM }}>{fmt(totActual)}</div>
                              <div style={{ fontSize: 11, color: INK_3, marginTop: 2 }}>actual</div>
                            </div>
                            <span aria-hidden="true" style={{ fontSize: 11, color: INK_3, flexShrink: 0, display: "inline-block", transform: breakdownOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>
                          </div>
                          {breakdownOpen && <div style={{ padding: "10px 15px 12px", display: "flex", flexDirection: "column", gap: 2 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 92px 92px 76px", gap: 8, fontSize: 10, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 8px 4px" }}>
                              <span>Cost line</span><span style={{ textAlign: "right" }}>Planned</span><span style={{ textAlign: "right" }}>Actual</span><span style={{ textAlign: "right" }}>Δ</span>
                            </div>
                            {catTotals.map((r) => {
                              // "how" under each line: where planned and actual come from, split by department, and the Ops bills
                              // behind it (lib/studio/plCostHow; owner 2026-12-22). Closed by default, remembered like the card itself.
                              const howKey = `pl:how:${r.key}`;
                              const howOpen = dcCollapsedFnBlocks[howKey] === true;
                              const toggleHow = (e) => { e.stopPropagation(); setDcCollapsedFnBlocks((prev) => ({ ...prev, [howKey]: !howOpen })); };
                              return (
                              <Fragment key={r.key}>
                              <div className="dc2-row" style={{ display: "grid", gridTemplateColumns: "1fr 92px 92px 76px", gap: 8, padding: "7px 8px", borderRadius: 9, alignItems: "center" }}>
                                <span style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                                  <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, background: TILE_BG, border: `1px solid ${TILE_BORDER}` }}>{r.icon}</span>
                                  <span style={{ fontSize: 12.5, fontWeight: 600, color: INK, letterSpacing: -0.1 }}>{r.label}</span>
                                  <button type="button" onClick={toggleHow} aria-expanded={howOpen} title={howOpen ? "Hide how this cost is worked out" : "Show how this cost is worked out"}
                                    className="dc2-how" style={{ flexShrink: 0, display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 8px", borderRadius: 999, border: `1px solid ${howOpen ? "#6F63A8" : TILE_BORDER}`, background: howOpen ? "#EBE8F4" : "transparent", color: "#6F63A8", fontSize: 10.5, fontWeight: 700, cursor: "pointer", lineHeight: 1.4 }}>
                                    <span aria-hidden="true" style={{ display: "inline-block", fontSize: 8, transform: howOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>how
                                  </button>
                                </span>
                                <span style={{ textAlign: "right", fontSize: 13, fontWeight: 600, color: INK, ...NUM }}>{fmt(r.planned)}</span>
                                <span style={{ textAlign: "right", fontSize: 13, fontWeight: 650, color: r.actual == null ? INK_3 : INK, ...NUM }} title={r.actual == null ? "No Ops bill yet - the total uses the planned figure" : undefined}>{r.actual == null ? "—" : fmt(r.actual)}</span>
                                <span style={{ textAlign: "right", fontSize: 13, fontWeight: 650, color: Math.round(r.delta) === 0 ? INK_3 : deltaTone(r.delta), ...NUM }}>{Math.round(r.delta) === 0 ? "—" : (r.delta > 0 ? "+" : "−") + fmt(Math.abs(r.delta)).replace("₹", "")}</span>
                              </div>
                              {howOpen && <PLCostHow fmt={fmt} how={plCostHow(r.key, plCtx)} />}
                              </Fragment>
                              );
                            })}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 92px 92px 76px", gap: 8, padding: "11px 8px 3px", marginTop: 4, borderTop: `1px solid ${HAIRLINE}` }}>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: INK, letterSpacing: 0.8, textTransform: "uppercase" }}>Project cost</span>
                              <span style={{ textAlign: "right", fontSize: 14, fontWeight: 750, color: INK, ...NUM }}>{fmt(totPlanned)}</span>
                              <span style={{ textAlign: "right", fontSize: 14, fontWeight: 750, color: INK, ...NUM }}>{fmt(totActual)}</span>
                              <span style={{ textAlign: "right", fontSize: 14, fontWeight: 750, color: Math.round(totDelta) === 0 ? INK_3 : deltaTone(totDelta), ...NUM }}>{Math.round(totDelta) === 0 ? "—" : (totDelta > 0 ? "+" : "−") + fmt(Math.abs(totDelta)).replace("₹", "")}</span>
                            </div>
                            {allLateCharges.length > 0 && (
                              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${TILE_BORDER}` }}>
                                <div onClick={toggleLate} style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", marginBottom: lateOpen ? 6 : 0 }}>
                                  <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, flex: "1 1 auto" }}>Changed in the 48 hours before the event · still billed ({allLateCharges.length})</span>
                                  <span aria-hidden="true" style={{ fontSize: 10, color: INK_3, flexShrink: 0, display: "inline-block", transform: lateOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>
                                </div>
                                {lateOpen && allLateCharges.map((r, ri) => {
                                  const lk = lateKindLabel[r.kind] || lateKindLabel.removed;
                                  const sub = [r.dept, r.fn, lateWhen(r.at), r.by].filter(Boolean).join(" · ");
                                  return (
                                    <div key={ri} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 9px", borderRadius: 8, background: TILE_BG, fontSize: 12, marginTop: ri ? 4 : 0 }}>
                                      <span style={{ display: "flex", flexDirection: "column", gap: 2, minWidth: 0 }}>
                                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                          <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", padding: "2px 6px", borderRadius: 999, background: lk.soft, color: lk.ink, flexShrink: 0 }}>{lk.text}</span>
                                          <span style={{ color: INK_2, fontWeight: 600 }}>{r.kind === "swapped" ? `${r.name} → ${r.swappedFor}` : r.kind === "cut" ? `${r.name} · ${r.from} → ${r.to}` : `${r.name} · ×${r.qty}`}</span>
                                        </span>
                                        {sub && <span style={{ fontSize: 10.5, color: INK_3 }}>{sub}</span>}
                                      </span>
                                      <span style={{ fontWeight: 650, flexShrink: 0, ...NUM }} title={`${r.qty} × ${fmt(r.rate)}`}>{fmt(r.total)}</span>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                            {allExpenses.length > 0 && (
                              <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px dashed ${TILE_BORDER}` }}>
                                <button type="button" onClick={toggleExp} aria-expanded={expOpen} style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: 0, border: "none", background: "transparent", cursor: "pointer", textAlign: "left", font: "inherit", marginBottom: expOpen ? 6 : 0 }}>
                                  <span style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, flex: "1 1 auto" }}>On-site expenses logged ({allExpenses.length})</span>
                                  <span style={{ fontSize: 11, fontWeight: 650, color: INK_2, flexShrink: 0, ...NUM }}>{fmt(expTotal)}</span>
                                  <span aria-hidden="true" style={{ fontSize: 10, color: INK_3, flexShrink: 0, display: "inline-block", transform: expOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>
                                </button>
                                {expOpen && allExpenses.map((e, ei) => (
                                  <div key={ei} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 9px", borderRadius: 8, background: TILE_BG, fontSize: 12, marginTop: ei ? 4 : 0 }}>
                                    <span style={{ color: INK_2 }}>{(e.label || e.category || "Expense")}{e.dept ? ` · ${e.dept}` : ""}{e.loggedDept && e.loggedDept !== e.dept ? ` (logged under ${e.loggedDept})` : ""}</span>
                                    <span style={{ fontWeight: 650, ...NUM }}>{fmt(Number(e.amount) || 0)}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>}
                        </div>
                      </div>

                      {/* ── ACTUALLY SPENT, AS IN PLANNING ── One line per department with the exact figure IMS Planning's Dept Ops
                          "Actual cost" card shows (owner ask 2026-12-21), so the two screens never disagree. Logged spend only; the
                          breakdown above is the full cost. */}
                      {spentRows.length > 0 && (
                      <div className="dc2-card" style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 14, boxShadow: CARD_SHADOW, overflow: "hidden", display: "flex" }}>
                        <div aria-hidden="true" style={{ width: 4, flexShrink: 0, background: "#2563EB" }} />
                        <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                          <div onClick={toggleSpent} className="dc2-hd" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 15px", cursor: "pointer", borderBottom: spentOpen ? `1px solid ${HAIRLINE}` : "none" }}>
                            <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 10, flexShrink: 0, fontSize: 17, lineHeight: 1, background: "#E8EEFC" }}>🧾</span>
                            <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                              <div style={{ fontSize: 15.5, fontWeight: 700, color: INK, letterSpacing: -0.35, lineHeight: 1.2 }}>Actually spent · as in Planning</div>
                              <div style={{ fontSize: 11.5, color: INK_3, marginTop: 3 }}>The same "Actual cost" each department shows in IMS Planning → Dept Ops: Ops expenses, expenses typed there, and the mandi list while Ops has no mandi. Rental, crew, truss and fabric are not in it.</div>
                            </div>
                            <div style={{ textAlign: "right", flexShrink: 0 }}>
                              <div style={{ fontSize: 17, fontWeight: 750, color: spentLogged ? INK : INK_3, letterSpacing: -0.45, lineHeight: 1.1, ...NUM }}>{spentLogged ? fmt(spentTotal) : "—"}</div>
                              <div style={{ fontSize: 11, color: INK_3, marginTop: 2 }}>{spentLogged ? `${spentLogged} of ${spentRows.length} dept${spentRows.length === 1 ? "" : "s"} logged` : "nothing logged yet"}</div>
                            </div>
                            <span aria-hidden="true" style={{ fontSize: 11, color: INK_3, flexShrink: 0, display: "inline-block", transform: spentOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>
                          </div>
                          {spentOpen && <div style={{ padding: "10px 15px 12px", display: "flex", flexDirection: "column", gap: 2 }}>
                            {spentRows.map(({ d, s: sp }) => {
                              const parts = [sp.ops > 0 && `Ops ${fmt(sp.ops)}`, sp.typed > 0 && `typed in Dept Ops ${fmt(sp.typed)}`, sp.mandiList > 0 && `mandi list ${fmt(sp.mandiList)}`].filter(Boolean);
                              return (
                                <div key={d} className="dc2-row" style={{ display: "flex", alignItems: "center", gap: 10, padding: "7px 8px", borderRadius: 9 }}>
                                  <span aria-hidden="true" style={{ width: 24, height: 24, borderRadius: 7, flexShrink: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: 12, background: TILE_BG, border: `1px solid ${TILE_BORDER}` }}>{SPENT_ICON[d] || "🏦"}</span>
                                  <span style={{ flex: "1 1 auto", minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                                    <span style={{ fontSize: 12.5, fontWeight: 600, color: INK, letterSpacing: -0.1 }}>{d}</span>
                                    {parts.length > 1 && <span style={{ fontSize: 10.5, color: INK_3 }}>{parts.join(" + ")}</span>}
                                  </span>
                                  <span style={{ flexShrink: 0, textAlign: "right", fontSize: 13, fontWeight: 650, color: sp.logged ? INK : INK_3, ...NUM }}>{sp.logged ? fmt(sp.total) : "Not logged yet"}</span>
                                </div>
                              );
                            })}
                            <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "11px 8px 3px", marginTop: 4, borderTop: `1px solid ${HAIRLINE}` }}>
                              <span style={{ fontSize: 10.5, fontWeight: 700, color: INK, letterSpacing: 0.8, textTransform: "uppercase" }}>Actually spent</span>
                              <span style={{ fontSize: 14, fontWeight: 750, color: spentLogged ? INK : INK_3, ...NUM }}>{spentLogged ? fmt(spentTotal) : "—"}</span>
                            </div>
                          </div>}
                        </div>
                      </div>
                      )}

                      {/* ── NET PROFITABILITY ── Same card the GYV & Buffer tab shows, set against
                          actual cost instead of the live/smart-quote figure — this tab is a
                          retrospective, not a planning tool, so there's no margin slider here. */}
                      <div className="dc2-card" style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 14, boxShadow: CARD_SHADOW, overflow: "hidden", display: "flex" }}>
                        <div aria-hidden="true" style={{ width: 4, flexShrink: 0, background: health2.ink }} />
                        <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                          <div onClick={toggleProfit} className="dc2-hd" style={{ display: "flex", alignItems: "center", gap: 12, padding: "13px 15px", cursor: "pointer", borderBottom: profitOpen ? `1px solid ${HAIRLINE}` : "none" }}>
                            <span aria-hidden="true" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 36, height: 36, borderRadius: 10, flexShrink: 0, fontSize: 17, lineHeight: 1, background: health2.soft }}>📊</span>
                            <div style={{ flex: "1 1 auto", minWidth: 0 }}>
                              <div style={{ fontSize: 15.5, fontWeight: 700, color: INK, letterSpacing: -0.35, lineHeight: 1.2 }}>Net profitability</div>
                              <div style={{ fontSize: 11.5, color: INK_3, marginTop: 3 }}>What is left after the project cost and commission come out of the client quote — against {dealHasActuals ? "actual" : "planned (no actuals logged yet)"} cost.</div>
                            </div>
                            <span style={{ flexShrink: 0, fontSize: 10, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", padding: "4px 10px", borderRadius: 999, background: health2.soft, color: health2.ink, whiteSpace: "nowrap", ...NUM }}>{health2.label} · {profitPctActual}%</span>
                            <span aria-hidden="true" style={{ fontSize: 11, color: INK_3, flexShrink: 0, display: "inline-block", transform: profitOpen ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>
                          </div>
                          {profitOpen && <div style={{ padding: "12px 15px 14px", display: "flex", flexDirection: "column", gap: 12 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 12 }}>
                              {[
                                { k: "Client quote", sub: venueDiscount > 0 ? `after −${fmt(venueDiscount)} venue discount` : (Number(cli?.negotiatedAmount) > 0 ? "negotiated" : "from Build screen"), v: fmt(dcDealAmount), tone: INK },
                                { k: "Planned internal cost", sub: "as IMS Planning has it · base + GYV + buffer, no commission", v: fmt(projInternalCost), tone: INK },
                                { k: "Commission", sub: "set per venue in IMS", v: fmt(commissionTotal), tone: INK },
                                { k: "Actual internal cost", sub: dealHasActuals ? "full cost: rental, crew and bills" : "nothing logged yet · Planning figures", v: fmt(actualInternalCost), tone: dealHasActuals ? INK : INK_3 },
                                { k: "Net profit", sub: `${profitPctActual}% margin`, v: fmt(netProfitActual), tone: health2.ink },
                              ].map(x => (
                                <div key={x.k} className="dc2-row" style={{ borderRadius: 12, background: TILE_BG, border: `1px solid ${TILE_BORDER}`, padding: "10px 12px" }}>
                                  <div style={{ fontSize: 10.5, fontWeight: 700, color: INK, letterSpacing: 0.8, textTransform: "uppercase" }}>{x.k}</div>
                                  <div style={{ fontSize: 17, fontWeight: 750, color: x.tone, letterSpacing: -0.45, lineHeight: 1.1, marginTop: 6, ...NUM }}>{x.v}</div>
                                  <div style={{ fontSize: 10, color: INK_3, marginTop: 3 }}>{x.sub}</div>
                                </div>
                              ))}
                            </div>
                            <div>
                              <div style={{ height: 7, borderRadius: 999, background: TILE_BG, border: `1px solid ${TILE_BORDER}`, overflow: "hidden" }}>
                                <div style={{ height: "100%", background: health2.ink, width: `${Math.min(100, Math.max(0, profitPctActual))}%`, transition: "width 0.3s ease" }} />
                              </div>
                              <div style={{ textAlign: "right", marginTop: 7, fontSize: 11, color: INK_3, ...NUM }}>Bar is margin against a 100% scale</div>
                            </div>
                          </div>}
                        </div>
                      </div>

                      <div className="dc2-card" style={{ background: CARD_BG, border: `1px solid ${CARD_BORDER}`, borderRadius: 14, padding: "13px 15px", fontSize: 11.5, color: INK_3, lineHeight: 1.6 }}>
                        Each cost line pools every department's planned and actual cost for that category — the same split
                        the <b style={{ color: INK_2 }}>GYV &amp; Buffer</b> tab uses, just set beside the actual Ops has logged
                        instead of collapsed into one deal-wide figure. Actual cost is whatever Ops has entered so far in
                        IMS Dept Ops and the Site tab — real mandi bills, on-site expenses, any crew a dept head changed, and
                        the rental of inventory removed, cut or swapped out in the 48 hours before the event (the stock was
                        already held, so it is still billed; a swap bills the item taken out on top of the one brought in).
                        Late changes to truss, fabric, carpets and prints aren't logged, so they don't show here. A cost
                        line shows its planned figure as actual until Ops logs something real for it.
                      </div>
                    </div>
                  );
                })() : dcActiveTab === "commission" ? (() => {
                  // ═══ COMMISSION TAB — % of the deal amount set aside per venue, reads from shared
                  // dcCostRollup. The % itself is IMS master data (Admin → Master Data → Venues);
                  // the amount can be overridden per venue right here. ═══
                  const { commissionByVenue, commissionTotal, dealAmount, smartQuoteActive, smartDesiredPct, liveQuote, liveCommissionTotal } = dcCostRollup;
                  const fmt2 = (n) => (n >= 0 ? "₹" + Math.round(n).toLocaleString("en-IN") : "−₹" + Math.round(Math.abs(n)).toLocaleString("en-IN"));
                  const commitOverride = (venue, value) => {
                    const nextOverrides = { ...(cli?.commissionOverrides || {}) };
                    if (value == null) delete nextOverrides[venue]; else nextOverrides[venue] = value;
                    saveClientLedger(clientLedger.map(c => c.id === activeClientId ? { ...c, commissionOverrides: nextOverrides } : c));
                  };
                  // Effective rate across the whole deal. With one venue this equals its own %, but
                  // with several it does not — each venue takes its own cut of its own share, so the
                  // blended rate is the only figure that answers "what is this deal paying out".
                  // It was nowhere on the screen; you had to work it out from the total yourself.
                  // Against dealAmount (fee-inclusive), matching what commissionByVenue's own
                  // revenueShare is now computed against, above in dcCostRollup.
                  const effPct = dealAmount > 0 ? (commissionTotal / dealAmount) * 100 : 0;
                  const overriddenCount = commissionByVenue.filter(r => r.overrideVal != null).length;
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:12}}>
                      <style>{DC_CSS}</style>

                      {/* smartQuoteActive: the GYV & Buffer tab's smart quote calculator is engaged
                          (dcDesiredMargin set) — Deal amount/Total commission below track its live
                          proposed quote instead of the actual booked figures, same shared fields the
                          GYV & Buffer tab itself reads, so the two can't disagree on what "live" means.
                          The per-venue breakdown further down still shows the real, committed amounts —
                          those are what actually gets paid out, not a hypothetical preview. */}
                      {smartQuoteActive && (
                        <div style={{padding:"9px 13px",borderRadius:10,background:GOLD_SOFT,border:`1px solid ${GOLD}33`,fontSize:11.5,color:GOLD,fontWeight:650}}>
                          🧮 Live at the smart quote calculator's {smartDesiredPct}% margin — deal amount and commission below are a preview, not the committed figures.
                        </div>
                      )}
                      <div className="dc2-sum">
                        {[
                          { label: commissionByVenue.length === 1 ? "Venue" : "Venues", value: commissionByVenue.length, foot: overriddenCount ? `${overriddenCount} overridden by hand` : "all at the master rate" },
                          { label: "Deal amount", value: fmt2(smartQuoteActive ? liveQuote : dealAmount), foot: smartQuoteActive ? `at ${smartDesiredPct}% margin` : (Number(cli?.negotiatedAmount) > 0 ? "negotiated" : "from Build screen"), tone: smartQuoteActive ? GOLD : undefined },
                          { label: "Effective rate", value: `${effPct.toFixed(effPct % 1 === 0 ? 0 : 1)}%`, foot: commissionByVenue.length > 1 ? "blended across venues" : "of the deal amount" },
                          { label: "Total commission", value: fmt2(smartQuoteActive ? liveCommissionTotal : commissionTotal), foot: smartQuoteActive ? "scaled with the quote above" : "set aside for venues", tone: GOLD },
                        ].map((s, si) => (
                          <div key={si} className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:11,boxShadow:CARD_SHADOW,padding:"9px 13px",minWidth:0}}>
                            <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:INK_2,marginBottom:4,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.label}</div>
                            <div style={{fontSize:16.5,fontWeight:700,letterSpacing:-0.4,lineHeight:1.15,color:s.tone||INK,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",...NUM}}>{s.value}</div>
                            <div style={{fontSize:10,color:INK_3,marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.foot}</div>
                          </div>
                        ))}
                      </div>

                      <div className="dc2-card" style={{background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:14,boxShadow:CARD_SHADOW,overflow:"hidden",display:"flex"}}>
                        <div aria-hidden="true" style={{width:4,flexShrink:0,background:GOLD}} />
                        <div style={{flex:"1 1 auto",minWidth:0}}>
                          <div style={{display:"flex",alignItems:"center",gap:12,padding:"13px 15px",borderBottom:`1px solid ${HAIRLINE}`}}>
                            <span aria-hidden="true" style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:36,height:36,borderRadius:10,flexShrink:0,fontSize:17,lineHeight:1,background:GOLD_SOFT}}>🤝</span>
                            <div style={{flex:"1 1 auto",minWidth:0}}>
                              <div style={{fontSize:15.5,fontWeight:700,color:INK,letterSpacing:-0.35,lineHeight:1.2}}>Venue commission</div>
                              <div style={{fontSize:11.5,color:INK_3,marginTop:3}}>
                                The rate is master data — IMS → Admin → Settings → Master Data → Venues. The amount can be overridden per venue here; clear the box to go back to the computed figure.
                              </div>
                            </div>
                            <div style={{textAlign:"right",flexShrink:0}}>
                              <div style={{fontSize:17,fontWeight:750,color:(smartQuoteActive?liveCommissionTotal:commissionTotal)>0?INK:INK_3,letterSpacing:-0.45,lineHeight:1.1,...NUM}}>{fmt2(smartQuoteActive ? liveCommissionTotal : commissionTotal)}</div>
                              <div style={{fontSize:11,color:INK_3,marginTop:2}}>{smartQuoteActive ? "total · live preview" : "total"}</div>
                            </div>
                          </div>

                          {commissionByVenue.length === 0 ? (
                            <div style={{padding:"16px 15px",fontSize:12.5,color:INK_2}}>
                              <div style={{fontWeight:600,marginBottom:3,color:INK}}>No venue set yet.</div>
                              <div style={{fontSize:11.5,color:INK_3}}>Add a venue on a function in Event Info or Build, and its commission will be worked out here.</div>
                            </div>
                          ) : (
                            // auto-fit: most deals have one venue, and a lone card stranded in a
                            // third of the row would read as something failing to load.
                            <div style={{padding:"12px 15px 14px",display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:12}}>
                              {commissionByVenue.map(r => {
                                const overridden = r.overrideVal != null;
                                // Scale the AUTO-computed share/amount with the live quote when the
                                // calculator is engaged — a manual override is a fixed payout someone
                                // set on purpose, so it never moves with a hypothetical preview.
                                const commScale = (smartQuoteActive && dealAmount > 0) ? liveQuote / dealAmount : 1;
                                const liveRevenueShare = r.revenueShare * commScale;
                                const liveDefaultAmt = Math.round(r.defaultAmt * commScale);
                                const amount = overridden ? r.overrideVal : liveDefaultAmt;
                                return (
                                  <div key={r.venue} className="dc2-row" style={{borderRadius:12,background:TILE_BG,border:`1px solid ${TILE_BORDER}`,overflow:"hidden",display:"flex"}}>
                                    <div aria-hidden="true" style={{width:3,flexShrink:0,background:overridden?GOLD:"#B9B2C4"}} />
                                    <div style={{flex:"1 1 auto",minWidth:0,padding:"11px 13px"}}>
                                      <div style={{display:"flex",alignItems:"baseline",gap:8}}>
                                        <span title={r.venue} style={{flex:"1 1 auto",minWidth:0,fontSize:12.5,fontWeight:650,color:INK,letterSpacing:-0.1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{r.venue}</span>
                                        <span style={{flexShrink:0,fontSize:10,fontWeight:700,letterSpacing:0.5,padding:"2px 8px",borderRadius:999,background:CHIP_BG,color:INK_2,whiteSpace:"nowrap",...NUM}}>{r.pct}%</span>
                                      </div>
                                      <div style={{fontSize:10.5,color:INK_3,marginTop:3,...NUM}}>
                                        {overridden ? `${r.pct}% of ${fmt2(r.revenueShare)}` : `${r.pct}% of ${fmt2(liveRevenueShare)}`}{commissionByVenue.length > 1 ? " · this venue's share" : ""}{smartQuoteActive && !overridden ? " · live" : ""}
                                      </div>

                                      <div style={{fontSize:19,fontWeight:750,color:INK,letterSpacing:-0.5,lineHeight:1.1,marginTop:9,...NUM}}>{fmt2(amount)}</div>

                                      {/* The input is the only editable thing on this tab, so it
                                          reads as a field — labelled, on the white surface, with the
                                          rupee mark inside it — rather than as a bare box floating
                                          at the end of a sentence. */}
                                      <div style={{marginTop:9}}>
                                        <div style={{fontSize:9.5,fontWeight:700,letterSpacing:0.8,textTransform:"uppercase",color:INK_2,marginBottom:4}}>Override amount</div>
                                        <div style={{display:"flex",alignItems:"center",gap:6,background:CARD_BG,border:`1px solid ${CARD_BORDER}`,borderRadius:9,padding:"5px 9px"}}>
                                          <span style={{fontSize:12,color:INK_3,flexShrink:0}}>₹</span>
                                          <CommissionOverrideInput
                                            defaultAmt={r.defaultAmt}
                                            overrideVal={r.overrideVal}
                                            border={CARD_BORDER}
                                            onCommit={(value) => commitOverride(r.venue, value)}
                                          />
                                        </div>
                                      </div>

                                      {/* Gold, like every other "a person set this by hand" state in
                                          Deal Check. It was an amber parenthetical mid-sentence. */}
                                      {overridden && (
                                        <div title={`System-computed amount is ${fmt2(r.defaultAmt)}. Clear the box to go back to it.`}
                                          style={{marginTop:9,display:"inline-flex",alignItems:"center",gap:5,fontSize:9.5,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",padding:"3px 8px",borderRadius:999,background:GOLD_SOFT,color:GOLD,border:`1px solid ${GOLD}33`,cursor:"help",...NUM}}>
                                          <span aria-hidden="true" style={{width:4,height:4,borderRadius:"50%",background:GOLD,display:"inline-block"}} />
                                          overridden · was {fmt2(r.defaultAmt)}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })() : dcActiveTab === "depts" ? (() => {
                  const dd = dcCostRollup.deptIncomeShown || dcCostRollup.dept || {}; // manpower as IMS Planning has it (owner 2026-12-22)
                  const depts = dcCostRollup.DEPTS || [];
                  const deptIcon = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };
                  const cur = dd[dcDept] || { rental: 0, florals: 0, truss: 0, fabric: 0, transport: 0, power: 0, manpower: 0, production: 0, buying: 0, total: 0 };
                  const grandAll = depts.reduce((s, d) => s + (dd[d]?.total || 0), 0);
                  const f2 = (n) => n > 0 ? "₹" + Math.round(n).toLocaleString("en-IN") : "₹0";
                  const lines = [
                    ["📦 Inventory rental", cur.rental], ["🌸 Floral (mandi)", cur.florals], ["🏗️ Truss", cur.truss],
                    ["🧵 Fabric / draping", cur.fabric], ["👷 Manpower", cur.manpower] /* IMS Planning's crew, the one figure (owner 2026-12-27: "manpower mai ims wala hi dikhao") */, ["🏭 Production", cur.production],
                    ["🛒 Buying", cur.buying], ["🚚 Transport", cur.transport], ["⚡ Power / genset", cur.power],
                  ].filter(([, v]) => v > 0);
                  // Same hard block markSold/applyBookedChanges use (defense in depth — this push is
                  // display-only, buildDeptSnapshot/persistDeptSnapshot never touch the real `blocks`
                  // reservation, but the owner asked for "the Deal Check button itself" gated too).
                  const pushNow = async () => { const r = await (persistDeptSnapshot && persistWithDetail(buildDeptSnapshot())); showMsg && (r === false ? showMsg("Deal Check is still loading — try again in a moment", "orange") : showMsg("📤 Department breakdown pushed to IMS Dept Ops", "green")); };
                  const syncToOps = async () => {
                    if (isSoldForSync) {
                      const oosFlagged = scanOutOfStockElements();
                      if (oosFlagged.length > 0) { if (oosGatePushAnywayRef) oosGatePushAnywayRef.current = pushNow; setOosGateReason("syncToOps"); setOosGateModal(oosFlagged); return; }
                    }
                    await pushNow();
                  };
                  return (
                    <div style={{ padding: "4px" }}>
                      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                        <span style={{ fontSize:12, color:"#1A1A2E", alignSelf: "center", marginRight: 8 }}>Auto-syncs to IMS Dept Ops</span><button onClick={syncToOps} style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${accent}`, background: `${accent}18`, color: accent, fontSize:13, fontWeight: 700, cursor: "pointer" }}>📤 Sync now</button>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                        {depts.map(d => { const on = dcDept === d; const t = dd[d]?.total || 0; return (
                          <button key={d} onClick={() => setDcDept(d)} style={{ padding: "8px 12px", borderRadius: 10, border: `1.5px solid ${on ? accent : border}`, background: on ? `${accent}18` : "transparent", color: on ? "#1A1A2E" : textS, cursor: "pointer", display: "flex", flexDirection: "column", gap: 2, minWidth: 96, alignItems: "flex-start" }}>
                            <span style={{ fontSize:13, fontWeight: on ? 700 : 500 }}>{deptIcon[d] || "🏦"} {d}</span>
                            <span style={{ fontSize:14.5, fontWeight: 800, color: on ? "#1A1A2E" : textP }}>{f2(t)}</span>
                          </button>); })}
                      </div>
                      <div style={{ borderRadius: 10, border: `1px solid ${border}`, overflow: "hidden" }}>
                        <div style={{ padding: "10px 14px", background: "rgba(26, 26, 46,0.02)", fontSize:13.5, fontWeight: 700, color: "#1A1A2E", display: "flex", justifyContent: "space-between" }}>
                          <span>{deptIcon[dcDept]} {dcDept} — Department Income</span><span>{f2(cur.total)}</span>
                        </div>
                        {lines.length === 0
                          ? <div style={{ padding: 16, textAlign: "center", color:"#1A1A2E", fontSize:13 }}>No income for this department in the current deal.</div>
                          : lines.map(([l, v], i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "9px 14px", borderTop: `1px solid ${border}22`, fontSize:13.5 }}><span style={{ color:"#1A1A2E" }}>{l}</span><span style={{ color: "#1A1A2E", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{f2(v)}</span></div>)}
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", borderTop: `1px solid ${border}`, fontSize:13, color:"#1A1A2E" }}><span>Share of project</span><span style={{ fontWeight: 700, color: accent }}>{grandAll > 0 ? Math.round((cur.total / grandAll) * 100) : 0}%</span></div>
                      </div>
                      <div style={{ fontSize:12, color:"#1A1A2E", marginTop: 10, lineHeight: 1.5 }}>General labour & supervisors are split across departments by each one's direct-income share. Truss steel → Tenting · masking/drape fabric → Fabric · platform & carpet → Tenting · genset → Lighting · everything else → by its category.</div>
                    </div>
                  );
                })() : null}
              </div>
            </div>
            {/* ═══ Dept Income modal — salesperson-facing, reachable from any tab ═══
                Same body/data the (removed-from-the-strip) Dept Income tab already renders —
                dcCostRollup.dept, one source of truth — just in a modal instead of behind a tab
                click, so a salesperson mid-call with a department head can pull it up from
                wherever they are in Deal Check. */}
            {dcDeptModalOpen && (() => {
              const dd = dcCostRollup.deptIncomeShown || dcCostRollup.dept || {}; // manpower as IMS Planning has it (owner 2026-12-22)
              const depts = dcCostRollup.DEPTS || [];
              const deptIcon = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦" };
              const cur = dd[dcDept] || { rental: 0, florals: 0, truss: 0, fabric: 0, transport: 0, power: 0, manpower: 0, production: 0, buying: 0, total: 0 };
              const grandAll = depts.reduce((s, d) => s + (dd[d]?.total || 0), 0);
              const f2 = (n) => n > 0 ? "₹" + Math.round(n).toLocaleString("en-IN") : "₹0";
              const lines = [
                ["📦 Inventory rental", cur.rental], ["🌸 Floral (mandi)", cur.florals], ["🏗️ Truss", cur.truss],
                ["🧵 Fabric / draping", cur.fabric], ["👷 Manpower", cur.manpower] /* IMS Planning's crew, the one figure (owner 2026-12-27: "manpower mai ims wala hi dikhao") */, ["🏭 Production", cur.production],
                ["🛒 Buying", cur.buying], ["🚚 Transport", cur.transport], ["⚡ Power / genset", cur.power],
              ].filter(([, v]) => v > 0);
              // Same hard block markSold/applyBookedChanges use (defense in depth — this push is
              // display-only, buildDeptSnapshot/persistDeptSnapshot never touch the real `blocks`
              // reservation, but the owner asked for "the Deal Check button itself" gated too).
              const pushNow = async () => { const r = await (persistDeptSnapshot && persistWithDetail(buildDeptSnapshot())); showMsg && (r === false ? showMsg("Deal Check is still loading — try again in a moment", "orange") : showMsg("📤 Department breakdown pushed to IMS Dept Ops", "green")); };
              const syncToOps = async () => {
                if (isSoldForSync) {
                  const oosFlagged = scanOutOfStockElements();
                  if (oosFlagged.length > 0) { if (oosGatePushAnywayRef) oosGatePushAnywayRef.current = pushNow; setOosGateReason("syncToOps"); setOosGateModal(oosFlagged); return; }
                }
                await pushNow();
              };
              return (
                <div onClick={()=>setDcDeptModalOpen(false)} style={{position:"fixed",inset:0,zIndex:9100,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
                  <div onClick={e=>e.stopPropagation()} style={{width:"min(560px, 100%)",maxHeight:"82vh",background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
                    <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                      <div>
                        <div style={{fontSize:14.5,fontWeight:700,color:"#1A1A2E",letterSpacing:0.2}}>🏦 Department Income</div>
                        <div style={{fontSize:12,color:"#1A1A2E",letterSpacing:1,textTransform:"uppercase",marginTop:2}}>What each department is earning off this deal</div>
                      </div>
                      <button onClick={()=>setDcDeptModalOpen(false)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer",lineHeight:1}}>✕</button>
                    </div>
                    <div style={{padding:"14px 18px",overflowY:"auto"}}>
                      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                        <span style={{ fontSize:12, color:"#1A1A2E", alignSelf: "center", marginRight: 8 }}>Auto-syncs to IMS Dept Ops</span><button onClick={syncToOps} style={{ padding: "6px 14px", borderRadius: 8, border: `1px solid ${accent}`, background: `${accent}18`, color: accent, fontSize:13, fontWeight: 700, cursor: "pointer" }}>📤 Sync now</button>
                      </div>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
                        {depts.map(d => { const on = dcDept === d; const t = dd[d]?.total || 0; return (
                          <button key={d} onClick={() => setDcDept(d)} style={{ padding: "8px 12px", borderRadius: 10, border: `1.5px solid ${on ? accent : border}`, background: on ? `${accent}18` : "transparent", color: on ? "#1A1A2E" : textS, cursor: "pointer", display: "flex", flexDirection: "column", gap: 2, minWidth: 96, alignItems: "flex-start" }}>
                            <span style={{ fontSize:13, fontWeight: on ? 700 : 500 }}>{deptIcon[d] || "🏦"} {d}</span>
                            <span style={{ fontSize:14.5, fontWeight: 800, color: on ? "#1A1A2E" : textP }}>{f2(t)}</span>
                          </button>); })}
                      </div>
                      <div style={{ borderRadius: 10, border: `1px solid ${border}`, overflow: "hidden" }}>
                        <div style={{ padding: "10px 14px", background: "rgba(26, 26, 46,0.02)", fontSize:13.5, fontWeight: 700, color: "#1A1A2E", display: "flex", justifyContent: "space-between" }}>
                          <span>{deptIcon[dcDept]} {dcDept} — Department Income</span><span>{f2(cur.total)}</span>
                        </div>
                        {lines.length === 0
                          ? <div style={{ padding: 16, textAlign: "center", color:"#1A1A2E", fontSize:13 }}>No income for this department in the current deal.</div>
                          : lines.map(([l, v], i) => <div key={i} style={{ display: "flex", justifyContent: "space-between", padding: "9px 14px", borderTop: `1px solid ${border}22`, fontSize:13.5 }}><span style={{ color:"#1A1A2E" }}>{l}</span><span style={{ color: "#1A1A2E", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{f2(v)}</span></div>)}
                        <div style={{ display: "flex", justifyContent: "space-between", padding: "10px 14px", borderTop: `1px solid ${border}`, fontSize:13, color:"#1A1A2E" }}><span>Share of project</span><span style={{ fontWeight: 700, color: accent }}>{grandAll > 0 ? Math.round((cur.total / grandAll) * 100) : 0}%</span></div>
                      </div>
                      <div style={{ fontSize:12, color:"#1A1A2E", marginTop: 10, lineHeight: 1.5 }}>General labour & supervisors are split across departments by each one's direct-income share. Truss steel → Tenting · masking/drape fabric → Fabric · platform & carpet → Tenting · genset → Lighting · everything else → by its category.</div>
                    </div>
                  </div>
                </div>
              );
            })()}
            {/* ═══ Browse-all-in-subcategory modal (§7.9.4 #5 escape hatch) ═══ */}
            {dcBrowseAllOpen && (() => {
              const { fnIdx, cardKey, subcategory, manualId, splitAdd, splitQty } = dcBrowseAllOpen;
              const items = dcInventoryCache.filter(x => String(imsField.subcategory(x)).toLowerCase().trim() === String(subcategory).toLowerCase().trim());
              const card = dcCards[fnIdx]?.[cardKey];
              // Availability (free on the event date, netted with fixed-venue locks) per item.
              const _mFns = collectAllFunctionData ? collectAllFunctionData() : [];
              const _mDate = (_mFns[fnIdx] || {}).fnDate || clientDate;
              const _mBlocks = (dealCheckData?.blocksByDate || {})[_mDate] || {};
              const _mVenue = (_mFns[fnIdx] || {}).fnVenue || "";
              const _mFvC = { fixedVenues: dealCheckData?.fixedVenues || [], venueParents: dealCheckData?.venueParents || {} };
              const _mSplitIds = splitAdd ? (Array.isArray(card?.split) ? card.split.filter(s=>s&&s.imsId).map(s=>s.imsId) : []) : [];
              const _mCurId = manualId ? (dcManualItems.find(x => x.manualId === manualId)?.imsId) : (splitAdd ? null : card?.imsId);
              const _mCurLabel = manualId ? (dcInventoryCache.find(i => i.id === _mCurId)?.name || "item") : (splitAdd ? "the split" : (card?.rcName || "card"));
              return (
                <div onClick={()=>setDcBrowseAllOpen(null)} style={{position:"fixed",inset:0,zIndex:9100,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
                  <div onClick={e=>e.stopPropagation()} style={{width:"min(820px, 100%)",maxHeight:"82vh",background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
                    <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                      <div>
                        <div style={{fontSize:14.5,fontWeight:700,color:"#1A1A2E",letterSpacing:0.2}}>Browse {subcategory}</div>
                        <div style={{fontSize:12,color:"#1A1A2E",letterSpacing:1,textTransform:"uppercase",marginTop:2}}>{items.length} items · pick one to {splitAdd?"add to":"swap into"} {_mCurLabel}</div>
                      </div>
                      <button onClick={()=>setDcBrowseAllOpen(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer",lineHeight:1}}>✕</button>
                    </div>
                    <div style={{padding:"14px 18px",overflowY:"auto",display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                      {items.length === 0 ? (
                        <div style={{gridColumn:"1 / -1",padding:30,textAlign:"center",color:"#1A1A2E",fontSize:13,fontStyle:"italic"}}>No items in this subcategory.</div>
                      ) : items.map(it => {
                        const photo = imsField.photos(it)[0];
                        const rental = imsField.rentalCost(it);
                        const dims = imsField.sizeText(it);
                        const isCurrent = splitAdd ? _mSplitIds.includes(it.id) : it.id === _mCurId;
                        const _mExclude = manualId ? { manualId } : { cardKey };
                        const _mUsedElsewhere = qtyUsedElsewhereInDealCheck(it.id, _mFns, dcCards, dcManualItems, dcKitEdits, dcInventoryCache, { fnIdx, ..._mExclude }, (_mFns[fnIdx]||{}).fnDate || clientDate);
                        const _mReservedIt = reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_mDate]?.[it.id], eventOrders);
                        const _mSlackIt = venueSlackFor(_mFvC, _mVenue, it, _mReservedIt);
                        // Own-excluded, for the actual availability math only — _mSlackIt above (display
                        // text) keeps reading the all-inclusive map so its wording doesn't change.
                        const _mReservedNetIt = reservedByVenueToday((dealCheckData?.blocksDetailByDate || {})[_mDate]?.[it.id], eventOrders, { excludeEventIds: dcOwnIdsForAvail });
                        const avail = Math.max(0, combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, dcAvailable(it, _mBlocks, fnIdx), availableAtVenue(_mFvC, _mVenue, it, _mReservedNetIt), fixedVenueOverlap(_mFvC, _mVenue, it, _mReservedNetIt)) - _mUsedElsewhere);
                        const isBlocked = !isCurrent && avail <= 0;
                        return (
                          <div key={it.id} onClick={()=>{
                            if (isCurrent) { setDcBrowseAllOpen(null); return; }
                            if (isBlocked) return;
                            if (manualId) {
                              setDcManualItems(prev => prev.map(x => x.manualId === manualId ? { ...x, imsId: it.id } : x));
                            } else if (splitAdd) {
                              setDcCards(prev => {
                                const prevCard = prev[fnIdx]?.[cardKey] || {};
                                const prevSplit = Array.isArray(prevCard.split) ? prevCard.split.filter(s=>s&&s.imsId) : [];
                                return { ...prev, [fnIdx]: { ...(prev[fnIdx] || {}), [cardKey]: { ...prevCard, split: [...prevSplit, { imsId: it.id, qty: Math.max(0, splitQty || 0) }], splitGroupId: prevCard.splitGroupId || newSplitGroupId() } } };
                              });
                            } else {
                              setDcCards(prev => ({
                                ...prev,
                                [fnIdx]: { ...(prev[fnIdx] || {}), [cardKey]: { ...(prev[fnIdx]?.[cardKey] || {}), imsId: it.id, imsName: it.name, source: "manual-swap" } }
                              }));
                            }
                            // See the availability-picker swap above — a booked deal's manual pick has no
                            // other copy anywhere but this draft, so it can't wait out the 2.5s debounce.
                            setTimeout(() => flushDcAutosaveRef?.current?.(), 0);
                            setDcBrowseAllOpen(null);
                          }} style={{position:"relative",borderRadius:9,overflow:"hidden",border:isCurrent?`2px solid ${accent}`:`1px solid ${border}`,cursor:isCurrent?"default":isBlocked?"not-allowed":"pointer",background:"rgba(26, 26, 46,0.02)",opacity:isBlocked?0.45:1}}>
                            {photo ? <img loading="lazy" decoding="async" src={thumbUrl(photo, 56)} alt="" style={{width:"100%",height:110,objectFit:"cover",display:"block",background:"#FAF9F6"}}/> : <div style={{width:"100%",height:110,background:"#FAF9F6",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:"#1A1A2E"}}>?</div>}
                            <div style={{padding:"8px 9px"}}>
                              <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{it.name}</div>
                              <div style={{fontSize:12,color:"#1A1A2E",marginTop:2}}>₹{rental.toLocaleString("en-IN")}{dims&&" · "+dims}</div>
                            </div>
                            {/* Free-on-date availability badge (nets out other zones/cards in this same deal too) */}
                            <div title={isBlocked?"🚫 fully used in this event":_mSlackIt.length?`Free for this event (includes idle stock at other Fixed Venues: ${_mSlackIt.map(s=>`${s.slack} ${s.name}`).join(" · ")})`:"Free for this event"} style={{position:"absolute",bottom:38,right:5,fontSize:12,fontWeight:800,minWidth:20,textAlign:"center",background:avail>0?"rgba(16,185,129,0.92)":"rgba(239,68,68,0.92)",borderRadius:6,padding:"2px 6px",color:"#1A1A2E"}}>{avail}</div>
                            {isCurrent && <div style={{position:"absolute",top:5,left:5,fontSize:11,background:`${accent}ee`,borderRadius:4,padding:"2px 5px",color:"#0F0F1A",fontWeight:700,letterSpacing:0.3}}>{splitAdd?"✓ in split":"✓ current"}</div>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>
              );
            })()}
          </div>
        );
      })();
}
