import { useState, useMemo, useEffect, useRef, Fragment } from "react";
import { fnsLabelForDate } from "../../lib/ims/fnsOnDate.js"; // every function on the day, for the calendar chips
import { createPortal } from "react-dom";
import { SHIFT_START_HOUR } from "../../lib/studio/dihariWindows.js";
import { fmt } from "../../lib/format";
import { mpDayWise, mpBaseDay, mpDayCost, mpDayDihari, aggregateEventManpower, isLiveEventOrder, phone10, walkKitUnits, flowerPaletteHexFor } from "../../lib/ims/helpers";
import { isLiveBlockStatus, blockEntryQty } from "../../lib/ims/liveBlocks";
// the stock-ledger tag + ops for items added on a truck that are not in the deal (Studio's reconcile leaves the tag alone)
import { splitTripLoad, tripLoadShown } from "../../lib/ims/tripLoadSplit";
import { TRUCK_EXTRA_SRC, truckExtraBlockOps, truckExtraQtyByItem, isVirtualId } from "../../lib/ims/truckExtraBlocks";
import { buildDeptCrew, orderWinIds as orderWinIdsShared, flowerTraceForFn as flowerTraceForFnShared, setMpPatch, addMpPatch, removeMpPatch, actualCrewPatch, resetLinePatch, mpDayPatch, resetMpDayPatch, shiftCountPatch, shiftSplitPatch, addDihariPatch, removeDihariPatch, toggleManualMinusOnePatch, eventLabourInfo, eventLabourTotalDeptOps, DEPT_MP } from "../../lib/ims/deptCrew";
import DismantleRoutingCard from "./DismantleRoutingCard.jsx"; // Dismantle & return routing (shared with the Site page)
import { unroutedQty as unroutedQtyOf, planFor as planForOf, transferSiteCandidates, fleetTrucksOf } from "../../lib/ims/dismantleRouting";
import { DEPTS as SHARED_DEPTS, catToDept as sharedCatToDept, userDepartments, poolLabourDept, poolLabourDeptLabel, makeSubcatDept } from "../../lib/ims/deptClassify";
import { TabsMenu, useConfirm, Modal, DraftInput } from "../../components/ui";
import ProductionRequestsCard from "./ProductionRequestsCard.jsx";
import ShortfallAllocation from "./ShortfallAllocation.jsx";
import { allocKeyOf, shortfallBreakdown, shortfallLine } from "../../lib/ims/shortfallAlloc";
import { IconPrinter } from "../../components/icons";
import ChangeLogEntry from "../../components/shared/ChangeLogEntry";
import { hasIMSPerm } from "../../lib/ims/constants";
import { fetchOpsExpensesHomed, opsExpensesKey, peekOpsExpensesHomed, isMandiExpense, isCasualLabourExpense } from "../../lib/ims/opsExpenses";
import { opsContractNosFor } from "../../lib/studio/lmsRelink.js";
import { fetchOpsVendors } from "../../lib/ims/opsVendors";
import ReceiptFiles from "../../components/shared/ReceiptFiles"; // an Ops bill's receipt photo / voice note (Ops note 2026-12-28)
import { receiptFilesOf } from "../../lib/ims/receipts";
import { venueWithParent, venueCalendarColor, VENUE_CALENDAR_LEGEND, siteSupervisorsFor, normVenue } from "../../lib/ims/fixedVenues";
import { useInhouseVenues } from "./SupervisorVenues.jsx";
import { carpetStockFor, validDecision, carpetNotesForRows, carpetPrefNotesForRows } from "../../lib/ims/carpetPlan";
import CarpetPickerModal from "./CarpetPickerModal.jsx";
import ElementChoicePlan from "./ElementChoicePlan.jsx";
import { syncChoiceStock, choiceSwapsOf } from "../../lib/ims/choiceStock";
import { elementStockFor, choiceNotesForRows, preferenceNotesForRows } from "../../lib/ims/elementPlan";
import { itemTakesChoices } from "../../lib/studio/elementPrefs.js";
import { loadOnDate, sumOnDate } from "../../lib/ims/loadByDate";
import { orderZoneKeys } from "../../lib/ims/zoneOrder";
import { dcFabricMultOf, trussInvForMaterial, parseFlowerPalette, repeatCatFor } from "../../lib/studio/pricing";
import { trussBaseArea } from "../../lib/studio/taxonomy";
import { isTrussFoc, isPlatformFoc } from "../../lib/studio/foc.js";
import { resolveBeamSegment, resolvePillarHeight } from "../../lib/ims/trussEngine";
import { trussDiagramSvg } from "../../lib/ims/trussDiagramSvg";
import { trussZonePieces, editedBayResolver } from "../../lib/ims/trussPlanEdits";
import { legacyTrussPieceName } from "../../lib/studio/trussLines";
import { platformPullPlan, platformPullPlansByFn, platformFloorsFromParts, platformPieceKey, PLATFORM_MATERIAL_LABEL, virtualPlatformItems } from "../../lib/ims/platformEngine";
import { riserPullRows, legacySupportCatalogRow, LEGACY_PLATFORM_SUPPORT_KEY, PLATFORM_SUPPORT_NAME } from "../../lib/ims/platformRisers";
import { RC_SK_TR } from "../../lib/studio/keys";
import { LOGO_BOX } from "../../lib/studio/brand.js";
import ChallanHistoryTab from "./ChallanHistoryTab.jsx"; // 📜 Challan History beside Going / Dismantle (this event's trips)
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { swatchHexFor } from "../../lib/studio/colours";
import PlanningSyncButton from "./PlanningSyncButton.jsx";
import FabricBlock from "./FabricBlock.jsx";
import FixedVenueStockCard from "./FixedVenueStockCard.jsx";
import PaintDeptView from "./PaintDeptView.jsx";
import { buildFabricGroups, foldFabricLines, trussDimsText } from "../../lib/ims/fabricGroups";
import { mandiHow } from "../../lib/ims/floralHow";
import useHindiDom from "../../lib/ims/useHindiDom";
import { mapIsFull } from "../../lib/ims/flowerHelpers";
import PdfLangToggle from "./PdfLangToggle";
import ManpowerPlanExportButton from "./ManpowerPlanExportButton";
import { splitCrewByDept } from "../../lib/ims/crewSplit";
import { makeEventPlans } from "../../lib/ims/eventPlans";
import { buildDeptBookHtml, buildFinish } from "../../lib/ims/deptBookHtml";
import { renderDeptBook, loadPdfLibs, loadPdfLogosOnce, isStaleChunk, reloadForUpdate } from "../../lib/ims/deptBookPdf";
import useFixedVenueSettings from "../../lib/ims/useFixedVenueSettings";
import { actualsLockState, patchTouchesActuals, reopenActualsPatch, relockActualsPatch } from "../../lib/ims/actualsLock";
import { stampDeptChanges, eventChanges, agoText, ONSITE_SECTIONS, dedupeChangeLogs } from "../../lib/ims/recentChanges";
import { tripsOf, tripFnOf, fnLabelOf, truckOrderOf, sameDayTripGroup, stampDispatches, tripLeft as tripLeftNow } from "../../lib/ims/eventTrucks";
import { loadingStops, fnIdxForDate, truckInStop, tripInStop, newTripFnForStop } from "../../lib/ims/loadingStops";
import { eventsAtVenueOnDay, venueGroupName, joinableTrucks, joinSharedTruck, leaveSharedTruck, sharedPartners, syncSharedTrips, newShareId } from "../../lib/ims/sharedTrucks";
import { challanLinesOfTrip, challanToolsOfTrip, truckSenderText } from "../../lib/ims/challanPdf";
import { hasTabPerm } from "../../lib/ims/tabAccess";
import { withSentTransport, transportFromPlan } from "../../lib/ims/sentTrips";
import { isMyEvent, supervisorIdsOfUser, fixedAtVenue, addedSupervisorsOf, withAddedSupervisors } from "../../lib/ims/mySupervisorEvents";
import { rankSites } from "../../lib/ims/siteSearch"; // Dismantle → "Add a site" search
import { truckDetailsLocked, truckLoadedOf } from "../../lib/ims/truckLock";
import { atVenueOfEvent, atVenueByRow } from "../../lib/ims/atVenue";
import { makeFabricNeedCache } from "../../lib/ims/fabricNeed"; // fabric per colour, as the Fabric block reads it
import { FABRIC_TYPES, eoDate, eoLastDate, colourKey, fabricStockIndex, eventFabricRows, upcomingEventShortfalls, isFabricDemandEvent, eventFabricBuyLines } from "../../lib/ims/fabricShortfall"; // shared with the fabric auto-purchase engine
import { fabricPOStatusFor, fabricPOsOfEvent, fabricEffectiveStockIndex } from "../../lib/ims/fabricAutoPurchase"; // this event's own fabric POs - raised/billed/crediting/credited/cancelled, same engine Supply reads
import { lateChangesOf, lateSwapShare } from "../../lib/ims/lateChanges"; // changed in the 48 hours before the event
import { scopeLineToFn, qtyMapsOfFn } from "../../lib/ims/siteFunctionScope"; // one function's share of a load line (a trip that goes to one function)
import { truckKeyOf, mappedStockRowsOf, kitPartOfDeptOf, blockedGroupedFor, blockedFlatFor, mergeLegacyTrucks, standingPartsAtVenue } from "../../lib/ims/deptLoadList"; // what a department loads (shared with Site) // fixed / repeat / FOC: at the venue, not loaded // vehicle / driver fixed once a truck is loaded
import { PLATFORM_PIECE_PREFIX, platformPieceCatalog, expandPlatformLoadList, platformLoadMode, platformPieceShares, platformPieceLabel, isPooledPlatformRow, platformPieceName } from "../../lib/ims/platformLoadRows"; // Platform loaded by piece size, not pooled sqft - real load keys, never a display-only split
import { logWrite } from "../../lib/studio/userActions";

import { qtyShown, roundKg } from "../../lib/ims/qtyShown";
import { kvGet } from "../../lib/ims/kv";
import { ZONE_DEF_SK } from "../../lib/studio/keys";
import { withLivePlan, isDismissMarker, dismissMarker } from "../../lib/ims/mandiLivePlan";
import { buildLiveFloralPlan, fnFromDetail } from "../../lib/ims/liveFloralPlan";
import { supabase, subscribeTable } from "../../lib/supabase";
import { reqByDateFrom } from "../../lib/studio/soldBlocksPlan";
import MappingDetailModal, { itemPhotoOf } from "../../components/shared/MappingDetailModal.jsx";
import GuestChallanForm from "./GuestChallanForm.jsx";
import { reuseSourceDeals } from "../../lib/ims/flowerReuseSources"; // 🔄 Reuse flowers: last 2 days + search // "🧾 Guest challan" in the event picker header
import { strayMandiLists } from "../../lib/ims/strayMandi"; // flower buying for a date not on the booking (warning on Floral)

// ── THE SUMMARY TILE ROW ──
// auto-FIT, not auto-fill. The difference only shows when there are fewer tiles than columns
// that would fit: auto-fill keeps the empty tracks and they take up space, so five tiles in a
// six-column row left a tile-sized hole on the right; auto-fit collapses the empty ones and the
// real tiles stretch to fill the width.
// This was auto-fill on purpose once, to keep the tiles column-aligned with the income CARDS
// above them. Those cards became a single readout panel, so there is no second grid left to
// line up with and the trade no longer buys anything.
// Two fixed columns on a phone, auto-fit from sm up.
//
// It cannot be one rule: auto-fit picks the column count from a MINIMUM width, and the minimum
// that yields two columns at 390px (~150px) yields six on a 1200px desktop — far too many for
// tiles this size. So the phone count is stated outright and auto-fit takes over only where it
// gives a sensible answer. Written as classes rather than the inline style this replaces because
// an inline style has no breakpoints.
const GRID = "grid gap-3 sm:gap-4 items-stretch grid-cols-2 sm:[grid-template-columns:repeat(auto-fit,minmax(212px,1fr))]";
// ── GLASS SURFACE ──
// The Planning page lays soft colour fields behind itself (PlanningTab); these top-level cards
// frost over them: translucent white, a strong backdrop blur with a little extra saturation so
// the colour reads through as a tint rather than as grey, and a white hairline for the pane's
// edge. Only the page-level cards take it — content inside a card stays on solid white so text
// and inputs keep full contrast.
// PAINTED, not sampled: no backdrop-filter. A live backdrop blur on in-flow cards made Safari
// (Mac and iPhone) re-sample it on every scroll frame, and the tiles' hover lift made it drop out
// and snap back — the flicker. A translucent white over the page's soft colour glow keeps the glass
// look (the tint still shows through) without asking the browser to blur anything.
const GLASS = "bg-white/75 ring-1 ring-white/80";

/* ── THE CARD'S ICONS ──
   Drawn, not emoji, and only for the event header card the design system specifies. Emoji were
   fine as block markers — each block needs to be told apart at a glance and an emoji does that
   in one character — but they cannot take a colour or a stroke weight, and this card's icons
   have to go blue when their tag is active and grey when it is not. Each inherits currentColor
   and sits on a 16px box, so the caller sets both by setting text colour and nothing else.
   Kept at module scope: they close over nothing, so redefining them on every render of a
   2700-line component would allocate three functions per keystroke for no reason. */
/* A glyph for a crew line, matched on the type NAME rather than an id, because crew types are
   free text a salesperson types in Studio — "Labours", "Labour", "Helpers" all arrive. Matching
   on a substring means a new wording still lands on the right picture, and anything unrecognised
   falls back to a generic person rather than to a wrong one. */
function crewIcon(type) {
  const t = String(type || "").toLowerCase();
  if (t.includes("superv") || t.includes("manager") || t.includes("incharge")) return "🧑‍💼";
  if (t.includes("driver")) return "🚚";
  if (t.includes("carpenter") || t.includes("tech") || t.includes("electric")) return "🔧";
  if (t.includes("labour") || t.includes("labor") || t.includes("helper") || t.includes("crew")) return "👷";
  return "👤";
}

/* One figure under its own column label, for the inventory rows. Fixed widths from sm up, so a
   kit's components line up under the kit's own qty / rate / total — the components sum to the kit
   line, and that comparison is most of the reason the contents can be opened at all. Below sm the
   three share the row equally instead, because fixed columns plus a name do not fit 390px. */
// The label repeats on every single card below sm (phone width, where cards stack and there's no
// shared row for a header to sit above) but is hidden from sm up, where the inventory-blocked list
// now has ONE sticky header row instead — repeating it on every card there was the exact "confusing"
// the header replaces.

// What a truck still needs before it is a real truck (Loading & dispatch): vehicle no. and driver. The phone is optional (owner ask
// 2026-11-25) - but a number typed in must be all 10 digits, so a half-typed one is never saved as the driver's number.
// Sender name / sender phone (who sends the truck - owner ask 2026-12-15) are optional too, the phone again all 10 digits if typed.
// The truck's detail boxes, in order (Loading & dispatch: new-truck form and each truck card). Sender = who sends it (owner ask 2026-12-15).
const TRUCK_DETAIL_FIELDS = [["Vehicle no.", "vehicle"], ["Driver", "driver"], ["Driver phone", "phone"], ["Sender name", "senderName"], ["Sender phone", "senderPhone"]];
const TRUCK_PHONE_KEYS = new Set(["phone", "senderPhone"]);
const truckFieldProps = (k) => (TRUCK_PHONE_KEYS.has(k) ? { inputMode: "numeric", maxLength: 10, placeholder: "optional · 10 digits" }
  : { placeholder: k === "vehicle" ? "outside vehicle?" : k === "senderName" ? "optional · who sends it" : "" });

const truckMissingOf = (t) => {
  const ph = String(t?.phone || "").replace(/\D/g, "").length;
  const sph = String(t?.senderPhone || "").replace(/\D/g, "").length;
  return [
    !String(t?.vehicle || "").trim() && "Vehicle no.",
    !String(t?.driver || "").trim() && "Driver",
    ph > 0 && ph !== 10 && "Driver phone",
    sph > 0 && sph !== 10 && "Sender phone",
  ].filter(Boolean);
};


// A row of chips that scrolls sideways on a phone, with "+N ›" / "‹" buttons on its edges for the chips out of view - a row cut
// at the edge did not say "scroll" (owner 2026-11-21: "isme pta toh chale scroll krna hai"). Same hint as IMS Inventory's category row.
// From sm up the chips wrap and no button shows - UNLESS `wrap={false}` (owner report 2026-11-27: the
// "Add an item not in this deal" picker's own sub-category row has ~25 of them, wrapping to 6 rows on
// a desktop-width modal and eating most of its fixed height before a single item was visible). With
// `wrap={false}` it stays one scrolling row at every width, same as the phone behaviour, with the
// edge buttons always shown (a mouse has no swipe gesture to discover the scroll by itself).
const ChipScrollRow = ({ className = "", wrap = true, children }) => {
  const ref = useRef(null);
  const [st, setSt] = useState({ left: false, right: 0 });
  const measure = () => {
    const el = ref.current; if (!el) return;
    const box = el.getBoundingClientRect();
    const right = [...el.children].filter(c => c.getBoundingClientRect().right > box.right + 1).length;
    const left = el.scrollLeft > 2;
    setSt(p => (p.left === left && p.right === right ? p : { left, right }));
  };
  useEffect(() => { measure(); window.addEventListener("resize", measure); return () => window.removeEventListener("resize", measure); });
  const go = (dir) => ref.current?.scrollBy({ left: dir * Math.max(140, (ref.current?.clientWidth || 300) * 0.7), behavior: "smooth" });
  const edgeCls = wrap ? "sm:hidden " : "";
  return (
    <div className={"relative " + className}>
      {st.left && (
        <button type="button" onClick={() => go(-1)} aria-label="Show earlier"
          className={edgeCls + "absolute left-0 top-0 bottom-0 z-10 pr-4 flex items-center bg-gradient-to-r from-white via-white to-transparent"}>
          <span className="w-7 h-7 rounded-full bg-white border border-gray-200 shadow-sm flex items-center justify-center text-gray-600 text-base leading-none">‹</span>
        </button>
      )}
      {st.right > 0 && (
        <button type="button" onClick={() => go(1)} aria-label={`${st.right} more`}
          className={edgeCls + "absolute right-0 top-0 bottom-0 z-10 pl-6 flex items-center bg-gradient-to-l from-white via-white to-transparent"}>
          <span className="h-7 pl-2.5 pr-2 rounded-full bg-white border border-blue-200 shadow-sm flex items-center gap-1 text-xs font-semibold text-blue-600 whitespace-nowrap">+{st.right} <span className="text-base leading-none">›</span></span>
        </button>
      )}
      <div ref={ref} onScroll={measure} className={"flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden " + (wrap ? "sm:flex-wrap sm:overflow-visible sm:pb-0" : "")}>
        {children}
      </div>
    </div>
  );
};

// Phone: one cell of a 3-across grid, label above, read left to right; from sm up a fixed-width right-aligned column under the header.
// A solid black left border marks the boundary between every column, every row stretched to its own
// full height (sm:self-stretch, with a negative margin cancelling the row's own vertical padding so
// the border reaches the card's top/bottom edges). `tint` (desktop only) ADDS a solid background
// fill on top of that structure — reserved for the per-date columns only (owner ask 2026-12-01:
// "color sirf dates pe karo" — the other stat columns keep the divider line but no fill).
const StatCell = ({ label, w, tint, children }) => (
  <div className={"min-w-0 text-left sm:flex-none sm:text-right sm:self-stretch sm:flex sm:flex-col sm:justify-center sm:-my-2.5 sm:px-1.5 sm:border-l sm:border-black " + w + (tint ? " " + tint : "")}>
    <div className="sm:hidden text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 leading-none whitespace-nowrap">{label}</div>
    <div className="mt-1 sm:mt-0">{children}</div>
  </div>
);
// "2026-12-05" -> "5 Dec" (a zone's function date beside its name, owner ask 2026-12-02)
const shortDate = (d) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || ""));
  return m ? `${Number(m[3])} ${["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[2]) - 1]}` : "";
};
const STAT_W = { qty: "sm:w-16", rentalQty: "sm:w-20", rate: "sm:w-20", total: "sm:w-24" };
// One fill colour per event-date column, cycling if there are more dates than colours — stable by
// position (dateCols is date-sorted, so the same date keeps the same colour across every item in the
// list, forming one continuous filled column down from the header).
const DATE_COL_TINTS = ["bg-blue-50", "bg-violet-50", "bg-amber-50", "bg-emerald-50", "bg-rose-50"];

/* Page with a down-arrow: a document you take away, which is what the export produces. Not a
   printer glyph — the print dialog is how it is saved, not what it is for. */
const IconDownload = ({ s = 14 }) => (
  <svg width={s} height={s} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M9.2 1.8H4.4a1.4 1.4 0 0 0-1.4 1.4v9.6a1.4 1.4 0 0 0 1.4 1.4h7.2a1.4 1.4 0 0 0 1.4-1.4V5.6L9.2 1.8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M9 2v3.4h3.6" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M8 7.6v4m0 0L6.4 10M8 11.6 9.6 10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

/* An eye: look at the report, not take it away — the download icon beside it is the take-away. */
const IconEye = ({ s = 14 }) => (
  <svg width={s} height={s} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M1.6 8S4 3.6 8 3.6 14.4 8 14.4 8 12 12.4 8 12.4 1.6 8 1.6 8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <circle cx="8" cy="8" r="2" stroke="currentColor" strokeWidth="1.3" />
  </svg>
);

const IconBell = ({ s = 14 }) => (
  <svg width={s} height={s} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M8 2a3.6 3.6 0 0 0-3.6 3.6c0 2.7-1 3.6-1 3.6h9.2s-1-.9-1-3.6A3.6 3.6 0 0 0 8 2Z" stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" />
    <path d="M6.7 11.6a1.4 1.4 0 0 0 2.6 0" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);
const IconClipboard = ({ s = 14 }) => (
  <svg width={s} height={s} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <rect x="2.75" y="3.25" width="10.5" height="10" rx="2" stroke="currentColor" strokeWidth="1.4" />
    <path d="M2.75 6.25h10.5M5.75 2v2.5M10.25 2v2.5" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
  </svg>
);

// One glyph per income head, keyed on the label the rows are built with (see `rows` in the
// readout). Keyed on the label rather than an index so reordering the heads — or a department
// that only has some of them — cannot silently shift every icon by one. Anything unmapped falls
// back to a dot, which is a neutral placeholder rather than a wrong picture.
const HEAD_ICON = {
  "Inventory rental": "📦",
  "Truss": "🏗️",
  "Fabric / draping": "🧵",
  "Real flowers (mandi)": "🌷",
  "Artificial flowers": "🌸",
  "Manpower": "👥",
  "Production": "🏭",
  "Buying": "🛒",
  "Transport": "🚚",
};

// "2h ago" for the activity log. Relative reads faster than a date when the question is
// "did this change since I last looked" — which is the only question this log answers. It stops
// being useful past a week, so beyond that it falls back to the actual date, and the exact
// timestamp is always kept on the element's title so nothing is lost to the shorthand.
function relTime(ts) {
  if (!ts) return "";
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 0) return "just now";          // clock skew between the writer's machine and this one
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return new Date(ts).toLocaleDateString("en-IN", { day: "2-digit", month: "short" });
}


// ═══ DEPARTMENT OPERATIONS (Planning → Dept Ops) ═══
// Per-department backend for department heads: see their department's requirements + income for any
// event (blocked inventory with photos, manpower), override the manpower plan, and log ACTUALS
// (real mandi cost + on-site expenses) so projected cost converts to exact cost (reflected to Studio).
const DEPTS = SHARED_DEPTS;
const PDF_LANG_KEY = "ims.deptOps.pdfLang";
// Departments that share one PDF book: downloading any one of them gives the whole group's book (one crew, one file).
const SHARED_BOOKS = [["Fabric", "Tenting"]];
const DEPT_ICON = { Furniture: "🛋️", Floral: "🌸", Structure: "🏛️", Tenting: "⛺", Transport: "🚚", Lighting: "💡", Fabric: "🧵", Others: "📦", Paint: "🎨" };
// DEPT_MP (primary manpower types per department) now lives in lib/ims/deptCrew.js, imported above
// — the Site Supervisor page needs the exact same list per department, not a second copy of it.

// Suggested essential tools per department — one-tap to add to the reusable template.
const DEFAULT_TOOLS = {
  Floral: ["Ladder", "Tripal", "Buckets", "Oasis", "Scissors", "Binding wire", "Cutter"],
  Fabric: ["Nails", "Hammer", "Stapler + pins", "Safety pins", "Needle & thread", "Scissors"],
  Tenting: ["Ropes", "Hammer", "Spanner set", "Cable ties", "Tripal"],
  Structure: ["Drill machine", "Screws", "Spanner set", "Nuts & bolts", "Spirit level"],
  Lighting: ["Extension boards", "Cable ties", "Line tester", "Insulation tape", "Bulbs spare"],
  Transport: ["Ropes", "Tarpaulin", "Trolley", "Straps"],
  Furniture: ["Trolley", "Covers", "Cleaning cloth", "Cushion spares"],
};


// ── Deal Check's "Department Income" table, in IMS ──
// Same layout as the modal in Deal Check (a chip per department with its total, then the chosen department's
// lines and its share of the project), read from the snapshot Deal Check pushed to this event. Under it, how
// the blocked-inventory list for that department adds up.
const INCOME_LINES = [["📦 Inventory rental", "rental"], ["🌸 Floral (mandi)", "florals"], ["🏗️ Truss", "truss"], ["🧵 Fabric / draping", "fabric"], ["👷 Manpower", "manpower"], ["🏭 Production", "production"], ["🛒 Buying", "buying"], ["🚚 Transport", "transport"]];
function invCalcSummary(rows) {
  const t = { full: 0, dateAdj: 0, disc: 0, short: 0, other: 0, total: 0, dms: new Set(), hasCalc: false };
  rows.forEach(r => {
    const tot = Number(r.total) || 0;
    t.total += tot;
    if (r.calc) { t.hasCalc = true; t.full += r.calc.full; t.dateAdj += r.calc.dateAdj; t.disc += r.calc.disc; t.short += r.calc.short; (r.calc.dms || []).forEach(d => t.dms.add(d)); }
    else t.other += tot;
  });
  return t;
}
// ── Deal Check's Florals tab, in IMS (Floral department only) ──
// Read from `floralDetail`, the per-function figures Deal Check pushes with the department snapshot (see
// calcFnFloralDetail in StudioApp). Same sections as the tab: header, mandi list (with how each flower's quantity
// builds up), artificial bunches, direct-from-inventory pieces, elements not costed as florals, per-element table.
// liveDetail (optional): IMS's own live run (lib/ims/liveFloralPlan.js) — when given, the Mapped
// substitutes come from it (qty follows Build at once) and show the inventory item as it is now.
function FloralDetailView({ detail, liveDetail = null, inventory = [], mandiCatalogue = [] }) {
  const keys = Object.keys(detail || {});
  const [fk, setFk] = useState(keys[0]);
  const [open, setOpen] = useState({});
  const [mapOpen, setMapOpen] = useState(null); // one Mapped-substitutes row, shown in full
  const f = detail?.[fk] || detail?.[keys[0]];
  if (!f) return null;
  const fKey = detail?.[fk] ? fk : keys[0];
  const mappedRows = liveDetail ? (liveDetail[fKey]?.art?.mapped || []) : ((f.art || {}).mapped || []);
  const invById = (id) => (id ? (inventory || []).find((i) => i.id === id) : null);
  const flowerOf = (m) => (mandiCatalogue || []).find((c) => (m.realFlowerId && c.id === m.realFlowerId) || c.name === m.realFlowerName) || null;
  const mappedItemOf = (m) => invById(m.mappedItemId) || invById(flowerOf(m)?.artificialMapItemId);
  const rupee = (n) => "₹" + Math.round(Math.abs(Number(n) || 0)).toLocaleString("en-IN");
  const realPct = f.total > 0 ? Math.round((f.real / f.total) * 100) : 0;
  const toggle = (k) => setOpen(o => ({ ...o, [k]: !o[k] }));
  const A = f.art || {};
  const side = (label, tone, x) => {
    const disc = x.bunchesFull > x.bunches + 0.05;
    return (
      <div className={"rounded-md px-2.5 py-2 " + (tone === "pink" ? "bg-pink-50" : "bg-emerald-50")}>
        <div className={"text-[12px] font-semibold mb-1 " + (tone === "pink" ? "text-pink-600" : "text-emerald-600")}>{label}</div>
        <div className="text-[13px] text-[#1A1A2E] tabular-nums">
          {disc && <span className="line-through opacity-40 mr-1.5">{x.bunchesFull.toFixed(1)} bunches</span>}
          <span className={disc ? "text-emerald-600 font-bold" : ""}>{x.bunches.toFixed(1)} bunches</span> = {roundKg(x.kg)} kg
        </div>
        <div className="text-[11px] text-[#1A1A2E] mt-0.5">× ₹{x.rate}/kg = {disc && <span className="line-through opacity-40 mr-1">{rupee(x.costFull)}</span>}<span className={"font-semibold " + (tone === "pink" ? "text-pink-600" : "text-emerald-600")}>{rupee(x.cost)}</span></div>
      </div>
    );
  };
  const card = "rounded-xl border bg-white px-4 py-3.5";
  const head = "text-[13px] font-bold tracking-[0.04em] uppercase";
  return (
    <div className="mt-4 space-y-3.5">
      <div className="flex items-center gap-2 text-[12px] font-bold uppercase tracking-[0.08em] text-pink-600">🌸 Deal Check · Florals tab</div>
      {keys.length > 1 && (
        <div className="flex gap-1.5 flex-wrap">
          {keys.map(k => (
            <button key={k} onClick={() => setFk(k)}
              className={"px-3 py-1.5 rounded-lg text-[12.5px] border " + (k === fk ? "border-pink-400 bg-pink-50 font-semibold text-pink-700" : "border-gray-200 text-gray-600 hover:bg-gray-50")}>
              {detail[k].fnType || `Function ${Number(k) + 1}`} · {detail[k].fnDate || "—"}
            </button>
          ))}
        </div>
      )}
      <div className={card + " border-pink-200"}>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="min-w-0 flex-1">
            <div className="text-[12.5px] font-bold uppercase tracking-[0.05em] text-[#1A1A2E]">{f.fnType || "Function"} · {f.fnDate || "—"}</div>
            <div className="flex items-baseline gap-3.5 flex-wrap mt-0.5">
              <span className="text-sm font-semibold text-[#1A1A2E]">Total Floral</span>
              <span className="text-[24px] font-bold text-[#1A1A2E] tabular-nums">{rupee(f.total)}</span>
              <span className="text-[12.5px] font-semibold text-emerald-600 inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-emerald-500 inline-block" />Real {rupee(f.real)}</span>
              <span className="text-[12.5px] font-semibold text-pink-600 inline-flex items-center gap-1.5"><span className="w-[7px] h-[7px] rounded-full bg-pink-500 inline-block" />Artificial {rupee(f.artificial)}</span>
            </div>
          </div>
          <div className="shrink-0 text-[12px] font-semibold text-[#1A1A2E] px-3.5 py-1.5 rounded-full border border-pink-200 whitespace-nowrap">{realPct}% real / {100 - realPct}% artificial overall</div>
        </div>
      </div>
      {f.note && (
        <div className={card + " border-purple-200"}>
          <div className="text-[12px] font-bold uppercase tracking-[0.05em] text-purple-600 mb-1.5">📝 Floral preference for {f.fnType || "this function"}</div>
          <div className="text-[13px] text-[#1A1A2E] whitespace-pre-line">{f.note}</div>
        </div>
      )}
      <div className={card + " border-emerald-200"}>
        <div className="flex items-center justify-between mb-2">
          <span className={head + " text-emerald-600"}>🌹 Real flower mandi list ({f.mandi.length} flower{f.mandi.length === 1 ? "" : "s"})</span>
          <span className="text-sm font-bold text-emerald-600 tabular-nums">{rupee(f.real)}</span>
        </div>
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-gray-200 text-gray-500 text-[11.5px]">
            <th className="text-left font-semibold py-1.5">Flower</th><th className="text-right font-semibold py-1.5">Qty</th><th className="text-right font-semibold py-1.5">Rate</th><th className="text-right font-semibold py-1.5">Total</th>
          </tr></thead>
          <tbody>
            {f.mandi.map((m, i) => {
              const disc = m.buyQtyFull != null && m.buyQtyFull > m.buyQty;
              const k = "m" + i;
              return (
                <Fragment key={i}>
                  <tr className="border-b border-gray-100">
                    <td className="py-1.5 text-[#1A1A2E]">
                      <button onClick={() => toggle(k)} className="inline-flex items-center gap-1.5 text-left hover:text-blue-700" title="How this quantity builds up">
                        <span className="text-emerald-500">●</span>{m.name}{m.colour && <span className="text-[10.5px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 font-semibold">{m.colour}</span>}
                        <span aria-hidden="true" className={"text-gray-400 text-[10px] transition-transform " + (open[k] ? "rotate-90" : "")}>▸</span>
                      </button>
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-[#1A1A2E]" title={`Exact need ${m.need} ${m.unit}, rounded up to whole ${m.unit}s for purchase`}>
                      {disc && <span className="line-through opacity-40 mr-1.5">{m.buyQtyFull}</span>}
                      <span className={disc ? "text-emerald-600 font-bold" : ""}>{m.buyQty} {m.unit}</span>
                    </td>
                    <td className="py-1.5 text-right tabular-nums text-[#1A1A2E]">{rupee(m.rate)}/{m.unit}</td>
                    <td className="py-1.5 text-right tabular-nums font-semibold text-[#1A1A2E]">{rupee(m.cost)}</td>
                  </tr>
                  {open[k] && (
                    <tr className="bg-slate-50"><td colSpan={4} className="px-3 py-2">
                      <div className="text-[11.5px] text-gray-500 mb-1">Exact need {m.need} {m.unit}{m.needFull != null && m.needFull > m.need ? ` (before reuse credit ${m.needFull})` : ""} → bought as {m.buyQty} whole {m.unit}{m.buyQty === 1 ? "" : "s"}</div>
                      {m.contributors.map((c, ci) => (
                        <div key={ci} className="flex justify-between gap-3 text-[12px] py-0.5">
                          <span className="text-[#1A1A2E]">{c.el}{c.zone && c.zone !== "—" ? <span className="text-gray-400"> · {c.zone}</span> : null}{c.size && c.size !== "—" ? <span className="text-gray-400"> · {c.size}</span> : null}</span>
                          <span className="tabular-nums text-gray-600">×{c.elQty} × {c.per} = <b className="text-[#1A1A2E]">{c.qty} {m.unit}</b></span>
                        </div>
                      ))}
                    </td></tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          <tfoot><tr><td colSpan={3} className="text-right font-semibold py-2 text-[#1A1A2E]">Real Total</td><td className="text-right font-bold text-emerald-600 py-2 tabular-nums">{rupee(f.real)}</td></tr></tfoot>
        </table>
      </div>
      <div className={card + " border-pink-200"}>
        <div className={head + " text-pink-600 mb-2"}>🌺 Artificial bunches</div>
        <div className="grid grid-cols-2 gap-3.5">
          {side("🌹 Flower bunches", "pink", A.flower || { bunches: 0, bunchesFull: 0, kg: 0, rate: 0, cost: 0, costFull: 0 })}
          {side("🌿 Green bunches", "green", A.green || { bunches: 0, bunchesFull: 0, kg: 0, rate: 0, cost: 0, costFull: 0 })}
        </div>
        {mappedRows.length > 0 && (
          <div className="mt-2.5 rounded-md px-2.5 py-2 bg-blue-50 border border-blue-100">
            <div className="text-[12px] font-semibold text-blue-600 mb-1.5">🔗 Mapped substitutes{liveDetail ? <span className="ml-1.5 font-normal text-blue-400">· live from Build</span> : null}</div>
            {mappedRows.map((m, i) => {
              const item = mappedItemOf(m);
              const ph = itemPhotoOf(item);
              return (
                <button type="button" key={i} onClick={() => setMapOpen(m)} title="Full details"
                  className="w-full flex items-center gap-2.5 text-left text-[12px] py-1 text-[#1A1A2E] rounded hover:bg-blue-100/60">
                  {ph ? <img src={thumbUrl(ph, 36)} alt="" className="w-9 h-9 rounded object-cover border border-blue-200 shrink-0" /> : <span className="w-9 h-9 rounded border border-dashed border-blue-200 flex items-center justify-center shrink-0">📦</span>}
                  <span className="flex-1 min-w-0">
                    <span className="block font-semibold truncate">{item?.name || m.mappedName || "no item mapped"}</span>
                    <span className="block text-[11px] text-gray-500"><span>Artificial for:</span> {m.realFlowerName} · {m.qty} {m.unit}</span>
                  </span>
                  <span className="text-blue-600 font-semibold tabular-nums">{rupee(m.cost)}</span>
                </button>
              );
            })}
          </div>
        )}
        {mapOpen && (() => {
          const fl = flowerOf(mapOpen);
          return <MappingDetailModal flower={fl || { name: mapOpen.realFlowerName, unit: mapOpen.unit }} item={mappedItemOf(mapOpen)} need={{ qty: mapOpen.qty, unit: mapOpen.unit, cost: mapOpen.cost }} onClose={() => setMapOpen(null)} />;
        })()}
        <div className="flex justify-between items-center mt-2.5 pt-2 border-t border-gray-200">
          <span className="text-[13px] font-medium text-[#1A1A2E]">Total Artificial</span>
          <span className="text-[15px] font-bold text-pink-600 tabular-nums">{rupee(A.total ?? f.artificial)}</span>
        </div>
      </div>
      {(f.direct || []).length > 0 && (
        <div className={card + " border-blue-200"}>
          <div className={head + " text-blue-600 mb-2"}>📦 Direct from inventory</div>
          {f.direct.map((r, i) => (
            <div key={i} className="flex items-center gap-2 text-[13px] text-[#1A1A2E] py-0.5">
              <span className="font-semibold">{r.name}</span><span className="opacity-70 tabular-nums">× {r.qty} {r.unit}</span>{r.rate > 0 && <span className="opacity-70 text-[11.5px]">@ {rupee(r.rate)}</span>}
              <span className="ml-auto text-blue-600 font-semibold tabular-nums">{rupee(r.cost)}</span>
            </div>
          ))}
          <div className="flex justify-between items-center mt-2 pt-2 border-t border-gray-200">
            <span className="text-[13px] font-medium text-[#1A1A2E]">Total from inventory</span>
            <span className="text-[15px] font-bold text-blue-600 tabular-nums">{rupee(f.direct.reduce((a, r) => a + r.cost, 0))}</span>
          </div>
          <div className="text-[11px] text-[#1A1A2E] opacity-65 mt-1.5 italic">Included in Total Artificial above — manufactured pieces charged in full, so the real/artificial blend does not scale them.</div>
        </div>
      )}
      {(f.uncosted || []).length > 0 && (
        <div className={card + " border-amber-300"}>
          <div className="text-[13px] font-bold text-amber-600 mb-1.5">⚠ {f.uncosted.length} element{f.uncosted.length === 1 ? "" : "s"} not costed as florals</div>
          {f.uncosted.map((u, i) => (
            <div key={i} className="flex items-center gap-2 text-[13px] text-[#1A1A2E] py-0.5">
              <span className="font-semibold">{u.name}</span><span className="opacity-70">{u.zone} · ×{u.qty}</span><span className="ml-auto text-amber-600">{u.reason}</span>
            </div>
          ))}
          <div className="text-[12px] text-[#1A1A2E] mt-1.5 italic">Add these to the Rate Card under “florals” to price them from a flower recipe. Until then they bill as rental.</div>
        </div>
      )}
      <div className={card + " border-gray-200"}>
        <div className="flex items-center justify-between mb-2">
          <span className={head + " text-[#1A1A2E]"}>📋 Per-element breakdown ({f.elements.length} element{f.elements.length === 1 ? "" : "s"})</span>
          <span className="text-sm font-bold text-[#1A1A2E] tabular-nums">{rupee(f.total)}</span>
        </div>
        <table className="w-full text-[13px]">
          <thead><tr className="border-b border-gray-200 text-gray-500 text-[11.5px]">
            <th className="text-left font-semibold py-1.5">Element</th><th className="text-right font-semibold py-1.5">Qty</th><th className="text-right font-semibold py-1.5">Real %</th><th className="text-right font-semibold py-1.5">Real ₹</th><th className="text-right font-semibold py-1.5">Artif ₹</th><th className="text-right font-semibold py-1.5">Total</th>
          </tr></thead>
          <tbody>
            {f.elements.map((e, i) => (
              <tr key={i} className="border-b border-gray-100 align-top">
                <td className="py-1.5 text-[#1A1A2E]"><div className="font-medium">{e.name}</div><div className="text-[11px] text-gray-400">{e.zones.join(", ")}</div></td>
                <td className="py-1.5 text-right tabular-nums">{e.qty}</td>
                <td className="py-1.5 text-right tabular-nums">{Math.round(e.realPct)}%</td>
                <td className="py-1.5 text-right tabular-nums text-emerald-600">{rupee(e.real)}{e.invCost > 0 && <div className="text-[10px] text-blue-500">incl. {rupee(e.invCost)} inventory</div>}</td>
                <td className="py-1.5 text-right tabular-nums text-pink-600">{rupee(e.art)}</td>
                <td className="py-1.5 text-right tabular-nums font-semibold text-[#1A1A2E]">{rupee(e.total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function DeptIncomeModal({ eo, depts, startDept, onClose, liveFloralDetail = null, inventory = [], mandiCatalogue = [] }) {
  const d = startDept; // only the department this panel is for
  useEffect(() => {
    // A dialog opened on top of this one (the mapping details, data-nested-dialog) owns Escape — it closes that
    // one alone, not this whole panel too (test-agent finding B2, 2026-11-20).
    const onKey = (e) => { if (e.key === "Escape") { if (document.querySelector("[data-nested-dialog]")) return; e.stopPropagation(); onClose(); } };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);
  const inc = withSentTransport(eo?.deptIncome, eo) || {}; // Transport follows the trucks on the booking now, as Deal Check does (lib/ims/sentTrips)
  const cur = inc[d] || {};
  const grandAll = depts.reduce((s, x) => s + (Number(inc[x]?.total) || 0), 0);
  const lines = INCOME_LINES.map(([label, k]) => [label, Number(cur[k]) || 0]).filter(([, v]) => v > 0);
  const rows = Array.isArray(eo?.deptInventory?.[d]) ? eo.deptInventory[d] : [];
  const cs = invCalcSummary(rows);
  const dm = [...cs.dms];
  const calcLines = [
    ...(cs.hasCalc ? [["Base rent of the units we own", cs.full, "rate × quantity"]] : []),
    ...(cs.dateAdj !== 0 ? [[cs.dateAdj < 0 ? "Date category discount" : "Date category markup", cs.dateAdj, dm.length === 1 ? `×${dm[0]}` : "per function's date"]] : []),
    ...(cs.disc !== 0 ? [["Repeat / standing / reuse discount", cs.disc, "only the biggest one applies"]] : []),
    ...(cs.short > 0 ? [["Short stock, at production cost", cs.short, "units we have to make or buy"]] : []),
    ...(cs.other > 0 ? [["Truss, fabric, platform, print & other lines", cs.other, "quantity × rate"]] : []),
  ];
  const rupee = (n) => "₹" + Math.round(Math.abs(n)).toLocaleString("en-IN");
  return (
    <div className="ui-overlay-in fixed inset-0 z-[9100] flex items-center justify-center p-5" style={{ background: "rgba(10,10,20,0.85)" }} onClick={onClose}>
      <div className={"ui-pop-in bg-white rounded-2xl border border-gray-200 w-full max-h-[88vh] flex flex-col overflow-hidden " + (d === "Floral" ? "max-w-[900px]" : "max-w-[560px]")} onClick={e => e.stopPropagation()}>
        <div className="px-[18px] py-3.5 border-b border-gray-200 flex items-center justify-between">
          <div>
            <div className="text-[14.5px] font-bold text-[#1A1A2E] tracking-wide">🏦 Department Income</div>
            <div className="text-[12px] text-[#1A1A2E] uppercase tracking-[0.08em] mt-0.5">What {d} is earning off this deal</div>
          </div>
          <button onClick={onClose} className="px-2.5 py-1.5 rounded-md border border-gray-200 text-[#1A1A2E] text-sm leading-none hover:bg-gray-50">✕</button>
        </div>
        <div className="px-[18px] py-3.5 overflow-y-auto">
          <div className="rounded-[10px] border border-gray-200 overflow-hidden">
            <div className="px-3.5 py-2.5 bg-slate-50 text-[13.5px] font-bold text-[#1A1A2E] flex justify-between">
              <span>{DEPT_ICON[d]} {d} — Department Income</span><span className="tabular-nums">{rupee(Number(cur.total) || 0)}</span>
            </div>
            {lines.length === 0
              ? <div className="p-4 text-center text-[13px] text-[#1A1A2E]">No income for this department in the current deal.</div>
              : lines.map(([label, v], i) => (
                <div key={i} className="flex justify-between px-3.5 py-[9px] border-t border-gray-100 text-[13.5px]">
                  <span className="text-[#1A1A2E]">{label}</span><span className="text-[#1A1A2E] font-semibold tabular-nums">{rupee(v)}</span>
                </div>
              ))}
            <div className="flex justify-between px-3.5 py-2.5 border-t border-gray-200 text-[13px] text-[#1A1A2E]">
              <span>Share of project</span><span className="font-bold text-blue-600">{grandAll > 0 ? Math.round(((Number(cur.total) || 0) / grandAll) * 100) : 0}%</span>
            </div>
          </div>
          {rows.length > 0 && (
            <div className="rounded-[10px] border border-gray-200 overflow-hidden mt-3.5">
              <div className="px-3.5 py-2.5 bg-slate-50 text-[13.5px] font-bold text-[#1A1A2E] flex justify-between">
                <span>📦 {d} — blocked inventory, how it adds up</span><span className="tabular-nums">{rupee(cs.total)}</span>
              </div>
              {calcLines.map(([label, v, hint], i) => (
                <div key={i} className="flex justify-between gap-3 px-3.5 py-[9px] border-t border-gray-100 text-[13.5px]">
                  <span className="text-[#1A1A2E]">{label}{hint ? <span className="text-gray-400 text-[12px]"> · {hint}</span> : null}</span>
                  <span className={"font-semibold tabular-nums " + (v < 0 ? "text-emerald-700" : "text-[#1A1A2E]")}>{v < 0 ? "−" : (i > 0 ? "+" : "")}{rupee(v)}</span>
                </div>
              ))}
              {!cs.hasCalc && <div className="px-3.5 py-2 border-t border-gray-100 text-[12px] text-gray-400">This event was synced before the step-by-step breakdown existed — sync it to see base rent, date factor and discounts separately.</div>}
            </div>
          )}
          {d === "Floral" && (eo?.floralDetail
            ? <FloralDetailView detail={eo.floralDetail} liveDetail={liveFloralDetail} inventory={inventory} mandiCatalogue={mandiCatalogue} />
            : <div className="mt-3.5 rounded-lg bg-slate-50 px-3 py-2.5 text-[12px] text-gray-500 flex items-center gap-3 flex-wrap">
              <span className="flex-1 min-w-[200px]">Deal Check's Florals tab (mandi list, artificial bunches, per-element breakdown) is not saved for this event yet. It is pulled in by running Deal Check for this one event.</span>
              <PlanningSyncButton eventOrders={[eo]} onlyOrder={eo} force label="🔄 Load Deal Check details" />
            </div>)}
          <div className="text-[12px] text-[#1A1A2E] mt-2.5 leading-normal">General labour & supervisors are split across departments by each one's direct-income share. Truss steel → Tenting · masking/drape fabric → Fabric · platform & carpet → Tenting · genset → Lighting · everything else → by its category.</div>
        </div>
      </div>
    </div>
  );
}

// A small amber ⚠ on a calendar chip: the event changed in the last 48 hours (owner ask 2026-11-15). `tip` says what.
function ChangedMark({ tip }) {
  return (
    <span title={tip} aria-label={tip} role="img" className="ml-auto shrink-0 inline-flex text-amber-500">
      {/* a warning triangle, drawn - not a font glyph, so it sits centred at every size */}
      <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
        <path d="M8 1.6c.4 0 .8.2 1 .6l6 10.6c.4.8-.1 1.7-1 1.7H2c-.9 0-1.4-.9-1-1.7L7 2.2c.2-.4.6-.6 1-.6Z" fill="currentColor" />
        <rect x="7.25" y="5.4" width="1.5" height="4.6" rx=".75" fill="#fff" />
        <circle cx="8" cy="12" r=".9" fill="#fff" />
      </svg>
    </span>
  );
}

// ── Mandi Shopping List (Floral) — one tab per function, pure derivation ──
// colorVariant — the salesperson's colour pick in Deal Check (ranked preference or the legacy single
// pick), carried through calcFnFloralSourcingCost's own breakdown (StudioApp.jsx) so the purchase
// manager sees WHICH colour to actually buy, not just a bare flower name. price: f.rate IS the real
// mandi rate this flower costed at (qty already whole-unit — f.cost = qty × rate at the source).
// Older snapshots captured before `rate` existed have no such field, so those fall back to the
// previous cost÷qty approximation rather than showing no price at all — only ever a stand-in for a
// snapshot nobody has regenerated since.
function seedRowsFromFlowers(flowersArr) {
  return (flowersArr || []).filter(f => !f.artificial && (Number(f.qty) || 0) > 0).map(f => {
    const price = (typeof f.rate === "number" && f.rate > 0) ? f.rate : (f.qty ? Math.round(((Number(f.cost) || 0) / f.qty) * 100) / 100 : 0);
    return { name: f.name, unit: f.unit || "", projQty: Number(f.qty) || 0, projCost: Number(f.cost) || 0, qty: Number(f.qty) || 0, price, colorVariant: f.colorVariant || null, colorPrefs: f.colorPrefs || null };
  });
}
// A reuse-transfer row (`reuse: true`) carries a flat signed `amount` (in, +; out, −) instead of
// qty × price — flowers moved from one function to another, not bought (addReuseTransfer below).
function mandiRealTotalOf(rows) { return (Array.isArray(rows) ? rows : []).reduce((s, r) => s + (r.reuse ? (Number(r.amount) || 0) : (Number(r.qty) || 0) * (Number(r.price) || 0)), 0); }

// A SINGLE pure function of (deptData, fp) — the department's own saved data and Studio's floral
// plan — computing every tab, which rows belong to which, and the one grand total every other figure
// (the footer, the Actuals card, the printed PDF, realMandi/Studio's P&L) must agree with.
//
// Root cause of three straight regression-review findings (2026-11-14, rounds 2-4): `saveMandi` used
// to re-derive `mandiTabs`/`anyRealShoppingExists`/`ownsStoredEntry` from the PRE-save deptData, then
// hand-adjust the one tab being saved on top — any change this save ALSO makes to those derived
// values (e.g. archiving a disowned entry in the very same save that overwrites it) left the SAVED
// total disagreeing with what the screen would show one render later, because the two were computed
// two different ways. Calling this ONE function on `deptData` for display and on `{...deptData,
// ...patch}` for the save (saveMandi, below) makes that structurally impossible — both always use the
// exact same logic on the exact same shape of input, the saved value IS what the next render would
// derive, there is no second, divergent code path left to disagree with it.
// A Mandi Prices flower set to 🔗 Mapping (its artificial version is one specific inventory item - "Rajnigandha 3ft" -> "Rajni chain
// 4ft") is never bought at the mandi: it is reserved and loaded as that inventory item (Floral's Inventory blocked). Owner ask
// 2026-12-02: "Rajni chain actuals mein nahi aayega, hamesha inventory block mein". Since 2026-12-06 that holds only for a Mapping
// flower switched to "100% inventory" (mapIsFull); any other Mapping flower's real share is bought like any flower. Deal Check's own plan has skipped it since
// 2026-11-30 (floralCost), but an older snapshot or a row logged before then still carried it into Actuals - dropped here from the
// tabs' plans and from every row shown or totalled. mappingKeys: lowercased names of the Mapping flowers.
const mandiNameKey = (n) => String(n || "").trim().toLowerCase();
const isMappingRow = (r, mappingKeys) => {
  if (!r || r.reuse || r.swapFor || !mappingKeys || !mappingKeys.size) return false;
  const k = mandiNameKey(r.name);
  if (mappingKeys.has(k)) return true;
  // "Rajnigandha 3ft (White)" - a colour variant of a Mapping flower
  for (const m of mappingKeys) if (k.startsWith(m + " (")) return true;
  return false;
};
const dropMappingRows = (rows, mappingKeys) => (Array.isArray(rows) && mappingKeys && mappingKeys.size ? rows.filter((r) => !isMappingRow(r, mappingKeys)) : rows);
function deriveMandiView(deptData, fpIn, mappingKeys = null) {
  // the plan without Mapping flowers (see isMappingRow above)
  const fp = mappingKeys && mappingKeys.size && fpIn ? {
    ...fpIn,
    flowers: dropMappingRows(fpIn.flowers, mappingKeys),
    byFn: Array.isArray(fpIn.byFn) ? fpIn.byFn.map((e) => ({ ...e, flowers: dropMappingRows(e.flowers, mappingKeys) })) : fpIn.byFn,
  } : fpIn;
  const fpByFn = Array.isArray(fp?.byFn) ? fp.byFn : [];
  const legacyMandiLines = Array.isArray(deptData?.mandiLines) ? deptData.mandiLines : null;
  const mandiLinesByFn = (deptData?.mandiLinesByFn && typeof deptData.mandiLinesByFn === "object") ? deptData.mandiLinesByFn : {};
  // Real spend rescued from a disowned (orphaned) slot right before it would have been overwritten by
  // a different, later function's own save landing on the same reused numeric key — see saveMandi's
  // own comment for how an entry gets here. Permanent and never re-attributed to any live function;
  // always counted in the grand total, shown under its own read-only, flagged tab.
  const mandiLinesArchived = Array.isArray(deptData?.mandiLinesArchived) ? deptData.mandiLinesArchived : [];
  // Identity tag for each mandiLinesByFn entry, stamped by saveMandi — this function's date/venue/label
  // AT THE TIME it was logged. A later function REMOVAL reindexes Studio's own local Deal Check state
  // but never touches this IMS-owned field — if function 2 is removed and function 3 becomes function
  // 2, mandiLinesByFn["2"] (function 3's OLD money, logged before the removal) would otherwise
  // silently render as if it belongs to the NEW function 2 (the exact array-index identity risk the
  // Sangeeta incident was about — see persistDeptSnapshot's own "REFUSE TO STAMP A DIFFERENT
  // FUNCTION'S IDENTITY" guard for the same class of bug, same fix shape: verify identity before
  // trusting an index, don't just trust the index).
  const mandiLinesByFnMeta = (deptData?.mandiLinesByFnMeta && typeof deptData.mandiLinesByFnMeta === "object") ? deptData.mandiLinesByFnMeta : {};
  const liveFnByIdx = new Map(fpByFn.map(e => [String(e.fnIdx), e]));
  // A stored entry counts as belonging to the function CURRENTLY at that index only when there's no
  // identity tag yet (pre-existing data, logged before this check existed — trusted as it always was,
  // no worse than before) or the tag's own date+venue+label still match what's there now. Date+venue
  // alone can't tell apart two functions sharing both (a Haldi and a Mehendi at the same venue, same
  // day, is routine) — the function's own label (type) is part of its identity too, same as
  // persistDeptSnapshot's own type+date collision check. Disowned by either test (mismatch, or no
  // live function at that index at all) means this money is NEVER silently shown as the wrong
  // function's, or dropped — it surfaces under its own flagged tab so a human can reconcile it.
  const ownsStoredEntry = (fnIdx) => {
    const meta = mandiLinesByFnMeta[fnIdx];
    const live = liveFnByIdx.get(String(fnIdx));
    if (!live) return false;
    if (!meta) return true;
    return meta.date === (live.fnDate || "") && meta.venue === (live.fnVenue || "") && meta.label === (live.fnLabel || "");
  };
  const storedForFn = (fnIdx) => (ownsStoredEntry(fnIdx) ? mandiLinesByFn[fnIdx] : undefined);
  const orphanFnTabs = Object.keys(mandiLinesByFn)
    .filter(k => Array.isArray(mandiLinesByFn[k]) && mandiLinesByFn[k].length > 0 && !ownsStoredEntry(k))
    .map(k => ({ key: `orphanfn:${k}`, label: `⚠️ Unmatched (was function ${Number(k) + 1})`, flowers: [], fnIdx: k, orphaned: true }));
  // Permanent, read-only (never re-attached to any live function, never overwritable) — view-only
  // record of real spend rescued from a reused slot, see saveMandi's own comment.
  const archivedTabs = mandiLinesArchived.map((a, i) => ({ key: `archived:${i}`, label: `📦 Archived (${a.meta?.label || "removed function"})`, flowers: [], archived: true, rows: a.rows }));
  const legacyFlowers = (Array.isArray(fp?.flowers) ? fp.flowers : []).filter(f => !f.artificial);
  // fpByFn empty means this floralPlan was captured BEFORE this feature shipped (an already-booked
  // deal not yet re-synced) — fall back to one single "Combined" tab seeded from the old whole-event
  // fp.flowers, exactly the old single-list behaviour, rather than showing nothing just because
  // there's no per-function split to offer yet.
  const mandiTabs = fpByFn.length > 0
    ? [
        ...(legacyMandiLines ? [{ key: "legacy", label: "Already logged", flowers: legacyFlowers }] : []),
        ...fpByFn.map(e => ({ key: `fn:${e.fnIdx}`, label: e.fnLabel + (e.fnVenue ? ` · ${e.fnVenue}` : "") + (e.fnDate ? ` · ${e.fnDate}` : ""), flowers: e.flowers, fnIdx: e.fnIdx, carried: e.carried, carriedFrom: e.carriedFrom })),
        ...orphanFnTabs,
        ...archivedTabs,
      ]
    : [{ key: "legacy", label: legacyMandiLines ? "Already logged" : "Combined", flowers: legacyFlowers }, ...orphanFnTabs, ...archivedTabs];
  // A tab's own raw stored rows — legacy reads the flat field, an archived tab always trusts its own
  // permanent record, an orphan tab (already flagged as unmatched) always trusts its own raw entry,
  // and a live function tab only trusts its entry when ownsStoredEntry confirms the identity tag
  // still matches.
  const rawStoredFor = (t) => (t.key === "legacy" ? legacyMandiLines : t.archived ? t.rows : t.orphaned ? mandiLinesByFn[t.fnIdx] : storedForFn(t.fnIdx));
  // Is there any REAL spend whose owning function is ambiguous/unknown right now — the flat legacy
  // list, an orphaned entry, or an archived one? (Deliberately NOT a live function's own correctly-
  // owned entry — that money is already unambiguously attributed to its own function and must never
  // suppress a DIFFERENT, sibling function's own untouched plan; confirmed bug, 2026-11-14 regression
  // review, fourth pass: gating on ANY mandiLinesByFn entry made logging Haldi's own real spend
  // silently zero out Wedding's own still-unlogged plan too.) A function tab with nothing logged of
  // its OWN contributes its seeded plan to the grand total UNLESS such ambiguous real spend exists
  // somewhere — in that case it contributes nothing, since that unattributed money might already be
  // this function's (confirmed bug, rounds 1-2: an untouched tab's own plan was added on top of
  // legacy/orphan spend that, in practice, already covered it).
  const anyUnknownRealSpend = (legacyMandiLines?.length > 0) || mandiLinesArchived.length > 0 || orphanFnTabs.length > 0;
  const fallbackRowsFor = (t) => (t.fnIdx != null && anyUnknownRealSpend ? [] : seedRowsFromFlowers(t.flowers));
  // Logged rows keep what was bought; the planned side is re-read from Deal Check's current plan
  // (withLivePlan, lib/ims/mandiLivePlan.js). Archived/orphan tabs have no live plan and stay as stored.
  // the old flat "Already logged" list beside per-function tabs is never appended to (withLivePlan's append note)
  const appendFor = (t) => !(t.key === "legacy" && fpByFn.length > 0);
  const mandiRowsOfTab = (t) => { const stored = rawStoredFor(t); return dropMappingRows(Array.isArray(stored) ? withLivePlan(stored, seedRowsFromFlowers(t.flowers), { append: appendFor(t) }) : fallbackRowsFor(t), mappingKeys); };
  // The ONE figure billing (the Actuals card/PDF, Studio's P&L via realMandi) must ever use — every
  // tab summed, never just whichever one happens to be open on screen.
  const mandiGrandReal = mandiTabs.reduce((s, t) => s + mandiRealTotalOf(mandiRowsOfTab(t)), 0);
  return { mandiTabs, legacyMandiLines, mandiLinesByFn, mandiLinesByFnMeta, mandiLinesArchived, liveFnByIdx, ownsStoredEntry, rawStoredFor, fallbackRowsFor, mandiRowsOfTab, mandiGrandReal, anyUnknownRealSpend };
}

// ═══ A TRUCK'S VEHICLE / DRIVER / PHONE BOX ═══
//
// These used to save on EVERY keystroke. setTruck goes through setEventOrders, which upserts the
// whole event_orders row — the deal's entire blob — and JSON.stringifies every order it holds to
// work out what changed. A number plate is eight characters, so it was eight full-row writes, and
// the box ran a second or more behind the typing (owner's screen recording, 2026-11-19).
//
// The box keeps what is being typed itself, so it is always instant, and saves once the typing
// stops. It also saves at once on blur, and on unmount, so a value is never left only in here.
//
// Declared at module level, NOT inside DepartmentOpsTab: a component defined inside another is a
// new type on every render, which remounts it and takes the caret with it — the very bug this is
// meant to fix.
const TRUCK_FIELD_SAVE_MS = 600;
// Truck length in ft: digits only, capped at 2 (fleet trucks/trailers run well under 100ft).
const truckSizeFt = (v) => String(v ?? "").replace(/\D/g, "").slice(0, 2);
// `clean` (optional) is applied to every keystroke, so what cannot be in the field never appears in
// it — the phone box takes phone10 and a letter simply does not type.
function TruckTextBox({ value, onCommit, clean, ...rest }) {
  const [draft, setDraft] = useState(value ?? "");
  const typing = useRef(false);
  const timer = useRef(null);
  const pending = useRef(null);
  const sent = useRef(null);
  // onCommit closes over this render's props; held in a ref so a pending save never fires a stale one
  const commit = useRef(onCommit);
  commit.current = onCommit;

  // Take the saved value when this box is NOT the one being typed into — another tab's edit, or a
  // vehicle picked off the fleet. Take it WHILE typing too if it came back different from what was
  // sent up: that is the caller having corrected it (a quantity clamped to the truck's room), and
  // leaving the box showing the rejected figure would be a lie.
  useEffect(() => {
    const v = value ?? "";
    if (!typing.current || (sent.current !== null && String(v) !== String(sent.current))) setDraft(v);
  }, [value]);

  const flush = () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    if (pending.current !== null) { const v = pending.current; pending.current = null; sent.current = v; commit.current(v); }
  };
  // Typed, then the truck is collapsed or the tab left without blurring — still saved.
  useEffect(() => flush, []);

  return (
    <input
      {...rest}
      value={draft}
      onFocus={() => { typing.current = true; }}
      onChange={(e) => {
        const v = clean ? clean(e.target.value) : e.target.value;
        setDraft(v);
        pending.current = v;
        if (timer.current) clearTimeout(timer.current);
        timer.current = setTimeout(flush, TRUCK_FIELD_SAVE_MS);
      }}
      onBlur={() => { typing.current = false; flush(); }}
    />
  );
}

const NO_OPS_ROWS = []; // one stable empty list while a department's Ops rows are on their way

export default function DepartmentOpsTab({ onsiteOnly = false, pickerSlot = null, prodRequests = [], functions = [], eventOrders, setEventOrders, inventory, setInventory, blocks, applyBlocksRpc = null, settings, setSettings, trussInv, setTrussInv, authUser, amendRequests, focusEventId, focusSearch, focusLeadEntry, onFocusHandled, onGoToCalendar, autoPdfFor, onAutoPdfDone, supervisors = [], rateCardCategories = [], rcItems = [], purchase = [] }) {
  const [guestChallanOpen, setGuestChallanOpen] = useState(false);
  const catDeptCfg = (settings && settings.categoryDepartments && typeof settings.categoryDepartments === "object") ? settings.categoryDepartments : {};
  const catToDept = (cat) => sharedCatToDept(cat, catDeptCfg);
  // A labour usage row belongs to the department Deal Check charged it to (ur.dept — the item's own
  // category); a plan synced before that was recorded falls back to its sub-category.
  // a sub-category's department as Labours splits it: its map entry / keyword, else its category's (makeSubcatDept)
  const subcatDept = useMemo(() => makeSubcatDept(inventory, catDeptCfg), [inventory, settings?.categoryDepartments]); // eslint-disable-line react-hooks/exhaustive-deps
  // the crew pool by the rule as it stands now (the item's own department, else its sub-category's) - not the pool an older sync
  // recorded (ur.dept), so a Floral item is in Floral's crew and never in Structure's, re-synced or not (lib/ims/deptCrew usageDept)
  const usageDept = (ur) => poolLabourDept(ur?.ownDept || subcatDept(ur?.sub));
  const dihari = settings?.dihariSchemes || {};
  const [confirm, confirmDialog] = useConfirm();
  const isAdmin = authUser?.role === "Admin" || authUser?.id === "u_admin";
  const canManpower = hasIMSPerm(authUser, "events_manpower");
  // Edit Access/per-user override, Admin → Users & Roles → Planning tab (Dept Ops is one of its
  // sub-tabs). Planning only declares "ve" — View + Edit, no separate Delete — so every delete
  // action here (an expense, a crew slot, a movement, a truck) is gated the same way as any other
  // edit. Deliberately separate from canManpower above: that one specific permission (events_manpower)
  // already gates crew-count edits and must keep doing so on its own, not be folded into this.
  const canEditPlanning = hasTabPerm(authUser, settings, "ims", "planning", "edit");
  // The day-wise plan's day crew, reset and in-house / vendor split: editable by whoever can edit the shift counts beside them
  // (Planning edit), not only "Manage Manpower" - the day box sat greyed out next to shift boxes the same person could change
  // (owner ask 2026-12-15).
  const canEditCrew = canManpower || canEditPlanning;
  // This user's allowed departments — an explicit grant (user.departments, set in Admin -> Users &
  // Roles) if present, else the same role-name inference this screen always used (e.g. "Dept Head
  // - Tenting" -> Tenting). null = unrestricted (sees every department), same as before this
  // existed for Admin/Sales/any role that doesn't name one.
  const myDepts = useMemo(() => userDepartments(authUser), [authUser]);
  const roleDept = myDepts && myDepts.length === 1 ? myDepts[0] : null; // the common single-dept case — locks the picker to a badge, same as before
  // 🎨 Paint (owner ask 2026-11-01) is a view on the bar, not one of the ops departments: no income, crew or book of its own -
  // it lists the event's repainted items (PaintDeptView). Shown to whoever sees every department, or is given Paint.
  const PAINT = "Paint";
  const deptOptions = [...(isAdmin || !myDepts ? DEPTS : DEPTS.filter((d) => myDepts.includes(d))), ...(!onsiteOnly && (isAdmin || !myDepts || myDepts.includes(PAINT)) ? [PAINT] : [])]; // the Site-Supervisor-view-only role never gets Paint (its view prints paint costs)
  // the departments a PDF book is made for
  const bookDepts = deptOptions.filter((d) => d !== PAINT);

  const [dept, setDept] = useState(roleDept || deptOptions[0] || "Floral");
  // this tab's own PDF: its shared book's name when it has one ("Fabric & Tenting")
  const deptBookName = (SHARED_BOOKS.find(g => g.includes(dept)) || [dept]).join(" & ");
  const [exportNote, setExportNote] = useState("");
  // Ambria's properties and in-house venues (venues table) - to find the supervisors fixed at the event's venue for the PDF cover
  const inhouseVenues = useInhouseVenues(true);
  // the properties and in-house venues together - what a supervisor's "fixed at" venues are looked up in
  const venuePlaces = useMemo(() => [...inhouseVenues.properties, ...inhouseVenues.inhouse], [inhouseVenues.properties, inhouseVenues.inhouse]);
  // The supervisors fixed at this event's venues (Admin → Settings → 👷 Supervisors) - shown in the header when nobody has been picked
  // for the event (owner ask 2026-11-25), the same people the PDF cover names.
  const venueSupervisorsOf = (eo) => siteSupervisorsFor(settings, [...(Array.isArray(eo?.functionsDetail) ? eo.functionsDetail.map((f) => f?.venue) : []), eo?.venue], venuePlaces, supervisors, inhouseVenues.inhouse);
  const [search, setSearch] = useState("");
  const [leadEntry, setLeadEntry] = useState(null); // LMS entry no of the lead we arrived from
  // Month shown by the event picker below. Starts on the current month and is nudged, once, to a
  // month that actually has events — see the effect further down.
  const _now = new Date();
  const [pickMonth, setPickMonth] = useState({ y: _now.getFullYear(), m: _now.getMonth() });
  // Which date the phone layout has open. Desktop shows every day's events in the grid at once
  // and never needs this; on a phone the grid is dates only, so one has to be chosen to list.
  const [pickDay, setPickDay] = useState(null);
  // Legend dot clicked (its code, e.g. "AP"/"MKT"/"ADD") to show only that venue's events on the
  // picker grid; null shows every venue, same as before this existed. Click the active dot again
  // to clear it (toggle, not a separate "clear" control).
  const [venueFilter, setVenueFilter] = useState([]); // venue codes picked on the legend - several at once; none = every venue
  // "👷 My events" (Site-Supervisor-view-only role): the calendar shows only the events this login is the Site Supervisor of
  const [myOnly, setMyOnly] = useState(false);
  const mySupervisorIds = useMemo(() => (onsiteOnly ? supervisorIdsOfUser(authUser, supervisors) : []), [onsiteOnly, authUser, supervisors]);
  const [selId, setSelId] = useState(null);
  // Which venue of the booking the loading screen shows (owner ask 2026-12-10): the calendar date that opened it, or one
  // picked on the "Loading for" chips. { eventId, key } - only counts for that event; null key = every date.
  const [loadStopPick, setLoadStopPick] = useState(null);
  // True only while the PDF started from Deal Check is being built: that book shows all three carpets sales picked for a
  // floor; the PDF made here in Planning shows just the one Planning decided (the three only until it is decided).
  const pdfAllCarpetsRef = useRef(false);
  const carpetGateOpenRef = useRef(false); // the "Carpet not selected" message is on screen
  const [carpetMore, setCarpetMore] = useState(null); // key of the carpet floor whose carpet picker (modal) is open
  const [zoomImg, setZoomImg] = useState(null); // click-to-enlarge lightbox (ops needs a clear big photo)
  // The Fixed Venues' standing stock — shared with the Site Supervisor page's own book button,
  // which needs the exact same "📌 Fixed at venue" pages (lib/ims/useFixedVenueSettings.js).
  const fvSettings = useFixedVenueSettings(settings);
  // Admin → Transport's venue list (one settings row): the venue's standard genset counts, for the Lighting book's Power page
  // on an event synced before Studio sent each function's own gensets (lib/ims/gensetPlan). Read with truckCap below.
  const [trVenues, setTrVenues] = useState([]);
  const [supPickFor, setSupPickFor] = useState(null); // the event whose Site Supervisor picker is open (header: name + "Add supervisor" button)
  // closed when another event is opened - an unmounted <select> never blurs, so going back would reopen it
  useEffect(() => { setSupPickFor(null); }, [selId]);
  const [opsViewRaw, setOpsView] = useState("planning"); // "planning" | "onsite" — split on-site (receiving/dismantle) into its own view
  // onsiteOnly (Planning sub-tab "Dept Ops: Site Supervisor view only"): the department bar stays; each department shows its Inventory blocked tile (no income, changes, fixed-venue stock or other planning tiles) AND the on-site cards (Receiving, Dismantle & routing, On-site crew) together, with the Department Head / Site Supervisor switch hidden
  const opsView = opsViewRaw;
  // The mini calendar that used to sit in this rail is gone — the IMS Calendar tab is the one
  // calendar, and clicking an event there lands here with that event already selected. Its
  // date-filter state went with it; the search box still narrows the list.
  const [mandiQuery, setMandiQuery] = useState(""); // autocomplete text for adding a mandi flower
  const [mandiHowOpen, setMandiHowOpen] = useState(null); // the shopping-list flower whose "how" breakdown is open (one at a time)
  const [newTool, setNewTool] = useState(""); // text for adding an essential tool to the template
  // The activity log opens from the bell in the event header. It is a notification, not a
  // section of the page: a permanent panel meant an event with two edits pushed everything
  // below it down to say so, on every visit. Closed by default, and the bell only appears when
  // there is something to show.
  const [logOpen, setLogOpen] = useState(false);
  // ── THE CONTENT BLOCKS LIVE IN A MODAL ──
  // The page is a grid of summary tiles; opening one puts that block's full body in a dialog.
  // Six stacked blocks, several of them long tables, meant the figure you wanted was always a
  // scroll away from the figure you wanted to compare it to. `modal` holds the key of the block
  // currently showing, or null for the tile grid.
  //
  // The blocks themselves are NOT moved or re-parented to do this: they stay exactly where they
  // are in the tree, inside one container that is either hidden or promoted to a dialog, and
  // each block hides itself unless it is the open one. That keeps every block's JSX untouched —
  // no fragments to mis-close around bodies hundreds of lines long — and leaves their inputs
  // mounted, so a half-typed truck number survives opening and closing the dialog.
  const [modal, setModal] = useState(null);
  // ── "ADD A SITE" MENU ──
  // A real popover, not a <select>. The option list of a native select is drawn by the OS, so
  // none of it can be styled — the dates and day-offsets could only ever be crammed into one
  // line of plain text per row. position:fixed with measured coordinates because this card sets
  // overflow-hidden, which would clip an absolutely-positioned menu. Same approach FlowerPicker
  // in components/ui already uses for the same reason.
  const [siteMenu, setSiteMenu] = useState(false);
  // its search box (lib/ims/siteSearch rankSites): what is typed, and the row the arrow keys are on - both cleared each time it opens
  const [siteQuery, setSiteQuery] = useState("");
  const [siteHi, setSiteHi] = useState(0);
  useEffect(() => { if (siteMenu) { setSiteQuery(""); setSiteHi(0); } }, [siteMenu]);
  const siteBtnRef = useRef(null);
  const [siteMenuPos, setSiteMenuPos] = useState({ top: 0, left: 0, width: 0 });
  useEffect(() => {
    if (!siteMenu) return undefined;
    const place = () => {
      const r = siteBtnRef.current?.getBoundingClientRect();
      if (!r) return;
      // Held inside the viewport. Anchored at the button's left edge at 280px, the menu ran off
      // the right of a phone screen whenever the button sat past the middle — cutting off the
      // same-day / ±days badge, which is the part you pick a site by.
      const gap = 12;
      const vw = document.documentElement.clientWidth;
      const width = Math.min(Math.max(r.width, 280), vw - gap * 2);
      const left = Math.max(gap, Math.min(r.left, vw - width - gap));
      setSiteMenuPos({ top: r.bottom + 6, left, width });
    };
    place();
    const onDown = (e) => { if (!siteBtnRef.current?.parentElement?.contains(e.target)) setSiteMenu(false); };
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); setSiteMenu(false); } };
    // mousedown, not click: a click listener fires after the option's own handler has already
    // re-rendered the list, so the menu closed before the pick registered.
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [siteMenu]);
  // Tracked in JS, not just CSS, because two behaviours can't be expressed in a class: locking
  // the page behind the sheet, and swallowing a backdrop tap. 639px is the pixel below Tailwind's
  // `sm`, so this flips on exactly the same line the classes below do.
  const [isPhone, setIsPhone] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 639px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  const modalCls = (k) => (modal === k ? "" : " hidden");
  // ── EVENT PLANS (truss / carpet / overlay-cushion-cover) ──
  // Moved to lib/ims/eventPlans.js (shared with the department production book, which needs the
  // exact same plans). Lazy, same as before: `sel` (the open event) is declared further down this
  // component, so `plans()` must not run until something actually calls one of these — a direct
  // `makeEventPlans({ sel, ... })` call here would read `sel` before its own declaration.
  let _plans = null;
  const plans = () => (_plans ||= makeEventPlans({ sel, inventory, blocks, eventOrders, settings, trussInv }));
  const trussPlanOf = () => plans().trussPlanOf();
  // ── WHICH TRUSS EACH PIECE LINE IS FOR, LIVE ── "Truss pillar 12ft" → [{ fnIdx, zone, type: "Single U ×2 pole", qty }], worked out
  // from the event's own zones (the truss plan above, the same one the setup book prints) - so the type shows without opening Deal
  // Check (owner ask 2026-11-21: "bina deal check ke nhi hoga?"). Same pieces rule as Deal Check's Tenting lines: FOC and Repeat
  // trusses load nothing; a beam set under a pillar joins its size's beam line.
  // Zone names as Studio's zone settings write them ("Centre Lounge", not the key "centrelounge") - the setup book reads the same list
  const [zoneDefLabels, setZoneDefLabels] = useState({});
  useEffect(() => {
    let off = false;
    (async () => {
      try {
        let v = await kvGet(ZONE_DEF_SK);
        for (let i = 0; i < 2 && typeof v === "string"; i++) { try { v = JSON.parse(v); } catch { break; } }
        const m = {}; Object.entries(v?.meta || {}).forEach(([k, z]) => { if (z?.label) m[k] = z.label; });
        if (!off) setZoneDefLabels(m);
      } catch { /* built-in names */ }
    })();
    return () => { off = true; };
  }, []);
  let _trussUse = null;
  const liveTrussUseOf = (name) => {
    if (!_trussUse) {
      _trussUse = new Map();
      const add = (nm, u) => { if (!(u.qty > 0)) return; const a = _trussUse.get(nm) || []; a.push(u); _trussUse.set(nm, a); };
      try {
        trussPlanOf().forEach(z => {
          const { row, pv } = z;
          if (!row || !pv?.topology || isTrussFoc(row)) return;
          // a Truss Repeat zone is listed too, marked (owner report 2026-12-02) - Deal Check sends its pieces with trussUse[].repeat
          const rep = repeatCatFor(z.fn?.zones?.[z.zk], "truss") ? { repeat: true } : {};
          // the truss's own size ("38.25 × 14 ft", box "13.5 × 50.25 × 12 ft") - owner ask 2026-12-02: "stage kitne by kitne ka lag raha"
          const size = trussDimsText(row).replace(/\s*(box|U) truss.*$/i, "");
          if (size) rep.size = size;
          const mode = trussBaseArea(row).mode;
          const type = [mode === "box" ? "Box" : mode === "singleU" ? "Single U" : (mode || ""), Number(row.trussQty) > 1 ? `×${row.trussQty}` : "", row.trussMaterial ? String(row.trussMaterial) : ""].filter(Boolean).join(" ");
          const zone = z.fn?.zoneNames?.[z.zk] || zoneDefLabels[z.zk] || String(z.zLabel || z.zk).replace(/\s*\(truss #\d+\)$/, "");
          // the Truss plan's own pillar / beam edits win, same pieces the list's lines carry (lib/ims/trussPlanEdits)
          const pcs = {};
          trussZonePieces(z, sel?.deptOps?.Tenting?.trussPlan?.[z.key] || null, trussInv).forEach(p => { pcs[p.name] = (pcs[p.name] || 0) + p.n; });
          Object.entries(pcs).forEach(([nm, n]) => add(nm, { fnIdx: z.fi, zone, type, qty: n, ...rep }));
          if (pv.batta?.rftWithBuffer > 0) add("Batta", { fnIdx: z.fi, zone, type, qty: pv.batta.rftWithBuffer, ...rep });
        });
      } catch (e) { console.warn("[deptOps] live truss use failed", e); }
    }
    if (_trussUse.has(name)) return _trussUse.get(name);
    // a list saved before the material was in the name ("Truss pillar 10ft"): every material's pieces of that size
    const legacy = [];
    _trussUse.forEach((u, nm) => { if (nm !== name && legacyTrussPieceName(nm) === name) legacy.push(...u); });
    return legacy.length ? legacy : null;
  };
  const fabricEntriesOf = () => plans().fabricEntriesOf();
  const fabricPalettesOf = () => plans().fabricPalettesOf();
  const carpetPlanOf = () => plans().carpetPlanOf();
  const elementPlanOf = () => plans().elementPlanOf();
  const zoneLabelFor = (fn, zk) => plans().zoneLabelFor(fn, zk);
  // ── THE PANEL: inline from sm up, a bottom sheet on a phone ──
  // Opening in place works on the desktop grid because the tiles sit four to a row and stay in
  // view beside the panel. On a 390px column the tiles are stacked one per row, so "inline under
  // the tiles" puts the panel a screen and a half below the tap — it reads as nothing having
  // happened. Same DOM either way; only these three class strings differ, so a block never has to
  // be moved or re-parented to change which form it takes.
  // Blurred as well as dimmed on a phone: with only a tint, the tiles and figures behind the
  // sheet stayed sharp enough to read and competed with it. sm:backdrop-blur-none because from
  // sm this same element is the plain inline wrapper, where a blur would frost the page itself.
  const PANEL_WRAP = "fixed inset-0 z-50 flex items-end bg-gray-900/30 backdrop-blur-md sm:static sm:z-auto sm:block sm:bg-transparent sm:backdrop-blur-none";
  // On a phone the close button floats just above the sheet, on the dimmed backdrop, instead of
  // taking a row inside it — that row was ~40px of empty sheet above the content. So the card is
  // `relative` and not overflow-hidden below sm (the button sits outside its box); the body
  // takes the rounded top and clips its own scroll instead. From sm the bar is back inside.
  // The sheet is a translucent pane over the already-blurred backdrop. It carries no
  // backdrop-filter of its own on purpose: a backdrop-filter makes an element the containing
  // block for position:fixed descendants, and the "Add a site" menu inside it is fixed-positioned
  // from viewport coordinates — it would open offset by the sheet's own position.
  // No sm:overflow-hidden. It used to clip to the rounded corners there, but PANEL_BODY's own
  // sm:p-4 padding already keeps every child inset from this edge — nothing was actually bleeding
  // past the corners for it to clip. Keeping it was the reason the inventory list's own sticky
  // column header (further down, its own overflow-hidden already dropped for the same reason)
  // still never stuck to the page scroll: this ancestor became its own scroll container for
  // sticky-positioning purposes, trapping the header inside a box that never itself scrolls.
  // ── max-sm:, NOT a bare utility + its sm: override ──
  // `max-h-[85vh]` (base) + `sm:max-h-none`, and `overflow-y-auto` (base) + `sm:overflow-visible`,
  // both target the SAME computed property from two rules of equal specificity — which one wins at
  // the sm breakpoint then depends on which rule Tailwind happened to emit LATER in the generated
  // stylesheet, which is usage-order-based in this version, not guaranteed to put every `sm:` rule
  // after its bare counterpart. Confirmed live (DevTools, 1920px wide — well past sm): PANEL_BODY's
  // overflow-y computed to `auto`, not the intended `visible`, so the sticky header a few lines down
  // was attaching to THIS element's own scroll instead of the real page scroll (owner report
  // 2026-12-01). Writing both states as mutually exclusive `max-sm:`/`sm:` pairs removes the
  // competing bare rule entirely — there's nothing left for ordering to get wrong.
  const PANEL_CARD = "relative w-full max-sm:max-h-[85vh] flex flex-col rounded-t-2xl bg-white/85 ring-1 ring-white/70 sm:bg-gray-50 sm:ring-gray-200 sm:max-h-none sm:block sm:rounded-2xl";
  const PANEL_BODY = "flex-1 min-h-0 max-sm:overflow-y-auto overscroll-contain rounded-t-2xl p-3 space-y-3 sm:rounded-none sm:flex-none sm:overflow-visible sm:p-4";
  // Tapping the dimmed area closes, the way every sheet on the platform does. Guarded on the
  // phone breakpoint: from sm up this same element is the plain inline wrapper, and a click that
  // lands on it rather than on a child would otherwise shut the panel for no visible reason.
  const onPanelBackdrop = (e) => { if (isPhone && e.target === e.currentTarget) setModal(null); };
  // Escape closes, and the page behind stops scrolling while the dialog is up — without the
  // lock, a flick inside a short dialog scrolls the page underneath it instead.
  useEffect(() => {
    if (!modal && !logOpen) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { setModal(null); setLogOpen(false); } };
    window.addEventListener("keydown", onKey);
    // From sm up an open block is part of the page, so freezing the scroll would trap you in it —
    // you could not reach the tiles above or anything below. On a phone the same block is a sheet
    // over the page, and without the lock a flick inside a short one scrolls the page underneath
    // instead of the sheet. The activity log is a dialog at every width, so it always locks.
    const prev = document.body.style.overflow;
    if (logOpen || (modal && isPhone)) document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [modal, logOpen, isPhone]);
  // Switching event or department while the log is open would leave the dialog showing another
  // context's entries — close it, since its contents are scoped to both.
  useEffect(() => { setLogOpen(false); }, [selId, dept]);
  // Which manpower rows have their derivation expanded. Open by default (owner ask) — a row is only
  // collapsed once someone closes it, so a missing key reads as open.
  const [mpOpen, setMpOpen] = useState({});
  // "Whole event" panel in the Manpower plan header — every department's crew for this booking.
  const [mpEventOpen, setMpEventOpen] = useState(false);
  // Manpower plan scope: "all", or the index of one function in sel.functionsDetail.
  const [mpFn, setMpFn] = useState("all");
  // Inventory blocked scope, the same way: "all", or one function's index.
  const [invFn, setInvFn] = useState("all");
  // Fabric colour swatch shown large ({name, hex}), or null.
  const [swatchView, setSwatchView] = useState(null);
  // 🔁 Mandi swap on the Floral real-shopping list — { i, q, toName, qty, price, note } while open.
  const [mandiSwap, setMandiSwap] = useState(null);
  // Which Mandi Shopping List tab is open — "legacy" (already-logged, pre-this-feature flat data) or
  // "fn:<fnIdx>" (one per function). Resets to null on every event switch so a stale tab key from a
  // DIFFERENT event (e.g. "fn:1" when this event only has one function) never sticks; the derived
  // activeMandiTabKey below falls back to the first real tab whenever this doesn't match one.
  const [mandiActiveTab, setMandiActiveTab] = useState(null);
  // Floral real-shopping list can be folded away (owner 2026-12-22): open by default; when closed
  // only its header and Total row stay, so the figure is still visible.
  const [mandiListOpen, setMandiListOpen] = useState(true);
  // Open/closed state of a line's "How" and "how?" explainers. A kit's parts are no longer in here: they always show
  // (owner ask 2026-11-15) - every part is a separate piece to pull, load and dispatch.
  const [kitOpen, setKitOpen] = useState({});
  // Set while the PDF is being built. The first export also downloads the jsPDF chunk, so there
  // is a real pause — without a busy state the button looks broken and gets pressed again.
  // false | "download" | "view" — which button started it, so only THAT one spins. Viewing used to
  // spin the download buttons too, which read as the PDF being downloaded again.
  const [exporting, setExporting] = useState(false);
  const [dcModalOpen, setDcModalOpen] = useState(false); // Deal Check's Department Income table, opened from the Inventory panel
  const [dlMenuOpen, setDlMenuOpen] = useState(false); // phone: the download icon's "this department / all departments" menu
  // Set while the Actuals PDF is being written (the first one also loads the jsPDF chunk).
  const [actualsPdfBusy, setActualsPdfBusy] = useState(false);
  const [laboursHow, setLaboursHow] = useState({});
  const [trussPlanFn, setTrussPlanFn] = useState(null); // the Truss plan's function tab (z.fi), null = every function
  const [trussFabEdit, setTrussFabEdit] = useState(null); // "zoneKey|part" whose fabric colours are being edited in the Truss plan // "type|date" → the carry-over breakdown is open
  const [challanPdfBusy, setChallanPdfBusy] = useState(null); // id of the trip whose challan PDF is being made
  // Fetch the PDF libraries a few seconds after the tab opens, while the page's own files are
  // still the deployed ones — see loadPdfLibs.
  useEffect(() => { const t = setTimeout(() => { loadPdfLibs().catch(() => {}); }, 3000); return () => clearTimeout(t); }, []);
  // "View deck": the very PDF the download button saves, shown on screen instead of saved. Built
  // fresh on every click from the event as it stands, so it is always the latest.
  const [deckView, setDeckView] = useState(null); // null | {url, name} — url is a blob: URL
  const [mpDayHow, setMpDayHow] = useState({}); // which per-day rows have their "how" derivation expanded
  const [splitOpen, setSplitOpen] = useState({}); // which dihari pills (type|date|winId) have their in-house/vendor split editor expanded
  // vendor heads typed before a vendor is named, per split (type|date|winId): not saved until a name is picked (owner 2026-12-30:
  // "mark vendor name mandatory without that it should not save the vendor data")
  const [splitDraft, setSplitDraft] = useState({});
  const [routeDraft, setRouteDraft] = useState({}); // dismantle routing draft per item: {qty, type, toEventId}
  const [osMp, setOsMp] = useState({}); // on-site crew rows expanded to the per-day / per-shift editor
  const [showFleet, setShowFleet] = useState(false); // toggle the own-fleet manager
  const [newVeh, setNewVeh] = useState({ vehicle: "", driver: "", phone: "", size: "" }); // new fleet entry
  const [editFleetId, setEditFleetId] = useState(null); // fleet vehicle id being edited, or null
  const [editVeh, setEditVeh] = useState({ vehicle: "", driver: "", phone: "", size: "" }); // its draft edits
  const mandiCatalogue = useMemo(() => (Array.isArray(settings?.mandiCatalogue) ? settings.mandiCatalogue : []), [settings]);
  // "100% inventory" Mapping flowers never appear in Floral's Actuals (deriveMandiView's isMappingRow). Other Mapping flowers follow
  // the real / artificial split since 2026-12-06 (guldavari hanging at 30% real: its real share is bought), so they stay listed.
  const mandiMappingKeys = useMemo(() => new Set(mandiCatalogue.filter((c) => mapIsFull(c)).map((c) => String(c.name || "").trim().toLowerCase()).filter(Boolean)), [mandiCatalogue]);
  // A mandi row's photo: the colour picked in Deal Check first, else the catalogue item's own
  // photo, else its first variant with one, else — when the catalogue item is itself mapped to a
  // real IMS inventory item (artificialMapItemId, set in the Mandi tab for pricing the artificial
  // substitute) — that inventory item's own photo, so a real-only flower/green with no mandi photo
  // of its own (e.g. Rajnigandh, Dandela) still shows a picture instead of a blank box. Shared by
  // the shopping-list print sheet and its on-screen row.
  const mandiPhotoOf = (r) => {
    const shown = r.colorOverride || r.colorVariant; // the dept head's colour change wins (see shownColourOf)
    if (shown?.photoUrl) return shown.photoUrl;
    const c = mandiCatalogue.find(x => String(x.name || "").trim().toLowerCase() === String(r.name || "").trim().toLowerCase());
    if (c?.photoUrl) return c.photoUrl;
    const variantPhoto = (c?.colorVariants || []).find(v => v.photoUrl)?.photoUrl;
    if (variantPhoto) return variantPhoto;
    const mapped = c?.artificialMapItemId ? (inventory || []).find(i => i.id === c.artificialMapItemId) : null;
    return (Array.isArray(mapped?.photoUrls) && mapped.photoUrls[0]) || mapped?.img || "";
  };
  const flowerPatterns = useMemo(() => (Array.isArray(settings?.flowerPatterns) ? settings.flowerPatterns : []), [settings]);
  // ── A mandi row's colour, changeable here (owner ask 2026-11-20) ── The colour Deal Check picked stays the
  // row's colorVariant (the live plan refreshes it, and rows match the plan on it); a dept head's change is
  // kept beside it as colorOverride { variantId, label, photoUrl, rate, fromLabel, by, at } — what to buy for
  // this event — and Deal Check's Florals tab shows "was X → changed to Y by <name>". Clearing it goes
  // back to Deal Check's colour.
  const shownColourOf = (r) => r?.colorOverride || r?.colorVariant || null;
  const coloursOfFlower = (name) => {
    const c = mandiCatalogue.find(x => String(x.name || "").trim().toLowerCase() === String(name || "").trim().toLowerCase());
    return (Array.isArray(c?.colorVariants) ? c.colorVariants : []).filter(v => v && (v.name || v.label));
  };
  const [colourPickRow, setColourPickRow] = useState(null); // index of the mandi row whose colour picker is open
  const [reusePicker, setReusePicker] = useState({ fromEventId: "", fromFnIdx: "", amount: "" });
  const [reuseQuery, setReuseQuery] = useState(""); // 🔄 reuse picker's search box - empty: only deals from the last 2 days // 🔄 reuse-transfer picker — source deal, then its function

  const eventDate = eoDate; // single definition now lives in lib/ims/fabricShortfall.js, shared with the fabric auto-purchase engine
  // The event's venue with its property — "Valencia › Poolside", not a bare "Poolside".
  const venueOf = (eo) => venueWithParent(settings, eo?.functionsDetail?.[0]?.venue || eo?.venue || "");
  // This event's OWN function that falls on `date` — for anywhere a specific calendar day is already
  // known (the date picker below), so a multi-venue deal (Haldi at one venue, Reception at another,
  // different dates) shows THAT day's own venue/shift, not always functionsDetail[0]'s (owner report
  // 2026-11-14: a Night function at "Emerald Green" read as "Aura" — Function 1's venue — under its
  // own date in this picker, because every row here used to read functionsDetail[0] unconditionally
  // regardless of which day was actually being shown). Falls back to functionsDetail[0] only when no
  // function actually matches `date` (shouldn't happen — pickByDate only ever buckets an event under
  // its own functions' real dates — but never renders nothing for a date that got it into the list).
  const fnForDate = (eo, date) => {
    const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
    return fns.find((f) => String(f?.date || "").slice(0, 10) === date) || fns[0] || null;
  };
  // Every DISTINCT (date, venue) pair this event actually spans — for a WHOLE-EVENT summary line (a
  // print header, the top event-info line), which must show every venue a multi-venue deal spans,
  // not just functionsDetail[0]'s (owner report 2026-11-14, Loveleen: a second function at Emerald
  // Green never showed anywhere in these whole-event headers — every one of them read only
  // functionsDetail[0], the same shape of bug fnForDate above already fixed for the calendar picker).
  // Dedupes same-date-same-venue pairs (several same-venue functions on one date = one line for it).
  const allDateVenuesOf = (eo) => {
    const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
    const seen = new Set();
    const out = [];
    fns.forEach((f) => {
      // Falls back to the event's own top-level date, same as eventDate(eo) does — a function row
      // with no date of its own (regression caught by review, 2026-11-14) must not silently lose the
      // date entirely from every header; only functionsDetail[0] gets this fallback pre-existing
      // behavior matched exactly (every other function with its own blank date has no single
      // "the event's date" to fall back to more correctly than that).
      const d = String(f?.date || eo?.date || eo?.eventDate || "").slice(0, 10);
      const v = venueWithParent(settings, f?.venue || eo?.venue || "");
      const key = `${d}|${v}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ date: d, venue: v });
    });
    return out.length ? out : [{ date: eventDate(eo), venue: venueOf(eo) }];
  };
  const dateVenueLineOf = (eo) => allDateVenuesOf(eo).map(({ date, venue }) => [date, venue].filter(Boolean).join(" · ")).join(" + ");
  // The header's own, readable version: dates grouped per venue and written as people say them - "23–24 Nov 2026 · Grand", not
  // "2026-11-23 · Grand + 2026-11-24 · Grand" (owner ask 2026-11-21: "isko aur ache se kese represent kr sakte hai"). Two venues →
  // "23 Nov · Grand + 24 Nov · Aura". The PDFs keep dateVenueLineOf.
  const prettyDateVenueOf = (eo) => {
    const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const byVenue = new Map();
    allDateVenuesOf(eo).forEach(({ date, venue }) => { const a = byVenue.get(venue || "") || []; if (/^\d{4}-\d{2}-\d{2}$/.test(date || "")) a.push(date); byVenue.set(venue || "", a); });
    const years = new Set([...byVenue.values()].flat().map(d => d.slice(0, 4)));
    const fmtDates = (ds) => {
      const u = [...new Set(ds)].sort(); if (!u.length) return "";
      const runs = []; // consecutive days in one run
      u.forEach(d => { const last = runs[runs.length - 1]; const prev = last && last[last.length - 1]; if (prev && (Date.parse(d) - Date.parse(prev)) === 86400000) last.push(d); else runs.push([d]); });
      return runs.map(r => {
        const a = r[0], b = r[r.length - 1], da = +a.slice(8), db = +b.slice(8), ma = MON[+a.slice(5, 7) - 1], mb = MON[+b.slice(5, 7) - 1];
        return r.length === 1 ? `${da} ${ma}` : ma === mb ? `${da}–${db} ${ma}` : `${da} ${ma} – ${db} ${mb}`;
      }).join(", ");
    };
    const parts = [...byVenue.entries()].map(([v, ds]) => [fmtDates(ds), v].filter(Boolean).join(" · ")).filter(Boolean);
    const yr = years.size === 1 ? [...years][0] : "";
    if (!parts.length) return "";
    // the year once, after the dates of a one-venue event ("23–24 Nov 2026 · Grand"); at the end otherwise
    if (yr && parts.length === 1 && byVenue.size === 1) { const [v] = [...byVenue.keys()]; return [fmtDates([...byVenue.values()][0]) + " " + yr, v].filter(Boolean).join(" · "); }
    return parts.join(" + ") + (yr ? ` (${yr})` : "");
  };
  const today = new Date().toISOString().slice(0, 10);
  // A "live" event for ops = confirmed/finalised. Excludes pending (not yet auto-confirmed), cancelled,
  // and review — so cancelled/dead deals never clutter the list or the transfer pickers.
  const isLiveEvent = isLiveEventOrder;

  // All events (date-tagged) — drives the list.
  const allEvents = useMemo(() => (eventOrders || []).map(eo => ({ eo, date: eventDate(eo) })), [eventOrders]);

  // Event list — search-filtered, sorted by date (upcoming first).
  const events = useMemo(() => {
    const q = search.toLowerCase().trim();
    return allEvents
      // Ops plans only for SOLD/finalised events — hide pending, cancelled and review deals.
      .filter(({ eo }) => isLiveEvent(eo))
      // Every function's own venue, not just functionsDetail[0]'s — a multi-venue deal must be
      // findable by searching ANY of its venues, not only its first function's.
      .filter(({ eo }) => !q || (eo.clientName || "").toLowerCase().includes(q)
        || [eo.venue, ...(Array.isArray(eo.functionsDetail) ? eo.functionsDetail.map((f) => f?.venue) : [])].some((v) => (v || "").toLowerCase().includes(q)))
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"));
  }, [allEvents, search]);

  // Open the picker on a month that actually has events — nearest upcoming, else the most recent
  // past one. Sold events cluster in a few months; landing on "today" usually meant an empty grid
  // and two clicks of ‹ before anything appeared. Once only, so paging around is never undone.
  const pickInitRef = useRef(false);
  useEffect(() => {
    if (pickInitRef.current || events.length === 0) return;
    pickInitRef.current = true;
    const dated = events.map(e => e.date).filter(Boolean).sort();
    const target = dated.find(d => d >= today) || dated[dated.length - 1];
    if (target) { const dt = new Date(target + "T00:00:00"); setPickMonth({ y: dt.getFullYear(), m: dt.getMonth() }); }
  }, [events, today]);

  // Events for the visible month, bucketed by date — the picker grid reads this.
  const pickByDate = useMemo(() => {
    const out = {};
    // An event sits on EVERY one of its function dates, not just the first: a wedding with a
    // mehendi a month earlier is work on both days, and filing it under the first date alone hid it
    // from the month the other function falls in.
    events.forEach(({ eo, date }) => {
      const dates = [...new Set([...(eo.functionsDetail || []).map(f => String(f?.date || "").slice(0, 10)), date].filter(Boolean))];
      dates.forEach(d => {
        const [y, m] = d.split("-").map(Number);
        if (y !== pickMonth.y || m !== pickMonth.m + 1) return;
        // Legend filter: same per-date venue resolution the grid itself renders with
        // (fnForDate/venueCalendarColor) — a multi-venue deal can match the filter on one of its
        // dates and not another, so this has to run per-date, not once per event.
        if (venueFilter.length) {
          const code = venueCalendarColor(settings, fnForDate(eo, d)?.venue || eo.venue || "").code;
          if (!venueFilter.includes(code)) return;
        }
        // "👷 My events" (Site-Supervisor-view-only role): a function on this date held at a venue the supervisor is fixed at, or an
        // event they are the picked Site Supervisor of (the header's dropdown) on every one of its dates
        if (onsiteOnly && myOnly && !isMyEvent(eo, authUser, supervisors)
          && !fixedAtVenue(authUser, fnForDate(eo, d)?.venue || eo.venue || "", settings, venuePlaces, supervisors, inhouseVenues.inhouse)) return;
        (out[d] = out[d] || []).push(eo);
      });
    });
    return out;
  }, [events, pickMonth, venueFilter, settings, onsiteOnly, myOnly, authUser, supervisors, venuePlaces, inhouseVenues.inhouse]);

  // Arriving from the Calendar tab: it hands over the event_order id that was clicked and this
  // selects it. Cleared straight after via onFocusHandled, so the hand-off is a one-shot — left
  // set, it would re-select that event every time this tab re-rendered and quietly undo the
  // user's next pick from the list.
  // A lead with no Studio deal behind it arrives with focusSearch instead: no event to select,
  // so the client name goes into the search box and the filtered list answers the question —
  // either the deal is there under a different spelling, or it is not sold yet.
  useEffect(() => {
    if (!focusEventId && !focusSearch) return;
    // Always resync the search term, including to "". Left alone, a name carried over from a
    // previous unmatched lead would still be filtering `events` — which now only feeds the
    // nearby-events count and the empty states, so the staleness would be invisible but wrong.
    setSearch(focusSearch || "");
    // Kept locally because onFocusHandled clears the incoming props on the same tick, and the
    // "Build this deal in Studio" button below needs the LMS entry number at render time.
    setLeadEntry(focusLeadEntry || null);
    // opened from elsewhere (not this calendar): every venue, no date scope left over from before
    if (focusEventId && (eventOrders || []).some(e => e.id === focusEventId)) { setLoadStopPick(null); setSelId(focusEventId); }
    else if (focusSearch) setSelId(null);
    onFocusHandled?.();
  }, [focusEventId, focusSearch, focusLeadEntry, eventOrders, onFocusHandled]);

  const sel = (eventOrders || []).find(e => e.id === selId);
  // ── PLATFORM FLOORS, LIVE ── each zone's platform floor(s) from the event's own zones (owner ask 2026-12-02: "platform kitne by kitne
  // ka lag raha hai, height kya hai"): zone, function, L x W, height (4" or raised N ft), copies, Repeat. Read live like liveTrussUseOf,
  // so it shows without a re-sync. fi: one function's floors, or null for every function.
  const platformFloorsOf = (fi) => {
    const out = [];
    (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).forEach((fn, i) => {
      if (fi != null && i !== Number(fi)) return;
      const en = fn?.enabledEls || {}, zones = fn?.zones || {};
      Object.keys(zones).forEach((zk) => {
        const zc = zones[zk];
        if (!zc || en[zk] === false) return;
        const zone = fn?.zoneNames?.[zk] || (fn?.customZones || []).find((c) => c?.id === zk)?.name || zoneDefLabels[zk] || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
        const rows = [zc, ...(Array.isArray(zc.extraPlatformRows) ? zc.extraPlatformRows : [])];
        rows.forEach((r, ri) => {
          if (!r?.plH || isPlatformFoc(r)) return;
          const L = Number(r.floorDims?.L) || 0, W = Number(r.floorDims?.W) || 0;
          if (!(L > 0 && W > 0)) return;
          const height = r.plH === "4in" ? '4"' : r.plH === "1ft" ? `${Number(r.plHft) > 0 ? Number(r.plHft) : 1} ft` : String(r.plH);
          out.push({ fi: i, fnName: fn?.type || "", zone: rows.length > 1 ? `${zone} · floor ${ri + 1}` : zone, L, W, height,
            copies: Math.max(1, Math.round(Number(r.plQty) || 1)), repeat: !!repeatCatFor(zc, "platform") });
        });
      });
    });
    return out;
  };
  // ── Post-event actuals lock (lib/ims/actualsLock.js) ── `lockNow` ticks every 60s so the banner
  // and the write guards in saveDept/setEventLabourTotal flip live, without anyone needing to
  // refresh right as a booking crosses its lock time.
  const [lockNow, setLockNow] = useState(() => Date.now());
  // "Changed in the last 48 hours" opens on a tap - shut by default (owner ask 2026-11-25), and shut again on another event
  const [changesOpen, setChangesOpen] = useState(false);
  // Total income's breakdown - shut until the card is tapped (owner ask 2026-12-24: "click krke breakdown dikha do")
  const [incomeOpen, setIncomeOpen] = useState(false);
  useEffect(() => { setChangesOpen(false); }, [selId]);
  useEffect(() => { const id = setInterval(() => setLockNow(Date.now()), 60000); return () => clearInterval(id); }, []);
  // ── Changed in the last 48 hours (owner ask 2026-11-15) ── per event: its inventory change logs and Dept Ops edits
  // (lib/ims/recentChanges). A ⚠ on the calendar chip, and inside the event a list + a badge on each block that changed.
  // lockNow (ticks every minute) is the clock, so a change ages out of the window without a reload.
  // A department head (a "... Head" role tied to departments, never an admin) stops seeing the changes once they download that
  // department's PDF (owner ask 2026-11-15) - per person, so another head or an admin still sees them (unseenChanges).
  const isDeptHead = !isAdmin && Array.isArray(myDepts) && myDepts.length > 0 && /head/i.test(String(authUser?.role || ""));
  const seenKey = isDeptHead ? String(authUser?.id || authUser?.name || "") : "";
  const changedByEo = useMemo(() => {
    const reqsByEo = new Map();
    (amendRequests || []).forEach((r) => { if (r?.status === "logged" && r.eventOrderId) (reqsByEo.get(r.eventOrderId) || reqsByEo.set(r.eventOrderId, []).get(r.eventOrderId)).push(r); });
    const m = new Map();
    (eventOrders || []).forEach((eo) => {
      const list = eventChanges(eo, reqsByEo.get(eo.id) || [], lockNow, undefined, seenKey);
      if (list.length) m.set(eo.id, list);
    });
    return m;
  }, [amendRequests, eventOrders, lockNow, seenKey]);
  // The department head's "OK" on the changes list (was: their PDF download, until 2026-11-20): this event's changes up to now are seen, for them, in each of their departments the
  // book covers. Not a plan edit - no updatedAt, no change stamp (recentChanges NOT_A_CHANGE), and saved whatever Planning-edit
  // permission says, as it only records that they read it.
  // upTo: the newest change shown - stamped if it is ahead of this PC's clock (another PC's clock can run a minute fast), so OK clears it
  const markChangesSeen = (depts, upTo = 0) => {
    if (!sel || !seenKey) return;
    const mine = (depts || []).filter((d) => myDepts.includes(d));
    if (!mine.length) return;
    const at = Math.max(Date.now(), Number(upTo) || 0);
    setEventOrders(prev => prev.map(e => {
      if (e.id !== sel.id) return e;
      const ops = { ...(e.deptOps || {}) };
      mine.forEach((d) => { const cur = ops[d] || {}; ops[d] = { ...cur, changesSeen: { ...(cur.changesSeen || {}), [seenKey]: at } }; });
      return { ...e, deptOps: ops };
    }));
  };
  // Department-wise (owner ask 2026-11-15): a change shows only in the department it happened in - the calendar marks an event
  // when the department being planned changed on it, and the list inside lists that department's changes.
  const deptChangesOf = (eoId, d = dept) => (changedByEo.get(eoId) || []).filter((c) => c.dept === d);
  // the chip's tooltip: "Changed in the last 48 h — Floral: Inventory blocked, Actuals · Anmol, 2 h ago"
  // a line of the "changed in the last 48 hours" list, clicked: that department (if this person can open it), the planning
  // view, the block that changed open, and the page scrolled to it
  // ...and the rows of the items that changed light up warm for a few seconds (owner ask 2026-11-15), the first one scrolled to.
  const [flash, setFlash] = useState(null); // { names: Set (lower-case) } while lit
  const flashTimer = useRef(null);
  useEffect(() => () => clearTimeout(flashTimer.current), []);
  const goToChange = (c) => {
    if (!deptOptions.includes(c.dept)) return;
    if (c.dept !== dept) setDept(c.dept);
    setOpsView(ONSITE_SECTIONS.has(c.section) ? "onsite" : "planning");
    setModal(c.section === "plan" ? null : c.section);
    const names = c.section === "inv" ? (c.names || []).map((n) => n.toLowerCase()) : [];
    clearTimeout(flashTimer.current);
    setFlash(names.length ? { names: new Set(names) } : null);
    if (names.length) flashTimer.current = setTimeout(() => setFlash(null), 3600);
    const calm = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    setTimeout(() => {
      // the lit row, else the open block's panel (Planning or On-site - whichever is on screen)
      const target = document.querySelector('[data-flash="1"]') || [...document.querySelectorAll("[data-ops-panel]")].find((el) => el.offsetParent !== null);
      target?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: target?.dataset?.flash ? "center" : "start" });
    }, 120);
  };
  const changeTip = (list) => {
    const byDept = new Map();
    list.forEach((c) => { const s = byDept.get(c.dept) || new Set(); s.add(c.label); byDept.set(c.dept, s); });
    const parts = [...byDept].map(([d, s]) => `${d || "—"}: ${[...s].join(", ")}`);
    return `Changed in the last 48 h — ${parts.join(" · ")} (latest: ${list[0].by}, ${agoText(list[0].at, lockNow)})`;
  };
  const lock = actualsLockState(sel, settings, lockNow);
  const [reopenPrompt, setReopenPrompt] = useState(false); // admin's "Reopen for editing" reason dialog
  const [reopenReason, setReopenReason] = useState("");
  const doReopenActuals = () => {
    if (!sel) return;
    setEventOrders(prev => prev.map(e => e.id === sel.id ? { ...e, actualsLock: reopenActualsPatch(e, authUser, reopenReason) } : e));
    logWrite(authUser, "actuals.reopen", { targetType: "event_order", targetId: sel.id, targetName: sel.clientName, ok: true, detail: { reason: reopenReason } });
    setReopenPrompt(false); setReopenReason("");
  };
  const doRelockActuals = () => {
    if (!sel) return;
    setEventOrders(prev => prev.map(e => e.id === sel.id ? { ...e, actualsLock: relockActualsPatch(e, authUser) } : e));
    logWrite(authUser, "actuals.relock", { targetType: "event_order", targetId: sel.id, targetName: sel.clientName, ok: true });
  };
  // A PDF open for one event must not carry over when the picker moves to another.
  useEffect(() => { setDeckView(null); }, [selId]);
  // Opened from a calendar date (loadStopPick): start on that date's function, not All functions (owner ask 2026-12-10)
  useEffect(() => {
    const fns = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
    const st = fns.length > 1 && loadStopPick && loadStopPick.eventId === selId && loadStopPick.key != null ? loadingStops(fns, sel?.venue).find((x) => x.key === loadStopPick.key) : null;
    const fi = st ? (st.fis.includes(loadStopPick.fi) ? loadStopPick.fi : st.fis[0]) : "all";
    setMpFn(fi); setInvFn(fi);
  }, [selId, loadStopPick?.key, loadStopPick?.fi]); // eslint-disable-line react-hooks/exhaustive-deps
  // The last PDF View deck built, keyed by department + the event's full data. Opening it again
  // with nothing changed reuses it instantly instead of rebuilding; any edit to the event changes
  // the key, so what opens is still always the latest. Its blob: URL is freed when replaced.
  const deckCacheRef = useRef(null); // {key, url, name}
  // The Dept Ops PDF's language (the EN | हिं toggle by Download PDF): English or Hindi, remembered per viewer in this browser.
  const [pdfLang, setPdfLangState] = useState(() => {
    // Deal Check's "All departments PDF" frame says which language it wants (&pdfLang=, DeptPdfButton) - used for that run only,
    // never written back over this browser's own IMS choice.
    try { const m = /[?&]pdfLang=(hi|en)\b/.exec(window.location.hash); if (m && window.__AMBRIA_PDF_FRAME__) return m[1]; } catch { /* no hash */ }
    // a Site-Supervisor-view-only person starts on Hindi (owner ask 2026-11-19), until they pick English themselves
    try { const saved = localStorage.getItem(PDF_LANG_KEY); return saved === "hi" || saved === "en" ? saved : (onsiteOnly ? "hi" : "en"); } catch { return onsiteOnly ? "hi" : "en"; }
  });
  const setPdfLang = (l) => {
    const v = l === "hi" ? "hi" : "en";
    setPdfLangState(v);
    try { localStorage.setItem(PDF_LANG_KEY, v); } catch { /* private window: this session only */ }
  };
  useEffect(() => () => { if (deckCacheRef.current) URL.revokeObjectURL(deckCacheRef.current.url); }, []);
  // The same toggle turns the screen Hindi too (owner ask 2026-11-02): this tab and its popups (data-hi-scope) - lib/ims/useHindiDom.
  useHindiDom(pdfLang === "hi");
  // Which departments actually have something to report on this event — the same gate the
  // report itself uses (hasDeptSnapshot / blockedItemsGrouped both key off deptInventory[dept]).
  // A combined book skips an empty department rather than printing a cover with nothing behind it.
  // Sub-category -> floral mode (real / artificial / blend), IMS Rate Card's own setting; the PDF's flower cards read it.
  const floralModeBySub = useMemo(() => new Map((rateCardCategories || []).map(r => [String(r?.id ?? "").trim().replace(/\s+/g, " ").toLowerCase(), r?.floral_mode])), [rateCardCategories]);
  const deptsWithWork = useMemo(() =>
    bookDepts.filter(d => Array.isArray(sel?.deptInventory?.[d]) && sel.deptInventory[d].length > 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [deptOptions.join(), sel]);
  const selDateStr = sel ? eventDate(sel) : "";
  // Lifted out of the activity-log block so the bell in the event header can show the count
  // without recomputing it — one query, two readers, and they cannot disagree about how many
  // changes there are.
  // The same change logged again and again is one entry, the newest, with how many times (dedupeChangeLogs).
  const recentChanges = useMemo(() => dedupeChangeLogs((amendRequests || [])
    .filter(r => r.eventOrderId === sel?.id && r.department === dept && r.status === "logged")
    .sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0))), [amendRequests, sel, dept]);
  // The whole log, 10 entries a page (owner ask 2026-11-13) - it used to stop at the newest 8. Back to page 1 for another event /
  // department, and whenever the log is opened.
  const LOG_PAGE = 10;
  const [logPage, setLogPage] = useState(0);
  // One person's changes only (owner ask 2026-11-13): "" = everyone. A chip per person who changed something, most changes first.
  const [logBy, setLogBy] = useState("");
  const logListRef = useRef(null);
  useEffect(() => { setLogPage(0); setLogBy(""); }, [sel?.id, dept, logOpen]);
  useEffect(() => { setLogPage(0); if (logListRef.current) logListRef.current.scrollTop = 0; }, [logBy]);
  const logPeople = useMemo(() => {
    const m = new Map();
    recentChanges.forEach(r => { const p = String(r.requestedBy || "").trim() || "—"; m.set(p, (m.get(p) || 0) + 1); });
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [recentChanges]);
  const logEntries = logBy ? recentChanges.filter(r => (String(r.requestedBy || "").trim() || "—") === logBy) : recentChanges;
  const logPages = Math.max(1, Math.ceil(logEntries.length / LOG_PAGE));
  const logPageNow = Math.min(logPage, logPages - 1);
  const goLogPage = (p) => { setLogPage(Math.max(0, Math.min(logPages - 1, p))); if (logListRef.current) logListRef.current.scrollTop = 0; };

  // ── LIVE Floral plan (owner ask, 2026-11-20) ── IMS works the plan out itself with Deal Check's own
  // engine from the deal's layout + live recipes/mandi/rate card (lib/ims/liveFloralPlan.js), so a
  // recipe or Build edit reaches the mandi list at once, with nobody opening Deal Check. Declared up
  // here because Floral's Inventory blocked list (blockedGroupedOf, below) adds the mapped artificial
  // items from it — for any open department, since the shared books read Floral's list too.
  const liveFloral = useMemo(() => {
    if (!sel) return null;
    try { return buildLiveFloralPlan(sel.functionsDetail, { settings: settings || {}, rcItems, rateCardCategories, inventory }); }
    catch (e) { console.warn("[DeptOps] live floral plan failed — showing Deal Check's last pushed plan", e); return null; }
  }, [sel, settings, rcItems, rateCardCategories, inventory]);
  // Mapping flowers' artificial items, whole event, one row each: Floral's Inventory blocked list and
  // truck list show them — stock to pull and load, at no extra ₹ here (their cost is already inside the
  // artificial total), so stockOnly like the artificial rows.
  // Pieces are counted the way Studio's reconcile RESERVES them (reqByDateFrom, lib/studio/soldBlocksPlan):
  // functions on the same date at the same venue share one set (max), different venues / dates add up —
  // the peak date is the row's qty. A plain sum showed 160 to load for two same-day functions needing 80
  // each while the ledger held 80 (test-agent finding R2, 2026-11-20).
  const mappedStockRows = useMemo(() => mappedStockRowsOf(liveFloral, sel, inventory), [liveFloral, inventory, sel]); // lib/ims/deptLoadList

  // ── Department income snapshot (pushed from Deal Check → matches Studio exactly) ──
  // Transport is worked out again from the trucks on the booking now (owner 2026-12-27) - the push alone went stale the moment
  // a truck was sent or removed (lib/ims/sentTrips withSentTransport, the same sum Deal Check shows).
  const selIncome = useMemo(() => withSentTransport(sel?.deptIncome, sel), [sel]);
  const deptIncome = (selIncome && selIncome[dept]) || null;
  const transportSentNow = useMemo(() => (dept === "Transport" && sel?.transportPlan ? transportFromPlan(sel.transportPlan, sel.trucks) : null), [dept, sel]);
  // A Flex floor (not a stock carpet, no imsId) has nothing to pull - never listed here, even on a snapshot synced before v33 dropped it
  const deptInvSnap = (sel?.deptInventory && Array.isArray(sel.deptInventory[dept]))
    ? sel.deptInventory[dept].filter(r => !(r && !r.imsId && String(r.sub || "").toLowerCase() === "carpet" && /flex/i.test(r.name || "")))
    : null;

  // ── Swap detection: a request row that both adds and removes an item in the same batch is a
  // straight swap (a Deal Check pick replacing another, logged by reconcileSoldInventoryBlocks in
  // one go) — tag the newly-added item SWAPPED so ops sees at a glance this isn't extra inventory,
  // it's a substitution. Most recent qualifying row wins per item name; when a batch bundles more
  // than one removal the "from" is shown as a count rather than guessing which item paired with which.
  // swapInfoOf(d): any department's (the shared Fabric & Tenting book needs the other one's too).
  const swapInfoOf = (d) => {
    const map = new Map();
    const rows = (amendRequests || [])
      .filter(r => r.eventOrderId === sel?.id && r.department === d && r.status === "logged")
      .sort((a, b) => (b.requestedAt || 0) - (a.requestedAt || 0));
    for (const r of rows) {
      const items = r.items || [];
      // a switch the log recorded as one (lib/studio/changeLog pairSwaps) names exactly what it replaced
      items.filter(it => it.change === "swapped").forEach(it => { if (!map.has(it.name)) map.set(it.name, { swappedFrom: it.fromName || "", at: r.requestedAt }); });
      const added = items.filter(it => it.change === "added");
      const removed = items.filter(it => it.change === "removed");
      // An older entry (before switches were recorded as one) can only be read as a switch when it is one item out, one in -
      // with several added, every one of them read as "swapped in for" the single removed item (owner report 2026-11-11).
      if (added.length !== 1 || removed.length !== 1) continue;
      const fromLabel = removed.length === 1 ? removed[0].name : `${removed.length} items`;
      for (const a of added) {
        if (!map.has(a.name)) map.set(a.name, { swappedFrom: fromLabel, at: r.requestedAt });
      }
    }
    return map;
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const swapInfo = useMemo(() => swapInfoOf(dept), [amendRequests, sel, dept]);

  // A kit's row carries ALL of its parts, but each part belongs to a department of its own (and Deal Check already files it there as a
  // `fromKit` row). So a department's kit lists only the parts that are that department's: a part whose department cannot be told stays,
  // and so does one no other department holds as its own row (never lost from every list).
  const kitPartOfDept = kitPartOfDeptOf({ sel, inventory, catToDept }); // lib/ims/deptLoadList
  // ── Blocked inventory: prefer the Deal Check snapshot; fall back to IMS blocks if not synced ──
  // GROUPED view (kit as one line + its components) — used for the inventory/income display.
  // blockedGroupedOf(d, swaps): any department's list - the shared Fabric & Tenting book reads both.
  // Inventory Blocked's own request (owner ask, 2026-11-26): "I need 50 pc of platform 8x4 and 20 pc
  // of 6x4 — show me 2 rows", not one pooled sqft line. DISPLAY ONLY (regression review,
  // 2026-11-26 finding #2): this must never touch blockedGroupedOf/blockedItems/blockedFlatOf
  // themselves - those feed truck loading, the challan, receiving and dismantle, all keyed off the
  // ORIGINAL pooled row's identity (truckKey/"inv:"+id/movement records). Splitting there would
  // silently orphan a load or movement already saved against the pooled row. This runs only on the
  // list Inventory Blocked itself renders from (invBase, below) - trucks/PDF/etc keep the one row.
  //
  // Built from platformPullPlansByFn, not platformPullPlan (finding #1) - the SAME per-function,
  // independent-stock-each-time plan the on-screen "how" breakdown and the PDF already use (owner
  // call, 2026-11-25: "plan each function separately, not pooled"), so this never shows a "beyond
  // stock" warning the PDF doesn't also show for the same event, or a different piece mix.
  //
  // `qty`/`rentalQty`/`unit` on each new row stay in SQFT, not pieces, and `unit` is ₹/sqft - the
  // SAME semantics every other row's `unit` already has (not a per-piece rate): Deal Check's own
  // truck-fill sizing for Platform is computed in sqft, and the owner confirmed Admin Settings'
  // truck capacity for Platform is ALSO sqft-based (2026-11-26) - keeping unit/qty in sqft means
  // every existing ≠-badge/💡-How/truck-share calc that reads `it.unit * it.rentalQty` stays
  // correct with ZERO special-casing (finding #4 - an earlier draft used a per-piece rate here,
  // which broke those). `pieceQty` (+ `sqftPerPiece`, needed to re-derive a function's own scoped
  // piece count below) carries the real count for DISPLAY only.
  //
  // Each function's own real billed share (row.byFn[fn].total - already carries THAT function's own
  // fixed-venue discount, finding #6) is spread across just that function's own pieces by sqft share,
  // largest-remainder so it sums to EXACTLY that function's total with nothing ever going negative
  // (finding #8) - never a single blended rate across the whole event. A piece type used by more than
  // one function sums those functions' own shares into its one row.
  //
  // No per-zone "how" drill-down on these rows (parts: null) - a piece type isn't 1:1 with one floor.
  const largestRemainderSplit = (total, weights) => {
    const sumW = weights.reduce((s, w) => s + w, 0);
    if (sumW <= 0) return weights.map(() => 0);
    const raw = weights.map((w) => (total * w) / sumW);
    const floors = raw.map((v) => Math.floor(v));
    let remainder = Math.round(total - floors.reduce((s, v) => s + v, 0));
    const order = raw.map((v, i) => ({ i, frac: v - floors[i] })).sort((a, b) => b.frac - a.frac);
    const out = floors.slice();
    for (let k = 0; k < order.length && remainder > 0; k++, remainder--) out[order[k].i] += 1;
    return out;
  };
  const splitPlatformRows = (rows) => {
    if (!trussInv) return rows;
    const out = [];
    rows.forEach((row) => {
      if (!/^platform structure/i.test(String(row.sub || "").trim()) || !Array.isArray(row.parts) || !row.parts.length) { out.push(row); return; }
      let blocks;
      try { blocks = platformPullPlansByFn(row.parts, trussInv); } catch { out.push(row); return; }
      const live = blocks.filter((b) => b.plan.pieces.length);
      if (!live.length) { out.push(row); return; }
      const merged = new Map(); // piece key -> { ...piece fields, qty, overStock, byFn: Map<fnIdx, {pieceQty, sqft, total}> }
      live.forEach(({ fnIdx, plan }) => {
        const fnTotal = row.byFn?.[fnIdx] ? (Number(row.byFn[fnIdx].total) || 0)
          // Defensive fallback only - real Platform rows always carry a byFn entry per contributing
          // function (every part DealCheckOverlay pushes carries a real fnIdx); this just avoids a
          // ₹0 blackout on an unexpected legacy shape, not something exact reconciliation is owed.
          : (Number(row.qty) > 0 ? (Number(row.total) || 0) * plan.pieces.reduce((s, p) => s + p.qty * p.sqftPerPiece, 0) / Number(row.qty) : 0);
        const weights = plan.pieces.map((p) => p.qty * p.sqftPerPiece);
        const shares = largestRemainderSplit(Math.round(fnTotal), weights);
        plan.pieces.forEach((p, pi) => {
          const key = platformPieceKey(p);
          if (!merged.has(key)) merged.set(key, { id: p.id, label: p.label, lengthFt: p.lengthFt, widthFt: p.widthFt, material: p.material, sqftPerPiece: p.sqftPerPiece, thicknessIn: p.thicknessIn, qty: 0, overStock: 0, byFn: new Map(), floorPieces: [] });
          const m = merged.get(key);
          // what each physical floor of this function really takes of THIS size (0 included) - the line's floor list shows it
          // mix: every size this floor takes (owner ask 2026-12-03: "2 kese aara, baaki kahan use hora" - say it on the line)
          (plan.floors || []).forEach((fl) => m.floorPieces.push({ fnIdx: fl.fnIdx ?? fnIdx, L: fl.L, W: fl.W, n: Number(fl.pieces?.[key]) || 0, fit: fl.fit, builtL: fl.builtL, builtW: fl.builtW,
            mix: plan.pieces.map((q) => ({ name: platformPieceName(q), sqft: Number(q.sqftPerPiece) || 0, n: Number(fl.pieces?.[platformPieceKey(q)]) || 0 })).filter((q) => q.n > 0) }));
          m.qty += p.qty;
          m.overStock += p.overStock || 0;
          m.byFn.set(fnIdx, { pieceQty: p.qty, sqft: Math.round(p.qty * p.sqftPerPiece * 100) / 100, total: shares[pi] });
        });
      });
      [...merged.values()].forEach((p, pi) => {
        const sqft = Math.round(p.qty * p.sqftPerPiece * 100) / 100;
        const total = [...p.byFn.values()].reduce((s, v) => s + v.total, 0);
        const byFn = {};
        p.byFn.forEach((v, fn) => { byFn[fn] = { qty: v.sqft, rentalQty: v.sqft, total: v.total, pieceQty: v.pieceQty }; });
        out.push({
          ...row,
          id: row.id + "__p" + (p.id ?? pi),
          invId: null,
          name: platformPieceName(p), // just the Platform Config label (owner ask 2026-12-02: " · Wood · 4″" was confusing)
          photo: "",
          qty: sqft,
          rentalQty: sqft,
          total,
          // The pooled row's OWN blended ₹/sqft (not a re-derived total÷sqft) - every piece bills at
          // this same rate, so it matches the pooled row exactly, any fixed-venue discount note
          // included, and the "≠" check (unit × rentalQty vs total) stays meaningful rather than
          // just re-proving itself (regression review follow-up, 2026-11-26).
          unit: row.unit,
          qtyUnit: "sqft", // labels the Rate/Rental-qty/date-column/"Other" figures below, which stay in sqft
          sqftPerPiece: p.sqftPerPiece,
          byFn,
          parts: null,
          // The original pooled row's own `calc` (how ITS whole total was worked out) does not describe
          // this one piece-type row's own, reallocated total - null falls back to the generic "rate ×
          // quantity" breakdown below (💡 How), which IS still correct since unit/rentalQty stay sqft.
          // pieceRow marks it so that fallback never shows the (wrong, for this row) "synced before
          // the breakdown existed" message a genuinely-stale legacy row's own null calc would.
          calc: null,
          pieceRow: true,
          isKit: false, components: null, recipeParts: null, kitPartsTotal: 0,
          pieceQty: p.qty,
          pieceOverStock: p.overStock || 0,
          floorPieces: p.floorPieces,
          // the function these pieces are for, not the pooled line's own first function: a size only one function uses listed
          // that first function's floors ("Stage (Haldi · 11 Dec)" over 8×4 pieces all for the Wedding's Vedi, owner report
          // 2026-12-08); pieces for several functions keep no single one (their line lists every function's floors)
          fnIdx: p.byFn.size === 1 ? [...p.byFn.keys()][0] : (p.byFn.size > 1 ? null : row.fnIdx),
        });
      });
    });
    return out;
  };
  // A cushion cover or overlay named in several zones (or picked directly in one zone AND
  // bolted on as part of a furniture kit in another — "part of Ivory Couple Couch 15") lands in
  // Deal Check's cost-rollup snapshot as one SEPARATE entry per zone/source, even when every one
  // of them resolves to the exact same physical design (same invId) — e.g. two rows both named
  // "Cushion Cover Blue Potri" instead of one row for "need N total" (owner ask 2026-11-26: "if
  // the cushion cover selected is the same show the single row with the total qty needed"). The
  // choice/preference notes already quietly merge across these (choiceNotesForRows/
  // preferenceNotesForRows below group by invId and attach every zone's note to whichever row
  // happens to be first) — this does the same merge for the ROW itself (qty/rental/total), so the
  // figures the notes sit next to actually match what they're describing. Scoped to items
  // itemTakesChoices() recognises (overlays, and cushion COVERS specifically) — the same boundary
  // this file's own choice/preference logic already draws, so nothing outside that scope is
  // touched. A kit-whole row (isKit) is never merged into a plain item row — it is a different
  // kind of line (the kit's own total, not one piece of stock).
  //
  // DISPLAY ONLY, wired into invBase (not blockedGroupedOf/blockedItems/blockedFlatOf) — same
  // separation splitPlatformRows above uses, and for the same reason: truck loading, challan,
  // receiving, dismantle and the PDF all key a saved load to a row by truckKey (invId, plus
  // kitOf when set), computed from the ORIGINAL, unmerged rows. Merging there too would combine
  // two rows that may already carry separate saved truck assignments into one, orphaning
  // whichever one lost its row.
  // Combines two rows' cost breakdowns the same way Deal Check's own addCalc does (DealCheckOverlay.jsx)
  // — sum full/dateAdj/disc/short, union dms — so a merged row's 💡 How still foots to its own total
  // instead of only explaining whichever source happened to come first.
  const addFabricCalc = (a, b) => (!b ? a : !a ? { ...b, dms: [...(b.dms || [])] }
    : { full: a.full + b.full, dateAdj: a.dateAdj + b.dateAdj, disc: a.disc + b.disc, short: a.short + b.short, dms: [...new Set([...(a.dms || []), ...(b.dms || [])])] });
  // Widened to EVERY item in every department but Tenting (owner report 2026-12-04: Lighting showed "Medium silver chandelier ×14 / ×6"
  // and again "Medium silver chandelier · part of Tree ×3 / ×2" - one item, two lines). A row that came from a kit keeps saying so on the
  // merged line ("incl. 8 as part of Tree", kitShares). Rows that must stay apart still do: a kit itself, FOC, Production/Buying, a
  // different unit, a Mapping flower's stock row, a riser, a block not in Deal Check, a swapped line.
  const mergeFabricChoiceRows = (rows, choicesOnly = false) => {
    const invById = new Map((inventory || []).map((it) => [String(it.id), it]));
    const groups = new Map(); // group key -> the merged row already pushed into `out`
    const out = [];
    rows.forEach((r) => {
      const item = r.invId != null ? invById.get(String(r.invId)) : null;
      if (r.isKit || !item || (choicesOnly && !itemTakesChoices(item)) || r.mappedPart || r.mappedFor || r.platformRiser || r.stockOnly) { out.push(r); return; }
      // Deal Check's own cost-rollup never merges rows across these three flags either (its own
      // merge key is name|sub|imsId|prodOrBuy|foc|fromKit) — an FOC piece (left at the venue from a
      // past event, billed ₹0, never loaded) or a Production/Buying piece (arranged outside stock,
      // its own badge and notes) must stay its own row, never folded into a normal stocked row
      // (regression review, 2026-11-26: merging an FOC share in would silently inflate the "to
      // load" figure and hide the 🎁 FOC badge; merging a prodOrBuy share in would drop its
      // BUYING/PRODUCTION badge and make choiceNotesForRows/preferenceNotesForRows skip its notes,
      // since both explicitly exclude prodOrBuy lines).
      const k = String(r.invId) + "|" + (r.prodOrBuy || "") + "|" + (r.foc ? "foc" : "") + "|" + (r.qtyUnit || "") + "|" + (r.blockedOnly ? "bo" : "") + "|" + (r.isSwapped ? "sw:" + (r.swappedFrom || "") : "");
      // how much of the line a kit brought in (r.fromKit) - said on the merged line, since fromKit itself can only name one source
      const kitShare = r.fromKit ? [{ kit: r.fromKit, qty: Number(r.rentalQty ?? r.qty) || 0 }] : [];
      const g = groups.get(k);
      if (!g) {
        const copy = { ...r, byFn: r.byFn ? { ...r.byFn } : null, kitShares: kitShare, mergedCount: 1 };
        groups.set(k, copy); out.push(copy); return;
      }
      g.mergedCount += 1;
      kitShare.forEach((ks) => {
        const same = g.kitShares.find((x) => x.kit === ks.kit);
        g.kitShares = same ? g.kitShares.map((x) => (x === same ? { ...x, qty: x.qty + ks.qty } : x)) : [...g.kitShares, ks];
      });
      g.qty = (Number(g.qty) || 0) + (Number(r.qty) || 0);
      g.rentalQty = (Number(g.rentalQty) || 0) + (Number(r.rentalQty) || 0);
      g.total = (Number(g.total) || 0) + (Number(r.total) || 0);
      g.shortQty = (Number(g.shortQty) || 0) + (Number(r.shortQty) || 0);
      g.shortCost = (Number(g.shortCost) || 0) + (Number(r.shortCost) || 0);
      g.kitPartsTotal = (Number(g.kitPartsTotal) || 0) + (Number(r.kitPartsTotal) || 0);
      g.parts = [...(g.parts || []), ...(r.parts || [])];
      if (r.outOfStock) g.outOfStock = true;
      if (r.isSwapped && !g.isSwapped) { g.isSwapped = true; g.swappedFrom = r.swappedFrom; }
      if (r.choiceFrom && !g.choiceFrom) g.choiceFrom = r.choiceFrom; // a line split off for a Planning decision keeps saying so once merged
      // A merged row can no longer point at a single kit, or a single kit's own component
      // breakdown — once two different-sourced entries combine, "part of X" would misname
      // whichever source didn't win, and a component list would describe only one of them.
      if (g.fromKit !== r.fromKit) g.fromKit = null;
      g.components = null; g.recipeParts = null;
      // The row's OWN 💡 How breakdown: combine when both sources have one (addFabricCalc, same
      // rule Deal Check itself uses to combine two cost entries), else drop it rather than show a
      // breakdown that only explains part of the merged total — pieceRow marks the row so that
      // fallback reads as the normal "rate × quantity" line instead of a misleading "synced before
      // the breakdown existed" note (the same marker platformEngine's piece rows already use).
      g.calc = (g.calc && r.calc) ? addFabricCalc(g.calc, r.calc) : null;
      g.pieceRow = true;
      if (r.byFn) {
        g.byFn = g.byFn || {};
        Object.entries(r.byFn).forEach(([fi, v]) => {
          const cur = g.byFn[fi];
          // Only an actual OVERLAP (this function appears in both sources) loses its calc — that
          // combined figure describes two different sources at once, so the specific breakdown no
          // longer applies. A function that appears in only ONE source's byFn keeps that source's
          // own calc untouched — it's still exactly what it always was, just now living on a row
          // that also covers other functions.
          g.byFn[fi] = cur
            ? { qty: (Number(cur.qty) || 0) + (Number(v.qty) || 0), rentalQty: (Number(cur.rentalQty) || 0) + (Number(v.rentalQty) || 0), total: (Number(cur.total) || 0) + (Number(v.total) || 0), calc: null }
            : { ...v };
        });
      }
    });
    return out;
  };
  // lib/ims/deptLoadList (shared with the Site page's Receiving, so both read one list)
  // Tenting: a pillar / beam change made in the Truss plan below moves the list's truss lines too (lib/ims/trussPlanEdits, owner ask 2026-12-02) -
  // and with them the trucks, challans and PDF, which all read this list
  const blockedGroupedOf = (d, swaps) => blockedGroupedFor(d, { sel, inventory, blocks, catToDept, mappedStockRows, swaps, trussInv, trussZones: d === "Tenting" ? trussPlanOf() : null });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blockedItemsGrouped = useMemo(() => blockedGroupedOf(dept, swapInfo), [sel, blocks, inventory, dept, swapInfo, mappedStockRows, trussInv]);
  // Inventory Blocked's OWN display list only (trucks/PDF/receiving/dismantle all keep reading
  // blockedItemsGrouped/blockedItems directly, untouched — see splitPlatformRows above).
  const invBase = useMemo(() => dept === "Tenting" ? splitPlatformRows(blockedItemsGrouped) : mergeFabricChoiceRows(blockedItemsGrouped), [blockedItemsGrouped, trussInv, dept, inventory]);
  // What this department is short of (owner ask 2026-11-15): named in red on the Inventory blocked tile and atop its panel.
  const invShortItems = useMemo(() => blockedItemsGrouped.filter(it => Number(it.shortQty) > 0), [blockedItemsGrouped]);
  const shortNames = (list, max) => list.slice(0, max).map(it => `${it.name} ×${it.shortQty}`).join(", ") + (list.length > max ? ` +${list.length - max} more` : "");
  // FLAT view — kits expanded into the kit shell + each component as its own physical row. Used by
  // Loading & dispatch, Receiving and Dismantle (the ops manager loads/moves each real item).
  // blockedFlatOf(grouped, d): any department's flat list (the shared Fabric & Tenting book).
  const blockedFlatOf = (grouped, d) => blockedFlatFor(grouped, d, { sel, trussInv, fabricEntriesOf, fabricPalettesOf }); // lib/ims/deptLoadList
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blockedItems = useMemo(() => blockedFlatOf(blockedItemsGrouped, dept), [blockedItemsGrouped, dept, sel, trussInv]);
  // ── ALREADY AT THE VENUE: FIXED OR REPEAT (owner ask 2026-11-11) ──
  // Fixed: standing stock of the item at the event's fixed venue (Settings → Fixed Venues) - the most standing at any of its
  // functions' venues, up to the qty. Repeat: the item set to Repeat in Build (an element's ♻ Repeat) - it stays from before.
  // Neither is loaded: Truck planning lists them apart (to see, not to fill) and no challan carries them; an item only partly
  // standing loads the rest.
  // the rule lives in lib/ims/atVenue (shared with the Site page's Receiving, which lists these apart the same way)
  const atVenueOf = useMemo(() => atVenueOfEvent(sel, fvSettings, inventory, eventOrders), [sel, fvSettings, inventory, eventOrders]);
  // What actually goes on a truck: each line at the qty still to load; lines with nothing to load are the "at the venue" list.
  // standing stock taken off ONCE per item across its rows (a kit part and the same item loose share the venue's pieces) - lib/ims/atVenue
  const atVenueRow = useMemo(() => atVenueByRow(blockedItems, atVenueOf), [blockedItems, atVenueOf]);
  const atVenueOfRow = (it) => standingPartsAtVenue(it, atVenueOf.repeatBacked) || atVenueRow.get(it.id) || atVenueOf(it); // a Repeat floor of a Platform / carpet line is standing
  // the Inventory list's rows (grouped; a kit's shell and plain rows keep the flat row's id): for the whole event the same row-adjusted
  // figure as the truck list, so its FIXED badge and order agree with what is loaded; a one-function view keeps its own figure
  // one function's view: that function's own venue's standing stock (venue audit 2026-11-27 - it read the whole event's)
  const invAtVenueRow = (it) => { const b = it?.src || it; return standingPartsAtVenue(b, atVenueOf.repeatBacked) || (invFn === "all" && b?.id != null && atVenueRow.get(b.id)) || atVenueOf(invFn !== "all" && mpFns[invFn]?.venue ? { ...b, venue: mpFns[invFn].venue } : b); };
  const loadItems = useMemo(() => blockedItems.map(it => { const a = atVenueOfRow(it); return a.load === (Number(it.qty) || 0) ? it : { ...it, qty: a.load, fullQty: it.qty }; }).filter(it => (Number(it.qty) || 0) > 0), [blockedItems, atVenueOf, atVenueRow]);
  const atVenueItems = useMemo(() => blockedItems.filter(it => { const a = atVenueOfRow(it); return a.repeat || a.repeatPart > 0 || a.fixed > 0 || a.foc; }), [blockedItems, atVenueOf, atVenueRow]);
  const rentalIncome = blockedItemsGrouped.reduce((s, x) => s + x.total, 0);

  // ── Department-saved data on the event order ──
  // Row-building + write-patch logic lives in lib/ims/deptCrew.js (shared with the Site Supervisor
  // page, which needs every department's crew on one screen instead of one at a time) — this just
  // calls it and keeps every local name the JSX below already used, so nothing past this point changed.
  const invByIdMp = useMemo(() => new Map((inventory || []).map(i => [i.id, i])), [inventory]);
  const crew = buildDeptCrew({ sel, dept, settings, inventory, flowerPatterns, catToDept });
  const {
    deptData, mpFns, hasMpSnapshot, mpDetailRaw,
    mpRows, mpDay, mpWin, mpWinCountRaw, mpWinCount,
    effDay, effWinIds, effWin, effShift, effSplit, lineCost, lineBaseCost, lineRateAdj, splitRates, mpCost, mpEdited,
  } = crew;
  // venue stops of this booking (lib/ims/loadingStops) and the one the loading screen is on - only with 2+ stops
  const loadStopsAll = loadingStops(mpFns, sel?.venue);
  const loadStop = mpFns.length > 1 && loadStopPick && loadStopPick.eventId === sel?.id && loadStopPick.key != null
    ? loadStopsAll.find((st) => st.key === loadStopPick.key) || null : null;
  // within the venue, one function at a time (owner ask 2026-12-10: Mehendi and Haldi at the same venue "alag alag dikhenge") -
  // the date that opened it, else the venue's first; loadView is that one function's slice of the venue
  const loadFn = loadStop ? (loadStop.fis.includes(loadStopPick?.fi) ? loadStopPick.fi : loadStop.fis[0]) : null;
  const loadView = loadStop ? { ...loadStop, fis: [loadFn] } : null;
  // ── OTHER CLIENTS AT THIS VENUE TODAY ── (owner ask 2026-12-12) every live event with a function the same day at the same
  // in-house property (Alstonia and Emerald Green are both Manaktala) - a tab each above Going / Dismantle, so a head loads each
  // event's goods in turn on the same trucks (lib/ims/sharedTrucks). Needs one day: the function open, or a one-function booking.
  // the function this event was opened for: the venue's one open, else the calendar date it was opened from (all venues are
  // shown by default - owner ask 2026-12-13), else a one-function booking's own
  const pickFi = loadStopPick && loadStopPick.eventId === sel?.id && Number.isInteger(loadStopPick.fi) && mpFns[loadStopPick.fi] ? loadStopPick.fi : null;
  const shareFi = loadFn != null ? loadFn : pickFi != null ? pickFi : (mpFns.length === 1 ? 0 : null);
  const shareDay = shareFi != null ? String(mpFns[shareFi]?.date || "").slice(0, 10) : "";
  const shareVenue = shareFi != null ? (mpFns[shareFi]?.venue || sel?.venue || "") : "";
  const venueGroup = useMemo(() => (sel && shareDay ? eventsAtVenueOnDay(eventOrders, settings, shareVenue, shareDay, sel.id) : []),
    [eventOrders, settings, sel, shareDay, shareVenue]);
  const venueGroupMulti = new Set(venueGroup.map(g => g.eo.id)).size > 1;
  const openVenueGroupEvent = (g) => {
    if (g.eo.id === sel?.id && g.fi === shareFi) return;
    // every venue open (owner ask 2026-12-13: all functions by default); fi keeps which function this tab is for (Lunch at Aura,
    // Dinner at Emerald Green on one day: the tab is the Dinner)
    setLoadStopPick({ eventId: g.eo.id, key: null, fi: g.fi });
    setSelId(g.eo.id);
  };
  const orderWinIds = (ids, winDefs, date) => orderWinIdsShared(ids, winDefs, date, mpFns);
  const flowerTraceForFn = (fn) => flowerTraceForFnShared(fn, { inventory, invByIdMp, flowerPatterns });
  const expenses = Array.isArray(deptData.expenses) ? deptData.expenses : [];
  // Real on-site expenses logged in the separate Ambria Ops app, pulled in read-only alongside the
  // manually-typed rows above — see lib/ims/opsExpenses.js for the join (both apps independently
  // store the same raw LMS entry number). Silently empty for a deal never synced from an LMS lead,
  // or while Ops hasn't deployed its own endpoint yet — this is a nice-to-have, never a blocker.
  // Each answer is stored WITH the deal + department it was fetched for, and only shown while that is still what is open: the
  // last department's rows never stand in for this one's while its call is in flight (owner report 2026-12-16: "pehle 200 fir
  // ekdum se 1400" - Transport's ₹200 showed on Lighting until Lighting's ₹1,400 came back). A department seen before shows its
  // last answer at once (peekOpsExpenses) while it refreshes; one never seen shows "Checking Ops…" (opsLoading), not a figure.
  const opsTargets = opsContractNosFor(sel);
  const opsKey = (sel?.id || "") + "|" + opsExpensesKey(opsTargets, dept);
  const [opsState, setOpsState] = useState({ key: "", rows: [] });
  // Homed (lib/ims/opsExpenses): Transport also gets every department's Conveyance & Cartage, Floral every flower-mandi row,
  // and those rows leave the department that logged them (owner rules 2026-12-18).
  const opsPeek = opsState.key === opsKey ? null : peekOpsExpensesHomed(opsTargets, dept, DEPTS);
  const opsExpenses = opsState.key === opsKey ? opsState.rows : (opsPeek || NO_OPS_ROWS);
  const opsLoading = opsState.key !== opsKey && !opsPeek && opsTargets.length > 0 && dept !== PAINT;
  useEffect(() => {
    let cancelled = false;
    // For a venue-linked deal (in-house venues only), query BOTH the deal's own lmsLeadId and the
    // auto-resolved sibling decor contract, each tagged with its real LMS department — Ambria Ops'
    // join isn't decor-only after all, AND contract_no collides across Ops' own LMS departments, so
    // the number alone was never enough (lib/studio/lmsRelink.js's opsContractNosFor, regression
    // review 2026-12-15). A decor-linked deal (the majority) only ever has the one target.
    const contractNos = opsContractNosFor(sel);
    const key = (sel?.id || "") + "|" + opsExpensesKey(contractNos, dept);
    if (!contractNos.length || dept === PAINT) { setOpsState({ key, rows: [] }); return; }
    fetchOpsExpensesHomed(contractNos, dept, DEPTS).then((rows) => { if (!cancelled) setOpsState({ key, rows }); });
    return () => { cancelled = true; };
  }, [sel?.id, sel?.lmsLeadId, sel?.lmsDept, sel?.lmsOpsContractEntryNo, sel?.lmsOpsLinkedFrom, dept]);
  const opsExpenseTotal = opsExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  // Floral: the mandi spend comes from Ops when Ops has any mandi row (owner 2026-12-18: "ops se") - those rows are already in
  // opsExpenseTotal, so the mandi list below is then not added again. No Ops mandi row yet → the mandi list still counts.
  const opsMandiTotal = dept === "Floral" ? opsExpenses.filter(isMandiExpense).reduce((s, e) => s + (Number(e.amount) || 0), 0) : 0;
  // Casual Labour bills are labour: listed in the Manpower plan panel, not among the Actuals' Ops rows (owner 2026-12-27: "IMS Dept
  // Ops mai bhi casual labour manpower mai daal do" - the same move Deal Check's P&L made). They are still real spend, so Actual
  // cost and Net are unchanged; the crew figure (mpCost, part of Total income) is not touched.
  const opsCasual = opsExpenses.filter(isCasualLabourExpense);
  const opsCasualTotal = opsCasual.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const opsOtherExpenses = opsExpenses.filter((e) => !isCasualLabourExpense(e));
  // A crew type whose Ops vendor category isn't simply the department that plans it. Fabric Bangali
  // is one of TENTING's own crew types (DEPT_MP.Tenting), but Ambria Ops' vendor catalog still files
  // Fabric Bangali vendors under its own "Fabric" category (DEPT_MP.Fabric has no manpower type of
  // its own at all), so Tenting's vendor list needs both categories merged in or Fabric Bangali's own
  // vendors never show up (owner report 2026-12-24: "fabric bengali as a manpower, but the list of
  // vendors seen are only of type tenting").
  const OPS_VENDOR_EXTRA_CATEGORY = { "Fabric Bangali": "Fabric" };
  // Ops' decor-dept Casual Labour vendors (lib/ims/opsVendors.js), for the Manpower split picker
  // below — fetched once per department (not per deal/dihari), since the list doesn't depend on
  // which event is open. Empty for PAINT (not one of Ops' 7 decor categories) or Transport (Ops
  // confirmed that combination has no vendors at all) — the free-text fallback still works either way.
  const [opsVendors, setOpsVendors] = useState([]);
  useEffect(() => {
    let cancelled = false;
    if (dept === PAINT) { setOpsVendors([]); return; }
    const extraCats = [...new Set((DEPT_MP[dept] || []).map(t => OPS_VENDOR_EXTRA_CATEGORY[t]).filter(c => c && c !== dept))];
    Promise.all([fetchOpsVendors(dept), ...extraCats.map(c => fetchOpsVendors(c))]).then((lists) => {
      if (cancelled) return;
      const seen = new Set();
      const merged = lists.flat().filter((v) => { const k = v?.id ?? v?.name; if (!k || seen.has(k)) return false; seen.add(k); return true; });
      setOpsVendors(merged);
    });
    return () => { cancelled = true; };
  }, [dept]);
  const realMandi = deptData.realMandi || "";
  // How each short "Can be made" line's shortage is arranged: { [allocKeyOf(line)]: { make, outsource, buy } } (lib/ims/shortfallAlloc.js)
  const shortAlloc = deptData.shortAlloc && typeof deptData.shortAlloc === "object" ? deptData.shortAlloc : {};
  // Whether a line's item is ticked "Can be made" in IMS right now (the live flag, not the saved snapshot's)
  const canBeMadeNow = (line) => { const id = line?.invId || line?.imsId; const inv = id ? (inventory || []).find(i => String(i.id) === String(id)) : null; return inv?.canBeMade === true; };
  // Manual discount the department head grants the salesperson on this deal — a goodwill/incentive
  // figure the head types in directly, unrelated to Deal Check's own venue/repeat pricing discounts
  // and not derived from anything else on this page.
  const discount = deptData.discount ?? "";

  // Raw write, no Planning-edit gate of its own — exists ONLY so the manpower-specific callers
  // below (already gated by canManpower/events_manpower, a separate and more specific permission)
  // don't ALSO require Planning edit, which would double-gate the one thing that already has its
  // own real check. Every other caller in this file goes through the gated `saveDept` wrapper below.
  const writeDept = (patch) => {
    if (!sel) return;
    setEventOrders(prev => prev.map(e => {
      if (e.id !== sel.id) return e;
      // Checked against the freshest row (`e`), not the render-time `sel`/`lock` — a realtime
      // reopen landing between render and this write must be honoured immediately, and a lock
      // that just kicked in must block a write already in flight from before the UI caught up.
      if (patchTouchesActuals(patch) && actualsLockState(e, settings, Date.now()).locked) return e;
      const ops = { ...(e.deptOps || {}) };
      const at = Date.now(), by = authUser?.name || "—";
      // which block this save changed, for the "changed in the last 48 h" marks (lib/ims/recentChanges)
      ops[dept] = { ...(ops[dept] || {}), ...patch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(ops[dept]?.changes, patch, at, by, ops[dept]) };
      return { ...e, deptOps: ops };
    }));
  };
  const saveDept = (patch) => { if (!canEditPlanning) return; writeDept(patch); };

  // mpDay/mpWin/mpWinCountRaw/mpWinBasis/mpWinCount/effDay/effWinIds/effWin/effShift/lineCost/mpCost
  // all came from `crew` above (buildDeptCrew) — only the day-wise/shift UI helpers and the write
  // wrappers stay local, since they're either pure display (dayWise/showDay/dayOv) or thin saveDept
  // wrappers around deptCrew.js's patch builders.
  const dayWise = mpDayWise;
  const showDay = (r, d) => Math.round(effDay(r, d));
  const dayOv = (r, d) => { const ov = mpDay[r.type]; return !!(ov && ov[d.date] != null && Number(ov[d.date]) !== Math.round(mpBaseDay(r, d))); };
  const setMpDay = (type, date, val) => { if (!canEditCrew) return; writeDept(mpDayPatch(crew, type, date, val)); };
  const setMpAllDays = (type, schedule, val) => { const m = { ...(mpDay[type] || {}) }; (schedule || []).forEach(d => { m[d.date] = val; }); saveDept({ mpDay: { ...mpDay, [type]: m } }); };
  const toggleWin = (type, date, winId, curIds) => { const next = curIds.includes(winId) ? curIds.filter(x => x !== winId) : [...curIds, winId]; saveDept({ mpWin: { ...mpWin, [type]: { ...(mpWin[type] || {}), [date]: next } } }); };
  // ↺ on a day: drop every hand edit for that crew type on that date — chosen shifts, per-shift
  // counts (and the defaults they were typed over), and the day's crew — so the day goes back to the
  // system plan (Deal Check's schedule plus the setup-shift rule).
  const dayHasEdits = (type, date) => [mpWin, mpWinCountRaw, mpDay].some(m => m[type] && m[type][date] != null);
  const resetMpDay = (type, date) => { if (!canEditCrew) return; writeDept(resetMpDayPatch(crew, type, date)); };
  const setWinAllDays = (type, schedule, ids) => { const m = { ...(mpWin[type] || {}) }; (schedule || []).forEach(d => { m[d.date] = ids; }); saveDept({ mpWin: { ...mpWin, [type]: m } }); };
  // Set the crew for ONE shift on ONE day (per-shift split). Ensures that window is marked worked.
  // A cleared box (val "") drops the head's own count for that shift, so it falls back to the
  // slot's default (Deal Check's per-shift count, else the functions it serves — slotDefaults).
  const setShiftCount = (type, date, winId, val, curIds) => saveDept(shiftCountPatch(crew, type, date, winId, val, curIds));
  // In-house vs vendor split of one shift's headcount (owner ask, 2026-11-11). The vendor select is
  // a plain text field for now — the dedicated Ops vendor list this should read from doesn't exist
  // yet (vendorId is already carried through the data/patch so swapping in a real picker later is a
  // UI-only change, no data migration).
  const setSplit = (type, date, winId, val) => saveDept(shiftSplitPatch(crew, type, date, winId, val));
  // Add another dihari (shift) to a day — the next unused scheme window, else a synthetic slot — so ops
  // can split a single day into e.g. 2 crew in the day shift + 1 in the evening (each shift billed).
  const addDihari = (r, date, curIds) => saveDept(addDihariPatch(crew, r, date, curIds));
  // Every delete on this page asks first (the shared confirm dialog) — a × in a row is easy to hit, on a phone most of all.
  const askDelete = async (title, body) => confirm({ title, body });
  // the app's own notice in place of the browser's alert ("localhost says") - one OK button
  const notice = (title, body = "") => confirm({ title, body, confirmLabel: "OK", danger: false, cancelLabel: null });
  const removeDihari = async (type, date, slotId, curIds) => { if (!(await askDelete("Remove this crew slot?", `Removes one ${type} slot on ${date}.`))) return; saveDept(removeDihariPatch(crew, type, date, slotId, curIds)); };
  // ── "THE CREW PLAN CHANGED" ALERT ──
  // What Studio pushed for this department (crew, cost, each day's count/shifts/share) boiled down to
  // a signature. The head's own edits are not in it (they live in deptOps), so only a change coming
  // from the deal itself — an item added or removed, a rate, a multiplier — moves it. Opening the
  // Manpower plan records the signature as seen (deptOps.mpSeen); until then the tile stays red.
  const mpSnapCost = Array.isArray(mpDetailRaw) ? Math.round(mpDetailRaw.reduce((a, r) => a + (Number(r?.cost) || 0), 0)) : 0;
  const mpSnapSig = Array.isArray(mpDetailRaw)
    ? JSON.stringify(mpDetailRaw.map(r => [r?.type, Math.round(Number(r?.cost) || 0), r?.count ?? null, (Array.isArray(r?.schedule) ? r.schedule : []).map(d => [d?.date, d?.count, d?.windows ?? (Array.isArray(d?.windowIds) ? d.windowIds.length : null), d?.share != null ? Math.round(Number(d.share) * 100) : null])]))
    : "";
  // This department's items as Studio last pushed them (name -> qty) — what "added / changed / removed"
  // is measured against, so the Manpower plan can point at the exact item that moved the crew.
  const mpItemsNow = {};
  (Array.isArray(deptInvSnap) ? deptInvSnap : []).forEach(x => { const k = String(x?.name || "").trim(); if (k) mpItemsNow[k] = (mpItemsNow[k] || 0) + (Number(x?.qty) || 0); });
  const mpSeen = deptData.mpSeen && typeof deptData.mpSeen === "object" ? deptData.mpSeen : null;
  const mpChanged = !!mpSeen?.sig && hasMpSnapshot && mpSeen.sig !== mpSnapSig;
  // The alert names no crew figure (owner 2026-12-27: "manpower mai ims wala hi dikhao"): the before/after it used to show
  // was Studio's crew plan, a third number beside the card's Planning total. The panel lists the items that changed instead.
  // What it was and what it is now, kept for the panel while it is open (the baseline moves on open).
  const [mpNote, setMpNote] = useState(null);
  useEffect(() => {
    if (modal !== "mp") { setMpNote(null); return; }
    // the note is this department's alone: a switch of department or event while the panel is open, or one with no change or no
    // snapshot, must not keep the last department's note (QA RC-306, Pradeep: Structure showed Floral's +Rs1,430 and its flowers)
    if (!sel || !hasMpSnapshot) { setMpNote(null); return; }
    if (!mpChanged) setMpNote(null);
    else {
      const before = mpSeen.items && typeof mpSeen.items === "object" ? mpSeen.items : null;
      const byName = {}; const removed = [];
      if (before) {
        Object.entries(mpItemsNow).forEach(([name, qty]) => {
          if (before[name] == null) byName[name] = { kind: "new", to: qty };
          else if (before[name] !== qty) byName[name] = { kind: "qty", from: before[name], to: qty };
        });
        Object.entries(before).forEach(([name, qty]) => { if (mpItemsNow[name] == null) removed.push({ name, qty }); });
      }
      setMpNote({ from: Number(mpSeen.cost) || 0, to: mpSnapCost, byName, removed, itemsKnown: !!before });
    }
    // Only mpSeen is written — not saveDept, which also stamps "updated by" on the department's
    // sheet: looking at a plan is not an edit of it.
    // not for the Site-Supervisor-view-only role: mpSeen is ONE value per department on the event, so their looking would clear the
    // Department Head's red "Changed since you last looked" before the Head ever opened it
    if (!onsiteOnly && (!mpSeen?.sig || mpSeen.sig !== mpSnapSig)) {
      const seen = { sig: mpSnapSig, cost: mpSnapCost, items: mpItemsNow, at: Date.now() };
      setEventOrders(prev => prev.map(e => e.id !== sel.id ? e : ({ ...e, deptOps: { ...(e.deptOps || {}), [dept]: { ...((e.deptOps || {})[dept] || {}), mpSeen: seen } } })));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modal, sel?.id, dept, mpSnapSig]);
  // ── ONE FUNCTION'S CREW ──
  // The same day rule as Deal Check's Manpower tab: a function owns its own event day, the
  // dismantle day right after it, and — if it is the first function — the −1 setup day. Gap days
  // belong to no single function, so they show under All functions only. Crew lines with no
  // day-wise schedule cannot be split by day, so they stay under All functions too.
  const mpFnDate = (f) => String(f?.date || "").slice(0, 10);
  const mpFirstDate = mpFns.map(mpFnDate).filter(Boolean).sort()[0] || "";
  const mpNextDay = (iso) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
  const mpScoped = mpFn !== "all" && !!mpFnDate(mpFns[mpFn]);
  // All functions + one chip per function — one row shared by every panel that can be scoped to a
  // function (Manpower plan, Inventory blocked). Only on a booking with more than one function.
  // Venue included alongside type+date (owner report 2026-11-14, Loveleen) — a multi-venue deal's
  // chips used to read e.g. "Wedding · 2026-11-15" / "Reception · 2026-11-16" with no venue at all,
  // so there was no way to tell from the chip itself which one was Aura and which was Emerald Green,
  // even though picking a chip already correctly scopes every row below to that one function's own
  // data (invFn/mpFn index into sel.functionsDetail — never clubbed across functions).
  // Opened for one venue (loadStop): only that venue's functions, no All functions (it would bring the other venue's items
  // back in); the header's "Show all venues" steps out (owner ask 2026-12-10: "wedding ka venue alag hai toh vo yahan show ni hoga").
  // only on a booking with 2+ venues: a one-venue booking keeps All functions and has no other venue to hide
  const chipVenueKey = loadStop && loadStopsAll.length > 1 ? loadStop.key : null;
  const fnChipRow = (value, setValue) => mpFns.length > 1 && (
    // Phone: one row that scrolls sideways, with the date as "23 Nov" - four chips wrapped onto three rows before (owner screenshot 2026-11-21)
    <ChipScrollRow className="m-2.5 mb-0">
      {[...(chipVenueKey == null ? [["all", "All functions", ""]] : []), ...mpFns.map((f, fi) => {
        if (chipVenueKey != null && normVenue(f?.venue || sel?.venue || "") !== chipVenueKey) return null; const iso = mpFnDate(f); const dt = /^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? new Date(iso + "T00:00:00Z") : null; return [fi, [f?.type || `Function ${fi + 1}`, venueWithParent(settings, f?.venue || sel?.venue || ""), iso].filter(Boolean).join(" · "), [f?.type || `Function ${fi + 1}`, venueWithParent(settings, f?.venue || sel?.venue || ""), dt ? dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) : iso].filter(Boolean).join(" · ")]; })].filter(Boolean).map(([k, label, short]) => (
        <button key={k} onClick={() => setValue(k)} aria-pressed={value === k}
          className={"shrink-0 rounded-lg px-2.5 py-1.5 sm:py-1 text-[12px] font-semibold whitespace-nowrap cursor-pointer transition-colors " + (value === k ? "bg-blue-600 text-white" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-blue-50 hover:text-blue-700")}>
          {short ? <><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span></> : label}
        </button>
      ))}
    </ChipScrollRow>
  );
  // ── ONE FUNCTION'S INVENTORY ──
  // Deal Check sends the department's inventory summed across the whole booking, so the rows carry
  // no function. Each function's own zone lists (functionsDetail[].elements) say how many of an
  // item that function uses — by inventory id, else by name, the same match the PDF's zone pages
  // make. Scoped, a row shows that function's qty and its share of the line total (a kit's total
  // carries its components, so it is scaled rather than recomputed as rate × qty). Rows no
  // function's zones name — production, fabric and the like — stay under All functions.
  const invScoped = invFn !== "all" && !!mpFns[invFn];
  // How many of each item one function's zone lists use — by inventory id and by name (kit components walked into).
  const qtyMapsOfFn = (fd) => {
    const byId = new Map(), byName = new Map();
    Object.entries(fd?.elements || {}).forEach(([zk, els]) => {
      if (fd.enabledEls && fd.enabledEls[zk] === false) return;
      (Array.isArray(els) ? els : []).forEach(el => {
        if (el?.foc) return; // left at the venue — its own separate FOC row, never part of a blocked row's per-function qty share
        const q = Number(el?.qty) || 1;
        const id = el?.invId || el?.imsId;
        const topItem = id ? (inventory || []).find(i => String(i.id) === String(id)) : null;
        if (topItem) {
          // Walk kit components too — a kit component (e.g. a side table bundled into a couch-set
          // kit) is its own line in blockedItemsGrouped, filed under its own department, but was
          // only ever indexed here by the OUTER kit element's own id/name. A component-only item
          // never matched any individual function this way and silently only ever showed under
          // "All functions" — looking like it came from nowhere.
          walkKitUnits(topItem, q, inventory, el.kitOverrides, (node, nodeQty) => {
            byId.set(String(node.id), (byId.get(String(node.id)) || 0) + nodeQty);
            const nnm = String(node.name || "").trim().toLowerCase();
            if (nnm) byName.set(nnm, (byName.get(nnm) || 0) + nodeQty);
          });
        } else {
          if (id) byId.set(String(id), (byId.get(String(id)) || 0) + q);
          const nm = String(el?.name || "").trim().toLowerCase();
          if (nm) byName.set(nm, (byName.get(nm) || 0) + q);
        }
      });
    });
    return { byId, byName };
  };
  const invFnQty = useMemo(() => qtyMapsOfFn(invScoped ? mpFns[invFn] : null), [sel, invFn, inventory]);
  // ── ONE COLUMN PER EVENT DATE ──
  // A booking whose functions fall on different dates (the same guest on the 19th and the 20th) is loaded on different days, so the whole-event
  // list must not run them together. From two dates up, All functions gets a column per date saying how many of each item are LOADED that day.
  // Pieces already standing at the venue from the day before are reused, not loaded again: 8 sofas needed on the 19th and 12 on the 20th load 8,
  // then 4 - so the columns add up to the most ever needed at once (lib/ims/loadByDate.js). That holds for the same venue on consecutive days;
  // after a day with no event there the pieces have gone back and the next date loads in full. Functions on one date at one venue share the
  // pieces (the largest need counts); different venues are separate. The rule is run here, in DATE order from the functions' current dates, on
  // what each function NEEDS: Deal Check's per-function record where it has one (byFn[function].rentalQty - the raw need, not the units it
  // happened to bring in, which depend on the order the functions were entered in), else the function's zone lists. Production and buying lines
  // have no per-function need. Whatever cannot be tied to a date - kit parts, truss, platform, carpet, print, production lines, a function with
  // no date - has no date column; its quantity shows in the Total qty column instead of disappearing (owner ask 2026-12-06: the "Other" column is gone).
  const dateCols = useMemo(() => {
    const dates = new Set();
    // per venue: its dates in order, each with an entry per function held there that day
    const chains = new Map();
    mpFns.forEach((fd, fi) => {
      const d = String(fd?.date || "").slice(0, 10);
      if (!d) return;
      dates.add(d);
      const vk = String(fd?.venue || "").trim().toLowerCase() || `fn:${fi}`; // a function with no venue recorded stands alone
      if (!chains.has(vk)) chains.set(vk, new Map());
      const days = chains.get(vk);
      if (!days.has(d)) days.set(d, []);
      days.get(d).push({ key: String(fd?.fnIdx ?? fi), maps: qtyMapsOfFn(fd) });
    });
    if (dates.size < 2) return [];
    const venueChains = [...chains.values()].map(days => [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, maps]) => ({ date, maps })));
    const entries = venueChains.flat().flatMap(day => day.maps); // every dated function, once
    return [...dates].sort().map(date => {
      let label = date;
      try { label = new Date(date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { /* keep the ISO date */ }
      const names = mpFns.filter(f => String(f?.date || "").slice(0, 10) === date).map((f, k) => f?.type || `Function ${k + 1}`).join(", ");
      return { date, label, names, venueChains, entries };
    });
  }, [sel, inventory]);
  // How many of this row each function needs, by function key. Deal Check's per-function figure (byFn[function].rentalQty) is the base; the function's
  // zone lists also count the parts of its kits (a Crystal Vedi carries 12 WARM LED), which Deal Check files under the row with no function of its
  // own. Those extra parts are added to the function that has them, but never beyond what Deal Check says the row holds that byFn does not
  // (rentalQty minus the sum of byFn) - the zone lists can run ahead of what was billed (kit parts edited in Deal Check, skipped cards), and the
  // total must not. A row with no byFn is read from the zone lists alone; production/buying lines have no per-function need.
  const allFnMaps = useMemo(() => mpFns.map((fd, fi) => ({ key: String(fd?.fnIdx ?? fi), maps: qtyMapsOfFn(fd) })), [sel, inventory]);
  const needsCache = useMemo(() => new WeakMap(), [allFnMaps]);
  // scales whole numbers down so they add up to exactly `target` (largest remainders get the leftover units)
  const scaleInts = (list, target) => {
    const sum = list.reduce((a, x) => a + x.n, 0);
    if (!(sum > target) || sum <= 0) return list.map(x => ({ ...x }));
    const raw = list.map(x => ({ ...x, exact: (x.n * target) / sum }));
    const out = raw.map(x => ({ ...x, n: Math.floor(x.exact) }));
    let left = target - out.reduce((a, x) => a + x.n, 0);
    [...out].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact))).forEach(x => { if (left > 0 && x.exact - Math.floor(x.exact) > 0) { x.n += 1; left -= 1; } });
    return out;
  };
  const rowNeeds = (it) => {
    if (needsCache.has(it)) return needsCache.get(it);
    const zoneOf = (m) => (it.prodOrBuy ? 0 : ((it.invId && m.maps.byId.get(String(it.invId))) || m.maps.byName.get(String(it.name || "").trim().toLowerCase()) || 0));
    const out = new Map();
    if (it.byFn) {
      const baseOf = (k) => Number(it.byFn[k]?.rentalQty ?? it.byFn[k]?.qty) || 0;
      const baseAll = Object.keys(it.byFn).reduce((sum, k) => sum + baseOf(k), 0);
      const unattributed = Math.max(0, (Number(it.rentalQty ?? it.qty) || 0) - baseAll);
      const extras = scaleInts(allFnMaps.map(m => ({ key: m.key, n: Math.max(0, zoneOf(m) - baseOf(m.key)) })), unattributed);
      allFnMaps.forEach(m => out.set(m.key, baseOf(m.key) + (extras.find(e => e.key === m.key)?.n || 0)));
    } else {
      // no per-function record: the zone lists, scaled down if they add up to more than the line holds (they can run ahead of what was billed)
      const cap = Number(it.rentalQty ?? it.qty) || 0;
      scaleInts(allFnMaps.map(m => ({ key: m.key, n: zoneOf(m) })), cap).forEach(z => out.set(z.key, z.n));
    }
    needsCache.set(it, out);
    return out;
  };
  const needOfFn = (it) => { const needs = rowNeeds(it); return (m) => needs.get(m.key) || 0; };
  // Total qty, function by function (owner ask 2026-12-03: "12 + 6 = 36 kese - yahan dikhna chaiye pura breakdown"): the same per-function
  // needs the date columns load from, each with its function's name and date. [] when one function or less holds any.
  const fnBreakdownOf = (it) => {
    const needs = rowNeeds(it);
    const out = allFnMaps.map((m, fi) => {
      const fd = mpFns[fi] || {};
      const dl = (() => { const d = mpFnDate(fd); if (!d) return ""; try { return new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return d; } })();
      return { key: m.key, label: [fd.type || `Function ${fi + 1}`, dl].filter(Boolean).join(" · "), n: needs.get(m.key) || 0 };
    }).filter((x) => x.n > 0);
    return out.length > 1 ? out : [];
  };
  // a truss line (pillars / beams / batta) is always new: the date's functions added up, no standing-from-the-day-before / same-day sharing
  const isTrussLine = (it) => String((it?.src || it)?.sub || "").trim().toLowerCase() === "truss structure";
  const qtyOnDate = (col, it) => (isTrussLine(it) ? sumOnDate : loadOnDate)(col.venueChains, col.date, needOfFn(it));
  // A Platform piece row's figures are worked in sqft underneath (rate, truck fill) - shown as pieces (owner ask 2026-12-02: "sqft ki jagah
  // qty", and "384 sqft" broke the date column): sqft ÷ the piece's own sqft. Every other row: as it is, in its own unit.
  const shownQty = (it, n) => (it?.pieceRow && Number(it.sqftPerPiece) > 0)
    ? { n: Math.round((Number(n) || 0) / Number(it.sqftPerPiece)), u: "pc", sqft: Number(n) || 0 }
    : { n, u: it?.qtyUnit || "", sqft: 0 };
  // The part of a row no function claims (truss, platform, carpet, print, or a line the zone lists do not mention): what is billed less what the
  // functions need. Pieces a date does not load because they are already standing from the day before are NOT "other" - they are reuse - so this
  // is read from the needs, not from the loads.
  const otherQty = (it) => {
    if (!dateCols.length) return 0;
    const need = needOfFn(it);
    const dated = dateCols[0].entries.reduce((sum, m) => sum + need(m), 0);
    return Math.max(0, (Number(it.rentalQty ?? it.qty) || 0) - dated);
  };
  // With date columns, the Total qty column also shows when a row holds a quantity no date loads (truss, platform, carpet, print, kit parts, a
  // function with no date - there is no "Other" column any more) or when the dates' loads do not add up to the billed quantity (the difference is
  // pieces already standing from the day before), so the columns never look like they lost a quantity.
  const rentalDiffers = (it) => Number(it.rentalQty ?? it.qty) !== (Number(it.qty) || 0)
    || (dateCols.length > 0 && !invScoped && (otherQty(it) > 0 || dateCols.reduce((sum, c) => sum + qtyOnDate(c, it), 0) + otherQty(it) !== (Number(it.rentalQty ?? it.qty) || 0)));
  const invShown = invScoped
    ? invBase.map(it => {
        const q = rowNeeds(it).get(String(mpFns[invFn]?.fnIdx ?? invFn)) || 0;
        if (!q) return null;
        // byFn[invFn] (Deal Check's own per-function record, dealcheck/DealCheckOverlay.jsx's cost
        // rollup) is this function's REAL billed total — read it directly rather than estimating a
        // share. The old qty÷mergedQty proportional estimate only gives the right answer when every
        // function in a reuse group bills the same per-unit rate; a function reusing a sibling's
        // already-standing units at a Repeat discount does NOT, so two functions needing the
        // identical qty both computed a 100% share and both showed the FULL merged total as if it
        // were theirs alone. Falls back to the old estimate for rows with no byFn (truss/fabric/
        // platform/print/custom items never claim cross-function reuse, so the estimate is exact
        // for them) or an event synced before this field existed.
        // keyed like the qty above (the function's stored fnIdx), not its position in the list - the two only agree while
        // functionsDetail is in order (testing agent 2026-12-05)
        const fnRow = it.byFn && it.byFn[String(mpFns[invFn]?.fnIdx ?? invFn)];
        // The count above reads the function's zone lists, which include the parts of its kits (a Crystal Vedi's 12 WARM LED); Deal Check files those
        // under the row with no function of their own, so byFn's total does not hold them. Priced here at the rate of the part of the line byFn does not
        // cover, so qty × rate agrees with the total (181 × ₹75, not 181 shown against the money for 169).
        let kitPartsValue = 0;
        if (it.byFn) {
          const fnRental = fnRow ? (Number(fnRow.rentalQty ?? fnRow.qty) || 0) : 0;
          const extraQty = Math.max(0, q - fnRental);
          if (extraQty > 0) {
            const rows = Object.values(it.byFn);
            const unQty = (Number(it.rentalQty ?? it.qty) || 0) - rows.reduce((sum, r) => sum + (Number(r.rentalQty ?? r.qty) || 0), 0);
            const unTotal = (Number(it.total) || 0) - rows.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
            const rate = unQty > 0 && unTotal > 0 ? unTotal / unQty : (fnRental > 0 ? (Number(fnRow.total) || 0) / fnRental : (Number(it.total) || 0) / Math.max(1, Number(it.rentalQty ?? it.qty) || 1));
            kitPartsValue = extraQty * rate;
          }
        }
        // a kit line holds only its own department's part of the price (lib/ims/deptLoadList kitPartsElsewhereOf, QA RC-311) - byFn still carries
        // the whole kit, so this function takes its share of the parts billed under another department off, by its qty of the kit
        let elseShare = 0;
        if (it.byFn && Number(it.partsElsewhere) > 0) {
          const allQty = Object.values(it.byFn).reduce((sum, r) => sum + (Number(r.rentalQty ?? r.qty) || 0), 0);
          elseShare = allQty > 0 ? Number(it.partsElsewhere) * (fnRow ? (Number(fnRow.rentalQty ?? fnRow.qty) || 0) : 0) / allQty : 0;
        }
        const total = it.byFn ? Math.max(0, Math.round((Number(fnRow?.total) || 0) + kitPartsValue - elseShare)) : Math.round((Number(it.total) || 0) * ((Number(it.qty) || 0) > 0 ? q / Number(it.qty) : 1));
        // What this function LOADS: its need less the pieces already standing at the venue from the day before (the date columns' rule). Functions of one
        // date at one venue share the pieces, so the one with the largest need carries that day's load and the others load nothing new.
        let load = q;
        const fnKey = String(mpFns[invFn]?.fnIdx ?? invFn);
        const fnDate = String(mpFns[invFn]?.date || "").slice(0, 10);
        const dcol = dateCols.find(c => c.date === fnDate);
        // a truss line loads this function's own need - truss is always new (isTrussLine, 2026-12-02)
        if (dcol && !isTrussLine(it)) {
          const chain = dcol.venueChains.find(days => days.some(d => d.date === fnDate && d.maps.some(m => m.key === fnKey)));
          if (chain) {
            const needs = rowNeeds(it);
            const day = chain.find(d => d.date === fnDate);
            const top = day.maps.reduce((best, m) => ((needs.get(m.key) || 0) > (needs.get(best.key) || 0) ? m : best), day.maps[0]);
            load = top.key === fnKey ? Math.min(q, loadOnDate([chain], fnDate, needOfFn(it))) : 0;
          }
        }
        // pieceQty scales with LOAD, not the function's own raw need (fnRow.pieceQty) — a function
        // whose pieces are already standing at the venue from the day before loads 0 even though it
        // still NEEDS q of them (the date-sharing rule just above), and before this fix the piece
        // count kept showing the full need regardless, while every other figure on the row (qty,
        // rentalQty) correctly dropped to 0 (regression review finding #5, 2026-11-26).
        const pieceQty = it.sqftPerPiece > 0 ? Math.round(load / it.sqftPerPiece) : (fnRow?.pieceQty ?? it.pieceQty ?? null);
        // kitPartsValue > 0 means part of this function's total came from outside byFn (a kit's own
        // component, or — since the Fabric cushion/overlay merge — a different source row entirely)
        // that fnRow's own breakdown never covered, so fnRow.calc alone would only explain part of
        // `total` here. Null it in that case (falls back to the generic rate × quantity line, still
        // correct since qty/total already account for it) rather than show a breakdown that quietly
        // undercounts the real total (regression review, 2026-11-26).
        const calc = fnRow && !kitPartsValue ? (fnRow.calc || null) : null;
        // Nulling calc for the kitPartsValue case (any department, not just Fabric's merge — a
        // Crystal Vedi's 12 WARM LED kit parts hit this too) needs its own pieceRow, independent of
        // whether the row ITSELF came in already marked pieceRow — otherwise the fallback reads as
        // "synced before the breakdown existed", sending ops looking for a fix that doesn't exist,
        // when the real reason is simply that this function's share includes value fnRow's own
        // breakdown never covered (regression review, 2026-11-26).
        const pieceRow = it.pieceRow || kitPartsValue > 0;
        // a Mapping flower's artificial row (stockOnly) shows this function's share of its ₹, not the whole event's (lib/ims/deptLoadList byFn.infoTotal)
        const infoTotal = it.stockOnly && fnRow && fnRow.infoTotal != null ? fnRow.infoTotal : it.infoTotal;
        const partsElsewhere = Number(it.partsElsewhere) > 0 ? Math.round(it.byFn ? elseShare : Number(it.partsElsewhere) * ((Number(it.qty) || 0) > 0 ? q / Number(it.qty) : 1)) : 0;
        return { ...it, src: it, qty: load, rentalQty: q, total, infoTotal, shortQty: Math.min(Number(it.shortQty) || 0, q), calc, pieceRow, pieceQty, partsElsewhere };
      }).filter(Boolean)
    : invBase;
  const invWholeOnly = invScoped ? invBase.length - invShown.length : 0;
  // Overlays and cushion covers with choices: the list is filed under sales' 1st design, so what Planning decided (Fabric plan) is shown on the card - live,
  // since it reads the same decisions the Fabric plan saves. Display only: the line's own quantity, price and id are untouched.
  const choiceView = (dept === "Fabric" && sel) ? choiceNotesForRows(invShown, elementPlanOf().rows.filter(r => !invScoped || r.fi === (mpFns[invFn]?.fnIdx ?? invFn)))
    : (dept === "Tenting" && sel) ? carpetNotesForRows(invShown, carpetPlanOf().rows.filter(r => !invScoped || r.fi === (mpFns[invFn]?.fnIdx ?? invFn)), invScoped ? (mpFns[invFn]?.type || "") : "")
    : new Map();
  // Whether sales named a preference: the ranked choices where they did, and in red "Not selected preference" where they did not - an overlay, a cushion cover
  // or a carpet floor, on every booked event (an event booked before preferences existed has none). Display only, like the notes above.
  const prefView = (dept === "Fabric" && sel) ? preferenceNotesForRows(invShown, elementPlanOf().rows.filter(r => !invScoped || r.fi === (mpFns[invFn]?.fnIdx ?? invFn)), invByIdMp)
    : (dept === "Tenting" && sel) ? carpetPrefNotesForRows(invShown, carpetPlanOf().rows.filter(r => !invScoped || r.fi === (mpFns[invFn]?.fnIdx ?? invFn)), invScoped ? (mpFns[invFn]?.type || "") : "")
    : new Map();
  // The same for the whole event's flat list (kit parts as their own lines) - what Truck planning loads, so it names the design Planning chose, not sales' 1st.
  const choiceViewAll = (dept === "Fabric" && sel) ? choiceNotesForRows(blockedItems, elementPlanOf().rows)
    : (dept === "Tenting" && sel) ? carpetNotesForRows(blockedItems, carpetPlanOf().rows)
    : new Map();
  const shownName = (it) => choiceViewAll.get(it.id)?.name || it.name; // the design Planning chose, else the line's own name (truck challans, loading sheet)
  const showDates = !invScoped && dateCols.length > 0;
  const dateSpacers = showDates ? dateCols.length - 1 : 0; // keeps the expanded sub-rows' qty/rate/total under their headers
  // Paint colours and print jobs for the rows on screen — scoped to one function when the list is.
  const invFinish = useMemo(
    () => buildFinish(invScoped ? [sel?.functionsDetail?.[invFn]] : sel?.functionsDetail, inventory, settings?.printMaterials),
    [sel, invScoped, invFn, inventory, settings?.printMaterials]);
  const invShownTotal = invShown.reduce((s, x) => s + (Number(x.total) || 0), 0);
  // ── CHANGED IN THE 48 HOURS BEFORE THE EVENT ── (owner ask 2026-11-27, revised 2026-11-28) an item swapped in, or
  // removed / cut / swapped out, from 48 hours before the event's first day: listed in its own section under Inventory
  // blocked (a swapped-in item ALSO stays in the list itself, tagged REPLACED - see lateSwapPart). A swapped-in item's rental stays in the Inventory blocked total (the tile and the
  // head of the list); a removed, cut or swapped-OUT line still costs its own rental too (peak qty held minus what the
  // plan holds now - lib/ims/lateChanges, same figure Deal Check's P&L tab adds to that department's actual rental, so
  // the two can never disagree). Trucks, challans and the Site page load as before. Read from this department's change
  // log (Studio's Sold-deal edits, amendRequests).
  const lateChanges = lateChangesOf({ sel, dept, amendRequests, inventory }); // lib/ims/lateChanges
  const isLateSwap = (it) => lateChanges.swaps.has(it?.name);
  const [lateOpen, setLateOpen] = useState(false); // the late-changes section is shut until tapped (owner ask 2026-11-27)
  // A swapped-in line stays in the list itself too, tagged REPLACED (owner report 2026-12-16, Mannu Khurana: "Cabinets Console
  // replace hua hai but inventory blocked mai dikh ni ra" - it only sat in the shut late section, and since the match is by
  // name, the 6 planned on 14 Dec went with the 10 swapped in on 15 Dec). The late section keeps it as a log, with only
  // the qty that switch brought in and that qty's share of the line's rental.
  // NEVER filter isLateSwap out of the list again - pages/ims/lateSwapInList.test.js guards it.
  const lateSwapPart = (it) => lateSwapShare(it, lateChanges.swaps.get(it?.name)); // lib/ims/lateChanges
  // removed/cut/swapped-out lines' rental, added to the Inventory blocked TILE only (owner ask 2026-11-27: not the list's own head)
  const lateChargesTotal = lateChanges.charges.reduce((s, r) => s + (Number(r.total) || 0), 0);
  const lateSwapRows = invShown.filter(isLateSwap);
  const inMpFn = (d) => {
    const fd = mpFnDate(mpFns[mpFn]);
    // afterDate (not a re-derived "day after" via mpNextDay) — a back-to-back booking's dismantle
    // entry has no real calendar date of its own (StudioApp/DealCheckOverlay key it
    // `${date}:btwdismantle`), so matching by date alone would never find it. A snapshot saved
    // before this field existed has no afterDate at all, so it falls back to the old derivation —
    // same date math mpNextDay already did, just inline — rather than never matching anything.
    if (d.phase === "dismantle") return d.afterDate ? d.afterDate === fd : d.date === mpNextDay(fd);
    if (d.phase === "minusOne") return fd === mpFirstDate;
    return (d.phase || "event") === "event" && d.date === fd;
  };
  // _i is the row's place in mpRows — the index setMp and the open/closed state are keyed by.
  // Supervisors sorts last — ops IS the supervisor, so its card is just a name + the amount
  // charged (no per-day explanation makes sense for it); it reads better at the bottom of the
  // list than mixed in among crew types that actually have a day-wise plan to show.
  const mpShown = (mpScoped
    ? mpRows.map((r, i) => ({ ...r, _i: i })).filter(r => dayWise(r)).map(r => ({ ...r, schedule: r.schedule.filter(inMpFn), _scoped: true })).filter(r => r.schedule.length)
    : mpRows.map((r, i) => ({ ...r, _i: i }))
  ).sort((a, b) => (a.type === "Supervisors" ? 1 : 0) - (b.type === "Supervisors" ? 1 : 0));
  const mpWholeOnly = mpScoped ? mpRows.filter(r => !dayWise(r)).length : 0;
  const mpShownCost = mpScoped ? mpShown.reduce((s, r) => s + lineCost(r), 0) : mpCost;
  // Ops' Casual Labour bills are the crew's own dihari paid through Ops (owner 2026-12-27: "crew ki dihari hi hai ops se, double
  // count mat karo"). Inside the crew figure they add nothing; only what was paid beyond it is added to the Manpower figure on
  // screen (mpCasualOver). Display only - mpCost stays the crew (income), and the bills stay in Actual cost once. The bills are
  // for the whole booking, so a single function's view shows its crew alone.
  const mpCasualOver = Math.max(0, opsCasualTotal - mpCost);
  const mpTotalShown = mpCost + mpCasualOver;
  const mpPanelTotal = mpScoped ? mpShownCost : mpShownCost + mpCasualOver;
  // mpPlannedCost (system baseline, before edits) comes from `crew` above.
  // ── Event-wide Labours total. Ops runs the whole event, so he sets the TOTAL labour headcount and the
  // system re-splits it across every department by their existing usage share (scale each dept's per-day
  // labour by newTotal/currentTotal). Writes each dept's mpDay → flows via the normal reconciliation. ──
  // ── WHOLE-EVENT MANPOWER ── every department's crew on this booking, with each department's own
  // edits applied (the same mpLineCost each dept's panel uses), so the totals here are the sum of
  // what every dept head sees. Shared crew (Labours, Supervisors) carry ONE event-wide headcount per
  // day in their schedule (day.count, before the per-dept share), so their headcount is read from
  // there rather than added up across departments — adding it would count the same people 7 times.
  // A schedule day's short name: the date, or the setup / dismantle / gap day it stands for.
  const phaseLbl = (d) => d.phase === "minusOne" ? "−1 setup" : d.phase === "dismantle" ? "+1 dismantle" : d.phase === "gap" ? "gap" : (d.date || "event");
  // Moved to lib/ims/helpers.js (aggregateEventManpower) so Deal Check's Manpower tab can show the
  // same ops-reconciled numbers — see its own comment for why.
  const mpFirstFnDate = (Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []).map(f => f?.date).filter(Boolean).map(d => String(d).slice(0, 10)).sort()[0] || null;
  const eventManpower = () => aggregateEventManpower(sel?.manpowerDetail, sel?.deptOps, mpFirstFnDate, settings?.defaultWindowsByPhase);
  const { eventLabourDihari, anyLabours } = eventLabourInfo(sel, settings);
  const setEventLabourTotal = (val) => {
    if (!sel || !canEditPlanning) return;
    // Recompute from the freshest row inside the updater (`e`, not the render-time `sel`) — a
    // realtime update to any department landing between render and this click must not be
    // silently reverted by writing a `deptOps` map built from stale data.
    setEventOrders(prev => prev.map(e => {
      if (e.id !== sel.id) return e;
      if (actualsLockState(e, settings, Date.now()).locked) return e;
      const ops = eventLabourTotalDeptOps(e, val, authUser?.name, settings);
      return ops ? { ...e, deptOps: ops } : e;
    }));
  };
  // Manual rows + whatever's synced from Ops — shown as two separate lists below so a head can see
  // which is which, not silently merged into one anonymous total.
  const expenseTotal = expenses.reduce((s, e) => s + (Number(e.amount) || 0), 0) + opsExpenseTotal;
  const realMandiNum = Number(realMandi) || 0;

  const setMp = (i, key, val) => { const patch = setMpPatch(crew, i, key, val); if (patch) saveDept(patch); };
  const addMp = () => saveDept(addMpPatch(crew));
  // Undo a "+ Add crew type" click (e.g. an accidental double-click that left two identical rows) —
  // by the row's own index in mpExtra, not its type, so one of several same-type extras can be
  // removed without taking the others with it.
  const removeMp = async (row) => {
    if (!row._addedExtra) return;
    if (!(await askDelete(`Remove "${row.type || row.name || "this crew line"}"?`, "Removes this crew line from the manpower plan."))) return;
    const patch = removeMpPatch(crew, row); if (patch) saveDept(patch);
  };
  // On-site actual crew: set the real head-count held (applies to every scheduled day for day-wise crew,
  // else a straight count override) → flows to the P&L + Studio via the same mpDay/mpOverrides fields.
  const setActualCrew = (r, i, val) => saveDept(actualCrewPatch(crew, r, i, val));
  const resetMpLine = (r) => saveDept(resetLinePatch(crew, r));
  const addExpense = () => saveDept({ expenses: [...expenses, { label: "", amount: "" }] });
  const setExpense = (i, key, val) => { const next = expenses.map((e, j) => j === i ? { ...e, [key]: val } : e); saveDept({ expenses: next }); };
  const delExpense = async (i) => {
    const ex = expenses[i];
    if (!(await askDelete(`Delete this expense${ex?.name || ex?.label || ex?.desc ? ` (${ex.name || ex.label || ex.desc})` : ""}?`, "It will no longer count towards the actual spend."))) return;
    saveDept({ expenses: expenses.filter((_, j) => j !== i) });
  };

  // ── Floral: editable real-mandi shopping list — one tab per function (owner ask, 2026-11-14,
  // Loveleen, a 2-venue deal: "I don't want the flower quantities combined, separate them into
  // tabs, 1 per function" — two functions never share flowers physically anyway, no reuse credit
  // either, dealAvailability.js's own bug 7/8 fix) ──
  // LIVE (owner ask, 2026-11-20): liveFloral (declared above the Inventory blocked list) — IMS's own
  // run of Deal Check's engine. What Deal Check last pushed (sel.floralPlan) stays for everything the
  // live run doesn't produce (artificial stock, income, season) and is the whole plan when the stored
  // layout can't support a live run.
  const storedFp = sel?.floralPlan || {};
  const fp = liveFloral
    ? { ...storedFp, byFn: liveFloral.byFn, flowers: [...liveFloral.flowers, ...(Array.isArray(storedFp.flowers) ? storedFp.flowers.filter(f => f.artificial) : [])] }
    : storedFp;
  // The "how" box under each flower reads the same run, so its lines always add up to the plan shown.
  const floralHowDetail = liveFloral ? liveFloral.floralDetail : sel?.floralDetail;
  // fp.byFn (floralPlanByFn, lib/studio/floralCost.js) is new — an already-booked deal whose
  // floralPlan was captured before this feature shipped has no byFn at all. Already-logged real
  // shopping (deptData.mandiLines, the old flat array) is preserved exactly as-is under its own
  // "Already logged" tab rather than silently split or guessed at — nobody can know which function
  // an already-bought flower was really for. New shopping goes per function from here on
  // (deptData.mandiLinesByFn[fnIdx]). See deriveMandiView's own header comment (module scope, above
  // this component) for the full design and the three regression-review rounds that shaped it.
  const { mandiTabs, legacyMandiLines, mandiLinesByFn, mandiLinesByFnMeta, mandiLinesArchived, liveFnByIdx, ownsStoredEntry, rawStoredFor, mandiRowsOfTab, mandiGrandReal, anyUnknownRealSpend } = deriveMandiView(deptData, fp, mandiMappingKeys);
  const realTotalOf = mandiRealTotalOf;
  const activeMandiTabKey = mandiTabs.some(t => t.key === mandiActiveTab) ? mandiActiveTab : (mandiTabs[0]?.key ?? null);
  const activeMandiTab = mandiTabs.find(t => t.key === activeMandiTabKey) || null;

  const fpFlowers = activeMandiTab?.flowers || []; // the OPEN tab's own flowers — everything below is scoped to it
  const artificialProj = (Array.isArray(fp.flowers) ? fp.flowers : []).filter(f => f.artificial).reduce((s, f) => s + (Number(f.cost) || 0), 0);
  // Floral's artificial flowers & greens are blocked stock too (shown on Inventory blocked's artificial card), so their ₹ adds to the
  // blocked total (owner ask 2026-11-11). Whole-event figure only - Deal Check does not split it by function.
  const artStockTotal = dept === "Floral" && fp.artificial && ((fp.artificial.flowerBunches || 0) > 0 || (fp.artificial.greenBunches || 0) > 0) ? Number(fp.artificial.total) || 0 : 0;
  const invBlockedTotal = rentalIncome + artStockTotal;
  const seedMandi = seedRowsFromFlowers(fpFlowers);
  // Once shopping has started, the tab's own logged rows are the source of truth for everything
  // EXCEPT colour — re-merging colorVariant/colorPrefs fresh from the seed (i.e. from whatever
  // floralPlan currently says) on every render means a colour picked in Deal Check AFTER shopping
  // began still reaches the purchase manager, instead of being frozen out until someone remembers
  // to click "↺ Reset to system plan" (which would also wipe the logged qty/price nobody wants
  // touched). Matched by name; a row with no live match (e.g. a swap replacement) is left exactly
  // as it was.
  // Keyed by name + colour, matching how StudioApp.jsx's/DealCheckOverlay.jsx's floralPlan builders
  // key their own aggregation (same flower name ordered in two different colours is two separate
  // rows there, not one) — matching by name alone here would re-collapse them right back down to a
  // single colour on every render, the same bug just moved one file over.
  // The planned qty/₹ follow Deal Check the same way (owner report, 2026-11-20: "16 kg planned"
  // under a "how" box saying 43.07 kg, because the planned side froze when shopping was first logged)
  // — withLivePlan (lib/ims/mandiLivePlan.js) refreshes plan + colour and never touches qty/price/swaps.
  const activeStoredLines = activeMandiTab ? rawStoredFor(activeMandiTab) : undefined;
  const mandiRows = dropMappingRows(Array.isArray(activeStoredLines) ? withLivePlan(activeStoredLines, seedMandi, { append: !(activeMandiTab?.key === "legacy" && Array.isArray(fp?.byFn) && fp.byFn.length > 0) }) : seedMandi, mandiMappingKeys);
  // Real shopping hasn't been logged until someone actually edits a row — until then, mandiRows is
  // just this tab's own seedMandi (the plan's own quantities/prices mirrored in as a starting
  // point), so the "Real shopping" numbers can look fully filled in even though nobody has been to
  // the mandi yet.
  const mandiShopped = Array.isArray(activeStoredLines);
  // This OPEN TAB's own totals — the editing table's footer below must match the rows actually on
  // screen, never the grand total across every tab (mandiGrandReal/mandiGrandTotal, further below).
  const mandiActualReal = mandiRealTotalOf(mandiRows);
  // Real flowers only (owner ask 2026-11-11): artificial bunches come out of our own stock, so they are not an actual spend - they
  // show, with their kg and ₹, under Inventory blocked instead. (Was real + the artificial projection.)
  const mandiActualTotal = mandiActualReal;
  const projMandiReal = mandiRows.reduce((s, r) => s + (Number(r.projCost) || 0), 0);
  const mandiGrandTotal = mandiGrandReal;
  // Persist the list — the headline actual (realMandi, summed across EVERY tab) is recomputed from
  // the POST-save state via deriveMandiView itself, never hand-adjusted here, so the saved figure can
  // never disagree with what the very next render would independently derive (see deriveMandiView's
  // own header comment for the three regression-review rounds this closes out).
  // keepMarkers: mandiRows never carries the hidden "removed from the plan on purpose" markers
  // (lib/ims/mandiLivePlan.js), so every save puts this tab's existing ones back on — except a
  // Reset to system plan, which starts over from the plan and so forgets them.
  const saveMandi = (rows, { keepMarkers = true } = {}) => {
    // Archived tabs are a permanent, read-only record (no live fnIdx of their own to write back to —
    // saving one would otherwise create a bogus mandiLinesByFn["undefined"] entry) — editing one is a
    // deliberate no-op rather than silently corrupting state.
    if (activeMandiTab?.archived) return;
    const markers = keepMarkers && Array.isArray(activeStoredLines) ? activeStoredLines.filter(isDismissMarker) : [];
    const next = [...rows.filter(r => !isDismissMarker(r)), ...rows.filter(isDismissMarker), ...markers];
    const isLegacy = activeMandiTabKey === "legacy";
    const isOrphan = !!activeMandiTab?.orphaned;
    const liveFn = (!isLegacy && !isOrphan && activeMandiTab) ? liveFnByIdx.get(String(activeMandiTab.fnIdx)) : null;
    // Writing a live function's own tab REPLACES whatever currently sits at that same numeric key —
    // if that existing entry is DISOWNED (an "Unmatched" orphan — a different, earlier function's
    // real money that landed on this same index after a removal), it would otherwise be silently
    // destroyed the instant this save lands. Archive it first — permanently, separately from
    // mandiLinesByFn — so real logged spend is never lost, only ever moved to its own flagged,
    // read-only record (owner decision: archive, don't drop).
    const existing = liveFn ? mandiLinesByFn[activeMandiTab.fnIdx] : null;
    const mustArchive = liveFn && Array.isArray(existing) && existing.length > 0 && !ownsStoredEntry(activeMandiTab.fnIdx);
    const nextArchived = mustArchive
      ? [...mandiLinesArchived, { fnIdx: activeMandiTab.fnIdx, meta: mandiLinesByFnMeta[activeMandiTab.fnIdx] || null, rows: existing, archivedAt: Date.now() }]
      : mandiLinesArchived;
    const nextByFn = isLegacy || !activeMandiTab ? mandiLinesByFn : { ...mandiLinesByFn, [activeMandiTab.fnIdx]: next };
    // Stamp this function's CURRENT identity (date+venue+label) alongside its freshly-logged rows,
    // so a later function removal that reuses this same numeric fnIdx can be caught instead of
    // silently trusted (see mandiLinesByFnMeta's own comment, above). Never stamped for legacy/orphan
    // saves — there is no live function to tag those with.
    const nextMeta = liveFn ? { ...mandiLinesByFnMeta, [activeMandiTab.fnIdx]: { date: liveFn.fnDate || "", venue: liveFn.fnVenue || "", label: liveFn.fnLabel || "" } } : null;
    const patch = {
      ...(isLegacy ? { mandiLines: next } : { mandiLinesByFn: nextByFn, ...(nextMeta ? { mandiLinesByFnMeta: nextMeta } : {}) }),
      ...(mustArchive ? { mandiLinesArchived: nextArchived } : {}),
    };
    const { mandiGrandReal: nextGrandReal } = deriveMandiView({ ...deptData, ...patch }, fp, mandiMappingKeys);
    saveDept({ ...patch, realMandi: nextGrandReal }); // real only - artificial is stock, not spend
  };
  const setMandi = (i, key, val) => saveMandi(mandiRows.map((r, j) => j === i ? { ...r, [key]: val } : r));
  // Deleting a swap's replacement row undoes the swap on its original too, so the original is not
  // left at qty 0 still claiming it was swapped.
  const delMandi = async (i) => {
    const row = mandiRows[i]; if (!row) return;
    if (!(await confirm({ title: `Remove "${row.name}" from this shopping list?`, body: "This only removes it from this event's real-shopping list — the Mandi Prices catalogue itself is untouched." }))) return;
    const kept = mandiRows.filter((_, j) => j !== i).map(r => (row.swapFor && r.name === row.swapFor && r.swappedTo) ? { ...r, swappedTo: undefined, swapNote: undefined, qty: Number(r.projQty) || 0 } : r);
    // A planned flower removed on purpose leaves a hidden marker, or the live plan would add it straight back.
    saveMandi(Number(row.projQty) > 0 && !row.swapFor ? [...kept, dismissMarker(row)] : kept);
  };
  // ── 🔄 REUSE: FLOWERS MOVED FROM ANOTHER FUNCTION — THIS DEAL, OR ANY OTHER CLIENT'S DEAL ──
  // A rupee value, not a flower — some of what was bought for function A is physically being used
  // here instead, so A's own real spend goes DOWN by that much and this function's goes UP by the
  // same amount, each as its own flagged row (owner ask, 2026-11-22/23; widened to any past deal,
  // not just this one, 2026-11-23). The source function can be ANOTHER CLIENT'S event entirely —
  // the two sides then live in two different event_orders rows, so this can no longer always go
  // through writeDept (scoped to `sel` alone). Same-event stays on the original, proven path
  // (one patch, straight through saveDept); cross-event builds each side's patch independently
  // against ITS OWN event's current Floral deptOps, then lands both in ONE setEventOrders update
  // so neither side can land without the other.
  // Same identity-safety saveMandi already applies per key (archive a disowned/orphaned entry rather
  // than silently overwrite it, stamp the function's current date+venue+label) - applied here per
  // TOUCHED key/event, since this writes two keys (possibly two different events) at once where
  // saveMandi only ever writes its own tab's one.
  const addReuseTransfer = (fromEventId, fromFnIdx, amount) => {
    if (!canEditPlanning || !sel) return;
    const toFnIdx = activeMandiTab?.fnIdx;
    if (!(Number(amount) > 0) || !fromEventId || fromFnIdx == null || toFnIdx == null) return;
    if (actualsLockState(sel, settings, Date.now()).locked) return; // explicit, symmetric with the fromEvent check below - the fieldset is today's only caller, but this must never depend on staying that way
    const sameEvent = fromEventId === sel.id;
    if (sameEvent && String(fromFnIdx) === String(toFnIdx)) return;
    const toFn = liveFnByIdx.get(String(toFnIdx));
    if (!toFn) return;
    const fromEvent = sameEvent ? sel : (eventOrders || []).find(e => e.id === fromEventId);
    if (!fromEvent) return;
    // Another client's deal has no live Deal Check run happening here (liveFloral is this event's
    // own hook) - its function list comes from its own last-synced floralPlan.byFn, same fallback
    // this component already uses for ITS OWN event when there's no live run available.
    const fromFn = sameEvent
      ? liveFnByIdx.get(String(fromFnIdx))
      : (Array.isArray(fromEvent.floralPlan?.byFn) ? fromEvent.floralPlan.byFn : []).find(x => String(x.fnIdx) === String(fromFnIdx));
    if (!fromFn) return;
    if (!sameEvent && actualsLockState(fromEvent, settings, Date.now()).locked) return;
    const pairId = "reuse_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    const at = Date.now(), by = authUser?.name || authUser?.username || "";
    const fromLabel = fromFn.fnLabel + (sameEvent ? "" : ` (${fromEvent.clientName || fromEvent.name || "another deal"})`);
    const toLabel = toFn.fnLabel;
    if (sameEvent) {
      let nextByFn = { ...mandiLinesByFn };
      let nextArchived = mandiLinesArchived;
      const nextMeta = { ...mandiLinesByFnMeta };
      [[toFnIdx, toFn, "in", fromLabel], [fromFnIdx, fromFn, "out", toLabel]].forEach(([fnIdx, liveFn, dir, otherLabel]) => {
        const existing = nextByFn[fnIdx];
        const mustArchive = Array.isArray(existing) && existing.length > 0 && !ownsStoredEntry(fnIdx);
        if (mustArchive) nextArchived = [...nextArchived, { fnIdx, meta: mandiLinesByFnMeta[fnIdx] || null, rows: existing, archivedAt: at }];
        const base = mustArchive ? [] : (Array.isArray(existing) ? existing : []);
        nextByFn = { ...nextByFn, [fnIdx]: [...base, { reuse: true, pairId, dir, amount: Number(amount), otherLabel, at, by }] };
        nextMeta[fnIdx] = { date: liveFn.fnDate || "", venue: liveFn.fnVenue || "", label: liveFn.fnLabel || "" };
      });
      const patch = { mandiLinesByFn: nextByFn, mandiLinesByFnMeta: nextMeta, ...(nextArchived !== mandiLinesArchived ? { mandiLinesArchived: nextArchived } : {}) };
      const { mandiGrandReal: nextGrandReal } = deriveMandiView({ ...deptData, ...patch }, fp, mandiMappingKeys);
      saveDept({ ...patch, realMandi: nextGrandReal });
      return;
    }
    // Cross-deal: build each side's patch against ITS OWN event's current Floral deptOps (never the
    // other event's — `deptData`/`mandiLinesByFn` above are `sel`'s own and must never be read for
    // `fromEvent`), then write both event_orders rows in one functional update.
    const buildSide = (targetEvent, fnIdx, liveFn, dir, otherLabel, otherEventId) => {
      const floral = targetEvent.deptOps?.Floral || {};
      const curByFn = (floral.mandiLinesByFn && typeof floral.mandiLinesByFn === "object") ? floral.mandiLinesByFn : {};
      const curMeta = (floral.mandiLinesByFnMeta && typeof floral.mandiLinesByFnMeta === "object") ? floral.mandiLinesByFnMeta : {};
      const curArchived = Array.isArray(floral.mandiLinesArchived) ? floral.mandiLinesArchived : [];
      const meta = curMeta[fnIdx];
      const owns = !meta || (meta.date === (liveFn.fnDate || "") && meta.venue === (liveFn.fnVenue || "") && meta.label === (liveFn.fnLabel || ""));
      const existing = curByFn[fnIdx];
      const mustArchive = Array.isArray(existing) && existing.length > 0 && !owns;
      const nextArchived = mustArchive ? [...curArchived, { fnIdx, meta: curMeta[fnIdx] || null, rows: existing, archivedAt: at }] : curArchived;
      const base = mustArchive ? [] : (Array.isArray(existing) ? existing : []);
      const nextByFn = { ...curByFn, [fnIdx]: [...base, { reuse: true, pairId, dir, amount: Number(amount), otherLabel, otherEventId, at, by }] };
      const nextMeta = { ...curMeta, [fnIdx]: { date: liveFn.fnDate || "", venue: liveFn.fnVenue || "", label: liveFn.fnLabel || "" } };
      const patch = { mandiLinesByFn: nextByFn, mandiLinesByFnMeta: nextMeta, ...(mustArchive ? { mandiLinesArchived: nextArchived } : {}) };
      // No live Deal Check run for the OTHER event here - its own last-synced floralPlan stands in,
      // same fallback this file already uses for its own event when liveFloral isn't available.
      const fpForTotal = targetEvent.id === sel.id ? fp : (targetEvent.floralPlan || {});
      const { mandiGrandReal: nextGrandReal } = deriveMandiView({ ...floral, ...patch }, fpForTotal, mandiMappingKeys);
      return { ...patch, realMandi: nextGrandReal };
    };
    const toPatch = buildSide(sel, toFnIdx, toFn, "in", fromLabel, fromEvent.id);
    const fromPatch = buildSide(fromEvent, fromFnIdx, fromFn, "out", toLabel, sel.id);
    setEventOrders(prev => prev.map(e => {
      const patch = e.id === sel.id ? toPatch : e.id === fromEvent.id ? fromPatch : null;
      if (!patch) return e;
      if (patchTouchesActuals(patch) && actualsLockState(e, settings, Date.now()).locked) return e;
      const ops = { ...(e.deptOps || {}) };
      ops.Floral = { ...(ops.Floral || {}), ...patch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(ops.Floral?.changes, patch, at, by, ops.Floral) };
      return { ...e, deptOps: ops };
    }));
  };
  // Removes BOTH sides of a transfer at once (matched by their shared pairId), in whichever one or
  // two events they live in - a one-sided leftover would silently misstate either function's real
  // spend, so there is no "remove just mine" option. `otherEventId` is only set on a cross-deal row
  // (added 2026-11-23); an older same-event row has none, and sel.id alone already covers both its
  // sides, so this stays backward-compatible with every reuse row written before cross-deal existed.
  const removeReuseTransfer = (pairId, otherEventId) => {
    if (!canEditPlanning || !sel) return;
    const at = Date.now(), by = authUser?.name || authUser?.username || "—";
    const targetIds = new Set([sel.id, otherEventId].filter(Boolean));
    setEventOrders(prev => prev.map(e => {
      if (!targetIds.has(e.id)) return e;
      const floral = e.deptOps?.Floral || {};
      const curByFn = (floral.mandiLinesByFn && typeof floral.mandiLinesByFn === "object") ? floral.mandiLinesByFn : {};
      let changed = false;
      const nextByFn = {};
      Object.keys(curByFn).forEach(k => {
        const rows = curByFn[k];
        if (Array.isArray(rows) && rows.some(r => r.reuse && r.pairId === pairId)) { changed = true; nextByFn[k] = rows.filter(r => !(r.reuse && r.pairId === pairId)); }
        else nextByFn[k] = rows;
      });
      if (!changed) return e;
      if (actualsLockState(e, settings, Date.now()).locked) return e;
      const fpForTotal = e.id === sel.id ? fp : (e.floralPlan || {});
      const patch = { mandiLinesByFn: nextByFn };
      const { mandiGrandReal: nextGrandReal } = deriveMandiView({ ...floral, ...patch }, fpForTotal, mandiMappingKeys);
      const fullPatch = { ...patch, realMandi: nextGrandReal };
      const ops = { ...(e.deptOps || {}) };
      ops.Floral = { ...floral, ...fullPatch, updatedAt: at, updatedBy: by, changes: stampDeptChanges(floral.changes, fullPatch, at, by, floral) };
      return { ...e, deptOps: ops };
    }));
  };
  // ── 🔁 SWAP: NOT IN THE MANDI TODAY ──
  // The shopper puts 0 against a flower (or taps 🔁) and records what was bought instead. The
  // original row stays, at qty 0, marked swappedTo; the replacement is its own row right under it,
  // marked swapFor — so the total, realMandi and Studio's P&L carry the money with no extra rule,
  // and the Floral setup book for this event shows the replacement in each arrangement.
  const openMandiSwap = (i) => {
    const r = mandiRows[i];
    if (!r || r.swapFor) return;
    const cur = mandiRows.find(x => x.swapFor === r.name);
    setMandiSwap({ i, q: "", toName: cur?.name || "", qty: String(cur ? cur.qty : (Number(r.projQty) || "")), price: String(cur ? cur.price : ""), note: r.swapNote || "" });
  };
  const saveMandiSwap = ({ i, toName, qty, price, note }) => {
    const orig = mandiRows[i];
    const to = mandiCatalogue.find(c => c.name === toName);
    if (!orig || !to) return;
    const rest = mandiRows.filter(x => x.swapFor !== orig.name);
    const at = rest.indexOf(orig);
    const next = rest.map((x, j) => j === at ? { ...x, qty: 0, swappedTo: to.name, swapNote: note.trim() } : x);
    next.splice(at + 1, 0, { name: to.name, unit: to.unit || "", projQty: 0, projCost: 0, qty: Number(qty) || 0, price: Number(price) || 0, swapFor: orig.name, swapNote: note.trim() });
    saveMandi(next);
    setMandiSwap(null);
  };
  const removeMandiSwap = async (i) => {
    const orig = mandiRows[i];
    if (!orig) return;
    if (!(await askDelete("Remove this swap?", `${orig.name} goes back to the original shopping-list line.`))) return;
    saveMandi(mandiRows.filter(x => x.swapFor !== orig.name).map(x => x === orig ? { ...x, swappedTo: undefined, swapNote: undefined, qty: Number(x.projQty) || 0 } : x));
    setMandiSwap(null);
  };
  // 🖨️ This event's mandi shopping sheet — the same new-tab print the truck challan uses. What to
  // buy (the real-shopping list as it stands, swaps included) with blank columns for what was
  // actually bought and paid, so the sheet comes back from the mandi filled in.
  const printMandiList = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const num = (v) => { const n = Number(v) || 0; return String(Math.round(n * 100) / 100); };
    // Each flower with its photo, so the shopper can match it at the stall (mandiPhotoOf above).
    // A 🔄 reuse-transfer row is a rupee value, not a flower — nothing to go buy, so it never prints
    // here; the footer total below is summed from this same filtered list, never mandiActualReal
    // (which DOES include any reuse adjustment), so the printed total always matches the rows a
    // shopper/accountant can actually add up by hand.
    const photoOf = mandiPhotoOf;
    const printedRows = mandiRows.filter(r => !r.reuse);
    const printedTotal = printedRows.reduce((s, r) => s + (Number(r.qty) || 0) * (Number(r.price) || 0), 0);
    const rows = printedRows.map((r, i) => {
      const sub = [
        r.colorOverride?.label ? `🎨 ${esc(r.colorOverride.label)} (was ${esc(r.colorOverride.fromLabel || "Deal Check's colour")})` : r.colorVariant?.label ? `🎨 ${esc(r.colorVariant.label)}` : "",
        Array.isArray(r.colorPrefs) && r.colorPrefs.length > 1 ? `if not at the mandi: ${esc(r.colorPrefs.slice(1).map(p => p.label).join(", "))}` : "",
        r.swappedTo ? `🔁 Not in the mandi — swapped with ${esc(r.swappedTo)}${r.swapNote ? " · " + esc(r.swapNote) : ""}` : "",
        r.swapFor ? `🔁 Bought instead of ${esc(r.swapFor)}${r.swapNote ? " · " + esc(r.swapNote) : ""}` : "",
      ].filter(Boolean).map(s => `<div class="s${s.startsWith("🔁") ? " sw" : ""}">${s}</div>`).join("");
      const line = (Number(r.qty) || 0) * (Number(r.price) || 0);
      const ph = photoOf(r);
      return `<tr${r.swappedTo ? ' class="off"' : ""}><td class="c">${i + 1}</td><td class="c">${ph ? `<img src="${esc(ph)}">` : ""}</td><td><b>${esc(r.name)}</b>${sub}</td>`
        + `<td class="r">${Number(r.projQty) > 0 ? `${num(r.projQty)} ${esc(r.unit)}` : "extra"}</td>`
        + `<td class="r"><b>${num(r.qty)}</b> ${esc(r.unit)}</td><td class="r">₹${num(r.price)}</td><td class="r">₹${num(line)}</td>`
        + `<td class="blank"></td><td class="blank"></td></tr>`;
    }).join("");
    w.document.write(`<html><head><title>Mandi List — ${esc(sel?.clientName || "Event")}</title><style>body{font-family:Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:6px 8px;font-size:12px;vertical-align:top}th{background:#f5f5f5;text-align:left}td.c{text-align:center}td.r,th.r{text-align:right;white-space:nowrap}td.blank{min-width:70px}img{width:44px;height:44px;object-fit:cover;border-radius:5px;display:block;margin:auto}tr.off img{opacity:.45}.s{color:#777;font-size:10.5px;margin-top:2px}.sw{color:#B45309;font-weight:bold}tr.off td{color:#999}tr.off b{text-decoration:line-through}tr{break-inside:avoid}tfoot td{font-weight:bold;background:#ECFDF5}@media print{button{display:none}body{padding:0}@page{size:A4;margin:10mm}}</style></head><body>
      <h2>🌸 Ambria — Mandi Shopping List${mandiTabs.length > 1 && activeMandiTab ? ` — ${esc(activeMandiTab.label)}` : ""}</h2>
      <p>Event: ${esc(sel?.clientName || "-")} &nbsp;|&nbsp; ${esc(dateVenueLineOf(sel) || "-")}</p>
      <table><tr><th class="c">#</th><th class="c">Photo</th><th>Flower</th><th class="r">Planned</th><th class="r">To buy</th><th class="r">₹/unit</th><th class="r">Total</th><th>Bought qty</th><th>Paid ₹/unit</th></tr>${rows || '<tr><td colspan="9" style="text-align:center;color:#999">No flowers on the list</td></tr>'}
      <tfoot><tr><td colspan="6">Total (real flowers)</td><td class="r">₹${num(printedTotal)}</td><td></td><td></td></tr></tfoot></table>
      <br><p>Bought by: _______________ &nbsp;&nbsp; Checked by: _______________</p>
      <p>Date: ____________ &nbsp;&nbsp; Time: ____________</p>
      <button onclick="window.print()">🖨️ Print</button></body></html>`);
    w.document.close();
  };
  const addMandi = (cat) => { saveMandi([...mandiRows, { name: cat.name, unit: cat.unit || "", projQty: 0, projCost: 0, qty: 1, price: Number(cat.currentPrice) || 0 }]); setMandiQuery(""); };
  // Reset the real shopping list back to the system's original mandi plan (from Deal Check).
  const resetMandi = () => saveMandi(seedMandi.map(r => ({ ...r })), { keepMarkers: false });
  const mandiSuggest = useMemo(() => {
    const q = mandiQuery.toLowerCase().trim();
    if (!q) return [];
    return mandiCatalogue.filter(f => (f.name || "").toLowerCase().includes(q)).slice(0, 8);
  }, [mandiQuery, mandiCatalogue]);

  // ── Reusable essentials / tools template (per department) + per-event loading state ──
  const toolkitAll = (settings?.deptToolkits && typeof settings.deptToolkits === "object") ? settings.deptToolkits : {};
  const deptTools = Array.isArray(toolkitAll[dept]) ? toolkitAll[dept] : [];
  const saveTools = (next) => { if (!canEditPlanning) return; setSettings && setSettings(s => ({ ...s, deptToolkits: { ...(s.deptToolkits || {}), [dept]: next } })); };
  const addTool = (name) => { const n = String(name || "").trim(); if (!n || deptTools.some(t => (t.name || "").toLowerCase() === n.toLowerCase())) return; saveTools([...deptTools, { name: n, qty: 1 }]); setNewTool(""); };

  const loaded = (deptData.loaded && typeof deptData.loaded === "object") ? deptData.loaded : {};
  // how many of an essential are on trucks, every trip added up - 0 when it is on none (owner ask 2026-11-27: the list showed a default 1)
  const toolOnTrucksQty = (name) => (Array.isArray(sel?.trucks) ? sel.trucks : []).reduce((s, t) => s + tripsOf(t).reduce((s2, tr) => s2 + (Number(tr?.tools?.[dept]?.[name]) || 0), 0), 0);
  const loadKeys = [...loadItems.map(it => "inv:" + it.id), ...deptTools.filter(t => toolOnTrucksQty(t.name) > 0).map(t => "tool:" + t.name)]; // an essential counts once it is put on a truck // fixed / repeat items are not loaded
  const totalLoadItems = loadKeys.length;
  // An essential counts as loaded when it is on a trip of any truck (trip.tools) - the old tick box beside it is gone (owner ask 2026-11-27)
  const toolWhere = (name) => {
    for (const t of (Array.isArray(sel?.trucks) ? sel.trucks : [])) {
      const trs = tripsOf(t);
      const i = trs.findIndex(tr => Number(tr?.tools?.[dept]?.[name]) > 0);
      if (i >= 0) return { truckId: t.id, tripN: i + 1, trips: trs.length, vehicle: String(t.vehicle || "").trim() };
    }
    return null;
  };
  const loadedCount = loadKeys.filter(k => (k.startsWith("tool:") ? !!toolWhere(k.slice(5)) : loaded[k])).length;
  const dispatch = deptData.dispatch || { vehicle: "", driver: "", phone: "" };
  const setDispatch = (key, val) => saveDept({ dispatch: { ...dispatch, [key]: val } });
  // ── Multi-truck dispatch — inventory goes out across several trucks, each with its own challan ──
  const TRUCK_STATUS = ["loading", "dispatched", "at-site", "returned"];
  // a truck with a trip still being loaded; one whose every trip has left drops off Going's list (Challan History has it)
  const truckStillLoading = (t) => (Array.isArray(t?.trips) && t.trips.length ? t.trips : [t || {}]).some(tr => (tr?.status || "loading") === "loading");

  // ── ONE SET OF TRUCKS FOR THE WHOLE EVENT ──
  // The same truck usually carries several departments' loads, so trucks belong to the event
  // (eo.trucks), not to a department. Each department fills only its own slice of a truck
  // (truck.loads[dept] = { itemKey: qty }) and sees the others' as read-only, which also keeps two
  // heads loading the same truck from writing over each other's lines.
  //
  // How full a truck is comes from Planning → 🚚 Truck: how many of a sub-category fit one truck
  // (truckCap, "ambria-transport-v3" — the blob IMS settings state leaves out, so it is read here).
  // 50 pots to a truck and 10 loaded is 20% of it. Capacities set by area or weight (truss, platform,
  // carpet in sqft, liza in kg) cannot be divided into a piece count, so those items take Deal
  // Check's own truck share for their load (transportPlan), spread over the pieces that make it up.
  // An item with neither is shown as "no capacity set" and left out of the %, rather than counted as
  // taking no room — a truck must never look emptier than it is.
  const [truckCap, setTruckCap] = useState([]);
  // LIVE (audit 2026-11-21): read once on open, so a capacity changed in Planning → 🚚 Truck (or a venue
  // in Transport & Power) never reached an open Dept Ops — trucks kept the old fill % until a reload.
  // Any change to the transport row now re-reads it.
  useEffect(() => {
    let on = true;
    const load = () => kvGet(RC_SK_TR).then(v => {
      let o = v;
      for (let i = 0; i < 2 && typeof o === "string"; i++) { try { o = JSON.parse(o); } catch { break; } }
      if (on && Array.isArray(o?.truckCap)) setTruckCap(o.truckCap);
      if (on && Array.isArray(o?.venues)) setTrVenues(o.venues);
    }).catch(() => {});
    load();
    const ch = subscribeTable("settings", (payload) => { if ((payload?.new?.key || payload?.old?.key) === RC_SK_TR) load(); });
    return () => { on = false; try { supabase.removeChannel(ch); } catch { /* ignore */ } };
  }, []);
  const capBySub = useMemo(() => {
    const m = new Map();
    truckCap.forEach(t => { if (t?.item && Number(t.perTruck) > 0) m.set(String(t.item).trim().toLowerCase(), t); });
    return m;
  }, [truckCap]);
  const PIECE_UNITS = ["pc", "bundle", "bunch"];
  // Which of Deal Check's transport loads an item belongs to. Its own sub-category for inventory;
  // the structural and fabric rows Deal Check pushes carry made-up subs ("truss structure",
  // "kg · zone"), so those are mapped to the load names the truck settings use.
  const planLabelOf = (it) => {
    const sb = String(it.sub || "").trim().toLowerCase(), nm = String(it.name || "").toLowerCase();
    if (sb.startsWith("truss")) return "truss";
    if (sb.startsWith("platform")) return "platform";
    if (sb.includes("carpet") || nm.includes("carpet")) return "carpet";
    if (nm.includes("liza")) return "liza";
    if (nm.includes("masking")) return "masking";
    if (nm.includes("curtain")) return "curtains";
    return sb;
  };
  // A department's flat item list, with the same ids its own Inventory list uses (kit shell + parts).
  // For the CURRENTLY OPEN department this is just the already-memoized blockedItems; for any OTHER
  // department it must still be built the SAME rich way (blockedGroupedOf/blockedFlatOf/swapInfoOf
  // are already generic over `d`, not hardcoded to the open tab) rather than a lighter, separate
  // reconstruction straight off sel.deptInventory[d] - that lighter version used to produce a
  // DIFFERENT invId/kit-part resolution (and so a different truckKey) than the one the OTHER
  // department's own screen produces for the exact same physical item, which is what a truck's
  // loads are actually keyed by. Two real bugs traced back to this (owner reports, 2026-11-23): a
  // shared truck's fill % reading differently depending on which department's tab was open (each
  // only got the rich treatment for ITS OWN items), and a third department's screen (e.g. Tenting,
  // carrying neither load itself) showing every item on a shared truck as "no truck capacity set"
  // because NEITHER contributor got it. Recomputed fresh each call for a non-open department (not
  // memoized) - the same cost this already paid via the lighter path, just the correct one now.
  const flatDeptItems = (d) => d === dept ? blockedItems : blockedFlatOf(blockedGroupedOf(d, swapInfoOf(d)), d);
  // What a truck load is keyed by. The list ids above are positions in Deal Check's snapshot and move
  // when it is re-synced, so a load saved on the event is keyed by the inventory id (or the name).
  // An item with no invId (Carpet New, a print job, an unmatched Production/Buying item…) has no
  // real stock identity, so two of them sharing a name are not necessarily the same truck load —
  // the dedup fix above (DealCheckOverlay's merge key) now keeps a Carpet New floor's own colour
  // photo on its own line rather than folding it into whichever same-named line loaded first, and a
  // truck key of just the name would immediately undo that by sending both colours' loads to one
  // key. The photo only joins the key when there is one, so every item that never carried one
  // (Platform, Batta, Fabric, Print, Truss pieces — all pushed with photo:"") keeps the exact key a
  // truck load was already saved under.
  const truckKey = truckKeyOf; // lib/ims/deptLoadList
  // Per department: itemKey → { perUnit (share of one truck per piece), perTruck, basis } or null.
  // Every Platform Config size as a real, addressable truck-loading row (qty 0 - a catalog, not a
  // plan) - lib/ims/platformLoadRows.js, shared with the pooled-row expansion below. One per trussInv
  // change, not per department (Platform only ever belongs to Tenting, but costs nothing to compute
  // once and let every department's own memo below ignore it when it's not theirs).
  const platCatalog = useMemo(() => platformPieceCatalog(trussInv), [trussInv]);
  const truckShares = useMemo(() => {
    const out = {};
    DEPTS.forEach(d => {
      const items = flatDeptItems(d);
      const planByLabel = new Map();
      (sel?.transportPlan?.byDept?.[d]?.rows || []).forEach(r => { if (r?.buffer) return; const k = String(r.label || "").trim().toLowerCase(); planByLabel.set(k, (planByLabel.get(k) || 0) + (Number(r.trucks) || 0)); });
      const labelQty = new Map();
      items.forEach(it => { const l = planLabelOf(it); labelQty.set(l, (labelQty.get(l) || 0) + (Number(it.qty) || 0)); });
      const m = new Map();
      items.forEach(it => {
        const cap = capBySub.get(String(it.sub || "").trim().toLowerCase());
        if (cap && PIECE_UNITS.includes(String(cap.unit || "pc").toLowerCase())) { m.set(truckKey(it), { perUnit: 1 / Number(cap.perTruck), perTruck: Number(cap.perTruck), basis: "capacity" }); return; }
        const l = planLabelOf(it), pt = planByLabel.get(l) || 0, lq = labelQty.get(l) || 0;
        m.set(truckKey(it), pt > 0 && lq > 0 ? { perUnit: pt / lq, perTruck: lq / pt, basis: "deal check" } : null);
      });
      // A Platform piece's own truck-fill share is derived from the POOLED row's own per-sqft share
      // (never a second, independent capacity config) - Admin Settings' one sqft-per-truck number for
      // Platform keeps meaning exactly what it always has; this only converts it, per Config size, via
      // that size's own sqftPerPiece (lib/ims/platformLoadRows.js). Falls back to the Planning → 🚚
      // Truck "Platform" sqft capacity row directly when this department has no pooled row of its own
      // right now (e.g. every one of its zones is standing/Repeat this render) - same fallback the
      // pooled row itself would use.
      if (d === "Tenting" && platCatalog.length) {
        const pooled = items.find(isPooledPlatformRow);
        const pooledShare = pooled ? m.get(truckKey(pooled)) : null;
        const capPlatform = capBySub.get("platform");
        const perSqft = pooledShare ? pooledShare.perUnit : (capPlatform && Number(capPlatform.perTruck) > 0 ? 1 / Number(capPlatform.perTruck) : null);
        const basis = pooledShare ? pooledShare.basis : "capacity";
        if (perSqft != null) platformPieceShares(perSqft, basis, platCatalog).forEach((v, k) => m.set(k, v));
      }
      out[d] = m;
    });
    return out;
  }, [sel, blockedItems, capBySub, dept, platCatalog]);
  // Trucks saved before they were shared lived in each department's own deptOps; any such row not
  // yet folded into the event's own shared list (sel.trucks) is backfilled in here, matched by
  // vehicle number. This has to run on EVERY render, not just while sel.trucks is still completely
  // empty - a department only ever starts contributing to a shared truck once it's actually been
  // through the new shared UI itself, so a department whose old per-dept row was never touched there
  // stays un-migrated even after some OTHER department already created that same shared truck (owner
  // report, 2026-11-23: Furniture had already added "DL1LAJ1250" as a shared truck from its own
  // screen before this fix existed, so an all-or-nothing "only while sel.trucks has nothing at all"
  // version of this backfill could never run again for this event - Structure's own old, separate
  // row for the identical vehicle stayed invisible forever, even after merging the TRULY unmigrated
  // case). A legacy row only ever backfills a department's `loads[d]` while that key is completely
  // ABSENT from the shared truck - once a department has touched a shared truck for real (even with
  // nothing loaded, an explicit {}), that's authoritative and is never overwritten by stale array
  // data. A legacy row with no vehicle typed yet has nothing to match by and surfaces as its own,
  // separate truck, same as before any of this existed.
  // lib/ims/deptLoadList mergeLegacyTrucks (shared with the Site page)
  const eventTruckList = mergeLegacyTrucks(sel, flatDeptItems);
  // Which "mode" (pooled sqft / per-piece / both at once) THIS EVENT's Platform is actually loaded
  // in - worked out live from what's really saved on its own trucks (lib/ims/platformLoadRows.js),
  // never stored, never migrated. Whole-event, not scoped to one function - a truck's load keys
  // aren't split by function, so the mode has to agree across every trip regardless of which
  // function's view is open.
  const platMode = platformLoadMode(eventTruckList);
  // The whole-event load-candidate list, same as loadItems, except a pooled Platform row becomes its
  // real physical pieces whenever this event isn't (or isn't only) loading Platform pooled - see
  // platformLoadMode above and lib/ims/platformLoadRows.js. Every other row passes through unchanged.
  const truckLoadItems = useMemo(() => expandPlatformLoadList(loadItems, trussInv, { repeatBacked: atVenueOf.repeatBacked, mode: platMode.mode }), [loadItems, trussInv, atVenueOf, platMode.mode]);
  const saveEventTrucks = (fn) => {
    if (!sel || !canEditPlanning) return;
    // a trip leaving Loading in this change is stamped with who sent it, when, and its serial (owner ask 2026-12-05)
    const who = { name: authUser?.name || authUser?.username || "" };
    const stamped = stampDispatches(eventTruckList, fn(eventTruckList), who);
    // every trip keeps how full THIS event's load makes the truck (`fill`), so when other clients' events at this venue load on it
    // too (lib/ims/sharedTrucks) they can add it up without this event's lists - already there the moment someone joins
    const fillOf = (tr) => {
      if (tripLeftNow(tr)) return tr.fill; // a trip that left keeps what it had
      // eslint-disable-next-line no-use-before-define -- runs on a save, long after truckOcc (below) is defined
      return Math.round(truckOcc(tr).used * 1000) / 1000;
    };
    const next = !Array.isArray(stamped) ? stamped : stamped.map(t => (!Array.isArray(t?.trips) ? t
      : { ...t, trips: t.trips.map(tr => { const f = fillOf(tr); return f == null || f === tr.fill ? tr : { ...tr, fill: f }; }) }));
    // dispatching a shared run, or a new vehicle / driver on it, goes to the other events of the run too
    setEventOrders(prev => syncSharedTrips(prev.map(e => e.id === sel.id ? { ...e, trucks: next } : e), sel.id, eventTruckList, next, who));
  };
  // Every item in THIS department's own inventory (not just what Build/Deal Check blocked for this
  // deal), grouped by sub-category - so a truck can carry something that was never part of the deal
  // at all (owner ask, 2026-11-22: a spare panel, an outside-the-build extra). Same department rule
  // every other inventory-ownership check in IMS uses (InventoryTab's own visibleInventory).
  const deptInventoryBySub = useMemo(() => {
    const m = new Map();
    (inventory || []).forEach(i => {
      if (catToDept(i.cat || i.category) !== dept) return;
      const sub = String(i.subCat || i.subcategory || "").trim() || "Other";
      if (!m.has(sub)) m.set(sub, []);
      m.get(sub).push(i);
    });
    // Truss pillars/beams, Platform pieces (Tenting), and Liza Fabric/Velvet Curtains/Wall Masking by
    // colour (Fabric) are never rows in the `inventory` table at all (owner report, 2026-11-26) —
    // they live in the separate admin-configured `trussInv` structure (Admin → Truss / Fabric Stock &
    // Pricing), so "Add an item not in this deal" never offered them. Synthesized here into the same
    // {id, name, subCat, qty} shape a real inventory row has — confirmed addTripCustomItem only ever
    // reads those three fields (plus an optional photo), so these slot into the exact same picker and
    // write path as any catalog item, with no photo (trussInv rows mostly don't carry one, same as any
    // custom item with none) except fabric colours, which do.
    //
    // `virtual: true` marks every one of these — NOT a real inventory id, so it must never be written
    // to the shared stock-ledger `blocks` table: `truckExtraQtyByItem` (and `truckExtraElements`,
    // built from it) skip a virtual row (regression review, 2026-11-26, caught the first cut sending
    // synthetic ids like "truss:pillars:iron:8" into `apply_block_ops`, which granted them
    // unconditionally since no matching inventory row exists to check stock against — junk rows in a
    // table other deals' bookings can read). `truckExtraRowsOf`/this tab's own `truckExtraRows`
    // (Dept Ops' own extras list, Deal Check's read-only "Added on trucks" panel) still SHOW a
    // virtual row, just priced at ₹0 and never crew-counted — visible, not hidden, since truss/
    // platform/fabric stock and rates live entirely outside the regular per-item pricing/manpower
    // engines; costing them properly is a deliberate follow-up, not attempted here.
    //
    // Deduplicated by id across every call: Admin Settings' fabric stock tables don't stop an admin
    // typing the same colour into a table twice (`addStockRow`, AdminSettingsTab.jsx), which would
    // otherwise give two picker cards the same React key and id — the second with that id wins
    // silently if that ever happens, rather than crashing or merging their stock (regression review).
    const seenIds = new Set();
    const addVirtual = (sub, items) => {
      const fresh = items.filter((it) => {
        if (seenIds.has(it.id)) return false;
        seenIds.add(it.id);
        return true;
      });
      if (fresh.length) m.set(sub, [...(m.get(sub) || []), ...fresh.map((it) => ({ ...it, virtual: true }))]);
    };
    if (dept === "Tenting" && trussInv) {
      // Iron's own skeleton lives at the top level (trussInv.pillars/.beams); every other material
      // (Aluminium, Pole, …) has its OWN separate table under trussInv.materials[mat] — the same
      // per-material split trussEngine.js's own pool-feasibility check reads (see its stockTableFor).
      const stockTableFor = (mat, kind) => (mat === "iron" ? (trussInv?.[kind] || {}) : (trussInv?.materials?.[mat]?.[kind] || {}));
      const allMats = ["iron", ...Object.keys(trussInv?.materials || {})];
      ["pillars", "beams"].forEach((kind) => {
        const sub = kind === "pillars" ? "Truss Pillar" : "Truss Beam";
        const items = [];
        allMats.forEach((mat) => {
          Object.entries(stockTableFor(mat, kind)).forEach(([size, row]) => {
            const matLabel = mat === "iron" ? "" : ` · ${mat.charAt(0).toUpperCase()}${mat.slice(1)}`;
            // The admin-configured "Display name" already reads "Pillar 8ft"/"Beam 8ft" (its own
            // "+ Add Size" seeds exactly that) — used on its OWN, never prefixed with `sub` again
            // ("Truss Pillar" + "Pillar 8ft" doubled the word, regression review). `size` itself is a
            // bare number ("8"), never a unit, so the no-display-name fallback needs its own "ft".
            const label = (row?.name && String(row.name).trim()) || `${sub} ${size}ft`;
            items.push({ id: `truss:${kind}:${mat}:${size}`, name: `${label}${matLabel}`, subCat: sub, qty: Math.max(0, Math.floor(Number(row?.stock) || 0)) });
          });
        });
        addVirtual(sub, items);
      });
      addVirtual("Platform", virtualPlatformItems(trussInv));
    }
    if (dept === "Fabric" && trussInv) {
      // Same colour-stock tables Admin → Settings → Fabric Stock & Pricing edits (lizaStock in kg,
      // curtainStock/maskingStock in pieces) — Old + New stock shown as one combined "in stock" figure,
      // matching how this picker already shows a plain stock count for every other item.
      [["lizaStock", "Liza Fabric", "stockKg", "kg"], ["curtainStock", "Velvet Curtains", "stockPieces", "pcs"], ["maskingStock", "Wall Masking", "stockPieces", "pcs"]].forEach(([which, label, qtyField, unitLabel]) => {
        const rows = Array.isArray(trussInv[which]) ? trussInv[which] : [];
        const items = rows.map((r) => ({
          // Keyed by COLOUR, not array position — an admin reordering or deleting a different
          // colour row must never silently repoint an already-added truck item at the wrong colour,
          // or merge two different colours under one id on a later load (regression review).
          id: `fabric:${which}:${String(r.colour || "").trim().toLowerCase()}`, name: `${label} - ${r.colour || "Unnamed colour"} (${unitLabel})`, subCat: label,
          qty: (Number(r[qtyField]) || 0) + (Number(r[`${qtyField}New`]) || 0), img: r.photo || "",
        }));
        addVirtual(label, items);
      });
    }
    return m;
  }, [inventory, dept, settings?.categoryDepartments, trussInv]); // eslint-disable-line react-hooks/exhaustive-deps
  // This department's view of the shared trucks, in the shape the rest of the tab already reads —
  // items keyed "inv:"+listId — so the challans, the PDF and Receiving carry on unchanged.
  // Platform piece rows (platCatalog) ride alongside blockedItems here - they need the SAME
  // listId-keyed re-mapping (their own stable "plat:<id>" truckKey, never a Deal Check snapshot
  // position) so every consumer below that reads "inv:"+listId keeps working unchanged for them too.
  // legacySupportCatalogRow rides along too, Tenting only, and ONLY when the open event's own
  // CURRENT snapshot has no row of its own keyed the same way (the live unmapped fallback line
  // IS exactly that key today, for every event with nothing mapped yet) - adding it unconditionally
  // doubled the same loaded qty on screen under two different ids (regression review 2026-12-03).
  // The synthetic row exists purely for an ORPHANED old load: one saved before a height had any
  // mapping, where the snapshot has since moved on and no longer carries that key at all.
  const hasLiveLegacyRow = blockedItems.some(it => truckKey(it) === LEGACY_PLATFORM_SUPPORT_KEY);
  const platCatalogForKeys = dept === "Tenting" && !hasLiveLegacyRow ? [...platCatalog, legacySupportCatalogRow()] : platCatalog;
  const keyByListId = new Map([...blockedItems, ...platCatalogForKeys].map(it => ["inv:" + it.id, truckKey(it)]));
  // A physical truck can leave the warehouse, come back, and load again for a second run (owner ask,
  // 2026-11-23: "the same truck makes multiple trips") - each trip gets its own status, items and
  // challan; only vehicle/driver/phone stay truck-level, shared by every trip of it. `extras` is the
  // overload: pieces put on a trip BEYOND what the item needs (spares), kept apart from the normal
  // load (trip.extra[dept], same keys) so "10 of 10" stays true and the extra shows as its own "+2
  // extra". It still takes room, so it counts toward how full THAT TRIP is; the trip's capacity
  // itself is never changed by it.
  const trucks = eventTruckList.map(t => {
    const trips = tripsOf(t).map(trip => {
      const mine = trip.loads?.[dept] || {}, mineX = trip.extra?.[dept] || {}, items = {}, extras = {};
      [...blockedItems, ...platCatalogForKeys].forEach(it => {
        const q = mine[truckKey(it)]; if (Number(q) > 0) items["inv:" + it.id] = q;
        const x = mineX[truckKey(it)]; if (Number(x) > 0) extras["inv:" + it.id] = x;
      });
      // Items added straight from this department's own inventory, never in Build/Deal Check's own
      // list (owner ask, 2026-11-22) - a flat array, not keyed by truckKey, since there is no Deal
      // Check row for these to match against at all.
      const custom = Array.isArray(trip.custom?.[dept]) ? trip.custom[dept] : [];
      return { ...trip, items, extras, custom };
    });
    return { ...t, trips };
  });
  // the trucks of the open venue (all of them when none is open); a truck going to another venue is left out
  const stopTrucks = loadView ? trucks.filter((t) => truckInStop(t, loadView, mpFns)) : trucks;
  const otherStopTrucks = trucks.filter(truckStillLoading).length - stopTrucks.filter(truckStillLoading).length;
  // A truck's own number is its creation order (oldest = Truck 1), never its position in the list -
  // a new truck goes to the TOP of the list (owner ask, 2026-11-23: it's the one about to be filled
  // in, not a new entry buried at the bottom) without renumbering every truck already in place, so
  // the newest one reads "Truck 2" above "Truck 1", not the reverse. Shared with the Receiving
  // reconciliation view's own "Truck N" label (sourceRows/whTrucks) so the two screens never disagree
  // on which truck is which number.
  const truckNumOf = (id) => truckOrderOf(id); // lib/ims/eventTrucks - creation time from the id, decimal or base 36
  const truckNumById = new Map([...eventTruckList].sort((a, b) => truckNumOf(a.id) - truckNumOf(b.id)).map((t, i) => [t.id, i + 1]));
  // One truck open at a time: opening another closes the last, so the next truck's header is on
  // screen at once instead of below a screen of the previous truck's items.
  const [openTruck, setOpenTruck] = useState(null);
  // open a truck even when it goes to another function than the one on screen (an existing vehicle typed again): step out to
  // every venue first, or the opened truck would stay hidden (QA 2026-12-11)
  const showTruckAnyStop = (id) => {
    const t = eventTruckList.find((x) => x.id === id);
    if (loadView && t && !truckInStop(t, loadView, mpFns)) setLoadStopPick({ eventId: sel?.id, key: null, fi: loadStopPick?.fi ?? null });
    setOpenTruck(id);
  };
  // "Add an item not in this deal" opens in a modal (owner ask 2026-11-25) - its sub-category chips ran three rows across every
  // open truck. { truckId, tripId, title, sub, invId, qty, q, added } while open.
  const [addItemModal, setAddItemModal] = useState(null);
  // Escape shuts it wherever focus is (after the big photo closes, focus is on the page, not inside the modal) - not while
  // the big photo is open, which takes its own Escape first
  const addItemOpen = !!addItemModal;
  useEffect(() => {
    if (!addItemOpen || zoomImg) return;
    const onKey = (e) => { if (e.key === "Escape") setAddItemModal(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [addItemOpen, zoomImg]);
  // Which ONE trip is showing for a given truck (owner ask, 2026-11-23: tabs, not every trip
  // stacked one after another - a truck with several trips used to grow the page's own scroll with
  // each one added). Keyed by truck id -> trip id; falls back to the truck's first trip below
  // whenever the stored id isn't (or is no longer) one of its trips, so a removed/not-yet-picked
  // trip can never leave nothing showing.
  const [activeTrip, setActiveTrip] = useState({});
  const truckRefs = useRef({});
  const toggleTruck = (id) => {
    const next = openTruck === id ? null : id;
    setOpenTruck(next);
    if (next) setTimeout(() => truckRefs.current[next]?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 0);
  };
  // ── FILL ONE TRUCK BEFORE STARTING THE NEXT ── (owner ask 2026-11-25: people added truck after truck while the
  // last one was still part-empty.) "+ Add truck" first looks for a truck whose current (newest) trip is still LOADING
  // with room left; if there is one it does not add - it opens that truck, scrolls to it and lights it, and says how much
  // room it has, with "Add a new truck anyway" for when that truck really can't take more (a different route...).
  const [truckSpaceHint, setTruckSpaceHint] = useState(null); // { id, no, freePct } - the truck with room, while the nudge shows
  const truckSpaceTimer = useRef(null);
  useEffect(() => () => clearTimeout(truckSpaceTimer.current), []);
  // a trip started while one venue is open goes there (its one function); a stop with several functions is picked on "Goes to"
  // Every function of the booking at ONE venue (owner ask 2026-12-11: Haldi + Mehendi both at Surya Hotel): a new trip goes to
  // All functions by default, and a trip with nothing picked counts as All functions (no pick needed before Dispatch). Functions
  // at different venues keep the pick: All there would show the truck arriving at the other venue too.
  const oneVenueMultiFn = mpFns.length > 1 && loadStopsAll.length === 1;
  const tripAllFns = (trip) => tripFnOf(trip) == null && (!!trip?.fnAll || oneVenueMultiFn);
  const newTrip = () => { const fi = oneVenueMultiFn ? null : newTripFnForStop(loadView); return { id: "trip_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), status: "loading", loads: {}, extra: {}, custom: {}, ...(fi != null ? { fnIdx: fi } : {}), ...(oneVenueMultiFn ? { fnAll: true } : {}) }; };
  // ── A NEW TRUCK IS A DRAFT UNTIL ITS DETAILS ARE IN ── (owner ask 2026-11-25: "add krne do new truck but jab tk details
  // fill na kre tab tak na register ho") "+ Add truck" opens a form at the top - pick from the fleet or type vehicle no.,
  // driver and a 10-digit phone - and the truck is saved (registered for every department) only on "Save truck". Nothing
  // half-filled is ever saved, so no truck sits on the event with no number or driver.
  // Every click of "+ Add truck" adds another New truck form (owner 2026-11-25: "ek hi baar add hora hai" - several trucks
  // are often set up together); each is saved on its own "Save truck", newest at the top.
  const [truckDrafts, setTruckDrafts] = useState([]); // [{ key, vehicle, driver, phone }]
  const draftRefs = useRef({});
  const [draftFlash, setDraftFlash] = useState(null); // the key of the form just added, lit for a moment
  const [draftNeed, setDraftNeed] = useState(null); // the form "+ Add truck" stopped at - its note stays until its details are in
  useEffect(() => {
    if (!draftFlash) return;
    const t = setTimeout(() => setDraftFlash(null), 1400);
    return () => clearTimeout(t);
  }, [draftFlash]);
  const setTruckDraftField = (key, patch) => setTruckDrafts(list => list.map(d => d.key === key ? { ...d, ...patch } : d));
  const dropDraft = (key) => setTruckDrafts(list => list.filter(d => d.key !== key));
  const saveTruckDraft = (key) => {
    const d = truckDrafts.find(x => x.key === key);
    if (!d) return false;
    const clean = { vehicle: String(d.vehicle || "").trim(), driver: String(d.driver || "").trim(), phone: String(d.phone || "").replace(/\D/g, "").slice(0, 10), senderName: String(d.senderName || "").trim(), senderPhone: String(d.senderPhone || "").replace(/\D/g, "").slice(0, 10) };
    if (truckMissingOf(clean).length) return false;
    // the same vehicle as a truck already on this event: one real vehicle is one truck, it makes another trip instead
    const dupIdx = eventTruckList.findIndex(t => String(t.vehicle || "").trim().toLowerCase() === clean.vehicle.toLowerCase());
    if (dupIdx >= 0) {
      const dup = eventTruckList[dupIdx], no = truckNumById.get(dup.id);
      if (!truckStillLoading(dup)) {
        // every trip of it has gone, so it is off the Going list: its next trip is offered right here (owner ask 2026-12-02)
        const nextNo = (Array.isArray(dup.trips) ? dup.trips.length : 1) + 1;
        confirm({ title: `${clean.vehicle} is Truck ${no}`, body: `Truck ${no} has been dispatched. Start Trip ${nextNo} on it for this load?`, confirmLabel: `Start Trip ${nextNo}`, danger: false })
          // eslint-disable-next-line no-use-before-define -- runs on a click, long after addTrip (below) is defined
          .then(ok => { if (!ok) return; dropDraft(key); addTrip(dup.id); showTruckAnyStop(dup.id); });
      } else {
        confirm({ title: `${clean.vehicle} is already Truck ${no}`, body: `Load it on Truck ${no} - or use "+ Add trip" there for another run.`, confirmLabel: `Open Truck ${no}`, danger: false })
          .then(ok => { if (!ok) return; dropDraft(key); showTruckAnyStop(dup.id); });
      }
      return false;
    }
    // unique even when several new trucks are saved in one click
    const id = "trk_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    // New truck goes to the top (owner ask, 2026-11-23) - the one you just added, about to be
    // filled in, is what you want in front of you, not a new "Truck N" at the bottom of a long list.
    saveEventTrucks(list => [{ id, ...clean, trips: [newTrip()] }, ...list]);
    dropDraft(key);
    setOpenTruck(id);
    return true;
  };
  const addTruckNow = () => {
    setTruckSpaceHint(null);
    // No next truck while a new one still lacks its details (owner 2026-11-25: "jab tak driver details / truck details na ho,
    // new truck add na ho"): that form is lit, says so, and gets the cursor. A new truck whose details ARE all in is saved
    // (registered) right here, and the next form opens - so trucks still go in one after another without an extra click.
    const pending = truckDrafts.find(d => truckMissingOf(d).length);
    if (pending) {
      setDraftFlash(pending.key);
      setDraftNeed(pending.key);
      setTimeout(() => {
        const el = draftRefs.current[pending.key];
        el?.scrollIntoView({ behavior: "smooth", block: "center" });
        const box = el && [...el.querySelectorAll("input")].find(i => !i.value);
        (box || el?.querySelector("input"))?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    if (!truckDrafts.every(d => saveTruckDraft(d.key))) return; // one couldn't be saved (same vehicle as a truck already here): it stays open, no new form
    const key = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    setTruckDrafts(list => [{ key, vehicle: "", driver: "", phone: "", senderName: "", senderPhone: "" }, ...list]);
    setDraftFlash(key);
    setTimeout(() => {
      const el = draftRefs.current[key];
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      el?.querySelector("input")?.focus({ preventScroll: true });
    }, 0);
  };
  // forms belong to the event on screen - another event starts with none
  useEffect(() => { setTruckDrafts([]); }, [selId]);
  // Refuses to give a truck the same vehicle number as ANOTHER truck already on this event (owner
  // report, 2026-11-23: users were ending up with two separate truck cards for one real vehicle,
  // via "Pick from fleet" or just retyping its number) - matched the same way eventTruckList's own
  // legacy-plate merge already does (trimmed, lowercased). The fix is to add another TRIP to the
  // existing truck, not a second truck - this just says so instead of silently allowing the
  // duplicate for someone to notice later.
  const setTruck = (id, patch) => {
    // vehicle / driver are fixed once the truck is loaded (truckDetailsLocked) - a different vehicle is a new truck
    const cur = eventTruckList.find(t => t.id === id);
    if (cur && truckDetailsLocked(cur) && ((patch.vehicle != null && patch.vehicle !== cur.vehicle) || (patch.driver != null && patch.driver !== cur.driver) || (patch.phone != null && String(cur.phone || "").trim() && patch.phone !== cur.phone))) {
      notice("This truck is already loaded", "Its vehicle, driver and phone can't be changed now. A different vehicle? Use \"+ Add truck\".");
      return;
    }
    if (patch.vehicle != null && String(patch.vehicle).trim()) {
      const plateKey = String(patch.vehicle).trim().toLowerCase();
      const dupIdx = eventTruckList.findIndex(t => t.id !== id && String(t.vehicle || "").trim().toLowerCase() === plateKey);
      if (dupIdx >= 0) {
        const dup = eventTruckList[dupIdx], no = truckNumById.get(dup.id);
        // Nothing loaded on THIS truck yet (owner report 2026-12-04: Pushpender's truck was added, nothing on it, but Lalu's truck -
        // already Truck 2 and dispatched - had to go instead, and the app kept the first pick): swap over. This empty truck is removed
        // and the load goes on that truck - its next trip if every trip of it has left, else straight onto it.
        if (cur && !truckLoadedOf(cur)) {
          const curNo = truckNumById.get(id);
          const goingAgain = !truckStillLoading(dup);
          const nextNo = (Array.isArray(dup.trips) && dup.trips.length ? dup.trips.length : 1) + 1;
          // a new trip needs that truck's own driver / phone in (addTrip's rule) - say so instead of removing this one for nothing
          if (goingAgain && truckMissingOf(dup).length) { notice(`Truck ${no} needs its ${truckMissingOf(dup).join(" and ").toLowerCase()} first`, `Fill it on Truck ${no}, then pick it here again.`); return; }
          confirm({ title: `Use Truck ${no} (${dup.vehicle}) instead?`,
            body: `Truck ${curNo} has nothing loaded, so it is removed${goingAgain ? ` and Trip ${nextNo} starts on Truck ${no}` : ` and you load on Truck ${no}`}.`,
            confirmLabel: goingAgain ? `Start Trip ${nextNo}` : `Open Truck ${no}`, danger: false })
            .then(ok => {
              if (!ok) return;
              // ONE save: saveEventTrucks builds from this render's list, so a remove followed by addTrip would have the second save
              // put the removed truck back. The new trip is added here the way addTrip does it (the last trip, if still loading,
              // marked dispatched; a legacy single-trip truck migrated to `trips`, as setTrips does).
              const trip = goingAgain ? newTrip() : null;
              saveEventTrucks(list => list.filter(x => x.id !== id).map(x => {
                if (!trip || x.id !== dup.id) return x;
                const trips = tripsOf(x);
                const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = x;
                return { ...rest, trips: [...trips.map((tr, i) => (i === trips.length - 1 && (tr.status || "loading") === "loading" ? { ...tr, status: "dispatched" } : tr)), trip] };
              }));
              if (trip) setActiveTrip(p => ({ ...p, [dup.id]: trip.id }));
              setOpenTruck(dup.id);
            });
          return;
        }
        notice(`${patch.vehicle} is already Truck ${no}`, `Use "+ Add trip" on Truck ${no} instead of a second truck.`);
        return;
      }
    }
    saveEventTrucks(list => list.map(t => t.id === id ? { ...t, ...patch } : t));
  };
  const delTruck = async (id, n) => {
    // A loaded truck can't be removed any more (owner ask 2026-12-02, reversing 2026-11-29): once its details are in and
    // something is on it, it stays - its challan is a record. Only an empty truck goes.
    if (truckLoadedOf(eventTruckList.find(t => t.id === id))) {
      notice(`Truck ${n} is loaded`, "A loaded truck can't be removed. Take its items off first if it really isn't going.");
      return;
    }
    if (!(await askDelete(`Remove Truck ${n}?`, "Removes it for every department sharing this event's trucks."))) return;
    saveEventTrucks(list => list.filter(t => t.id !== id));
  };
  // Replaces a truck's whole `trips` array with the result of `fn(tripsOf(t))` - migrates the legacy
  // implicit trip-1 shape (a truck saved before trips existed, see tripsOf) into a real `trips` array
  // the first time any trip is touched, and drops the truck's own now-redundant top-level
  // loads/extra/custom/status once migrated, so there is only ever ONE place a trip's data lives
  // from here on - never a stale duplicate copy.
  const setTrips = (id, fn) => saveEventTrucks(list => list.map(t => {
    if (t.id !== id) return t;
    const trips = fn(tripsOf(t));
    const { loads: _l, extra: _e, custom: _c, status: _s, ...rest } = t;
    return { ...rest, trips };
  }));
  // A truck only ever starts a second trip because the first one already left (owner ask,
  // 2026-11-23) - the trip that was last (now no longer the newest) gets bumped out of "Loading"
  // into "Dispatched" so nobody has to remember to do it by hand, and is locked from further
  // editing below (see `locked` in the trip render) - never downgraded if it was already further
  // along (at-site/returned) than that.
  // ── A TRUCK IS LOADED ONLY ONCE WE KNOW WHICH TRUCK IT IS ── (owner ask 2026-11-25) Vehicle no., driver and a 10-digit
  // phone must be on the truck before anything is loaded on it (items, extras, an outside item, a status change, a new
  // trip) and before another truck can be added - trucks went out with no number or driver on their challan.
  const truckMissing = (t) => truckMissingOf(t);
  // A truck's next trip only once its current one is dispatched (owner ask 2026-12-05: "jab tak ek truck dispatch na ho tab
  // tak usko dusri trip same truck ki add na krne de") - a still-loading trip used to be marked dispatched by itself here.
  const addTrip = (id) => {
    const truck = eventTruckList.find(t => t.id === id);
    if (truckMissing(truck).length) return;
    if (truckStillLoading(truck)) {
      const n = Array.isArray(truck?.trips) && truck.trips.length ? truck.trips.length : 1;
      notice(`Dispatch Trip ${n} first`, `Truck ${truckNumById.get(id) || ""} is still loading Trip ${n}. Mark it Dispatched, then add the next trip.`);
      return;
    }
    const trip = newTrip();
    setTrips(id, trips => [...trips, trip]);
    setActiveTrip(p => ({ ...p, [id]: trip.id }));
  };
  // At least one trip must always remain - removing the last one would leave a truck with nowhere
  // to load anything, which this screen has no way to recover from short of deleting the truck.
  const removeTrip = async (id, tripId, n) => {
    if (!(await askDelete(`Remove Trip ${n}?`, "Removes everything loaded on this trip - it won't be recoverable."))) return;
    setTrips(id, trips => trips.length > 1 ? trips.filter(tr => tr.id !== tripId) : trips);
  };
  // A trip is only ever editable while it's the NEWEST one on its truck - once a later trip exists,
  // it's already dispatched (see addTrip) and locked. The UI already disables every control that
  // reaches these writers, but this refuses the write itself too, so a future control (or anything
  // else that ends up calling one of these) can never quietly bypass that just by skipping the
  // disabled prop - same defense-in-depth saveDept's own canEditPlanning check already is for this
  // file's other gated writes, not left as UI-only.
  const isActiveTrip = (id, tripId) => {
    const t = eventTruckList.find(tt => tt.id === id);
    const trips = t && tripsOf(t);
    if (t && truckMissing(t).length) return false; // nothing loads on a truck whose details aren't filled in yet
    return !!trips && trips.length > 0 && trips[trips.length - 1].id === tripId;
  };
  // Essentials ride on the trip they are put on (owner ask 2026-11-27: they used to print on every truck's challan) - trip.tools[dept][name] = qty
  // ── ESSENTIALS PER TRUCK ── (owner ask 2026-11-27: "jis gaadi mai add kra bas ussi mai aayega") each truck's open trip lists the
  // department's essentials with its own qty, 0 until set there - trip.tools[dept][name] = qty. Another truck is never touched.
  const setTripTool = (id, tripId, name, qty) => {
    if (!isActiveTrip(id, tripId)) return;
    setTrips(id, trips => trips.map(tr => {
      if (tr.id !== tripId) return tr;
      const mine = { ...((tr.tools || {})[dept] || {}) };
      if (Number(qty) > 0) mine[name] = Math.round(Number(qty)); else delete mine[name];
      return { ...tr, tools: { ...(tr.tools || {}), [dept]: mine } };
    }));
  };
  // every department's essentials on one trip, for its challan: [{ dept, name, qty }]
  const tripToolsOf = (truck, tripId) => {
    const tr = tripsOf(truck).find(x => x.id === tripId);
    return Object.entries(tr?.tools || {}).flatMap(([d, m]) => Object.entries(m || {}).filter(([, q]) => Number(q) > 0).map(([name, q]) => ({ dept: d, name, qty: Number(q) })));
  };
  // A trip leaving (any status past Loading) takes every earlier trip of the truck still at Loading with it, as Dispatched
  // (owner ask 2026-12-02: "trip 2 dispatch krunga toh trip 1 bhi dispatch ho jayega") - addTrip already does this when a
  // new trip starts; this covers an older truck saved before that.
  const setTripStatus = (id, tripId, status) => {
    if (!isActiveTrip(id, tripId)) return;
    setTrips(id, trips => {
      const at = trips.findIndex(tr => tr.id === tripId);
      return trips.map((tr, i) => tr.id === tripId ? { ...tr, status }
        : (status !== "loading" && i < at && (tr.status || "loading") === "loading") ? { ...tr, status: "dispatched" } : tr);
    });
  };
  // where this trip goes - one function of the booking, or not set (lib/ims/eventTrucks tripFnOf)
  // fnAll: picked "All functions" on purpose (owner ask 2026-12-02) - the whole event's load list, every function at once (one venue, one
  // truck). Distinct from nothing picked yet, which on a multi-function booking shows no list until a destination is chosen.
  const setTripFn = (id, tripId, fi, all = false) => { if (!isActiveTrip(id, tripId)) return; setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr, fnIdx: fi, fnAll: fi == null && all ? true : undefined } : tr)); };
  const setTripItem = (id, tripId, key, qty) => {
    if (!isActiveTrip(id, tripId)) return;
    const k = keyByListId.get(key);
    if (!k) return;
    setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr, loads: { ...(tr.loads || {}), [dept]: { ...((tr.loads || {})[dept] || {}), [k]: qty } } } : tr));
  };
  // One box for a trip's load (owner ask 2026-12-10: "extra ka box hata do, jitna type karein utna bhejo, extra niche likho"): whatever is
  // typed goes on the trip - up to what the item still needs is its normal load, the rest its extra (overload). Written in ONE save:
  // saveEventTrucks builds from the render-time list, so two separate writes back to back would lose the first.
  const setTripLoadSplit = (id, tripId, key, normal, extra) => {
    if (!isActiveTrip(id, tripId)) return;
    const k = keyByListId.get(key);
    if (!k) return;
    setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr,
      loads: { ...(tr.loads || {}), [dept]: { ...((tr.loads || {})[dept] || {}), [k]: normal } },
      extra: { ...(tr.extra || {}), [dept]: { ...((tr.extra || {})[dept] || {}), [k]: extra } } } : tr));
  };
  // Items picked straight from this department's own inventory (deptInventoryBySub), never a Build/Deal
  // Check row — kept as a flat array, not truckKey'd, since there is nothing in the deal to match
  // against. Each gets its own small id (not an array index) so editing/removing one never shifts
  // under an in-flight edit to another.
  // true when the row was written - the Add-an-item modal only says "Added" then (a viewer without Planning edit, or a trip
  // dispatched while the modal was open, writes nothing)
  const addTripCustomItem = (id, tripId, invItem, qty) => {
    if (!canEditPlanning || !isActiveTrip(id, tripId) || !invItem || !(Number(qty) > 0)) return false;
    // virtual (trussInv-backed, not a real inventory row) and img (so a fabric colour's photo
    // survives onto the added row instead of the "already added" list falling back to a plain
    // 📦 box, which only ever looks up `inventory` for a photo — regression review, 2026-11-26)
    // carried straight off the picked item.
    const row = { id: "c" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), invId: invItem.id, name: invItem.name, sub: invItem.subCat || invItem.subcategory || "", qty: Number(qty), virtual: !!invItem.virtual, img: invItem.img || "" };
    setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr, custom: { ...(tr.custom || {}), [dept]: [...((tr.custom || {})[dept] || []), row] } } : tr));
    return true;
  };
  const setTripCustomQty = (id, tripId, rowId, qty) => {
    if (!isActiveTrip(id, tripId)) return;
    setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr, custom: { ...(tr.custom || {}), [dept]: ((tr.custom || {})[dept] || []).map(r => r.id === rowId ? { ...r, qty: Math.max(0, Number(qty) || 0) } : r) } } : tr));
  };
  const removeTripCustomItem = (id, tripId, rowId) => {
    if (!isActiveTrip(id, tripId)) return;
    setTrips(id, trips => trips.map(tr => tr.id === tripId ? { ...tr, custom: { ...(tr.custom || {}), [dept]: ((tr.custom || {})[dept] || []).filter(r => r.id !== rowId) } } : tr));
  };
  // Across every trip of every truck - what matters for "how much of item X is left to send out" is
  // the total already on its way, whichever trip or truck carries it (owner ask, 2026-11-23: a
  // second trip must only ever offer what the first trip didn't already take).
  const truckLoadedQty = (key) => trucks.reduce((s, t) => s + t.trips.reduce((s2, tr) => s2 + (Number(tr.items?.[key]) || 0), 0), 0);
  // ── A TRIP LOADS ONE FUNCTION'S ITEMS ── (owner ask 2026-11-27, Amit Gulati: Sagan at Valencia on the 27th, Wedding at Pushpanjali on
  // the 28th). On a booking with several functions a trip shows its items only once "Goes to" names a function, and then only that
  // function's: its own need (lib/ims/siteFunctionScope - Deal Check's per-function record, its lines, its platform / carpet parts, its
  // blocks, its zone lists), less what stands at its own venue; "N of M loaded" counts the trips going to that function.
  const multiFnTrucks = mpFns.length > 1;
  const fnLoadItemsByFn = useMemo(() => {
    if (!multiFnTrucks) return [];
    let fabGroups = [];
    if (dept === "Fabric") {
      try {
        fabGroups = buildFabricGroups({ entries: fabricEntriesOf(), lines: Array.isArray(sel?.deptInventory?.Fabric) ? sel.deptInventory.Fabric : [], fabricPlan: sel?.fabricPlan, stock: trussInv, fnPalettes: fabricPalettesOf() }).groups;
      } catch { fabGroups = []; }
    }
    const toLoad = (it, venue) => {
      const a = standingPartsAtVenue(it, atVenueOf.repeatBacked) || atVenueOf(venue ? { ...it, venue } : it);
      const q = Number(it.qty) || 0;
      return a.load === q ? it : { ...it, qty: a.load, fullQty: q };
    };
    const claimed = new Set();
    const lists = mpFns.map((fd, fi) => {
      const ctx = { fd, fi, inventory, blocks, eventId: sel?.id, fabricGroups: fabGroups, floralDetail: sel?.floralDetail, maps: qtyMapsOfFn(fd, inventory) };
      const raw = blockedItems.map((it) => scopeLineToFn(it, ctx)).filter(Boolean).map((it) => { claimed.add(it.id); return toLoad(it, fd?.venue); })
        .filter((it) => (Number(it.qty) || 0) > 0);
      // The pooled Platform row scopeLineToFn just matched to THIS function already carries only that
      // function's own parts (Deal Check pushes one pooled row per function to begin with) - expanding
      // it here, per function, naturally keeps every resulting piece row scoped to the right trips.
      return expandPlatformLoadList(raw, trussInv, { repeatBacked: atVenueOf.repeatBacked, mode: platMode.mode });
    });
    // a line no function can be tied to (nothing in any function's records or zones) is offered on every function's trips, for the
    // whole event - never left loadable nowhere. `claimed` only ever holds a pooled Platform row's OWN
    // id (collected before expansion, above) - a piece row in `truckLoadItems` carries that id as
    // `fromPooledId`, not as its own `id` (its own id is "plat:<config id>"), so the claimed-check must
    // fall back to it or every piece silently re-appears as unclaimed on every function (double-listed,
    // and counted against the whole event's total on each one) even though its pooled parent was
    // already correctly claimed above.
    const unclaimed = truckLoadItems.filter((it) => !claimed.has(it.fromPooledId ?? it.id)).map((it) => ({ ...it, anyFn: true }));
    return lists.map((l) => [...l, ...unclaimed]);
  }, [multiFnTrucks, mpFns, blockedItems, loadItems, truckLoadItems, inventory, blocks, sel, atVenueOf, dept, trussInv, platMode.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const truckLoadedQtyFn = (key, fi) => trucks.reduce((s, t) => s + t.trips.reduce((s2, tr) => s2 + (tripFnOf(tr) === fi ? (Number(tr.items?.[key]) || 0) : 0), 0), 0);
  const TRUCK_STATUS_LABEL = { loading: "Loading", dispatched: "Dispatched", "at-site": "At site", returned: "Returned" };
  const TRUCK_STATUS_CLS = { loading: "bg-blue-50 text-blue-700 ring-blue-200", dispatched: "bg-amber-50 text-amber-700 ring-amber-200", "at-site": "bg-emerald-50 text-emerald-700 ring-emerald-200", returned: "bg-gray-100 text-gray-600 ring-gray-200" };
  // How full a TRIP is: every department's loads on it, each piece counted at its share of a truck —
  // fill is per-trip now, not per-truck (each trip is its own run, owner ask 2026-11-23).
  const truckOcc = (trip) => {
    let used = 0, unknown = 0;
    const byDept = [];
    const depts = [...new Set([...Object.keys(trip.loads || {}), ...Object.keys(trip.extra || {}), ...Object.keys(trip.custom || {})])];
    depts.forEach(d => {
      const ld = {};
      [trip.loads?.[d] || {}, trip.extra?.[d] || {}].forEach(src => Object.entries(src).forEach(([k, q]) => { ld[k] = (ld[k] || 0) + (Number(q) || 0); }));
      let du = 0;
      Object.entries(ld).forEach(([k, q]) => {
        const qn = Number(q) || 0;
        if (qn <= 0) return;
        const sh = truckShares[d]?.get(k);
        if (sh) du += qn * sh.perUnit; else unknown += 1;
      });
      // items added on the truck (not in the deal) take room too (owner ask 2026-11-25) - at their sub-category's truck capacity
      (Array.isArray(trip.custom?.[d]) ? trip.custom[d] : []).forEach(c => {
        const qn = Number(c.qty) || 0;
        if (qn <= 0) return;
        const cap = capBySub.get(String(c.sub || "").trim().toLowerCase());
        if (cap && Number(cap.perTruck) > 0 && PIECE_UNITS.includes(String(cap.unit || "pc").toLowerCase())) du += qn / Number(cap.perTruck); else unknown += 1;
      });
      if (du > 0) byDept.push({ dept: d, used: du });
      used += du;
    });
    return { used, byDept, unknown };
  };
  // A run shared with other events at this venue (lib/ims/sharedTrucks): their loads take room on the same truck - each event's
  // trip carries its own share (`fill`, stamped on its save), added here as "Other events".
  const truckOccs = Object.fromEntries(eventTruckList.flatMap(t => tripsOf(t).map(tr => {
    const own = truckOcc(tr);
    const partners = tr.shareId ? sharedPartners(eventOrders, sel?.id, tr.shareId) : [];
    if (!partners.length) return [tr.id, own];
    const pu = partners.reduce((s, p) => s + (Number(p.trip.fill) || 0), 0);
    // an event whose trip has no `fill` yet (saved before this existed): its share is not known until its next save - said on the card
    const partnersUnknown = partners.filter(p => !Number.isFinite(Number(p.trip.fill)) || p.trip.fill == null).map(p => p.eo.clientName || "another event");
    return [tr.id, { ...own, used: own.used + pu, byDept: pu > 0 ? [...own.byDept, { dept: "Other events", used: pu }] : own.byDept, partners, partnersUnknown }];
  })));
  const fullTrucks = eventTruckList.reduce((s, t) => s + tripsOf(t).filter(tr => (truckOccs[tr.id]?.used || 0) >= 0.999).length, 0);
  // ── ITEMS ADDED ON A TRUCK (NOT IN THE DEAL) ── (owner ask 2026-11-25: "jo bhi add krenge vo inventory block mai add hora
  // hai? cost rent sab") They used to ride the trip and its challan only: not in Inventory blocked, not reserved in stock
  // (another deal could take the same pieces that day), not priced, not counted in the truck's fill.
  // truckExtrasAll: every department's, per inventory item, summed over every truck and trip of this event - what is blocked.
  const truckExtrasAll = useMemo(() => {
    const m = new Map();
    eventTruckList.forEach(t => tripsOf(t).forEach(tr => Object.entries(tr.custom || {}).forEach(([d, rows]) => (Array.isArray(rows) ? rows : []).forEach(c => {
      const q = Number(c.qty) || 0;
      if (q <= 0 || !c.invId) return;
      const cur = m.get(c.invId) || { invId: c.invId, name: c.name, sub: c.sub || "", img: c.img || "", qty: 0, byDept: {}, virtual: false };
      cur.qty += q; cur.byDept[d] = (cur.byDept[d] || 0) + q;
      cur.virtual = cur.virtual || !!c.virtual;
      m.set(c.invId, cur);
    }))));
    return m;
  }, [eventTruckList]);
  // This department's, priced at the item's rent (Inventory's rental price) - shown in Inventory blocked, not billed to the client.
  // A virtual (trussInv-backed, not a real inventory row — truss pillars/beams, platform pieces,
  // fabric colours) row still shows up here, visible to whoever's looking (Dept Ops, Deal Check's
  // read-only "Added on trucks" panel) — just at ₹0 (no `inv` match, so no rate) rather than hidden
  // entirely, which would otherwise make it look like nothing was ever added (regression review,
  // 2026-11-26). Its own stored name/photo (`c.img`, stashed at add-time since there's no inventory
  // row to look one up from) cover what `inv` can't.
  const truckExtraRows = useMemo(() => [...truckExtrasAll.values()].filter(x => (x.byDept[dept] || 0) > 0).map(x => {
    const inv = (inventory || []).find(i => String(i.id) === String(x.invId));
    const qty = x.byDept[dept];
    const rate = Number(inv?.price ?? inv?.rentalCost) || 0;
    const photo = inv?.img || (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || x.img || "";
    return { invId: x.invId, name: inv?.name || x.name, sub: x.sub || inv?.subCat || inv?.subcategory || "", qty, rate, total: Math.round(qty * rate), photo, virtual: x.virtual || isVirtualId(x.invId) };
  }), [truckExtrasAll, dept, inventory]);
  const truckExtraTotal = truckExtraRows.reduce((s, r) => s + r.total, 0);
  // ── DISMANTLE needs to see these too ── (QA report "Truck_Extras_Downstream_Gaps.md", RC-235: the
  // routing list/matrix was built from `blockedItems` alone, so anything added straight to a truck —
  // real-inventory or trussInv-backed virtual (truss pillars/beams, platform pieces) — never got a
  // card to route, confirm or count, and a crew returning only what the list showed left it behind
  // at site - "ghost inventory loss"). Shaped exactly like a `blockedItems` row (`id`, `invId`, `qty`,
  // `name`) so every existing dismantle function below (unroutedQty, planFor, buildPlannedMovements,
  // destGroups, the site matrix…) works on it unmodified. `id` is prefixed "truckx:" (not the bare
  // invId) so its plan/movement/React keys never collide with a blocks-sourced row that happens to
  // share the same invId — a blocks-ledger-sourced `blockedItems` row's own `id` IS its bare invId
  // (deptLoadList.js), so a bare invId here would land on the exact same key. A virtual row's
  // `invId` is left null: `adjustInventory`/Receiving's itemKeyFor both already treat a null invId
  // as "nothing real to adjust", so a synthetic id never
  // reaches real inventory stock or the block ledger - trussInv's own stock bookkeeping for these is
  // a separate, later concern (not what this list is for: it only has to get the piece ON the crew's
  // list to come back). Never merged into a same-invId blocked row - that would silently resize a
  // plan/movement someone may have already saved against the blocked row's own qty.
  const dismantleItems = useMemo(() => [
    ...blockedItems,
    ...truckExtraRows.map((x) => ({
      id: "truckx:" + x.invId, invId: x.virtual ? null : x.invId, name: x.name, photo: x.photo,
      qty: x.qty, sub: x.sub, truckExtra: true, virtual: x.virtual,
    })),
  ], [blockedItems, truckExtraRows]);
  // Keep the stock ledger in step: each item on its event's dates at the qty on the trucks, under TRUCK_EXTRA_SRC (removed
  // when it comes off every truck). Through the same locked RPC as Inventory's Block (apply_block_ops, 'cap': it reserves what
  // is really free and says what was not). Only someone who can edit Planning writes it; a signature of what was last asked
  // keeps it from asking again for the same thing (a capped grant reads back lower than asked, which must not loop).
  const truckExtraSentRef = useRef({});
  const truckExtraSeenRef = useRef({}); // eventId -> already looked at once since this page opened
  useEffect(() => {
    // a cancelled event holds nothing (its entries are filtered out of `blocks`, so this would rewrite them on every open)
    if (!sel?.id || !applyBlocksRpc || !canEditPlanning || onsiteOnly || sel.status === "cancelled") return;
    const dates = [...new Set((mpFns.length ? mpFns.map(mpFnDate) : [String(sel.date || "").slice(0, 10)]).filter(Boolean))].sort();
    // lib/ims/truckExtraBlocks (tested): the ops that make this event's TRUCK_EXTRA_SRC holds match the qty on the trucks
    let ops = truckExtraBlockOps(blocks, sel.id, dates, truckExtraQtyByItem(eventTruckList, tripsOf));
    if (!truckExtraSeenRef.current[sel.id]) {
      truckExtraSeenRef.current[sel.id] = true;
      // First look after opening the event: an item held on every date for LESS than is on the trucks was capped by real stock
      // when it was added - asking again would only be capped again, and alert every editor who opens the event. Left as is;
      // any change to the trucks from here on syncs it again.
      const heldOn = (id, dt) => (blocks?.[id] || []).filter(b => b?.eventId === sel.id && b.source === TRUCK_EXTRA_SRC && b.date === dt && isLiveBlockStatus(b)).reduce((s, b) => s + blockEntryQty(b), 0);
      ops = ops.filter(op => !(op.add.length && op.add.every(a => { const h = heldOn(op.item_id, a.date); return h > 0 && h < a.qty; })));
    }
    if (!ops.length) return;
    const sig = JSON.stringify(ops);
    if (truckExtraSentRef.current[sel.id] === sig) return;
    truckExtraSentRef.current[sel.id] = sig;
    const eventId = sel.id;
    (async () => {
      // Owner ask 2026-12-01: no popup for this at all, here or anywhere - whatever free stock exists
      // is still blocked (applyBlocksRpc's own "cap" behaviour), just silently; any genuine shortfall
      // still shows wherever inventory/truck shortfalls normally do (SHORT badges, etc.), not as an
      // interrupting dialog the moment this event is opened.
      const res = await applyBlocksRpc(ops, { onShort: "cap" });
      if (res?.error) delete truckExtraSentRef.current[eventId]; // failed (applyBlocksRpc said so): the next render may try again
    })();
  }, [sel?.id, sel?.date, sel?.status, truckExtrasAll, blocks, applyBlocksRpc, canEditPlanning, onsiteOnly, mpFns, inventory]);
  // ── A DESIGN DECIDED IN PLANNING MOVES THE STOCK ── (owner report 2026-12-10: "2nd choose kra hai but inventory block mai update ni hora")
  // The Fabric head decided another overlay / cushion cover than sales' 1st: the pieces leave the 1st design's block (and the function's
  // items) and land on the decided one - live, through the locked RPC ('cap'), from the event's own raw requirement (lib/ims/choiceStock).
  // Studio's reconcile applies the same decisions on every sync, so the two never disagree. The first look at an event only syncs one that
  // already has a design decided (a decision made before this existed gets put right); after that, every change to the decisions syncs.
  // Calls run one after another, so two quick decisions can never land out of order.
  const choiceStockSeenRef = useRef({});
  const choiceStockChainRef = useRef(Promise.resolve());
  const [choiceStockNote, setChoiceStockNote] = useState("");
  const choiceSig = sel ? JSON.stringify(sel.deptOps?.Fabric?.itemChoice || {}) : "";
  useEffect(() => {
    if (!sel?.id || !applyBlocksRpc || !canEditPlanning || onsiteOnly || sel.status === "cancelled") return;
    const seen = choiceStockSeenRef.current;
    const first = !(sel.id in seen);
    if (seen[sel.id] === choiceSig) return;
    seen[sel.id] = choiceSig;
    if (first && !choiceSwapsOf(sel.functionsDetail, sel.deptOps?.Fabric?.itemChoice).length) return;
    const eo = sel;
    choiceStockChainRef.current = choiceStockChainRef.current.then(async () => {
      const res = await syncChoiceStock({ supabase, applyBlocksRpc, eo, inventory });
      const nm = (id) => (inventory || []).find(x => String(x.id) === String(id))?.name || id;
      if (!res.ok) setChoiceStockNote("Stock could not be moved to the chosen design - try the choice again.");
      else if (res.short?.length) setChoiceStockNote(`Not all pieces could be held on the chosen design - other bookings hold the rest: ${res.short.slice(0, 3).map(s => `${nm(s.item_id)} short ${Math.round(s.short)} on ${s.date}`).join("; ")}`);
      else setChoiceStockNote("");
    });
  }, [sel?.id, sel?.status, choiceSig, applyBlocksRpc, canEditPlanning, onsiteOnly]); // eslint-disable-line react-hooks/exhaustive-deps
  // A truck "has room" when its current (newest) trip is still loading and not full - an earlier trip has already left.
  // A trip carrying items with no truck capacity set can't be judged (its fill reads low), so it is never the one named.
  const truckRoomOf = (t) => {
    const trips = tripsOf(t);
    const cur = trips[trips.length - 1];
    if (!cur || (cur.status || "loading") !== "loading") return null;
    const oc = truckOccs[cur.id] || { used: 0, unknown: 0 };
    // "room" = at least 15% of the truck still free: a truck 94% full is as good as full, and the next truck should just be
    // added (owner, 2026-11-25, on "Truck 1 still has space (about 6% free)")
    return oc.used < 0.85 && !oc.unknown ? oc.used : null;
  };
  // "+ Add truck" (see truckSpaceHint above): a truck still loading with room left is filled first
  const pointAtTruck = (hint) => {
    setTruckSpaceHint(hint);
    setOpenTruck(hint.id);
    setTimeout(() => truckRefs.current[hint.id]?.scrollIntoView({ behavior: "smooth", block: "center" }), 0);
    clearTimeout(truckSpaceTimer.current);
    truckSpaceTimer.current = setTimeout(() => setTruckSpaceHint(null), 12000); // the light fades on its own
  };
  // ── LOAD ON ANOTHER EVENT'S TRUCK ── (owner ask 2026-12-12) a truck another client's event at this venue is loading today: this
  // event gets its own copy of it (same vehicle, driver, phone) on the same run, and loads its own items there (lib/ims/sharedTrucks)
  const joinable = venueGroupMulti ? joinableTrucks(eventOrders, venueGroup, sel?.id).filter(j => !j.joined) : []; // a run this event is on shows as its own truck below
  const joinRun = (j) => {
    if (!sel || !canEditPlanning || onsiteOnly) return;
    // the function this tab is open on (the one at this venue that day) - so the Site page shows the truck under that function only
    const fi = shareFi;
    const ids = { shareId: j.trip.shareId || newShareId(), truckId: "trk_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), tripId: "trip_" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5) };
    const args = { fromId: j.eo.id, truckId: j.truck.id, tripId: j.trip.id, toId: sel.id, fnIdx: fi, ids };
    const { truckId, reason } = joinSharedTruck(eventOrders, args);
    if (!truckId) {
      if (reason === "other-run") notice(`${j.truck.vehicle} is already loading here with other events`, "This event's trip on that vehicle is on another shared run. Dispatch it or stop sharing it first.");
      else notice("That truck has left", "It is no longer loading. Add a truck of your own, or pick another one.");
      return;
    }
    setEventOrders(prev => joinSharedTruck(prev, args).orders);
    setOpenTruck(truckId);
  };
  // this event's trip leaves the run: its load stays on its own truck, no longer counted or dispatched with the others
  const leaveRun = async (truckId, tripId) => {
    if (!(await confirm({ title: "Stop sharing this truck?", body: "This event's load stays on it here, but it is no longer added up or dispatched with the other events.", confirmLabel: "Stop sharing", danger: false }))) return;
    saveEventTrucks(list => leaveSharedTruck(list, tripId));
  };
  const addTruck = () => {
    // "+ Add truck" is never refused (owner 2026-11-25: "add truck krne pe truck add krne do") - a truck still missing its
    // vehicle no. / driver / phone stays shut for loading on its own card, and the new truck is itself saved only once its
    // details are in (the New truck form). The one nudge left: a truck still loading with room left - fill it first, with
    // "Add new truck anyway". A truck with no details can't be loaded yet, so it is never the one named.
    const roomy = eventTruckList.filter(t => !truckMissing(t).length && truckInStop(t, loadView, mpFns)).map(t => ({ t, used: truckRoomOf(t) })).find(x => x.used != null);
    if (!roomy) { addTruckNow(); return; }
    pointAtTruck({ kind: "space", id: roomy.t.id, no: truckNumById.get(roomy.t.id), freePct: Math.max(1, Math.round((1 - roomy.used) * 100)), empty: !truckLoadedOf(roomy.t) });
  };
  // the note goes as soon as it no longer holds: its truck gone, or (details) all three filled in, or (space) full / its trip left
  const hintTruckNow = truckSpaceHint ? eventTruckList.find(t => t.id === truckSpaceHint.id) : null;
  const hintStale = !!truckSpaceHint && (!hintTruckNow || truckRoomOf(hintTruckNow) == null);
  useEffect(() => { if (hintStale) setTruckSpaceHint(null); }, [hintStale]);
  const DEPT_BAR = { Furniture: "bg-amber-500", Floral: "bg-pink-500", Structure: "bg-slate-500", Tenting: "bg-emerald-500", Transport: "bg-orange-500", Lighting: "bg-yellow-400", Fabric: "bg-violet-500", Others: "bg-gray-400" };
  // A short "Can be made" line on a challan says where its units come from - "600 = 500 in stock + 100 outsourced" - so the
  // challan does not read as if all 600 were ours or all made in-house. Empty for every other line.
  const challanSrcText = (it) => {
    const base = it?.src || it;
    if (!base || !(Number(base.shortQty) > 0) || base.outOfStock || !canBeMadeNow(base)) return "";
    return shortfallLine(shortfallBreakdown({ booked: Number(base.rentalQty ?? base.qty) || 0, short: Number(base.shortQty) || 0 }, shortAlloc[allocKeyOf(base)]));
  };
  const challanSrcNote = (it) => { const line = challanSrcText(it); return line ? `<div style="font-size:11px;color:#92400e;margin-top:2px">${line}</div>` : ""; };
  // Every department's own slice of ONE TRIP, combined (owner ask, 2026-11-22, trip-scoped 2026-11-23):
  // a truck is shared by the whole event, so the driver's "Download PDF" challan should say everything
  // physically riding on THIS RUN, not just the one department's slice that happened to generate it (a
  // Floral user downloading it used to get only Floral's items, even when the same truck also carried
  // Tenting's) - and not some OTHER trip's items, now that one truck can make more than one run.
  // Looked up from eventTruckList's raw record (its own trips' `loads`/`extra` still carry every
  // department's map), not the `trucks` array this component otherwise renders with, which is already
  // filtered down to `dept`. Each row keeps its own department (a "Dept" column) so whoever unloads it
  // still knows whose item is whose.
  // Fabric's overlay/cushion-cover choice and Tenting's carpet choice (shownName's own choiceViewAll,
  // just above) only ever read ONE department's blockedItems - the tab currently open. A challan is
  // every department's rows on one trip (see combinedTruckItems' own comment below), so a row whose
  // OWNING department isn't the open tab fell back to its plain Build/Deal-Check name instead of the
  // design Planning actually chose (QA report, 2026-11-27: Tenting's own carpet pick showed correctly
  // from the Tenting tab, but read as the stale "Carpet Old" from any other tab). Built once per
  // department actually on this trip (not per row), reusing the open tab's own blockedItems when it IS
  // that department (cheap, already computed) and flatDeptItems(d) - ALREADY called for every
  // department right below, not a new cost - otherwise. elementPlanOf()/carpetPlanOf() read the event's
  // plan data directly, not the open tab, so they're safe to call for any department regardless of
  // which tab is open.
  const choiceViewAllFor = (() => {
    const cache = {};
    return (d) => {
      if (d !== "Fabric" && d !== "Tenting") return null;
      if (cache[d]) return cache[d];
      const items = d === dept ? blockedItems : flatDeptItems(d);
      const map = !sel ? new Map() : d === "Fabric" ? choiceNotesForRows(items, elementPlanOf().rows) : carpetNotesForRows(items, carpetPlanOf().rows);
      cache[d] = map;
      return map;
    };
  })();
  const combinedTruckItems = (truckId, tripId) => {
    const raw = eventTruckList.find(t => t.id === truckId);
    const trip = raw && tripsOf(raw).find(tr => tr.id === tripId);
    if (!trip) return [];
    const out = [];
    Object.keys(trip.loads || {}).forEach(d => {
      const mine = trip.loads?.[d] || {}, mineX = trip.extra?.[d] || {};
      const seenK = new Set();
      // legacySupportCatalogRow (lib/ims/platformRisers.js): a load saved against the OLD generic
      // "Bottom support (stand)" key before this event had any real riser mapping - never dropped
      // off the challan once Platform Config maps a height and this event's own Tenting lines stop
      // carrying that key at all (plan 2026-12-03).
      [...flatDeptItems(d), ...platCatalog, ...(d === "Tenting" ? [legacySupportCatalogRow()] : [])].forEach(it => {
        const key = truckKey(it);
        if (seenK.has(key)) return;
        const q = Number(mine[key]) || 0, x = Number(mineX[key]) || 0;
        if (q <= 0 && x <= 0) return;
        seenK.add(key);
        // An item with no truck-capacity rule (Planning → 🚚 Truck) already rode on the challan same
        // as any other loaded item - this just flags it there too, not only in the loading screen's
        // own "no truck capacity set" note, since that fill % silently leaving it out is exactly the
        // kind of gap a driver/loader should be told about, not have it just quietly not count (owner
        // ask, 2026-11-23: "ignoring it completely is problematic").
        out.push({ dept: d, name: choiceViewAllFor(d)?.get(it.id)?.name || it.name || "", sub: it.sub || "", qty: q, fullQty: it.qty, extra: x, src: it, noCap: !truckShares[d]?.get(key), unit: it.qtyUnit === "pc" ? "pc" : "" });
      });
      // A Platform piece ("plat:<id>") saved for a size that's since been removed from Platform
      // Config isn't in platCatalog any more - printed anyway (nothing loaded ever silently drops off
      // a challan), labelled from whatever's still resolvable, else an honest fallback.
      [...Object.keys(mine), ...Object.keys(mineX)].forEach(key => {
        if (seenK.has(key) || !String(key).startsWith(PLATFORM_PIECE_PREFIX)) return;
        const q = Number(mine[key]) || 0, x = Number(mineX[key]) || 0;
        if (q <= 0 && x <= 0) return;
        seenK.add(key);
        const lbl = platformPieceLabel(key, trussInv) || { label: key };
        out.push({ dept: d, name: lbl.label, sub: "Platform piece", qty: q, fullQty: q, extra: x, src: null, noCap: false, unit: "pc" });
      });
    });
    // Items added straight from a department's own inventory (trip.custom[dept]) - no Deal Check
    // row to match against, so these ride along by department alone, not by truckKey.
    Object.keys(trip.custom || {}).forEach(d => {
      (trip.custom[d] || []).forEach(c => {
        if (!(Number(c.qty) > 0)) return;
        out.push({ dept: d, name: c.name, sub: c.sub || "", qty: Number(c.qty), fullQty: Number(c.qty), extra: 0, src: null });
      });
    });
    return out;
  };
  // A truck's creation order WITHIN one event (own or another booking's) — the same numbering
  // Dept Ops always shows, just resolved for whichever event a given page belongs to.
  const truckNumberIn = (eo, truckId) => {
    const trucks = Array.isArray(eo?.trucks) ? eo.trucks : [];
    const sorted = [...trucks].sort((a, b) => truckOrderOf(a?.id) - truckOrderOf(b?.id));
    const idx = sorted.findIndex(t => t?.id === truckId);
    return idx >= 0 ? idx + 1 : 0;
  };
  // Every page a combined challan should show for the trip that was clicked (owner ask, 2026-12-02):
  // this event's own same-day trips (sameDayTripGroup) PLUS any OTHER sold booking sharing the same
  // physical truck (by registration) on every candidate day crossEventPagesFor resolves for this
  // trip (lib/ims/eventTrucks — the one place that decides which day(s) to search, including when no
  // function is picked for this truck) — "the same truck shared across two completely different
  // deals" must land on one challan, not just one deal's own functions.
  //
  // Loading-status trips only (owner ask, 2026-12-03): an already-dispatched trip — this event's own
  // or another booking's same-day/same-truck one — has its challan settled in 📜 Challan History
  // already; combining it back in here would print/download it a second time from a different place.
  const combinedChallanPages = (truck, tripId) => {
    const allTrips = tripsOf(truck);
    const refTrip = allTrips.find(x => x.id === tripId);
    if (!refTrip) return [];
    const isLoading = (tr) => (tr?.status || "loading") === "loading";
    const ownGroup = sameDayTripGroup(allTrips, refTrip, mpFns).filter(isLoading);
    const ownPages = ownGroup.map(tr => ({ eo: sel, truck, trip: tr, own: true }));
    // a run shared with other clients' events at this venue (owner ask 2026-12-12): one challan, a page per event, each with its own items
    const sharedPages = ownGroup.flatMap(tr => (tr.shareId ? sharedPartners(eventOrders, sel?.id, tr.shareId) : []))
      .filter(p => isLoading(p.trip)).map(p => ({ ...p, own: false }));
    if (sharedPages.length) return [...ownPages, ...sharedPages];
    // THIS booking's own pages only (owner ask 2026-12-05: "2 challan aare hai ... jis truck ka mai kholra hu bs uska") - the
    // same vehicle's trip for ANOTHER booking prints from that booking's own Planning, no longer added here
    return ownPages;
  };
  // Combined across every department sharing a trip (owner ask, 2026-11-23). A page from THIS event
  // reads the rich, Deal-Check-aware item list (combinedTruckItems — Fabric/carpet design choices,
  // "no truck capacity set" warnings); a page from ANOTHER booking reads the trip's own saved load
  // keys directly (challanLinesOfTrip, lib/ims/challanPdf — the same function Challan History's own
  // download uses), since this component has no Deal Check snapshot for a booking that isn't open.
  const challanRowsHtml = (page) => (page.own
    ? combinedTruckItems(page.truck.id, page.trip.id).map(it => `<tr><td>${it.name}${it.src === null ? ` <span style="font-size:11px;color:#92400e">(added, not in Build)</span>` : challanSrcNote(it.src)}${it.noCap ? `<div style="font-size:11px;color:#b45309">⚠ truck capacity not set for this item - count it manually</div>` : ""}</td><td>${it.dept}</td><td style="text-align:center">${it.qty}${it.unit ? ` ${it.unit}` : ""}${it.extra ? ` + ${it.extra} extra` : ""}</td></tr>`)
    : challanLinesOfTrip(page.trip, inventory, trussInv).map(l => `<tr><td>${l.name}${l.added ? ` <span style="font-size:11px;color:#92400e">(added, not in Build)</span>` : ""}</td><td>${l.dept}</td><td style="text-align:center">${l.qty}${l.unit ? ` ${l.unit}` : ""}${l.extra ? ` + ${l.extra} extra` : ""}</td></tr>`)
  ).join("");
  const challanToolsHtml = (page) => (page.own ? tripToolsOf(page.truck, page.trip.id) : challanToolsOfTrip(page.trip))
    .map(t => `<tr><td>🛠️ ${t.name}</td><td>${t.dept}</td><td style="text-align:center">${t.qty}</td></tr>`).join("");
  const challanGoesTo = (page, pages) => {
    const fi = tripFnOf(page.trip);
    const fns = Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : [];
    if (fi != null && fns[fi]) return `<p><b>Goes to: ${fnLabelOf(fns[fi], fi)}</b></p>`;
    return pages.length > 1 ? `<p><b>Goes to: All functions</b></p>` : "";
  };
  // The Event line's own date/venue — THIS PAGE's own function only, not dateVenueLineOf's usual
  // "every function the booking has" summary (QA report, 2026-12-02: a combined, one-day-at-a-time
  // challan showed a function's OTHER, unrelated dates — "2026-12-02 · Grand" alongside the Dec-1
  // trip actually on this page, or Kamal's Nov-30 function next to his Dec-1 one — reading as if the
  // page itself spanned days it never touched). A trip with no single function ("Goes to: All
  // functions") has nothing more specific to narrow to, so it keeps the full summary.
  const eventWhenFor = (page) => {
    const fi = tripFnOf(page.trip);
    const fns = Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : [];
    return (fi != null && fns[fi]) ? [String(fns[fi].date || "").slice(0, 10), fns[fi].venue].filter(Boolean).join(" · ") : dateVenueLineOf(page.eo);
  };
  // One truck can carry several of the same day's functions, within one booking or across different
  // ones (owner ask, 2026-12-02): combine every matching trip into ONE challan, one page per trip,
  // instead of printing just the trip that was clicked. sameDayTripGroup/crossEventPagesFor
  // (lib/ims/eventTrucks) are the one place that decide what "same day"/"same truck" mean — both this
  // and the PDF version below read them the same way.
  const printTruckChallan = (truck, tripId, n, tripN) => {
    const w = window.open("", "_blank");
    if (!w) return;
    const pages = combinedChallanPages(truck, tripId);
    const refFi = tripFnOf(tripsOf(truck).find(x => x.id === tripId));
    const dayLabel = refFi == null ? "Every trip" : (mpFns[refFi]?.date || `Trip ${tripN}`);
    const titleSuffix = pages.length > 1 ? ` · ${dayLabel}` : ` · Trip ${tripN}`;
    // page-break-after on every page but the last — one <div> per trip, so window.print() paginates
    // at exactly these boundaries instead of wherever the content happens to overflow.
    const htmlOf = (page, i) => {
      const otherTrips = tripsOf(page.truck);
      const thisTripN = otherTrips.findIndex(x => x.id === page.trip.id) + 1;
      const thisTruckN = page.own ? n : truckNumberIn(page.eo, page.truck.id);
      const rows = challanRowsHtml(page);
      const toolRows = challanToolsHtml(page);
      const otherBooking = !page.own ? `<p style="color:#4f46e5;font-size:12px;"><b>↔ Same truck, different booking:</b> ${page.eo?.clientName || "-"}</p>` : "";
      return `<div style="${i < pages.length - 1 ? "page-break-after: always;" : ""}">
        <h2>🚚 Ambria — Combined Challan · Truck ${thisTruckN} · Trip ${thisTripN}</h2>
        ${otherBooking}
        <div style="background:#EEECFD;border-left:4px solid #4f46e5;border-radius:6px;padding:8px 12px;margin:8px 0 10px;">
          <div style="font-size:9.5px;font-weight:700;letter-spacing:0.5px;text-transform:uppercase;color:#4f46e5;">Event</div>
          <div style="font-size:16px;font-weight:700;color:#1e1b4b;">${page.eo?.clientName || "-"} &nbsp;·&nbsp; ${eventWhenFor(page) || "-"}</div>
        </div>
        <p>Vehicle: ${page.truck.vehicle || "______"} &nbsp;|&nbsp; Driver: ${page.truck.driver || "______"} &nbsp;|&nbsp; Phone: ${page.truck.phone || "______"}</p>
        <p>${truckSenderText(page.truck, " &nbsp;|&nbsp; ")}</p>
        ${challanGoesTo(page, pages)}
        <h4>Inventory on this trip — every department</h4>
        <table><tr><th>Item</th><th>Dept</th><th>Qty</th></tr>${rows || '<tr><td colspan="3" style="text-align:center;color:#999">No items assigned to this trip</td></tr>'}</table>
        ${toolRows ? `<h4>Essentials / tools on this trip</h4><table><tr><th>Item</th><th>Dept</th><th>Qty</th></tr>${toolRows}</table>` : ""}
        <br><p>Dispatched by: _______________ &nbsp;&nbsp; Received by: _______________</p>
        <p>Date: ____________ &nbsp;&nbsp; Time: ____________</p>
      </div>`;
    };
    w.document.write(`<html><head><title>Combined Challan — Truck ${n}${titleSuffix}</title><style>body{font-family:Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:8px}th,td{border:1px solid #ddd;padding:8px;font-size:13px}th{background:#f3f4f6;text-align:left}h2{color:#4f46e5;margin-bottom:2px}h4{margin:14px 0 0}@media print{button{display:none}}</style></head><body>
      ${pages.map(htmlOf).join("")}
      <button onclick="window.print()">🖨️ Print</button></body></html>`);
    w.document.close();
  };
  // The same challan as a downloaded PDF, for when no printer is at hand — it can be shared on
  // WhatsApp or printed later. Plain jsPDF text like the Actuals PDF; its built-in font has no
  // emoji, so the icons from the printed version are left out.
  const downloadTruckChallanPdf = async (truck, tripId, n, tripN) => {
    if (!sel || challanPdfBusy) return;
    setChallanPdfBusy(tripId);
    try {
      const [{ jsPDF }] = await loadPdfLibs();
      const pdf = new jsPDF({ unit: "pt", format: "a4" });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
      const cx = { name: M + 6, dept: M + 300, qty: W - M - 6 };
      // The Ambria Design & Decor mark at the head of each page (dark version — black wordmark, gold
      // "DESIGN & DECOR"), fetched once and reused on every trip's own page. A logo that fails to
      // load just leaves that page's title where it was.
      const logos = await loadPdfLogosOnce();
      const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();

      // One truck can carry several of the same day's functions, within one booking or across
      // different ones (owner ask, 2026-12-02) — every matching trip becomes its own page here, via
      // `combinedChallanPages` above, so this and the printed version can never disagree about which
      // trips belong together.
      const pages = combinedChallanPages(truck, tripId);
      if (!pages.length) return; // finally below clears challanPdfBusy regardless

      pages.forEach((page, gi) => {
        if (gi > 0) pdf.addPage();
        let y = M;
        const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
        const row = (cells, { bold = false, fill = null, h = 20 } = {}) => {
          room(h);
          if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 13, W - M * 2, h, "F"); }
          pdf.setDrawColor(221); pdf.line(M, y - 13 + h, W - M, y - 13 + h);
          pdf.setFont("helvetica", bold ? "bold" : "normal");
          cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left", maxWidth: align === "right" ? undefined : 280 }));
          y += h;
        };
        // Item, Dept, Qty — same 3 columns as the printed (window.print) version, which this PDF is
        // meant to agree with. A "Type" column briefly stood here showing the row's raw internal
        // `sub` tag verbatim ("truss structure" for every pillar/beam/Batta row alike, a dispatch-
        // engine classification, not a driver-readable type) — dropped rather than fixed, since the
        // print version never had one to begin with.
        const header = () => row([["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
        const otherTrips = tripsOf(page.truck);
        const thisTripN = otherTrips.findIndex(x => x.id === page.trip.id) + 1;
        const thisTruckN = page.own ? n : truckNumberIn(page.eo, page.truck.id);

        if (logos.dark) {
          const lh = 34, lw = lh * LOGO_BOX.cw / LOGO_BOX.ch;
          pdf.addImage(logos.dark, "PNG", M, y - 6, lw, lh);
          y += lh + 18;
        }
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.setTextColor(79, 70, 229);
        pdf.text(`Ambria - Combined Challan - Truck ${thisTruckN} - Trip ${thisTripN}`, M, y); y += 22;
        if (!page.own) {
          pdf.setFontSize(10); pdf.text(`Same truck, different booking: ${page.eo?.clientName || "-"}`, M, y); y += 16;
          pdf.setFontSize(16);
        }
        // Event line gets its own highlighted band — the single most important thing to confirm
        // before loading/unloading, so it reads as more than just another line of plain text among
        // vehicle/driver/phone (owner ask, 2026-12-02).
        room(28);
        pdf.setFillColor(238, 236, 253); pdf.rect(M, y - 10, W - M * 2, 26, "F");
        pdf.setFillColor(79, 70, 229); pdf.rect(M, y - 10, 3, 26, "F");
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.setTextColor(30, 27, 75);
        pdf.text(`Event: ${page.eo?.clientName || "-"}  |  ${eventWhenFor(page) || "-"}`, M + 8, y + 5);
        y += 26;
        pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        pdf.text(`Vehicle: ${page.truck.vehicle || "______"}  |  Driver: ${page.truck.driver || "______"}  |  Phone: ${page.truck.phone || "______"}`, M, y); y += 16;
        pdf.text(truckSenderText(page.truck), M, y); y += 16;
        const fi = tripFnOf(page.trip);
        const fns = Array.isArray(page.eo?.functionsDetail) ? page.eo.functionsDetail : [];
        if (fi != null && fns[fi]) { pdf.setFont("helvetica", "bold"); pdf.text(`Goes to: ${fnLabelOf(fns[fi], fi)}`, M, y); pdf.setFont("helvetica", "normal"); y += 16; }
        else if (pages.length > 1) { pdf.setFont("helvetica", "bold"); pdf.text("Goes to: All functions", M, y); pdf.setFont("helvetica", "normal"); y += 16; }
        y += 10;
        pdf.setFontSize(9.5);
        pdf.setFont("helvetica", "bold"); pdf.text("Inventory on this trip — every department", M, y); y += 16;
        header();
        const items = page.own ? combinedTruckItems(page.truck.id, page.trip.id) : challanLinesOfTrip(page.trip, inventory, trussInv);
        if (items.length) items.forEach(it => row([[it.name + (page.own ? (it.src === null ? " (added, not in Build)" : challanSrcText(it.src) ? ` (${challanSrcText(it.src)})` : "") + (it.noCap ? " [truck capacity not set - count manually]" : "") : (it.added ? " (added, not in Build)" : "")), cx.name], [it.dept, cx.dept], [`${it.qty}${it.unit ? ` ${it.unit}` : ""}${it.extra ? ` + ${it.extra} extra` : ""}`, cx.qty, "right"]]));
        else row([["No items assigned to this trip", cx.name]]);
        const tripTools = page.own ? tripToolsOf(page.truck, page.trip.id) : challanToolsOfTrip(page.trip);
        if (tripTools.length) {
          y += 12; room(36);
          pdf.setFont("helvetica", "bold"); pdf.text("Essentials / tools on this trip", M, y); y += 16;
          row([["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
          tripTools.forEach(t => row([[t.name, cx.name], [t.dept, cx.dept], [t.qty, cx.qty, "right"]]));
        }
        y += 30; room(40);
        pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
        pdf.text("Dispatched by: _______________      Received by: _______________", M, y); y += 20;
        pdf.text("Date: ____________      Time: ____________", M, y);
        pdf.setFontSize(8); pdf.setTextColor(120);
        pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${authUser?.name || "-"}`, M, H - 20);
      });

      const refFi = tripFnOf(tripsOf(truck).find(x => x.id === tripId));
      const dayPart = pages.length > 1 ? (refFi == null ? "All trips" : safe(mpFns[refFi]?.date || `Trip ${tripN}`)) : `Trip ${tripN}`;
      pdf.save(`Challan - Combined - Truck ${n} - ${dayPart} - ${safe(sel.clientName || "Event")} - ${safe(selDateStr || "no date")}.pdf`);
    } catch (err) {
      if (isStaleChunk(err)) { reloadForUpdate(); return; }
      notice("Could not make the challan PDF", String(err?.message || err));
    } finally {
      setChallanPdfBusy(null);
    }
  };
  // Own fleet — vehicle + regular driver + phone, saved once in settings; one tap fills all three.
  const fleet = Array.isArray(settings?.fleet) ? settings.fleet : [];
  // All trucks in play for THIS event — own fleet + any truck ANY department already entered (dispatch
  // trucks, dismantle movements, saved dispatch). A vendor truck typed by one dept becomes a one-tap
  // chip for every other dept, since the same truck often carries several departments' items together.
  const eventTrucks = useMemo(() => {
    const map = new Map();
    const add = (v, dr, ph) => { const vehicle = String(v || "").trim(), driver = String(dr || "").trim(), phone = String(ph || "").trim(); if (!vehicle && !driver && !phone) return; const key = (vehicle + "|" + driver + "|" + phone).toLowerCase(); if (!map.has(key)) map.set(key, { id: "et_" + map.size, vehicle, driver, phone }); };
    (Array.isArray(settings?.fleet) ? settings.fleet : []).forEach(f => add(f.vehicle, f.driver, f.phone));
    if (sel) Object.values(sel.deptOps || {}).forEach(od => {
      (Array.isArray(od?.trucks) ? od.trucks : []).forEach(t => add(t.vehicle, t.driver, t.phone));
      (Array.isArray(sel?.trucks) ? sel.trucks : []).forEach(t => add(t.vehicle, t.driver, t.phone));
      (Array.isArray(od?.movements) ? od.movements : []).forEach(m => add(m.vehicle, m.driver, m.phone));
      if (od?.dispatch) add(od.dispatch.vehicle, od.dispatch.driver, od.dispatch.phone);
    });
    return [...map.values()];
  }, [settings, sel]);
  const saveFleet = (next) => { if (!canEditPlanning) return; setSettings && setSettings(s => ({ ...s, fleet: next })); };
  const pickFleet = (f) => saveDept({ dispatch: { vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "" } });
  const addFleet = () => { const v = (newVeh.vehicle || "").trim(); if (!v) return; saveFleet([...fleet, { id: "veh_" + Date.now(), vehicle: v, driver: (newVeh.driver || "").trim(), phone: (newVeh.phone || "").trim(), size: (newVeh.size || "").trim() }]); setNewVeh({ vehicle: "", driver: "", phone: "", size: "" }); };
  const delFleet = async (id) => {
    const f = fleet.find(x => x.id === id);
    if (!(await askDelete(`Remove ${f?.vehicle || "this vehicle"}?`, "It will be taken off this event's fleet."))) return;
    saveFleet(fleet.filter(x => x.id !== id));
  };
  const startEditFleet = (f) => { setEditFleetId(f.id); setEditVeh({ vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "", size: f.size || "" }); };
  const cancelEditFleet = () => setEditFleetId(null);
  const saveEditFleet = () => {
    const v = (editVeh.vehicle || "").trim();
    if (!v) return;
    saveFleet(fleet.map(x => x.id === editFleetId ? { ...x, vehicle: v, driver: (editVeh.driver || "").trim(), phone: (editVeh.phone || "").trim(), size: (editVeh.size || "").trim() } : x));
    setEditFleetId(null);
  };

  // Actual spend logged by the head → exact P&L (mandi list + on-site expenses). Manpower is
  // tracked in its own Manpower plan card (mpCost, above) — folding it in here too double-counted
  // the same crew cost under two headings, so it's deliberately left out of Actuals.
  const mandiSpend = dept === "Floral" && !(opsMandiTotal > 0) ? mandiGrandTotal : 0; // every tab summed, not just the one open on screen; Ops mandi wins (opsMandiTotal)
  const actualCost = mandiSpend + expenseTotal;
  const hasActuals = mandiSpend > 0 || expenseTotal > 0;

  // ── ACTUALS AS A PDF ──
  // The shopping list and on-site expenses exactly as this card shows them, for the accounts file.
  // Plain jsPDF text, not the html2canvas route the department book takes: this is a table of
  // figures, so it writes instantly and stays selectable. jsPDF's built-in font has no ₹ glyph,
  // so amounts are written "Rs".
  const downloadActualsPdf = async () => {
    if (!sel || actualsPdfBusy) return;
    setActualsPdfBusy(true);
    try {
      const [{ jsPDF }] = await loadPdfLibs();
      const pdf = new jsPDF({ unit: "pt", format: "a4" });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
      const rs = (n) => "Rs " + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString("en-IN");
      let y = M;
      const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
      // One table row: cells are [text, x, align]; bold for headers and totals.
      const row = (cells, { bold = false, fill = null, h = 18 } = {}) => {
        room(h);
        if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 12, W - M * 2, h, "F"); }
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left", maxWidth: align === "right" ? undefined : 200 }));
        y += h;
      };
      pdf.setFont("helvetica", "bold"); pdf.setFontSize(16);
      pdf.text(`Actuals - ${dept}`, M, y); y += 20;
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
      pdf.text([sel.clientName || "Event", dateVenueLineOf(sel)].filter(Boolean).join("  |  "), M, y); y += 24;
      pdf.setFontSize(9.5);
      if (dept === "Floral") {
        // artificial flowers/greens are our own stock - shown under Inventory blocked, not an actual spend (owner ask 2026-11-11)
        row([["Floral cost to source", M + 6], [rs(mandiGrandTotal), W - M - 6, "right"]], { bold: true, fill: [236, 253, 245] });
        row([["Real flowers (mandi)", M + 6], [rs(mandiGrandReal), W - M - 6, "right"]]);
        if (fp.season && fp.season.mult && fp.season.mult !== 1) row([[`${fp.season.label} date - mandi flower prices x${fp.season.mult}`, M + 6]]);
        y += 10;
        const cx = { name: M + 6, plan: M + 230, proj: M + 320, qty: M + 375, rate: M + 440, tot: W - M - 6 };
        // One table per tab (function) — the full accounting record, not just whichever tab happens
        // to be open on screen.
        let grandProj = 0;
        mandiTabs.forEach((t) => {
          const rows = mandiRowsOfTab(t);
          if (!rows.length) return;
          row([[t.label, M + 6]], { bold: true, fill: [243, 244, 246] });
          row([["Flower", cx.name], ["Planned", cx.plan, "right"], ["Projected", cx.proj, "right"], ["Qty", cx.qty, "right"], ["Rs/unit", cx.rate, "right"], ["Total", cx.tot, "right"]], { bold: true, fill: [209, 250, 229] });
          let tabProj = 0, tabReal = 0;
          rows.forEach(r => {
            const line = (Number(r.qty) || 0) * (Number(r.price) || 0);
            tabProj += Number(r.projCost) || 0; tabReal += line;
            row([[r.swapFor ? `${r.name} (bought for ${r.swapFor})` : r.swappedTo ? `${r.name} (not in mandi -> ${r.swappedTo})` : r.name, cx.name], [r.projQty > 0 ? `${r.projQty} ${r.unit || ""}`.trim() : "", cx.plan, "right"], [r.projCost > 0 ? rs(r.projCost) : "extra", cx.proj, "right"], [Number(r.qty) || 0, cx.qty, "right"], [Number(r.price) || 0, cx.rate, "right"], [rs(line), cx.tot, "right"]]);
          });
          row([[`${t.label} total`, cx.name], [rs(tabProj), cx.proj, "right"], [rs(tabReal), cx.tot, "right"]], { bold: true });
          grandProj += tabProj;
          y += 6;
        });
        row([["Grand total", cx.name], [rs(grandProj), cx.proj, "right"], [rs(mandiGrandReal), cx.tot, "right"]], { bold: true, fill: [236, 253, 245] });
        y += 14;
      }
      if (expenses.length) {
        row([["On-site expenses", M + 6], ["Amount", W - M - 6, "right"]], { bold: true, fill: [243, 244, 246] });
        expenses.forEach(ex => row([[ex.label || "-", M + 6], [rs(ex.amount), W - M - 6, "right"]]));
        row([["Expenses total", M + 6], [rs(expenseTotal), W - M - 6, "right"]], { bold: true });
        y += 14;
      }
      // Casual Labour bills sit with Manpower on screen (owner 2026-12-27); named here so the accounts file shows they are in the total
      if (opsCasualTotal > 0) {
        row([["Casual labour paid through Ops (Manpower)", M + 6], ["Amount", W - M - 6, "right"]], { bold: true, fill: [238, 242, 255] });
        opsCasual.forEach(ex => row([[[ex.remarks || ex.description || "Casual labour", ex.date].filter(Boolean).join(" - "), M + 6], [rs(ex.amount), W - M - 6, "right"]]));
        row([["Casual labour total (in actual spend below)", M + 6], [rs(opsCasualTotal), W - M - 6, "right"]], { bold: true });
        y += 14;
      }
      row([["Actual spend logged", M + 6], [rs(actualCost), W - M - 6, "right"]], { bold: true, fill: [229, 231, 235], h: 22 });
      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(120);
      pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${authUser?.name || "-"}`, M, H - 20);
      const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
      pdf.save(`Actuals - ${safe(dept)} - ${safe(sel.clientName || "Event")} - ${safe(selDateStr || "no date")}.pdf`);
    } catch (err) {
      if (isStaleChunk(err)) { reloadForUpdate(); return; }
      notice("Could not make the Actuals PDF", String(err?.message || err));
    } finally {
      setActualsPdfBusy(false);
    }
  };

  // ── THE DEPARTMENT'S INCOME, BROKEN INTO HEADS ──
  // Read by the on-screen readout AND by the PDF export. It lives here rather than inside the
  // panel's render because two copies of this arithmetic would eventually disagree, and the one
  // thing worse than a missing breakdown is two breakdowns of the same department that differ.
  const income = useMemo(() => {
    if (!deptIncome) return { shown: [], shownSum: 0, gap: 0, liveTotal: 0, invInIncome: 0, pct: () => 0 };
    // fp (floralPlan) is a whole-EVENT floral sourcing plan, not scoped per department — only
    // show its real/artificial split under the Floral dept itself.
    const artTotal = (dept === "Floral" && fp.artificial) ? Math.round(fp.artificial.total) : 0;
    const realFloral = dept === "Floral" ? Math.max(0, Math.round((deptIncome.florals || 0) - artTotal)) : 0;
    const liveManpower = Math.round(mpCost);   // edited crew plan (not the stale snapshot)
    // Real flowers are not counted as income (owner ask 2026-12-24: "real flower toh expense hai na yahan thodi dikhega") - the
    // mandi buy is a spend, shown in Actuals; the deal's budget for it is taken out of this department's income.
    const liveTotal = Math.round((deptIncome.total || 0) - (deptIncome.manpower || 0) + liveManpower - realFloral);
    // Fixed order, so a head does not move the moment another one appears or drops to zero —
    // the position of a figure is how you find it again on the next event.
    const rows = [
      { label: "Inventory rental", value: deptIncome.rental },
      { label: "Truss", value: deptIncome.truss },
      { label: "Fabric / draping", value: deptIncome.fabric },
      { label: "Artificial flowers", value: artTotal },
      { label: "Manpower", value: liveManpower },
      { label: "Production", value: deptIncome.production },
      { label: "Buying", value: deptIncome.buying },
      { label: "Transport", value: deptIncome.transport },
      { label: "Power / genset", value: deptIncome.power },
    ];
    // ── SHARE OF THE DEPARTMENT'S OWN INCOME ──
    // The percentages are taken against the SUM OF THE HEADS SHOWN, not against liveTotal.
    // liveTotal is deptIncome.total with the stale manpower swapped for the live edited crew, so
    // it can carry heads this list does not — and a column of percentages that silently fails to
    // reach 100 is worse than no percentages. Computed this way they always total 100, and `gap`
    // states it outright if the two figures disagree rather than leaving the reader to notice.
    const shown = rows.filter(r => r.value > 0).map(r => ({ ...r, value: Math.round(r.value) }));
    const shownSum = shown.reduce((s, r) => s + r.value, 0);
    return {
      shown,
      shownSum,
      gap: liveTotal - shownSum,
      liveTotal,
      // what of the Inventory blocked tile the income counts: the rental, the artificial stock, and what the list holds but the
      // income bills under its own heads - truss pieces (Truss), Liza / curtains / wall masking (Fabric), production and buying
      // lines - the tile names the rest (cross-check 2026-12-24, Kamal: Fabric's Rs46,341 of fabric and Structure's Rs8,130 print
      // buy read as "not in Deal Check rental")
      invInIncome: Math.round(Number(deptIncome.rental) || 0) + artTotal + ["truss", "fabric", "production", "buying"].reduce((s, h) => s + Math.round(Number(deptIncome[h]) || 0), 0),
      pct: (v) => (shownSum > 0 ? Math.round((v / shownSum) * 100) : 0),
    };
  }, [deptIncome, dept, fp, mpCost]);

  const printChallan = () => {
    const w = window.open("", "_blank");
    if (!w) return;
    const rows = [
      ...loadItems.map(it => `<tr><td>${loaded["inv:" + it.id] ? "☑" : "☐"}</td><td>${shownName(it)}${challanSrcNote(it)}</td><td>${it.sub || "—"}</td><td style="text-align:center">${it.qty}</td></tr>`),
      ...deptTools.filter(t => toolOnTrucksQty(t.name) > 0).map(t => `<tr><td>☑</td><td>🛠️ ${t.name}</td><td>essential / tool</td><td style="text-align:center">${toolOnTrucksQty(t.name)}</td></tr>`),
    ].join("");
    w.document.write(`<html><head><title>Challan — ${dept}</title><style>body{font-family:Arial;padding:24px;color:#111}table{width:100%;border-collapse:collapse;margin-top:12px}th,td{border:1px solid #ddd;padding:8px;font-size:13px}th{background:#f3f4f6;text-align:left}h2{color:#4f46e5;margin-bottom:2px}@media print{button{display:none}}</style></head><body>
      <h2>${DEPT_ICON[dept]} Ambria — ${dept} Loading Challan</h2>
      <p>Event: ${sel?.clientName || "-"} &nbsp;|&nbsp; ${dateVenueLineOf(sel) || "-"}</p>
      <p>Vehicle: ${dispatch.vehicle || "______"} &nbsp;|&nbsp; Driver: ${dispatch.driver || "______"} &nbsp;|&nbsp; Phone: ${dispatch.phone || "______"}</p>
      <table><tr><th>✓</th><th>Item</th><th>Type</th><th>Qty</th></tr>${rows || '<tr><td colspan="4" style="text-align:center;color:#999">Nothing to load</td></tr>'}</table>
      <br><p>Dispatched by: _______________ &nbsp;&nbsp; Received by: _______________</p>
      <p>Date: ____________ &nbsp;&nbsp; Time: ____________</p>
      <button onclick="window.print()">🖨️ Print</button></body></html>`);
    w.document.close();
  };

  // ── Dismantle routing: after teardown, each item's at-site qty splits into return / transfer-to-Site-2 / damaged ──
  const movements = Array.isArray(deptData.movements) ? deptData.movements : [];
  const adjustInventory = (invId, delta) => {
    // Gated on its own, not just through the saveDept({movements:...}) call next to each caller —
    // addMovement/delMovement call this UNCONDITIONALLY right after saveDept, so a blocked saveDept
    // (view-only user) would otherwise still silently move real stock in or out.
    if (!invId || !setInventory || !canEditPlanning) return;
    setInventory(prev => prev.map(r => String(r.id) === String(invId) ? { ...r, qty: Math.max(0, (Number(r.qty) || 0) + delta), qtyOwned: Math.max(0, (Number(r.qtyOwned ?? r.qty) || 0) + delta) } : r));
  };
  const addMovement = (it, type, qty, extra = {}) => {
    const q = Number(qty) || 0; if (q <= 0) return;
    const mv = { id: "mv_" + Date.now() + "_" + Math.floor(Math.random() * 1000), itemKey: "inv:" + it.id, invId: it.invId || null, name: it.name, type, qty: q, at: Date.now(), by: authUser?.name || "—", ...extra };
    saveDept({ movements: [...movements, mv] });
    if (type === "damage") adjustInventory(it.invId, -q); // broken units leave owned stock immediately
  };
  const setDraft = (key, patch) => setRouteDraft(d => ({ ...d, [key]: { type: "return", ...(d[key] || {}), ...patch } }));
  const logRoute = (it) => {
    const key = "inv:" + it.id; const d = routeDraft[key] || {};
    const q = Number(d.qty !== undefined && d.qty !== "" ? d.qty : unroutedQty(it)) || 0; if (q <= 0) return;
    const type = d.type || "return";
    let extra = {};
    if (type === "transfer") { const ev = (eventOrders || []).find(e => e.id === d.toEventId); if (!ev) return; extra = { toEventId: ev.id, toEventName: ev.clientName || "Event", vehicle: d.vehicle || "", driver: d.driver || "", phone: d.phone || "" }; }
    addMovement(it, type, q, extra);
    setDraft(key, { qty: "" });
  };
  // Fast dismantle: route the FULL remaining qty of an item in one tap (no typing).
  // FOC: never this deal's own reservation to route anywhere — it stays at the venue regardless of
  // what this deal does at teardown (owner's whole stated reason for FOC in the first place).
  const unroutedQty = (it) => unroutedQtyOf(it, movements); // lib/ims/dismantleRouting - the same arithmetic the On-site card uses
  const routeRemaining = (it, type, extra = {}) => { const q = unroutedQty(it); if (q > 0) addMovement(it, type, q, extra); };
  // ── DISMANTLE PLAN IN PLANNING ──
  // Back on (owner ask, 2026-10-02) as its own tile: the department head pre-sets where each item
  // goes after the event, and On-site → "Dismantle & routing" confirms or changes it against what is
  // actually standing at the venue at teardown. Set false to hide the Planning copy again.
  const SHOW_DISMANTLE_IN_PLANNING = true;
  // Dept-head dismantle PLAN (set in Planning; ops confirms on-site). Per item = an ARRAY of splits
  // so one item can go to several places: { [itemKey]: [{qty, type, toEventId, toEventName}, …] }.
  const dismantlePlan = (deptData.dismantlePlan && typeof deptData.dismantlePlan === "object") ? deptData.dismantlePlan : {};
  const ROUTE_LABEL = { return: "🏬 Warehouse", transfer: "↪️ Reuse/Transfer", repair: "🔧 Repair", damage: "❌ Broken" };
  const ROUTE_SHORT = { return: "🏬 Wh", transfer: "↪️", repair: "🔧", damage: "❌" };
  // Split rows for an item (back-compat: legacy single-object plan → one full-qty row; none → default warehouse).
  const planFor = (it) => planForOf(it, dismantlePlan); // lib/ims/dismantleRouting
  const setPlanRows = (key, rows) => saveDept({ dismantlePlan: { ...dismantlePlan, [key]: rows } });
  // ── Matrix dismantle plan: dept head picks destination sites; every item gets a Production House
  // column (auto-remainder) + one column per site. Typing a site qty reduces production house. Stored
  // in the SAME {return/transfer} plan shape so planFor / destGroups / on-site confirm all still work. ──
  const savedSites = Array.isArray(deptData.dismantleSites) ? deptData.dismantleSites : [];
  const dismantleSites = (() => {
    const out = savedSites.map(s => ({ ...s }));
    Object.values(dismantlePlan).forEach(rows => (Array.isArray(rows) ? rows : []).forEach(r => { if (r.type === "transfer" && r.toEventId && !out.some(s => s.id === r.toEventId)) { const ev = (eventOrders || []).find(e => e.id === r.toEventId); out.push({ id: r.toEventId, name: ev?.clientName || r.toEventName || "Event", date: ev ? eventDate(ev) : "" }); } }));
    return out;
  })();
  const planSiteQty = (it, eventId) => { const raw = dismantlePlan["inv:" + it.id]; if (!Array.isArray(raw)) return 0; const r = raw.find(x => x.type === "transfer" && x.toEventId === eventId); return r ? (Number(r.qty) || 0) : 0; };
  const planProdQty = (it) => Math.max(0, (Number(it.qty) || 0) - dismantleSites.reduce((s, st) => s + planSiteQty(it, st.id), 0));
  const buildSitePlan = (it, siteMap, sites) => { const rows = []; sites.forEach(st => { const q = Number(siteMap[st.id]) || 0; if (q > 0) rows.push({ type: "transfer", toEventId: st.id, toEventName: st.name, qty: q }); }); const rem = Math.max(0, (Number(it.qty) || 0) - rows.reduce((a, r) => a + r.qty, 0)); if (rem > 0) rows.unshift({ type: "return", qty: rem }); return rows.length ? rows : [{ type: "return", qty: 0 }]; };
  const setSiteQty = (it, eventId, val) => { const key = "inv:" + it.id; const cur = {}; dismantleSites.forEach(st => { cur[st.id] = planSiteQty(it, st.id); }); const other = dismantleSites.reduce((a, st) => a + (st.id === eventId ? 0 : (Number(cur[st.id]) || 0)), 0); const cap = Math.max(0, (Number(it.qty) || 0) - other); cur[eventId] = Math.min(cap, Math.max(0, Number(val) || 0)); setPlanRows(key, buildSitePlan(it, cur, dismantleSites)); };
  const addDismantleSite = (eventId) => { if (!eventId || dismantleSites.some(s => s.id === eventId)) return; const ev = (eventOrders || []).find(e => e.id === eventId); saveDept({ dismantleSites: [...dismantleSites, { id: eventId, name: ev?.clientName || "Event", date: ev ? eventDate(ev) : "" }] }); };
  const removeDismantleSite = (eventId) => { const next = dismantleSites.filter(s => s.id !== eventId); const nextPlan = { ...dismantlePlan }; dismantleItems.forEach(it => { const cur = {}; next.forEach(st => { cur[st.id] = planSiteQty(it, st.id); }); nextPlan["inv:" + it.id] = buildSitePlan(it, cur, next); }); saveDept({ dismantleSites: next, dismantlePlan: nextPlan }); };
  // Sold events sorted by date-proximity to this event (for the transfer picker — nearby dates first).
  // Where an event is held: its own venue, else the distinct venues of its functions (shown beside the date when choosing a transfer site)
  const venueOfEvent = (e) => {
    if (!e) return "";
    const own = String(e.venue || "").trim();
    if (own) return venueWithParent(settings, own);
    return [...new Set((Array.isArray(e.functionsDetail) ? e.functionsDetail : []).map(f => venueWithParent(settings, String(f?.venue || "").trim())).filter(Boolean))].join(", ");
  };
  // Only the next day's events (+1) and then the same day's - never an earlier one (owner rule 2026-12-06), lib/ims/dismantleRouting
  const nearbyTransferEvents = useMemo(() => transferSiteCandidates(eventOrders, sel, { firstDate: eventDate, lastDate: eoLastDate, isLive: isLiveEvent }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [eventOrders, selId, selDateStr]);
  // Incoming transfers — items other events routed to THIS event for same-day reuse.
  const incomingTransfers = useMemo(() => {
    if (!sel) return [];
    const out = [];
    (eventOrders || []).forEach(eo => {
      if (eo.id === sel.id) return;
      Object.entries(eo.deptOps || {}).forEach(([dp, od]) => {
        (Array.isArray(od?.movements) ? od.movements : []).forEach(m => { if (m.type === "transfer" && m.toEventId === sel.id) out.push({ ...m, fromEvent: eo.clientName || "Event", fromDept: dp }); });
      });
    });
    return out;
  }, [eventOrders, sel]);
  // Group incoming reuse by item (match the receiving event's blocked item by inventory id, else name).
  const itemKeyFor = (invId, name) => invId ? "id:" + invId : "nm:" + String(name || "").toLowerCase().trim();
  const incomingByItem = useMemo(() => {
    const map = {};
    incomingTransfers.forEach(m => {
      const key = itemKeyFor(m.invId, m.name);
      if (!map[key]) map[key] = { name: m.name, total: 0, sources: [] };
      map[key].total += Number(m.qty) || 0;
      map[key].sources.push({ from: m.fromEvent, dept: m.fromDept, qty: Number(m.qty) || 0, vehicle: m.vehicle || "", driver: m.driver || "", phone: m.phone || "", voiceNote: m.voiceNote || "" });
    });
    return map;
  }, [incomingTransfers]);
  // Ops-manager receiving view: reconcile each item's requirement against its sources — own dispatch
  // trucks (from the production house / warehouse) + same-day reuse arriving from other sites — each
  // with vehicle + driver, and a shortfall flag.
  const sourceRows = useMemo(() => {
    if (incomingTransfers.length === 0 && trucks.length === 0) return [];
    const rows = [], used = new Set();
    // Platform always expands to real piece rows here too, same as every other Platform-aware
    // consumer in this file (owner ask, 2026-12-04: "pooled" no longer means "never expand").
    const items = expandPlatformLoadList(blockedItems, trussInv, { repeatBacked: atVenueOf.repeatBacked, mode: platMode.mode });
    items.forEach(it => {
      if (it.foc) return; // left at the venue — never trucked in, so never a Receiving shortfall
      if (it.grandfathered && !(Number(it.qty) > 0) && !(Number(it.fullQty) > 0)) return; // a retired pooled row with nothing left to reconcile either way
      const key = itemKeyFor(it.invId, it.name); used.add(key);
      const inc = incomingByItem[key]; const reused = inc?.total || 0;
      const whTrucks = trucks.map(t => ({ id: t.id, n: truckNumById.get(t.id), vehicle: t.vehicle, driver: t.driver, phone: t.phone || "", qty: t.trips.reduce((s, tr) => s + (Number(tr.items?.["inv:" + it.id]) || 0), 0) })).filter(x => x.qty > 0);
      const whQty = whTrucks.reduce((s, x) => s + x.qty, 0);
      const totalIn = whQty + reused;
      if (it.qty > 0 || totalIn > 0) rows.push({ name: it.name, photo: it.photo || "", required: it.qty, reused, whTrucks, whQty, totalIn, shortfall: Math.max(0, it.qty - totalIn), over: Math.max(0, totalIn - it.qty), sources: inc?.sources || [] });
    });
    Object.entries(incomingByItem).forEach(([key, inc]) => { if (!used.has(key)) rows.push({ name: inc.name, required: 0, reused: inc.total, whTrucks: [], whQty: 0, totalIn: inc.total, shortfall: 0, over: inc.total, sources: inc.sources }); });
    return rows;
  }, [blockedItems, incomingByItem, incomingTransfers, trucks]);

  // ── Fabric (dept = Fabric): total available (Old + New) vs required, with date-wise shortfall ──
  // The actual maths (stock index, same-day contention, per-event requirement rows, the upcoming-events
  // shortfall scan) now lives in lib/ims/fabricShortfall.js, shared with the fabric auto-purchase engine
  // (lib/ims/fabricAutoPurchase.js) so Dept Ops and Supply's "needs buying" list can never quietly
  // disagree about what's short. These are thin wrappers: same names, same call sites, same output shape
  // as before the refactor (regression-tested against the pre-refactor inline logic).
  const fabricAvail = useMemo(() => fabricStockIndex(trussInv), [trussInv]);
  // The colour a fabric's name stands for — the same lookup Planning → Fabric Stock draws its
  // swatches with: the stock row's own hex if set, else the colour catalogue, else a known name.
  // Matched by colourKey, not exact string, so "Navy blue"/"Navy Blue" share a swatch the same way the rest
  // of the fabric-shortfall maths already treats them as one colour (lib/ims/fabricShortfall.js).
  const fabricHex = (stockKey, colour) => swatchHexFor(colour, settings?.colourCatalogue, (Array.isArray(trussInv?.[stockKey]) ? trussInv[stockKey] : []).find(r => colourKey(r.colour) === colourKey(colour))?.hex);
  // A small colour square that opens the colour large. Its fill is the fabric's own colour, which
  // only exists at runtime, so it is an inline style rather than a class. "(unassigned)" has none.
  const Swatch = ({ name, hex }) => (!name || name === "(unassigned)") ? null : (
    <button type="button" onClick={() => setSwatchView({ name, hex })} title={`${name} — tap to see it larger`}
      className="shrink-0 inline-block w-3.5 h-3.5 rounded ring-1 ring-black/15 align-middle cursor-pointer hover:scale-125 transition-transform"
      style={{ background: hex }} />
  );
  // Each event's fabric per colour as the Fabric block works it out (lib/ims/fabricNeed) - not Deal Check's stored fabricPlan, which
  // goes stale when the plan changes after a sync (owner report 2026-11-26). One cache per render's inputs.
  const fabricNeedFor = useMemo(() => makeFabricNeedCache({ inventory, eventOrders, settings, trussInv }), [inventory, eventOrders, settings, trussInv]);
  // Requirement vs available for the SELECTED event (net of same-day commitments elsewhere).
  // Owner ask (2026-10-15): required is now tier-tagged too (r.qtyOld/r.qtyNew, from the salesperson's
  // own Build Old/New toggle) — compared tier-for-tier, not just combined. Plenty of New stock sitting
  // idle doesn't help an Old-stock requirement, and vice versa; same-day contention is split by tier
  // for the same reason (an Old reservation elsewhere can't eat into what THIS event needs in New).
  // fabricReqRowsOf(): any tab can build it (the shared Fabric & Tenting book prints it from the Tenting tab too).
  const fabricReqRowsOf = () => eventFabricRows({ eo: sel, eventOrders, needOf: fabricNeedFor, stockIdx: fabricAvail })
    .map(f => ({ ...f, rows: f.rows.map(r => ({ ...r, hex: fabricHex(f.stockKey, r.colour) })) }));
  const fabricReqRows = dept === "Fabric" ? fabricReqRowsOf() : [];
  // ── THE FABRIC LINES, FOLDED TO THREE FABRICS ──
  // The blocked-inventory list carried one photo-less row per (zone × fabric × tier). For the Fabric department
  // they are replaced by one block: Liza / Velvet / Wall Masking with the allocated colour's photo, the total, and
  // a zone-by-zone breakdown (see lib/ims/fabricGroups.js). Zones come from the event's own layout, scoped to the
  // chosen function; the money still comes from the priced lines.
  const fabricGroupInfo = useMemo(() => {
    if (dept !== "Fabric") return { groups: [], groupedLineIds: new Set() };
    const fnsF = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
    const entries = fabricEntriesOf();
    // Money comes from the whole event's priced lines (they name a zone, not a function) and is split by quantity;
    // only then is the chosen function's share shown.
    return buildFabricGroups({ entries, lines: blockedItemsGrouped, fabricPlan: sel?.fabricPlan, stock: trussInv, multiFn: fnsF.length > 1, onlyFi: invScoped ? invFn : null, fnPalettes: fabricPalettesOf() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dept, sel, trussInv, blockedItemsGrouped, invScoped, invFn]);
  // All upcoming events scanned for fabric shortfalls (same-day contention included) → order-ahead heads-up.
  // Same list the fabric auto-purchase engine raises purchase orders from (lib/ims/fabricAutoPurchase.js) -
  // this is purely the read-only heads-up Dept Ops has always shown; it does not itself write anything.
  const upcomingFabricShort = useMemo(() => {
    if (dept !== "Fabric") return [];
    return upcomingEventShortfalls({ eventOrders, needOf: fabricNeedFor, stockIdx: fabricAvail, today })
      .map(r => ({ ...r, hex: fabricHex(FABRIC_TYPES.find(f => f.key === r.kind)?.stockKey, r.colour) }));
  }, [dept, eventOrders, fabricAvail, today, settings, trussInv, fabricNeedFor]);

  // This event's own "fabric to buy" — the SAME maths Studio's Deal Check Buying tab shows and the
  // auto-purchase engine actually buys against (lib/ims/fabricShortfall.js), pooled against every
  // other live event on the same date (lib/ims/fabricShortfall.js's own alsoOnDate, same pooling
  // upcomingFabricShort/eventFabricRows already do), plus each line's own PO status (fabricAutoPurchase.js)
  // so ops can tell "already raised/bought/credited" from "not yet — IMS hasn't run its scan" at a glance.
  const fabricBuy = useMemo(() => {
    if (dept !== "Fabric" || !sel || onsiteOnly) return { lines: [], unassigned: [], otherPOs: [] };
    const d = eoDate(sel);
    const isDemand = isFabricDemandEvent(sel, today);
    // Two passes against two different stock views: `raw` (plain shelf stock, no earlier-PO cover folded
    // in) is what this slot would need with NOTHING else in flight - the right baseline for "is an earlier
    // PO actually enough" (fed into fabricPOStatusFor's `need`, finding #2). `covered` (shelf stock PLUS
    // every earlier-needDate Open/Crediting PO for the same kind+colour+tier, fabricEffectiveStockIndex) is
    // the SAME effective stock the planner itself buys against - the right figure for the "to buy" qty
    // actually shown, so it never disagrees with what the planner really raises for a later date (finding
    // #1). Cross-tier substitution (spare New covering an Old need) falls out of tierDeficits itself in
    // BOTH passes, so a tier that's already fully covered - same-date or cross-date - never reaches
    // fabricPOStatusFor at all (guarded by needOld/needNew > 0 below), closing the false "Not raised yet"
    // this used to show for a cross-date New-covers-Old slot too (finding #3).
    const raw = isDemand ? eventFabricBuyLines({ eo: sel, eventOrders, needOf: fabricNeedFor, stockIdx: fabricAvail }) : { lines: [], unassigned: [] };
    const stockIdxWithCover = isDemand ? fabricEffectiveStockIndex(fabricAvail, purchase, d) : fabricAvail;
    const { lines, unassigned } = isDemand
      ? eventFabricBuyLines({ eo: sel, eventOrders, needOf: fabricNeedFor, stockIdx: stockIdxWithCover })
      : { lines: [], unassigned: [] };
    const rawByKey = new Map(raw.lines.map(l => [`${l.kind}|${l.colourKey}`, l]));
    const withPo = lines.map(l => {
      const rawL = rawByKey.get(`${l.kind}|${l.colourKey}`);
      return {
        ...l, hex: fabricHex(l.stockKey, l.colour),
        po: {
          old: l.needOld > 0 ? fabricPOStatusFor({ purchase, kind: l.kind, colour: l.colour, tier: "old", needDate: d, need: rawL?.needOld ?? l.needOld }) : null,
          new: l.needNew > 0 ? fabricPOStatusFor({ purchase, kind: l.kind, colour: l.colour, tier: "new", needDate: d, need: rawL?.needNew ?? l.needNew }) : null,
        },
      };
    });
    const shown = new Set(withPo.flatMap(l => [l.po.old?.po?.id, l.po.new?.po?.id]).filter(Boolean));
    return { lines: withPo, unassigned, otherPOs: fabricPOsOfEvent(purchase, sel.id).filter(p => !shown.has(p.id)) };
  }, [dept, sel, onsiteOnly, today, eventOrders, fabricNeedFor, fabricAvail, purchase, settings, trussInv]);

  // A plain name→value breakdown table — Truss Labour's pillar count and Fabric Bangali's sqft are
  // each a straight SUM per contributing element/zone (no per-row batch/need division the way
  // Flowerists/Electricians get), so this is the tier2 table's layout without those two columns.
  const renderMpNameValueRows = (rows, valueLabel, decimals) => (
    <div className="mt-1 bg-white border rounded-lg overflow-hidden">
      <div className="grid grid-cols-[1fr_auto] gap-x-2">
        <div className="contents">
          <span className="px-2 py-1 bg-gray-100 text-[12px] uppercase tracking-wide text-gray-500 font-semibold">Item / Zone</span>
          <span className="px-2 py-1 bg-gray-100 text-[12px] uppercase tracking-wide text-gray-500 font-semibold text-right whitespace-nowrap">{valueLabel}</span>
        </div>
        {rows.map((rr, ri) => (
          <div className="contents" key={ri}>
            <div className="min-w-0 overflow-hidden px-2 py-0.5">
              <div className="flex items-baseline gap-1.5 text-[13px] text-gray-700">
                <span className="truncate" title={rr.sub}>{rr.sub}</span>
                <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
              </div>
              {/* Shape/size/masking for a truss-derived row — a dept head asked to see what the
                  zone's truss actually looks like, not just its name. */}
              {rr.meta && <div className="text-[11px] text-gray-400 truncate">{rr.meta}</div>}
            </div>
            <span className="px-2 py-0.5 text-[13px] text-gray-700 font-semibold text-right whitespace-nowrap">{decimals ? Number(rr.value).toFixed(decimals) : rr.value}</span>
          </div>
        ))}
      </div>
    </div>
  );
  // Derivation box for a crew type — same pattern as Deal Check's "HOW … DERIVED".
  // Grid tracks for the per-function trace table: a name column + one per function (static class
  // names so Tailwind generates them; 6 covers any realistic day).
  const FN_GRID = {
    1: "grid-cols-[minmax(160px,max-content)_repeat(1,minmax(120px,1fr))]",
    2: "grid-cols-[minmax(160px,max-content)_repeat(2,minmax(120px,1fr))]",
    3: "grid-cols-[minmax(160px,max-content)_repeat(3,minmax(120px,1fr))]",
    4: "grid-cols-[minmax(160px,max-content)_repeat(4,minmax(120px,1fr))]",
    5: "grid-cols-[minmax(160px,max-content)_repeat(5,minmax(120px,1fr))]",
    6: "grid-cols-[minmax(160px,max-content)_repeat(6,minmax(120px,1fr))]",
  };
  // Function columns in the order they happen, each header carrying its time. Only the shift is
  // stored (Morning / Lunch / …), so the time shown is that shift's usual start. A function with no
  // shift stays right after the function before it in the booking's own order.
  const orderFnCols = (rawCols, day) => {
    const dayFns = !day ? [] : day.phase === "event" ? mpFns.filter(f => String(f?.date || "").slice(0, 10) === day.date) : day.phase === "minusOne" ? mpFns : [];
    const fnRec = (c) => (day ? dayFns : mpFns).find(f => (f?.type || "") === c.fn) || null;
    const shiftOf = (c) => String(c.shift || fnRec(c)?.shift || "").trim();
    const hourOf = (c) => SHIFT_START_HOUR[shiftOf(c).toLowerCase()];
    let lastHour = -1;
    const cols = rawCols
      .map((c, i) => { const h = hourOf(c); const at = h != null ? h : lastHour + 0.01 * (i + 1); if (h != null) lastHour = h; return { ...c, _at: at }; })
      .sort((a, b) => a._at - b._at);
    const timeLabel = (c) => { const sh = shiftOf(c); const h = hourOf(c); if (!sh) return "time not set"; if (h == null) return sh; const hr = Math.floor(h), mm = Math.round((h - hr) * 60); return `${sh} · ${hr % 12 || 12}${mm ? ":" + String(mm).padStart(2, "0") : ""} ${hr < 12 ? "AM" : "PM"}`; };
    return { cols, timeLabel, shiftOf };
  };
  // A non-tier2 trace (pillars, sqft range, Fabric Bangali zones, Labours, fixed) as label → value
  // rows, so every crew type can sit in the same one-column-per-function table.
  const traceRowsOf = (tr) => {
    if (!tr) return [];
    if (tr.kind === "pillars") return (tr.rows || []).map(r => ({ label: r.sub, value: `${r.count} pillar${r.count === 1 ? "" : "s"}` }));
    if (tr.kind === "range") return (tr.rows || []).map(r => ({ label: r.sub, value: `${Number(r.sqft || 0).toFixed(0)} ${tr.unit || ""}`.trim() }));
    // canopy is people (the zone's top area looked up in the range table), wrap is running feet - said in its unit so the two are not read as one count
    // "3 people · 12 ft masking" (owner's wording 2026-11-11) - the canopy crew, then the running feet of fabric walls
    if (tr.kind === "fabricBangali") return (tr.zones || []).map(z => ({ label: z.zone, value: [z.topLabour > 0 ? `${z.topLabour} ${z.topLabour === 1 ? "person" : "people"}` : "", z.rft > 0 ? `${z.rft} ft masking` : ""].filter(Boolean).join(" · ") || "—" }));
    if (tr.kind === "labours") return [
      // Venue minimum is a flat booking-wide floor, not owned by any one department's items, so
      // every department sees it. Each heavy row IS owned by whichever department its own
      // sub-category routes to (catToDept("Sofa") -> Furniture), POOLED (poolLabourDept) the same
      // way the Labours headcount itself is — matching the filter at ~line 2994 below. Without the
      // pool here, a Furniture/Tenting/Fabric/Lighting/Transport row would show on no tab at all
      // once that department stopped having its own Labours card (confirmed regression, 2026-11-07:
      // widening the pool to everything-but-Floral left this one filter still unpooled, so Truss/
      // Platform/Carpet/LED heavy rows vanished from every tab's "how?" breakdown even though their
      // crew need still counts toward Structure's total).
      ...(tr.venueMin > 0 ? [{ label: "Venue minimum", value: `${tr.venueMin}` }] : []),
      // group: the item's OWN department (Sofa -> Furniture, Carpet -> Tenting), so the pooled table reads department by department
      ...(tr.heavyRows || []).filter(hr => poolLabourDept(subcatDept(hr.sub)) === dept).map(hr => ({ label: `${hr.sub}`, value: `×${hr.count} → +${hr.extra}`, group: subcatDept(hr.sub), num: Number(hr.extra) || 0 })),
      // Per-ITEM fractional usage (e.g. "Roman Fibre Pot Small" at 10 ÷ 40 = 0.25) — the items
      // behind the pooled usage floor, which heavyRows above never shows (that's an independent
      // per-sub-category floor; anything under its own perCount rounds to 0 there even though it
      // still feeds this pooled total). Same department filter as heavyRows.
      ...(tr.usageRows || []).filter(ur => usageDept(ur) === dept).map(ur => ({ label: ur.name, value: `${ur.qty} ÷ ${ur.per} = ${ur.need.toFixed(2)}`, group: ur.ownDept || subcatDept(ur.sub), num: Number(ur.need) || 0 })),
    ];
    if (tr.kind === "ratio") return [{ label: tr.numLabel || "Count", value: `${tr.num}` }];
    if (tr.kind === "fixed") return [{ label: tr.note || "Fixed", value: `${tr.result}` }];
    return [];
  };
  // Labours is the one SHARED crew type — a function's real "Crew per function" (c.result) is
  // the whole pool, everyone's items combined, same number regardless of which department tab is
  // open. For a department's OWN view, that reads as "my dedicated crew of 3" when it isn't —
  // this is this department's own fractional slice of that function's pooled usage (its own
  // usageRows, same filter/formula as the item rows above it and the day-level "X's share"
  // sentence), ceiled once. NOT additive across departments — summing every department's own
  // ceiled number for one function can exceed the real shared total, because ceiling several
  // small fractions separately can only ever round UP more than ceiling their sum once.
  // Summed to the hundredth before the ceiling: 0.25 + 0.30 + … that is exactly 2.00 on paper comes
  // out as 2.0000000000000004 in floating point, and Math.ceil turned that into 3.
  // Same formula, generalized to any department — not just this screen's own — so the "how" panel
  // can also show what every OTHER department is using this same function's shared crew for.
  const needForFnDept = (c, d2) => {
    const rows = Array.isArray(c?.trace?.usageRows) ? c.trace.usageRows.filter(ur => usageDept(ur) === d2) : [];
    return Math.round(rows.reduce((s, ur) => s + (Number(ur.need) || 0), 0) * 100) / 100;
  };
  const deptNeedForFn = (c) => needForFnDept(c, dept);
  // Every OTHER canonical department (skips every department poolLabourDept folds into Structure —
  // only Structure and Floral are self-mapped now — and skips `dept` itself) with a nonzero need for
  // this one function.
  const otherDeptNeedsForFn = (c) => DEPTS
    .filter((d2) => poolLabourDept(d2) !== dept && poolLabourDept(d2) === d2)
    .map((d2) => ({ dept: d2, need: needForFnDept(c, d2) }))
    .filter((x) => x.need > 0.001);
  // A Labours day whose order carries no per-function trace (synced before Deal Check sent
  // trace.byFn, or nothing per function to show): the same facts the old prose box gave — whole-event
  // need, venue minimum, this department's own items, the carry-over and this department's share —
  // laid out in the same table style as the Flowerists day, one row each.
  const renderLaboursDayTable = (r, d, hasShare) => {
    const t = d.trace || {};
    const fnsToday = mpFns.filter(f => String(f?.date || "").slice(0, 10) === d.date);
    const head = fnsToday.length ? fnsToday.map(f => f?.type || "Function").join(" + ") : d.phase === "dismantle" ? "Dismantle" : d.phase === "minusOne" ? "−1 setup" : (d.drivenBy || "Today");
    // "how?" on the carry-over row: every event day up to this one, what it needed and the crew it
    // kept — crew only ever grows, so this day's crew is the largest need on any day before it.
    const howKey = `${r.type}|${d.date}`;
    const evDays = (Array.isArray(r.schedule) ? r.schedule : []).filter(x => (x.phase || "event") === "event" && x.date <= d.date).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    const peakDay = evDays.find(x => Number(x.trace?.result) === Number(d.count)) || evDays.find(x => Number(x.count) === Number(d.count));
    const phaseRow = d.phase === "dismantle" ? "🧹 Dismantle day — crew carried from the event"
      : d.phase === "minusOne" ? "⏮️ −1 setup — full crew staged early (peak of all functions)"
      : "⏸️ Gap day — crew carried from the previous day";
    const rows = d.trace ? [
      { label: `${r.type} needed (whole event, all departments)`, value: t.result ?? 0 },
      ...traceRowsOf(t).map(x => ({ label: x.label, value: x.value })),
    ] : [{ label: phaseRow, value: d.count }];
    rows.push(
      ...(d.trace && Number(t.result) > 0 && Number(t.result) < Number(d.count) ? [{ label: "Crew kept today (carried over from a busier day)", value: d.count, warn: true, how: true }] : []),
      ...(hasShare ? [{ label: `${dept}'s share (${Math.round((Number(d.share) || 0) * 100)}% of today's heavy décor)`, value: `${(Number(d.share) * Number(d.count) || 0).toFixed(2)}` }] : []),
    );
    return (
      <div className="mb-1.5 bg-white border rounded-lg overflow-x-auto">
        <div className={"grid " + FN_GRID[1]}>
          <div className="contents">
            <span className="px-2 pr-6 py-1 bg-gray-100 text-[13px] uppercase tracking-wide text-gray-500 font-semibold whitespace-nowrap">{r.type}</span>
            <span className="px-2 py-1 bg-gray-100 text-center border-l border-gray-200 whitespace-nowrap"><span className="block text-[13px] uppercase tracking-wide text-gray-500 font-semibold">{head}</span></span>
          </div>
          {rows.map((row, ri) => (
            <div className="contents" key={ri}>
              <div className={"flex items-baseline gap-1.5 min-w-0 overflow-hidden px-2 py-1 text-[13px] text-gray-700 border-t border-gray-200" + (ri % 2 ? " bg-gray-50" : "")}>
                <span className="truncate" title={row.label}>{row.label}</span>
                {/* <span>, not <button> — see the day-arrow's own comment above: a view-only toggle must
                    survive the ancestor `<fieldset disabled={lock.locked}>` once actuals lock. */}
                {row.how && <span role="button" tabIndex={0} onClick={() => setLaboursHow(p => ({ ...p, [howKey]: !p[howKey] }))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLaboursHow(p => ({ ...p, [howKey]: !p[howKey] })); } }}
                  className="shrink-0 text-[12px] font-semibold text-blue-600 hover:underline cursor-pointer select-none">{laboursHow[howKey] ? "hide" : "how?"}</span>}
                <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
              </div>
              <span className={"px-2 py-1 text-[13px] text-center border-l border-t border-gray-200 whitespace-nowrap font-semibold " + (ri % 2 ? "bg-gray-50 " : "") + (row.warn ? "text-amber-600" : "text-gray-800")}>{row.value}</span>
            </div>
          ))}
          <div className="contents">
            <span className="px-2 py-1 bg-gray-50 text-[13px] text-gray-600">{hasShare ? `${dept}'s crew today` : "Crew today"}</span>
            <span className="px-2 py-1 bg-gray-50 text-[13px] text-center border-l border-gray-100 text-gray-900 font-semibold whitespace-nowrap">{hasShare ? Math.round(effDay(r, d)) : d.count}</span>
          </div>
        </div>
        {laboursHow[howKey] && evDays.length > 0 && (
          <div className="border-t px-2 py-1.5 text-[13px] text-gray-700">
            <div className="text-[12.5px] text-gray-500 mb-1">Crew never drops mid-event, only grows — each day keeps the biggest need so far:</div>
            <div className="grid grid-cols-[max-content_max-content_max-content] gap-x-6 gap-y-0.5">
              <span className="text-[12px] uppercase tracking-wide text-gray-400 font-semibold">Day</span>
              <span className="text-[12px] uppercase tracking-wide text-gray-400 font-semibold text-center">Needed that day</span>
              <span className="text-[12px] uppercase tracking-wide text-gray-400 font-semibold text-center">Crew kept</span>
              {evDays.map(x => (
                <Fragment key={x.date}>
                  <span className={x === peakDay ? "font-semibold text-gray-900" : ""}>{x.date}{mpFns.filter(f => String(f?.date || "").slice(0, 10) === x.date).map(f => f?.type).filter(Boolean).length ? ` · ${mpFns.filter(f => String(f?.date || "").slice(0, 10) === x.date).map(f => f?.type).filter(Boolean).join(" + ")}` : ""}</span>
                  <span className={"text-center " + (x === peakDay ? "font-semibold text-gray-900" : "")}>{x.trace?.result ?? "—"}</span>
                  <span className="text-center font-semibold">{x.count}</span>
                </Fragment>
              ))}
            </div>
            {peakDay && <div className="mt-1 text-[12.5px] text-amber-600">{d.count} comes from {peakDay.date} — the busiest day so far — and is carried to {d.date}.</div>}
          </div>
        )}
      </div>
    );
  };
  const renderMpTrace = (t, drivenBy, day, crewType = "") => {
    if (!t) return null;
    // Any other crew type with per-function traces from Deal Check: same table, its own rows.
    if (t.kind !== "tier2" && Array.isArray(t.byFn) && t.byFn.length) {
      const { cols, timeLabel, shiftOf } = orderFnCols(t.byFn, day);
      const labHowKey = `fn|${crewType}|${day?.date || ""}`;
      let labels = [];
      const groupOf = {};
      cols.forEach(c => traceRowsOf(c.trace).forEach(r => { if (!labels.includes(r.label)) labels.push(r.label); if (r.group && !groupOf[r.label]) groupOf[r.label] = r.group; }));
      // A pooled table (Labours: several departments' items in one) reads department by department, under a heading for each
      // (owner ask 2026-11-11) - rows with no department (Venue minimum) stay on top. One department only: no headings.
      const groupOrder = [...new Set(labels.map(lb => groupOf[lb]).filter(Boolean))];
      const grouped = groupOrder.length > 1;
      if (grouped) {
        const rank = (lb) => (groupOf[lb] ? 1 + groupOrder.indexOf(groupOf[lb]) : 0);
        labels = labels.map((lb, i) => ({ lb, i })).sort((a, b) => rank(a.lb) - rank(b.lb) || a.i - b.i).map(x => x.lb);
      }
      const headingBefore = (ri) => grouped && groupOf[labels[ri]] && (ri === 0 || groupOf[labels[ri - 1]] !== groupOf[labels[ri]]) ? groupOf[labels[ri]] : null;
      return (
        <div className="mb-1.5 bg-white border rounded-lg overflow-x-auto">
          <div className={"grid " + (FN_GRID[cols.length] || FN_GRID[6])}>
            <div className="contents">
              <span className="px-2 pr-6 py-1 bg-gray-100 text-[13px] uppercase tracking-wide text-gray-500 font-semibold whitespace-nowrap">Item / Zone</span>
              {cols.map((c, ci) => <span key={ci} className="px-2 py-1 bg-gray-100 text-center border-l border-gray-200 whitespace-nowrap"><span className="block text-[13px] uppercase tracking-wide text-gray-500 font-semibold">{c.fn}</span><span className={"block text-[12px] font-semibold normal-case " + (shiftOf(c) ? "text-blue-700" : "text-amber-600")}>{timeLabel(c)}</span></span>)}
            </div>
            {labels.map((lb, ri) => (
              <div className="contents" key={ri}>
                {headingBefore(ri) && (() => {
                  const g = headingBefore(ri);
                  // that department's own total per function: its rows' needs added up (a heavy row's +N is whole people)
                  const subOf = (c) => traceRowsOf(c.trace).filter(r => r.group === g).reduce((s, r) => s + (Number(r.num) || 0), 0);
                  return (<>
                    <div className="px-2 pt-2 pb-1 border-t border-gray-300 bg-indigo-50/60 text-[12px] font-bold uppercase tracking-wide text-indigo-700 whitespace-nowrap">{DEPT_ICON[g] ? `${DEPT_ICON[g]} ` : ""}{g}</div>
                    {cols.map((c, ci) => { const s = subOf(c); return <span key={ci} className="px-2 pt-2 pb-1 border-l border-t border-gray-300 bg-indigo-50/60 text-center text-[12px] font-bold text-indigo-700 tabular-nums">{s > 0 ? s.toFixed(2) : "—"}</span>; })}
                  </>);
                })()}
                <div className={"flex items-baseline gap-1.5 min-w-0 overflow-hidden px-2 py-1 text-[13px] text-gray-700 border-t border-gray-200" + (ri % 2 ? " bg-gray-50" : "")}>
                  {(() => {
                    // The item that was added / changed since the plan was last opened shows in red.
                    const mk = mpNote?.byName?.[String(lb).trim()];
                    return (<>
                      <span className={"truncate " + (mk ? "text-red-600 font-semibold" : "")} title={lb}>{lb}</span>
                      {mk && <span className="shrink-0 rounded bg-red-50 px-1 text-[10px] font-bold uppercase text-red-600">{mk.kind === "new" ? "new" : `qty ${mk.from}→${mk.to}`}</span>}
                    </>);
                  })()}
                  <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
                </div>
                {cols.map((c, ci) => { const r = traceRowsOf(c.trace).find(x => x.label === lb); return (
                  <span key={ci} className={"px-2 py-1 text-[13px] text-center border-l border-t border-gray-200 whitespace-nowrap" + (ri % 2 ? " bg-gray-50" : "")}>{r ? <b className="text-gray-800">{r.value}</b> : <span className="text-gray-300">—</span>}</span>
                ); })}
              </div>
            ))}
            <div className="contents">
              <span className="px-2 py-1 bg-gray-50 text-[13px] text-gray-600 flex items-center gap-1.5" title={t.kind === "labours" ? `${poolLabourDeptLabel(dept)}'s own raw slice of each function's shared crew — not yet rounded; the day's "Today's N labours" line below rounds each department's own total UP to a whole person` : undefined}>
                {t.kind === "labours" ? `${poolLabourDeptLabel(dept)}'s share per function` : "Crew per function"}
                {/* <span>, not <button> — view-only toggle, must survive the ancestor disabled fieldset after actuals lock (see renderMpSchedule's own comment). */}
                <span role="button" tabIndex={0} onClick={() => setLaboursHow(p => ({ ...p, [labHowKey]: !p[labHowKey] }))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLaboursHow(p => ({ ...p, [labHowKey]: !p[labHowKey] })); } }}
                  className="text-[12px] font-semibold text-blue-600 hover:underline cursor-pointer select-none">{laboursHow[labHowKey] ? "hide" : "how?"}</span>
              </span>
              {cols.map((c, ci) => <span key={ci} className="px-2 py-1 bg-gray-50 text-[13px] text-center border-l border-gray-100 text-gray-900 font-semibold whitespace-nowrap">{t.kind === "labours" ? deptNeedForFn(c).toFixed(2) : c.result}</span>)}
            </div>
            {/* Fabric Bangali: how each function's masking feet become people - every zone's feet added up first, then ÷ the feet one
                person puts up, rounded up once (owner ask 2026-11-11) */}
            {t.kind === "fabricBangali" && (
              <div className="contents">
                <span className="px-2 py-1 text-[13px] text-gray-600 border-t border-gray-200">Masking</span>
                {cols.map((c, ci) => {
                  const tr = c.trace;
                  const rfts = (tr?.zones || []).filter(z => z.rft > 0).map(z => z.rft);
                  const per = Number(tr?.rftPerWorker) || 0;
                  return (
                    <span key={ci} className="px-2 py-1 text-[12.5px] text-center border-l border-t border-gray-200 text-gray-700 whitespace-nowrap tabular-nums">
                      {rfts.length && per > 0
                        ? <>{rfts.length > 1 ? `${rfts.join(" + ")} = ` : ""}{tr.rftTotal} ft → <b className="text-gray-900">{tr.rftLabour} {tr.rftLabour === 1 ? "person" : "people"}</b></>
                        : <span className="text-gray-300">—</span>}
                    </span>
                  );
                })}
              </div>
            )}
          </div>
          {t.kind !== "labours" && laboursHow[labHowKey] && (
            <div className="border-t px-2 py-1.5 text-[13px] text-gray-700 space-y-1">
              <div className="text-[12.5px] text-gray-500">Each function's crew comes from the rows above (Deal Check's rule for this crew type). The day keeps the busiest function's crew, since the same people cover every function that day.</div>
              {cols.map((c, ci) => {
                const tr = c.trace;
                // Fabric Bangali: canopy people per zone added up, plus every zone's wrap feet added up FIRST and divided by the ft one person wraps, rounded up once
                if (tr?.kind === "fabricBangali") {
                  const zs = tr.zones || [];
                  const tops = zs.filter(z => z.topLabour > 0).map(z => z.topLabour);
                  const rfts = zs.filter(z => z.rft > 0).map(z => z.rft);
                  const per = Number(tr.rftPerWorker) || 0;
                  return (
                    <div key={ci} className="space-y-0.5">
                      <div><b className="text-gray-900">{c.fn}</b> ({timeLabel(c)})</div>
                      <div className="pl-3">Canopy: {tops.length ? <>{tops.join(" + ")} = <b>{tr.topTotal}</b></> : <b>0</b>} {tr.topTotal === 1 ? "person" : "people"} <span className="text-gray-400">(each zone's top area from the range table)</span></div>
                      <div className="pl-3">Wrap: {rfts.length ? <>{rfts.join(" + ")} = {tr.rftTotal} ft</> : "0 ft"}{per > 0 && tr.rftTotal > 0 ? <> ÷ {per} ft per person = {(tr.rftTotal / per).toFixed(2)} → rounded up <b>{tr.rftLabour}</b></> : <> → <b>{tr.rftLabour || 0}</b></>} {tr.rftLabour === 1 ? "person" : "people"}</div>
                      <div className="pl-3">Crew = {tr.topTotal} + {tr.rftLabour || 0} = <b className="text-gray-900">{c.result}</b></div>
                    </div>
                  );
                }
                return <div key={ci}><b className="text-gray-900">{c.fn}</b> ({timeLabel(c)}): <b>{c.result}</b></div>;
              })}
              <div>Today = busiest function = <b className="text-gray-900">{Math.max(0, ...cols.map(c => Number(c.result) || 0))}</b></div>
            </div>
          )}
          {t.kind === "labours" && laboursHow[labHowKey] && (
            <div className="border-t px-2 py-1.5 text-[13px] text-gray-700 space-y-1.5">
              <div className="text-[12.5px] text-gray-500">How each row reads: <b className="text-gray-700">12 ÷ 40 = 0.30</b> — 12 of the item, one labourer handles 40, so it needs 0.30 of a labourer. <b className="text-gray-700">×46 → +1</b> — 46 of a heavy item add 1 extra labourer to the whole event's crew.</div>
              {cols.map((c, ci) => {
                const need = deptNeedForFn(c);
                const heavy = (c.trace?.heavyRows || []).filter(hr => poolLabourDept(subcatDept(hr.sub)) === dept);
                return (
                  <div key={ci}>
                    <b className="text-gray-900">{c.fn}</b>: {poolLabourDeptLabel(dept)}'s items add up to <b className="text-gray-900">{need.toFixed(2)}</b> labourer{need === 1 ? "" : "s"}.
                    {heavy.length > 0 && <> Heavy items ({heavy.map(hr => `${hr.sub} ×${hr.count} → +${hr.extra}`).join(", ")}) add to the whole event's crew, not to this share.</>}
                    {" "}The whole event needs <b>{c.result}</b> for {c.fn} (all departments).
                    {(() => {
                      // The rest of this function's pooled need, broken down by every other
                      // department using it — same usageRows, filtered to each dept in turn.
                      const others = otherDeptNeedsForFn(c);
                      if (!others.length) return null;
                      return (
                        <div className="text-gray-500">
                          Rest of {c.fn}'s heavy décor:{" "}
                          {others.map((o, i) => (
                            <span key={o.dept}>
                              {i > 0 ? " · " : ""}
                              <b className="text-gray-700">{poolLabourDeptLabel(o.dept)}</b> {o.need.toFixed(2)}
                            </span>
                          ))}
                        </div>
                      );
                    })()}
                    {(() => {
                      // How the situation multiplier applied to that whole-event crew, and what it did.
                      const sit = c.trace?.situational;
                      if (!sit) return null;
                      const over = (sit.parts || []).filter(p => Number(p.mult) > 1);
                      if (!(sit.mult > 1)) return <div className="text-gray-500">⚡ Situation multiplier: none applies{(sit.parts || []).length ? ` (${(sit.parts || []).map(p => p.label).join(", ")} — all ×1)` : ""}, so the crew stays {sit.after}.</div>;
                      return <div className="text-amber-700">⚡ Situation multiplier ×{Number(sit.mult).toFixed(2).replace(/\.?0+$/, "")} ({sit.winner}{over.length > 1 ? `, the biggest of ${over.map(p => `${p.label} ×${p.mult}`).join(" / ")} — they do not stack` : ""}{sit.capped ? `, capped at ×${sit.cap}` : ""}): crew {sit.before} × {Number(sit.mult).toFixed(2).replace(/\.?0+$/, "")} = {(sit.before * sit.mult).toFixed(2).replace(/\.?0+$/, "")} → rounded up to <b>{sit.after}</b>.</div>;
                    })()}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      );
    }
    // One column per function behind this day (Deal Check's trace.byFn), each cell that function's
    // own count ÷ batch = need for the row. A trace synced before byFn existed carries only the
    // busiest function's rows, shown as that one function's column.
    if (t.kind === "tier2" && Array.isArray(t.rows) && t.rows.length > 0) {
      // No byFn from Deal Check yet: a Flowerists day (perRow) is rebuilt here per function.
      const dayFns = !day ? [] : day.phase === "event" ? mpFns.filter(f => String(f?.date || "").slice(0, 10) === day.date) : day.phase === "minusOne" ? mpFns : [];
      const localByFn = (!Array.isArray(t.byFn) && t.perRow && dayFns.length > 1) ? dayFns.map(flowerTraceForFn) : null;
      const rawCols = Array.isArray(t.byFn) && t.byFn.length ? t.byFn : localByFn || [{ fn: drivenBy || "Function", rows: t.rows, result: t.result }];
      const { cols, timeLabel, shiftOf } = orderFnCols(rawCols, day);
      const t2HowKey = `t2|${crewType}|${day?.date || ""}`;
      const names = [];
      cols.forEach(c => (c.rows || []).forEach(r => { if (!names.includes(r.sub)) names.push(r.sub); }));
      const cellOf = (c, sub) => (c.rows || []).filter(r => r.sub === sub);
      return (
        <div className="mb-1.5 bg-white border rounded-lg overflow-x-auto">
          {/* One shared grid for header + rows (display:contents), so every column lines up. */}
          <div className={"grid " + (FN_GRID[cols.length] || FN_GRID[6])}>
            <div className="contents">
              <span className="px-2 pr-6 py-1 bg-gray-100 text-[13px] uppercase tracking-wide text-gray-500 font-semibold whitespace-nowrap">{t.perRow ? "Recipe / item" : "Sub-category"}</span>
              {cols.map((c, ci) => <span key={ci} className="px-2 py-1 bg-gray-100 text-center border-l border-gray-200 whitespace-nowrap"><span className="block text-[13px] uppercase tracking-wide text-gray-500 font-semibold">{c.fn}</span><span className={"block text-[12px] font-semibold normal-case " + (shiftOf(c) ? "text-blue-700" : "text-amber-600")}>{timeLabel(c)}</span></span>)}
            </div>
            {names.map((sub, ri) => (
              <div className="contents" key={ri}>
                <div className={"flex items-baseline gap-1.5 min-w-0 overflow-hidden px-2 py-1 text-[13px] text-gray-700 border-t border-gray-200" + (ri % 2 ? " bg-gray-50" : "")}>
                  <span className="truncate" title={sub}>{sub}</span>
                  <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
                </div>
                {cols.map((c, ci) => {
                  const rs = cellOf(c, sub);
                  return (
                    <span key={ci} className={"px-2 py-1 text-[13px] text-center border-l border-t border-gray-200 whitespace-nowrap" + (ri % 2 ? " bg-gray-50" : "")}>
                      {rs.length ? rs.map((r, k) => (
                        <span key={k} className={k ? "block" : ""}>
                          <b className="text-gray-800">{r.count}</b>
                          <span className="text-gray-400"> ÷{r.batch} = </span>
                          <b className="text-gray-900">{(Number(r.need) || 0).toFixed(2)}</b>
                        </span>
                      )) : <span className="text-gray-300">—</span>}
                    </span>
                  );
                })}
              </div>
            ))}
            <div className="contents">
              <span className="px-2 py-1 bg-gray-50 text-[13px] text-gray-600 flex items-center gap-1.5">Crew per function
                {/* <span>, not <button> — view-only toggle, must survive the ancestor disabled fieldset after actuals lock (see renderMpSchedule's own comment). */}
                <span role="button" tabIndex={0} onClick={() => setLaboursHow(p => ({ ...p, [t2HowKey]: !p[t2HowKey] }))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setLaboursHow(p => ({ ...p, [t2HowKey]: !p[t2HowKey] })); } }}
                  className="text-[12px] font-semibold text-blue-600 hover:underline cursor-pointer select-none">{laboursHow[t2HowKey] ? "hide" : "how?"}</span>
              </span>
              {/* Plain sum of the rows above (owner ask) — the rounding up to whole people is shown below. */}
              {cols.map((c, ci) => <span key={ci} className="px-2 py-1 bg-gray-50 text-[13px] text-center border-l border-gray-100 text-gray-900 font-semibold whitespace-nowrap tabular-nums">{((c.rows || []).reduce((acc, r) => acc + Math.round((Number(r.need) || 0) * 100), 0) / 100).toFixed(2)}</span>)}
            </div>
          </div>
          {/* Deal Check ceils ONCE over a function's summed need (traceOf / calcPpl), never each row —
              the old "Σ each ⌈need⌉" label described a rule nothing used. */}
          <div className="px-2 py-1 bg-gray-50 border-t text-[13px] text-right text-gray-600">
            {cols.length > 1 ? <>Today = busiest function = <b className="text-gray-900">{t.result}</b></> : <>⌈ Σ {(Number(t.need) || 0).toFixed(2)} ⌉{t.min > 0 ? <> · at least {t.min}</> : null} = <b className="text-gray-900">{t.result}</b></>}
          </div>
          {laboursHow[t2HowKey] && (
            <div className="border-t px-2 py-1.5 text-[13px] text-gray-700 space-y-1">
              <div className="text-[12.5px] text-gray-500">How each row reads: <b className="text-gray-700">34 ÷45 = 0.76</b> — 34 of the item, one person handles 45, so it needs 0.76 of a person. A function's rows are added up and rounded up once.</div>
              {cols.map((c, ci) => {
                const sum = Math.round((c.rows || []).reduce((acc, r) => acc + (Number(r.need) || 0), 0) * 100) / 100;
                return <div key={ci}><b className="text-gray-900">{c.fn}</b> ({timeLabel(c)}): rows add up to <b>{sum.toFixed(2)}</b> → rounded up = <b>{Math.ceil(sum)}</b>{t.min > 0 && Math.ceil(sum) < t.min ? <> → at least {t.min}</> : null}{Number(c.result) !== Math.max(Math.ceil(sum), t.min || 0) ? <> → <b>{c.result}</b> (date / venue factors)</> : null} = <b className="text-gray-900">{c.result}</b> crew</div>;
              })}
              {cols.length > 1 && <div>Today = busiest function = <b className="text-gray-900">{t.result}</b> — the same people cover every function that day.</div>}
            </div>
          )}
        </div>
      );
    }
    // A tier2 type (Carpenters, Painters, etc.) with NO matching items today still often shows crew
    // assigned — a configured minimum (e.g. "always keep at least 1 on-site whenever this booking has
    // this role at all") floors it above zero even with nothing to point to. Previously this whole box
    // just didn't render at all when rows was empty, so the crew count above sat there with no
    // explanation — looked like the system had assigned staff for no reason.
    if (t.kind === "tier2" && (!Array.isArray(t.rows) || t.rows.length === 0)) return (
      <div className="mb-1.5 text-[13px] text-gray-500">
        No matching items today{t.min > 0 ? <> — but at least <b className="text-gray-900">{t.min}</b> kept on-site whenever this role is needed anywhere in the booking.</> : "."}
      </div>
    );
    if (t.kind === "pillars") return (
      <div className="mb-1.5">
        {/* "→ range →" was the internal name for "more pillars means more hands, in steps" — a
            lookup table of thresholds, not a concept a dept head needs named. Just state the pillar
            count and the crew it calls for. */}
        <div className="text-[13px] text-gray-600">🏗️ <b className="text-gray-900">{t.total}</b> pillar{t.total === 1 ? "" : "s"} to put up → <b className="text-gray-900">{t.result}</b> Truss Labour needed</div>
        {Array.isArray(t.rows) && t.rows.length > 0 && renderMpNameValueRows(t.rows.map(r => ({ sub: r.sub, value: r.count, meta: r.shape ? [r.shape, r.dims, r.masking].filter(Boolean).join(" · ") : null })), "Pillars")}
      </div>
    );
    if (t.kind === "ratio") return <div className="mb-1.5 text-[13px] text-gray-600">📐 {t.num} {t.numLabel} ÷ {t.denomLabel} = <b>{t.result}</b></div>;
    if (t.kind === "range") return (
      <div className="mb-1.5">
        <div className="text-[13px] text-gray-600">📐 {t.value} {t.unit} → range → <b>{t.result}</b></div>
        {Array.isArray(t.rows) && t.rows.length > 0 && renderMpNameValueRows(t.rows.map(r => ({ sub: r.sub, value: r.sqft })), t.unit || "Qty", 2)}
      </div>
    );
    // Fabric Bangali crew is driven by each zone's own tent/truss structure — a big canopy top needs
    // its own crew, and every wall-masking (fabric only - truss batta is not Fabric Bangali work) adds
    // running feet that a team of workers covers together. Plain zone-by-zone list instead of the
    // config-type jargon ("full_box"/"half_box"/"u_only") the underlying calc uses — a head just
    // needs "this zone needs a canopy team" and "this many feet of wrap", not which truss shape.
    if (t.kind === "fabricBangali") return (
      <div className="mb-1.5">
        <div className="text-[13px] text-gray-600">🧵 <b className="text-gray-900">{t.result}</b> Fabric Bangali worker{t.result === 1 ? "" : "s"} needed this day</div>
        {Array.isArray(t.zones) && t.zones.length > 0 && (
          <div className="mt-1 bg-white border rounded-lg overflow-hidden">
            <div className="grid grid-cols-[1fr_auto_auto] gap-x-2">
              <div className="contents">
                <span className="px-2 py-1 bg-gray-100 text-[12px] uppercase tracking-wide text-gray-500 font-semibold">Zone</span>
                <span className="px-2 py-1 bg-gray-100 text-[12px] uppercase tracking-wide text-gray-500 font-semibold text-right whitespace-nowrap">Canopy team</span>
                <span className="px-2 py-1 bg-gray-100 text-[12px] uppercase tracking-wide text-gray-500 font-semibold text-right whitespace-nowrap">Wrap</span>
              </div>
              {t.zones.map((z, zi) => (
                <div className="contents" key={zi}>
                  <div className="min-w-0 overflow-hidden px-2 py-0.5">
                    <div className="flex items-baseline gap-1.5 text-[13px] text-gray-700">
                      <span className="truncate" title={z.zone}>{z.zone}</span>
                      <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
                    </div>
                    {/* The truss's own shape/size, and whether it's masked — same info a dept head
                        asked to see for Truss Labour's rows, needed here too since the same zone
                        structure drives this crew count. */}
                    {z.shape && <div className="text-[11px] text-gray-400 truncate">{[z.shape, z.dims, z.masking].filter(Boolean).join(" · ")}</div>}
                  </div>
                  <span className="px-2 py-0.5 text-[13px] text-gray-700 text-right whitespace-nowrap">{z.topLabour > 0 ? `${z.topLabour}` : "—"}</span>
                  <span className="px-2 py-0.5 text-[13px] text-gray-700 text-right whitespace-nowrap">{z.rft > 0 ? `${z.rft} ft` : "—"}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {/* The zone table above shows WHERE the canopy/wrap work is; this line is the actual sum
            that gets you to the headline number — without it, "canopy team 3" and "108 ft → 2
            workers" just sit there as two unconnected facts instead of visibly adding to the 5
            at the top. */}
        <div className="mt-1 text-[12.5px] text-gray-500">
          {t.topTotal > 0 && <>{t.topTotal} for the canopy{t.rftLabour > 0 ? " + " : ""}</>}
          {t.rftLabour > 0 && <>{t.rftLabour} to wrap {t.rftTotal} ft of fabric ({t.rftPerWorker} ft per worker)</>}
          {(t.topTotal > 0 || t.rftLabour > 0) && <> = <b className="text-gray-700">{t.result}</b> total</>}
        </div>
      </div>
    );
    // Plain-language, dept-head-facing version — no formulas (base/situational multiplier/floor
    // comparisons). Those numbers are real but meaningless to someone who isn't reading the code;
    // all a head needs is "this many people, because of these items". "Labours" is always the
    // SHARED, event-wide crew (never one department's own) — said explicitly, because the number
    // here otherwise reads like it's this department's own headcount, and the "X of Y" share line
    // right below it (outside this box) is the only place that actually says whose slice is whose.
    // Without "across today's whole event" spelled out, a department whose own share happened to
    // round to the same number as the total (small booking, high share) had no way to tell the two
    // apart at a glance.
    if (t.kind === "labours") {
      // Each heavy row belongs to whichever department its own sub-category routes to
      // (catToDept("Sofa") -> Furniture), POOLED (poolLabourDept) the same way the Labours headcount
      // itself is — see the matching filter and its own comment a little above (~line 2822). `t.result`
      // itself stays the whole event's shared headcount (unfiltered) — that number is genuinely
      // shared, only the "which items drove the heavy add-on" list is department-specific.
      const deptHeavyRows = Array.isArray(t.heavyRows) ? t.heavyRows.filter(hr => poolLabourDept(subcatDept(hr.sub)) === dept) : [];
      // Every ITEM (not just sub-category) behind the pooled usage floor — e.g. 10 "Roman Fibre
      // Pot Small" at 1-per-40 is 0.25 labour, which never shows up in deptHeavyRows above at all
      // (that's an independent per-sub-category floor; anything under its OWN perCount silently
      // rounds to 0 there) even though it's exactly what this pooled floor sums before ceiling
      // once. Same department filter, by name instead of by sub-category.
      const deptUsageRows = Array.isArray(t.usageRows) ? t.usageRows.filter(ur => usageDept(ur) === dept) : [];
      return (
      <div className="mb-1.5">
        <div className="rounded-lg bg-amber-50/70 ring-1 ring-amber-200/70 px-2.5 py-1.5 text-[13.5px] text-gray-700">
          <span aria-hidden="true" className="text-amber-500 mr-1">⚡</span>
          <b className="text-amber-700">{t.result} labourer{t.result === 1 ? "" : "s"}</b> needed across today's whole event (shared by every department)
        </div>
        {deptHeavyRows.length > 0 && (
          <div className="mt-1">
            <div className="text-[12.5px] text-gray-500">Extra hands needed for {dept}'s own items:</div>
            <div className="mt-0.5 bg-white border rounded-lg overflow-hidden divide-y divide-gray-100">
              {deptHeavyRows.map((hr, hi) => (
                <div key={hi} className="flex items-center justify-between px-2 py-1 text-[13px] text-gray-700">
                  <span className="truncate">{hr.sub} <span className="text-gray-400">× {hr.count}</span></span>
                  <span className="font-semibold shrink-0">+{hr.extra}</span>
                </div>
              ))}
            </div>
          </div>
        )}
        {t.venueMin > 0 && <div className="mt-1 text-[12.5px] text-gray-500">+ {t.venueMin} minimum crew this venue always requires</div>}
        {/* Every item (not just sub-category) behind the pooled usage floor — shown whenever this
            department has any, whether or not that pooled floor ended up being the binding reason
            for today's count (usageFloor set <=> it was; otherwise this is still real, informative
            usage that just didn't happen to be the larger of the two candidate numbers). Used to be
            a single vague sentence with no itemization at all. */}
        {deptUsageRows.length > 0 && (
          <div className="mt-1">
            <div className="text-[12.5px] text-gray-500">{t.usageFloor != null ? "Rounded up to cover today's overall décor workload — " : ""}{dept}'s own item usage:</div>
            <div className="mt-0.5 bg-white border rounded-lg overflow-hidden divide-y divide-gray-100">
              {deptUsageRows.map((ur, ui) => (
                <div key={ui} className="flex items-center justify-between px-2 py-1 text-[13px] text-gray-700">
                  <span className="truncate">{ur.name}</span>
                  <span className="font-semibold shrink-0 tabular-nums">{ur.qty} ÷ {ur.per} = {ur.need.toFixed(2)}</span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
      );
    }
    if (t.kind === "fixed") return <div className="mb-1.5 text-[13px] text-gray-600">📐 {t.note} = <b>{t.result}</b>{" "}(before split)</div>;
    return null;
  };
  // Day-wise plan (which days × crew × which dihari shift windows) — mirrors Deal Check's day/timing
  // breakdown, but editable here: the dept head can change crew per day AND toggle each day's shifts.
  const renderMpSchedule = (r) => {
    const sch = r && r.schedule;
    if (!Array.isArray(sch) || !sch.length) return null;
    const editable = dayWise(r);
    const winDefs = (dihari[r.type] && Array.isArray(dihari[r.type].windows)) ? dihari[r.type].windows : [];
    const totalDihari = sch.reduce((s, d) => s + mpDayDihari(r, d, mpDay, mpWin, mpWinCount), 0);
    // ONE line per day: [how] [day] [per-shift crew …] ··· [crew × shifts]. It was two lines a day —
    // the day and its crew on top, the shifts on their own row underneath — which doubled the height
    // and left most of both rows empty. The long cumulative-max rule moved into the ⓘ tooltip.
    const phaseCls = (d) => d.phase === "dismantle" ? "bg-violet-50 text-violet-700" : d.phase === "minusOne" ? "bg-amber-50 text-amber-700" : d.phase === "gap" ? "bg-gray-100 text-gray-500" : "bg-blue-50 text-blue-800";
    return (
      <div className="mt-2 bg-white rounded-xl ring-1 ring-gray-200 text-[13.5px] text-gray-600 overflow-hidden">
        {/* wraps on a phone (title + rule on one line, dihari and the total under them); the caption is desktop-only */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2 bg-gray-50/80 border-b border-gray-100">
          <span className="text-[14px] font-semibold text-gray-900">📅 Day-wise plan</span>
          <span className="hidden sm:inline text-[12.5px] text-gray-400 truncate">crew × dihari shifts{editable ? " · editable" : ""}</span>
          <span className="shrink-0 cursor-help text-[12.5px] text-blue-500" title={"Cumulative-max rule: crew only scales UP across the booking — each day holds the max of its own need and any busier earlier day (it never drops mid-event). Open a day's \"how\" to see its own requirement; edit any day if you disagree."}>ⓘ rule</span>
          <span className="ml-auto shrink-0 flex items-center gap-1.5">
            <span className="rounded-md bg-white ring-1 ring-gray-200 px-2 py-0.5 font-semibold text-gray-800">{Math.round(totalDihari)} dihari</span>
            <span className="rounded-md bg-gray-900 px-2 py-0.5 font-bold text-white tabular-nums">{fmt(lineCost(r))}</span>
          </span>
        </div>
        <div className="divide-y divide-gray-100">
        {sch.map((d, i) => {
          const ov = editable && dayOv(r, d);
          const ids = orderWinIds(effWinIds(r, d), winDefs, d.date);
          const shifts = effWin(r, d);
          const dayKey = `${r.type}|${d.date}`;
          const howOpen = !!mpDayHow[dayKey];
          const hasShare = r.shared && d.share != null;
          // Table layout for a shared-crew day: a Labours day with no per-function trace, or a
          // dismantle / gap / −1 setup day (no trace of its own) that still carries a share.
          const useLabTable = (d.trace?.kind === "labours" && !(Array.isArray(d.trace.byFn) && d.trace.byFn.length)) || (!d.trace && hasShare);
          // A head setting different crew PER SHIFT (mpWinCount, the "+ dihari" inputs above) means
          // there is no longer one single day-level crew count the "crew × shifts" caption below can
          // multiply out to — each shift already carries its own number. winOverridden gates both
          // that caption and the share hint, which are otherwise still accurate for the common case
          // (uniform crew across every shift that day).
          const winOverridden = !!(mpWinCount[r.type] && mpWinCount[r.type][d.date] && Object.keys(mpWinCount[r.type][d.date]).length);
          const dayDihariReal = mpDayDihari(r, d, mpDay, mpWin, mpWinCount);
          // The crew figure is rounded for display (you can't book "0.6 of a person"), but the day's
          // TOTAL dihari is summed from the unrounded fractional share so the line's cost stays
          // reconciled to the rupee. This hint surfaces that fraction so "1 crew × 2" and "1 crew × 1"
          // don't look like they should add to 3 when the real total is 2. Suppressed once the head
          // has typed an explicit override (ov), or set per-shift crew directly (winOverridden) —
          // either way raw and shown already match, or the day-level share no longer applies at all.
          const rawShare = (hasShare && !winOverridden) ? effDay(r, d) : null;
          const shareHint = rawShare != null && Math.abs(rawShare - showDay(r, d)) >= 0.05 ? rawShare.toFixed(2) : null;
          const hasWin = winDefs.length > 0 && (Array.isArray(d.windowIds) || (mpWin[r.type] && mpWin[r.type][d.date] != null));
          return (
            <div key={i} className="px-3 py-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                {/* A <span>, not a <button> — purely a view toggle (no edit), so it must stay clickable
                    even when the surrounding `<fieldset disabled={lock.locked}>` (below) locks every
                    real form control after an event's actuals lock engages. A <button> nested inside a
                    disabled fieldset is unconditionally disabled by the HTML spec regardless of its own
                    props, which silently killed this arrow (and every other crew type's) for any event
                    past its actuals-lock date — owner report 2026-11-10. */}
                <span role="button" tabIndex={0} onClick={() => setMpDayHow(o => ({ ...o, [dayKey]: !o[dayKey] }))}
                  onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMpDayHow(o => ({ ...o, [dayKey]: !o[dayKey] })); } }}
                  title="How this day's crew was calculated"
                  className={"shrink-0 w-6 h-6 rounded text-[11.5px] leading-none flex items-center justify-center transition-colors cursor-pointer select-none " + (howOpen ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-500 hover:bg-blue-50 hover:text-blue-600")}>{howOpen ? "▾" : "▸"}</span>
                <span className={"shrink-0 w-32 rounded-md px-2 py-0.5 text-[13px] font-semibold text-center " + phaseCls(d)}>{phaseLbl(d)}</span>
                {/* Per-dihari (per-shift) crew — a head can hold different crew per shift (e.g. 6 day,
                    3 evening). Same mpWinCount data + cost model as the on-site editor → synced. */}
                {hasWin && editable && (
                  <span className="flex flex-wrap items-center gap-1.5 min-w-0">
                    {ids.map((id, si) => { const wd = winDefs.find(w => w.id === id); const lbl = wd ? wd.label : `dihari ${si + 1}`;
                      const splitKey = `${r.type}|${d.date}|${id}`; const sp = effSplit(r, d, id); return (
                      <span key={id} className="inline-flex items-center gap-1 rounded-md bg-gray-50 ring-1 ring-gray-200 pl-1.5 pr-0.5 py-0.5">
                        <span className="text-[12.5px] text-gray-500 whitespace-nowrap">{lbl}</span>
                        <input type="number" min="0" value={effShift(r, d, id)} onChange={e => setShiftCount(r.type, d.date, id, e.target.value, ids)} disabled={!canEditPlanning || lock.locked} className="w-11 rounded bg-white ring-1 ring-gray-200 px-1 py-0 text-[13.5px] font-semibold text-center text-gray-900 disabled:opacity-50 disabled:cursor-not-allowed" />
                        {/* opening the split on a shift nobody split puts the whole shift in-house (owner 2026-12-30: "by default inhouse mai jana
                            chaiye abhi vendor mai chla jata h split daba ke") - saved, so the boxes and the cost agree; "unsplit" takes it back */}
                        <button onClick={() => { if (!splitOpen[splitKey] && !sp.saved && canEditCrew && !lock.locked) setSplit(r.type, d.date, id, { vendor: 0 }); setSplitOpen(o => ({ ...o, [splitKey]: !o[splitKey] })); }}
                          title={sp.saved ? `${sp.inHouse} in-house · ${sp.vendor} vendor${sp.vendor > 0 && sp.vendorName ? ` (${sp.vendorName})` : ""} — click to edit` : "Split this shift's crew between in-house staff and a vendor"}
                          className={"text-[10.5px] font-semibold rounded px-1 py-0 leading-none whitespace-nowrap " + (splitOpen[splitKey] ? "bg-indigo-600 text-white" : sp.saved ? "bg-indigo-100 text-indigo-700" : "text-gray-300 hover:text-indigo-500")}>
                          {sp.vendor > 0 ? `${sp.vendor}v` : sp.saved ? "in-house" : "split"}
                        </button>
                        {ids.length > 1 && <button onClick={() => removeDihari(r.type, d.date, id, ids)} className="w-4 h-4 rounded text-gray-300 hover:text-red-500 text-[13.5px] leading-none" title="remove this dihari">×</button>}
                      </span>
                    ); })}
                    <button onClick={() => addDihari(r, d.date, ids)} className="text-[12.5px] font-semibold text-blue-600 hover:bg-blue-50 rounded-md px-1.5 py-0.5" title="Add another dihari (shift) this day">+ dihari</button>
                    {dayHasEdits(r.type, d.date) && <button onClick={() => resetMpDay(r.type, d.date)} disabled={!canEditCrew || lock.locked} className="text-[12.5px] font-semibold text-amber-600 hover:bg-amber-50 rounded-md px-1.5 py-0.5 disabled:opacity-50" title={lock.locked ? "Actuals are locked for this event" : "Undo this day's hand edits (shifts, per-shift crew, day crew) and go back to the system plan"}>↺ reset</button>}
                    {/* In-house/vendor split editor — only the vendor count is ever stored (effSplit's own
                        comment, lib/ims/deptCrew.js); in-house is always (shift total − vendor), so editing
                        the "In-house" box here just computes and stores the complementary vendor number. */}
                    {/* One shared datalist per department, not per open split panel — several of this
                        day's dihari splits can be open at once, and duplicate DOM ids would be invalid. */}
                    <datalist id={`ops-vendor-list-${dept}`}>
                      {opsVendors.map(v => <option key={v.id} value={v.name} />)}
                    </datalist>
                    {ids.filter(id => splitOpen[`${r.type}|${d.date}|${id}`]).map(id => {
                      const wd = winDefs.find(w => w.id === id); const lbl = wd ? wd.label : "this shift";
                      // a shift nobody split yet is all vendor crew in the cost, so its boxes start at In-house 0 / Vendor = the shift
                      // (they read "In-house 12 · Vendor 0" before, the opposite of how it is costed - owner check 2026-12-30)
                      const sp0 = effSplit(r, d, id); const splitKey = `${r.type}|${d.date}|${id}`;
                      const spBase = sp0.saved ? sp0 : { ...sp0, inHouse: 0, vendor: sp0.total };
                      const draft = splitDraft[splitKey];
                      const sp = draft != null ? { ...spBase, vendor: Math.min(spBase.total, draft), inHouse: spBase.total - Math.min(spBase.total, draft) } : spBase;
                      const named = !!String(sp.vendorName || "").trim();
                      // "02" / "00" left in a box after clearing it and typing (the number is the same, so React keeps the text) - trimmed here
                      const noLeadZero = (e) => { const s = e.target.value.replace(/^0+(?=\d)/, ""); if (s !== e.target.value) e.target.value = s; };
                      const dropDraft = () => setSplitDraft(o => { const n = { ...o }; delete n[splitKey]; return n; });
                      // vendor heads need a vendor: without a name they wait here (the shift stays all in-house in the data and the cost)
                      const putVendor = (raw) => {
                        const v = Math.max(0, Math.min(sp.total, Number(raw) || 0));
                        if (v > 0 && !named) {
                          setSplitDraft(o => ({ ...o, [splitKey]: v }));
                          if (!sp0.saved || sp0.vendor !== 0) setSplit(r.type, d.date, id, { vendor: 0, vendorName: "", vendorId: null });
                          return;
                        }
                        dropDraft();
                        setSplit(r.type, d.date, id, { vendor: v, vendorName: sp.vendorName, vendorId: sp.vendorId });
                      };
                      return (
                        <span key={"split-" + id} className="basis-full flex flex-wrap items-center gap-2 mt-1 p-2 rounded-md bg-indigo-50/60 ring-1 ring-indigo-100">
                          <span className="text-[12px] font-semibold text-indigo-700 whitespace-nowrap">Split {lbl} ({sp.total}):</span>
                          <span className="inline-flex items-center gap-1 text-[12px] text-gray-600">
                            In-house
                            <input type="number" min="0" max={sp.total} value={sp.inHouse} disabled={!canEditCrew || lock.locked}
                              onFocus={e => e.target.select()} onChange={e => { noLeadZero(e); putVendor(sp.total - (Number(e.target.value) || 0)); }}
                              className="w-11 rounded bg-white ring-1 ring-gray-200 px-1 py-0 text-[13px] font-semibold text-center text-gray-900 disabled:opacity-50" />
                          </span>
                          <span className="inline-flex items-center gap-1 text-[12px] text-gray-600">
                            Vendor
                            <input type="number" min="0" max={sp.total} value={sp.vendor} disabled={!canEditCrew || lock.locked}
                              onFocus={e => e.target.select()} onChange={e => { noLeadZero(e); putVendor(e.target.value); }}
                              className="w-11 rounded bg-white ring-1 ring-gray-200 px-1 py-0 text-[13px] font-semibold text-center text-gray-900 disabled:opacity-50" />
                          </span>
                          {sp.vendor > 0 && (
                            <>
                              <input type="text" list={`ops-vendor-list-${dept}`} placeholder="Vendor name (required)" value={sp.vendorName} disabled={!canEditCrew || lock.locked}
                                required aria-invalid={!named} aria-label="Vendor name (required)"
                                onChange={e => {
                                  const name = e.target.value;
                                  // no name, no vendor heads saved: they go back to waiting for one
                                  if (!name.trim()) { setSplitDraft(o => ({ ...o, [splitKey]: sp.vendor })); setSplit(r.type, d.date, id, { vendor: 0, vendorName: "", vendorId: null }); return; }
                                  dropDraft();
                                  // A name matching an Ops vendor carries its id along; typing anything
                                  // else (a vendor Ops doesn't have yet, or a correction) clears vendorId
                                  // rather than keeping a stale one — id-matching against logged expenses
                                  // is name-only on Ops' side today anyway (see opsVendors.js), so this
                                  // doesn't lose anything real, just avoids a wrong id surviving a rename.
                                  const match = opsVendors.find(v => v.name === name);
                                  setSplit(r.type, d.date, id, { vendor: sp.vendor, vendorName: name, vendorId: match ? match.id : null });
                                }}
                                title={opsVendors.length ? "Pick from Ops' vendor list, or type a name Ops doesn't have yet" : "Free-text — Ops vendor list unavailable right now"}
                                className={"flex-1 min-w-[120px] rounded bg-white px-2 py-0.5 text-[12.5px] text-gray-900 disabled:opacity-50 " + (named ? "ring-1 ring-gray-200" : "ring-2 ring-rose-400 placeholder:text-rose-400")} />
                              {!named && <span role="alert" className="text-[11.5px] font-semibold text-rose-600 whitespace-nowrap">Pick the vendor - {sp.vendor} vendor not saved yet</span>}
                              <datalist id={`ops-vendor-list-${dept}`}>
                                {opsVendors.map(v => <option key={v.id} value={v.name} />)}
                              </datalist>
                            </>
                          )}
                          {(() => {
                            // the rates this split is priced at (Labour Rates, owner 2026-12-30); no rate in the table = the crew's own rate
                            const sr = splitRates(r, d, id);
                            const tip = (set) => set ? "From IMS Admin → Settings → Labour Rates" : "No rate in Labour Rates - the crew's own rate";
                            // a shift nobody split yet is costed as vendor crew at the crew's own rate - say so, not the in-house rate
                            if (!sp.saved) return <span className="text-[11.5px] text-gray-500 tabular-nums">Not split yet - costed as vendor crew at {fmt(Number(r.rate) || 0)}/dihari</span>;
                            return (
                              <span className="inline-flex flex-wrap items-center gap-x-2 text-[11.5px] text-gray-500 tabular-nums">
                                <span title={tip(sr.inHouseSet)}>In-house {fmt(sr.inHouse)}/dihari{sr.inHouseSet ? "" : "*"}</span>
                                {sp.vendor > 0 && <span title={sr.vendorFrom ? `Not in the ${r.type} table - their rate from the ${sr.vendorFrom} table in Labour Rates` : tip(sr.vendorSet)}>Vendor {fmt(sr.vendor)}/dihari{sr.vendorSet ? "" : "*"}{sr.vendorFrom ? ` (${sr.vendorFrom} rate)` : ""}</span>}
                              </span>
                            );
                          })()}
                          <span className="ml-auto inline-flex items-center gap-3">
                            {sp.saved && canEditCrew && !lock.locked && (
                              <button onClick={() => { dropDraft(); setSplit(r.type, d.date, id, { clear: true }); }} title="Back to not split - costed as vendor crew at the crew's own rate"
                                className="text-[11px] text-gray-400 hover:text-rose-600">unsplit</button>
                            )}
                            <button onClick={() => setSplitOpen(o => ({ ...o, [splitKey]: false }))} className="text-[11px] text-gray-400 hover:text-gray-600">done</button>
                          </span>
                        </span>
                      );
                    })}
                  </span>
                )}
                {hasWin && !editable && (
                  <span className="flex flex-wrap gap-1">
                    {orderWinIds(winDefs.map(w => w.id), winDefs, d.date).map(id => winDefs.find(w => w.id === id)).map(w => { const on = ids.includes(w.id); return <span key={w.id} className={"px-1.5 py-0.5 rounded-full border text-[12.5px] " + (on ? "border-emerald-300 bg-emerald-50 text-emerald-600" : "border-gray-100 text-gray-300")}>{on ? "✓ " : ""}{w.label}{on ? ` ${effShift(r, d, w.id)}` : ""}</span>; })}
                  </span>
                )}
                <span className="ml-auto shrink-0 flex items-center gap-1.5 text-[13px] text-gray-500">
                  {shareHint && <span className="text-[12px] text-gray-400" title="This day's exact fractional crew share, before rounding for display — the total is summed from this, not from the rounded number.">{shareHint} share ·</span>}
                  {editable
                    ? <input type="number" min="0" value={showDay(r, d)} onChange={e => setMpDay(r.type, d.date, e.target.value)} disabled={!canEditCrew || lock.locked}
                        title={lock.locked ? "Actuals are locked for this event" : canEditCrew ? "Crew this day" : "Requires Planning edit access"}
                        className={"w-12 rounded-md ring-1 px-1 py-0.5 text-[14px] font-semibold text-center text-gray-900 " + (ov ? "ring-amber-400 bg-amber-50" : "ring-gray-200 bg-white") + ((canEditCrew && !lock.locked) ? "" : " opacity-50 cursor-not-allowed")} />
                    : <b className="text-[14px] text-gray-900">{d.count}</b>}
                  {winOverridden
                    ? <span className="whitespace-nowrap" title="Per-shift crew counts differ this day, so the total is the sum of each shift's own count, not crew × shifts.">= <b className="text-gray-800">{Math.round(dayDihariReal)}</b> dihari</span>
                    : <span className="whitespace-nowrap">crew × <b className="text-gray-800">{shifts}</b></span>}
                </span>
              </div>
              {howOpen && useLabTable && (
                <div className="mt-1.5 ml-7 bg-slate-50 ring-1 ring-slate-200 rounded-lg p-2">
                  {renderLaboursDayTable(r, d, hasShare)}
                </div>
              )}
              {howOpen && !useLabTable && (
                <div className="mt-1.5 ml-7 bg-slate-50 ring-1 ring-slate-200 rounded-lg p-2">
                  {d.trace ? renderMpTrace(d.trace, d.drivenBy, d, r.type)
                    : <div className="text-[13px] text-gray-500">{d.phase === "minusOne" ? "⏮️ −1 setup — full crew staged early (peak of all functions)." : d.phase === "dismantle" ? "🧹 dismantle day — crew carried from the event." : "⏸️ gap day — crew carried from the previous day."}</div>}
                  {/* Plain per-department headcount for today's shared crew — just "Dept: N" for
                      every department drawing on it, nothing about percentages or fractional shares
                      (those read as confusing and nobody using this screen needed the "why", just
                      the "how many"). d.shareAbsByDept carries every department's own RAW (un-ceiled)
                      need that day; every department except Floral never appears on its own since its
                      share is already folded into Structure's (poolLabourDept), so only Structure or
                      Floral shows up here.
                      Each department's own number rounds UP independently (owner ask, 2026-10-30: a
                      department with real, nonzero work — even 0.43 of a labourer — needs a WHOLE
                      person on site, not zero) rather than the largest-remainder split tried first,
                      which hid a small-but-real department (Floral at 0.43) behind a 0 so the figures
                      would add up to the day's total. The total shown is now the SUM of these rounded-
                      up department counts instead — it can run higher than the day's own planned crew
                      (one department's rounding-up can legitimately mean one more body than the system
                      plan assumed), and that is the correct, honest number now, not a mismatch to fix.
                      This reads d.shareAbsByDept (each dept's own raw number) directly, NOT a fraction
                      multiplied back out by a day total — multiplying d.shareByDept's FRACTION (built
                      from the day's raw, pre-ceil total) by d.trace.result (which is now itself a SUM
                      of independently-ceiled department counts, always ≥ the raw total) over-counted:
                      a department whose own raw need rounds to 1 (e.g. 0.82) could cross another
                      integer boundary purely because the total it was being rescaled against had
                      already been inflated by every OTHER department's own rounding up. */}
                  {hasShare && (d.shareAbsByDept || d.shareByDept) && (() => {
                    // Carried-forward days (dismantle / gap / minusOne) never get a fresh
                    // shareAbsByDept of their own (no new element usage that day) — only an event day
                    // computes one. There, fall back to the last known fraction scaled by the crew
                    // actually kept that day (d.count), same as before this fix.
                    const abs = d.shareAbsByDept;
                    const base = Number(d.trace?.result ?? d.count) || 0;
                    const raw = DEPTS
                      .filter((d2) => poolLabourDept(d2) === d2)
                      .map((d2) => ({ dept: d2, raw: abs ? (Number(abs[d2]) || 0) : (Number(d.shareByDept?.[d2]) || 0) * base }));
                    // The head changed this day's crew (the day box, or per-shift counts): the line follows that crew, split by the
                    // plan's proportions (lib/ims/crewSplit) - it kept showing the plan's own numbers whatever was typed. Per-shift
                    // counts: the most people on site in any one shift. Untouched days keep the plan's own rounded-up split.
                    const edited = dayOv(r, d) || winOverridden;
                    const setCrew = winOverridden ? Math.max(0, ...ids.map((id) => Number(effShift(r, d, id)) || 0)) : showDay(r, d);
                    const entries = edited
                      ? splitCrewByDept(raw, setCrew)
                      : raw.map((x) => ({ dept: x.dept, count: Math.ceil(x.raw) })).filter((x) => x.count > 0).sort((a, b) => b.count - a.count);
                    // Crew set to 0 for the day: still said, so the line does not just vanish (it did - 0 people split to nothing).
                    if (edited && !entries.length && raw.some((x) => x.raw > 0)) return (
                      <div className="mt-1 text-[13px] text-gray-600">Today's 0 {r.type.toLowerCase()} — no crew set for this day</div>
                    );
                    if (!entries.length) return null;
                    const total = entries.reduce((s, e) => s + e.count, 0);
                    return (
                      <div className="mt-1 text-[13px] text-gray-600">
                        Today's {total} {r.type.toLowerCase()}:{" "}
                        {entries.map((o, i) => (
                          <span key={o.dept}>
                            {i > 0 ? " · " : ""}
                            <b className={o.dept === dept ? "text-gray-900" : "text-gray-700"}>{poolLabourDeptLabel(o.dept)}</b> {o.count}
                          </span>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          );
        })}
        </div>
      </div>
    );
  };

  // ── DEPARTMENT REPORT → PDF ──
  // A single-department book reads everything this tab knows about ONE department on ONE event:
  // the blocked inventory, the crew, the trucks, the dismantle routing, and (for Fabric) the
  // requirement against stock. Scoped exactly like the page it is exported from — `dept` and
  // `sel` are what the whole tab is filtered by.
  //
  // opts.combined: ONE book for the whole event — every zone page carries every department's
  // items (each tagged with its department), instead of one book per department back to back.
  // Department-only sections (loading, transport, dismantle, fabric, kits, production lists) are
  // left out of it: they describe one department's stock and would mislead in a combined book.
  //
  // The actual HTML template (buildDeptBookHtml) and PDF renderer (renderDeptBook) live in
  // lib/ims/deptBookHtml.js / deptBookPdf.js — shared with the Site Supervisor page's own
  // "Download PDF (all departments)" button, which needs the exact same combined book without a
  // second copy of ~2000 lines of template logic. `buildHtml` is this tab's own thin wrapper:
  // everything it reads is already a local of this component (no ctx field here is new data).
  // A shared book (opts.depts - Fabric & Tenting): every one of its departments' blocked lists, dismantle moves and the fabric
  // requirement, whichever of those tabs it was downloaded from, so the two tabs give the very same file.
  const sharedBookData = (ds) => {
    const grouped = [], flat = [], moves = [];
    ds.forEach(d => {
      const g = (d === dept ? blockedItemsGrouped : blockedGroupedOf(d, swapInfoOf(d))).map(x => ({ ...x, id: d + ":" + x.id }));
      grouped.push(...g);
      flat.push(...blockedFlatOf(g, d));
      moves.push(...(d === dept ? movements : (Array.isArray(sel?.deptOps?.[d]?.movements) ? sel.deptOps[d].movements : [])));
    });
    return { blockedItemsGrouped: grouped, blockedItems: flat, movements: moves, fabricReqRows: ds.includes("Fabric") ? fabricReqRowsOf() : [] };
  };
  const buildHtml = (zoneLabels, zoneAdminOrder, logos, opts) => buildDeptBookHtml({
    dept, sel, inventory, blocks, settings, trussInv, catToDept, authUser,
    flowerPatterns, mandiCatalogue, floralModeBySub, fvSettings, trVenues,
    blockedItemsGrouped, blockedItems, trucks, movements, fabricReqRows,
    ...(!opts?.combined && Array.isArray(opts?.depts) && opts.depts.length > 1 ? sharedBookData(opts.depts) : null),
    trussPlanOf, fabricEntriesOf, fabricPalettesOf, carpetPlanOf, elementPlanOf, zoneLabelFor,
    zoneAdminOrder, dealCheckMode: !!pdfAllCarpetsRef.current,
    // "Prepared by" is always the salesperson who sold the deal (deptBookHtml reads sel.salesperson) - this is only the fallback
    // for an order with none recorded: the dept plan's last editor, else (combined book) the exporting user.
    preparedBy: opts?.combined ? null : (deptData.updatedBy || null),
    // the supervisors fixed at this event's venue(s) (Admin → Supervisors) - on the cover with their number (owner ask 2026-11-18)
    // the PDF cover's "Site supervisor": the venue's fixed ones and the ones added on the event
    siteSupervisors: (() => { const added = addedSupervisorsOf(sel); const ids = new Set(added.map((s) => s.id)); return [...venueSupervisorsOf(sel).filter((s) => !ids.has(s.id)), ...added.map((s) => supervisors.find((r) => r.id === s.id) || s)]; })(),
  }, zoneLabels, logos, opts);

  // ── THE DOWNLOAD ──
  // Renders the report offscreen (its own iframe per department pass), turns it into an A4 PDF and
  // saves it, paginated block by block — see lib/ims/deptBookPdf.js's renderDeptBook for exactly
  // how; this is just the gate in front of it plus the React state (exporting/deckView/...) around
  // it. { view: true } shows the finished PDF in the viewer below instead of saving it.
  const exportPdf = async (depts, { view = false, cacheKey = "", gate = true, combined, onFile = null } = {}) => {
    if (exporting) return;
    // `combined` lets a caller force the "all departments" book even when `depts` happens to hold
    // just one name — an event with work in only ONE department still means "the all-departments
    // book" when that is what was asked for (the 📚 All-departments button, the Deal Check auto-
    // build), not "the currently open dept tab's book": `depts.length > 1` alone can't tell those
    // apart, and conflating them built the open tab's content under that one department's filename
    // whenever it happened to differ from the department actually asked for.
    const multi = combined != null ? combined : depts.length > 1;
    // Fabric and Tenting share ONE book (owner ask 2026-11-11): either one's PDF is the "Fabric & Tenting" book, the same file from both tabs.
    const shared = !multi && depts.length === 1 ? (SHARED_BOOKS.find(g => g.includes(depts[0])) || null) : null;
    const inThisBook = shared || depts;
    // ── NO PDF UNTIL EVERY CARPET FLOOR AND EVERY OVERLAY / CUSHION COVER WITH CHOICES HAS ITS DESIGN ──
    // Carpet is Tenting's work, and overlays and cushion covers are Fabric's. The book that carries a decision (Tenting's, Fabric's, and the
    // all-departments book) tells the crew which design goes where: an unmade decision has nothing to print, so those PDFs are refused until
    // it is made. Every other department's PDF is not held up. What is missing is named so it can be fixed in the plan.
    // The PDF started from Deal Check (it lists what sales asked for) and the viewer refreshing itself are not held up by this.
    // Carpet is NOT held up here any more (owner ask 2026-11-19: "ye carpet selection wala gate deal check pe hoga, yahan nahi"): the carpet
    // choice is made and checked in Deal Check, so an IMS download never stops on it - the book's carpet card shows what sales picked,
    // or says no carpet was picked. The overlay / cushion cover decision below still holds the Fabric and all-departments books.
    const needCarpets = false;
    const needItems = multi || inThisBook.includes("Fabric");
    if (gate && !pdfAllCarpetsRef.current && (needCarpets || needItems)) {
      // Something whose function date has already passed has nothing left to plan, so history can always be downloaded.
      const today = new Date().toLocaleDateString("en-CA"); // local YYYY-MM-DD
      const open = (r) => r.status !== "decided" && !(r.date && r.date < today);
      const carpetLeft = needCarpets ? carpetPlanOf().rows.filter(open) : [];
      const itemsLeft = needItems ? elementPlanOf().rows.filter(open) : [];
      if (carpetLeft.length || itemsLeft.length) {
        if (carpetGateOpenRef.current) return false; // the message is already up (a double click)
        carpetGateOpenRef.current = true;
        const when = (d) => { try { return d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : ""; } catch { return d || ""; } };
        const listOf = (rows, label, tail) => {
          const lines = rows.slice(0, 8).map(r => `• ${label(r)}${[r.fnLabel, when(r.date)].filter(Boolean).length ? " — " + [r.fnLabel, when(r.date)].filter(Boolean).join(" · ") : ""}${tail(r)}`);
          if (rows.length > 8) lines.push(`…and ${rows.length - 8} more`);
          return lines.join("\n");
        };
        const carpetLines = listOf(carpetLeft, r => r.zoneName, r => (r.status === "none" ? " (sales picked no carpet)" : ""));
        const itemLines = listOf(itemsLeft, r => `${r.zoneName} · ${r.name}`, r => (r.status === "short" ? " (none of the choices covers it)" : ""));
        // The site's own dialog (not the browser's alert): says what is missing and takes them straight to the plan.
        // Someone who cannot open that department is told who to ask, not sent to a panel they cannot reach.
        // a Site-Supervisor-view-only person has no plans to make: the message tells them who to ask instead of sending them there
        const canCarpet = !onsiteOnly && (dept === "Tenting" || deptOptions.includes("Tenting"));
        const canItems = !onsiteOnly && (dept === "Fabric" || deptOptions.includes("Fabric"));
        const goCarpet = carpetLeft.length > 0 && canCarpet;
        const goItems = !goCarpet && itemsLeft.length > 0 && canItems;
        const carpetHow = canCarpet ? "Pick a carpet for each in Tenting → Carpet plan (if no stock carpet can be used, choose \"Arrange separately\")" : "Ask the Tenting head to choose them in Planning → Tenting → Carpet plan";
        const itemHow = canItems ? "Pick a design for each in Fabric → Fabric plan (if none in stock can be used, choose \"Arrange separately\")" : "Ask the Fabric head to choose them in Planning → Fabric → Fabric plan";
        let title, body;
        if (carpetLeft.length && itemsLeft.length) {
          title = "Choices not made";
          body = `The PDF was not made. These still need deciding:\n\nCarpet:\n${carpetLines}\n\nOverlays / cushion covers:\n${itemLines}\n\n${carpetHow}; ${itemHow.charAt(0).toLowerCase() + itemHow.slice(1)}. Then download again.`;
        } else if (carpetLeft.length) {
          title = "Carpet not selected";
          body = `The PDF was not made. Choose the carpet for ${carpetLeft.length === 1 ? "this floor" : "these floors"} first:\n\n${carpetLines}\n\n${carpetHow}, then download again.`;
        } else {
          title = "Overlay / cushion cover not chosen";
          body = `The PDF was not made. Choose the design for ${itemsLeft.length === 1 ? "this element" : "these elements"} first:\n\n${itemLines}\n\n${itemHow}, then download again.`;
        }
        try {
          const go = await confirm({ title, body, confirmLabel: goCarpet ? "Open Carpet plan" : goItems ? "Open Fabric plan" : "OK", danger: false });
          if (go && goCarpet) { if (dept !== "Tenting") setDept("Tenting"); setOpsView("planning"); setModal("carpet"); }
          else if (go && goItems) { if (dept !== "Fabric") setDept("Fabric"); setOpsView("planning"); setModal("fabreq"); }
        } finally { carpetGateOpenRef.current = false; }
        return false;
      }
    }
    setExporting(view ? "view" : "download");
    // A download is the newest build, so the next View deck must not reopen an older one.
    if (!view && deckCacheRef.current) { URL.revokeObjectURL(deckCacheRef.current.url); deckCacheRef.current = null; }
    const { ok, url, name } = await renderDeptBook({
      buildHtml, lang: pdfLang, multi, dept, depts, group: shared, sel, selDateStr, view,
      onNote: setExportNote, onFile,
    });
    // (a department head's changes are no longer marked seen by a download - the "OK" on the changes list does that, owner ask 2026-11-20)
    if (view && ok && url) {
      if (deckCacheRef.current) URL.revokeObjectURL(deckCacheRef.current.url);
      deckCacheRef.current = { key: cacheKey, url, name };
      setDeckView({ url, name });
    }
    setExporting(false);
    return ok;
  };

  // Declared after exportPdf on purpose: a const referenced above its own declaration is a
  // TDZ error the build does not catch.
  const exportDeptPdf = (depts, opts) => exportPdf(Array.isArray(depts) && depts.length ? depts : [dept], opts);

  // Site-Supervisor-view-only role: "Floral PDF" and "All departments PDF" buttons under the event header. The Floral book is the one
  // Floral department's book (recipes and all), built from the Floral tab - so a click from another department moves to Floral first
  // and the download starts once that render is there.
  const [floralPdfWanted, setFloralPdfWanted] = useState(false);
  const floralBackTo = useRef(null); // the department they were on, returned to once the Floral PDF is made
  useEffect(() => {
    if (!floralPdfWanted || dept !== "Floral" || !sel || exporting) return;
    setFloralPdfWanted(false);
    Promise.resolve(exportDeptPdf(["Floral"])).finally(() => { const back = floralBackTo.current; floralBackTo.current = null; if (back) setDept(back); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [floralPdfWanted, dept, sel, exporting]);
  const downloadFloralPdf = () => { if (dept === "Floral") exportDeptPdf(["Floral"]); else { floralBackTo.current = dept; setFloralPdfWanted(true); setDept("Floral"); } };
  const downloadAllDeptsPdf = () => { const all = deptsWithWork.length ? deptsWithWork : bookDepts; exportDeptPdf(all, { combined: all.length > 1 || all[0] !== dept }); };

  // Started from Studio's Deal Check ("All departments PDF"): IMS runs hidden in a frame, selects that event
  // and builds the combined book exactly as the Download PDF button does, then tells Deal Check how it went.
  // A few seconds' wait first lets the event's inventory, settings and blocks finish arriving, so the book
  // is not drawn from a half-loaded page. Alerts (a skipped section…) are passed on instead of popping up
  // in a frame nobody can see.
  const autoPdfStartedRef = useRef(false);
  useEffect(() => {
    // and the venues read, so the cover's site supervisor is there (the timer below builds with this render's closure)
    if (!autoPdfFor || autoPdfStartedRef.current || selId !== autoPdfFor || !sel || !inhouseVenues.loaded) return undefined;
    const t = setTimeout(async () => {
      if (autoPdfStartedRef.current) return;
      autoPdfStartedRef.current = true;
      // true when the post went through (a Blob that cannot be cloned throws - the caller must know, or Deal Check would say "ready")
      const tell = (phase, extra = {}) => { try { window.parent?.postMessage({ type: "ambria-dept-pdf", phase, ...extra }, window.location.origin); return true; } catch { return false; /* not framed, or not cloneable */ } };
      let fileLost = false;
      // "alive" every 10 s while the book builds, so Deal Check's 90 s quiet timer never cuts a long (Hindi) run short
      tell("alive", { step: "building" });
      const beat = setInterval(() => tell("alive", { step: "building" }), 10000);
      const notes = [];
      const realAlert = window.alert;
      window.alert = (m) => { notes.push(String(m).split("\n")[0]); };
      let ok = false;
      try {
        if (!deptsWithWork.length) { tell("error", { reason: "No department plan on this event yet — sync it from Deal Check first" }); return; }
        pdfAllCarpetsRef.current = true;
        // the file goes up to Deal Check, which saves it from the page itself (Safari drops a download started in this hidden frame)
        ok = await exportPdf(deptsWithWork, { combined: true, onFile: (blob, name) => { if (!tell("file", { blob, name })) fileLost = true; } });
      } catch (err) {
        // a throw still reports back (it used to leave Deal Check on "Building PDF…" until its own timer ran out)
        notes.unshift(String(err?.message || err || "error"));
        ok = false;
      } finally { window.alert = realAlert; pdfAllCarpetsRef.current = false; clearInterval(beat); }
      if (fileLost) tell("error", { reason: "The PDF was built but could not be sent to this page — try again", notes });
      else tell(ok ? "done" : "error", { notes });
      onAutoPdfDone?.();
    }, 3000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoPdfFor, selId, sel, deptsWithWork, inhouseVenues.loaded]);
  // What the department PDF is built from. The item photos come from inventory, not the event, so a
  // photo added since must count too; floral cards also read the recipes and the mandi list.
  const deckKeyNow = () => {
    try { return dept + "|" + pdfLang + "|" + JSON.stringify(sel) + "|" + JSON.stringify(inventory) + "|" + JSON.stringify(flowerPatterns) + "|" + JSON.stringify(mandiCatalogue); } catch { return ""; /* unkeyable — just rebuild */ }
  };
  // ── AN OPEN PDF FOLLOWS THE EVENT ──
  // Studio now pushes a booked deal's edits to this event on its own, and the row arrives here over
  // realtime. With the viewer open on the old PDF, it is rebuilt from the new data and swapped in,
  // a moment after the changes stop arriving so a burst of updates is one rebuild.
  const deckKey = deckView ? deckKeyNow() : "";
  useEffect(() => {
    if (!deckView || !deckKey || exporting || deckCacheRef.current?.key === deckKey) return;
    const t = setTimeout(() => exportPdf([dept], { view: true, cacheKey: deckKey, gate: false }), 1500);
    return () => clearTimeout(t);
  }, [deckKey, !!deckView, exporting]);
  const viewDeptPdf = () => {
    const key = deckKeyNow();
    const c = deckCacheRef.current;
    if (key && c && c.key === key) { setDeckView({ url: c.url, name: c.name }); return; }
    exportPdf([dept], { view: true, cacheKey: key });
  };

  // ── VIEW CONTROLS: nearby count, activity bell, Planning / On-site ──
  // ONE home: the right-hand end of the event header. They had been split across two — the
  // income panel's figure row in Planning, a row of their own above the tiles in On-site — so
  // the same two controls moved every time you flipped the view, and in On-site they sat on a
  // strip that existed only to hold them. The header renders in both views, sits outside the
  // planning-only block (so On-site keeps its way back to Planning), travels with the event
  // these controls scope, and had an empty right half since the toggle last moved out of it.
  // Split in two so a phone can place them apart: the bell and PDF icons ride the title row's
  // top-right corner, and the Planning / On-site switch gets a full-width row of its own. Wrapped
  // together as one group they broke onto a second line in no particular order, which is most
  // of what made the header read as cluttered. From sm they sit side by side again.
  // Paint has no book, activity log or on-site view of its own - just its list
  const actionIcons = sel && dept !== PAINT ? (
  <div className="flex items-center gap-1.5 shrink-0">
    {/* ── ACTIVITY BEHIND A BELL ──
        The log was a permanent panel between the header and the content, so an
        event with two edits pushed the whole page down to say so — every time, even
        on the hundredth visit. It is a notification, not a section: it belongs on a
        count you can ignore. The bell only renders when there IS something, so an
        untouched event shows nothing at all rather than an empty panel. */}
    {recentChanges.length > 0 && (
      <button onClick={() => setLogOpen(true)}
        className="group relative shrink-0 w-7 h-7 rounded-lg bg-blue-100 hover:bg-blue-200 text-blue-600 flex items-center justify-center transition-colors">
        <IconBell s={13} />
        {/* -top/-right so the badge overhangs the button instead of shrinking the
            glyph to make room for it. */}
        <span className="absolute -top-1 -right-1 min-w-[14px] h-[14px] px-[3px] rounded-full bg-red-500 text-white text-[9px] font-bold leading-[14px] text-center tabular-nums ring-2 ring-white">{recentChanges.length > 99 ? "99+" : recentChanges.length}</span>
        <span className="sr-only">Activity log — {recentChanges.length} recent changes</span>
        {/* A drawn tooltip rather than the native `title`: title waits about a
            second before appearing, which is long enough that people click the
            unlabelled bell to find out what it is instead of waiting.
            Drops BELOW the bell — above would put it behind the sticky page header.
            right-0 so it grows leftward and cannot push the header wider.
            pointer-events-none so it never intercepts the click it is describing. */}
        <span role="tooltip" className="pointer-events-none absolute top-full right-0 mt-2 z-20 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 group-hover:opacity-100 transition-opacity duration-150">
          Activity log
        </span>
      </button>
    )}
    {/* ── EXPORT THIS DEPARTMENT ──
        Sits with the bell rather than inside a panel, because the report covers ALL of the
        panels — money, inventory, crew, spend, trucks, dismantle — so it cannot belong to any
        one of them. Here it is also scoped the way the page is: whatever department and event
        the header names is exactly what the PDF contains.
        Icon-only, like the bell: spelled out it was the widest thing in a row that already has
        two tags to fit on a 390px screen. The tooltip and the sr-only label carry the meaning. */}
    {/* ── PHONE: ALL DEPARTMENTS TOO ──
        The "Download PDF" button for the whole event sits in the department row, which on a phone is
        a dropdown with no room for it — so on a phone the icon opens a two-choice menu instead (when
        the event has more than one department): this department, or every department in one file. */}
    {/* The PDF's language on a phone, beside the icons it applies to (desktop has it by Download PDF). */}
    <PdfLangToggle value={pdfLang} onChange={setPdfLang} disabled={!!exporting} compact display="inline-flex sm:hidden" />
    {deptsWithWork.length > 1 && (
      <div className="sm:hidden relative shrink-0">
        <button onClick={() => setDlMenuOpen(o => !o)} disabled={!!exporting} aria-haspopup="menu" aria-expanded={dlMenuOpen}
          className="relative w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-900 disabled:opacity-60 flex items-center justify-center transition-colors">
          {exporting === "download"
            ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
            : <IconDownload />}
          <span className="sr-only">Download PDF</span>
        </button>
        {dlMenuOpen && (
          <>
            <div className="fixed inset-0 z-30" onClick={() => setDlMenuOpen(false)} />
            <div role="menu" className="absolute right-0 top-full mt-2 z-40 w-56 rounded-xl bg-white border border-gray-200 shadow-[0_14px_32px_-10px_rgba(15,23,42,0.35)] p-1">
              <button role="menuitem" onClick={() => { setDlMenuOpen(false); exportDeptPdf(); }}
                className="w-full text-left px-3 py-2.5 rounded-lg text-[13px] font-medium text-gray-700 hover:bg-gray-50 active:bg-gray-100">
                {DEPT_ICON[dept]} {deptBookName} only
              </button>
              <button role="menuitem" onClick={() => { setDlMenuOpen(false); exportDeptPdf(deptsWithWork, { combined: true }); }}
                className="w-full text-left px-3 py-2.5 rounded-lg text-[13px] font-semibold text-blue-700 hover:bg-blue-50 active:bg-blue-100">
                📚 All {deptsWithWork.length} departments
                <span className="block text-[11px] font-normal text-gray-400">One PDF, every department</span>
              </button>
            </div>
          </>
        )}
      </div>
    )}
    <button onClick={() => exportDeptPdf()} disabled={!!exporting}
      className={(deptsWithWork.length > 1 ? "hidden sm:flex " : "flex ") + "group relative shrink-0 w-7 h-7 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-500 hover:text-gray-900 disabled:opacity-60 items-center justify-center transition-colors"}>
      {exporting === "download"
        ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
        : <IconDownload />}
      <span className="sr-only">{exporting === "download" ? "Building the PDF…" : `Download ${deptBookName} as PDF`}</span>
      <span role="tooltip" className="pointer-events-none absolute top-full right-0 mt-2 z-20 whitespace-nowrap rounded-md bg-gray-900 px-2 py-1 text-[11px] font-medium text-white opacity-0 group-hover:opacity-100 transition-opacity duration-150">
        {exporting === "download" ? "Building the PDF…" : `Download ${deptBookName} as PDF`}
      </span>
    </button>
    {/* ── VIEW DECK ──
        The same report the download button saves, opened on screen instead — on a tablet a
        downloaded file is hard to find again. Spelled out rather than icon-only like its
        neighbours: an eye alone does not say what it opens. Shares the download's busy state,
        since both run the one export (only the one you pressed spins). */}
    <button onClick={viewDeptPdf} disabled={!!exporting}
      className="shrink-0 h-7 px-2.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-600 hover:text-gray-900 text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:cursor-default disabled:opacity-60 transition-colors">
      {exporting === "view"
        ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
        : <IconEye />}
      View deck
    </button>
  </div>
  ) : null;
  const viewSwitch = sel && dept !== PAINT ? (
  /* Sized to their labels at every width. As two full-width halves on a phone they were the
     largest controls on the card — bigger than the title they sit under. */
  <div className="flex items-center gap-1.5">
    {/* It briefly lived on the department row above — which does render in both views,
        but that row scrolls off the top the moment you start reading, and the switch
        was gone exactly when you wanted it. */}
    {/* ── STATUS TAGS, NOT A SEGMENTED TRACK ──
        (Only Department Head is left - the Site Supervisor tag went to the sidebar's Site page, 2026-11-25; the notes below are
        from when there were two.) Two standalone tags per the design system: the one you are on is filled soft blue with
        blue-700 text, the other is plain. The grey track they used to share made this read as a
        setting with an on and an off position; as two tags it reads as two places, which is
        what it is.
        Only the ACTIVE tag is outlined. Giving both a ring drew four boxes into one small
        corner — the bell's, two rings and the card's own edge — which is what made this corner
        read as clutter rather than as three controls. Unringed, the inactive tag is just a
        label until you want it, and the one that is outlined is the one that means something.
        28px tall, matching the bell. */}
    {/* The "Site Supervisor" tag is gone from here (owner ask 2026-11-25): the sidebar's own Site page is where on-site work
        lives now. The on-site view itself stays reachable from a "changed in the last 48 hours" line (goToChange), and
        Department Head brings you back from it. */}
    {!onsiteOnly && [["planning", "Department Head", IconClipboard]].map(([k, label, Icon]) => {
      const on = opsView === k;
      return (
        <button key={k} onClick={() => setOpsView(k)} aria-pressed={on}
          /* cursor-pointer is explicit: Tailwind v4 dropped the pointer cursor from buttons, so
             without it these gave no sign of being clickable even with a hover colour. The
             inactive tag previews the active one on hover (a soft blue wash and a blue icon),
             so the hover says where the click will take you; the active one only deepens a
             step, since clicking it does nothing new. */
          className={"group shrink-0 h-7 inline-flex items-center justify-center gap-1.5 px-2.5 rounded-lg text-[12px] font-semibold cursor-pointer transition-colors "
            + (on
              ? "bg-blue-100 text-blue-700 ring-1 ring-blue-200 hover:bg-blue-200/70 shadow-[0_4px_10px_-4px_rgba(37,99,235,0.45)]"
              : "bg-white/70 shadow-[0_1px_3px_rgba(15,23,42,0.1),0_4px_10px_-6px_rgba(15,23,42,0.25)] text-gray-500 hover:bg-blue-50 hover:text-blue-700 hover:ring-1 hover:ring-blue-100")}>
          <span className={"transition-colors " + (on ? "text-blue-600" : "text-gray-400 group-hover:text-blue-500")}><Icon s={13} /></span>
          {label}
        </button>
      );
    })}
  </div>
  ) : null;

  // Export Manpower Plan + Sync. With no event open they sit beside the month's name in the "Pick an event to plan" card (owner ask
  // 2026-12-05, a size smaller there: compact); with an event open that card is gone, so they stay on the department bar. Never in both places at once.
  const planActionButtons = (compact = false) => !onsiteOnly ? (
    <>
      <ManpowerPlanExportButton
        eventOrders={eventOrders}
        pickMonth={pickMonth}
        deptOptions={deptOptions.filter((d) => d !== PAINT)}
        settings={settings}
        inventory={inventory}
        flowerPatterns={flowerPatterns}
        venueFilter={venueFilter}
        authUser={authUser}
        compact={compact}
      />
      {/* Only while an event's planning is older than an IMS setting / inventory change. */}
      <PlanningSyncButton eventOrders={eventOrders} onlyOrder={sel} compact={compact} />
    </>
  ) : null;

  return (
    /* ── STACKS BELOW xl ──
       Two columns only once there is room for both: the rail is a fixed 288px, so at 768px it
       took 40% of the viewport and on a phone it left the detail column ~90px wide, which is
       not a narrow layout but a broken one. Below xl the rail becomes a full-width block above
       the detail — same panel, same controls, just stacked.
       xl and not lg because the IMS shell's own nav rail takes 208px: at a 1024px viewport the
       content box is ~768px, and splitting that would hand 288px to the picker and ~460px to
       the thing you came to read. */
    /* ── ONE MEASURE FOR THE WHOLE TAB ──
       The single width cap for this page, and the only one — the department bar, the cards and
       the tiles all end on the same right edge because they all sit inside it. It used to be
       1484px, which was the arithmetic of the old two-column layout (288px event rail + 16px
       gap + a 1180px detail column). That rail is gone, so the sum meant nothing and the page
       simply stopped short of the space it had.
       Still capped rather than full-width: the IMS shell is left-aligned and unbounded, and past
       ~1600px the wide tables turn into strips with their content pinned to both far edges. */
    /* font-body on the whole tab, not just the event header card: with it on one card only,
       everything else fell back to the system font, so the page mixed two sans faces. */
    <div data-hi-scope className="font-body antialiased space-y-4 xl:max-w-[1600px]">
      {/* ── DEPARTMENT PICKER ──
          Was a <select> buried at the top of the left rail. A dropdown hides its options until
          you open it, so the one thing that scopes this entire page — every figure, every tile,
          every dialog below it — gave no indication of what else it could be showing. Laid out
          flat, the whole set is readable and switching is one click instead of two.
          It sits above the columns rather than inside the rail because it scopes BOTH of them.
          The permission rule is carried over exactly: a user with a single department still gets
          a static badge, because there is nothing for them to switch to. */}
      {/* One row: the department picker on the left, the Planning / On-site switch on the right.
          The switch lives HERE rather than in the income panel, because that panel only renders
          in Planning view — putting the switch inside it would leave On-site with no way back.
          This row renders in both. */}
      {/* With a slot from PlanningTab, the phone picker is portalled into the section picker's
          row (see pickerSlot below) and this row is desktop-only; hidden rather than left empty,
          or its space-y gap would still open a blank band above the event. Without a slot it
          falls back to the old pulled-up placement. */}
      {pickerSlot && createPortal(
        <div data-hi-scope className="sm:hidden">
          {roleDept && !isAdmin
            ? <span className="inline-flex px-3 py-2 rounded-xl bg-blue-50 text-blue-700 text-[13px] font-semibold whitespace-nowrap">{DEPT_ICON[roleDept]} {roleDept}</span>
            : <TabsMenu tabs={deptOptions.map(d => ({ id: d, label: `${DEPT_ICON[d]} ${d}` }))} active={dept} onChange={setDept} tone="accent" />}
        </div>,
        pickerSlot
      )}
      <div className={(pickerSlot ? "hidden sm:flex" : "flex") + " items-center justify-between gap-3 flex-wrap"}>
      {/* w-fit so the bar ends where the last department does. As a block element it stretched
          the full measure, leaving most of it empty white — a panel the width of the page reads
          as a section header rather than as the control it is.
          max-w-full keeps it inside the page on narrow screens, where the inner overflow-x
          takes over and the chips scroll instead. */}
      {/* The white card is sm-and-up only. On a phone this is one small dropdown, and the section
          dropdown directly above it has no card — a bare control next to a carded one reads as
          two unrelated things. Stripped here, the two stack as a matching pair. */}
      {/* ── PHONE: SHARE THE SECTION PICKER'S LINE ──
          The section dropdown is rendered by PlanningTab and this one by DepartmentOpsTab, so
          they are block siblings in a space-y-4 stack and cannot be put in one flex row without
          lifting `dept` state out of this component. Instead this row is pulled up onto that
          line: -48px = the control's own 32px height (py-2 ×2 + a 16px line) plus the 16px
          space-y-4 gap. The offset is safe because BOTH controls are now the same TabsMenu, so
          their heights cannot diverge — and ml-auto keeps this one on the right, clear of it.
          56 rather than the bare 48: this sits inside a `flex items-center` row that adds a few
          pixels of its own above the control, which the raw height calculation does not see. */}
      <div className="w-fit max-w-full ml-auto -mt-14 sm:mt-0 sm:ml-0 sm:bg-white sm:rounded-xl sm:shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] sm:px-3 sm:py-2">
      {/* flex-wrap (owner screenshot 2026-12-19): with an event open, eight department chips + EN/हि + Download PDF + Export
          Manpower Plan + Sync are wider than the page, and the chip strip was squeezed until Fabric showed as "🧵 |" and the
          departments after it were cut off. Now the action group drops to its own line instead, and the chips never shrink. */}
      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-2">
        {/* Scrolls sideways rather than wrapping to a second row: eight departments at a phone
            width would otherwise turn a one-line control into a four-line block. Bar hidden, as
            everywhere else on this page. min-w-0 so THIS part shrinks/scrolls first — without it,
            a flex child with no min-width never shrinks below its content size, so the department
            chips pushed the always-visible action group (below) off the right edge entirely, with
            the hidden scrollbar giving no sign anything was cut off (owner report, 2026-11-15). */}
        <div className="flex items-center gap-1.5 overflow-x-auto min-w-0 sm:flex-wrap sm:overflow-visible [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
          {/* The eyebrow earns its place beside a row of chips, where the row needs naming. Beside
              a dropdown that already reads "🛋 Furniture" it is just a second label for the same
              thing, so it drops out on phone. */}
          <span className="hidden sm:inline shrink-0 text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 pr-1.5">Department</span>
          {/* ── PHONE: THE SAME MENU THE SUB-TABS USE ──
              Eight chips on one scrolling line showed three, and the other five gave no sign
              they existed — a horizontal scroller with no visible edge reads as the whole list.
              The menu shows all eight at once and reuses TabsMenu, so the department picker and
              the section picker behave identically instead of being two different controls that
              happen to look alike. */}
          {!(roleDept && !isAdmin) && (
            <div className="sm:hidden">
              <TabsMenu tabs={deptOptions.map(d => ({ id: d, label: `${DEPT_ICON[d]} ${d}` }))} active={dept} onChange={setDept} tone="accent" />
            </div>
          )}
          {roleDept && !isAdmin ? (
            <span className="shrink-0 px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 text-sm font-semibold whitespace-nowrap">{DEPT_ICON[roleDept]} {roleDept}</span>
          ) : deptOptions.map(d => {
            const on = dept === d;
            return (
              <button key={d} onClick={() => setDept(d)} aria-current={on ? "true" : undefined}
                className={"hidden sm:inline-flex shrink-0 px-3 py-1.5 rounded-lg text-sm whitespace-nowrap transition-all duration-150 " +
                  (on
                    ? "bg-blue-50 text-blue-700 font-semibold shadow-[0_1px_2px_rgba(37,99,235,0.14),0_4px_10px_-4px_rgba(37,99,235,0.3)]"
                    : "text-gray-600 font-medium hover:text-gray-900 hover:bg-gray-50 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_10px_-6px_rgba(16,24,40,0.2)]")}>
                {DEPT_ICON[d]} {d}
                {sel && d !== dept && deptChangesOf(sel.id, d).length > 0 && (
                  <span title={`${d}: changed in the last 48 h`} aria-label={`${d} changed in the last 48 hours`} className="ml-1 self-start w-1.5 h-1.5 rounded-full bg-amber-500" />
                )}
              </button>
            );
          })}
        </div>
        {/* ── ONE BOOK FOR THE WHOLE EVENT, + sync ──
            Sits after the department chips, but OUTSIDE their scrolling strip (shrink-0 — never
            compressed, never scrolled out of view): a hidden-scrollbar row gave no sign these were
            still there once the chips alone filled the width, so Download PDF and the sync button
            read as having disappeared entirely (owner report, 2026-11-15). Only the departments that
            actually have something on this event are included in the book — a seven-book file where
            four books are empty is worse than four books. Hidden until an event is picked, since
            there is nothing to export before that. */}
        {/* Always on the bar (owner ask 2026-10-31) - hiding it with no event picked, or when Deal Check had synced
            fewer than two departments, read as the button having been removed. Disabled with a reason before an
            event is picked. It is always the all-departments book - every department with work on the event, or every
            department on the bar when Deal Check hasn't synced any yet - never just the one on screen (the icon by
            the bell does that). */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* The PDF's language, right before the button it applies to (the phone has its own by the PDF icons). */}
          <PdfLangToggle value={pdfLang} onChange={setPdfLang} disabled={!!exporting} display="hidden sm:inline-flex" className="ml-1" />
          {/* the Site-Supervisor-view-only role has its own two PDF buttons under the event header, and no Sync */}
          {!onsiteOnly && <button onClick={() => { const allDepts = deptsWithWork.length ? deptsWithWork : bookDepts; exportDeptPdf(allDepts, { combined: allDepts.length > 1 || allDepts[0] !== dept }); }} disabled={!sel || !!exporting}
            title={!sel ? "Pick an event first" : exporting === "download" ? "Building the PDF…"
              : `One PDF with all ${(deptsWithWork.length || bookDepts.length)} departments on this event`}
            className="hidden sm:inline-flex shrink-0 items-center gap-1.5 ml-1 px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap border border-gray-200 bg-white text-gray-700 hover:text-gray-900 hover:bg-gray-50 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_10px_-6px_rgba(16,24,40,0.2)] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:bg-white disabled:hover:text-gray-700 disabled:hover:shadow-none transition-all duration-150">
            {exporting === "download"
              ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
              : <IconDownload />}
            <span>{exporting === "download" && exportNote ? exportNote : "Download PDF"}</span>
          </button>}
          {/* Every sold event's crew need for the month, for whichever department(s) THIS login can
              see — deptOptions, same restriction the department tabs above already apply, minus
              Paint (it has no manpower/crew of its own — buildEventCrewByDept only ever covers the
              7 real departments). Not gated on `sel`: unlike Download PDF this never needed one
              event picked, since it rolls up every sold event in the month shown in the picker
              below (owner ask 2026-12-01). */}
          {/* with no event open, these two are in the "Pick an event to plan" card (planActionButtons above) */}
          {sel && planActionButtons()}
        </div>
      </div>
      </div>
      </div>

      {/* ── Department detail for the selected event ──
          The event-list rail that used to sit to the left of this is gone: the Calendar tab is
          now the one place an event is chosen, and it hands the choice over. This page shows
          whatever it was given.
          ── A MEASURE, NOT A CAP ──
          The IMS shell is full-width and left-aligned, which removed the dead margin — but it
          also let this column grow to ~2200px on a wide monitor. At that width every card
          became a strip with its content pinned to the two far edges: the event header read as
          empty in the middle, and the inventory table's ITEM column took half the row before
          DETAILS even started. max-w caps the READING width while min-w-0 keeps it
          left-aligned, so the gap does not come back — the space simply sits to the right of
          the content instead of inside it. */}
      {/* No cap of its own any more. 1180px was this column's share back when a 288px event rail
          sat to its left; with the rail gone it just left a dead strip down the right-hand side.
          The wrapper above still sets the reading measure, so the content fills that and stops. */}
      <div className="w-full min-w-0">
        {!sel ? (
          /* ── WHY THIS LEAD HAS NO PLANNING ──
             Landing here from an LMS lead in the Calendar tab, the search finds nothing and the
             detail pane sat on "Select an event", which reads as "pick one from the list" when
             the list is empty. The honest answer is that ops plans Studio deals, and this lead
             is not one yet — so say that, and say what to do about it. */
          search.trim() && events.length === 0 ? (
            <div className="max-w-md mx-auto text-center py-16 px-4">
              <div aria-hidden="true" className="text-3xl">📭</div>
              <div className="mt-3 text-sm font-semibold text-gray-800">“{search.trim()}” is not a Studio deal yet</div>
              <div className="mt-2 text-xs text-gray-500 leading-relaxed">
                This looks like an LMS lead. Ops plans from Studio deals only — build the event in
                Studio and mark it sold, and it will appear in this list on its own. Nothing needs
                to be created here.
              </div>
              {/* A filled button, not a text link. It is the only action on an otherwise dead
                  end, so it has to read as the way out — blue text on white was competing
                  with the body copy above it and losing.
                  The link carries the client name and, when we know it, the LMS entry number.
                  Studio sets those into its client-name field, which is what already drives its
                  LMS lead search, then loads the named contract through its own "Load →" path —
                  so the Event Info form opens filled in, not blank. */}
              <a href={`${import.meta.env.BASE_URL}#/studio?client=${encodeURIComponent(search.trim())}${leadEntry ? `&lmsRef=${encodeURIComponent(leadEntry)}` : ""}`}
                className="mt-5 inline-flex items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-700 px-4 py-2.5 text-sm font-semibold text-white shadow-[0_1px_2px_rgba(37,99,235,0.3),0_6px_16px_-6px_rgba(37,99,235,0.6)] hover:-translate-y-0.5 hover:shadow-[0_2px_4px_rgba(37,99,235,0.3),0_12px_24px_-8px_rgba(37,99,235,0.65)] transition-all duration-150">
                <span aria-hidden="true">🎨</span>
                Build this deal in Studio
                <span aria-hidden="true">→</span>
              </a>
            </div>
          ) : (
            /* ── PICK AN EVENT, RIGHT HERE ──
               A month grid of the events this page can actually plan, so choosing one no longer
               means a round trip to the Calendar tab. Deliberately NOT the Calendar tab's grid:
               that one lists every LMS lead, and most of those have no Studio deal behind them —
               they would be un-clickable rows on a page whose whole job is planning a sold deal.
               This shows only what `events` already holds: live, sold event_orders. */
            (() => {
              const { y, m } = pickMonth;
              const first = new Date(y, m, 1);
              const startDow = first.getDay();
              const dim = new Date(y, m + 1, 0).getDate();
              const pad = (n) => String(n).padStart(2, "0");
              // Changing month clears the open day — its date belongs to the month you just left,
              // so the list underneath would keep showing events that are no longer on the grid.
              const prev = () => { setPickDay(null); setPickMonth(m === 0 ? { y: y - 1, m: 11 } : { y, m: m - 1 }); };
              const next = () => { setPickDay(null); setPickMonth(m === 11 ? { y: y + 1, m: 0 } : { y, m: m + 1 }); };
              const cells = [];
              for (let i = 0; i < startDow; i++) cells.push(null);
              for (let d = 1; d <= dim; d++) cells.push(d);
              while (cells.length % 7 !== 0) cells.push(null);   // close the last week
              const monthTotal = Object.values(pickByDate).reduce((s, a) => s + a.length, 0);
              // The phone grid shows the real dates either side of the month instead of blanks,
              // greyed out. A blank corner reads as a rendering fault; "27 28 29 30" reads as
              // the week continuing, which is what a calendar is supposed to show.
              const iso = (dt) => `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}`;
              const mCells = [];
              for (let i = startDow; i > 0; i--) { const dt = new Date(y, m, 1 - i); mCells.push({ d: dt.getDate(), ds: iso(dt), out: true }); }
              for (let d = 1; d <= dim; d++) mCells.push({ d, ds: `${y}-${pad(m + 1)}-${pad(d)}`, out: false });
              for (let i = 1; mCells.length % 7 !== 0; i++) { const dt = new Date(y, m + 1, i); mCells.push({ d: dt.getDate(), ds: iso(dt), out: true }); }
              const dayLabel = pickDay ? new Date(pickDay + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "";
              return (
                <div className="bg-white rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden">
                  <div className="px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
                    <div className="min-w-0">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Pick an event to plan</div>
                      <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-base font-bold text-gray-900 tracking-tight">{first.toLocaleDateString("en-IN", { month: "long", year: "numeric" })}</h3>
                        {planActionButtons(true)}
                      </div>
                      <div className="text-[11px] text-gray-500 mt-0.5">{monthTotal} sold event{monthTotal === 1 ? "" : "s"} this month{venueFilter.length ? ` at ${venueFilter.map((c) => VENUE_CALENDAR_LEGEND.find((x) => x.code === c)?.label || c).join(", ")}` : ""} · {DEPT_ICON[dept]} {dept}</div>
                    </div>
                    {/* Today as a pill, the arrows as circles — the arrows are a pair doing one
                        job and the pill is a separate one, so they should not look alike. Drawn
                        chevrons rather than ‹ › glyphs, which sit off-centre in most faces. */}
                    <div className="flex items-center gap-2 shrink-0 flex-wrap">
                      {onsiteOnly && (
                        <button type="button" onClick={() => { setMyOnly(v => !v); setPickDay(null); }} aria-pressed={myOnly}
                          title={myOnly ? "Showing only the functions at your venues (and events you are the Site Supervisor of) - tap to show every event" : "Show only the functions at the venues you are fixed at (and events you are the Site Supervisor of)"}
                          className={"px-3.5 h-9 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 "
                            + (myOnly ? "bg-blue-600 text-white hover:bg-blue-700" : "bg-gray-900 text-white hover:bg-gray-700")}>
                          <span aria-hidden="true">👷</span>{myOnly ? "My events ✓" : "My events"}
                        </button>
                      )}
                      {!onsiteOnly && (
                        <button type="button" onClick={() => setGuestChallanOpen(true)} title="Make a rental challan for a guest - name, phone, date, then item / qty / rental price"
                          className="px-3.5 h-9 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 bg-gray-900 text-white hover:bg-gray-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1">
                          <span aria-hidden="true">🧾</span>Guest challan
                        </button>
                      )}
                      {guestChallanOpen && <GuestChallanForm open onClose={() => setGuestChallanOpen(false)} inventory={inventory} eventOrders={eventOrders} settings={settings} authUser={authUser} blocks={blocks} applyBlocksRpc={applyBlocksRpc} canBlock={canEditPlanning} />}
                      <button onClick={() => { setPickDay(null); setPickMonth({ y: _now.getFullYear(), m: _now.getMonth() }); }}
                        className="px-3 h-9 rounded-full text-xs font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 transition">Today</button>
                      <button onClick={prev} title="Previous month" aria-label="Previous month"
                        className="w-9 h-9 rounded-full bg-gray-50 hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-900 transition">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M9 3.5 L5 7 L9 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                      <button onClick={next} title="Next month" aria-label="Next month"
                        className="w-9 h-9 rounded-full bg-gray-50 hover:bg-gray-100 flex items-center justify-center text-gray-500 hover:text-gray-900 transition">
                        <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M5 3.5 L9 7 L5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </button>
                    </div>
                  </div>
                  {/* Same venue color legend as the separate Ambria Calendar app (owner ask,
                      2026-11-12) — a static list (lib/ims/fixedVenues.js), not derived from which
                      venues actually have events this month, so it reads the same every month.
                      Clickable (owner ask, 2026-11-16): picks venueFilter, which pickByDate applies
                      to every date on the grid. Click the active one again to clear it. */}
                  <div className="px-4 pb-2 flex items-center gap-1.5 flex-wrap">
          <button type="button" aria-pressed={!venueFilter.length} onClick={() => { setVenueFilter([]); setPickDay(null); }} title="Show every venue"
            className={"inline-flex items-center text-[11.5px] font-semibold rounded-full px-2.5 py-1 min-h-[28px] ring-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 " + (!venueFilter.length ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 hover:ring-gray-300")}>All venues</button>
                    {VENUE_CALENDAR_LEGEND.map((vc) => {
                      const on = venueFilter.includes(vc.code);
                      return (
                        <button key={vc.code} type="button" onClick={() => { setVenueFilter(f => (f.includes(vc.code) ? f.filter((c) => c !== vc.code) : [...f, vc.code])); setPickDay(null); }}
                          title={on ? `Remove ${vc.label} from the filter` : `Add ${vc.label} to the filter`}
                          aria-pressed={on} className={"inline-flex items-center gap-1.5 text-[11.5px] font-semibold rounded-full px-2.5 py-1 min-h-[28px] ring-1 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 "
                            + (on ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50 hover:ring-gray-300")}>
                          <span aria-hidden="true" className={`w-2 h-2 rounded-full ${vc.dot}`} />
                          {vc.code} <span className={"font-normal " + (on ? "text-gray-300" : "text-gray-500")}>{vc.label}</span>
                        </button>
                      );
                    })}
                    {venueFilter.length > 0 && <button type="button" onClick={() => setVenueFilter([])} className="text-[10.5px] font-semibold text-blue-600 hover:text-blue-800">Clear filter</button>}
                  </div>
                  {/* ── PHONE LAYOUT ──
                      Seven columns of 84px cells with a name chip inside each is a desktop shape;
                      at phone width a column is ~45px, so the chips truncate to two characters
                      and the month becomes unreadable. Below sm the grid collapses to dates only
                      — a dot marks a day that has events — and tapping a date lists that day's
                      events underneath at full width, where the names actually fit. */}
                  <div className="sm:hidden">
                    <div className="grid grid-cols-7 px-2">
                      {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
                        <div key={i} className="text-center text-[10px] font-bold uppercase tracking-[0.1em] text-gray-400 py-2">{d}</div>
                      ))}
                    </div>
                    {/* Every date is a filled tile, not a bare number on white. It gives each day
                        a real edge to aim at on a touch screen, and it is what separates the
                        month from the days either side of it without needing a rule. */}
                    <div className="grid grid-cols-7 px-2 pb-3 gap-1">
                      {mCells.map(({ d, ds, out }) => {
                        const evs = out ? [] : (pickByDate[ds] || []);
                        const isToday = ds === today;
                        const on = pickDay === ds;
                        return (
                          <button key={ds} onClick={() => !out && evs.length && setPickDay(on ? null : ds)}
                            disabled={out || !evs.length}
                            aria-label={`${ds}${evs.length ? ` — ${evs.length} event(s)` : ""}`}
                            className={"h-12 rounded-xl flex flex-col items-center justify-center gap-1 transition-colors "
                              + (on ? "bg-blue-600"
                                : out ? "bg-transparent"
                                : evs.length ? "bg-blue-50 active:bg-blue-100"
                                : "bg-gray-50")}>
                            <span className={"text-[13px] tabular-nums leading-none "
                              + (on ? "text-white font-bold"
                                : out ? "text-gray-300 font-normal"
                                : evs.length ? "text-blue-800 font-bold"
                                : isToday ? "text-blue-600 font-bold" : "text-gray-600 font-medium")}>{d}</span>
                            {/* A dot only where there is something — the tile tint already says
                                it too, but the dot survives at a glance when the row is scanned
                                rather than read. */}
                            <span className={"w-1.5 h-1.5 rounded-full " + (on ? "bg-white" : evs.some(eo => deptChangesOf(eo.id).length > 0) ? "bg-amber-500" : evs.length ? "bg-blue-500" : "bg-transparent")} />
                          </button>
                        );
                      })}
                    </div>
                    {(() => {
                      const dayEvs = pickDay ? (pickByDate[pickDay] || []) : [];
                      if (!pickDay) return <div className="px-4 pb-5 pt-1 text-center text-xs text-gray-400">Tap a highlighted date to see its events.</div>;
                      return (
                        <div className="px-3 pb-4 pt-1">
                          {/* Heading and count on one line, the count as a small pill so it reads
                              as a tally rather than a second, fainter heading. */}
                          <div className="flex items-center justify-between gap-2 px-1 pb-3">
                            <span className="text-[15px] font-semibold tracking-[-0.01em] text-gray-900">Events on {dayLabel}</span>
                            <span className="shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-md bg-gray-100 text-gray-500 tabular-nums">{dayEvs.length} event{dayEvs.length === 1 ? "" : "s"}</span>
                          </div>
                          <div className="space-y-2.5">
                            {dayEvs.map(eo => {
                              // THIS day's own function — a multi-venue deal (different venue per
                              // function) must show that function's own venue/shift here, not always
                              // functionsDetail[0]'s (owner report 2026-11-14 — see fnForDate's comment).
                              const dayFn = fnForDate(eo, pickDay);
                              const vc = venueCalendarColor(settings, dayFn?.venue || eo.venue || "");
                              return (
                                <button key={eo.id} onClick={() => { setLoadStopPick({ eventId: eo.id, key: null, fi: fnIdxForDate(eo.functionsDetail, pickDay) }); setSelId(eo.id); }}
                                  className="w-full text-left rounded-xl bg-gray-50 ring-1 ring-gray-100 hover:bg-blue-50 hover:ring-blue-100 active:bg-blue-100 px-4 py-3.5 flex items-center gap-3.5 cursor-pointer transition-colors">
                                  <span aria-hidden="true" className={`shrink-0 w-2 h-2 rounded-full ring-4 ring-opacity-30 ${vc.dot} ${vc.ring}`} />
                                  <span className="min-w-0 flex-1">
                                    <span className="flex items-center gap-1.5 min-w-0">
                                      <span className="text-[15px] font-semibold text-gray-900 leading-snug truncate">{eo.clientName || "Event"}</span>
                                      <span className={`shrink-0 text-[9.5px] font-bold px-1 rounded ${vc.bg} ${vc.text}`}>{vc.code}</span>
                                      {deptChangesOf(eo.id).length > 0 && <ChangedMark tip={changeTip(deptChangesOf(eo.id))} />}
                                    </span>
                                    {/* Venue and shift, because that is what an event_order actually
                                        carries — there are no start/end times on one to show. */}
                                    <span className="mt-0.5 block text-xs text-gray-500 break-words">
                                      {venueWithParent(settings, dayFn?.venue || eo.venue || "") || "—"}
                                      {fnsLabelForDate(eo, pickDay) ? ` · ${fnsLabelForDate(eo, pickDay)}` : ""}
                                    </span>
                                    {/* Own line, not tacked onto venue/shift above — that span already
                                        truncates, and venue+shift alone was often long enough to push
                                        "booked by {name}" past the ellipsis before it ever rendered. */}
                                    {eo.salesperson && <span className="block text-xs text-gray-400 truncate">Booked by {eo.salesperson}</span>}
                                  </span>
                                  <span aria-hidden="true" className="shrink-0 text-gray-400">
                                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none"><path d="M5 3.5 L9 7 L5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" /></svg>
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })()}
                  </div>

                  <div className="hidden sm:grid grid-cols-7">
                    {["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map(d => (
                      <div key={d} className="text-center text-[10px] font-bold uppercase tracking-[0.1em] text-gray-400 py-2.5">{d}</div>
                    ))}
                  </div>
                  <div className="hidden sm:grid grid-cols-7 gap-px bg-gray-100">
                    {cells.map((d, i) => {
                      if (!d) return <div key={"e" + i} className="min-h-[84px] bg-gray-50/70" />;
                      const ds = `${y}-${pad(m + 1)}-${pad(d)}`;
                      const evs = pickByDate[ds] || [];
                      const isToday = ds === today;
                      return (
                        <div key={d} className={"min-h-[84px] p-1.5 bg-white " + (isToday ? "bg-blue-50/60" : "")}>
                          <div className="flex items-center justify-between mb-1.5">
                            <span className={"tabular-nums leading-none " + (isToday ? "bg-blue-600 text-white text-[11px] font-bold rounded-full w-[20px] h-[20px] flex items-center justify-center" : "text-[12px] font-semibold text-gray-600")}>{d}</span>
                          </div>
                          <div className="space-y-1">
                            {/* Each event is its own button — clicking a DAY would be ambiguous on
                                a date carrying two events, and this page can only show one. */}
                            {evs.map(eo => {
                              // Same color legend as the separate Ambria Calendar app: one of
                              // Ambria's own venues gets that venue's color, a client's own outdoor
                              // venue gets "ADD"'s color (lib/ims/fixedVenues.js's venueCalendarColor).
                              // THIS cell's own date's function — see fnForDate's comment.
                              const dayFn = fnForDate(eo, ds);
                              const vc = venueCalendarColor(settings, dayFn?.venue || eo.venue || "");
                              // Session (shift) — the phone/day-detail list below already shows this
                              // ("Venue and shift, because that is what an event_order actually
                              // carries") but the desktop month grid never did (owner ask, 2026-11-22).
                              const shift = dayFn?.shift || eo.shift || "";
                              const fnsText = fnsLabelForDate(eo, ds);
                              // an ADD (outdoor) event's own venue - ADD alone does not say where (owner ask 2026-12-03)
                              // full venue name on every chip, in-house ones too ("Exotica › Aura", not just AE) - owner ask 2026-12-10
                              const outVenue = venueWithParent(settings, dayFn?.venue || eo.venue || "") || (vc.code === "ADD" ? "" : vc.label);
                              return (
                                <button key={eo.id} onClick={() => { setLoadStopPick({ eventId: eo.id, key: null, fi: fnIdxForDate(eo.functionsDetail, ds) }); setSelId(eo.id); }} title={deptChangesOf(eo.id).length ? changeTip(deptChangesOf(eo.id)) : `Plan ${eo.clientName || "Event"}${fnsText ? ` · ${fnsText}` : shift ? ` · ${shift}` : ""}${eo.salesperson ? ` · booked by ${eo.salesperson}` : ""} — ${outVenue || vc.label}`}
                                  className={`w-full text-left pl-2 pr-1.5 py-1 rounded-md border-l-[3px] ${vc.border} ${vc.bg} ${vc.text} hover:brightness-95 transition-colors`}>
                                  <span className="flex items-center gap-1 text-[11px] font-medium leading-tight">
                                    <span className="shrink-0 text-[9px] font-bold opacity-70">{vc.code}</span>
                                    <span className="min-w-0 truncate">{eo.clientName || "Event"}</span>
                                    {deptChangesOf(eo.id).length > 0 && <ChangedMark tip={changeTip(deptChangesOf(eo.id))} />}
                                  </span>
                                  {(fnsText || shift || outVenue) && <span className="block text-[9.5px] font-normal opacity-80 break-words leading-tight">{[fnsText || shift, outVenue].filter(Boolean).join(" · ")}</span>}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                  {monthTotal === 0 && (
                    <div className="px-4 py-3 text-center text-[11px] text-gray-400">
                      {onsiteOnly && myOnly ? (
                        <>
                          {mySupervisorIds.length === 0
                            ? "Your login is not on the Site Supervisor list (Admin → Settings → Supervisors) with this name / phone number - ask the admin to add you."
                            : "No functions at your venues this month, and none you are the Site Supervisor of - page to another month."}{" "}
                          <button onClick={() => setMyOnly(false)} className="font-semibold text-blue-600 hover:text-blue-800">Show every event</button>
                        </>
                      ) : venueFilter.length ? (
                        <>No {venueFilter.map((c) => VENUE_CALENDAR_LEGEND.find((x) => x.code === c)?.label || c).join(", ")} events this month — other venues may still have some.{" "}
                          <button onClick={() => setVenueFilter(null)} className="font-semibold text-blue-600 hover:text-blue-800">Clear filter</button>
                        </>
                      ) : (
                        <>No sold events this month — page to another month{onGoToCalendar ? ", or open the Calendar to see every LMS lead" : ""}.
                          {onGoToCalendar && <button onClick={onGoToCalendar} className="ml-1 font-semibold text-blue-600 hover:text-blue-800">Open Calendar →</button>}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })()
          )
        ) : (
          <div className="space-y-4">
            {/* ── EVENT HEADER ──
                The department emoji moves out of the title text into a tile. Inline, it was
                set at heading size and competed with the words; in a tile it becomes the mark
                you find the department BY and the title reads as one phrase.
                The Planning / On-site switch moves up here from below the Recent-changes
                panel. It decides what the whole right-hand column shows, so it belongs beside
                the thing it scopes rather than buried between two content cards. Same two
                buttons and the same setOpsView — relocated, not added to. */}
            {/* Full width, like every other card in this column — it is the event's header, so it
                spans what it heads. Only the height came down: the icon tile, the chevron and the
                type each dropped a step (see below), which is what made the bar thinner without
                changing what it holds.
                justify-between gives the bell and the Planning / On-site switch the far right of
                this row — see `viewControls` for why they belong here and nowhere else. */}
            {/* ── CARD CONTAINER (design system §7) ──
                rounded-2xl on a soft, wide shadow rather than the tight hairline the other cards
                use. This is the one card on the page that names what everything below it is
                about, so it is allowed to sit a little further off the ground than they do.
                font-body puts Inter on the card's running text; the title takes Playfair from
                font-display below. Scoped to this card and not to `body`, because Studio has its
                own typography and is not part of this system. */}
            {/* ── TWO ROWS ON A PHONE ──
                Row one is the event: back, title block, and the bell / PDF icons in its corner.
                Row two, under a hairline, is the Planning / On-site switch at full width. From sm
                it is one row again with every control at the right end. */}
            <div className={"font-body rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] px-3 py-2.5 " + GLASS + " sm:flex sm:items-center sm:justify-between sm:gap-2"}>
              <div className="flex items-start sm:items-center gap-2.5 sm:gap-2 min-w-0">
                {/* ── THE WAY BACK ──
                    Picking an event on the calendar replaces it with this header, and there was
                    no route back — the calendar only renders while nothing is selected, so the
                    only escape was reloading the tab.
                    It clears `search` as well as the selection: arriving from an unmatched LMS
                    lead leaves a client name in there, and with it still set the empty-list
                    branch would show "not a Studio deal yet" instead of the calendar. */}
                <button onClick={() => { setSelId(null); setSearch(""); setLoadStopPick(null); }}
                  title="Back to the calendar" aria-label="Back to the calendar"
                  className="group shrink-0 w-8 h-8 rounded-lg bg-white ring-1 ring-gray-200 hover:ring-gray-300 hover:bg-gray-50 flex items-center justify-center text-gray-500 hover:text-gray-900 transition-colors">
                  <svg width="13" height="13" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                    <path d="M9.5 3.5 L5 7.5 L9.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                {/* The system draws this as a photo of the item. There is no image on a
                    department — it is a category, not a product — so the tile keeps the
                    department's emoji and takes the system's shape and soft-blue ground
                    instead. Blue rather than grey also separates it from the back button
                    beside it, which is now white: two grey squares side by side read as a
                    pair of buttons, and only one of them is one. */}
                {/* Hidden on a phone: the title already names the department, and at that width
                    a second square beside the back button read as two buttons. */}
                <span aria-hidden="true" className="hidden sm:flex shrink-0 w-8 h-8 rounded-lg bg-blue-100 items-center justify-center text-[15px] leading-none">{DEPT_ICON[dept]}</span>
                <div className="min-w-0 flex-1">
                  {/* ── TEXT ELEMENTS (design system §8) ──
                      Playfair SemiBold for the title, Inter Regular for the line under it — the
                      system's one typographic rule, serif for what names the thing and sans for
                      what describes it.
                      The spec sets H2 at 22 and body at 16, drawn at desktop width. Both are held
                      a step down on a phone — 16 and 12. At the spec's sizes this card was the
                      tallest thing above the fold on a 390px screen and its two rows ran into
                      each other, which is the whole reason it read as big and clustered. Playfair
                      also carries more weight per pixel than the sans it replaced, so 16px here
                      is not smaller than the 15px plain title it started as. Full spec sizes
                      from sm up, where there is room for them. */}
                  {/* Inter, not Playfair. The serif was the only one on the page, set beside an
                      Inter card and system-font content, so the header read as a third typeface
                      rather than as a title. One face at a heavier weight and slightly tighter
                      tracking does the same job. */}
                  {/* Fabric shortfalls sit beside the name rather than as a tile among the panels: it is a
                      warning about OTHER upcoming events, not a part of this one, and up here it is the
                      first thing seen. Opens the same panel the tile did. */}
                  <div className="flex items-center gap-2 min-w-0">
                    <div className="min-w-0 text-[16px] sm:text-[20px] font-semibold tracking-[-0.01em] text-gray-900 leading-tight sm:leading-snug truncate">{dept} — {sel.clientName || "Event"}</div>
                    {!onsiteOnly && dept === "Fabric" && upcomingFabricShort.length > 0 && (
                      <button type="button" onClick={() => setModal(m => m === "fabshort" ? null : "fabshort")} aria-pressed={modal === "fabshort"}
                        title={modal === "fabshort" ? "Close the fabric shortfalls" : "Upcoming events short on fabric — order ahead"}
                        className={"shrink-0 inline-flex items-center gap-1 whitespace-nowrap rounded-full ring-1 text-[11px] sm:text-[12px] font-semibold px-2.5 py-0.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 " + (modal === "fabshort" ? "bg-red-600 ring-red-600 text-white hover:bg-red-700" : "bg-red-50 ring-red-200 text-red-700 hover:bg-red-100")}>
                        <span aria-hidden="true">⚠</span>Fabric shortfalls · {upcomingFabricShort.length}
                      </button>
                    )}
                  </div>
                  {/* Wraps to a second line on a phone rather than truncating. Three facts are
                      joined here — date, venue, who touched it last — and a single line at 390px
                      always cut the third one mid-name, which is the one piece you would be
                      reading it for. Capped at two lines so a long venue cannot push the card
                      taller than the tiles it sits above; from sm there is room for one line and
                      it truncates as before. */}
                  {/* When and where first, in words ("23–24 Nov 2026 · Grand"); who booked / last edited it on a quieter line under it -
                      one run-on line of ISO dates, a repeated venue and two names read as a wall (owner ask 2026-11-21) */}
                  <div className="mt-0.5 text-[13px] sm:text-sm font-medium text-gray-700 leading-snug truncate" title={dateVenueLineOf(sel) || ""}>{prettyDateVenueOf(chipVenueKey != null && Array.isArray(sel.functionsDetail) ? { ...sel, functionsDetail: sel.functionsDetail.filter((f) => normVenue(f?.venue || sel?.venue || "") === chipVenueKey) } : sel) || "no date"}{chipVenueKey != null && <button type="button" onClick={() => setLoadStopPick({ eventId: sel.id, key: null })} className="ml-2 text-[11.5px] font-semibold text-blue-600 hover:text-blue-800">{"Show all venues"}</button>}</div>
                  {(sel.salesperson || deptData.updatedBy) && (
                    <div className="text-[11.5px] sm:text-xs text-gray-400 leading-snug truncate">{[sel.salesperson ? `Booked by ${sel.salesperson}` : "", deptData.updatedBy ? `edited by ${deptData.updatedBy}` : ""].filter(Boolean).join(" · ")}</div>
                  )}
                  {/* Site Supervisor — one per event (not per department, since the same person
                      oversees the whole booking onsite), assignable by anyone with this tab open
                      (same access as everything else here, no extra gate). Denormalized onto the
                      event order (siteSupervisorId/Name/Phone) rather than just an id, so Studio
                      can show who's assigned without fetching the supervisor roster itself. */}
                  {/* the Site-Supervisor-view-only role never picks the event's supervisor: no dropdown (owner ask 2026-11-20), the name only when there is one */}
                  {/* The event's supervisors: the ones fixed at its venue (Admin → Settings → Supervisors) and the ones added here -
                      "+ Add supervisor" adds one more, it never replaces (owner ask 2026-11-25). Names as text; the picker shows only
                      once the button is tapped; an added one has a × to take it off (a venue's one is changed in Admin). */}
                  {(() => {
                    const added = addedSupervisorsOf(sel);
                    const addedIds = new Set(added.map((s) => s.id).filter((x) => x != null && x !== ""));
                    const venueSups = venueSupervisorsOf(sel).filter((s) => !addedIds.has(s.id));
                    const shownIds = new Set([...addedIds, ...venueSups.map((s) => s.id)]);
                    const saveAdded = (list) => setEventOrders((prev) => prev.map((ev) => ev.id === sel.id ? withAddedSupervisors(ev, list) : ev));
                    const none = !added.length && !venueSups.length;
                    const canPickSup = isAdmin || hasIMSPerm(authUser, "events_supervisors"); // Admin, or anyone given "Assign Site Supervisors" in Users & Roles (owner ask 2026-11-30, Omapal); everyone sees the names
                    if (onsiteOnly) return none ? null : (
                      <div className="mt-1 flex items-center gap-1.5 text-xs min-w-0">
                        <span className="text-gray-500 shrink-0">👷 Site Supervisor</span>
                        <span className="font-medium text-gray-700 truncate">{[...venueSups, ...added].map((s) => s.name).join(", ")}</span>
                      </div>
                    );
                    return (
                      <div className="mt-1 flex items-center gap-1.5 text-xs min-w-0 flex-wrap">
                        <span className="text-gray-500 shrink-0">👷 Site Supervisor</span>
                        {none && <span className="text-gray-400">— unassigned —</span>}
                        {venueSups.map((s, i) => <span key={"v" + (s.id ?? s.name) + i} className="font-medium text-gray-700">{s.name}</span>)}
                        {added.map((s, i) => (
                          <span key={"a" + (s.id ?? s.name) + i} className="inline-flex items-center gap-0.5 font-medium text-gray-700">
                            {s.name}
                            {canPickSup && (
                              <button type="button" aria-label={`Remove ${s.name}`} title="Remove"
                                onClick={() => saveAdded(added.filter((_, j) => j !== i))}
                                className="w-4 h-4 inline-flex items-center justify-center rounded text-gray-400 hover:text-red-600 hover:bg-red-50 cursor-pointer leading-none">×</button>
                            )}
                          </span>
                        ))}
                        {canPickSup && (supPickFor === sel.id ? (
                          <select
                            autoFocus
                            value=""
                            onChange={(e) => {
                              const sup = supervisors.find((s) => s.id === e.target.value);
                              if (sup) saveAdded([...added, { id: sup.id, name: sup.name || "", phone: sup.phone || "" }]);
                              setSupPickFor(null);
                            }}
                            onBlur={() => setSupPickFor(null)}
                            onKeyDown={(e) => { if (e.key === "Escape") setSupPickFor(null); }}
                            className="min-w-0 border border-gray-200 rounded-md px-1.5 py-0.5 text-xs font-medium text-gray-700 bg-white cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-200"
                          >
                            <option value="">— choose —</option>
                            {supervisors.filter((s) => s.active !== false && !shownIds.has(s.id)).map((s) => (
                              <option key={s.id} value={s.id}>{s.name}</option>
                            ))}
                          </select>
                        ) : (
                          <button type="button" onClick={() => setSupPickFor(sel.id)}
                            className="shrink-0 inline-flex items-center rounded-md px-1.5 py-0.5 text-[11px] font-semibold text-blue-700 bg-blue-50 hover:bg-blue-100 cursor-pointer transition-colors">
                            + Add supervisor
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                  {/* Deal value — read-only mirror of Studio's negotiated amount (client_ledger),
                      written whenever Deal Check syncs. It stays frozen once booked by owner decision;
                      "pending" is the live build's drift since booking, shown here so ops sees the same
                      number Studio does, but only Studio can fold it into the deal value (Apply button
                      on the Summary hero) — this view has no action for it. */}
                  {sel.dealValue && (
                    <div className="text-xs mt-0.5 flex items-center gap-2 flex-wrap">
                      <span className="text-gray-500">Deal value <span className="font-semibold text-gray-900 tabular-nums">₹{Number(sel.dealValue.amount || 0).toLocaleString("en-IN")}</span></span>
                      {!!sel.dealValue.pending && (
                        <span className={"font-bold px-1.5 py-0.5 rounded text-[11px] " + (sel.dealValue.pending > 0 ? "bg-amber-100 text-amber-700" : "bg-red-100 text-red-700")}>
                          {sel.dealValue.pending > 0 ? "+" : ""}₹{Number(sel.dealValue.pending).toLocaleString("en-IN")} pending (not yet applied in Studio)
                        </span>
                      )}
                    </div>
                  )}
                  {/* Edit Access/per-user override — Planning tab, View but not Edit. Separate from
                      the actuals lock below (that's time-based and locks everyone equally once a
                      booking's done; this is a standing permission that applies regardless of time). */}
                  {!canEditPlanning && (
                    <div className="mt-1.5">
                      <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 text-xs">👁 View only — your access to Planning doesn't include editing</span>
                    </div>
                  )}
                  {/* ── Actuals lock banner (lib/ims/actualsLock.js) ──
                      Locked once this booking's last scheduled day (its last function, or its
                      dismantle crew's own day, whichever is later) passed the grace window set in
                      Admin → Settings → Site Supervisors. Shown in the event header, not inside any
                      one panel, since it governs the expenses/mandi/crew cards AND the on-site crew
                      panel at once. */}
                  {lock.locked && (
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full bg-gray-800 text-white">
                        🔒 Actuals locked{lock.autoLockAt ? ` since ${new Date(lock.autoLockAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : ""}
                      </span>
                      {isAdmin && (
                        <button type="button" onClick={() => setReopenPrompt(true)} className="font-semibold text-indigo-600 hover:text-indigo-800 underline underline-offset-2">Reopen for editing</button>
                      )}
                    </div>
                  )}
                  {lock.reopened && (
                    <div className="mt-1.5 flex items-center gap-2 flex-wrap text-xs">
                      <span className="inline-flex items-center gap-1 font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                        🔓 Reopened by {lock.reopenedBy} until {new Date(lock.reopenUntil).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                      </span>
                      {isAdmin && (
                        <button type="button" onClick={doRelockActuals} className="font-semibold text-gray-600 hover:text-gray-900 underline underline-offset-2">Lock again</button>
                      )}
                    </div>
                  )}
                  {/* Phone: the bell, EN | हि, download and View deck on their own line under the facts - beside the title they squeezed
                      "Tenting — Sahil" to "Te…" and broke the date over three lines (owner screenshot 2026-11-21) */}
                  <div className="sm:hidden mt-2">{actionIcons}</div>
                </div>
              </div>
              <div className="mt-2 pt-2 border-t border-gray-100 flex items-center gap-2 sm:mt-0 sm:pt-0 sm:border-0 sm:shrink-0">
                <div className="hidden sm:block">{actionIcons}</div>
                {viewSwitch}
              </div>
            </div>

            {/* ── SITE SUPERVISOR: THE TWO PDFs ──
                A Site-Supervisor-view-only person downloads the all-departments book or the Floral book (owner ask 2026-11-19); in
                Hindi unless they switch the EN | हिं toggle. Labelled buttons, always on screen, phone and desktop alike. */}
            {onsiteOnly && dept !== PAINT && (
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" onClick={downloadAllDeptsPdf} disabled={!sel || !!exporting}
                  className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold bg-gray-900 text-white hover:bg-gray-700 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">
                  {exporting === "download" ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-white/40 border-t-white animate-spin" /> : <IconDownload />}
                  <span>{exporting === "download" ? (exportNote || "Building the PDF…") : "All departments PDF"}</span>
                </button>
                {deptOptions.includes("Floral") && (
                  <button type="button" onClick={downloadFloralPdf} disabled={!sel || !!exporting || floralPdfWanted}
                    className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl text-sm font-semibold bg-white text-gray-800 ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-60 disabled:cursor-not-allowed transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2">
                    <span aria-hidden="true">🌸</span><span>Floral PDF</span>
                  </button>
                )}
              </div>
            )}

            {/* Recent changes — a salesperson can now add/remove/change items on a sold deal at any
                time, no approval needed (owner decision, replaces the old last-minute amendment gate).
                This is purely informational: what changed, who changed it, when — read-only, no
                action required. Written by StudioApp.jsx's reconcileSoldInventoryBlocks whenever this
                event's + this department's reserved items actually change. */}
            {(() => {
              if (!logOpen || !recentChanges.length) return null;
              const shown = logEntries.slice(logPageNow * LOG_PAGE, logPageNow * LOG_PAGE + LOG_PAGE);
              const firstNo = logPageNow * LOG_PAGE + 1, lastNo = firstNo + shown.length - 1;
              return (
                /* ── A SHEET THAT FITS ITS CONTENT ──
                   On a phone this was a full-screen white page, so one entry sat at the top of
                   an empty screen. Now it is a bottom sheet like the Planning / On-site panels:
                   as tall as the log, up to 85% of the screen, then it scrolls. */
                <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center sm:p-6">
                  <div className="absolute inset-0 bg-gray-900/30 backdrop-blur-md" onClick={() => setLogOpen(false)} />
                  <div role="dialog" aria-modal="true" aria-label="Activity log"
                    className="relative w-full sm:max-w-3xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl flex flex-col max-h-[85vh] sm:max-h-[88vh]">
                  {/* Grab handle: the platform's mark for "this is a sheet, swipe or tap out". */}
                  <div aria-hidden="true" className="sm:hidden pt-2 flex justify-center"><span className="w-9 h-1 rounded-full bg-gray-200" /></div>
                  <div className="shrink-0 px-4 pt-3 pb-3 flex items-start gap-3 border-b border-gray-100">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="text-[15px] font-semibold text-gray-900">Activity log</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-gray-100 text-gray-500 tabular-nums">{recentChanges.length}</span>
                      </div>
                      {/* One short line. The old subtitle restated the department and client the
                          page header already names, and "Read-only" is evident: there is nothing
                          here to edit. */}
                      <div className="mt-0.5 text-xs text-gray-500">Changes made in Studio</div>
                      {/* Whose changes: everyone, or one person's. Only when more than one person changed something. */}
                      {logPeople.length > 1 && (
                        <div role="group" aria-label="Filter by person" className="mt-2.5 -mx-1 px-1 flex gap-1.5 overflow-x-auto [scrollbar-width:none]">
                          {[["", recentChanges.length], ...logPeople].map(([p, n]) => {
                            const on = logBy === p;
                            return (
                              <button key={p || "__all"} onClick={() => setLogBy(p)} aria-pressed={on}
                                className={"shrink-0 h-8 px-2.5 rounded-full text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 "
                                  + (on ? "bg-blue-600 text-white" : "bg-gray-100 text-gray-600 hover:bg-gray-200 hover:text-gray-900")}>
                                {p || "All"}
                                <span className={"tabular-nums text-[10px] " + (on ? "text-blue-100" : "text-gray-400")}>{n}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                    <button onClick={() => setLogOpen(false)} aria-label="Close"
                      className="group shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-red-600 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 transition-colors">
                    {/* A drawn cross, not the ✕ character. The glyph is a font fallback away
                       from rendering at the wrong weight or off-centre, and it cannot be given
                       a real stroke width. Grey at rest, red on hover: a permanently red X reads
                       as a warning on a panel you are only reading. */}
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                    </svg>
                  </button>
                  </div>
                  <div ref={logListRef} className={"flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 " + (logPages > 1 ? "pb-2" : "pb-[max(1rem,env(safe-area-inset-bottom))]")}>
                  {/* A timeline, not a paragraph list. Each entry is one edit at one time, and a
                      dot with a connecting rule says that at a glance — the previous version ran
                      the author, the change and the timestamp together as prose, so telling two
                      entries apart meant reading both in full. */}
                  <div className="divide-y divide-gray-100">
                    {shown.map(r => (
                      <ChangeLogEntry key={r.id} items={r.items} by={r.requestedBy} when={relTime(r.requestedAt)} times={r.times}
                        stamp={r.requestedAt ? new Date(r.requestedAt).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : ""} />
                    ))}
                  </div>
                  </div>
                  {/* 10 entries a page: which ones these are of how many, and Previous / Next - kept below the list, outside its scroll */}
                  {logPages > 1 && (
                    <div className="shrink-0 px-4 pt-2.5 pb-[max(0.75rem,env(safe-area-inset-bottom))] border-t border-gray-100 flex items-center justify-between gap-3">
                      <button onClick={() => goLogPage(logPageNow - 1)} disabled={logPageNow === 0}
                        className="h-9 px-3 rounded-lg text-xs font-semibold text-gray-700 bg-white ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors">
                        ‹ Previous
                      </button>
                      <span className="text-[11px] text-gray-500 tabular-nums" aria-live="polite">{firstNo}–{lastNo} of {logEntries.length}</span>
                      <button onClick={() => goLogPage(logPageNow + 1)} disabled={logPageNow >= logPages - 1}
                        className="h-9 px-3 rounded-lg text-xs font-semibold text-gray-700 bg-white ring-1 ring-gray-200 hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 transition-colors">
                        Next ›
                      </button>
                    </div>
                  )}
                  </div>
                </div>
              );
            })()}

            {/* Sub-view switch (Planning / On-site) now lives in the event header above — it
                scopes the entire column, so it sits with the event rather than between cards. */}

            {/* This department's open requests from Supply → Production (Painter & Production in the Paint view) */}
            {opsView === "planning" && !onsiteOnly && <ProductionRequestsCard prodRequests={prodRequests} functions={functions} dept={dept} onZoom={setZoomImg}
              eventDates={new Set([sel?.date, ...(Array.isArray(sel?.functionsDetail) ? sel.functionsDetail.map(f => f?.fnDate || f?.date) : [])].map(d => String(d || "").slice(0, 10)).filter(Boolean))} />}

            {dept === PAINT && <PaintDeptView sel={sel} inventory={inventory} colourCatalogue={settings?.colourCatalogue} defaultPaintCost={Number(settings?.defaultPaintCostPerItem) || 400} zoneLabel={zoneLabelFor} onZoom={setZoomImg} />}

            {(opsView === "planning" || onsiteOnly) && dept !== PAINT && (<>

            {/* What stands permanently at each Fixed Venue for this department (read-only, from Settings → Fixed Venues). */}
            {!onsiteOnly && <FixedVenueStockCard fixedVenues={fvSettings.fixedVenues} inventory={inventory} dept={dept} catToDept={catToDept} settings={fvSettings} eventVenue={sel?.venue} onZoom={setZoomImg} />}

            {/* Department income (from Deal Check snapshot — matches Studio). Floral is split into real
                (mandi) vs artificial; Manpower uses the LIVE edited plan so crew edits move the total. */}
            {onsiteOnly ? null : deptIncome ? (() => {
              // The maths moved to the `income` memo so the PDF export and this panel cannot
              // drift: a head added here but not there would put two different breakdowns of the
              // same department in front of the same person.
              const { liveTotal } = income;
              return (
              <div className="space-y-3">
                {/* ── A READOUT, NOT CARDS ──
                    These figures open nothing. As a row of cards they were indistinguishable
                    from the tiles below — same size, same elevation, same rounded box — so the
                    page showed two identical rows and only one of them answered a click. A card
                    is a promise of interactivity; spending it on read-only numbers makes the
                    real targets harder to find.
                    So: one surface. The total sits on the left behind a blue rule, the heads
                    that make it up are stat columns beside it. Nothing here can be mistaken for
                    something to press. */}
                <div className={"rounded-2xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden " + GLASS}>
                  {/* The total is its own tier. Sharing a line with the heads made it just the
                      leftmost of four numbers; on its own row at twice their size it reads as
                      the figure the others add up to. */}
                  {/* ── EARNED vs SPENT, AS TWO CARDS ──
                      One shape for both, so the pair reads as a comparison rather than a headline
                      with a footnote. Same padding, same type scale, same ground — only the
                      figures differ. Equal min-widths keep them the same size whatever the two
                      numbers are, so neither looks more important because it has more digits.
                      ("Projected income" was a third card here and is gone: it was
                      deptIncome.total exactly as synced, while Total income is that same figure
                      with the snapshot crew swapped for the live crew plan. They differed only by
                      however much the crew had been edited since the sync — on an untouched deal,
                      by nothing but rounding.) */}
                  {/* A 2×2 grid below sm. With four cards on one flex row at min-w-0, a 390px
                      screen gave each about 70px, which clipped the figures and stacked the
                      captions a word per line. Two-up keeps earned beside spent and the figures
                      whole. From sm it is the flex row again, where the 210px minimum is what
                      keeps them equally sized whatever the numbers are. */}
                  <div className="px-3 sm:px-4 py-3 grid grid-cols-2 gap-2.5 sm:flex sm:items-stretch sm:gap-3 sm:flex-wrap">
                    {/* The earned figure is filled, not another grey box. It is the number the
                        whole panel is about and everything below is it taken apart, so it carries
                        the page's one block of colour. Its partner stays grey: two filled cards
                        would be a pair of headlines with nothing to compare them against. */}
                    {/* Tap for the heads it is made of (owner ask 2026-12-24) - the always-on strip was removed by request, so it opens on demand */}
                    <button type="button" onClick={() => setIncomeOpen(o => !o)} aria-expanded={incomeOpen} aria-controls="dept-income-breakdown"
                      className="text-left rounded-xl bg-blue-600 hover:bg-blue-700 active:scale-[0.98] transition px-3 sm:px-4 py-3.5 flex-1 min-w-0 sm:min-w-[210px] shadow-[0_2px_4px_rgba(37,99,235,0.25),0_14px_28px_-8px_rgba(37,99,235,0.6)] focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-400">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-blue-200">Total income</div>
                      <div className="mt-2 text-[22px] leading-none font-semibold text-white tabular-nums tracking-tight">{fmt(liveTotal)}</div>
                      <div className="mt-2 text-[11px] text-blue-100 flex items-center gap-1">From Deal Check · <span className="font-semibold text-white">Breakdown</span><span aria-hidden="true" className={"inline-block transition-transform " + (incomeOpen ? "rotate-180" : "")}>▾</span></div>
                    </button>
                    {/* Not synced from anywhere, unlike its neighbours — a plain manual figure the
                        department head types in themselves. Amber, not grey/blue, so it never looks
                        like another system-derived readout. */}
                    <div className="rounded-xl bg-amber-50 shadow-[0_8px_20px_-10px_rgba(15,23,42,0.3)] px-3 sm:px-4 py-3.5 flex-1 min-w-0 sm:min-w-[210px] ring-1 ring-amber-200">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-600">Sales discount</div>
                      <div className="mt-2 flex items-center gap-1">
                        <span className="text-[22px] leading-none font-semibold text-amber-900">₹</span>
                        <input type="number" min="0" value={discount}
                          onChange={e => saveDept({ discount: e.target.value === "" ? "" : Math.max(0, Number(e.target.value) || 0) })}
                          placeholder="0" className="w-full bg-transparent text-[22px] leading-none font-semibold text-amber-900 tabular-nums tracking-tight outline-none" />
                      </div>
                      <div className="mt-2 text-[11px] text-amber-700">Set by {dept} head</div>
                    </div>
                    <div className="rounded-xl bg-gray-50 shadow-[0_8px_20px_-10px_rgba(15,23,42,0.3)] px-3 sm:px-4 py-3.5 flex-1 min-w-0 sm:min-w-[210px] ring-1 ring-gray-200">
                      <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-500">Actual cost</div>
                      {/* Grey dash until something is logged. A ₹0 here would read as "spent
                          nothing", which is a different claim from "not recorded yet". */}
                      <div className={"mt-2 text-[22px] leading-none font-semibold tabular-nums tracking-tight " + (hasActuals && !opsLoading ? "text-gray-900" : "text-gray-300")}>{hasActuals && !opsLoading ? fmt(actualCost) : "—"}</div>
                      <div className="mt-2 text-[11px] text-gray-500">{opsLoading ? "Checking Ops…" : hasActuals ? "Actually spent" : "Not logged yet"}</div>
                    </div>
                    {/* Net = income − discount − actual cost. The bottom line the first three cards
                        add up to, so it gets its own colour rather than sharing grey/amber with a
                        component it's actually the result of. Actual cost counts as 0 here until
                        logged (Not logged yet ≠ spent nothing, but a net figure has to start somewhere). */}
                    {(() => {
                      const netAmount = liveTotal - (Number(discount) || 0) - (hasActuals ? actualCost : 0);
                      const neg = netAmount < 0;
                      return (
                        <div className={"rounded-xl shadow-[0_8px_20px_-10px_rgba(15,23,42,0.3)] px-3 sm:px-4 py-3.5 flex-1 min-w-0 sm:min-w-[210px] ring-1 " + (neg ? "bg-red-50 ring-red-200" : "bg-emerald-50 ring-emerald-200")}>
                          <div className={"text-[10px] font-semibold uppercase tracking-[0.06em] " + (neg ? "text-red-600" : "text-emerald-600")}>Net</div>
                          {/* while this department's Ops rows are still on their way the cost is not known yet: a dash, not a net that jumps */}
                          <div className={"mt-2 text-[22px] leading-none font-semibold tabular-nums tracking-tight " + (opsLoading ? "text-gray-300" : neg ? "text-red-900" : "text-emerald-900")}>{opsLoading ? "—" : fmt(netAmount)}</div>
                          <div className={"mt-2 text-[11px] " + (neg ? "text-red-700" : "text-emerald-700")}>{opsLoading ? "Checking Ops…" : "Income − discount − cost"}</div>
                        </div>
                      );
                    })()}
                  </div>
                  {/* The "What makes up this total" strip of income heads was removed by request as an always-on strip; it now opens
                      from the Total income card (owner ask 2026-12-24: "isme pta kese chlega konsa price hai click krke breakdown dikha do"). */}
                  {incomeOpen && (
                    <div id="dept-income-breakdown" className="mx-3 sm:mx-4 mb-3 rounded-xl bg-white ring-1 ring-blue-100 overflow-hidden">
                      <div className="px-3 sm:px-4 py-2 bg-blue-50 text-[11px] font-semibold uppercase tracking-[0.06em] text-blue-700">What makes up this total</div>
                      <ul className="divide-y divide-gray-100">
                        {income.shown.map((r) => {
                          const note = r.label === "Manpower"
                            ? "crew as in Planning" // IMS's own crew figure only - not what Deal Check sent beside it (owner 2026-12-27: "manpower mai ims wala hi dikhao")
                            : r.label === "Artificial flowers" ? "own stock · also on Inventory blocked"
                            : r.label === "Inventory rental" ? "rental of this department's items in the deal"
                            : r.label === "Transport" && transportSentNow ? `${transportSentNow.trips} truck${transportSentNow.trips === 1 ? "" : "s"} sent × ${fmt(Math.round(transportSentNow.rate))}`
                            : "";
                          return (
                            <li key={r.label} className="px-3 sm:px-4 py-2 flex items-baseline justify-between gap-3">
                              <span className="min-w-0">
                                <span className="text-[13px] font-medium text-gray-800">{r.label}</span>
                                {note && <span className="block text-[11px] text-gray-500">{note}</span>}
                              </span>
                              <span className="flex items-baseline gap-2 shrink-0">
                                <span className="text-[11px] text-gray-400 tabular-nums">{income.pct(r.value)}%</span>
                                <span className="text-[13px] font-semibold text-gray-900 tabular-nums">{fmt(r.value)}</span>
                              </span>
                            </li>
                          );
                        })}
                        {income.gap !== 0 && (
                          <li className="px-3 sm:px-4 py-2 flex items-baseline justify-between gap-3">
                            <span className="text-[13px] font-medium text-gray-800">Other / rounding</span>
                            <span className="text-[13px] font-semibold text-gray-900 tabular-nums">{fmt(income.gap)}</span>
                          </li>
                        )}
                        <li className="px-3 sm:px-4 py-2 flex items-baseline justify-between gap-3 bg-gray-50">
                          <span className="text-[13px] font-semibold text-gray-900">Total income</span>
                          <span className="text-[13px] font-bold text-gray-900 tabular-nums">{fmt(liveTotal)}</span>
                        </li>
                      </ul>
                    </div>
                  )}
                </div>
              </div>
              );
            })() : (
              <div className="bg-amber-50 rounded-lg px-4 py-3 text-xs text-amber-800">No Deal Check breakdown synced yet for this event. In Studio → Deal Check → <b>Dept Income</b>, click <b>📤 Sync to IMS Dept Ops</b> to push the numbers here.</div>
            )}

            {/* ── FLOWER BUYING FOR A DATE NOT ON THIS BOOKING ── (owner ask 2026-12-27, mehak 27th Dec) an archived or
                no-longer-matching mandi list whose date is not any date of this booking now - still counted in Actual cost, so it is
                named here to be checked (lib/ims/strayMandi). */}
            {(() => {
              const stray = dept === "Floral" ? strayMandiLists(deptData, sel?.functionsDetail) : [];
              if (!stray.length) return null;
              const sum = stray.reduce((s, x) => s + x.total, 0);
              const dayLabel = (d) => { const t = new Date(d + "T00:00:00"); return Number.isNaN(t.getTime()) ? d : t.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }); };
              return (
                <div className="rounded-xl bg-white ring-1 ring-red-300 shadow-[0_1px_2px_rgba(16,24,40,0.05)] px-4 py-3 flex items-start gap-3" role="status">
                  <span aria-hidden="true" className="w-6 h-6 shrink-0 rounded-full bg-red-50 text-red-600 flex items-center justify-center text-[13px]">⚠</span>
                  <div className="min-w-0">
                    <div className="text-[14px] font-semibold text-red-800">{fmt(Math.round(sum))} of flower buying is for a date not on this booking</div>
                    <ul className="mt-1 space-y-0.5">
                      {stray.map((x, i) => (
                        <li key={i} className="text-[12.5px] text-gray-700 flex flex-wrap items-baseline gap-x-1.5">
                          <span className="font-medium text-gray-900">{x.label || "Function"}</span>
                          <span>· {dayLabel(x.date)}{x.venue ? ` · ${x.venue}` : ""}</span>
                          <span className="font-semibold text-gray-900 tabular-nums">{fmt(Math.round(x.total))}</span>
                          {x.source === "archived" && <span className="text-gray-400">(archived list)</span>}
                        </li>
                      ))}
                    </ul>
                    <div className="mt-1 text-[11.5px] text-gray-500">It is counted in Actual cost. If it belongs to another booking, ask Admin to move it there.</div>
                  </div>
                </div>
              );
            })()}

            {/* ── CHANGED IN THE LAST 48 HOURS ── (owner ask 2026-11-15) what changed on this event, where and by whom - this
                department's own lines first and clickable (they open their block); other departments' for context. */}
            {(() => {
              // the Site-Supervisor-view-only role sees the entries of the two blocks it has (Inventory blocked, Manpower plan) - a crew edit shows here
              const list = deptChangesOf(sel.id).filter((c) => !onsiteOnly || c.section === "inv" || c.section === "mp");
              if (!list.length) return null;
              return (
                <div className="rounded-xl bg-white ring-1 ring-amber-300 shadow-[0_1px_2px_rgba(16,24,40,0.05)] overflow-hidden" role="status">
                  {/* the Activity log's own look (owner ask 2026-11-15) - an amber head so it still reads as a warning */}
                  {/* the head is the toggle: shut by default (owner ask 2026-11-25), the count says how much is inside */}
                  <div role="button" tabIndex={0} aria-expanded={changesOpen} onClick={(e) => { if (e.target?.closest?.("button")) return; setChangesOpen(o => !o); }}
                    onKeyDown={e => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); setChangesOpen(o => !o); } }}
                    className={"px-4 py-2.5 flex items-center gap-2 bg-amber-50 cursor-pointer select-none hover:bg-amber-100/60 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-400 " + (changesOpen ? "border-b border-amber-200" : "")}>
                    <span aria-hidden="true" className="w-6 h-6 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center text-[13px]">⚠</span>
                    <span className="text-[14px] font-semibold text-amber-900">Changed in the last 48 hours</span>
                    <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-amber-100 text-amber-800 tabular-nums">{list.length}</span>
                    {/* OK (owner ask 2026-11-20): the department head says they have seen these - the list and the calendar's alert mark go,
                        for them (per person, markChangesSeen). Department heads only, and only for their own department; it used to happen
                        when they downloaded the PDF. Anything changed after shows again. */}
                    {isDeptHead && !onsiteOnly && myDepts.includes(dept) && (
                      <button type="button" onClick={() => markChangesSeen([dept], Math.max(0, ...list.map((c) => Number(c.at) || 0)))}
                        title="Mark these changes as seen - the list and the alert on the calendar go away for you until something changes again"
                        className="ml-auto inline-flex items-center gap-1 h-8 px-3.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[12px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 focus-visible:ring-offset-1">
                        ✓ OK
                      </button>
                    )}
                    {/* open / shut, at the right end (after OK when there is one) */}
                    <span aria-hidden="true" className={"shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-800 " + (isDeptHead && !onsiteOnly && myDepts.includes(dept) ? "" : "ml-auto")}>
                      {changesOpen ? "Hide" : "Show"}
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" className={"transition-transform duration-150 " + (changesOpen ? "-rotate-90" : "rotate-90")}><path d="M5 3.5 L8.5 7 L5 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                    </span>
                  </div>
                  {/* every entry of the 48 hours, no "show all" - the list scrolls; anything older is in the Activity log. An entry opens
                      the block it changed (goToChange). */}
                  {changesOpen && (<>
                  <div className="max-h-[360px] overflow-y-auto overscroll-contain px-4 divide-y divide-gray-100">
                    {list.map((c, i) => {
                      const canGo = deptOptions.includes(c.dept);
                      const entry = (
                        <ChangeLogEntry items={c.section === "inv" ? c.items : null} title={`${c.label} updated`} note={c.section === "inv" ? "" : c.text} by={c.by} when={agoText(c.at, lockNow)}
                          stamp={new Date(c.at).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}
                          sub={c.section === "inv" ? c.label : ""} times={c.times}
                          trailing={canGo ? <span aria-hidden="true" className="text-amber-700 font-semibold">›</span> : null} />
                      );
                      return canGo
                        ? <div key={i} role="button" tabIndex={0} onClick={() => goToChange(c)} onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); goToChange(c); } }}
                            title={`Open ${c.label}`} className="-mx-2 px-2 rounded-lg cursor-pointer hover:bg-amber-50/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 transition-colors">{entry}</div>
                        : <div key={i}>{entry}</div>;
                    })}
                  </div>
                  <div className="px-4 py-2 border-t border-gray-100">
                    <button type="button" onClick={() => setLogOpen(true)} className="text-[11px] font-semibold text-amber-800 hover:text-amber-950">
                      Older changes → Activity log
                    </button>
                  </div>
                  </>)}
                </div>
              );
            })()}

            {/* ── THE TILE GRID ──
                One tile per content block, four to a row. Each carries the one figure you open
                the block for, so the common case — "what is the manpower cost" — is answered
                without opening anything at all. */}
            {(() => {
              const n = (v, s) => `${v} ${s}${v === 1 ? "" : "s"}`;
              // Beside the Inventory blocked figure (owner ask 2026-12-24: "price ke aage mention krdo"): why it is more than the income's
              // rental + artificial (+ truss / fabric heads) - late changes and truck extras are held and priced here but not billed, and a
              // kit's parts listed under their own department as well (or any other list-vs-Deal-Check difference) show as the list's extra.
              const invTileNote = () => {
                if (!deptIncome) return null;
                const extra = Math.round(invBlockedTotal - income.invInIncome);
                const parts = [
                  `${fmt(income.invInIncome)} in income`,
                  lateChargesTotal > 0 && `+${fmt(lateChargesTotal)} late changes`,
                  truckExtraTotal > 0 && `+${fmt(truckExtraTotal)} added on trucks`,
                  extra > 0 ? `+${fmt(extra)} extra in list` : extra < 0 ? `−${fmt(-extra)} less in list` : null,
                ].filter(Boolean);
                // a list of parts: each is kept on one line where it is shown (a lone "+" was left at a line end on a narrow tile)
                return parts.length > 1 ? parts : null;
              };
              const tiles = [
                dept === "Fabric" && elementPlanOf().rows.length > 0 && (() => {
                  // "Fabric plan": the overlay / cushion cover choices to decide
                  const rows = elementPlanOf().rows;
                  const decided = rows.filter(r => r.status === "decided").length;
                  const bad = rows.filter(r => r.status === "short").length;
                  return { k: "fabreq", icon: "🧵", title: "Fabric plan", sub: bad ? <span className="text-red-600 font-semibold">{bad} need{bad === 1 ? "s" : ""} attention · {decided} of {rows.length} decided</span> : `${decided} of ${rows.length} decided`, ...(bad ? { tone: "bg-red-50", alert: true } : {}) };
                })(),
                { k: "inv", icon: "📦", title: "Inventory blocked", sub: n(invBase.length, "item") + " held" + (truckExtraRows.length ? ` · +${n(truckExtraRows.length, "item")} on trucks` : ""), value: fmt(invBlockedTotal + truckExtraTotal + lateChargesTotal), valueNote: onsiteOnly ? null : invTileNote(), shortList: invShortItems, buyList: fabricBuy.lines },
                dept === "Tenting" && carpetPlanOf().rows.length > 0 && (() => {
                  const rows = carpetPlanOf().rows;
                  const decided = rows.filter(r => r.status === "decided").length;
                  const bad = rows.filter(r => r.status === "short" || r.status === "none").length;
                  return { k: "carpet", icon: "🟥", title: "Carpet plan", sub: bad ? <span className="text-red-600 font-semibold">{bad} floor{bad === 1 ? "" : "s"} need{bad === 1 ? "s" : ""} attention · {decided} of {rows.length} decided</span> : `${decided} of ${rows.length} floor${rows.length === 1 ? "" : "s"} decided`, ...(bad ? { tone: "bg-red-50", alert: true } : {}) };
                })(),
                dept === "Tenting" && trussPlanOf().length > 0 && { k: "truss", icon: "🏗️", title: "Truss plan", sub: n(trussPlanOf().length, "truss") + " · pillars, beams, fabric" },
                { k: "mp", icon: "👷", title: "Manpower plan", sub: mpChanged ? <span className="text-red-600 font-semibold">⚠ Deal changed since you last looked</span> : (mpRows.length ? n(mpRows.length, "crew line") : "no crew assigned") + (opsCasualTotal > 0 ? ` · ${fmt(opsCasualTotal)} dihari paid via Ops` : ""), value: fmt(mpTotalShown), ...(mpChanged ? { tone: "bg-red-50", alert: true } : {}) },
                { k: "actuals", icon: "🧾", title: "Actuals", sub: opsLoading ? "checking Ops…" : hasActuals ? "real spend logged" : "nothing logged yet", value: hasActuals && !opsLoading ? fmt(actualCost) : null },
                // ── TRUCKS & RETURN ── (owner ask 2026-11-25) Truck planning and the Dismantle plan were two tiles for one journey -
                // out to the event and back. One tile now, saying where both stand; it opens on "Going" with a "Return" tab beside it.
                (() => {
                  // opened for one venue: only its trucks (stopTrucks)
                  const fullHere = loadView ? stopTrucks.reduce((s, t) => s + tripsOf(t).filter(tr => (truckOccs[tr.id]?.used || 0) >= 0.999).length, 0) : fullTrucks;
                  const goingTxt = stopTrucks.length ? n(stopTrucks.length, "truck") + (fullHere ? ` · ${fullHere} full` : "") : "no trucks yet";
                  const hasReturn = SHOW_DISMANTLE_IN_PLANNING && dismantleItems.length > 0;
                  const left = hasReturn ? dismantleItems.filter(it => unroutedQty(it) > 0).length : 0;
                  const returnTxt = !hasReturn ? "nothing to route" : left ? n(left, "item") + " left to route" : "all routed";
                  return { k: "truck", also: ["dism", "challans"], icon: "🚚", title: "Trucks & dismantle", sub: (
                    // a two-column grid: the label column is as wide as its longest word ("DISMANTLE" ran into its text in a fixed 3rem)
                    <span className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-2 gap-y-0.5">
                      <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 whitespace-nowrap">{"Going"}</span><span>{goingTxt}</span>
                      <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 whitespace-nowrap">{"Dismantle"}</span><span className={left ? "text-amber-700 font-semibold" : ""}>{returnTxt}</span>
                    </span>
                  ) };
                })(),
              ].filter((t) => t && (!onsiteOnly || t.k === "inv" || t.k === "mp")); // Site-Supervisor-view-only: Inventory blocked and the Manpower plan (the Department Head's own panel) only
              return (
                <div className={GRID}>
                  {tiles.map(t => (
                    /* No drawn outline. Separation comes from the slate-100 page ground under a
                       white fill, plus a two-layer shadow — a tight 1px one that reads as the
                       card's edge and a wide soft one that lifts it off the ground. The tinted
                       tiles (red for a shortfall, sky for receiving) separate by fill alone. */
                    <button key={t.k} onClick={() => setModal(t.k)}
                      /* Clicking the open tile again closes it — with the block inline, the tile
                         is a toggle, not a launcher. The open one is ringed so you can tell at a
                         glance which of the five the panel below belongs to. */
                      // a tile also stands for the blocks in t.also (Trucks & return: its "Return" tab is the dismantle block)
                      onClickCapture={e => { if (modal === t.k || (t.also || []).includes(modal)) { e.stopPropagation(); setModal(null); } }}
                      className={"group text-left rounded-xl p-3 sm:p-3.5 h-full flex flex-col transition-[transform,box-shadow] duration-150 shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] hover:-translate-y-0.5 hover:shadow-[0_4px_8px_rgba(15,23,42,0.1),0_22px_40px_-12px_rgba(15,23,42,0.45)] " + (modal === t.k || (t.also || []).includes(modal) ? "ring-2 ring-blue-500 " + (t.tone || "bg-white/90") : (t.tone || GLASS))}>
                      {/* Icon above the title on a phone, beside it from sm. Two to a row a tile
                          is ~170px; with a 36px icon beside it the title had ~110px and
                          "Inventory blocked" broke over two lines. Stacked, the title gets the
                          tile's full width and every tile reads top-down the same way: mark,
                          name, detail, figure. */}
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                        <span aria-hidden="true" className={"shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-base leading-none " + (t.alert ? "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)]" : "bg-gray-100")}>{t.icon}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-gray-900 leading-snug">{t.title}</div>
                          <div className="text-[11px] text-gray-500 leading-snug mt-0.5">{t.sub}</div>
                          {t.shortList?.length > 0 && <div className="mt-1 text-[11px] font-semibold text-red-700 leading-snug" title={`Short: ${shortNames(t.shortList, 99)}`}><span aria-hidden="true">⛔</span> {`Short: ${shortNames(t.shortList, 2)}`}</div>}
                          {t.buyList?.length > 0 && <div className="mt-1 text-[11px] font-semibold text-amber-800 leading-snug">{"🧵 To buy: " + t.buyList.slice(0, 2).map(l => `${l.colour} ${l.label} ${l.buy}${l.unit}`).join(" · ") + (t.buyList.length > 2 ? ` +${t.buyList.length - 2} more` : "")}</div>}
                          {(() => {
                            const c = (changedByEo.get(sel.id) || []).find(x => x.dept === dept && x.section === t.k);
                            return c ? <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5" title={`${c.label} · ${c.by} · ${agoText(c.at, lockNow)}${c.text ? ` — ${c.text}` : ""}`}>{`⚠ Updated ${agoText(c.at, lockNow)}`}</div> : null;
                          })()}
                        </div>
                        {/* gray-300 put this at ~1.5:1 on white — present in the markup, absent
                            on screen. gray-500 is 4.8:1, and it darkens on hover so the chevron
                            confirms the whole tile is the target, not just the corner it sits in.
                            Hidden below sm: at a 170px column it cost real width the title needed,
                            and on a touch screen there is no hover state for it to explain. */}
                        <span aria-hidden="true" className="hidden sm:block shrink-0 text-gray-500 group-hover:text-gray-900 text-base font-semibold leading-none transition-colors">›</span>
                      </div>
                      {/* Only tiles that HAVE a headline figure reserve room for one — an empty
                          line on the others would read as a number that failed to load. */}
                      {t.value && <div className="mt-auto pt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
                        <span className="text-[17px] leading-none font-semibold text-gray-900 tabular-nums tracking-tight">{t.value}</span>
                        {t.valueNote && <span className="text-[10.5px] leading-snug text-gray-500 tabular-nums">{t.valueNote.map((x, i) => <Fragment key={i}>{i ? " · " : ""}<span className="whitespace-nowrap">{x}</span></Fragment>)}</span>}
                      </div>}
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* ── THE BODIES ──
                Every block below stays exactly where it was written. This wrapper is `hidden`
                until a tile is picked, at which point it becomes the dialog and the one block
                whose key matches un-hides itself (see modalCls). */}
            {/* ── OPENS IN PLACE, UNDER THE TILES ──
                Not a dialog any more. A block is its tile's own detail, so it belongs directly
                beneath the row you clicked rather than over the top of the page — the tiles, the
                income cards and the event header all stay in view while you read it.
                Same mechanic as before: every block still lives here and hides itself unless it
                is the open one (modalCls), so nothing had to be moved or re-parented. */}
            <div data-ops-panel onClick={onPanelBackdrop} className={modal && (!onsiteOnly || modal === "inv" || modal === "mp") ? PANEL_WRAP : "hidden"}>
              <div className={PANEL_CARD}>
                {/* NOT sticky from sm up. It was, back when this panel was a dialog with its own
                    scroll — but inline the page scrolls instead, so a sticky bar just hovers over
                    the block underneath and covered the first block's subtitle permanently.
                    Nothing is lost by letting it scroll away: the tile above toggles the panel
                    shut, and Escape still closes it. On a phone it is pinned by the flex column
                    instead — the body scrolls under it — so the close button is always reachable
                    without scrolling a sheet back to the top. */}
                <div className="absolute -top-12 right-3 sm:static sm:shrink-0 sm:px-2 sm:pt-2 sm:pb-1 sm:flex sm:items-center sm:justify-end">
                  <button onClick={() => setModal(null)} aria-label="Close"
                    className="group shrink-0 w-10 h-10 rounded-full bg-white shadow-lg text-gray-600 sm:w-8 sm:h-8 sm:rounded-lg sm:bg-transparent sm:shadow-none sm:text-gray-400 flex items-center justify-center hover:text-red-600 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 transition-colors">
                    {/* A drawn cross, not the ✕ character. The glyph is a font fallback away
                       from rendering at the wrong weight or off-centre, and it cannot be given
                       a real stroke width. Grey at rest, red on hover: a permanently red X reads
                       as a warning on a panel you are only reading. */}
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
                <div className={PANEL_BODY}>

            {/* Fabric: stock vs requirement + shortfall (Fabric dept only) */}
            {dept === "Fabric" && (
              <div className="space-y-3">
                {/* Prior heads-up: any upcoming event short on fabric */}
                {upcomingFabricShort.length > 0 && (
                  <div className={"bg-red-50 rounded-xl overflow-hidden" + modalCls("fabshort")}>
                    <div className="px-4 py-2.5 bg-red-100/70 text-sm font-bold text-red-800">⚠️ {upcomingFabricShort.length} upcoming fabric shortfall{upcomingFabricShort.length > 1 ? "s" : ""} — order ahead</div>
                    <div className="">
                      {upcomingFabricShort.map((s, i) => (
                        <div key={i} className="flex items-center justify-between px-4 py-1.5 text-xs">
                          <span className="text-red-800 inline-flex items-center gap-1.5"><b>{s.fabric}</b> · <Swatch name={s.colour} hex={s.hex} />{s.colour}</span>
                          <span className="text-red-700">{s.newTierOnly ? <>short <b>{s.short} {s.unit}</b> of <b>New</b> stock specifically</> : <>short <b>{s.short} {s.unit}</b></>} for {s.event} on <b>{s.date}</b>{s.contended ? " (shared with another same-day event)" : ""}</span>
                        </div>
                      ))}
                    </div>
                    <div className="px-4 py-1.5 text-[10px] text-red-500">Total available counts Old + New stock. Update live quantities in Planning → Fabric Stock after each washing cycle.</div>
                  </div>
                )}
              </div>
            )}

            {/* Blocked inventory */}
            {/* No overflow-hidden here (unlike its sibling cards) — every child below is inset with
                its own margin/padding and never touches this card's edges, so the rounded corners
                were never actually at risk of a square-cornered child bleeding past them. Dropping it
                is what lets the column header's `sticky` below attach to the PAGE's real scroll
                instead of being trapped inside this card's own box (overflow-hidden makes an element
                its own scroll container for sticky-positioning purposes, which is exactly what broke
                the first attempt at pinning it). */}
            <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)]" + modalCls("inv")}>
              {/* Summary strip. Tinted blue rather than grey and the figure set in a white pill:
                  with the rows below now white cards on a light ground, a grey header read as
                  one more row instead of as the thing they add up to. */}
              {/* No flex-wrap. It was wrapping on a phone — title on one line, the figure dropped
                  onto a second — which doubled the strip's height for a caption and a number that
                  both fit once the title is allowed to truncate. min-w-0 on the text block is what
                  lets it truncate rather than push the figure off the row. */}
              <div className="m-2.5 mb-0 px-2.5 py-2 rounded-xl bg-blue-50 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <span aria-hidden="true" className="shrink-0 w-8 h-8 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-sm leading-none">📦</span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-gray-900 leading-snug sm:truncate">Inventory blocked for {dept}</div>
                    <div className="text-[10px] text-gray-500 truncate">{invShown.length} item{invShown.length === 1 ? "" : "s"} held for {invScoped ? "this function" : "this event"}{!invScoped && truckExtraTotal > 0 ? ` · incl. ${fmt(truckExtraTotal)} added on trucks` : ""}</div>
                  </div>
                </div>
                <div className="shrink-0 rounded-lg bg-white px-2.5 py-1 text-[15px] font-bold text-gray-900 tabular-nums whitespace-nowrap shadow-[0_1px_2px_rgba(16,24,40,0.06)]">{/* the event's total takes in what was added on trucks (owner 2026-11-25: "overall cost update ni kr ra"); a function's view leaves them out - they are not tied to one function */}{fmt(invScoped ? invShownTotal : invBlockedTotal + truckExtraTotal)}</div>
              </div>
              {/* a ♻ Repeat with nothing set up at its venue just before: loaded like a new item (lib/repeatGuard, venue audit 2026-11-27) */}
              {(atVenueOf.repeatWithoutSetup || []).length > 0 && (
                <div role="alert" className="m-2.5 mb-0 px-3 py-2 rounded-xl bg-amber-50 ring-1 ring-amber-200 text-[12px] text-amber-900">
                  <b>{"Repeat with nothing set up here before:"}</b>{" "}
                  {atVenueOf.repeatWithoutSetup.map((u) => [mpFns[u.fi]?.type, u.venue, u.date].filter(Boolean).join(" · ")).join(", ")}
                  {" - "}{"its items are listed to bring. Ask sales to check the Repeat chips in Build."}
                </div>
              )}
              {/* what is short, first thing under the head (owner ask 2026-11-15) - each item and how many are missing */}
              {invShortItems.length > 0 && (
                <div role="alert" className="m-2.5 mb-0 px-3 py-2 rounded-xl bg-red-50 ring-1 ring-red-200 text-red-700">
                  <div className="text-[12.5px] font-semibold"><span aria-hidden="true">⛔</span> {`${invShortItems.length} ${invShortItems.length === 1 ? "item" : "items"} short`}</div>
                  <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-[12px]">
                    {invShortItems.map((it, i) => <span key={it.id || i} className="tabular-nums">{`${it.name} ×${it.shortQty}${it.outOfStock ? " · out of stock" : ""}`}</span>)}
                  </div>
                </div>
              )}
              {fnChipRow(invFn, setInvFn)}
              {/* The same Department Income table Deal Check shows, opened here — this department's lines, a
                  chip for each other department, and how the blocked-inventory list adds up. */}
              {invShown.length > 0 && (
                <div className="mx-2.5 mt-2">
                  <button onClick={() => setDcModalOpen(true)}
                    className="text-[12px] font-semibold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1.5">
                    🏦 Deal Check breakdown — {dept}
                  </button>
                </div>
              )}
              {invWholeOnly > 0 && (
                <div className="m-2.5 mb-0 px-2.5 py-2 rounded-xl bg-gray-50 text-[11px] text-gray-500">{invWholeOnly} item{invWholeOnly === 1 ? " is" : "s are"} not in any of this function's zones (production, fabric and the like) — see All functions.</div>
              )}
              {/* ── FABRIC TO BUY FOR THIS EVENT ── (owner ask 2026-11-28, Kanishk QA: "that information has to
                  go to IMS dept ops... so ops knows to purchase that item") — the OPPOSITE of the blocked-items
                  list above: those are physical stock held with no Deal Check price; this is billed in Deal
                  Check (the Truss tab's own per-zone shortfall warning) with NO physical stock to back it.
                  Same maths Studio's own Deal Check Buying tab shows, pooled against every other live event on
                  this event's date (same shelf, same day) and joined to each tier's real PO status - so ops can
                  tell "already raised/bought/credited" from "not yet, IMS hasn't run its scan" at a glance. */}
              {dept === "Fabric" && !onsiteOnly && (fabricBuy.lines.length > 0 || fabricBuy.unassigned.length > 0 || fabricBuy.otherPOs.length > 0) && (
                <div className="m-2.5 mb-0 rounded-xl bg-rose-50/70 ring-1 ring-rose-200 overflow-hidden">
                  <div className="px-3 pt-2 pb-1.5">
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-rose-700">🧵 Fabric to buy for this event{invScoped ? " · whole event" : ""}</div>
                    <div className="text-[10.5px] text-rose-700/80 mt-0.5">Billed in Deal Check, more than the shelf holds — bought automatically, not blocked from stock.</div>
                  </div>
                  {fabricBuy.lines.length > 0 && (
                    <div className="divide-y divide-rose-100/70">
                      {fabricBuy.lines.map(l => {
                        const poText = (po, tierLabel) => {
                          if (!po) return null;
                          const s = po.state;
                          const map = {
                            raised: `PO raised · ${po.po?.poNumber || ""} · ${po.po?.qty ?? ""} ${l.unit}`,
                            billed: `Bought · ${po.po?.billed?.vendor || "vendor logged"}`,
                            crediting: "Adding to stock…",
                            credited: `Received into stock ${po.po?.credited?.at ? new Date(po.po.credited.at).toLocaleDateString("en-IN") : ""}`,
                            cancelled: `Cancelled by ${po.po?.cancelled?.by || "ops"} — not being bought`,
                            covered: `Covered by ${po.po?.poNumber || "an earlier PO"} (bought for ${po.po?.fabric?.needDate || "an earlier date"})`,
                            none: "Not raised yet — the system raises it automatically while IMS is open",
                          };
                          return <div key={tierLabel} className={"text-[10.5px] " + (s === "cancelled" ? "text-red-700 font-semibold" : s === "credited" ? "text-emerald-700" : "text-gray-500")}>{tierLabel}: {map[s]}</div>;
                        };
                        return (
                          <div key={`${l.kind}|${l.colourKey}`} className="px-3 py-2 flex items-start gap-2.5">
                            {l.photo
                              ? <img loading="lazy" decoding="async" src={l.photo} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0 border border-rose-200" />
                              : <span className="w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-base" style={{ background: l.hex || "#F7F1E0" }}>{l.emoji}</span>}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-[12.5px] font-semibold text-gray-900 truncate">{l.label} · {l.colour}</div>
                                <div className="shrink-0 text-right">
                                  <div className="text-[13.5px] font-bold text-gray-900 tabular-nums">{l.buy} {l.unit} <span className="text-[10.5px] font-semibold text-gray-500">to buy</span></div>
                                </div>
                              </div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                {l.needOld > 0 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-700">Old {l.needOld}</span>}
                                {l.needNew > 0 && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-violet-100 text-violet-700">New {l.needNew}</span>}
                                {!l.inStock && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700">Not in Fabric Stock</span>}
                                {l.hiddenInBuild && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-500">Hidden in Build</span>}
                              </div>
                              {/* A line only ever reaches this card when THIS event's own need for that colour is
                                  above 0 (fabricBuyLinesFromNeed's ownQ>0 guard, owner report 2026-11-30: a
                                  zero-own-need line was showing here driven entirely by a same-day event's own
                                  demand, e.g. "needs 0 · 2 to buy · same day as Kamal"). Naming the other event's
                                  own qty here still matters for the remaining case - this event DOES need some,
                                  but the shortfall is bigger because Kamal shares the shelf. */}
                              <div className="text-[10.5px] text-gray-500 mt-1 tabular-nums">needs {l.qty} {l.unit} · in stock {l.stockOld} old + {l.stockNew} new{l.sharedWith.length > 0 ? ` · same day as ${l.sharedWith.map(s => `${s.client} (${s.qty} ${l.unit})`).join(", ")}` : ""}</div>
                              {poText(l.po.old, "Old")}
                              {poText(l.po.new, "New")}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {fabricBuy.unassigned.length > 0 && (
                    <div className="px-3 py-2 border-t border-rose-100/70">
                      {fabricBuy.unassigned.map((u, i) => (
                        <div key={i} className="text-[10.5px] text-gray-500">{u.qty} {u.unit} of {u.label} has no colour picked — it can't be bought until one is picked (Deal Check → Truss).</div>
                      ))}
                    </div>
                  )}
                  {fabricBuy.otherPOs.length > 0 && (
                    <div className="px-3 py-2 border-t border-rose-100/70">
                      <div className="text-[9.5px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-1">Purchases for this event</div>
                      {fabricBuy.otherPOs.map(p => (
                        <div key={p.id} className="text-[10.5px] text-gray-600 flex items-center justify-between gap-2">
                          <span className="truncate">{p.item || p.fabric?.colour || "Fabric"}</span>
                          <span className={"shrink-0 font-semibold " + (p.status === "Credited" ? "text-emerald-700" : p.status === "Cancelled" ? "text-red-700" : "text-gray-500")}>{p.status}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="px-3 py-1.5 border-t border-rose-100/70 text-[9.5px] text-rose-700/70">Purchase orders: Supply → Purchase → 🧵 Fabric — bought automatically</div>
                </div>
              )}
              {/* ── ARTIFICIAL FLOWERS & GREENS ── (owner ask 2026-11-11) Floral's held stock includes the artificial bunches Deal Check
                  worked out (floralPlan.artificial): flowers and greens in bunches and kg, and the flowers by colour - how many kg of each
                  colour's bunches to pull (the Color Split, from the Flower Palette). The whole event's, as Deal Check gives it. */}
              {dept === "Floral" && fp.artificial && ((fp.artificial.flowerBunches || 0) > 0 || (fp.artificial.greenBunches || 0) > 0) && (() => {
                // A function tab shows that function's OWN artificial stock and colours (owner report 2026-12-09: Mehendi's tab listed Pastel,
                // a colour only Wedding uses, because every tab showed the whole event's split). Without that function's saved figures it
                // falls back to the whole event, as before, and says so.
                const a0 = fp.artificial;
                const fdAll = sel?.floralDetail && typeof sel.floralDetail === "object" ? sel.floralDetail : {};
                const scopedKey = invScoped ? String(mpFns[invFn]?.fnIdx ?? invFn) : null;
                const own = scopedKey != null ? fdAll[scopedKey]?.art : null;
                const scopedOk = !!(own && (own.flower || own.green));
                const a = scopedOk ? {
                  ...a0,
                  flowerBunches: Math.round(Number(own.flower?.bunches) || 0), flowerKg: Number(own.flower?.kg) || 0, flowerRate: own.flower?.rate ?? a0.flowerRate, flowerCost: Number(own.flower?.cost) || 0,
                  greenBunches: Math.round(Number(own.green?.bunches) || 0), greenKg: Number(own.green?.kg) || 0, greenRate: own.green?.rate ?? a0.greenRate, greenCost: Number(own.green?.cost) || 0,
                  total: Number(own.total) || 0, colorSplit: undefined,
                } : a0;
                if (scopedOk && !(a.flowerBunches > 0) && !(a.greenBunches > 0)) return null; // this function uses no artificial flowers or greens
                const split = Array.isArray(a.colorSplit) ? a.colorSplit.filter(c => Number(c.qty) > 0) : [];
                // No Color Split made in Deal Check (or no "Artificial Flower Bunch" item matched the palette): each function's artificial
                // flower kg divided by its own Flower Palette ratio, added up by colour (owner ask 2026-11-11: kis color ka kitna kg).
                const paletteSplit = (() => {
                  if (split.length) return [];
                  const fd = fdAll;
                  const fnsP = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : [];
                  const by = new Map();
                  Object.entries(fd).forEach(([k, f]) => {
                    if (scopedOk && String(k) !== scopedKey) return; // a function tab: only this function's colours
                    const fl = f?.art?.flower || {};
                    const kg = Number(fl.kg) > 0 ? Number(fl.kg) : (Number(fl.bunches) || 0) / (Number(a.flowerBPK) || 16);
                    if (!(kg > 0)) return;
                    const fnD = fnsP.find((x, i) => String(x?.fnIdx ?? i) === String(k)) || fnsP[Number(k)];
                    const pal = parseFlowerPalette(fnD?.flowerPalette || "");
                    if (!pal.length) { by.set("", (by.get("") || 0) + kg); return; }
                    const sum = pal.reduce((s, c) => s + (Number(c.pct) || 0), 0) || 100;
                    pal.forEach(c => by.set(c.name, (by.get(c.name) || 0) + kg * (Number(c.pct) || 0) / sum));
                  });
                  return [...by].map(([name, kg]) => ({ name, kg })).filter(x => x.kg > 0).sort((x, y) => (x.name ? 0 : 1) - (y.name ? 0 : 1) || y.kg - x.kg);
                })();
                // whole kilos (owner ask 2026-11-13: 61.09 kg -> 61 kg); under a kilo keeps one decimal, so a small colour never reads 0 kg
                const kgTxt = (n) => `${roundKg(n)} kg`;
                // ₹/kg and cost moved here from Actuals (owner ask 2026-11-11): the bunches are our stock, so their value is shown with them
                const line = (icon, label, bunches, bpk, kg, rate, cost) => (
                  <div className="flex items-center justify-between gap-3 px-3 py-2">
                    <span className="shrink-0 text-xs font-semibold text-gray-800">{icon} {label}</span>
                    <span className="min-w-0 text-[11px] text-gray-600 tabular-nums text-right">{bunches} bunches ÷ {bpk}/kg = <b className="text-gray-900">{kgTxt(kg)}</b>{Number(rate) > 0 && <> × {fmt(rate)}/kg = <b className="text-gray-900">{fmt(cost)}</b></>}</span>
                  </div>
                );
                return (
                  <div className="m-2.5 mb-0 rounded-xl bg-pink-50/60 ring-1 ring-pink-100 overflow-hidden">
                    <div className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-[0.06em] text-pink-700">Artificial flowers &amp; greens{invScoped && !scopedOk ? " · whole event" : ""}</div>
                    <div className="divide-y divide-pink-100/70">
                      {(a.flowerBunches || 0) > 0 && line("🌸", "Artificial flowers", a.flowerBunches, a.flowerBPK, a.flowerKg, a.flowerRate, a.flowerCost)}
                      {split.length > 0 && (
                        <div className="px-3 py-2">
                          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-1">By colour</div>
                          {split.map(c => {
                            const inv = (inventory || []).find(i => String(i.id) === String(c.imsId));
                            const ph = inv ? (inv.img || (Array.isArray(inv.photoUrls) && inv.photoUrls[0]) || "") : "";
                            return (
                              <div key={c.imsId || c.name} className="flex items-center gap-2 py-1">
                                <span className="min-w-0 flex items-center gap-2 text-xs text-gray-700">
                                  {ph ? <img src={thumbUrl(ph, 24)} alt="" className="w-6 h-6 rounded object-cover shrink-0 cursor-zoom-in" onClick={() => setZoomImg(ph)} /> : <span className="w-6 h-6 rounded bg-white ring-1 ring-pink-100 shrink-0" />}
                                  <span className="truncate" title={c.name}>{c.name || "Artificial bunch"}</span>
                                </span>
                                <span aria-hidden="true" className="flex-1 min-w-4 border-b border-dotted border-gray-300 mt-1" />
                                <b className="shrink-0 text-xs text-gray-900 tabular-nums">{kgTxt(c.qty)}</b>
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {paletteSplit.length > 0 && (
                        <div className="px-3 py-2">
                          <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400 mb-1">By colour · from the Flower Palette</div>
                          {paletteSplit.map(c => (
                            <div key={c.name || "-"} className="flex items-center gap-2 py-1">
                              <span className="min-w-0 flex items-center gap-2 text-xs text-gray-700">
                                {c.name ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full ring-1 ring-black/10 shrink-0" style={{ background: flowerPaletteHexFor(c.name) }} /> : <span className="w-3.5 h-3.5 rounded-full bg-gray-200 shrink-0" />}
                                <span className="truncate">{c.name || "Colour not set in the palette"}</span>
                              </span>
                              {/* a dotted leader from the colour to its kg, so the eye follows the row across */}
                              <span aria-hidden="true" className="flex-1 min-w-4 border-b border-dotted border-gray-300 mt-1" />
                              <b className="shrink-0 text-xs text-gray-900 tabular-nums">{kgTxt(c.kg)}</b>
                            </div>
                          ))}
                        </div>
                      )}
                      {(a.greenBunches || 0) > 0 && line("🌿", "Artificial greens", a.greenBunches, a.greenBPK, a.greenKg, a.greenRate, a.greenCost)}
                      {Number(a.total) > 0 && (
                        <div className="flex items-center justify-between gap-3 px-3 py-2 bg-pink-50">
                          <span className="text-xs font-semibold text-gray-800">Total artificial <span className="font-normal text-[10px] text-gray-400">· from our stock, not an actual spend</span></span>
                          <b className="shrink-0 text-xs text-gray-900 tabular-nums">{fmt(a.total)}</b>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })()}
              {/* Print jobs are not shown in Planning (owner ask 2026-12-06) - they stay on Build, Deal Check's Buying tab and the Setup Book. */}
              {blockedItemsGrouped.length > 0 && invShown.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-gray-400">None of this department's inventory is in this function's zones.</div>
              ) : blockedItemsGrouped.length === 0 ? (
                <div className="px-4 py-6 text-center text-xs text-gray-400">No inventory blocked for this department on this event.</div>
              ) : (
                /* ── ONE CARD PER ITEM, NOT A TABLE ──
                   This was a five-column table with a header row, which meant two different
                   layouts to maintain: a real table from sm up and a grid that faked one below,
                   with the whole display chain (table → tbody → tr → td) switching at the
                   breakpoint. One card per row is a single layout that works at every width, and
                   it drops the 640px minimum that used to put a money table in a horizontal
                   scroller on a phone.
                   Below sm, cards still stack with nothing to align a shared header against, so
                   each one keeps its own per-figure label (StatCell's own, sm:hidden). From sm up
                   the figures now line up as real columns, so repeating QTY/RATE/TOTAL on every
                   single card was exactly the clutter a shared header exists to avoid — one sticky
                   header row instead, labeling the column once no matter how far down the list
                   you've scrolled. */
                (() => {
                  const anyRentalQty = invShown.some(rentalDiffers);
                  const qtyHeaderLabel = anyRentalQty ? "To load" : "Qty";
                  // Artificial flowers/greens already get their own detailed card above (bunches,
                  // kg, by-colour split) when it's showing — don't also list them as plain rows
                  // here, same item twice on one screen (owner ask 2026-11-15). Loading & dispatch
                  // (blockedItems/loadItems, built separately from blockedItemsGrouped) is untouched,
                  // so Transport still sees them for truck planning.
                  const artificialShown = dept === "Floral" && fp.artificial && ((fp.artificial.flowerBunches || 0) > 0 || (fp.artificial.greenBunches || 0) > 0);
                  const isDupArtificial = (it) => artificialShown && it.sub === "Artificial Flowers";
                  return (
                /* Two earlier attempts at pinning this: a plain `sticky` while the card still had
                   overflow-hidden (never attached to the real scroll — overflow-hidden makes an
                   element its own scroll container for sticky purposes, so it just rode along with
                   the card), then a bounded independently-scrollable region with its own sticky header
                   (fought the surrounding layout — overlapping row content, clipped numbers). The
                   card's own overflow-hidden is gone now (see its own comment, above), so a plain
                   `sticky top-0` here finally has the real page scroll to attach to. Solid background
                   (not translucent) this time — a see-through header over scrolling rows was part of
                   what made the previous attempt look broken. */
                <div className="p-2.5 space-y-2">
                  {fabricGroupInfo.groups.length > 0 && <FabricBlock groups={fabricGroupInfo.groups} fmt={fmt} onZoom={setZoomImg} fnDates={mpFns.map(f => String(f?.date || "").slice(0, 10))} />}
                  {/* top-[61px], not top-0: IMS's own app bar (IMS.jsx) is itself `sticky top-0
                      z-40` — at top-0 this header stuck at the exact same spot and lost to it
                      (lower z-index), rendering fully hidden behind the app bar the instant it
                      would have stuck (owner report 2026-12-01, confirmed live via DevTools: the
                      header's own rect had top=0, exactly where the app bar already sits). The
                      aside nav rail takes the same 61px offset for the same reason. */}
                  {invShown.some(it => !fabricGroupInfo.groupedLineIds.has(it.id) && !isDupArtificial(it)) && <div className="hidden sm:flex items-center gap-x-3 px-2.5 sticky top-[61px] z-10 bg-white rounded-lg ring-1 ring-gray-200 border-b-2 border-gray-200 py-2.5 -mt-0.5 mb-1 shadow-sm">
                    <span className="flex-1 min-w-0" />
                    <div className="w-full sm:w-auto flex items-stretch gap-0 sm:pl-1">
                      {showDates && dateCols.map((c, i) => <div key={c.date} title={c.names} className={"text-right text-[13px] font-bold uppercase tracking-[0.05em] text-gray-700 flex flex-col justify-center -my-2.5 px-1.5 border-l border-black " + DATE_COL_TINTS[i % DATE_COL_TINTS.length] + " " + STAT_W.qty}>{c.label}</div>)}
                      {!showDates && <div className={"text-right text-[13px] font-bold uppercase tracking-[0.05em] text-gray-700 flex flex-col justify-center -my-2.5 px-1.5 border-l border-black " + STAT_W.qty}>{qtyHeaderLabel}</div>}
                      {anyRentalQty && <div className={"text-right text-[13px] font-bold uppercase tracking-[0.05em] text-gray-700 flex flex-col justify-center -my-2.5 px-1.5 border-l border-black " + STAT_W.rentalQty}>Total qty</div>}
                      <div className={"text-right text-[13px] font-bold uppercase tracking-[0.05em] text-gray-700 flex flex-col justify-center -my-2.5 px-1.5 border-l border-black " + STAT_W.rate}>Rate</div>
                      <div className={"text-right text-[13px] font-bold uppercase tracking-[0.05em] text-gray-700 flex flex-col justify-center -my-2.5 px-1.5 border-l border-black " + STAT_W.total}>Total</div>
                    </div>
                  </div>}
                  {/* items already at the venue (📌 Fixed / ♻ Repeat, atVenueOf) go last - nothing to load for them; the rest keep their order */}
                  {invShown.filter(it => !fabricGroupInfo.groupedLineIds.has(it.id) && !isDupArtificial(it))
                    .map((it, i) => { const a = invAtVenueRow(it); return { it, i, last: (a.repeat || a.fixed > 0) ? 1 : a.foc ? 2 : 0 }; })
                    .sort((x, y) => x.last - y.last || x.i - y.i).map(x => x.it).map((it, rowIdx) => {
                    // ── TWO DIFFERENT QUANTITIES, ON PURPOSE ──
                    // `qty` ("To load") is the true physical peak: the most this item is ever
                    // needed on-site at once, net of cross-function reuse (two back-to-back
                    // functions needing 1 then 2 of the same sofa load 2, not 3 — the second
                    // function's crew finds 1 already standing from the first). `rentalQty` is
                    // the raw per-function need summed with NO such netting — it's what the item
                    // was actually billed against across the whole booking (1 + 2 = 3 "uses"),
                    // because a reused unit's SECOND use still often bills (at a Repeat/
                    // date-category discount) even though no new physical unit went out. The two
                    // only ever show as separate columns in the All-functions view; scoped to one
                    // function there is no reuse to net, so they're identical and only one shows.
                    // `rate` is the blended average actually realized — total ÷ rentalQty — since
                    // a Repeat-discounted reuse and a fresh unit can bill at different rates within
                    // the same merged line.
                    // billQty: a row carrying a Mapping flower's pieces too (mappedPart) bills on its own qty only
                    const rentalQty = Number(it.billQty ?? it.rentalQty ?? it.qty) || 0;
                    const showRentalQty = rentalDiffers(it);
                    const avgRate = rentalQty > 0 ? Math.round((Number(it.total) || 0) / rentalQty) : (Number(it.unit) || 0);
                    // ── WHY THE TOTAL IS NOT ALWAYS RATE × QTY ──
                    // On rows pushed from Deal Check, `unit` and `total` are independent fields:
                    // unit is the base rental, total is the line rental — and for a KIT that
                    // total also carries its components (see the snapshot branch of
                    // blockedItemsGrouped). Only the IMS fallback path computes total = unit ×
                    // qty. Naming the two as columns therefore displays arithmetic that visibly
                    // fails on kit lines, so a row where they disagree says why instead of
                    // looking like a calculation bug. Compared against rentalQty (the billing
                    // basis) × the base `unit` rate — not qty (the to-load basis) and not the
                    // blended avgRate, both of which intentionally diverge from a plain unit×qty
                    // whenever reuse or a kit's components apply, which isn't the "rate × qty ≠
                    // total" case this badge exists to explain.
                    const derived = Math.round((Number(it.unit) || 0) * rentalQty);
                    const mismatch = derived !== Math.round(Number(it.total) || 0);
                    // opened from the "changed in the last 48 hours" list: this item is one that changed - lit warm for a few seconds
                    const lit = !!flash && flash.names.has(String(it.name || "").trim().toLowerCase());
                    return (
                    <div key={it.id} data-flash={lit ? "1" : undefined}
                      className={"rounded-xl ring-1 shadow-[0_1px_2px_rgba(16,24,40,0.05)] overflow-hidden transition-[background-color,box-shadow] duration-700 ease-out "
                        // Alternating row tint (owner ask 2026-12-01) — a long list of plain white
                        // cards blurred together on scroll with nothing marking where one item ends
                        // and the next begins; every other row now carries a faint tint all the way
                        // down the list, independent of the "changed in the last 48h" flash above.
                        + (lit ? "bg-amber-50 ring-2 ring-amber-400 shadow-[0_0_0_4px_rgba(251,191,36,0.25)]" : (rowIdx % 2 ? "bg-slate-50 ring-gray-100" : "bg-white ring-gray-100"))}>
                      {/* flex-wrap, so the figures drop to their own full-width line on a phone
                          and sit inline beside the name from sm up — one rule instead of two
                          layouts. */}
                      <div className="p-2.5 flex flex-wrap items-stretch gap-x-3 gap-y-2">
                          <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                            {(choiceView.get(it.id)?.name ? choiceView.get(it.id).photo : it.photo) ? <img src={thumbUrl(choiceView.get(it.id)?.name ? choiceView.get(it.id).photo : it.photo, 48)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(choiceView.get(it.id)?.name ? choiceView.get(it.id).photo : it.photo)} className="w-12 h-12 rounded-lg object-cover border cursor-zoom-in shrink-0" onError={e => { e.target.style.display = "none"; }} /> : <div className="w-12 h-12 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-lg shrink-0">📦</div>}
                            <div className="min-w-0">
                              <div className="text-sm font-semibold text-gray-900 truncate">{choiceView.get(it.id)?.name || it.name}</div>
                              {/* Every status badge the flat-list version carried, kept as a
                                  wrapping row under the name instead of trailing off the end of
                                  it — in a fixed-width ITEM column four inline badges pushed the
                                  name out of sight, which is the opposite of what they are for. */}
                              <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                {/* a kit is always open (owner ask 2026-11-15) - the badge only says how many parts it holds */}
                                {it.isKit && <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold">{(it.components || []).length > 0 ? `KIT · ${it.components.length}` : "KIT"}</span>}
                                {it.shortQty > 0 && (it.outOfStock
                                  ? <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-red-700 font-bold">OUT OF STOCK</span>
                                  : <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-700 font-bold">SHORT ×{it.shortQty}</span>)}
                                {it.prodOrBuy && <span className={"text-[10px] px-1.5 py-0.5 rounded font-bold " + (it.prodOrBuy === "buying" ? "bg-orange-100 text-orange-700" : "bg-purple-100 text-purple-700")}>{it.prodOrBuy === "buying" ? "🛒 BUYING" : "🏭 PRODUCTION"}</span>}
                                {it.isSwapped && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 font-bold">🔁 SWAPPED</span>}
                                {!it.isSwapped && isLateSwap(it) && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-100 text-sky-700 font-bold">🔁 REPLACED</span>}
                                {/* a part of a kit inside a kit on the list (Vedi -> Mattress -> its cover): needed, just not itemised by Deal Check (lib/ims/deptLoadList) */}
                                {it.blockedOnly && it.partOfKit && <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 font-bold" title={`Part of ${it.partOfKit} (a kit inside a kit) - reserved and loaded with it; Deal Check lists the kit, not this part`}>PART OF {String(it.partOfKit).toUpperCase()}</span>}
                                {/* a block Deal Check's list does not have is still listed (it is reserved, so it is loaded), with no tag (owner ask 2026-12-05: "mat dikhao aese") */}
                                {it.mappedFor && <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-700 font-bold" title="A Mapping flower's artificial version — the pieces come from the recipe's artificial share × the flower's pieces-per-unit (Flowers → Mandi Prices)">
                                  {/* label and flower name are two text nodes so Hindi mode translates the label
                                      ("असली फूल की जगह:") and only spells the name — one node was spelled whole ("आर्टिफ़िशियल फ़ॉर …") */}
                                  <span className="uppercase">🔗 Artificial for:</span> <span className="uppercase">{it.mappedFor}</span>
                                </span>}
                                {/* already at the venue - not loaded (atVenueOf): set to Repeat in Build, or standing stock of the fixed venue */}
                                {(() => {
                                  const a = invAtVenueRow(it);
                                  if (a.foc) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-bold" title="FOC - left at venue from a previous event, not billed, not loaded">🎁 FOC – LEAVE AT VENUE</span>;
                                  if (a.repeat) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-bold" title="Set to Repeat - stays from before, not loaded">♻ REPEAT</span>;
                                  // part of the line is a Repeat zone's (a truss piece / a floor): that much stays, the rest loads
                                  if (a.repeatPart > 0) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-violet-100 text-violet-700 font-bold" title={`${a.repeatPart} of ${it.qty} are on Repeat - they stay from before; the rest is loaded`}>♻ REPEAT · {a.repeatPart} of {it.qty}</span>;
                                  // marked Repeat in Build but nothing was set up at this venue just before: loaded like a new item (lib/repeatGuard) -
                                  // still says Repeat, so the row matches Build and the setup book (owner ask 2026-12-02)
                                  if (atVenueOf.markedRepeat?.(it) && !(a.fixed > 0)) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 font-bold" title="Set to Repeat in Build, but nothing was set up at this venue just before - so it is loaded like a new item">♻ REPEAT · LOADED</span>;
                                  if (a.fixed > 0) return <span className="text-[10px] px-1.5 py-0.5 rounded bg-teal-100 text-teal-700 font-bold" title="Standing stock at this fixed venue - not loaded">📌 FIXED{a.load > 0 ? ` · ${a.fixed}` : ""}</span>;
                                  return null;
                                })()}
                                {!it.stockOnly && (
                                  <button onClick={() => setKitOpen(o => ({ ...o, ["calc:" + it.id]: !o["calc:" + it.id] }))} aria-expanded={!!kitOpen["calc:" + it.id]}
                                    title="How this line's total was worked out"
                                    className="text-[10px] px-1.5 py-0.5 rounded bg-gray-100 text-gray-600 font-semibold hover:bg-gray-200 transition-colors">💡 How</button>
                                )}
                                {/* Where a merged line's qty comes from (e.g. carpet sqft per zone floor). */}
                                {Array.isArray(it.parts) && it.parts.length > 0 && (
                                  <button onClick={() => setKitOpen(o => ({ ...o, ["how:" + it.id]: !o["how:" + it.id] }))} aria-expanded={!!kitOpen["how:" + it.id]}
                                    className="text-[11px] font-semibold text-blue-600 hover:underline">{kitOpen["how:" + it.id] ? "hide" : "how?"}</button>
                                )}
                              </div>
                              {/* Sub-category and the explanations that go with it. They used to
                                  be their own DETAILS column; on a card they belong under the
                                  name they describe. */}
                              <div className="text-xs text-gray-500 mt-0.5">
                                <div className="truncate" title={it.sub || ""}>{it.sub || "—"}</div>
                                {/* A part of a kit another department owns (Deal Check files it here by its own category): say which kit */}
                                {it.fromKit && !(it.mergedCount > 1) && <div className="truncate text-gray-400" title={`Part of ${it.fromKit}`}>part of {it.fromKit}</div>}
                                {/* swapped in within 48 h of the event (lateChangesOf): what it replaced, and how many of the line came in by that switch */}
                                {isLateSwap(it) && (() => {
                                  const c = lateChanges.swaps.get(it.name) || {}, p = lateSwapPart(it);
                                  return (
                                    <div className="break-words sm:truncate text-sky-700 tabular-nums" title={`Replaced ${c.fromName || "another item"}${c.fn ? " in " + c.fn : ""}${c.by ? " by " + c.by : ""}`}>
                                      {"replaced"}{c.fromName ? <> <span className="line-through">{c.fromName}</span></> : null}{p.part ? <> · {p.qty} {"of"} {p.of}</> : null}{c.fn ? <> · {c.fn}</> : null}
                                    </div>
                                  );
                                })()}
                                {/* the same item from several places is one line (mergeFabricChoiceRows): say how much of it came inside a kit */}
                                {it.mergedCount > 1 && (it.kitShares || []).map((ks, ki) => (
                                  <div key={ki} className="truncate text-gray-400 tabular-nums" title={`${ks.qty} of this line are part of ${ks.kit}`}>incl. {ks.qty} as part of {ks.kit}</div>
                                ))}
                                {/* A truss pillar or beam is named by its length ("Truss pillar 12ft"): say how long each is and how much running length all of them make, which is what a Tenting head loads */}
                                {(() => {
                                  const m = /(pillar|beam)/i.test(String(it.name || "")) ? /(\d+(?:\.\d+)?)\s*(?:ft|feet|')/i.exec(String(it.name || "")) : null;
                                  const len = m ? Number(m[1]) : 0, n = Number(it.qty) || 0;
                                  if (!(len > 0) || !(n > 0)) return null;
                                  return <div className="text-gray-700 mt-0.5 tabular-nums">{/pillar/i.test(it.name) ? "Height" : "Length"} <b>{len} ft</b> each · {n} × {len} = <b>{Math.round(n * len * 100) / 100} ft</b> in all</div>;
                                })()}
                                {/* Which floors a Platform line builds: zone, size, height (owner ask 2026-12-02) - live from the event's zones */}
                                {(() => {
                                  const b = it.src || it;
                                  if (!/^platform (piece|structure)/i.test(String(b.sub || "").trim())) return null;
                                  // a line merged from several functions (byFn) lists every function's floors under All - not just its first fnIdx's,
                                  // or "Total 36 = 12 + 6 + 18" showed one 12 pc floor and the rest looked like it came from nowhere (owner report 2026-12-03)
                                  const merged = b.byFn && Object.keys(b.byFn).length > 1;
                                  const fi = invFn !== "all" ? invFn : (!merged && b.fnIdx != null ? b.fnIdx : null);
                                  let floors = platformFloorsOf(fi);
                                  // a piece-size line: each floor with what the plan really pulls of THIS size for it (owner report 2026-12-03:
                                  // floor sqft ÷ this one size printed 24 + 8 pc beside a line of 30, and 32 + 10 beside a line of 2 - the
                                  // plan mixes sizes). Plan floors are one per physical copy, matched by function + L × W, in order; a floor
                                  // that takes none of this size is left off this line.
                                  if (it.pieceRow && Array.isArray(it.floorPieces)) {
                                    const pool = it.floorPieces.slice();
                                    floors = floors.map((f) => {
                                      let n = 0, got = 0, fit = null, built = null;
                                      const mix = new Map();
                                      for (let c = 0; c < f.copies; c++) {
                                        const k = pool.findIndex((p) => Number(p.fnIdx) === Number(f.fi) && Number(p.L) === Number(f.L) && Number(p.W) === Number(f.W));
                                        if (k < 0) break;
                                        n += pool[k].n; got += 1;
                                        (pool[k].mix || []).forEach((q) => { const e = mix.get(q.name) || { ...q, n: 0 }; e.n += q.n; mix.set(q.name, e); });
                                        fit = fit || pool[k].fit; if (pool[k].fit === "oversize") built = [pool[k].builtL, pool[k].builtW];
                                        pool.splice(k, 1);
                                      }
                                      return { ...f, pc: got ? n : null, mix: [...mix.values()], fit, built };
                                    }).filter((f) => f.pc !== 0);
                                  }
                                  if (!floors.length) return null;
                                  return (
                                    <ul className="mt-1 space-y-0.5">
                                      {floors.map((f, i) => (
                                        <li key={i} className="flex flex-wrap items-center gap-1.5 text-gray-600">
                                          <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold text-[11px] tabular-nums" title="Platform height">↑ {f.height}</span>
                                          <span className="truncate">{f.zone}{invFn === "all" && f.fnName ? ` (${[f.fnName, shortDate(mpFns[f.fi]?.date)].filter(Boolean).join(" · ")})` : ""}</span>
                                          <span className="tabular-nums text-gray-800 font-semibold">{f.L} × {f.W} ft</span>
                                          {f.copies > 1 && <span className="tabular-nums text-gray-800 font-semibold">× {f.copies}</span>}
                                          {/* pieces of THIS row's size the floor takes (owner ask 2026-12-03: "24*16 ft hai usme aage pieces bhi likhdo") */}
                                          {it.pieceRow && f.pc > 0 && <span className="tabular-nums text-gray-800 font-semibold" title={`What the stock plan pulls of this size for this floor`}>= {f.pc} pc</span>}
                                          {it.pieceRow && f.pc == null && !Array.isArray(it.floorPieces) && Number(it.sqftPerPiece) > 0 && Number(f.L) > 0 && Number(f.W) > 0 && <span className="tabular-nums text-gray-800 font-semibold" title={`${f.L} × ${f.W} ft${f.copies > 1 ? ` × ${f.copies}` : ""} ÷ ${Number(it.sqftPerPiece)} sqft a piece`}>= {Math.ceil(Number(f.L) * Number(f.W) * Math.max(1, Number(f.copies) || 1) / Number(it.sqftPerPiece))} pc</span>}
                                          {f.repeat &&<span title="Platform set to Repeat in Build" className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[11px]">♻ Repeat</span>}
                                          {/* the floor also takes other sizes: say so right on its row - "+ 2 × Platform 6*4" (owner 2026-12-03: a separate
                                              sqft line under the list was "still confusing"); the sqft sum is in the tooltip */}
                                          {it.pieceRow && Array.isArray(f.mix) && f.mix.length > 1 && (() => {
                                            const others = f.mix.filter((q) => q.name !== it.name);
                                            if (!others.length) return null;
                                            const tip = `${Math.round(f.L * f.W * f.copies * 100) / 100} sqft = ${f.mix.map((q) => `${q.n} × ${q.name} (${Math.round(q.n * q.sqft * 100) / 100} sqft)`).join(" + ")}`
                                              + (f.fit === "oversize" && f.built ? ` · builds as ${f.built[0]} × ${f.built[1]} ft` : f.fit === "exact" ? " · sizes mixed so it fits exactly" : " · counted by sqft, verify on site");
                                            // its own line under the floor (owner 2026-12-03: "alag likho")
                                            return <span className="basis-full pl-11 text-[11px] tabular-nums text-gray-500" title={tip}>↳ Same floor also takes {others.map((q) => `${q.n} × ${q.name}`).join(" + ")}</span>;
                                          })()}
                                        </li>
                                      ))}
                                    </ul>
                                  );
                                })()}
                                {/* Which truss these pieces are for (Single U ×2 pole · Side Lounge) - Deal Check sends it per zone, like the setup book's Truss chip */}
                                {(() => {
                                  // live from the event's zones (no Deal Check needed); what Deal Check last sent only when the live plan has nothing
                                  const live = String(it.sub || "").trim().toLowerCase() === "truss structure" ? liveTrussUseOf(it.name) : null;
                                  const uses = live || (it.src || it).trussUse;
                                  if (!Array.isArray(uses) || !uses.length) return null;
                                  const scoped = invFn === "all" ? uses : uses.filter(u => String(u.fnIdx) === String(invFn));
                                  const grp = new Map();
                                  scoped.forEach(u => {
                                    // the function with its date ("Mehendi · 5 Dec"), and the list in date order (owner ask 2026-12-02)
                                    const fnName = invFn === "all" ? [mpFns[u.fnIdx]?.type || "", shortDate(mpFns[u.fnIdx]?.date)].filter(Boolean).join(" · ") : "";
                                    const k = (u.type || "") + "|" + (u.zone || "") + "|" + fnName + "|" + (u.repeat ? "r" : "") + "|" + (u.size || "");
                                    const g = grp.get(k) || { type: u.type, zone: u.zone, fnName, fnType: invFn === "all" ? (mpFns[u.fnIdx]?.type || "") : "", fnDay: invFn === "all" ? shortDate(mpFns[u.fnIdx]?.date) : "", qty: 0, repeat: !!u.repeat, size: u.size || "", sortKey: `${String(mpFns[u.fnIdx]?.date || "9999").slice(0, 10)}|${String(Number(u.fnIdx) || 0).padStart(3, "0")}` };
                                    g.qty += Number(u.qty) || 0; grp.set(k, g);
                                  });
                                  if (!grp.size) return null;
                                  // All functions: the list runs to a dozen zones on a big event - folded behind a "which truss" toggle (owner ask 2026-11-21)
                                  const foldable = invFn === "all" && grp.size > 1;
                                  // open by default (owner ask 2026-12-02) - the toggle folds it; only an explicit fold (false) keeps it shut
                                  const tk = "tu:" + it.id, open = !foldable || kitOpen[tk] !== false;
                                  const types = [...new Set([...grp.values()].map(g => g.type).filter(Boolean))];
                                  return (
                                    <>
                                    {foldable && (
                                      <button onClick={() => setKitOpen(o => ({ ...o, [tk]: !open }))} aria-expanded={open}
                                        className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-indigo-700 hover:underline">
                                        <span className={`inline-block transition-transform ${open ? "rotate-90" : ""}`} aria-hidden="true">›</span>
                                        {/* just the word (owner ask 2026-12-02: "maths hatao, only Calculation") - the zone lines below it carry the figures */}
                                        <span title={`${grp.size} zones · ${types.join(", ")}`}>{"Calculation"}</span>
                                      </button>
                                    )}
                                    {/* One block per function (its name and date as a small heading, in date order), each zone a row of one aligned
                                        grid - type | zone (+ Repeat) | size | qty - so the list reads as a table, not a run of chips (owner ask
                                        2026-12-02: "bahut cluttered"). */}
                                    {open && (() => {
                                      const rows = [...grp.values()].sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)));
                                      const blocks = [];
                                      rows.forEach((g) => { const last = blocks[blocks.length - 1]; if (last && last.fnName === g.fnName) last.rows.push(g); else blocks.push({ fnName: g.fnName, fnType: g.fnType, fnDay: g.fnDay, rows: [g] }); });
                                      return (
                                        // ONE grid for every block, so the type / zone / size / qty columns line up across functions too
                                        <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto_auto] items-center gap-x-3 gap-y-1">
                                          {blocks.map((b, bi) => (
                                            <Fragment key={bi}>
                                              {/* the function and its date stand out (owner ask 2026-12-02: "noticeable karo"): name dark and bold, date a pill */}
                                              {b.fnName && (
                                                <div className={"col-span-4 flex items-center gap-2" + (bi > 0 ? " mt-1 pt-1.5 border-t border-gray-100" : "")}>
                                                  {b.fnType && <span className="text-[12px] font-bold text-gray-900">{b.fnType}</span>}
                                                  {b.fnDay && <span className="px-1.5 py-0.5 rounded-md bg-blue-50 text-blue-700 ring-1 ring-blue-200 text-[11px] font-semibold tabular-nums">{b.fnDay}</span>}
                                                </div>
                                              )}
                                                {b.rows.map((g, i) => (
                                                  <Fragment key={i}>
                                                    <span className="justify-self-start px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[11px] whitespace-nowrap">{g.type || "Truss"}</span>
                                                    <span className="min-w-0 flex items-center gap-1.5 text-gray-700">
                                                      <span className="truncate">{g.zone}</span>
                                                      {/* Truss & Masking on Repeat in Build: standing from before when something was set up there just before, else loaded (lib/repeatGuard) */}
                                                      {g.repeat && <span title="Truss & Masking set to Repeat in Build" className="shrink-0 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[10.5px]">♻ Repeat</span>}
                                                    </span>
                                                    <span className="tabular-nums text-gray-400 text-right whitespace-nowrap" title="Truss size">{g.size || ""}</span>
                                                    <span className="tabular-nums text-gray-900 font-semibold text-right whitespace-nowrap">× {Math.round(g.qty * 100) / 100}</span>
                                                  </Fragment>
                                                ))}
                                            </Fragment>
                                          ))}
                                        </div>
                                      );
                                    })()}
                                    </>
                                  );
                                })()}
                                {it.shortQty > 0 && (it.outOfStock
                                  ? <div className="text-red-600 mt-0.5">{it.shortQty} out of stock — can't be made in production, pick an alternative in Build</div>
                                  : (() => {
                                      // booked vs in stock vs more needed, and how the shortage is arranged (event-wide: the event's own row, also in a one-function view)
                                      const base = it.src || it;
                                      // Only an item ticked "Can be made" in IMS now - an older Deal Check save can carry outOfStock:false for an item
                                      // nobody ticked (before 'unticked' meant 'not made'); that one keeps the plain short note.
                                      if (!canBeMadeNow(base)) return <div className="text-amber-600 mt-0.5">{it.shortQty} short of stock — find more or pick an alternative in Build</div>;
                                      const key = allocKeyOf(base);
                                      return <ShortfallAllocation booked={Number(base.rentalQty ?? base.qty) || 0} short={Number(base.shortQty) || 0}
                                        saved={shortAlloc[key]} canEdit={canEditPlanning}
                                        onSave={(next) => saveDept({ shortAlloc: { ...shortAlloc, [key]: next } })} />;
                                    })())}
                                {/* a late swap's own line above already names what it replaced (and how many, in which function) */}
                                {it.isSwapped && !isLateSwap(it) && <div className="text-sky-600 mt-0.5">swapped in for {it.swappedFrom}</div>}
                                {(choiceView.get(it.id)?.notes || []).map((n, ni) => <div key={ni} className={(n.tone === "wait" ? "text-amber-600" : "text-emerald-700") + " mt-0.5"}>{n.tone === "wait" ? "" : "✓ "}{n.text}</div>)}
                                {/* sales' ranked preference (already spelled out by a "not decided yet" note above, so not twice), or red when none was selected */}
                                {(prefView.get(it.id)?.notes || []).filter(n => n.tone !== "pref" || !(choiceView.get(it.id)?.notes || []).some(c => c.tone === "wait")).map((n, ni) => <div key={"p" + ni} className={(n.tone === "missing" ? "text-red-600 font-semibold" : "text-gray-500") + " mt-0.5"}>{n.tone === "missing" ? "● " : ""}{n.text}</div>)}
                                {/* One function's view shows what it NEEDS on site (181 on the 20th). Pieces already standing from the day before are not
                                    loaded again, so say how many of them are already there when the date column holds fewer (137 to load). */}
                                {invScoped && it.src && it.qty < it.rentalQty && (() => {
                                  const dl = (() => { try { return new Date(String(mpFns[invFn]?.date || "").slice(0, 10) + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }); } catch { return ""; } })();
                                  // A Platform piece row keeps qty / rentalQty in SQFT (the line above reads ×41 pc, ×55 pc): say pieces, not sqft
                                  // ("448 already at the venue — 1312 to load" was 14 pc and 41 pc; owner report 2026-12-16)
                                  const there = shownQty(it, it.rentalQty - it.qty), load = shownQty(it, it.qty);
                                  return <div className="text-blue-600 mt-0.5">{it.qty > 0
                                    ? `${there.n} already at the venue from the day before — ${load.n} to load${dl ? " on " + dl : ""}`
                                    : "Nothing new to load: these pieces are already at the venue (standing from the day before, or shared with the largest function that day)"}</div>;
                                })()}
                                {/* Total qty function by function - what is billed, added up, so "12 + 6 = 36" reads (owner ask 2026-12-03) */}
                                {!invScoped && showRentalQty && (() => {
                                  const bd = fnBreakdownOf(it);
                                  if (!bd.length) return null;
                                  const total = bd.reduce((a, x) => a + shownQty(it, x.n).n, 0);
                                  const u = shownQty(it, 1).u;
                                  return <div className="mt-0.5 text-gray-600 tabular-nums" title="Every function's own qty - added up, this is the Total qty that is billed. The date columns show what is loaded: pieces already standing at the venue from the day before, or shared by functions the same day, are not loaded again.">
                                    <span className="font-semibold text-gray-700">Total {total}{u ? ` ${u}` : ""} = </span>
                                    {bd.map((x, i) => <span key={x.key}>{i > 0 ? " + " : ""}{x.label} <b className="text-gray-800">{shownQty(it, x.n).n}</b></span>)}
                                  </div>;
                                })()}
                                {/* each paint colour with a small square of it, as the Setup Book prints it */}
                                {invFinish.paintFor(it) && (
                                  <div className="text-pink-700 mt-0.5 flex flex-wrap items-center gap-x-2">
                                    <span>🎨 Paint:</span>
                                    {[...(invFinish.paintMapFor?.(it) || [])].map(([c, q]) => (
                                      <span key={c} className="inline-flex items-center gap-1 whitespace-nowrap">
                                        {String(c).split(" + ").map((p) => <i key={p} aria-hidden="true" className="inline-block w-2.5 h-2.5 rounded-sm border border-black/25" style={{ background: swatchHexFor(p.trim(), settings?.colourCatalogue) }} />)}
                                        {c} ×{q}
                                      </span>
                                    ))}
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                          {/* Divided from the name and from each other, so three right-aligned
                              figures read as three columns rather than one run of digits. */}
                          {/* Phone: up to six figures in one line ran together (₹3,000₹12,000, "Rental qty" wrapping) - a tinted 3-across
                              grid instead, two short rows; from sm up the same divided columns as before. */}
                          <div className="w-full grid grid-cols-3 gap-x-3 gap-y-2.5 rounded-lg bg-gray-50 px-3 py-2.5 sm:w-auto sm:flex sm:items-stretch sm:gap-0 sm:rounded-none sm:bg-transparent sm:p-0 sm:pl-1">
                            {/* one column per event date (see dateCols): what loads on that day */}
                            {showDates && dateCols.map((c, i) => { const q = qtyOnDate(c, it); const qs = shownQty(it, q); return (
                              <StatCell key={c.date} label={c.label} w={STAT_W.qty} tint={DATE_COL_TINTS[i % DATE_COL_TINTS.length]}>
                                {q > 0
                                  // the unit sits UNDER the figure (owner ask 2026-12-02: "×1800 sqft" ran out of the narrow date column)
                                  ? <span className="inline-flex flex-col items-end leading-tight tabular-nums" title={`Loaded on ${c.label} (${c.names}) — what is not already standing at the venue from the day before${qs.sqft ? ` (${qs.sqft} sqft)` : ""}`}><span className={"whitespace-nowrap font-bold text-gray-800 " + (String(qs.n).length >= 4 ? "text-[13px]" : "text-base")}>×{qs.n}</span>{qs.u ? <span className="text-[10px] font-normal text-gray-400">{qs.u}</span> : null}</span>
                                  : <span className="text-sm text-gray-300 tabular-nums" title={`Nothing new to load on ${c.label}`}>—</span>}
                              </StatCell>
                            ); })}
                            {/* with a column per date the single To load figure is left out: each date says what loads on it */}
                            {!showDates && (<StatCell label={showRentalQty ? "To load" : "Qty"} w={STAT_W.qty}>
                              {/* Platform's own piece-type rows (owner ask, 2026-11-26): the headline figure is the real
                                  piece count ("×50 pc"), not the sqft that still drives rate/total/truck-fill math
                                  underneath (it.qty stays sqft for every other purpose — see splitPlatformRows above). */}
                              {it.pieceQty != null
                                ? <span className="text-sm font-semibold text-gray-700 tabular-nums" title={`${it.qty} sqft`}>×{it.pieceQty}<span className="ml-0.5 text-xs font-normal text-gray-400">pc</span>{it.pieceOverStock > 0 && <span className="ml-1 text-amber-600 font-semibold text-xs">({it.pieceOverStock} beyond stock)</span>}</span>
                                // no unit of its own = counted in pieces - said so (owner ask 2026-12-07: "iski qty bhi likho kya hai piece hai ya kya")
                                : <span className="text-sm font-semibold text-gray-700 tabular-nums">×{qtyShown(it.qty, it.qtyUnit)}<span className="ml-0.5 text-xs font-normal text-gray-500">{it.qtyUnit || "pc"}</span></span>}
                              {it.mappedPart && <div className="text-[10px] text-gray-400 tabular-nums mt-0.5" title={`${it.billQty} used in Build + ${it.mappedPart.qty} as the artificial version of ${it.mappedPart.mappedFor}`}>{it.billQty} + {it.mappedPart.qty} 🔗</div>}
                            </StatCell>)}
                            {/* Reserved whenever ANY row in this list needs it (anyRentalQty), not just
                                this one (showRentalQty) — so every row's Rate/Total lands under the
                                same header column instead of shifting left on rows with nothing to
                                net, which is what a per-row-only column would do under a shared header. */}
                            {anyRentalQty && (
                              <StatCell label="Total qty" w={STAT_W.rentalQty}>
                                {showRentalQty
                                  ? (() => { const rs = shownQty(it, rentalQty); return <span className="whitespace-nowrap text-sm text-gray-600 tabular-nums" title={`Every function's qty added up (what is billed)${rs.sqft ? ` - ${rs.sqft} sqft` : ""}`}>×{rs.n}<span className="ml-0.5 text-xs font-normal text-gray-400">{rs.u || it.qtyUnit || "pc"}</span></span>; })()
                                  : <span className="text-sm text-gray-300 tabular-nums" title="Same as qty — nothing to net for this item.">—</span>}
                              </StatCell>
                            )}
                            <StatCell label="Rate" w={STAT_W.rate}>
                              {it.stockOnly && it.infoRate > 0
                                ? <span className="text-sm text-gray-500 tabular-nums" title="The mapped item's cost per piece, as Deal Check costs it (saved when it was mapped)">{fmt(it.infoRate)}</span>
                                : it.stockOnly
                                ? <span className="text-sm text-gray-300 tabular-nums" title="Stock/quantity only — this line has no rate of its own.">—</span>
                                : (it.pieceRow && Number(it.sqftPerPiece) > 0)
                                ? <span className="text-sm text-gray-600 tabular-nums" title={`${fmt(avgRate)}/sqft × ${it.sqftPerPiece} sqft a piece`}>{fmt(avgRate * Number(it.sqftPerPiece))}<span className="text-xs text-gray-400">/pc</span></span>
                                : <span className="text-sm text-gray-600 tabular-nums" title={showRentalQty ? "Averaged across functions — a reused unit's repeat-discounted rate blends with a fresh unit's full rate." : undefined}>{fmt(avgRate)}<span className="text-xs text-gray-400">/{it.qtyUnit || "pc"}</span></span>}
                            </StatCell>
                            <StatCell label="Total" w={STAT_W.total}>
                              {it.stockOnly && it.infoTotal > 0
                                ? <div title="Already counted in Floral's Artificial total — shown here for reference, not added to this list's total">
                                    <div className="text-sm font-bold text-gray-500 tabular-nums">{fmt(it.infoTotal)}</div>
                                    <div className="text-[10px] text-gray-400 mt-0.5">in artificial total</div>
                                  </div>
                                : it.stockOnly
                                ? <span className="text-sm text-gray-300 tabular-nums" title="Costed under Floral's own breakdown, not tracked here — this row exists for the quantity only.">—</span>
                                : <>
                                    <div className="text-sm font-bold text-gray-900 tabular-nums">{fmt(it.total)}</div>
                                    {mismatch && <div className="text-[10px] text-gray-400 tabular-nums mt-0.5" title={`Rate × qty is ${fmt(derived)}. This line is ${fmt(it.total)}${it.isKit ? " because a kit's total includes the components listed below." : "."}`}>{it.isKit ? "incl. kit" : `≠ ${fmt(derived)}`}</div>}
                                  </>}
                            </StatCell>
                          </div>
                      </div>
                      {/* Kit contents — each sub-element loaded separately, with its own rental
                          (customised per-deal by the salesperson). Their totals sum to the kit
                          total above, which is why the three figures reuse the kit row's own
                          column widths: the sum only reads as a sum if it lines up under it.
                          Tinted and inset, so an opened kit is visibly part of its card rather
                          than a run of new items after it. */}
                      {kitOpen["calc:" + it.id] && (() => {
                        const c = it.calc;
                        const dm = c ? (c.dms || []) : [];
                        const lines = c ? [
                          ["Base rent of the units we own", c.full, `${fmt(it.unit)} × ${Math.max(0, rentalQty - (Number(it.shortQty) || 0))}`],
                          ...(c.dateAdj !== 0 ? [[c.dateAdj < 0 ? "Date category discount" : "Date category markup", c.dateAdj, dm.length === 1 ? `×${dm[0]}` : ""]] : []),
                          ...(c.disc !== 0 ? [["Repeat / standing / reuse discount", c.disc, "only the biggest applies"]] : []),
                          ...(c.short > 0 ? [[`Short ×${it.shortQty || ""}, at production cost`, c.short, it.outOfStock ? "cannot be made — pick another item in Build" : "to be made or bought"]] : []),
                          // a kit's parts of another department are that department's own line and income - off this one (QA RC-311)
                          ...(Number(it.partsElsewhere) > 0 ? [["Parts billed under another department", -Number(it.partsElsewhere), (it.partsElsewhereNames || []).join(", ") || "listed there as their own line"]] : []),
                        ] : [
                          ["Rate × quantity", derived, `${fmt(it.unit)} × ${rentalQty}`],
                          ...(Number(it.partsElsewhere) > 0 ? [["Parts billed under another department", -Number(it.partsElsewhere), (it.partsElsewhereNames || []).join(", ") || "listed there as their own line"]] : []),
                          ...(Math.round(Number(it.total) || 0) - derived + (Number(it.partsElsewhere) || 0) !== 0 ? [["Kit parts, discounts and other adjustments", Math.round(Number(it.total) || 0) - derived + (Number(it.partsElsewhere) || 0), "worked out by Deal Check"]] : []),
                        ];
                        return (
                          <div className="ui-reveal-in bg-slate-50 px-3 py-1.5 divide-y divide-slate-100">
                            {lines.map(([label, val, hint], i) => (
                              <div key={i} className="flex items-baseline justify-between gap-3 py-1 text-[12px]">
                                <span className="text-gray-600">{label}{hint ? <span className="text-gray-400"> · {hint}</span> : null}</span>
                                <span className={"tabular-nums font-medium " + (val < 0 ? "text-emerald-700" : "text-gray-800")}>{val < 0 ? "−" : (i > 0 ? "+" : "")}{fmt(Math.abs(val))}</span>
                              </div>
                            ))}
                            <div className="flex items-baseline justify-between gap-3 py-1 text-[12px]">
                              <span className="font-semibold text-gray-900">Line total{!c && !it.pieceRow ? <span className="text-gray-400 font-normal"> · synced before the breakdown existed — sync this event to see every step</span> : null}</span>
                              <span className="tabular-nums font-bold text-gray-900">{fmt(it.total)}</span>
                            </div>
                            {/* the same item's Mapping-flower pieces, merged into this row: loaded with it, costed in the artificial total */}
                            {it.mappedPart && (
                              <div className="py-1.5 text-[12px]">
                                <div className="flex items-baseline justify-between gap-3">
                                  <span className="text-blue-700 font-medium">🔗 + ×{it.mappedPart.qty} as the artificial version of {it.mappedPart.mappedFor}<span className="text-gray-400 font-normal"> · {fmt(it.mappedPart.infoRate)} a piece</span></span>
                                  <span className="tabular-nums font-medium text-gray-500">{fmt(it.mappedPart.infoTotal)}</span>
                                </div>
                                <div className="text-[11px] text-gray-400 mt-0.5">Counted in Floral's artificial total, not in this line — to load: {it.billQty} + {it.mappedPart.qty} = ×{it.qty}</div>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                      {Array.isArray(it.parts) && it.parts.length > 0 && kitOpen["how:" + it.id] && (() => {
                        // One function's view lists only that function's zones - it listed every function's (Haldi's line read 1220 sqft
                        // over a list of 3460, total ₹51,900 against ₹18,300). By the part's function index, else its function name.
                        const fnSel = invScoped ? mpFns[invFn] : null;
                        const parts = !fnSel ? it.parts : it.parts.filter(pt => pt.fnIdx != null ? String(pt.fnIdx) === String(invFn) : (!pt.fn || pt.fn === (fnSel?.type || "")));
                        if (!parts.length) return null;
                        const unitTxt = it.qtyUnit ? " " + it.qtyUnit : "";
                        const sumQty = parts.reduce((a, pt) => a + (Number(pt.qty) || 0), 0);
                        return (
                        <div className="ui-reveal-in bg-slate-50 px-2.5 py-1.5 space-y-1.5 sm:space-y-1 text-xs">
                          {parts.map((pt, pi) => (
                            // Phone: the zone reads whole on its own line with its total, the qty × rate under it - five columns cut every zone name short
                            <div key={"p" + pi} className="flex items-start sm:items-center gap-2">
                              <span aria-hidden="true" className="text-gray-300 shrink-0">└</span>
                              <div className="flex-1 min-w-0">
                                <div className="text-gray-700 sm:truncate">{pt.zone}{pt.fn && !fnSel ? <span className="text-gray-400"> · {pt.fn}</span> : null}{pt.dims ? <span className="text-gray-400"> · {pt.dims} ft</span> : null}</div>
                                <div className="sm:hidden mt-0.5 text-[11px] text-gray-500 tabular-nums">{qtyShown(pt.qty, it.qtyUnit)}{unitTxt} × {fmt(pt.rate)}</div>
                              </div>
                              {Array.from({ length: dateSpacers }, (_, si) => <span key={"sp" + si} className={"hidden sm:block shrink-0 " + STAT_W.qty} />)}
                              <span className={"hidden sm:block shrink-0 font-medium text-gray-500 text-right tabular-nums " + STAT_W.qty}>{qtyShown(pt.qty, it.qtyUnit)}{unitTxt}</span>
                              <span className={"hidden sm:block shrink-0 text-gray-500 text-right tabular-nums " + STAT_W.rate}>× {fmt(pt.rate)}</span>
                              <span className={"shrink-0 font-semibold text-gray-700 text-right tabular-nums " + STAT_W.total}>{fmt(pt.total)}</span>
                            </div>
                          ))}
                          <div className="flex items-center gap-2 border-t border-gray-200 pt-1">
                            <span className="flex-1 text-gray-600 font-semibold">Total<span className="sm:hidden font-normal text-gray-500 tabular-nums"> · {qtyShown(sumQty, it.qtyUnit)}{unitTxt}</span></span>
                            {Array.from({ length: dateSpacers }, (_, si) => <span key={"sp" + si} className={"hidden sm:block shrink-0 " + STAT_W.qty} />)}
                            <span className={"hidden sm:block shrink-0 font-semibold text-gray-700 text-right tabular-nums " + STAT_W.qty}>{qtyShown(sumQty, it.qtyUnit)}{unitTxt}</span>
                            <span className={"hidden sm:block shrink-0 " + STAT_W.rate} />
                            <span className={"shrink-0 font-bold text-gray-900 text-right tabular-nums " + STAT_W.total}>{fmt(parts.reduce((a, pt) => a + (Number(pt.total) || 0), 0))}</span>
                          </div>
                          {/* Platform is billed purely by sqft (no per-booking signal for which configured piece size/material
                              fulfils a zone's floor — platformEngine.js's own header comment), but Tenting still has to go pull
                              actual pieces off the rack, not a sqft figure (owner ask 2026-11-23: "we know the sqft needed, we
                              know the sqft of each piece, so why not just show pieces"). This is a display-only breakdown of
                              the SAME total above, never a second number that could disagree with it, and never changes what
                              gets billed. platformPullPlan (owner report 2026-11-25) also attempts a real geometric tiling of
                              each floor's actual L×W, keeps one thickness per floor where stock allows, and flags whatever it
                              can't resolve cleanly instead of silently presenting a sqft-matched guess. One plan per function
                              (owner call: each function is its own build), not pooled across the whole deal. */}
                          {it.sub === "platform structure (blended Wood+Iron rate)" && (() => {
                            const blocks = fnSel
                              ? [{ fnIdx: fnSel?.fnIdx, fnLabel: fnSel?.type || "", plan: platformPullPlan(platformFloorsFromParts(parts), trussInv) }]
                              : platformPullPlansByFn(parts, trussInv);
                            const live = blocks.filter((b) => b.plan.pieces.length);
                            if (!live.length) return null;
                            const multiFn = live.length > 1;
                            // Per-floor warnings, collapsed: an identical note on several identical copies of one
                            // floor prints once with a ×n count, not once per copy.
                            const floorNotes = (floors) => {
                              const seen = new Map();
                              // A floor Build couldn't resolve real L/W for (a legacy sqft-only part) has no size to show —
                              // "· null × null ft" would print literally, so the size suffix is left out entirely for those.
                              const dims = (f) => (f.L != null && f.W != null ? ` · ${f.L} × ${f.W} ft` : "");
                              (floors || []).forEach((f) => {
                                const add = (kind, cls, text) => {
                                  const key = kind + "|" + f.label + "|" + f.L + "|" + f.W;
                                  const ex = seen.get(key);
                                  if (ex) ex.n += 1; else seen.set(key, { cls, text, n: 1 });
                                };
                                if (f.mixedThickness) add("mix", "text-amber-600", `⚠ ${f.label || "Floor"}${dims(f)} — mixed thickness (${(f.thicknessIn || []).filter((t) => t != null).join("″ + ")}″): deck will be uneven, verify on site`);
                                else if (f.tilingUnresolved) add("unresolved", "text-amber-600", `⚠ ${f.label || "Floor"}${dims(f)} — the stocked piece sizes don't tile this floor evenly; counted by sqft only, verify on site`);
                                else if (f.fit === "oversize") add("oversize", "text-gray-500", `${f.label || "Floor"}${dims(f)} builds as ${f.builtL} × ${f.builtW} ft with stocked sizes`);
                              });
                              return [...seen.values()].map(({ cls, text, n }) => ({ cls, text: n > 1 ? `${text} (×${n})` : text }));
                            };
                            return (
                              <div className="border-t border-gray-200 pt-1 space-y-2">
                                {live.map((b, bi) => (
                                  <div key={b.fnIdx ?? bi} className="space-y-0.5">
                                    {multiFn && <div className="text-gray-400 font-semibold text-[11px]">{b.fnLabel}</div>}
                                    <div className="text-gray-500 font-semibold">To pull from stock</div>
                                    {b.plan.pieces.map((p, pi) => (
                                      <div key={p.id ?? pi} className="flex items-center justify-between gap-2 text-gray-700">
                                        <span>{p.label}</span>
                                        <span className="tabular-nums font-medium">
                                          ×{p.qty}
                                          {p.overStock > 0 && <span className="text-amber-600 font-semibold"> ({p.overStock} beyond Config's stock)</span>}
                                        </span>
                                      </div>
                                    ))}
                                    {/* Risers (Chhota box / Stand) under this function's floors - read straight off this
                                        same event's own saved Tenting lines (riserPullRows, lib/ims/platformRisers.js), so
                                        it can never disagree with what the truck/challan actually loads. A height left
                                        unmapped in Platform Config still shows, named for the old generic placeholder
                                        (owner report 2026-12-02/plan 2026-12-03). */}
                                    {riserPullRows(invBase, b.fnIdx ?? null).map((r, ri) => (
                                      <div key={r.key + ri}>
                                        <div className="flex items-center justify-between gap-2 text-gray-700">
                                          <span>{r.name}{r.unmapped ? <span className="text-amber-600 text-[11px]"> (not mapped in Platform Config)</span> : null}</span>
                                          <span className="tabular-nums font-medium">×{r.qty}</span>
                                        </div>
                                        {r.notes.length > 0 && <div className="text-[11px] text-gray-400 pl-2">{r.notes.join(" · ")}</div>}
                                      </div>
                                    ))}
                                    {floorNotes(b.plan.floors).map((n, ni) => <div key={ni} className={n.cls + " text-[11px] mt-0.5"}>{n.text}</div>)}
                                  </div>
                                ))}
                              </div>
                            );
                          })()}
                        </div>
                        );
                      })()}
                      {it.isKit && it.components && it.components.length > 0 && (() => {
                        // Each part sits in the kit row's OWN columns - a cell per date, Other, Total qty, Rate, Total, the same widths with no gap
                        // between them - so its qty lands under the date the kit loads on (owner ask 2026-12-05: "ye 10X column ke sath hi aana
                        // chaiye"; the old spacers had a gap each and no Total qty column, so the figure drifted). A part's qty on a date is its
                        // share of the kit's: (part qty / kit qty) x the kit's qty that date.
                        const kitQ = rentalQty;
                        const cell = (key, w, tint, content) => <span key={key} className={"hidden sm:flex shrink-0 self-stretch flex-col justify-center items-end px-1.5 border-l border-black text-xs tabular-nums " + w + (tint ? " " + tint : "")}>{content}</span>;
                        const dash = <span className="text-gray-300">—</span>;
                        return (
                        <div className="ui-reveal-in bg-blue-50/50 px-2.5">
                          {it.components.map((cp, ci) => {
                            const per = kitQ > 0 ? (Number(cp.qty) || 0) / kitQ : 0;
                            const part = (q) => { const n = Math.round(per * q * 100) / 100; return n > 0 ? <span className="font-medium text-gray-600">×{n}</span> : dash; };
                            return (
                            <div key={"c" + ci} className="flex items-stretch gap-2">
                              <span className="flex-1 min-w-0 flex items-center gap-2 py-1">
                                <span aria-hidden="true" className="text-blue-300 shrink-0 text-xs">└</span>
                                {cp.photo ? <img src={thumbUrl(cp.photo, 24)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(cp.photo)} className="w-6 h-6 rounded object-cover border cursor-zoom-in shrink-0" onError={e => { e.target.style.display = "none"; }} /> : <div className="w-6 h-6 rounded bg-gray-100 flex items-center justify-center text-gray-300 text-[10px] shrink-0">🌸</div>}
                                <span className="text-xs text-gray-700 truncate min-w-0" title={cp.sub || ""}>{cp.name}</span>
                                {/* how many go in ONE of the kit (owner ask 2026-12-06: "unit bhi likho kitni kya hai") */}
                                {per > 0 && <span className="shrink-0 px-1.5 py-0.5 rounded bg-white ring-1 ring-blue-100 text-[10px] font-medium text-blue-700 tabular-nums whitespace-nowrap">{pdfLang === "hi"
                                  // Hindi as a sentence (owner ask 2026-12-06): word-by-word read "0.8 पेर ... टो सेंड"
                                  ? <>हर {it.name} में {Math.round(per * 100) / 100} × {kitQ} = <b className="font-semibold">{cp.qty}</b> भेजने हैं</>
                                  : <>{Math.round(per * 100) / 100} per {it.name} × {kitQ} {it.name} = <b className="font-semibold">{cp.qty}</b> to send</>}</span>}
                                {/* this part is not all free on the date (Deal Check checks every part, not just the kit's own stock) */}
                                {Number(cp.shortQty) > 0 && <span title={`${cp.shortQty} of ${cp.qty} are not free on this date`} className="shrink-0 px-1.5 py-0.5 rounded bg-red-50 ring-1 ring-red-100 text-[10px] font-semibold text-red-700 tabular-nums whitespace-nowrap">{pdfLang === "hi" ? `⚠ ${cp.shortQty} कम` : `⚠ ${cp.shortQty} short`}</span>}
                                <span className="flex-1" />
                                {/* phone: one line, no columns */}
                                <span className="sm:hidden shrink-0 text-xs text-gray-500 tabular-nums">×{cp.qty} · {fmt(cp.unit)} · <span className="font-semibold text-gray-700">{fmt(cp.total)}</span></span>
                              </span>
                              <span className="hidden sm:flex items-stretch sm:pl-1">
                                {showDates && dateCols.map((c, i) => cell(c.date, STAT_W.qty, DATE_COL_TINTS[i % DATE_COL_TINTS.length], part(qtyOnDate(c, it))))}
                                {!showDates && cell("qty", STAT_W.qty, "", <span className="font-medium text-gray-600">×{cp.qty}</span>)}
                                {anyRentalQty && cell("rq", STAT_W.rentalQty, "", showRentalQty ? <span className="text-gray-500">×{cp.qty}</span> : dash)}
                                {cell("rate", STAT_W.rate, "", <span className="text-gray-500">{fmt(cp.unit)}</span>)}
                                {cell("total", STAT_W.total, "", <span className="font-semibold text-gray-700">{fmt(cp.total)}</span>)}
                              </span>
                            </div>
                            );
                          })}
                        </div>
                        );
                      })()}
                    </div>
                    );
                  })}
                </div>
                  );
                })()
              )}
              {/* ── CHANGED IN THE 48 HOURS BEFORE THE EVENT ── swapped in (rental counted in the total above) and removed/cut/swapped out (billed below, added to the tile) */}
              {(lateSwapRows.length > 0 || lateChanges.charges.length > 0) && (
                <div className="m-2.5 rounded-xl ring-1 ring-amber-200 bg-amber-50/50 overflow-hidden">
                  <button type="button" onClick={() => setLateOpen(o => !o)} aria-expanded={lateOpen} className="w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-amber-50">
                    <span className="text-[12px] font-semibold text-amber-900 inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className={"text-amber-700 transition-transform duration-150 " + (lateOpen ? "rotate-90" : "")}>
                        <svg width="10" height="10" viewBox="0 0 14 14" fill="none"><path d="M5 3.5 L8.5 7 L5 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                      </span>
                      <span aria-hidden="true">🔁</span> {"Changed in the 48 hours before the event"}
                      <span className="text-[10.5px] font-semibold px-1.5 rounded-full bg-amber-100 text-amber-800 tabular-nums">{lateSwapRows.length + lateChanges.charges.length}</span>
                    </span>
                    {(lateSwapRows.length > 0 || lateChargesTotal > 0) && <span className="shrink-0 text-[11px] font-semibold text-amber-900 tabular-nums">{fmt(lateSwapRows.reduce((s, x) => s + lateSwapPart(x).total, 0) + lateChargesTotal)} <span className="font-normal text-amber-700">{"in the Inventory blocked tile"}</span></span>}
                  </button>
                  {lateOpen && <div className="divide-y divide-amber-100 bg-white">
                    {lateSwapRows.map(it => { const c = lateChanges.swaps.get(it.name) || {}, p = lateSwapPart(it); return (
                      <div key={"late:" + it.id} className="px-3 py-2 flex items-center gap-2.5">
                        {it.photo ? <img src={thumbUrl(it.photo, 32)} loading="lazy" alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" /> : <span className="w-8 h-8 rounded-lg bg-gray-50 shrink-0" />}
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-medium text-gray-900 truncate">{choiceViewAll.get(it.id)?.name || it.name}</div>
                          <div className="text-[10.5px] text-gray-500 truncate">
                            <span className="font-semibold text-sky-700">{"Replaced"}</span>{c.fromName ? <> · <span className="line-through">{c.fromName}</span></> : null}{c.fn ? <> · {c.fn}</> : null}
                            {c.at ? <> · {new Date(c.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</> : null}{c.by ? <> · {c.by}</> : null}
                          </div>
                        </div>
                        <span className="shrink-0 text-xs text-gray-600 tabular-nums" title={p.part ? `${p.qty} of the line's ${p.of} came in by this switch` : undefined}>×{p.qty}{p.part ? <span className="text-gray-400"> {"of"} {p.of}</span> : null}</span>
                        <span className="shrink-0 w-20 text-right text-xs font-semibold text-gray-900 tabular-nums">{fmt(p.total)}</span>
                      </div>
                    ); })}
                    {lateChanges.charges.map((r, i) => {
                      const lineThrough = r.kind !== "cut"; // a cut still has some in the plan - never struck through
                      const label = r.kind === "swapped" ? <><span className="font-semibold text-amber-700">{"Swapped out"}</span> {"→"} {r.swappedFor}</>
                        : r.kind === "cut" ? <><span className="font-semibold text-gray-700">{"Quantity cut"}</span> · {r.from} {"→"} {r.to}</>
                        : <span className="font-semibold text-red-700">{"Removed"}</span>;
                      return (
                        <div key={"latechg:" + i} className="px-3 py-2 flex items-center gap-2.5">
                          {r.photo ? <img src={thumbUrl(r.photo, 32)} loading="lazy" alt="" className={"w-8 h-8 rounded-lg object-cover shrink-0" + (lineThrough ? " opacity-60" : "")} /> : <span className="w-8 h-8 rounded-lg bg-gray-50 shrink-0" />}
                          <div className="min-w-0 flex-1">
                            <div className={"text-xs font-medium truncate" + (lineThrough ? " text-gray-500 line-through" : " text-gray-900")}>{r.name}</div>
                            <div className="text-[10.5px] text-gray-500 truncate">
                              {label}
                              {r.fn ? <> · {r.fn}</> : null}
                              {r.at ? <> · {new Date(r.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</> : null}{r.by ? <> · {r.by}</> : null}
                            </div>
                          </div>
                          {r.qty > 0 && <span className="shrink-0 text-xs text-gray-400 tabular-nums">×{r.qty}</span>}
                          <span className="shrink-0 w-20 text-right text-xs font-semibold text-gray-900 tabular-nums" title={r.rate > 0 ? `${r.qty} × ${fmt(r.rate)}` : "No rate set for this item"}>{r.rate > 0 ? fmt(r.total) : "—"}</span>
                        </div>
                      );
                    })}
                  </div>}
                </div>
              )}
              {/* ── ADDED ON TRUCKS, NOT IN THE DEAL ── (owner ask 2026-11-25) what this department put on its trucks with "Add an
                  item not in this deal": blocked in stock for the event's dates, priced at the item's rent - an internal cost,
                  not billed to the client (the deal does not have them). Event-wide, every function. */}
              {truckExtraRows.length > 0 && !invScoped && (
                <div className="m-2.5 mt-1 rounded-xl ring-1 ring-blue-200 bg-blue-50/40 overflow-hidden">
                  <div className="px-3 py-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 bg-blue-50 border-b border-blue-100">
                    <span aria-hidden="true">🚚</span>
                    <span className="text-[13px] font-semibold text-blue-900">{"Added on trucks (not in the deal)"}</span>
                    <span className="ml-auto text-[13px] font-bold text-gray-900 tabular-nums">{fmt(truckExtraTotal)}</span>
                  </div>
                  <div className="divide-y divide-blue-100/70">
                    {truckExtraRows.map(r => (
                      <div key={r.invId} className="px-3 py-2 flex items-center gap-2.5">
                        {r.photo ? <img src={thumbUrl(r.photo, 40)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(r.photo)} className="w-9 h-9 rounded-lg object-cover cursor-zoom-in shrink-0" onError={e => { e.target.style.display = "none"; }} />
                          : <div className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-xs shrink-0">📦</div>}
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium text-gray-900 truncate">{r.name}</div>
                          <div className="text-[11px] text-gray-500 truncate">{r.sub || "—"}</div>
                        </div>
                        <span className="shrink-0 text-sm font-semibold text-gray-700 tabular-nums">×{r.qty}</span>
                        <span className="shrink-0 w-20 text-right text-sm text-gray-500 tabular-nums" title={r.rate > 0 ? "Rent per piece (Inventory)" : "No rent set on this item in Inventory"}>{r.rate > 0 ? fmt(r.rate) : "—"}</span>
                        <span className="shrink-0 w-24 text-right text-sm font-bold text-gray-900 tabular-nums">{r.rate > 0 ? fmt(r.total) : "—"}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Manpower plan (editable / override) */}
            <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("mp")}>
              {mpNote && (
                <div className="m-2.5 mb-0 px-3 py-2 rounded-xl bg-red-50 text-[12.5px] text-red-700 font-medium">
                  ⚠ The deal was edited in Studio since you last opened it (an item added or removed, a rate or a multiplier). The crew below already includes the change. It is marked as seen now.
                  {mpNote.itemsKnown && (() => {
                    const ch = Object.entries(mpNote.byName || {});
                    if (!ch.length && !(mpNote.removed || []).length) return null;
                    return (
                      <div className="mt-1 font-normal text-red-700">
                        {ch.map(([name, v]) => <span key={name} className="inline-block mr-2"><b>{name}</b> {v.kind === "new" ? `added ×${v.to}` : `qty ${v.from} → ${v.to}`}</span>)}
                        {(mpNote.removed || []).map(r => <span key={r.name} className="inline-block mr-2 line-through">{r.name} ×{r.qty} removed</span>)}
                      </div>
                    );
                  })()}
                </div>
              )}
              {/* Same compact tinted strip the Inventory panel uses, deliberately. The reference
                  for this panel draws a taller header with the figure on its own line below the
                  caption — but that is the shape that was just trimmed off Inventory for being
                  too tall, and two panels opened from the same row of tiles should not disagree
                  about what their own header looks like. */}
              {/* Phone: the title, Whole event and the total squeezed "Manpower plan" to a few letters - the row wraps instead, the caption reads in full */}
              <div className="m-2.5 mb-0 px-2.5 py-2 rounded-xl bg-blue-50 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0 flex-1 basis-48">
                  <span aria-hidden="true" className="shrink-0 w-8 h-8 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-sm leading-none">👷</span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold text-gray-900 truncate">Manpower plan</div>
                    <div className="text-[10px] text-gray-500 leading-snug sm:truncate">{mpCasualOver > 0 && !mpScoped
                      ? `Crew ${fmt(mpShownCost)} + ${fmt(mpCasualOver)} dihari paid beyond it. Edit any field, it saves`
                      : "From Studio; edit any field, it saves. Sum matches the income card."}</div>
                  </div>
                </div>
                <div className="shrink-0 ml-auto flex items-center gap-2">
                  {hasMpSnapshot && <button onClick={() => setMpEventOpen(o => !o)} aria-expanded={mpEventOpen}
                    title="Every department's crew on this booking — labours, supervisors and the rest"
                    className={"rounded-lg px-2.5 py-1 text-[12px] font-semibold whitespace-nowrap transition-colors " + (mpEventOpen ? "bg-blue-600 text-white" : "bg-white text-blue-700 ring-1 ring-blue-200 hover:bg-blue-100")}>👥 Whole event</button>}
                  <div className="rounded-lg bg-white px-2.5 py-1 text-[15px] font-bold text-gray-900 tabular-nums whitespace-nowrap shadow-[0_1px_2px_rgba(16,24,40,0.06)]">{fmt(mpPanelTotal)}</div>
                </div>
              </div>
              {/* Casual labour paid through Ambria Ops (owner 2026-12-27): the crew's own dihari, so it is shown here with the crew. It
                  is real spend, counted in Actual cost once; the Manpower total on screen adds only what was paid beyond the crew. */}
              {opsCasualTotal > 0 && (
                <div className="m-2.5 mb-0 rounded-xl bg-indigo-50/60 ring-1 ring-indigo-100 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12.5px] font-semibold text-indigo-900">Casual labour paid through Ops · {opsCasual.length} bill{opsCasual.length === 1 ? "" : "s"}</span>
                    <span className="shrink-0 text-[14px] font-bold tabular-nums text-gray-900">{fmt(opsCasualTotal)}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-gray-500 leading-snug">{mpScoped ? "For the whole booking - see All functions" : mpCasualOver > 0 ? `The crew's dihari - ${fmt(mpCasualOver)} more than the crew above, so that much is added` : "The crew's dihari - part of the crew above, not added again"}</div>
                  <ul className="mt-2 divide-y divide-indigo-100/80">
                    {opsCasual.map((ex, i) => (
                      <li key={"cas" + i} className="py-1.5 flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block text-[12.5px] text-gray-800 truncate" title={ex.remarks || ex.description || ""}>{ex.remarks || ex.description || ex.category || "Casual labour"}</span>
                          <span className="block text-[11px] text-gray-400">{ex.date || ""}{ex.loggedBy ? ` · ${ex.loggedBy}` : ""}{ex.loggedDept && ex.loggedDept !== dept ? ` · logged under ${ex.loggedDept}` : ""}</span>
                          <ReceiptFiles files={receiptFilesOf(ex)} className="mt-1" size="sm" />
                        </span>
                        <span className="shrink-0 text-[12.5px] font-semibold tabular-nums text-gray-800">{fmt(Number(ex.amount) || 0)}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {/* All functions + one chip per function, as Deal Check's Manpower tab scopes it.
                  Only on a booking with more than one function — with one, the two are the same. */}
              {fnChipRow(mpFn, setMpFn)}
              {mpEventOpen && hasMpSnapshot && (() => {
                const ev = eventManpower();
                return (
                  <div className="m-2.5 mb-0 rounded-xl bg-slate-50 ring-1 ring-slate-200 p-3 space-y-3 text-[13px] text-gray-700">
                    <div className="flex items-center gap-2">
                      <span className="text-[13.5px] font-semibold text-gray-900">👥 Whole event manpower</span>
                      <span className="text-[11.5px] text-gray-400">all departments · with each dept's edits</span>
                      <button onClick={() => setMpEventOpen(false)} className="ml-auto text-gray-400 hover:text-gray-700 text-[16px] leading-none" title="Close">×</button>
                    </div>
                    <div className="grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl bg-white ring-1 ring-gray-200 overflow-hidden">
                        <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 bg-gray-50 text-[11px] uppercase tracking-wider text-gray-400 font-semibold"><span>Crew</span><span className="w-14 text-right">Dihari</span><span className="w-20 text-right">Cost</span></div>
                        {ev.types.map(t => <div key={t.type} className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 border-t border-gray-100 items-center">
                          <span className="truncate font-medium text-gray-900">{crewIcon(t.type)} {t.type}</span>
                          <span className="w-14 text-right tabular-nums">{Math.round(t.dihari)}</span>
                          <span className="w-20 text-right tabular-nums font-semibold text-gray-900">{fmt(t.cost)}</span>
                        </div>)}
                        <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 border-t border-gray-200 bg-gray-50 font-semibold text-gray-900"><span>Total</span><span className="w-14 text-right tabular-nums">{Math.round(ev.totalDihari)}</span><span className="w-20 text-right tabular-nums">{fmt(ev.total)}</span></div>
                      </div>
                      <div className="rounded-xl bg-white ring-1 ring-gray-200 overflow-hidden">
                        <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 bg-gray-50 text-[11px] uppercase tracking-wider text-gray-400 font-semibold"><span>Department</span><span className="w-14 text-right">Dihari</span><span className="w-20 text-right">Cost</span></div>
                        {ev.depts.map(d => <div key={d.dept} className={"grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 border-t border-gray-100 items-center " + (d.dept === dept ? "bg-blue-50/60" : "")}>
                          <span className="truncate font-medium text-gray-900">{d.dept}{d.dept === dept && <span className="ml-1.5 text-[10px] text-blue-600 font-bold">THIS</span>}</span>
                          <span className="w-14 text-right tabular-nums">{Math.round(d.dihari * 10) / 10}</span>
                          <span className="w-20 text-right tabular-nums font-semibold text-gray-900">{fmt(d.cost)}</span>
                        </div>)}
                        <div className="grid grid-cols-[1fr_auto_auto] gap-3 px-3 py-1.5 border-t border-gray-200 bg-gray-50 font-semibold text-gray-900"><span>Total</span><span className="w-14 text-right tabular-nums">{Math.round(ev.totalDihari)}</span><span className="w-20 text-right tabular-nums">{fmt(ev.total)}</span></div>
                      </div>
                    </div>
                  </div>
                );
              })()}
              {/* The booking note as its own tinted card with a marker, not a grey 10px line
                  wedged under the header. It explains how every figure below is arrived at, so
                  it is the thing to read before the rows — at 10px grey on grey it read as a
                  caption on the header and was skipped. */}
              {/* −1 day early setup, added here directly (owner ask 2026-12-23) - a blank row per crew
                  type for the team to fill in by hand; unlike Studio's own dcMpIncludeMinusOne switch
                  (Deal Check → Manpower), this never recomputes any day already on the plan - see
                  deptCrew.js's toggleManualMinusOnePatch/buildDeptCrew for why the two aren't the same. */}
              {hasMpSnapshot && (
                <div className="m-2.5 mb-0">
                  <button type="button" onClick={() => saveDept(toggleManualMinusOnePatch(crew))} disabled={!canEditPlanning || lock.locked}
                    aria-pressed={!!deptData.mpManualMinusOne}
                    title={lock.locked ? "Actuals are locked for this event" : "Add a blank −1 day setup row to each of this department's crew types below, for your team to fill in by hand — doesn't touch Studio or recalculate any other day."}
                    className={"inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 min-h-[32px] text-[12.5px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 disabled:opacity-50 disabled:cursor-not-allowed "
                      + (deptData.mpManualMinusOne ? "border-amber-300 bg-amber-50 text-amber-800" : "border-gray-200 bg-white text-gray-700 hover:bg-gray-50")}>
                    <span aria-hidden="true" className={"inline-flex h-3.5 w-3.5 items-center justify-center rounded-[4px] border text-[10px] leading-none "
                      + (deptData.mpManualMinusOne ? "border-amber-500 bg-amber-500 text-white" : "border-gray-300 bg-white")}>{deptData.mpManualMinusOne ? "✓" : ""}</span>
                    ⏮️ −1 day early setup (manual)
                  </button>
                </div>
              )}
              {sel.mpPhases && (
                <div className="m-2.5 mb-0 px-2.5 py-2 rounded-xl bg-gray-50 flex items-start gap-2 text-[11px] text-gray-600 leading-relaxed">
                  <span aria-hidden="true" className="shrink-0 text-sm leading-none mt-px">📅</span>
                  <span>Crew booked across: {sel.mpPhases.minusOne ? "−1 setup day · " : ""}{sel.mpPhases.eventDays || 0} event day{(sel.mpPhases.eventDays || 0) > 1 ? "s" : ""}{sel.mpPhases.gapDays ? ` · ${sel.mpPhases.gapDays} gap day(s)` : ""}{sel.mpPhases.dismantle ? " · +1 dismantle day" : ""}. Each crew line = peak count × ₹/day × its working days (open a row to see the math).</span>
                </div>
              )}
              {mpRows.length === 0 && (
                <div className="px-4 py-5 text-center text-xs text-gray-400">No crew assigned to {dept} for this event — matches the ₹0 income card. Add a crew type below if you need one.</div>
              )}
              {/* Usually a stale plan: the function's date was changed after Studio last synced Deal
                  Check, so the schedule has no day on it. Say which dates the plan does cover. */}
              {mpScoped && mpRows.length > 0 && mpShown.length === 0 && (() => {
                const planned = [...new Set(mpRows.flatMap(r => Array.isArray(r.schedule) ? r.schedule.filter(d => (d.phase || "event") === "event").map(d => d.date) : []))].filter(Boolean).sort();
                return (
                  <div className="px-4 py-5 text-center text-xs text-gray-400">
                    No crew on {mpFnDate(mpFns[mpFn])} for {dept}.
                    {planned.length > 0 && !planned.includes(mpFnDate(mpFns[mpFn])) && <> Studio's manpower plan was made for {planned.join(", ")} — re-sync Deal Check in Studio to bring it up to date.</>}
                  </div>
                );
              })()}
              {mpWholeOnly > 0 && (
                <div className="m-2.5 mb-0 px-2.5 py-2 rounded-xl bg-gray-50 text-[11px] text-gray-500">{mpWholeOnly} crew line{mpWholeOnly === 1 ? " is" : "s are"} booked for the whole event, not by day — see All functions.</div>
              )}
              <fieldset disabled={lock.locked} className="contents">
              <div className="p-2.5 space-y-2">
                {mpShown.map((r) => {
                  const i = r._i;
                  const overridden = r.sysCount != null && Number(r.count) !== Number(r.sysCount);
                  const open = mpOpen[i] !== false;
                  return (
                    /* ── ONE CARD PER CREW TYPE ──
                       These rows were a single wrapping flex line with the derivation toggle as
                       a small "▸ how" pill at its head. With two inputs, a label, a badge and a
                       total on one line, a phone wrapped it into an unpredictable shape — and the
                       toggle, which is the most useful control here, looked like the least
                       important thing on the row.
                       As a card it is two deliberate lines: who, and how many, on top; what they
                       cost, below. The toggle becomes the chevron tile that opens the card. */
                    <div key={i} className="rounded-xl bg-white ring-1 ring-gray-100 shadow-[0_1px_2px_rgba(16,24,40,0.05)] p-2.5 space-y-2">
                      {/* wraps on a phone: the ₹/day (or qty) box drops under the name, right-aligned, instead of cutting the crew name short */}
                      <div className="flex flex-wrap items-center gap-2">
                        {/* Supervisors has nothing to expand into — ops IS the supervisor, so there's
                            no per-day plan behind the number, just the name and what it costs. */}
                        {/* <span>, not <button> — a view-only expand toggle, so it must survive the
                            ancestor `<fieldset disabled={lock.locked}>` once actuals lock (see the
                            day-arrow's own comment, renderMpSchedule, for the full story). */}
                        {r.type !== "Supervisors" && (
                          <span role="button" tabIndex={0} onClick={() => setMpOpen(o => ({ ...o, [i]: o[i] === false }))}
                            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setMpOpen(o => ({ ...o, [i]: o[i] === false })); } }}
                            aria-expanded={open}
                            className="shrink-0 w-8 h-8 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-500 flex items-center justify-center transition-colors cursor-pointer select-none"
                            title={open ? "Hide how this crew number was calculated" : "How this crew number was calculated"}>
                            <span aria-hidden="true" className={"transition-transform duration-150 " + (open ? "rotate-180" : "")}>
                              <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M3.5 5 L7 8.5 L10.5 5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </span>
                          </span>
                        )}
                        <span aria-hidden="true" className="shrink-0 w-8 h-8 rounded-lg bg-blue-100 flex items-center justify-center text-sm leading-none">{crewIcon(r.type)}</span>
                        {/* the SHARED tag never gets cut ("SHA…") - only the name truncates; tight rows wrap the rate under it */}
                        <span className="flex-1 min-w-[9rem] flex items-center gap-1.5"><span className="min-w-0 truncate text-sm font-semibold text-gray-900">{r.type}</span>{r.shared && <span className="shrink-0 text-[10px] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded font-bold">SHARED</span>}</span>
                        {/* Only a row added via "+ Add crew type" can be removed — Studio's own
                            planned crew types aren't something a dept head can delete, only tune. */}
                        {r._addedExtra && (
                          <button onClick={() => removeMp(r)} title="Remove this crew type" className="shrink-0 text-gray-300 hover:text-red-500 text-base leading-none px-1">×</button>
                        )}
                        {/* Day-wise rows (Labours/Flowerists/...): the rate sits right here, on the
                            same line as the crew type, instead of a second row dangling below with
                            nothing to its left — it reads as "this type, at this rate" in one glance.
                            Supervisors drop it entirely (ops IS the supervisor — see the "no separate
                            line for him" branch elsewhere in this file — a dept head tuning this rate
                            never meant anything real). */}
                        {r.type === "Supervisors" ? (
                          <div className="shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 tabular-nums">{fmt(lineCost(r))}</div>
                        ) : r.shared && !dayWise(r) ? (
                          <span className="shrink-0 text-[10px] text-gray-400">split allocation</span>
                        ) : dayWise(r) ? (
                          <div className="shrink-0 ml-auto flex items-center gap-1.5"><span className="text-[11px] text-gray-400">₹/day</span><input type="number" min="0" value={r.rate} onChange={e => setMp(i, "rate", e.target.value)} disabled={!canEditPlanning} className="w-20 rounded-lg px-2 py-1.5 text-sm text-center font-semibold ring-1 ring-gray-200 bg-white" /></div>
                        ) : (
                          <div className="shrink-0 ml-auto flex items-center gap-1.5"><span className="text-[11px] text-gray-400">qty</span><input type="number" min="0" value={r.count} onChange={e => setMp(i, "count", e.target.value)} disabled={!canEditPlanning} className={"w-16 rounded-lg px-2 py-1.5 text-sm text-center font-semibold ring-1 " + (overridden ? "ring-amber-400 bg-amber-50 font-bold" : "ring-gray-200 bg-white")} /></div>
                        )}
                      </div>
                      {/* Second line: the rate that is editable, and the line total it produces.
                          The total sits in a filled pill rather than as loose text so the one
                          figure you cannot type into does not look like another input. Day-wise rows
                          no longer land here — their rate moved up next to the crew type name above. */}
                      {!dayWise(r) && !(r.shared && !dayWise(r)) && r.type !== "Supervisors" && (
                        <div className="flex items-center gap-2">
                          <span className="shrink-0 text-[11px] text-gray-400">₹/day</span>
                          <input type="number" min="0" value={r.rate} onChange={e => setMp(i, "rate", e.target.value)} disabled={!canEditPlanning} className="w-24 rounded-lg ring-1 ring-gray-200 bg-white px-2 py-1.5 text-sm text-center font-semibold" />
                          <div className="ml-auto shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 tabular-nums">{fmt(lineCost(r))}</div>
                        </div>
                      )}
                      {r.shared && !dayWise(r) && (
                        <div className="flex items-center">
                          <div className="ml-auto shrink-0 rounded-lg bg-gray-100 px-3 py-1.5 text-sm font-bold text-gray-900 tabular-nums">{fmt(lineCost(r))}</div>
                        </div>
                      )}
                      {open && r.type !== "Supervisors" && (
                        <div className="text-[13.5px] text-gray-600 leading-relaxed bg-slate-50 rounded-xl ring-1 ring-slate-100 p-2.5">
                          {r.shared ? (
                            <>
                              {renderMpSchedule(r)}
                              {Number(lineBaseCost(r)) !== (Number(r.sysCost) || 0) && (
                                <div className="mt-3 rounded-lg bg-amber-50 ring-1 ring-amber-200 px-3 py-2 text-[13.5px] text-amber-800">✏️ You tuned this dept's crew/rate per day → line now <b>{fmt(lineCost(r))}</b>.</div>
                              )}
                              {lineRateAdj(r) !== 0 && (
                                <div className="mt-2 text-[13px] text-gray-600">Labour Rates on split shifts {lineRateAdj(r) > 0 ? "+" : "−"}{fmt(Math.abs(lineRateAdj(r)))} → line <b>{fmt(lineCost(r))}</b></div>
                              )}
                            </>
                          ) : (<>
                            {renderMpSchedule(r)}
                            {r.basis && !r.trace && <span className="text-gray-600">📐 {r.basis}<br /></span>}
                            {r.sysCount != null && r.sysCount !== "" && (() => {
                              // Cost is DIHARI-based (crew × shifts per day + dismantle), not crew×days — show it that
                              // way so the math reconciles with the day-wise total (e.g. 33 dihari × ₹1,500 = ₹49,500)
                              // instead of the misleading "N crew × days" which doesn't multiply to the shown total.
                              const ovrDihari = Number(r.rate) > 0 ? Math.round(Number(lineBaseCost(r)) / Number(r.rate)) : (Number(r.count) || 0);
                              return (
                              <span className={overridden ? "text-amber-600 font-semibold" : "text-gray-500"}>
                                {/* IMS's own figures for the line - not Studio's plan beside them (owner 2026-12-27: "manpower mai ims wala hi dikhao") */}
                                {overridden ? <>You set <b>{ovrDihari} dihari × {fmt(r.rate || 0)} = {fmt(lineBaseCost(r))}</b></> : <>{ovrDihari} dihari × {fmt(r.rate || 0)} = {fmt(lineBaseCost(r))}</>}
                                {lineRateAdj(r) !== 0 && <><br />Labour Rates on split shifts {lineRateAdj(r) > 0 ? "+" : "−"}{fmt(Math.abs(lineRateAdj(r)))} → <b>{fmt(lineCost(r))}</b></>}
                              </span>
                              );
                            })()}
                          </>)}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              {/* A dashed full-width slot rather than a small text link. It sits at the end of a
                  column of filled cards, so drawing it as the outline of the card it would add
                  says what it does without a word of explanation — and gives it a target the
                  width of the rows it joins instead of the width of three words. */}
              <div className="px-2.5 pb-2.5">
                <button onClick={addMp} disabled={!canEditPlanning} className="w-full rounded-xl border-2 border-dashed border-blue-200 hover:border-blue-300 hover:bg-blue-50/50 text-blue-600 text-[13px] font-semibold py-2.5 flex items-center justify-center gap-1.5 transition-colors">
                  <span aria-hidden="true" className="text-base leading-none">+</span> Add crew type
                </button>
              </div>
              </fieldset>
            </div>

            {/* Actuals → exact cost */}
            {/* White card with the shared header shape, like every other block. The all-green
                card with a green "— …" aside made this one look like a success message. */}
            <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("actuals")}>
              <div className="px-3 sm:px-4 py-3 bg-gray-50 flex items-center gap-3">
                <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🧾</span>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-gray-900">Actuals</div>
                  <div className="text-xs text-gray-500">What was actually bought/spent — fill in after shopping, not while planning</div>
                </div>
                {/* 🖨️ The Floral mandi shopping list, printed with each flower's photo — the sheet the
                    shopper takes to the mandi (printMandiList). Same tile as the download beside it. */}
                {dept === "Floral" && mandiRows.length > 0 && (
                  <button onClick={printMandiList} title="Print the mandi shopping list (with photos)"
                    className="shrink-0 w-7 h-7 rounded-lg bg-white hover:bg-gray-200 text-gray-500 hover:text-gray-900 ring-1 ring-gray-200 flex items-center justify-center cursor-pointer transition-colors">
                    <IconPrinter size={14} />
                    <span className="sr-only">Print the mandi shopping list</span>
                  </button>
                )}
                {/* Same icon tile as the department book's download, so it reads as the same action. */}
                <button onClick={downloadActualsPdf} disabled={actualsPdfBusy} title="Download Actuals as PDF"
                  className="shrink-0 w-7 h-7 rounded-lg bg-white hover:bg-gray-200 text-gray-500 hover:text-gray-900 ring-1 ring-gray-200 disabled:opacity-60 flex items-center justify-center cursor-pointer transition-colors">
                  {actualsPdfBusy
                    ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
                    : <IconDownload />}
                  <span className="sr-only">Download Actuals as PDF</span>
                </button>
                <div className="shrink-0 text-right">
                  <div className={"text-[15px] font-semibold tabular-nums " + (hasActuals ? "text-gray-900" : "text-gray-300")}>{hasActuals ? fmt(actualCost) : "—"}</div>
                  <div className="text-[10px] text-gray-400">{hasActuals ? "logged" : "nothing yet"}</div>
                </div>
              </div>
              <fieldset disabled={lock.locked || !canEditPlanning} className="contents">
              <div className="px-3 sm:px-4 py-3 space-y-2">
                {dept === "Floral" && (() => {
                  // Real-only — the table below lists real mandi flowers alone (artificial is its own
                  // line in the "Floral cost to source" card above), so its own Total row must sum to
                  // what's actually shown in it, not silently fold the artificial amount back in
                  // (owner-reported: the real-shopping Total read ₹47,997 — the combined floral cost —
                  // when every row on screen summed to the real-only ₹36,308).
                  const projectedTotal = mandiRows.reduce((s, r) => s + (Number(r.projCost) || 0), 0);
                  const variance = mandiActualReal - projectedTotal;
                  return (
                    <div className="space-y-2">
                      {/* The Flower Palette picked in Build per function (fn.fnFlowerPalette) — synced
                          into functionsDetail. This is what each flower's own colour (shown further
                          below, per-mandi-row) is actually being matched/defaulted against. */}
                      {mpFns.some(f => f.flowerPalette) && (
                        <div className="px-4 py-2.5 rounded-lg text-sm text-indigo-800 bg-indigo-50 border border-indigo-100 flex flex-wrap items-center gap-x-4 gap-y-1">
                          <span className="font-semibold text-indigo-900">🎨 Flower Palette:</span>
                          {mpFns.filter(f => f.flowerPalette).map((f, i) => (
                            <span key={i}><b>{f.type || `Function ${i + 1}`}</b>: {f.flowerPalette}</span>
                          ))}
                        </div>
                      )}
                      {/* Ops view — FLORAL COST (what ops spends to source flowers). Client billing is
                          intentionally NOT shown here — ops only needs the real mandi + artificial spend
                          and how each is derived. */}
                      {activeMandiTab?.archived && (
                        <div className="px-3 py-1.5 rounded-lg text-[10px] text-amber-700 bg-amber-50 border border-amber-100">
                          📦 Archived — view only. This is real spend that was logged for a function since removed or reindexed; it's already counted in "Floral cost to source" above and can no longer be edited here.
                        </div>
                      )}
                      {!activeMandiTab?.archived && !mandiShopped && (mandiRows.length > 0 || fpFlowers.length > 0) && (
                        <div className="px-3 py-1.5 rounded-lg text-[10px] text-blue-700 bg-blue-50 border border-blue-100">
                          {anyUnknownRealSpend
                            ? "ℹ️ This function hasn't been shopped for on its own tab yet — the numbers below are just its plan, not counted in the total above (there's already real shopping logged under \"Already logged\"/\"Unmatched\"/\"Archived\" that might cover it). Edit a row here only once real shopping happens specifically for this function."
                            : "ℹ️ Nobody's gone shopping yet — the numbers below are just the plan shown as a starting point. Edit a row once the real mandi purchase happens; until then there's nothing you need to fill in here."}
                        </div>
                      )}
                      <div className="bg-white border border-emerald-100 rounded-lg overflow-hidden text-xs">
                        <div className="px-3 py-2 bg-emerald-50 font-semibold text-emerald-900 flex justify-between"><span>🌸 Floral cost to source</span><span>{fmt(mandiGrandTotal)}</span></div>
                        <div className="">
                          <div className="flex justify-between px-3 py-1.5"><span className="text-gray-600">🌿 Real flowers (mandi) <span className="text-[10px] text-gray-400">— every tab below, combined</span></span><span className="font-medium text-gray-800">{fmt(mandiGrandReal)}</span></div>
                          {/* Artificial flowers & greens are our own stock, not bought: they moved to Inventory blocked (bunches, kg, ₹/kg and
                              by colour) and are not an actual spend any more (owner ask 2026-11-11). */}
                          {(fp.artificial || artificialProj > 0) && <div className="px-3 pb-1.5 text-[10px] text-gray-400">Artificial flowers &amp; greens come from our stock — see Inventory blocked.</div>}
                        </div>
                      </div>
                      {fp.season && fp.season.mult && fp.season.mult !== 1 && <div className="px-3 py-1.5 rounded-lg text-[10px] text-emerald-700 bg-emerald-100/50 border border-emerald-100">📅 {fp.season.label} date — mandi flower prices ×{fp.season.mult} (e.g. a ₹1000 flower bills at ₹{Math.round(1000 * fp.season.mult)})</div>}
                      {/* One tab per function — each has its own projected/real shopping list below.
                          "Already logged" (when present) is pre-existing flat data from before this
                          feature shipped, kept exactly as it was, never auto-split per function. */}
                      {mandiTabs.length > 1 && (
                        <div className="flex flex-wrap gap-1.5 px-0.5">
                          {mandiTabs.map((t) => {
                            const rows = mandiRowsOfTab(t);
                            const tabReal = realTotalOf(rows);
                            const active = t.key === activeMandiTabKey;
                            return (
                              <button key={t.key} onClick={() => { setMandiActiveTab(t.key); setMandiSwap(null); }}
                                className={"px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors " + (active ? "bg-emerald-600 border-emerald-600 text-white" : "bg-white border-emerald-200 text-emerald-800 hover:bg-emerald-50")}>
                                {t.label}{tabReal > 0 && <span className={active ? "opacity-80" : "text-emerald-500"}> · {fmt(tabReal)}</span>}
                              </button>
                            );
                          })}
                        </div>
                      )}
                      {/* Projected vs real mandi — side by side, editable real shopping list */}
                      {/* Projected and Real are two fixed columns (w-28 + w-[264px]) and Real holds
                          qty × ₹/unit × total × delete — ~210px of content that cannot compress
                          (every child below is shrink-0), which left the flower name about 30px
                          on a phone. The comparison only works if the two columns stay aligned,
                          so this scrolls sideways rather than reflows. w-[264px] (240 + the 🔁 swap button) is NOT cosmetic — it's
                          the actual sum of the children's widths; a narrower column here forces
                          the (shrink-0) inputs to overflow past their own box, bleeding left into
                          the Projected column, which is the overlap bug this was fixed for. */}
                      <div className="bg-white border border-emerald-100 rounded-lg overflow-x-auto">
                        <div className="min-w-[544px]">
                        <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-2 bg-emerald-100/60 text-[10px] font-semibold text-emerald-900 uppercase tracking-wide items-center">
                          <span className="flex items-center gap-2">
                            <button type="button" onClick={() => setMandiListOpen(o => !o)} aria-expanded={mandiListOpen}
                              title={mandiListOpen ? "Collapse the flower list" : "Expand the flower list"}
                              className="flex items-center gap-1.5 uppercase font-semibold tracking-wide rounded px-1 -mx-1 py-0.5 hover:bg-emerald-200/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400">
                              <span aria-hidden="true" className={"inline-block text-emerald-700 transition-transform duration-200 motion-reduce:transition-none " + (mandiListOpen ? "rotate-90" : "")}>▸</span>
                              🌸 Flower
                            </button>
                            {seedMandi.length > 0 && <button onClick={resetMandi} title="Undo your edits — restore the system's original mandi plan from Deal Check" className="normal-case text-[10px] font-semibold text-emerald-700 border border-emerald-300 rounded px-1.5 py-0.5 hover:bg-emerald-200/60">↺ Reset to system plan</button>}
                          </span>
                          <span className="text-right w-28">Projected (plan)</span>
                          <span className="text-right w-[264px]">Real shopping</span>
                        </div>
                        {mandiListOpen && <>
                        {/* Column labels for the two editable fields */}
                        <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 pt-1 text-[10px] text-emerald-700/70 uppercase tracking-wide">
                          <span></span><span className="w-28"></span>
                          <span className="flex items-center justify-end gap-1 w-[264px]"><span className="shrink-0 w-12 text-center">qty</span><span className="shrink-0 text-transparent">×</span><span className="shrink-0 w-16 text-center">₹/unit</span><span className="shrink-0 w-16 text-right">total</span><span className="shrink-0 w-5"></span><span className="shrink-0 w-3"></span></span>
                        </div>
                        <div className="px-3 py-1 bg-emerald-50/40 text-[10px] text-emerald-700/80">Real shopping = <b>qty × ₹/unit</b>. Projected = planned units from the recipe × mandi price{fp.season && fp.season.mult && fp.season.mult !== 1 ? ` × ${fp.season.mult} season` : ""}.</div>
                        {mandiRows.length === 0 && fpFlowers.length === 0 ? (
                          <div className="px-3 py-3 text-xs text-gray-400 text-center">No mandi plan captured. Add flowers below, or run Deal Check before marking Sold to auto-capture it.</div>
                        ) : (
                          <div className="">
                            {mandiRows.map((r, i) => {
                              // 🔄 Reuse-transfer row (addReuseTransfer): a flat ₹ value moved to/from
                              // another function, never a flower to shop for - its own simple layout,
                              // no photo/colour/qty/price/swap, and removing it takes BOTH sides with it.
                              if (r.reuse) return (
                                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-1.5 items-center bg-amber-50/40">
                                  <div className="min-w-0 text-xs text-amber-800">
                                    🔄 {r.dir === "in" ? `Reused from ${r.otherLabel || "another function"}` : `Reused to ${r.otherLabel || "another function"}`}
                                  </div>
                                  <div className="text-right w-28 text-xs text-gray-300">—</div>
                                  <div className="flex items-center justify-end gap-1 w-[264px]">
                                    <span className={"shrink-0 text-sm font-semibold " + (r.dir === "in" ? "text-emerald-600" : "text-red-500")}>{r.dir === "in" ? "+" : "−"}{fmt(Number(r.amount) || 0)}</span>
                                    <button onClick={() => removeReuseTransfer(r.pairId, r.otherEventId)} title="Remove this reuse transfer on both functions" className="shrink-0 text-red-300 hover:text-red-500 text-xs ml-1">×</button>
                                  </div>
                                </div>
                              );
                              const lineActual = (Number(r.qty) || 0) * (Number(r.price) || 0);
                              const lineVar = lineActual - (Number(r.projCost) || 0);
                              return (
                                <div key={i} className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-1.5 items-center">
                                  <div className="min-w-0">
                                    {/* Dotted leader (same pattern as the manpower "how" tables) filling
                                        whatever's left of the name to the numbers. ONE flex row holding
                                        the photo, name and the dotted span directly — the previous
                                        version nested the dotted span inside an extra flex-1 wrapper div,
                                        which left it filling only THAT wrapper's shrink-to-fit width
                                        instead of the full row, so the line stopped well short of the
                                        numbers instead of reaching them. */}
                                    <div className="flex items-center gap-2 min-w-0">
                                      {(() => { const photo = mandiPhotoOf(r); return photo && <img src={thumbUrl(photo, 28)} loading="lazy" decoding="async" alt={r.colorVariant?.label || r.name || ""} onClick={() => setZoomImg(photo)} className="w-7 h-7 rounded object-cover border border-gray-200 shrink-0 cursor-zoom-in" title={r.colorVariant?.label || r.name || ""} />; })()}
                                      <span className="text-xs font-medium text-gray-800 truncate">{r.name}</span>
                                      {/* the colour — a button: the dept head can change what colour is bought (colourPickRow) */}
                                      {(shownColourOf(r) || coloursOfFlower(r.name).length > 0) && (
                                        <button type="button" onClick={() => setColourPickRow(colourPickRow === i ? null : i)} aria-expanded={colourPickRow === i}
                                          title={r.colorOverride ? `Changed from ${r.colorOverride.fromLabel || "Deal Check's colour"}${r.colorOverride.by ? ` by ${r.colorOverride.by}` : ""} — click to change` : "Click to change the colour to buy"}
                                          className={"shrink-0 inline-flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] border transition-colors " + (r.colorOverride ? "bg-amber-50 border-amber-300 text-amber-800 hover:bg-amber-100" : "bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100")}>
                                          🎨 {shownColourOf(r)?.label || "pick colour"} <span aria-hidden="true" className="text-[8px] opacity-70">▾</span>
                                        </button>
                                      )}
                                      <span aria-hidden="true" className="flex-1 min-w-2 border-b border-dotted border-gray-300 mb-[3px]" />
                                    </div>
                                    {r.colorOverride && (
                                      <div className="text-[10px] text-amber-700">
                                        🔁 was <span className="line-through">{r.colorOverride.fromLabel || "Deal Check's colour"}</span> → {r.colorOverride.label}{r.colorOverride.by ? <> · changed by {r.colorOverride.by}</> : null}
                                      </div>
                                    )}
                                    {colourPickRow === i && (() => {
                                      const opts = coloursOfFlower(r.name);
                                      const curId = shownColourOf(r)?.variantId;
                                      const pick = (v) => {
                                        const planLabel = r.colorVariant?.label || "";
                                        const label = v.name || v.label || "";
                                        // picking Deal Check's own colour again is the same as going back to it
                                        if (planLabel && label.trim().toLowerCase() === planLabel.trim().toLowerCase()) setMandi(i, "colorOverride", null);
                                        else setMandi(i, "colorOverride", { variantId: v.variantId || null, label, photoUrl: v.photoUrl || null, rate: Number(v.currentPrice) || Number(v.rate) || 0, fromLabel: planLabel, by: authUser?.name || authUser?.username || "", at: Date.now() });
                                        setColourPickRow(null);
                                      };
                                      return (
                                        <div className="mt-1.5 rounded-lg border border-purple-200 bg-white p-2 shadow-sm">
                                          <div className="text-[10px] font-semibold text-purple-700 mb-1.5">Colour to buy for {r.name}{r.colorVariant?.label ? <span className="font-normal text-gray-500"> · Deal Check picked {r.colorVariant.label}</span> : null}</div>
                                          {opts.length === 0
                                            ? <div className="text-[11px] text-gray-400">No colours set for this flower in Flowers → Mandi Prices.</div>
                                            : <div className="flex flex-wrap gap-1.5">
                                                {opts.map((v) => {
                                                  const on = (v.variantId && v.variantId === curId) || (!curId && (v.name || "").trim().toLowerCase() === String(shownColourOf(r)?.label || "").trim().toLowerCase());
                                                  return (
                                                    <button type="button" key={v.variantId || v.name} onClick={() => pick(v)} aria-pressed={on}
                                                      className={"inline-flex items-center gap-1.5 rounded-full border pl-0.5 pr-2 py-0.5 text-[11px] transition-colors " + (on ? "border-purple-500 bg-purple-50 text-purple-800 font-semibold" : "border-gray-200 text-gray-700 hover:border-purple-300")}>
                                                      {v.photoUrl ? <img src={thumbUrl(v.photoUrl, 20)} alt="" className="w-5 h-5 rounded-full object-cover" /> : <span className="w-5 h-5 rounded-full bg-gray-100" />}
                                                      {v.name || v.label}{Number(v.currentPrice) > 0 ? <span className="text-gray-400">₹{Number(v.currentPrice).toLocaleString("en-IN")}</span> : null}
                                                    </button>
                                                  );
                                                })}
                                              </div>}
                                          {r.colorOverride && (
                                            <button type="button" onClick={() => { setMandi(i, "colorOverride", null); setColourPickRow(null); }} className="mt-1.5 text-[11px] text-purple-600 hover:underline">
                                              ↺ Back to Deal Check's colour{r.colorVariant?.label ? ` (${r.colorVariant.label})` : ""}
                                            </button>
                                          )}
                                        </div>
                                      );
                                    })()}
                                    {Array.isArray(r.colorPrefs) && r.colorPrefs.length > 1 && (
                                      <div className="text-[10px] text-gray-400">if not at the mandi: {r.colorPrefs.slice(1).map(p => p.label).join(", ")}</div>
                                    )}
                                    {r.newInPlan && !(Number(r.qty) > 0) && !r.swappedTo && <div className="text-[10px] font-semibold text-blue-600" title="Deal Check's plan has this flower but it was not on this list when shopping started — enter what was bought">🆕 New in the plan — not bought yet</div>}
                                    {r.swappedTo && <div className="text-[10px] font-semibold text-amber-700">🔁 Not in the mandi — swapped with {r.swappedTo}{r.swapNote ? ` · ${r.swapNote}` : ""}</div>}
                                    {r.swapFor && <div className="text-[10px] font-semibold text-amber-700">🔁 Bought instead of {r.swapFor}{r.swapNote ? ` · ${r.swapNote}` : ""}</div>}
                                    {r.projQty > 0 && (() => {
                                      // How the planned quantity builds up - Deal Check's own per-arrangement figures (floralDetail), in the flower's mandi unit.
                                      const how = mandiHow(floralHowDetail, r.name);
                                      const open = how && mandiHowOpen === r.name;
                                      return (
                                        <>
                                          <div className="text-[10px] text-gray-400 flex items-center gap-1.5">{r.projQty} {r.unit} planned
                                            {how && <button onClick={() => setMandiHowOpen(open ? null : r.name)} className="text-[10px] font-semibold text-blue-500 hover:text-blue-700 border border-blue-200 rounded px-1 leading-tight" title="How this quantity builds up">{open ? "▾" : "▸"} how</button>}
                                          </div>
                                          {open && (
                                            <div className="mt-1 bg-gray-50 border rounded-lg p-2 text-[10px] text-gray-600 space-y-1.5">
                                              {how.groups.map((g, gi) => (
                                                <div key={gi}>
                                                  {how.groups.length > 1 && <div className="font-semibold text-gray-700">{g.label}</div>}
                                                  {g.rows.map((c, ci) => (
                                                    <div key={ci} className="flex justify-between gap-3 py-0.5">
                                                      <span className="min-w-0">{c.el}{c.zone && <span className="text-gray-400"> · {c.zone}</span>}{c.size && <span className="text-gray-400"> · {c.size}</span>}</span>
                                                      <span className="shrink-0 tabular-nums">×{c.elQty} × {c.per}{c.realFrac < 1 ? ` × ${Math.round(c.realFrac * 100)}% real` : ""} = <b className="text-gray-900">{c.qty} {g.unit}</b></span>
                                                    </div>
                                                  ))}
                                                  {how.groups.length > 1 && <div className="text-right text-gray-500">{g.label}: <b className="text-gray-900">{g.need} {g.unit}</b></div>}
                                                </div>
                                              ))}
                                              <div className="pt-1 border-t border-gray-200 text-right">Exact need <b className="text-gray-900">{how.need} {how.unit}</b> → planned as <b className="text-gray-900">{r.projQty} whole {how.unit}{r.projQty === 1 ? "" : "s"}</b></div>
                                            </div>
                                          )}
                                        </>
                                      );
                                    })()}
                                  </div>
                                  <div className="text-right w-28 text-xs text-gray-400">{r.projCost > 0 ? fmt(r.projCost) : <span className="text-amber-500">extra</span>}</div>
                                  <div className="flex items-center justify-end gap-1 w-[264px]">
                                    {/* 0 against a planned flower = not in the mandi → ask what was bought
                                        instead. On blur, not on change: clearing the box to type a new
                                        number passes through empty and must not pop a dialog. */}
                                    <input type="number" min="0" value={r.qty} onChange={e => setMandi(i, "qty", e.target.value)}
                                      onBlur={e => { if ((Number(e.target.value) || 0) === 0 && Number(r.projQty) > 0 && !r.swappedTo && !r.swapFor) openMandiSwap(i); }}
                                      className="shrink-0 w-12 border rounded px-1.5 py-1 text-xs text-center" title="qty" />
                                    <span className="shrink-0 text-[10px] text-gray-300">×</span>
                                    <input type="number" min="0" value={r.price} onChange={e => setMandi(i, "price", e.target.value)} className="shrink-0 w-16 border rounded px-1.5 py-1 text-xs text-center" title="₹/unit" />
                                    <span className={"shrink-0 w-16 text-right text-xs font-semibold " + (lineVar > 0 ? "text-red-500" : lineVar < 0 ? "text-emerald-600" : "text-gray-700")}>{fmt(lineActual)}</span>
                                    {r.swapFor ? <span className="shrink-0 w-5" /> : (
                                      <button onClick={() => openMandiSwap(i)} title={r.swappedTo ? `Swapped with ${r.swappedTo} — click to change or remove` : "Not available in the mandi? Swap it with another flower"}
                                        className={"shrink-0 w-5 text-xs rounded " + (r.swappedTo ? "bg-amber-100 text-amber-700" : "text-gray-300 hover:text-amber-600")}>🔁</button>
                                    )}
                                    <button onClick={() => delMandi(i)} className="shrink-0 text-red-300 hover:text-red-500 text-xs">×</button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                        </>}
                        {/* Artificial flowers/greens is NOT shown again here — it's already its own
                            line in the "Floral cost to source" summary card above. This real-shopping
                            list is scoped to real mandi purchases only, and so is its own Total row
                            (mandiActualReal) — it must match the sum of the rows actually on screen. */}
                        {/* Totals row */}
                        <div className="grid grid-cols-[1fr_auto_auto] gap-2 px-3 py-2 bg-emerald-50 items-center">
                          <span className="text-xs font-bold text-emerald-900">Total</span>
                          <span className="text-right w-28 text-xs font-semibold text-gray-500">{fmt(projectedTotal)}</span>
                          <span className="text-right w-[264px] text-sm font-bold text-emerald-800 pr-6">{fmt(mandiActualReal)}</span>
                        </div>
                        </div>
                      </div>
                      {/* flowers this function takes over from the one before it: not in the list above because they are not bought again */}
                      {Array.isArray(activeMandiTab?.carried) && activeMandiTab.carried.length > 0 && (
                        <div className="px-3 py-2 rounded-lg bg-amber-50 border border-amber-100 text-xs text-amber-900">
                          <span className="font-semibold">From {activeMandiTab.carriedFrom || "the earlier function"} (not bought again):</span>{" "}
                          {activeMandiTab.carried.map((c) => `${c.name} ${c.qty} ${c.unit || ""}`.trim()).join(" · ")}
                        </div>
                      )}
                      {/* Add a flower with autocomplete from the Mandi Prices tab */}
                      <div className="relative">
                        <input value={mandiQuery} onChange={e => setMandiQuery(e.target.value)} placeholder="➕ Add flower — type e.g. 'mu' for Muraya (from Mandi Prices)" className="w-full border border-emerald-200 rounded-lg px-3 py-2 text-sm" />
                        {mandiSuggest.length > 0 && (
                          <div className="absolute z-20 left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg max-h-56 overflow-y-auto">
                            {mandiSuggest.map(f => (
                              <button key={f.id} onClick={() => addMandi(f)} className="w-full flex items-center justify-between px-3 py-2 text-sm hover:bg-emerald-50 text-left">
                                <span className="font-medium text-gray-800">{f.name} <span className="text-[10px] text-gray-400">{f.flowerCat} · {f.unit}</span></span>
                                <span className="text-xs font-semibold text-emerald-700">{fmt(f.currentPrice)}/{f.unit}</span>
                              </button>
                            ))}
                          </div>
                        )}
                        {mandiQuery.trim() && mandiSuggest.length === 0 && <div className="absolute z-20 left-0 right-0 mt-1 bg-white border rounded-lg shadow-lg px-3 py-2 text-xs text-gray-400">No match in Mandi Prices. <button onClick={() => addMandi({ name: mandiQuery.trim(), unit: "bundle", currentPrice: 0 })} className="text-emerald-600 font-medium">Add "{mandiQuery.trim()}" anyway</button></div>}
                      </div>
                      {/* 🔄 Reuse flowers already bought for another function — this same deal, or any
                          other client's deal entirely (owner ask, 2026-11-22/23, widened 2026-11-23:
                          "i can take flower reuse from client A function and add it to client B deal")
                          - a rupee value, not a flower: moves real spend from the source function's
                          own tab to this one, so each function's actual cost says what it actually
                          got, not just where the money was first spent. Only offered on a genuine
                          live function tab (not "Already logged"/Unmatched/Archived) - a flat/legacy
                          tab has no stable fnIdx of its own to attribute either side to. */}
                      {activeMandiTab?.fnIdx != null && !activeMandiTab.orphaned && !activeMandiTab.archived && (() => {
                        const sameDealFnOptions = mandiTabs.filter(t => t.fnIdx != null && !t.orphaned && !t.archived && t.key !== activeMandiTabKey).map(t => ({ fnIdx: t.fnIdx, label: t.label }));
                        // Only deals with a function in the 2 days up to THIS function's date - or, with something typed in the search,
                        // every deal that matches (lib/ims/flowerReuseSources, owner ask 2026-12-03)
                        const reuseRefDate = (fp?.byFn || []).find(e => e.fnIdx === activeMandiTab.fnIdx)?.fnDate || eventDate(sel);
                        const otherDealEvents = reuseSourceDeals({ eventOrders, selId: sel.id, refDate: reuseRefDate, query: reuseQuery, keepId: reusePicker.fromEventId });
                        const sourceEvents = [
                          ...(sameDealFnOptions.length ? [{ id: sel.id, label: "This deal — other functions" }] : []),
                          ...otherDealEvents,
                        ];
                        const fnOptions = !reusePicker.fromEventId ? [] : reusePicker.fromEventId === sel.id ? sameDealFnOptions : (() => {
                          const ev = (eventOrders || []).find(e => e.id === reusePicker.fromEventId);
                          return (Array.isArray(ev?.floralPlan?.byFn) ? ev.floralPlan.byFn : []).map(e => ({ fnIdx: e.fnIdx, label: e.fnLabel + (e.fnVenue ? ` · ${e.fnVenue}` : "") + (e.fnDate ? ` · ${e.fnDate}` : "") }));
                        })();
                        // A cross-deal source's own Actuals may be locked even though THIS event's
                        // fieldset (which gates this whole picker) only reflects sel's own lock -
                        // addReuseTransfer already refuses that write silently; surface it here too,
                        // rather than a "+ Add" that visibly does nothing (2026-11-23 review finding).
                        const fromEventLocked = reusePicker.fromEventId && reusePicker.fromEventId !== sel.id
                          ? actualsLockState((eventOrders || []).find(e => e.id === reusePicker.fromEventId), settings, Date.now()).locked
                          : false;
                        const canAdd = reusePicker.fromEventId && reusePicker.fromFnIdx !== "" && Number(reusePicker.amount) > 0 && !fromEventLocked;
                        return (
                          <div className="rounded-lg ring-1 ring-dashed ring-amber-300 bg-amber-50/40 p-2.5 space-y-2">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-amber-700">🔄 Reuse flowers from another function</div>
                            <div className="relative">
                              <span aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-xs text-amber-600">🔍</span>
                              <input type="search" value={reuseQuery} onChange={e => setReuseQuery(e.target.value)} aria-label="Search any deal"
                                placeholder="Search any deal — client name, date (14 dec), venue…"
                                className="h-8 w-full rounded-lg bg-white ring-1 ring-amber-200 pl-8 pr-2 text-xs placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-amber-400" />
                            </div>
                            <div className="text-[10px] text-amber-800">{reuseQuery.trim()
                              ? (otherDealEvents.length ? `${otherDealEvents.length} deal${otherDealEvents.length === 1 ? "" : "s"} match — pick below` : "No deal matches that search")
                              : `Showing deals from ${reuseRefDate ? "the 2 days up to " + reuseRefDate : "the last 2 days"} — search to find an older one`}</div>
                            <div className="flex flex-wrap items-center gap-2">
                              <select value={reusePicker.fromEventId} onChange={e => setReusePicker(p => ({ ...p, fromEventId: e.target.value, fromFnIdx: "" }))}
                                className="h-8 min-w-[160px] flex-1 rounded-lg bg-white ring-1 ring-amber-200 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400">
                                <option value="">{sourceEvents.length ? "From which deal…" : "No deal in the last 2 days — search above"}</option>
                                {sourceEvents.map(e => <option key={e.id} value={e.id}>{e.label}</option>)}
                              </select>
                              <select value={reusePicker.fromFnIdx} onChange={e => setReusePicker(p => ({ ...p, fromFnIdx: e.target.value }))} disabled={!reusePicker.fromEventId}
                                className="h-8 min-w-[160px] flex-1 rounded-lg bg-white ring-1 ring-amber-200 px-2 text-xs focus:outline-none focus:ring-2 focus:ring-amber-400 disabled:opacity-50">
                                <option value="">From which function…</option>
                                {fnOptions.map(t => <option key={t.fnIdx} value={t.fnIdx}>{t.label}</option>)}
                              </select>
                              <span className="text-[11px] text-amber-700">₹</span>
                              <input type="number" min="1" value={reusePicker.amount} onChange={e => setReusePicker(p => ({ ...p, amount: e.target.value }))} placeholder="value" aria-label="Reused flower value"
                                className="h-8 w-24 rounded-lg bg-white ring-1 ring-amber-200 px-2 text-xs text-center focus:outline-none focus:ring-2 focus:ring-amber-400" />
                              <button onClick={() => { if (canAdd) { addReuseTransfer(reusePicker.fromEventId, reusePicker.fromFnIdx, reusePicker.amount); setReusePicker({ fromEventId: "", fromFnIdx: "", amount: "" }); setReuseQuery(""); } }}
                                disabled={!canAdd}
                                className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold">+ Add</button>
                            </div>
                            {fromEventLocked && <div className="text-[10px] text-red-600">That deal's Actuals are locked (past event, no reopen) — ask an admin to reopen it before reusing from this function.</div>}
                          </div>
                        );
                      })()}
                      {mandiActualReal > 0 && projectedTotal > 0 && (
                        <div className={"text-xs font-semibold " + (variance > 0 ? "text-red-600" : "text-emerald-700")}>
                          {variance > 0 ? "▲ Over" : variance < 0 ? "▼ Under" : "On"} plan by {fmt(Math.abs(variance))} (this tab) — salesperson's P&L uses the combined real {fmt(mandiGrandReal)}.
                        </div>
                      )}
                    </div>
                  );
                })()}
                {opsExpenses.length > 0 && (
                  <>
                    <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 pt-1">Synced from Ops</div>
                    {opsMandiTotal > 0 && <div className="text-xs text-gray-500">Mandi spend is taken from Ops ({fmt(opsMandiTotal)}). The mandi list is not added to Actuals again.</div>}
                    {/* Casual Labour bills are listed under the Manpower plan (owner 2026-12-27); one line here keeps this list adding up to Actual cost */}
                    {opsCasualTotal > 0 && (
                      <button type="button" onClick={() => setModal("mp")}
                        className="w-full text-left bg-indigo-50/70 hover:bg-indigo-100/70 rounded-lg px-3 py-2 flex items-center justify-between gap-2 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                        <span className="min-w-0 flex flex-col gap-0.5">
                          <span className="text-[11px] font-semibold text-indigo-700">👷 Casual labour · {opsCasual.length} bill{opsCasual.length === 1 ? "" : "s"}</span>
                          <span className="text-xs text-gray-500">Listed under Manpower plan ›</span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-800">{fmt(opsCasualTotal)}</span>
                      </button>
                    )}
                    {opsOtherExpenses.map((ex, i) => (
                      <div key={"ops" + i} className="bg-blue-50/60 rounded-lg px-3 py-2 flex flex-col gap-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="shrink-0 max-w-[70%] truncate text-[11px] font-semibold text-blue-700 bg-blue-100 rounded px-2 py-0.5" title={ex.category || ""}>{ex.category || "Expense"}</span>
                          <span className="shrink-0 text-sm font-semibold tabular-nums text-gray-800">{fmt(Number(ex.amount) || 0)}</span>
                        </div>
                        {ex.remarks && <div className="text-sm text-gray-700 truncate" title={ex.remarks}>{ex.remarks}</div>}
                        <div className="text-xs text-gray-400">{ex.date || ""}{ex.loggedBy ? ` · ${ex.loggedBy}` : ""}{ex.loggedDept && ex.loggedDept !== dept ? ` · logged under ${ex.loggedDept}` : ""}</div>
                        <ReceiptFiles files={receiptFilesOf(ex)} />
                      </div>
                    ))}
                  </>
                )}
                {expenses.length > 0 && (
                  <div className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 pt-1">On-site expenses (manual)</div>
                )}
                {expenses.map((ex, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <input value={ex.label} onChange={e => setExpense(i, "label", e.target.value)} placeholder="What was it for?" className="min-w-0 flex-1 h-9 rounded-lg bg-white ring-1 ring-gray-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <input type="number" min="0" value={ex.amount} onChange={e => setExpense(i, "amount", e.target.value)} placeholder="₹ 0" className="shrink-0 w-24 h-9 rounded-lg bg-white ring-1 ring-gray-200 px-3 text-sm text-right font-semibold tabular-nums placeholder:font-normal focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <button onClick={() => delExpense(i)} aria-label="Remove expense" title="Remove"
                      className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 transition-colors">
                      <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                    </button>
                  </div>
                ))}
                {/* A real button, full width, rather than a line of green link text: it is the
                    one action on the card when nothing has been logged yet. */}
                <button onClick={addExpense} className="w-full h-9 inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-gray-300 text-xs font-semibold text-gray-600 hover:text-gray-900 hover:bg-gray-50 transition-colors">
                  <span aria-hidden="true" className="text-sm leading-none">+</span> Add on-site expense
                </button>
              </div>
              </fieldset>
            </div>

            {/* Loading / dispatch — cross-check inventory + essentials while loading the truck.
                Opens under the Truck planning tile; the dismantle plan has its own tile. */}
            {/* ── TRUCKS & RETURN: GOING | RETURN ── one tile, two blocks (owner ask 2026-11-25): the loading block and the
                dismantle block each stay exactly as they were; this switch sits above whichever of the two is open */}
            {/* 📜 Challan History sits beside them (owner ask 2026-12-02): this event's trips, each challan downloadable right here */}
            {/* Other clients at this venue the same day (owner ask 2026-12-12): one tab per event, so each one's goods go on the
                shared trucks in turn - the tab open is the event whose list you load */}
            {(modal === "truck" || modal === "dism" || modal === "challans") && venueGroupMulti && (
              <div className="rounded-lg bg-indigo-50/70 ring-1 ring-indigo-100 px-2.5 py-2">
                <div className="text-[11px] font-semibold text-indigo-900">
                  {`${new Set(venueGroup.map(g => g.eo.id)).size} events at ${venueGroupName(settings, venueGroup[0]?.fn?.venue || venueGroup[0]?.eo?.venue) || "this venue"} on ${new Date(shareDay + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}`}
                  <span className="font-normal text-indigo-700">{" — load each one's goods from its tab; a truck can carry all of them."}</span>
                </div>
                <div role="tablist" aria-label="Events at this venue" className="mt-1.5 flex gap-1.5 overflow-x-auto sm:flex-wrap">
                  {venueGroup.map((g) => {
                    const on = g.eo.id === sel?.id && g.fi === shareFi;
                    return (
                      <button key={g.eo.id + ":" + g.fi} type="button" role="tab" aria-selected={on} onClick={() => openVenueGroupEvent(g)}
                        className={"shrink-0 min-h-8 text-[11px] font-semibold px-2.5 py-1 rounded-full border text-left whitespace-nowrap transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 " + (on ? "bg-indigo-600 text-white border-transparent" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>
                        {g.eo.clientName || "Event"}
                        <span className={on ? "text-indigo-100 font-normal" : "text-gray-500 font-normal"}>{" · "}{[g.fn?.type, g.fn?.venue || g.eo.venue].filter(Boolean).join(" · ")}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
            {(modal === "truck" || modal === "dism" || modal === "challans") && (
              <div role="tablist" aria-label="Trucks, dismantle and challans" className="inline-flex max-w-full overflow-x-auto p-1 rounded-lg bg-gray-100 text-xs font-semibold">
                {[["truck", "🚚", "Going", "Going · Loading & dispatch"], ...(SHOW_DISMANTLE_IN_PLANNING && dismantleItems.length > 0 ? [["dism", "🔁", "Dismantle", "Dismantle · Routing"]] : []), ["challans", "📜", "Challans", "Challan History"]].map(([k, ic, short, label]) => (
                  <button key={k} type="button" role="tab" aria-selected={modal === k} onClick={() => setModal(k)}
                    className={"px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 whitespace-nowrap transition-colors " + (modal === k ? "bg-white shadow-[0_1px_2px_rgba(16,24,40,0.12)] text-gray-900" : "text-gray-500 hover:text-gray-800")}>
                    {/* phone: the short word; from sm the block's full name */}
                    <span aria-hidden="true">{ic}</span><span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span>
                  </button>
                ))}
              </div>
            )}
            <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("truck")}>
              {/* Same header shape as the other blocks: icon tile, title, primary action at the
                  right end, a one-line caption under it with the secondary action beside it. */}
              <div className="px-3 sm:px-4 py-3 bg-gray-50">
                <div className="flex items-center gap-3">
                  <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🚚</span>
                  <div className="min-w-0 flex-1 text-[15px] font-semibold text-gray-900">Loading &amp; dispatch</div>
                  <button onClick={addTruck} className="shrink-0 h-8 inline-flex items-center gap-1 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-3 rounded-lg transition-colors">
                    <span aria-hidden="true" className="text-sm leading-none">+</span> Add truck
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-3">
                  <span className="text-xs text-gray-500">Trucks are shared by every department on this event — every challan lists everything on the truck.</span>
                  <button onClick={() => setShowFleet(v => !v)} aria-expanded={showFleet}
                    className={"shrink-0 text-xs font-semibold transition-colors " + (showFleet ? "text-gray-900" : "text-blue-600 hover:text-blue-800")}>
                    {showFleet ? "Done" : "Manage fleet"}
                  </button>
                </div>
                {/* Loading for one venue (owner ask 2026-12-10): the calendar date that opened this booking is picked; every
                    other date / venue of it is a chip of its own. Shown only for a booking with more than one. */}
                {(loadStopsAll.length > 1 || loadStop) && (
                  <div className="mt-2.5 flex items-center gap-1.5 flex-wrap" role="group" aria-label="Loading for which function">
                    <span className="text-[11px] font-semibold text-gray-500">{"Loading for:"}</span>
                    {loadStop ? loadStop.fis.map((fi) => {
                      // opened for one venue: one chip per function there (Mehendi, Haldi), never another venue's
                      const f = mpFns[fi] || {};
                      const d = String(f.date || "").slice(0, 10);
                      const day = d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "";
                      const on = loadFn === fi;
                      return (
                        <button key={fi} type="button" aria-pressed={on}
                          onClick={() => setLoadStopPick({ eventId: sel?.id, key: loadStop.key, fi })}
                          className={"min-h-8 text-[11px] font-semibold px-2.5 py-1 rounded-full border text-left transition-colors " + (on ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>
                          {[venueWithParent(settings, f.venue || sel?.venue || ""), day].filter(Boolean).join(" · ")}<span className={on ? "text-blue-100 font-normal" : "text-gray-500 font-normal"}>{" · "}{f.type || `Function ${fi + 1}`}</span>
                        </button>
                      );
                    }) : [null, ...loadStopsAll].map((st) => {
                      const on = !st;
                      const days = st ? st.dates.map((d) => new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })).join(", ") : "";
                      return (
                        <button key={st ? st.key : "all"} type="button" aria-pressed={on}
                          onClick={() => setLoadStopPick({ eventId: sel?.id, key: st ? st.key : null, fi: st ? st.fis[0] : (loadStopPick?.eventId === sel?.id ? loadStopPick?.fi ?? null : null) })}
                          className={"min-h-8 text-[11px] font-semibold px-2.5 py-1 rounded-full border text-left transition-colors " + (on ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50")}>
                          {st ? <>{[venueWithParent(settings, st.venue || sel?.venue || ""), days].filter(Boolean).join(" · ") || "No venue"}<span className="text-gray-500 font-normal">{" · "}{st.fis.map((fi) => mpFns[fi]?.type || `Function ${fi + 1}`).join(", ")}</span></> : "All venues"}
                        </button>
                      );
                    })}
                  </div>
                )}
                {loadStop && otherStopTrucks > 0 && (
                  <div className="mt-1.5 text-[11px] text-gray-500">
                    {otherStopTrucks === 1 ? "1 truck going to another function is not shown here." : <><b>{otherStopTrucks}</b> {"trucks going to other functions are not shown here."}</>}
                  </div>
                )}
                {/* other clients' trucks loading at this venue today - load this event's goods on one of them (owner ask 2026-12-12) */}
                {joinable.length > 0 && (
                  <div className="mt-2.5 rounded-lg bg-indigo-50/70 ring-1 ring-indigo-100 px-3 py-2">
                    <div className="text-[11px] font-semibold text-indigo-900">{"Trucks loading for the other events here"}</div>
                    <div className="mt-1.5 flex flex-col gap-1.5">
                      {joinable.map((j) => {
                        const fill = [j.trip, ...sharedPartners(eventOrders, j.eo.id, j.trip.shareId).map(p => p.trip)].reduce((s, tr) => s + (Number(tr.fill) || 0), 0);
                        const others = sharedPartners(eventOrders, j.eo.id, j.trip.shareId).map(p => p.eo.clientName).filter(n => n && n !== sel?.clientName);
                        return (
                          <div key={j.eo.id + j.truck.id} className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                            <div className="min-w-[12rem] flex-1 text-xs text-gray-800">
                              <b>{j.truck.vehicle}</b>{j.truck.driver ? ` · ${j.truck.driver}` : ""}
                              <span className="text-gray-500">{` · ${[j.eo.clientName, ...others].filter(Boolean).join(", ")}`}{fill > 0 ? ` · ${Math.round(fill * 100)}% full` : ""}</span>
                            </div>
                            <button type="button" onClick={() => joinRun(j)} disabled={!canEditPlanning || onsiteOnly}
                              className="shrink-0 h-8 px-3 rounded-lg text-xs font-semibold bg-white ring-1 ring-indigo-200 text-indigo-700 hover:bg-indigo-100 disabled:opacity-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
                              {`Load ${sel?.clientName || "this event"}'s items on it`}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                {/* "+ Add truck" refused: a truck's vehicle / driver / phone are not in yet (no way past it), or a loading truck
                    still has room (say which, and let them add anyway) */}
                {truckSpaceHint && (
                  <div role="status" className="ui-reveal-in mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg bg-amber-50 ring-1 ring-amber-300 px-3 py-2">
                    <span aria-hidden="true" className="text-base leading-none">⚠️</span>
                    <div className="min-w-[13rem] flex-1 text-xs text-amber-900">
                      {truckSpaceHint.empty
                        // nothing on it yet: its vehicle can still be changed - say so, rather than only "fill it" (owner report 2026-12-04)
                        ? <><b>{`Truck ${truckSpaceHint.no}`} {"is still empty"}</b>{" — "}{"load it, or change its vehicle if a different truck is going."}</>
                        : <><b>{`Truck ${truckSpaceHint.no}`} {"still has space"}</b>{` (~${truckSpaceHint.freePct}%)`}{" — "}{"fill it before adding another truck."}</>}
                    </div>
                    <div className="flex items-center gap-2">
                      <button onClick={() => { setTruckSpaceHint(null); truckRefs.current[truckSpaceHint.id]?.scrollIntoView({ behavior: "smooth", block: "center" }); }}
                        className="h-7 px-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold transition-colors">{truckSpaceHint.empty ? "Change its vehicle" : "Fill this truck"}</button>
                      <button onClick={addTruckNow}
                        className="h-7 px-2.5 rounded-lg bg-white ring-1 ring-amber-300 hover:bg-amber-100 text-amber-800 text-xs font-semibold transition-colors">Add new truck anyway</button>
                    </div>
                  </div>
                )}
              </div>
              {showFleet && (
                <div className="px-3 sm:px-4 py-3 bg-gray-50 border-t border-gray-100 space-y-2.5">
                  <div>
                    <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-500">Own fleet</div>
                    <div className="mt-0.5 text-[11px] text-gray-400">Shared across departments.</div>
                  </div>
                  {fleet.length > 0 && (
                    <div className="rounded-lg bg-white ring-1 ring-gray-200 divide-y divide-gray-100">
                      {fleet.map(f => editFleetId === f.id ? (
                        <div key={f.id} className="px-3 py-2.5 space-y-2">
                          <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_0.7fr] gap-2">
                            <input autoFocus value={editVeh.vehicle} onChange={e => setEditVeh(v => ({ ...v, vehicle: e.target.value }))} placeholder="Vehicle no." className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                            <input value={editVeh.driver} onChange={e => setEditVeh(v => ({ ...v, driver: e.target.value }))} placeholder="Driver name" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                            <input value={editVeh.phone} onChange={e => setEditVeh(v => ({ ...v, phone: phone10(e.target.value) }))} inputMode="numeric" maxLength={10} placeholder="Phone (10 digits)" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                            <input value={editVeh.size} onChange={e => setEditVeh(v => ({ ...v, size: truckSizeFt(e.target.value) }))} inputMode="numeric" maxLength={2} placeholder="Size (ft)" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                          </div>
                          <div className="flex items-center justify-end gap-2">
                            <button onClick={cancelEditFleet} className="h-8 px-3 rounded-lg bg-white ring-1 ring-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors">Cancel</button>
                            <button onClick={saveEditFleet} disabled={!editVeh.vehicle.trim()} className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-blue-600 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors">Save</button>
                          </div>
                        </div>
                      ) : (
                        <div key={f.id} className="flex items-center gap-3 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-semibold text-gray-800 truncate">{f.vehicle}</div>
                            <div className="text-[11px] text-gray-500 truncate">{f.driver || "—"}{f.phone ? ` · ${f.phone}` : ""}{f.size ? ` · ${f.size} ft` : ""}</div>
                          </div>
                          <button onClick={() => startEditFleet(f)} aria-label={`Edit ${f.vehicle}`} title="Edit"
                            className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-blue-600 hover:bg-blue-50 transition-colors">
                            <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M11 2.5 L13.5 5 L5 13.5 L2 14 L2.5 11 Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" strokeLinecap="round" /></svg>
                          </button>
                          <button onClick={() => delFleet(f.id)} aria-label={`Remove ${f.vehicle}`} title="Remove"
                            className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 transition-colors">
                            <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_1fr_0.7fr_auto] gap-2">
                    <input value={newVeh.vehicle} onChange={e => setNewVeh(v => ({ ...v, vehicle: e.target.value }))} placeholder="Vehicle no." className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <input value={newVeh.driver} onChange={e => setNewVeh(v => ({ ...v, driver: e.target.value }))} placeholder="Driver name" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <input value={newVeh.phone} onChange={e => setNewVeh(v => ({ ...v, phone: phone10(e.target.value) }))} inputMode="numeric" maxLength={10} placeholder="Phone (10 digits)" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <input value={newVeh.size} onChange={e => setNewVeh(v => ({ ...v, size: truckSizeFt(e.target.value) }))} inputMode="numeric" maxLength={2} placeholder="Size (ft)" className="h-9 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />
                    <button onClick={addFleet} className="h-9 bg-gray-900 hover:bg-black text-white px-3 rounded-lg text-xs font-semibold transition-colors">Add vehicle</button>
                  </div>
                </div>
              )}
              {/* ── NEW TRUCK (a draft until saved) ── vehicle no., driver and phone first; "Save truck" registers it */}
              {truckDrafts.map((truckDraft) => {
                const dk = truckDraft.key;
                const miss = truckMissingOf(truckDraft);
                // vehicles already a truck on this event, or already picked in ANOTHER open form, can't be picked here
                const onEvent = new Set([...eventTruckList.map(t => t.vehicle), ...truckDrafts.filter(x => x.key !== dk).map(x => x.vehicle)].map(v => String(v || "").trim().toLowerCase()).filter(Boolean));
                // trucks on this event with a trip still loading: no next trip until it is dispatched (owner ask 2026-12-05) - their chip says so
                const loadingVehicles = new Set(eventTruckList.filter(t => truckStillLoading(t)).map(t => String(t.vehicle || "").trim().toLowerCase()).filter(Boolean));
                const inOtherDraft = new Set(truckDrafts.filter(x => x.key !== dk).map(x => String(x.vehicle || "").trim().toLowerCase()).filter(Boolean));
                // a fleet vehicle that is already a truck on this event: tapping it starts that truck's next trip (owner ask
                // 2026-12-03: "jo truck disable dikhara hai inpe click krunga toh trip 2 add ho jayegi") instead of a dead chip
                const tripOnTruck = (f) => {
                  const v = String(f.vehicle || "").trim().toLowerCase();
                  const t = eventTruckList.find(x => String(x.vehicle || "").trim().toLowerCase() === v);
                  if (!t) return;
                  const no = truckNumById.get(t.id);
                  if (truckMissing(t).length) { // addTrip refuses a truck without its driver - say so, don't drop the form for nothing
                    confirm({ title: `Truck ${no} needs its ${truckMissing(t).join(" and ").toLowerCase()} first`, body: `Fill it on Truck ${no}, then use "+ Add trip" there.`, confirmLabel: `Open Truck ${no}`, danger: false })
                      .then(ok => { if (ok) setOpenTruck(t.id); });
                    return;
                  }
                  const nextNo = (Array.isArray(t.trips) && t.trips.length ? t.trips.length : 1) + 1;
                  if (truckStillLoading(t)) { // its next trip only once this one is dispatched (owner ask 2026-12-05)
                    confirm({ title: `${f.vehicle} is Truck ${no}`, body: `Trip ${nextNo - 1} on it is still loading. Load on it, or mark it Dispatched first and then add Trip ${nextNo}.`, confirmLabel: `Open Truck ${no}`, danger: false })
                      .then(ok => { if (!ok) return; dropDraft(dk); setOpenTruck(t.id); });
                    return;
                  }
                  confirm({ title: `${f.vehicle} is Truck ${no}`, body: `Start Trip ${nextNo} on Truck ${no} for this load?`, confirmLabel: `Start Trip ${nextNo}`, danger: false })
                    .then(ok => { if (!ok) return; dropDraft(dk); addTrip(t.id); setOpenTruck(t.id); });
                };
                return (
                  <div key={dk} ref={el => { draftRefs.current[dk] = el; }} className={"ui-reveal-in mx-3 sm:mx-4 mt-3 rounded-xl ring-2 p-3 space-y-2.5 scroll-mt-4 transition-[background-color,box-shadow] duration-500 " + (draftFlash === dk ? "ring-blue-500 bg-blue-100/70 shadow-[0_0_0_5px_rgba(59,130,246,0.25)]" : "ring-blue-300 bg-blue-50/40")}>
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className="shrink-0 text-sm font-semibold text-gray-900">New truck</span>
                      <span className="text-[11px] text-gray-500">saved once vehicle no. and driver are filled</span>
                      {/* "+ Add truck" pressed while this one is still missing details */}
                      {draftNeed === dk && miss.length > 0 && <span className="text-[11px] font-semibold text-red-700">{"Fill this truck's details first, then add the next one."}</span>}
                    </div>
                    {eventTrucks.length > 0 && (
                      <div>
                        <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Pick from fleet</div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          {eventTrucks.map(f => {
                            const on = truckDraft.vehicle === f.vehicle && truckDraft.driver === f.driver;
                            const vKey = String(f.vehicle || "").trim().toLowerCase();
                            const used = !on && onEvent.has(vKey); // already a truck / in another form: one vehicle, one truck
                            const blocked = used && inOtherDraft.has(vKey); // picked in another new-truck form: nothing to do here
                            const nextTrip = used && !blocked; // already a truck on this event: a tap adds its next trip
                            const stillLoading = nextTrip && loadingVehicles.has(vKey); // ... once its loading trip is dispatched; till then a tap opens it
                            return (
                              <button key={f.id} type="button" disabled={blocked} title={blocked ? "Already picked in another new truck" : stillLoading ? "Still loading on this event — dispatch its trip first, then add the next" : nextTrip ? "Already a truck on this event — tap to start its next trip" : undefined}
                                onClick={() => (nextTrip ? tripOnTruck(f) : setTruckDraftField(dk, { vehicle: f.vehicle || "", driver: f.driver || "", phone: String(f.phone || "").replace(/\D/g, "").slice(0, 10) }))} aria-pressed={on}
                                className={"text-left px-2.5 py-1.5 rounded-lg ring-1 transition-colors disabled:opacity-40 disabled:cursor-not-allowed " + (on ? "bg-blue-50 ring-blue-300" : nextTrip ? "bg-gray-50 ring-gray-300 hover:bg-amber-50 hover:ring-amber-300" : "bg-white ring-gray-200 hover:bg-gray-50")}>
                                <span className={"block text-[11px] font-semibold tabular-nums " + (on ? "text-blue-700" : nextTrip ? "text-gray-500" : "text-gray-800")}>{f.vehicle || f.driver}</span>
                                {f.vehicle && f.driver && <span className={"block text-[10px] " + (on ? "capitalize text-blue-600" : stillLoading ? "font-semibold text-blue-700" : nextTrip ? "font-semibold text-amber-700" : blocked ? "text-gray-500" : "capitalize text-gray-500")}>{stillLoading ? "Loading" : nextTrip ? "+ Add trip" : blocked ? "in another form" : String(f.driver).toLowerCase()}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {TRUCK_DETAIL_FIELDS.map(([l, k]) => {
                        const m = miss.includes(l);
                        return (
                          <div key={k} className={k === "senderPhone" ? "col-span-2 sm:col-span-1" : ""}>
                            <label className={"block text-[10px] font-semibold uppercase tracking-[0.06em] " + (m ? "text-red-600" : "text-gray-400")}>{l}{m && " *"}</label>
                            <input value={truckDraft[k] || ""}
                              onChange={e => { const v = TRUCK_PHONE_KEYS.has(k) ? phone10(e.target.value) : e.target.value; setTruckDraftField(dk, { [k]: v }); }}
                              onKeyDown={e => { if (e.key === "Enter") saveTruckDraft(dk); if (e.key === "Escape") dropDraft(dk); }}
                              {...truckFieldProps(k)}
                              className={"mt-1 w-full h-9 rounded-lg bg-white ring-1 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 " + (m ? "ring-red-300" : "ring-gray-200")} />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-end gap-2">
                      {miss.length > 0 && <span className="mr-auto text-[11px] text-red-600">{"Fill these first:"} {miss.join(", ")}</span>}
                      <button type="button" onClick={() => dropDraft(dk)} className="h-8 px-3 rounded-lg bg-white ring-1 ring-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors">Cancel</button>
                      <button type="button" onClick={() => saveTruckDraft(dk)} disabled={miss.length > 0}
                        className="h-8 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:hover:bg-blue-600 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors">Save truck</button>
                    </div>
                  </div>
                );
              })}              {/* Trucks - only this venue's when one is open (loadStop) */}
              {stopTrucks.length === 0 && truckDrafts.length ? null : stopTrucks.length === 0 ? (
                /* An empty state that says what to do, not a sentence floating in white space. */
                <div className="px-4 py-7 flex flex-col items-center text-center">
                  <span aria-hidden="true" className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-lg leading-none">🚛</span>
                  <div className="mt-2.5 text-sm font-semibold text-gray-800">No trucks yet</div>
                  <div className="mt-0.5 text-xs text-gray-500">Add a truck to start loading.</div>
                </div>
              ) : stopTrucks.every(t => !truckStillLoading(t)) ? (
                <div className="px-4 py-7 flex flex-col items-center text-center">
                  <span aria-hidden="true" className="w-10 h-10 rounded-full bg-gray-100 flex items-center justify-center text-lg leading-none">✅</span>
                  <div className="mt-2.5 text-sm font-semibold text-gray-800">Every truck is dispatched</div>
                  <div className="mt-0.5 text-xs text-gray-500">Their challans are in 📜 Challan History. Add a truck to load more.</div>
                </div>
              ) : (
                <div className="px-3 sm:px-4 py-3 space-y-3">
                  {/* a truck leaves this list once dispatched - every trip of it out of Loading (owner ask 2026-12-02); its challan is in Challan History */}
                  {stopTrucks.filter(truckStillLoading).map((t) => (
                    /* Each truck is its own card. Stacked in bare padding they ran into each
                       other, and nothing marked where one truck's items stopped. */
                    <div key={t.id} ref={el => { truckRefs.current[t.id] = el; }}
                      // the truck with room, lit while the "fill it first" note shows
                      className={"rounded-xl ring-1 p-3 space-y-2.5 scroll-mt-4 transition-[background-color,box-shadow] duration-500 " + (truckSpaceHint?.id === t.id ? "ring-2 ring-amber-400 bg-amber-50/60 shadow-[0_0_0_4px_rgba(251,191,36,0.25)]" : openTruck === t.id ? "ring-blue-200" : "ring-gray-200")}>
                      {/* ── THE HEADER IS THE TRUCK, OPEN OR SHUT ──
                          Everything needed to tell trucks apart without opening one: number, plate,
                          driver, phone, and each trip's own status and how full IT is (a truck can
                          make more than one run, owner ask 2026-11-23 - fill is per trip, not per
                          truck). Tapping it opens this truck and closes whichever was open. */}
                      <div className="flex items-start justify-between gap-2">
                        <button type="button" onClick={() => toggleTruck(t.id)} aria-expanded={openTruck === t.id} className="min-w-0 flex-1 text-left cursor-pointer">
                          <div className="flex items-center gap-2 min-w-0">
                            <span aria-hidden="true" className={"shrink-0 text-gray-400 transition-transform duration-150 " + (openTruck === t.id ? "rotate-90" : "")}>
                              <svg width="12" height="12" viewBox="0 0 14 14" fill="none"><path d="M5 3.5 L8.5 7 L5 10.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
                            </span>
                            <span className="text-sm font-semibold text-gray-900 shrink-0">Truck {truckNumById.get(t.id)}</span>
                            <span className="min-w-0 truncate text-[12px] text-gray-500">{[t.vehicle, t.driver].filter(Boolean).join(" · ") || "no vehicle yet"}</span>
                            {/* every truck still missing vehicle / driver / phone says so, shut or open; the "has room" one says fill it first */}
                            {truckMissing(t).length > 0
                              ? <span className="shrink-0 ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded bg-red-100 text-red-700 ring-1 ring-red-200">Details needed</span>
                              : truckSpaceHint?.id === t.id && <span className="shrink-0 ml-auto text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500 text-white">Fill this first</span>}
                            {t.trips.length > 1 && <span className={"shrink-0 text-[10px] font-semibold text-gray-400 " + (truckMissing(t).length > 0 || truckSpaceHint?.id === t.id ? "" : "ml-auto")}>{t.trips.length} trips</span>}
                          </div>
                          <div className="mt-1.5 pl-5 space-y-1">
                            {t.phone && <span className="block text-[11px] text-gray-500 tabular-nums">📞 {t.phone}</span>}
                            {t.trips.map((trip, tripI) => {
                              const oc = truckOccs[trip.id] || { used: 0 };
                              const pct = Math.round(oc.used * 100), over = oc.used > 1.005, full = oc.used >= 0.999;
                              const st = trip.status || "loading";
                              return (
                                <div key={trip.id} className="flex items-center gap-2">
                                  {t.trips.length > 1 && <span className="shrink-0 text-[10px] font-semibold text-gray-400 w-10">Trip {tripI + 1}</span>}
                                  <span className={"shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded ring-1 " + (TRUCK_STATUS_CLS[st] || TRUCK_STATUS_CLS.loading)}>{TRUCK_STATUS_LABEL[st] || st}</span>
                                  {/* carried with other clients' events at this venue (lib/ims/sharedTrucks) */}
                                  {oc.partners?.length > 0 && <span title={"Also carrying " + [...new Set(oc.partners.map(p => p.eo.clientName || "another event"))].join(", ")} className="shrink-0 max-w-[10rem] truncate text-[10px] font-bold px-1.5 py-0.5 rounded ring-1 bg-indigo-50 text-indigo-700 ring-indigo-200">{"↔ " + [...new Set(oc.partners.map(p => p.eo.clientName || "another event"))].join(", ")}</span>}
                                  <div className={"min-w-0 flex-1 h-1.5 rounded-full overflow-hidden flex " + (over ? "bg-red-100" : "bg-gray-100")}>
                                    {(oc.byDept || []).map(b => <div key={b.dept} className={DEPT_BAR[b.dept] || "bg-gray-400"} style={{ width: `${Math.min(100, b.used * 100)}%` }} />)}
                                  </div>
                                  <span className={"shrink-0 text-[11px] font-bold tabular-nums " + (over || full ? "text-red-600" : pct >= 80 ? "text-amber-600" : "text-gray-700")}>{over ? `Over ${pct}%` : full ? "Full" : `${pct}% full`}</span>
                                </div>
                              );
                            })}
                          </div>
                        </button>
                        {/* Removing a truck removes it for every department. A loaded truck can't be removed (owner ask 2026-12-02) -
                            the button is shut on it, and delTruck refuses it too. */}
                        {(() => { const loaded = truckLoadedOf(t); return (
                        <button onClick={() => delTruck(t.id, truckNumById.get(t.id))} disabled={!canEditPlanning || loaded}
                          aria-label={`Remove truck ${truckNumById.get(t.id)}`} title={loaded ? "Loaded - can't be removed" : "Remove truck"}
                          className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:opacity-40 disabled:hover:bg-transparent disabled:hover:text-gray-300 disabled:cursor-not-allowed transition-colors">
                          <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                        </button>
                        ); })()}
                      </div>
                      {openTruck === t.id && (<>
                      {/* Labelled, so the chips read as "pick one of these" rather than as tags
                          already applied to the truck. Vehicle and driver stacked in the chip,
                          not joined by a dot, so the plate number leads. Truck-level - shared by
                          every trip it makes. */}
                      {truckDetailsLocked(t) ? (
                        /* loaded: the vehicle / driver / phone are shown, not editable (truckDetailsLocked) - only an empty phone can be filled */
                        <div className="rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2.5">
                          <div className="flex items-center gap-x-3 gap-y-1 flex-wrap text-sm">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-gray-900 tabular-nums"><span aria-hidden="true">🔒</span>{t.vehicle}</span>
                            <span className="text-gray-700 capitalize">{String(t.driver || "").toLowerCase()}</span>
                            {String(t.phone || "").trim()
                              ? <a href={"tel:" + t.phone} className="text-emerald-700 font-semibold tabular-nums hover:underline">📞 {t.phone}</a>
                              : <TruckTextBox value="" clean={phone10} onCommit={v => { if (v && v.length === 10) setTruck(t.id, { phone: v }); }} inputMode="numeric" maxLength={10} placeholder="add phone · 10 digits"
                                  className="h-8 w-40 rounded-lg bg-white ring-1 ring-gray-200 px-2.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-400" />}
                          </div>
                          <div className="mt-1 text-[11px] text-gray-500">{"Locked — this truck is loaded. A different vehicle? Use “+ Add truck”."}</div>
                        </div>
                      ) : (<>
                      {eventTrucks.length > 0 && (
                        <div>
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Pick from fleet</span>
                            {String(t.vehicle || "").trim() && <span className="text-[11px] text-gray-500">{"Nothing loaded yet - tap another vehicle to change this truck."}</span>}
                          </div>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {eventTrucks.map(f => { const on = t.vehicle === f.vehicle && t.driver === f.driver; return (
                              <button key={f.id} onClick={() => setTruck(t.id, { vehicle: f.vehicle || "", driver: f.driver || "", phone: f.phone || "" })} aria-pressed={on}
                                className={"text-left px-2.5 py-1.5 rounded-lg ring-1 transition-colors " + (on ? "bg-blue-50 ring-blue-300" : "bg-white ring-gray-200 hover:bg-gray-50")}>
                                <span className={"block text-[11px] font-semibold tabular-nums " + (on ? "text-blue-700" : "text-gray-800")}>{f.vehicle || f.driver}</span>
                                {f.vehicle && f.driver && <span className={"block text-[10px] capitalize " + (on ? "text-blue-600" : "text-gray-500")}>{String(f.driver).toLowerCase()}</span>}
                              </button>
                            ); })}
                          </div>
                        </div>
                      )}
                      {/* Two to a row on a phone, phone number full width under them — three
                          full-width fields stacked made each truck a screen tall before its items. */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                        {TRUCK_DETAIL_FIELDS.map(([l, k]) => {
                          // a required field still empty (or a phone short of 10 digits) is ringed red, with a * on its label
                          const miss = truckMissing(t).includes(l);
                          return (
                          <div key={k} className={k === "senderPhone" ? "col-span-2 sm:col-span-1" : ""}><label className={"block text-[10px] font-semibold uppercase tracking-[0.06em] " + (miss ? "text-red-600" : "text-gray-400")}>{l}{miss && " *"}</label><TruckTextBox value={t[k] || ""} clean={TRUCK_PHONE_KEYS.has(k) ? phone10 : undefined} onCommit={v => setTruck(t.id, { [k]: v })} {...truckFieldProps(k)} className={"mt-1 w-full h-9 rounded-lg bg-white ring-1 px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 " + (miss ? "ring-red-300 bg-red-50/40" : "ring-gray-200")} /></div>
                          );
                        })}
                      </div>
                      </>)}
                      <button onClick={() => addTrip(t.id)} disabled={truckMissing(t).length > 0 || truckStillLoading(t)} title={truckMissing(t).length > 0 ? `Fill ${truckMissing(t).join(", ")} first` : truckStillLoading(t) ? `Dispatch Trip ${(Array.isArray(t.trips) && t.trips.length) ? t.trips.length : 1} first, then add the next trip` : undefined} className="h-8 px-3 rounded-lg ring-1 ring-dashed ring-gray-300 text-gray-500 hover:text-gray-700 hover:ring-gray-400 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold transition-colors">+ Add trip</button>
                      {truckStillLoading(t) && !truckMissing(t).length && <span className="ml-2 text-[11px] text-gray-500">Dispatch Trip {(Array.isArray(t.trips) && t.trips.length) ? t.trips.length : 1} first to add another</span>}
                      {/* ── EACH TRIP IS ITS OWN RUN ── its own status, its own challan, its own items
                          (owner ask, 2026-11-23: "the same truck makes multiple trips... for trip 2,
                          dont show me items that have already fully gone out for trip 1"). Only the
                          vehicle/driver/phone above are shared; everything below is per trip. Shown
                          one at a time behind tabs (owner ask, 2026-11-23: several trips stacked one
                          after another grew the page's own scroll with every trip added) - tabs only
                          appear once there's more than one trip to choose between. */}
                      {(() => {
                        // Falls back to the NEWEST trip, not the first - that's the one still being
                        // loaded (every earlier one is locked, see `locked` below), so landing there
                        // by default (first open, or after removing whichever trip WAS showing) means
                        // never landing on a read-only tab with the one actually in progress a click away.
                        // not picked: the newest trip - on a venue / function screen, the newest one going there (QA 2026-12-11)
                        const lastHere = loadView ? [...t.trips].reverse().find(tr => tripInStop(tr, loadView, mpFns)) : null;
                        const activeTripId = (activeTrip[t.id] && t.trips.some(tr => tr.id === activeTrip[t.id])) ? activeTrip[t.id] : (lastHere || t.trips[t.trips.length - 1])?.id;
                        const trip = t.trips.find(tr => tr.id === activeTripId) || t.trips[0];
                        const tripI = t.trips.findIndex(tr => tr.id === trip.id);
                        const multi = t.trips.length > 1;
                        // Only the NEWEST trip is still being loaded - every earlier one already left
                        // the moment a later trip started (owner ask, 2026-11-23), so it's locked from
                        // further editing here (its status was already bumped to Dispatched in addTrip).
                        // gated: this truck's vehicle / driver / phone are not in yet - nothing loads on it until they are
                        // (owner ask 2026-11-25); every load control below is shut the same way a dispatched trip's is
                        const gated = truckMissing(t).length > 0;
                        const locked = tripI !== t.trips.length - 1 || gated;
                        const oc = truckOccs[trip.id] || { used: 0, byDept: [], unknown: 0 };
                        const pct = Math.round(oc.used * 100);
                        const over = oc.used > 1.005, full = oc.used >= 0.999;
                        // Hidden once nothing is left to send out anywhere AND this trip itself has
                        // none of its own loaded - an earlier trip that already took it all shouldn't
                        // clutter a later one, but a row already partly on THIS trip stays editable.
                        // several functions: this trip's own function's items, or none until "Goes to" is picked
                        const tripFi = tripFnOf(trip);
                        // anything on this trip yet, from any department (the truck is shared): a trip loaded before it had a destination keeps
                        // the whole event's list (nothing loaded is ever hidden), and a loaded trip's destination is fixed (below)
                        const tripHasLoads = Object.values(trip.loads || {}).some(d => Object.values(d || {}).some(q => Number(q) > 0))
                          || Object.values(trip.extra || {}).some(d => Object.values(d || {}).some(q => Number(q) > 0))
                          || Object.values(trip.custom || {}).some(arr => Array.isArray(arr) && arr.length > 0);
                        const needsFn = multiFnTrucks && !tripHasLoads && tripFi == null && !tripAllFns(trip);
                        // the function's items, plus anything already on this trip that is not one of them (loaded before the destination
                        // changed) - never hidden, tagged as another function's
                        const fnBase = multiFnTrucks && tripFi != null ? (fnLoadItemsByFn[tripFi] || []) : null;
                        const tripItems = fnBase
                          ? [...fnBase, ...truckLoadItems.filter(it => (Number(trip.items?.["inv:" + it.id]) || 0) > 0 && !fnBase.some(b => b.id === it.id)).map(it => ({ ...it, otherFn: true }))]
                          : needsFn ? [] : truckLoadItems;
                        // a whole-event line (anyFn) or a trip with no destination: every trip counts
                        const loadedOf = (k, it) => (multiFnTrucks && tripFi != null && !it?.anyFn ? truckLoadedQtyFn(k, tripFi) : truckLoadedQty(k));
                        const visibleLoadItems = tripItems.filter(it => {
                          const k = "inv:" + it.id;
                          const onThis = Number(trip.items?.[k]) || 0;
                          return onThis > 0 || loadedOf(k, it) < (Number(it.qty) || 0);
                        });
                        // Platform pieces already loaded on THIS trip whose size isn't (or no longer is)
                        // part of the current piece plan - a Config stock edit or a Deal Check re-sync
                        // can shift which sizes the plan wants (platformPullPlansByFn's own note), and a
                        // person swapping Wood for Iron of the same size lands here too. Never hidden -
                        // shown qty:0 (nothing more NEEDS loading) with its own already-loaded amount
                        // still visible via trip.items, same spirit as the otherFn/anyFn rows above.
                        // legacySupportCatalogRow rides along too, Tenting only and only when nothing
                        // live already carries that key (hasLiveLegacyRow, same guard as platCatalogForKeys
                        // above) — a load saved against the old generic riser key (before this event had a
                        // real riser mapping) is an orphan in exactly the same sense as a retired platform
                        // piece size: never hidden, shown qty:0 with whatever is already on this trip still
                        // visible and reducible to 0. Without the guard this doubled the same loaded qty on
                        // screen under two different ids whenever nothing was mapped yet (regression review
                        // 2026-12-03) - the common, default case for every event today.
                        const platOrphans = [...platCatalog, ...(dept === "Tenting" && !hasLiveLegacyRow ? [legacySupportCatalogRow()] : [])].filter((c) => {
                          const k = "inv:" + c.id;
                          if (visibleLoadItems.some((it) => it.id === c.id)) return false;
                          return (Number(trip.items?.[k]) || 0) > 0 || (Number(trip.extras?.[k]) || 0) > 0;
                        }).map((c) => ({ ...c, qty: 0, platOrphan: true }));
                        if (platOrphans.length) visibleLoadItems.push(...platOrphans);
                        return (<>
                          {multi && (
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {t.trips.map((tr, i) => {
                                const on = tr.id === trip.id;
                                const trOc = truckOccs[tr.id] || { used: 0 };
                                const trFlag = trOc.used >= 0.999 || trOc.used > 1.005;
                                const trLocked = i !== t.trips.length - 1;
                                return (
                                  <button key={tr.id} type="button" onClick={() => setActiveTrip(p => ({ ...p, [t.id]: tr.id }))} aria-pressed={on}
                                    className={"h-8 px-3 rounded-lg text-xs font-semibold ring-1 transition-colors " + (on ? "bg-blue-600 text-white ring-blue-600" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50")}>
                                    {trLocked && "🔒 "}Trip {i + 1}{trFlag && <span className={on ? "text-red-200" : "text-red-500"}> ●</span>}
                                  </button>
                                );
                              })}
                              <button onClick={() => removeTrip(t.id, trip.id, tripI + 1)} disabled={locked || Object.entries(trip.loads || {}).some(([d, ld]) => d !== dept && Object.values(ld || {}).some(q => Number(q) > 0))}
                                aria-label={`Remove trip ${tripI + 1}`} title={locked ? "Already dispatched - can't remove" : "Remove this trip"}
                                className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent disabled:hover:text-gray-300 transition-colors">
                                <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                              </button>
                            </div>
                          )}
                          <div className="space-y-2.5">
                            {gated && (
                              <div role="alert" className="flex items-start gap-2 rounded-lg bg-red-50 ring-1 ring-red-200 px-3 py-2 text-xs text-red-800">
                                <span aria-hidden="true" className="leading-none mt-px">🚫</span>
                                {/* pieces the Hindi screen (lib/ims/uiHindiMore) finds whole: "Fill these first:" + the fields, never a
                                    sentence with the field names inside it (it read "फ़िल्ल ... अबोव फ़र्स्ट") */}
                                <span><b>{"Fill these first:"} {truckMissing(t).join(", ")}</b>{" — "}{"nothing can be loaded on this truck until they are filled."}</span>
                              </div>
                            )}
                            {/* a run shared with other clients' events at this venue (owner ask 2026-12-12) */}
                            {trip.shareId && (() => {
                              const names = [...new Set(sharedPartners(eventOrders, sel?.id, trip.shareId).map(p => p.eo.clientName || "another event"))];
                              return (
                                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-indigo-50/70 ring-1 ring-indigo-100 px-3 py-2 text-xs text-indigo-900">
                                  <span className="min-w-0 flex-1">
                                    <b>{"Shared truck"}</b>{names.length ? ` — also carrying ${names.join(", ")}. Each event loads its own items; the fill, challan and dispatch are for the whole truck.` : " — no other event is on it now."}
                                    {oc.partnersUnknown?.length > 0 && <span className="block mt-0.5 text-amber-800">{`${[...new Set(oc.partnersUnknown)].join(", ")}: not in the fill yet — it shows once their truck is saved again.`}</span>}
                                  </span>
                                  {!locked && canEditPlanning && !onsiteOnly && (
                                    <button type="button" onClick={() => leaveRun(t.id, trip.id)} className="shrink-0 text-[11px] font-semibold text-indigo-700 hover:text-indigo-900 underline-offset-2 hover:underline">{"Stop sharing"}</button>
                                  )}
                                </div>
                              );
                            })()}
                            {/* ── WHO FILLS THIS TRIP ── the bar itself is in the header above; opened, it
                                adds each department's share of it and what to do when it is full. */}
                            {(oc.byDept.length > 0 || oc.unknown > 0) && (
                              <div>
                                {(over || full) && <div className="text-[11px] font-bold text-red-600">{over ? `Over by ${pct - 100}% — move items to another trip` : "Full — no space left"}</div>}
                                {oc.byDept.length > 0 && (
                                  <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[10px] text-gray-500">
                                    {oc.byDept.map(b => <span key={b.dept} className={"inline-flex items-center gap-1 " + (b.dept === dept ? "font-semibold text-gray-800" : "")}><span className={"w-2 h-2 rounded-sm " + (DEPT_BAR[b.dept] || "bg-gray-400")} />{b.dept} {Math.round(b.used * 100)}%</span>)}
                                  </div>
                                )}
                                {oc.unknown > 0 && <div className="mt-0.5 text-[10px] text-gray-400">{oc.unknown} item{oc.unknown === 1 ? " has" : "s have"} no truck capacity set — not counted. Set it in Planning → 🚚 Truck.</div>}
                              </div>
                            )}
                            {/* Where this trip goes (owner ask 2026-11-27): one function / venue of the booking - the Site page and the challan
                                read it. Shown only on a booking with more than one function. */}
                            {mpFns.length > 1 && (
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className="text-[11px] font-semibold text-gray-500">{"Goes to:"}</span>
                                {/* All functions (owner ask 2026-12-02): no one destination - the trip serves every function (fnIdx null, the default) */}
                                {(() => {
                                  const allOn = tripAllFns(trip);
                                  return (
                                    <button type="button" disabled={locked || !canEditPlanning || onsiteOnly} aria-pressed={allOn}
                                      onClick={async () => {
                                        if (allOn) { if (!oneVenueMultiFn) setTripFn(t.id, trip.id, null); return; } // tap again: back to not picked (one venue: All is the default, stays)
                                        if (tripFnOf(trip) != null && tripHasLoads && !(await confirm({ title: "Send this trip to all functions?", body: "The items already loaded stay on the truck. The trip will count for every function.", confirmLabel: "Send to all", danger: false }))) return;
                                        setTripFn(t.id, trip.id, null, true);
                                      }}
                                      className={"text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-colors disabled:opacity-60 disabled:cursor-not-allowed " + (allOn ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}>
                                      {"All functions"}
                                    </button>
                                  );
                                })()}
                                {mpFns.map((f, fi) => {
                                  const on = tripFnOf(trip) === fi;
                                  // one venue open: only its functions (and wherever this trip already goes)
                                  if (loadStop && !loadStop.fis.includes(fi) && !on) return null;
                                  return (
                                    <button key={fi} type="button" disabled={locked || !canEditPlanning || onsiteOnly} aria-pressed={on}
                                      onClick={async () => {
                                        // items already on the trip: say what changes before moving it (they stay on the trip and in its list) - the
                                        // app's own dialog, not the browser's
                                        if (tripHasLoads && !(await confirm(on
                                          // fixed sentences (no function name inside), so the Hindi screen finds them whole (lib/ims/uiHindiMore)
                                          ? { title: "Take this trip off this function?", body: "The items already loaded stay on the truck. The trip will count for every function until a function is picked.", confirmLabel: "Remove", danger: false }
                                          : { title: "Send this trip to another function?", body: "The items already loaded stay on the truck. Anything the new function does not need gets a mark.", confirmLabel: "Change", danger: false }))) return;
                                        setTripFn(t.id, trip.id, on ? null : fi);
                                      }}
                                      className={"text-[11px] font-semibold px-2 py-0.5 rounded-full border transition-colors disabled:opacity-60 disabled:cursor-not-allowed " + (on ? "bg-blue-600 text-white border-transparent" : "bg-white text-gray-600 border-gray-200 hover:bg-gray-50")}>
                                      {fnLabelOf(f, fi)}
                                    </button>
                                  );
                                })}
                                {tripFnOf(trip) == null && !tripAllFns(trip) && <span className="text-[10.5px] text-amber-700">{"not set - pick one before Dispatch"}</span>}
                              </div>
                            )}
                            <div className="flex items-center gap-2 flex-wrap">
                              {/* One Dispatch button in place of the status dropdown (owner ask 2026-12-02). Dispatching sends the trip off -
                                  the truck leaves this list for Challan History - so it asks once first. A trip already past Loading just says so. */}
                              {(trip.status || "loading") === "loading" ? (
                                <button type="button" disabled={locked || !canEditPlanning}
                                  title={truckMissing(t).length > 0 ? `Fill ${truckMissing(t).join(", ")} first` : undefined}
                                  onClick={async () => {
                                    // several functions: a trip must say where it goes before it leaves (QA 2026-12-11) - never guessed later
                                    if (multiFnTrucks && tripFnOf(trip) == null && !tripAllFns(trip)) { notice("Pick where this trip goes", "Tap its function on \"Goes to\" (or All functions), then Dispatch."); return; }
                                    const n = truckNumById.get(t.id), tripTxt = t.trips.length > 1 ? ` · Trip ${tripI + 1}` : "";
                                    // the truck's own details in the dialog (owner report 2026-12-04: "Dispatch pe click krke truck details dikhni chaiye")
                                    const nLines = challanLinesOfTrip(trip, inventory, trussInv).length + challanToolsOfTrip(trip).length;
                                    const fillPct = Math.round(((truckOccs[trip.id] || {}).used || 0) * 100);
                                    const body = (
                                      <span className="block space-y-2">
                                        <span className="block rounded-lg bg-gray-50 ring-1 ring-gray-200 px-3 py-2 text-gray-800">
                                          <span className="block text-sm font-semibold tabular-nums text-gray-900">🚚 {t.vehicle || "-"}</span>
                                          <span className="block text-xs capitalize">{String(t.driver || "-").toLowerCase()}{t.phone ? <span className="normal-case tabular-nums"> · 📞 {t.phone}</span> : null}</span>
                                          <span className="block mt-1 text-xs text-gray-600 tabular-nums">{nLines ? `${nLines} line${nLines === 1 ? "" : "s"} on this trip` : "Nothing loaded on this trip"} · {fillPct}% full</span>
                                        </span>
                                        <span className="block">{"It leaves the loading list - its challan stays in 📜 Challan History."}</span>
                                      </span>
                                    );
                                    if (!(await confirm({ title: `Dispatch Truck ${n}${tripTxt}?`, body, confirmLabel: "Dispatch", danger: false }))) return;
                                    setTripStatus(t.id, trip.id, "dispatched");
                                  }}
                                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 disabled:hover:bg-emerald-600 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors">
                                  🚚 Dispatch
                                </button>
                              ) : (
                                <span className={"h-8 inline-flex items-center text-xs font-bold px-2.5 rounded-lg ring-1 " + (TRUCK_STATUS_CLS[trip.status] || TRUCK_STATUS_CLS.loading)}>{TRUCK_STATUS_LABEL[trip.status] || trip.status}</span>
                              )}
                              {tripI !== t.trips.length - 1 && <span className="text-[10px] text-gray-400">🔒 already dispatched - a later trip exists</span>}
                              {t.phone && <a href={"tel:" + t.phone} className="h-8 inline-flex items-center text-xs font-semibold text-emerald-700 bg-emerald-50 ring-1 ring-emerald-200 rounded-lg px-2.5 hover:bg-emerald-100" title={"Call " + (t.driver || "driver") + " · " + t.phone}>Call {t.phone}</a>}
                              {/* Loading trips only (owner ask, 2026-12-03) - once dispatched, its challan is settled
                                  history, downloaded from 📜 Challan History instead, not re-printed from this list. */}
                              {(trip.status || "loading") === "loading" && <>
                                <button onClick={() => downloadTruckChallanPdf(t, trip.id, truckNumById.get(t.id), tripI + 1)} disabled={!!challanPdfBusy} className="h-8 ml-auto text-xs font-semibold bg-white ring-1 ring-blue-200 text-blue-700 hover:bg-blue-50 disabled:opacity-60 px-3 rounded-lg transition-colors">{challanPdfBusy === trip.id ? "Making PDF…" : "Download PDF"}</button>
                                <button onClick={() => printTruckChallan(t, trip.id, truckNumById.get(t.id), tripI + 1)} className="h-8 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white px-3 rounded-lg transition-colors">Print challan</button>
                              </>}
                            </div>
                            {/* Add an item from this department's own inventory that never came from
                                Build/Deal Check (owner ask, 2026-11-22) - picked by sub-category, then by
                                item, so a spare panel or an outside-the-deal extra can still ride on a
                                truck and still show up on its challan. Hidden once this trip is locked -
                                it already left, there's nothing left to add to it. */}
                            {/* one button; the sub-category chips, the photo grid and the qty open in a modal (owner ask 2026-11-25) */}
                            {!locked && canEditPlanning && !onsiteOnly && deptInventoryBySub.size > 0 && (
                              <button type="button"
                                onClick={() => setAddItemModal({ truckId: t.id, tripId: trip.id, title: `Truck ${truckNumById.get(t.id)}${t.trips.length > 1 ? ` · Trip ${tripI + 1}` : ""}`, sub: "", invId: "", qty: 1, q: "", added: [] })}
                                // coloured and plain to spot (owner ask 2026-11-25) - a grey dashed strip read as empty space
                                className="group w-full min-h-11 px-3 py-2 inline-flex items-center justify-center gap-2.5 rounded-xl border-2 border-dashed border-blue-300 bg-gradient-to-r from-blue-50 via-indigo-50 to-blue-50 text-blue-700 hover:border-blue-400 hover:from-blue-100 hover:via-indigo-100 hover:to-blue-100 active:scale-[0.99] transition-[background-color,border-color,transform] duration-150">
                                <span aria-hidden="true" className="shrink-0 w-6 h-6 rounded-full bg-blue-600 text-white flex items-center justify-center text-base leading-none shadow-[0_2px_6px_-1px_rgba(37,99,235,0.5)] group-hover:scale-110 transition-transform">+</span>
                                <span className="text-left leading-tight">
                                  <span className="block text-[13px] font-semibold">{"Add an item not in this deal"}</span>
                                  <span className="block text-[10.5px] font-normal text-blue-600/80">{"spares or extras — goes on the challan"}</span>
                                </span>
                              </button>
                            )}
                            {/* Already-added ad-hoc items stay visible (and on the challan) once a trip
                                locks - just no longer editable, same as everything else on it. */}
                            {trip.custom.length > 0 && (
                              <div className="rounded-lg bg-gray-50 divide-y divide-gray-100">
                                {trip.custom.map(c => (
                                  <div key={c.id} className="flex items-center gap-2.5 px-2.5 py-2">
                                    {/* its photo from Inventory, like every other loaded item (tap for the big one) — or the
                                        row's own stored photo for a virtual (trussInv-backed) item, which has no inventory
                                        row to look up at all (regression review, 2026-11-26: a fabric colour's photo was
                                        shown in the picker, then silently replaced by the 📦 placeholder once added). */}
                                    {(() => { const inv = (inventory || []).find(i => String(i.id) === String(c.invId)); const ph = inv?.img || (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || c.img || ""; return ph ? <img src={thumbUrl(ph, 32)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(ph)} className="w-8 h-8 rounded-lg object-cover cursor-zoom-in shrink-0" onError={e => { e.target.style.display = "none"; }} /> : <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-xs shrink-0">📦</div>; })()}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-medium text-gray-800 leading-snug line-clamp-2">{c.name}</div>
                                      <div className="mt-0.5 text-[10px] text-amber-700">{c.sub || "—"} · not in Build/Deal Check</div>
                                    </div>
                                    <TruckTextBox type="number" min="0" value={c.qty || ""} onCommit={v => setTripCustomQty(t.id, trip.id, c.id, v)} disabled={locked} aria-label={`${c.name} on this trip`}
                                      className="shrink-0 w-14 h-8 rounded-lg bg-white ring-1 ring-gray-200 px-2 text-sm text-center font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-60 disabled:cursor-not-allowed" />
                                    {!locked && <button onClick={() => removeTripCustomItem(t.id, trip.id, c.id)} aria-label={`Remove ${c.name}`} title="Remove" className="shrink-0 text-gray-400 hover:text-red-600 text-sm px-1.5">×</button>}
                                  </div>
                                ))}
                              </div>
                            )}
                            {visibleLoadItems.length > 0 ? (
                              /* One line per item: name over its loaded status, the "on this trip" box
                                 at the right. As a flex-wrap row the status and the box broke onto
                                 lines of their own at any width under ~500px. Only what is to be loaded:
                                 fixed / repeat items are listed apart below, not filled in (atVenueOf). */
                              <div className="rounded-lg bg-gray-50 divide-y divide-gray-100">
                                {visibleLoadItems.map(it => { const k = "inv:" + it.id; const onThis = Number(trip.items?.[k]) || 0; const totalLoaded = loadedOf(k, it); const extraHere = Number(trip.extras?.[k]) || 0; const retired = it.grandfathered || it.platOrphan; const maxHere = Math.max(onThis, (Number(it.qty) || 0) - (totalLoaded - onThis)); const matchCls = retired ? (totalLoaded > 0 ? "text-amber-600" : "text-gray-400") : totalLoaded === it.qty ? "text-emerald-600" : totalLoaded > it.qty ? "text-red-600" : totalLoaded > 0 ? "text-amber-600" : "text-gray-400"; return (
                                  <div key={k} className="flex items-center gap-2.5 px-2.5 py-2">
                                    {(() => { const cv = choiceViewAll.get(it.id); const ph = cv?.name ? cv.photo : it.photo; return ph ? <img src={thumbUrl(ph, 32)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(ph)} className="w-8 h-8 rounded-lg object-cover cursor-zoom-in shrink-0" onError={e => { e.target.style.display = "none"; }} /> : it.hex ? <div aria-hidden="true" className="w-8 h-8 rounded-lg ring-1 ring-black/10 shrink-0" style={{ background: it.hex }} /> : <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-xs shrink-0">📦</div>; })()}
                                    <div className="min-w-0 flex-1">
                                      <div className="text-xs font-medium text-gray-800 leading-snug line-clamp-2" title={choiceViewAll.get(it.id)?.name || it.name}>{choiceViewAll.get(it.id)?.name || it.name}</div>
                                      {/* a kit's part is loaded as its own piece - say which kit it goes with */}
                                      {(it.kitOf || it.fromKit) && <div className="text-[10px] text-blue-600 truncate">part of {it.kitOf || it.fromKit}</div>}
                                      {it.otherFn && <div className="text-[10px] font-semibold text-amber-700">{"loaded here, but not this function's item"}</div>}
                                      {it.anyFn && <div className="text-[10px] font-semibold text-gray-500">{"not tied to one function - the whole event's"}</div>}
                                      {/* Platform piece rows (lib/ims/platformLoadRows.js) - the sqft each size is worth, an
                                          overstock warning, and the plan's own looseness flags, never hidden behind a generic row. */}
                                      {it.platPending && <div className="text-[10px] text-gray-400 italic">{"Loading platform sizes…"}</div>}
                                      {it.platformPieceId && !it.platPending && !retired && (
                                        <div className="text-[10px] text-gray-400">
                                          {"Platform piece · "}{it.sqftPerPiece}{" sqft each"}
                                          {it.pieceOverStock > 0 && <span className="font-semibold text-red-600"> · {it.pieceOverStock} beyond Platform Config stock</span>}
                                          {it.platFlags?.tilingUnresolved && <span> · size mix estimated</span>}
                                          {!it.platFlags?.tilingUnresolved && it.platFlags?.mixedThickness && <span> · mixed thickness</span>}
                                        </div>
                                      )}
                                      {retired && (
                                        <div className="text-[10px] font-semibold text-amber-700">
                                          {it.grandfathered ? "loaded here as sqft before piece loading started" : "loaded here — not in the platform plan any more"}
                                        </div>
                                      )}
                                      {!it.platPending && (
                                        <div className={"mt-0.5 text-[11px] font-semibold tabular-nums " + matchCls}>{/* Hindi puts the whole first: "12.59 किलो में से 6 लोड हुआ" (word by word it read "6 में से 12.59") */}{retired
                                          ? <>{totalLoaded}{it.qtyUnit ? ` ${it.qtyUnit}` : ""} loaded here</>
                                          : pdfLang === "hi" ? <><span>{it.qty}</span>{it.qtyUnit ? <> <span>{it.qtyUnit}</span></> : null}{" में से "}<span>{totalLoaded}</span>{" लोड हुआ"}</> : <>{totalLoaded} of {it.qty}{it.qtyUnit ? ` ${it.qtyUnit}` : ""} loaded</>}
                                          {!retired && (totalLoaded > it.qty ? " · too many" : totalLoaded === it.qty ? " ✓" : "")}</div>
                                      )}
                                      {/* This item's share of the trip, and how many more of it the space left takes. */}
                                      {!it.platPending && (() => {
                                        const sh = truckShares[dept]?.get(truckKey(it));
                                        if (!sh) return <div className="text-[10px] text-gray-400">no truck capacity set</div>;
                                        const left = Math.max(0, 1 - (truckOccs[trip.id]?.used || 0));
                                        return <div className="text-[10px] text-gray-500 tabular-nums">{onThis > 0 ? `${Math.round(onThis * sh.perUnit * 100)}% of this trip · ` : ""}{left > 0 ? `fits ~${Math.floor(left / sh.perUnit + 1e-9)} more` : "no space left"} · ~{Math.round(sh.perTruck)} per truck</div>;
                                      })()}
                                    </div>
                                    {/* One box: what is typed goes on this trip. Up to what the item still needs (across every trip of
                                        every truck) is its normal load, anything above that its extra - said in a line under the box
                                        (owner ask 2026-12-10, the separate amber "extra" box is gone). A retired row (grandfathered
                                        sqft, or a piece size dropped from the plan) can only ever be reduced - no extra there. */}
                                    <div className="shrink-0 flex flex-col items-end gap-0.5">
                                      <TruckTextBox type="number" min="0" max={retired ? maxHere : undefined} value={tripLoadShown(onThis, extraHere, retired)}
                                        onCommit={v => {
                                          const { normal, extra } = splitTripLoad(v, maxHere, retired);
                                          if (retired) setTripItem(t.id, trip.id, k, normal);
                                          else setTripLoadSplit(t.id, trip.id, k, normal, extra);
                                        }}
                                        disabled={locked || it.platPending} placeholder="0" aria-label={`${it.name} on this trip`}
                                        title={retired ? `On this trip (up to ${maxHere})` : `On this trip - ${maxHere} still needed; anything above that is extra`}
                                        className={"w-14 h-8 rounded-lg bg-white px-2 text-sm text-center font-semibold tabular-nums placeholder:font-normal placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:opacity-60 disabled:cursor-not-allowed " + (!retired && extraHere > 0 ? "ring-1 ring-amber-300" : "ring-1 ring-gray-200")} />
                                      {!retired && extraHere > 0 && (
                                        <span className="text-[10px] font-semibold text-amber-700 tabular-nums whitespace-nowrap">{pdfLang === "hi" ? <>{"+"}{extraHere}{" एक्स्ट्रा"}</> : <>+{extraHere} extra</>}</span>
                                      )}
                                    </div>
                                  </div>
                                ); })}
                              </div>
                            ) : needsFn
                              ? <div className="rounded-lg bg-blue-50 ring-1 ring-blue-100 px-3 py-2.5 text-xs font-semibold text-blue-800">{"Pick where this trip goes (Goes to, above) to see that function's items."}</div>
                              : <div className="text-xs text-gray-400">{blockedItems.length ? (tripItems.length ? "Nothing left to load — it's all gone out on another trip." : "Nothing to load - everything is already at the venue.") : "No inventory blocked for this department."}</div>}
                          </div>
                          {/* ── ESSENTIALS ON THIS TRUCK ── (owner ask 2026-11-27: "jis gaadi mai add kra bas ussi mai aayega") only what was added
                              to THIS truck's trip shows here, with its qty - another truck never lists it. The department's saved essentials (and
                              the usual ones for it) are offered as "+" chips; typing a new one adds it here and saves the name for next time. */}
                          {(() => {
                            const mineT = trip.tools?.[dept] || {};
                            const names = Object.keys(mineT).filter(n => Number(mineT[n]) > 0);
                            const off = locked || !canEditPlanning || onsiteOnly;
                            const has = (n) => names.some(x => x.toLowerCase() === String(n).toLowerCase());
                            const sugg = [...deptTools.map(x => x.name), ...(DEFAULT_TOOLS[dept] || [])]
                              .filter((n, k, arr) => n && !has(n) && arr.findIndex(y => String(y).toLowerCase() === String(n).toLowerCase()) === k);
                            const putOn = (raw) => {
                              const n = String(raw || "").trim(); if (!n || off) return;
                              const known = deptTools.find(x => (x.name || "").toLowerCase() === n.toLowerCase());
                              if (!known) addTool(n); else setNewTool("");
                              setTripTool(t.id, trip.id, known ? known.name : n, 1);
                            };
                            if (off && !names.length) return null;
                            return (
                              <div className="rounded-lg ring-1 ring-gray-200 bg-white">
                                <div className="px-3 pt-2.5 pb-1">
                                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-500">{"Essentials on this truck"}</div>
                                  <div className="mt-0.5 text-[10.5px] text-gray-400">{"Carried, not blocked. Only what is added here goes on this truck's challan."}</div>
                                </div>
                                {names.length > 0 && <div className="divide-y divide-gray-100">
                                  {names.map(nm => { const q = Number(mineT[nm]) || 0; return (
                                    <div key={nm} className="flex items-center gap-3 px-3 py-1.5">
                                      <span className="min-w-0 flex-1 truncate text-[12.5px] font-medium text-gray-900">🛠️ {nm}</span>
                                      <DraftInput type="number" min="1" inputMode="numeric" value={q} disabled={off} aria-label={`${nm} on this truck`}
                                        onCommit={v => setTripTool(t.id, trip.id, nm, Math.max(1, Number(v) || 1))} delay={600}
                                        className="shrink-0 w-12 h-7 rounded-md ring-1 ring-blue-100 bg-blue-50 text-blue-800 text-center text-xs font-semibold tabular-nums focus:outline-none focus:ring-2 focus:ring-blue-400 disabled:cursor-default" />
                                      {!off ? <button type="button" onClick={() => setTripTool(t.id, trip.id, nm, 0)} aria-label={`Take ${nm} off this truck`} title="Take off this truck"
                                        className="shrink-0 w-7 h-7 rounded-lg flex items-center justify-center text-gray-300 hover:text-red-600 hover:bg-red-50 transition-colors">
                                        <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                                      </button> : <span className="shrink-0 w-7" />}
                                    </div>
                                  ); })}
                                </div>}
                                {!off && <div className="px-3 py-2 border-t border-gray-100 space-y-2">
                                  {sugg.length > 0 && <div className="flex flex-wrap gap-1.5">
                                    {sugg.map(sn => <button key={sn} type="button" onClick={() => putOn(sn)} className="text-xs font-medium px-2.5 py-1 rounded-lg bg-gray-50 ring-1 ring-gray-200 text-gray-600 hover:bg-white hover:text-gray-900 transition-colors">+ {sn}</button>)}
                                  </div>}
                                  <div className="flex items-center gap-2">
                                    <input value={newTool} onChange={e => setNewTool(e.target.value)} onKeyDown={e => { if (e.key === "Enter") putOn(newTool); }} placeholder="Add an essential, e.g. ladder"
                                      className="min-w-0 flex-1 h-8 rounded-lg bg-white ring-1 ring-gray-200 px-3 text-[13px] focus:outline-none focus:ring-2 focus:ring-blue-400" />
                                    <button type="button" onClick={() => putOn(newTool)} className="shrink-0 h-8 text-xs font-semibold bg-gray-900 hover:bg-black text-white px-3.5 rounded-lg transition-colors">{"Add"}</button>
                                  </div>
                                </div>}
                              </div>
                            );
                          })()}
                        </>);
                      })()}
                      </>)}
                    </div>
                  ))}
                </div>
              )}
              {/* ── ALREADY AT THE VENUE ── fixed stock standing there, or items set to Repeat: shown, not loaded - no qty to fill,
                  and on no challan (owner ask 2026-11-11). A partly standing item shows how many stand; the rest is loaded above. */}
              {atVenueItems.length > 0 && (
                <div className="px-3 sm:px-4 py-3 border-t border-gray-100">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Already at the venue · not loaded</div>
                  <div className="mt-2 rounded-lg bg-gray-50 divide-y divide-gray-100">
                    {atVenueItems.map(it => {
                      const a = atVenueOfRow(it);
                      const nm = choiceViewAll.get(it.id)?.name || it.name;
                      return (
                        <div key={"av:" + it.id} className="flex items-center gap-2.5 px-2.5 py-2">
                          {it.photo ? <img src={thumbUrl(it.photo, 32)} loading="lazy" decoding="async" alt="" className="w-8 h-8 rounded-lg object-cover shrink-0" onError={e => { e.target.style.display = "none"; }} /> : <div className="w-8 h-8 rounded-lg bg-gray-100 flex items-center justify-center text-gray-300 text-xs shrink-0">📦</div>}
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-medium text-gray-800 leading-snug line-clamp-2" title={nm}>{nm}</div>
                            <div className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
                              {a.foc ? `all ${it.qty} FOC - leave at venue` : a.repeat ? `all ${it.qty} stay from before` : a.repeatPart > 0 ? `${a.repeatPart} of ${it.qty}${it.qtyUnit ? " " + it.qtyUnit : ""} stay from before (♻ Repeat) · ${a.load} loaded above` : a.load > 0 ? `${a.fixed} of ${it.qty} standing here · ${a.load} loaded above` : `all ${it.qty} standing here`}
                            </div>
                          </div>
                          <span className={"shrink-0 text-[10px] font-bold px-1.5 py-0.5 rounded " + (a.foc || a.repeat || a.repeatPart > 0 ? "bg-violet-100 text-violet-700" : "bg-sky-100 text-sky-700")}>{a.foc ? "🎁 FOC" : a.repeat || a.repeatPart > 0 ? "♻ REPEAT" : "📌 FIXED"}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Dismantle plan — the department head's pre-set; opens under its own tile. On-site's
                "Dismantle & routing" confirms it at teardown. See SHOW_DISMANTLE_IN_PLANNING. */}
            {dept === "Tenting" && carpetPlanOf().rows.length > 0 && (() => {
              const plan = carpetPlanOf();
              const choiceAll = deptData.carpetChoice || {};
              // A decision remembers the date and function it was made for, so it can never land on another floor if functions are later
              // removed or renumbered in Studio (carpetPlan.validDecision).
              // r: one floor, or a group of floors shown as one card (same carpets saved on several zones) - the choice lands on each
              const asRows = (r) => (Array.isArray(r) ? r : [r]);
              const decide = (r, o, manual) => saveDept({ carpetChoice: asRows(r).reduce((acc, x) => ({ ...acc, [x.key]: { id: o.id, name: o.name, ...(manual ? { manual: true } : {}), date: x.date, fnType: x.fnLabel, by: authUser?.name || "—", at: Date.now() } }), { ...choiceAll }) });
              // None of the stock carpets can be used (every one short, or the floor is bigger than anything owned): the carpet is arranged outside stock.
              const decideOther = (r) => saveDept({ carpetChoice: asRows(r).reduce((acc, x) => ({ ...acc, [x.key]: { other: true, name: "Arranged separately", date: x.date, fnType: x.fnLabel, by: authUser?.name || "—", at: Date.now() } }), { ...choiceAll }) });
              const undecide = (key) => { const n2 = { ...choiceAll }; (Array.isArray(key) ? key : [key]).forEach((k) => { delete n2[k]; }); saveDept({ carpetChoice: n2 }); };
              // ── ONE CARPET, EVERY FLOOR THAT OFFERS IT ── the same carpet is often sales' pick on several
              // floors. Floors not yet decided whose own choices include it (and where it is not short)
              // take it in one go; a floor already decided is never overwritten. Each floor is checked on
              // its own figures, so the over-commit warning above still flags floors that together need
              // more of it on one date than is free.
              // A floor still on its default (sales' 1st choice) is not a decision yet, so "Use on all" may move it.
              const sameCarpetRows = (o) => plan.rows.filter(x => (x.status !== "decided" || x.byDefault) && x.options.some(p => p.id === o.id && !(p.known && !p.enough)));
              const decideAll = (o) => {
                const next = { ...choiceAll };
                sameCarpetRows(o).forEach(x => { next[x.key] = { id: o.id, name: o.name, date: x.date, fnType: x.fnLabel, by: authUser?.name || "—", at: Date.now() }; });
                saveDept({ carpetChoice: next });
              };
              const dayLbl = (d) => { try { return d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : "the event date"; } catch { return d || "the event date"; } };
              const overNames = Object.keys(plan.over).map(id => ({ id, ...plan.over[id], name: plan.rows.flatMap(r => r.options).find(o => o.id === id)?.name || id }));
              const RANK = ["1st", "2nd", "3rd", "4th"];
              // ── SAME CARPETS, ONE CARD ── (owner ask 2026-12-03: "save to all kri hai toh sab zones mai same carpets dikhenge, multiple
              // entries ki kya need - ek baar show kro, kisi zone mai alag hai toh uska alag") Floors of one date whose choices are the same
              // carpets in the same order, and that stand at the same decision, show as one card naming every zone; a floor that differs
              // in any of these keeps its own card. A choice made on the card lands on every floor in it.
              const sigOf = (x) => [x.date || "", x.status, x.decidedId || "", x.other ? "other" : "", x.byDefault ? "default" : "", x.manual?.id || "", x.options.map((p) => p.id).join(",")].join("|");
              const groups = [];
              const gAt = new Map();
              plan.rows.forEach((x) => {
                const k = x.options.length ? sigOf(x) : null;
                if (k && gAt.has(k)) groups[gAt.get(k)].push(x);
                else { if (k) gAt.set(k, groups.length); groups.push([x]); }
              });
              const groupOfKey = (key) => groups.find((g) => g.some((x) => x.key === key)) || [];
              return (
              <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("carpet")}>
                <div className="px-3 sm:px-4 py-3 bg-gray-50 flex items-center gap-3">
                  <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🟥</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold text-gray-900">Carpet plan</div>
                    <div className="text-xs text-gray-500">Sales picked up to three carpets for each floor. Check what is free on the day and choose the one that goes down.</div>
                  </div>
                </div>
                <div className="p-3 sm:p-4 space-y-3">
                  {overNames.length > 0 && (
                    <div className="rounded-lg bg-red-50 ring-1 ring-red-100 px-3 py-2 text-xs text-red-700">
                      ⚠ {overNames.map(o => `${o.name}: floors need ${Math.round(o.committed)} sqft together${o.date ? ` on ${dayLbl(o.date)}` : ""}, only ${Math.round(o.free)} free`).join(" · ")}
                    </div>
                  )}
                  {groups.map(rs => {
                    const r = rs[0];
                    const many = rs.length > 1;
                    const keys = rs.map(x => x.key);
                    // a carpet covers the card only if it covers every floor on it (each checked on its own size)
                    const optAll = (o) => { const per = rs.map(x => x.options.find(p => p.id === o.id) || o); return { ...o, known: per.every(p => p.known), enough: per.every(p => p.enough), short: Math.max(0, ...per.map(p => Number(p.short) || 0)) }; };
                    const dec = [...r.options, r.manual].filter(Boolean).find(o => o.id === r.decidedId);
                    const chip = r.status === "decided" ? { t: r.other ? "✓ Decided: arranged separately (not from stock)" : r.byDefault ? `✓ 1st choice (default): ${dec?.name || ""}` : `✓ Decided: ${dec?.name || ""}${r.manual ? " (picked in Planning)" : ""}`, c: "bg-emerald-50 text-emerald-700 ring-emerald-100" }
                      : r.status === "short" ? { t: "None of the choices covers this floor", c: "bg-red-50 text-red-700 ring-red-100" }
                      : r.status === "none" ? { t: "Sales has not picked a carpet", c: "bg-amber-50 text-amber-700 ring-amber-100" }
                      : { t: "Not decided yet", c: "bg-amber-50 text-amber-700 ring-amber-100" };
                    return (
                      <div key={r.key} className="rounded-xl ring-1 ring-gray-200 p-3">
                        <div className="flex items-center gap-2 flex-wrap">
                          {many ? <>
                            <span className="text-sm font-semibold text-gray-900">{rs.length} floors · same carpets</span>
                            <span className="text-[11px] text-gray-500">{r.date ? dayLbl(r.date) : ""}</span>
                            <span className="text-[11px] text-gray-500 tabular-nums">· {Math.round(rs.reduce((a, x) => a + (Number(x.area) || 0), 0))} sqft in all</span>
                          </> : <>
                            <span className="text-sm font-semibold text-gray-900">{r.zoneName}</span>
                            <span className="text-[11px] text-gray-500">{[r.fnLabel, r.date && dayLbl(r.date)].filter(Boolean).join(" · ")}</span>
                            <span className="text-[11px] text-gray-500 tabular-nums">· {r.dims} = {Math.round(r.area)} sqft</span>
                          </>}
                          <span className={"ml-auto text-[11px] font-semibold px-2 py-0.5 rounded-full ring-1 " + chip.c}>{chip.t}</span>
                        </div>
                        {many && (
                          <ul className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-[11.5px] text-gray-700">
                            {rs.map(x => <li key={x.key} className="tabular-nums"><span className="font-semibold">{x.zoneName}</span> <span className="text-gray-500">({x.fnLabel}) {x.dims} = {Math.round(x.area)} sqft</span></li>)}
                          </ul>
                        )}
                        {r.options.length === 0 ? (
                          <div className="mt-2 text-xs text-gray-500">Nothing to choose from yet — ask sales to pick up to three carpets in Build (Platform → Carpet).</div>
                        ) : (
                          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                            {r.options.map(o0 => {
                              const o = many ? optAll(o0) : o0;
                              const on = o.id === r.decidedId;
                              const ph = o.item ? (o.item.img || (Array.isArray(o.item.photoUrls) && o.item.photoUrls[0]) || "") : "";
                              return (
                                <div key={o.id} className={"rounded-lg p-2 flex flex-col gap-2 ring-1 " + (on ? "ring-emerald-400 bg-emerald-50/60" : "ring-gray-200 bg-white")}>
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="shrink-0 w-5 h-5 rounded-full bg-gray-900 text-white text-[10px] font-bold flex items-center justify-center" title={RANK[o.rank] + " choice"}>{o.rank + 1}</span>
                                    {ph ? <img src={thumbUrl(ph, 96)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(ph)} className="w-12 h-12 rounded-md object-cover border border-gray-200 cursor-zoom-in shrink-0" /> : <span className="w-12 h-12 rounded-md bg-gray-100 shrink-0" />}
                                    <div className="min-w-0">
                                      <div className="text-[13px] font-semibold text-gray-900 truncate" title={o.name}>{o.name}</div>
                                      <div className={"text-[11px] tabular-nums " + (!o.known ? "text-gray-500" : o.enough ? "text-emerald-700" : "text-red-600")}>
                                        {!o.known ? "Stock not known" : o.enough ? `✓ ${Math.round(o.free)} sqft free · covers it` : `${Math.round(o.free)} sqft free · short ${Math.round(o.short)}`}
                                      </div>
                                      {o.reuse && <div className="text-[10.5px] font-semibold text-orange-600" title="Already laid at this venue on this date for another event — it stays down, so it can be reused here">⇄ In use here: {[...(o.reuse.siblings || []), ...(o.reuse.who || [])].join(", ")}{o.reuse.qty > 0 ? ` · ${Math.round(o.reuse.qty)} sqft laid` : ""} — reusable</div>}
                                      {!on && r.suggestedId === o.id && !r.decidedId && <div className="text-[10.5px] font-semibold text-sky-700">Suggested</div>}
                                    </div>
                                  </div>
                                  {on && r.byDefault
                                    ? <div className="text-[12px] font-semibold rounded-md px-2 py-1 bg-emerald-50 text-emerald-700 ring-1 ring-emerald-300 text-center" title="Sales' 1st choice is used unless you choose another carpet below">✓ 1st choice · default</div>
                                    : on
                                    ? <button type="button" onClick={() => undecide(keys)} className="text-[12px] font-semibold rounded-md px-2 py-1 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer" title="Chosen — tap to undo">✓ Using this · undo</button>
                                    : <button type="button" disabled={o.known && !o.enough} onClick={() => decide(rs, o)}
                                        title={o.known && !o.enough ? `Short on this date — only ${Math.round(o.free)} sqft free (+${Math.round(o.reuse?.qty || 0)} laid here), the floor needs ${Math.round(r.area)}` : undefined}
                                        className={"text-[12px] font-semibold rounded-md px-2 py-1 ring-1 " + (o.known && !o.enough ? "ring-gray-200 text-gray-400 cursor-not-allowed" : "ring-gray-300 text-gray-800 hover:bg-gray-50 cursor-pointer")}>Use this</button>}
                                  {!on && !(o.known && !o.enough) && (() => { const n = sameCarpetRows(o).length; return n > 1 ? (
                                    <button type="button" onClick={() => decideAll(o)} title={`Use ${o.name} on every floor that has it as a choice and is not decided yet`}
                                      className="text-[12px] font-semibold rounded-md px-2 py-1 bg-gray-100 text-gray-800 hover:bg-gray-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1">Use on all {n} floors</button>
                                  ) : null; })()}
                                </div>
                              );
                            })}
                          </div>
                        )}
                        {/* ── NONE OF SALES' CHOICES AVAILABLE? ── Planning can pick any carpet in stock by hand, in the same availability
                            picker Build uses (free sqft for this floor's date; short ones cannot be picked). */}
                        {(() => {
                          const anyCovers = r.options.some(o => o.enough);
                          const mph = r.manual && r.manual.item ? (r.manual.item.img || (Array.isArray(r.manual.item.photoUrls) && r.manual.item.photoUrls[0]) || "") : "";
                          return (
                            <div className="mt-3 pt-2.5 border-t border-gray-100">
                              {r.other && (
                                <div className="mb-2 rounded-lg p-2 flex items-center gap-2 ring-1 ring-emerald-400 bg-emerald-50/60">
                                  <span className="w-12 h-12 rounded-md bg-gray-100 shrink-0 flex items-center justify-center text-lg" aria-hidden="true">🛒</span>
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-semibold text-gray-900">Arranged separately</div>
                                    <div className="text-[11px] text-emerald-700">The carpet for this floor is bought or hired outside stock.</div>
                                  </div>
                                  <button type="button" onClick={() => undecide(keys)} className="shrink-0 text-[12px] font-semibold rounded-md px-2 py-1 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer" title="Chosen — tap to undo">✓ Using this · undo</button>
                                </div>
                              )}
                              {r.manual && (
                                <div className="mb-2 rounded-lg p-2 flex items-center gap-2 ring-1 ring-emerald-400 bg-emerald-50/60">
                                  {mph ? <img src={thumbUrl(mph, 96)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(mph)} className="w-12 h-12 rounded-md object-cover border border-gray-200 cursor-zoom-in shrink-0" /> : <span className="w-12 h-12 rounded-md bg-gray-100 shrink-0" />}
                                  <div className="min-w-0 flex-1">
                                    <div className="text-[13px] font-semibold text-gray-900 truncate" title={r.manual.name}>{r.manual.name}</div>
                                    <div className={"text-[11px] tabular-nums " + (r.manual.enough ? "text-emerald-700" : "text-red-600")}>{r.manual.known ? `${Math.round(r.manual.free)} sqft free` : "Stock not known"} · picked in Planning, not one of sales' choices</div>
                                  </div>
                                  <button type="button" onClick={() => undecide(keys)} className="shrink-0 text-[12px] font-semibold rounded-md px-2 py-1 bg-emerald-600 text-white hover:bg-emerald-700 cursor-pointer" title="Chosen — tap to undo">✓ Using this · undo</button>
                                </div>
                              )}
                              <button type="button" onClick={() => setCarpetMore(r.key)}
                                className={"text-[12px] font-semibold rounded-md px-2.5 py-1 ring-1 cursor-pointer " + (!anyCovers && !r.manual ? "ring-red-300 text-red-700 bg-red-50 hover:bg-red-100" : "ring-gray-300 text-gray-700 hover:bg-gray-50")}>
                                {!anyCovers && !r.manual && r.options.length ? "None of these is available — choose another carpet…" : r.manual ? "Choose a different carpet…" : "Choose another carpet…"}
                              </button>
                              {!r.other && (
                                <button type="button" onClick={() => decideOther(rs)} title="No stock carpet can be used for this floor — the carpet is bought or hired outside stock"
                                  className="ml-2 text-[12px] font-semibold rounded-md px-2.5 py-1 ring-1 ring-gray-300 text-gray-700 hover:bg-gray-50 cursor-pointer">Arrange separately (not from stock)</button>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                  {carpetMore && (() => {
                    const r = plan.rows.find(x => x.key === carpetMore);
                    if (!r) return null;
                    // every carpet in stock with this floor's date free sqft; sales' own choices carry their rank
                    const all = carpetStockFor(r, inventory, blocks, sel?.id, eventOrders, plan.rows, sel?.deptOps?.Tenting?.carpetChoice || {}).map(o => ({ ...o, rank: r.options.find(x => x.id === o.id)?.rank ?? null }));
                    return (
                      <CarpetPickerModal floor={r} options={all} selectedId={r.decidedId} dateLabel={dayLbl(r.date)}
                        onClose={() => setCarpetMore(null)}
                        onSave={(o) => { decide(groupOfKey(r.key).length ? groupOfKey(r.key) : r, o, o.rank === null); setCarpetMore(null); }} />
                    );
                  })()}
                </div>
              </div>
              );
            })()}
            {dept === "Fabric" && elementPlanOf().rows.length > 0 && (() => {
              const choiceAll = deptData.itemChoice || {};
              // A decision remembers the date and function it was made for, so it can never land on another element if functions are later
              // removed or renumbered in Studio (carpetPlan.validDecision).
              const put = (r, entry) => saveDept({ itemChoice: { ...choiceAll, [r.key]: { ...entry, date: r.date, fnType: r.fnLabel, by: authUser?.name || "—", at: Date.now() } } });
              return (
                <ElementChoicePlan className={modalCls("fabreq")} plan={elementPlanOf()} onZoom={setZoomImg} notice={choiceStockNote}
                  stockOf={(r) => elementStockFor(r, inventory, blocks, sel?.id, sel?.functionsDetail, elementPlanOf().rows, choiceAll)}
                  onDecide={(r, o, byHand) => put(r, { id: o.id, name: o.name, ...(byHand ? { manual: true } : {}) })}
                  // The same design on every undecided row that offers it (and is not short there) — the
                  // overlay / cushion version of the Carpet plan's "Use on all N floors".
                  onDecideAll={(o) => {
                    const next = { ...choiceAll };
                    elementPlanOf().rows.filter(x => (x.status !== "decided" || x.byDefault) && x.options.some(p => p.id === o.id && !(p.known && !p.enough)))
                      .forEach(x => { next[x.key] = { id: o.id, name: o.name, date: x.date, fnType: x.fnLabel, by: authUser?.name || "—", at: Date.now() }; });
                    saveDept({ itemChoice: next });
                  }}
                  onOther={(r) => put(r, { other: true, name: "Arranged separately" })}
                  onUndo={(key) => { const n2 = { ...choiceAll }; delete n2[key]; saveDept({ itemChoice: n2 }); }} />
              );
            })()}
            {dept === "Tenting" && trussPlanOf().length > 0 && (
              <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("truss")}>
                <div className="px-3 sm:px-4 py-3 bg-gray-50 flex items-center gap-3">
                  <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🏗️</span>
                  <div className="min-w-0 flex-1">
                    <div className="text-[15px] font-semibold text-gray-900">Truss plan</div>
                    <div className="text-xs text-gray-500">Every truss on this event — what to build, and the fabric it takes.</div>
                  </div>
                </div>
                <div className="p-3 sm:p-4 space-y-3">
                  {(() => {
                    const fnCount = new Set(trussPlanOf().map(z => z.fi)).size;
                    const cfgLabel = (c) => c === "u_only" ? "U Truss" : c === "half_box" ? "Half Box" : c === "full_box" ? "Full Box" : "—";
                    const numCls = "text-[13px] text-center rounded-md ring-1 ring-gray-200 bg-white px-1 py-0.5 tabular-nums font-semibold text-gray-900";
                    const tileBox = (label, children) => (
                      <div className="flex-1 min-w-[180px] rounded-lg bg-gray-50 px-3 py-2">
                        <div className="text-[11px] font-bold uppercase tracking-wide text-gray-500">{label}</div>
                        {children}
                      </div>
                    );
                    const allocChips = (allocs, unit) => (Array.isArray(allocs) && allocs.length) ? allocs.map((a, i) => <span key={i} className="inline-flex items-center gap-1 rounded bg-gray-100 px-1.5 py-0.5 text-[12px]"><b className="text-gray-800">{a.colour}</b><span className="text-gray-500">×{a.qty}{unit}</span></span>) : <span className="text-[12px] text-gray-400">not allocated in Deal Check</span>;
                    // Function tabs on top (owner ask 2026-12-02): "All" + one per function that has a truss, in date order
                    const planFns = [];
                    trussPlanOf().forEach(z => { if (!planFns.some(f => f.fi === z.fi)) planFns.push({ fi: z.fi, name: z.fn?.type || `Function ${z.fi + 1}`, date: z.fn?.date || "", n: 0 }); });
                    trussPlanOf().forEach(z => { const f = planFns.find(x => x.fi === z.fi); if (f) f.n += 1; });
                    planFns.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.fi - b.fi);
                    const fnSel = planFns.some(f => f.fi === trussPlanFn) ? trussPlanFn : null;
                    const fnTab = (key, label, sub, n, on, onClick) => (
                      <button key={key} type="button" onClick={onClick} aria-pressed={on}
                        className={"shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12.5px] font-semibold ring-1 transition-colors " + (on ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50")}>
                        {label}{sub && <span className={"text-[11px] font-medium tabular-nums " + (on ? "text-gray-300" : "text-gray-400")}>{sub}</span>}
                        <span className={"text-[11px] tabular-nums " + (on ? "text-gray-300" : "text-gray-400")}>· {n}</span>
                      </button>
                    );
                    const fnTabs = planFns.length > 1 ? (
                      <div key="fn-tabs" className="flex gap-1.5 overflow-x-auto pb-0.5">
                        {fnTab("all", "All", "", trussPlanOf().length, fnSel === null, () => setTrussPlanFn(null))}
                        {planFns.map(f => fnTab(f.fi, f.name, f.date ? shortDate(f.date) : "", f.n, fnSel === f.fi, () => setTrussPlanFn(f.fi)))}
                      </div>
                    ) : null;
                    return [fnTabs, ...trussPlanOf().filter(z => fnSel === null || z.fi === fnSel).map(z => {
                      const { pv, row, fab } = z; const topo = pv.topology, costs = pv.costs || {};
                      const dL = parseFloat(row.dims?.L) || 0, dW = parseFloat(row.dims?.W) || 0, dH = parseFloat(row.dims?.H) || 0;
                      const phyL = topo.physicalL ? Math.round(topo.physicalL * 100) / 100 : 0, phyW = topo.physicalW ? Math.round(topo.physicalW * 100) / 100 : 0;
                      const fabRows = fab ? [
                        fab.maskingPieces > 0 && { ic: "🧱", label: "Wall Masking", needN: fab.maskingPieces, allocs: row.maskingAllocation, unit: "pc", part: "masking", stockKey: "maskingStock", qtyField: "stockPieces" },
                        fab.lizaKg > 0 && { ic: "🧣", label: "Liza", needN: fab.lizaKg, note: [fab.lizaModel === "wrap+ceiling" ? `wrap ${roundKg(fab.lizaWrapKg)}kg + ceiling ${roundKg(fab.lizaCeilingKg)}kg` : fab.lizaModel === "wrap" ? (fab.platLizaKg > 0 ? `wrap ${roundKg(fab.lizaWrapKg)}kg` : "wrap only") : null, fab.platLizaKg > 0 ? `${roundKg(fab.platLizaKg)}kg platform` : null].filter(Boolean).join(" + "), allocs: row.lizaAllocation, unit: "kg", part: "liza", stockKey: "lizaStock", qtyField: "stockKg" },
                        fab.curtainPieces > 0 && { ic: "🎀", label: "Velvet Curtains", needN: fab.curtainPieces, allocs: row.curtainAllocation, unit: "pc", part: "curtain", stockKey: "curtainStock", qtyField: "stockPieces" },
                      ].filter(Boolean).map(f => {
                        // The dept head's own colour pick (deptOps.trussFabric, IMS-owned, kept across
                        // every sync) wins over Deal Check's allocation.
                        const ek = `${z.key}|${f.part}`;
                        const own = deptData.trussFabric && Array.isArray(deptData.trussFabric[ek]) ? deptData.trussFabric[ek] : null;
                        // else what Deal Check recorded for this truss row at the last sync (it weighs a saved colour against the Fabric Palette), else the row's saved colour
                        const rec = (Array.isArray(sel?.fabricPlan?.rows) ? sel.fabricPlan.rows : []).filter(r => r.kind === f.part && r.fi === z.fi && r.zk === z.zk && (r.ri || 0) === (z.ri || 0)).map(r => ({ colour: r.colour, qty: r.qty }));
                        return { ...f, ek, need: `${qtyShown(f.needN, f.unit)}${f.unit}`, allocs: own || (rec.length ? rec : f.allocs), own: !!own };
                      }) : [];
                      // ── THE DEPARTMENT'S OWN EDITS ── deptOps.trussPlan[key]: demand / footprint sizes,
                      // pillar + beam groups, batta. IMS-owned, so every Studio sync leaves them alone;
                      // anything not edited keeps showing Deal Check's own figure.
                      const ed = (deptData.trussPlan && deptData.trussPlan[z.key]) || null;
                      const saveEd = (patch) => saveDept({ trussPlan: { ...(deptData.trussPlan || {}), [z.key]: { ...(ed || {}), ...patch } } });
                      const resetEd = () => { const n2 = { ...(deptData.trussPlan || {}) }; delete n2[z.key]; saveDept({ trussPlan: n2 }); };
                      const physBase = pv.config === "u_only" ? { W: phyL, H: dH } : { W: phyW, D: phyL, H: dH };
                      // Real stock pieces, not the ideal pre-stock-rounding topology length — same
                      // reasoning/resolver as DealCheckOverlay.jsx's Tenting rollup and DCTrussTab.jsx's
                      // own Pillars/Beams tiles (see either's comment): a pillar/beam named by a length
                      // no stock size can make in one piece used to default into this editable group
                      // untouched. Only the DEFAULT changes — a dept head's own saved edit (ed.pillars/
                      // ed.beams) always wins, same as before.
                      const matInv = trussInvForMaterial(trussInv, row.trussMaterial);
                      // markBeams (the pillars): a pillar made up with a beam at the ground (resolvePillarHeight - 14 ft = 12 ft pillar + 2 ft beam)
                      // keeps that piece apart, tagged beam: true (owner ask 2026-11-18) - shown "(Beam)" here and in the PDF, and kept in an edit
                      const realGroupsOf = (arr, resolver, markBeams = false) => { const m = {}; (arr || []).forEach(x => { (resolver(x, matInv).pieces || []).forEach(pc => { const k = `${markBeams && pc.type === "beam" ? "b" : "p"}|${pc.size}`; m[k] = (m[k] || 0) + pc.qty; }); }); return Object.entries(m).map(([k, n]) => { const [kind, len] = k.split("|"); return { len: Number(len), n, ...(kind === "b" ? { beam: true } : {}) }; }).sort((a, b) => b.len - a.len || (a.beam ? 1 : 0) - (b.beam ? 1 : 0)); };
                      const pillarGroups = Array.isArray(ed?.pillars) ? ed.pillars : realGroupsOf(topo.pillars, (p, inv) => resolvePillarHeight(p.H, inv), true);
                      // Pillars / beams the stock sizes cannot make (a 9 ft pillar when only 10 and 12 ft are held) left the tiles
                      // above without them, as if none were needed - said out loud under the tiles (the Setup Book lists them too).
                      const cannotMake = (arr, resolver, lenOf) => { const m = {}; (arr || []).forEach(x => { if (!(resolver(x, matInv).pieces || []).length) { const L = Number(lenOf(x)) || 0; if (L > 0) m[L] = (m[L] || 0) + 1; } }); return Object.entries(m).map(([L, k]) => `${k} × ${L} ft`); };
                      const missingPillars = Array.isArray(ed?.pillars) ? [] : cannotMake(topo.pillars, (p, inv) => resolvePillarHeight(p.H, inv), p => p.H);
                      const missingBeams = Array.isArray(ed?.beams) ? [] : cannotMake(topo.beams, (b, inv) => resolveBeamSegment(b.lengthFt, inv), b => b.lengthFt);
                      const beamGroups = Array.isArray(ed?.beams) ? ed.beams : realGroupsOf(topo.beams, (b, inv) => resolveBeamSegment(b.lengthFt, inv));
                      const countOfG = (gs) => gs.reduce((a, g) => a + (Number(g.n) || 0), 0);
                      const nPillars = Array.isArray(ed?.pillars) ? countOfG(pillarGroups) : topo.pillars.length;
                      const nBeams = Array.isArray(ed?.beams) ? countOfG(beamGroups) : topo.beams.length;
                      // Real piece counts for the group tile headers below — pillarGroups/beamGroups
                      // are real resolved pieces by default now (see their own comment above), so the
                      // header must match or "Beams (2)" would sit over a list of 4 real pieces. nPillars/
                      // nBeams above stay as the ideal/structural count for the "Method... N beam segment"
                      // summary line, same distinction DCTrussTab.jsx's own tile vs. summary line draws.
                      const pillarPieceCount = countOfG(pillarGroups);
                      const beamPieceCount = countOfG(beamGroups);
                      const dimsTile = (label, key, base) => {
                        const v = { ...base, ...(ed?.[key] || {}) };
                        const set = (f, val) => saveEd({ [key]: { ...(ed?.[key] || {}), [f]: val } });
                        const inp = (f) => <input type="number" min="0" step="0.5" value={v[f] ?? ""} onChange={e => set(f, e.target.value === "" ? "" : Number(e.target.value))} className={numCls + " w-14"} />;
                        return tileBox(label, (
                          <div className="mt-1 flex items-center gap-1 flex-wrap text-[12.5px] text-gray-500">
                            {inp("W")}<span>W ×</span>{base.D !== undefined && <>{inp("D")}<span>D ×</span></>}{inp("H")}<span>H ft</span>
                          </div>
                        ));
                      };
                      // no "= N RFT" total under the rows (owner ask 2026-12-02: confusing beside the piece counts)
                      const groupTile = (label, field, groups) => {
                        const setG = (i, patch) => saveEd({ [field]: groups.map((g, j) => j === i ? { ...g, ...patch } : g) });
                        return tileBox(label, (
                          <div className="mt-1 space-y-1">
                            {groups.map((g, i) => (
                              <div key={i} className="flex items-center gap-1 text-[12.5px] text-gray-500">
                                <input type="number" min="0" step="1" value={g.n ?? ""} onChange={e => setG(i, { n: e.target.value === "" ? "" : Number(e.target.value) })} className={numCls + " w-12"} />
                                <span>×</span>
                                <input type="number" min="0" step="0.5" value={g.len ?? ""} onChange={e => setG(i, { len: e.target.value === "" ? "" : Number(e.target.value) })} className={numCls + " w-14"} />
                                <span>ft</span>
                                {g.beam && <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-700 ring-1 ring-amber-200" title="A beam set at the ground under a pillar to make up its height - load it from the beams">Beam</span>}
                                <button onClick={async () => { if (await askDelete("Remove this row?")) saveEd({ [field]: groups.filter((_, j) => j !== i) }); }} className="text-gray-300 hover:text-red-500 text-sm leading-none" title="Remove this row">×</button>
                              </div>
                            ))}
                            <div className="flex items-center gap-2 text-[12px]">
                              <button onClick={() => saveEd({ [field]: [...groups, { n: 1, len: groups[0]?.len || 10 }] })} className="font-semibold text-blue-600 hover:underline">+ add</button>
                            </div>
                          </div>
                        ));
                      };
                      // No Batta tile here (owner ask 2026-12-02): Batta has its own line in the inventory list above.
                      return (
                        <div key={z.key} className="rounded-xl border border-gray-200 border-l-4 border-l-amber-400 p-3">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[15px] font-bold text-gray-900">{z.zLabel}</span>
                            <span className="text-[11px] font-bold uppercase tracking-wide rounded px-2 py-0.5 bg-amber-50 text-amber-700">{cfgLabel(pv.config)}</span>
                            {fnCount > 1 && <span className="text-[12px] text-gray-500">{z.fn?.type || `Function ${z.fi + 1}`}{z.fn?.date ? ` · ${z.fn.date}` : ""}</span>}
                            <span className="text-[12px] text-gray-500">{row.trussMaterial ? String(row.trussMaterial) : "iron"} · {row.useNewFabric ? "New" : "Old"} fabric{row.noFabric ? " · no fabric" : ""}</span>
                          </div>
                          <div className="text-[12.5px] text-gray-600 mt-1 flex items-center gap-2 flex-wrap">
                            <span>Method {topo.method} · {nPillars} pillar{nPillars === 1 ? "" : "s"} · {nBeams} beam segment{nBeams === 1 ? "" : "s"} · {topo.totals?.totalJoints || 0} joint{(topo.totals?.totalJoints || 0) === 1 ? "" : "s"} expected</span>
                            {ed && <span className="text-[10.5px] text-indigo-600 font-semibold">· set here</span>}
                            {ed && <button onClick={resetEd} className="text-[11.5px] font-semibold text-gray-500 hover:text-gray-800">↺ back to Deal Check plan</button>}
                          </div>
                          <div className="flex flex-wrap gap-2 mt-2">
                            {dimsTile("Physical footprint", "physical", physBase)}
                          </div>
                          {(() => {
                            // The same plan drawing the Setup Book PDF prints (lib/ims/trussDiagramSvg), each bay split into the
                            // real stock pieces it is built from - owner ask 2026-12-02. Built from Deal Check's topology, so a
                            // dept head's own Beams edit below redraws each bay from the edited sizes (lib/ims/trussPlanEdits, owner ask 2026-12-02).
                            const d = trussDiagramSvg(topo, {
                              maxHeightPx: 320, maxWidthPx: 640,
                              resolveBay: editedBayResolver(Array.isArray(ed?.beams) ? ed.beams : null, (len) => (resolveBeamSegment(len, matInv).pieces || []).flatMap(p => Array(Math.max(1, Number(p.qty) || 1)).fill(Number(p.size) || 0)).filter(n => n > 0)),
                            });
                            if (!d) return null;
                            return (
                              <div className="mt-2 rounded-lg bg-gray-50 px-3 py-2">
                                <div className="text-[11px] font-bold uppercase tracking-wide text-gray-500">Layout{d.qty > 1 ? ` · × ${d.qty}` : ""}</div>
                                <div className="mt-1 overflow-x-auto [&_svg]:block" dangerouslySetInnerHTML={{ __html: d.svg }} />
                              </div>
                            );
                          })()}
                          <div className="flex flex-wrap gap-2 mt-2">
                            {groupTile(`🏛️ Pillars (${pillarPieceCount})`, "pillars", pillarGroups)}
                            {groupTile(`🔗 Beams (${beamPieceCount})`, "beams", beamGroups)}
                          </div>
                          {(missingPillars.length > 0 || missingBeams.length > 0) && (
                            <div className="mt-2 text-[12px] font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                              ⚠ Not in stock sizes - arrange separately: {[...missingPillars.map(x => `pillar ${x}`), ...missingBeams.map(x => `beam ${x}`)].join(", ")}
                            </div>
                          )}
                          {fabRows.length > 0 && (
                            // shut by default (owner ask 2026-12-02) - the closed line still names each fabric and how much it needs
                            <details className="group mt-2 rounded-lg border border-dashed border-gray-300 p-2">
                              <summary className="flex items-center gap-1.5 cursor-pointer select-none list-none [&::-webkit-details-marker]:hidden">
                                <span aria-hidden="true" className="text-[10px] text-gray-400 transition-transform group-open:rotate-90">▶</span>
                                <span className="text-[11px] font-bold uppercase tracking-wide text-gray-500">🧵 Fabric allocation</span>
                                <span className="text-[11.5px] text-gray-400 truncate">· {fabRows.map(f => `${f.label} ${f.need}`).join(" · ")}</span>
                              </summary>
                              <div className="flex flex-wrap gap-2 mt-1.5">
                                {fabRows.map(f => (
                                  <div key={f.label} className="flex-1 min-w-[240px] rounded-lg bg-white border border-gray-200 border-l-2 border-l-emerald-400 px-2.5 py-2">
                                    <div className="flex items-start gap-2">
                                      <div className="text-[13px] flex-1 min-w-0"><span className="mr-1">{f.ic}</span><b className="text-gray-900">{f.label}</b> <span className="text-gray-500">· {f.need} needed</span>{f.note && <span className="text-[11px] italic text-gray-400"> ({f.note})</span>}{dcFabricMultOf(row, f.part) !== 1 && <span className="text-[11px] font-semibold text-indigo-600"> ×{dcFabricMultOf(row, f.part)}</span>}</div>
                                      <button onClick={() => setTrussFabEdit(trussFabEdit === f.ek ? null : f.ek)} className="shrink-0 text-[11.5px] font-semibold rounded-md px-2 py-0.5 ring-1 ring-gray-200 bg-gray-50 hover:bg-white">🎨 {trussFabEdit === f.ek ? "Done" : "Edit"}</button>
                                    </div>
                                    <div className="mt-1 flex flex-wrap gap-1 items-center">{allocChips(f.allocs, f.unit)}{f.own && <span className="text-[10.5px] text-indigo-600 font-semibold">· set here</span>}</div>
                                    {trussFabEdit === f.ek && (() => {
                                      // The department's own pick: a colour from IMS fabric stock, a qty per colour.
                                      const stock = Array.isArray(trussInv?.[f.stockKey]) ? trussInv[f.stockKey] : [];
                                      const cur = Array.isArray(f.allocs) && f.allocs.length ? f.allocs : [{ colour: "", qty: Math.ceil(f.needN) }];
                                      const save = (next) => saveDept({ trussFabric: { ...(deptData.trussFabric || {}), [f.ek]: next } });
                                      const setAt = (i, patch) => save(cur.map((a, j) => j === i ? { ...a, ...patch } : a));
                                      const sum = cur.reduce((a, x) => a + (Number(x.qty) || 0), 0);
                                      const resetOwn = () => { const n2 = { ...(deptData.trussFabric || {}) }; delete n2[f.ek]; saveDept({ trussFabric: n2 }); };
                                      return (
                                        <div className="mt-2 space-y-1.5 border-t border-gray-100 pt-2">
                                          {cur.map((a, i) => (
                                            <div key={i} className="flex items-center gap-1.5">
                                              <select value={a.colour || ""} onChange={e => setAt(i, { colour: e.target.value })} className="flex-1 min-w-0 text-[12px] rounded-md ring-1 ring-gray-200 px-1.5 py-1 bg-white">
                                                <option value="">Pick colour…</option>
                                                {stock.map(st => <option key={st.colour} value={st.colour}>{st.colour} · {Number(st[f.qtyField]) || 0}{f.unit} in stock</option>)}
                                              </select>
                                              <input type="number" min="0" step="0.1" value={a.qty ?? ""} onChange={e => setAt(i, { qty: e.target.value === "" ? 0 : Number(e.target.value) })} className="w-16 text-[12px] text-center rounded-md ring-1 ring-gray-200 px-1 py-1" />
                                              <span className="text-[11px] text-gray-400">{f.unit}</span>
                                              {cur.length > 1 && <button onClick={async () => { if (await askDelete("Remove this colour?")) save(cur.filter((_, j) => j !== i)); }} className="text-gray-300 hover:text-red-500 text-sm" title="Remove this colour">×</button>}
                                            </div>
                                          ))}
                                          <div className="flex items-center gap-2 text-[11.5px]">
                                            <button onClick={() => save([...cur, { colour: "", qty: 0 }])} className="font-semibold text-blue-600 hover:underline">+ colour</button>
                                            <span className={sum < f.needN ? "text-amber-600" : "text-gray-500"}>{qtyShown(Math.round(sum * 100) / 100, f.unit)} of {f.need}</span>
                                            {f.own && <button onClick={resetOwn} className="ml-auto font-semibold text-gray-500 hover:text-gray-800">↺ back to Deal Check pick</button>}
                                          </div>
                                        </div>
                                      );
                                    })()}
                                  </div>
                                ))}
                              </div>
                            </details>
                          )}
                          {pv.source === "default-on-forget" && <div className="mt-2 text-[12px] text-amber-700">ℹ️ Truss type not picked — defaulted to Half Box</div>}
                          {(pv.warnings || []).filter(w => !/cost preview|not picked/i.test(w)).map((w, i) => <div key={i} className="mt-1 text-[12px] text-red-600">⚠️ {w}</div>)}
                        </div>
                      );
                    })];
                  })()}
                </div>
              </div>
            )}

            {/* ── 📜 CHALLAN HISTORY ── this event's trips (lib/ims/challanHistory), each challan downloadable here (lib/ims/challanPdf) */}
            {modal === "challans" && sel && (
              <ChallanHistoryTab eventOrders={eventOrders} eventId={sel.id} inventory={inventory} trussInv={trussInv} authUser={authUser} />
            )}

            {SHOW_DISMANTLE_IN_PLANNING && dismantleItems.length > 0 && (
              <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("dism")}>
                <div className="px-3 sm:px-4 py-3 bg-gray-50">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">🔁</span>
                    <div className="min-w-0 flex-1 text-[15px] font-semibold text-gray-900">Dismantle plan</div>
                  </div>
                  <div className="mt-1.5 text-xs text-gray-500 leading-relaxed">Split items across sites; the rest go to production house.</div>
                </div>
                {/* ── SITE CHOOSER ──
                    Each site named here becomes a column in the matrix below, which is the thing
                    the old "Transfer sites:" sentence never said. The label is now an uppercase
                    eyebrow like every other section marker on the page, and the count sits with
                    it so the row states what it has done rather than just what it is.
                    The sky wash is gone: it tinted a strip across a white card for no reason
                    other than that the sites are sky-coloured elsewhere. */}
                <div className="px-3 sm:px-4 pt-0 pb-3 sm:py-2.5 bg-gray-50">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500 shrink-0">
                      Transfer sites
                      {dismantleSites.length > 0 && <span className="ml-1.5 text-gray-400 tabular-nums">{dismantleSites.length}</span>}
                    </span>
                    {dismantleSites.map(s => (
                      /* The × is a real target now, not a 10px glyph tucked against the text —
                         and it only turns red on hover, so a destructive control is not shouting
                         from a row you are only reading. */
                      <span key={s.id} className="group inline-flex items-center gap-1.5 text-xs font-semibold bg-white ring-1 ring-sky-200 text-sky-800 rounded-lg pl-2.5 pr-1 py-1">
                        {/* Drawn arrow: the ↪️ emoji renders as a blue tile on iOS and Windows. */}
                        <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="text-sky-500 shrink-0">
                          <path d="M3 4v3.5A2.5 2.5 0 0 0 5.5 10H13M10 7l3 3-3 3" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                        </svg>
                        <span className="truncate max-w-[220px]">{s.name}</span>
                        {s.date && <span className="font-normal text-sky-500 tabular-nums">{s.date}</span>}
                        {(() => { const v = venueOfEvent((eventOrders || []).find(x => x.id === s.id)); return v ? <span className="font-normal text-sky-500 truncate max-w-[160px]">· {v}</span> : null; })()}
                        <button onClick={() => removeDismantleSite(s.id)} title={`Remove ${s.name}`} aria-label={`Remove ${s.name}`}
                          className="ml-0.5 w-5 h-5 rounded-md flex items-center justify-center text-sky-300 hover:text-red-600 hover:bg-red-50 transition">×</button>
                      </span>
                    ))}
                    {(() => {
                      const allOpts = nearbyTransferEvents.filter(({ e }) => !dismantleSites.some(s => s.id === e.id));
                      // guest name / venue / date, forgiving of case, order, punctuation and a typo; best match first
                      const opts = rankSites(allOpts, siteQuery, venueOfEvent);
                      const hi = Math.min(siteHi, Math.max(0, opts.length - 1));
                      const pickSite = (e) => { addDismantleSite(e.id); setSiteMenu(false); };
                      return (
                        <div className="relative">
                          <button ref={siteBtnRef} type="button" onClick={() => setSiteMenu(o => !o)}
                            aria-haspopup="listbox" aria-expanded={siteMenu}
                            className={"inline-flex items-center gap-1.5 rounded-lg bg-white ring-1 px-3 py-1.5 text-xs font-semibold transition " + (siteMenu ? "ring-blue-400 text-blue-700" : "ring-gray-200 hover:ring-gray-300 text-gray-700")}>
                            <span aria-hidden="true" className="text-gray-400">＋</span>
                            Add a site
                            <svg width="11" height="11" viewBox="0 0 14 14" fill="none" aria-hidden="true" className={"text-gray-400 transition-transform " + (siteMenu ? "rotate-180" : "")}>
                              <path d="M3.5 5 L7 8.5 L10.5 5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                            </svg>
                          </button>
                          {siteMenu && (
                            <div role="listbox" style={{ position: "fixed", top: siteMenuPos.top, left: siteMenuPos.left, width: siteMenuPos.width, zIndex: 60 }}
                              className="rounded-xl bg-white shadow-[0_4px_12px_rgba(16,24,40,0.1),0_16px_40px_-12px_rgba(16,24,40,0.3)] ring-1 ring-gray-200 overflow-hidden">
                              <div className="px-3 py-2 bg-gray-50 text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-500">
                                Send items to another event
                              </div>
                              {allOpts.length > 0 && (
                                <div className="px-2.5 pt-2.5 pb-2 border-b border-gray-100">
                                  <div className="relative">
                                    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none">
                                      <circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.6" /><path d="M10.5 10.5 L14 14" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                                    </svg>
                                    <input autoFocus type="search" value={siteQuery} placeholder="Search guest name or venue…"
                                      aria-label="Search guest name or venue" autoComplete="off" spellCheck={false}
                                      onChange={(ev) => { setSiteQuery(ev.target.value); setSiteHi(0); }}
                                      onKeyDown={(ev) => {
                                        if (ev.key === "ArrowDown") { ev.preventDefault(); setSiteHi(Math.min(hi + 1, opts.length - 1)); }
                                        else if (ev.key === "ArrowUp") { ev.preventDefault(); setSiteHi(Math.max(hi - 1, 0)); }
                                        else if (ev.key === "Enter") { ev.preventDefault(); if (opts[hi]) pickSite(opts[hi].e); }
                                      }}
                                      className="w-full h-9 rounded-lg bg-gray-50 ring-1 ring-gray-200 pl-8 pr-8 text-[13px] text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:bg-white [&::-webkit-search-cancel-button]:hidden" />
                                    {siteQuery && (
                                      <button type="button" onClick={() => { setSiteQuery(""); setSiteHi(0); }} aria-label="Clear search" title="Clear"
                                        className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md flex items-center justify-center text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer">×</button>
                                    )}
                                  </div>
                                  {siteQuery.trim() && <div className="mt-1.5 px-0.5 text-[10.5px] text-gray-400">{opts.length} of {allOpts.length} event{allOpts.length === 1 ? "" : "s"}</div>}
                                </div>
                              )}
                              <div className="max-h-64 overflow-y-auto">
                                {allOpts.length === 0 && (
                                  <div className="px-3 py-4 text-center text-xs text-gray-400">No sold event the next day or the same day.</div>
                                )}
                                {allOpts.length > 0 && opts.length === 0 && (
                                  <div className="px-3 py-4 text-center text-xs text-gray-400">No event matches this — try the guest&apos;s first name or the venue.</div>
                                )}
                                {opts.map(({ e, d, off }, oi) => (
                                  <button key={e.id} type="button" role="option" aria-selected={oi === hi}
                                    ref={oi === hi ? (el) => { el?.scrollIntoView?.({ block: "nearest" }); } : undefined}
                                    onMouseEnter={() => setSiteHi(oi)}
                                    onClick={() => pickSite(e)}
                                    className={"w-full text-left px-3 py-2 flex items-center gap-3 transition-colors " + (oi === hi ? "bg-blue-50" : "hover:bg-blue-50")}>
                                    <span className="min-w-0 flex-1">
                                      <span className="block text-[13px] font-semibold text-gray-900 truncate">{e.clientName || "Event"}</span>
                                      <span className="block text-[11px] text-gray-500 tabular-nums truncate">{d || "no date"}{venueOfEvent(e) ? <span className="font-sans"> · {venueOfEvent(e)}</span> : null}</span>
                                    </span>
                                    {/* Same-day is called out because it is the tight one — the
                                        truck has to reach the next site the same evening. The
                                        rest just say how far off, with the sign kept. */}
                                    <span className={"shrink-0 text-[10px] font-bold px-2 py-1 rounded-md tabular-nums whitespace-nowrap " + (off === 0 ? "bg-amber-100 text-amber-800" : "bg-gray-100 text-gray-500")}>
                                      {off === 0 ? "same day" : off > 0 ? `+${off}d` : `${off}d`}
                                    </span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                  {/* Its own line, not trailing off the end of the row — at the end it wrapped
                      under the controls and read as a caption for the dropdown. */}
                  {dismantleSites.length === 0 && (
                    <div className="mt-1.5 text-[10px] text-gray-400">
                      None yet, so everything returns to the production house. Add a site to send items straight there instead.
                    </div>
                  )}
                </div>
                {/* ── ONE CARD PER ITEM, FOUR TO A ROW ──
                    Was a phone card list plus a desktop table (a column per site). One card grid
                    for every width instead — 1 / 2 / 4 across — with the photo big enough to tell
                    two "vedi chair" lines apart, zooming in place on hover (tap/click still opens
                    it full size). Under it: Production house (auto — whatever the sites leave) and
                    one number per transfer site. A fully routed item (nothing left for production
                    house) recedes so the ones still needing a number stand out. */}
                <div className="p-3 sm:p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  {dismantleItems.map(it => {
                    const prod = planProdQty(it);
                    const done = prod === 0;
                    return (
                      <div key={it.id} className={"rounded-xl bg-white ring-1 ring-gray-200 overflow-hidden flex flex-col transition hover:shadow-lg hover:ring-gray-300 " + (done ? "opacity-70" : "")}>
                        <div className="group relative h-40 bg-gray-100 overflow-hidden">
                          {it.photo
                            ? <img src={fitUrl(it.photo, 300)} alt="" loading="lazy" onClick={() => setZoomImg(it.photo)} title="Click to open full size"
                                className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 ease-out group-hover:scale-150"
                                onError={e => { e.target.style.display = "none"; }} />
                            : <div className="w-full h-full flex items-center justify-center text-3xl text-gray-300">📦</div>}
                          <span className="absolute top-2 right-2 rounded-md bg-black/60 text-white text-[11px] font-semibold px-1.5 py-0.5 tabular-nums">×{it.qty}</span>
                        </div>
                        <div className="p-3 flex-1 flex flex-col gap-2">
                          <div className="text-[13px] font-semibold text-gray-900 leading-snug line-clamp-2" title={it.name}>{it.name}</div>
                          <div className="mt-auto rounded-lg bg-gray-50 divide-y divide-gray-100">
                            <div className="flex items-center gap-2 px-2.5 py-1.5">
                              <span className="min-w-0 flex-1 text-xs text-gray-600 truncate">🏭 Production house <span className="text-gray-400">· auto</span></span>
                              <span className={"shrink-0 inline-flex items-center justify-center w-12 h-7 rounded-lg text-sm font-bold tabular-nums " + (done ? "bg-gray-100 text-gray-300" : "bg-blue-50 text-blue-700")}
                                title="Auto — whatever is left after the sites">{prod}</span>
                            </div>
                            {dismantleSites.map(s => (
                              <label key={s.id} className="flex items-center gap-2 px-2.5 py-1.5">
                                <span className="min-w-0 flex-1 text-xs text-gray-600 truncate" title={s.date ? `${s.name} · ${s.date}` : s.name}>↪ {s.name}</span>
                                <input type="number" min="0" max={it.qty} value={planSiteQty(it, s.id) || ""} onChange={e => setSiteQty(it, s.id, e.target.value)} placeholder="0"
                                  className="shrink-0 w-12 h-7 rounded-lg bg-white ring-1 ring-gray-200 px-1.5 text-sm text-center tabular-nums font-semibold text-gray-800 placeholder:font-normal placeholder:text-gray-300 focus:outline-none focus:ring-2 focus:ring-blue-400 transition" />
                              </label>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
                </div>
              </div>
            </div>
            </>)}

            {(opsView === "onsite" || onsiteOnly) && dept !== PAINT && (<>
            {/* The department chip row that used to sit here is gone. It switched department,
                which is exactly what the Department picker in the left rail already does, under
                the same permission rules — roleDept locks the rail to a badge only when the user
                has ONE department, i.e. only when there is nothing to switch to. So no user
                loses the ability to change department by this removal. */}
            {/* Same tile grid as Planning — the on-site view has three blocks of its own and the
                shortfall count, which is the thing an ops manager checks first, rides on its
                tile so it is answered before anything is opened. */}
            {(() => {
              const short = sourceRows.filter(r => r.shortfall > 0).length;
              const n = (v, s) => `${v} ${s}${v === 1 ? "" : "s"}`;
              const tiles = [
                sourceRows.length > 0 && { k: "rcv", icon: "📥", title: "Receiving", sub: short > 0 ? `⚠️ ${n(short, "item")} short` : "✓ all sourced", tone: short > 0 ? "bg-red-50" : "bg-sky-50", alert: short > 0 },
                { k: "route", icon: "🔁", title: "Dismantle & routing", sub: dismantleItems.length ? n(dismantleItems.filter(it => unroutedQty(it) > 0).length, "item") + " left to route" : "nothing to route" },
                // the Site-Supervisor-view-only role gets the Department Head's own Manpower plan tile + panel instead (same crew data, same activity log)
                !onsiteOnly && mpRows.length > 0 && { k: "oscrew", icon: "👷", title: "On-site crew", sub: mpEdited ? "actual logged" : "as planned", value: fmt(mpCost) },
              ].filter(Boolean);
              return (
                <div className={GRID}>
                  {tiles.map(t => (
                    /* No drawn outline. Separation comes from the slate-100 page ground under a
                       white fill, plus a two-layer shadow — a tight 1px one that reads as the
                       card's edge and a wide soft one that lifts it off the ground. The tinted
                       tiles (red for a shortfall, sky for receiving) separate by fill alone. */
                    <button key={t.k} onClick={() => setModal(t.k)}
                      /* Clicking the open tile again closes it — with the block inline, the tile
                         is a toggle, not a launcher. The open one is ringed so you can tell at a
                         glance which of the five the panel below belongs to. */
                      onClickCapture={e => { if (modal === t.k) { e.stopPropagation(); setModal(null); } }}
                      className={"group text-left rounded-xl p-3.5 h-full flex flex-col transition-[transform,box-shadow] duration-150 shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] hover:-translate-y-0.5 hover:shadow-[0_4px_8px_rgba(15,23,42,0.1),0_22px_40px_-12px_rgba(15,23,42,0.45)] " + (modal === t.k ? "ring-2 ring-blue-500 " + (t.tone || "bg-white/90") : (t.tone || GLASS))}>
                      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-start">
                        <span aria-hidden="true" className={"shrink-0 w-9 h-9 rounded-lg flex items-center justify-center text-base leading-none " + (t.alert ? "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)]" : "bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)]")}>{t.icon}</span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-gray-900 leading-snug">{t.title}</div>
                          <div className="text-[11px] text-gray-500 leading-snug mt-0.5">{t.sub}</div>
                          {t.shortList?.length > 0 && <div className="mt-1 text-[11px] font-semibold text-red-700 leading-snug" title={`Short: ${shortNames(t.shortList, 99)}`}><span aria-hidden="true">⛔</span> {`Short: ${shortNames(t.shortList, 2)}`}</div>}
                          {t.buyList?.length > 0 && <div className="mt-1 text-[11px] font-semibold text-amber-800 leading-snug">{"🧵 To buy: " + t.buyList.slice(0, 2).map(l => `${l.colour} ${l.label} ${l.buy}${l.unit}`).join(" · ") + (t.buyList.length > 2 ? ` +${t.buyList.length - 2} more` : "")}</div>}
                          {(() => {
                            const c = (changedByEo.get(sel.id) || []).find(x => x.dept === dept && x.section === t.k);
                            return c ? <div className="mt-1 inline-flex items-center gap-1 text-[10.5px] font-semibold text-amber-800 bg-amber-100 rounded-full px-2 py-0.5" title={`${c.label} · ${c.by} · ${agoText(c.at, lockNow)}${c.text ? ` — ${c.text}` : ""}`}>{`⚠ Updated ${agoText(c.at, lockNow)}`}</div> : null;
                          })()}
                        </div>
                        {/* gray-300 put this at ~1.5:1 on white — present in the markup, absent
                            on screen. gray-500 is 4.8:1, and it darkens on hover so the chevron
                            confirms the whole tile is the target, not just the corner it sits in. */}
                        <span aria-hidden="true" className="hidden sm:block shrink-0 text-gray-500 group-hover:text-gray-900 text-base font-semibold leading-none transition-colors">›</span>
                      </div>
                      {t.value && <div className="mt-auto pt-3 text-[17px] leading-none font-semibold text-gray-900 tabular-nums tracking-tight">{t.value}</div>}
                    </button>
                  ))}
                </div>
              );
            })()}

            {/* ── OPENS IN PLACE, UNDER THE TILES ──
                Not a dialog any more. A block is its tile's own detail, so it belongs directly
                beneath the row you clicked rather than over the top of the page — the tiles, the
                income cards and the event header all stay in view while you read it.
                Same mechanic as before: every block still lives here and hides itself unless it
                is the open one (modalCls), so nothing had to be moved or re-parented. */}
            <div data-ops-panel onClick={onPanelBackdrop} className={modal && (!onsiteOnly || ["rcv", "route"].includes(modal)) ? PANEL_WRAP : "hidden"}>
              <div className={PANEL_CARD}>
                {/* NOT sticky — see the Planning panel above: inline, a sticky bar just hovers
                    over the block beneath it and hides its subtitle. */}
                <div className="absolute -top-12 right-3 sm:static sm:shrink-0 sm:px-2 sm:pt-2 sm:pb-1 sm:flex sm:items-center sm:justify-end">
                  <button onClick={() => setModal(null)} aria-label="Close"
                    className="group shrink-0 w-10 h-10 rounded-full bg-white shadow-lg text-gray-600 sm:w-8 sm:h-8 sm:rounded-lg sm:bg-transparent sm:shadow-none sm:text-gray-400 flex items-center justify-center hover:text-red-600 hover:bg-red-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-red-400 transition-colors">
                    {/* A drawn cross, not the ✕ character. The glyph is a font fallback away
                       from rendering at the wrong weight or off-centre, and it cannot be given
                       a real stroke width. Grey at rest, red on hover: a permanently red X reads
                       as a warning on a panel you are only reading. */}
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
                      <path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
                    </svg>
                  </button>
                </div>
                <div className={PANEL_BODY}>

            {/* Receiving — ops manager sees every item's sources (which truck + driver, from where) + shortfall */}
            {sourceRows.length > 0 && (
              <div className={"bg-sky-50 rounded-xl overflow-hidden" + modalCls("rcv")}>
                <div className="px-4 py-2.5 bg-sky-100/70 text-sm font-bold text-sky-800 flex items-center justify-between flex-wrap gap-2">
                  <span>📥 Receiving — sources per item <span className="text-xs font-normal text-sky-600">— who&apos;s bringing what, on which truck</span></span>
                  {(() => { const sc = sourceRows.filter(r => r.shortfall > 0).length; return <span className={"text-xs font-semibold px-2 py-0.5 rounded-full " + (sc > 0 ? "bg-red-100 text-red-700" : "bg-emerald-100 text-emerald-700")}>{sc > 0 ? `⚠️ ${sc} short` : "✓ all sourced"}</span>; })()}
                </div>
                {sourceRows.some(r => r.shortfall > 0) && (
                  <div className="px-4 py-2 bg-red-50 text-xs text-red-700 font-semibold">⚠️ Shortfall on {sourceRows.filter(r => r.shortfall > 0).length} item(s) — not enough assigned from any source. Check with the dept head / production house.</div>
                )}
                <div>
                  {sourceRows.map((r, i) => (
                    <div key={i} className="px-4 py-2">
                      <div className="flex items-center justify-between flex-wrap gap-x-2 gap-y-1 text-xs">
                        <span className="text-sky-900 font-semibold flex items-center gap-2 min-w-0">
                          {r.photo ? <img src={thumbUrl(r.photo, 32)} loading="lazy" decoding="async" alt="" onClick={() => setZoomImg(r.photo)} className="w-8 h-8 rounded object-cover border cursor-zoom-in" onError={e => { e.target.style.display = "none"; }} /> : <div className="w-8 h-8 rounded bg-sky-100 flex items-center justify-center text-sky-300 text-xs">📦</div>}
                          {r.name}
                        </span>
                        <span className={r.shortfall > 0 ? "text-red-600 font-bold" : "text-sky-800"}>
                          {r.required > 0 ? <>need <b>{r.required}</b> · arriving <b>{r.totalIn}</b></> : <>arriving <b>{r.totalIn}</b></>}
                          {r.shortfall > 0 && <span> · short {r.shortfall}</span>}
                          {r.over > 0 && <span className="text-amber-600"> · +{r.over} extra</span>}
                          {r.required > 0 && r.shortfall === 0 && <span className="text-emerald-600"> ✓</span>}
                        </span>
                      </div>
                      <div className="text-[10px] text-sky-600 mt-1 pl-1 space-y-0.5">
                        {r.whTrucks.map((t, j) => <div key={"w" + j} className="flex items-center gap-1.5 flex-wrap"><span>🚛 {t.qty}× from production house · Truck {t.n}{t.vehicle ? ` (${t.vehicle}${t.driver ? " · " + t.driver : ""})` : t.driver ? ` (${t.driver})` : ""}</span>{t.phone
                          ? <a href={"tel:" + t.phone} onClick={e => e.stopPropagation()} className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5 hover:bg-emerald-100" title={"Call " + (t.driver || "driver") + " · " + t.phone}>📞 Call {t.driver || ""}</a>
                          : <input defaultValue="" onClick={e => e.stopPropagation()} inputMode="numeric" maxLength={10} onChange={e => { e.target.value = phone10(e.target.value); }} onBlur={e => { const v = phone10(e.target.value); if (v && t.id) setTruck(t.id, { phone: v }); }} placeholder="📞 add driver phone" className="border border-sky-300 rounded-full px-2 py-0.5 text-[10px] w-32" title="Enter the driver's phone to enable Call" />
                        }</div>)}
                        {r.sources.map((s, j) => <div key={"r" + j} className="flex items-center gap-1.5 text-sky-700 flex-wrap"><span>↪️ {s.qty}× reused from {s.from} ({s.dept}){s.vehicle || s.driver ? ` · ${s.vehicle || ""}${s.vehicle && s.driver ? " · " : ""}${s.driver || ""}` : ""}</span>{s.phone && <a href={"tel:" + s.phone} onClick={e => e.stopPropagation()} className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-1.5 py-0.5 hover:bg-emerald-100" title={"Call " + (s.driver || "driver") + " · " + s.phone}>📞 Call {s.driver || ""}</a>}{s.voiceNote && <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700"><span title="voice note from the sending site — listen before it arrives">🎤 note:</span><audio src={s.voiceNote} controls className="h-6 max-w-[150px]" /></span>}</div>)}
                        {r.whTrucks.length === 0 && r.sources.length === 0 && <div className="text-gray-400">No truck assigned yet.</div>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Dismantle & return routing */}
            <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("route")}>
              <DismantleRoutingCard items={dismantleItems} deptData={deptData} saveDept={saveDept} adjustInventory={adjustInventory} askDelete={askDelete}
                eventOrders={eventOrders} eventTrucks={fleetTrucksOf(settings)} eventDate={eventDate} authUser={authUser} onZoom={setZoomImg}
                truckOf={(m) => (Array.isArray(sel?.transferTrucks) ? sel.transferTrucks : []).find((t) => t.id === m.truckId) || null} />
            </div>

            {/* On-site crew — actual held. Ops logs the real crew kept on site (count + shifts); this
                writes the same mpDay/mpWin/mpOverrides the plan uses, so it becomes the exact manpower
                cost in this event's P&L and reflects back to the salesperson in Studio. */}
            {mpRows.length > 0 && (
              <div className={"bg-white rounded-xl shadow-[0_2px_4px_rgba(15,23,42,0.08),0_14px_32px_-10px_rgba(15,23,42,0.35)] overflow-hidden" + modalCls("oscrew")}>
                {/* Same header shape as the dismantle blocks: icon tile, title, the figure at the
                    right end, description under. The old one ran the description on as a
                    "— …" aside to the title and the total wrapped onto a line by itself. */}
                <div className="px-3 sm:px-4 py-3 bg-gray-50">
                  <div className="flex items-center gap-3">
                    <span aria-hidden="true" className="shrink-0 w-9 h-9 rounded-lg bg-white shadow-[0_1px_3px_rgba(15,23,42,0.12),0_4px_10px_-4px_rgba(15,23,42,0.22)] flex items-center justify-center text-base leading-none">👷</span>
                    <div className="min-w-0 flex-1 text-[15px] font-semibold text-gray-900">On-site crew</div>
                    <div className="shrink-0 text-right">
                      <div className="text-[15px] font-bold text-gray-900 tabular-nums leading-tight">{fmt(mpCost)}</div>
                      <div className={"text-[10px] font-semibold " + (mpEdited ? "text-amber-600" : "text-gray-400")}>{mpEdited ? "actual held" : "as planned"}</div>
                    </div>
                  </div>                </div>
                <fieldset disabled={lock.locked} className="contents">
                <div>
                  {mpRows.map((r, i) => {
                    if (r.type === "Supervisors") return null; // ops IS the supervisor — no separate line for him
                    const daywise = mpDayWise(r);
                    const sched = Array.isArray(r.schedule) ? r.schedule : [];
                    const winDefs = (dihari[r.type] && Array.isArray(dihari[r.type].windows)) ? dihari[r.type].windows : [];
                    const planCost = Number(r.sysCost) || 0;
                    const actCost = Number(lineCost(r));
                    const baseCost = Number(lineBaseCost(r)); // at the crew's own rate - the dihari count comes from this, not the Labour Rates move
                    const edited = baseCost !== planCost;
                    const readOnly = r.shared && !daywise; // shared crew with no schedule = fixed split, can't tune
                    const expanded = !!osMp[i];
                    const rate = Number(r.rate) || 0;
                    // Show the SAME metric the dept head's Manpower plan shows: dihari for day-wise crew
                    // (auto = cost ÷ rate), plain qty for mapped crew — so by default both screens match.
                    const actDihari = rate > 0 ? Math.round(baseCost / rate) : 0;
                    const planDihari = rate > 0 ? Math.round(planCost / rate) : 0;
                    const planPeak = Number(r.sysCount) || 0;
                    return (
                      /* ── ONE CREW LINE ──
                         Name and cost on the first line, the plan it is measured against under
                         the name, then the controls on a row of their own. In one flex-wrap row
                         the cost, the dihari box and the shift toggle broke wherever the width
                         ran out, so the cost ended up alone mid-card with no label. */
                      <div key={i} className="px-3 sm:px-4 py-3 border-t border-gray-100 first:border-t-0">
                        <div className="flex items-start gap-3">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="text-sm font-semibold text-gray-900">{r.type}</span>
                              {r.shared && <span className="text-[10px] font-semibold uppercase tracking-[0.06em] bg-gray-100 text-gray-500 px-1.5 py-0.5 rounded">Shared</span>}
                            </div>
                            <div className="mt-0.5 text-[11px] text-gray-500 tabular-nums">
                              {readOnly ? "Split allocation" : daywise
                                ? <>Planned {planDihari} dihari · {fmt(planCost)}</>
                                : <>Planned {planPeak} · {fmt(planCost)}</>}
                            </div>
                          </div>
                          <div className="shrink-0 text-right">
                            <div className={"text-sm font-bold tabular-nums " + (edited ? "text-amber-700" : "text-gray-900")}>{fmt(actCost)}</div>
                            {edited && <div className="text-[10px] font-semibold text-amber-600">edited</div>}
                          </div>
                        </div>
                        {!readOnly && (
                          <div className="mt-2.5 flex items-center gap-2 flex-wrap">
                            {daywise ? (
                              <span className={"h-8 inline-flex items-center gap-2 rounded-lg px-2.5 " + (edited ? "bg-amber-50 ring-1 ring-amber-200" : "bg-gray-50 ring-1 ring-gray-200")}
                                title="Total dihari held (crew × shifts across all days) — matches the plan until you edit it by day/shift">
                                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Dihari</span>
                                <span className={"text-sm font-bold tabular-nums " + (edited ? "text-amber-700" : "text-gray-800")}>{actDihari}</span>
                              </span>
                            ) : (
                              <label className="h-8 inline-flex items-center gap-2 rounded-lg px-2.5 bg-gray-50 ring-1 ring-gray-200">
                                <span className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">People</span>
                                <input type="number" min="0" value={Number(r.count) || 0} onChange={e => setActualCrew(r, i, e.target.value)}
                                  className={"w-12 bg-transparent text-sm text-center font-bold tabular-nums focus:outline-none " + ((Number(r.count) || 0) !== planPeak ? "text-amber-700" : "text-gray-800")} />
                              </label>
                            )}
                            {daywise && sched.length > 0 && (
                              <button onClick={() => setOsMp(o => ({ ...o, [i]: !o[i] }))} aria-expanded={expanded}
                                className={"h-8 inline-flex items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-semibold transition-colors " + (expanded ? "bg-blue-50 text-blue-700 ring-1 ring-blue-200" : "bg-white text-gray-600 ring-1 ring-gray-200 hover:bg-gray-50 hover:text-gray-900")}
                                title="Adjust crew per day and per shift (e.g. drop the evening, or keep 1 in evening)">
                                <svg width="11" height="11" viewBox="0 0 15 15" fill="none" aria-hidden="true" className={"transition-transform " + (expanded ? "rotate-90" : "")}>
                                  <path d="M5.5 3.5 L10 7.5 L5.5 11.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" />
                                </svg>
                                By day / shift
                              </button>
                            )}
                            {edited && (
                              <button onClick={() => resetMpLine(r)} className="h-8 inline-flex items-center rounded-lg px-2.5 text-[11px] font-semibold text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors" title="Revert to the dept head's planned crew">
                                ↺ Back to plan
                              </button>
                            )}
                          </div>
                        )}
                        {/* The event-wide labour figure, laid out as a field: what it is and what
                            it does on the left, the number on the right. As one wrapped line the
                            input sat between the label and a sentence that read as its unit. */}
                        {r.type === "Labours" && anyLabours && (
                          <div className="mt-2.5 rounded-lg bg-blue-50/70 ring-1 ring-blue-100 px-3 py-2.5 flex items-center gap-3">
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-semibold text-blue-800">All-department labour</div>
                              <div className="mt-0.5 text-[11px] text-blue-600/80 leading-snug">Total dihari for the whole event. Split across departments by usage.</div>
                            </div>
                            <input type="number" min="0" value={eventLabourDihari} onChange={e => setEventLabourTotal(e.target.value)}
                              className="shrink-0 w-16 h-8 rounded-lg bg-white ring-1 ring-blue-200 px-2 text-sm text-center font-bold tabular-nums text-blue-900 focus:outline-none focus:ring-2 focus:ring-blue-400" />
                          </div>
                        )}
                        {expanded && daywise && sched.length > 0 && (
                          <div className="mt-2.5 bg-gray-50 ring-1 ring-gray-200 rounded-lg p-2.5 space-y-1">
                            <div className="text-[10px] text-gray-400">Set the crew per day & per dihari (shift). Add a dihari to split a day — e.g. 2 in the day shift + 1 in the evening; each shift is billed. Set 0 or remove to drop one.</div>
                            {sched.map((d, di) => {
                              const ids = orderWinIds(effWinIds(r, d) || [], winDefs, d.date);
                              const dayCost = mpDayCost(r, d, mpDay, mpWin, mpWinCount, rate);
                              const hasSlots = winDefs.length > 0 || ids.length > 0;
                              return (
                                <div key={di} className="flex items-start gap-2 flex-wrap text-[11px] py-1.5">
                                  <span className="w-24 text-gray-600 font-medium pt-1">{phaseLbl(d)}</span>
                                  {hasSlots ? (
                                    <div className="flex items-center gap-1.5 flex-wrap flex-1">
                                      {ids.map((id, si) => { const wd = winDefs.find(w => w.id === id); const lbl = wd ? wd.label : `dihari ${si + 1}`; return (
                                        <span key={id} className="inline-flex items-center gap-1 ring-1 ring-gray-200 rounded-lg px-1.5 py-0.5 bg-white">
                                          <span className="text-gray-400">{lbl}</span>
                                          <input type="number" min="0" value={effShift(r, d, id)} onChange={e => setShiftCount(r.type, d.date, id, e.target.value, ids)} disabled={!canEditPlanning || lock.locked} className="w-11 border border-gray-200 rounded px-1 py-0.5 text-center disabled:opacity-50 disabled:cursor-not-allowed" />
                                          {ids.length > 1 && <button onClick={() => removeDihari(r.type, d.date, id, ids)} className="text-red-300 hover:text-red-500" title="remove this dihari">×</button>}
                                        </span>
                                      ); })}
                                      <button onClick={() => addDihari(r, d.date, ids)} className="text-[10px] font-semibold text-blue-600 hover:text-blue-800 border border-blue-200 rounded-full px-2 py-0.5" title="Add another dihari (shift) for this day">+ dihari</button>
                                    </div>
                                  ) : (
                                    <label className="flex items-center gap-1 flex-1"><span className="text-gray-400">crew</span><input type="number" min="0" value={Math.round(effDay(r, d))} onChange={e => setMpDay(r.type, d.date, e.target.value)} className="w-12 border border-gray-200 rounded px-1 py-0.5 text-center" /></label>
                                  )}
                                  <span className="text-gray-400 pt-1">= {fmt(Math.round(dayCost))}</span>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                </fieldset>
                {/* The crew cost as IMS works it out - the one figure (owner 2026-12-27: "manpower mai ims wala hi dikhao"). It used to
                    stand beside a "Planned" figure that was Studio's plan, which differs even with nothing edited (Structure on mehak:
                    ₹1,38,430 against ₹1,38,015), so a "Saved" / "Over by" tag showed up that nobody had caused. */}
                <div className="px-3 sm:px-4 py-3 bg-gray-50 flex items-baseline justify-between gap-3">
                  <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-gray-400">Crew cost</div>
                  <div className="text-sm font-bold text-gray-900 tabular-nums">{fmt(mpCost)}</div>
                </div>
              </div>
            )}
                </div>
              </div>
            </div>
            </>)}

          </div>
        )}
      </div>
      {/* Deck viewer — full screen, with a clear way back out (tablets have no browser chrome). */}
      {deckView && createPortal(
        <div className="fixed inset-0 z-[9999] bg-gray-950 flex flex-col">
          <div className="shrink-0 flex items-center gap-2 px-3 sm:px-4 py-2.5 bg-gray-900 text-white">
            <button onClick={() => setDeckView(null)}
              className="h-9 pl-2 pr-3.5 rounded-full border border-white/25 bg-white/5 hover:bg-white/10 inline-flex items-center gap-1 text-[14px] font-semibold cursor-pointer">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6" /></svg>
              Back
            </button>
            <div className="flex-1 min-w-0 truncate text-[14px] font-semibold">{deckView.name.replace(/\.pdf$/, "")}</div>
            {/* The rebuild above, while it runs — the PDF below is the previous one until it lands. */}
            {exporting === "view" && <span className="shrink-0 inline-flex items-center gap-1.5 text-[12px] text-white/70"><span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-white/30 border-t-white animate-spin" />Updating…</span>}
            <a href={deckView.url} download={deckView.name}
              className="h-9 px-3.5 rounded-full bg-white text-gray-900 hover:bg-gray-100 inline-flex items-center gap-1.5 text-[13px] font-semibold">
              <IconDownload /> Download
            </a>
          </div>
          <iframe title="Deck" src={deckView.url} className="flex-1 w-full border-0 bg-white" />
        </div>,
        document.body
      )}
      {/* ── ADD AN ITEM NOT IN THIS DEAL ── (owner ask 2026-11-25: a modal, not three rows of chips inside every truck) search or
          pick a sub-category, pick the item by its photo, the qty, Add - it stays open so several can go on one after another;
          what was added shows at its top. Same writer as before (addTripCustomItem), so the trip lock / truck-details gate apply. */}
      {addItemModal && createPortal((() => {
        const m = addItemModal;
        const set = (patch) => setAddItemModal(x => (x ? { ...x, ...patch } : x));
        const close = () => setAddItemModal(null);
        const subs = [...deptInventoryBySub.keys()].sort((x, y) => x.localeCompare(y, undefined, { sensitivity: "base" }));
        const all = subs.flatMap(s => (deptInventoryBySub.get(s) || []).map(i => ({ ...i, _sub: s })));
        const q = String(m.q || "").trim().toLowerCase();
        // what shows: a search looks through everything; else one sub-category, or every item grouped by sub-category ("All",
        // the default - the modal used to open on an empty "pick a sub-category" box)
        const shown = q ? all.filter(i => String(i.name || "").toLowerCase().includes(q) || i._sub.toLowerCase().includes(q))
          : m.sub ? all.filter(i => i._sub === m.sub) : all;
        const groups = (q || m.sub) ? [["", shown]] : subs.map(s => [s, shown.filter(i => i._sub === s)]).filter(([, l]) => l.length);
        const picked = m.invId ? all.find(i => i.id === m.invId) || null : null;
        const qtyN = Math.max(0, Math.floor(Number(m.qty) || 0));
        const add = () => {
          if (!picked || !(qtyN > 0)) return;
          if (!addTripCustomItem(m.truckId, m.tripId, picked, qtyN)) { set({ failed: true }); return; } // nothing was saved: say so, never "Added"
          set({ invId: "", qty: 1, failed: false, added: [...(m.added || []), `${picked.name} ×${qtyN}`] });
        };
        const stockOf = (i) => Number(i.qty ?? i.qtyOwned);
        const card = (i) => {
          const on = m.invId === i.id;
          const ph = i.img || (Array.isArray(i.photoUrls) && i.photoUrls[0]) || "";
          const st = stockOf(i);
          return (
            <button key={i.id} type="button" onClick={() => set({ invId: on ? "" : i.id })} aria-pressed={on}
              className={"group relative flex flex-col text-left rounded-xl bg-white overflow-hidden transition-[box-shadow,transform] duration-150 hover:-translate-y-0.5 " + (on ? "ring-2 ring-blue-500 shadow-[0_6px_16px_-8px_rgba(37,99,235,0.6)]" : "ring-1 ring-gray-200 hover:shadow-[0_6px_16px_-10px_rgba(15,23,42,0.35)]")}>
              {/* the photo zooms in on hover; a click on it opens it large (and picks the item, so it is ready to add when the photo shuts) */}
              {ph ? (
                <span className="relative block w-full aspect-square overflow-hidden bg-gray-100">
                  <img src={thumbUrl(ph, 240)} loading="lazy" decoding="async" alt="" title="See the photo"
                    onClick={e => { e.stopPropagation(); set({ invId: i.id }); setZoomImg(ph); }}
                    className="w-full h-full object-cover cursor-zoom-in transition-transform duration-300 ease-out group-hover:scale-110 motion-reduce:transition-none motion-reduce:group-hover:scale-100" onError={e => { e.target.style.display = "none"; }} />
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-1.5 left-1.5 w-6 h-6 rounded-full bg-white/90 text-gray-700 flex items-center justify-center shadow opacity-0 group-hover:opacity-100 transition-opacity">
                    <svg width="12" height="12" viewBox="0 0 16 16" fill="none"><circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5 L13.5 13.5 M7 5 V9 M5 7 H9" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                  </span>
                </span>
              ) : <div className="w-full aspect-square bg-gray-100 flex items-center justify-center text-gray-300 text-2xl">📦</div>}
              {on && <span aria-hidden="true" className="absolute top-1.5 right-1.5 w-5 h-5 rounded-full bg-blue-600 text-white text-[11px] font-bold flex items-center justify-center shadow">✓</span>}
              <span className="px-2 pt-1.5 text-[11px] font-medium text-gray-800 leading-snug line-clamp-2" title={i.name}>{i.name}</span>
              <span className="px-2 pb-2 pt-0.5 text-[10px] text-gray-400 truncate">{Number.isFinite(st) ? `${st} ${"in stock"}` : ""}{q && Number.isFinite(st) ? " · " : ""}{q ? i._sub : ""}</span>
            </button>
          );
        };
        const chip = (key, label, count) => {
          const on = (m.sub || "") === key;
          return (
            <button key={key || "__all"} type="button" onClick={() => set({ sub: key, invId: "", q: "" })} aria-pressed={on}
              className={"shrink-0 inline-flex items-center gap-1.5 px-3 h-8 rounded-full text-xs font-medium ring-1 transition-colors " + (on ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-gray-700 ring-gray-200 hover:bg-gray-50")}>
              {label}<span className={"tabular-nums text-[10px] " + (on ? "text-white/70" : "text-gray-400")}>{count}</span>
            </button>
          );
        };
        return (
          <div data-hi-scope onClick={close} className="fixed inset-0 z-[9999] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4">
            <div role="dialog" aria-modal="true" aria-label="Add an item not in this deal" onClick={e => e.stopPropagation()}
              className="bg-white w-full sm:w-[min(820px,100%)] h-[90vh] sm:h-[min(720px,88vh)] flex flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl shadow-2xl">
              {/* head: what this is, which truck it goes on, close */}
              <div className="px-4 sm:px-5 pt-4 pb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold text-gray-900">{"Add an item not in this deal"}</p>
                  <p className="text-xs text-gray-500 mt-0.5"><span className="font-medium text-gray-700">{m.title}</span> · {"goes on this trip and its challan"}</p>
                </div>
                <button type="button" onClick={close} aria-label="Close" className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-gray-400 hover:text-gray-800 hover:bg-gray-100">
                  <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
                </button>
              </div>
              {/* search + sub-category chips (one scrolling row) */}
              <div className="px-4 sm:px-5 pb-3 space-y-2.5 border-b border-gray-100">
                <div className="relative">
                  <svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="none" className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400"><circle cx="7" cy="7" r="4.75" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5 L13.5 13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
                  <input autoFocus value={m.q} onChange={e => set({ q: e.target.value, invId: "" })} placeholder="Search items…"
                    className="w-full h-10 rounded-xl bg-gray-50 ring-1 ring-gray-200 pl-9 pr-3 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-400" />
                </div>
                <ChipScrollRow wrap={false}>
                  {chip("", "All", all.length)}
                  {subs.map(s => chip(s, s, (deptInventoryBySub.get(s) || []).length))}
                </ChipScrollRow>
              </div>
              {/* the items, by photo - grouped by sub-category under All */}
              <div className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-5 py-3 bg-gray-50/70">
                {m.failed && (
                  <div role="alert" className="mb-3 rounded-lg bg-red-50 ring-1 ring-red-200 px-3 py-2 text-xs text-red-800">{"Not added — this trip can no longer be loaded (it left, or you can't edit Planning)."}</div>
                )}
                {m.added?.length > 0 && (
                  <div className="mb-3 rounded-lg bg-emerald-50 ring-1 ring-emerald-200 px-3 py-2 text-xs text-emerald-800"><b>✓ {"Added"}:</b> {m.added.join(", ")}</div>
                )}
                {shown.length > 0 ? groups.map(([g, list]) => (
                  <div key={g || "_"} className="mb-4 last:mb-0">
                    {g && <div className="mb-2 flex items-baseline gap-2"><span className="text-[11px] font-semibold uppercase tracking-[0.06em] text-gray-500">{g}</span><span className="text-[10px] text-gray-400 tabular-nums">{list.length}</span></div>}
                    <div className="grid grid-cols-3 sm:grid-cols-5 gap-2.5">{list.map(card)}</div>
                  </div>
                )) : (
                  <div className="h-full flex flex-col items-center justify-center gap-1 text-center px-6">
                    <span aria-hidden="true" className="text-2xl">🔍</span>
                    <span className="text-sm font-medium text-gray-700">{"No item matches this search."}</span>
                  </div>
                )}
              </div>
              {/* foot: the picked item, its qty (− n +), Add, Done */}
              <div className="px-4 sm:px-5 py-3 border-t border-gray-100 flex flex-wrap items-center gap-2">
                <div className="basis-full sm:basis-auto min-w-0 sm:min-w-[8rem] flex-1 flex items-center gap-2">
                  {picked ? (<>
                    {(() => { const ph = picked.img || (Array.isArray(picked.photoUrls) && picked.photoUrls[0]) || ""; return ph ? <img src={thumbUrl(ph, 40)} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" /> : <span className="w-9 h-9 rounded-lg bg-gray-100 flex items-center justify-center shrink-0">📦</span>; })()}
                    <span className="min-w-0"><span className="block text-xs font-semibold text-gray-900 truncate">{picked.name}</span><span className="block text-[10px] text-gray-400 truncate">{picked._sub}</span></span>
                  </>) : <span className="text-xs text-gray-400">{"No item picked"}</span>}
                </div>
                <div className={"inline-flex items-center rounded-lg ring-1 ring-gray-200 bg-white " + (picked ? "" : "opacity-50")}>
                  <button type="button" disabled={!picked || qtyN <= 1} onClick={() => set({ qty: Math.max(1, qtyN - 1) })} aria-label="One less" className="w-9 h-9 text-gray-600 hover:bg-gray-50 rounded-l-lg disabled:opacity-40">−</button>
                  <input type="number" min="1" value={m.qty ?? 1} onChange={e => set({ qty: e.target.value })} onKeyDown={e => { if (e.key === "Enter") add(); }} aria-label="Quantity to add" disabled={!picked}
                    className="w-12 h-9 text-center text-sm font-semibold tabular-nums focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none" />
                  <button type="button" disabled={!picked} onClick={() => set({ qty: qtyN + 1 })} aria-label="One more" className="w-9 h-9 text-gray-600 hover:bg-gray-50 rounded-r-lg disabled:opacity-40">+</button>
                </div>
                <button type="button" onClick={add} disabled={!picked || !(qtyN > 0)}
                  className="flex-1 sm:flex-none h-9 px-4 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold transition-colors">+ {"Add"}</button>
                <button type="button" onClick={close} className="h-9 px-3 rounded-lg bg-white ring-1 ring-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700">{"Done"}</button>
              </div>
            </div>
          </div>
        );
      })(), document.body)}
      {/* A fabric colour, large — a 14px square is enough to tell colours apart, not to match a bolt against. */}
      {/* 🔁 Mandi swap — what was bought instead of a flower the mandi did not have (saveMandiSwap). */}
      {mandiSwap && mandiRows[mandiSwap.i] && createPortal((() => {
        const orig = mandiRows[mandiSwap.i];
        const origCat = mandiCatalogue.find(c => c.name === orig.name);
        const family = (f) => ((f?.flowerType || (f?.isGreen ? "green" : "flower")) === "green" ? "green" : "flower");
        const q = mandiSwap.q.trim().toLowerCase();
        // Greens for a green, flowers for a flower — the rule Deal Check's own swap uses.
        const cands = mandiCatalogue.filter(c => c.name !== orig.name && (!origCat || family(c) === family(origCat))
          && (!q || String(c.name || "").toLowerCase().includes(q) || String(c.flowerCat || "").toLowerCase().includes(q)));
        const to = mandiCatalogue.find(c => c.name === mandiSwap.toName) || null;
        const ok = !!to && Number(mandiSwap.qty) > 0;
        const total = (Number(mandiSwap.qty) || 0) * (Number(mandiSwap.price) || 0);
        const set = (patch) => setMandiSwap(m => ({ ...m, ...patch }));
        return (
          <div data-hi-scope onClick={() => setMandiSwap(null)} className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-4">
            <div onClick={e => e.stopPropagation()} className="bg-white rounded-2xl w-[min(720px,100%)] max-h-[88vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="px-5 py-4 border-b flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900">🔁 Swap "{orig.name}" — not available in the mandi</p>
                  <p className="text-xs text-gray-500 mt-0.5">Which flower was bought instead? It goes on this event's shopping list and into its Floral setup book.{Number(orig.projQty) > 0 ? ` Planned: ${orig.projQty} ${orig.unit}.` : ""}</p>
                </div>
                <button onClick={() => setMandiSwap(null)} className="text-gray-400 hover:text-gray-700 text-xl leading-none">✕</button>
              </div>
              <div className="p-4 border-b space-y-3">
                <input autoFocus value={mandiSwap.q} onChange={e => set({ q: e.target.value })} placeholder={`Search ${origCat && family(origCat) === "green" ? "greens" : "flowers"}…`} className="w-full border rounded-lg px-3 py-2 text-sm" />
                <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 items-center text-sm">
                  <label className="text-xs font-semibold text-gray-600">Bought</label>
                  <div className="flex items-center gap-2 flex-wrap text-xs text-gray-600">
                    <input type="number" min="0" step="0.1" value={mandiSwap.qty} onChange={e => set({ qty: e.target.value })} className="w-20 border rounded px-2 py-1 text-sm text-center" />
                    <span>{to?.unit || "units"} ×</span>
                    <span>₹</span>
                    <input type="number" min="0" value={mandiSwap.price} onChange={e => set({ price: e.target.value })} className="w-24 border rounded px-2 py-1 text-sm text-center" />
                    <span>/{to?.unit || "unit"}</span>
                    {total > 0 && <span className="font-semibold text-gray-900">= {fmt(total)}</span>}
                  </div>
                  <label className="text-xs font-semibold text-gray-600">Note</label>
                  <input value={mandiSwap.note} onChange={e => set({ note: e.target.value })} placeholder="Reason / details (optional) — e.g. out of season, price too high" className="w-full border rounded-lg px-3 py-1.5 text-sm" />
                </div>
              </div>
              <div className="p-4 overflow-y-auto min-h-0 grid grid-cols-2 md:grid-cols-3 gap-3 content-start auto-rows-max">
                {cands.length === 0 ? <div className="col-span-full text-center text-gray-400 text-sm py-8 italic">No matching flowers in the mandi catalogue.</div>
                  : cands.map(c => {
                    const photo = c.photoUrl || (c.colorVariants || []).find(v => v.photoUrl)?.photoUrl || "";
                    const isCur = c.name === mandiSwap.toName;
                    return (
                      <div key={c.id || c.name} onClick={() => set({ toName: c.name, price: isCur ? mandiSwap.price : String(Number(c.currentPrice) || "") })}
                        className={"cursor-pointer rounded-xl overflow-hidden border-2 " + (isCur ? "border-amber-500" : "border-gray-200 hover:border-amber-300")}>
                        {photo ? <img src={fitUrl(photo, 320)} loading="lazy" decoding="async" alt="" className="w-full aspect-[4/3] object-cover bg-gray-50" /> : <div className="w-full aspect-[4/3] bg-gray-100 flex items-center justify-center text-2xl text-gray-300">🌸</div>}
                        <div className="px-2 py-1.5">
                          <div className="text-xs font-semibold text-gray-800 truncate">{c.name}</div>
                          <div className="text-[10px] text-gray-400 truncate">{c.flowerCat || ""} · ₹{Number(c.currentPrice) || 0}/{c.unit}</div>
                        </div>
                      </div>
                    );
                  })}
              </div>
              <div className="px-5 py-3 border-t flex items-center justify-between gap-2">
                {orig.swappedTo ? <button onClick={() => removeMandiSwap(mandiSwap.i)} className="text-xs text-red-500 hover:text-red-700">✕ Remove swap ({orig.name} was available)</button> : <span />}
                <div className="flex gap-2">
                  <button onClick={() => setMandiSwap(null)} className="px-3 py-1.5 rounded-lg border text-sm text-gray-600">Cancel</button>
                  <button onClick={() => saveMandiSwap(mandiSwap)} disabled={!ok} className={"px-4 py-1.5 rounded-lg text-sm font-semibold text-white " + (ok ? "bg-amber-600 hover:bg-amber-700" : "bg-gray-300 cursor-not-allowed")}>🔁 Save swap</button>
                </div>
              </div>
            </div>
          </div>
        );
      })(), document.body)}
      {swatchView && createPortal(
        <div data-hi-scope onClick={() => setSwatchView(null)} className="fixed inset-0 z-[9999] bg-black/50 flex items-center justify-center p-6 cursor-zoom-out">
          <div onClick={e => e.stopPropagation()} className="rounded-2xl bg-white shadow-2xl p-4 w-72 space-y-3">
            <div className="w-full h-56 rounded-xl ring-1 ring-black/10" style={{ background: swatchView.hex }} />
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold text-gray-900 truncate">{swatchView.name}</div>
                <div className="text-xs text-gray-400 uppercase tabular-nums">{swatchView.hex}</div>
              </div>
              <button onClick={() => setSwatchView(null)} className="shrink-0 text-gray-400 hover:text-gray-700 text-[18px] leading-none cursor-pointer" title="Close">×</button>
            </div>
          </div>
        </div>,
        document.body
      )}
      {/* Click-to-enlarge lightbox — ops can view any item/kit photo big & clear */}
      {/* on document.body and above the other overlays, so a photo opened from inside a modal (Add an item) shows over it */}
      {zoomImg && createPortal(
        <div onClick={() => setZoomImg(null)} onKeyDown={e => { if (e.key === "Escape") { e.stopPropagation(); setZoomImg(null); } }} tabIndex={-1} ref={el => el?.focus()}
          className="fixed inset-0 z-[10000] bg-black/80 flex items-center justify-center p-6 cursor-zoom-out outline-none">
          {/* the big photo can take a moment over a slow line - say so, instead of a blank dark screen; the photo covers this once in */}
          <span aria-live="polite" className="absolute text-sm text-white/70">{"Loading photo…"}</span>
          <img src={fitUrl(zoomImg, 900, 80)} decoding="async" alt="" className="relative max-w-[90vw] max-h-[90vh] rounded-lg object-contain shadow-2xl" onClick={e => e.stopPropagation()} />
          <button type="button" onClick={() => setZoomImg(null)} aria-label="Close photo" className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/90 hover:bg-white text-gray-800 flex items-center justify-center shadow-lg">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M3.5 3.5 L10.5 10.5 M10.5 3.5 L3.5 10.5" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" /></svg>
          </button>
        </div>,
        document.body
      )}
      {confirmDialog}
      {dcModalOpen && sel && <DeptIncomeModal eo={sel} depts={bookDepts} startDept={dept} onClose={() => setDcModalOpen(false)} liveFloralDetail={liveFloral?.floralDetail || null} inventory={inventory} mandiCatalogue={settings?.mandiCatalogue || []} />}
      <Modal open={reopenPrompt} onClose={() => { setReopenPrompt(false); setReopenReason(""); }} title="Reopen actuals for editing">
        <p className="text-sm text-gray-600 mb-3">Opens expenses, mandi spend and on-site crew for this event back up for 24 hours. Say why — this is logged.</p>
        <textarea value={reopenReason} onChange={(e) => setReopenReason(e.target.value)} autoFocus rows={3} placeholder="e.g. driver bata entered twice, correcting it"
          className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400" />
        <div className="flex justify-end gap-2 mt-4">
          <button onClick={() => { setReopenPrompt(false); setReopenReason(""); }} className="px-4 py-2 text-sm rounded-lg font-medium text-gray-700 bg-gray-100 hover:bg-gray-200">Cancel</button>
          <button onClick={doReopenActuals} disabled={!reopenReason.trim()} className="px-4 py-2 text-sm rounded-lg font-medium text-white bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50">Reopen</button>
        </div>
      </Modal>
    </div>
  );
}
