import { Fragment, useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback, startTransition } from "react";
import { createPortal } from "react-dom";
import { makeFilterUI, useRailMaxHeight } from "../../../components/studio/filterUI.jsx";
import NumField from "../../../components/ui/NumField.jsx";
import ExitHold from "../../../components/ui/ExitHold.jsx";
import useExitHold from "../../../components/ui/useExitHold.js";
import PanelSlot from "../../../components/ui/PanelSlot.jsx";
import ThemedSelect from "../../../components/studio/ThemedSelect.jsx";
import ClientNoteField from "../../../components/studio/ClientNoteField.jsx";
import { withViewTransition } from "../../../lib/viewTransition.js";
import { SmoothInput, SmoothTextarea } from "../../../components/ui/SmoothInput.jsx";
import FabricColourPick from "../../../components/studio/FabricColourPick.jsx";
import LayoutUpload from "../../../components/studio/LayoutUpload.jsx";
import { applyQtyCeiling } from "../../../lib/studio/qtyCeiling";
import { smartFilter } from "../../../lib/studio/itemSearch";
import { unitAllowsDecimal, quantityForUnit } from "../../../lib/studio/qtyUnits";
import { itemTakesChoices, elementChoices, partChoices, applyChoicePicks, applyChoicesToAll, applyPartChoicesToAll, choiceKind, ELEMENT_PREF_MAX, ELEMENT_PREF_LABELS } from "../../../lib/studio/elementPrefs";
import { SMALL_PRINT_LIMIT, SMALL_PRINT_CHARGE, firstSmallPrint, printFlatForZone } from "../../../lib/studio/truckPrint";
import { IconClipboard, IconPencil, IconRuler, IconBolt, IconWall, IconPlatform, IconCarpet, IconBulb, IconCheck,
  IconSearch, IconCamera, IconPrinter, IconNote, IconCalendar, IconFlower, IconFactory,
  IconCart, IconCopy, IconRepeat, IconAlert, IconPalette, IconChevron, IconSparkle,
  IconPlay, IconBox, IconSave, IconSliders, IconStar, IconCrown, IconFiller, IconGift } from "../../../components/icons.jsx";
import { isFoc, isTrussFoc, isPlatformFoc, withoutTrussFoc } from "../../../lib/studio/foc.js";
import { getEffectivePricing, resolveDateCategory } from "../../../lib/inventory/helpers";
import {
  ZONE_TYPE_TO_AREA, getCat, taxOr, FUNCTIONS, CATEGORIES, venueTypeLabel,
  maskingOptions, platformOptions, defaultCarpetMatId, CARPET_OFF, TRUSS_MATERIALS, trussBaseArea, trussRateFor,
  platformRowCost, liveAreaElementOptions, carpetPricingFor, carpetTakesStockPick, billedCarpetSqft, carpetLaidDims,
} from "../../../lib/studio/taxonomy";
import { catalogueDeletedLabel, catalogueDeletedTitle } from "../../../lib/studio/deletedCatalogue";
import { paletteNames, addPaletteInline } from "../../../lib/studio/colours";
import PaletteQuickAdd from "../../../components/studio/PaletteQuickAdd.jsx";
import { prefsOf, prefsPatch, setPrefsPatch, clearPrefsPatch, assignCarpets, carpetRemainingFor, floorSqftOf, applyCarpetPrefsToAll, CARPET_PREF_LABELS, CARPET_PREF_MAX } from "../../../lib/studio/carpetPrefs";
import { trussRowCost, calcZoneFabricCost, calcZoneFabric, fabricNewPart, looseFabricQty, guestFabricMultiplier, fabricRepeatDiscount, fabricPartRepeatOn, maskingRepeatOn, maskingGuestCost, zoneTrussStandingDiscountDetail, repeatCatFor, parseFlowerPalette, stringifyFlowerPalette, parseFabricPalette, stringifyFabricPalette, isDirectMandiElement, anchorsForPaletteByMaterial, snapRowDimsForProduction, isFlowerPickChoice, mandiElUnitPrice, flowerPickRateOf, fuzzyColourMatch, looseFabricRows, platformLizaKg, platformLizaFabricCost, platformLizaKgOfRow, platformFabricRft, fabricRentalRate } from "../../../lib/studio/pricing";
import { paletteSearch, paletteMatches } from "../../../components/studio/filterUI.jsx";
import { repeatOffZc, repeatOffEl, zoneHasRepeat } from "../../../lib/studio/repeatOff.js";
import { withKitPartRepeatRemapped } from "../../../lib/studio/repeatPricing.js";
import { resolveTrussConfig, trussInvForMaterial, nearestCleanSpans, nearestCleanHeights, trussPillarCount } from "../../../lib/studio/pricing";
import { reservedTrussStockOnDate, skeletonMaterialKey } from "../../../lib/ims/trussEngine";
import { liveAllocDateEntry } from "../../../lib/ims/liveStructAlloc";
import { fabricColourOptions, dropRemovedFabricColours } from "../../../lib/studio/fabricColourOptions";
import { qtyUsedElsewhereInBuild } from "../../../lib/studio/dealAvailability";
import { crossedMiddle } from "../../../lib/studio/zoneDrop";
import { logDiscountToClientToggle } from "../../../lib/studio/userActions";
import { todayStr } from "../../../lib/ims/attendance";
import { isHiddenSubcat, canFulfillShortfall } from "../../../lib/rateCard";
import { availableAtVenue, combineAvailability, fixedVenueFor, lockedAtFixedVenues } from "../../../lib/ims/fixedVenues";
import { groupIdsForZones } from "../../../lib/studio/zoneGroups";
import { CUSTOM_ZONE_TAG_PREFIX } from "../../../lib/studio/keys.js";
import { thumbUrl, fitUrl } from "../../../lib/studio/thumb.js";
import LooseFabricEditor from "../../../components/studio/LooseFabricEditor.jsx";
import KitFabricPicker from "../../../components/studio/KitFabricPicker.jsx";
import { kitDefaultColour } from "../../../lib/studio/kitFabric.js";
import ColourSelect from "../../../components/studio/ColourSelect.jsx";
import { isPastFunction } from "../../../lib/studio/pastFunctionLock.js";
import { lockBuildCtx, fromUserAction, BUILD_PAST_LOCK_NOTE } from "../../../lib/studio/buildPastLock.js";
import { prefetchImages } from "../../../lib/studio/prefetchImages.js";
import { makeS } from "../../../lib/studio/styles";
import { WASH_BANDS, GRAIN_URL } from "../../../lib/studio/pageWash";
import { canvaExportPdfUrl } from "../../../lib/canva";

// ═══ THE PANEL SHELL ═══
// Browse's left column, brought to Build so the two steps of the same flow are one product. Every
// number here is shared with it deliberately: the same curve, the same photograph, the same
// variable name (--sb-pw) so the header's transparent window works on both without a second set of
// rules. Only one of the two views is ever mounted, so they cannot collide.
const BD_CURVE = "M0,0 H1 C1,0.18 0.875,0.28 0.86,0.46 C0.845,0.66 1,0.82 1,1 H0 Z";
const BD_EDGE  = "M1,0 C1,0.18 0.875,0.28 0.86,0.46 C0.845,0.66 1,0.82 1,1";
const PANEL_BG =
  Object.values(import.meta.glob("../../../assets/ambria-panel-browse.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" }))[0] ||
  Object.values(import.meta.glob("../../../assets/ambria-panel.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" }))[0] ||
  null;
const PANEL_INK = "#F5F1E7";

import { sizeClassToPatternKey, resolveSizeKey } from "../../../lib/ims/flowerHelpers";
import { itemDimsText, kitDescendantIds, flowerPaletteTuplesOf } from "../../../lib/ims/helpers";
import LazyYT from "../../../components/studio/LazyYT.jsx";
import KitComponentsEditor from "../../../components/shared/KitComponentsEditor";
import { kitVariants, elementWithKit, currentKit, kitPool, markKitCustom, customKitsInBuild, elementWithParts, normKitParts } from "../../../lib/studio/kitVariants";
import ItemHoverThumb from "../../../components/shared/ItemHoverThumb";
import InventoryItemPickerModal from "../../../components/shared/InventoryItemPickerModal";
import PrintedWallsModal from "../../../components/studio/PrintedWallsModal.jsx";
import ClickablePhoto from "../../../components/shared/ClickablePhoto.jsx";
import CopyBuildModal from "../../../components/studio/CopyBuildModal.jsx";
import { roundKg } from "../../../lib/ims/qtyShown";
import { uploadToStorage, sha256Hex, STORAGE_FOLDERS } from "../../../lib/storage";

// Temporary crowd-sourced library cleanup (Phase 1b). While true, anyone on the build screen
// can push a corrected element list back to the master library photo ("Save correction to
// master"). Flip to false (one-line deploy) once all photos are verified to remove the button.
const CORRECTION_MODE = true;

// Stable empty set for zones with no grouping selection — a fresh `new Set()` per render would
// change identity every time and defeat any memo downstream of it.
const EMPTY_SET = new Set();


// ═══ TrussCard ═══
// The truss subsystem: type pills, dimensions, the span tip, truss type / material / drape
// density — and masking nested inside it, because masking panels attach to the truss.
// Module-scope so the icon components and maskingOptions / TRUSS_MATERIALS stay in scope.
// Compact page list: first, last, and a window around the current page. A library category can
// hold hundreds of photos, and 40 numbered buttons is not a pager.
// The four sections of a zone body, two per row. Order is the order of work: what goes in the
// zone, what holds it up, what it stands on, what gets printed.
const ZONE_SECTIONS = [
  { id: "elements", label: "Elements",        Icon: IconClipboard },
  { id: "truss",    label: "Truss & Masking", Icon: IconWall },
  { id: "platform", label: "Platform",        Icon: IconPlatform },
  { id: "print",    label: "Print",           Icon: IconPrinter },
];

function pageWindow(page, count, span = 1) {
  if (count <= 7) return Array.from({ length: count }, (_, i) => i);
  const keep = new Set([0, count - 1, page]);
  for (let d = 1; d <= span; d++) { keep.add(Math.max(0, page - d)); keep.add(Math.min(count - 1, page + d)); }
  const sorted = [...keep].sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i < sorted.length; i++) {
    if (i && sorted[i] - sorted[i - 1] > 1) out.push("…");
    out.push(sorted[i]);
  }
  return out;
}

// Copy of a truss row, carrying every field trussRowCost reads (see calcStructCost) and nothing
// else — the zone object also holds platform, carpet and element state that has no business on a
// truss row. `dims` and `mkWalls` are cloned, not shared, or editing the copy would reach back into
// the original. A fresh id keeps React keys distinct.
const cloneTrussRow = (src = {}) => ({
  id: "TR" + Date.now(),
  dims: { ...(src.dims || {}) },
  trT: src.trT,
  trussType: src.trussType,
  trussQty: src.trussQty ?? 1,
  trussFrontExt: src.trussFrontExt,
  trussFrontExtH: src.trussFrontExtH,
  trussBackDepth: src.trussBackDepth,
  trussMaterial: src.trussMaterial || "iron",
  drapeDensity: src.drapeDensity || "moderate",
  mkOn: !!src.mkOn,
  mkT: src.mkT || "",
  mkS: src.mkS,
  mkWalls: { ...(src.mkWalls || {}) },
  mkWallMat: src.mkWallMat ? { ...src.mkWallMat } : undefined,
  customCeilingItemId: src.customCeilingItemId || null, customCeilingQty: src.customCeilingQty ?? null,
  customMaskingItemId: src.customMaskingItemId || null,
});

// Loose Liza/Masking/Curtain (Fabric card's "+ Add loose" rows, 2026-11-02 owner ask): a colour +
// qty the salesperson adds by hand, beyond whatever this truss's own geometry already calls for.
// stockKey picks which of IMS's three Fabric Stock tables (Admin → Planning → Fabric Stock) the
// colour dropdown offers; rateKey/rateKeyNew are the SAME rates calcZoneFabricCost already bills
// the rest of this row's fabric at (pricing.js's looseFabricQty folds these rows into that same
// formula, so there's exactly one rate lookup — this can't drift from what's shown above it).
// LOOSE_FABRIC_KINDS moved to components/studio/LooseFabricEditor.jsx with the editor itself.
// The Elements panel's "Loose fabric" and the truss card's Fabric group are two separate lists (elLooseFabric / looseFabric), both billed
// (pricing.js looseFabricRows) - owner ask 2026-12-02: editing one must not change the other. A zone with no truss has no truss card, so
// its older looseFabric rows (which only this panel could edit) show here until first edited, then move into elLooseFabric.
const elLooseRowsOf = (zc) => (Array.isArray(zc?.elLooseFabric) ? zc.elLooseFabric : (zc?.trT ? [] : (Array.isArray(zc?.looseFabric) ? zc.looseFabric : [])));
const setElLoose = (zc, next) => ({ ...(zc || {}), elLooseFabric: next, ...(zc?.trT ? {} : { looseFabric: undefined }) });
// The platform's own Liza (pricing.js platformLizaKg) inside the zone's fabric bill (calcStructCost's `fabric`): kg x the zone's Old / New
// Liza rate x the IMS guest fabric multiplier (x the venue scale), never more than the bill itself. It is shown and totalled with the
// Platform (owner ask 2026-12-16: "ye platform mai dikhaye na truss mai nhi"), so the Truss & Masking tile leaves it out.
// zoneKey: the zone's Old-stock-first share (structRates.fabricNewShare["<zone>|0"]) - when the colour's Old Liza is used up on the
// date, the part past it bills at the New rate, and that extra moves with the platform too (owner report 2026-12-24: an empty truss
// showed Rs1,375 on Truss & Masking - the platform's 3.74 kg Liza at the New rate, only its Old-rate price taken off).
export const platformLizaGuestPrice = (zc, structRates, fabricTotal, scale = 1, zoneKey) => {
  const kg = platformLizaKg(zc);
  const inv = structRates?.trussInv;
  if (!(kg > 0) || !inv?.rates) return 0;
  const share = zoneKey != null ? structRates?.fabricNewShare?.[`${zoneKey}|0`] || null : null;
  const price = platformLizaFabricCost(zc, inv, zc.drapeDensity, share) * guestFabricMultiplier(structRates) * (Number(scale) || 1);
  return Math.min(Number(fabricTotal) || 0, Math.round(price));
};

// `nested` renders this same card as one of a zone's EXTRA truss structures: identical body, but
// titled "Truss N", carrying a remove control and no Add button of its own. Reusing the component
// rather than writing a cut-down row is what keeps an added truss genuinely equal to the first —
// front extension, the auto Box/Single-U line, custom ceiling and its own masking all included.
export function TrussCard({ S, customCeilingField, k, zc, zm, st, sZ, sD, fmt, showCosts, isDark, border, textP, textS, accent, customMaskingField, maskOpts = [], trussRates, structRates, nested = false, title, onRemove, rowIdx, trussInv, venueTruss, scale = 1, guestDiscPct = 0, guestFabricDiscPct = 0, maskingColours = [], maskingColourOptions = [], guestPriceMultiplier = 1, trussRepeat = false, fabricChipRepeat = false, fabricPaletteColours = null, trussReserved, stockDateLabel = "", stockShort = null, stockAlts = null }) {
  // What THIS truss structure costs. Same function the cost engine sums over every row, so the
  // figure on the card and the figure in the bill cannot drift.
  // guestPriceMultiplier — the 1.0/1.1/1.2…x dial (Build's own filter-rail dots) folds into the
  // Truss & Masking SECTION TILE via StudioApp.jsx's scaleStruct, but this per-row card computed its
  // own rowCost straight from trussRowCost and never got the multiplier — the card showed the raw
  // pre-markup figure while the tile total summing these same cards was already marked up.
  const rowCostRaw = trussRowCost(zc, structRates || { trussRates });
  // The truss's shape as drawn, FOC or not. resolveTrussConfig reads a FOC truss as "no truss" (nothing to price or reserve),
  // which on this card hid the type picker and - for a U truss with masking - read as a type change that rewrote its masking
  // walls. The card's own controls read the shape from this; prices and stock still see the FOC.
  const zcShape = isTrussFoc(zc) ? { ...zc, trussFoc: undefined } : zc;
  const rowCost = guestPriceMultiplier === 1 ? rowCostRaw : {
    truss: rowCostRaw.truss * guestPriceMultiplier,
    masking: rowCostRaw.masking * guestPriceMultiplier,
    ceiling: rowCostRaw.ceiling * guestPriceMultiplier,
  };
  // TEMP — owner ask, pending team discussion, may be removed: this card prices off the flat
  // sqft model (trussRowCost) while the fixed-venue pillar/beam discount is computed from the
  // detailed RFT model (zoneTrussStandingDiscountDetail) — see calcStructCost, which bridges the
  // two by subtracting this same rupee figure from its own total. Mirrored here so the card the
  // salesperson is looking at agrees with that total instead of showing the pre-discount number.
  const rowDiscount = venueTruss ? zoneTrussStandingDiscountDetail(zc, trussInv, venueTruss).total : 0;
  // The guest's flat Repeat structure discount (calcStructCost's applyDiscount, 25%) — the Truss &
  // Masking tile already takes it off, so the card has to as well or the two disagree by exactly
  // that amount. Fabric is never in it, same as calcStructCost.
  const guestDisc = guestDiscPct > 0 ? Math.round(rowCost.truss * guestDiscPct / 100) : 0;
  // Masking has its own Repeat button (zc.mkRep): marked Repeat, or — when never touched — following the zone's
  // Truss & Masking Repeat chip, as it always did. guestFabricDiscPct follows the same Fixed-Venue/Repeat
  // split as guestDiscPct (structDiscountFor(...).truss) — 25 when either applies, else 0. Same helper
  // calcStructCost uses, so card and bill agree.
  const maskRepOn = maskingRepeatOn(zc, trussRepeat);
  const maskingShown = guestFabricDiscPct > 0 ? maskingGuestCost(rowCost.masking, zc, trussRepeat, guestFabricDiscPct) : rowCost.masking;
  const maskingRepOff = Math.max(0, rowCost.masking - maskingShown);
  const discountedTruss = Math.max(0, rowCost.truss - rowDiscount - guestDisc);
  // The drape fabric (Liza / masking panels / curtains) this truss is billed for — the same call
  // calcStructCost adds into the Truss & Masking total. It had no figure on the card, so the chip
  // above showed truss + fabric while the card showed the truss alone, and the two looked unrelated.
  const fabricInv = trussInv || structRates?.trussInv;
  // IMS's Masking fabric colours with their reference photos, for the masking colour pickers (ColourSelect)
  const maskColourOpts = maskingColourOptions.map((c) => ({ name: c, photo: ((fabricInv?.maskingStock) || []).find((r) => String(r?.colour || "").trim() === c)?.photo || "" }));
  // Only a colour IMS actually stocks for masking ever belongs on this truss — the Fabric Palette
  // can tag a colour ("Brown") with no real Masking fabric stock row at all, which used to still
  // show up in the "Default" hint with nothing behind it (owner report 2026-11-27). Resolved to the
  // STOCK's own colour name, exact (case-insensitive) match tried first, fuzzyColourMatch only as a
  // fallback ("Mocha" against a stock row named "Mocha Brown", the same loose match pricing's own
  // auto-fill already uses) — fuzzy-only used to pick WHICHEVER stock name matched first
  // alphabetically when more than one loosely matched (regression review, 2026-11-27: "White" with
  // stock ["Off White","White"] resolved to "Off White"), silently picking the wrong colour to bill
  // and reserve stock for. A value from this list is always exactly one maskingColourOptions entry,
  // safe to write straight into zc.mkColour.
  const resolveMaskingStockColour = (name) => {
    const n = String(name || "").trim();
    if (!n) return null;
    return maskingColourOptions.find(opt => opt.toLowerCase() === n.toLowerCase()) || maskingColourOptions.find(opt => fuzzyColourMatch(n, opt)) || null;
  };
  const validMaskingColours = [...new Set(maskingColours.map(resolveMaskingStockColour).filter(Boolean))];
  // zc.lizaColour/curtainColour can be a ratio string ("Ivory:60, Gold:40", parseFlowerPalette's own
  // format — see the Fabric row below) when a truss splits its drape over several colours; the
  // masking auto-fill (below) wants ONE colour to suggest, so this takes the largest share, not the
  // whole string verbatim (which used to resolve to whichever colour inside it sorted first
  // alphabetically against stock, same wrong-pick class of bug as the exact-match fix above).
  const primaryDrapeColour = (raw) => {
    const list = parseFlowerPalette(raw);
    return list.reduce((best, c) => (!best || c.pct > best.pct ? c : best), null)?.name || null;
  };
  // The truss's smart dim tips (below the W/D/H row), worked out up here so the box each tip is about can turn red too
  // (owner ask 2026-11-17: "jahan dikkat hai usme red") - the salesperson sees which field to change, not only the line.
  // A FOC truss takes nothing from stock - no stock tips.
  const dimTips = (fabricInv && !isTrussFoc(zc)) ? (() => {
    const matInv = trussInvForMaterial(fabricInv, zc.trussMaterial);
    const eng = matInv.settings || {};
    const H = Number(zc.dims?.H) || 0;
    const cfg = resolveTrussConfig(zc);
    const copies = zc.trussQty === 0 ? 0 : Math.max(1, Number(zc.trussQty) || 1);
    const reserved = trussReserved?.[skeletonMaterialKey(fabricInv, zc.trussMaterial)];
    const spanPiecesNeeded = (cfg.config === "full_box" ? 2 : 1) * copies;
    const spanTips = copies === 0 ? [] : [["W", "Width"], ["L", "Depth"]].map(([d, label]) => {
      const val = Number(zc.dims?.[d]) || 0;
      if (!val) return null;
      // Pole: a beam short of the typed span is tipped too (flagGap) - its 1ft tolerance kept those sizes silent
      const tip = nearestCleanSpans(val, H, { maxSpanFt: eng.maxSpanFt, trussInv: matInv, piecesNeeded: spanPiecesNeeded, material: zc.trussMaterial, reserved, flagGap: String(zc.trussMaterial || "").toLowerCase() === "pole" });
      if (!tip) return null;
      // A "needs a joint" tip with nothing nearby to suggest has nothing useful to say —
      // stays silent, same as always. A "stock" tip is worth showing even with nothing
      // nearby: it's real news (this typed value genuinely isn't buildable from what's
      // free today), not just "no alternative found".
      if (tip.reason === "joint" && !tip.down && !tip.up) return null;
      return { kind: "span", d, label, val, ...tip };
    }).filter(Boolean);
    const heightPiecesNeeded = trussPillarCount(zc, matInv) * copies;
    const hTip = (copies > 0 && H && heightPiecesNeeded)
      ? nearestCleanHeights(H, { trussInv: matInv, piecesNeeded: heightPiecesNeeded, reserved })
      : null;
    const tips = [...spanTips, ...(hTip ? [{ kind: "height", label: "Height", val: H, ...hTip }] : [])];
    return tips;
  })() : [];
  // The Sold gate's date-level shortage on THIS truss (other events + this deal's own trusses that day): a short beam is
  // the span (Width / Depth), a short pillar the Height. A FOC truss reserves nothing, so it never shows.
  const shortList = Array.isArray(stockShort) && stockShort.length && !isTrussFoc(zc) ? stockShort : [];
  const dimShort = (d) => shortList.some((r) => (r.kind === "pillar" ? d === "H" : (d === "W" || d === "L") && (Number(zc.dims?.[d]) || 0) > 0));
  const dimHasTip = (d) => dimShort(d) || dimTips.some((t) => (t.kind === "span" ? t.d === d : d === "H"));
  // Guest price — same multiplier calcStructCost folds into the Truss & Masking tile (IMS-set).
  const fabMult = guestFabricMultiplier(structRates);
  // The Fabric card shows Liza + velvet curtains only. The wall masking panels in the same fabric
  // bill belong with the walls, so they are shown on the Masking card instead (added to its own
  // figure below) — same total, each part under the control that causes it. Without-walls is the
  // same calculation with no walls masked.
  // Old stock first, then New (owner ask 2026-12-09): this truss row's part past its colour's Old stock on the date bills at the New
  // rate (StudioApp's fabricOverflow -> structRates.fabricNewShare, keyed "<zone>|<row>": row 0 = the zone's own truss).
  const fabricNewShare = structRates?.fabricNewShare?.[`${k}|${rowIdx == null ? 0 : rowIdx + 1}`] || null;
  // the platform's own Liza (pricing.js platformLizaKg) is shown with its price on the platform row, so it is left out of
  // this truss card's figures (still billed with the zone's fabric)
  const fabricAll = fabricInv ? calcZoneFabricCost({ ...zc, _noPlatLiza: true }, fabricInv, [], zc.drapeDensity || "moderate", undefined, fabricNewShare) * fabMult : 0;
  // What each drape preset would pull, in the units Deal Check allocates (RC-82, the preset tooltips).
  const fabQtyAt = (density) => (fabricInv && !zc.noFabric ? calcZoneFabric({ ...zc, _noPlatLiza: true }, fabricInv, density) : null);
  const fabQtyText = (f) => !f ? "" : [f.lizaKg > 0 && `Liza ${roundKg(f.lizaKg)} kg`, f.curtainPieces > 0 && `Velvet curtains ${f.curtainPieces} pc`, f.maskingPieces > 0 && `Wall masking ${f.maskingPieces} pc`].filter(Boolean).join(" · ");
  const fabricCost = fabricInv ? calcZoneFabricCost({ ...zc, mkOn: false, mkWalls: {}, _noPlatLiza: true }, fabricInv, [], zc.drapeDensity || "moderate", undefined, fabricNewShare) * fabMult : 0;
  const wallPanelCost = Math.max(0, fabricAll - fabricCost);
  // The Custom Ceiling panel bills inside rowCost.truss (and takes the Repeat discount with it), but
  // it replaces the ceiling drape, so it's pulled out of Truss and shown on its own under Drape
  // instead — a standalone figure, not folded into Fabric (which used to add it on top of fabricCost,
  // making Fabric's own number look inflated next to Drape's identical figure right beside it).
  const ceilingShown = guestDiscPct > 0 ? Math.round(rowCost.ceiling * (1 - guestDiscPct / 100)) : rowCost.ceiling;
  const trussShown = Math.max(0, discountedTruss - ceilingShown);
  // Wall-masking fabric pieces belong to the Fabric figure (owner ask: the Masking card shows the
  // masking price alone), so Fabric = Liza + curtains + wall fabric pieces, and the tile still adds up.
  // Repeat on a Fabric-card icon (Liza / curtains) takes the flat pct off that part only; an icon never
  // touched follows the zone's Truss & Masking Repeat chip (fabricChipRepeat — the chip only, not a Fixed
  // Venue). Same helper calcStructCost uses, so card and bill agree.
  const fabricRepOff = fabricInv ? fabricRepeatDiscount(zc, fabricInv, zc.drapeDensity || "moderate", fabMult, guestFabricDiscPct, fabricChipRepeat, fabricNewShare) : 0;
  const fabricShown = fabricCost + wallPanelCost - fabricRepOff;
  const [fabMenu, setFabMenu] = useState(null); // which Fabric icon's menu is open ("fabLiza" | "fabCurtain")
  // Where that menu sits on screen. It is drawn in a portal (fixed), not inside the card: the card clipped it, leaving two
  // colours of the list visible (owner report 2026-11-14). Opens below the icon, or above it when there is more room there.
  const [fabMenuPos, setFabMenuPos] = useState(null);
  const fabMenuRef = useRef(null);
  const openFabMenu = (key, el) => {
    if (fabMenu === key) { setFabMenu(null); return; }
    const r = el.getBoundingClientRect(), vh = window.innerHeight, vw = window.innerWidth, W = 240;
    const below = vh - r.bottom - 12, above = r.top - 12;
    const left = Math.max(8, Math.min(r.left, vw - W - 8));
    setFabMenuPos(below >= 360 || below >= above ? { left, top: r.bottom + 4, maxHeight: below } : { left, bottom: vh - r.top + 4, maxHeight: above });
    setFabMenu(key);
  };
  // a fixed menu does not follow the page: scrolling the page (not the menu's own list) or resizing closes it
  useEffect(() => {
    if (!fabMenu) return undefined;
    const close = (e) => { if (e?.type === "scroll" && fabMenuRef.current && fabMenuRef.current.contains(e.target)) return; setFabMenu(null); };
    const onKey = (e) => { if (e.key === "Escape") setFabMenu(null); };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("scroll", close, true); window.removeEventListener("resize", close); window.removeEventListener("keydown", onKey); };
  }, [fabMenu]);
  // Width, Depth and Height all filled = a Box (the rule sD applies when a dimension is typed). A truss
  // whose type was left at "Single U" by some other path (a copied build, a photo's own dims) hid the
  // Custom Ceiling and priced as a U; trT is brought back in line so every reader — price, Deal Check,
  // IMS — sees the same truss. No saved quote is in that state (checked), so nothing re-prices.
  const _dm = zc.dims || {};
  const threeDims = [_dm.W || _dm.S, _dm.L, _dm.H].every(x => (Number(x) || 0) > 0);
  useEffect(() => { if (threeDims && zc.trT && zc.trT !== "box") sZ({ trT: "box" }); }, [threeDims, zc.trT]); // eslint-disable-line react-hooks/exhaustive-deps
  // ═══ ONE SELECTED-STATE ═══ These three rows previously used a dark outline (material),
  // PINK (drape) and a borderless grey fill (masking). The borderless one was the real problem:
  // unselected options rendered as plain text and did not look clickable. `border` is never
  // "none" here, and the fill/tick match the filter pills used elsewhere in the app.
  const optPill = (sel) => ({
    display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 10px", borderRadius: 999,
    fontSize: 11.5, fontWeight: sel ? 700 : 500, cursor: "pointer", whiteSpace: "nowrap",
    lineHeight: 1.3, transition: "all 0.15s",
    background: sel ? (isDark ? "rgba(201,169,110,0.2)" : "#F6E7C8") : "transparent",
    color: sel ? (isDark ? "#D9BE86" : "#8A6A2F") : textS,
    border: `1px solid ${sel ? accent : border}`,
  });
  // Uppercase micro-caption, replacing "Truss Material:" sentence case with a colon.
  const rowCap = { fontSize: 9.5, fontWeight: 800, letterSpacing: 1, textTransform: "uppercase", color: textP, flexShrink: 0, marginRight: 2 };
  // Per-wall material chips (owner ask 2026-12-02: "iska ui theek kro"): readable size, same selected look as the Default row above.
  const wallPill = (sel) => ({ ...optPill(sel), padding: "3px 9px", fontSize: 11 });
  return (
              /* Every truss is drawn the same — same border, same fill — so a second structure reads
                 as an equal of the first rather than a lesser sub-item. They stay visually separate
                 through spacing alone: 14px above a nested card clears the parent's masking block,
                 whose accent left-rule runs to its own bottom edge and would otherwise touch it.
                 box-sizing keeps the inner card inside the parent's padding instead of spilling
                 past its right edge. */
              <div style={{boxSizing:"border-box",width:"100%",
                border:`1px solid ${isDark?"rgba(255,255,255,0.07)":"rgba(26,26,46,0.08)"}`,
                borderRadius:10,padding:"10px 12px",marginTop:nested?14:0,marginBottom:nested?0:9,
                background:isDark?"rgba(255,255,255,0.015)":"#fff",
                fontSize:12.5}}>
                {/* Not gated on zm.defaultTruss any more — that flag is off for every zone created
                    from an area name, which left the card empty on the zones people actually build
                    in. It now only seeds which truss type is preselected. */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 0",borderBottom:`1px solid ${border}`}}>
                  <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}><span style={{display:"inline-flex",alignItems:"center",gap:6,fontWeight:600,color:textP}}><IconBolt size={12}/>{title||"Truss"}</span>
                    {/* FOC (owner ask 2026-11-17): this whole truss setup - structure, drape / fabric, masking, loose fabric, custom
                        ceiling - is already standing at the venue from an earlier event. Billed nothing, no crew, no truck, nothing
                        blocked in IMS (lib/studio/foc.js isTrussFoc). Same gift mark as an element's FOC. Writes trussFoc: true, or
                        removes it (undefined drops out of the saved JSON), so isTrussFoc stays the only test. */}
                    <button type="button" aria-pressed={isTrussFoc(zc)}
                      onClick={()=>sZ({trussFoc: isTrussFoc(zc) ? undefined : true})}
                      title={isTrussFoc(zc)
                        ? "FOC — this truss is already at the venue: free, not blocked. Click to bill it normally again."
                        : "Mark FOC (free of cost) — this truss, with its fabric, masking and ceiling, is already standing at the venue from an earlier event: the guest isn't billed, no crew or truck is counted, and nothing is blocked in IMS."}
                      style={{display:"inline-flex",alignItems:"center",gap:4,height:20,padding:isTrussFoc(zc)?"0 7px":"0 4px",borderRadius:6,cursor:"pointer",fontFamily:"inherit",lineHeight:1,fontSize:10.5,fontWeight:700,
                        color:isTrussFoc(zc)?"#7C3AED":textS,background:isTrussFoc(zc)?"#7C3AED18":"transparent",border:isTrussFoc(zc)?"1px solid #7C3AED66":"1px solid transparent",opacity:isTrussFoc(zc)?1:0.6}}>
                      <IconGift size={11}/>{isTrussFoc(zc)&&"FOC"}
                    </button>
                    {/* How the rupees happen. Area and mode come from trussBaseArea — the same helper
                        trussRowCost charges on — and the rate from the live IMS truss rates for this
                        material + drape, so the caption cannot claim a different sum from the price.
                        Shows this ROW's base structure; front extension and a custom ceiling item are
                        priced on top and are visible in their own fields. */}
                    {showCosts&&!isTrussFoc(zc)&&(()=>{
                      // snapRowDimsForProduction is a no-op as of 2026-11-04 (owner decision: bill/
                      // display the raw typed dims, no auto-shrink-to-minimum-joints) — kept as a
                      // passthrough so this caption's sqft/rate still describe the SAME structure the
                      // card's own ₹ total (rowCost.truss) was computed from, in case snapping returns.
                      const snappedZc = fabricInv ? snapRowDimsForProduction(zc, fabricInv) : zc;
                      const base=trussBaseArea(snappedZc);
                      if(!base.area) return null;
                      const r=trussRateFor(base.mode==="box"?"box":"singleU",zc.trussMaterial,zc.drapeDensity,trussRates,base.area);
                      // Explicit 0 — a placeholder truss: no physical structure billed, dims kept only
                      // to drive Liza/Masking/Curtain fabric demand (trussRowCost returns ₹0 for it).
                      if (zc.trussQty === 0) return <span style={{fontSize:10.5,color:textS,fontWeight:400}}>{base.a}×{base.b} = {base.area} sqft — <b style={{color:accent}}>dims only, no truss billed</b> (still used for fabric/liza/curtain)</span>;
                      const qty=Math.max(1,zc.trussQty||1);
                      // Oversize tiering (!zc.noFabric only — the "Without fabric" column is a flat
                      // admin-set number with no tiering concept of its own): show the two bands
                      // explicitly rather than one blended decimal rate, which priced correctly but
                      // read like a typo (e.g. "₹19.59/sqft") with nothing explaining where it came
                      // from.
                      const showTiered = !zc.noFabric && r.overApplies;
                      // guestPriceMultiplier — rowCost.truss above already has it folded in; these
                      // rate figures are read straight off IMS and didn't, so the caption quoted a
                      // stale pre-markup ₹/sqft next to an already-marked-up card total.
                      const gpm = guestPriceMultiplier;
                      return <span style={{fontSize:10.5,color:textS,fontWeight:400}}>
                        {base.a}×{base.b} = {base.area} sqft{showTiered
                          ? <> — {r.overThreshold} sqft × {fmt(r.baseRate*gpm)} + {Math.round((base.area-r.overThreshold)*100)/100} sqft × {fmt(r.overRate*gpm)} (oversize)</>
                          : <> × {fmt((zc.noFabric?r.noFabricRate:r.rate)*gpm)}/sqft{zc.noFabric?" (no fabric)":""}</>}
                        {qty>1?` × ${qty}`:""}
                        {rowDiscount>0&&<span style={{color:"#10B981",fontWeight:600}}> − {fmt(rowDiscount)} venue discount</span>}
                      </span>;
                    })()}
                  </div>
                  {/* THIS structure's own cost, not st.truss. st.truss is the zone's total across
                      every row, so it could only be shown on the first card — which left every
                      added truss with no price against it. Each card states its own; the zone total
                      is in the zone header and the Live Estimate. */}
                  {/* The ✕ gets a slot of its own that is reserved on EVERY card, empty on the
                      first. Rendering it only where it exists let it push the price left on the
                      extra cards, so the figures sat at two different x positions down the stack
                      and stopped reading as a column. */}
                  <span style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                    {showCosts&&<span title={rowDiscount>0||guestDisc>0?"Discount applied":undefined} style={{fontWeight:600,color:rowDiscount>0||guestDisc>0?"#10B981":textP}}>{fmt(trussShown)}</span>}
                    <span style={{width:14,display:"inline-flex",justifyContent:"center",flexShrink:0}}>
                      {nested&&<span onClick={onRemove} title="Remove this truss" style={{cursor:"pointer",color:"#E11D48",fontSize:14,fontWeight:700,lineHeight:1}}>✕</span>}
                    </span>
                  </span>
                </div>
              <div style={{display:"flex",gap:8,marginBottom:6}}>
                {[["W","Width"],["L","Depth"],["H","Height"]].map(([d,label])=><div key={d} style={{flex:1}}><div style={{fontSize:11.5,color:textS,marginBottom:3}}>Truss {label} (ft)</div>
                  <NumField value={zc.dims?.[d]||""} onCommit={n=>sD(d,n)} blankCommit commitOn="blur" title={dimHasTip(d)?"See the tip below - this size needs a change":undefined} style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center",...(dimHasTip(d)?{borderColor:"#EF4444",boxShadow:"0 0 0 1px #EF4444",color:"#B91C1C"}:null)}}/></div>)}
                {/* Scale By (the zone header's "set of N" multiplier) rescales this the same way it
                    rescales a Platform row's own Qty and a print row's own qty, keeping a per-set
                    base across changes (see setZoneScale). */}
                {zc.trT&&<div style={{flex:1}}><div style={{fontSize:11.5,color:textS,marginBottom:3}} title="0 = no truss structure billed — keep the dims above to drive Liza/Masking/Curtain fabric only (e.g. a client-owned or pre-existing frame).">Truss Qty</div>
                  <NumField commitOn="pause" min={0} allowDecimal={false} value={zc.trussQty??1} onCommit={nextQty=>{
                    sZ({trussQty:nextQty, trussQtyBase: scale>1?nextQty/scale:nextQty});
                  }} style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center"}}/></div>}
                {zc.trT&&<div style={{flex:1}}><div style={{fontSize:11.5,color:textS,marginBottom:3}} title="Single-U extension on each front side, this many ft long. Priced as 2× Single U truss. Rare.">Front ext (ft/side)</div>
                  <NumField min={0} value={zc.trussFrontExt||""} onCommit={n=>sZ({trussFrontExt:n})} blankCommit commitOn="blur" placeholder="0" style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center"}}/></div>}
                {zc.trT&&(Number(zc.trussFrontExt)||0)>0&&<div style={{flex:1}}><div style={{fontSize:11.5,color:textS,marginBottom:3}} title="Height of the front extension (can differ from box height). Defaults to box height.">Ext height (ft)</div>
                  <NumField min={0} value={zc.trussFrontExtH||""} onCommit={n=>sZ({trussFrontExtH:n})} blankCommit commitOn="blur" placeholder={String(zc.dims?.H||0)} style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center"}}/></div>}
              </div>
              {/* Smart dim tip (owner ask, 2026-11-04; extended to Height + real stock availability,
                  2026-11-11) — replaces the removed "+1ft/pillar" hint with one that actually
                  reflects §23 Phase 7's budget→built→physical formula: suggests nudging a typed span
                  to the NEAREST value (down or up) whose beam budget resolves to one clean in-stock
                  beam (resolveBeamSegment's own joints===0, the same resolver the card's own preview
                  builds from) instead of needing a joint. Checked per axis (Width/Depth) since Full
                  Box's two sides each run the budget pipeline independently — nearestCleanSpans
                  itself decides whether a given axis is even in play (a half_box's Depth is a fixed
                  engineering setting, not something sales types, so it naturally yields nothing
                  here). Also folds in pillar stock for this height (nearestCleanSpans returns null
                  outright if the pillars themselves can't be assembled from stock — no beam choice
                  fixes that) and, for Full Box, requires 2 units of stock per size (its front+back /
                  left+right beams reuse the same segment length, so 1 unit isn't enough) — further
                  multiplied by Truss Qty (copies below), since more than one copy needs that many
                  more of the same size. `reserved` (trussReserved, computed once per date in the
                  parent) nets OTHER events' real commitments off the raw catalog count, so a
                  suggestion is never a size that's actually spoken for elsewhere on this date, and an
                  "already clean" size that's fully booked out still surfaces as a real shortage
                  (nearestCleanSpans/nearestCleanHeights' "stock" reason) instead of going quiet — a
                  0-down/0-up "stock" result is still shown (it has something real to say: there's no
                  nearby fix, but the typed value genuinely isn't buildable from what's free today),
                  unlike a "joint" result with nothing nearby, which stays silent as it always has.
                  Height gets the same "nearest clean value" treatment via nearestCleanHeights, but
                  — owner decision, 2026-11-11 — a working ground-spacer build (joints: 1, e.g. 17ft =
                  15ft pillar + 2ft beam) is a normal, accepted build and is never nudged away from;
                  only a genuine stock shortfall or a height that can't be assembled at all surfaces. */}
              {shortList.length > 0 && (
                <div style={{marginBottom:6,padding:"6px 10px",borderRadius:8,background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.35)",fontSize:11.5,color:"#B91C1C",fontWeight:600,lineHeight:1.45}}>
                  ⚠ Change this truss — stock short: {[...new Set(shortList.map((r) => `${r.text} on ${/^\d{4}-\d{2}-\d{2}$/.test(r.date || "") ? new Date(r.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : r.date}`))].join(", ")}. Change the size in red or the material, or this deal can't be marked Sold.
                  {/* what would fix it, each checked on the date's real stock (trussShortAlternatives) - a click applies it */}
                  {Array.isArray(stockAlts) && stockAlts.length > 0 && (
                    <div style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:6,marginTop:6}}>
                      <span style={{fontWeight:700}}>Fits in stock:</span>
                      {stockAlts.map((a) => (
                        <button key={a.label} type="button" onClick={() => (a.type === "dim" ? sD(a.d, a.v) : sZ({ trussMaterial: a.mat }))}
                          title={a.type === "dim" ? `Set ${a.label} - this truss then needs nothing that is short` : `Switch this truss to ${a.label} - enough of it is free that day`}
                          style={{fontSize:11,fontWeight:700,color:"#047857",background:"#ECFDF5",border:"1px solid #6EE7B7",borderRadius:999,padding:"2px 10px",cursor:"pointer",fontFamily:"inherit"}}>{a.label}</button>
                      ))}
                    </div>
                  )}
                </div>
              )}
              {dimTips.length > 0 && (() => {
                const tips = dimTips;
                const stockLabel = stockDateLabel ? `on ${stockDateLabel}` : "in stock";
                return (
                  <div style={{marginBottom:6,fontSize:11,color:"#EF4444",fontWeight:600,lineHeight:1.5}}>
                    {tips.map((t) => {
                      if (t.kind === "span") {
                        const opts = [];
                        if (t.down) opts.push(<span key="down">try <b>{t.down.span}ft</b> ({t.down.budget}ft beam)</span>);
                        if (t.up) opts.push(<span key="up">try <b>{t.up.span}ft</b> ({t.up.budget}ft beam)</span>);
                        if (t.reason === "gap") {
                          return <div key={t.d}>💡 {t.label} {t.val}ft uses a {t.size}ft beam — {t.gap}ft short{opts.length ? <> — {opts[0]}{opts[1] ? <> or {opts[1]}</> : null} for an exact fit.</> : "."}</div>;
                        }
                        if (t.reason === "stock" && !opts.length) {
                          return <div key={t.d}>💡 {t.label} {t.val}ft uses a {t.size}ft beam — only {t.free} free {stockLabel} ({t.needed} needed), and nothing nearby is free either.</div>;
                        }
                        return (
                          <div key={t.d}>
                            💡 {t.label} {t.val}ft {t.reason === "stock" ? `uses a ${t.size}ft beam, only ${t.free} free ${stockLabel} (${t.needed} needed) —` : "needs a joint to build —"} {opts[0]}{opts[1] ? <> or {opts[1]}</> : null} instead.
                          </div>
                        );
                      }
                      // Height — "unbuildable" or "stock" only (a working spacer build is never tipped).
                      const opts = [];
                      if (t.down) opts.push(<span key="down">try <b>{t.down.height}ft</b></span>);
                      if (t.up) opts.push(<span key="up">try <b>{t.up.height}ft</b></span>);
                      const lead = t.reason === "unbuildable"
                        ? `💡 ${t.label} ${t.val}ft can't be built from pillar stock`
                        // t.size/t.needed name the ACTUAL short piece — a spacer build's ground beam
                        // can be what's short, not the pillar itself, and needs its own qty (e.g. 2
                        // per pillar), not just heightPiecesNeeded.
                        : `💡 ${t.label} ${t.val}ft — its ${t.size}ft piece: only ${t.free} free ${stockLabel} (${t.needed} needed)`;
                      return <div key="height">{lead}{opts.length ? <> — {opts[0]}{opts[1] ? <> or {opts[1]}</> : null} for a clean single pillar.</> : "."}</div>;
                    })}
                  </div>
                );
              })()}
              {/* ── §23 Truss Type selector + Height-anchor validation ── */}
              {(()=>{
                const tr = resolveTrussConfig(zcShape);
                // Don't render anything when no truss intended (all blank)
                if (tr.source === "none") return null;
                // Validation error → inline red message (soft-block via Summary nav warning)
                if (tr.source === "invalid") {
                  return <div style={{marginBottom:10,padding:"8px 12px",borderRadius:8,background:"rgba(220,38,38,0.08)",border:"1px solid rgba(220,38,38,0.3)",fontSize:12,color:"#B91C1C",fontWeight:600,display:"flex",alignItems:"center",gap:6}}>
                    <span>⚠️</span><span>{tr.error}</span>
                  </div>;
                }
                // 3-dim filled → auto-Full Box (read-only label, no choice)
                // All 3 dims filled ⇒ Full Box, with nothing to choose. The banner that said so was
                // a red-tinted restatement of the numbers directly above it, so it read as a warning
                // while carrying no action. Silent now; the 2-dim picker below still appears when
                // there IS a decision to make.
                if (tr.source === "auto-3dim") return null;
                // 2-dim → sales picks U or Half Box (default Half if not picked)
                const picked = zc.trussType;
                const opts = [
                  { id:"u_only",   label:"U Truss",       hint:"Cheapest — top + 2 sides only" },
                  { id:"half_box", label:"Half Box Truss", hint:"Middle — 3 sides (no back beam)" },
                ];
                return <div style={{marginBottom:10,padding:"8px 10px",borderRadius:8,background:isDark?"rgba(255,255,255,0.03)":"#FFFEF8",border:`1px solid ${border}`}}>
                  <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:6}}>
                    <span style={{fontSize:12,fontWeight:600,color:textS}}>Truss Type:</span>
                    {tr.source==="default-on-forget" && <span style={{fontSize:11,padding:"1px 6px",borderRadius:4,background:"rgba(217,119,6,0.12)",color:"#A16207",fontWeight:600}}>defaulted to Single U</span>}
                  </div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap"}}>
                    {opts.map(o=>{
                      const isOn = picked === o.id;
                      // When not picked, Single U (u_only) visually shows as the default (lighter highlight)
                      const isDefault = !picked && o.id === "u_only";
                      return <button key={o.id} onClick={()=>sZ({trussType:o.id})}
                        style={{padding:"4px 10px",borderRadius:6,border:`1px solid ${isOn?textP:(isDefault?"rgba(217,119,6,0.4)":border)}`,background:isOn?"rgba(0,0,0,0.06)":(isDefault?"rgba(217,119,6,0.06)":"transparent"),color:isOn?textP:textS,fontSize:11.5,cursor:"pointer",fontWeight:isOn?700:(isDefault?600:400)}}
                        title={o.hint}>{o.label}</button>;
                    })}
                  </div>
                </div>;
              })()}
              {/* Material/Drape/Fabric/Masking each get their own card — four control groups side by
                  side in one line (even wrapped) read as visually noisy; a grid of cards gives each
                  one room to breathe and groups its own controls visually, not just by gap spacing. */}
              {(() => {
                const groupCard = { padding:"8px 10px", borderRadius:8, border:`1px solid ${border}`, background:isDark?"rgba(255,255,255,0.03)":"#FFFEF8", minWidth:0 };
                const toggle = (on, onClick) => <div onClick={onClick} style={{width:30,height:16,borderRadius:8,background:on?"#444":"#D1D5DB",position:"relative",cursor:"pointer",flexShrink:0}}><div style={{width:12,height:12,borderRadius:6,background:"#fff",position:"absolute",top:2,left:on?16:2,transition:"left 0.2s"}}/></div>;
                return <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit, minmax(150px, 1fr))",gap:8,marginBottom:10}}>
                  {zc.trT && <div style={groupCard}>
                    <div style={{...rowCap,marginBottom:6}}>Material</div>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                      {TRUSS_MATERIALS.map(m=>{
                        const sel=(zc.trussMaterial|| "iron")===m.key;
                        return <span key={m.key} onClick={()=>sZ({trussMaterial:m.key})} style={optPill(sel)}>{sel&&<IconCheck size={9}/>}{m.label}</span>;
                      })}
                    </div>
                  </div>}
                  {zc.trT && <div style={groupCard}>
                    <div style={{display:"flex",alignItems:"center",marginBottom:6}}>
                      <div style={rowCap}>Drape</div>
                      {/* The Custom Ceiling's own price, pulled out of Truss (trussShown subtracts it)
                          and shown here on its own — not folded into Fabric, which used to add it on
                          top of fabricCost and make Fabric's figure look inflated next to this
                          identical number sitting right beside it. One number, one home. */}
                      {showCosts&&ceilingShown>0&&<span style={{marginLeft:"auto",fontSize:12,fontWeight:600,color:textP}} title="Custom ceiling panel — replaces the fabric ceiling drape">{fmt(ceilingShown)}</span>}
                    </div>
                    <div style={{display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                      {[{v:"minimum",l:"Minimum"},{v:"moderate",l:"Moderate"},{v:"dense",l:"Dense"}].map(o=>{
                        const sel=(zc.drapeDensity||"moderate")===o.v;
                        const q=fabQtyText(fabQtyAt(o.v));
                        return <span key={o.v} onClick={()=>sZ({drapeDensity:o.v})} style={optPill(sel)} title={q?`${o.l} drape: ${q}`:undefined}>{sel&&<IconCheck size={9}/>}{o.l}</span>;
                      })}
                      {/* Sits with Drape, not Material: it swaps the fabric ceiling drape for an
                          inventory item, so its cost comes out of the drape portion of the rate
                          (ceilingRatePerSqft), and it has nothing to do with the truss metal. */}
                      {(zc.trT==="box" || threeDims) && <span style={{display:"inline-flex"}}>{customCeilingField(k, zc, false, rowIdx)}</span>}
                    </div>
                  </div>}
                  {/* Liza/Masking-panel/Curtain drape fabric grade. Old is the default, billed
                      unless New is explicitly switched on — a 2-pill "Old/New" selector gave Old
                      equal visual weight to a real decision when it is really just the starting
                      state, same reasoning Masking's own on/off toggle already follows below.
                      Flat choice for the whole qty needed either way, no stock-quantity check — see
                      calcZoneFabricCost (pricing.js). */}
                  {zc.trT && <div style={groupCard} title="Which drape fabric stock this truss's masking/Liza/curtains are billed from">
                    {/* Liza / velvet-curtain switches: either drape part can be left off this truss,
                        and the Fabric figure (and Deal Check, and the trucks) count only what is on —
                        see calcZoneFabric's fabLiza / fabCurtain. */}
                    <div style={{display:"flex",alignItems:"center",flexWrap:"wrap",gap:6,marginBottom:6}}>
                      <span style={rowCap}>Fabric</span>
                      {!zc.noFabric&&[["fabLiza","fabLizaRep","🧣","Liza","lizaColour","lizaStock","liza"],["fabCurtain","fabCurtainRep","🎀","Velvet curtains","curtainColour","curtainStock","curtain"]].map(([key,repKey,ic,lbl,colKey,stockKey,mat])=>{const on=zc[key]!==false;const rep=on&&fabricPartRepeatOn(zc,repKey,fabricChipRepeat);
                        // The colour this part goes in (owner ask 2026-11-14), like masking's 🎨 Colour: one colour from IMS's own stock of
                        // that fabric. Unset = the function's Fabric Palette decides (its colours marked "Use for" this fabric), as before
                        // (fabricAnchorsForRow) - shown here as the default; a pick overrides it for this truss only.
                        const colour=on?String(zc[colKey]||"").trim():"";
                        // a ratio over several colours ("Ivory:60, Gold:40") reads "Ivory 60% · Gold 40%" beside the icon
                        const colourList=colour?parseFlowerPalette(colour):[];
                        const colourText=colourList.length>1?colourList.map(c=>`${c.name} ${Math.round(c.pct)}%`).join(" · "):colour;
                        const paletteCols=on&&Array.isArray(fabricPaletteColours?.[mat])?fabricPaletteColours[mat]:[];
                        const palSet=new Set(paletteCols);
                        const colourOpts=[...new Set(((fabricInv?.[stockKey])||[]).map(x=>String(x?.colour||"").trim()).filter(Boolean))].sort((a,b)=>(palSet.has(b)-palSet.has(a))||a.localeCompare(b));
                        return(
                        <div key={key} className="relative inline-flex items-center gap-1 min-w-0 max-w-full">
                          <span role="button" tabIndex={0} aria-haspopup="menu" aria-expanded={fabMenu===key} onClick={(e)=>openFabMenu(key,e.currentTarget)} onKeyDown={(e)=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openFabMenu(key,e.currentTarget);}}} title={`${lbl}: ${on?"on":"off"}${colour?` · ${colourText}`:""}${rep?" · repeat":""} — click for options`}
                            style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:22,height:22,borderRadius:6,cursor:"pointer",fontSize:12,
                              border:`1px solid ${on?accent:border}`,background:on?`${accent}18`:"transparent",opacity:on?1:0.4,filter:on?"none":"grayscale(1)"}}>{ic}</span>
                          {rep&&<span className="absolute -top-1.5 left-4 text-[10px] leading-none text-emerald-600 pointer-events-none">♻</span>}
                          {colour?<span style={{fontSize:10,fontWeight:600,color:accent,minWidth:0,overflowWrap:"anywhere"}}>{colourText}</span>
                            :paletteCols.length>0&&<span title="From the function's Fabric Palette - pick a colour in this icon's menu to change it for this truss" style={{fontSize:10,color:textS,minWidth:0,overflowWrap:"anywhere"}}>{paletteCols.join(", ")}</span>}
                          {fabMenu===key&&fabMenuPos&&createPortal(<>
                            <div style={{position:"fixed",inset:0,zIndex:9998}} onClick={()=>setFabMenu(null)} />
                            <div ref={fabMenuRef} role="menu" style={{position:"fixed",zIndex:9999,width:240,left:fabMenuPos.left,top:fabMenuPos.top,bottom:fabMenuPos.bottom,maxHeight:Math.max(160,fabMenuPos.maxHeight),overflowY:"auto"}}
                              className={`rounded-lg border shadow-lg p-1 flex flex-col ${isDark?"bg-gray-800 border-gray-600 text-gray-100":"bg-white border-gray-200 text-gray-800"}`}>
                              <button type="button" className="text-left text-[12px] px-2 py-1.5 rounded hover:bg-black/5" onClick={()=>{sZ({[key]:on?false:undefined,...(on?{[repKey]:undefined}:{})});setFabMenu(null);}}>
                                {on?"✓ Selected":"Select"}
                              </button>
                              <button type="button" disabled={!on} className="text-left text-[12px] px-2 py-1.5 rounded hover:bg-black/5 disabled:opacity-40 disabled:cursor-not-allowed" onClick={()=>{sZ({[repKey]:rep?(fabricChipRepeat?false:undefined):true});setFabMenu(null);}}
                                title={guestFabricDiscPct>0?`${lbl} is reused — ${guestFabricDiscPct}% off its price`:"Repeat is marked; the discount shows once the client discount toggle is on"}>
                                {rep?"♻ Repeat on":"♻ Repeat"}
                              </button>
                              {on&&colourOpts.length>0&&<div className={`border-t mt-1 pt-1 ${isDark?"border-gray-600":"border-gray-100"}`}>
                                <FabricColourPick stock={fabricInv?.[stockKey]||[]} paletteCols={paletteCols} value={colour} isDark={isDark} accent={accent} textP={textP} textS={textS} border={border}
                                  onPick={(c)=>sZ({[colKey]:c||undefined})} />
                              </div>}
                            </div>
                          </>, document.body)}
                        </div>);})}
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:8}}>
                      {!zc.noFabric&&<>
                        {toggle(!!zc.useNewFabric, ()=>sZ({useNewFabric:!zc.useNewFabric}))}
                        <span style={{fontSize:11,fontWeight:600,color:zc.useNewFabric?textP:textS}}>{zc.useNewFabric?"New":"Old"}</span>
                      </>}
                      {/* Unconditional now (used to be `fabricShown>0`, same gate Masking's own
                          figure never had) — a silently-skipped ₹0 looked identical to "this hasn't
                          been computed at all", which is exactly the ambiguity that made a genuine
                          non-zero figure (e.g. on a dims-only, 0-qty truss still billing Liza/curtain)
                          impossible to tell apart from a legitimately-zero one without opening devtools. */}
                      {showCosts&&<span style={{marginLeft:"auto",fontSize:12,fontWeight:600,color:textP}} title={`Liza + velvet curtains${wallPanelCost>0?` + wall fabric pieces ${fmt(wallPanelCost)}`:""} for a ${zc.drapeDensity||"moderate"} drape, ${zc.useNewFabric?"New":"Old"} stock${ceilingShown>0?" (the ceiling panel's own cost is on the Drape card)":""}`}>{fmt(fabricShown)}</span>}
                    </div>
                    {/* Old stock first, then New: the part of this truss's fabric past its colour's Old stock on this date */}
                    {fabricNewShare&&!zc.useNewFabric&&!zc.noFabric&&!isTrussFoc(zc)&&(()=>{
                      // what is actually billed at New (fabricNewPart on the row's real fabric + loose), not the plan's whole-kg figure
                      // this truss's own fabric only: the platform's Liza and its New-rate part are shown on the platform (platformLizaGuestPrice)
                      const fq=fabricInv?calcZoneFabric({...zc,_noPlatLiza:true},fabricInv,zc.drapeDensity||"moderate"):{lizaKg:0,curtainPieces:0,maskingPieces:0};
                      const lq=looseFabricQty(zc);
                      const need={liza:fq.lizaKg+lq.liza,curtain:fq.curtainPieces+lq.curtain,masking:fq.maskingPieces+lq.masking};
                      const parts=[["liza","kg Liza"],["curtain","pc curtains"],["masking","pc wall masking"]].map(([key,u])=>[fabricNewPart(fabricNewShare,key,need[key]),u]).filter(([q])=>q>0).map(([q,u])=>`${Math.round(q*100)/100} ${u}`);
                      return parts.length?<div role="note" style={{marginTop:6,fontSize:11,lineHeight:1.4,color:isDark?"#FCD34D":"#B45309",background:isDark?"rgba(245,158,11,0.12)":"#FFFBEB",border:"1px solid rgba(245,158,11,0.35)",borderRadius:7,padding:"5px 8px"}}>
                        Old stock used up on this date - {parts.join(" · ")} billed at the New rate</div>:null;
                    })()}
                    {/* A bare frame: the truss bills at IMS's "Without fabric" rate and no Liza,
                        curtains or masking pieces are counted (see calcZoneFabric/trussRowCost). */}
                    <span onClick={()=>sZ({noFabric:!zc.noFabric})} style={{...optPill(!!zc.noFabric),marginTop:6,display:"inline-flex"}}
                      title="Truss without any drape fabric — billed at the 'Without fabric' rate">{zc.noFabric&&<IconCheck size={9}/>}No fabric</span>
                    {/* ═══ LOOSE FABRIC ═══ Liza/Masking/Curtain added by hand, by colour + qty, on
                        top of whatever this truss's own geometry already calls for above — e.g. a
                        loose drape elsewhere that has nothing to do with this truss's own wrap/
                        ceiling/curtain count. Not gated by noFabric/fabLiza/fabCurtain: those only
                        govern the AUTOMATIC per-truss counts, an explicit hand-add here should stick
                        regardless. */}
                    <div style={{marginTop:8,paddingTop:8,borderTop:`1px dashed ${border}`}}>
                      <LooseFabricEditor rows={zc.looseFabric} onChange={(next)=>sZ({looseFabric:next})} fabricInv={fabricInv} useNew={!!zc.useNewFabric} free={isTrussFoc(zc)}
                        showCosts={showCosts} fmt={fmt} S={S} accent={accent} border={border} textP={textP} textS={textS} isDark={isDark} />
                    </div>
                  </div>}
                  <div style={groupCard} title="Masking panels attach to this truss">
                    <div style={{...rowCap,marginBottom:6}}>Masking</div>
                    <div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                      <span style={{display:"inline-flex",alignItems:"center",color:textS}}><IconWall size={12}/></span>
                      {toggle(!!zc.mkOn, ()=>{
                        const turningOn=!zc.mkOn;
                        // Auto-pick a masking colour on THIS click only (owner ask 2026-11-27) — never
                        // as a passive render-time check, which used to also fire for an ALREADY-saved,
                        // already-on truss the instant its card rendered, silently rewriting a live
                        // deal's masking colour (and so its billing/stock allocation - zc.mkColour fully
                        // overrides the Fabric Palette for masking, pricing.js's fabricAnchorsForRow)
                        // just by opening Build (regression review, 2026-11-27). Scoping it to the
                        // actual off→on click makes it exactly as safe as the sibling mkT auto-default
                        // right below, which has always worked this way. Preference: the SAME drape
                        // colour already picked for this truss's own Liza/curtain fabric, when it's one
                        // Masking actually stocks; else the one unambiguous Fabric-Palette-tagged colour.
                        const fromDrape=turningOn?(resolveMaskingStockColour(primaryDrapeColour(zc.lizaColour))||resolveMaskingStockColour(primaryDrapeColour(zc.curtainColour))):null;
                        const autoColour=turningOn&&!zc.mkColour?(fromDrape||(validMaskingColours.length===1?validMaskingColours[0]:null)):null;
                        sZ({
                          mkOn:turningOn,
                          mkWalls:zc.mkOn?{}:(zc.mkWalls||{}),
                          // Default the masking material to the first pick (Fabric) when switching on
                          // with nothing already chosen — otherwise the toggle reads "on" but prices
                          // ₹0 until the salesperson also picks a material, which read as a bug.
                          ...(turningOn&&!zc.mkT&&!zc.customMaskingItemId?{mkT:maskOpts[0]?.id||"fabric"}:{}),
                          ...(autoColour?{mkColour:autoColour}:{}),
                        });
                      })}
                      {zc.mkOn&&<button type="button" aria-pressed={maskRepOn} onClick={()=>sZ({mkRep:!maskRepOn})}
                        title={maskRepOn?(guestFabricDiscPct>0?`Masking is reused — ${guestFabricDiscPct}% off its price. Tap to remove.`:"Repeat is marked; the discount shows once the client discount toggle is on. Tap to remove."):"Mark the masking as reused (Repeat) — takes the discount off the masking only"}
                        style={{display:"inline-flex",alignItems:"center",gap:3,fontSize:11,fontWeight:600,padding:"4px 10px",borderRadius:999,cursor:"pointer",
                          border:`1px solid ${maskRepOn?"#059669":border}`,background:maskRepOn?"rgba(16,185,129,0.12)":"transparent",color:maskRepOn?"#047857":textS}}>♻ Repeat</button>}
                      {showCosts&&zc.mkOn&&maskingRepOff>0&&<span style={{marginLeft:"auto",fontSize:10.5,fontWeight:600,color:"#047857"}}>♻ − {fmt(maskingRepOff)}</span>}
                      {showCosts&&zc.mkOn&&<span style={{marginLeft:maskingRepOff>0?0:"auto",fontWeight:600,color:textP,fontSize:11}}>{fmt(maskingShown)}</span>}
                    </div>
                  </div>
              </div>;
              })()}
                {/* ═══ MASKING ═══ Nested inside Truss: masking panels attach to the truss, which is why
                    the original code grouped them. Sits after the truss's own controls so the card reads
                    "configure the truss → then what's masked onto it". Full width of the row beneath it
                    once masking is on — with a per-wall material picker under each wall now, the old
                    fit-content/marginLeft:auto right-hand column squeezed three wall blocks into a
                    narrow strip while the rest of the card sat empty. */}
                {zc.mkOn && <div style={{marginTop:10,width:"100%",paddingLeft:11,paddingBottom:2,borderLeft:`3px solid ${accent}33`}}>
                  <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:textS,marginBottom:5}}>Masking <span style={{fontWeight:500,letterSpacing:0,textTransform:"none",opacity:0.8}}>· on the truss</span></div>
                {(()=>{
                  const dL=zc.dims?.L||zc.dims?.S||0,dW=zc.dims?.W||zc.dims?.S||0,dH=zc.dims?.H||0;
                  const mw=zc.mkWalls||{};
                  const toggleWall=(wall)=>sZ({mkWalls:{...mw,[wall]:!mw[wall]},mkOn:true});
                  // §23 Phase 2.8 — config-aware walls (3 branches)
                  //   Full Box  → back/left/right toggleable (front always open)
                  //   Half Box  → back (L-span) + left/right (backDepth) all toggleable
                  //   U Truss   → back only (L-span). No left/right options.
                  const _trCfg = resolveTrussConfig(zcShape);
                  const _cfg = _trCfg?.config || (zc.trT==="box" ? "full_box" : "half_box");
                  const _spanL = _trCfg?.spanFt || dL || dW;
                  const _backDepth = zc.trussBackDepth || 4;
                  // §23 Phase 2.8 silent migration — set defaults once per zone.
                  // FIX A (26 May): For existing zones, force-tick left/right ON for Half Box
                  // and back ON for U Truss — overwriting prior `false` values. Runs once per
                  // zone, guarded by _mkWallsMigratedV28 flag. After migration, the user can
                  // untick freely; flag prevents re-migration.
                  if (zc.mkOn && !zc._mkWallsMigratedV28) {
                    const _nextMw = {...mw};
                    let _changed = false;
                    if (_cfg === "half_box") {
                      if (_nextMw.back  !== true) { _nextMw.back  = true; _changed = true; }
                      if (_nextMw.left  !== true) { _nextMw.left  = true; _changed = true; }
                      if (_nextMw.right !== true) { _nextMw.right = true; _changed = true; }
                    } else if (_cfg === "u_only") {
                      if (_nextMw.back !== true) { _nextMw.back = true; _changed = true; }
                    }
                    // Always mark migrated + record current config (even if no change needed)
                    setTimeout(() => sZ(_changed ? {mkWalls: _nextMw, _mkWallsMigratedV28: true, _lastMkCfg: _cfg} : {_mkWallsMigratedV28: true, _lastMkCfg: _cfg}), 0);
                  }
                  // §23 Phase 2.8 type-transition handler — if user adds/removes W dim and the truss
                  // config flips (half_box ↔ full_box, full_box → u_only, etc.), reset mkWalls per
                  // the new type's defaults. Half Box → Full Box: all OFF (opt-in). Anything → Half Box:
                  // all ON (default). Anything → U Truss: back ON, left/right cleared.
                  else if (zc.mkOn && zc._lastMkCfg && zc._lastMkCfg !== _cfg) {
                    let _resetMw;
                    if (_cfg === "full_box") {
                      // Opt-in per spec — start fully unchecked
                      _resetMw = {back: false, left: false, right: false};
                    } else if (_cfg === "half_box") {
                      _resetMw = {back: true, left: true, right: true};
                    } else if (_cfg === "u_only") {
                      _resetMw = {back: true};
                    } else {
                      _resetMw = mw;
                    }
                    setTimeout(() => sZ({mkWalls: _resetMw, _lastMkCfg: _cfg}), 0);
                  }
                  const walls = _cfg === "full_box" ? [
                    {id:"back",label:"Back",dim:`${dW}×${dH}`,sqft:dW*dH},
                    {id:"left",label:"Left",dim:`${dL}×${dH}`,sqft:dL*dH},
                    {id:"right",label:"Right",dim:`${dL}×${dH}`,sqft:dL*dH}
                  ] : _cfg === "half_box" ? [
                    {id:"back",label:"Back",dim:`${_spanL}×${dH}`,sqft:_spanL*dH},
                    {id:"left",label:"Left",dim:`${_backDepth}×${dH}`,sqft:_backDepth*dH},
                    {id:"right",label:"Right",dim:`${_backDepth}×${dH}`,sqft:_backDepth*dH}
                  ] : [
                    {id:"back",label:"Back",dim:`${_spanL}×${dH}`,sqft:_spanL*dH}
                  ];
                  return <div style={{padding:"4px 0",borderBottom:`1px solid ${border}`}}>
                  {/* The toggle and its cost moved up to the Material / Drape row. */}
                  {zc.mkOn&&<div style={{paddingLeft:0}}>
                    <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:4,alignItems:"center"}}>
                      {/* This row is the truss's DEFAULT masking material — what any wall uses unless
                          THAT wall picks its own below. Still either a flat per-sqft material OR one
                          custom item, never both (trussRowCost prices whichever one is set). Picking a
                          material here clears any custom item; clicking the ALREADY-selected material
                          turns it off rather than re-picking the same thing. */}
                      <span style={{fontSize:9,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.5,marginRight:2}}>Default · all walls:</span>
                      {maskOpts.map(o=>{
                        // The colour only applies to the "fabric" masking material (o.id — see
                        // DEFAULT_MASKING_RATES, lib/studio/taxonomy.js) — that's the one actually
                        // drawn from IMS's Masking fabric stock, so it's the only one a Fabric
                        // Palette "use for masking" tag can mean anything for. Acrylic/Flex/Vinyl
                        // have no fabric-palette colour to show. zc.mkColour (set via the colour
                        // picker below) narrows the label to the ONE explicitly chosen colour;
                        // unset, it falls back to listing every colour the Fabric Palette tagged
                        // for masking (ambiguous when there's more than one).
                        const maskingColourLabel = zc.mkColour || (validMaskingColours.length ? validMaskingColours.join(", ") : null);
                        const showColour = o.id==="fabric" && zc.mkT===o.id && maskingColourLabel;
                        return <button key={o.id} onClick={()=>sZ({mkT:zc.mkT===o.id?"":o.id,customMaskingItemId:null})} style={optPill(zc.mkT===o.id)} title={showColour?`Masking colour from the Fabric Palette: ${maskingColourLabel}`:undefined}>
                          {zc.mkT===o.id&&<IconCheck size={9}/>}{o.l}{showCosts?` ₹${o.r}`:""}{showColour?<span style={{marginLeft:5,fontWeight:600,opacity:0.8}}>· {maskingColourLabel}</span>:null}
                        </button>;
                      })}
                      {customMaskingField(k, zc, false, rowIdx)}
                      {/* Third option, alongside the default material rate and a Custom Masking
                          item: pick exactly ONE colour for THIS truss's masking, from IMS's full
                          Masking fabric stock — not narrowed to whatever the Fabric Palette tagged
                          above (that stays a hint, this is a free pick). "— Colour —" clears it
                          back to that Fabric-Palette-derived hint. */}
                      {maskingColourOptions.length > 0 && (
                        <ColourSelect value={zc.mkColour || ""} onChange={(v)=>sZ({mkColour:v})} options={maskColourOpts} emptyLabel="🎨 — Colour —" title="Pick this truss's masking colour (IMS Masking fabric stock)"
                          accent={accent} border={border} textP={textP} textS={textS} isDark={isDark} />
                      )}
                    </div>
                    <div style={{display:"flex",gap:10,flexWrap:"wrap"}}>
                      {/* Each wall gets its own card, laid out side by side so the full row is used
                          instead of three narrow stacked lines: the Back/Left/Right toggle, and —
                          only once that wall is on — a compact material picker scoped to JUST that
                          wall. "Default" means "no override, use the truss-wide picker above"
                          (trussRowCost falls back to zc.mkT/customMaskingItemId whenever a wall has
                          no entry in mkWallMat), so leaving every wall on Default behaves exactly
                          like before this existed — this is additive, not a replacement for the
                          shared picker. flex:"1 1 200px" lets 1-3 walls share the row evenly and
                          still wrap cleanly on a narrow card. */}
                      {walls.map(w=>{
                        const on=mw[w.id];
                        const ov = zc.mkWallMat?.[w.id] || null;
                        // Merges onto this wall's existing override instead of replacing it wholesale
                        // — matKey and colour are independent fields on the SAME entry now (picking a
                        // material used to silently wipe any colour already chosen for this wall, and
                        // vice versa).
                        const setWallMat = (patch) => sZ({mkWallMat:{...(zc.mkWallMat||{}),[w.id]:{...(zc.mkWallMat?.[w.id]||{}),...patch}}});
                        const clearWallMat = () => { const next={...(zc.mkWallMat||{})}; delete next[w.id]; sZ({mkWallMat:next}); };
                        // What "Default" means for this wall right now, named, so it is plain whether the wall follows the truss-wide pick or its own
                        const dfMat = zc.customMaskingItemId ? "Custom masking" : (maskOpts.find(o=>o.id===zc.mkT)?.l || "");
                        return <div key={w.id} style={{flex:"1 1 260px",minWidth:220,padding:"8px 10px",borderRadius:10,border:`1px solid ${on?`${accent}66`:border}`,background:on?(isDark?"rgba(255,255,255,0.03)":"#FFFEF8"):"transparent"}}>
                          <button type="button" role="checkbox" aria-checked={!!on} onClick={()=>toggleWall(w.id)} style={{width:"100%",display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,minHeight:32,padding:"5px 10px",borderRadius:8,border:`1px solid ${on?accent:border}`,fontSize:12.5,cursor:"pointer",fontFamily:"inherit",fontWeight:on?700:500,textAlign:"left",background:on?(isDark?"rgba(201,169,110,0.2)":"#F6E7C8"):"transparent",color:on?(isDark?"#D9BE86":"#8A6A2F"):textS}}>
                            <span style={{display:"inline-flex",alignItems:"center",gap:6}}>{on&&<IconCheck size={11}/>}{w.label} <span style={{fontWeight:500,opacity:0.75}}>({w.dim})</span></span>
                            {showCosts&&w.sqft>0&&<span style={{fontWeight:600,opacity:on?1:0.7,whiteSpace:"nowrap"}}>{w.sqft} sqft</span>}
                          </button>
                          {on && <div style={{display:"flex",gap:5,flexWrap:"wrap",alignItems:"center",marginTop:8}}>
                            <span style={{fontSize:9,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.5,marginRight:2}}>Material</span>
                            <span style={wallPill(!ov)} onClick={clearWallMat} title="Follows the truss-wide Default above">{!ov&&<IconCheck size={9}/>}Default{dfMat?<span style={{fontWeight:500,opacity:0.8}}>· {dfMat}</span>:null}</span>
                            {maskOpts.map(o=><span key={o.id} style={wallPill(ov?.matKey===o.id)} onClick={()=>ov?.matKey===o.id?setWallMat({matKey:undefined}):setWallMat({matKey:o.id})}>{ov?.matKey===o.id&&<IconCheck size={9}/>}{o.l}</span>)}
                            {customMaskingField(k, zc, true, rowIdx, w.id)}
                            {/* Same colour dropdown as the truss-wide Default row, scoped to just
                                this wall — e.g. the back wall in a different colour from the sides —
                                from IMS's full Masking fabric stock, same as the Default picker. */}
                            {/* It's the other way round from what this picker implies: masking's
                                    fabric colour is billed and stock-reserved entirely off the TRUSS-
                                    wide zc.mkColour (pricing.js's fabricAnchorsForRow) - a wall's OWN
                                    colour pick here (mkWallMat[w].colour) is read nowhere downstream
                                    (confirmed: only its matKey/customItemId are), so every wall is
                                    really masked in the one truss-wide colour regardless of what's
                                    picked per wall. Naming it on "Default" is accurate and was the gap
                                    (owner report 2026-11-27: read as "blank until you pick one" when it
                                    was already set); a DIFFERENT per-wall colour picked here currently
                                    changes nothing - wiring that up for real is unattempted. */}
                            {maskingColourOptions.length > 0 && (
                              <ColourSelect small value={ov?.colour || ""} onChange={(v)=>setWallMat({colour:v||undefined})} options={maskColourOpts}
                                emptyLabel={zc.mkColour ? `🎨 Default (${zc.mkColour})` : "🎨 Default"} title={`Pick ${w.label}'s masking colour — Default follows the truss-wide colour above (${zc.mkColour || "none set"})`}
                                accent={accent} border={border} textP={textP} textS={textS} isDark={isDark} />
                            )}
                          </div>}
                        </div>;
                      })}
                    </div>
                  </div>}
                </div>;})()}
                </div>}{/* /masking (nested in truss) */}

              </div>
  );
}

// ═══ TRUSS STACK ═══ The zone's own truss plus any extras, as SIBLING cards.
// The extras used to render inside the first card, which made every added truss a box within a box
// — inset by the first card's padding and wrapped by its border, so it read as a sub-item instead
// of another structure of equal standing. Rendering them here puts every truss at the same level.
//
// calcStructCost has always summed zc.extraTrussRows, and Deal Check, the truss engine and the
// stock reservation all read them — Build was simply the one place with no way to create one.
export function TrussStack({ S, customCeilingField, customMaskingField, k, zc, zm, st, sZ, sD, fmt, showCosts, isDark, border, textP, textS, accent, maskOpts, trussRates, structRates, trussInv, venueTruss, scale = 1, guestDiscPct = 0, guestFabricDiscPct = 0, maskingColours = [], maskingColourOptions = [], guestPriceMultiplier = 1, trussRepeat = false, fabricChipRepeat = false, fabricPaletteColours = null, trussReserved, stockDateLabel = "", stockShortOf, stockAltsOf }) {
  const rows = zc.extraTrussRows || [];
  const write = (next) => sZ({ extraTrussRows: next });
  const shared = { S, customCeilingField, customMaskingField, k, zm, st, fmt, showCosts, isDark, border, textP, textS, accent, maskOpts, trussRates, structRates, trussInv, venueTruss, scale, guestDiscPct, guestFabricDiscPct, maskingColours, maskingColourOptions, guestPriceMultiplier, trussRepeat, fabricChipRepeat, fabricPaletteColours, trussReserved, stockDateLabel };
  return (<>
    <TrussCard {...shared} zc={zc} sZ={sZ} sD={sD} title={rows.length ? "Truss 1" : "Truss"} stockShort={stockShortOf?.(0)} stockAlts={stockAltsOf?.(0)} />
    {rows.map((row, ri) => {
      const setRow = (patch) => write(rows.map((x, i) => (i === ri ? { ...x, ...patch } : x)));
      // Same "3 dims ⇒ Box, 2 ⇒ Single U" rule the zone's own row applies.
      const setDim = (d, v) => { const cur = rows[ri] || {}; const dims = { ...(cur.dims || {}), [d]: parseFloat(v) || 0 };
        const n = [dims.W || dims.S, dims.L, dims.H].filter((x) => (Number(x) || 0) > 0).length;
        write(rows.map((x, i) => (i === ri ? { ...x, dims, trT: n >= 3 ? "box" : n === 2 ? "singleU" : x.trT } : x))); };
      return <TrussCard key={row.id || ri} {...shared} zc={row} sZ={setRow} sD={setDim}
        nested title={`Truss ${ri + 2}`} rowIdx={ri} stockShort={stockShortOf?.(ri + 1)} stockAlts={stockAltsOf?.(ri + 1)} onRemove={() => write(rows.filter((_, i) => i !== ri))} />;
    })}
    {/* ── WHAT ELSE THE TRUSS & MASKING TOTAL CARRIES ── (owner report 2026-11-18: "truss mai kuch selected ni hai tab bhi price
        kyu dikhara") The section's total also takes loose fabric (added from the Elements panel) and three old zone fields with no
        control of their own here - arches, pillars, glass - which an old saved zone or a library photo can still carry. Each is
        named with its amount; the old ones can be taken off (✕). */}
    {showCosts && (() => {
      const hasTruss = [zc, ...rows].some((r) => r && !r.trussFoc && r.trussQty !== 0 && (trussBaseArea(r).area || 0) > 0);
      const looseOn = looseFabricRows(zc).some((r) => (Number(r?.qty) || 0) > 0);
      // st.fabric is the zone's whole fabric bill: the platform's own Liza (pricing.js platformLizaKg) is in it too. It is shown and
      // totalled with the Platform (owner ask 2026-12-16), so it is taken out of what this tile line calls loose fabric
      // (owner report 2026-12-15: "truss masking 0 tab bhi price kyu").
      const platPrice = platformLizaGuestPrice(zc, structRates, st?.fabric, guestPriceMultiplier, k);
      const looseAmt = (st?.fabric || 0) - platPrice;
      const parts = [
        !hasTruss && looseOn && looseAmt > 0 ? { k: "loose", label: "Loose fabric", v: looseAmt, clear: { looseFabric: [], elLooseFabric: [] }, clearTip: "Remove the loose fabric rows (Elements panel's Loose fabric) from this zone" } : null,
        (st?.pillars || 0) > 0 ? { k: "pillars", label: `Pillars ×${zc.pillarQty || 0}`, v: st.pillars, clear: { pillarQty: 0 } } : null,
        (st?.arches || 0) > 0 ? { k: "arches", label: "Arches", v: st.arches, clear: { archOn: false } } : null,
        (st?.glass || 0) > 0 ? { k: "glass", label: "Glass", v: st.glass, clear: { glassOn: false } } : null,
      ].filter(Boolean);
      if (!parts.length) return null;
      return (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, margin: "2px 0 6px", fontSize: 11.5, color: textS }}>
          <span>Also in Truss &amp; Masking:</span>
          {parts.map((p) => (
            <span key={p.k} style={{ display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 8px", borderRadius: 999, border: `1px solid ${border}`, color: textP, fontWeight: 600 }}>
              {p.label} · {fmt(Math.round(p.v))}
              {p.clear && <button type="button" onClick={() => sZ(p.clear)} title={p.clearTip || `Take ${p.label.toLowerCase()} off this zone - an old setting with no control of its own here`}
                aria-label={`Remove ${p.label}`} style={{ border: "none", background: "transparent", color: "#E11D48", cursor: "pointer", fontSize: 13, fontWeight: 700, lineHeight: 1, padding: 5, margin: -5 }}>✕</button>}
            </span>
          ))}
        </div>
      );
    })()}
    {/* Adds a DUPLICATE, not a blank row: a zone with two trusses almost always has two of the same,
        so copying is the shorter path and clearing a field beats re-entering five. Copies the LAST
        truss, so repeated clicks give identical structures and editing Truss 2 before adding Truss 3
        carries forward rather than reverting to Truss 1. */}
    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2, marginBottom: 9 }}>
      <button title="Adds a copy of the last truss — edit the copy as needed"
        onClick={() => write([...rows, cloneTrussRow(rows.length ? rows[rows.length - 1] : zc)])}
        style={{ fontSize: 10.5, fontWeight: 600, color: "#7C3AED", background: "transparent", border: "1px dashed #7C3AED80", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>+ Add Truss</button>
    </div>
  </>);
}

// ═══ FloorCard ═══
// Platform and carpet. They share one set of floor dimensions (floorDims drives both areas),
// which is why they are one card rather than two.
// `nested` marks one of a zone's EXTRA platform footprints: same card, same colours, titled
// "Platform N" with a remove control in place of the cost, which the first card already totals
// across every footprint.
// A print job's reference picture: paste a link, or upload a photo from the device (stored like the other client uploads). Shows a small
// preview with a remove button. onChange receives the new URL ("" when removed).
export function PrintRefPhoto({ value, onChange, S, textS, border, accent }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);
  const pick = async (file) => {
    if (!file) return;
    setBusy(true);
    try { onChange(await uploadToStorage(file, STORAGE_FOLDERS.CLIENT)); }
    catch (e) { alert("Photo upload failed: " + (e?.message || e)); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  };
  return (
    <div style={{marginTop:6}}>
      <div style={{display:"flex",gap:6,alignItems:"center"}}>
        <SmoothInput value={value||""} onChange={e=>onChange(e.target.value)} placeholder="Reference image URL (optional)" style={{...S.input,fontSize:11.5,padding:"3px 8px",marginBottom:0,flex:1,minWidth:0}} />
        <button type="button" onClick={()=>fileRef.current&&fileRef.current.click()} disabled={busy} title="Upload a reference photo from this device"
          style={{flexShrink:0,padding:"4px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:busy?textS:accent,fontSize:11.5,fontWeight:700,cursor:busy?"default":"pointer",whiteSpace:"nowrap"}}>{busy?"Uploading…":"Upload photo"}</button>
        <input ref={fileRef} type="file" accept="image/*" style={{display:"none"}} onChange={e=>pick(e.target.files&&e.target.files[0])} />
      </div>
      {value&&<div style={{position:"relative",marginTop:6,display:"inline-block",maxWidth:"100%"}}>
        <img src={fitUrl(value,300)} decoding="async" alt="Reference" style={{display:"block",maxWidth:"100%",maxHeight:110,minWidth:48,minHeight:32,objectFit:"cover",borderRadius:6,background:"rgba(0,0,0,0.05)"}} onError={e=>{ if (e.target.src!==value) { e.target.src=value; } }} />
        <button type="button" onClick={()=>onChange("")} aria-label="Remove reference photo" title="Remove" style={{position:"absolute",top:3,right:3,width:20,height:20,borderRadius:10,border:"none",background:"rgba(0,0,0,0.6)",color:"#fff",fontSize:12,lineHeight:"20px",padding:0,cursor:"pointer"}}>×</button>
      </div>}
    </div>
  );
}

export function FloorCard({ structRates = null, S, zc, zm, st, sZ, sFD, fd, fmt, showCosts, isDark, border, accent, textP, textS, imsCarpetMaterials, imsPlatformRates, imsCarpetMaterialsPriced, imsPlatformRatesPriced, imsInventory = [], nested = false, title, onRemove, scale = 1, openAvailModal, zoneKey, rowIdx = 0, onCarpetAll, carpetShortOf, carpetRemainingOf, carpetReuse, guestPriceMultiplier = 1, guestDiscPct = 0 , carpetNewShare = null}) {
  // imsCarpetMaterials/imsPlatformRates stay LIVE-only (the picker's own choices — a deleted
  // material must never be newly pickable); the …Priced fallbacks (migration 059, default to the
  // live list when the caller hasn't passed the merged one) are for PRICE/LABEL lookups only, so a
  // floor already pointed at a since-deleted material keeps resolving its last known label/rate.
  const carpetMaterialsPriced = imsCarpetMaterialsPriced || imsCarpetMaterials;
  const platformRatesPriced = imsPlatformRatesPriced || imsPlatformRates;
  // The picked carpet can only cover so many sqft: a width/depth that would take this floor past
  // what is left of its free stock (minus the other floors using the same carpet) is not saved.
  const [cpLimit, setCpLimit] = useState("");
  // The floor's carpet preferences, 1st to 3rd — Planning decides which one is used (lib/studio/carpetPrefs).
  const prefs = prefsOf(zc);
  // Carpets already laid at this venue on this date for another event: they stay down, so they can be reused here. Turns the
  // availability icon orange, like the orange marker on an element another function of the deal already uses.
  const reuseList = Object.values(carpetReuse || {});
  // One picker for all of the preferences: tap up to CARPET_PREF_MAX carpets in the order wanted (the first tapped is the 1st choice).
  // Save writes them to this floor; Save to all writes the same ones to every carpeted floor of the function. Availability is for the
  // event date, and a carpet with less free than this floor needs is marked short and cannot be picked.
  const floorSqftNow = floorSqftOf(zc); // footprint × Qty — what the carpet is billed on
  const openCarpetPicker = () => openAvailModal && openAvailModal(zoneKey, 0,
    { invId: null, imsId: null, name: "Carpet" },
    { sub: "carpet" },
    null,
    { pickHint: `the first you tap is the 1st choice. Planning decides which of the ${CARPET_PREF_MAX} is used. A stock pick only, it does not change the price.`, priceMode: "rental", hidePrice: true, unitLabel: "sqft", neededLabel: floorSqftNow > 0 ? `${Math.round(floorSqftNow)} sqft needed for this floor` : "",
      multi: { max: CARPET_PREF_MAX, need: Math.round(floorSqftNow), current: prefs.map(p => p.id), onSave: (picks) => sZ(setPrefsPatch(picks)), onSaveAll: onCarpetAll ? ((picks) => onCarpetAll(picks, zoneKey, rowIdx)) : null } });
  const guardFd = (d, n) => {
    const rem = prefs.length && carpetRemainingOf && !isPlatformFoc(zc) ? carpetRemainingOf(zoneKey, rowIdx) : null;
    if (rem != null) {
      const L = d === "L" ? n : (Number(fd.L) || 0), W = d === "W" ? n : (Number(fd.W) || 0);
      const area = L * W * Math.max(1, Math.round(Number(zc.plQty) || 1));
      if (area > rem) { setCpLimit(`Only ${Math.max(0, Math.floor(rem))} sqft of ${prefs.length > 1 ? "your preferred carpets is" : (prefs[0]?.name || "this carpet") + " is"} available — can't set ${area} sqft`); return false; }
    }
    setCpLimit("");
    return sFD(d, n);
  };
  // Either dimension missing means this footprint has no area yet — Qty greys out and sFD/setFd
  // already force cpT back to CARPET_OFF the moment a dimension is cleared.
  const dimsCleared = !(Number(fd.W) > 0) || !(Number(fd.L) > 0);
  // Sqft of this floor the picked carpet can't cover (stock runs out in an earlier floor first).
  const carpetShort = carpetShortOf ? carpetShortOf(zoneKey, rowIdx) : 0;
  // What THIS footprint costs, via the same function the cost engine sums over every row.
  //
  // Dims are read off zc, NOT off the `fd` prop — the prop is always `zc.floorDims || {}`, whether
  // nested or not. Owner ask: adding/sizing a truss must never silently size a Platform/Carpet at
  // the same footprint, so this no longer falls back to zc.dims (the truss's own dims) the way it
  // used to for the zone's first floor row — a zone with no floor dims of its own now genuinely has
  // no Platform/Carpet area (₹0) until someone types one, same as an extra platform row already
  // required. See calcStructCost's own comment (StudioApp.jsx) for the engine-side half of this.
  const rowDims = zc.floorDims || {};
  const rowCostRaw = platformRowCost(
    { plH: zc.plH, floorDims: rowDims, cpT: zc.cpT, plQty: zc.plQty, cpInvId: zc.cpInvId, platformFoc: zc.platformFoc },
    { platformRates: platformRatesPriced, carpetMaterials: carpetMaterialsPriced, imsInventory, carpetNewShare },
    `${zoneKey}|${rowIdx || 0}`,
  );
  // This floor's part of the function's Carpet New rolls (taxonomy.carpetNewShares) - for the "why" line under the amount.
  const cpShare = carpetNewShare?.[`${zoneKey}|${rowIdx || 0}`] || null;
  // guestPriceMultiplier — the Platform/Carpet SECTION TILE total already folds this in
  // (scaleStruct); this per-row card computed straight off platformRowCost and never got it, same
  // Rate-vs-Amount mismatch as the Truss card above.
  const rowCost = guestPriceMultiplier === 1 ? rowCostRaw : Object.fromEntries(Object.entries(rowCostRaw).map(([k2, v]) => [k2, typeof v === "number" ? v * guestPriceMultiplier : v]));
  // Fixed-Venue/Repeat discount (calcStructCost's applyDiscount, GROUP_KEYS.platform = [platform,
  // carpet], each rounded independently) — the Platform/Carpet SECTION TILE already takes this off
  // (structDiscountFor(zc,aVenue).platform, folded into `st` above), but this per-row card showed
  // the pre-discount platform/carpet amounts straight off platformRowCost, so a zone's section chip
  // (discounted) and this card's own figures (not) stopped agreeing the moment a Fixed Venue or
  // Repeat discount applied — the exact "₹22,500 + ₹6,300 ≠ ₹21,600" confusion reported.
  const platformShown = guestDiscPct > 0 ? Math.round(rowCost.platform * (1 - guestDiscPct / 100)) : rowCost.platform;
  const carpetShown = guestDiscPct > 0 ? Math.round(rowCost.carpet * (1 - guestDiscPct / 100)) : rowCost.carpet;
  // Guest rate = the material; the picked carpet's own rental is shown beside it (Ambria's cost).
  // Stays at the undiscounted list rate (only guestPriceMultiplier-scaled) on purpose — same
  // convention TrussCard's own rate caption follows (its ₹/sqft figure never takes the Fixed-Venue/
  // Repeat cut either) and what the cost sheet/exports quote. Only the AMOUNT (carpetShown below)
  // takes the discount; the rate caption states what a sqft is listed at.
  const carpetBilledRaw = carpetPricingFor(zc.cpT, carpetMaterialsPriced);
  // The picked material isn't in the LIVE list — it's deleted (migration 059) — so the select below
  // adds one extra, disabled option for it instead of silently looking reset to "— None —".
  const carpetMatDeleted = zc.cpT && zc.cpT !== CARPET_OFF && carpetBilledRaw.catalogueDeleted && !(imsCarpetMaterials || []).some((m) => m.id === zc.cpT);
  // Same idea for platform height — a selected height no longer among the live buttons (deleted in
  // IMS) still bills its last known rate; an extra disabled chip keeps it visible as chosen.
  const plHDeleted = zc.plH && !platformOptions(imsPlatformRates).some((o) => o.id === zc.plH) && platformOptions(platformRatesPriced).some((o) => o.id === zc.plH);
  const plHDeletedOpt = plHDeleted ? platformOptions(platformRatesPriced).find((o) => o.id === zc.plH) : null;
  const carpetBilled = { ...carpetBilledRaw, rate: Math.round((carpetBilledRaw.rate || 0) * guestPriceMultiplier * 100) / 100 };
  const isNewCarpet = /new/i.test(carpetBilled.label || "");
  const isStockCarpet = carpetTakesStockPick(carpetBilled.label);
  // Why the Carpet amount is what it is - the card only showed "10x24 = 240 sqft", so a Carpet New floor billed for
  // a whole 1500 sqft roll (taxonomy billedCarpetSqft), less the Fixed Venue / Repeat cut, read as a wrong sum.
  const carpetQty = Math.max(1, Math.round(Number(zc.plQty) || 1));
  const carpetLaid = carpetLaidDims(rowDims); // the 10 ft roll: shorter side up to the next 10 ft
  const carpetNeedSqft = carpetLaid.area * carpetQty;
  const carpetBillSqft = cpShare ? cpShare.billed : billedCarpetSqft(carpetNeedSqft, carpetBilledRaw.label);
  const carpetRolls = carpetBillSqft > 0 && /new/i.test(carpetBilledRaw.label || "") ? Math.round(carpetBillSqft / 1500) : 0;
  const nf = (n) => Math.round(n).toLocaleString("en-IN");
  const carpetWhy = zc.cpT === CARPET_OFF || !(carpetNeedSqft > 0) || isPlatformFoc(zc) ? "" : [
    carpetLaid.shortBilled !== carpetLaid.short ? `${carpetLaid.long} × ${carpetLaid.short} → ${carpetLaid.long} × ${carpetLaid.shortBilled} = ${nf(carpetNeedSqft)} sqft (10 ft roll)` : "",
    // Carpet New, shared across this function's floors: this floor opens a roll, or takes what an earlier floor's roll left
    cpShare && !cpShare.billed ? `from the roll already opened (${nf(cpShare.leftBefore)} sqft were left) · ${nf(cpShare.leftAfter)} sqft left` : "",
    carpetRolls ? `${carpetRolls} roll${carpetRolls > 1 ? "s" : ""} = ${nf(carpetBillSqft)} sqft billed${cpShare ? ` · ${nf(cpShare.leftAfter)} sqft left for the next floor` : ""}` : "",
    guestDiscPct > 0 ? `−${guestDiscPct}% Fixed Venue / Repeat` : "",
  ].filter(Boolean).join(" · ");
  const [cpUploading, setCpUploading] = useState(false);
  // Carpet New is bought fresh, so there is no stock photo to pick — the salesperson attaches one.
  const uploadCarpetPhoto = async (file) => {
    if (!file) return;
    setCpUploading(true);
    try {
      // Content-addressed (keepName: a hash of the bytes) so the SAME photo picked again for another
      // zone/function lands on the same URL — Dept Ops' merge keys a Carpet New line (no inventory id
      // of its own) partly on this photo, and two uploads of the identical picture must read as one
      // line, not split just because each was its own upload.
      const hash = await sha256Hex(file);
      const url = await uploadToStorage(file, STORAGE_FOLDERS.CLIENT, { keepName: hash });
      sZ({ cpPhoto: url, ...clearPrefsPatch() });
    }
    catch (e) { alert("Photo upload failed: " + (e?.message || e)); }
    finally { setCpUploading(false); }
  };
  return (
              <div style={{boxSizing:"border-box",width:"100%",
                border:`1px solid ${isDark?"rgba(255,255,255,0.07)":"rgba(26,26,46,0.08)"}`,
                borderRadius:10,padding:"10px 12px",marginTop:nested?14:0,marginBottom:nested?0:9,
                background:isDark?"rgba(255,255,255,0.015)":"#fff",fontSize:12.5}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",margin:nested?"2px 0 6px":"14px 0 6px"}}>
                <span style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:textS}}>{title||"Floor"}</span>
                {nested&&<span onClick={onRemove} title="Remove this platform" style={{cursor:"pointer",color:"#E11D48",fontSize:14,fontWeight:700,lineHeight:1}}>✕</span>}
              </div>
              <div style={{fontSize:12.5,marginBottom:6}}>
                {/* hasPlatform / hasCarpet no longer gate these rows — same reason as the truss row
                    above: they are off on every area-created zone, which emptied the card. */}
                <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"4px 0",borderBottom:`1px solid ${border}`}}>
                  <div style={{display:"flex",alignItems:"center",gap:6}}><span style={{display:"inline-flex",alignItems:"center",gap:6,fontWeight:600,color:textP}}><IconPlatform size={12}/>Platform</span>
                    {/* FOC (owner ask 2026-11-18): this floor - platform AND its carpet - is already laid at the venue from an earlier
                        event. Billed nothing, no crew, no truck, nothing held or planned in IMS (lib/studio/foc.js isPlatformFoc). Same
                        gift mark as the truss FOC. Writes platformFoc: true, or removes it (undefined drops out of the saved JSON). */}
                    <button type="button" aria-pressed={isPlatformFoc(zc)}
                      onClick={()=>sZ({platformFoc: isPlatformFoc(zc) ? undefined : true})}
                      title={isPlatformFoc(zc)
                        ? "FOC — this platform and its carpet are already at the venue: free, not blocked. Click to bill them normally again."
                        : "Mark FOC (free of cost) — this platform and the carpet on it are already laid at the venue from an earlier event: the guest isn't billed, no crew or truck is counted, and nothing is blocked or planned in IMS."}
                      style={{display:"inline-flex",alignItems:"center",gap:4,height:20,padding:isPlatformFoc(zc)?"0 7px":"0 4px",borderRadius:6,cursor:"pointer",fontFamily:"inherit",lineHeight:1,fontSize:10.5,fontWeight:700,
                        color:isPlatformFoc(zc)?"#7C3AED":textS,background:isPlatformFoc(zc)?"#7C3AED18":"transparent",border:isPlatformFoc(zc)?"1px solid #7C3AED66":"1px solid transparent",opacity:isPlatformFoc(zc)?1:0.6}}>
                      <IconGift size={11}/>{isPlatformFoc(zc)&&"FOC"}
                    </button>
                    {/* ── A SEGMENTED CONTROL, BECAUSE IT IS A CHOICE ──
                        These were borderless buttons separated by nothing, differing only in font
                        weight and an 8%-black wash when picked. Nobody could tell they were pressable,
                        which of them was current, or that they were two options of one setting rather
                        than two labels — the report was exactly that.
                        Now they sit in one bordered track with the selected half filled and the word
                        "Height" in front of it, so the group says what it is before it is touched.
                        Both remain deselectable: pressing the current one clears the platform, which
                        is how a zone gets NO platform at all, and it is the only way to do it. */}
                    <span style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:textS,marginLeft:2}}>Height</span>
                    <span style={{display:"inline-flex",padding:2,borderRadius:999,border:`1px solid ${border}`,background:"rgba(26,26,46,0.03)",gap:2}}>
                      {platformOptions(imsPlatformRates).map(o=>{
                        // Neither button shows as picked until zc.plH is actually written — it used
                        // to show 1ft–3ft as pre-selected so the control never looked blank, but that
                        // pre-select used to get silently committed the moment a floor dimension was
                        // typed (see sFD above), billing a platform nobody had pressed a button for.
                        // A zone with no plH simply has no platform — that's a real, valid state now,
                        // not just an unanswered control.
                        const on = zc.plH === o.id;
                        return (
                          <button key={o.id} onClick={()=>sZ({plH:on?null:o.id})}
                            title={on?`${o.l} selected — press again for no platform`:`Set platform height to ${o.l}`}
                            style={{padding:"3px 10px",borderRadius:999,border:"none",fontSize:11.5,cursor:"pointer",
                              fontWeight:on?700:500,background:on?accent:"transparent",
                              color:on?"#1A1A2E":textS,whiteSpace:"nowrap",lineHeight:1.5,transition:"background .14s ease,color .14s ease"}}>
                            {o.l}{showCosts?` ₹${o.r}`:""}
                          </button>
                        );
                      })}
                    </span>
                    {/* The height on this zone was deleted from IMS Platform Rates (migration 059) — not
                        among the live buttons above, so this non-interactive chip keeps it visible as
                        chosen (and still billing) instead of the control looking blank. */}
                    {plHDeletedOpt && <span title={catalogueDeletedTitle({ self: true, kind: "structural", name: plHDeletedOpt.l, deletedAt: null, parts: [] }, { rateText: `₹${plHDeletedOpt.r}/sqft` })}
                      style={{padding:"3px 10px",borderRadius:999,border:"1px dashed #EF4444",fontSize:11.5,fontWeight:700,color:"#EF4444",whiteSpace:"nowrap"}}>
                      ⚠ {plHDeletedOpt.l}{showCosts?` ₹${plHDeletedOpt.r}`:""}
                    </span>}
                    {/* The "1ft-3ft" tier is a flat rate band, not one fixed height — ops still needs
                        to know exactly how tall to build the stand. Only shown once that tier is
                        picked; the exact value is purely informational (doesn't change rowCost.platform,
                        which stays priced off the whole-band rate), carried through to IMS Planning's
                        own Platform display via zc.plHft (see DepartmentOpsTab.jsx/DCTrussTab.jsx). */}
                    {zc.plH === "1ft" && <>
                      <span style={{fontSize:10,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:textS,marginLeft:2}}>Exact ht</span>
                      <select value={zc.plHft || ""} onChange={e=>sZ({plHft:parseFloat(e.target.value)||null})}
                        title="Exact stand height within the 1ft–3ft band — for production, doesn't change the price"
                        style={{padding:"3px 8px",borderRadius:999,border:`1px solid ${border}`,background:isDark?"rgba(255,255,255,0.03)":"#fff",color:zc.plHft?textP:textS,fontSize:11.5,fontWeight:600,outline:"none",fontFamily:"inherit",cursor:"pointer"}}>
                        <option value="">—</option>
                        {/* 1ft taken off the list (owner ask 2026-12-03) - kept only on a floor already saved at 1ft, so it still reads right */}
                        {[...(Number(zc.plHft)===1?[1]:[]),1.5,2,2.5,3].map(v=><option key={v} value={v}>{v}ft</option>)}
                      </select>
                    </>}
                    {/* Platform Liza (owner ask 2026-12-13, Liza kg since 2026-12-15): Liza on the front + both sides of every platform
                        in the zone (0.078 kg / rft raised, a third for 4 inch; pricing.js platformLizaKg), billed and held with the zone's
                        fabric. Always on - a plain label, not a switch (owner ask 2026-12-15: "on off ni hona chaiye"). */}
                    {zc.plH && (()=>{
                      const kg = platformLizaKg(zc);
                      if (!(kg > 0)) return null;
                      // guest price: Liza kg rate (the zone's Old / New tier) x the IMS guest fabric multiplier - what the zone's
                      // fabric bill adds for it (calcStructCost)
                      // The first floor card prices the zone's whole platform Liza the way the bill does - with the part past the colour's
                      // Old stock on the date at the New rate (platformLizaGuestPrice); an added floor card shows its own kg at the tier rate.
                      const mInv = structRates?.trussInv;
                      const oldPrice = mInv ? Math.round(kg * fabricRentalRate(mInv.rates || {}, "liza", zc.useNewFabric ? "new" : "old") * guestFabricMultiplier(structRates)) : null;
                      const price = mInv && !nested && zoneKey != null ? platformLizaGuestPrice(zc, structRates, Infinity, 1, zoneKey) : oldPrice;
                      const pastOld = price != null && oldPrice != null && price > oldPrice;
                      return (
                        <span title={`Liza on the platform's front + both sides, always included:\n${[{ plH: zc.plH, floorDims: zc.floorDims, plQty: zc.plQty, platformFoc: zc.platformFoc }, ...(zc.extraPlatformRows || [])]
                            .map((r) => ({ r, kgR: platformLizaKgOfRow(r) })).filter((x) => x.kgR > 0)
                            .map(({ r, kgR }) => { const fd = r.floorDims || {}; const q = Math.max(1, Math.round(Number(r.plQty) || 1));
                              return `(${fd.W} W + 2 × ${fd.L} D) = ${platformFabricRft(r)} rft × ${r.plH === "4in" ? "0.026" : "0.078"} kg${q > 1 ? ` × ${q}` : ""} = ${kgR} kg`; })
                            .join("\n")}${pastOld ? "\nOld Liza stock used up on this date - part billed at the New rate" : ""}`}
                          style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 10px",borderRadius:999,fontSize:11.5,fontWeight:600,whiteSpace:"nowrap",lineHeight:1.5,
                            border:`1px solid ${accent}`,background:`${accent}22`,color:textP}}>
                          {/* the exact kg the price is on (2 decimals), not the whole-kilo figure roundKg shows elsewhere: "4 kg" read
                              wrong next to a price worked on 3.12 kg (owner check 2026-12-15) */}
                          {"🧣 Liza"} {kg} kg{showCosts && price != null ? ` · ${fmt(price)}` : ""}
                        </span>
                      );
                    })()}
                  {/* THIS footprint's own cost, not st.platform. st.platform is the zone's total
                      across every footprint, so it could only be shown on the first card — which
                      left every added platform with no price against it at all, and made the first
                      card's figure look like it belonged to that card alone. Each card now states
                      what it costs; the zone total is in the zone header and the Live Estimate. */}
                  </div>{showCosts&&<span title={guestDiscPct>0?"Discount applied":undefined} style={{fontWeight:600,color:guestDiscPct>0?"#10B981":textP}}>{fmt(platformShown)}</span>}
                </div>
              </div>
              {/* Carpet sits with the floor dimensions, to the right of depth — it is priced on the
                  same area those two inputs define, so it belongs beside them rather than in a row
                  of its own above. The options come from imsCarpetMaterials, NOT imsPrintMaterials —
                  carpet has its own master list in IMS and platformRowCost prices against
                  `carpetMaterials`.
                  Defaults to Carpet Old — both the dropdown's own displayed value below and
                  carpetPricingFor's actual pricing (taxonomy.js) treat an unset cpT that way, on the
                  theory a floor almost always gets one and the team reliably never touches this
                  control. Still fully overridable: pick a different material, or "— None —" (writes
                  the explicit CARPET_OFF sentinel) to bill this one floor at ₹0. */}
              <div style={{display:"flex",gap:8,marginBottom:4,alignItems:"flex-end",flexWrap:"wrap"}}>
                <div style={{flex:1,minWidth:96}}><div style={{fontSize:11.5,color:textS,marginBottom:3}}>Floor Width (ft)</div>
                  {/* Placeholder no longer previews the truss's own dims — owner ask: a Platform/
                      Carpet floor size must never silently follow the truss's footprint, so nothing
                      here should suggest it still does. A blank field really does mean 0 sqft now.
                      blankCommit: backspacing it clear actually commits 0 on blur instead of the
                      field just snapping back to its old value. */}
                  <NumField commitOn="pause" value={fd.W||""} onCommit={n=>guardFd("W",n)} blankCommit style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center"}} placeholder="—"/></div>
                <div style={{flex:1,minWidth:96}}><div style={{fontSize:11.5,color:textS,marginBottom:3}}>Floor Depth (ft)</div>
                  <NumField commitOn="pause" value={fd.L||""} onCommit={n=>guardFd("L",n)} blankCommit style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center"}} placeholder="—"/></div>
                {/* How many identical footprints this one row is — Scale By (the zone header's "set
                    of N" multiplier) rescales this the same way it rescales Truss Qty and a print
                    row's own qty, keeping a per-set base across changes (see setZoneScale).
                    Greyed out once either dimension is cleared — a 0×anything footprint has no area
                    for "how many of them" to multiply, and sFD/setFd already forced cpT to
                    CARPET_OFF the moment that happened, so this mirrors that same "no floor yet"
                    state rather than leaving a live-looking qty box for a floor that isn't there. */}
                <div style={{flex:"0 0 64px"}}><div style={{fontSize:11.5,color:textS,marginBottom:3}}>Qty</div>
                  <NumField commitOn="pause" min={1} allowDecimal={false} disabled={dimsCleared} title={dimsCleared?"Set a floor width & depth first":undefined} value={zc.plQty||1} onCommit={nextQty=>{
                    sZ({plQty:nextQty, plQtyBase: scale>1?nextQty/scale:nextQty});
                  }} style={{...S.input,padding:"6px 8px",fontSize:14,fontWeight:600,textAlign:"center",...(dimsCleared?{opacity:0.45,cursor:"not-allowed",background:isDark?"rgba(255,255,255,0.03)":"#F3F4F6"}:{})}}/></div>
                <div style={{flex:1.5,minWidth:150}}>
                  <div style={{fontSize:11.5,color:textS,marginBottom:3,display:"inline-flex",alignItems:"center",gap:5}}>
                    <IconCarpet size={12}/>Carpet
                    {/* Stock availability for this date: opens the picker where up to four carpets are chosen. */}
                    {openAvailModal && zc.cpT!==CARPET_OFF && isStockCarpet && <span onClick={openCarpetPicker} role="button" tabIndex={0}
                      onKeyDown={e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openCarpetPicker();}}}
                      title={reuseList.length?`Reuse possible here: ${reuseList.map(r=>`${r.name} is already laid at this venue today for ${[...r.siblings,...r.who].join(", ")}`).join(" · ")} — tap to see`:prefs.length?`${prefs.length} of ${CARPET_PREF_MAX} carpets picked — tap to check availability on the event date & change`:`Check carpet availability on the event date & pick ${CARPET_PREF_MAX}`}
                      style={{cursor:"pointer",display:"inline-flex",opacity:(prefs.length||reuseList.length)?1:0.6,color:reuseList.length?"#F97316":undefined}}><IconBox size={12}/></span>}
                  </div>
                  {/* The material dropdown is the billed rate. Once a stock carpet is picked it steps aside for the
                      preferences below (clearing every preference brings it back, to change the rate or turn carpet off). */}
                  {zc.cpT!==CARPET_OFF && isNewCarpet && zc.cpPhoto && !prefs.length ? (
                    <div style={{display:"flex",alignItems:"center",gap:8,boxSizing:"border-box",width:"100%",fontSize:11.5,padding:"6px 8px",borderRadius:8,border:`1px solid ${border}`,background:"#fff",color:"#111827"}}>
                      <img src={thumbUrl(zc.cpPhoto, 32)} loading="lazy" decoding="async" alt="" style={{width:32,height:32,borderRadius:6,objectFit:"cover",flexShrink:0}} />
                      <span style={{flex:1,minWidth:0}}>
                        <span style={{display:"block",fontWeight:600,color:"#047857"}}>🆕 {carpetBilled.label}</span>
                        <span style={{display:"block",fontSize:10,color:"#6B7280"}}>{showCosts?`billed at ₹${carpetBilled.rate}/sqft`:""}</span>
                      </span>
                    </div>
                  ) : zc.cpT!==CARPET_OFF && isStockCarpet && prefs.length ? (
                    showCosts&&<div style={{fontSize:10.5,color:textS,marginBottom:4}}>Billed at {carpetBilled.label} ₹{carpetBilled.rate}/sqft</div>
                  ) : (
                  <select value={zc.cpT===CARPET_OFF?"":(zc.cpT||defaultCarpetMatId(imsCarpetMaterials)||"")} onChange={e=>sZ({cpT:e.target.value||CARPET_OFF})}
                    title={carpetMatDeleted?catalogueDeletedTitle({self:true,kind:"structural",name:carpetBilledRaw.label,deletedAt:carpetBilledRaw.catalogueDeletedAt,parts:[]},{rateText:`₹${carpetBilledRaw.rate}/sqft`}):undefined}
                    style={{width:"100%",boxSizing:"border-box",fontSize:11.5,padding:"7px 8px",borderRadius:8,border:`1px solid ${border}`,background:"#fff",color:"#111827"}}>
                    <option value="" style={{color:"#111827",background:"#fff"}}>— None —</option>
                    {/* The live list only — a deleted material must never be newly pickable. If THIS
                        floor's own choice was deleted, one extra disabled option keeps the select
                        showing it as chosen instead of silently looking reset to "— None —". */}
                    {carpetMatDeleted&&<option disabled value={zc.cpT} style={{color:"#111827",background:"#fff"}}>⚠ {carpetBilledRaw.label} (deleted{showCosts?` · ₹${carpetBilledRaw.rate}/sqft`:""})</option>}
                    {(imsCarpetMaterials||[]).map(m=><option key={m.id} value={m.id} style={{color:"#111827",background:"#fff"}}>{m.name}{showCosts?` · ₹${m.ratePerSqft}/sqft`:""}</option>)}
                  </select>
                  )}
                  {/* Carpet New's 1500 sqft roll (taxonomy.carpetNewShares): how much this floor uses and how much of the roll is left for
                      the function's next floor (owner ask 2026-11-18) - a short line under the material, not the long caption that
                      sat under the amount */}
                  {cpShare && zc.cpT!==CARPET_OFF && !isPlatformFoc(zc) && (
                    <div style={{marginTop:5,fontSize:11,fontWeight:600}}>
                      {/* only what is left - no calculation (owner ask 2026-11-18) */}
                      <span style={{padding:"2px 8px",borderRadius:6,background:cpShare.leftAfter>0?"rgba(5,150,105,0.08)":"rgba(0,0,0,0.04)",color:cpShare.leftAfter>0?"#047857":textS}}>
                        🧻 {Math.round(cpShare.leftAfter).toLocaleString("en-IN")} sqft left in the roll
                      </span>
                    </div>
                  )}
                  {/* ── CARPET PREFERENCES ── Which physical carpet is a stock pick only — it never changes the price (that is the
                      material rate above). Three ranked choices, so Planning has a fallback and decides which one is used from what
                      is free on the day; Deal Check and Planning show the same three. The 1st choice is also what older readers
                      (stock checks, Deal Check's carpet card) still see as the pick. */}
                  {openAvailModal && zc.cpT!==CARPET_OFF && isStockCarpet && !isPlatformFoc(zc) && (()=>{
                    const floorSqft=floorSqftNow;
                    const open=openCarpetPicker;
                    const done=prefs.length>=CARPET_PREF_MAX;
                    // Nothing picked yet: no empty slots. The icon beside the Carpet label is the way in; the slots appear once a carpet is chosen.
                    // A floor with no size (0 sqft) needs no carpet - no "Not selected" nag there, as the zone tile already reads it.
                    if(!prefs.length&&!(floorSqft>0)) return null;
                    if(!prefs.length) return <div style={{marginTop:5}}><span onClick={()=>open()} role="button" tabIndex={0} title={`No carpet named - tap to pick ${CARPET_PREF_MAX} in order of preference. Planning decides which one is used.`} style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"#EF4444",background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.35)",borderRadius:6,padding:"2px 8px",cursor:"pointer"}}>● Not selected preference</span></div>;
                    return <div style={{marginTop:5}}>
                      <div style={{display:"flex",flexDirection:"column",gap:4}}>
                        {Array.from({length:CARPET_PREF_MAX},(_,slot)=>{
                          const pk=prefs[slot];
                          const lowFree=pk&&pk.free!=null&&floorSqft>0&&pk.free<floorSqft;
                          return pk ? (
                            <div key={slot} style={{display:"flex",alignItems:"center",gap:6,boxSizing:"border-box",width:"100%",fontSize:11.5,padding:"5px 8px",borderRadius:8,border:`1px solid ${border}`,background:"#fff",color:"#111827"}}>
                              <span style={{flexShrink:0,width:16,height:16,borderRadius:8,background:accent,color:"#1A1A2E",fontSize:10,fontWeight:800,display:"inline-flex",alignItems:"center",justifyContent:"center"}} title={CARPET_PREF_LABELS[slot]}>{slot+1}</span>
                              <span onClick={()=>open()} title={`${CARPET_PREF_LABELS[slot]}: ${pk.name} — tap to check availability & change`} style={{flex:1,minWidth:0,cursor:"pointer"}}>
                                <span style={{display:"block",fontWeight:600,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",color:"#047857"}}>📦 {pk.name}</span>
                                {pk.free!=null&&<span style={{display:"block",fontSize:10,color:lowFree?"#B45309":"#6B7280"}}>{Math.round(pk.free)} sqft free{lowFree?` · less than this floor (${Math.round(floorSqft)} sqft)`:""}</span>}
                              </span>
                              <span onClick={()=>sZ(prefsPatch(zc, slot, null))} title={`Remove the ${CARPET_PREF_LABELS[slot]}`} style={{cursor:"pointer",color:"#9CA3AF",fontWeight:700,fontSize:13,lineHeight:1}}>×</span>
                            </div>
                          ) : null;
                        })}
                      </div>
                      <div style={{marginTop:4,fontSize:10.5,lineHeight:1.3,fontWeight:600,color:carpetShort>0||prefs.length<CARPET_PREF_MAX?"#EF4444":done?"#047857":"#B45309"}}>
                        {carpetShort>0?`⚠ Short ${Math.round(carpetShort)} sqft — none of the picks covers this floor`:done?`${CARPET_PREF_MAX} preferences · Planning decides which is used`:`● ${prefs.length} of ${CARPET_PREF_MAX} picked — pick all ${CARPET_PREF_MAX}`}
                        {!done&&<span onClick={()=>open()} style={{marginLeft:6,cursor:"pointer",color:accent,textDecoration:"underline",fontWeight:700}}>Pick more</span>}
                      </div>
                    </div>;
                  })()}
                  {/* Only when no stock carpet is picked — a picked carpet already has its own photo. */}
                  {zc.cpT!==CARPET_OFF && isNewCarpet && !zc.cpInvId && (
                    <div style={{display:"flex",alignItems:"center",gap:6,marginTop:5}}>
                      {zc.cpPhoto && <img src={thumbUrl(zc.cpPhoto, 28)} loading="lazy" decoding="async" alt="" style={{width:28,height:28,borderRadius:5,objectFit:"cover",border:`1px solid ${border}`}} />}
                      <label style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:10.5,fontWeight:600,color:accent,cursor:cpUploading?"wait":"pointer",padding:"3px 8px",borderRadius:6,border:`1px dashed ${accent}`}}>
                        📷 {cpUploading?"Uploading…":zc.cpPhoto?"Change photo":"Upload photo"}
                        <input type="file" accept="image/*" style={{display:"none"}} disabled={cpUploading} onChange={e=>{uploadCarpetPhoto(e.target.files?.[0]);e.target.value="";}} />
                      </label>
                      {zc.cpPhoto && <span onClick={()=>sZ({cpPhoto:null})} title="Remove photo" style={{cursor:"pointer",color:"#9CA3AF",fontWeight:700,fontSize:12}}>×</span>}
                    </div>
                  )}
                </div>
                {showCosts&&<div style={{fontSize:11.5,color:textS,paddingBottom:8,textAlign:"right"}}><div style={{whiteSpace:"nowrap"}}>Carpet <span title={[guestDiscPct>0?"Discount applied":"",carpetWhy].filter(Boolean).join(" · ")||undefined} style={{fontWeight:600,color:guestDiscPct>0?"#10B981":textP}}>{fmt(carpetShown)}</span></div></div>}
              </div>
              {cpLimit&&<div style={{fontSize:11.5,color:"#EF4444",fontWeight:700,lineHeight:1.3,marginBottom:4}}>⚠ {cpLimit}</div>}
              <div style={{fontSize:11.5,color:textS,lineHeight:1.3,marginBottom:4}}>{(fd.L||fd.W)?`${fd.L||0}×${fd.W||0} = ${(fd.L||0)*(fd.W||0)} sqft${(zc.plQty||1)>1?` × ${zc.plQty}`:""}`:"No floor size set — priced at 0 sqft until you enter one below"}</div>

              </div>
  );
}

// ═══ FLOOR STACK ═══ The zone's own floor plus any extra platform footprints, as SIBLING cards —
// same reasoning as TrussStack: rendering the extras inside the first card made each one a box
// within a box, inset and wrapped by the first card's border.
//
// platformRowCost already runs per row over zc.extraPlatformRows and buildPlatformPlan draws one
// ops entry each, so the cost and the plan were ready long before there was a way to add one.
export function FloorStack({ structRates = null, S, zc, zm, st, sZ, sFD, fd, fmt, showCosts, isDark, border, accent, textP, textS, imsCarpetMaterials, imsPlatformRates, imsCarpetMaterialsPriced, imsPlatformRatesPriced, imsInventory = [], scale = 1, openAvailModal, zoneKey, onCarpetAll, carpetShortOf, carpetRemainingOf, carpetReuse, guestPriceMultiplier = 1, guestDiscPct = 0, carpetNewShare = null }) {
  const rows = zc.extraPlatformRows || [];
  const write = (next) => sZ({ extraPlatformRows: next });
  // accent rides in `shared`, so both the first floor and every added row get it from one place —
  // FloorCard needs it for the platform-height control's selected fill.
  const shared = { structRates, S, zm, st, fmt, showCosts, isDark, border, accent, textP, textS, imsCarpetMaterials, imsPlatformRates, imsCarpetMaterialsPriced, imsPlatformRatesPriced, imsInventory, scale, openAvailModal, zoneKey, onCarpetAll, carpetShortOf, carpetRemainingOf, carpetReuse, guestPriceMultiplier, guestDiscPct, carpetNewShare };
  return (<>
    <FloorCard {...shared} zc={zc} sZ={sZ} sFD={sFD} fd={fd} title={rows.length ? "Floor 1" : "Floor"} />
    {rows.map((row, ri) => {
      const setRow = (patch) => write(rows.map((x, i) => (i === ri ? { ...x, ...patch } : x)));
      // Same carpet default-on-first-dimension as the primary floor's sFD above — an extra
      // platform footprint gets it too, only while its own cpT is still unset.
      const setFd = (d, v) => {
        const nextDims = { ...(rows[ri]?.floorDims || {}), [d]: parseFloat(v) || 0 };
        const cleared = !(Number(nextDims.W) > 0) || !(Number(nextDims.L) > 0);
        setRow({ cpT: cleared ? CARPET_OFF : (row.cpT || defaultCarpetMatId(imsCarpetMaterials)), floorDims: nextDims });
      };
      return <FloorCard key={row.id || ri} {...shared} rowIdx={ri + 1} zc={row} sZ={setRow} sFD={setFd} fd={row.floorDims || {}}
        nested title={`Platform ${ri + 2}`} onRemove={() => write(rows.filter((_, i) => i !== ri))} />;
    })}
    {/* A copy, like + Add Truss — a second footprint in a zone usually mirrors the first, and its own
        carpet can then be changed. Copies the LAST one so repeated adds stay consistent. */}
    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 2, marginBottom: 9 }}>
      <button title="Adds a copy of the last platform — edit the copy as needed"
        onClick={() => { const src = rows.length ? rows[rows.length - 1] : zc;
          write([...rows, { id: "PL" + Date.now(), plH: src.plH || "", plHft: src.plHft || null, floorDims: { ...(src.floorDims || {}) }, cpT: src.cpT || "", plQty: src.plQty || 1 }]); }}
        style={{ fontSize: 10.5, fontWeight: 600, color: "#059669", background: "transparent", border: "1px dashed #05966980", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>+ Add Platform</button>
    </div>
  </>);
}

// The big photo in the lightbox. Photos are stored at camera resolution (2–4 MB); the lightbox asks for a
// screen-sized copy (see thumb.js) and says so while it arrives instead of showing an empty frame.
const lightboxSrc = (src) => fitUrl(src, 700, 75);
function LightboxPhoto({ src, alt, style }) {
  const [ready, setReady] = useState(false);
  return (
    <div style={{ position: "relative", display: "flex", alignItems: "center", justifyContent: "center", minWidth: ready ? 0 : 220, minHeight: ready ? 0 : 160 }}>
      {!ready && <span style={{ position: "absolute", color: "rgba(255,255,255,0.7)", fontSize: 13 }}>Loading photo…</span>}
      <img src={lightboxSrc(src)} alt={alt} onLoad={() => setReady(true)} onError={(e) => { if (e.currentTarget.src !== src) e.currentTarget.src = src; else setReady(true); }} style={{ ...style, opacity: ready ? 1 : 0, transition: "opacity .2s" }} />
    </div>
  );
}

// Reduced motion: the rails / panels do not animate, so they must not be held on screen for an exit either.
const prefersReducedMotion = () => { try { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; } catch { return false; } };

export default function StudioBuild({ ctx: ctxIn }) {
  // ── A FUNCTION THAT IS OVER: BUILD IS VIEW-ONLY ── (owner ask 2026-12-15, lib/studio/buildPastLock.js) On a booked deal, a
  // function whose date has passed can no longer be changed here - every ctx function that writes the deal is swapped for a
  // no-op, and the boxes are greyed (root, below). Deal Check → Manpower stays editable (it is not part of this view).
  const pastLocked = (ctxIn.clientLedger || []).find((c) => c.id === ctxIn.activeClientId)?.status === "booked" && isPastFunction(ctxIn.activeFnMeta?.date);
  const pastLockNoteRef = useRef(0);
  const pastLockNote = () => {
    const now = Date.now();
    if (now - pastLockNoteRef.current < 1500) return; // one message, not one per render pass
    pastLockNoteRef.current = now;
    setTimeout(() => ctxIn.showMsg?.(BUILD_PAST_LOCK_NOTE, "red"), 0);
  };
  // the note only for something the user did - an effect tidying data on load is just quietly not applied
  const ctx = pastLocked ? lockBuildCtx(ctxIn, () => { if (fromUserAction()) pastLockNote(); }) : ctxIn;
  // typing / pasting / dropping into any box of this view (portaled menus and modals too - React events bubble through the tree)
  const blockPastLockedInput = (e) => {
    const t = e.target;
    const tag = String(t?.tagName || "").toLowerCase();
    if (!(tag === "input" || tag === "textarea" || tag === "select" || t?.isContentEditable)) return;
    // search / filter boxes change nothing in the deal - a past function's photos can still be browsed (review 2026-12-15)
    if (t.closest?.(".sb-search,[data-view-input]")) return;
    if (e.type === "keydown" && (e.key === "Tab" || e.key === "Escape" || e.metaKey || e.ctrlKey && /^[ac]$/i.test(e.key))) return;
    e.preventDefault();
    pastLockNote();
  };
  const {
    // theme / chrome
    S, isDark, accent, border, textS: textSRaw, textP, cardBg, fmt, cat, carpetReuseHere,
    // events / library / video sources
    events, libItems, sourceEvent, sourceVideo, setSourceVideo, ytVideoTags, allVideos,
    getFullCost, findTemplate, templates,
    // client / function meta
    clientName, clientDate, activeFnMeta, venue, fn, extraFunctions, setExtraFunctions, copyBuildsFromClient, ownDealForCopy,
    clientPalette, setClientPalette, clientFlowerPalette, setClientFlowerPalette, clientLayoutUrl, setClientLayoutUrl,
    studioFloralData, sharedFloralSettings, venueParents, studioMandi, loadStudioMandi, loadAvailability, getStudioAvailable, activeBlocksForDate, freeOnActiveDate, openAvailModal, kitPartShorts,
    activeFnIdx, collectAllFunctionData, rcSubcatFactors, rcFactorByKey, rcFloralModeByKey,
    // Build's kit edits also land in Deal Check's own per-card copy (see the kit editor below).
    setDcKitEdits, persistDcKitEditsNow, buildElCardKey,
    // palette / colour catalogues
    imsPaletteCatalogue, imsColourCatalogue, setImsPaletteCatalogue, savePaletteData,
    // venues (for named-venue correction + the zone-photo Venue pill filter)
    allInhouseVenues = [], customOutdoor = [], allVenueData = {}, allOutdoorDB = [], leafInhouseVenues = [], allInhouseGroups = [],
    // zone photo groups (hand-picked leading photos, keyed by zone + function)
    zoneGroups = {}, writeZoneGroup,
    // date demand
    dateTypes, clientLedger, activeClientId, saveClientLedger, hideDiscountFromClient, guestPriceMultiplier, activeCrossFnReuseQty, activeRepeatBacked = true, activeSiblingFnInvUse = {}, activeSiblingFnSubcatOpportunity = {}, cancelledEoIds,
    // build canvas
    setShowCosts, grandTotal, agencyFeeAmt, totalCost, transportCalc, pricingReady,
    savedInsps, setStep, setPreviewImg,
    floralRatio, setFloralRatio,
    zoneKeys, customZones, setCustomZones, zoneLabelsD, zoneMeta,
    enabledEls, setEnabledEls: setEnabledElsRaw, customMode, toggleEl: toggleElRaw,
    zoneElements, setZoneElements: setZoneElementsRaw, zoneConfig, setZoneConfig, setActiveZones,
    zoneOrder, setZoneOrder,
    calcElsCost, calcStructCost, calcPhotoCost, getElPrice, stockShareInfo, paletteColourStockFor, applyFloralRatio,
    elSelectedPhoto, selectElPhoto, setElSelectedPhoto, grpSel, setGrpSel, elNotes, setElNotes,
    elMultiPhotos, isMultiPhotoZone, toggleMultiElPhoto,
    setElGallery, setGalleryIdx,
    newCzSrc, setNewCzSrc,
    // uploads / ai
    zoneUploading, handleZoneUpload, recentUploads,
    zoneElSearch, setZoneElSearch, zonePrintSearch, setZonePrintSearch,
    // zone-photo filters
    zpFilterOpen, setZpFilterOpen, zpHasFilters, zpFilters, setZpFilters, zpToggleFilter, zpFilterPhoto, zpVenueMatch, zpPaletteMatch,
    zpVenueTypeMatch, zpDesignStyleMatch, zpTimeSettingMatch, zpTierMatch,
    // rate card — kept for legacy/AI-tagged elements without invId
    rcItems, rcCats, rcIsSMB, isSubTagHidden,
    // IMS inventory — "+Add element" sources from here now, not the Rate Card
    imsInventory,
    // Print material rates (IMS Admin → Settings → 🖨️ Print Materials)
    imsPrintMaterials,
    // Carpet material rates (IMS Admin → Settings → 🟫 Carpet Materials) — own master list
    imsCarpetMaterials,
    // Truss & masking rates (IMS Admin → Settings → 🏗️ Truss & Masking Rates) + bundled calcStructCost input
    imsTrussRates, imsMaskingRates, structRates, structRatesBase,
    // Platform rates (IMS Admin → Settings → 🪵 Platform Rates)
    imsPlatformRates,
    // Deleted-catalogue snapshot (migration 059) — a deleted inventory item/recipe/kit part's ⚠ badge.
    deletedCatalogue,
    // Genset count override, one per size — null means "follow the venue's own figure" for that
    // size. Stepped from the Build total's Genset rows; persisted with the rest of the session
    // snapshot.
    customGensets, setCustomGensets, genset62, setGenset62,
    // Pure flower-recipe elements with no inventory backing (e.g. "Flower Garden") — addable
    // alongside inventory items in the "+Add element" search
    recipeOnlyPatterns,
    // taxonomy
    taxonomy,
    // paint / deal check
    dealCheckData, normalizePaintAllocation, paintPillLabel, isSubcatPaintable, paintFor,
    PAINT_TOKENS_FALLBACK, maxRepaintCostInSubcat, imsDefaultPaintCost, setPaintPickerTarget,
    // custom items
    dcCustomItems, setDcCustomItems, setDcCustomModal,
    // video modal
    setVideoModal, setVideoPlaying,
    // misc
    showMsg, askConfirm, saveLib, authUser, logVerificationEvent,
    saveYtTags, snapshotBuildState,
    // point-lookup safety net (lazy library cache — see StudioApp.jsx)
    ensureLibItems,
    favPhotos, saveFavPhotos,
    trussStockShort, trussShortAlternatives,
  } = ctx;
  // (2026-12-15) the 2026-11-17 "add, never take away" rule for a function that is over is replaced by the full view-only lock at
  // the top of this component: the ctx setters below are already no-ops then.
  const setZoneElements = setZoneElementsRaw;
  const toggleEl = toggleElRaw;
  const setEnabledEls = setEnabledElsRaw;
  // Migration 059: the live rate lists ABOVE stay live-only wherever this file renders a picker's
  // CHOICES (a deleted material must never be newly pickable) — these merged "…Priced" versions are
  // for a PRICE/LABEL LOOKUP only, so a floor/zone already pointed at a since-deleted carpet/print/
  // platform material still resolves its last known label and rate instead of falling back to a raw
  // id or ₹0 (structRates.* already carries the deleted-catalogue snapshot — see StudioApp.jsx).
  const imsCarpetMaterialsPriced = structRates?.carpetMaterials || imsCarpetMaterials;
  const imsPrintMaterialsPriced = structRates?.printMaterials || imsPrintMaterials;
  const imsPlatformRatesPriced = structRates?.platformRates || imsPlatformRates;
  // Details & pricing are always shown now (the old global toggle is gone). Each zone is instead
  // independently collapsable via zoneCollapsed — collapsed = header + total only; expanded = full body.
  // ...except for a role without Studio → Design Studio's "View Pricing & Costs" (retest TC-1): no rates, totals or Live Estimate.
  const showCosts = typeof ctxIn.hasPerm === "function" ? ctxIn.hasPerm("canViewPricing") : true;
  // A Fabric Palette colour no stock row has any more (deleted from IMS Fabric Stock, or an old pick like "PASTELS") is taken off
  // the deal's palettes, every function, once the stock has loaded - so it is not left active for Deal Check, Planning and the
  // Setup Book, and nobody has to hunt for a gone option to un-pick it (owner ask 2026-11-10). Earlier saves keep it as history.
  // A colour that still has a row, even with no stock or switched off for Build, is kept.
  const fabricInvForClean = structRates?.trussInv;
  // Elements panel's "🧵 Loose fabric" (owner ask 2026-11-17): which zones have the loose-fabric editor opened by hand - one
  // that already has rows shows it anyway. It edits the zone's own looseFabric, the same list the truss Fabric card edits.
  const [looseOpenZones, setLooseOpenZones] = useState({});
  useEffect(() => {
    const cleaned = (raw) => { const keep = dropRemovedFabricColours(fabricInvForClean, parseFabricPalette(raw)); return keep ? stringifyFabricPalette(keep) : null; };
    const p0 = cleaned(clientPalette);
    if (p0 != null) setClientPalette(p0);
    if ((extraFunctions || []).some((f) => cleaned(f?.palette) != null)) {
      setExtraFunctions((prev) => prev.map((f) => { const v = cleaned(f?.palette); return v != null ? { ...f, palette: v } : f; }));
    }
  }, [fabricInvForClean, clientPalette, extraFunctions, setClientPalette, setExtraFunctions]);
  const [copyBuildModalOpen, setCopyBuildModalOpen] = useState(false);
  // "View Deck" (video master's own Canva deck) — idle | loading | error, keyed loosely by not
  // needing a per-video map: only one such card is ever on screen at a time (the active function's
  // own reference card).
  const [videoDeckPdf, setVideoDeckPdf] = useState({ state: "idle", url: "" });
  // Attaching an EXISTING build (no sourceVideo — built from scratch, or from a plain library
  // reference) to a video as its master, for the first time. Search-and-pick over allVideos; once
  // one is chosen, the same save path as the direct "Save to Video Master" button runs, and
  // sourceVideo is set afterward so the button above becomes the direct one from then on.
  const [videoAttachOpen, setVideoAttachOpen] = useState(false);
  const [videoAttachQuery, setVideoAttachQuery] = useState("");
  const attachToVideo = (v) => {
    setVideoAttachOpen(false);
    askConfirm(
      `Save this build as "${v.title||"this video"}"'s master? Everyone who customizes this video from now on will start from exactly what's on screen.`,
      async () => {
        const snap = snapshotBuildState();
        const res = await saveYtTags({
          [v.id]: (prev) => ({ ...(prev || {}), masterBuild: snap, _masterBuildBy: authUser?.name || "—", _masterBuildAt: Date.now() }),
        });
        if (res?.ok !== false) setSourceVideo({ id: v.id, title: v.title || "", tags: ytVideoTags[v.id] || {} });
        showMsg(res?.ok === false ? "Couldn't save the video master — try again" : `✓ Saved as "${v.title || "this video"}"'s master build`, res?.ok === false ? "red" : "green");
      },
      { yesLabel: "Save" }
    );
  };
  const [zoneCollapsed, setZoneCollapsed] = useState({});
  // Grid view's "Recently viewed" section, per zone — collapsed by default (it's the same handful of
  // photos every time you open this zone, not worth scrolling past on every page) and keyed by zone
  // so toggling one zone's section doesn't touch any other's. Not reset by phPage/matchedPhotos, so
  // opening it once keeps it open while paging through the rest of this zone's grid.
  const [recentOpenByZone, setRecentOpenByZone] = useState({});
  // Mandi variant picker — { k, idx, mandiId } for the element card currently choosing which
  // colour/variant of a raw mandi flower it's using. A grid of photo cards, same visual language
  // as the Availability Checker (StudioModals.jsx), instead of a plain <select>.
  const [mandiVariantPicker, setMandiVariantPicker] = useState(null);
  // "🌸 + Add flowers": {k, idx} - idx null adds a new flower card to zone k, a number changes that card's flower.
  const [flowerPicker, setFlowerPicker] = useState(null);
  const [flowerPickQ, setFlowerPickQ] = useState("");
  const [flowerPickCat, setFlowerPickCat] = useState(""); // the picker's category chip ("" = all)
  // Exchange Kit: { k, idx } of the kit element whose kit is being chosen (an item with more than one kit - lib/studio/kitVariants.js)
  const [kitPicker, setKitPicker] = useState(null);
  // Full-screen photo preview — { items: [{src, name}], idx }. Carries the zone's whole matched
  // set, not just the one photo, so you can step through them without closing and reopening.
  const [lightbox, setLightbox] = useState(null);
  // Wraps at both ends: the sets are small and a dead arrow on the last photo is just a puzzle.
  const lightboxStep = (d) => setLightbox(lb => (lb && lb.items?.length)
    ? { ...lb, idx: (lb.idx + d + lb.items.length) % lb.items.length } : lb);
  // The photos either side of the one on screen are fetched ahead, so ‹ › shows them at once.
  useEffect(() => {
    if (!lightbox?.items?.length || lightbox.items.length < 2) return;
    const n = lightbox.items.length;
    [1, n - 1].forEach(d => { const it = lightbox.items[(lightbox.idx + d) % n]; if (it?.src) new Image().src = lightboxSrc(it.src); });
  }, [lightbox?.idx, lightbox?.items]);
  useEffect(() => {
    if (!lightbox) return;
    const onKey = (e) => {
      if (e.key === "Escape") setLightbox(null);
      else if (e.key === "ArrowRight") { e.preventDefault(); lightboxStep(1); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); lightboxStep(-1); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [lightbox]);
  // Filter chips read best alphabetised — one helper, applied to every filter list below.
  const azSort = (arr) => [...(arr || [])].sort((a, b) => String(a).localeCompare(String(b)));
  // Default = collapsed: a zone is expanded ONLY when explicitly set to false.
  const isCollapsed = (k) => zoneCollapsed[k] !== false;
  // "Details" opens / closes EVERY active zone at once, so the page above the clicked header grows or shrinks by hundreds of
  // pixels in one frame and the header you just clicked jumped down (or up) the screen - "mujhe niche fek deta hai" (owner
  // recording 2026-12-21). The click remembers where its own header was; once the new layout is in, the page is scrolled by the
  // difference so that header stays exactly under the pointer. Reading the rect after the commit includes whatever the
  // browser's own scroll anchoring already did, so the two never add up.
  const detailsAnchor = useRef(null);
  useLayoutEffect(() => {
    const a = detailsAnchor.current;
    if (!a) return undefined;
    detailsAnchor.current = null;
    a.off();
    if (!a.el.isConnected) return undefined;
    // Scrolled between the click and the commit: the person has already moved the page themselves - leave it alone rather than
    // snapping the header back to where it was at the click.
    if (a.moved) return undefined;
    const pin = () => {
      const d = a.el.getBoundingClientRect().top - a.top;
      if (Math.abs(d) > 0.5) window.scrollTo({ top: window.scrollY + d, behavior: "instant" });
    };
    pin();
    // The panels now ease open / shut over ~0.55s (PanelSlot + the reveal CSS), so the page above the header keeps changing height
    // for that long: pin the header every frame until the motion is over, or until the person scrolls / types / taps themselves.
    let raf = 0, stopped = false;
    const t0 = performance.now();
    const stop = () => { stopped = true; cancelAnimationFrame(raf); };
    const tick = () => {
      if (stopped || !a.el.isConnected || performance.now() - t0 > 700) return;
      pin();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const evs = ["wheel", "touchstart", "keydown", "pointerdown"];
    evs.forEach((e) => window.addEventListener(e, stop, { passive: true, once: true }));
    return () => { stop(); evs.forEach((e) => window.removeEventListener(e, stop)); };
  }, [zoneCollapsed]);
  // id → library item. The photo strip needs a master per tile (verified flag, filters), and doing
  // that as a linear find per tile is O(photos x library) every render.
  const libById = useMemo(() => new Map((libItems || []).map((i) => [i.id, i])), [libItems]);
  // Is this element a kit? One definition, shared by the grouping sort below and by each card's own
  // body, so the two can never disagree about which cards are kits.
  const elIsKit = (el) => {
    const inv = el?.invId ? (imsInventory || []).find(i => i.id === el.invId) : null;
    return !!(inv && Array.isArray(inv.subItems) && inv.subItems.length > 0);
  };
  // Plain cards first, kits after — stable within each group, so the order items were added still
  // holds inside a group. `idx` is the ORIGINAL array index and stays that way: it is what every qty
  // edit and delete writes through, so re-indexing here would point each edit at the wrong element.
  // `firstKit` marks the boundary card, which is pinned to column 1 so the kits start a fresh row.
  const groupedEls = (k) => {
    const rows = (zoneElements[k] || [])
      .map((el, idx) => ({ el, idx, isKit: elIsKit(el) }))
      .sort((a, b) => (a.isKit ? 1 : 0) - (b.isKit ? 1 : 0));
    const first = rows.findIndex((r) => r.isKit);
    return rows.map((r, i) => ({ ...r, firstKit: i === first }));
  };

  // Demand for the event date, derived once. The header chip and the date banner's tint both read
  // it, so they cannot drift apart. isLow is deliberately absent: a client should never be told the
  // date is quiet.
  // BUG-8. THE ACTIVE FUNCTION'S date, not the deal's. `clientDate` only ever holds Function 1's
  // date, so on a multi-function event everything below was describing Function 1 while you were
  // looking at Function 2 — the sidebar's date line, and these demand warnings (Saya day,
  // competition day, other bookings) which are date-specific and were therefore warning about the
  // wrong day entirely.
  // activeFnMeta.date is fully reactive and already falls back to clientDate for Function 1, so this
  // is correct for every function. Same `activeFnMeta?.date || clientDate` form the shortfall lookup
  // in this file already uses. Derived once here so the three places that need it cannot drift apart
  // again — which is exactly how the sidebar ended up with the right venue and the wrong date on
  // adjacent lines.
  // Pricing was never affected: collectAllFunctionData resolves per-function dates independently,
  // which is why the money was right while the panel lied about which day it was for.
  const fnDate = activeFnMeta?.date || clientDate;
  // Units of each pillar/beam size other (non-cancelled, sold) events already hold on this exact
  // date — the Smart dim tip (TrussCard, below) nets this off the raw IMS catalog count so it never
  // recommends a size that's actually spoken for elsewhere, and an "already clean" catalog match
  // that's fully booked out on this date still surfaces as a real shortage instead of going quiet.
  // The IMS Mandi flowers for the picker and "+ Add element": the live list first (loaded on its own, StudioApp studioMandi), then the
  // floral load's, then Deal Check's copy - Deal Check's could be an empty list from a failed read and hid a good one (owner report
  // 2026-11-26: the flowers picker "not loading" for many).
  const liveMandiCatalogue = (studioMandi?.list?.length ? studioMandi.list : null)
    || (studioFloralData?.mandiCatalogue?.length ? studioFloralData.mandiCatalogue : null)
    || dealCheckData?.mandiCatalogue || [];
  // studioFloralData.trussAlloc is the SAME per-date pool IMS's own Planning dashboards and
  // StudioApp's markSold pre-sale check (scanTrussStockShortage) already read — nothing new fetched.
  const trussReserved = useMemo(
    () => reservedTrussStockOnDate(liveAllocDateEntry(studioFloralData?.trussAlloc?.[fnDate], cancelledEoIds), { excludeClientId: activeClientId, trussInv: structRates?.trussInv }),
    [studioFloralData?.trussAlloc, fnDate, activeClientId, structRates?.trussInv, cancelledEoIds]
  );
  const stockDateLabel = fnDate ? new Date(fnDate + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short" }) : "";
  // The ACTIVE function's venue for every price on this page. `venue` is function 1's: passing it
  // (or no venue at all, for the structure discount) priced a later function's items and truss /
  // platform at function 1's venue — so Build could quote a different figure from Summary, the
  // cost sheet and the Total Estimate, which all use each function's own venue.
  const aVenue = activeFnMeta?.venue || venue;
  const dateDemand = (() => {
    if (!fnDate) return null;
    // Saya-ness comes from the same IMS Calendar category as the date badge beside it (King's = the
    // heavy Saya day). The old Studio-only dateTypes list (ambria-datetypes-v1) has no editor any more
    // and still called 21 Nov 2026 a Saya day while the badge said Perfect - so the panel showed
    // "Perfect date" and "High demand / Saya Day" together. It is only the fallback now, when no
    // datePricing has loaded.
    const dp = sharedFloralSettings?.datePricing;
    const dt = dp ? (resolveDateCategory(fnDate, { datePricing: dp }) === "heavy_saya" ? "saya" : null) : dateTypes[fnDate];
    const booked = clientLedger.filter(c => c.eventDate === fnDate && c.status === "booked").length;
    const ongoing = clientLedger.filter(c => c.eventDate === fnDate && c.status === "ongoing" && c.id !== activeClientId).length;
    const isHigh = booked >= 2 || dt === "saya";
    return { dt, booked, ongoing, isHigh, isMod: !isHigh && booked === 1 };
  })();
  // ═══ SECONDARY TEXT COLOUR ═══
  // The theme's `textS` is #8b8fa3 — a pale lavender-grey measuring ~3.1:1 on the light card,
  // below WCAG AA. It's what made disabled zone names ("Stage", "Centre Lounge") look washed out.
  // Shadowing it here upgrades all 125 call sites on this page at once, with no churn: every
  // `color: textS` below now resolves to the AA-contrast value. `textSRaw` keeps the original
  // available should anything ever need the lighter tone. Defined this early (moved up from much
  // further down the file) because railTab, just below, is the first of many call sites.
  const textS = isDark ? "#A6ADC0" : "#5A6076";   // 6.4:1 on white
  // The scroll-to-zone effect that lived here is gone with its only caller. It was local to this
  // file and nothing else referenced it, so it was dead once Details stopped scrolling.
  const toggleZoneCollapse = (k, anchorEl) => {
    if (anchorEl?.getBoundingClientRect) {
      if (detailsAnchor.current?.off) detailsAnchor.current.off();
      // `moved` flips if the person scrolls / touches / types between this click and the commit (a transition, so that gap can be
      // 100ms+): then the pin below must not snap the header back. Wheel / touch / key only - the browser's own scroll anchoring
      // does not fire them.
      const a = { el: anchorEl, top: anchorEl.getBoundingClientRect().top, moved: false, off: null };
      const mark = () => { a.moved = true; };
      const evs = ["wheel", "touchstart", "keydown"];
      evs.forEach((e) => window.addEventListener(e, mark, { passive: true, once: true }));
      a.off = () => evs.forEach((e) => window.removeEventListener(e, mark));
      detailsAnchor.current = a;
    }
    // Expanding used to scroll the page to the zone. The zone header you just clicked is already
    // where you are looking, so the jump moved you away from it rather than towards it — it read
    // as the page navigating somewhere. Details now just opens in place.
    // Owner ask: one click should open (or close) Details on every ACTIVE zone, not just this
    // one — comparing costs across a dozen zones meant clicking "Details" a dozen times for the
    // same thing every time. The clicked zone's own NEXT state (open vs closed) is what every
    // other active zone adopts too; an OFF zone is left alone since it has no details to show.
    const allKeys = [...zoneKeys, ...customZones.map((cz) => cz.id)];
    // A transition: the whole page re-renders for this (every zone opens or shuts), and the 2026-12-22 recording showed ~100ms of
    // frozen frames between the click and the motion starting. As a transition React renders it in slices, the click stays
    // responsive and the animation starts the moment the new tree is ready, instead of the main thread being held for it.
    startTransition(() => {
      setZoneCollapsed((p) => {
        // Worked out from the state the update is applied to, not the one rendered at click time: with the commit a few
        // frames behind (this is a transition), a quick second click must see the first one's result and toggle back.
        const nextOpen = p[k] === false;   // the stored flag is "collapsed": an expanded zone (false) is about to become collapsed (true)
        const next = { ...p };
        allKeys.forEach((zk) => { if (enabledEls[zk]) next[zk] = nextOpen; });
        return next;
      });
    });
  };
  // Which of the four zone sections is open, per zone. Undefined = none, so a zone body starts
  // as four tiles and nothing else. The element card's collapse reads this too, so the tile and
  // the card header can never disagree about whether the list is showing.
  const [zoneSection, setZoneSection] = useState({});
  // A transition, like Details above: opening a tile mounts a big panel and re-renders the page, which froze ~100ms (2-3 frames)
  // before the panel began to move. Rendered in slices instead, the page stays live and the motion starts when the tree is ready.
  const openZoneSection = (k, id) => startTransition(() => setZoneSection((p) => ({ ...p, [k]: p[k] === id ? undefined : id })));
  const isElCardOpen = (k) => zoneSection[k] === "elements";
  const toggleElCard = (k) => openZoneSection(k, "elements");
  // A folded rail: a 38px strip on its own edge that brings the panel back. The label reads
  // vertically so the strip stays narrow.
  const railTab = (side, label, icon) => (
    <div className={`rail-tab rail-tab-${side}${side==="left"?" bd-tab-in":""}`} role="button" tabIndex={0} aria-label={`Show ${label}`} onClick={()=>(side==="left"?setLeftRailOpen:setRightRailOpen)(true)} title={`Show ${label}`}
      onKeyDown={e=>{ if(e.key==="Enter"||e.key===" "){ e.preventDefault(); e.currentTarget.click(); } }}
      style={{width:38,flexShrink:0,position:"sticky",top:70,alignSelf:"flex-start",cursor:"pointer",
        display:"flex",flexDirection:"column",alignItems:"center",gap:10,padding:"12px 0 14px",
        borderRadius:10,border:`1px solid ${border}`,background:cardBg}}>
      <span style={{display:"flex",color:accent}}>{icon}</span>
      <span style={{writingMode:"vertical-rl",textOrientation:"mixed",fontSize:9.5,fontWeight:700,
        letterSpacing:1,textTransform:"uppercase",color:textS,whiteSpace:"nowrap"}}>{label}</span>
      <span style={{display:"flex",color:textS,transform:side==="left"?"rotate(-90deg)":"rotate(90deg)"}}><IconChevron size={11}/></span>
    </div>
  );
  // Jump to the foot of the page, where "Summary →" is (owner ask 2026-11-26): a long build meant a long scroll to get there.
  const jumpToBottom = () => {
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const el = document.getElementById("build-bottom-nav");
    if (el) el.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "end" });
    else window.scrollTo({ top: document.documentElement.scrollHeight, behavior: reduce ? "auto" : "smooth" });
  };
  const jumpToBottomBtn = (wide) => (
    <button type="button" onClick={jumpToBottom} title="Scroll down to Summary" aria-label="Scroll down to Summary"
      style={{width:wide?"100%":38,height:38,marginTop:wide?8:0,display:"flex",alignItems:"center",justifyContent:"center",
        padding:0,borderRadius:10,border:`1px solid ${border}`,background:cardBg,color:accent,cursor:"pointer",fontFamily:"inherit"}}>
      <svg width="16" height="16" viewBox="0 0 14 14" fill="none" aria-hidden="true"><path d="M7 2.5v8.5M3 7.5 7 11.5l4-4" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"/></svg>
    </button>
  );
  // Sub-label under each tile's title. Read straight off zoneConfig — no cost maths here, so it
  // cannot drift from the figures inside the panels.
  // The existing printed walls (IMS Fabric › Printed Walls) sitting in a zone's element list — picked from the Print section's
  // "Existing Printed Walls" button. Listed there, and their money is on the Print tile.
  const printedWallsOf = (k) => (zoneElements[k] || []).map((el, idx) => ({ el, idx, it: el.invId ? (imsInventory || []).find(i => i.id === el.invId) : null }))
    .filter(w => w.it && /fabric/i.test(String(w.it.cat || w.it.category || "")) && /printed wall/i.test(String(w.it.subCat || w.it.subcategory || "")));
  // The function's flat small-print charge sits in the Print cost of the zone that carries it (lib/studio/truckPrint.js printFlatForZone), added after the
  // guest-price scaling like every other total that reads the zone's struct figures (StudioApp's withPrintFlat) - tile, zone header and zone total all agree.
  // isZoneWaived: a PREDICATE over every zone, not just `k`'s own flag — the ₹400 small-print charge
  // is per-FUNCTION, carried by whichever switched-on zone has the first small print
  // (firstSmallPrint/printFlatForZone, truckPrint.js). A boolean for only this zone used to drop the
  // charge entirely when the carrying zone happened to be Repeat/Fixed-Venue waived, instead of
  // letting it fall to the next eligible zone (owner correction, 2026-11-13).
  const isPrintZoneWaived = (zk2) => !!structDiscountFor(zoneConfig[zk2], aVenue)?.print;
  const withPrintFlat = (sc, k) => {
    const flat = sc ? printFlatForZone(zoneConfig, enabledEls, imsPrintMaterialsPriced, k, isPrintZoneWaived) : 0;
    return flat > 0 ? { ...sc, print: (sc.print || 0) + flat, total: (sc.total || 0) + flat, printFlat: flat } : sc;
  };
  const zoneSectionSub = (k, id) => {
    const zc = zoneConfig[k] || {}, zm = zoneMeta[k] || {}, d = zc.dims || {}, fd = zc.floorDims || {};
    if (id === "elements") {
      const els = zoneElements[k] || [], n = els.length;
      if (!n) return "No items yet";
      // Anything short or out of stock on this date is said on the tile itself, in red like a short carpet - so it shows without opening the card.
      // The same signal the element card's own "⚠ short" badge reads: the price check's stock warning (and a kit part short on the date).
      const pool = crossFnPool();
      const shortN = els.reduce((a, el, idx) => {
        if (!el?.invId) return a;
        // Short only when the live stock check says so - the same rule as the card's own "⚠ short" badge. A held "asked for more"
        // (wantedQty) on its own was counted too, so a tile kept saying short after the item was swapped for one with stock.
        let warned = false;
        try { const pi = getElPrice(el, zoneConfig[k], { checkAvailability: true, zoneKey: k, elIdx: idx, crossFnReusePool: pool }, aVenue); warned = !!pi?.warning && !pi?.madeToOrder; } catch { /* price check failed: not counted */ }
        // a kit with a part short on the date counts too (kitPartShorts, StudioApp.jsx)
        if (!warned && kitPartShorts) { try { warned = kitPartShorts(el, { zoneKey: k, elIdx: idx }).some((p) => !p.canMake); } catch { /* not counted */ } }
        return a + (warned ? 1 : 0);
      }, 0);
      // Catalogue-deleted elements (migration 059) — an inventory item/kit part or flower recipe
      // since deleted from IMS still prices at its last known rate, but is said on the tile too,
      // same "shows without opening the card" reasoning as shortN above. Counts patternId elements
      // too (a pure-recipe element has no stock to be short on, but its recipe can be the deleted thing).
      const deletedN = els.reduce((a, el, idx) => {
        if (!el?.invId && !el?.patternId) return a;
        try {
          const pi = getElPrice(el, zoneConfig[k], { checkAvailability: true, zoneKey: k, elIdx: idx, crossFnReusePool: pool }, aVenue);
          return a + (pi?.catalogueDeleted ? 1 : 0);
        } catch { return a; /* price check failed: not counted */ }
      }, 0);
      // Overlays and cushion covers (also as parts of a kit) with no alternative designs named: said on the tile too, in red, so it shows without opening the card.
      const prefN = els.reduce((a, el) => {
        if (!el?.invId) return a;
        const it = (imsInventory || []).find(i => i.id === el.invId);
        if (!it) return a;
        if (itemTakesChoices(it)) return a + (elementChoices(el).length < ELEMENT_PREF_MAX ? 1 : 0);
        const parts = Array.isArray(el.kitOverrides) ? el.kitOverrides : (Array.isArray(it.subItems) ? it.subItems : []);
        return a + parts.filter(pt => { const pi = pt?.itemId ? (imsInventory || []).find(i => i.id === pt.itemId) : null; return pi && itemTakesChoices(pi) && partChoices(pt).length < ELEMENT_PREF_MAX; }).length;
      }, 0);
      return `${n} item${n === 1 ? "" : "s"}${shortN ? ` · ⚠ ${shortN} short` : ""}${deletedN ? ` · ⚠ ${deletedN} deleted` : ""}${prefN ? ` · ⚠ ${prefN > 1 ? `${prefN} ` : ""}${prefN > 1 ? `need ${ELEMENT_PREF_MAX} preferences` : `Pick ${ELEMENT_PREF_MAX} preferences`}` : ""}`;
    }
    // Empty rather than "Not set" — the tile already reads as untouched, and the words added a
    // line of noise to every zone on first open. sectionTile skips the sub-label row when blank.
    // "· masking" only when masking is actually on — mkT (the material) stays set after the toggle is
    // switched off, so keying on it labelled zones "masking" that bill none.
    if (id === "truss") return (d.W || d.L) ? `${d.W || "–"} × ${d.L || "–"} ft${zc.mkOn && zc.mkT ? " · masking" : ""}` : "";
    // floorDims keys are W/L — `fd.D` never existed, so the depth always rendered as "–".
    if (id === "platform") {
      // The tile says the carpet state up front, so a floor with no carpet, or one whose carpet runs
      // short, is visible without opening the section. "⚠" marks it for red in sectionTile.
      const size = (fd.W || fd.L) ? `${fd.W || "–"} × ${fd.L || "–"} ft` : "";
      // a FOC floor (lib/studio/foc.js) has its carpet already down - nothing to pick, no warning
      const allRows = [zc, ...(zc.extraPlatformRows || [])];
      const rows = allRows.filter(r => !isPlatformFoc(r));
      if (!rows.length) return size ? `${size} · FOC` : "FOC";
      const short = allRows.reduce((a, r, ri) => a + (isPlatformFoc(r) ? 0 : carpetShortOf(k, ri)), 0);
      if (short > 0) return `⚠ Carpet short ${Math.round(short)} sqft`;
      const anySize = rows.some(r => (Number(r?.floorDims?.L) || 0) > 0 && (Number(r?.floorDims?.W) || 0) > 0);
      const allOff = rows.every(r => r?.cpT === CARPET_OFF);
      const picked = rows.filter(r => r?.cpT !== CARPET_OFF && r?.cpInvName).map(r => r.cpInvName);
      // A zone with no floor size needs no carpet — say nothing about carpet there.
      if (!anySize) return size;
      if (allOff) return size;
      // Carpet New is bought fresh — no stock carpet to pick (a photo is attached instead).
      const needsPick = (r) => r?.cpT !== CARPET_OFF && !r?.cpInvId && carpetTakesStockPick(carpetPricingFor(r?.cpT, imsCarpetMaterialsPriced)?.label);
      if (anySize && rows.some(needsPick)) return `${size || "Floor"} · carpet not picked`;
      // a stock carpet is picked but fewer than all 3 are ranked (owner ask 2026-12-03: 3 preferences, har jagah)
      if (anySize && rows.some(r => r?.cpT !== CARPET_OFF && r?.cpInvId && carpetTakesStockPick(carpetPricingFor(r?.cpT, imsCarpetMaterialsPriced)?.label) && prefsOf(r).length < CARPET_PREF_MAX)) return `${size || "Floor"} · ⚠ Pick ${CARPET_PREF_MAX} preferences`;
      // No stock carpet to name (Acrylic, Flex, New…): name the material picked, so the closed tile says what is down
      // (RC-83 - it read only the size, next to a card that clearly had Acrylic chosen). imsCarpetMaterialsPriced
      // (migration 059) so a since-deleted carpet still resolves its last known label here instead of blank.
      const matRow = rows.find(r => r?.cpT && r.cpT !== CARPET_OFF);
      const matLabel = matRow ? carpetPricingFor(matRow.cpT, imsCarpetMaterialsPriced)?.label : "";
      return [size, picked[0] ? `📦 ${picked[0]}` : (matLabel ? `carpet: ${matLabel}` : "")].filter(Boolean).join(" · ");
    }
    const n = (zc.prints || []).length, w = printedWallsOf(k).length;
    return [n ? `${n} print${n === 1 ? "" : "s"}` : "", w ? `${w} existing wall${w === 1 ? "" : "s"}` : ""].filter(Boolean).join(" · ") || "None";
  };
  // What this section actually costs — same calc functions the zone header/live total already use,
  // so a tile can never show a number the rest of the page disagrees with. Truss's tile absorbs
  // arches/pillars/glass too (structural extras with no tile of their own); Platform's absorbs
  // carpet (bundled with the floor it sits on) — between the two, every rupee calcStructCost
  // produces lands on exactly one tile.
  // A fresh Map per call, never a single shared one — see activeCrossFnReuseQty's own comment in
  // StudioApp.jsx (ctx) for why: getElPriceFromInventory draws this pool DOWN as each element claims
  // its share, and several unrelated call sites below (sectionCost, elCardSummary, zoneTotal, every
  // per-card getElPrice) all price the SAME elements within one render — sharing one Map instance
  // across them would have the first caller silently exhaust it for the rest.
  const crossFnPool = () => activeCrossFnReuseQty ? new Map(Object.entries(activeCrossFnReuseQty)) : null;
  const isRepeat = (k) => !!(zoneConfig[k] && zoneConfig[k].repeat);
  // ♻ Repeat needs a setup standing at this venue just before this function (activeRepeatBacked - an earlier function of this
  // deal here, or another event here the same or previous day). With none, IMS loads everything new, so Repeat can't be switched
  // on and an existing one is priced as Fresh (StudioApp repeatUnbackedFns; owner report 2026-12-17, PANKAJ MALHAN). Switching
  // it OFF is always allowed.
  const REPEAT_BLOCKED_MSG = "♻ Repeat isn't possible here - nothing is set up at this venue just before this function (no earlier function of this deal here, no other event here the same or previous day). Ops will load it new, so it stays Fresh.";
  const repeatBlocked = () => { if (activeRepeatBacked) return false; showMsg?.(REPEAT_BLOCKED_MSG, "red"); return true; };
  // The zone config Build's own cost previews price with - Repeat read as Fresh when nothing stands before this function.
  const pxZc = (zc) => (activeRepeatBacked ? zc : repeatOffZc(zc));
  const toggleRepeat = (k) => { if (!isRepeat(k) && repeatBlocked()) return; setZoneConfig(p => ({ ...p, [k]: { ...(p[k] || {}), repeat: !(p[k] && p[k].repeat) } })); };
  // Everything on zone k back to Fresh: the zone toggle, each category chip, and any element's own Repeat chip.
  const clearZoneRepeat = (k) => {
    setZoneConfig(p => ({ ...p, [k]: repeatOffZc(p[k] || {}) }));
    setZoneElements(p => (Array.isArray(p[k]) && p[k].some(e => repeatOffEl(e) !== e) ? { ...p, [k]: p[k].map(repeatOffEl) } : p));
  };
  // Per-chip override (Elements/Truss & Masking/Platform/Print — the same `cat` ids ZONE_SECTIONS
  // uses). Deliberately does NOT touch the zone-wide `repeat` toggle above — that stays the shared
  // default every category falls back to (repeatCatFor) until a chip is individually flipped away
  // from it, and flipping the zone toggle later must not silently wipe an earlier per-chip choice.
  const isRepeatCat = (k, cat) => repeatCatFor(zoneConfig[k], cat);
  // A Flowers card (el.flowerPick, pricing.mandiElUnitPrice): idx null adds one to zone k, a number swaps that card's flower.
  // A flower with several colours opens its variant picker next, as Jaimala's card does.
  const placeFlowerPick = (k, idx, m) => {
    const variants = Array.isArray(m?.colorVariants) ? m.colorVariants : [];
    const vId = variants.length === 1 ? variants[0].variantId : "";
    const elems = [...(zoneElements[k] || [])];
    let at = idx;
    if (idx == null) {
      elems.push({ name: m.name, qty: 1, unit: m.unit || "bundle", size: "", mandiId: m.id, mandiVariantId: vId, flowerPick: true, ...(isRepeatCat(k, "elements") ? { repeatOverride: false } : {}) });
      at = elems.length - 1;
    } else {
      if (!elems[idx]) return;
      const unit = m.unit || "bundle";
      // a different unit (bundle -> kg …) starts again at 1: "5 bundles" must not become "5 kg" unseen
      const qty = String(elems[idx].unit || "") === unit ? elems[idx].qty : 1;
      elems[idx] = { ...elems[idx], name: m.name, unit, qty, mandiId: m.id, mandiVariantId: vId, flowerPick: true };
    }
    setZoneElements((p) => ({ ...p, [k]: elems }));
    if (variants.length > 1) setMandiVariantPicker({ k, idx: at, mandiId: m.id });
  };
  const toggleRepeatCat = (k, cat) => (!isRepeatCat(k, cat) && repeatBlocked()) ? undefined : setZoneConfig(p => ({ ...p, [k]: { ...(p[k] || {}), repeatCats: { ...(p[k]?.repeatCats), [cat]: !isRepeatCat(k, cat) } } }));
  // ── ONE CARPET ACROSS THE FUNCTION ──
  // Every carpeted floor of this function in zone order (row 0 = the zone's own floor, then its
  // extra platforms), with its sqft. "Save to all" in the carpet picker puts one carpet on all of
  // them; the stock is handed out in this order, so the floor where it runs out — and every one
  // after — is marked short (a red line on its Carpet control in the Platform card).
  const carpetFloors = (withEmpty = false) => {
    // Top to bottom, exactly as the zones sit on the page (orderedZoneKeys — dragged order first,
    // then the admin Zone-Types order). Read at call time: it is declared further down this component.
    const out = [];
    orderedZoneKeys.filter(k => enabledEls[k] && zoneConfig?.[k]).forEach(k => {
      const z = zoneConfig[k];
      [z, ...(z.extraPlatformRows || [])].forEach((r, ri) => {
        if (!r || r.cpT === CARPET_OFF || isPlatformFoc(r)) return; // a FOC floor's carpet is already down
        const fdz = r.floorDims || {};
        const area = floorSqftOf(r);
        // withEmpty ("Save to all"): also floors with a carpet set but no size yet — they take no
        // stock, but should carry the carpet once their size is typed in.
        if (area > 0 || (withEmpty && r.cpT)) out.push({ k, ri, r, area });
      });
    });
    return out;
  };
  // Worked out on first use each render (not here): carpetFloors reads orderedZoneKeys, which is
  // declared below, and the cards that call carpetShortOf render after it.
  let carpetShortCache = null;
  // The reuse map is the same for every zone card on one render, so it is worked out once per render, on first use.
  let carpetReuseCache = null;
  const carpetReuseNow = () => (carpetReuseCache ||= (carpetReuseHere ? carpetReuseHere() : {}));
  const carpetShortMapOf = () => {
    if (carpetShortCache) return carpetShortCache;
    // each floor takes its best preference that still has room (lib/studio/carpetPrefs); short only when none does
    carpetShortCache = assignCarpets(carpetFloors().map(({ k, ri, r, area }) => ({ key: `${k}|${ri}`, area, prefs: prefsOf(r) }))).short;
    return carpetShortCache;
  };
  const carpetShortOf = (k, ri) => carpetShortMapOf()[`${k}|${ri}`] || 0;
  // Sqft of a floor's picked carpet still free for IT: the free stock recorded at pick time minus
  // what every OTHER floor using that same carpet already takes. null when nothing is picked.
  const carpetRemainingOf = (k, ri) => {
    const row = ri === 0 ? zoneConfig?.[k] : (zoneConfig?.[k]?.extraPlatformRows || [])[ri - 1];
    const mine = prefsOf(row);
    if (!mine.length) return null;
    const key = `${k}|${ri}`;
    const floors = [...carpetFloors().filter(f => !(f.k === k && f.ri === ri)).map(f => ({ key: `${f.k}|${f.ri}`, area: f.area, prefs: prefsOf(f.r) })), { key, area: 0, prefs: mine }];
    return carpetRemainingFor(floors, key);
  };
  // fromK/fromRi: the floor the picker was opened from — always gets the carpet, even with no size.
  const applyCarpetToAll = (picks, fromK, fromRi) => {
    const list = (Array.isArray(picks) ? picks : []).filter(p => p?.id).map(p => ({ id: p.id, name: p.name || "", free: Number(p.free) || 0 }));
    if (!list.length) return;
    // the floors are worked out from `prev` inside the write (lib/studio/carpetPrefs applyCarpetPrefsToAll), not from the zoneConfig
    // this picker was opened with - a floor sized after it opened was being skipped (owner report 2026-12-03)
    const zoneKeys = orderedZoneKeys.slice();
    const enabled = { ...enabledEls };
    const takesStockPick = (r) => carpetTakesStockPick(carpetPricingFor(r.cpT, imsCarpetMaterialsPriced)?.label);
    setActiveZones([]);
    setZoneConfig(prev => applyCarpetPrefsToAll(prev, { zoneKeys, enabled, picks: list, from: fromK != null ? { k: fromK, ri: fromRi || 0 } : null, takesStockPick, carpetOff: CARPET_OFF }));
  };
  // The Truss, Platform and Print tiles of one zone all read the SAME structure cost, and every zone draws its four tiles on
  // every render: it was priced three times per zone per render (the Details toggle opens every zone at once). Priced once per
  // zone per render instead - the inputs cannot change inside one render, so each tile gets the identical object it got before
  // (read-only: the tiles only read its fields).
  const structCostOfRender = new Map();
  const sectionCost = (k, id) => {
    if (!showCosts) return 0;
    if (id === "elements") return calcElsCost(zoneElements[k], true, zoneConfig[k], {checkAvailability:true, crossFnReusePool: crossFnPool(), zoneKey: k}, aVenue);
    let sc = structCostOfRender.get(k);
    if (sc === undefined) {
      sc = zoneConfig[k] ? withPrintFlat(scaleStruct(calcStructCost(k, pxZc(zoneConfig[k]), structRates, structDiscountFor(zoneConfig[k], aVenue))), k) : null;
      structCostOfRender.set(k, sc);
    }
    // the platform's own Liza is in sc.fabric: it moves from the Truss & Masking tile to the Platform tile (owner ask 2026-12-16)
    const platLiza = sc ? platformLizaGuestPrice(zoneConfig[k], structRates, sc.fabric, guestPriceMultiplier, k) : 0;
    if (id === "truss") return sc ? sc.truss + sc.masking + sc.arches + sc.pillars + sc.glass + sc.fabric - platLiza : 0;
    if (id === "platform") return sc ? sc.platform + sc.carpet + platLiza : 0;
    // calcStructCost's own print total (same figure zoneTotal() folds in below) plus the existing printed walls, each priced as its own
    // row in the Print list (those walls are ordinary elements, so zoneTotal already counts them once — this is only the tile's figure).
    const walls = printedWallsOf(k).reduce((a, w) => a + (getElPrice(w.el, zoneConfig[k], { checkAvailability: true, zoneKey: k, elIdx: w.idx }, aVenue)?.lineCost || 0), 0);
    return (sc ? sc.print : 0) + walls;
  };
  const sectionTile = (k, sec) => {
    const on = zoneSection[k] === sec.id;
    const sub = zoneSectionSub(k, sec.id);
    const cost = sectionCost(k, sec.id);
    const catRepeat = isRepeatCat(k, sec.id);
    // Liza/Masking/Curtain drape fabric is folded into this chip's own total above (sectionCost's
    // sc.fabric) — this just flags when New (premium) fabric was picked for this truss, so the
    // higher number has an obvious reason instead of looking like an unexplained jump.
    // No applyDiscount arg needed — fabricNew is set before calcStructCost's discount step runs, so
    // it's unaffected either way, and omitting it here avoids referencing structDiscountFor (defined
    // further down this component) before its own declaration.
    const fabricNew = sec.id === "truss" && zoneConfig[k] ? calcStructCost(k, zoneConfig[k], structRates).fabricNew : false;
    return <div key={sec.id} className="sec-tile" data-on={on?"1":"0"} onClick={()=>openZoneSection(k,sec.id)}
      style={{display:"flex",alignItems:"center",gap:9,padding:"11px 12px",borderRadius:10,cursor:"pointer",
        border:`1px solid ${on?accent:border}`,background:on?`${accent}12`:cardBg}}>
      <span style={{display:"flex",flexShrink:0,color:on?accent:textS}}><sec.Icon size={16}/></span>
      <div style={{flex:1,minWidth:0}}>
        <div style={{fontSize:12.5,fontWeight:700,color:on?accent:textP}}>{sec.label}</div>
        {/* Red for a carpet problem on the Platform tile: short, none selected, or not picked. */}
        {sub&&(()=>{const warn=(sec.id==="platform"&&/^⚠|No carpet|carpet not picked|Not selected preference/.test(String(sub)))||(sec.id==="elements"&&/⚠/.test(String(sub)));return <div style={{fontSize:10.5,color:warn?"#EF4444":textS,fontWeight:warn?700:undefined,marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sub}</div>;})()}
      </div>
      {/* Per-chip Repeat override — defaults to the zone's own ✨Fresh/♻️Repeat toggle (repeatCatFor)
          until flipped here specifically for this one category. Icon-only: the tile is already
          dense (icon, label, cost, chevron), and the same glyph/colour pairing the zone-level chip
          uses (IconRepeat/IconSparkle, emerald when Repeat) carries the meaning without a label. */}
      <span onClick={e=>{e.stopPropagation();toggleRepeatCat(k,sec.id);}}
        title={`${sec.label}: ${catRepeat?"reusing an existing setup — discounted":"new build this time — full price"}. Click to ${catRepeat?"mark Fresh":"mark Repeat"} for just this one.`}
        style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:22,height:22,borderRadius:7,flexShrink:0,color:catRepeat?"#059669":textS,background:catRepeat?"#05966918":"transparent"}}>
        {catRepeat?<IconRepeat size={12}/>:<IconSparkle size={12}/>}
      </span>
      {fabricNew && <span title="New (premium) drape fabric selected for this truss — billed at the New-stock rental rate, included in the amount shown." style={{fontSize:10,flexShrink:0}}>🧵✨</span>}
      {cost>0&&<div style={{fontSize:11.5,fontWeight:700,color:on?accent:textP,flexShrink:0}}>{fmt(cost)}</div>}
      <span style={{display:"flex",flexShrink:0,color:on?accent:textS,transform:on?"rotate(180deg)":"none",transition:"transform .18s ease"}}><IconChevron size={12}/></span>
    </div>;
  };
  // Ratio / 100% share one selected-state. `border` is never "none": an inactive pill has to
  // look clickable. Active is a tint, not a solid fill — these sit inside a dense row.
  const floralPill = (on) => ({
    padding: "2px 8px", borderRadius: 999, cursor: "pointer", fontSize: 11, fontWeight: on ? 700 : 500,
    border: `1px solid ${on ? "#EC4899" : border}`,
    background: on ? (isDark ? "rgba(236,72,153,0.22)" : "rgba(236,72,153,0.12)") : "transparent",
    color: on ? (isDark ? "#F9A8D4" : "#BE185D") : textS,
    transition: "all 0.15s",
  });
  // Shown in the header while collapsed, so a closed card still says what is inside it.
  const elCardSummary = (k) => {
    const els = zoneElements[k] || [];
    if (!els.length) return null;
    const total = showCosts ? calcElsCost(els, true, zoneConfig[k], {checkAvailability:true, crossFnReusePool: crossFnPool(), zoneKey: k}, aVenue) : 0;
    return <span style={{fontSize:10.5,fontWeight:600,color:textS,display:"inline-flex",alignItems:"center",gap:6,marginLeft:2}}>
      <span>{els.length} item{els.length === 1 ? "" : "s"}</span>
      {showCosts && total > 0 && <span style={{color:textP,fontWeight:700}}>{fmt(total)}</span>}
    </span>;
  };
  // Per-zone photo-strip scroll containers, keyed by zone key — lets us scroll a strip back to
  // the start after picking a photo (it gets pinned to the front, but the scroll position doesn't
  // otherwise follow it there).
  const stripRefs = useRef({});

  const getLibPhotosForZone = ctx.getLibPhotosForZone;
  // ═══ Zone-photo filter pills — shared style + venue-type-aware venue list ═══

  // One definition of "what does this zone cost" — lifted verbatim out of the zone header so the
  // header and the live-pricing tile share it and cannot drift apart. `{checkAvailability:true}`
  // matches StudioApp.jsx's totalCost() exactly (same call, same flag) — without it, a zone with an
  // item short in stock for this date priced HIGHER here (full rate) than in the Décor grand total
  // (shortfall-adjusted), so "By zone" + "Zones subtotal" quietly failed to add up to the number
  // above them. Same reasoning as calcFunctionCost's — this is what makes Build's own totals agree
  // with themselves, and with Summary/Deal Check's.
  const zoneTotal = (k) => calcElsCost(zoneElements[k],true,zoneConfig[k],{checkAvailability:true, crossFnReusePool: crossFnPool(), zoneKey: k},aVenue)+(zoneConfig[k]?withPrintFlat(scaleStruct(calcStructCost(k,pxZc(zoneConfig[k]),structRates,structDiscountFor(zoneConfig[k],aVenue))),k).total:0)+dcCustomItems.filter(c=>c.fnIdx===(activeFnIdx||0)&&c.zoneKey===k).reduce((acc,c)=>acc+(c.manualPrice||c.refPrice||0)*(Number(c.qty)||1),0);
  void textSRaw;

  // Photo-filter pill. Was 9px in a 2px-tall chip with `textS` (~3.1:1) when inactive — too small
  // to hit and too faint to read. One geometry, used by all 25 call sites on this page.
  // The filters now sit on the panel's ink rather than on the cream page, so they are asked for in
  // the DARK skin — exactly as Browse does it. makeFilterUI is already parameterised by isDark and
  // caches per (isDark, accent, textP), so this re-colours every pill, header, count chip and search
  // box WITHOUT touching a line of the filter markup below, and therefore without touching any
  // filter logic. Every one of these components is used only inside ZP_PANEL, which is what makes
  // the swap safe.
  // TWO sets, and they are not interchangeable. zpTextM/zpGold are read by zpPill and by the
  // per-zone filter popovers, which sit on the CREAM PAGE — dressing them for the dark panel makes
  // them near-invisible there. pTextM is the panel's own muted text, for the handful of labels
  // inside ZP_PANEL that don't come from the (already dark-skinned) filter kit.
  const zpTextM = textS;
  const zpGold  = isDark ? "#D9BE86" : "#8A6A2F";
  const pTextM  = "rgba(245,241,231,0.72)";
  const { Panel: FPanel, Section: FSection, Pill: FPill, SearchBox: FSearchBox, seeMorePill: fSeeMorePill, css: filterCSS } =
    makeFilterUI({ isDark: true, accent, textP: PANEL_INK, S: makeS(true) });
  // Panel-local tokens for the markup in THIS file that doesn't come from the kit — same values
  // Browse uses, so the two panels are one surface.
  const pBorder = "rgba(255,255,255,0.17)";
  const pCard   = "rgba(255,255,255,0.06)";
  const zpPill = (active) => ({ display: "inline-flex", alignItems: "center", padding: "4px 11px", borderRadius: 999, fontSize: 10.5, lineHeight: 1.4, cursor: "pointer", whiteSpace: "nowrap", transition: "all 0.15s", background: active ? accent : "transparent", color: active ? (isDark ? "#1a1a2e" : "#fff") : zpTextM, border: `1px solid ${active ? accent : border}`, fontWeight: active ? 600 : 500 });
  // Outdoor venues now carry a real `type` too (allVenueData merges both — see its own comment in
  // StudioApp.jsx), so they're run through the SAME type check as in-house venues instead of being
  // dumped into the Outdoor bucket unconditionally. An outside venue nobody has tagged still behaves
  // exactly as before (allVenueData falls back to "Outdoor" for anything untyped).
  const zpAllVenueNames = [...allInhouseVenues, ...(allOutdoorDB || []).map(v => v.name).filter(Boolean)];
  const zpIndoorVenues = zpAllVenueNames.filter(v => (allVenueData[v]?.type || "Outdoor") === "Indoor");
  const zpOutdoorVenues = zpAllVenueNames.filter(v => (allVenueData[v]?.type || "Outdoor") !== "Indoor");
  const zpWantIndoor = (zpFilters.venueType || []).includes("Indoor");
  const zpWantOutdoor = (zpFilters.venueType || []).some(v => v === "Outdoor" || v === "Semi-Outdoor");
  const zpVenueChoices = zpWantIndoor && !zpWantOutdoor ? zpIndoorVenues
    : zpWantOutdoor && !zpWantIndoor ? zpOutdoorVenues
    : Array.from(new Set([...zpIndoorVenues, ...zpOutdoorVenues]));
  // Ownership grouping (Inhouse/Outside) — the same Venue filter Browse has, layered on top of the
  // Indoor/Outdoor/Semi-Outdoor narrowing above. The two are unrelated axes: venueType describes the
  // function's physical setting (banquet vs lawn), this describes who owns the venue.
  const zpFilterVenuesByGroup = (list, group) => group === "inhouse" ? list.filter(v => allInhouseVenues.includes(v))
    : group === "outside" ? list.filter(v => !allInhouseVenues.includes(v))
    : list;
  // "Correct photo tags" modal target — { libId, zoneKey, name, tags } (Phase 1b: full-tag correction)
  // Whole-build shortcut for the per-zone 🔍 photo filter — zpFilters/zpToggleFilter are already
  // shared app-wide state (every zone's own filter button reads/writes the exact same values), so
  // this only needs its own open/close flag; setting a value here instantly narrows every zone's
  // photo picker too, without forcing every zone's own panel open at the same time.
  // Which photo-filter groups are expanded. All closed by default — dumping six groups at once
  // (Color palette alone has ~40 options) pushed the build itself off the screen.
  const [zpOpen, setZpOpen] = useState({});
  const zpToggleOpen = (k) => setZpOpen(p => ({ ...p, [k]: !p[k] }));
  const [correctPhoto, setCorrectPhoto] = useState(null);
  const [corrVenueGrp, setCorrVenueGrp] = useState(""); // build correction modal: inhouse|outside venue group
  const [gridZones, setGridZones] = useState({}); // per-zone: show the photo picker as a wrapping grid vs horizontal strip
  const [gridPriceSort, setGridPriceSort] = useState({}); // per-zone, grid view only: null | "asc" | "desc" — cycles on click
  // Zone photos this salesperson recently opened (lightbox) or picked, newest first, keyed like
  // favourites (eventId || src). They lead the grid under a "Recently viewed" heading and fill the
  // strip's four tiles. Per user, per browser (localStorage), same convention as Browse's recent
  // videos — unavailable storage just means an empty list.
  const RECENT_PHOTOS_MAX = 10;
  const RECENT_PHOTOS_KEY = `ambria-recent-photos:${authUser?.id || "anon"}`;
  const [recentPhotos, setRecentPhotos] = useState(() => {
    try { const v = JSON.parse(localStorage.getItem(RECENT_PHOTOS_KEY) || "[]"); return Array.isArray(v) ? v.slice(0, RECENT_PHOTOS_MAX) : []; } catch { return []; }
  });
  const markPhotoViewed = (ph) => {
    const id = ph && (ph.eventId || ph.src);
    if (!id) return;
    setRecentPhotos(p => {
      if (p[0] === id) return p;
      const next = [id, ...p.filter(x => x !== id)].slice(0, RECENT_PHOTOS_MAX);
      try { localStorage.setItem(RECENT_PHOTOS_KEY, JSON.stringify(next)); } catch { /* storage off — keep it in memory */ }
      return next;
    });
  };
  // Name for the "Other" entry in the Add Zone picker. Local, not in ctx: it is transient text that
  // only this panel reads, and it is cleared the moment the zone is added or the picker changes.
  const [newCzOtherName, setNewCzOtherName] = useState("");
  const [phPage, setPhPage] = useState({});   // per-zone page index for the photo picker

  // ═══ ZONE PHOTO GROUPING ═══ tick photos in a zone's strip to pin them to the front of that
  // zone for the current function. Kept apart from elSelectedPhoto: that is the ONE photo whose
  // elements price the zone, and overloading the same click to also mean "put this in the group"
  // would make every grouping tick re-price the build.
  // grpSel — { [zoneKey]: Set<libraryPhotoId> }, the TRUE current membership once grid mode is on for
  // a zone (pre-loaded from the saved group, see the grid-view toggle below), not just a pending
  // pick. Ticking/unticking IS the group now — no separate confirm. Lifted to StudioApp.jsx (ctx)
  // so it rides the per-function session snapshot/restore path and survives a reload — was local
  // `useState({})` here, which reset on every remount.
  const grpSelFor = (k) => grpSel[k] || EMPTY_SET;
  // ── WHICH TICKS THE USER ACTUALLY ASKED FOR ──
  // Opening the grid, and picking a photo to build with, both pre-tick that photo — a convenience, so
  // whatever is driving the zone does not have to be re-found and re-ticked. But both of those also
  // SAVED it, which quietly pinned the photo into the zone's permanent group. That is how a photo
  // retagged to another zone kept appearing here: group membership is not derived from tags, so once
  // pinned it stays, and nobody ever chose to pin it.
  // These ids are ticked but NOT persisted. An explicit toggle promotes an id out of this set — at
  // that point the user has said something about it — and only then can it reach the saved group.
  const [grpAuto, setGrpAuto] = useState({});   // { [zoneKey]: Set<libraryPhotoId> }
  // Photos just unticked in the grid, most recent first — { [zoneKey]: libraryPhotoId[] }. Once a
  // photo leaves the group it would otherwise fall back to wherever the automatic sort puts it,
  // often pages down, which reads as the photo having vanished. These sit right after the group
  // instead. Session-only on purpose: it's "what I was just looking at", not a saved order.
  const [grpUnticked, setGrpUnticked] = useState({});
  // The zone card the salesperson last clicked into — where the banner's Upload sends a photo.
  // It used to always target the FIRST switched-on zone, so uploading while working in Entry &
  // Passage quietly sent the photo to Stage (or whatever happened to be first).
  const [uploadZone, setUploadZone] = useState(null);
  // { [zoneKey]: "saving" | "saved" | "error" } — feedback for the auto-save below, since there's no
  // button press to feel like confirmation anymore.
  const [grpSaveStatus, setGrpSaveStatus] = useState({});
  const grpSaveTimers = useRef({});   // { [zoneKey]: timeoutId } — debounces rapid tick/untick clicks
  // Groups are stored per AREA name, which is the vocabulary photos are tagged with and that
  // getLibPhotosForZone reads back. A zone maps to one or more area names; write to the first,
  // since the read unions across all of them. An unmapped custom zone falls back to its label.
  const groupAreaFor = (srcType, label) => areaNamesFor(srcType)[0] || label || srcType;
  // Debounced auto-save — fires ~700ms after the last tick/untick in a zone, so a quick run of
  // clicks collapses into one network round trip instead of one per click. Always REPLACES the
  // zone's saved list with exactly what's ticked (not an add/remove delta): grid mode pre-loads
  // ticks from the saved group before any click can happen, so the tick set is always the full
  // intended membership, and unticking a previously-saved photo removes it the same way ticking a
  // new one adds it — one gesture, no separate "unpin" action.
  const scheduleGroupSave = (zoneKey, srcType, label, idsSet) => {
    if (grpSaveTimers.current[zoneKey]) clearTimeout(grpSaveTimers.current[zoneKey]);
    grpSaveTimers.current[zoneKey] = setTimeout(async () => {
      const area = groupAreaFor(srcType, label);
      if (!area || !writeZoneGroup) return;
      setGrpSaveStatus(p => ({ ...p, [zoneKey]: "saving" }));
      try {
        await writeZoneGroup(area, groupFn, [...idsSet]);
        setGrpSaveStatus(p => ({ ...p, [zoneKey]: "saved" }));
        setPhPage(p => ({ ...p, [zoneKey]: 0 }));   // the order just changed — jump the pager back to page 1
      } catch (e) {
        setGrpSaveStatus(p => ({ ...p, [zoneKey]: "error" }));
        showMsg("Couldn't save the group: " + (e.message || "unknown"), "red");
      }
    }, 700);
  };
  // An explicit tick or untick. This is the only path that may write, and the id stops being "auto"
  // the moment it is touched here — the user has now said something about it either way.
  const toggleGrpPick = (k, id, srcType, label) => {
    let promoted = grpAuto[k];
    if (promoted && promoted.has(id)) {
      promoted = new Set(promoted); promoted.delete(id);
      setGrpAuto(p => ({ ...p, [k]: promoted }));
    }
    const wasTicked = (grpSel[k] || EMPTY_SET).has(id);
    setGrpUnticked(p => {
      const rest = (p[k] || []).filter(x => x !== id);
      return { ...p, [k]: wasTicked ? [id, ...rest] : rest };
    });
    setGrpSel(prev => {
      const cur = new Set(prev[k] || []);
      cur.has(id) ? cur.delete(id) : cur.add(id);
      const auto = promoted;
      const toSave = (auto && auto.size) ? new Set([...cur].filter(x => !auto.has(x))) : cur;
      scheduleGroupSave(k, srcType, label, toSave);
      return { ...prev, [k]: cur };
    });
  };
  // Add-only, never removes — used when picking a photo for the actual build (not ticking the
  // checkbox) while grid mode is already open. It TICKS the photo so the grid reflects what the zone
  // is built from, but it no longer saves: choosing a photo to build with is not the same as asking
  // for it to be pinned into this zone forever, and conflating the two is what put a retagged photo
  // back in Centre Pieces. It joins grpAuto, so a later explicit tick elsewhere cannot carry it in.
  const ensureGrpPick = (k, id, srcType, label) => setGrpSel(prev => {   // eslint-disable-line no-unused-vars
    const cur = new Set(prev[k] || []);
    if (cur.has(id)) return prev;
    cur.add(id);
    setGrpAuto(p => { const a = new Set(p[k] || []); a.add(id); return { ...p, [k]: a }; });
    return { ...prev, [k]: cur };
  });
  // Leaving grid view used to wipe the tick set outright ("hide" = clear) — fine while grpSel was
  // ephemeral local state anyway, but now that it's lifted into the session snapshot specifically so
  // a salesperson's ticks survive a reload, clearing them the moment the grid closes defeated that
  // the very first time anyone toggled back to strip view. Now it only resets grpAuto (the
  // auto-vs-explicit bookkeeping, meaningless once you've stopped looking at this grid session) and
  // leaves the actual tick membership alone — reopening the grid picks up right where you left it.
  const hideGrpPick = (k) => { setGrpAuto(p => ({ ...p, [k]: new Set() })); };
  // Untick everything in this zone AND persist that — with the auto-save above, this empties the
  // saved group, same as unticking each photo individually would, just in one click.
  const clearGrpPick = (k, srcType, label) => setGrpSel(prev => {
    const was = [...(prev[k] || [])];
    if (was.length) setGrpUnticked(p => ({ ...p, [k]: [...was, ...(p[k] || []).filter(x => !was.includes(x))] }));
    scheduleGroupSave(k, srcType, label, new Set());
    setGrpAuto(p => ({ ...p, [k]: new Set() }));   // nothing is ticked, so nothing is auto either
    return { ...prev, [k]: new Set() };
  });
  // Both side rails fold away together, from the one control in the Photo filters header.
  // Each rail folds on its own. One flag meant hiding the filters to widen the build also took the
  // running total off screen — the one thing you want kept while you widen it.
  // Open on a desktop, closed once the panel becomes an OVERLAY — an overlay that is up before you
  // ask for it hides the build you came to work on. 900 has to match the stylesheet's overlay
  // threshold exactly; the reasoning for that number is written there, beside the arithmetic it
  // comes out of. Read once at mount: this is a starting position, not a binding — once you have
  // opened or closed it, that choice stands.
  const [leftRailOpen, setLeftRailOpenRaw] = useState(() => {
    try { return !window.matchMedia("(max-width: 900px)").matches; } catch { return true; }
  });
  // Where the build column's left edge sat the instant before the toggle. The layout changes in ONE frame (margin-left on
  // .bd-layout), so the layout effect below slides the column from there to its new place (FLIP) instead of letting it jump.
  const colLeftBefore = useRef(null);
  const setLeftRailOpen = useCallback((v) => {
    const c = typeof document !== "undefined" ? document.querySelector(".bd-col") : null;
    // The right-hand rail / tab as well: on a screen wider than the content cap the whole content block re-centres when the panel
    // comes or goes (see maxWidth on .bd-view), which moves that edge too.
    const r = typeof document !== "undefined" ? document.querySelector(".bd-rail-r:not(.bd-rail-ghost), .bd-right-tab") : null;
    colLeftBefore.current = c ? { col: c.getBoundingClientRect().left, right: r ? r.getBoundingClientRect().left : null } : null;
    setLeftRailOpenRaw(v);
  }, []);
  // The Photo Filters panel used to appear / vanish in one frame while the whole build column jumped ~400px sideways with it.
  // railShown keeps the panel (and its shadow / edge / scrim) mounted for its 240ms exit; railMotion tags the root for ~480ms after
  // a toggle so the CSS can slide the panel; the build column glides via the FLIP in the layout effect below (the layout itself
  // changes at once, which the 2026-12-21 recording showed as the column jumping ~180px a frame before / after the panel).
  const railHold = useExitHold(leftRailOpen, prefersReducedMotion() ? 0 : 290);
  const railShown = !!railHold.held, railClosing = railHold.closing;
  const prevRailOpen = useRef(leftRailOpen);
  const [railMotion, setRailMotion] = useState(null);
  useLayoutEffect(() => {
    if (prevRailOpen.current === leftRailOpen) return undefined;
    prevRailOpen.current = leftRailOpen;
    // FLIP: the column is already at its new left edge here (before paint) - start it back where it was and let it glide in,
    // in step with the panel. transform only, so the heavy column is laid out once, not on every frame.
    const was = colLeftBefore.current;
    colLeftBefore.current = null;
    if (was && window.CSS && window.CSS.supports && window.CSS.supports("overflow", "clip") && !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches)) {
      const glide = (el, from) => {
        if (from == null || !el || !el.animate) return;
        const d = from - el.getBoundingClientRect().left;
        if (Math.abs(d) > 2) {
          el.animate(
            [{ transform: `translateX(${d}px)` }, { transform: "none" }],
            { duration: leftRailOpen ? 400 : 320, easing: leftRailOpen ? "cubic-bezier(0.32, 0.72, 0, 1)" : "cubic-bezier(0.23, 1, 0.32, 1)" }
          );
        }
      };
      glide(document.querySelector(".bd-col"), was.col);
      glide(document.querySelector(".bd-rail-r:not(.bd-rail-ghost), .bd-right-tab"), was.right);
    }
    setRailMotion(leftRailOpen ? "open" : "close");
    const t = setTimeout(() => setRailMotion(null), 520);
    return () => clearTimeout(t);
  }, [leftRailOpen]);
  // Auto-fold the YOUR EVENT rail, once, the moment a client with an EXISTING build loads — a
  // returning session already carries real work to review, and the intake sidebar (client name,
  // demand badge, filters) is for STARTING a build, not something worth stealing width from a
  // review of one that's already there. A brand-new/blank client is left exactly as the viewport-
  // based default above decides. Guarded by a ref keyed to activeClientId so this fires exactly
  // once per client switch and never re-fights a salesperson who reopens the rail afterward —
  // loadClientSession/resumeSavedSession set activeClientId and restore zoneElements in the same
  // synchronous call, so by the time this effect runs both are already consistent for the new client.
  const railAutoDecidedFor = useRef(null);
  useEffect(() => {
    if (!activeClientId || railAutoDecidedFor.current === activeClientId) return;
    railAutoDecidedFor.current = activeClientId;
    const hasExistingBuild = grandTotal > 0 || Object.values(zoneElements || {}).some(arr => Array.isArray(arr) && arr.length > 0);
    if (hasExistingBuild) setLeftRailOpen(false);
  }, [activeClientId, grandTotal, zoneElements]);
  // Live Estimate starts folded — the build opens with every zone off and the total at ₹0, so on
  // arrival the rail is a column of zeroes taking width from the zones. Its tab on the right edge
  // brings it back the moment there is a number worth watching.
  const [rightRailOpen, setRightRailOpenRaw] = useState(false);
  // Where the rail sat on screen the moment before it was hidden: the exiting copy is drawn there (fixed) while the folded tab is
  // already in the layout, so the tab never disappears for the length of the exit.
  const rightRailRect = useRef(null);
  const setRightRailOpen = useCallback((v, instant) => {
    if (!v) {
      const r = typeof document !== "undefined" ? document.querySelector(".bd-rail-r:not(.bd-rail-ghost)") : null;
      rightRailRect.current = r ? r.getBoundingClientRect() : null;
    }
    // The rail trades its width with the build column in one frame (every tile re-wraps): dissolve old -> new instead of a jump.
    // Not when stacked under the build (<= 1080px: the rail takes no width from the column there), nor when the caller needs the
    // rail in the DOM on the very next frame (the Estimate pill scrolls to it).
    let stacked = false;
    try { stacked = window.matchMedia("(max-width: 1080px)").matches; } catch { /* no matchMedia */ }
    if (instant || stacked) setRightRailOpenRaw(v);
    else withViewTransition(() => setRightRailOpenRaw(v));
  }, []);
  // The estimate rail and its folded tab swap places with a short slide/fade instead of a hard cut: the rail is held mounted
  // for its exit (useExitHold) as a fixed ghost while the tab is already in place. transform + opacity only.
  const rightHold = useExitHold(rightRailOpen, prefersReducedMotion() ? 0 : 260);
  const rightClosing = rightHold.closing;
  // Element cards widen as each rail folds: 4 with both open, 6 with neither. A kit row spans
  // about half the grid, so it is derived rather than hardcoded against a fixed column count.
  // Four, whatever the rails are doing. It used to be 4 + one per folded rail, on the reasoning that
  // reclaimed width should buy more columns — but an element card holds a name, a rate, a unit, a
  // grade row, a stepper and a line total, and at five across those start truncating. The extra room
  // is better spent making four cards readable than fitting a fifth that isn't.
  const elCols = 4;
  const kitSpan = Math.ceil(elCols / 2);
  // Palette search in the photo-filter rail. Held here, not in the Section, so it survives the
  // panel re-rendering on every filter change.
  const [zpPaletteQ, setZpPaletteQ] = useState("");
  // Venue runs to 40+ names, which buried every group under it. Show a first screenful, put the
  // rest behind "See all", and give the group the same smart search the palette group has.
  const [zpVenueQ, setZpVenueQ] = useState("");
  const [zpVenueAll, setZpVenueAll] = useState(false);
  // Inhouse/Outside — same grouping chips as Browse's Venue filter, own state since it's a "narrow
  // the picker" convenience like the search box above, not a persisted zpFilters value.
  const [zpVenueGroup, setZpVenueGroup] = useState("all");
  const ZP_VENUE_CAP = 8;
  // Palette gets the same cap for the same reason — 33 entries pushed every group below it off the
  // rail. 12 is four rows at three columns, matching Browse.
  const [zpPaletteAll, setZpPaletteAll] = useState(false);
  const ZP_PALETTE_CAP = 12;
  // The in-zone panel repeats these same two lists and capped neither: palette ran seven rows deep
  // and venue sat in a 110px nested scrollbox, so the filter dwarfed the photos it filters. Same
  // caps as the rail, but its own expand state — it is a separate surface you open per zone.
  const [zpInlinePaletteAll, setZpInlinePaletteAll] = useState(false);
  const [zpInlineVenueAll, setZpInlineVenueAll] = useState(false);
  // Same reasoning, same smart search as the rail's Venue/Palette groups — own query state because
  // only one zone's popup is ever open at once, but it's still a separate surface from the rail.
  const [zpInlinePaletteQ, setZpInlinePaletteQ] = useState("");
  const [zpInlineVenueQ, setZpInlineVenueQ] = useState("");
  // Same Inhouse/Outside grouping as the rail's Venue group, own state — this popover is its own
  // surface (per-zone, one open at a time), same reasoning as zpInlineVenueQ above.
  const [zpInlineVenueGroup, setZpInlineVenueGroup] = useState("all");
  // Fabric Palette combobox (Deal Check's fabric colour input, not a photo filter) — collapsed to a
  // single trigger chip, same toggle-by-click-again model as the per-zone filter icon (no outside-
  // click handling needed): open shows a search box + dropdown, picking a value closes it.
  const [fabricPaletteOpen, setFabricPaletteOpen] = useState(false);
  const [fabricPaletteQ, setFabricPaletteQ] = useState("");
  const [flowerPaletteOpen, setFlowerPaletteOpen] = useState(false);
  const zpMorePill = () => ({ ...zpPill(false), borderStyle: "dashed", fontWeight: 700, color: accent });
  const PH_COLS = 4;                          // always four across: a wider column means BIGGER
  // One row, rails open or folded. Folding them used to add a second row of four, which is the
  // opposite of the point — the extra width is meant to make the same four photos bigger, not to
  // fit twice as many and push the zone's own controls off the bottom of the screen.
  const PH_PER_PAGE = 4;
  // ── THE ▦ GRID ──
  // Eight across, fixed. It was auto-fill/minmax(150px), which on a wide monitor packed ten or more
  // into a row and made every thumbnail smaller the bigger the screen got — the opposite of what
  // more room should buy. A fixed count means the photos GROW with the window.
  const PH_GRID_COLS = 8;
  const PH_GRID_PER_PAGE = 80;   // ten full rows
  const RAIL_W = 258;                         // still the RIGHT rail's width (the estimate tile)
  const RAIL_TOP = 70;                        // the rails' sticky offset — clears the page header
  const railRef = useRef(null);
  const railMaxH = useRailMaxHeight(railRef, RAIL_TOP);
  // ═══ THE REAL HEADER HEIGHT ═══
  // RAIL_TOP is a guess at it. On a multi-function deal the bar grows a second row of pills and on a
  // tablet it wraps the step nav, either of which makes the guess short — and the panel's first
  // control then lands on top of the navbar. Measured and observed instead, same as Browse.
  const [hdrH, setHdrH] = useState(RAIL_TOP);
  useEffect(() => {
    const el = document.querySelector(".sa-header");
    if (!el) return undefined;
    const read = () => setHdrH(el.getBoundingClientRect().height || RAIL_TOP);
    read();
    if (typeof ResizeObserver === "undefined") return undefined;
    const ro = new ResizeObserver(read);
    ro.observe(el);
    return () => ro.disconnect();
  }, [RAIL_TOP]);
  // The header goes see-through across the panel's width while the panel is up, so the column reads
  // as one piece from the top of the screen. Same flag and same variable Browse uses — the header is
  // a sibling of this view, not an ancestor, so it travels on the root element. Removed on unmount,
  // so Summary never inherits a bar with a hole in it.
  useEffect(() => {
    const el = document.documentElement;
    if (leftRailOpen) el.setAttribute("data-sb-rail", "1");
    else el.removeAttribute("data-sb-rail");
    return () => el.removeAttribute("data-sb-rail");
  }, [leftRailOpen]);
  // A filter change re-orders the whole matched set, so "page 3" of the old list is meaningless.
  useEffect(() => { setPhPage({}); }, [zpFilters]);
  const phDot = (on) => ({ minWidth: 27, height: 27, padding: "0 7px", borderRadius: 8, cursor: "pointer",
    fontSize: 11.5, fontWeight: on ? 700 : 500, border: `1px solid ${on ? accent : border}`,
    background: on ? `${accent}18` : "transparent", color: on ? accent : textS });
  const phNav = (off) => ({ ...phDot(false), display: "inline-flex", alignItems: "center", justifyContent: "center",
    cursor: off ? "default" : "pointer", opacity: off ? 0.35 : 1, color: off ? textS : textP });
  // One ref is enough: there is only ever one gesture in flight. It records which zone started it,
  // so a fast swipe cannot page a different zone's strip, and `swiped` suppresses the click that
  // a touchend would otherwise deliver to the tile under the finger.
  const phSwipe = useRef({ k: null, x: 0, y: 0, dx: 0, swiped: false });
  // Which slide animation each zone's grid is currently running. Alternates between …1 and …2 so
  // that paging twice the same way restarts the animation instead of leaving it finished.
  const [phAnim, setPhAnim] = useState({});
  const phGoTo = (k, next, page) => {
    if (next === page) return;
    const dir = next > page ? "L" : "R";                       // L: moving forward, content enters from the right
    setPhAnim(a => ({ ...a, [k]: `phIn${dir}${a[k] === `phIn${dir}1` ? 2 : 1}` }));
    setPhPage(p => ({ ...p, [k]: next }));
  };
  const phTurn = (k, dir, page, pageCount) => {
    phGoTo(k, Math.min(pageCount - 1, Math.max(0, page + dir)), page);
  };
  // Nothing is attached when there is only one page — grid view included.
  const phSwipeHandlers = (k, page, pageCount) => pageCount <= 1 ? {} : {
    onTouchStart: (e) => { const t = e.touches[0]; phSwipe.current = { k, x: t.clientX, y: t.clientY, dx: 0, swiped: false }; },
    onTouchEnd: (e) => {
      const st = phSwipe.current;
      if (st.k !== k) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - st.x, dy = t.clientY - st.y;
      // horizontal intent only, and far enough that a tap on a tile can never qualify
      const isSwipe = Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5;
      phSwipe.current = { k: null, x: 0, y: 0, dx: 0, swiped: isSwipe };
      if (isSwipe) { e.preventDefault(); phTurn(k, dx < 0 ? 1 : -1, page, pageCount); }
    },
    // trackpad two-finger swipe. Accumulated because one gesture arrives as many small deltas.
    onWheel: (e) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;   // vertical scrolling stays vertical
      const acc = (phSwipe.current.k === k ? phSwipe.current.dx : 0) + e.deltaX;
      if (Math.abs(acc) < 90) { phSwipe.current = { k, x: 0, y: 0, dx: acc, swiped: false }; return; }
      phSwipe.current = { k, x: 0, y: 0, dx: 0, swiped: false };
      phTurn(k, acc < 0 ? -1 : 1, page, pageCount);
    },
  };
  // The ▦ grid view scrolls inside itself, so after selecting — which moves the photo to the front —
  // that container has to be taken back to the top or the selection sits above the fold. In the
  // paginated strip scrollTop is always 0, so this does nothing there.
  const phScrollTop = (k) => {
    if (typeof document === "undefined") return;
    const el = document.getElementById(`ph-grid-${k}`);
    if (!el) return;
    const reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (el.scrollTop !== 0) el.scrollTo({ top: 0, behavior: reduce ? "auto" : "smooth" });
    // On a tablet the strip is two rows tall, so tapping a photo in the lower row leaves the strip's
    // top — where the pick has just been moved — scrolled off above the header. Bring the strip back
    // into view; a no-op whenever its top is already clear of the header (desktop's single row).
    // Deferred a frame so the reorder has been laid out before it is measured.
    requestAnimationFrame(() => {
      const top = el.getBoundingClientRect().top;
      const clear = hdrH + 12;
      if (top < clear) window.scrollBy({ top: top - clear, behavior: reduce ? "auto" : "smooth" });
    });
  };
  // A swipe that paged leaves a click behind on some browsers; tiles check this before opening.
  const phSwipedJustNow = () => { const was = phSwipe.current.swiped; phSwipe.current.swiped = false; return was; };
  // Custom Ceiling / Custom Masking — { k: zoneKey, kind: "ceiling" | "masking" } or null
  const [customPicker, setCustomPicker] = useState(null);
  // "Existing Printed Walls" popup: { k } = the zone it adds to. Picking adds an ordinary inventory element.
  const [printedWallPicker, setPrintedWallPicker] = useState(null);
  // `rowIdx` addresses an entry of zoneConfig[k].extraTrussRows; undefined means the zone's own
  // row 0. Without it these wrote straight to zoneConfig[k], so picking a Custom Ceiling on the
  // second truss silently set it on the first.
  const patchTrussRow = (k, rowIdx, patch) => setZoneConfig(p => {
    const zone = p[k] || {};
    if (rowIdx == null) return { ...p, [k]: { ...zone, ...patch } };
    const rows = [...(zone.extraTrussRows || [])];
    if (!rows[rowIdx]) return p;
    rows[rowIdx] = { ...rows[rowIdx], ...patch };
    return { ...p, [k]: { ...zone, extraTrussRows: rows } };
  });
  const customCeilingField = (k, zc, dense, rowIdx) => {
    // Live-first, deleted-fallback: pricing.js already bills this id against structRates.imsInventory
    // (which includes a deleted item's last-known rate) — this field has to resolve the SAME way, or
    // the card would charge for a ceiling panel while showing the empty "Custom Ceiling" picker button
    // with no way to clear it (the × below only renders when `item` resolves).
    const liveItem = zc.customCeilingItemId ? (imsInventory || []).find(i => i.id === zc.customCeilingItemId) : null;
    const item = liveItem || (zc.customCeilingItemId ? deletedCatalogue.inventoryById.get(zc.customCeilingItemId) : null);
    const fs = dense ? 9 : 10;
    if (item) return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "3px 8px", borderRadius: 6, fontSize: fs, background: "rgba(124,58,237,0.12)", color: "#7C3AED", fontWeight: 600, marginLeft: 8 }}>
      <IconPlay size={12}/> {item.name}{Number(zc.customCeilingQty) > 0 ? ` × ${zc.customCeilingQty}` : ""}
      {!liveItem && <span title={catalogueDeletedTitle({ self: true, kind: "inventory", name: item.name, deletedAt: item.catalogueDeletedAt, parts: [] }, {})} style={{ color: "#EF4444", fontWeight: 700 }}>⚠</span>}
      <span onClick={() => patchTrussRow(k, rowIdx, { customCeilingItemId: null, customCeilingQty: null })} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700 }}>×</span>
    </span>;
    return <button onClick={() => setCustomPicker({ k, kind: "ceiling", rowIdx })} style={{ padding: dense ? "2px 7px" : "3px 9px", borderRadius: 6, fontSize: fs, border: `1px dashed ${border}`, background: "transparent", color: textS, cursor: "pointer", marginLeft: 8 }}><IconPlay size={11}/> Custom Ceiling</button>;
  };
  // wallId (optional): scopes this to ONE wall's own masking material (zc.mkWallMat[wallId])
  // instead of the truss-wide default (zc.customMaskingItemId) — same picker modal, addressed at a
  // different field once an item is chosen.
  const customMaskingField = (k, zc, dense, rowIdx, wallId) => {
    const itemId = wallId ? zc.mkWallMat?.[wallId]?.customItemId : zc.customMaskingItemId;
    // Same live-first/deleted-fallback reasoning as customCeilingField above — pricing.js already
    // bills a deleted masking item from its snapshot, so this has to resolve it too or the charge
    // would be un-clearable here (though it could still be cleared indirectly via a masking pill).
    const liveItem = itemId ? (imsInventory || []).find(i => i.id === itemId) : null;
    const item = liveItem || (itemId ? deletedCatalogue.inventoryById.get(itemId) : null);
    const fs = dense ? 9 : 10;
    const clearPatch = wallId
      ? { mkWallMat: { ...(zc.mkWallMat || {}), [wallId]: { ...(zc.mkWallMat?.[wallId] || {}), customItemId: null } } }
      : { customMaskingItemId: null };
    if (item) return <span style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "2px 7px", borderRadius: 5, fontSize: fs, background: "rgba(124,58,237,0.12)", color: "#7C3AED", fontWeight: 600 }}>
      <IconCamera size={12}/> {item.name}
      {!liveItem && <span title={catalogueDeletedTitle({ self: true, kind: "inventory", name: item.name, deletedAt: item.catalogueDeletedAt, parts: [] }, {})} style={{ color: "#EF4444", fontWeight: 700 }}>⚠</span>}
      <span onClick={() => patchTrussRow(k, rowIdx, clearPatch)} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700 }}>×</span>
    </span>;
    return <button onClick={() => setCustomPicker({ k, kind: "masking", rowIdx, wallId, wallMatSnapshot: zc.mkWallMat })} style={{ padding: dense ? "2px 7px" : "3px 9px", borderRadius: 5, fontSize: fs, border: `1px dashed ${border}`, background: "transparent", color: textS, cursor: "pointer" }}><IconCamera size={11}/> Custom Masking</button>;
  };
  // Same rule as StudioApp.jsx's structDiscountFor: a Fixed Venue (or its sub-venue) switches the structure
  // discount on by itself, Fresh chip or not, unconditionally; the Repeat chips' own discount still follows
  // the checkbox (owner ask, 2026-11-03).
  const structDiscountFor = (zc, venueName) => {
    const fv = !!fixedVenueFor({ fixedVenues: sharedFloralSettings?.fixedVenues || [], venueParents: venueParents || {} }, venueName);
    // Repeat only (owner ask 2026-11-17): the 25% is for a structure being REUSED - a Fresh truss / platform / print
    // is built new and bills full, Fixed Venue or not. A Fixed Venue still needs no client-discount checkbox for it
    // (Pratik, 2026-11-03); anywhere else the Repeat chip discounts only with the checkbox on.
    const rep = (cat) => activeRepeatBacked && repeatCatFor(zc, cat); // a Repeat with nothing standing before it is Fresh (repeatBlocked)
    if (hideDiscountFromClient) return { truss: fv && rep("truss"), platform: fv && rep("platform"), print: fv && rep("print") };
    return { truss: rep("truss"), platform: rep("platform"), print: rep("print") };
  };
  // Same scaleStruct StudioApp.jsx uses for its own guest-facing calcStructCost calls (getElPrice/
  // getElPriceForFn already fold guestPriceMultiplier in there) — Build's own local truss/masking/
  // platform/carpet/print previews (sc/zoneTotal/st below, and TrussStack's own displayed figures)
  // need the same fold so what a salesperson sees while editing matches what Summary/exports charge.
  const scaleStruct = (r) => {
    if (guestPriceMultiplier === 1 || !r) return r;
    const s = { ...r };
    ["truss", "masking", "platform", "carpet", "arches", "pillars", "glass", "print", "fabric", "total", "trussDiscount"].forEach((k) => {
      if (typeof s[k] === "number") s[k] = s[k] * guestPriceMultiplier;
    });
    return s;
  };

  // Live soft-blocking: how much of an inventory item is left for THIS event, after
  // netting out both other events' commitments (getStudioAvailable) and whatever
  // sibling zones/functions of this same deal have already used (qtyUsedElsewhereInBuild).
  // exclude={fnIdx,zoneKey} → whole-zone exclusion; add elIdx to exclude just one row.
  // Returns null when the item's stock isn't otherwise touched this deal (no badge needed) —
  // only surfaces a signal once some OTHER zone/function has actually drawn on it.
  const remainingForItem = (itemId, zoneKey, elIdx) => {
    const it = (imsInventory || []).find(i => i.id === itemId);
    if (!it) return null;
    const fns = collectAllFunctionData ? collectAllFunctionData() : [];
    const exclude = elIdx == null ? { fnIdx: activeFnIdx, zoneKey } : { fnIdx: activeFnIdx, zoneKey, elIdx };
    // fnDate — the same value, previously spelled out inline here. This call site already had it
    // right; sharing the one derived constant is what stops the next one getting it wrong.
    const usedElsewhere = qtyUsedElsewhereInBuild(itemId, fns, imsInventory, exclude, fnDate, aVenue);
    if (usedElsewhere <= 0) return null;
    const otherEventsAvail = freeOnActiveDate ? freeOnActiveDate(it).free : getStudioAvailable(it, activeBlocksForDate);
    // Rounded — a kit component's qty can be fractional now (a directly-edited "× Kits = total"),
    // and ordinary floating-point noise from walking/summing those fractions left this showing e.g.
    // "1.7763568394002505e-15 left" instead of a clean 0, and failing the <= 0 "fully used" check.
    return Math.max(0, Math.round((otherEventsAvail - usedElsewhere) * 1e6) / 1e6);
  };

  // ── Scale By (Centre Pieces) ─────────────────────────────────────────────────────────────────
  // A single "set of N" multiplier for a zone: instead of hand-bumping each element (1 table, 6 chairs…),
  // the salesperson sets Scale By = N and every element count is rescaled proportionally. Because it
  // rewrites the actual element qtys, pricing, Deal Check and manpower all follow automatically. Stored
  // in zoneConfig[k].scale for the field value + proportional math.
  const zoneScaleVal = (k) => Math.max(1, Math.round(Number(zoneConfig[k]?.scale) || 1));
  const setZoneScale = (k, raw) => {
    const newS = Math.max(1, Math.round(Number(raw) || 1));
    const oldS = zoneScaleVal(k);
    setZoneElements(p => ({ ...p, [k]: (p[k] || []).map(e => {
      // Per-unit base: use the stored baseQty, else derive it from the current (possibly already-scaled)
      // qty. Effective qty = base × scale — always from a fixed base, so it never drifts across changes.
      // Derived bases are NOT rounded. Rounding here made 5-at-scale-2 a base of 3, so going to
      // scale 3 gave 9 where 7 or 8 was owed — the error compounded every time the scale moved.
      // Only the qty the salesperson actually sees is a whole number.
      const base = (e.baseQty != null && Number.isFinite(Number(e.baseQty)))
        ? Number(e.baseQty)
        : (Number(e.qty) || 0) / oldS;
      return { ...e, baseQty: base, qty: Math.max(0, Math.round(base * newS)) };
    }) }));
    // Truss Qty, Platform Qty and each print row's own qty rescale the same way elements do — a
    // fixed per-set base kept across every change — so Scale By covers every tab a "set of N" could
    // touch, not only the photo's own elements (owner ask). Same base/qty math as above, just with a
    // floor of 1 (never 0): there is always at least one of whatever a truss/platform/print row is
    // once it exists at all, unlike an element which can legitimately scale down to none.
    const rescaleQty = (curQty, curBase) => {
      const effQty = curQty != null ? Number(curQty) : 1; // UI default when unset — zc.trussQty||1 etc.
      // No stored base yet means this row has never been through Scale By's truss/platform/print
      // bookkeeping — either it's brand new (oldS is trivially 1, so this is moot) or it's a zone
      // that had `scale` set before this coverage shipped, in which case the qty on screen was
      // NEVER actually multiplied and IS the true base, however large the stored scale already
      // reads. Dividing by oldS here treated that on-screen number as if it had already been
      // scaled — reconstructing the same unscaled figure every time, no matter what Scale was set
      // to (the exact bug reported: Scale 3, Truss Qty stuck at 1).
      const base = (curBase != null && Number.isFinite(Number(curBase))) ? Number(curBase) : effQty;
      // A base of exactly 0 is the explicit "no truss billed, dims only" placeholder (see Truss Qty's
      // own field) — Scale By must leave it at 0, not resurrect a billed truss nobody asked for the
      // moment the zone's multiplier changes. Every other base keeps the floor of 1.
      return { base, qty: base === 0 ? 0 : Math.max(1, Math.round(base * newS)) };
    };
    // One row (the zone's own truss/floor, or one of its extra rows) → its own rescaled trussQty/
    // plQty, leaving every other field untouched.
    const rescaleRow = (row) => {
      if (!row) return row;
      const next = { ...row };
      const t = rescaleQty(row.trussQty, row.trussQtyBase);
      next.trussQty = t.qty; next.trussQtyBase = t.base;
      const p = rescaleQty(row.plQty, row.plQtyBase);
      next.plQty = p.qty; next.plQtyBase = p.base;
      return next;
    };
    setZoneConfig(p => {
      const cur = p[k] || {};
      const next = rescaleRow(cur);
      if (Array.isArray(cur.extraTrussRows) && cur.extraTrussRows.length) next.extraTrussRows = cur.extraTrussRows.map(rescaleRow);
      if (Array.isArray(cur.extraPlatformRows) && cur.extraPlatformRows.length) next.extraPlatformRows = cur.extraPlatformRows.map(rescaleRow);
      if (Array.isArray(cur.prints) && cur.prints.length) {
        next.prints = cur.prints.map(pr => {
          const r = rescaleQty(pr.qty, pr.qtyBase);
          return { ...pr, qty: r.qty, qtyBase: r.base };
        });
      }
      return { ...p, [k]: { ...next, scale: newS } };
    });
  };

  /**
   * An element with a hand-typed qty, and its per-set base kept in step.
   *
   * Every qty control has to go through this. Writing qty alone leaves baseQty describing the qty
   * the element had BEFORE the edit, and the next scale change recomputes from that stale base —
   * so a salesperson who scaled a zone to 2, then bumped an element from 10 to 12, watched the 12
   * turn into 15 rather than 18 the moment they touched the scale again. The edit was not adjusted,
   * it was discarded.
   *
   * The base is left fractional on purpose: 5 pieces across a set of 2 IS 2.5 per set, and forcing
   * it to a whole number is what made the qty drift on every subsequent change.
   */
  const applyQty = (k, el, nextQty, wantedQty) => {
    const s = zoneScaleVal(k);
    // wantedQty: what was asked for when the box was capped at the available stock — kept so the card can
    // keep saying "short"; any later hand-set quantity (no wantedQty passed) clears it.
    return { ...el, qty: nextQty, baseQty: s > 1 ? nextQty / s : nextQty, wantedQty };
  };

  // ── What is in the Scale box WHILE it is being typed in ──────────────────────────────────────
  // The box cannot be driven straight off the committed scale. That value is clamped to at least 1,
  // so clearing the field to type a new number put a 1 back under the cursor before the second
  // keystroke arrived — and every one of those keystrokes rewrote every element qty in the zone.
  // Typing 12 meant passing through 1, and backspacing meant watching the zone collapse to its base
  // counts. So the raw text lives here, per zone, and the scale is applied once on blur or Enter.
  const [scaleDraft, setScaleDraft] = useState({});
  const commitScale = (k) => {
    setScaleDraft(p => { const n = { ...p }; delete n[k]; return n; });
    const raw = scaleDraft[k];
    // Left empty, or scribbled over and abandoned — keep what the zone already had rather than
    // reading "" as 1 and silently unscaling the whole zone.
    if (raw === undefined || String(raw).trim() === "") return;
    setZoneScale(k, raw);
  };

  // ── Recalibrate — repair a zone whose baseQty drifted from a legacy corrupted save ────────────
  // Normally baseQty stays trustworthy forever (every qty edit and every scale change keeps it in
  // step). But a photo corrected to master WHILE a zone was mid-scale, before that save started
  // stripping baseQty, could bake a stale ratio (e.g. 0.5) straight into the library photo — and any
  // deal that had already loaded that photo before the fix shipped is still sitting on it in its own
  // saved snapshot. The symptom: Scale reads 20, an element shows 10, and every further scale edit
  // just multiplies the same wrong base (0.5×20=10 forever) because it's internally self-consistent.
  // The only real fix is to re-derive from the photo's own canonical recipe qty, not from anything
  // already sitting in this zone. Re-selecting the same photo does exactly that (see selectElPhoto)
  // but also wipes truss/platform/scale — this does the same recipe re-pull without losing either.
  const recalibrateZoneScale = (k) => {
    const photo = elSelectedPhoto[k];
    if (!photo?.isLibrary) return;
    const libImg = libItems.find(i => i.url === photo.src || i.id === photo.eventId);
    const rawEls = libImg?.elements || photo.elements || [];
    if (!rawEls.length) return;
    askConfirm(
      "Recalibrate this zone's quantities to the selected photo's recipe?",
      () => {
        const s = zoneScaleVal(k);
        setZoneElements(p => ({ ...p, [k]: JSON.parse(JSON.stringify(rawEls)).map(({ baseQty: _drop, ...e }) => {
          const base = Number(e.qty) || 0;
          return { ...e, baseQty: base, qty: Math.max(0, Math.round(base * s)) };
        }) }));
        showMsg("✓ Recalibrated to the photo's recipe", "green");
      },
      { yesLabel: "Recalibrate", note: "Any manual quantity edits or added items in this zone will be replaced by the photo's own element list, scaled ×" + zoneScaleVal(k) + "." }
    );
  };

  // ── Per-element stock availability browser (Build) ───────────────────────────────────────────
  // A discreet 📦 on each element opens a modal listing that element's IMS sub-category items (alias-aware)
  // with the FREE count on the event date (owned − blocked). Picking one + Save pins it on the element
  // (deal-local) → Deal Check auto-match honors the pin. No costs shown — availability only.
  // availModal/openAvailModal/saveAvailPick now live in ctx (StudioApp.jsx) — the Add Production/
  // Buying Item modal (StudioModals.jsx, a sibling view) needed the exact same picker rather than a
  // second copy, and the modal itself now renders in StudioModals.jsx alongside it.
  // Hover-to-zoom on an element's thumbnail — same fixed-position enlarged-preview pattern as
  // ManageLibrary.jsx's elHoverImg. Keyed by "zoneKey:idx" since two near-duplicate element-list
  // blocks in this file can both be on screen at once.
  // Overlays and cushion covers name up to three designs in order of preference (Planning decides which one is used from what is free on the day). The stock
  // icon on the element opens that picker for them - no separate "Choices" button - and any other element keeps the plain one-item picker.
  // Returns the opener for this element, or null when it takes no choices.
  const choiceOpenerFor = (k, idx, el, rc, invItem, qtyUnit) => {
    if (!openAvailModal || !invItem || !itemTakesChoices(invItem)) return null;
    const ch = elementChoices(el);
    const noun = /cover/i.test(invItem.name || "") ? "cushion cover" : "overlay";
    return () => openAvailModal(k, idx, el, rc, null, { unitLabel: qtyUnit, hidePrice: true,
      pickHint: "The 1st choice is the one priced; Planning decides which is used from what is free on the day",
      multi: { max: ELEMENT_PREF_MAX, need: Number(el.qty) || 0, current: ch.length ? ch.map(c => c.id) : [el.invId], noun, needNoun: "element", noReuse: true, designsOnly: true,
        onSave: (picks, all) => setZoneElements(p => {
          const elems = [...(p[k] || [])]; if (!elems[idx] || !picks.length) return p;
          elems[idx] = applyChoicePicks(elems[idx], picks, all);
          return { ...p, [k]: elems };
        }),
        // Save to all: the same choices on every overlay (or every cushion cover) of this function (switched-on zones), like a carpet's Save to all. Kit parts stay per kit.
        onSaveAll: (picks, all) => {
          const kind = choiceKind(invItem);
          const zoneKeys = Object.keys(zoneElements || {}).filter(z => enabledEls[z]);
          if (!zoneKeys.includes(k)) zoneKeys.push(k);
          setZoneElements(p => applyChoicesToAll(p, zoneKeys, picks, all || imsInventory, imsInventory, kind).next);
        },
        saveAllTitle: `Use these choices on every ${noun} in this function — each keeps its own qty; stock decides which show short. Kit parts are not changed.` } });
  };
  const [elThumbHover, setElThumbHover] = useState(null); // { key, top, bottom, left }
  // "+ Add element…" search results dropdown, keyed by zone key. Same escape-the-clipped-ancestor
  // reason as elThumbHover above — .zone-row is overflow:hidden for its rounded corners, so an
  // absolutely-positioned dropdown nested inside it that extends past the row's own bottom edge got
  // hard-clipped with no way to scroll to the rest (reported on an Android-TV-mirrored Safari
  // session, but the clipping is a plain CSS fact, not browser-specific — it would happen anywhere
  // a zone card is short enough for the dropdown to overrun it, e.g. the last zone on the page).
  const [addElPos, setAddElPos] = useState(null); // { key, top, bottom, left, openUp }
  // Nothing used to close "+ Add element…" except picking a result or clearing the text by hand.
  // Scroll past it (the portal version's position is computed once, at open time, off
  // getBoundingClientRect — see addElPos's own comment above — and never re-tracked, so it reads as
  // "stuck"/detached from the input once the page moves) or click anywhere else on the page, and the
  // results panel just sat there. Close it on either instead — both views' input+dropdown markup
  // carry the shared "ael-widget" class so this can tell a scroll/click INSIDE the widget itself
  // (including inside the portaled dropdown, which lives outside the input's own DOM subtree, and
  // including the dropdown's own internal result-list scrolling) from one genuinely outside it.
  useEffect(() => {
    const anyOpen = Object.values(zoneElSearch || {}).some(v => (v || "").length >= 1);
    if (!anyOpen) return;
    const closeAll = () => { setZoneElSearch({}); setAddElPos(null); };
    // ...but not while its box has the focus: on a phone the keyboard opening, or a small drag, scrolls the page and used to close
    // it before the row could be tapped (owner report 2026-11-26, the flowers picker "not opening")
    const onScroll = (e) => { if (e.target?.closest?.(".ael-widget")) return; if (document.activeElement?.closest?.(".ael-widget")) return; closeAll(); };
    const onMouseDown = (e) => { if (e.target?.closest?.(".ael-widget")) return; closeAll(); };
    window.addEventListener("scroll", onScroll, true);
    document.addEventListener("mousedown", onMouseDown);
    return () => { window.removeEventListener("scroll", onScroll, true); document.removeEventListener("mousedown", onMouseDown); };
  }, [zoneElSearch, setZoneElSearch]);

  // The currently-selected photo per zone can be restored from a saved session and its id may not
  // be in the lazy library cache yet (used below for the "correct & save to master" lookup) —
  // prefetch on the off chance it's missing, so `libItems.find` doesn't silently come up empty.
  useEffect(() => {
    const ids = Object.values(elSelectedPhoto || {}).map(p => p?.eventId).filter(Boolean);
    if (ids.length) ensureLibItems?.(ids);
  }, [elSelectedPhoto, ensureLibItems]);

  // getLibPhotosForZone is async (server-queried zone match) now. Bridge it back to the synchronous
  // shape getMatchedPhotos renders inline: cache results per zone-area-set (bumped whenever the
  // active photo filters change), fetch on first read, return empty until it resolves. Zone key is
  // tier-agnostic (tier filtering happens after, below). Returns every photo tagged for the zone,
  // unranked — no source-video/palette scoring — so the strip shows the zone's full set.
  const [zoneMatchCache, setZoneMatchCache] = useState({});
  const zoneFetchInFlight = useRef(new Set());
  const [matchGen, setMatchGen] = useState(0);
  // Zone groups belong in here alongside the filters: they change what getLibPhotosForZone returns
  // AND the order it returns it in, and the cache key is the only thing that invalidates it. Without
  // this, regrouping a zone in Manage leaves an open Build page showing the old strip indefinitely.
  // Only the photo filters invalidate the cached pool. Zone groups deliberately don't: they change
  // the ORDER of an already-fetched pool, applied at read time, so bumping this for them would
  // re-query every zone on every pin — the same mistake keying the cache by function was.
  useEffect(() => { setMatchGen(g => g + 1); }, [zpHasFilters, JSON.stringify(zpFilters)]);
  // Which library "areas / zones" tags feed this zone. Static map first; custom or renamed zones
  // have no entry, so fall back to their display label — reverse-looked-up into the area-set that
  // contains it, else used as an area name of its own. One definition, three callers: the strip, the
  // prefetch effect, and the tag-correction save below.
  // A photo belongs to the zone it was tagged for — nowhere else. Two rules get it there:
  //
  // 1. A zone created from an area name (no ZONE_TYPE_TO_AREA entry — which is most of them) owns
  //    exactly its own name. This used to reverse-look-up the label into the synonym GROUP holding
  //    it, and ZONE_TYPE_TO_AREA.lounge is ["Lounge","Centre Lounge","Side Lounge","Open Lounges"],
  //    so all three lounge zones claimed all four names and a photo tagged only "Side Lounge"
  //    surfaced in every one of them.
  //
  // 2. A seed zone keeps its aliases, EXCEPT any that is another zone's own name. ZONE_TYPE_TO_AREA
  //    predates those zones existing separately: stage lists "Entertainment Stage", ceiling lists
  //    "Installations", tableDecor lists "Centre Pieces" — all now zones in their own right, so the
  //    parent was swallowing their photos. Aliases nobody else claims stay ("Entry Passage" /
  //    "Entry & Passage" are two spellings of one zone, not two zones).
  const areaNamesFor = (elKey) => {
    // A true custom ("Other") zone has no zoneLabelsD entry — it isn't part of the admin zone
    // taxonomy, just a per-deal zone the salesperson typed a name for, with no company-wide
    // agreement on what that name means. Matching it by NAME (like a standard zone) would let two
    // unrelated deals that both happen to name a zone e.g. "Selfie Booth" silently share photos —
    // matching it by the raw internal id (what this fell through to before) worked but meant no
    // amount of tagging could ever reach it, since nothing outside this deal's own customZones
    // array ever produces that id. Either way it needs its own channel, not areasElements: return a
    // CUSTOM_ZONE_TAG_PREFIX-marked id instead, which getLibPhotosForZone (StudioApp.jsx) reads as
    // "match tags.customZoneIds by this id", never as a literal areasElements string. (Duplicate
    // zones — the ones with `sourceType` — never hit this: the caller resolves them to their
    // source's standard zone key before calling areaNamesFor at all.)
    const customOther = customZones.find((cz) => cz.id === elKey && !cz.sourceType);
    if (customOther) return [CUSTOM_ZONE_TAG_PREFIX + customOther.id];
    const label = (zoneLabelsD[elKey]?.label) || elKey || "";
    const raw = ZONE_TYPE_TO_AREA[elKey];
    const names = Array.isArray(raw) ? [...raw] : (raw ? [raw] : []);
    if (!names.length) return label ? [label] : [];
    const otherZoneLabels = new Set(
      Object.entries(zoneLabelsD).filter(([k]) => k !== elKey).map(([, v]) => v?.label).filter(Boolean)
    );
    const kept = names.filter((n) => n === label || !otherZoneLabels.has(n));
    const base = kept.length ? kept : names;   // never strip a zone down to nothing
    // The zone's own label is also what the tag picker writes ("Vedi / Mandap", "Entry & Passage"),
    // while ZONE_TYPE_TO_AREA still carries the older spelling ("Vedi"). Without the label here, a
    // photo ticked "Vedi / Mandap" never matched the Vedi zone at all.
    return label && !base.includes(label) ? [...base, label] : base;
  };
  // Legacy area spelling → the zone's current label, for showing a photo's tags in the picker. A photo
  // can carry "Vedi" (old) with no chip lighting up, so the tag was live but invisible — and so
  // impossible to untick. Names that are another zone's own label are left alone.
  const canonicalAreaTags = (areas) => {
    const labels = new Set(Object.values(zoneLabelsD).map(v => v?.label).filter(Boolean));
    const toLabel = {};
    for (const [zk, raw] of Object.entries(ZONE_TYPE_TO_AREA)) {
      const lbl = zoneLabelsD[zk]?.label;
      if (!lbl) continue;
      for (const n of (Array.isArray(raw) ? raw : [raw])) if (!labels.has(n) || n === lbl) toLabel[n] = lbl;
    }
    return [...new Set((areas || []).map(a => toLabel[a] || a))];
  };
  const groupFn = activeFnMeta?.type || "";
  // The cached pool is function-agnostic on purpose. Keying it by function meant every switch
  // re-queried the server for every zone, which is what made switching crawl. The group order is
  // applied to the cached pool instead, below — pure array work, no request.
  const zoneCacheKey = (areaNames) => `${matchGen}::${areaNames.join("|")}`;
  // Float this zone's hand-picked group to the front, in the order it was arranged. Group members
  // that aren't zone-tagged are resolved from libById, which the app fills from the groups blob.
  const applyZoneGroupOrder = (list, areaNames) => {
    const ids = groupIdsForZones(zoneGroups, areaNames, groupFn);
    if (!ids.length) return list;
    const byId = new Map(list.map(li => [li.id, li]));
    const pinned = [];
    for (const id of ids) {
      const li = byId.get(id) || libById.get(id);
      // A photo the filters excluded stays excluded — a group must not smuggle one past them.
      if (li && (!zpHasFilters || zpFilterPhoto(li))) pinned.push({ ...li, _grouped: true });
    }
    if (!pinned.length) return list;
    const pinnedIds = new Set(pinned.map(li => li.id));
    return [...pinned, ...list.filter(li => !pinnedIds.has(li.id))];
  };
  const zoneMatchesFor = (areaNames) => applyZoneGroupOrder(zoneMatchCache[zoneCacheKey(areaNames)] || [], areaNames);
  const ensureZoneMatches = (areaNames) => {
    if (!areaNames.length) return;
    const cacheKey = zoneCacheKey(areaNames);
    if (zoneFetchInFlight.current.has(cacheKey) || zoneMatchCache[cacheKey]) return;
    zoneFetchInFlight.current.add(cacheKey);
    getLibPhotosForZone(areaNames, zpHasFilters ? zpFilterPhoto : null)
      .then((result) => setZoneMatchCache((prev) => ({ ...prev, [cacheKey]: result })))
      .finally(() => zoneFetchInFlight.current.delete(cacheKey));
  };
  // Kick off the fetch for every currently-rendered zone (cheap no-op for already-cached/in-flight keys).
  // Every custom zone now gets its own card (see the main zone-cards loop below) — "Other" zones
  // included, not just duplicates — so this has to prefetch for all of them, or a true custom
  // zone's photo strip would sit permanently empty: nothing else ever calls ensureZoneMatches.
  useEffect(() => {
    const keys = [...zoneKeys, ...customZones.map(cz => cz.id)];
    keys.forEach((k) => {
      const czSrc = customZones.find(cz => cz.id === k);
      const srcType = czSrc?.sourceType || k;
      ensureZoneMatches(areaNamesFor(srcType));
    });
    // groupFn is deliberately NOT a dep: the pool it fetches is function-agnostic, and the group
    // order is applied to it at read time. Adding it here re-queried every zone on every switch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zoneKeys, customZones, matchGen]);

  // One library photo as the strip/grid tile expects it — shared by the zone's own matches and
  // the just-unticked photos pulled back in below, so both render identically.
  const libPhotoEntry = (img, groupRank = Infinity) => ({
    groupRank,
    src: img.url, eventId: img.id, eventName: img.name || "Library",
    fn: "", space: "", mood: "", venue: "", video: "",
    tags: [], zones: [], itemGrades: {}, itemQtys: {}, enabledEls: [],
    isLibrary: true, elements: img.elements || [], dims: img.dims || {},
    grouped: !!img._grouped,
  });
  const getMatchedPhotos = (elKey) => {
    const areaNames = areaNamesFor(elKey);
    const photos = [];
    const seen = new Set();

    // LIBRARY PHOTOS — every photo tagged for this zone, unranked. No source-video default, no
    // relevance scoring, no Silver/Gold split — the salesperson always picks manually from the
    // zone's full tagged set regardless of a photo's categoryTier tag.
    //
    // No cap. This used to stop at 50, which silently hid the rest of a zone's tagged photos: the
    // pager read "1–4 of 50" no matter how many the zone actually had. The strip is paginated four
    // at a time and only the visible page renders <img>, so the cost of a longer list is the array
    // itself, not the images. The DB query behind it (fetchZoneLibraryPhotos) pages through the
    // WHOLE matching set via .range() — PostgREST enforces its own 1000-row max per request
    // regardless of any client .limit(), so a single unpaged query silently dropped photos once a
    // zone passed 1000 (Entry & Passage alone is past 1100), which is exactly what excluded a
    // correctly-tagged, newly-verified photo here with zero indication why.
    if (areaNames.length) {
      // Async zone match (getLibPhotosForZone) — read from the cache populated by the effect above
      // (empty array until it resolves, same render cost as before once warm).
      const allMatches = zoneMatchesFor(areaNames);
      let groupRank = 0;
      for (const img of allMatches) {
        if (!img.url || seen.has(img.url)) continue;
        seen.add(img.url);
        // Rank within the hand-picked group. Carried per photo because the venue and verified
        // sorts below reshuffle the array, and the group's arranged order has to survive them.
        photos.push(libPhotoEntry(img, img._grouped ? groupRank++ : Infinity));
      }
    }

    // 2. EVENT PHOTOS — only for zones with NO area mapping (untagged custom zones).
    // For mapped zones we deliberately stop at zone-tagged library photos above; event
    // photos aren't tagged per-zone, so padding with them re-introduces wrong-zone images.
    // Uncapped for the same reason as the library branch above — an unmapped custom zone should
    // show every event photo it has, not the first 50.
    if (!areaNames.length) {
      const catEvents = events.filter(ev => (ev.enabledEls || []).includes(elKey) || (ev.elements && ev.elements[elKey]));
      const sorted = catEvents.map(ev => {
        let relevance = 0;
        if (fn && ev.fn === fn) relevance += 4;
        if (venue && ev.venue === venue) relevance += 1;
        return { ev, relevance };
      }).sort((a, b) => b.relevance - a.relevance);
      for (const { ev } of sorted) {
        for (const p of (ev.photos || [])) {
          if (!seen.has(p)) {
            seen.add(p);
            photos.push({
              src: p, eventId: ev.id, eventName: ev.name,
              category: getCat(getFullCost(ev)).label,
              fn: ev.fn, space: ev.space, mood: ev.mood, venue: ev.venue, video: ev.video,
              tags: ev.tags || [],
              zones: ev.templateId?((findTemplate(ev.templateId,templates)||{}).zones||[]):(ev.zones||[]),
              itemGrades: ev.itemGrades || {}, itemQtys: ev.itemQtys || {}, enabledEls: ev.enabledEls || [],
            });
          }
        }
      }
    }

    // 3. NEVER EMPTY — only for unmapped zones. A mapped zone with no tagged photos shows
    // its empty state (prompting the team to tag/upload) rather than random library photos.
    // NOTE: `libItems` is a lazy cache (not the whole library) now, so this rare last-resort
    // filler draws from whatever's already been loaded this session rather than a true random
    // sample of the whole table — acceptable for an edge case (an unmapped custom zone with zero
    // zone-tagged matches at all).
    if (!areaNames.length && photos.length === 0) {
      for (const img of libItems.slice(0, 50)) {
        if (!img.url || seen.has(img.url)) continue;
        seen.add(img.url);
        photos.push({
          src: img.url, eventId: img.id, eventName: img.name || "Library",
          fn: "", space: "", mood: "", venue: "", video: "",
          tags: [], zones: [], itemGrades: {}, itemQtys: {}, enabledEls: [],
          isLibrary: true, elements: img.elements || [], dims: img.dims || {},
        });
      }
    }

    return photos;
  };


  // ═══ PHOTO FILTER PANEL ═══ Built here so the render below stays a readable two-column
  // skeleton. Every group, option source and handler is unchanged from the inline version.
  const ZP_PANEL = (()=>{
      // ═══ PHOTO FILTERS ═══ Same six groups, same option sources, same handlers — but as
      // collapsible rows instead of a 2-column dump. The old grid was ~400px tall, left a dead
      // gap under "Design style" because Color palette is far taller, and pushed the build itself
      // below the fold. Closed rows still name what's selected, so nothing is hidden.
      // Venue leads — it is the first thing narrowed when hunting for a reference, and it matches
      // the Browse sidebar, which already opens with Venue. `last` is derived from the index below,
      // so the section divider follows the order rather than being pinned to a particular group.
      const groups = [
        { key:"venue",        cols:2, label:`Venue${zpVenueGroup==="inhouse"?" — Inhouse":zpVenueGroup==="outside"?" — Outside":""}${zpWantIndoor&&!zpWantOutdoor?" · Indoor":zpWantOutdoor&&!zpWantIndoor?" · Outdoor":""}`, opts: zpFilterVenuesByGroup(zpVenueChoices, zpVenueGroup), empty:"No venues configured yet" },
        { key:"eventType",    label:"Event type",    opts: taxOr(taxonomy.eventType, FUNCTIONS) },
        { key:"venueType",    label:"Venue type",    opts: taxOr(taxonomy.venueType, ["Indoor","Outdoor","Semi-Outdoor"]) },
        { key:"designStyle",  label:"Design style",  opts: taxOr(taxonomy.designStyle, ["Floral","Modern","Traditional","Royal","Minimal"]) },
        { key:"colorPalette", label:"Color palette", cols:3, opts: paletteNames(imsPaletteCatalogue, taxonomy.colorPalette, ["White & Gold","Red & Gold","Pastels","Teal"]) },
        { key:"timeSetting",  label:"Day / Night",   opts: taxOr(taxonomy.timeSetting, ["Day","Night","Twilight"]) },
        // Tier ranks rather than hides — see zpTierMatch in StudioApp. Three short values, so it
        // takes the default column count and needs no search box.
        { key:"tier",         label:"Tier",          opts: taxOr(taxonomy.tier, CATEGORIES) },
      ];
      const total = Object.values(zpFilters).flat().length;
      const clearAll = () => setZpFilters({eventType:[],venueType:[],designStyle:[],colorPalette:[],timeSetting:[],venue:[],tier:[]});
      {/* "Filters", not "Photo filters", and no "Applies to every zone" note. The panel is the only
          filter surface on the page and it sits under a heading that already says what it filters;
          the note was a caption on a caption, and at this width it crowded the row.
          No `action` either — Hide moved OUT of this header to the top of the rail, where Browse
          keeps it. It closes the whole panel, not the card it was sitting in, and a control belongs
          on the thing it acts on. */}
      // Discreet per-deal markup lever, piggybacking on each section's own lead dot (see the Section
      // component's onDotClick) — Venue=1x, Event type=1.1x, Venue type=1.2x, and so on down the
      // list by 0.1x per section. Guest-facing element pricing only (getElPrice/getElPriceForFn in
      // StudioApp.jsx) — unrelated to what these dots normally do (a filter's active-selection tint).
      const curMultiplier = Number(clientLedger.find(c=>c.id===activeClientId)?.guestPriceMultiplier)||1;
      return <FPanel title="Filters" total={total} onClear={clearAll}
        scroll={railMaxH}>
        {groups.map((g,gi)=>{
          const sel=zpFilters[g.key]||[];
          const gMult=Math.round((1+0.1*gi)*10)/10;
          // Groups with long values (palette, venue names) get fewer columns and left-aligned rows.
          const align = g.cols === 1 ? "start" : undefined;
          // Palette and Venue are the two long, hunt-through lists, so both get a search box. The
          // rest are 3–8 short values where one is just another thing in the way.
          // venueType sorts and renders by its display label, so "Both" reads "Indoor + Outdoor"
          // and sits between Indoor and Outdoor rather than ahead of them.
          const optLabel = g.key === "venueType" ? venueTypeLabel : (v) => v;
          const all = [...(g.opts || [])].sort((a, b) => String(optLabel(a)).localeCompare(String(optLabel(b))));
          const isPalette = g.key === "colorPalette";
          const isVenue = g.key === "venue";
          const searchable = isPalette || isVenue;
          const q = isVenue ? zpVenueQ : zpPaletteQ;
          const setQ = isVenue ? setZpVenueQ : setZpPaletteQ;
          const anchorsOf = (name) => (imsPaletteCatalogue||[]).find(p=>p.name===name)?.anchorColours;
          // paletteSearch is a generic token matcher with ranking (exact → prefix → word → rest);
          // only the anchor-colour lookup is palette-specific, so Venue reuses it without one.
          const matched = searchable ? paletteSearch(all, q, isPalette ? anchorsOf : undefined) : all;
          // Cap only while browsing — a search or an explicit "See all" shows every hit. Both long
          // lists cap; the short groups (3–8 values) have nothing to hide.
          const cap = isVenue ? ZP_VENUE_CAP : isPalette ? ZP_PALETTE_CAP : 0;
          const seeAll = isVenue ? zpVenueAll : zpPaletteAll;
          const capped = !!cap && !seeAll && !q.trim() && matched.length > cap;
          const shown = capped ? matched.slice(0, cap) : matched;
          // Never let the search OR the cap hide something that is actively filtering the photos.
          const selectedHidden = sel.filter(v => all.includes(v) && !shown.includes(v));
          const optPill = (v) => <FPill key={v} on={sel.includes(v)} align={align} onClick={()=>zpToggleFilter(g.key,v)}>{optLabel(v)}</FPill>;
          return <FSection key={g.key} id={g.key} label={g.label} count={sel.length} last={gi===groups.length-1}
            cols={g.cols || 3} open={!!zpOpen[g.key]} onToggle={()=>zpToggleOpen(g.key)}
            dotActive={Math.abs(curMultiplier-gMult)<0.01}
            dotTitle={`Guest price ${gMult}x`}
            onDotClick={activeClientId?()=>saveClientLedger(clientLedger.map(c=>c.id===activeClientId?{...c,guestPriceMultiplier:gMult}:c)):undefined}>
            {/* Inhouse/Outside — narrows which venue names are offered below, same chips + same
                reset-on-switch behaviour as Browse's Venue filter (clears the name pick, the search
                and "see all" so nothing from the old group lingers hidden). */}
            {isVenue&&<div style={{gridColumn:"1/-1",display:"flex",gap:4,marginBottom:2}}>
              {["all","inhouse","outside"].map(gr=>
                <FPill key={gr} on={zpVenueGroup===gr} align={align} onClick={()=>{setZpVenueGroup(gr);setZpFilters(p=>({...p,venue:[]}));setZpVenueQ("");setZpVenueAll(false);}}>{gr==="all"?"All":gr==="inhouse"?"Inhouse":"Outside"}</FPill>
              )}
            </div>}
            {searchable&&<div style={{gridColumn:"1/-1"}}>
              <FSearchBox value={q} onChange={setQ} placeholder={isVenue?"Search venues…":"Search palettes…"}
                noun={isVenue?"venues":"palettes"} resultCount={matched.length} totalCount={all.length}/>
            </div>}
            <FPill on={sel.length===0} align={align} onClick={()=>setZpFilters(p=>({...p,[g.key]:[]}))}>All</FPill>
            {/* Colour-only hits are separated out — see the same split in Browse. Palette only:
                venues have no anchor colours, so every hit is a name match. */}
            {(isPalette?shown.filter(v=>paletteMatches(v,q)):shown).map(optPill)}
            {(()=>{if(!isPalette)return null;const byColour=shown.filter(v=>!paletteMatches(v,q));return byColour.length===0?null:<>
              <div style={{gridColumn:"1/-1",fontSize:9,color:pTextM,marginTop:2}}>Contains this colour</div>
              {byColour.map(optPill)}
            </>;})()}
            {selectedHidden.length>0&&<div style={{gridColumn:"1/-1",fontSize:9,color:pTextM,marginTop:2}}>{q.trim()?"Selected, outside this search":"Selected"}</div>}
            {selectedHidden.map(optPill)}
            {/* See all / Show fewer. Hidden while searching — the search already decides what shows. */}
            {searchable&&!q.trim()&&(capped||seeAll)&&matched.length>cap&&
              <div className="sb-pill sb-ghost" onClick={()=>(isVenue?setZpVenueAll:setZpPaletteAll)(v=>!v)} role="button"
                title={capped?`Show ${matched.length-cap} more`:`Show only the first ${cap}`}
                style={fSeeMorePill}>
                {capped?`See all ${matched.length} ${isVenue?"venues":"palettes"}`:"Show fewer"}
              </div>}
            {g.empty&&g.opts.length===0&&<span style={{gridColumn:"1/-1",fontSize:10,color:pTextM}}>{g.empty}</span>}
          </FSection>;
        })}
      </FPanel>;
    })();

  // ── ZONE ORDER (drag to reposition) ──
  // Same rule the pricing side uses (calcFunctionBreakdown / buildZonesForFn in StudioApp): a key
  // the salesperson has dragged gets a NEGATIVE index so it sorts ahead of every un-dragged one
  // while keeping its own sequence, and anything untouched keeps its admin Zone-Types position
  // behind them. Enabled zones still come before disabled ones — that is the primary sort and was
  // here before; dragging only decides the order WITHIN those two groups.
  //
  // Declared HERE, above the Live Estimate tile, not next to the zone list it feeds. That tile is
  // an IIFE evaluated during render, so a const declared below it would be in the temporal dead
  // zone when the tile reads it — a ReferenceError, not a stale value.
  const orderedZoneKeys = useMemo(() => {
    const all = [...zoneKeys, ...customZones.map(cz => cz.id)];
    const rank = {};
    all.forEach((k, i) => { rank[k] = i; });
    (zoneOrder || []).forEach((k, i) => { rank[k] = i - (zoneOrder || []).length; });
    return all.slice().sort((a, b) =>
      ((enabledEls[a] ? 0 : 1) - (enabledEls[b] ? 0 : 1)) || ((rank[a] ?? Infinity) - (rank[b] ?? Infinity)));
  }, [zoneKeys, customZones, enabledEls, zoneOrder]);

  const [dragZone, setDragZone] = useState(null);   // key being dragged
  // After a swap, the next one waits until the zones have finished sliding (ZONE_SLIDE_MS): measuring mid-slide read
  // positions that were still moving, and swaps landing back to back were too fast to follow.
  const ZONE_SLIDE_MS = 280;
  const zoneSwapLockRef = useRef(0);
  // Commit a move by writing the FULL visible order, not just the moved key. A partial list would
  // be read back with the untouched keys falling behind the moved one, which silently undoes the
  // rest of the arrangement the next time the deal is opened.
  const moveZone = (from, to) => {
    if (!from || !to || from === to) return;
    const cur = orderedZoneKeys.slice();
    const i = cur.indexOf(from), j = cur.indexOf(to);
    if (i < 0 || j < 0) return;
    cur.splice(j, 0, cur.splice(i, 1)[0]);
    // Bail if nothing actually moved. This runs from dragover, which fires continuously while the
    // pointer sits over a card — without the guard every one of those events would setState with
    // an identical array and re-render the whole build in a loop.
    if (cur.length === orderedZoneKeys.length && cur.every((k, n) => k === orderedZoneKeys[n])) return;
    setZoneOrder(cur);
  };

  // ── FLIP: animate zones into their new places ──
  // Reordering is a layout change, so the cards would teleport. FLIP reads each card's position
  // before and after, puts it straight back where it was with a transform, then releases it —
  // the browser animates the transform, so what you see is the cards sliding up and down to make
  // room. Layout effect, not effect: the transform has to be applied in the same frame as the
  // reorder, or the jump is visible first.
  const zoneRectsRef = useRef({});
  useLayoutEffect(() => {
    const prev = zoneRectsRef.current;
    const next = {};
    orderedZoneKeys.forEach((k) => {
      const el = document.getElementById(`zone-${k}`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      next[k] = r.top;
      const was = prev[k];
      if (was == null || Math.abs(was - r.top) < 1) return;
      el.style.transition = "none";
      el.style.transform = `translateY(${was - r.top}px)`;
      requestAnimationFrame(() => {
        el.style.transition = `transform ${ZONE_SLIDE_MS}ms cubic-bezier(.2,.8,.2,1)`;
        el.style.transform = "";
      });
    });
    zoneRectsRef.current = next;
  }, [orderedZoneKeys]);
  // ── AUTO-SCROLL WHILE DRAGGING ──
  // The browser does not scroll the page during an HTML5 drag, so a zone could only ever be moved
  // as far as the current viewport reached — there was no way to drag one to the top of a long
  // build. Holding near the top or bottom edge now scrolls, accelerating as you get closer.
  // Driven by rAF rather than the dragover event itself: dragover fires at an inconsistent rate
  // (and stops entirely if the pointer holds still), which made the scroll stutter and stall.
  const dragScrollRef = useRef({ v: 0, el: null });
  useEffect(() => {
    if (!dragZone) return undefined;
    // The nearest scrollable ancestor, since Studio's scroller is not always the window.
    const findScroller = (node) => {
      for (let el = node; el && el !== document.body; el = el.parentElement) {
        const s = getComputedStyle(el);
        if (/(auto|scroll)/.test(s.overflowY) && el.scrollHeight > el.clientHeight + 4) return el;
      }
      return null;
    };
    dragScrollRef.current.el = findScroller(document.getElementById(`zone-${dragZone}`));
    // Speed is per SECOND, not per frame. Per frame meant a 120Hz screen scrolled at double the
    // rate of a 60Hz one, and any dropped frame showed up as a visible lurch.
    const EDGE = 120;            // how deep the trigger band reaches from each edge
    const MAX_PX_PER_SEC = 620;  // flat out, only in the last pixel of that band
    const onOver = (e) => {
      const h = window.innerHeight, y = e.clientY;
      // How far INTO the band the pointer is, 0 at the inner boundary and 1 at the very edge.
      const depth = y < EDGE ? -(1 - y / EDGE) : y > h - EDGE ? (1 - (h - y) / EDGE) : 0;
      // Squared, so it eases in. Linear meant crossing the boundary snapped straight to a
      // noticeable speed, which is what made it feel like it lurched rather than started.
      dragScrollRef.current.v = Math.sign(depth) * depth * depth * MAX_PX_PER_SEC;
    };
    let raf = 0, last = 0;
    const tick = (now) => {
      const { v, el } = dragScrollRef.current;
      // Real elapsed time, clamped: a background tab or a stalled frame can hand back a huge
      // delta, which would teleport the page on the next frame.
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      if (v && dt) {
        const px = v * dt;
        if (el) el.scrollTop += px; else window.scrollBy(0, px);
      }
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("dragover", onOver);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("dragover", onOver);
      cancelAnimationFrame(raf);
      dragScrollRef.current.v = 0;
    };
  }, [dragZone]);

  // ═══ LIVE PRICING TILE ═══ Sticky right column. Every figure is read from the same source
  // the rest of the page uses — grandTotal / totalCost() / transportCalc / cat / zoneTotal —
  // so it is a view, never a second calculation. Hidden entirely when costs are hidden.
  // A negotiated amount (Summary → Final negotiated amount) is the agreed price for the whole deal. On a
  // single-function deal that IS this build's total, so the headline shows it (owner ask: the system
  // estimate is not shown on the Build page). With more than one function the amount is for all of
  // them and has no meaning for one function's rail, so it is left alone.
  const negClient = (clientLedger||[]).find(c=>c.id===activeClientId);
  // The negotiated amount as agreed - a build edit no longer moves it (owner ask 2026-10-31); the edit's change waits on
  // Summary as a small "+/− ₹X" for someone to add it.
  const negBase = Number(negClient?.negotiatedAmount) || 0;
  const negAmt = negBase > 0 ? Math.round(negBase) : 0;
  const showNeg = negAmt > 0 && (extraFunctions||[]).length === 0;
  const shownTotal = showNeg ? negAmt : grandTotal;
  const PRICING_TILE = showCosts && (()=>{
    const rule = isDark ? "rgba(255,255,255,0.07)" : "rgba(26,26,46,0.07)";
    // orderedZoneKeys, so a drag reorders this rail at the same moment it reorders the zones
    // below. The comment underneath already promised these two agree; before zone dragging
    // existed both happened to read the same admin order, so nothing had to enforce it.
    const rows = orderedZoneKeys
      .filter(k=>enabledEls[k])
      .map(k=>{
        const cz = customZones.find(c=>c.id===k);
        return { k, label: (cz ? cz.name : (zoneLabelsD[k]||{}).label) || k, amt: zoneTotal(k) };
      });
    // Left in the order the zones are laid out below, NOT ranked by amount. Ranking meant the
    // estimate and the page disagreed about where a zone was, so checking a figure against its
    // zone was a hunt down a list that reshuffled itself whenever a price changed. The build order
    // is the order the salesperson is thinking in.
    const zonesSum = rows.reduce((a,r)=>a+r.amt,0);
    // While the rate tables are still arriving, EVERY figure on this card is a real sum over an
    // incomplete dataset — not just the headline. So the whole card goes to a skeleton rather than
    // showing some numbers and hiding others, which would be the most misleading of the three
    // options: a settled-looking zone list under a loading total reads as trustworthy.
    // A bar sized to the figure it replaces, so nothing moves when the real number lands.
    const bar = (w) => <span style={{display:"inline-block",width:w,height:10,borderRadius:5,background:isDark?"rgba(255,255,255,0.11)":"rgba(26,26,46,0.09)",animation:"pt-pulse 1.15s ease-in-out infinite"}}/>;
    const line = (label, value, opts={}) => (
      <div style={{display:"flex",alignItems:"baseline",gap:8,padding:"5px 0",fontSize:11.5,color:opts.strong?textP:textS}}>
        <span style={{flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontWeight:opts.strong?600:400}}>{label}</span>
        <span style={{fontWeight:opts.strong?700:600,color:textP,fontVariantNumeric:"tabular-nums"}}>{pricingReady?value:bar(opts.strong?62:52)}</span>
      </div>
    );
    return (
      <div className="pt-card" style={{...S.card,padding:0,overflow:"hidden",boxShadow:isDark?"0 1px 2px rgba(0,0,0,0.45), 0 10px 26px -12px rgba(0,0,0,0.6)":"0 1px 2px rgba(26,26,46,0.06), 0 10px 26px -12px rgba(26,26,46,0.2)"}}>
        {/* Gilt rule, matching the Event Info sheet */}
        <div style={{height:3,background:`linear-gradient(90deg,${accent},${accent}66 42%,transparent)`}}/>
        <div style={{padding:"13px 15px",borderBottom:`1px solid ${rule}`}}>
          {/* Its own Hide, mirroring the filter panel's. Same markup and the same rail-btn class, so
              the two read as one control repeated rather than two different affordances. */}
          <div style={{display:"flex",alignItems:"center",gap:8}}>
            <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1.2,textTransform:"uppercase",color:textS}}>Live estimate</div>
            <span className="rail-btn" onClick={()=>setRightRailOpen(false)} title="Hide the estimate and widen the build"
              style={{marginLeft:"auto",display:"inline-flex",alignItems:"center",gap:4,cursor:"pointer",fontSize:9.5,fontWeight:700,letterSpacing:0.4,
                textTransform:"uppercase",color:textS,padding:"3px 7px",borderRadius:7,border:`1px solid ${border}`,whiteSpace:"nowrap"}}>
              Hide<span style={{display:"inline-flex",transform:"rotate(-90deg)"}}><IconChevron size={10}/></span>
            </span>
          </div>
          <div style={{display:"flex",alignItems:"baseline",gap:8,marginTop:5,flexWrap:"wrap",minHeight:29}}>
            {pricingReady
              ? <>
                  <div style={{fontSize:23,fontWeight:700,color:textP,letterSpacing:-0.6,fontVariantNumeric:"tabular-nums"}}>{fmt(shownTotal)}</div>
                  <span style={{fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:6,background:cat.bg,color:cat.color}}>{cat.label}</span>
                  {showNeg&&<span style={{fontSize:9.5,fontWeight:700,letterSpacing:0.4,textTransform:"uppercase",color:textS}}>negotiated</span>}
                </>
              /* The tier chip is held back with the number. It is derived from the total, so on seed
                 defaults it can read Platinum on a deal that is actually Gold — a wrong word is
                 stickier than a wrong figure. */
              : <>
                  <span style={{display:"inline-block",width:132,height:22,borderRadius:7,background:isDark?"rgba(255,255,255,0.11)":"rgba(26,26,46,0.09)",animation:"pt-pulse 1.15s ease-in-out infinite"}}/>
                  <span style={{fontSize:9.5,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",color:textS}}>Loading rates…</span>
                </>}
          </div>
        </div>
        {/* Decor's own breakdown comes first — by zone, then its subtotal — so the summary lines
            below (Transport/Genset/Fee) read as what's added ON TOP of decor, not a disconnected
            headline sitting above a detail list that repeats it. */}
        <div style={{padding:"11px 15px",borderBottom:`1px solid ${rule}`}}>
          <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:4}}>
            <span style={{fontSize:9.5,fontWeight:700,letterSpacing:1.1,textTransform:"uppercase",color:textS}}>By zone</span>
            {rows.length>0&&<span style={{marginLeft:"auto",fontSize:9,fontWeight:700,padding:"1px 6px",borderRadius:5,background:isDark?"rgba(201,169,110,0.18)":"#F6E7C8",color:zpGold,border:`1px solid ${accent}44`}}>{rows.length}</span>}
          </div>
          {rows.length===0
            ? <div style={{fontSize:11,color:textS,lineHeight:1.5,padding:"3px 0"}}>No zones switched on yet — turn one on below and its cost appears here.</div>
            : rows.map(r=>(
              <div key={r.k} className="pt-row" style={{display:"flex",alignItems:"baseline",gap:8,padding:"4px 6px",margin:"0 -6px",borderRadius:6,fontSize:11.5}}>
                <span style={{width:3,height:3,borderRadius:"50%",background:accent,flexShrink:0,marginBottom:2}}/>
                <span style={{flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",color:textS}}>{r.label}</span>
                <span style={{fontWeight:600,color:textP,fontVariantNumeric:"tabular-nums"}}>{fmt(r.amt)}</span>
              </div>
            ))}
        </div>
        <div style={{padding:"9px 15px",borderTop:`1px solid ${rule}`}}>
          {/* Genset/Power split out of Transport's own total (transportCalc.truckTotal is the truck-
              only figure; transportCalc.gensetCost is already the guest-billed genset portion) — same
              reasoning the Agency Fee row below already uses: a cost folded silently into a bigger
              number upstream reads as missing, not included, the moment someone tries to reconcile it. */}
          {line("Transport", fmt(transportCalc.truckTotal))}
          {line("Genset / Power", fmt(transportCalc.gensetCost))}
          {line(`Design and Management Fee`, fmt(agencyFeeAmt))}
        </div>
      </div>
    );
  })();
  // ═══ REFERENCE-BANNER UPLOAD ═══ Upload used to sit per zone, in the photo-strip header. It now
  // lives once, on the reference banner. handleZoneUpload and applyZoneUpload still key everything
  // off a zone, so a page-level control needs a target: default to the first switched-on zone, and
  // the review modal offers a picker to change it before applying. With no zone on there is nothing
  // to apply to, so the control says that instead of silently doing nothing.
  const _allZoneKeys = [...zoneKeys, ...customZones.map(cz => cz.id)];
  const uploadTargetZone = (uploadZone && enabledEls[uploadZone] && _allZoneKeys.includes(uploadZone))
    ? uploadZone
    : (_allZoneKeys.find(k => enabledEls[k]) || null);
  const uploadTargetLabel = uploadTargetZone
    ? (customZones.find(cz => cz.id === uploadTargetZone)?.name || zoneLabelsD[uploadTargetZone]?.label || uploadTargetZone)
    : "";
  // zoneKey → the area name its photos are tagged with, so applyZoneUpload can tag an upload INTO
  // the zone it lands in (duplicate zones resolve through their source zone, same as everywhere).
  const uploadAreaFor = (key) => { const cz = customZones.find(c => c.id === key); return areaNamesFor(cz?.sourceType || key)[0] || ""; };
  const BANNER_UPLOAD = (
    <label className="zone-upload" data-busy={(zoneUploading || !uploadTargetZone) ? "1" : "0"}
      title={uploadTargetZone
        ? `Upload a client photo — goes to ${uploadTargetLabel}, changeable in the review step`
        : "Switch on a zone first — an upload has to land somewhere"}
      style={{padding:"6px 14px",borderRadius:8,
        // Filled once it can actually do something. As a faint outline on a faint background it read
        // as decoration; this is the one action on the banner, so it should look like one. The
        // no-zone state keeps the old ghost treatment — dimming a solid button just looks broken.
        border:uploadTargetZone?"none":`1px solid ${accent}60`,
        background:uploadTargetZone?(zoneUploading?accent+"CC":accent):"transparent",
        color:uploadTargetZone?(isDark?"#1a1a2e":"#fff"):accent,
        boxShadow:uploadTargetZone?`0 2px 8px -3px ${accent}`:"none",
        fontSize:10.5,fontWeight:700,opacity:uploadTargetZone?1:0.45,
        cursor:!uploadTargetZone?"not-allowed":zoneUploading?"wait":"pointer",
        display:"inline-flex",alignItems:"center",gap:4,whiteSpace:"nowrap"}}>
      {zoneUploading?"Uploading…":<><IconCamera size={11}/>Upload{uploadTargetLabel&&<span style={{fontWeight:600,opacity:0.85,maxWidth:130,overflow:"hidden",textOverflow:"ellipsis"}}>· {uploadTargetLabel}</span>}</>}
      <input type="file" accept="image/*" style={{display:"none"}} disabled={!!zoneUploading||!uploadTargetZone}
        onChange={e=>{const f=e.target.files?.[0];if(f&&uploadTargetZone)handleZoneUpload(uploadTargetZone,f,uploadAreaFor);e.target.value="";}}/>
    </label>
  );
  // Wider than S.main's 1200px cap, which left ~350px of dead gutter either side on a desktop
  // monitor and pushed the filter rail far off the left edge. Matches the Browse page.
  return (
  <div className={railShown?"bd-view":"bd-view bd-folded"} data-rail-motion={railMotion||undefined} style={{...S.main,maxWidth:leftRailOpen?"calc(1800px + var(--sb-pw, 0px))":1800}}
    data-past-locked={pastLocked ? "" : undefined}
    onKeyDownCapture={pastLocked ? blockPastLockedInput : undefined} onPasteCapture={pastLocked ? blockPastLockedInput : undefined}
    onDropCapture={pastLocked ? blockPastLockedInput : undefined} onCutCapture={pastLocked ? blockPastLockedInput : undefined}>
    <style>{filterCSS + `
/* ═══════════ THE PANEL SHELL ═══════════
   Browse's ground and column, brought across so the two steps are one product. Every rule here is
   its counterpart with bd- names; the shared bits (--sb-pw, data-sb-rail) keep their Browse names
   on purpose, so the header needs one set of rules rather than two that can drift.
   ── THE PAGE WASH ── fixed, so it does not scroll its colour away and leave the lower half bare.
   z-index 0, NOT -1: negative would put it behind S.app's opaque background and be painted over. */
/* ── KEEP THIS LAYER ── A hidden tab has its compositing layers discarded, and coming back rebuilds
   them: here that means re-rasterising 80px-blurred blobs and a blend-mode stack, which shows as a
   flash on fast tab switching. translateZ(0) plus backface-visibility promotes the wash to a layer
   of its own and keeps it there; contain:paint stops its repaints escaping into the page. */
.bd-wash{position:fixed;inset:0;z-index:0;pointer-events:none;overflow:hidden;
    transform:translateZ(0);backface-visibility:hidden;contain:paint;
  background:${isDark ? "#0F0F1A" : "#FAF9F6"}}
/* EVERY sibling of the wash has to be lifted above it. A positioned layer at z-index 0 paints over
   the inline content of un-positioned blocks, and unlike Browse — where the whole page lives inside
   one .sb-layout — Build has real content outside its layout row: the step header, the title, the
   date line. Those were being painted over completely, which is a blank page with a pretty
   background on it. Excluding the three decoration layers so they keep their own z-indices (the
   shadow at 39 must stay under the panel, the gold edge at 51 above the header). */
.bd-view > *:not(.bd-wash):not(.bd-rail-shadow):not(.bd-rail-edge):not(.bd-scrim){position:relative;z-index:1}
/* Blend mode dropped in light mode — see the long note on .ei-wash span in StudioEventInfo. Same
   blobs, same near-white ground, same per-frame backdrop re-composite when they move. */
.bd-wash span{position:absolute;display:block;filter:blur(80px);
  mix-blend-mode:${isDark ? "multiply" : "normal"}}
.bd-wash-a{width:760px;height:700px;top:-190px;left:calc(var(--sb-pw) - 150px);
  border-radius:62% 38% 46% 54% / 54% 47% 53% 46%;
  background:radial-gradient(circle,rgba(201,169,110,0.38) 0%,rgba(201,169,110,0) 70%)}
.bd-wash-b{width:640px;height:700px;top:110px;right:-170px;
  border-radius:41% 59% 66% 34% / 38% 62% 38% 62%;
  background:radial-gradient(circle,rgba(214,158,140,0.32) 0%,rgba(214,158,140,0) 72%)}
.bd-wash-c{width:740px;height:660px;top:540px;left:calc(var(--sb-pw) + 12%);
  border-radius:55% 45% 33% 67% / 61% 39% 61% 39%;
  background:radial-gradient(circle,rgba(124,92,214,0.20) 0%,rgba(124,92,214,0) 74%)}
/* The strip under the bar had no blob and no band in it — the first thing the eye lands on was the
   only bare part of the page. Same drifting gradient the header carries, so they read as one. */
.bd-wash-top{position:absolute;top:0;left:0;right:0;height:330px;pointer-events:none;
  mix-blend-mode:multiply;filter:blur(34px);
  background:linear-gradient(100deg,rgba(124,92,214,0) 0%,rgba(201,169,110,0.22) 22%,
    rgba(214,158,140,0.17) 50%,rgba(124,92,214,0.19) 76%,rgba(124,92,214,0) 100%);
  background-size:230% 100%;animation:bdSheen 30s ease-in-out infinite alternate}
@keyframes bdSheen{from{background-position:0% 50%}to{background-position:100% 50%}}
/* Blurred hard, which is what turns five stroked paths into folds of light rather than five fat
   curves. An svg, not a span, so the blob rule above does not also catch it. */
.bd-bands{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;filter:blur(24px)}
.bd-grain{position:absolute;inset:0;pointer-events:none;opacity:.5;mix-blend-mode:multiply;
  background-image:${GRAIN_URL};background-size:220px 220px}
.bd-band{transform-box:view-box;transform-origin:center;will-change:transform}
.bd-band-0{animation:bdBand0 34s ease-in-out infinite alternate}
.bd-band-1{animation:bdBand1 45s ease-in-out infinite alternate}
.bd-band-2{animation:bdBand2 38s ease-in-out infinite alternate}
.bd-band-3{animation:bdBand3 53s ease-in-out infinite alternate}
.bd-band-4{animation:bdBand4 41s ease-in-out infinite alternate}
@keyframes bdBand0{from{transform:translate(0,0) scaleY(1)}to{transform:translate(-72px,18px) scaleY(1.1)}}
@keyframes bdBand1{from{transform:translate(0,0) scaleY(1.06)}to{transform:translate(86px,-24px) scaleY(0.94)}}
@keyframes bdBand2{from{transform:translate(0,0) scaleY(0.96)}to{transform:translate(-94px,14px) scaleY(1.12)}}
@keyframes bdBand3{from{transform:translate(0,0) scaleY(1.08)}to{transform:translate(64px,-30px) scaleY(0.95)}}
@keyframes bdBand4{from{transform:translate(0,0) scaleY(1)}to{transform:translate(-78px,22px) scaleY(1.09)}}
/* ── THE COLUMN ──
   --sb-pw is the one number: panel width AND content offset. It lives on :root because the header
   needs it too and the header is a sibling of this view, not a descendant. */
/* ── FLUID, NOT STEPPED ──
   --sb-pw used to be 392px with breakpoints stepping it to 300 and 322. Steps have CLIFFS: one pixel
   either side of a threshold gave completely different layouts, which is exactly how an iPad Pro at
   1194 ended up with the full desktop panel and a 490px work column while an iPad Air at 1180 was
   fine. clamp() removes the cliff — the panel is a share of the viewport, bounded at both ends, so
   every width in between gets something sensible without anyone having to have guessed that width.
     260px floor  — below this the filter pills stop fitting two to a row
     26vw         — the share; 310px on an 11" iPad, 374px at 1440, capped by the ceiling above that
     392px ceiling— what it was designed at; more would just be a wider photograph
   Only the OVERLAY decision keeps a breakpoint, because that is a change of behaviour rather than of
   size and there is no continuous version of it. */
:root{--sb-pw:clamp(260px, 26vw, 392px)}
.bd-view.bd-folded{--sb-pw:0px}
/* The estimate rail scales the same way, for the same reason. Inline width:258 is overridden here so
   there is one rule for it instead of a value repeated per breakpoint. */
.bd-rail-r{width:clamp(178px, 15vw, 258px) !important}
/* Below 1080 the estimate rail stacks under the build, out of sight while building (QA 2026-12-15, iPad portrait): a small
   total pill stays at the bottom-left instead, and a tap jumps to the full estimate. Hidden where the rail is beside the build. */
.bd-est-pill{display:none}
@media (max-width:1080px){.bd-est-pill{display:inline-flex}.bd-view{padding-bottom:72px}}
/* Portrait tablet: the closed Photo Filters tab took a whole row of its own (with ~170px of empty height) above the build.
   It becomes a small chip over the bottom-left corner, above the estimate pill, and the build starts at the top. */
@media (max-width:900px){
  .rail-tab-left{position:fixed !important;left:16px;bottom:70px;top:auto !important;z-index:40;width:auto !important;min-height:40px;
    flex-direction:row !important;gap:8px !important;padding:0 14px !important;border-radius:20px !important;box-shadow:0 8px 24px -8px rgba(26,26,46,0.35)}
  .rail-tab-left > span{writing-mode:horizontal-tb !important;transform:none !important}
}
/* box-sizing explicitly: the width IS --sb-pw and the content is offset by --sb-pw, so the padding
   has to live inside that width. Left to content-box the horizontal padding makes the real panel
   wider than the offset and the curve sits on top of the first column of cards.
   Extra right padding because the curve eats that edge — a control under it would be unreachable. */
/* The rail itself does NOT scroll — overflow:hidden. Its job is the ground: the gradient, the
   photograph, the curve, all running the full height of the viewport and passing behind the bar.
   The SCROLLING happens in .bd-rail-scroll below, which starts beneath the header. */
.bd-rail-l{position:fixed !important;left:0;top:0;box-sizing:border-box;
  width:var(--sb-pw) !important;height:100vh;height:100svh !important;max-height:none !important;
  border-radius:0;clip-path:url(#bdBrandCurve);z-index:40;
  background:linear-gradient(160deg,#0F0F1A 0%,#191430 52%,#241a46 100%);
  padding:0;overflow:hidden;isolation:isolate}
/* ── WHY THE SCROLLER IS ITS OWN BOX ──
   The rail used to scroll itself, with padding-top clearing the header. Padding scrolls away with
   the content — so the moment you moved the panel, "YOUR EVENT" and Hide rode up INTO the header
   band. The bar is transparent over this column, so nothing hid them: they landed on top of the
   logo and the Studio/IMS chips.
   Absolutely positioned with top set to the measured header height, the scrollport simply BEGINS
   below the bar. Content cannot reach that band because the box it lives in does not extend into
   it — no padding to scroll away, and nothing to get the sums wrong.
   Horizontal padding moved here with it; the right side stays generous because the curve eats that
   edge and a control under it would be unreachable. */
/* overscroll-behavior:contain is the important one. Without it, reaching the end of the panel's
   scroll CHAINS the gesture to the page — so scrolling the filters up carried on into the document
   and took the whole screen with it, which on iOS the rubber-band then exaggerates. contain stops
   the scroll at this box's own ends.
   -webkit-overflow-scrolling:touch restores momentum inside the panel on iOS; without it a nested
   scrollport there feels stuck compared to the page. */
.bd-rail-scroll{position:absolute;left:0;right:0;bottom:0;z-index:2;
  overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
  scrollbar-width:none;
  padding:14px 68px 20px 22px;display:flex;flex-direction:column;gap:14px}
.bd-rail-scroll::-webkit-scrollbar{display:none}
.bd-rail-img{position:absolute;inset:-4%;z-index:0;background-size:cover;background-position:center}
.bd-rail-veil{position:absolute;inset:0;z-index:1;pointer-events:none;
  background:linear-gradient(180deg,rgba(9,9,20,0.66) 0%,rgba(11,9,24,0.52) 42%,rgba(9,9,20,0.34) 72%,rgba(9,9,20,0.46) 100%)}
/* A lit edge down the left, so the panel catches light on one side instead of reading as a cut-out. */
.bd-rail-l::after{content:"";position:absolute;top:0;bottom:0;left:0;width:1px;z-index:3;
  pointer-events:none;background:linear-gradient(180deg,transparent,rgba(255,255,255,0.14) 22%,rgba(255,255,255,0.14) 78%,transparent)}
/* The cast shadow. Not box-shadow — the clip-path cuts that away with the shape, so it would trace
   a rectangle rather than the curve. The same path, filled once and blurred. */
/* z-index 0, not Browse's 39. Build's panel lives INSIDE .bd-layout, which the lift rule above puts
   at z-index 1 — so the shadow has to be below 1 to stay behind the panel and behind the content it
   bleeds onto. It still lands above the wash, which is also 0 but earlier in the DOM. */
.bd-rail-shadow{position:fixed;top:0;left:0;width:var(--sb-pw);height:100vh;height:100svh;z-index:0;
  pointer-events:none;filter:blur(24px);opacity:.55;transform:translateX(9px)}
.bd-rail-shadow svg{display:block;width:100%;height:100%}
/* The gold line on the seam. Above the header (50) so the bar's 3px overlap cannot bury it.
   vector-effect pins the stroke to screen pixels — without it, stretching a 1x1 box to the panel
   stretches the stroke into a wedge. overflow visible because the path sits ON x=1, so half the
   stroke falls outside the viewBox and would be clipped away down its whole length. */
.bd-rail-edge{position:fixed;top:0;left:0;width:var(--sb-pw);height:100vh;height:100svh;z-index:51;
  pointer-events:none;filter:drop-shadow(0 0 5px rgba(201,169,110,0.45)) drop-shadow(0 0 14px rgba(201,169,110,0.22))}
.bd-rail-edge svg{display:block;width:100%;height:100%;overflow:visible}
/* ── GLASS ──
   A light film, not a dark one: on near-black ink a darker card is a darker rectangle on a dark
   rectangle. Heavy blur so what shows through is colour and not detail, saturation past 100 so the
   candlelight stays warm, a diagonal sheen because a flat fill never looks like a pane, and a bright
   top edge over a dark cast to put it ABOVE the panel rather than in it. */
.bd-rail-l .sb-panel{backdrop-filter:blur(26px) saturate(165%);-webkit-backdrop-filter:blur(26px) saturate(165%);
  background-image:linear-gradient(147deg,rgba(255,255,255,0.11) 0%,rgba(255,255,255,0.025) 46%,rgba(255,255,255,0.06) 100%) !important;
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.24), inset 0 -1px 0 rgba(255,255,255,0.05),
    0 2px 6px rgba(0,0,0,0.34), 0 22px 48px -16px rgba(0,0,0,0.8)}
.bd-rail-l .sb-panel::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:4;
  border-radius:inherit;
  background:radial-gradient(130% 62% at 0% 0%,rgba(201,169,110,0.15) 0%,rgba(201,169,110,0.04) 38%,transparent 68%)}
/* ── THE PANEL MUST NOT BE THE SHOCK ABSORBER ──
   The rail is a fixed-height flex column, and the filter card was its only child that could shrink:
   the event block and the reference card are both flex-shrink:0. So on a shorter window everything
   that did not fit came out of the filters, and they collapsed to a single VENUE row with a
   scrollbar — while the video above them kept every pixel.
   It no longer shrinks, and its inline max-height (set from the sticky-rail measurement, which
   stopped meaning anything once the rail became fixed and full-height) is dropped. The rail's own
   overflow-y handles the overflow, so there is ONE scrollbar for the column instead of a scrollport
   nested inside a scrollport. */
.bd-rail-l .sb-panel{max-height:none !important;flex:0 0 auto}
.bd-rail-l .sb-panel .sb-scroll{overflow:visible !important;max-height:none !important}
.bd-rail-l .sb-panel .sb-head{border-radius:8px}
.bd-rail-l .sb-panel .sb-scroll > div{border-bottom-color:rgba(255,255,255,0.13) !important}
.bd-rail-l .sb-rcard{backdrop-filter:blur(16px) saturate(150%);-webkit-backdrop-filter:blur(16px) saturate(150%);
  background:${pCard} !important;border:1px solid ${pBorder} !important;color:${PANEL_INK};
  box-shadow:inset 0 1px 0 rgba(255,255,255,0.14), 0 10px 26px -12px rgba(0,0,0,0.7)}
/* ── THE HEADER, OVER THE PANEL ──
   Done in the header's OWN background rather than by blanking it and repainting with a pseudo —
   that leaves the bar with no background at all, and one thing going wrong drops the whole header
   onto the page. The var() fallback is the safety: if --sb-pw ever fails to resolve it reads 0px,
   both stops collapse to the left edge, and the bar paints solid across its full width.
   The cut starts 16px early (3px was enough for a one-row bar; the function row makes it taller, and by its bottom the curve has drawn in ~5–9px) because the panel's edge is a CURVE and this cut is a straight line — by
   the bottom of the bar the curve has drawn in to ~99.4%, and a cut at exactly --sb-pw left a strip
   of page showing between them. The overlap lands on panel ink, which is dark either way.
   background-origin AFTER the shorthand, because the shorthand resets it — and it must be
   border-box, or the 24px of header padding shifts the whole gradient and reopens the gap. */
:root[data-sb-rail="1"] .sa-sheen{left:var(--sb-pw,0px) !important}
:root[data-sb-rail="1"] .sa-fnrow{margin-left:var(--sb-pw,0px);flex-basis:calc(100% - var(--sb-pw,0px)) !important}
/* The row starts at --sb-pw PLUS the header's own left padding, so its gold hairline stopped short of
   the panel edge and left a gap beside FUNCTION. Carry the line back across that padding (24 / 14 / 11px,
   matching .sa-header's breakpoints in StudioApp) so it meets the panel. */
:root[data-sb-rail="1"] .sa-fnrow{position:relative}
:root[data-sb-rail="1"] .sa-fnrow::before{content:"";position:absolute;top:-1px;right:100%;width:24px;height:1px;background:rgba(201,169,110,0.12);pointer-events:none}
@media (max-width:1180px){:root[data-sb-rail="1"] .sa-fnrow::before{width:14px}}
@media (max-width:840px){:root[data-sb-rail="1"] .sa-fnrow::before{width:11px}}
:root[data-sb-rail="1"] .sa-header{box-shadow:none !important;border-bottom-color:transparent !important;
  background:linear-gradient(90deg,rgba(0,0,0,0) 0,rgba(0,0,0,0) calc(var(--sb-pw,0px) - 16px),
    ${isDark?"#0A0A14":"#0A0619"} calc(var(--sb-pw,0px) - 16px),${isDark?"#07070D":"#130A2E"} 100%) !important;
  background-origin:border-box !important}
/* ── THE TITLE ──
   Same display serif as Event Info's and Browse's, so the four steps are set in one voice.
   !important because StudioApp sets font-family on the universal selector with !important.
   The rule beneath is Event Info's: a solid run, a diamond, then a fade, so it does not read as an
   underline that got cut off. */
.bd-hero-face{font-family:'Cormorant Garamond','Playfair Display',Georgia,serif !important;font-style:italic}
/* The date's pricing category (King's / Perfect / Filler) as one glowing icon beside the date; the words
   appear on hover or keyboard focus. --tone is the category colour. The tip hangs off the badge's RIGHT edge and opens
   leftwards: the badge sits near the panel's right side, and a tip opening rightwards ran under the page sheet beside it. */
.bd-datebadge{position:relative;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;width:24px;height:24px;border-radius:999px;color:var(--tone);background:color-mix(in srgb,var(--tone) 16%,transparent);border:1px solid color-mix(in srgb,var(--tone) 55%,transparent);cursor:help;outline:none;animation:bdDateGlow 2.8s ease-in-out infinite}
.bd-datebadge svg{filter:drop-shadow(0 0 4px var(--tone))}
.bd-datebadge:focus-visible{box-shadow:0 0 0 2px color-mix(in srgb,var(--tone) 70%,transparent)}
.bd-datebadge::after{content:attr(data-tip);position:absolute;top:calc(100% + 8px);right:-6px;z-index:30;width:max-content;max-width:min(220px,calc(100vw - 80px));text-align:left;padding:6px 10px;border-radius:8px;background:rgba(14,14,22,0.96);border:1px solid rgba(255,255,255,0.14);color:#F2EEE6;font-size:11.5px;font-weight:600;line-height:1.35;letter-spacing:0;white-space:normal;box-shadow:0 8px 22px rgba(0,0,0,0.45);opacity:0;transform:translateY(-3px);pointer-events:none;transition:opacity .16s cubic-bezier(0.23,1,0.32,1),transform .16s cubic-bezier(0.23,1,0.32,1)}
.bd-datebadge:hover::after,.bd-datebadge:focus-visible::after{opacity:1;transform:none}
@keyframes bdDateGlow{0%,100%{box-shadow:0 0 6px color-mix(in srgb,var(--tone) 40%,transparent)}50%{box-shadow:0 0 15px color-mix(in srgb,var(--tone) 85%,transparent)}}
@media (prefers-reduced-motion: reduce){.bd-datebadge{animation:none;box-shadow:0 0 10px color-mix(in srgb,var(--tone) 60%,transparent)}.bd-datebadge::after{transition:none}}
.bd-title-rule{display:flex;align-items:center;gap:9px;margin-top:14px;width:100%;max-width:520px}
.bd-tr-seg{height:2.5px;border-radius:2px;width:80px;flex-shrink:0;background:${isDark?"#D9BE86":"#8A6A2F"}}
.bd-tr-dia{width:8px;height:8px;flex-shrink:0;transform:rotate(45deg);background:${isDark?"#D9BE86":"#8A6A2F"}}
.bd-tr-fade{height:2.5px;border-radius:2px;flex:1;
  background:linear-gradient(90deg,${isDark?"#D9BE86":"#8A6A2F"},${isDark?"#D9BE86":"#8A6A2F"}A6 58%,transparent)}
/* Element rows are very wide, so name-left / controls-right leaves a long void.
   A hover track lets the eye follow one row across it. */
/* ═══ RAIL TABS ═══ A folded rail, and the control that folds them. */
.rail-tab{transition:border-color .18s ease, background-color .18s ease, box-shadow .2s ease}
.rail-tab:hover{border-color:${accent} !important;background:${isDark?"rgba(201,169,110,0.08)":"rgba(201,169,110,0.06)"} !important;
  box-shadow:${isDark?"0 8px 18px -12px rgba(0,0,0,0.7)":"0 8px 18px -12px rgba(26,26,46,0.22)"}}
.rail-btn{transition:border-color .16s ease, color .16s ease, background-color .16s ease}
.rail-btn:hover{border-color:${accent} !important;color:${accent} !important;
  background:${isDark?"rgba(201,169,110,0.1)":"rgba(201,169,110,0.08)"} !important}
@media (prefers-reduced-motion: reduce){.rail-tab,.rail-btn{transition:none}}
/* ═══ SECTION TILES ═══ The four entry points into a zone body, all in one row. They share the
   build column with two 258px rails, so they fall back to 2×2 and then to a single column rather
   than squashing "Truss & Masking" into an ellipsis. */
/* Flower Palette + Fabric Palette dropdown rows. The chosen row keeps its own inline tint (data-on), so hover only
   lights the others, and the colour dot grows a touch so the row reads as the one being pointed at. */
/* the two palette pills: lift a ring on hover (scale stays in the list so the press spring from index.css still animates) */
.pal-pill{transition:scale .42s var(--ease-spring),border-color .15s ease,box-shadow .2s ease}
@media (hover:hover){.pal-pill:hover{border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}22}}
@media (prefers-reduced-motion: reduce){.pal-pill{transition:none}}
.fp-opt{transition:background .12s ease,color .12s ease}
.fp-opt > span:first-child{transition:transform .12s ease}
.fp-opt:not([data-on="1"]):hover{background:rgba(201,169,110,0.12) !important}
.fp-opt:hover > span:first-child{transform:scale(1.15)}
.fp-clear:hover{background:rgba(225,29,72,0.08) !important;color:#E11D48 !important}
.sec-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:9px;margin-bottom:12px}
@media (max-width:1200px){.sec-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media (max-width:700px){.sec-grid{grid-template-columns:minmax(0,1fr)}}
/* ══════════════ RESPONSIVE ══════════════
   Build is the tightest screen in Studio: a 392px fixed panel on the left and a 258px estimate rail
   on the right, either side of the zone column. That is 650px of furniture, which a desktop absorbs
   and nothing smaller can.
   The panel keeps its whole design at every size — curve, photograph, gold edge. What changes is
   whether it RESERVES space or OVERLAYS it, and that is the only honest lever: below about 840 there
   is not enough width for both a column of filters and a column of work.
   The desktop scrim never renders (display:none) — there is nothing behind the panel there. */
.bd-scrim{display:none}
/* ── PANEL SLIDE ── (index.css has the spring). Only while the root carries data-rail-motion, so a first load / step change
   never animates; transform + opacity only. The shadow keeps its own translateX(9px) and .55 opacity at the end of its slide. */
@keyframes bd-rail-in { from { transform: translateX(-28px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes bd-rail-out { from { transform: none; opacity: 1; } to { transform: translateX(-28px); opacity: 0; } }
@keyframes bd-shadow-in { from { transform: translateX(-19px); opacity: 0; } to { transform: translateX(9px); opacity: .55; } }
@keyframes bd-shadow-out { from { transform: translateX(9px); opacity: .55; } to { transform: translateX(-19px); opacity: 0; } }
@keyframes bd-col-open { from { opacity: .8; } to { opacity: 1; } }
@keyframes bd-col-close { from { opacity: .8; } to { opacity: 1; } }
.bd-view[data-rail-motion="open"] .bd-rail-l, .bd-view[data-rail-motion="open"] .bd-rail-edge { animation: bd-rail-in 380ms var(--ease-drawer) both; }
.bd-view[data-rail-motion="open"] .bd-rail-shadow { animation: bd-shadow-in 380ms var(--ease-drawer) both; }
.bd-view[data-rail-motion="open"] .bd-col { animation: bd-col-open 320ms var(--ease-out) both; }
.bd-view[data-rail-motion] .bd-rail-l.bd-closing, .bd-view[data-rail-motion] .bd-rail-edge.bd-closing { animation: bd-rail-out 240ms var(--ease-out) both; pointer-events: none; }
.bd-view[data-rail-motion] .bd-rail-shadow.bd-closing { animation: bd-shadow-out 240ms var(--ease-out) both; }
.bd-view[data-rail-motion="close"] .bd-col { animation: bd-col-close 320ms var(--ease-out) both; }
/* While the build column glides (FLIP in the layout effect), on a close it starts d px to the right of where it ends - clip
   that overhang so the page never grows a sideways scrollbar for those 320ms. clip, not hidden: no scroll container, so the
   fixed panel and the sticky estimate rail are untouched. */
.bd-view[data-rail-motion] { overflow-x: clip; }
.bd-view .bd-scrim.bd-closing { pointer-events: none; opacity: 0; transition: opacity 260ms ease; }
/* Live Estimate rail <-> its folded tab. The rail slides in from the right edge and fades; the tab fades up where the rail was.
   Mounted-only animations (the rail / tab mount on the toggle), so a first load never plays the rail one. 'backwards', not 'both': once
   it has played nothing stays filled, so the tall estimate rail is not left on its own compositor layer (soft text, extra memory). */
@keyframes bd-rail-r-in { from { transform: translateX(26px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes bd-rail-r-out { from { transform: none; opacity: 1; } to { transform: translateX(26px); opacity: 0; } }
@keyframes bd-rail-r-up-in { from { transform: translateY(14px); opacity: 0; } to { transform: none; opacity: 1; } }
@keyframes bd-rail-r-up-out { from { transform: none; opacity: 1; } to { transform: translateY(14px); opacity: 0; } }
@keyframes bd-tab-in { from { transform: translateX(10px) scale(.96); opacity: 0; } to { transform: none; opacity: 1; } }
.bd-rail-r.bd-rail-r-in { animation: bd-rail-r-in 380ms var(--ease-drawer) backwards; }
.bd-rail-r.bd-rail-r-out { animation: bd-rail-r-out 240ms var(--ease-out) both; pointer-events: none; }
.bd-tab-in { animation: bd-tab-in 320ms var(--ease-drawer) backwards; }
/* The leaving rail: fixed at the spot it had, out of the layout. !important to beat the stacked-layout rules (static / 100% wide). */
.bd-rail-r.bd-rail-ghost { position: fixed !important; left: var(--gx); top: var(--gy); width: var(--gw) !important; max-height: none !important; z-index: 39; margin: 0; }
@media (max-width:1080px){
  .bd-rail-r.bd-rail-r-in { animation-name: bd-rail-r-up-in; }
  .bd-rail-r.bd-rail-r-out { animation-name: bd-rail-r-up-out; }
}
@media (prefers-reduced-motion: reduce) {
  .bd-rail-r.bd-rail-r-in, .bd-rail-r.bd-rail-r-out, .bd-tab-in { animation: none !important; }
}
@media (prefers-reduced-motion: reduce) {
  .bd-view[data-rail-motion] .bd-rail-l,.bd-view[data-rail-motion] .bd-rail-edge, .bd-view[data-rail-motion] .bd-rail-shadow, .bd-view[data-rail-motion] .bd-col { animation: none !important; }
}
/* ── THE ▦ GRID SIZES ITSELF ──
   A fixed 8 columns is the same trap as a fixed panel width: right at one screen size, wrong at
   every other, and it needed a breakpoint per size to paper over. auto-fill with a floor lets the
   column COUNT fall out of the width that is actually there — 8 across on a desktop, 6 on an 11"
   iPad, fewer on a narrow one — without anyone naming those widths.
   The floor protects the photograph: below about 112px a thumbnail is too small to judge a stage
   from, which is the whole point of the picker. */
.ph-grid-wide{grid-template-columns:repeat(auto-fill,minmax(112px,1fr)) !important}
/* Filter pills the same way. Two to a row needs ~112px each, and auto-fill drops to one by itself
   when the panel is at its 260px floor — which beats three columns of overlapping "Ring Ceremony". */
.bd-rail-l [id^="sb-sec-"]{grid-template-columns:repeat(auto-fill,minmax(112px,1fr)) !important}
/* Padding follows the panel: a share of its width rather than three hand-set values, so the gutter
   the curve needs stays proportional at every size. */
.bd-rail-scroll{padding:14px calc(var(--sb-pw) * 0.17 + 6px) 20px calc(var(--sb-pw) * 0.055 + 6px)}
/* ── THE ESTIMATE RAIL GOES FIRST ──
   Below this the zone column is the thing under pressure, and of the two rails the estimate is the
   one you read rather than work in. It unpins and stacks under the build, which hands its 208px
   back to the zones while the filter panel is still a column. */
@media (max-width:1080px){
  .bd-layout{flex-wrap:wrap}
  .bd-rail-r{width:100% !important;position:static !important;max-height:none !important;order:2}
}
/* ── PORTRAIT TABLET ──
   The panel stops reserving and starts overlaying: the zone column gets the full width, the panel
   gets its real width back, and only one of them is in front of you at a time — which is how they
   are used anyway. It also starts closed here (see the leftRailOpen initialiser).
   The right rail unpins and stacks: a sticky full-width block would otherwise pin itself over the
   zones as you scroll past. Its inline maxHeight goes with the sticky it was computed for. */
/* 900, and it is DERIVED rather than picked. The panel's clamp floors at 260, the gutter is 30, the
   estimate rail floors at 178 and a zone card needs about 420 to hold its four photo tiles and its
   controls: 260 + 30 + 420 + 178 + 22 of gaps = 910. So below roughly 900 the two cannot both have
   what they need, which is precisely the point at which reserving has to give way to overlaying.
   The old 840 was a guess, and between 840 and 900 it left the work column about 370px — narrower
   than the cards inside it. Change the clamp floors above and this number should move with them. */
@media (max-width:900px){
  /* Once it overlays, the panel is no longer competing for width, so it takes its own share of the
     viewport rather than a share of a layout it has left. min() keeps it on screen on a phone. */
  :root{--sb-pw:min(340px, 86vw)}
  /* stretch, not the inline flex-start: in a column, flex-start sizes the zone column to its content, which ran it
     ~540px wide on a 390px phone and scrolled the whole page sideways (review 2026-12-15) */
  .bd-layout{flex-direction:column;align-items:stretch !important;gap:16px !important;margin-left:0 !important}
  .bd-layout > *{max-width:100%}
  .bd-head{margin-left:0 !important}
  .bd-rail-r{width:100% !important;position:static !important;max-height:none !important}
  .bd-scrim{display:block;position:fixed;inset:0;z-index:38;
    background:rgba(6,6,14,0.55);backdrop-filter:blur(2px);-webkit-backdrop-filter:blur(2px)}
  /* The STRIP still needs a count, because PH_PER_PAGE pages it four at a time — auto-fill here
     would put four items on two ragged rows. The ▦ grid above stays fluid. */
  .ph-grid:not(.ph-grid-wide){grid-template-columns:repeat(2,minmax(0,1fr)) !important;gap:10px !important}
  /* The zone header carries a name, a count, Details, Update master and six controls. It has to be
     allowed to wrap here or the controls run off the card. */
  .zone-head{flex-wrap:wrap;row-gap:8px}
  /* ...and so do its two halves: the controls row alone (Update master, grid, search, kit, cart, Scale, Fresh and
     the on/off switch) is ~500px, and the card clips it, so on a phone the switch was off the card (review 2026-12-15) */
  .zone-head > *{flex-wrap:wrap;row-gap:8px;min-width:0;max-width:100%}
  /* the name half keeps at least 160px before the controls give way to their own line (its inline flex:1 1 0% let it
     shrink to nothing, with the controls drawn over the zone name) */
  .zone-head > :first-child{flex:1 1 160px !important}
}
/* ── PHONE ──
   One reference at a time in the strip. Everything else has already scaled itself by now. */
@media (max-width:620px){
  .ph-grid:not(.ph-grid-wide){grid-template-columns:minmax(0,1fr) !important}
}
.sec-tile{transition:transform .46s var(--ease-spring), box-shadow .3s ease, border-color .3s ease, background-color .3s ease}
/* the tile's own label / amount / icon colour follow the highlight smoothly instead of snapping when it opens */
.sec-tile :where(div,span){transition:color .3s ease}
.sec-tile:hover{transform:translateY(-2px);border-color:${accent} !important;
  box-shadow:${isDark?"0 10px 22px -12px rgba(0,0,0,0.7)":"0 10px 22px -12px rgba(26,26,46,0.22)"}}
.sec-tile:active{transform:translateY(0) scale(0.97);transition-duration:.1s,.2s,.18s}
.sec-tile[data-on="1"]{box-shadow:${isDark?"0 8px 18px -12px rgba(0,0,0,0.7)":"0 8px 18px -12px rgba(26,26,46,0.2)"}}
@media (prefers-reduced-motion: reduce){.sec-tile{transition:none}.sec-tile:hover,.sec-tile:active{transform:none}}
/* ═══ ELEMENT CARD GRID ═══
   4 across with the side rails open, 6 with them folded. The count is set rather than derived from
   a minimum width, because auto-fill gave only 3 whenever the column sat just under the threshold for
   a 4th track. Cards fill their track exactly - no width cap - so a fixed count leaks no slack.
   align-items:stretch — every card in a row is the same height. This was start for a while,
   because a tall kit stretched the short card beside it into a mostly-empty box; grouping kits
   into their own rows removed that, so a row now only ever holds one kind of card.
   Every card takes one track. Cards are GROUPED — plain first, kits after — and the first kit is
   pinned to column 1 so the kits begin a fresh row: grouping alone still let one kit share the last
   plain row and set its height. Kits then stretch to their row height so they match each other, while
   plain cards keep their natural height (uniform already, via minHeight). */
.el-grid{display:grid;grid-template-columns:repeat(var(--el-cols,4),minmax(0,1fr));gap:16px;align-items:stretch}
/* The count comes from the rails; these only stop the cards getting too narrow to hold the
   S/M/B + Ratio row on smaller screens. */
@media (max-width:1200px){.el-grid{--el-cols:3 !important}}
@media (max-width:900px){.el-grid{--el-cols:2 !important}}
@media (max-width:620px){.el-grid{--el-cols:1 !important}}
/* Zone rows carry a lot of small controls — steppers, toggles, chips. Give them a tap target
   without redrawing the rows. Inputs go to 16px because anything smaller makes iOS Safari zoom
   the whole page on focus, which on this screen throws the layout completely. */
@media (pointer: coarse){
  .zone-row button,.sec-tile,.sb-pill{min-height:34px}
  .el-grid button{min-height:36px}
  input,select,textarea{font-size:16px}
  /* Touch sizes the QA pass measured too small on an iPad (2026-12-15): qty steppers 26px wide, S / M / B 18px, the scale ↻
     13px, an element's × about 10px, genset −/+ 20px. A finger needs ~36px, with the glyph centred in it. */
  .el-grid button,.zone-head button,.bd-view .pt-card button{min-width:36px}
  .bd-view span[title^="Remove"],.bd-view span[title*="Re-derive"]{display:inline-flex;align-items:center;justify-content:center;min-width:36px;min-height:36px}
}
/* ═══ ELEMENT CARD HOVER ═══
   Resting cards are flat outlines so the grid reads as one calm surface. Hover lifts exactly one
   card out of it: a two-layer shadow (a tight contact edge that keeps it attached to the page, plus
   a broad soft cast that does the lifting), the surface warmed a few percent toward the gold accent,
   and a gold spine that grows down the left edge. The spine is a ::before rather than a border so it
   can animate its own height without the 1px border reflowing the card's contents.
   background/border are inline styles on the card, hence !important on both. */
.el-row{position:relative;
  transition:transform .24s cubic-bezier(.22,.61,.36,1), box-shadow .28s ease, border-color .24s ease, background-color .24s ease}
.el-row::before{content:"";position:absolute;left:0;top:11px;bottom:11px;width:2px;border-radius:0 2px 2px 0;
  background:${accent};opacity:0;transform:scaleY(.35);transform-origin:center;pointer-events:none;
  transition:opacity .24s ease, transform .3s cubic-bezier(.22,.61,.36,1)}
.el-row:hover{transform:translateY(-3px);
  border-color:${isDark?"rgba(201,169,110,0.55)":"rgba(201,169,110,0.6)"} !important;
  background:${isDark?"rgba(201,169,110,0.05)":"rgba(201,169,110,0.045)"} !important;
  box-shadow:${isDark
    ? "0 1px 2px rgba(0,0,0,0.5), 0 16px 32px -14px rgba(0,0,0,0.75)"
    : "0 1px 2px rgba(26,26,46,0.06), 0 16px 32px -14px rgba(26,26,46,0.28)"}}
.el-row:hover::before{opacity:1;transform:scaleY(1)}
/* pressing a card settles it back onto the page rather than leaving it floating */
.el-row:active{transform:translateY(-1px);
  box-shadow:${isDark?"0 1px 2px rgba(0,0,0,0.5), 0 8px 18px -12px rgba(0,0,0,0.7)":"0 1px 2px rgba(26,26,46,0.06), 0 8px 18px -12px rgba(26,26,46,0.22)"}}
/* Zone rows are full-width with controls at the far right — a hover track ties the two ends. */
.zone-row{transition:border-color .15s ease, box-shadow .18s ease}
.zone-row:hover{border-color:${isDark?"rgba(201,169,110,0.45)":"rgba(201,169,110,0.5)"} !important;
  box-shadow:${isDark?"0 6px 18px -10px rgba(0,0,0,0.6)":"0 6px 18px -10px rgba(26,26,46,0.22)"}}
@media (prefers-reduced-motion: reduce){.zone-row{transition:none}}
/* ═══ ZONE INTERIOR HOVER ═══
   Element selectors, not classes: these controls are built inline all over the zone body, so
   scoping by tag under .zone-row reaches all of them at once. */
.zone-row button,.zone-row select,.zone-row input,.zone-row span[title],.zone-row img{
  transition:filter .2s ease, border-color .25s ease, background-color .25s ease, color .25s ease, box-shadow .22s ease, transform .24s var(--ease-out), scale .42s var(--ease-spring)}
/* every button lifts and darkens slightly, whatever its own background is */
.zone-row button:not(:disabled):hover{box-shadow:0 0 0 2px ${accent}66, 0 5px 12px -5px rgba(26,26,46,0.32) !important;transform:translateY(-1px);filter:brightness(1.03)}
/* press: the lift settles and the button gives (scale, its own property, so it springs back on release instead of snapping) */
.zone-row button:not(:disabled):active{transform:translateY(0);scale:.95}
.zone-row button:disabled{opacity:.55;cursor:not-allowed}
/* fields warm their border so it is obvious which one is under the cursor */
.zone-row select:hover,.zone-row input:hover:not(:disabled){border-color:${accent}88 !important}
.zone-row select:focus-visible,.zone-row input:focus-visible{outline:2px solid ${accent};outline-offset:1px}
/* the icon actions are <span title=…> with inline tints — an outline reads on any of them */
.zone-row span[title]:hover{box-shadow:0 0 0 2px ${accent}66 !important;border-radius:7px;filter:brightness(1.03)}
/* the dashed Add note chip: gives under the finger and warms its dashed border (span[title] above already eases scale) */
.zone-row .note-chip:hover{border-color:${accent}aa !important;color:${isDark?"#fff":"#1A1A2E"} !important}
.zone-row .note-chip:active{scale:.96}
.zone-row .note-chip:focus-visible{outline:2px solid ${accent};outline-offset:2px}
@media (prefers-reduced-motion: reduce){.zone-row .note-chip:active{scale:1}}
/* photo tiles */
.zone-row img:hover{filter:brightness(1.06)}
/* ═══ PHOTO TILES ═══ The whole tile responds: it lifts, the border warms, and the photo
   pushes in. The tile already clips overflow, so the zoom stays inside its rounded corners.
   A selected tile keeps its green border and check — only the elevation changes on hover. */
.ph-tile{transition:transform .18s ease, box-shadow .2s ease, border-color .2s ease}
.ph-tile:hover{transform:translateY(-3px);border-color:${accent} !important;
  box-shadow:${isDark?"0 16px 30px -12px rgba(0,0,0,0.75)":"0 16px 30px -12px rgba(26,26,46,0.32)"} !important}
/* The badge is a real control now: the photo itself selects, this opens the full preview. */
.ph-tile img{transition:transform .35s ease}
.ph-tile:hover img{transform:scale(1.06)}
/* the generic ring would double up on a tile that now has its own hover */
.ph-tile:hover{outline:none}
/* ═══ GROUPING TICK ═══ It sits on top of a tile that is itself clickable for something else, so
   it needs its own hover as well as its own cursor — otherwise there is nothing to tell you the
   corner of the photo does a different thing from the middle of it. */
.ph-tick:hover{transform:scale(1.22);background:${accent} !important;border-color:#fff !important}
.ph-tile:hover .ph-tick{border-color:${accent} !important}
/* The star is a control, so it has to answer the cursor — otherwise it reads as a status dot and
   nobody discovers they can click it. */
.ph-star{transition:transform .14s ease, box-shadow .16s ease}
.ph-star:hover{transform:scale(1.18)}
.ph-star:active{transform:scale(1.02)}
@media (prefers-reduced-motion: reduce){
  .ph-tile,.ph-tile img{transition:none}
  .ph-tile:hover,.ph-tile:hover img{transform:none}
  .ph-tick{transition:none}
  .ph-tick:hover{transform:none}
  .ph-star{transition:none}
  .ph-star:hover,.ph-star:active{transform:none}
}
/* ═══ "TAP TO SELECT" ═══ The caption is a separate click target from the image above it (select
   vs. preview), so it gets its own hover. [data-sel="0"] keeps it off already-selected tiles,
   whose green fill should not be replaced by a gold one. */
/* The caption is the click target — the image above it opens the preview instead — so it gets the
   hover. [data-sel="0"] keeps it off an already-selected card, whose green fill should not be
   replaced by a gold one. !important because the resting background is an inline style. */
.ph-tile[data-sel="1"]{animation:ui-select-pop .62s var(--ease-spring)}
.ph-sel{transition:background .15s ease}
.ph-sel[data-sel="0"]:hover{background:${isDark?"rgba(201,169,110,0.1)":"rgba(201,169,110,0.09)"} !important}
   so that paging twice the same way restarts the animation; a React key would remount the images. */
@keyframes phInL1{from{opacity:0;transform:translate3d(26px,0,0)}to{opacity:1;transform:none}}
@keyframes phInL2{from{opacity:0;transform:translate3d(26px,0,0)}to{opacity:1;transform:none}}
@keyframes phInR1{from{opacity:0;transform:translate3d(-26px,0,0)}to{opacity:1;transform:none}}
@keyframes phInR2{from{opacity:0;transform:translate3d(-26px,0,0)}to{opacity:1;transform:none}}
/* Pages 2+ are fetched on first visit, so an image can pop in mid-slide. Fade it instead. */
@keyframes phImgIn{from{opacity:0}to{opacity:1}}
.ph-img{animation:phImgIn .34s ease;background:rgba(120,110,95,.12)}
/* Pager buttons — the only controls on the page that had no feedback at all. */
.ph-pg{transition:background .16s ease, border-color .16s ease, color .16s ease, transform .12s ease}
.ph-pg:hover:not(:disabled){border-color:${accent} !important;color:${accent} !important;transform:translateY(-1px)}
.ph-pg:active:not(:disabled){transform:translateY(0) scale(0.94)}
.ph-pg:focus-visible{outline:2px solid ${accent};outline-offset:2px}
@media (prefers-reduced-motion: reduce){
  /* !important because the slide is set as an inline style, which a plain rule cannot override */
  .ph-grid{animation:none !important}
  .ph-img{animation:none}
  .ph-pg{transition:none}
  .ph-pg:hover:not(:disabled),.ph-pg:active:not(:disabled){transform:none}
  .ph-sel{transition:none}
  .ph-tile[data-sel="1"]{animation:none}
}
/* the transition companion for the clickable-div ring (lost in an earlier bad edit) */
.zone-row div[style*="cursor:pointer"]{transition:box-shadow .15s ease}
/* ═══ LIVE ESTIMATE TILE ═══ Resting elevation + hover, matching the filter panel. */
.pt-card{transition:box-shadow .24s ease}
.pt-card:hover{box-shadow:${isDark?"0 2px 4px rgba(0,0,0,0.5), 0 18px 36px -14px rgba(0,0,0,0.7)":"0 2px 4px rgba(26,26,46,0.08), 0 18px 36px -14px rgba(26,26,46,0.28)"} !important}
/* per-zone rows get a track so a figure stays tied to its zone name */
.pt-row{transition:background .13s ease}
.pt-row:hover{background:${isDark?"rgba(201,169,110,0.10)":"rgba(201,169,110,0.12)"}}
@media (prefers-reduced-motion: reduce){.pt-card,.pt-row{transition:none}}
/* The estimate's loading bars, shown until every rate table has landed — see pricingReady in
   StudioApp. Opacity only, so it costs nothing to composite and cannot shift the layout it sits in.
   Held still under reduced-motion: the bar's shape already says "not a number yet", so the pulse is
   decoration rather than the message. */
@keyframes pt-pulse{0%,100%{opacity:1}50%{opacity:0.45}}
@media (prefers-reduced-motion: reduce){[style*="pt-pulse"]{animation:none !important}}
/* clickable inline-styled divs (wall chips, pickers) — same ring so nothing is left dead */
.zone-row div[style*="cursor:pointer"]:not([style*="padding:14px"]):hover{box-shadow:0 0 0 2px ${accent}55 !important;border-radius:7px}
/* ═══ ZONE UPLOAD ═══ It sits on its own strip now, outside .zone-row, so none of the rules above
   reach it — on its own against the page background it read as a static label. Fills in on hover
   and presses on click. Skipped mid-upload: the control is inert then, so it must not invite a
   second click. */
.zone-upload{transition:filter .15s ease,background .15s ease,border-color .15s ease,transform .12s ease,box-shadow .15s ease}
/* data-busy="0" is exactly the state where the button is a SOLID accent fill, so the old faint-tint
   hover would have washed it out. Brighten and lift instead. */
.zone-upload[data-busy="0"]:hover{filter:brightness(1.08);transform:translateY(-1px);
  box-shadow:0 5px 14px -4px ${isDark?"rgba(0,0,0,0.65)":"rgba(201,169,110,0.8)"} !important}
.zone-upload[data-busy="0"]:active{transform:translateY(0) scale(.98);box-shadow:none}
.zone-upload:focus-within{outline:2px solid ${accent};outline-offset:2px}
undefined
@media (prefers-reduced-motion: reduce){
  .zone-row button,.zone-row select,.zone-row input,.zone-row span[title],.zone-row img,.zone-upload{transition:none}
  .zone-row button:not(:disabled):hover,.zone-row button:not(:disabled):active{transform:none;scale:1}
  .zone-upload:hover,.zone-upload:active{transform:none}
  .zr-switch,.zr-knob{transition:none !important}
}
/* mandi variant picker: the card under the pointer grows */
@media (hover: hover) and (pointer: fine){
  .mv-card{transition:transform 160ms cubic-bezier(0.23,1,0.32,1),box-shadow 160ms cubic-bezier(0.23,1,0.32,1)}
  .mv-card:hover{transform:scale(1.1);box-shadow:0 12px 28px rgba(0,0,0,0.3);z-index:2}
}
@media (prefers-reduced-motion: reduce){
  .mv-card,.mv-card:hover{transition:none;transform:none}
  .el-row,.el-row::before{transition:none}
  .el-row:hover,.el-row:active{transform:none}
  /* the spine still appears, it just does not grow into place */
  .el-row:hover::before{transform:scaleY(1)}
}
` + `@media (prefers-reduced-motion: reduce){.sb-pill,.sb-head,.sb-search,.sb-rcard{transition:none}.sb-pill:hover,.sb-pill:active,.sb-rcard:hover{transform:none}}`
/* a function that is over (buildPastLock): every box greyed and not clickable - the view stays readable */
+ `.bd-view[data-past-locked] input:not(.sb-search):not([data-view-input]),.bd-view[data-past-locked] textarea,.bd-view[data-past-locked] select{pointer-events:none;opacity:.6}`}</style>
    {pastLocked && (
      <div role="status" style={{display:"flex",alignItems:"center",gap:10,flexWrap:"wrap",margin:"4px 0 14px",padding:"10px 14px",borderRadius:12,background:isDark?"rgba(245,158,11,0.12)":"#FFF7E6",border:`1px solid ${isDark?"rgba(245,158,11,0.35)":"#F5C77E"}`,color:isDark?"#FCD38D":"#7A4B00",fontSize:13.5,lineHeight:1.45}}>
        <span aria-hidden="true" style={{fontSize:16}}>🔒</span>
        <span><b>{activeFnMeta?.label || activeFnMeta?.type || "This function"}{activeFnMeta?.date ? ` (${activeFnMeta.date})` : ""} is over</b> — Build is view-only now. Crew can still be changed in Deal Check → Manpower.</span>
      </div>
    )}
    {/* The page's own ground — see .bd-wash. Never receives a click. */}
    <div className="bd-wash" aria-hidden="true">
      <span className="bd-wash-a"/><span className="bd-wash-b"/><span className="bd-wash-c"/>
      <div className="bd-wash-top"/>
      <svg className="bd-bands" viewBox="0 0 1200 960" preserveAspectRatio="none" focusable="false">
        {WASH_BANDS.map((b,i)=>(
          <path key={i} className={"bd-band bd-band-" + i} d={b.d} fill="none" stroke={b.c}
            strokeOpacity={b.o} strokeWidth={b.w} strokeLinecap="round"/>
        ))}
      </svg>
      <i className="bd-grain"/>
    </div>
    {/* The panel's cast shadow and its gold edge. Both live OUTSIDE the rail: the rail is clipped by
        the curve, so a shadow inside it would be cut away with the shape and the line would be
        sliced in half down its own middle. */}
    {/* Tablet and phone only (display:none above 840). Once the panel overlays the build, it needs
        a way out that is not the Hide button behind it, and the page behind needs to read as parked
        rather than as competing. */}
    {railShown && <div className={railClosing?"bd-scrim bd-closing":"bd-scrim"} onClick={()=>setLeftRailOpen(false)} aria-hidden="true"/>}
    {railShown && <div className={railClosing?"bd-rail-shadow bd-closing":"bd-rail-shadow"} aria-hidden="true">
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" focusable="false"><path d={BD_CURVE} fill="#0B0B16"/></svg>
    </div>}
    {railShown && <div className={railClosing?"bd-rail-edge bd-closing":"bd-rail-edge"} aria-hidden="true">
      <svg viewBox="0 0 1 1" preserveAspectRatio="none" focusable="false">
        <defs>
          <linearGradient id="bdEdgeGold" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#C9A96E" stopOpacity="0.30"/>
            <stop offset="0.16" stopColor="#E4C88F" stopOpacity="0.80"/>
            <stop offset="0.44" stopColor="#F0DCAC" stopOpacity="1"/>
            <stop offset="0.72" stopColor="#D9BE86" stopOpacity="0.82"/>
            <stop offset="1" stopColor="#C9A96E" stopOpacity="0.26"/>
          </linearGradient>
        </defs>
        <path d={BD_EDGE} fill="none" stroke="url(#bdEdgeGold)" strokeWidth="1.6" vectorEffect="non-scaling-stroke"/>
      </svg>
    </div>}
    {printedWallPicker && (() => {
      const pk = printedWallPicker.k;
      const fnsNow = collectAllFunctionData ? collectAllFunctionData() : [];
      const inZoneIds = new Set((zoneElements[pk] || []).map((el) => el.invId).filter(Boolean));
      // free = what other events leave on the event date, minus what the rest of this deal already holds
      const freeFor = (it) => Math.max(0, (freeOnActiveDate ? freeOnActiveDate(it).free : getStudioAvailable(it, activeBlocksForDate)) - qtyUsedElsewhereInBuild(it.id, fnsNow, imsInventory, {}, fnDate, aVenue));
      // What the zone's other elements are multiplied by: the guest-price level, and the event date's category (King's / Filler …).
      const dp = sharedFloralSettings?.datePricing;
      const dateMult = fnDate && dp ? (Number(getEffectivePricing(1, fnDate, { datePricing: dp }).multiplier) || 1) : 1;
      const gMult = Number(guestPriceMultiplier) || 1;
      const multNote = [gMult !== 1 ? `×${Math.round(gMult * 100) / 100} guest price level` : "", dateMult !== 1 ? `×${Math.round(dateMult * 100) / 100} ${dateMult > 1 ? "King's" : "Filler"} date` : ""].filter(Boolean).join(" · ");
      return (
        <PrintedWallsModal
          multiplier={gMult * dateMult} multiplierNote={multNote}
          imsInventory={imsInventory} rcFactorByKey={rcFactorByKey} freeFor={freeFor} inZoneIds={inZoneIds}
          zoneName={zoneMeta[pk]?.label || pk}
          dateLabel={fnDate ? new Date(fnDate + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""}
          onAdd={(items) => {
            const have = new Set((zoneElements[pk] || []).map((el) => el.invId));
            const fresh = items.filter((it) => !have.has(it.id));
            if (fresh.length) {
              // repeatOverride:false when the zone is already Repeat — see the zone card's own
              // add-search for the full rationale; a wall just added here can't be reused stock either.
              const freshOv = isRepeatCat(pk, "elements") ? { repeatOverride: false } : {};
              setZoneElements((prev) => ({ ...prev, [pk]: [...(prev[pk] || []), ...fresh.map((it) => ({ name: it.name, qty: 1, unit: it.unit, size: "", invId: it.id, addedAt: todayStr(), ...freshOv }))] }));
              showMsg(fresh.length === 1 ? `Added "${String(fresh[0].name).trim()}" to ${zoneMeta[pk]?.label || pk}` : `Added ${fresh.length} printed walls to ${zoneMeta[pk]?.label || pk}`, "green");
            }
            setPrintedWallPicker(null);
          }}
          onClose={() => setPrintedWallPicker(null)}
          isDark={isDark} border={border} textP={textP} textS={textS} cardBg={cardBg}
        />
      );
    })()}
    {customPicker && (
      <InventoryItemPickerModal
        title={customPicker.kind === "ceiling" ? "Custom Ceiling — Fabric › Ceiling" : "Custom Masking — Fabric › Printed Walls"}
        icon={customPicker.kind === "ceiling" ? <IconPlay size={14}/> : <IconCamera size={14}/>}
        accent="#7C3AED"
        imsInventory={imsInventory}
        categoryMatch="fabric"
        subcatMatch={customPicker.kind === "ceiling" ? "ceiling" : "printed wall"}
        rcFactorByKey={rcFactorByKey}
        // free on the event date = what other events leave, minus what the rest of this deal already holds (as the printed-walls picker)
        freeFor={(() => { const fnsNow = collectAllFunctionData ? collectAllFunctionData() : []; return (it) => Math.max(0, (freeOnActiveDate ? freeOnActiveDate(it).free : getStudioAvailable(it, activeBlocksForDate)) - qtyUsedElsewhereInBuild(it.id, fnsNow, imsInventory, {}, fnDate, aVenue)); })()}
        // Ceiling only: how many panels, starting at what the row has now (else one per truss). Masking stays one per truss.
        withQty={customPicker.kind === "ceiling"}
        defaultQty={(() => { const z = zoneConfig[customPicker.k] || {}; const r = customPicker.rowIdx == null ? z : (z.extraTrussRows || [])[customPicker.rowIdx] || {}; return Number(r.customCeilingQty) || Math.max(1, Number(r.trussQty) || 1); })()}
        dateLabel={fnDate ? new Date(fnDate + "T00:00:00").toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""}
        onSelect={(item, qty) => {
          // Masking is either the flat per-sqft material OR this one custom item, never both —
          // picking a custom masking item clears mkT so the two can't silently disagree about
          // which one is actually billing (trussRowCost only ever charges one of them). Same rule
          // per-wall: customPicker.wallId means this is scoped to just that wall's own entry in
          // mkWallMat, addressed off the mkWallMat snapshot taken when the picker was opened (it
          // can't have changed underneath a modal the user is blocked on).
          const patch = customPicker.kind === "ceiling"
            ? { customCeilingItemId: item.id, customCeilingQty: qty || null }
            : customPicker.wallId
              // Merged onto this wall's own prior entry (not replaced) — a colour already picked
              // for this wall (see the 🎨 picker) must survive choosing a custom masking item too.
              ? { mkWallMat: { ...(customPicker.wallMatSnapshot || {}), [customPicker.wallId]: { ...(customPicker.wallMatSnapshot?.[customPicker.wallId] || {}), customItemId: item.id } } }
              : { customMaskingItemId: item.id, mkT: "" };
          patchTrussRow(customPicker.k, customPicker.rowIdx, patch);
          setCustomPicker(null);
        }}
        onClose={() => setCustomPicker(null)}
        isDark={isDark} border={border} textP={textP} textS={textS} cardBg={cardBg}
      />
    )}
    {copyBuildModalOpen && (
      <CopyBuildModal
        clientLedger={clientLedger} activeClientId={activeClientId} currentVenue={venue} currentFnType={activeFnMeta?.type}
        getOwnDeal={ownDealForCopy} taxonomyEventTypes={taxonomy?.eventType}
        allInhouseGroups={allInhouseGroups} allOutdoorDB={allOutdoorDB}
        isDark={isDark} border={border} textP={textP} textS={textS} cardBg={cardBg} accent={accent}
        onCopy={copyBuildsFromClient}
        onClose={() => setCopyBuildModalOpen(false)}
      />
    )}
    {/* Search-and-pick over allVideos for "Attach to a video" (see videoMasterControls above) —
        the no-sourceVideo path into saving a video's master, for a build that didn't start from
        Customize. Plain inline overlay, same shape as the in-app confirm toast, not a separate
        component — this is the only place it's needed. */}
    {videoAttachOpen && (() => {
      const q = videoAttachQuery.trim().toLowerCase();
      const matches = (allVideos || [])
        .filter(v => !q || String(v.title || "").toLowerCase().includes(q))
        .slice(0, 60);
      return (
        <div onClick={() => setVideoAttachOpen(false)} style={{position:"fixed",inset:0,zIndex:10500,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div onClick={e=>e.stopPropagation()} style={{width:"min(520px, 100%)",maxHeight:"80vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
              <div style={{fontSize:14,fontWeight:700,color:textP}}>🎬 Attach this build to a video</div>
              <button onClick={()=>setVideoAttachOpen(false)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:13,cursor:"pointer"}}>✕</button>
            </div>
            <div style={{padding:"10px 18px"}}>
              <SmoothInput data-view-input="" value={videoAttachQuery} onChange={e=>setVideoAttachQuery(e.target.value)} autoFocus placeholder="Search videos by title…"
                style={{width:"100%",padding:"8px 10px",borderRadius:8,border:`1px solid ${border}`,background:isDark?"#1A1A2E":"#fff",color:textP,fontSize:12}}/>
            </div>
            <div style={{padding:"0 18px 16px",overflowY:"auto",flex:1}}>
              {matches.length===0 ? (
                <div style={{padding:"24px 10px",textAlign:"center",color:textS,fontSize:11,borderRadius:8,border:`1px dashed ${border}`}}>No matching videos.</div>
              ) : matches.map(v => (
                <div key={v.id} onClick={()=>attachToVideo(v)}
                  style={{padding:"8px 10px",borderRadius:9,cursor:"pointer",border:`1px solid ${border}`,marginBottom:7,display:"flex",alignItems:"center",gap:10}}
                  onMouseEnter={e=>{e.currentTarget.style.borderColor=accent;}} onMouseLeave={e=>{e.currentTarget.style.borderColor=border;}}>
                  {v.thumb ? <img src={thumbUrl(v.thumb,40)} alt="" loading="lazy" style={{width:40,height:40,borderRadius:7,objectFit:"cover",flexShrink:0}}/>
                    : <div style={{width:40,height:40,borderRadius:7,flexShrink:0,background:isDark?"#1A1A2E":"#f3f3f3"}}/>}
                  <div style={{fontSize:12.5,fontWeight:600,color:textP,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{v.title||"Untitled video"}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      );
    })()}
    {/* The event block that used to live here — greeting, venue, date, demand — has moved INTO the
        panel (see YOUR_EVENT, rendered at the top of the rail). It is what the panel is for: whose
        event this is. Out here it was a page heading pushing the zone list down, and it had to be
        offset past a fixed panel to be visible at all. */}
    {/* ═══ TWO-COLUMN SHELL ═══ Photo filters live permanently in a sticky left rail, exactly
        as on Browse — always visible, no toggle. ═══ */}
    {/* The content clears the fixed panel. --sb-pw is the one number: panel width and content
        offset. The offset is the panel width PLUS a gutter, not equal to it — the curve reaches the
        panel's full width at its top and bottom, so content starting exactly at --sb-pw touches it
        there. z-index 1 lifts the column above the fixed wash, which sits at 0. */}
    <div className="bd-layout" style={{display:"flex",gap:leftRailOpen||rightRailOpen?22:12,alignItems:"flex-start",
      marginLeft:leftRailOpen?"calc(var(--sb-pw) + 30px)":0,position:"relative",zIndex:1}}>
      {/* The folded tab is in the layout from the INSTANT the panel starts closing (not after its exit), so the column only moves once
          and the tab fades up while the fixed panel fades out over it - it used to vanish for the whole exit, then pop in and push the column again. */}
      {!leftRailOpen && railTab("left","Photo filters",<IconSliders size={14}/>)}
      {railShown
        && <div ref={railRef} className={railClosing?"bd-rail bd-rail-l bd-closing":"bd-rail bd-rail-l"} style={{flexShrink:0,alignSelf:"flex-start"}}>
            {/* The curve and the photograph, exactly as Browse draws them. */}
            <svg width="0" height="0" style={{position:"absolute",pointerEvents:"none"}} aria-hidden="true" focusable="false">
              <defs><clipPath id="bdBrandCurve" clipPathUnits="objectBoundingBox"><path d={BD_CURVE}/></clipPath></defs>
            </svg>
            {PANEL_BG && <div className="bd-rail-img" style={{backgroundImage:`url(${PANEL_BG})`}} aria-hidden="true"/>}
            <div className="bd-rail-veil" aria-hidden="true"/>
            {/* top is the MEASURED header height, so the scrollport begins below the bar and its
                contents can never travel into it — see .bd-rail-scroll. */}
            <div className="bd-rail-scroll" style={{top:hdrH}}>
            {/* ═══ YOUR EVENT ═══
                Everything that used to be the page's own heading. Restacked as one fact per row:
                across the main column it was a single wrapping sentence, which at 300px would break
                in a different place every time a chip appeared or a date changed. Same values, same
                conditions — venue/type, date, guests, then the demand notes — only the arrangement
                differs.
                Hide shares the title's row rather than owning one above it: on its own it spent a
                whole 26px band on one small control and pushed everything below it down. It closes
                the panel, so it belongs on the panel — in the FLOW, not absolutely positioned (the
                rail's content starts where anything pinned there would, so an absolute one lands on
                top of the first block) and not up in the header band either, where the bar is only
                transparent and still swallows the click.
                alignItems:flex-start keeps it level with the eyebrow, not floating beside a 30px
                serif line. */}
            <div style={{flexShrink:0,paddingBottom:2}}>
              <div style={{display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:10,marginBottom:6}}>
                <div style={{fontSize:9.5,fontWeight:700,letterSpacing:1.6,textTransform:"uppercase",color:accent,paddingTop:3}}>Your event</div>
                <button type="button" onClick={()=>setLeftRailOpen(false)}
                  title="Hide the filters and widen the build"
                  style={{display:"inline-flex",alignItems:"center",gap:5,padding:"5px 11px",borderRadius:8,flexShrink:0,
                    cursor:"pointer",whiteSpace:"nowrap",border:`1px solid ${pBorder}`,
                    background:"rgba(0,0,0,0.34)",backdropFilter:"blur(4px)",WebkitBackdropFilter:"blur(4px)",
                    color:pTextM,fontSize:10.5,fontWeight:600,letterSpacing:0.2}}>
                  {/* Rotated to point left — the direction the panel collapses in. */}
                  <span style={{display:"inline-flex",transform:"rotate(90deg)"}}><IconChevron size={10}/></span>Hide
                </button>
              </div>
              <div className="bd-hero-face" style={{fontSize:30,fontWeight:600,color:PANEL_INK,letterSpacing:-0.3,lineHeight:1.08,marginBottom:14}}>
                {clientName ? <>Welcome, <span style={{textTransform:"capitalize"}}>{clientName}</span></> : "Build Your Decor"}
              </div>
              {(()=>{
                const row=(icon,text,tone)=>(
                  <div style={{display:"flex",alignItems:"center",gap:9,fontSize:12.5,lineHeight:1.35,color:tone||PANEL_INK}}>
                    <span style={{display:"inline-flex",flexShrink:0,color:tone||accent}}>{icon}</span>
                    <span style={{minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{text}</span>
                  </div>
                );
                const dd = dateDemand;
                return <div style={{display:"flex",flexDirection:"column",gap:9}}>
                  {/* Venue/type and the date share a row — they are the two halves of "which event",
                      and stacked they spent two lines saying it. Wraps back to two on a narrow
                      panel rather than truncating either one.
                      No guest count: it is set on Event Info and not used anywhere in this step's
                      work, so in the panel it was a number with nothing to do. */}
                  <div style={{display:"flex",alignItems:"center",gap:16,flexWrap:"wrap",rowGap:9}}>
                    {row(<IconPalette size={14}/>, `${activeFnMeta.venue || venue} · ${activeFnMeta.type || fn}${activeFnMeta.shift ? ` · ${activeFnMeta.shift}` : ""}`)}
                    {/* fnDate, matching the venue/type line directly above — that one already used
                        activeFnMeta and this one didn't, which is the whole bug. */}
                    {fnDate && <div style={{display:"flex",alignItems:"center",gap:9}}>
                      {row(<IconCalendar size={14}/>, new Date(fnDate+"T00:00:00").toLocaleDateString("en-IN",{day:"2-digit",month:"short",year:"numeric"}))}
                      {(()=>{
                        const dp = sharedFloralSettings?.datePricing;
                        if(!dp) return null;
                        const dc = getEffectivePricing(1, fnDate, { datePricing: dp });
                        const meta = dc.category==="heavy_saya" ? { icon:<IconCrown size={13}/>, text:"King's date", tone:"#FBBF24" }
                          : dc.category==="non_saya" ? { icon:<IconFiller size={13}/>, text:"Filler date", tone:"#38BDF8" }
                          : { icon:<IconStar size={13}/>, text:"Perfect date", tone:"#34D399" };
                        const tip = meta.text;
                        return <span className="bd-datebadge" tabIndex={0} role="img" aria-label={tip} data-tip={tip} style={{"--tone":meta.tone}}>{meta.icon}</span>;
                      })()}
                    </div>}
                  </div>
                  {dd?.isHigh && row(<IconAlert size={14}/>, "High demand", "#F87171")}
                  {dd?.isMod && row(<IconAlert size={14}/>, "Moderate demand", "#FBBF24")}
                  {(()=>{
                    if(!fnDate||!dd) return null;
                    const {dt,ongoing}=dd;
                    const dtLabel=dt==="saya"?"Saya Day":dt==="competition"?"Competition Day":"";
                    return <>
                      {dtLabel && row(<IconAlert size={14}/>, dtLabel, dt==="saya"?"#F87171":pTextM)}
                      {ongoing>0 && row(<IconRepeat size={14}/>, `${ongoing} ongoing`, "#FBBF24")}
                    </>;
                  })()}
                  {extraFunctions.length>0 && row(<IconSparkle size={14}/>, `Function ${activeFnIdx+1} of ${extraFunctions.length+1}`, accent)}
                </div>;
              })()}
              {/* Speeds up rebuilding the same package for a new client — copies another deal's
                  zones/elements for one or more of ITS functions straight into this one as brand-new
                  functions, re-dated/re-venued on the way in. See CopyBuildModal.jsx. */}
              <button type="button" onClick={()=>setCopyBuildModalOpen(true)}
                title="Copy a function's build from another client's deal"
                style={{display:"inline-flex",alignItems:"center",gap:6,marginTop:12,padding:"6px 12px",borderRadius:8,
                  cursor:"pointer",whiteSpace:"nowrap",border:`1px solid ${pBorder}`,
                  background:"rgba(0,0,0,0.34)",backdropFilter:"blur(4px)",WebkitBackdropFilter:"blur(4px)",
                  color:pTextM,fontSize:11,fontWeight:600,letterSpacing:0.2}}>
                📋 Copy build from client
              </button>
            </div>
            {ZP_PANEL}
          {/* Reference banner — moved out of the main column into the rail, under the filters, so
              the zones start at the top of the page instead of below a full-width header. Restacked
              for the 258px column: media on top, details beneath. */}
    {/* Hoisted above BOTH banners below: loadEvent (StudioApp.jsx) always sets sourceEvent, video or
        not, so a Customize-from-video session has sourceVideo AND sourceEvent both truthy — meaning
        the SOURCE EVENT banner is what actually renders for the mainstream case, never the "sourceVideo
        && !sourceEvent" one. Save to Video Master / View Deck have to work from whichever banner is
        actually on screen, so the controls (and the vTag/title they read) are computed once here and
        reused by both, gated on sourceVideo alone — not on which banner wins. */}
    {(()=>{
      const vTag=sourceVideo?(ytVideoTags[sourceVideo.id]||{}):{};
      const vidForTitle=sourceVideo?allVideos.find(v=>v.id===sourceVideo.id):null;
      const vTitle=sourceVideo?(sourceVideo.title||vidForTitle?.title||"this video"):"";
      // Saves the WHOLE current function's build (every zone/element/photo/quantity) back onto this
      // video, full overwrite — any salesperson can do this, same trust level as the per-photo
      // "Update master" correction below. The next person who hits Customize on this video gets this
      // exact build restored instead of today's bare venue/fn placeholder (see pickAndLoadFromVideo).
      const saveToVideoMaster = () => {
        if (!sourceVideo?.id) return;
        askConfirm(
          `Save this build as "${vTitle}"'s master? Everyone who customizes this video from now on will start from exactly what's on screen — this replaces whatever master it had before.`,
          async () => {
            const snap = snapshotBuildState();
            const res = await saveYtTags({
              [sourceVideo.id]: (prev) => ({
                ...(prev || {}),
                masterBuild: snap,
                _masterBuildBy: authUser?.name || "—",
                _masterBuildAt: Date.now(),
              }),
            });
            showMsg(res?.ok === false ? "Couldn't save the video master — try again" : "✓ Saved as this video's master build", res?.ok === false ? "red" : "green");
          },
          { yesLabel: "Save" }
        );
      };
      // Opens the video's own Canva deck (attached automatically the first time a deal built from
      // this video, with a master already saved, got its own deck made in Summary — see
      // StudioSummary.jsx's sendToCanva). Exports fresh each time, same as Summary's own View Deck —
      // Canva's export URLs are signed/time-limited, so nothing is cached here.
      const viewVideoDeck = async () => {
        if (!vTag.canvaEditUrl) return;
        setVideoDeckPdf({ state: "loading", url: "" });
        try {
          const url = await canvaExportPdfUrl(vTag.canvaEditUrl, { designId: vTag.canvaDesignId });
          setVideoDeckPdf({ state: "idle", url: "" });
          window.open(url, "_blank", "noopener");
        } catch (e) {
          setVideoDeckPdf({ state: "idle", url: "" });
          showMsg("Couldn't open the deck — " + (e.message || "try again"), "red");
        }
      };
      // sourceVideo set — direct Save/View Deck, same as before. No sourceVideo yet (a from-scratch
      // build, or one built off a plain library reference with no video) — "Attach to a video"
      // instead, opening the search picker below, so an EXISTING build can still become a video's
      // master without having started from Customize.
      const videoMasterControls = sourceVideo ? (
        <div style={{marginLeft:"auto",display:"flex",alignItems:"center",gap:6}}>
          {!!vTag.canvaEditUrl&&<button onClick={viewVideoDeck} disabled={videoDeckPdf.state==="loading"}
            title="Open this video's own design deck (made the last time a deal built from it was sent to Canva)"
            style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:9.5,padding:"3px 9px",borderRadius:8,border:"1px solid #7C3AED",background:"transparent",color:"#7C3AED",fontWeight:600,cursor:videoDeckPdf.state==="loading"?"default":"pointer",opacity:videoDeckPdf.state==="loading"?0.6:1}}>
            {videoDeckPdf.state==="loading"?"⏳ Opening…":"📄 View Deck"}
          </button>}
          <button onClick={saveToVideoMaster} title="Save the whole build on screen as this video's master — the next person who customizes this video starts from exactly this (permanent, for everyone)"
            style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:9.5,padding:"3px 9px",borderRadius:8,border:`1px solid ${accent}`,background:"transparent",color:accent,fontWeight:600,cursor:"pointer"}}>
            <IconPencil size={10}/>Save to Video Master
          </button>
        </div>
      ) : (
        <div style={{marginLeft:"auto"}}>
          <button onClick={()=>setVideoAttachOpen(true)} title="Pick a video and save this build as its master"
            style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:9.5,padding:"3px 9px",borderRadius:8,border:`1px solid ${accent}`,background:"transparent",color:accent,fontWeight:600,cursor:"pointer"}}>
            🎬 Attach to a video
          </button>
        </div>
      );
      const videoMasterNote = !!vTag.masterBuild && (
        <div style={{fontSize:9.5,color:textS,marginTop:2}}>
          ✓ Has a master build{vTag._masterBuildBy?` · saved by ${vTag._masterBuildBy}`:""}
        </div>
      );
      return <>
    {/* ═══ SOURCE EVENT BANNER ═══ */}
    {sourceEvent&&<div className="sb-rcard" style={{...S.card,marginBottom:0,overflow:"hidden",flexShrink:0}}>
      <div style={{display:"flex",flexDirection:"column",gap:0}}>
        <div style={{width:"100%",height:140,flexShrink:0,position:"relative",background:sourceEvent.gradient,overflow:"hidden"}}>
          <LazyYT src={sourceEvent.video} gradient={sourceEvent.gradient} poster={sourceEvent.img||sourceEvent.photos?.[0]} title={sourceEvent.name} style={{position:"absolute",inset:0}}/>
        </div>
        <div style={{flex:1,padding:"10px 12px",display:"flex",flexDirection:"column",justifyContent:"center"}}>
          <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:6,marginBottom:6}}>
            <div>
              <div style={{fontSize:9,color:textS,textTransform:"uppercase",letterSpacing:1,fontWeight:600,marginBottom:3}}>Building from reference</div>
              {/* ONE line, ellipsised. These are raw YouTube titles — the one on screen runs to
                  fifteen words — and left to wrap they took three or four lines of panel to say
                  something the first few words already identify. nowrap rather than a 1-line clamp:
                  same result, and it does not depend on the -webkit-box display mode.
                  The full title is on the element, so hovering still gives you all of it. */}
              <div title={sourceEvent.name} style={{fontSize:12.5,fontWeight:700,lineHeight:1.4,
                whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{sourceEvent.name}</div>
              <div style={{fontSize:11,color:textS,marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sourceEvent.venue} · {sourceEvent.fn} · {sourceEvent.space}</div>
            </div>
            {/* The running total lives in the Live Estimate rail, which is on screen the whole
                time — repeating it here just gave the same number two homes. Only the tier chip
                stays, since the rail states it once and this is where the reference is judged. */}
            {/* Tier chip only. Upload used to sit on this row, hard against the right edge — it now
                lives below the card (see UPLOAD, ALWAYS), because a control that belongs to the BUILD
                should not be inside the card describing the reference. */}
            {showCosts&&<div style={{display:"flex",alignItems:"center",gap:8,flexBasis:"100%",width:"100%"}}>
              <span style={{fontSize:9.5,padding:"2px 8px",borderRadius:8,background:cat.bg,color:cat.color,fontWeight:600}}>{cat.label}</span>
              {videoMasterControls}
            </div>}
            {videoMasterNote}
          </div>
          {/* Description and tag chips dropped, matching the Browse cards. In a 258px rail they were
              three more stacked rows under a title that already names the reference, and they pushed
              the filters — the thing you actually work with — further down. The tags still live on
              the video and still drive the filters in the panel above. */}
          {sourceEvent.photos?.length>0&&<div style={{display:"flex",gap:5,marginTop:7,overflowX:"auto"}}>
            {sourceEvent.photos.map((p,i)=><img key={i} src={fitUrl(p, 60)} alt="" loading="lazy" style={{width:54,height:36,objectFit:"cover",borderRadius:6,flexShrink:0,cursor:"pointer",border:`2px solid ${border}`}} onClick={()=>setPreviewImg(p)} onError={e=>{e.target.style.display="none"}}/>)}
          </div>}
        </div>
      </div>
    </div>}
    {/* ═══ SOURCE VIDEO BANNER ═══ Rebuilt on LazyYT (the same component the reference banner above
        uses) instead of a hand-rolled thumbnail + Play/Copy buttons. The old version only showed a
        thumbnail at all when `vid?.thumb` happened to resolve (allVideos containing this id with a
        thumb field) — anything short of that (video not in allVideos yet, thumb missing) silently
        fell back to a bare text stack with no image area, which is what made this banner look broken
        next to the reference banner's version. LazyYT already handles its own poster/gradient
        fallback, click-to-play-inline, a fullscreen expand button and its own copy-link footer bar —
        reusing it gives this banner the same reliability, not just the same look. */}
    {sourceVideo&&!sourceEvent&&(()=>{
      const embedUrl=sourceVideo.id?`https://www.youtube.com/embed/${sourceVideo.id}`:null;
      // Mirrors the reference banner's subtitle line (venue · fn · space) with whatever the
      // video's own tags give us, instead of the old full tag-chip wall (tier + every color +
      // every style + io) that made this card read as a tagging summary rather than a source card.
      const subLine=[vTag.tier,vTag.io].filter(Boolean).join(" · ");
      return <div className="sb-rcard" style={{...S.card,marginBottom:0,overflow:"hidden",flexShrink:0}}>
        <div style={{display:"flex",flexDirection:"column",gap:0}}>
          <div style={{width:"100%",height:140,flexShrink:0,position:"relative",background:"linear-gradient(135deg,#1a1a2e,#C9A96E)",overflow:"hidden"}}>
            <LazyYT src={embedUrl} gradient="linear-gradient(135deg,#1a1a2e,#C9A96E)" poster={vidForTitle?.thumb} title={vTitle} style={{position:"absolute",inset:0}}/>
          </div>
          <div style={{flex:1,padding:"10px 12px",display:"flex",flexDirection:"column",justifyContent:"center"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"flex-start",flexWrap:"wrap",gap:6,marginBottom:6}}>
              <div>
                <div style={{fontSize:9,color:textS,textTransform:"uppercase",letterSpacing:1,fontWeight:600,marginBottom:3}}>Building from video</div>
                <div title={vTitle} style={{fontSize:12.5,fontWeight:700,lineHeight:1.4,
                  whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{vTitle}</div>
                {subLine&&<div style={{fontSize:11,color:textS,marginTop:2,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{subLine}</div>}
              </div>
              {/* Tier chip + Save to Video Master — Upload moved out of the card, see UPLOAD, ALWAYS below. */}
              {showCosts&&<div style={{display:"flex",alignItems:"center",gap:8,flexBasis:"100%",width:"100%"}}>
                <span style={{fontSize:9.5,padding:"2px 8px",borderRadius:8,background:cat.bg,color:cat.color,fontWeight:600}}>{cat.label}</span>
                {videoMasterControls}
              </div>}
              {videoMasterNote}
            </div>
          </div>
        </div>
      </div>;
    })()}
    {/* ═══ NO REFERENCE AT ALL ═══ A from-scratch build (no video, no library reference) still
        needs a way to become a video's master — the "Attach to a video" control above only ever
        renders inside one of the two banner cards, both gated on having SOME reference. This is
        just that same control, on its own, for when neither banner exists to carry it. */}
    {!sourceEvent&&!sourceVideo&&<div className="sb-rcard" style={{...S.card,marginBottom:0,flexShrink:0,padding:"10px 12px",display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
      <span style={{fontSize:11,color:textS}}>No reference for this build</span>
      {videoMasterControls}
    </div>}
      </>;
    })()}
    {/* ═══ UPLOAD, ALWAYS ═══
        Upload lives HERE, below the reference card, and nowhere else.
        It used to be rendered inside the two banners above — and both are gated on having a source
        (sourceEvent for one, sourceVideo for the other), so building without a reference, or on a
        function that has none, made the upload button vanish along with the card. That is precisely
        when it is most needed: no reference to work from means client photos are all there is. The
        first fix added this copy for the no-reference case only, which left the button in two places
        and moving between them as the reference came and went.
        One position, always. Uploading a client photo is an action on the BUILD, not a property of
        the reference, so it does not belong inside a card that describes the reference — and a
        control that stays put is one people can find without looking. */}
    <div style={{flexShrink:0, display:"flex", alignItems:"center", justifyContent:"flex-end", gap:8}}>
      {/* Discrete, deliberately unlabeled — see hideDiscountFromClient (StudioApp.jsx). The
          Fixed-Venue standing / cross-function-reuse discount is NOT gated by this anymore (owner
          ask, 2026-11-03): it's a fact about what's physically already there, so it prices
          discounted for the guest in Build, Summary and every export whether or not this is ticked.
          OFF by default (unticked = hidden) only hides the ♻️ Repeat-zone discount — ticking it
          applies that one to the guest build too. Deal Check is unaffected either way — it has its
          own separate cost engine and always applies the real discount regardless of this checkbox. */}
      <label title="Apply the ♻️ Repeat-zone discount to this customer's build too (off by default — Fixed-Venue discount always applies; Deal Check always applies both)"
        style={{display:"inline-flex",alignItems:"center",opacity:!hideDiscountFromClient?0.85:0.25,cursor:activeClientId?"pointer":"not-allowed"}}>
        <input type="checkbox" checked={!hideDiscountFromClient} disabled={!activeClientId}
          onChange={e=>{
            const v=e.target.checked;
            const client=clientLedger.find(c=>c.id===activeClientId);
            // who flipped it and when ride along, so every tab can say so - another person's click reaches this screen live and
            // otherwise looks like the price changing by itself
            saveClientLedger(clientLedger.map(c=>c.id===activeClientId?{...c,guestDiscount:v,guestDiscountBy:authUser?.name||"—",guestDiscountAt:Date.now()}:c), undefined, {discount:true});
            logDiscountToClientToggle(authUser, client, v);
            // let go of focus: a focused checkbox flips on the Space key, so pressing Space to scroll the page afterwards
            // silently toggled the client discount (Pushpanjali STD: 20+ flips in 10 minutes nobody meant to make)
            e.target.blur();
          }}
          onKeyDown={e=>{ if(e.key===" "||e.key==="Enter") e.preventDefault(); }}
          style={{width:11,height:11,cursor:activeClientId?"pointer":"not-allowed",accentColor:accent}}/>
      </label>
      {BANNER_UPLOAD}
    </div>
            </div>{/* .bd-rail-scroll */}
          </div>}
      <div className="bd-col" style={{flex:1,minWidth:0}}>

    {/* ═══ FABRIC PALETTE ═══ Brought back as a deliberately narrow control: this sets fn.fnPalette,
        which Deal Check's Truss tab (DCTrussTab.jsx) reads for its anchor colours when auto-filling
        masking/liza/curtain fabric allocation — production planning, not client-facing. It does
        NOT touch photo matching or filtering; that's the separate "Color palette" filter inside
        each zone's own Photo Filters. Was previously auto-only (from the selected video's tag,
        with no override) — this reintroduces a manual pick, per zone group's own function. */}
    {(()=>{
      const isPrimaryFn = activeFnIdx === 0;
      const currentStr = isPrimaryFn ? (clientPalette || "Custom") : (extraFunctions[activeFnIdx - 1]?.palette || "Custom");
      // Each picked colour can now be tagged with WHICH fabric(s) it's meant for (owner ask,
      // 2026-10-17) — a bare name still means "every material" exactly like before, so every
      // pre-existing saved deal reads identically; parseFabricPalette/stringifyFabricPalette
      // (lib/studio/pricing.js) are the one shared place that format is written and read, same
      // helpers Deal Check's own auto-fill (anchorsForPaletteByMaterial) consumes.
      const curColors = parseFabricPalette(currentStr);
      const setFabricColors = (colors) => {
        const v = stringifyFabricPalette(colors);
        if (isPrimaryFn) setClientPalette(v);
        else setExtraFunctions(p => p.map((f, i) => i === activeFnIdx - 1 ? { ...f, palette: v } : f));
      };
      // Owner ask (2026-10-16): options come from the colours actually configured in IMS's
      // Liza/Wall-Masking/Velvet-Curtain fabric stock (Admin → Settings → Fabric Stock & Pricing),
      // not the general photo-filter colour taxonomy — picking a name here that no fabric colour
      // actually matches used to silently fall back to whichever colour had the most stock, with no
      // way to tell. Every option listed now is guaranteed to be a real, matchable fabric colour.
      // Also carries each colour's own reference photo (if the admin uploaded one) and which of the
      // 3 stocks it actually has stock in, so toggling a material icon for a colour that was never
      // even in Curtain stock can't silently claim it is. Every colour with a stock row (not switched
      // off for Build) is listed even at zero stock (owner ask, 2026-11-28) — a salesperson can still
      // pick it; IMS's own fabric-shortfall auto-PO notices and buys it once the deal sells. `stocked`
      // (narrower than `in`) is just what to show dim vs solid below (lib/studio/fabricColourOptions.js).
      const fabricColourInfo = fabricColourOptions(structRates?.trussInv, curColors.map(c => c.name));
      const opts = azSort([...fabricColourInfo.keys()]);
      const matched = fabricPaletteQ.trim() ? paletteSearch(opts, fabricPaletteQ) : opts;
      // Multiple colours (owner ask): widen the acceptable set rather than pin one — Deal Check's
      // auto-fill (autoFillFabricAllocation) already tries every anchor it's given and lands on
      // whichever has the best stock, so picking several here just gives it more to choose from.
      // A newly-picked colour defaults to materials: null ("every material") — unchanged behaviour
      // until the salesperson actually narrows it down with the icons below.
      const toggleColour = (name) => {
        const on = curColors.some(c => c.name === name);
        setFabricColors(on ? curColors.filter(c => c.name !== name) : [...curColors, { name, materials: null }]);
      };
      const FABRIC_MATERIAL_ICONS = [["liza","🧣"],["masking","🧱"],["curtain","🎀"]];
      const toggleMaterial = (name, material) => {
        setFabricColors(curColors.map(c => {
          if (c.name !== name) return c;
          const cur = c.materials || FABRIC_MATERIAL_ICONS.map(([m]) => m);
          const next = cur.includes(material) ? cur.filter(m => m !== material) : [...cur, material];
          return { ...c, materials: next };
        }));
      };
      const optRow = (v) => {
        const on = curColors.some(c => c.name === v);
        const info = fabricColourInfo.get(v);
        return (
          <div key={v} className="fp-opt" data-on={on?"1":"0"} onClick={()=>toggleColour(v)} style={{display:"flex",alignItems:"center",gap:7,padding:"5px 9px",borderRadius:6,cursor:"pointer",fontSize:11,
            fontWeight:on?700:400,
            background:on?`${accent}18`:"transparent",
            color:on?accent:textP}}>
            <span style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:13,height:13,borderRadius:4,flexShrink:0,border:`1px solid ${on?accent:border}`,background:on?accent:"transparent",color:"#fff"}}>{on&&<IconCheck size={9}/>}</span>
            {info?.photo ? <img src={thumbUrl(info.photo, 16)} loading="lazy" decoding="async" alt="" onClick={e=>{e.stopPropagation();setLightbox({idx:0,items:[{src:info.photo,name:v}]});}} style={{width:16,height:16,borderRadius:3,objectFit:"cover",flexShrink:0,cursor:"zoom-in"}}/> : null}
            <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",flex:1,minWidth:0}}>{v}</span>
            {/* picked on this deal but gone from IMS Fabric Stock - listed only so it can be un-ticked */}
            {info?.removed && <span title="No longer in IMS Fabric Stock - untick to remove it from this deal" style={{fontSize:9,fontWeight:700,color:"#c0392b",textTransform:"uppercase",letterSpacing:0.3,flexShrink:0}}>Removed</span>}
            {/* offered (has a row, not switched off) but nothing on the shelf right now - still pickable, just flagged so it isn't mistaken for genuinely in stock */}
            {!info?.removed && info && info.in.size>0 && info.stocked.size===0 && <span title="No stock right now in IMS Fabric Stock - still pickable; ops will be asked to buy it once this deal sells" style={{fontSize:9,fontWeight:700,color:"#b7791f",textTransform:"uppercase",letterSpacing:0.3,flexShrink:0}}>No stock</span>}
            {/* which of the three fabrics this colour is offered for: solid = stocked now, dim with an amber dot = offered but nothing on the shelf (still pickable), struck through = no row at all for this fabric */}
            <span style={{display:"inline-flex",gap:2,flexShrink:0}}>
              {FABRIC_MATERIAL_ICONS.map(([m, icon]) => {
                const offered = !!info?.in.has(m);
                const stocked = !!info?.stocked.has(m);
                const label = `${m[0].toUpperCase()}${m.slice(1)}`;
                const title = !offered ? `${label} — not available` : stocked ? `${label} — available` : `${label} — no stock right now; ops will be asked to buy it once this deal sells`;
                return (
                  <span key={m} title={title} style={{fontSize:10,lineHeight:1,position:"relative",display:"inline-block",opacity:!offered?0.22:stocked?1:0.5,filter:!offered?"grayscale(1)":undefined,textDecoration:!offered?"line-through":undefined}}>
                    {icon}
                    {offered&&!stocked&&<span aria-hidden="true" style={{position:"absolute",top:-2,right:-3,width:5,height:5,borderRadius:"50%",background:"#f59e0b"}}/>}
                  </span>
                );
              })}
            </span>
          </div>
        );
      };
      // Not covered by the isFnSwitching veil below (that wrapper starts further down, around the
      // element cards only) — without this a click landing here mid-switch set the palette on
      // whichever function the switch settles onto, not the one the user was actually looking at
      // when they clicked. Same reason for the Floral Ratio control just below.
      return <div style={{display:"flex",alignItems:"center",gap:7,marginBottom:14,flexWrap:"wrap",
        opacity:ctx.isFnSwitching?0.45:undefined,pointerEvents:ctx.isFnSwitching?"none":undefined,transition:"opacity .15s ease"}}>
        <span style={{display:"flex",color:accent}}><IconPalette size={13}/></span>
        <span style={{fontSize:11.5,fontWeight:600,color:textP}}>Fabric Palette</span>
        <span title="Sets masking/drape colour allocation in Deal Check — doesn't affect the photo filters above" style={{fontSize:10,color:textS,cursor:"help"}}>ⓘ</span>
        <div style={{position:"relative"}}>
          <div className="pal-pill" onClick={()=>setFabricPaletteOpen(o=>!o)} title="Click to change"
            style={{userSelect:"none",display:"inline-flex",alignItems:"center",gap:6,padding:"4px 10px",borderRadius:8,
              border:`1px solid ${fabricPaletteOpen?accent:border}`,background:cardBg,cursor:"pointer",
              fontSize:11,fontWeight:600,color:curColors.length===0?textS:textP,maxWidth:200}}>
            <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>
              {curColors.length===0?"Custom":curColors.length<=2?curColors.map(c=>c.name).join(", "):`${curColors[0].name} +${curColors.length-1} more`}
            </span>
            <span style={{display:"inline-flex",transform:fabricPaletteOpen?"rotate(180deg)":"none",transition:"transform .42s var(--ease-spring)",color:textS,flexShrink:0}}><IconChevron size={10}/></span>
          </div>
          <ExitHold value={fabricPaletteOpen} ms={230}>{(fpOpen, closing)=>fpOpen&&<div className={closing?"ui-drop-out":"ui-drop-in"} style={{position:"absolute",top:"100%",left:0,zIndex:60,marginTop:4,width:240,
            background:cardBg,border:`1px solid ${border}`,borderRadius:9,boxShadow:"0 6px 20px rgba(0,0,0,0.22)",padding:8}}>
            <SmoothInput data-view-input="" autoFocus value={fabricPaletteQ} onChange={e=>setFabricPaletteQ(e.target.value)}
              placeholder="Search fabric colours…" style={{...S.input,fontSize:11,padding:"5px 8px",marginBottom:6,width:"100%"}}/>
            <div style={{maxHeight:220,overflowY:"auto"}}>
              {matched.map(v=>optRow(v))}
              {matched.length===0&&<div style={{padding:"5px 9px",fontSize:10.5,color:textS}}>{fabricPaletteQ.trim()?"No matches":"No fabric colours configured yet — add some in IMS Admin → Fabric Stock"}</div>}
            </div>
            {curColors.length>0&&<div style={{padding:"6px 9px 2px",borderTop:`1px solid ${border}`,marginTop:4}}>
              <div style={{fontSize:9.5,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.4,marginBottom:4}}>Use for</div>
              {curColors.map(c => {
                const mats = c.materials || FABRIC_MATERIAL_ICONS.map(([m]) => m);
                return (
                  <div key={c.name} style={{display:"flex",alignItems:"center",gap:4,marginBottom:4}}>
                    <span style={{fontSize:10.5,color:textP,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.name}</span>
                    {FABRIC_MATERIAL_ICONS.map(([m, icon]) => {
                      const off = fabricColourInfo.has(c.name) && !fabricColourInfo.get(c.name).in.has(m); // switched off in IMS for this fabric (no row, or hideInBuild)
                      const on = mats.includes(m) && !off;
                      const stockedNow = !!fabricColourInfo.get(c.name)?.stocked.has(m); // has a row but zero stock right now - still toggleable, just flagged
                      const title = off ? `${m[0].toUpperCase()}${m.slice(1)} — not available for ${c.name} (switched off, or no stock row, in IMS → Fabric Stock)`
                        : `${m[0].toUpperCase()}${m.slice(1)} — ${on?"used":"not used"} for ${c.name}${on && !stockedNow ? " (no stock right now — will be flagged for buying once sold)" : ""}`;
                      return <span key={m} onClick={(e)=>{e.stopPropagation(); if (!off) toggleMaterial(c.name,m);}} title={title}
                        style={{fontSize:11,width:18,height:18,display:"flex",alignItems:"center",justifyContent:"center",borderRadius:4,cursor:off?"not-allowed":"pointer",opacity:on?1:off?0.4:0.25,background:on?`${accent}18`:"transparent",position:"relative",filter:off?"grayscale(1)":undefined}}>{icon}{off&&<span aria-hidden="true" style={{position:"absolute",left:2,right:2,top:"50%",height:1.5,background:"#d33",transform:"rotate(-35deg)",borderRadius:1}}/>}{on&&!stockedNow&&<span aria-hidden="true" style={{position:"absolute",top:-1,right:-1,width:5,height:5,borderRadius:"50%",background:"#f59e0b"}}/>}</span>;
                    })}
                  </div>
                );
              })}
            </div>}
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:6,marginTop:6,paddingTop:6,borderTop:`1px solid ${border}`}}>
              <span onClick={()=>setFabricColors([])} style={{fontSize:10.5,color:textS,cursor:"pointer"}}>Clear</span>
              <span onClick={()=>{setFabricPaletteQ("");setFabricPaletteOpen(false);}} style={{fontSize:10.5,fontWeight:700,color:accent,cursor:"pointer"}}>Done</span>
            </div>
          </div>}</ExitHold>
        </div>
        {/* ── FLOWER PALETTE ── The floral colour family for this function, beside the fabric one.
            Stored per function exactly like Fabric Palette: function 1 in clientFlowerPalette, every
            other one as extraFunctions[i].flowerPalette. A fixed short list, so no search box. */}
        {(()=>{
          // Live from IMS's "Artificial Flower Bunch" inventory sub-category (lib/ims/helpers.js) —
          // a new colour bunch added in IMS (e.g. "Orange") shows up here with no code change.
          const FLOWER_PALETTES = flowerPaletteTuplesOf(imsInventory);
          const curFRaw = isPrimaryFn ? (clientFlowerPalette || "") : (extraFunctions[activeFnIdx - 1]?.flowerPalette || "");
          const curColors = parseFlowerPalette(curFRaw); // [{name,pct}] — empty when nothing chosen
          const setFlowerColors = (colors) => {
            const v = stringifyFlowerPalette(colors);
            if (isPrimaryFn) setClientFlowerPalette(v);
            else setExtraFunctions(p => p.map((f, i) => i === activeFnIdx - 1 ? { ...f, flowerPalette: v } : f));
          };
          // Toggling keeps a ratio only once 2+ colours are picked — Deal Check's artificial-bunch
          // auto-split (autoSplitArtificialByPalette, lib/studio/pricing.js) divides the total kg
          // between whichever colours are named here, in this ratio, matched against actual
          // "Artificial Flower Bunch" inventory items by name.
          const toggleFlowerColour = (name) => {
            const names = curColors.map(c => c.name);
            const nextNames = names.includes(name) ? names.filter(n => n !== name) : [...names, name];
            if (nextNames.length <= 1) { setFlowerColors(nextNames.map(n => ({ name: n, pct: 100 }))); return; }
            const even = Math.round((100 / nextNames.length) * 10) / 10;
            setFlowerColors(nextNames.map((n, i) => ({ name: n, pct: i === nextNames.length - 1 ? Math.round((100 - even * (nextNames.length - 1)) * 10) / 10 : even })));
          };
          // Editing one colour's own ratio used to leave every OTHER colour's pct untouched, so the
          // stored total almost never landed on 100 — and parseFlowerPalette ALWAYS renormalizes to
          // 100% the moment it reparses (every render reads curColors fresh from the stored string).
          // Typing "60" for White next to Yellow's still-50 committed {White:60, Yellow:50} (110
          // total), which reparsed as {White:54.5, Yellow:45.5} — correct arithmetic, wrong result:
          // the owner typed 60/40, not 54.5/45.5. Redistributing the complement across the other
          // colour(s) HERE, before it's ever stored, means the total is already 100 (up to rounding)
          // and that later renormalize is a no-op. Two colours: the other one becomes exactly
          // 100-newPct. Three or more: the remainder is split across the others in proportion to
          // their OWN current relative weights, so editing one never silently flattens the ratio
          // the other two already had between themselves.
          const setRatio = (name, pct) => {
            const newPct = Math.max(0, Math.min(100, Number(pct) || 0));
            const others = curColors.filter(c => c.name !== name);
            const remainder = Math.round((100 - newPct) * 10) / 10;
            if (!others.length) { setFlowerColors(curColors.map(c => c.name === name ? { ...c, pct: newPct } : c)); return; }
            const othersSum = others.reduce((s, c) => s + (Number(c.pct) || 0), 0);
            let allocated = 0;
            const nextOthers = others.map((c, i) => {
              if (i === others.length - 1) return { ...c, pct: Math.round((remainder - allocated) * 10) / 10 };
              const share = othersSum > 0
                ? Math.round(((Number(c.pct) || 0) / othersSum) * remainder * 10) / 10
                : Math.round((remainder / others.length) * 10) / 10;
              allocated += share;
              return { ...c, pct: share };
            });
            setFlowerColors(curColors.map(c => c.name === name ? { ...c, pct: newPct } : nextOthers.find(o => o.name === c.name)));
          };
          const ratioSum = curColors.reduce((s, c) => s + (Number(c.pct) || 0), 0);
          const dot = (hex) => <span style={{width:10,height:10,borderRadius:"50%",background:hex,border:"1px solid rgba(0,0,0,0.18)",flexShrink:0}}/>;
          const curHex = curColors.length === 1 ? FLOWER_PALETTES.find(([n])=>n===curColors[0].name)?.[1] : null;
          const label = curColors.length === 0 ? "Choose" : curColors.length === 1 ? curColors[0].name : curColors.map(c=>c.name).join(", ");
          return <>
            <span style={{display:"flex",color:accent,marginLeft:10}}><IconFlower size={13}/></span>
            <span style={{fontSize:11.5,fontWeight:600,color:textP}}>Flower Palette</span>
            <div style={{position:"relative"}}>
              <div className="pal-pill" onClick={()=>setFlowerPaletteOpen(o=>!o)} title="Click to change"
                style={{userSelect:"none",display:"inline-flex",alignItems:"center",gap:6,padding:"4px 10px",borderRadius:8,maxWidth:200,
                  border:`1px solid ${flowerPaletteOpen?accent:border}`,background:cardBg,cursor:"pointer",
                  fontSize:11,fontWeight:600,color:curColors.length?textP:textS}}>
                {curHex&&dot(curHex)}
                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{label}</span>
                <span style={{display:"inline-flex",transform:flowerPaletteOpen?"rotate(180deg)":"none",transition:"transform .42s var(--ease-spring)",color:textS,flexShrink:0}}><IconChevron size={10}/></span>
              </div>
              <ExitHold value={flowerPaletteOpen} ms={230}>{(flOpen, closing)=>flOpen&&<div className={closing?"ui-drop-out":"ui-drop-in"} style={{position:"absolute",top:"100%",left:0,zIndex:60,marginTop:4,width:190,
                background:cardBg,border:`1px solid ${border}`,borderRadius:9,boxShadow:"0 6px 20px rgba(0,0,0,0.22)",padding:6}}>
                {FLOWER_PALETTES.map(([name,hex])=>{
                  const on = curColors.some(c=>c.name===name);
                  // artificial stock short for this function (owner ask 2026-12-11): struck through in red, still pickable - the price then
                  // follows the stock (lib/studio/artStockFallback.js paletteColourStock)
                  const st = paletteColourStockFor ? paletteColourStockFor(name, curColors) : null;
                  const shortC = !!st?.short;
                  const kgTxt = (n) => (Math.round((Number(n) || 0) * 10) / 10).toString();
                  const tip = shortC ? (st.needKg > 0 ? `Artificial stock short: ${kgTxt(st.freeKg)} kg free, this function needs ${kgTxt(st.needKg)} kg of ${name}. You can still pick it - real flowers are used for the rest.` : `No artificial ${name} stock free on this date. You can still pick it - real flowers are used.`) : undefined;
                  const red = isDark ? "#F87171" : "#DC2626";
                  return (
                    <div key={name} className="fp-opt" data-on={on?"1":"0"} onClick={()=>toggleFlowerColour(name)} title={tip} style={{display:"flex",alignItems:"center",gap:8,padding:"5px 9px",borderRadius:6,cursor:"pointer",fontSize:11,
                      fontWeight:on?700:400,background:on?`${accent}18`:"transparent",color:on?accent:textP}}>
                      <span style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:13,height:13,borderRadius:4,flexShrink:0,border:`1px solid ${on?accent:border}`,background:on?accent:"transparent",color:"#fff"}}>{on&&<IconCheck size={9}/>}</span>
                      {dot(hex)}
                      <span style={shortC?{textDecoration:"line-through",textDecorationColor:red,textDecorationThickness:2,color:red}:undefined}>{name}</span>
                      {shortC&&<span className="sr-only">{" - artificial stock short"}</span>}
                    </div>
                  );
                })}
                {curColors.length>1&&<div style={{padding:"6px 9px 2px",borderTop:`1px solid ${border}`,marginTop:4}}>
                  <div style={{fontSize:9.5,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.4,marginBottom:4}}>Ratio</div>
                  {curColors.map(c=>(
                    <div key={c.name} style={{display:"flex",alignItems:"center",gap:6,marginBottom:4}}>
                      <span style={{fontSize:10.5,color:textP,flex:1,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{c.name}</span>
                      {/* commitOn="blur" — parseFlowerPalette (lib/studio/pricing.js) always
                          normalizes every ratio to sum to 100% the moment it reparses the stored
                          string, which happens on every render (curColors is derived fresh from it).
                          A plain controlled input committing on every keystroke fed that round-trip
                          back in immediately: typing "6" toward "60" committed Orange:6 next to
                          Pastel's still-50, which renormalized on the very next render to
                          Orange:10.7/Pastel:89.3 before a second digit could ever be typed. Keeping
                          the typed text local until blur — same fix NumField already gives every
                          other quantity field in this app — lets both fields finish being typed
                          before the normalize-to-100 math ever runs. */}
                      <NumField commitOn="blur" min={0} value={c.pct} onCommit={pct=>setRatio(c.name,pct)} onClick={e=>e.stopPropagation()}
                        style={{width:44,padding:"2px 5px",borderRadius:5,border:`1px solid ${border}`,background:cardBg,color:textP,fontSize:10.5,textAlign:"center"}}/>
                      <span style={{fontSize:10,color:textS}}>%</span>
                    </div>
                  ))}
                  <div style={{fontSize:9.5,color:ratioSum===100?textS:"#F59E0B",marginBottom:2}}>{ratioSum===100?"100% total":`${ratioSum}% — auto-scaled to 100%`}</div>
                </div>}
                {curColors.length>0&&<div className="fp-clear" onClick={()=>setFlowerColors([])} style={{padding:"5px 9px",borderRadius:6,cursor:"pointer",fontSize:10.5,color:textS,borderTop:`1px solid ${border}`,marginTop:4}}>Clear</div>}
                <div onClick={()=>setFlowerPaletteOpen(false)} style={{textAlign:"right",padding:"4px 9px 2px",fontSize:10.5,fontWeight:700,color:accent,cursor:"pointer"}}>Done</div>
              </div>}</ExitHold>
            </div>
          </>;
        })()}
        {/* ── LAYOUT ── this function's venue layout image (owner ask 2026-11-17), stored per function like the Flower Palette:
            function 1 in clientLayoutUrl, every other one as extraFunctions[i].layoutUrl. Deal Check shows it; the Dept Book prints
            it on a full page right after the cover. */}
        <LayoutUpload
          ownerKey={`${activeClientId || ""}|${activeFnIdx}|${isPrimaryFn ? (clientDate || "") : (extraFunctions[activeFnIdx - 1]?.date || "")}|${isPrimaryFn ? (fn || "") : (extraFunctions[activeFnIdx - 1]?.type || "")}`}
          value={isPrimaryFn ? (clientLayoutUrl || "") : (extraFunctions[activeFnIdx - 1]?.layoutUrl || "")}
          onChange={(url) => {
            if (isPrimaryFn) setClientLayoutUrl(url || "");
            else setExtraFunctions(p => p.map((f, i) => i === activeFnIdx - 1 ? { ...f, layoutUrl: url || "" } : f));
          }}
          accent={accent} border={border} cardBg={cardBg} textP={textP} textS={textS} />
      </div>;
    })()}

    {/* The date-demand banner that stood here has moved up beside the date itself. */}


    {savedInsps.length>0&&<div style={{background:"#FFF1F2",borderRadius:12,padding:"12px 16px",marginBottom:16,display:"flex",justifyContent:"space-between",alignItems:"center"}}><div style={{display:"flex",alignItems:"center",gap:10}}><div style={{display:"flex",gap:4}}>{savedInsps.slice(0,5).map((s,i)=><div key={i} style={{width:32,height:32,borderRadius:6,background:s.gradient||"#EDE9FE"}}/>)}</div><div style={{fontSize:12,fontWeight:600,color:"#BE123C"}}>{savedInsps.length} inspirations</div></div></div>}




    {/* ═══ FLORAL RATIO CONTROL — art/real split is a design control, show it even when costs are hidden ═══ */}
    {/* Not covered by the isFnSwitching veil below either — see the Fabric Palette comment above for why. */}
    {<div style={{borderRadius:10,padding:"13px 18px",marginBottom:14,border:`1px solid ${border}`,background:isDark?"rgba(255,255,255,0.02)":"#F9F9F9",display:"flex",alignItems:"center",gap:12,
      flexWrap:"wrap",rowGap:10, /* the presets drop to a second line on a phone instead of running off it */
      opacity:ctx.isFnSwitching?0.45:undefined,pointerEvents:ctx.isFnSwitching?"none":undefined,transition:"opacity .15s ease"}}>
      <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
        <span style={{display:"flex",color:accent}}><IconFlower size={16}/></span>
        <span style={{fontSize:12.5,fontWeight:600,color:textP}}>Artificial</span>
      </div>
      <input type="range" min={0} max={100} step={5} value={floralRatio} onChange={e=>setFloralRatio(parseInt(e.target.value))} style={{flex:1,accentColor:accent,cursor:"pointer",minWidth:80}}/>
      <div style={{display:"flex",alignItems:"center",gap:6,flexShrink:0}}>
        <span style={{fontSize:17,fontWeight:700,color:textP,letterSpacing:-0.3,minWidth:44,textAlign:"right"}}>{floralRatio}%</span>
        <div style={{fontSize:10.5,color:textS,lineHeight:1.3}}>art<br/>/{100-floralRatio}% real</div>
      </div>
      <div style={{display:"flex",gap:3,flexShrink:0}}>
        {[0,50,70,100].map(v=><button key={v} onClick={()=>setFloralRatio(v)} style={{padding:"5px 11px",borderRadius:8,border:"none",fontSize:11,fontWeight:floralRatio===v?700:500,cursor:"pointer",background:floralRatio===v?"rgba(0,0,0,0.08)":"transparent",color:floralRatio===v?textP:textS}}>{v}%</button>)}
      </div>
    </div>}

    {/* While a function switch renders, the zones below still show the OLD function's build —
        React keeps the last committed UI on screen during a transition. Left unmarked that reads
        as the click having done nothing, which is what got the pills clicked again. The veil says
        the work is happening and blocks clicks that would otherwise land on the outgoing build. */}
    {ctx.isFnSwitching&&<div style={{position:"relative",zIndex:5,margin:"0 0 10px",padding:"10px 14px",borderRadius:12,border:`1px solid ${accent}55`,background:isDark?"rgba(201,169,110,0.10)":"rgba(201,169,110,0.14)",display:"flex",alignItems:"center",gap:10}}>
      <span style={{width:14,height:14,borderRadius:"50%",border:`2px solid ${accent}44`,borderTopColor:accent,animation:"saRestoreSpin .6s linear infinite",flexShrink:0}}/>
      <span style={{fontSize:12,fontWeight:600,color:accent}}>Loading {activeFnMeta?.type || "function"}…</span>
    </div>}
    {/* ═══ ELEMENT CARDS ═══ One unified photo strip per zone (no Silver/Gold split). ═══ */}
    <div style={ctx.isFnSwitching?{opacity:0.45,pointerEvents:"none",transition:"opacity .15s ease"}:undefined}>
    {/* Every custom zone renders here now, "Other" ones included — not just duplicates of a
        standard zone. They used to get a separate, much simpler card (see git history) built before
        custom-zone photo tagging actually worked, so a photo gallery there would have shown nothing
        no matter what. Now that tagging resolves correctly (areaNamesFor / getLibPhotosForZone,
        StudioApp.jsx), there's no reason "Other" zones shouldn't get the exact same card everything
        else does — photo strip, Scale By, notes, paint allocation, all of it — instead of a second,
        drifting copy of the parts that were duplicated anyway (elements list, truss/platform). */}
    {orderedZoneKeys.map(k=>{
      const czSrc=customZones.find(cz=>cz.id===k);
      const srcType=czSrc?.sourceType||k;
      const el=czSrc?{label:czSrc.name,icon:czSrc.icon||""}:zoneLabelsD[k];
      const isOn=enabledEls[k];const isCust=customMode[k];
      // ── UPDATE MASTER — shared by the header button AND the per-tile one on the selected photo ──
      // Pulled out once so both call sites open the exact same panel on the exact same photo,
      // instead of two copies of "find the master, prefill correction" that could drift apart.
      // findMasterFor — a snapshot of THIS render's `libItems` — the lazy library cache can miss a
      // photo that only ever surfaced through the zone-strip's own server-side match query
      // (getLibPhotosForZone → zoneMatchCache), which never merges into libItems. Falling straight
      // through to "not in the library yet" on that cache miss used to silently fork a brand-new
      // duplicate master (the save path's isNewMaster branch) while the REAL master — still the one
      // every other zone/deal references by this exact id — never received the correction at all.
      // Fetching by id here first turns a cache miss into a bridge instead of a false "new photo".
      const findMasterFor = (p) => (p?.isLibrary && p.eventId) ? (libById.get(p.eventId) || null) : null; // the id map, not a scan of the library per tile
      const masterForSel = findMasterFor(elSelectedPhoto[k]);
      const masterVerified = !!masterForSel?._verified;
      // Generalised so the hover-only per-tile pencil (any photo, not just the one currently selected
      // for pricing) and the header/selected-tile buttons all open the exact same panel through the
      // exact same lookup — one copy of "find the master, prefill correction", not two that could
      // drift apart. `targetPh` defaults to the zone's selected photo, matching the original behaviour
      // of the header's own Update master button.
      const openUpdateMasterFor = async (targetPh) => {
        const selP = targetPh || elSelectedPhoto[k];
        if (!selP?.src) return;
        const m = selP.isLibrary && selP.eventId ? (findMasterFor(selP) || (await ensureLibItems([selP.eventId]))[0]) : null;
        if (!m) {
          setCorrVenueGrp("");
          setCorrectPhoto({ libId: null, zoneKey: k, name: selP.eventName || "", tags: {} });
          return;
        }
        const mv = m.tags?.venue || "";
        setCorrVenueGrp(allInhouseVenues.includes(mv) ? "inhouse" : (mv ? "outside" : ""));
        const mt = JSON.parse(JSON.stringify(m.tags || {}));
        if (mt.areasElements) mt.areasElements = canonicalAreaTags(mt.areasElements);
        // Not the zone's selected photo → seed a private draft from this photo's OWN master, the
        // same way selecting it would (saved full zone spec over the dims-derived one).
        const isSel = elSelectedPhoto[k]?.isLibrary && elSelectedPhoto[k]?.eventId === selP.eventId;
        const draft = isSel ? null : {
          // repeatOverride and foc are deal-specific, same as baseQty — never seed a draft of the
          // master with one left over from an older, pre-strip save (review finding, 2026-11-13,
          // "L1"; foc added alongside it — equally "this item happens to already be at THIS venue
          // for THIS event", meaningless carried into a different deal's draft).
          elements: JSON.parse(JSON.stringify(m.elements || [])).map(({ baseQty: _b, repeatOverride: _ro, kitPartRepeat: _kpr, foc: _fo, focAt: _fa, focBy: _fb, ...e }) => e),
          cfg: { ...(ctx.buildZoneConfig?.(k, m.dims || {}) || {}), ...JSON.parse(JSON.stringify(withoutTrussFoc(m.zoneConfigByType?.[k] || {}))) },
        };
        setCorrectPhoto({ libId: selP.eventId, zoneKey: k, name: m.name || "", tags: mt, draft });
      };
      const openUpdateMaster = () => openUpdateMasterFor();
      // BUG-7. The unfiltered pool is kept so the strip can say how many photos the filter is
      // hiding. The zero case was already handled — an empty zone shows "No X photos match your
      // filters" with a Clear button — but the PARTIAL case had nothing: filters seeded silently by
      // "Customize" (pickAndLoad, from the clicked video's own tags) could cut a zone from thirty
      // photos to three, and the strip just showed three with no indication anything was missing.
      // The only hint was the 🔍(N) badge on the zone header, which is easy to miss and does not say
      // how much it is costing you.
      const unfilteredPhotos = getMatchedPhotos(srcType);
      let matchedPhotos = unfilteredPhotos.filter(ph => {
        if (!zpHasFilters) return true;
        if (!ph.isLibrary || !ph.eventId) return true; // don't filter out event photos
        const li = libById.get(ph.eventId);
        if (!li) return true;
        return zpFilterPhoto(li);
      });
      const hiddenByFilters = Math.max(0, unfilteredPhotos.length - matchedPhotos.length);
      // Verified first, unverified after. Stable, so relevance order survives inside each half.
      // Strip view only — the grid's own ranking (below) uses "has elements" instead, without
      // requiring verification, since an unverified photo with elements still prices correctly.
      const phVerified = (ph) => {
        const li = ph.isLibrary && ph.eventId ? libById.get(ph.eventId) : null;
        return !!li?._verified && (ph.elements || []).length > 0;
      };
      const verifiedFirst = (arr) => {
        const yes = [], no = [];
        for (const ph of arr) (phVerified(ph) ? yes : no).push(ph);
        return [...yes, ...no];
      };
      // ═══ PREFERENCE RANKING (strip only) ═══ Event type and colour palette are enforced as a
      // hard filter earlier (getMatchedPhotos / zpFilterPhoto) — every photo reaching this point
      // already matches both, or neither was picked, so there's nothing left to rank them by here.
      // Venue, venue type, design style and time/setting all rank instead of hiding: a photo's score
      // is how many of the ACTIVE preference dimensions it matches, highest score first;
      // verified-first still decides order within a tie, same as before. The counts feed the caption
      // below — an unlabelled list that still shows non-matches reads as the filter having quietly
      // broken. The grid ranks by favourites/elements instead (below) — venue/style preference
      // doesn't factor into its order, only the strip's.
      const venueOn = !!(zpFilters.venue || []).length;
      const venueTypeOn = !!(zpFilters.venueType || []).length;
      const designStyleOn = !!(zpFilters.designStyle || []).length;
      const timeSettingOn = !!(zpFilters.timeSetting || []).length;
      const tierOn = !!(zpFilters.tier || []).length;
      const anyPrefOn = venueOn || venueTypeOn || designStyleOn || timeSettingOn || tierOn;
      let venuePrefCount = 0, venueTypePrefCount = 0, designStylePrefCount = 0, timeSettingPrefCount = 0, tierPrefCount = 0;
      if (gridZones[k]) {
        // ═══ GRID RANKING ═══ Whatever still carries elements — i.e. actually prices to something —
        // leads, everything else follows. No preference score, no verified requirement: the grid is
        // a browse-everything view, and burying an unverified-but-priceable photo behind a verified
        // empty one made no sense here. Favourites (below) are layered on top of this.
        const hasEls = (ph) => (ph.elements || []).length > 0;
        const withEls = [], without = [];
        for (const ph of matchedPhotos) (hasEls(ph) ? withEls : without).push(ph);
        matchedPhotos = [...withEls, ...without];
      } else if (anyPrefOn) {
        const byScore = new Map();
        for (const ph of matchedPhotos) {
          const li = ph.isLibrary && ph.eventId ? libById.get(ph.eventId) : null;
          let score = 0;
          if (venueOn && zpVenueMatch(li)) { score++; venuePrefCount++; }
          if (venueTypeOn && zpVenueTypeMatch(li)) { score++; venueTypePrefCount++; }
          if (designStyleOn && zpDesignStyleMatch(li)) { score++; designStylePrefCount++; }
          if (timeSettingOn && zpTimeSettingMatch(li)) { score++; timeSettingPrefCount++; }
          if (tierOn && zpTierMatch(li)) { score++; tierPrefCount++; }
          if (!byScore.has(score)) byScore.set(score, []);
          byScore.get(score).push(ph);
        }
        // Verified-first runs INSIDE each score tier, so the preference still leads and verification
        // only decides the order within it. Sorting across tiers would undo the preference entirely.
        matchedPhotos = [...byScore.keys()].sort((a, b) => b - a).flatMap(s => verifiedFirst(byScore.get(s)));
      } else {
        matchedPhotos = verifiedFirst(matchedPhotos);
      }
      // My own favourites (per salesperson — see saveFavPhotos) lead the automatic order. Keyed by
      // the photo's own id/src, never a (photo, zone) pair, so re-tagging a photo to a different
      // zone doesn't orphan its favourite. In the grid, photos favourited by someone ELSE get their
      // own tier right after yours; the strip keeps its narrower "mine only" behaviour. The group
      // partition below runs AFTER this, so a favourited-but-ungrouped photo can never jump in
      // front of the group.
      const favKey = (ph) => ph.eventId || ph.src;
      const isMyFavPhoto = (ph) => !!favPhotos[favKey(ph)]?.[authUser?.id];
      const isAnyFavPhoto = (ph) => { const m = favPhotos[favKey(ph)]; return !!m && Object.values(m).some(Boolean); };
      const favOrder = (arr) => {
        if (gridZones[k]) {
          const mine = [], others = [], rest2 = [];
          for (const ph of arr) (isMyFavPhoto(ph) ? mine : isAnyFavPhoto(ph) ? others : rest2).push(ph);
          return [...mine, ...others, ...rest2];
        }
        if (!arr.some(isMyFavPhoto)) return arr;
        const favd = [], rest2 = [];
        for (const ph of arr) (isMyFavPhoto(ph) ? favd : rest2).push(ph);
        return [...favd, ...rest2];
      };
      // This session's uploads into this zone, newest first — right after favourites. The zone's
      // photo pool is cached per area and doesn't refetch on an upload, so a brand-new photo isn't in
      // it yet; pull it in from libById the same way group members are (filters still apply).
      const uploads = (recentUploads || {})[k] || [];
      if (uploads.length) {
        const present = new Set(matchedPhotos.map(ph => ph.eventId).filter(Boolean));
        for (const id of uploads) {
          if (present.has(id)) continue;
          const li = libById.get(id);
          if (li?.url && (!zpHasFilters || zpFilterPhoto(li))) matchedPhotos.push(libPhotoEntry({ ...li, _grouped: false }));
        }
        // Moved to the front BEFORE favOrder: favOrder's partitions are stable, so favourites land
        // first and these follow them, ahead of everything else.
        const upOrder = new Map(uploads.map((id, i) => [id, i]));
        const isUp = (ph) => ph.isLibrary && ph.eventId && upOrder.has(ph.eventId);
        const up = matchedPhotos.filter(isUp).sort((a, b) => upOrder.get(a.eventId) - upOrder.get(b.eventId));
        matchedPhotos = [...up, ...matchedPhotos.filter(ph => !isUp(ph))];
      }
      matchedPhotos = favOrder(matchedPhotos);
      // The group leads EVERYTHING, favourites included — it partitions last, over the fav order
      // above (the old order ran favourites after the group, which put them in front of it). In
      // the grid, "group" is the live tick set, so a photo moves to the front the moment it's
      // ticked instead of after the save round-trip. Saved members keep their arranged order
      // (groupRank); newly ticked ones follow them.
      const grpOn = !!gridZones[k];
      const grpPicked = grpOn ? grpSelFor(k) : EMPTY_SET;
      const inGrp = (ph) => (grpOn && ph.isLibrary && ph.eventId) ? grpPicked.has(ph.eventId) : ph.grouped;
      if (matchedPhotos.some(inGrp)) {
        const inGroup = [], rest = [];
        for (const ph of matchedPhotos) (inGrp(ph) ? inGroup : rest).push(ph);
        inGroup.sort((a, b) => (a.groupRank ?? Infinity) - (b.groupRank ?? Infinity));
        matchedPhotos = [...inGroup, ...rest];
      }
      // Just-unticked photos sit right after the group (most recent first) rather than dropping
      // back to wherever the automatic sort would bury them.
      const unticked = grpOn ? (grpUnticked[k] || []) : [];
      if (unticked.length) {
        // A group member needn't be tagged to this zone — applyZoneGroupOrder pulls it in from the
        // library by id. Unticked, nothing pulls it in any more, so it would drop out of the list
        // entirely. Bring it back from libById the same way (filters still apply, as for groups).
        const present = new Set(matchedPhotos.map(ph => ph.eventId).filter(Boolean));
        for (const id of unticked) {
          if (present.has(id)) continue;
          const li = libById.get(id);
          if (li?.url && (!zpHasFilters || zpFilterPhoto(li))) matchedPhotos.push(libPhotoEntry({ ...li, _grouped: false }));
        }
        const order = new Map(unticked.map((id, i) => [id, i]));
        const isUn = (ph) => ph.isLibrary && ph.eventId && order.has(ph.eventId) && !inGrp(ph);
        const grpPart = [], unPart = [], rest = [];
        for (const ph of matchedPhotos) (inGrp(ph) ? grpPart : isUn(ph) ? unPart : rest).push(ph);
        unPart.sort((a, b) => order.get(a.eventId) - order.get(b.eventId));
        matchedPhotos = [...grpPart, ...unPart, ...rest];
      }
      // ═══ FINAL TIERS ═══ Recently viewed leads both views (most recent first), so the strip's four
      // tiles are the photos this salesperson was last looking at. The grid then runs your
      // favourites → others' favourites → has elements → the rest. Stable partitions over the order
      // built above, so the group / unticked placement still holds inside each tier.
      // Live, not frozen at grid-open: a photo you click shows up under Recently viewed straight away.
      const recentRank = new Map(recentPhotos.map((id, i) => [id, i]));
      const isRecentPhoto = (ph) => recentRank.has(favKey(ph));
      const phTier = (ph) => isRecentPhoto(ph) ? 0 : !gridZones[k] ? 1 : isMyFavPhoto(ph) ? 1 : isAnyFavPhoto(ph) ? 2 : (ph.elements || []).length > 0 ? 3 : 4;
      {
        const tiers = [[], [], [], [], []];
        for (const ph of matchedPhotos) tiers[phTier(ph)].push(ph);
        tiers[0].sort((a, b) => recentRank.get(favKey(a)) - recentRank.get(favKey(b)));
        // Price sort (grid view only) re-sorts WITHIN each tier rather than replacing them — a
        // ticked/favourited/recent photo stays in its tier, just reordered by price inside it, same
        // as Browse's grid sorts within favourites/recently-viewed rather than flattening past them.
        const priceDir = gridZones[k] ? gridPriceSort[k] : null;
        if (priceDir) {
          const dir = priceDir === "asc" ? 1 : -1;
          const priceOf = (ph) => { const c = calcPhotoCost(k, ph); return Number.isFinite(c) ? c : null; };
          const byPrice = (a, b) => { const pa = priceOf(a), pb = priceOf(b); if (pa == null && pb == null) return 0; if (pa == null) return 1; if (pb == null) return -1; return (pa - pb) * dir; };
          for (const t of tiers) t.sort(byPrice);
        }
        matchedPhotos = tiers.flat();
      }
      // Pin the last-selected photo to the FRONT of the strip (and force it in even if relevance/
      // filters would drop it), so re-opening a saved session shows the saved pick first — no
      // scrolling left/right to hunt for it. Its saved elements & dims live in zoneElements/
      // zoneConfig and are already restored; keeping it first also stops an accidental click on a
      // different photo from resetting those edits.
      // Grid view only skips this: with the whole set laid out at once, a selected tile jumping to
      // the front of the grid moved the very thing you just clicked out from under your cursor.
      // matchedPhotos is recomputed fresh every render, so toggling OFF grid view (back to the
      // strip) re-enters this branch on its own and pins the pick to the front right then — no
      // separate "reorder on view change" logic needed.
      const selP = elSelectedPhoto[k];
      if (selP?.src && !gridZones[k]) {
        const existing = matchedPhotos.find(ph => ph.src === selP.src);
        matchedPhotos = [existing || selP, ...matchedPhotos.filter(ph => ph.src !== selP.src)];
      }
      // The lightbox walks the set the photo you opened belongs to, not the whole zone. Stepping
      // out of a 5-photo group into the other 237 reads as the group having silently ended, and the
      // "1 / 242" counter says nothing about where in the group you are. Computed after every
      // reorder above (including the selected-photo pin), so a grouped photo moved to the front is
      // still counted as grouped rather than assumed to be at a fixed index.
      // With no group, everything lands in lbRest and this is the old whole-zone behaviour.
      // Grid open: warm every tile's thumbnail in parallel now, so scrolling the grid reads from
      // cache instead of each lazy <img> starting its download only as it scrolls into view. Same
      // size the grid <img> asks for (95), so it's the same URL. Deferred out of render; repeat
      // calls are free (prefetchImages skips anything it has already fetched).
      if (gridZones[k]) {
        const urls = matchedPhotos.map(ph => thumbUrl(ph.src, 95));
        setTimeout(() => prefetchImages(urls, { concurrency: 8 }), 0);
      }
      const lbGrouped = matchedPhotos.filter(p => p.grouped);
      const lbRest = matchedPhotos.filter(p => !p.grouped);
      // Grouping selection for this zone, plus how much of it is already pinned — that decides
      // whether the bar offers to pin, to unpin, or both.
      // Grouping lives in the ▦ grid view only. The strip shows four large tiles at a time, which
      // is for judging one photo; picking a set to pin is a survey job, and that's what the grid is.
      // Keeping the ticks out of the strip also keeps its tiles free of a control that competes
      // with the click that actually selects a photo for pricing.
      // Grouping is on for every zone, Installations included. It was briefly off there, while the
      // multi-photo merge was on, because both showed as ticks and one zone offering two different
      // kinds of tick is genuinely confusing. With the merge now off (see isMultiPhotoZone in
      // StudioApp) there is only one kind left, and pinning is worth having everywhere: it reorders
      // the picker, it does not touch the build.
      const grpArea = groupAreaFor(srcType, el.label);
      // The EXACT list for this function, not groupIdsFor's any-function fallback.
      const grpSaved = zoneGroups?.[grpArea]?.[groupFn] || [];
      const isDuplicate=!!czSrc?.sourceType;
      /* Drop target is the whole card; the drag HANDLE is the grip in the header below. Making
         the card itself draggable would fight every text selection and every control inside it. */
      return(<div key={k} id={`zone-${k}`} className="zone-row"
        onPointerDownCapture={()=>{ if (uploadZone !== k) setUploadZone(k); }}
        /* Reorder LIVE as you drag over a card, rather than only on drop. That is what makes the
           other zones slide out of the way while you are still holding the card — the list you
           are looking at is already the list you will get, so there is nothing to guess at. The
           drop then only has to clear the drag state. */
        onDragOver={e=>{
          if(!dragZone || dragZone===k) return;
          e.preventDefault(); e.dataTransfer.dropEffect="move";
          // Only once the pointer is past this zone's middle (crossedMiddle), and not while the last swap is still sliding.
          const now=performance.now();
          if(now<zoneSwapLockRef.current) return;
          const r=e.currentTarget.getBoundingClientRect();
          if(!crossedMiddle(orderedZoneKeys.indexOf(dragZone), orderedZoneKeys.indexOf(k), e.clientY, r.top, r.height)) return;
          zoneSwapLockRef.current=now+ZONE_SLIDE_MS;
          moveZone(dragZone,k);
        }}
        onDrop={e=>{ e.preventDefault(); setDragZone(null); }}
        /* No `transition` in this style object on purpose: React owns every property listed here
           and rewrites them on each render, which would wipe the transform transition FLIP sets
           imperatively mid-animation. The drop-target outline is gone too — the list reorders
           live now, so the card's real position IS the preview. */
        style={{background:isOn?cardBg:isDark?"#12121F":"#FAFAFA",borderRadius:14,border:isOn?`2px solid ${isDuplicate?"#C9A96E":"#444"}`:`1px solid ${isDark?"rgba(255,255,255,0.08)":"rgba(26,26,46,0.09)"}`,marginBottom:10,overflow:"hidden",opacity:dragZone===k?0.4:1,outline:dragZone===k?`2px dashed ${accent}`:"none",outlineOffset:2}}>
        {/* Only the Details chip collapses an open zone. The whole header used to do it, so any
            stray click — on the name, the summary text, the empty space — folded the zone away
            mid-edit. An OFF zone still switches on from anywhere in the row, since there is nothing
            to lose there and it makes the row an easy target. */}
        <div className="zone-head" style={{display:"flex",justifyContent:"space-between",alignItems:"center",padding:"14px 18px",cursor:isOn?"default":"pointer"}} onClick={()=>{ if(!isOn) toggleEl(k); }}>
          <div style={{display:"flex",alignItems:"center",gap:12,flex:1,minWidth:0}}>
            {/* The drag handle. draggable lives HERE, not on the card, so text inside the zone
                stays selectable and no inner control gets hijacked into starting a drag.
                stopPropagation on mousedown/click: the header toggles an OFF zone on, and
                grabbing the grip must not also switch the zone. */}
            <div draggable
              onDragStart={e=>{
                setDragZone(k);
                e.dataTransfer.effectAllowed="move";
                try{ e.dataTransfer.setData("text/plain",k); }catch{ /* Safari */ }
                // Drag the WHOLE zone, not the grip. draggable has to live on the grip so the
                // card's own text and controls still work, but that also makes the grip the
                // drag image by default — a 13px glyph floating under the cursor. Pointing the
                // drag image at the card gives the card itself, held at the spot you grabbed.
                const card=document.getElementById(`zone-${k}`);
                if(card){ const r=card.getBoundingClientRect();
                  try{ e.dataTransfer.setDragImage(card, e.clientX-r.left, e.clientY-r.top); }catch{ /* not supported */ } }
              }}
              onDragEnd={()=>setDragZone(null)}
              onMouseDown={e=>e.stopPropagation()}
              onClick={e=>e.stopPropagation()}
              title="Drag to reorder this zone — the order carries into Deal Check"
              style={{cursor:"grab",userSelect:"none",flexShrink:0,padding:"2px 4px",marginLeft:-4,borderRadius:6,color:textS,fontSize:13,lineHeight:1,letterSpacing:1}}>⠿</div>
            <div style={{fontSize:15,fontWeight:600,letterSpacing:-0.2,color:isOn?textP:textS}}>{el.label}</div>{/* Read-only summary — fills the dead space between the name and the controls so a collapsed
                row still says what is in the zone. Derived from existing state only. */}
            {(()=>{
              const n=(zoneElements[k]||[]).length;
              if(!isOn) return <span style={{fontSize:11,color:textS,fontWeight:400}}>Not included</span>;
              const bits=[n?`${n} element${n===1?"":"s"}`:"no elements yet"];
              if(zoneConfig[k]?.trT) bits.push("truss");
              if(zoneConfig[k]?.plH) bits.push("platform");
              return <span style={{fontSize:11,color:textS,fontWeight:400,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{bits.join(" · ")}</span>;
            })()}
            {/* No "Duplicate" chip — the name already says "Stage (2)", so the chip only repeated it.
                A true custom ("Other") zone gets one, though — nothing else marks its name as
                salesperson-typed rather than an admin-curated zone type. */}
            {czSrc&&!czSrc.sourceType&&<span style={{fontSize:11,padding:"2px 8px",borderRadius:6,background:isDark?"rgba(255,255,255,0.06)":"#F0F0F0",color:textS,flexShrink:0}}>Custom</span>}
            {isOn&&<span onClick={e=>{e.stopPropagation();toggleZoneCollapse(k,e.currentTarget);}} title={isCollapsed(k)?"Show details & pricing":"Hide details & pricing"} style={{display:"inline-flex",alignItems:"center",gap:4,cursor:"pointer",fontSize:10,fontWeight:600,color:isCollapsed(k)?textS:accent,padding:"3px 9px",borderRadius:9,border:`1px solid ${isCollapsed(k)?border:accent+"60"}`,background:isCollapsed(k)?"transparent":accent+"12",flexShrink:0,whiteSpace:"nowrap"}}><span style={{display:"inline-flex",transform:isCollapsed(k)?"rotate(-90deg)":"none",transition:"transform 0.18s ease"}}><IconChevron size={11}/></span>Details</span>}</div>
          <div style={{display:"flex",alignItems:"center",gap:12}}>
            {/* Zone total removed from the header. The Live Estimate rail already breaks the deal
                down BY ZONE and is on screen the whole time, so this was the same figure in two
                places — and it sat in the row of controls, where a number reads as another button. */}
            {/* Photo-strip controls. They live up here rather than in the strip's own header so the
                zone's whole control set sits in one row. stopPropagation because an OFF zone's
                header toggles the zone — but these only render when it is already on. */}
            {/* ── UPDATE MASTER ──
                Moved here from the far right under the photo strip, where it sat on its own away
                from every other control for this zone. It acts on the SELECTED photo, so it belongs
                with the rest of the zone's controls, immediately left of the grid toggle.
                Permanent correction (Phase 1b) — pushes the corrected tags + element list back to
                the master library photo so the fix sticks for everyone. Shown for ANY selected photo
                while CORRECTION_MODE is on: if the photo isn't a Library photo yet (fresh upload,
                event photo), the save path creates a new Library entry rather than updating one.
                stopPropagation because an OFF zone's header toggles the zone. */}
            {isOn&&CORRECTION_MODE&&elSelectedPhoto[k]?.src&&(
              <button onClick={e=>{e.stopPropagation();openUpdateMaster();}} title={masterForSel
                ? "Correct this photo's tags + elements and save back to the shared library photo (permanent, for everyone)"
                : "This photo isn't in the shared library yet — tag it and it will be added (permanent, for everyone)"}
                style={{...S.btn(false),display:"inline-flex",alignItems:"center",gap:5,fontSize:10,padding:"4px 10px",border:`1px solid ${masterVerified?"#059669":"#7C3AED"}`,color:masterVerified?"#059669":"#7C3AED",fontWeight:600}}>
                <IconPencil size={11}/>Update master
              </button>
            )}
            {/* Entering the grid pre-loads the ticks from whatever's already pinned, so tick/untick
                always acts on the FULL current membership, not a blank slate — ticking more adds,
                unticking a pinned one removes, both auto-saved. Leaving the grid hides the ticks, so
                drop the (already-saved) selection with them — nothing left to act on unseen. */}
            {isOn&&<button onClick={e=>{e.stopPropagation();
              // Worked out here, not inside a setGridZones updater: the grpSel / grpAuto setters below update StudioApp,
              // and calling them from an updater (which React runs while rendering this view) raised "Cannot update a
              // component (StudioApp) while rendering a different component" (review 2026-12-15).
              const on=!gridZones[k];
              if(on){
                // Whatever's actually driving this zone's build right now shouldn't have to be
                // re-found and re-ticked by hand — it starts TICKED. It does not start SAVED.
                // Opening a grid is not a request to pin anything, and it used to write: the tick set
                // was persisted here, so merely looking at a zone's photos pinned whatever was
                // selected into that zone's permanent group. Retag the photo afterwards and it kept
                // showing up, because group membership does not follow tags.
                // The auto-ticked ids go into grpAuto and are excluded from every save until the user
                // toggles one by hand.
                // A zone that already has ticks — from earlier this session, or restored from a saved
                // deal session on reload — keeps exactly those on reopen instead of being reseeded
                // from the saved/pinned group. Reseeding unconditionally here used to throw away a
                // session-restored tick set the moment the grid was reopened, which made persisting
                // it pointless.
                const already=grpSel[k];
                const hasExisting=already&&already.size>0;
                const initial=hasExisting?new Set(already):new Set(grpSaved);
                const auto=new Set();
                if(!hasExisting){
                  if(isMultiPhotoZone(el.label)){
                    (elMultiPhotos[k]||[]).forEach(p=>{ if(p?.eventId && !initial.has(p.eventId)){ initial.add(p.eventId); auto.add(p.eventId); } });
                  } else {
                    const selP=elSelectedPhoto[k];
                    if(selP?.eventId && !initial.has(selP.eventId)){ initial.add(selP.eventId); auto.add(selP.eventId); }
                  }
                }
                setGrpSel(p=>({...p,[k]:initial}));
                setGrpAuto(p=>({...p,[k]:auto}));
              } else hideGrpPick(k);
              setGridZones(g=>({...g,[k]:on}));
            // Back to page 1. The two views hold different numbers per page (4 against 80), so a
            // carried-over index means "page 6" lands on a completely different stretch of the same
            // list depending on which view you were in when you set it.
            setPhPage(p=>({...p,[k]:0}));}} title={gridZones[k]?"Show as strip":"Show all in a grid — pick photos to pin here"} style={{padding:"4px 10px",borderRadius:8,border:`1px solid ${gridZones[k]?accent:border}`,background:gridZones[k]?`${accent}15`:"transparent",color:gridZones[k]?accent:textS,fontSize:12,fontWeight:500,cursor:"pointer"}}>{gridZones[k]?"▭":"▦"}</button>}
            {/* Grid-only: cycles off → low-to-high → high-to-low → off. Lives next to the ▦/▭ toggle
                since it only means anything once the grid is open. */}
            {isOn&&gridZones[k]&&<button onClick={e=>{e.stopPropagation();setGridPriceSort(p=>({...p,[k]:p[k]==="asc"?"desc":p[k]==="desc"?null:"asc"}));}}
              title={gridPriceSort[k]==="asc"?"Sorted low to high — click for high to low":gridPriceSort[k]==="desc"?"Sorted high to low — click to turn off":"Sort this grid by price"}
              style={{padding:"4px 10px",borderRadius:8,border:`1px solid ${gridPriceSort[k]?accent:border}`,background:gridPriceSort[k]?`${accent}15`:"transparent",color:gridPriceSort[k]?accent:textS,fontSize:12,fontWeight:500,cursor:"pointer"}}>
              {gridPriceSort[k]==="asc"?"₹ ↑":gridPriceSort[k]==="desc"?"₹ ↓":"₹ Sort"}
            </button>}
            {/* Clear every tick in this zone in one click — with the auto-save above, this also
                empties the saved group, same as unticking each photo would. */}
            {isOn&&grpOn&&grpPicked.size>0&&<button onClick={e=>{e.stopPropagation();clearGrpPick(k,srcType,el.label);}} title="Clear all ticked photos in this zone" style={{padding:"4px 10px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:500,cursor:"pointer"}}>✕ Clear</button>}
            {/* Pinned-count chip. The only sign a zone is grouped during normal browsing, and the
                way in to editing it outside grid mode: clicking re-ticks every pinned photo, which
                opens the group bar and the ✕ Clear button above with it — one control empties the
                group, not two. Hidden when the zone has no group, so a strip nobody has curated
                stays exactly as clean as before. */}
            {isOn&&grpOn&&grpSaved.length>0&&<button onClick={e=>{e.stopPropagation();setGrpSel(p=>({...p,[k]:new Set(grpSaved)}));}} title={`${grpSaved.length} photo${grpSaved.length===1?"":"s"} pinned to the front of ${grpArea}${groupFn?` · ${groupFn}`:""} — click to edit the group`} style={{padding:"4px 10px",borderRadius:8,border:`1px solid ${accent}`,background:`${accent}18`,color:accent,fontSize:10,fontWeight:800,cursor:"pointer"}}>◆ {grpSaved.length}</button>}
            {isOn&&<button onClick={e=>{e.stopPropagation();setZpFilterOpen(o=>o===k?null:k);}} title="Filter this zone's photos" style={{padding:"4px 10px",borderRadius:8,border:`1px solid ${zpFilterOpen===k||zpHasFilters?accent:border}`,background:zpFilterOpen===k||zpHasFilters?`${accent}15`:"transparent",color:zpFilterOpen===k||zpHasFilters?accent:textS,fontSize:10,fontWeight:500,cursor:"pointer"}}><IconSearch size={11}/>{zpHasFilters?` (${Object.values(zpFilters).flat().length})`:""}</button>}
            <span title="Add Production item" onClick={e=>{e.stopPropagation();setDcCustomModal({fnIdx:activeFnIdx||0,zoneKey:k,type:"production"});}} style={{cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:26,color:"#7E22CE",borderRadius:7,background:"rgba(168,85,247,0.10)"}}><IconFactory size={14}/></span>
            <span title="Add Buying item" onClick={e=>{e.stopPropagation();setDcCustomModal({fnIdx:activeFnIdx||0,zoneKey:k,type:"buying"});}} style={{cursor:"pointer",display:"inline-flex",alignItems:"center",justifyContent:"center",width:26,height:26,color:"#B45309",borderRadius:7,background:"rgba(245,158,11,0.12)"}}><IconCart size={14}/></span>
            {/* The per-zone "Duplicate this zone" copy button is gone — it crowded the row and the
                "+ Add Zone" box below covers the same need. Every custom zone (duplicate or a true
                "Other") still carries its own ✕ so it can be removed — a standard zone can't be
                deleted here at all, only switched off, since it isn't this deal's to remove. */}
            {czSrc&&<span title={`Remove ${el.label}`} onClick={e=>{e.stopPropagation();askConfirm(`Remove ${el.label}?`,()=>{setCustomZones(p=>p.filter(z=>z.id!==k));setEnabledEls(p=>{const n={...p};delete n[k];return n;});setZoneElements(p=>{const n={...p};delete n[k];return n;});setZoneConfig(p=>{const n={...p};delete n[k];return n;});showMsg(`✓ ${el.label} removed`,"green");});}} style={{cursor:"pointer",color:"#E11D48",fontSize:14,fontWeight:700}}>✕</span>}
            {/* Scale is available on every zone, not just centrepieces. The mechanism was never
                centrepiece-specific: it rewrites each element's qty from baseQty × scale, so
                pricing, Deal Check and manpower follow on their own. Ten identical entry arches
                or five matching lounges need it exactly as much as ten guest tables did. */}
            {isOn&&<span onClick={e=>e.stopPropagation()} title="Scale the whole zone — multiplies every element count below (e.g. set 10 and each element's quantity becomes 10×). Works even with pricing hidden." style={{display:"inline-flex",alignItems:"center",gap:4,padding:"3px 8px",borderRadius:10,background:isDark?"rgba(201,169,110,0.08)":"rgba(201,169,110,0.10)",border:`1px solid ${accent}40`}}>
              <span style={{fontSize:10,fontWeight:700,color:accent,letterSpacing:0.3}}>✕ Scale</span>
              <input type="number" min="1" step="1" value={scaleDraft[k] ?? String(zoneScaleVal(k))} onClick={e=>e.stopPropagation()} onChange={e=>{const v=e.target.value;setScaleDraft(p=>({...p,[k]:v}));}} onBlur={()=>commitScale(k)} onKeyDown={e=>{e.stopPropagation();if(e.key==="Enter")e.currentTarget.blur();if(e.key==="Escape"){setScaleDraft(p=>{const n={...p};delete n[k];return n;});e.currentTarget.blur();}}} onFocus={e=>e.target.select()} style={{width:52,padding:"2px 3px",borderRadius:6,border:`1px solid ${border}`,background:cardBg,color:textP,fontSize:12,fontWeight:700,textAlign:"center",MozAppearance:"textfield"}} />
              {elSelectedPhoto[k]?.isLibrary&&<span onClick={e=>{e.stopPropagation();recalibrateZoneScale(k);}} title="Quantities look off for this scale? Re-derive them from the selected photo's recipe (fixes a stale count left over from an old save; discards manual qty edits in this zone)." style={{cursor:"pointer",color:accent,fontSize:11,padding:"1px 2px",lineHeight:1}}>↻</span>}
            </span>}
            {isOn&&!activeRepeatBacked&&zoneHasRepeat(zoneConfig[k],zoneElements[k])&&<button type="button" onClick={e=>{e.stopPropagation();clearZoneRepeat(k);}} title="Nothing is set up at this venue just before this function - no earlier function of this deal here, and no other event here the same or previous day. Ops loads it new, so it is priced as Fresh (no Repeat discount). Click to switch this zone back to Fresh." style={{fontSize:10,fontWeight:700,padding:"3px 8px",minHeight:24,borderRadius:10,border:"1px solid #DC2626",background:"#FEE2E2",color:"#991B1B",cursor:"pointer"}}>⚠ Repeat not possible · Set Fresh</button>}
            {isOn&&<span onClick={e=>{e.stopPropagation();toggleRepeat(k);}} title={isRepeat(k)?"Reusing an existing setup — discounted rental, no build labour":"New build this time — full rental + labour + transport"} style={{cursor:"pointer",fontSize:10,fontWeight:700,padding:"3px 9px",borderRadius:10,border:`1px solid ${isRepeat(k)?"#059669":border}`,background:isRepeat(k)?"#05966918":"transparent",color:isRepeat(k)?"#059669":textS}}><span style={{display:"inline-flex",alignItems:"center",gap:5}}>{isRepeat(k)?<IconRepeat size={11}/>:<IconSparkle size={11}/>}{isRepeat(k)?"Repeat":"Fresh"}</span></span>}
            <div className="zr-switch" style={{width:44,height:26,borderRadius:13,background:isOn?"#444":"#D1D5DB",position:"relative",cursor:"pointer",transition:"background-color .3s ease"}} onClick={e=>{e.stopPropagation();toggleEl(k);}}><div className="zr-knob" style={{width:22,height:22,borderRadius:"50%",background:"#fff",position:"absolute",top:2,left:2,transform:isOn?"translateX(18px)":"none",transition:"transform .42s var(--ease-spring)",boxShadow:"0 1px 3px rgba(0,0,0,0.15)"}}/></div>
          </div>
        </div>
        {isOn&&<div style={{padding:"0 18px 16px"}}>
          {/* ═══ DYNAMIC PHOTO GALLERY — select a photo to load its pricing ═══ */}
          <div style={{marginBottom:12}}>
              {/* The strip's own header row is gone. It repeated the zone name already in the card
                  header, and its controls have moved up there; the selected photo is marked on the
                  tile itself, so the ✓ id was a second copy of that too. */}
              {/* ═══ GROUP BAR ═══ Appears the moment you tick a photo in this zone. Ticking IS the
                  group now — no confirm click; scheduleGroupSave auto-persists ~700ms after the last
                  tick, for the CURRENT function, which is why the status line names it — otherwise
                  the same tick means something different depending on which function tab you're on,
                  with nothing on screen saying so. */}
              {grpPicked.size>0&&<div style={{display:"flex",alignItems:"center",gap:8,flexWrap:"wrap",marginBottom:8,padding:"8px 12px",borderRadius:10,border:`1.5px solid ${accent}`,background:isDark?"rgba(201,169,110,0.10)":"rgba(201,169,110,0.14)"}}>
                <span style={{fontSize:12,fontWeight:700,color:accent}}>{grpPicked.size} photo{grpPicked.size===1?"":"s"} pinned to the front of {grpArea}{groupFn?` · ${groupFn}`:" · every function"}</span>
                <span style={{fontSize:10.5,color:grpSaveStatus[k]==="error"?"#E11D48":textS}}>
                  {grpSaveStatus[k]==="saving"?"Saving…":grpSaveStatus[k]==="error"?"⚠ Couldn't save — will retry on the next tick":"✓ Saved"}
                </span>
              </div>}
              {/* Venue is a preference, not a filter — say so, or the other venues' photos further
                  along the strip look like the venue pick silently failed. */}
              {/* Strip only: in grid view the section headings say all of this, in place. */}
              {anyPrefOn&&matchedPhotos.length>0&&!gridZones[k]&&<div style={{fontSize:10,color:textS,marginBottom:6,display:"flex",alignItems:"center",gap:5,flexWrap:"wrap"}}>
                {venueOn&&<span style={{padding:"1px 6px",borderRadius:5,background:`${accent}18`,color:accent,fontWeight:700,fontSize:9}}>{venuePrefCount} at {zpFilters.venue.length===1?zpFilters.venue[0]:"selected venues"}</span>}
                {venueTypeOn&&<span style={{padding:"1px 6px",borderRadius:5,background:`${accent}18`,color:accent,fontWeight:700,fontSize:9}}>{venueTypePrefCount} {zpFilters.venueType.length===1?zpFilters.venueType[0]:"selected venue types"}</span>}
                {designStyleOn&&<span style={{padding:"1px 6px",borderRadius:5,background:`${accent}18`,color:accent,fontWeight:700,fontSize:9}}>{designStylePrefCount} {zpFilters.designStyle.length===1?zpFilters.designStyle[0]:"selected styles"}</span>}
                {timeSettingOn&&<span style={{padding:"1px 6px",borderRadius:5,background:`${accent}18`,color:accent,fontWeight:700,fontSize:9}}>{timeSettingPrefCount} {zpFilters.timeSetting.length===1?zpFilters.timeSetting[0]:"selected times"}</span>}
                {tierOn&&<span style={{padding:"1px 6px",borderRadius:5,background:`${accent}18`,color:accent,fontWeight:700,fontSize:9}}>{tierPrefCount} {zpFilters.tier.length===1?zpFilters.tier[0]:"selected tiers"}</span>}
                <span>shown first, then the rest of this zone's {matchedPhotos.length} photo{matchedPhotos.length===1?"":"s"}</span>
              </div>}
              {zpFilterOpen===k&&<div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,padding:10,marginBottom:8,borderRadius:10,border:`1px solid ${accent}30`,background:isDark?"rgba(201,169,110,0.03)":"rgba(201,169,110,0.05)"}}>
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Event type</div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                    <span onClick={()=>setZpFilters(p=>({...p,eventType:[]}))} style={zpPill(zpFilters.eventType.length===0)}>All</span>
                    {azSort(taxOr(taxonomy.eventType, FUNCTIONS)).map(v=><span key={v} onClick={()=>zpToggleFilter("eventType",v)} style={zpPill(zpFilters.eventType.includes(v))}>{v}</span>)}
                  </div>
                </div>
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Venue type</div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                    <span onClick={()=>setZpFilters(p=>({...p,venueType:[]}))} style={zpPill(zpFilters.venueType.length===0)}>All</span>
                    {[...taxOr(taxonomy.venueType, ["Indoor","Outdoor","Semi-Outdoor"])].sort((a,b)=>String(venueTypeLabel(a)).localeCompare(String(venueTypeLabel(b)))).map(v=><span key={v} onClick={()=>zpToggleFilter("venueType",v)} style={zpPill(zpFilters.venueType.includes(v))}>{venueTypeLabel(v)}</span>)}
                  </div>
                </div>
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Design style</div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                    <span onClick={()=>setZpFilters(p=>({...p,designStyle:[]}))} style={zpPill(zpFilters.designStyle.length===0)}>All</span>
                    {azSort(taxOr(taxonomy.designStyle, ["Floral","Modern","Traditional","Royal","Minimal"])).map(v=><span key={v} onClick={()=>zpToggleFilter("designStyle",v)} style={zpPill(zpFilters.designStyle.includes(v))}>{v}</span>)}
                  </div>
                </div>
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Color palette</div>
                  {(()=>{
                    const all=azSort(imsPaletteCatalogue.length > 0 ? imsPaletteCatalogue.map(p=>p.name) : taxOr(taxonomy.colorPalette, ["White & Gold","Red & Gold","Pastels","Teal"]));
                    const anchorsOf=(name)=>(imsPaletteCatalogue||[]).find(p=>p.name===name)?.anchorColours;
                    const matched=paletteSearch(all,zpInlinePaletteQ,anchorsOf);
                    const capped=!zpInlinePaletteAll&&!zpInlinePaletteQ.trim()&&matched.length>ZP_PALETTE_CAP;
                    const shown=capped?matched.slice(0,ZP_PALETTE_CAP):matched;
                    const sel=zpFilters.colorPalette||[];
                    const selectedHidden=sel.filter(v=>all.includes(v)&&!shown.includes(v));
                    const optPill=(v)=><span key={v} onClick={()=>zpToggleFilter("colorPalette",v)} style={zpPill(sel.includes(v))}>{v}</span>;
                    return <>
                      <div style={{marginBottom:5}}><FSearchBox value={zpInlinePaletteQ} onChange={setZpInlinePaletteQ} placeholder="Search palettes…" noun="palettes" resultCount={matched.length} totalCount={all.length}/></div>
                      <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                        <span onClick={()=>setZpFilters(p=>({...p,colorPalette:[]}))} style={zpPill(sel.length===0)}>All</span>
                        {shown.filter(v=>paletteMatches(v,zpInlinePaletteQ)).map(optPill)}
                        {(()=>{const byColour=shown.filter(v=>!paletteMatches(v,zpInlinePaletteQ));return byColour.length===0?null:<>
                          <div style={{width:"100%",fontSize:9,color:textS,marginTop:2}}>Contains this colour</div>
                          {byColour.map(optPill)}
                        </>;})()}
                        {selectedHidden.length>0&&<div style={{width:"100%",fontSize:9,color:textS,marginTop:2}}>{zpInlinePaletteQ.trim()?"Selected, outside this search":"Selected"}</div>}
                        {selectedHidden.map(optPill)}
                        {!zpInlinePaletteQ.trim()&&(capped||zpInlinePaletteAll)&&matched.length>ZP_PALETTE_CAP&&<span onClick={()=>setZpInlinePaletteAll(v=>!v)} style={zpMorePill()}>{capped?`See all ${matched.length}`:"Show fewer"}</span>}
                      </div>
                    </>;
                  })()}
                </div>
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Day / Night</div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                    <span onClick={()=>setZpFilters(p=>({...p,timeSetting:[]}))} style={zpPill(zpFilters.timeSetting.length===0)}>All</span>
                    {azSort(taxOr(taxonomy.timeSetting, ["Day","Night","Twilight"])).map(v=><span key={v} onClick={()=>zpToggleFilter("timeSetting",v)} style={zpPill(zpFilters.timeSetting.includes(v))}>{v}</span>)}
                  </div>
                </div>
                {/* Tier here too. This popover and the rail edit the SAME zpFilters, so leaving it out
                    of one would mean a tier picked in the rail was live but invisible — and unclearable
                    — from here. */}
                <div>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>Tier</div>
                  <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                    <span onClick={()=>setZpFilters(p=>({...p,tier:[]}))} style={zpPill((zpFilters.tier||[]).length===0)}>All</span>
                    {azSort(taxOr(taxonomy.tier, CATEGORIES)).map(v=><span key={v} onClick={()=>zpToggleFilter("tier",v)} style={zpPill((zpFilters.tier||[]).includes(v))}>{v}</span>)}
                  </div>
                </div>
                <div style={{gridColumn:"1/-1"}}>
                  <div style={{fontSize:9,fontWeight:600,color:accent,marginBottom:3}}>
                    Venue{zpInlineVenueGroup==="inhouse"?" — Inhouse":zpInlineVenueGroup==="outside"?" — Outside":""}{zpWantIndoor&&!zpWantOutdoor?" · Indoor":zpWantOutdoor&&!zpWantIndoor?" · Outdoor":""}
                  </div>
                  {(()=>{
                    const all=azSort(zpFilterVenuesByGroup(zpVenueChoices, zpInlineVenueGroup));
                    const matched=paletteSearch(all,zpInlineVenueQ);
                    const capped=!zpInlineVenueAll&&!zpInlineVenueQ.trim()&&matched.length>ZP_VENUE_CAP;
                    const shown=capped?matched.slice(0,ZP_VENUE_CAP):matched;
                    const sel=zpFilters.venue||[];
                    const selectedHidden=sel.filter(v=>all.includes(v)&&!shown.includes(v));
                    const optPill=(v)=><span key={v} onClick={()=>zpToggleFilter("venue",v)} style={zpPill(sel.includes(v))}>{v}</span>;
                    return <>
                      <div style={{display:"flex",gap:4,flexWrap:"wrap",marginBottom:5}}>
                        {["all","inhouse","outside"].map(gr=>
                          <span key={gr} onClick={()=>{setZpInlineVenueGroup(gr);setZpFilters(p=>({...p,venue:[]}));setZpInlineVenueQ("");setZpInlineVenueAll(false);}} style={zpPill(zpInlineVenueGroup===gr)}>{gr==="all"?"All":gr==="inhouse"?"Inhouse":"Outside"}</span>
                        )}
                      </div>
                      {all.length>0&&<div style={{marginBottom:5,maxWidth:340}}><FSearchBox value={zpInlineVenueQ} onChange={setZpInlineVenueQ} placeholder="Search venues…" noun="venues" resultCount={matched.length} totalCount={all.length}/></div>}
                      <div style={{display:"flex",gap:4,flexWrap:"wrap"}}>
                        <span onClick={()=>setZpFilters(p=>({...p,venue:[]}))} style={zpPill(sel.length===0)}>All</span>
                        {shown.map(optPill)}
                        {selectedHidden.length>0&&<div style={{width:"100%",fontSize:9,color:textS,marginTop:2}}>{zpInlineVenueQ.trim()?"Selected, outside this search":"Selected"}</div>}
                        {selectedHidden.map(optPill)}
                        {!zpInlineVenueQ.trim()&&(capped||zpInlineVenueAll)&&matched.length>ZP_VENUE_CAP&&<span onClick={()=>setZpInlineVenueAll(v=>!v)} style={zpMorePill()}>{capped?`See all ${matched.length} venues`:"Show fewer"}</span>}
                        {all.length===0&&<span style={{fontSize:9,color:textS}}>No venues configured yet</span>}
                      </div>
                    </>;
                  })()}
                </div>
                {zpHasFilters&&<div style={{gridColumn:"1/-1",textAlign:"right"}}><span onClick={()=>setZpFilters({eventType:[],venueType:[],designStyle:[],colorPalette:[],timeSetting:[],venue:[],tier:[]})} style={{fontSize:9,color:"#E11D48",cursor:"pointer"}}>Clear filters</span></div>}
              </div>}
              {matchedPhotos.length>0 ? (()=>{
                // BOTH views page now. The strip shows PH_PER_PAGE at a time so each card is large
                // enough to judge a stage from; the ▦ grid used to show the whole matched set at
                // once, which on a zone with 778 photos is 778 thumbnails in one scroll region —
                // and a scroll INSIDE a page that also scrolls. It gets PH_GRID_PER_PAGE with the
                // same pager the strip already uses.
                // ═══ SECTION HEADING ═══ Grid view only, and only one: "Recently viewed" over the
                // photos this salesperson last opened/picked (tier 0 of FINAL TIERS above). Everything
                // after it — your favourites, others' favourites, has elements, the rest — runs on as
                // one continuous grid, in that order, with no headings of its own (owner ask).
                const sectioned = gridZones[k];
                // Recently-viewed photos are pinned to the FRONT of matchedPhotos, so on an unfiltered
                // "shown" (this page's slice only) they only ever landed on page 1 — the heading and
                // its toggle simply didn't exist from page 2 onward, with no way back to them short of
                // paging all the way back to 1. Computed from the FULL matched set instead, and kept
                // out of what gets paginated below, so the heading (and, once opened, the photos
                // themselves) are there on every page, and nothing shows twice.
                const recentAll = sectioned ? matchedPhotos.filter(isRecentPhoto) : [];
                const recentOpen = !!recentOpenByZone[k];
                const nonRecentMatched = sectioned ? matchedPhotos.filter(ph => !isRecentPhoto(ph)) : matchedPhotos;
                const perPage = gridZones[k] ? PH_GRID_PER_PAGE : PH_PER_PAGE;
                const pageCount = Math.max(1, Math.ceil(nonRecentMatched.length / perPage));
                const page = Math.min(phPage[k] || 0, pageCount - 1);   // clamp: filters can shrink the list
                const start = page * perPage;
                const shown = nonRecentMatched.slice(start, start + perPage);
                const SEC_META = [["Recently viewed", (n) => `${n} you opened recently`]];
                // Headings ride in the same list as the photos, marked with __head, so one map
                // renders both and the grid lays them out together. `i = start + pi` is only a
                // React key now, so the extra entries shifting it is harmless. The photos/break
                // themselves only ride along when this zone's section is actually open — collapsed,
                // only the heading row renders.
                const renderList = recentAll.length
                  ? [{ __head: 0, __n: recentAll.length, __first: true },
                     ...(recentOpen ? recentAll : []),
                     ...(recentOpen && shown.length > 0 ? [{ __break: true }] : []),
                     ...shown]
                  : shown;
                return (<>
              {/* No maxHeight/overflow on the grid any more: with a pager under it, an inner scroll
                  region is a second way to move through the same list, and the two disagree about
                  where you are. The pager is the one mechanism.
                  Swipe stays off in grid mode — the handlers preventDefault to page, which on a
                  block this tall fights the page's own vertical scroll. */}
              <div style={gridZones[k]?{display:"grid",gridTemplateColumns:`repeat(${PH_GRID_COLS},minmax(0,1fr))`,gap:8,paddingBottom:6}:{display:"grid",gridTemplateColumns:`repeat(${PH_COLS},minmax(0,1fr))`,gap:12,paddingBottom:6,touchAction:"pan-y",animation:phAnim[k]?`${phAnim[k]} .3s cubic-bezier(.22,.61,.36,1)`:undefined}} className={gridZones[k]?"ph-grid ph-grid-wide":"ph-grid"} id={`ph-grid-${k}`} {...(gridZones[k]?{}:phSwipeHandlers(k,page,pageCount))}>
              {renderList.map((ph,pi)=>{
                // A section heading: a full-width row inside the same grid, so the tiles either
                // side of it keep one consistent size.
                if (ph.__head !== undefined) return (
                  <div key={`sec${ph.__head}`} style={{gridColumn:"1/-1",margin:ph.__first?"0 0 2px":"14px 0 2px",paddingTop:ph.__first?0:12,borderTop:ph.__first?"none":`1px solid ${border}`}}>
                    <button type="button" onClick={()=>setRecentOpenByZone(p=>({...p,[k]:!p[k]}))} aria-expanded={recentOpen}
                      style={{display:"flex",alignItems:"center",gap:7,border:"none",background:"transparent",cursor:"pointer",padding:0}}>
                      <span style={{display:"inline-flex",transform:recentOpen?"none":"rotate(-90deg)",transition:"transform .15s ease",color:textS}}><IconChevron size={9}/></span>
                      <span style={{fontSize:9.5,fontWeight:700,letterSpacing:1,textTransform:"uppercase",color:textS}}>{SEC_META[ph.__head][0]}</span>
                      <span style={{fontSize:10,color:textS,fontWeight:400}}>{SEC_META[ph.__head][1](ph.__n)}</span>
                    </button>
                  </div>
                );
                // Unlabelled gap between Recently viewed and everything after it — a full-width row
                // with a faint rule, so the two read as separate without a second heading.
                if (ph.__break) return <div key="secbreak" style={{gridColumn:"1/-1",height:1,margin:"10px 0",background:border}}/>;
                const i = start + pi;   // absolute index across pages — keeps React keys unique
                const isSource = sourceEvent && ph.eventName === sourceEvent.name;
                const multiZone = isMultiPhotoZone(el.label);
                const isSelected = multiZone
                  ? (elMultiPhotos[k] || []).some(p => (p.eventId || p.src) === (ph.eventId || ph.src))
                  : elSelectedPhoto[k]?.src === ph.src;
                // Distinct from isSelected: for a multi-photo zone isSelected means "ticked in the
                // list", but Update master always acts on elSelectedPhoto[k] specifically (same
                // condition the header button gates on) — the two only ever coincide for a normal,
                // single-photo zone.
                const isMasterSel = elSelectedPhoto[k]?.src === ph.src;
                // This tile's OWN master, regardless of selection — powers the hover-only pencil
                // below so any photo's tags/elements can be corrected without first selecting it for
                // pricing (selecting is what adds a photo to Recently Viewed; editing shouldn't).
                const tileMaster = findMasterFor(ph);
                const tileMasterVerified = !!tileMaster?._verified;
                // For the zone's ACTIVE picture, show the zone's real live total (zoneTotal — the
                // same figure the header and "By zone" row use) instead of recomputing from the
                // photo's own stored baseline. calcPhotoCost prices only photo.elements + a bare
                // buildZoneConfig(photo.dims) — it never picks up a saved masking/carpet/print
                // config, an extra truss/platform row, or any hand-edit made to the zone after
                // selecting, so a selected photo with any of that silently badged LOWER than what
                // was actually charged. Every OTHER (unselected) tile keeps the preview-if-picked
                // number from calcPhotoCost — that "what would this cost instead" comparison is the
                // whole point of the strip. Left alone for multi-photo zones (Installations), where
                // several photos combine into one total and no single tile can claim it as its own.
                const photoFullCost = (isSelected && !multiZone) ? zoneTotal(k) : calcPhotoCost(k, ph);
                // Column layout so the caption below the photo can take every pixel the image does
                // not — see .ph-sel's flex:1. The tile is a grid item, so it already stretches to
                // the tallest card in the row; that slack now belongs to the select target instead
                // of being dead space.
                return (
                /* Keyed by the photo itself, not its position. Selecting a photo moves it to the
                   front, so position keys handed every tile a different photo in place: each <img>
                   swapped src (a blank, a reload, the fade-in again) — a flash across the whole
                   strip on every pick, worst on tablets. With the photo as the key the tiles move
                   instead and keep their loaded images. */
                <div key={(ph.src || "") + "|" + (ph.eventId || "") || i} className="ph-tile" data-sel={isSelected?"1":"0"} style={{flexShrink:0,width:"auto",minWidth:0,borderRadius:10,overflow:"hidden",
                  display:"flex",flexDirection:"column",
                  border:isSelected?`3px solid #059669`:isSource?`2px solid #C9A96E`:`2px solid ${border}`,
                  cursor:"pointer",position:"relative",background:isSelected?(isDark?"#0D2818":"#ECFDF5"):cardBg,
                  boxShadow:isSelected?"0 2px 12px rgba(5,150,105,0.2)":"none",
                  transition:"all 0.15s"}}>
                  {/* Opens on this photo and hands the lightbox its own set — the live tick
                      selection if this photo is one of the currently-ticked group (even before
                      it's been pinned), else the saved pinned group if it's already grouped, else
                      the rest of the zone — so the arrows stay inside what you were looking at and
                      the counter reads against it. Ticks (grpPicked) used to only scope the
                      lightbox once "Pin" had been clicked (ph.grouped) — before that, opening any
                      of the ticked photos fell through to lbRest, which is the WHOLE unpinned zone,
                      so arrowing through "the 4 I selected" walked every photo instead. */}
                  <div style={{position:"relative",cursor:"zoom-in"}} onClick={(e)=>{
                    e.stopPropagation();
                    if(phSwipedJustNow())return;
                    // The zone's tick set whether or not the grid is open — closing the grid keeps the
                    // ticks (hideGrpPick), so opening a ticked photo from the strip must walk those same
                    // ticked photos too. Gating this on grpOn sent the strip to lbRest: "1 / 19" for 6 ticks.
                    const ticks = grpSelFor(k);
                    const isTicked = ph.isLibrary && ph.eventId && ticks.has(ph.eventId);
                    const tickedSet = isTicked ? matchedPhotos.filter(p => p.isLibrary && p.eventId && ticks.has(p.eventId)) : null;
                    const set = (tickedSet && tickedSet.length) ? tickedSet : (ph.grouped ? lbGrouped : lbRest);
                    const at = set.indexOf(ph);
                    setLightbox({idx: at < 0 ? 0 : at, items: set.map(p=>({src:p.src,name:p.eventName}))});
                    markPhotoViewed(ph);
                  }}>
                    <img src={thumbUrl(ph.src, gridZones[k]?95:190)} alt={ph.eventName} loading="lazy" decoding="async" className="ph-img" style={{width:"100%",height:gridZones[k]?95:190,objectFit:"cover",display:"block",opacity:isSelected?1:0.85}} onError={e=>{e.target.style.display="none"}}/>
                    {showCosts&&!isCollapsed(k)&&photoFullCost>0&&<div style={{position:"absolute",bottom:6,right:6,background:isSelected?"#059669":"rgba(0,0,0,0.7)",color:"#fff",padding:gridZones[k]?"3px 7px":"3px 8px",borderRadius:gridZones[k]?5:6,fontSize:gridZones[k]?9:12.5,fontWeight:gridZones[k]?600:700}}>{fmt(photoFullCost)}</div>}
                    {/* Favourite marker — bottom-right, a small dot, deliberately subtle (same
                        reasoning as Browse's tier-pill ring: this can be on screen in front of a
                        guest). Shown in both grid and strip view, ticked or not — it never competes
                        with the grouping tick (top-left) or the price badge (shares this corner, so
                        it shifts up when that's also showing). Keyed by the photo's own id/src, not
                        a (photo, zone) pair, so re-tagging this photo to a different zone later
                        doesn't lose the favourite — see FAV_PHOTO_SK. */}
                    {/* The bottom-right favourite dot is gone — the star top-right is the favourite
                        control now. Two controls for one act, in opposite corners of the same tile,
                        with the star already SHOWING the state the dot set, was the confusing bit. */}
                    {(()=>{
                      // ── ONE STAR, THREE STATES ──
                      //   gold  · favourited (by you OR any other salesperson)
                      //   green · has elements, so it carries pricing
                      //   white · no elements yet, nothing to price off it
                      // It used to appear ONLY on verified photos and be absent otherwise, which
                      // made "no badge" ambiguous: unverified, or unpriceable? Now every tile
                      // carries one and the colour says which. Favourite outranks the element
                      // state — it is the one a salesperson put there deliberately.
                      const li = ph.isLibrary && ph.eventId ? libById.get(ph.eventId) : null;
                      const nEls = (ph.elements || []).length;
                      // Gold means "someone favourited this", not just "I did" — a colleague's pick
                      // is just as real a signal as your own, and the grid's own ranking above
                      // (favOrder) already treats "mine" and "others'" as two separate gold-worthy
                      // tiers. The star used to only light up for isMyFavPhoto, so a photo three
                      // other salespeople had favourited still showed green/white to anyone who
                      // hadn't clicked it themselves. isFavMine still decides what the CLICK does
                      // (toggle your own mark) — only the badge's colour reads "any" now.
                      const isFavMine = isMyFavPhoto(ph);
                      const isFavAny = isAnyFavPhoto(ph);
                      const st = isFavAny
                        ? { bg:"#C9A96E", fg:"#1A1A2E", t: isFavMine ? "Your favourite — click to remove. Favourites lead the strip." : "A colleague's favourite — click to add your own." }
                        : nEls > 0
                          ? { bg:"#059669", fg:"#fff", t:`${nEls} element${nEls===1?"":"s"} — priced from this photo. Click to favourite it.` }
                          : { bg:"#FFFFFF", fg:"#6B7280", t:"No elements on this photo yet — nothing to price from it. Click to favourite it." };
                      // Verified is still worth saying, so it rides in the tooltip rather than
                      // taking the badge over.
                      const vBy = li?._verified ? ` · verified by ${li._verifiedBy || "unknown"}` : "";
                      // Solid fill, white ring, drop shadow — a flat badge vanishes over a photo,
                      // whether the stage behind it is lit pale or dark. The white state gets a
                      // darker ring instead, or it disappears against a bright frame.
                      // The star IS the favourite control now. stopPropagation because the tile
                      // itself selects the photo for pricing — a different act entirely, and one
                      // that would otherwise fire on every favourite.
                      return <div title={st.t + vBy} className="ph-star"
                        onClick={e=>{e.stopPropagation();saveFavPhotos({[ph.eventId||ph.src]:{[authUser?.id]:isFavMine?null:true}});}}
                        style={{position:"absolute",top:6,right:6,width:21,height:21,borderRadius:11,zIndex:3,cursor:"pointer",
                        background:st.bg,border:`2px solid ${isFavAny||nEls>0?"rgba(255,255,255,0.92)":"rgba(26,26,46,0.35)"}`,color:st.fg,display:"flex",alignItems:"center",justifyContent:"center",
                        boxShadow:isFavAny?"0 0 0 2px rgba(201,169,110,0.45), 0 2px 7px rgba(0,0,0,0.4)":"0 2px 7px rgba(0,0,0,0.4)"}}>
                        <IconStar size={11} filled/>
                      </div>;
                    })()}
                    {/* ── Grouping tick ── Only library photos can be grouped: a group stores library
                        ids, and an event photo has none. stopPropagation because the tile itself
                        selects the photo for pricing, which is a different act entirely. */}
                    {grpOn&&ph.isLibrary&&ph.eventId&&(()=>{
                      const ticked=grpPicked.has(ph.eventId);
                      return <div title={ticked?"Untick — remove from this selection":"Tick to pin this photo to the front of the zone"}
                        className="ph-tick"
                        onClick={e=>{e.stopPropagation();toggleGrpPick(k,ph.eventId,srcType,el.label);}}
                        style={{position:"absolute",top:6,left:6,width:20,height:20,borderRadius:5,zIndex:2,
                          cursor:"pointer",
                          border:`2px solid ${ticked?accent:"rgba(255,255,255,0.85)"}`,
                          background:ticked?accent:"rgba(0,0,0,0.38)",
                          display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:800,
                          color:ticked?"#1a1a2e":"#fff",boxShadow:"0 1px 4px rgba(0,0,0,0.35)",
                          transition:"transform .12s ease, background .12s ease"}}>
                        {ticked?"✓":""}
                      </div>;
                    })()}
                    {/* Which photos are already pinned, shown only while a selection is open so the
                        strip stays clean during normal browsing. */}
                    {grpPicked.size>0&&ph.grouped&&<div title="Already pinned to the front of this zone" style={{position:"absolute",bottom:6,left:6,padding:"2px 7px",borderRadius:6,background:"rgba(201,169,110,0.95)",color:"#1a1a2e",fontSize:9,fontWeight:800}}>◆ pinned</div>}
                    {isSelected&&!ph.isLibrary&&<div style={{position:"absolute",top:6,right:6,background:"#059669",color:"#fff",width:22,height:22,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:13,fontWeight:700}}>✓</div>}
                    {isSource&&!isSelected&&!ph.isLibrary&&<div style={{position:"absolute",top:6,right:6,background:"#C9A96E",color:"#0F0F1A",fontSize:9,fontWeight:700,padding:"3px 7px",borderRadius:4}}>SOURCE</div>}
                    {ph.isVideoDefault&&!isSelected&&<div style={{position:"absolute",top:6,right:6,background:"#C9A96E",color:"#fff",fontSize:9,fontWeight:700,padding:"3px 7px",borderRadius:4}}>Default</div>}
                  </div>
                  {/* The whole strip under the photo selects, not just the two lines of text —
                      flex:1 claims the leftover height and the padding widens the target. */}
                  <div className="ph-sel" data-sel={isSelected?"1":"0"} title={multiZone?(isSelected?"Selected — untick to remove this photo's elements from the build":"Tick to add this photo's elements to the build"):(isSelected?"Selected — this photo's pricing is applied to the zone":"Use this photo's pricing for the zone")} style={{flex:1,minHeight:52,padding:"11px 12px",cursor:"pointer",background:isSelected?(isDark?"#0D2818":"#ECFDF5"):"transparent"}} onClick={()=>{
                    if(phSwipedJustNow())return;
                    // Grid view no longer pins the pick to the front (see matchedPhotos above), so
                    // jumping to page 0 here would strand you on a page that doesn't even show the
                    // photo you just clicked. Only the strip still pins-and-jumps; the grid leaves
                    // you exactly where you were.
                    markPhotoViewed(ph);
                    if(multiZone){toggleMultiElPhoto(k,ph);}else{selectElPhoto(k,ph).then(ok=>{if(ok&&!gridZones[k]){phGoTo(k,0,phPage[k]||0);phScrollTop(k);}});}
                    // Same rule as opening the grid: whatever you actually pick to build with belongs
                    // in the group already, not just whatever happened to be ticked before. Add-only —
                    // never un-ticks anything the checkbox itself didn't touch.
                    if(grpOn&&ph.isLibrary&&ph.eventId)ensureGrpPick(k,ph.eventId,srcType,el.label);
                  }}>
                    {/* No filename. For a library photo eventName is whatever the file was called in
                        storage — "fnq8zuwlfxtductgq4ov" — which tells a salesperson nothing and reads
                        as a bug on screen. What is useful is what the photo CONTAINS, which is the
                        line below. The name stays in alt text for screen readers. */}
                    <div style={{fontSize:12,fontWeight:isSelected?700:600,color:isSelected?"#059669":textP,marginTop:1}}>
                      {ph.isLibrary ? `${(ph.elements||[]).length} elements` : (ph.fn || "Event") + " · " + (ph.space || "")}
                    </div>
                    {CORRECTION_MODE&&<div style={{marginTop:5,display:"flex",alignItems:"center",gap:6}}>
                      {isSelected&&<span style={{fontSize:10.5,fontWeight:700,color:"#047857",display:"flex",alignItems:"center",gap:4}}>✓ Selected</span>}
                      {/* Same action as the header's "Update master" — repeated right on the tile it
                          acts on, for ANY tile, not only the one currently selected for pricing —
                          clicking it must not select the photo (that's what adds it to Recently
                          Viewed), so it stops propagation and calls openUpdateMasterFor(ph) directly
                          rather than relying on elSelectedPhoto. The header one scrolls out of view
                          the moment a long grid (hundreds of photos, paginated) puts any distance
                          between you and the top of the card; this copy stays exactly where your
                          eyes already are. Icon-only — the labelled button crowded the tile.
                          Always-on for the selected tile (so it still works on touch there); for
                          every other tile it's hover-only (.ph-edit-master, see the CSS) so the grid
                          doesn't carry a pencil on every single thumbnail at once — touch devices get
                          it unconditionally too, since hover isn't a reliable way to reach it there
                          (see the touch media query). */}
                      <button onClick={e=>{e.stopPropagation();openUpdateMasterFor(ph);}}
                        className={isMasterSel?undefined:"ph-edit-master"}
                        title={tileMasterVerified
                          ? "Update master — correct this photo's tags + elements and save back to the shared library photo (permanent, for everyone)"
                          : "Update master — this photo isn't in the shared library yet; tag it and it will be added (permanent, for everyone)"}
                        style={{marginLeft:isSelected?0:"auto",display:"inline-flex",alignItems:"center",justifyContent:"center",width:18,height:18,borderRadius:5,border:"none",background:tileMasterVerified?"#059669":"#7C3AED",color:"#fff",cursor:"pointer",flexShrink:0,opacity:isMasterSel?1:undefined}}>
                        <IconPencil size={9}/>
                      </button>
                    </div>}
                  </div>
                </div>);
              })}
              </div>
              <div style={{display:"flex",alignItems:"center",gap:10,marginTop:6,flexWrap:"wrap"}}>
                {/* Pager on the left — only when there is more than one page to move between. */}
                {pageCount>1&&<div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                  <button onClick={()=>phGoTo(k,Math.max(0,page-1),page)} disabled={page===0} title="Previous photos" className="ph-pg" style={phNav(page===0)}>
                    <span style={{display:"inline-flex",transform:"rotate(90deg)"}}><IconChevron size={13}/></span>
                  </button>
                  {pageWindow(page,pageCount).map((n,gi)=>n==="…"
                    ? <span key={`gap${gi}`} style={{fontSize:11,color:textS,padding:"0 2px"}}>…</span>
                    : <button key={n} onClick={()=>phGoTo(k,n,page)} className="ph-pg" style={phDot(n===page)}>{n+1}</button>)}
                  <button onClick={()=>phGoTo(k,Math.min(pageCount-1,page+1),page)} disabled={page===pageCount-1} title="More photos" className="ph-pg" style={phNav(page===pageCount-1)}>
                    <span style={{display:"inline-flex",transform:"rotate(-90deg)"}}><IconChevron size={13}/></span>
                  </button>
                  <span style={{fontSize:10.5,color:textS,marginLeft:4}}>{start+1}–{Math.min(start+perPage,nonRecentMatched.length)} of {nonRecentMatched.length}</span>
                </div>}
                {/* Sits OUTSIDE the pager block on purpose. A zone cut to three photos has one page,
                    so anything inside `pageCount>1` would be hidden in exactly the case where the
                    filter has bitten hardest. */}
                {hiddenByFilters>0&&<span style={{display:"inline-flex",alignItems:"center",gap:7,fontSize:10.5,color:"#B45309",background:isDark?"rgba(201,169,110,0.10)":"#FFFBEB",border:`1px solid ${accent}44`,borderRadius:8,padding:"3px 9px"}}>
                  {hiddenByFilters} hidden by filters
                  <span onClick={()=>setZpFilters({eventType:[],venueType:[],designStyle:[],colorPalette:[],timeSetting:[],venue:[],tier:[]})} style={{color:accent,fontWeight:700,cursor:"pointer",textDecoration:"underline"}}>Clear</span>
                </span>}
                {/* Update master used to sit here, at the far right under the photo strip. It has
                    moved up into the zone's header row, beside the grid toggle — see there. */}
              </div>
              </>);
              })() : (
            <div style={{background:isDark?"rgba(201,169,110,0.06)":"#FFFBEB",borderRadius:10,padding:"11px 14px",display:"flex",alignItems:"center",gap:12,flexWrap:"wrap"}}>
              <div style={{flex:1,minWidth:200}}><div style={{fontSize:12,fontWeight:600,color:"#B45309"}}>{zpHasFilters?`No ${el.label} photos match your filters`:`No ${el.label} photos yet`}</div>
              <div style={{fontSize:10.5,color:textS,marginTop:2,lineHeight:1.4}}>{zpHasFilters?"Your photo filters hid everything for this zone. Clear them to see all photos again.":"Upload a client photo or add Library photos to see options here."}</div></div>
              <div style={{display:"flex",gap:7,flexShrink:0,flexWrap:"wrap"}}>
                {zpHasFilters&&<button onClick={()=>setZpFilters({eventType:[],venueType:[],designStyle:[],colorPalette:[],timeSetting:[],venue:[],tier:[]})} style={{padding:"6px 13px",borderRadius:8,border:`1px solid ${accent}`,background:"transparent",color:accent,fontSize:11,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>Clear filters</button>}
                <label style={{display:"inline-flex",alignItems:"center",gap:4,padding:"6px 14px",borderRadius:8,border:"none",background:accent,color:"#0F0F1A",fontSize:11,fontWeight:600,whiteSpace:"nowrap",cursor:zoneUploading?"wait":"pointer"}}>
                  {zoneUploading===k?"Uploading…":<><IconCamera size={12}/>Upload Client Photo</>}
                  <input type="file" accept="image/*" style={{display:"none"}} disabled={!!zoneUploading} onChange={e=>{const f=e.target.files?.[0];if(f)handleZoneUpload(k,f,uploadAreaFor);e.target.value="";}}/>
                </label>
              </div>
            </div>
          )}
          </div>

          {/* ═══ AI INSPIRATION per element — HIDDEN pending search integration ═══ */}


          {/* ═══ ELEMENT CARD + ZONE STRUCTURE — hidden when the zone is collapsed ═══ */}
          <Fragment>

          {/* ═══ FOUR SECTIONS ═══ Two per row. Details for one open below on click. ═══ */}
          <PanelSlot open={showCosts&&!isCollapsed(k)}>{showCosts&&!isCollapsed(k)&&<div className="sec-grid ui-reveal-soft" id={`zone-sec-${k}`}>
            {ZONE_SECTIONS.map(sec=>sectionTile(k,sec))}
          </div>}</PanelSlot>

          {/* ═══ ELEMENT CARD PRICING — from selected photo ═══ */}
          {/* A custom zone (added via + Add Custom Zone below) has no library photo pool to seed an
              element list from by definition — "Other" starts with none at all, and a sourceType zone
              may just not have picked one yet. zoneElements[k] stays undefined until a photo is
              chosen, so gating the WHOLE editor (including "+ Add element…") on it being truthy
              blocked a custom zone from adding anything at all until a photo existed — even though
              nothing about the add-element search or Rate Card pricing actually needs one. A custom
              zone always gets the real editor; every read inside already defaults with `|| []`. */}
          <PanelSlot open={showCosts&&!isCollapsed(k)&&zoneSection[k]==="elements"}>{showCosts&&!isCollapsed(k)&&zoneSection[k]==="elements"&&((zoneElements[k] || customZones.some(cz=>cz.id===k)) ? (
            <div className="ui-reveal-soft">
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                {(()=>{
                  // Combined-source label — Installations can have several photos feeding one
                  // Element card at once, so the badge names all of them instead of just one.
                  const multiCount = (elMultiPhotos[k] || []).length;
                  const sourceLabel = multiCount > 1
                    ? `${multiCount} photos selected`
                    : elSelectedPhoto[k]?.eventName || "Library photo";
                  return <div onClick={()=>toggleElCard(k)} title={isElCardOpen(k)?"Hide the element list":"Show the element list"} style={{fontSize:11,fontWeight:600,color:"#666",cursor:"pointer",display:"flex",alignItems:"center",gap:5,userSelect:"none"}}><span style={{display:"flex",color:"#999",transform:isElCardOpen(k)?"none":"rotate(-90deg)",transition:"transform 0.18s ease"}}><IconChevron size={11}/></span><IconClipboard size={12}/><span style={{color:textP}}>Element card</span><span style={{color:textS,fontWeight:400}}>· {el.label}</span><span title={multiCount>1?`Combined from: ${elMultiPhotos[k].map(p=>p.eventName).join(", ")}`:`Source library photo: ${sourceLabel}`} style={{fontSize:9.5,fontFamily:"ui-monospace,SFMono-Regular,Menlo,monospace",color:textS,opacity:0.75,background:isDark?"rgba(255,255,255,0.05)":"rgba(26,26,46,0.05)",padding:"1px 6px",borderRadius:4,maxWidth:150,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{sourceLabel}</span>{!isElCardOpen(k)&&elCardSummary(k)}</div>;
                })()}
                {/* Adding an element belongs beside the element list, not up on the photo pager.
                    Gated on the panel: adding to a collapsed list would look like nothing happened. */}
                {isElCardOpen(k)&&<div className="ael-widget" style={{position:"relative",display:"flex",alignItems:"center",gap:6}}>
                    {/* loose Liza / masking / curtains for this zone, truss or not (billed with Truss & Masking) */}
                    {/* one click adds the first row straight away (owner ask 2026-11-18) - the same blank row as the editor's own
                        "+ Add loose fabric" (LooseFabricEditor.addRow); once a row is there the editor shows and this button hides */}
                    {!(elLooseRowsOf(zoneConfig[k]).length) && <button type="button"
                      onClick={()=>{setActiveZones([]);setZoneConfig(p=>({...p,[k]:setElLoose(p[k],[{kind:"liza",colour:"",qty:0}])}));setLooseOpenZones(p=>({...p,[k]:true}));}}
                      title="Add loose Liza, masking or curtains to this zone - billed with Truss & Masking"
                      style={{fontSize:12,fontWeight:600,color:accent,background:"transparent",border:`1px dashed ${accent}80`,borderRadius:9,padding:"7px 12px",cursor:"pointer",whiteSpace:"nowrap",fontFamily:"inherit"}}>🧵 + Add loose fabric</button>}
                    <span style={{position:"relative",display:"inline-flex",alignItems:"center"}}>
                    <span aria-hidden="true" style={{position:"absolute",left:10,display:"flex",color:accent,pointerEvents:"none"}}><IconSearch size={13}/></span>
                    <SmoothInput value={zoneElSearch[k]||""}
                      onChange={e=>{
                        setZoneElSearch(p=>({...p,[k]:e.target.value}));
                        const r=e.currentTarget.getBoundingClientRect(); const POP=340;
                        const openUp=window.innerHeight-r.bottom<POP+8 && r.top>POP+8;
                        setAddElPos({key:k,openUp,top:openUp?undefined:r.bottom+2,bottom:openUp?window.innerHeight-r.top+2:undefined,left:Math.max(8,r.right-320)});
                      }}
                      placeholder="Add element..." aria-label="Add element" style={{...S.input,fontSize:12.5,fontWeight:500,padding:"7px 12px 7px 31px",width:240,maxWidth:"60vw",marginBottom:0,border:`1.5px solid ${accent}99`,borderRadius:9}}
                      onFocus={e=>{
                        setZoneElSearch(p=>({...p,[k]:""}));
                        const r=e.currentTarget.getBoundingClientRect(); const POP=340;
                        const openUp=window.innerHeight-r.bottom<POP+8 && r.top>POP+8;
                        setAddElPos({key:k,openUp,top:openUp?undefined:r.bottom+2,bottom:openUp?window.innerHeight-r.top+2:undefined,left:Math.max(8,r.right-320)});
                      }} />
                    </span>
                    {(zoneElSearch[k]||"").length>=1&&(()=>{
                      const q=(zoneElSearch[k]||"").toLowerCase();
                      // A kit's own components (and a kit-inside-a-kit's grandchild components —
                      // kitDescendantIds recurses the whole tree via walkKitUnits) used to be hidden here
                      // as "already covered by the kit". They can be added now (owner ask 2026-11-13): a
                      // separate element is an extra piece on top of the kit's own, priced and blocked as its
                      // own. The pick list marks them "IN KIT" (with the kit's name) so it is a choice, not a slip.
                      const kitOfPart=new Map();
                      (zoneElements[k]||[]).filter(el=>el.invId).forEach(el=>{
                        const it=(imsInventory||[]).find(i=>i.id===el.invId);
                        if(it) kitDescendantIds(it,imsInventory,el.kitOverrides).forEach(id=>{ if(!kitOfPart.has(id)) kitOfPart.set(id,el.name||it.name); });
                      });
                      // A flower-recipe pattern or mandi commodity already sitting in this zone used to
                      // be filtered out of its own search results entirely, so there was no way to add a
                      // SECOND row of the same thing at a different size/config (owner report,
                      // 2026-11-16: a Floral Reet recipe added as Big couldn't be added again as Small —
                      // the search box just never showed it). Relaxed for patterns/mandi only (owner ask,
                      // same day): each row prices and blocks on its own qty/size, so a second row is a
                      // legitimate extra, not a slip — countInZone below drives an "ALREADY ADDED ×N"
                      // badge instead of hiding the result. Plain inventory items stay gated to one row
                      // per zone, same as before — the owner wants that duplicate-add guard kept for
                      // direct inventory, just not for recipes/mandi.
                      const countInZone=(key,val)=>(zoneElements[k]||[]).filter(el=>el[key]===val).length;
                      // Searches IMS inventory + pure flower-recipe patterns with no inventory backing
                      // (Rate Card is not consulted here — see getElPriceFromInventory /
                      // getElPriceFromPattern in StudioApp.jsx).
                      const invMatches=smartFilter((imsInventory||[]).filter(it=>!(zoneElements[k]||[]).find(el=>el.invId===it.id)&&!isHiddenSubcat(it,rcSubcatFactors)),q,it=>[it.name,it.cat,it.subCat||it.subcategory]);
                      const patMatches=smartFilter(recipeOnlyPatterns||[],q,pt=>[pt.name]);
                      // A raw mandi commodity is directly addable as its own element (by the kg,
                      // variant picked afterward on the element card), unlike every other mandi
                      // flower which only ever prices through a recipe — Loose Petals (the original
                      // named exception) or any item the Mandi Prices admin has given a markup
                      // (isDirectMandiElement, lib/studio/pricing.js).
                      const mandiCatalogue=liveMandiCatalogue;
                      const mandiMatches=smartFilter(mandiCatalogue.filter(m=>isDirectMandiElement(m)),q,m=>[m.name]);
                      // Flowers (owner ask 2026-11-18): "flower" / "phool" offers the full picker (every IMS Mandi flower but the greens), and a
                      // flower's own name adds it straight as a Flowers card - 2x the mandi rate (pricing.mandiElUnitPrice). Items already
                      // addable above at their own markup (Jaimala, Loose Petals) are not listed twice.
                      const qt=q.trim();
                      const fpBrowse=qt&&("flowers".startsWith(qt)||/flower|floral|phool|phul|fool|pushp|mandi|फूल|फुल/i.test(qt))?[{kind:"fpbrowse"}]:[];
                      // by name only, at most 30 (a category word like "flower" would list them all - "see all" is for that)
                      const fpMatches=smartFilter(mandiCatalogue.filter(m=>isFlowerPickChoice(m)),q,m=>[m.name]).slice(0,30);
                      const matches=[...fpBrowse,...invMatches.map(it=>({kind:"inv",it})),...patMatches.map(pt=>({kind:"pat",pt})),...mandiMatches.map(m=>({kind:"mandi",m})),...fpMatches.map(m=>({kind:"fp",m}))];
                      if(!addElPos||addElPos.key!==k) return null;
                      return matches.length>0?createPortal(<div className="ael-widget" style={{position:"fixed",top:addElPos.top,bottom:addElPos.bottom,left:addElPos.left,zIndex:10000,background:cardBg,border:`1px solid ${border}`,borderRadius:8,boxShadow:"0 4px 16px rgba(0,0,0,0.2)",maxHeight:340,overflowY:"auto",width:320}}>
                        {matches.map(m=>{
                          // isRepeatCat(k,"elements")?{repeatOverride:false}:{} on every add below: a brand-new
                          // element just picked from search has never been installed anywhere before, so it
                          // can't actually BE reused/repeat stock — stamping an explicit Fresh override the
                          // moment the zone is already Repeat keeps it priced (and badged) fresh instead of
                          // silently inheriting the zone's ♻️ flag (owner report, 2026-11-13: a new item added
                          // to a Repeat zone was defaulting to Repeat pricing with no override at all). Leaving
                          // the field out entirely when the zone ISN'T Repeat keeps every non-Repeat zone
                          // exactly as before (inherited vs explicit-false price identically there anyway).
                          if(m.kind==="pat"){ const pt=m.pt; const nInZone=countInZone("patternId",pt.id); return <div key={"pat:"+pt.id}
                            onClick={()=>{
                              setZoneElements(prev=>({...prev,[k]:[...(prev[k]||[]),{name:pt.name,qty:1,unit:pt.unit,size:"",patternId:pt.id,...(isRepeatCat(k,"elements")?{repeatOverride:false}:{})}]}));
                              setZoneElSearch(prev=>({...prev,[k]:""}));
                            }}
                            style={{padding:"8px 10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                            <div style={{width:56,height:56,borderRadius:8,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                              <span style={{fontSize:22,opacity:0.5}}>🌺</span>
                            </div>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontWeight:500,color:textP,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pt.name}</span>
                                <span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(236,72,153,0.15)",color:"#EC4899",fontWeight:700,flexShrink:0}}>🌺 RECIPE</span>
                                {nInZone>0&&<span title={`Already added ${nInZone} time(s) to this zone — this adds another row (a different size/config), not a duplicate of the same one`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(5,150,105,0.15)",color:"#059669",fontWeight:700,flexShrink:0}}>✓ ADDED ×{nInZone}</span>}
                              </div>
                              <div style={{fontSize:11,color:textS,marginTop:2}}>{pt.sub?pt.sub+" › ":""}Flower recipe — no inventory item</div>
                            </div>
                          </div>; }
                          if(m.kind==="fpbrowse") return <div key="fpbrowse" onClick={()=>{setZoneElSearch(prev=>({...prev,[k]:""}));setFlowerPickQ("");setFlowerPicker({k,idx:null});}}
                            style={{padding:"10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10,background:"rgba(219,39,119,0.05)"}}>
                            <div style={{width:56,height:56,borderRadius:8,flexShrink:0,background:"rgba(219,39,119,0.12)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:26}}>🌸</div>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontWeight:700,color:"#DB2777"}}>Flowers — see all</div>
                              <div style={{fontSize:11,color:textS,marginTop:2}}>Every flower in IMS Mandi except greens</div>
                            </div>
                          </div>;
                          if(m.kind==="fp"){ const mi=m.m; const ph=mi.photoUrl||(Array.isArray(mi.colorVariants)?mi.colorVariants.find(v=>v?.photoUrl)?.photoUrl:"")||""; const nInZone=countInZone("mandiId",mi.id); return <div key={"fp:"+mi.id}
                            onClick={()=>{ placeFlowerPick(k,null,mi); setZoneElSearch(prev=>({...prev,[k]:""})); }}
                            style={{padding:"8px 10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                            <div style={{width:56,height:56,borderRadius:8,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                              {ph ? <img src={thumbUrl(ph, 56)} loading="lazy" decoding="async" alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/> : <span style={{fontSize:22,opacity:0.5}}>🌸</span>}
                            </div>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontWeight:500,color:textP,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{mi.name}</span>
                                <span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(219,39,119,0.12)",color:"#DB2777",fontWeight:700,flexShrink:0}}>🌸 FLOWER · {mi.unit||"bundle"}</span>
                                {nInZone>0&&<span title={`Already added ${nInZone} time(s) to this zone`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(5,150,105,0.15)",color:"#059669",fontWeight:700,flexShrink:0}}>✓ ADDED ×{nInZone}</span>}
                              </div>
                              <div style={{fontSize:11,color:textS,marginTop:2}}>₹{flowerPickRateOf(mi).toLocaleString("en-IN")}/{mi.unit||"bundle"}{Array.isArray(mi.colorVariants)&&mi.colorVariants.length>1?` · ${mi.colorVariants.length} colours`:""}</div>
                            </div>
                          </div>; }
                          if(m.kind==="mandi"){ const mi=m.m; const variants=Array.isArray(mi.colorVariants)?mi.colorVariants:[]; const nInZone=countInZone("mandiId",mi.id); return <div key={"mandi:"+mi.id}
                            onClick={()=>{
                              setZoneElements(prev=>({...prev,[k]:[...(prev[k]||[]),{name:mi.name,qty:1,unit:mi.unit||"kg",size:"",mandiId:mi.id,mandiVariantId:variants.length===1?variants[0].variantId:"",...(isRepeatCat(k,"elements")?{repeatOverride:false}:{})}]}));
                              setZoneElSearch(prev=>({...prev,[k]:""}));
                            }}
                            style={{padding:"8px 10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                            <div style={{width:56,height:56,borderRadius:8,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                              {mi.photoUrl ? <img src={thumbUrl(mi.photoUrl, 56)} loading="lazy" decoding="async" alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/> : <span style={{fontSize:22,opacity:0.5}}>🌸</span>}
                            </div>
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontWeight:500,color:textP,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{mi.name}</span>
                                <span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(245,158,11,0.15)",color:"#F59E0B",fontWeight:700,flexShrink:0}}>🌸 MANDI · {mi.unit||"kg"}</span>
                                {nInZone>0&&<span title={`Already added ${nInZone} time(s) to this zone`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(5,150,105,0.15)",color:"#059669",fontWeight:700,flexShrink:0}}>✓ ADDED ×{nInZone}</span>}
                              </div>
                              <div style={{fontSize:11,color:textS,marginTop:2}}>{variants.length?`Choose a variant after adding (${variants.length} available)`:"Raw flower — no recipe/inventory item"}</div>
                            </div>
                          </div>; }
                          const it=m.it; const isKit=Array.isArray(it.subItems)&&it.subItems.length>0; const src=it.img||it.photoUrls?.[0];
                          // Fully used elsewhere in this deal no longer blocks adding it — it still
                          // adds, and prices through the same short-stock logic zoneTotal already runs
                          // with checkAvailability:true (getElPriceFromInventory in StudioApp.jsx): the
                          // portion actually free in stock at rental, the rest at cost% (an admin-set
                          // % of the item's production cost, per sub-category). The badge stays as a
                          // heads-up, not a lock.
                          const remaining=remainingForItem(it.id,k); const isFullyUsed=remaining!=null&&remaining<=0;
                          // No asOfDate — adding this item here is a brand-new commitment happening
                          // right now, judged against the live "today" countdown to the active
                          // function's own date, same as openAvailModal's own candidate list.
                          const canMake=canFulfillShortfall(it,activeFnMeta?.date||clientDate);
                          // Real stock for THIS EVENT DATE, not just "used elsewhere in this same
                          // deal" — remainingForItem above only warns once a sibling zone/function
                          // has already drawn on the item, so an item every OTHER event already has
                          // fully booked showed no warning at all here: it added clean, then only
                          // surfaced as "Not available for this date" (StudioBuild's own isUnavail
                          // badge) after it was already sitting in the zone. Same getStudioAvailable
                          // call remainingForItem already makes, just without that gate, so a genuinely
                          // 0-free item is flagged at the moment it's picked, not after.
                          // combineAvailability folds in the Fixed-Venue lock too — this badge used
                          // to call getStudioAvailable alone, so it could tell a salesperson stock
                          // was free even when it was entirely locked as standing allocation at
                          // another venue, only to be capped correctly once the item was actually
                          // added (StudioApp.jsx's getElPriceFromInventory already applies this cap).
                          const _fvCfg={ fixedVenues: sharedFloralSettings?.fixedVenues || [], venueParents: venueParents || {} };
                          const _fa=freeOnActiveDate?freeOnActiveDate(it):null;const dateFree=_fa?_fa.free:combineAvailability(Number(it?.qty ?? it?.qtyOwned) || 0, getStudioAvailable(it,activeBlocksForDate), availableAtVenue(_fvCfg, aVenue, it));
                          const isDateUnavail=dateFree<=0;
                          // A different kind of "0 free" from the date-based one above: the item's ENTIRE owned
                          // qty is permanently standing at OTHER fixed venues (availableAtVenue with no date
                          // component at all — see its own comment), not just booked by another event this date.
                          // A same-day hold can still free up (a deal cancels, ops decides a logistics trip is
                          // fine - the Alok Jain/Arch mandir case, owner call 2026-12-10/11); this can only ever
                          // change by an admin editing the Fixed Venue standing allocation itself, and the item
                          // can't be produced to cover the gap either - so unlike every other "0 free" case in
                          // this picker, there's nothing for a salesperson to usefully promise here. Disabled
                          // outright instead of addable-then-flagged (owner ask, 2026-12-11).
                          const _ownedTotal=Number(it?.qty ?? it?.qtyOwned)||0;
                          // !!aVenue - an outdoor deal with no venue typed yet has no "own venue" for
                          // fixedVenueFor to exempt, so every fixed venue's standing stock would wrongly
                          // read as locked away from it (regression check, 2026-12-11: same risk as a
                          // venue-name typo not matching fixedVenueFor - fails toward the old, addable
                          // behaviour rather than a silent, unexplained block).
                          const permanentlyLocked = !!aVenue && !canMake && _ownedTotal>0 && availableAtVenue(_fvCfg, aVenue, it)<=0;
                          return <div key={"inv:"+it.id}
                            onClick={()=>{
                              if (permanentlyLocked) { showMsg(`🔒 All ${_ownedTotal} of "${it.name}" stand at other fixed venues (${lockedAtFixedVenues(_fvCfg,aVenue,it).map(f=>`${f.name} ${f.qty}`).join(", ")||"elsewhere"}) — free it up in Admin → Fixed Venues, or pick a different item.`, "red"); return; }
                              // addedAt: the production lead-time gate (canFulfillShortfall,
                              // lib/rateCard.js) needs to know WHEN this specific commitment was
                              // made, not just today's live date — markSold bulk-freezes every
                              // element present at sale time to the sold date, so this stamp only
                              // ever matters for an item added to a deal that's already Sold.
                              // invId stays gated to one row per zone (owner ask, 2026-11-16: only
                              // patterns/mandi get the duplicate-add relax below) — invMatches above
                              // already excludes it from these results once added, this guard is just
                              // the same defensive belt-and-suspenders the pattern/mandi adds dropped.
                              if(!(zoneElements[k]||[]).find(el=>el.invId===it.id)){setZoneElements(prev=>({...prev,[k]:[...(prev[k]||[]),{name:it.name,qty:1,unit:it.unit,size:"",invId:it.id,addedAt:todayStr(),...(isRepeatCat(k,"elements")?{repeatOverride:false}:{})}]}));}
                              setZoneElSearch(prev=>({...prev,[k]:""}));
                            }}
                            style={{padding:"8px 10px",fontSize:12,cursor:permanentlyLocked?"not-allowed":"pointer",opacity:permanentlyLocked?0.55:1,borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                            <ItemHoverThumb src={src} size={56} name={it.name} sub={(it.subCat||it.subcategory)?(it.subCat||it.subcategory)+" › "+(it.cat||""):it.cat} dims={itemDimsText(it)} border={border} cardBg={cardBg} textP={textP} textS={textS} emptyBg={isDark?"#1a1a2e":"#eee"} />
                            <div style={{flex:1,minWidth:0}}>
                              <div style={{fontWeight:500,color:textP,display:"flex",alignItems:"center",gap:4,minWidth:0}}>
                                <span style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{it.name}</span>
                                {isKit&&<span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(99,102,241,0.15)",color:"#6366F1",fontWeight:700,flexShrink:0}}>KIT</span>}
                                {kitOfPart.has(it.id)&&<span title={`Already inside "${kitOfPart.get(it.id)}" in this zone — adding it here is an extra piece on top of the kit's own`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(14,165,233,0.15)",color:"#0284C7",fontWeight:700,flexShrink:0}}>IN KIT</span>}
                                {permanentlyLocked
                                  ? <span title={`All ${_ownedTotal} standing at other fixed venues (${lockedAtFixedVenues(_fvCfg,aVenue,it).map(f=>`${f.name} ${f.qty}`).join(", ")||"elsewhere"}) — none is ever free here on any date, and it can't be produced to cover the gap. Free it up in Admin → Fixed Venues, or pick a different item.`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(107,114,128,0.15)",color:"#6B7280",fontWeight:700,flexShrink:0}}>🔒 locked to other venues</span>
                                  : (isDateUnavail
                                  ? <span title={(canMake?"0 free for this event date — will price at cost% instead of rental":"0 free for this event date and can't be made in production — will show Out of stock")+(_fa?.why?"\n\n"+_fa.why:"")} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700,flexShrink:0}}>{canMake?"0 free — not available":"0 free — out of stock"}</span>
                                  : (isFullyUsed
                                    ? <span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700,flexShrink:0}}>{canMake?"fully used — priced at cost%":"fully used — out of stock"}</span>
                                    : (remaining!=null&&<span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(245,158,11,0.15)",color:"#F59E0B",fontWeight:700,flexShrink:0}}>{remaining} left for this event</span>)))}
                              </div>
                              <div style={{fontSize:11,color:textS,marginTop:2}}>{(it.subCat||it.subcategory)?(it.subCat||it.subcategory)+" › ":""}{it.cat}{itemDimsText(it)?` · ${itemDimsText(it)}`:""}</div>
                              {/* why it is 0 free on this date - the event holding it, a fixed venue, an IMS block - without hovering */}
                              {!permanentlyLocked&&isDateUnavail&&_fa?.reason&&<div style={{fontSize:10.5,color:"#EF4444",marginTop:2,overflowWrap:"anywhere"}}>{_fa.reason}</div>}
                            </div>
                          </div>;
                        })}
                      </div>,document.body):createPortal(<div className="ael-widget" style={{position:"fixed",top:addElPos.top,bottom:addElPos.bottom,left:addElPos.left,zIndex:10000,background:cardBg,border:`1px solid ${border}`,borderRadius:8,padding:"8px 10px",fontSize:11.5,color:textS,width:320}}>No matches</div>,document.body);
                    })()}
                </div>}
              </div>
              {isElCardOpen(k)&&(looseOpenZones[k]||elLooseRowsOf(zoneConfig[k]).length>0)&&<div style={{background:isDark?"#12121F":"#FAFAFA",borderRadius:10,padding:"10px 14px",marginBottom:10}}>
                <LooseFabricEditor rows={elLooseRowsOf(zoneConfig[k])} caption={`billed with Truss & Masking, ${zoneConfig[k]?.useNewFabric?"New":"Old"} fabric rate`}
                  onChange={(next)=>{setActiveZones([]);setZoneConfig(p=>({...p,[k]:setElLoose(p[k],next)}));if(!next.length)setLooseOpenZones(p=>({...p,[k]:false}));}}
                  fabricInv={fabricInvForClean} useNew={!!zoneConfig[k]?.useNewFabric} free={isTrussFoc(zoneConfig[k])}
                  showCosts={showCosts} fmt={fmt} S={S} accent={accent} border={border} textP={textP} textS={textS} isDark={isDark} />
              </div>}
              {isElCardOpen(k)&&<div style={{background:isDark?"#12121F":"#FAFAFA",borderRadius:10,padding:"10px 14px",marginBottom:10}}>
                {(zoneElements[k]||[]).length===0&&<div style={{fontSize:11,color:textS,lineHeight:1.5,padding:"2px 0"}}>No elements on this photo yet — use <strong style={{color:textP,fontWeight:600}}>+ Add element…</strong> above, or pick a photo that has an element card.</div>}
              <div className="el-grid" style={{"--el-cols":elCols}}>
                {(() => {
                  // ONE pool instance shared across every row of THIS zone's map below — not a
                  // fresh crossFnPool() per row, which would let two rows on the same invId (e.g. a
                  // split into two colours) each see the full undrawn quantity and both get
                  // discounted, double-counting reuse the same way calcElsCostForFn's own single
                  // shared Map (built once per function, drawn down across its whole .reduce) avoids.
                  const zonePool = crossFnPool();
                  return groupedEls(k).map(({ el, idx, isKit, firstKit }) => {
                  const priceInfo = getElPrice(el, zoneConfig[k], { checkAvailability: true, zoneKey: k, elIdx: idx, crossFnReusePool: zonePool }, aVenue);
                  // Parts of this kit short on the date (a cushion cover booked out elsewhere) - the kit's own stock check above
                  // never looks inside it. Shown as a badge here and against each part in the kit's list below.
                  // a part production can make is made to order, not short - only the parts that can't be made are flagged
                  const kitShort = isKit && el.invId && kitPartShorts ? kitPartShorts(el, { zoneKey: k, elIdx: idx }).filter(p => !p.canMake) : [];
                  const kitShortOut = kitShort.some(p => !p.canMake);
                  const rc = priceInfo.rc;
                  const hasSizes = rcIsSMB(rc);
                  const isTrussSqft = rc && rc.unit === "truss_sqft";
                  // fullUnitPrice (undiscounted rate) rather than unitPrice — for any item priced
                  // through the availability-checked path (every element card here), unitPrice IS
                  // already lineCost/qty, the SAME blended figure _effUp below computes, so comparing
                  // it against itself could never detect a discount and the rate badge never went
                  // green. Falls back to unitPrice for element types that don't carry fullUnitPrice
                  // (mandi/pattern/rate-card elements), unchanged from before.
                  const rawUp = priceInfo.fullUnitPrice ?? priceInfo.unitPrice;
                  const adjUp = applyFloralRatio(rawUp, rc);
                  // priceInfo.lineCost (not qty×adjUp) — the Repeat/standing-venue discount
                  // (repeatAdjustedLineCost) only lives inside lineCost; qty×adjUp is always the
                  // undiscounted list total, which used to make this card disagree with the zone
                  // total right above it (calcElsCost already sums lineCost, not qty×rate).
                  const lineTotal = isTrussSqft
                    ? applyFloralRatio(priceInfo.lineCost, rc)
                    : priceInfo.lineCost;
                  // TEMP — owner ask, pending team discussion, may be removed: show the discounted
                  // effective rate (and colour it) instead of leaving the benefit invisible inside
                  // lineTotal's own math. Only for non-truss items — truss_sqft's own unit isn't a
                  // simple per-piece rate to begin with.
                  const _qtyForRate = el.qty || 0;
                  const _effUp = (!isTrussSqft && _qtyForRate > 0) ? lineTotal / _qtyForRate : adjUp;
                  const _rateDiscounted = !isTrussSqft && _effUp < adjUp - 0.5;
                  // whole rupees, the same rate the line is billed at (getElPrice rounds the rate first - wholeRate.js), also at qty 0
                  const _rateTxt = Math.round(_effUp).toLocaleString("en-IN");
                  // Orange = this same IMS item is also in another function of this deal at the same venue,
                  // same or next day (findSiblingFnInvUse) — so the salesperson knows it is being reused.
                  const _siblingFns = el.invId ? activeSiblingFnInvUse[el.invId] : null;
                  const invItem = el.invId ? (imsInventory||[]).find(i=>i.id===el.invId) : null;
                  // Thumbnail/photo resolution ONLY falls back to the deleted-catalogue snapshot
                  // (migration 059) — invItem above stays live-only for every feature-gating use
                  // (kit editor, choices, exchange-kit, sibling-reuse): a genuinely deleted item
                  // must stay "off" for those, not resolve as if it were still a real, live item.
                  // Orange 📦 = NOT this same item, but a DIFFERENT item from the same sub-category is
                  // used in a sibling function (same venue, same/next day) — swapping to it would earn
                  // the same reuse discount _siblingFns already flags for an exact match. Once that
                  // swap happens this naturally stops firing (el.invId now matches exactly, so
                  // _siblingFns takes over instead) — the two never show at once for the same element.
                  const _subcatOpportunity = (!_siblingFns && invItem) ? (activeSiblingFnSubcatOpportunity[String(invItem.subCat||invItem.subcategory||"").trim().toLowerCase()] || null) : null;
                  const thumbItem = invItem || (imsInventory||[]).find(i=>i.name===el.name) || (el.invId ? deletedCatalogue.inventoryById.get(el.invId) : null);
                  // A pure flower-recipe element (patternId, no invId) has no IMS inventory row at
                  // all, so thumbItem is always empty for it — it fell back to the generic box icon
                  // regardless of whether IMS had a reference photo for this size. Recipes now carry
                  // one (AdminSettingsTab.jsx, Flowers → Recipes), keyed by size, so resolve it the
                  // same way Deal Check resolves a recipe size (sizeClassToPatternKey + resolveSizeKey
                  // — handles the "large"/"big" legacy alias) instead of guessing the shape.
                  const floralPattern = el.patternId ? ((dealCheckData||studioFloralData)?.flowerPatterns || recipeOnlyPatterns || []).find(pt => pt.id === el.patternId) : null;
                  const patternThumbSrc = (!thumbItem && floralPattern) ? (() => {
                    const sk = resolveSizeKey(floralPattern.sizes, sizeClassToPatternKey(el.size));
                    return sk ? floralPattern.sizes[sk]?.img : null;
                  })() : null;
                  // A raw mandi flower (Loose Petals…) has no inventory row either: its picture is the chosen
                  // variant's, else the flower's own, else the first variant that has one.
                  const mandiParent = (!thumbItem && el.mandiId) ? (liveMandiCatalogue).find(m=>m.id===el.mandiId) : null;
                  const mandiVar = mandiParent ? (mandiParent.colorVariants||[]).find(v=>v.variantId===el.mandiVariantId) : null;
                  const mandiThumbSrc = mandiParent ? (mandiVar?.photoUrl || mandiParent.photoUrl || (mandiParent.colorVariants||[]).find(v=>v.photoUrl)?.photoUrl || null) : null;
                  const thumbSrc = thumbItem?.img || thumbItem?.photoUrls?.[0] || patternThumbSrc || mandiThumbSrc;
                  const thumbKey = `${k}:${idx}`;
                  // Click on the thumbnail: the full photo (every photo the item has) with its details beside it.
                  const openElPhoto = () => {
                    if (!thumbSrc) return;
                    const nm = thumbItem?.name || mandiParent?.name || el.name;
                    const rows = [];
                    const catLine = [thumbItem?.cat||thumbItem?.category, thumbItem?.subCat||thumbItem?.subcategory].filter(Boolean).join(" › ");
                    if (catLine) rows.push(["Category", catLine]);
                    if (mandiParent) { rows.push(["Flower", mandiParent.name]); if (mandiVar) rows.push(["Colour / variant", mandiVar.name]); }
                    if (floralPattern) rows.push(["Recipe", floralPattern.name + (el.size ? ` · size ${el.size}` : "")]);
                    if (showCosts && _effUp > 0) rows.push(["Rate", `₹${_rateTxt}${(thumbItem?.unit||el.unit) ? " / " + (thumbItem?.unit||el.unit) : ""}`]);
                    rows.push(["In this build", `${el.qty||0} ${thumbItem?.unit||el.unit||""}`.trim()]);
                    const d = thumbItem?.dims_LxWxH;
                    const sizeText = thumbItem?.size || (d ? [d.l,d.w,d.h].filter(Boolean).join(" × ") + (d.unit ? " " + d.unit : "") : "");
                    if (sizeText) rows.push(["Size", sizeText]);
                    if (isKit) rows.push(["Includes", (thumbItem.subItems||[]).map(s => `${s.qty}× ${(imsInventory||[]).find(i=>i.id===s.itemId)?.name || "item"}`).join(", ")]);
                    const photos = [...new Set([thumbSrc, ...(thumbItem?.photoUrls||[])].filter(Boolean))];
                    setLightbox({ idx: 0, items: photos.map(src => ({ src, name: nm, details: rows })) });
                  };
                  // Per-size reference photo (set per S/M/B in IMS → Flowers → Recipes) for the S/M/B
                  // pills below — lets a salesperson preview a size's actual flower photo on hover
                  // before picking it, not just see the currently-selected size on the thumb above.
                  const sizeImgFor = (s) => {
                    if (!floralPattern) return null;
                    const sk = resolveSizeKey(floralPattern.sizes, sizeClassToPatternKey(s));
                    return sk ? floralPattern.sizes[sk]?.img : null;
                  };
                  // A "Can be made" item short on the date is made to order, not short - no red name, no "⚠ short" (priceInfo.madeToOrder)
                  const isUnavail = !!el.invId && !priceInfo.madeToOrder && typeof priceInfo.available==="number" && priceInfo.available<=0 && (el.qty||0)>0;
                  // Ceiling on this row's quantity: what stock covers on the date (priceInfo.maxQty; null for an item
                  // the studio owns none of, which is made to order). The message names the real number.
                  // A count of things (Pieces, Set, pc…) is a whole number — there is no 3.5 WARM LED. Measures (sqft, rft, kg) may be fractional.
                  const qtyUnit = invItem?.unit||rc?.unit||el.unit;
                  const qtyWhole = !unitAllowsDecimal(qtyUnit);
                  const stockCap = el.invId && typeof priceInfo.maxQty==="number" ? priceInfo.maxQty : null;
                  const atStockCap = stockCap != null && (el.qty||0) >= stockCap;
                  const stockCapMsg = stockCap == null ? "" : stockCap > 0
                    ? `Only ${stockCap} available for this date — can't add more. Pick another item or reduce the quantity.`
                    : `Out of stock for this date — none available. Pick another item or reduce the quantity.`;
                  return (
                  <div key={idx} className="el-row" data-kit={isKit?"1":"0"} style={{display:"flex",flexDirection:"column",gap:6,padding:"9px 10px",borderRadius:12,border:`1px solid ${isDark?"rgba(255,255,255,0.09)":"rgba(26,26,46,0.10)"}`,background:cardBg,gridColumn:isKit?(firstKit?`1 / span ${kitSpan}`:`span ${kitSpan}`):"span 1",minHeight:isKit?undefined:98,justifyContent:isKit?"flex-start":"space-between"}}>
                    <div style={{display:"flex",flexDirection:"column",gap:8}}>
                    <div style={{flex:1,minWidth:0}}>
                      <div style={{display:"flex",alignItems:"center",gap:4,flexWrap:"wrap"}}>
                        <div style={{position:"relative",flexShrink:0}}
                          onMouseEnter={(e)=>{
                            if(!thumbSrc) return;
                            const r=e.currentTarget.getBoundingClientRect();
                            const POP=244;
                            const openUp=window.innerHeight-r.bottom<POP+8 && r.top>POP+8;
                            setElThumbHover({key:thumbKey,openUp,top:openUp?undefined:r.bottom+4,bottom:openUp?window.innerHeight-r.top+4:undefined,left:Math.min(r.left,window.innerWidth-248)});
                          }}
                          onClick={(e)=>{ if(!thumbSrc) return; e.stopPropagation(); setElThumbHover(null); openElPhoto(); }}
                          onMouseLeave={()=>setElThumbHover(null)}>
                          {thumbSrc ? <img src={thumbUrl(thumbSrc,20)} decoding="async" alt="" style={{width:20,height:20,borderRadius:4,objectFit:"cover",cursor:"zoom-in"}}/> : <div style={{width:20,height:20,borderRadius:4,background:isDark?"rgba(255,255,255,0.06)":"rgba(0,0,0,0.05)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11.5}}><IconBox size={12}/></div>}
                          {/* Portal straight to <body> — .el-row lifts on :hover via a CSS transform,
                              and a transformed ancestor turns position:fixed descendants into
                              position:absolute-relative-to-THAT-ancestor instead of the viewport, so
                              the getBoundingClientRect() coordinates below land in the wrong place
                              and the popup effectively never shows. Escaping the DOM subtree entirely
                              is the fix — the popup no longer has a transformed ancestor to inherit. */}
                          {elThumbHover?.key===thumbKey && thumbSrc && createPortal(
                            <div style={{position:"fixed",top:elThumbHover.top,bottom:elThumbHover.bottom,left:elThumbHover.left,zIndex:10000,width:240,height:240,borderRadius:8,overflow:"hidden",border:`2px solid ${border}`,boxShadow:"0 8px 24px rgba(0,0,0,0.4)",pointerEvents:"none"}}>
                              <img src={thumbUrl(thumbSrc,240)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
                            </div>,
                            document.body
                          )}
                        </div>
                        {/* isUnavail only ever fires with (el.qty||0)>0 (its own condition, above) - this item is
                            ALWAYS already added whenever this shows, so the old "Not available - pick a different
                            item" wording was backwards (owner report 2026-12-10, Alok Jain/Alstonia-Sweta clash:
                            every salesperson read it as the add having failed). Still red for visibility/severity
                            (unchanged from before - same condition, same consequence further down, e.g. the
                            Sold gate), just no longer claiming it isn't there; strikethrough dropped for the same
                            reason (looked "removed"). Nothing else reads this color/text (regression check,
                            2026-12-10) - purely cosmetic. */}
                        <span title={isUnavail?`Already added at ${el.qty} — stock can't fully cover it for this date, see the ⚠ badge`:undefined} style={{fontSize:12,fontWeight:500,color:isUnavail?"#EF4444":(rc||el.invId||el.patternId||el.mandiId)?textP:"#F59E0B",minWidth:0,whiteSpace:"normal",overflowWrap:"anywhere"}}>{invItem?.name || el.name}</span>
                        {showCosts&&<span title={el.swappedFrom?`Swapped within the same category — the original item had none free on this date`:_siblingFns?`Also used in ${_siblingFns.join(", ")} — same venue, same/next day`+(_rateDiscounted?" (Repeat discount applied)":""):_rateDiscounted?"Rate per unit — Repeat/standing-venue discount applied":"Rate per unit"} style={{flexShrink:0,fontSize:11,fontWeight:600,color:(el.swappedFrom||_siblingFns)?"#F97316":_rateDiscounted?"#10B981":textS,whiteSpace:"nowrap"}}>{_effUp>0?`₹${_rateTxt}/${isTrussSqft?"truss sqft":(invItem?.unit||rc?.unit||el.unit)}`:"₹0"}</span>}
                        {isKit&&<span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(99,102,241,0.15)",color:"#6366F1",fontWeight:700}}>KIT</span>}
                        {!rc&&!el.invId&&!el.patternId&&!el.mandiId&&<span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(245,158,11,0.15)",color:"#F59E0B",fontWeight:700}}>NEW</span>}
                        {/* `wantedQty` is written once, at the moment a typed/stepped quantity got capped, and
                            never cleared on its own — only re-touching this row's qty control clears it. Gated
                            on priceInfo.warning (recomputed live every render) so this badge disappears the
                            instant the real constraint behind it is gone, instead of sitting there forever
                            telling the salesperson "short" against stock that's free again (confirmed on a real
                            deal: Manaktala stock freed up, the live cap moved, and this badge kept showing). */}
                        {el.invId&&(el.wantedQty||0)>(el.qty||0)&&priceInfo.warning&&<span title={`Asked for ${el.wantedQty}, only ${el.qty} available for this date — held at ${el.qty}`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700}}>⚠ short · {el.wantedQty} asked</span>}
                        {/* priceInfo.warning only ever fires with el.qty>0 (same precondition as isUnavail above) - this
                            item is ALWAYS already added whenever this badge shows, so "pick an alternative"/"pick a
                            different item" in the raw warning text was backwards (owner report 2026-12-10). Same
                            unconditional trigger, same red color, same outOfStock/short severity split as before
                            (unchanged - still agrees with Deal Check's own card and still trips the Sold gate
                            exactly as before) - only the trailing instruction is swapped for what's actually true.
                            The .replace is a display-only patch on the shared priceInfo.warning string (StudioApp.jsx)
                            - that field itself, and every other screen reading it, is untouched; if its wording ever
                            changes upstream and the .replace stops matching, this just falls back to the raw text. */}
                        {/* A "Can be made" item short on the date said nothing at all, so 18 of a 16-piece console went through looking fully in stock
                            (owner report 2026-12-17). Not the red short - production makes these, priced at cost% - but the count is shown. */}
                        {el.invId&&priceInfo.warning&&priceInfo.madeToOrder&&priceInfo.shortQty>0&&<span title={`${priceInfo.shortQty} of ${el.qty||0} not free in stock for this date - production makes them, priced at cost%.${priceInfo.shortWhy?`\n\n${priceInfo.shortWhy}`:""}`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(217,119,6,0.14)",color:"#B45309",fontWeight:700}}>⚠ {priceInfo.shortQty} short · to make</span>}
                        {el.invId&&priceInfo.warning&&!priceInfo.madeToOrder&&<span title={`${(priceInfo.warning||"").replace("out of stock for this date — pick an alternative","already added, but stock can't fully cover it for this date — may block Mark Sold unless resolved").replace("not free in stock for this date — priced at cost%","already added, but not free in stock for this date — priced at cost%")}${priceInfo.shortWhy?`\n\n${priceInfo.shortWhy}`:""}`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700}}>{priceInfo.outOfStock?"⚠ not enough stock":"⚠ short"}</span>}
                        {/* Catalogue-deleted (migration 059) — a SEPARATE field from priceInfo.warning
                            (stock-shortfall only, unchanged above), so this never mislabels a deleted
                            inventory item/kit part/flower recipe as merely short on stock. Not gated
                            on el.invId — a pure-recipe element (el.patternId) gets it too. */}
                        {priceInfo.catalogueDeleted&&<span title={catalogueDeletedTitle(priceInfo.catalogueDeleted,{rateText:showCosts&&_effUp>0?`₹${_rateTxt}/${isTrussSqft?"truss sqft":(invItem?.unit||rc?.unit||el.unit)}`:undefined})} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(239,68,68,0.15)",color:"#EF4444",fontWeight:700}}>{catalogueDeletedLabel(priceInfo.catalogueDeleted)}</span>}
                        {kitShort.length>0&&<span title={`Short for this date inside this kit:\n${kitShort.map(p=>`${p.name}: ${p.short} of ${p.need} short${p.canMake?" (production can make it)":" (can't be made, pick another part)"}`).join("\n")}`} style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:kitShortOut?"rgba(239,68,68,0.15)":"rgba(245,158,11,0.15)",color:kitShortOut?"#EF4444":"#B45309",fontWeight:700}}>⚠ {kitShort.length} part{kitShort.length===1?"":"s"} short</span>}
                        {(rc||el.invId)&&<span onClick={()=>((!isKit&&choiceOpenerFor(k,idx,el,rc,invItem,qtyUnit))||(()=>openAvailModal(k, idx, el, rc)))()} title={(!isKit&&choiceOpenerFor(k,idx,el,rc,invItem,qtyUnit))?`Check what is free and name ${ELEMENT_PREF_MAX} ${/cover/i.test(invItem?.name||"")?"cushion cover":"overlay"} designs in order of preference - Planning decides which one is used`:_subcatOpportunity?`Also used in ${[...new Set(_subcatOpportunity.map(o=>o.label))].join(", ")} (${_subcatOpportunity.map(o=>o.name).join(", ")}) — swap to it for the repeat discount`:"Check stock availability & pick an item"} style={{cursor:"pointer",fontSize:12,opacity:_subcatOpportunity?1:0.5,padding:"0 1px",lineHeight:1,color:_subcatOpportunity?"#F97316":undefined}}><IconBox size={12}/></span>}
                        {/* Exchange Kit - when the item's sub-category has more than one kit (any Console Table's kits for a Console Table); names the kit the element is on */}
                        {isKit&&(kitPool(invItem,imsInventory).length>1||customKitsInBuild(zoneElements,invItem,imsInventory,enabledEls).some(c=>!(Array.isArray(el.kitOverrides)&&JSON.stringify(normKitParts(el.kitOverrides))===c.sig)))&&(()=>{const ck=currentKit(el,invItem,id=>(imsInventory||[]).find(i=>i.id===id));const cur=ck?{name:ck.item.id===invItem.id?ck.kit.name:`${ck.item.name} · ${ck.kit.name}`}:null;return(
                          <button type="button" onClick={()=>setKitPicker({k,idx})} title={`Exchange this ${invItem?.name||"item"}'s kit (its parts) for another ${invItem?.subCat||"kit"} kit - the ${invItem?.name||"item"} itself stays`}
                            style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:10.5,fontWeight:700,padding:"2px 8px",borderRadius:999,border:"1px solid rgba(99,102,241,0.45)",background:"rgba(99,102,241,0.08)",color:isDark?"#A5B4FC":"#4F46E5",cursor:"pointer",whiteSpace:"nowrap",maxWidth:150,overflow:"hidden",textOverflow:"ellipsis"}}>
                            ⇄ {cur?cur.name:"Edited kit"}</button>);})()}
                        {/* Only when the manually-pinned stock item's name actually differs from
                            what's already shown above (invItem?.name || el.name) — the box icon
                            right before this already opens the same "tap to change" picker, so a
                            pinned item that merely repeats the element's own name added a second
                            clickable copy of the same word with nothing new to say. */}
                        {(()=>{
                          if (!el.imsId) return null;
                          const pinnedName = (imsInventory||[]).find(i=>i.id===el.imsId)?.name||el.imsName||"pinned";
                          if (String(pinnedName).trim().toLowerCase() === String(invItem?.name || el.name || "").trim().toLowerCase()) return null;
                          return <span onClick={()=>openAvailModal(k, idx, el, rc)} title={`Booking: ${pinnedName} — tap to change`} style={{cursor:"pointer",display:"inline-flex",alignItems:"center",gap:2,fontSize:10.5,padding:"2px 7px",borderRadius:4,background:"rgba(16,185,129,0.15)",color:"#059669",fontWeight:700,maxWidth:120,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{pinnedName}</span>;
                        })()}
                        {showCosts&&rc&&(rc.cat||"").toLowerCase()==="florals"&&floralRatio>0&&<span style={{fontSize:10,padding:"2px 6px",borderRadius:3,background:"rgba(0,0,0,0.05)",color:"#888",fontWeight:700}}>{"🌸"} {100-floralRatio}% real</span>}
                        {isTrussSqft&&priceInfo.area>0&&<span style={{fontSize:11,padding:"2px 7px",borderRadius:3,background:"rgba(59,130,246,0.12)",color:"#3B82F6",fontWeight:600}}>{priceInfo.area} sqft</span>}
                        {/* FOC (free of cost) — an element left at the venue from a previous event: billed
                            nothing (guest or internal), no manpower/transport/paint/floral cost, no reuse
                            credit for a different function, and never blocked in the `blocks` ledger — see
                            lib/studio/foc.js. A plain boolean (no zone-level default to override, unlike
                            Repeat), so it just toggles. Deletes the key rather than writing foc:false, so
                            isFoc(el) stays the only test anywhere this is read. Sits immediately before the
                            Repeat chip, pinned top-right together (marginLeft:auto moved here from Repeat). */}
                        <span onClick={e => { e.stopPropagation(); const elems = [...(zoneElements[k] || [])]; const was = isFoc(elems[idx]); if (was) { const { foc: _f, focAt: _a, focBy: _b, ...rest } = elems[idx]; elems[idx] = rest; } else { elems[idx] = { ...elems[idx], foc: true, focAt: todayStr(), focBy: authUser?.name || "" }; } setZoneElements(p => ({ ...p, [k]: elems })); }}
                          title={isFoc(el)
                            ? "FOC — free, not blocked, left at venue. Click to bill it normally again."
                            : "Mark FOC (free of cost) — guest isn't billed, no cost/manpower/transport is counted, and the item is NOT blocked: it's already at the venue from an earlier event and stays there."}
                          style={{marginLeft:"auto",display:"inline-flex",alignItems:"center",justifyContent:"center",width:18,height:18,borderRadius:6,flexShrink:0,cursor:"pointer",color:isFoc(el)?"#7C3AED":textS,background:isFoc(el)?"#7C3AED18":"transparent",border:isFoc(el)?"1px solid #7C3AED66":"1px solid transparent",opacity:isFoc(el)?1:0.55}}>
                          <IconGift size={11}/>
                        </span>
                        {/* Per-element Repeat/Fresh override — same ✨Fresh/♻️Repeat convention as the
                            section header's own chip (isRepeatCat/toggleRepeatCat above), but scoped
                            to just this one element instead of the whole "Elements" section. Cycles
                            undefined (follow the zone/section default, shown dim with no ring) → true
                            (manually Repeat, filled + ringed) → false (manually Fresh, ringed) → back
                            to undefined. Read by repeatAdjustedLineCost (el.repeatOverride) and Deal
                            Check's own zoneIsRepeat (via the card key's element index), so whichever
                            way a salesperson sets it here is what actually gets billed everywhere.
                            Dimmed while FOC is on — Repeat has no effect on a FOC'd element (FOC wins,
                            short-circuits before any repeat discount logic runs) — but stays clickable so
                            its value is preserved and comes back the moment FOC is turned off. */}
                        {(() => {
                          const _repResolved = typeof el.repeatOverride === "boolean" ? el.repeatOverride : repeatCatFor(zoneConfig[k], "elements");
                          const _repManual = typeof el.repeatOverride === "boolean";
                          return (
                            <span onClick={e => { e.stopPropagation(); const elems = [...(zoneElements[k] || [])]; const cur = elems[idx].repeatOverride; const next = cur === undefined ? true : cur === true ? false : undefined; if (next === true && repeatBlocked()) return; elems[idx] = { ...elems[idx], repeatOverride: next }; setZoneElements(p => ({ ...p, [k]: elems })); }}
                              title={isFoc(el) ? `No effect while FOC — ${_repResolved ? "Repeat (discounted)" : "Fresh (full price)"}` : _repManual
                                ? `Manually set: ${_repResolved ? "Repeat (discounted)" : "Fresh (full price)"} for just this element. Click to ${_repResolved ? "set Fresh" : "follow the zone default"}.`
                                : `Following the zone/section default: ${_repResolved ? "Repeat (discounted)" : "Fresh (full price)"}. Click to override for just this element.`}
                              style={{display:"inline-flex",alignItems:"center",justifyContent:"center",width:18,height:18,borderRadius:6,flexShrink:0,cursor:"pointer",color:_repResolved?"#059669":textS,background:_repResolved?"#05966918":"transparent",border:_repManual?`1px solid ${_repResolved?"#059669":textS}66`:"1px solid transparent",opacity:isFoc(el)?0.3:(_repManual?1:0.55)}}>
                              {_repResolved ? <IconRepeat size={11}/> : <IconSparkle size={11}/>}
                            </span>
                          );
                        })()}
                      </div>
                      <div style={{display:"flex",alignItems:"center",gap:4,marginTop:2,flexWrap:"wrap"}}>
                        {/* Overlays and cushion covers can name up to four designs in order of preference; Planning decides which one is used from what is
                            free on the day. Priced and held as the 1st choice, exactly like a plain element. */}
                        {!isKit&&(()=>{
                          const open=choiceOpenerFor(k,idx,el,rc,invItem,qtyUnit);
                          const ch=elementChoices(el);
                          if(!open) return null;
                          // fewer than two designs: no preference named yet - say so in red; tapping it opens the same picker as the stock icon above
                          if(ch.length<2) return <span onClick={open} role="button" tabIndex={0} title={`No alternative designs named - tap to pick ${ELEMENT_PREF_MAX} in order of preference. Planning decides which one is used.`} style={{display:"inline-flex",alignItems:"center",gap:5,fontSize:11,fontWeight:700,color:"#EF4444",background:"rgba(239,68,68,0.08)",border:"1px solid rgba(239,68,68,0.35)",borderRadius:6,padding:"2px 8px",cursor:"pointer"}}>● Not selected preference</span>;
                          return <span onClick={open} role="button" tabIndex={0} title="Choices in order — Planning decides which one is used. Tap to change." style={{display:"flex",flexDirection:"column",gap:5,flexBasis:"100%",width:"100%",marginTop:3,cursor:"pointer"}}>
                                {ch.length<ELEMENT_PREF_MAX&&<span style={{fontSize:10.5,fontWeight:600,color:"#EF4444"}}>● {ch.length} of {ELEMENT_PREF_MAX} picked — pick all {ELEMENT_PREF_MAX}</span>}
                                {ch.map((c,i)=><span key={c.id} title={`${ELEMENT_PREF_LABELS[i]}: ${c.name}`} style={{display:"flex",alignItems:"center",gap:8,minWidth:0,fontSize:12.5,padding:"5px 10px",borderRadius:8,border:`1px solid ${i===0?"#059669":border}`,background:i===0?"rgba(5,150,105,0.07)":"transparent",color:i===0?"#059669":textP,fontWeight:i===0?700:500}}>
                                  <b style={{flexShrink:0,width:18,height:18,borderRadius:9,background:i===0?"#059669":"rgba(0,0,0,0.08)",color:i===0?"#fff":textS,fontSize:10.5,display:"inline-flex",alignItems:"center",justifyContent:"center"}}>{i+1}</b>
                                  {(()=>{const it=(imsInventory||[]).find(x=>x.id===c.id);const ph=it?(it.img||(Array.isArray(it.photoUrls)&&it.photoUrls[0])||""):"";
                                    return ph?<img src={thumbUrl(ph,64)} loading="lazy" decoding="async" alt="" style={{width:32,height:32,borderRadius:6,objectFit:"cover",flexShrink:0}}/>
                                      :<span style={{width:32,height:32,borderRadius:6,flexShrink:0,background:isDark?"rgba(255,255,255,0.06)":"rgba(0,0,0,0.05)",display:"inline-flex",alignItems:"center",justifyContent:"center"}}><IconBox size={14}/></span>;})()}
                                  <span style={{flex:1,minWidth:0,overflowWrap:"anywhere",lineHeight:1.3}}>{c.name}</span></span>)}
                              </span>;
                        })()}
                        {!!el.flowerPick&&<button type="button" onClick={()=>{setFlowerPickQ("");setFlowerPicker({k,idx});}} title="Pick a different flower for this card"
                          style={{display:"inline-flex",alignItems:"center",gap:4,fontSize:11,fontWeight:600,padding:"2px 8px",borderRadius:6,border:"1px solid rgba(219,39,119,0.4)",background:"transparent",color:"#DB2777",cursor:"pointer",fontFamily:"inherit"}}>🌸 Change flower</button>}
                        {!!el.mandiId&&(()=>{
                          const mandiCat=liveMandiCatalogue;
                          const parent=mandiCat.find(m=>m.id===el.mandiId);
                          const variants=Array.isArray(parent?.colorVariants)?parent.colorVariants:[];
                          if(!variants.length) return null;
                          const cur=variants.find(v=>v.variantId===el.mandiVariantId);
                          return <button onClick={()=>setMandiVariantPicker({k,idx,mandiId:el.mandiId})} title="Which variant of this flower is being used"
                            style={{display:"flex",alignItems:"center",gap:5,fontSize:11,padding:"2px 8px 2px 2px",borderRadius:6,border:`1px solid ${el.mandiVariantId?border:"#F59E0B"}`,background:cardBg,color:textP,cursor:"pointer"}}>
                            {cur?.photoUrl
                              ? <img src={thumbUrl(cur.photoUrl, 18)} loading="lazy" decoding="async" alt="" style={{width:18,height:18,borderRadius:4,objectFit:"cover"}}/>
                              : <span style={{width:18,height:18,borderRadius:4,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:10}}>🌸</span>}
                            <span>{cur?.name||"Choose variant…"}</span>
                          </button>;
                        })()}
                        {/* pieces in one unit of a mandi flower (IMS Mandi "Pcs/Unit"), and in this card's qty - owner ask 2026-11-18 */}
                        {!!el.mandiId&&(()=>{
                          const parent=(liveMandiCatalogue).find(m=>m.id===el.mandiId);
                          const per=Number(parent?.gattharSize)||0;
                          const u=parent?.unit||el.unit||"";
                          if(!(per>0)||u==="piece") return null;
                          const q=Number(el.qty)||0;
                          return <span title={`IMS Mandi: 1 ${u} = ${per} pieces`} style={{fontSize:11,fontWeight:600,color:textS,padding:"2px 8px",borderRadius:6,border:`1px solid ${border}`,whiteSpace:"nowrap"}}>
                            1 {u} = {per} pcs{q>0&&q!==1?` · ${Math.round(q*per).toLocaleString("en-IN")} pcs`:""}
                          </span>;
                        })()}
                        {hasSizes&&!priceInfo.isFloralBlend&&["S","M","B"].map(s=><button key={s} onClick={()=>{const elems=[...(zoneElements[k]||[])];elems[idx]={...elems[idx],size:s};setZoneElements(p=>({...p,[k]:elems}));}} style={{padding:"1px 6px",borderRadius:4,border:"none",fontSize:11,fontWeight:(el.size||"M")===s?700:400,cursor:"pointer",background:(el.size||"M")===s?"rgba(0,0,0,0.06)":"transparent",color:(el.size||"M")===s?"#666":textS}}>{s}</button>)}
                        {priceInfo.isFloralBlend&&priceInfo.patternSMB&&["S","M","B"].map(s=>{
                          const sImg = sizeImgFor(s);
                          const sKey = `${k}:${idx}:sz:${s}`;
                          return (
                          <div key={s} style={{position:"relative",display:"inline-flex"}}
                            onMouseEnter={sImg?(e)=>{
                              const r=e.currentTarget.getBoundingClientRect();
                              const POP=164;
                              const openUp=window.innerHeight-r.bottom<POP+8 && r.top>POP+8;
                              setElThumbHover({key:sKey,openUp,top:openUp?undefined:r.bottom+4,bottom:openUp?window.innerHeight-r.top+4:undefined,left:Math.min(r.left,window.innerWidth-168)});
                            }:undefined}
                            onMouseLeave={sImg?()=>setElThumbHover(null):undefined}>
                            <button onClick={()=>{const elems=[...(zoneElements[k]||[])];elems[idx]={...elems[idx],size:s};setZoneElements(p=>({...p,[k]:elems}));}} style={{padding:"1px 6px",borderRadius:4,border:"none",fontSize:11,fontWeight:(el.size||"B")===s?700:400,cursor:"pointer",background:(el.size||"B")===s?"rgba(0,0,0,0.06)":"transparent",color:(el.size||"B")===s?"#666":textS}}>{s}</button>
                            {/* Portal to <body> — same .el-row hover-transform gotcha as the card's own thumb above. */}
                            {elThumbHover?.key===sKey && sImg && createPortal(
                              <div style={{position:"fixed",top:elThumbHover.top,bottom:elThumbHover.bottom,left:elThumbHover.left,zIndex:10000,width:160,height:160,borderRadius:8,overflow:"hidden",border:`2px solid ${border}`,boxShadow:"0 8px 24px rgba(0,0,0,0.4)",pointerEvents:"none"}}>
                                <img src={thumbUrl(sImg,160)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>
                              </div>,
                              document.body
                            )}
                          </div>
                          );
                        })}
                        {hasSizes&&!priceInfo.isFloralBlend&&<button onClick={()=>{const elems=[...(zoneElements[k]||[])];const used=new Set(elems.filter(e=>e.name===el.name).map(e=>e.size||"M"));const ns=["B","M","S"].find(s=>!used.has(s))||"B";elems.splice(idx+1,0,applyQty(k,{...el,size:ns},1));setZoneElements(p=>({...p,[k]:elems}));}} title="Split into another size (e.g. 3 Big + 2 Small)" style={{padding:"1px 6px",borderRadius:4,border:`1px dashed ${border}`,fontSize:11,fontWeight:600,cursor:"pointer",background:"transparent",color:accent}}>＋ size</button>}
                        {/* no Ratio / % where it changes nothing (owner call 2026-12-06), and no label in its place: an inventory item of an "Art" sub-category (always 100% artificial), or a recipe made only of inventory pieces / real-only flowers (patternRatioInfo) */}{priceInfo.isFloralBlend&&!priceInfo.floralLocked&&<span style={{display:"flex",alignItems:"center",gap:3,fontSize:11,fontWeight:700}}>{"🌸"}<button onClick={()=>{const elems=[...(zoneElements[k]||[])];elems[idx]={...elems[idx],realPct:typeof el.realPct==="number"?undefined:100};setZoneElements(p=>({...p,[k]:elems}));}} title={typeof el.realPct==="number"?"Priced at "+el.realPct+"% of the recipe's Studio rate — tap to go back to this sub-category's default ratio":"Using this sub-category's default real/artificial ratio — tap to price at 100% of the recipe's Studio rate"} style={floralPill(typeof el.realPct==="number")}>{typeof el.realPct==="number"?`${el.realPct}%`:"Ratio"}</button><input type="number" min="0" max="100" value={el.realPct??""} placeholder={String(priceInfo.realPct??"")} onChange={e=>{const v=e.target.value;const elems=[...(zoneElements[k]||[])];elems[idx]={...elems[idx],realPct:v===""?undefined:Math.max(0,Math.min(100,parseFloat(v)||0))};setZoneElements(p=>({...p,[k]:elems}));}} title="Manually set the exact % real — overrides Ratio/100%" style={{width:44,padding:"2px 6px",borderRadius:6,border:`1px solid ${border}`,background:cardBg,color:textP,fontSize:11,textAlign:"center"}} /></span>}
                        {/* Artificial flowers short in stock (owner ask 2026-12-11): the share of this element's artificial part the stock
                            cannot cover is bought and billed as real flowers (lib/studio/floralStockBilling.js) */}
                        {/* just the warning, in red (owner ask 2026-12-11) */}
                        {(()=>{const si=stockShareInfo?stockShareInfo(el,k,idx):null;if(!si||!(si.share>0))return null;
                          return <div role="note" style={{flexBasis:"100%",fontSize:11,lineHeight:1.4,fontWeight:600,color:isDark?"#F87171":"#DC2626",marginTop:2}}>⚠ Artificial flower stock is short</div>;})()}
                        {/* §23 Phase 2.9 → Paint Allocation Ops (05 Jun 2026) — item-level paintability */}
                        {(()=>{
                          // New rule: paintable iff sub-category has ≥1 IMS item with paintCost > 0
                          // Falls back to PAINT_TOKENS keyword match when IMS inventory not loaded
                          const imsInv = dealCheckData?.inventory?.length ? dealCheckData.inventory : (imsInventory || []);
                          // Look up baseColour from IMS inventory (via dealCheckData if available)
                          const invItem = el.invId ? imsInv.find(i => i.id === el.invId) : imsInv.find(i => i.name === el.name);
                          // An element added from Inventory (el.invId — the normal path today) prices
                          // with no rate-card row, so rc is null and keying this on rc.sub hid the pill
                          // for every such item, paint cost or not. Its own Inventory sub-category is
                          // the one to test; rc's is only for an element still priced off the rate card.
                          const pSub = rc?.sub || invItem?.subCat || invItem?.subcategory || "";
                          const pCat = rc?.cat || invItem?.cat || invItem?.category || "";
                          const subcatCheck = pSub ? isSubcatPaintable(pSub, imsInv) : (imsInv.length ? false : null);
                          let isPaintable;
                          if (subcatCheck === null) {
                            // IMS not loaded — fall back to keyword match
                            const _cat = String(pCat).toLowerCase();
                            const _sub = String(pSub).toLowerCase();
                            isPaintable = (_cat || _sub) && PAINT_TOKENS_FALLBACK.some(tok => _cat.includes(tok) || _sub.includes(tok));
                          } else {
                            // The item itself marked paintable with a repaint cost counts even when
                            // nothing else in its sub-category is.
                            isPaintable = subcatCheck || Number(invItem?.paintCost || 0) > 0;
                          }
                          // An item's own "Paintable" checkbox (IMS Inventory → edit item), when
                          // explicitly unchecked, overrides a true sub-category-wide check above — a
                          // sub-category can mix paintable and non-paintable items (e.g. a fibre vs.
                          // plastic variant of "the same" pot), and the pill is about THIS element's
                          // actual assigned item, not whether anything else in its subcat takes paint.
                          // Since 2026-10-31 an inventory item is paintable ONLY when its checkbox is ticked - unset counts
                          // as OFF, the same as IMS shows it (department heads turn it on item by item).
                          if (invItem && invItem.paintable !== true) isPaintable = false;
                          if (!isPaintable) return null;
                          const baseColour = invItem?.baseColour || "Ivory";
                          // §23 Phase 2.9d — multi-colour allocation aware
                          const allocs = normalizePaintAllocation(el, baseColour);
                          const isOverridden = allocs.length > 0;
                          const label = paintPillLabel(el, baseColour);
                          // Swatch colour: if 1 alloc, show that. If 2+, show first 2 split chip.
                          const firstColour = allocs[0]?.colour || baseColour;
                          const secondColour = allocs[1]?.colour;
                          const cObj1 = imsColourCatalogue.find(c => c.name === firstColour);
                          const cObj2 = secondColour ? imsColourCatalogue.find(c => c.name === secondColour) : null;
                          return (
                            <button onClick={()=>setPaintPickerTarget({zoneKey:k, elIdx:idx})}
                              title="Tap to allocate paint colours"
                              style={{
                                display:"flex",
                                alignItems:"center",
                                gap:4,
                                padding:"3px 8px 3px 6px",
                                borderRadius:6,
                                border: isOverridden ? "1.5px solid #EC4899" : `1.5px dashed ${isDark?"rgba(255,255,255,0.25)":"rgba(124,58,237,0.4)"}`,
                                background: isOverridden ? "rgba(236,72,153,0.10)" : (isDark?"rgba(124,58,237,0.08)":"rgba(124,58,237,0.05)"),
                                cursor:"pointer",
                                fontSize:11.5,
                                fontWeight:isOverridden?700:600,
                                color: isOverridden ? "#EC4899" : (isDark?"#C4B5FD":"#7c3aed")
                              }}>
                              <IconPalette size={12}/>
                              {/* Split-chip swatch when 2+ colours */}
                              {cObj2 ? (
                                <span style={{display:"inline-flex",width:14,height:10,borderRadius:2,overflow:"hidden",border:"1px solid rgba(0,0,0,0.15)"}}>
                                  <span style={{width:7,background:cObj1?.hex||"#F5F0E1"}} />
                                  <span style={{width:7,background:cObj2?.hex||"#ccc"}} />
                                </span>
                              ) : (
                                <span style={{width:10,height:10,borderRadius:2,border:"1px solid rgba(0,0,0,0.15)",background:cObj1?.hex||"#F5F0E1"}} />
                              )}
                              <span>{label}</span>
                              {/* What the repaint adds to the bill - the same paintFor the zone total and Summary use, so the
                                  card says where the extra in the total comes from (the line price beside it is rental only). */}
                              {isOverridden && showCosts && (()=>{ const pc = paintFor ? paintFor(el, rc) : 0; return pc > 0 ? <span style={{fontWeight:700,whiteSpace:"nowrap"}}>· +{fmt(pc)}</span> : null; })()}
                              {isOverridden && <span style={{fontSize:10.5,padding:"1px 6px",borderRadius:3,background:"#EC4899",color:"#fff",fontWeight:700,marginLeft:2}}><IconPencil size={10}/></span>}
                            </button>
                          );
                        })()}
                      </div>
                    </div>
                    <div style={{display:"flex",alignItems:"center",gap:10}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"flex-end",gap:6}}>
                      {isTrussSqft ? (
                        <div style={{fontSize:12,fontWeight:600,color:textS,padding:"3px 8px",borderRadius:6,background:isDark?"rgba(59,130,246,0.08)":"rgba(59,130,246,0.06)",minWidth:64,textAlign:"center"}}>{priceInfo.area>0?`× ${priceInfo.area} sqft`:"× — sqft"}</div>
                      ) : (
                        <>
                          <button onClick={()=>{
                            const nextQty = Math.max(0,(el.qty||0)-1);
                            // §23 Phase 2.9d — block qty reduction below paint allocation total
                            const invItem = el.invId ? (dealCheckData?.inventory || []).find(i => i.id === el.invId) : (dealCheckData?.inventory || []).find(i => i.name === el.name);
                            const baseColour = invItem?.baseColour || "Ivory";
                            const allocs = normalizePaintAllocation(el, baseColour);
                            const allocTotal = allocs.reduce((s,a) => s + a.qty, 0);
                            if (allocTotal > 0 && nextQty < allocTotal) {
                              showMsg(`Can't go below ${allocTotal} - a paint split is set. Change it in the paint picker`, "red");
                              return;
                            }
                            // ── DECREMENT FROM THE COMMITTED QTY, NOT THE RENDERED ONE ── (BUG-16)
                            // `elems` above is a copy of this render's zoneElements[k], so writing it
                            // back through the updater discards anything committed since — two quick
                            // clicks both start from the same displayed qty and the second undoes the
                            // first, so the number and its price appear to bounce instead of stepping.
                            // The read has to happen inside the updater, against `p`.
                            setZoneElements(p=>{
                              const cur=[...(p[k]||[])];
                              if(!cur[idx]) return p;
                              const q=Math.max(0,qtyWhole?Math.ceil((cur[idx].qty||0))-1:(cur[idx].qty||0)-1);
                              if(allocTotal>0&&q<allocTotal) return p;   // same guard, re-checked against committed qty
                              cur[idx]=applyQty(k,cur[idx],q);
                              return {...p,[k]:cur};
                            });
                          }} style={{width:26,height:26,borderRadius:6,border:`1px solid ${border}`,background:cardBg,cursor:"pointer",fontSize:14,fontWeight:600,color:textS,display:"flex",alignItems:"center",justifyContent:"center"}}>{"−"}</button>
                          <NumField min={0} allowDecimal={!qtyWhole} commitOn="blur" value={el.qty||0} onCommit={nextQtyRaw=>{
                            const nextQtyTyped = quantityForUnit(qtyUnit, nextQtyRaw);
                            // A quantity can't be taken past what stock can cover on this date — same ceiling as the
                            // + button. Typing more lands on that ceiling and the card is tagged short (wantedQty);
                            // a row already ABOVE the ceiling (saved before) refuses a bigger number; reducing is fine.
                            const ceil = applyQtyCeiling({ typed: nextQtyTyped, current: el.qty||0, cap: stockCap });
                            if (ceil.refused) { showMsg(stockCapMsg, "red"); return; }
                            if (ceil.clamped) showMsg(stockCap>0?`Only ${stockCap} available for this date — set to ${stockCap}.`:stockCapMsg, "red");
                            const nextQty = ceil.qty;
                            const wantedQty = ceil.wantedQty;
                            // §23 Phase 2.9d — same guard for direct typing
                            const invItem = el.invId ? (dealCheckData?.inventory || []).find(i => i.id === el.invId) : (dealCheckData?.inventory || []).find(i => i.name === el.name);
                            const baseColour = invItem?.baseColour || "Ivory";
                            const allocs = normalizePaintAllocation(el, baseColour);
                            const allocTotal = allocs.reduce((s,a) => s + a.qty, 0);
                            if (allocTotal > 0 && nextQty < allocTotal) {
                              showMsg(`Can't go below ${allocTotal} - a paint split is set. Change it in the paint picker`, "red");
                              return;
                            }
                            // Typed qty is absolute, so the value itself is safe — but the ARRAY still
                            // has to come from `p`, or this write reverts every other element edited
                            // since this render (BUG-16).
                            setZoneElements(p=>{
                              const cur=[...(p[k]||[])];
                              if(!cur[idx]) return p;
                              cur[idx]=applyQty(k,cur[idx],nextQty,wantedQty);
                              return {...p,[k]:cur};
                            });
                          }} onFocus={e=>e.target.select()} style={{width:46,padding:"3px 4px",borderRadius:6,border:`1px solid ${border}`,background:cardBg,color:(el.qty||0)>0?textP:textS,fontSize:14,fontWeight:700,textAlign:"center",outline:"none",fontFamily:"inherit",MozAppearance:"textfield"}}/>
                          <button disabled={atStockCap} title={atStockCap?(stockCapMsg+(priceInfo.shortWhy?`\n\n${priceInfo.shortWhy}`:"")):undefined} onClick={()=>{
                            if (atStockCap) return;
                            // Increment off the committed qty — see the − button's comment (BUG-16).
                            setZoneElements(p=>{
                              const cur=[...(p[k]||[])];
                              if(!cur[idx]) return p;
                              cur[idx]=applyQty(k,cur[idx],qtyWhole?Math.floor(cur[idx].qty||0)+1:(cur[idx].qty||0)+1);
                              return {...p,[k]:cur};
                            });
                          }} style={{width:26,height:26,borderRadius:6,border:`1px solid ${border}`,background:cardBg,cursor:(atStockCap?"not-allowed":"pointer"),fontSize:14,fontWeight:600,color:textS,opacity:atStockCap?0.4:1,display:"flex",alignItems:"center",justifyContent:"center"}}>+</button>
                        </>
                      )}
                      </div>
                      {showCosts?<div style={{fontSize:13,fontWeight:600,color:el.swappedFrom&&lineTotal>0?"#F97316":lineTotal>0?textP:textS,textAlign:"left",whiteSpace:"nowrap"}}>{lineTotal>0?fmt(lineTotal):"—"}</div>:<span/>}
                      <span onClick={()=>{const elems=(zoneElements[k]||[]).filter((_,i)=>i!==idx);setZoneElements(p=>({...p,[k]:elems}));}} style={{marginLeft:"auto",cursor:"pointer",color:"#E11D48",fontWeight:700,fontSize:12.5}}>×</span>
                    </div>
                    </div>
                    {isTrussSqft&&priceInfo.warning&&<div style={{fontSize:11.5,color:"#F59E0B",marginTop:4,padding:"4px 6px",borderRadius:4,background:"rgba(245,158,11,0.08)"}}>{priceInfo.warning}</div>}
                    {/* anchor for Exchange Kit's "✎ Customise" - it scrolls here */}
                    {isKit&&<span id={`kit-ed-${k}-${idx}`} aria-hidden="true" style={{display:"block",scrollMarginTop:96}}/>}
                    {isKit&&<KitComponentsEditor
                      item={invItem}
                      overrides={el.kitOverrides}
                      // Each part ♻ Repeat / ✨ Fresh on its own (owner ask 2026-12-18) - el.kitPartRepeat { itemId: bool }; a part with no
                      // entry follows the kit. Priced by repeatAdjustedLineCost (kitPartRepeatSplit) and loaded by IMS per part (atVenue).
                      partRepeat={el.kitPartRepeat}
                      kitRepeat={typeof el.repeatOverride==="boolean"?el.repeatOverride:repeatCatFor(zoneConfig[k],"elements")}
                      partRepeatMuted={isFoc(el)}
                      onTogglePartRepeat={(itemId)=>{const elems=[...(zoneElements[k]||[])];const cur=elems[idx];if(!cur)return;const kr=typeof cur.repeatOverride==="boolean"?cur.repeatOverride:repeatCatFor(zoneConfig[k],"elements");const map={...(cur.kitPartRepeat||{})};if(typeof map[itemId]==="boolean")delete map[itemId];else{if(!kr&&repeatBlocked())return;map[itemId]=!kr;}const {kitPartRepeat:_old,...rest}=cur;elems[idx]=Object.keys(map).length?{...rest,kitPartRepeat:map}:rest;setZoneElements(p=>({...p,[k]:elems}));}}
                      onChange={(next)=>{const elems=[...(zoneElements[k]||[])];elems[idx]=markKitCustom(withKitPartRepeatRemapped({...elems[idx],kitOverrides:next},elems[idx].kitOverrides??invItem?.subItems,next??invItem?.subItems));setZoneElements(p=>({...p,[k]:elems}));
                        // Deal Check keeps its own copy of this kit's parts (dcKitEdits), seeded from
                        // Build only once, at its first Generate. It is what goes to IMS (Dept Ops'
                        // kit parts, the PDF's parts list) and what Deal Check writes BACK into Build —
                        // so a part swapped here afterwards (Golden pot → Orange pot) never reached the
                        // dept head, and could be undone the next time Deal Check opened. The edit is
                        // copied across the moment it is made; a reset (undefined) clears it to null,
                        // Deal Check's "back to the kit's default" marker.
                        if(setDcKitEdits&&buildElCardKey&&el.invId){const ck=buildElCardKey(k,el.name||"",idx);const fi=activeFnIdx||0;setDcKitEdits(prev=>({...prev,[fi]:{...(prev?.[fi]||{}),[ck]:Array.isArray(next)?next:null}}));persistDcKitEditsNow?.(fi,ck,next);}}}
                      imsInventory={imsInventory}
                      // Deleted-catalogue snapshot (migration 059) — a kit part/recipe add-on since
                      // deleted from IMS still shows its real last-known name + rate, with a chip.
                      deletedCatalogue={deletedCatalogue}
                      // sharedFloralSettings (StudioApp.jsx), not the raw dealCheckData||studioFloralData
                      // fallback — that older pattern prefers dealCheckData the instant Deal Check has
                      // ever been opened once, freezing the kit's recipe/markup data on that one-time
                      // snapshot for the rest of the session instead of following studioFloralData's own
                      // live realtime updates. Same "no Deal-Check-gated pricing" fix already applied
                      // everywhere else in StudioApp.jsx — this call site was the one place in
                      // StudioBuild.jsx still doing it the old way.
                      flowerPatterns={sharedFloralSettings.flowerPatterns||recipeOnlyPatterns}
                      qtyMultiplier={el.qty||1}
                      dealAwareness={{getRemaining:(itemId)=>remainingForItem(itemId,k,idx)}}
                      shortParts={kitShort}
                      // A kit part is RENTED: the kit prices a swapped-in part at its rental (priceForInvItem),
                      // so the picker shows that same guest-facing rate (its default mode). It used to pass
                      // priceMode "cost" with the custom-item picker's wording, so a part renting at ₹70 was
                      // listed at its ₹500 purchase cost — a figure the kit never charges.
                      onCheckChoices={(cItem,part,onSave,o)=>{
                        const ch=partChoices(part);
                        const noun=/cover/i.test(cItem.name||"")?"cushion cover":"overlay";
                        openAvailModal(null,null,{invId:cItem.id,name:cItem.name},null,null,{unitLabel:qtyUnit,hidePrice:true,
                          pickHint:"The 1st choice is the one priced; Planning decides which is used from what is free on the day",
                          multi:{max:ELEMENT_PREF_MAX,need:Number(o?.need)||0,current:ch.length?ch.map(c=>c.id):[part.itemId],noun,needNoun:"part",noReuse:true,designsOnly:true,
                            onSave:(picks)=>onSave(picks),
                            // Save to all (owner ask 2027-01-01, Anmol): the same choices on this kind of part in every kit of this function
                            // (switched-on zones) - each keeps its own qty. Not offered inside a kit within a kit (o.nested): only a kit's own parts change.
                            onSaveAll:o?.nested?null:((picks)=>{
                              const kind=choiceKind(cItem);
                              const zoneKeys=Object.keys(zoneElements||{}).filter(z=>enabledEls[z]);
                              if(!zoneKeys.includes(k))zoneKeys.push(k);
                              const r=applyPartChoicesToAll(zoneElements,zoneKeys,picks,imsInventory,kind);
                              if(!r.kits.length)return;
                              setZoneElements(p=>applyPartChoicesToAll(p,zoneKeys,picks,imsInventory,kind).next);
                              // Deal Check's copy of each kit's parts, as a single part edit does (onChange above) - one save for all of them.
                              if(setDcKitEdits&&buildElCardKey){const fi=activeFnIdx||0;const rows=r.kits.map(x=>[buildElCardKey(x.k,x.el.name||"",x.idx),x.parts]);
                                setDcKitEdits(prev=>({...prev,[fi]:{...(prev?.[fi]||{}),...Object.fromEntries(rows)}}));persistDcKitEditsNow?.(fi,rows);}
                              showMsg?.(`✓ Same choices on ${r.count} ${noun}${r.count===1?"":"s"} in ${r.kits.length} kit${r.kits.length===1?"":"s"}`,"green");
                            }),
                            saveAllTitle:`Use these choices on every ${noun} inside the kits of this function — each keeps its own qty; stock decides which show short. Loose ${noun}s are not changed.`}});
                      }}
                      // k,idx (not null,null) — this kit's own row, so openAvailModal can tell it's
                      // THIS kit being edited; currentPartId/slotDraw (cItem.id, the real total need
                      // just computed above) tell it which ONE component is actually changing, so it
                      // counts every OTHER part's own continuing draw as real demand and only adds
                      // this one slot's qty back for its own current item's candidate card — not the
                      // whole kit's usage, which would wrongly ignore a sibling part's demand on the
                      // very candidate being picked (round 3 regression review, 2026-11-15, finding
                      // F1 — the previous whole-kit exclusion showed a candidate green that a sibling
                      // component's own demand made short the instant it was picked). need/strictAvail
                      // opt into the real free-vs-need comparison now that both the exclusion and the
                      // real total (not qtyEach's per-kit figure) are correct.
                      onCheckAvailability={(cItem,onPick,opts)=>openAvailModal(k,idx,{invId:cItem.id,name:cItem.name},null,onPick,{pickHint:"Pick the item to use for this part of the kit — shown at its rental price.",splitQty:opts?.splitQty,need:opts?.need,currentPartId:cItem.id,slotDraw:opts?.need,strictAvail:true,onSplit:opts?.onSplit})}
                      rcSubcatFactors={rcSubcatFactors}
                      rcFactorByKey={rcFactorByKey}
                      mandiCatalogue={sharedFloralSettings.mandiCatalogue||[]} studioMarkup={Number(sharedFloralSettings.defaultStudioMarkup)||3} elSize={el.size}
                      floralRatio={floralRatio} rcFloralModeByKey={rcFloralModeByKey} floralSettings={sharedFloralSettings||{}}
                      // The kit's own real, fully-adjusted per-unit rate — same figure the badge next
                      // to its name shows (getElPrice's lineCost/qty, already carrying the guest-price
                      // dial, Category Multipliers, and the Repeat/Fixed-Venue discount). Lets this
                      // breakdown's own raw total scale onto it instead of showing a second, discount-
                      // blind number that never matched — see KitComponentsEditor's own `scale` comment.
                      targetUnitPrice={_effUp}
                      textP={textP} textS={textS} border={border} cardBg={cardBg} accent={accent} isDark={isDark} fmt={fmt}
                    />}
                    {/* the cloth this kit takes from Fabric Stock (IMS kit editor) - the salesperson picks its colour here */}
                    {invItem&&!isFoc(el)&&<KitFabricPicker el={el} inventory={imsInventory} fabricInv={structRates?.trussInv}
                      defaultColour={kitDefaultColour(activeFnIdx===0?(clientPalette||""):(extraFunctions[activeFnIdx-1]?.palette||""),imsPaletteCatalogue,structRates?.trussInv?.lizaStock)}
                      onPick={(pi,pick)=>setZoneElements(p=>{const cur=[...(p[k]||[])];if(!cur[idx])return p;const e=cur[idx];cur[idx]={...e,...(pick.kind?{kitFabricKind:{...(e.kitFabricKind||{}),[pi]:pick.kind}}:{}),kitFabricColour:{...(e.kitFabricColour||{}),[pi]:pick.colour||""}};return {...p,[k]:cur};})}
                      border={border} textP={textP} textS={textS} accent={accent} isDark={isDark}/>}
                  </div>);
                });
                })()}
              </div>
                {(zoneElements[k]||[]).length>0&&showCosts&&<div style={{display:"flex",justifyContent:"flex-end",padding:"8px 0 0",fontWeight:700,color:textP}}>{fmt(calcElsCost(zoneElements[k],true,zoneConfig[k],{checkAvailability:true, crossFnReusePool: crossFnPool(), zoneKey: k},aVenue))}</div>}
              </div>}
            </div>
          ) : (
            <div style={{background:isDark?"rgba(255,255,255,0.03)":"#FAFAFB",border:`1px dashed ${border}`,borderRadius:10,padding:"10px 14px",marginBottom:10}}>
              <div style={{fontSize:12.5,fontWeight:600,color:textP,display:"flex",alignItems:"center",gap:7}}><IconCamera size={12}/>Select a photo above to load element pricing</div>
              <div style={{fontSize:11.5,color:textS,marginTop:3,lineHeight:1.4}}>Pick a library photo with an element card — items, quantities, and Rate Card pricing will load automatically</div>
            </div>
          ))}</PanelSlot>

          {/* Print — a print job (Flex/Vinyl/Sunboard etc.). Stored on zoneConfig[k].prints so it
              free-rides every existing zoneConfig save/load/copy path without needing its own
              persistence plumbing (mirrors Library's ManageLibrary.jsx). Linking a print row to an
              inventory element is optional, not required — a print isn't always for something
              already in Inventory (e.g. a custom banner/backdrop graphic). */}
          <PanelSlot open={showCosts&&!isCollapsed(k)&&zoneSection[k]==="print"}>{showCosts&&!isCollapsed(k)&&zoneSection[k]==="print"&&<div className="ui-reveal-soft" style={{background:isDark?"#12121F":"#F9F9F6",borderRadius:10,padding:"9px 12px",marginBottom:10,border:`1px solid ${border}`}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
              <div style={{fontSize:11.5,fontWeight:600,color:"#0369A1",display:"flex",alignItems:"center",gap:6}}><IconPrinter size={12}/>Print</div>
              <div style={{display:"flex",gap:6,flexWrap:"wrap",justifyContent:"flex-end"}}>
                {/* Not a print job: a design we already have in IMS (Fabric › Printed Walls), added to this zone as an ordinary
                    element at its own rate — so nothing has to be printed. */}
                <button onClick={()=>setPrintedWallPicker({k})} title="Pick a printed wall design we already have, instead of printing a new one"
                  style={{padding:"4px 10px",borderRadius:8,border:"1px solid #7C3AED",background:"rgba(124,58,237,0.12)",color:"#7C3AED",fontSize:11.5,fontWeight:600,cursor:"pointer"}}>🖼️ Existing Printed Walls</button>
                <button onClick={()=>{
                  const entry={id:"PR"+Date.now()+Math.floor(Math.random()*1000),material:(imsPrintMaterials||[])[0]?.id||"",areaW:0,areaD:0,qty:1,refImageUrl:"",invId:null};
                  setZoneConfig(p=>({...p,[k]:{...(p[k]||{}),prints:[...((p[k]||{}).prints||[]),entry]}}));
                }} style={{padding:"4px 10px",borderRadius:8,border:"1px solid #0EA5E9",background:"rgba(14,165,233,0.14)",color:"#0EA5E9",fontSize:11.5,fontWeight:600,cursor:"pointer"}}>+ Add Print Row</button>
              </div>
            </div>
            {(()=>{
              // The existing printed walls already added to this zone (from "Existing Printed Walls"): shown here, where they
              // were picked, so adding one is visibly done. Each photo opens big, ‹ › walking the zone's other walls.
              const walls=printedWallsOf(k);
              const wallsTotal=walls.reduce((a,w)=>a+(getElPrice(w.el,zoneConfig[k],{checkAvailability:true,zoneKey:k,elIdx:w.idx},aVenue)?.lineCost||0),0);
              if(!walls.length) return null;
              const set=walls.filter(w=>w.it.img||w.it.photoUrls?.[0]).map(w=>({src:w.it.img||w.it.photoUrls[0],name:String(w.it.name).trim(),details:[["Size",itemDimsText(w.it)||"Not set"],["Qty",String(w.el.qty||1)]]}));
              return <div style={{marginBottom:10,padding:"8px 10px",borderRadius:8,background:isDark?"rgba(124,58,237,0.08)":"rgba(124,58,237,0.06)",border:"1px solid rgba(124,58,237,0.3)"}}>
                <div style={{display:"flex",alignItems:"baseline",justifyContent:"space-between",gap:8,marginBottom:6,fontSize:11,fontWeight:700,color:"#7C3AED"}}>
                  <span>🖼️ Existing printed walls in this zone · {walls.length}</span>
                  {showCosts&&wallsTotal>0&&<span style={{fontSize:12,color:textP}}>Total {fmt(wallsTotal)}</span>}
                </div>
                <div style={{display:"flex",flexDirection:"column",gap:6}}>
                  {walls.map(({el,idx,it})=>{
                    const src=it.img||it.photoUrls?.[0];
                    const si=set.findIndex(x=>x.src===src);
                    const lc=getElPrice(el,zoneConfig[k],{checkAvailability:true,zoneKey:k,elIdx:idx},aVenue)?.lineCost||0;
                    return <div key={idx} style={{display:"flex",alignItems:"flex-start",gap:9}}>
                      {src
                        ? <ClickablePhoto src={src} thumbSize={96} alt={it.name} name={String(it.name).trim()} set={set} startIndex={Math.max(0,si)} style={{width:44,height:44,borderRadius:6,objectFit:"cover",flexShrink:0}} details={[["Size",itemDimsText(it)||"Not set"],["Qty",String(el.qty||1)]]}/>
                        : <span style={{width:44,height:44,borderRadius:6,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center",flexShrink:0}}>🖼️</span>}
                      <div style={{flex:1,minWidth:0}}>
                        {/* name ········ price: a dotted leader runs from the end of the name to the price, so each wall reads against its own rate */}
                        <div style={{display:"flex",alignItems:"flex-end",gap:6,lineHeight:"16px"}}>
                          <span style={{fontSize:12,fontWeight:600,color:textP,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",minWidth:0,flex:"0 1 auto"}}>{String(it.name).trim()}</span>
                          {showCosts&&<span aria-hidden="true" style={{flex:"1 1 16px",minWidth:16,height:11,marginBottom:4,borderBottom:`2px dotted ${isDark?"rgba(167,139,250,0.55)":"rgba(124,58,237,0.4)"}`}}/>}
                        </div>
                        <div style={{fontSize:10.5,color:textS,marginTop:2}}>{itemDimsText(it)?`📐 ${itemDimsText(it)}`:"Size not set"}{(el.qty||1)>1?` · × ${el.qty}`:""}</div>
                      </div>
                      {showCosts&&<span style={{fontSize:12,fontWeight:700,lineHeight:"16px",color:lc>0?textP:"#D97706",whiteSpace:"nowrap"}}>{lc>0?fmt(lc):"No rate"}</span>}
                      <span onClick={()=>setZoneElements(p=>({...p,[k]:(p[k]||[]).filter((_,i)=>i!==idx)}))} title="Remove from this zone" style={{cursor:"pointer",color:"#E11D48",fontWeight:700,fontSize:13,lineHeight:"16px"}}>×</span>
                    </div>;
                  })}
                </div>
              </div>;
            })()}
            {(()=>{
              // Opens with one ready-to-edit blank row instead of a "no prints" empty state — purely
              // visual (not written to zoneConfig) until the user actually edits it, so leaving it
              // untouched never persists an empty row.
              const rows=((zoneConfig[k]||{}).prints||[]).length===0
                ? [{id:"__phantom__",material:(imsPrintMaterials||[])[0]?.id||"",areaW:0,areaD:0,qty:1,refImageUrl:"",invId:null}]
                : (zoneConfig[k]||{}).prints;
              return (
              <div style={{display:"flex",flexDirection:"column",gap:8}}>
                {rows.map((p,pi)=>{
                  const isPhantom=p.id==="__phantom__";
                  const invItem=p.invId?(imsInventory||[]).find(i=>i.id===p.invId):null;
                  const thumbSrc=invItem?.img||invItem?.photoUrls?.[0];
                  // imsPrintMaterialsPriced (migration 059) — a since-deleted print material still
                  // resolves its last known rate here instead of a blank/₹0 "not in IMS" read.
                  const mat=(imsPrintMaterialsPriced||[]).find(m=>m.id===p.material);
                  const matDeleted=mat?.catalogueDeleted&&!(imsPrintMaterials||[]).some(m=>m.id===p.material);
                  const sqft=(Number(p.areaW)||0)*(Number(p.areaD)||0);
                  const rate=mat?.ratePerSqft||0;
                  const qty=Math.max(1,Math.round(Number(p.qty)||1));
                  // Raw — stays undiscounted/unscaled on purpose. calcStructCost's own r.print (what
                  // the Print chip and the transport truck-fill classifier, printJobPrice in
                  // truckPrint.js, both key off) is this same raw sqft×rate×qty; smallJob below must
                  // match that classification exactly or a print could cross the SMALL_PRINT_LIMIT
                  // line here but not there.
                  const cost=sqft*rate*qty;
                  // Same Fixed-Venue/Repeat discount + guestPriceMultiplier the Print chip already
                  // takes (calcStructCost's GROUP_KEYS.print, then scaleStruct) — this per-row figure
                  // was reading the raw `cost` straight, so it showed the stale pre-discount/pre-markup
                  // amount next to an already-discounted chip (the same bug as Platform/Carpet).
                  const printDiscPct = structDiscountFor(zoneConfig[k],aVenue)?.print ? 25 : 0;
                  const costShown = guestPriceMultiplier * (printDiscPct > 0 ? Math.round(cost * (1 - printDiscPct / 100)) : cost);
                  // the function's flat transport for small prints is shown on ONE job (the first small one), since it is charged once
                  const smallJob=rate>0&&sqft>0&&Math.round(cost)<SMALL_PRINT_LIMIT;
                  const _fsp=smallJob&&!isPhantom?firstSmallPrint(zoneConfig,enabledEls,imsPrintMaterialsPriced,isPrintZoneWaived):null;
                  const carriesFlat=!!_fsp&&_fsp.zk===k&&_fsp.index===pi;
                  const setPrint=(patch)=>{
                    if(isPhantom){setZoneConfig(prev=>({...prev,[k]:{...(prev[k]||{}),prints:[{...p,...patch,id:"PR"+Date.now()+Math.floor(Math.random()*1000)}]}}));return;}
                    setZoneConfig(prev=>({...prev,[k]:{...(prev[k]||{}),prints:(prev[k]?.prints||[]).map((x,i)=>i===pi?{...x,...patch}:x)}}));
                  };
                  const removePrint=()=>setZoneConfig(prev=>({...prev,[k]:{...(prev[k]||{}),prints:(prev[k]?.prints||[]).filter((_,i)=>i!==pi)}}));
                  const linkQ=zonePrintSearch[p.id]||"";
                  return <div key={p.id} style={{padding:"7px 9px",borderRadius:8,background:isDark?"rgba(14,165,233,0.06)":"rgba(14,165,233,0.05)",border:"1px solid rgba(14,165,233,0.25)"}}>
                    <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                      <select value={p.material||""} onChange={e=>setPrint({material:e.target.value})} title={matDeleted?catalogueDeletedTitle({self:true,kind:"structural",name:mat.name,deletedAt:mat.catalogueDeletedAt,parts:[]},{rateText:`₹${mat.ratePerSqft}/sqft`}):undefined} style={{...S.select,fontSize:11.5,padding:"3px 6px",width:"auto"}}>
                        <option value="">Material…</option>
                        {/* The live list only — a deleted material must never be newly pickable. If the
                            row's OWN choice was deleted, one extra disabled option keeps it visible
                            (and the select showing it as chosen) instead of silently looking reset. */}
                        {matDeleted&&<option disabled value={mat.id}>⚠ {mat.name} (deleted, ₹{mat.ratePerSqft}/sqft)</option>}
                        {(imsPrintMaterials||[]).map(m=><option key={m.id} value={m.id}>{m.name} (₹{m.ratePerSqft}/sqft)</option>)}
                      </select>
                      <NumField commitOn="pause" min={0} value={p.areaW||""} onCommit={n=>setPrint({areaW:n})} placeholder="W ft" style={{...S.input,fontSize:11.5,padding:"3px 6px",width:56,marginBottom:0,textAlign:"center"}} />
                      <span style={{fontSize:11.5,color:textS}}>×</span>
                      <NumField commitOn="pause" min={0} value={p.areaD||""} onCommit={n=>setPrint({areaD:n})} placeholder="D ft" style={{...S.input,fontSize:11.5,padding:"3px 6px",width:56,marginBottom:0,textAlign:"center"}} />
                      <span style={{fontSize:11.5,color:textS}}>ft = {sqft?sqft.toFixed(1):0} sqft</span>
                      <span style={{fontSize:11.5,color:textS}}>×</span>
                      <NumField commitOn="pause" min={1} allowDecimal={false} value={p.qty??1} onCommit={rawQty=>{
                        const nextQty=Math.max(1,Math.round(rawQty||1));
                        const s=zoneScaleVal(k);
                        setPrint({qty:nextQty, qtyBase: s>1?nextQty/s:nextQty});
                      }} title="Qty — how many copies of this same print. Scale By rescales this the same way it rescales elements, Truss Qty and Platform Qty." style={{...S.input,fontSize:11.5,padding:"3px 6px",width:44,marginBottom:0,textAlign:"center"}} />
                      {showCosts&&<span style={{fontSize:12,fontWeight:700,color:"#0EA5E9",marginLeft:"auto",whiteSpace:"nowrap"}}>{rate>0?(carriesFlat?`${fmt(costShown)} + ${fmt(SMALL_PRINT_CHARGE)}`:fmt(costShown)):"— pick material"}</span>}
                      {!isPhantom&&<span onClick={removePrint} style={{cursor:"pointer",color:"#E11D48",fontWeight:700,fontSize:12.5}}>×</span>}
                    </div>
                    {/* A print under ₹2,000 does not fill a truck, so the function is charged one flat amount for its small prints instead
                        (lib/studio/truckPrint.js; it is billed in the function's transport). Shown as "₹150 + ₹400" on the job that carries it —
                        once per function — without naming what it is for. */}
                    {/* Two OPTIONAL fields side by side — they were stacked full-width, making every print
                        row ~3 rows tall for fields most jobs leave blank. */}
                    <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:7,marginTop:7,alignItems:"start"}}>
                      <div>
                    <PrintRefPhoto value={p.refImageUrl} onChange={url=>setPrint({refImageUrl:url})} S={S} textS={textS} border={border} accent={accent} />
                      </div>
                      <div style={{position:"relative"}}>
                    {/* Optional link to an inventory element — for cross-reference only, never required */}
                    {p.invId ? (
                      <div style={{display:"flex",alignItems:"center",gap:6}}>
                        <div style={{width:20,height:20,borderRadius:4,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                          {thumbSrc?<img src={thumbUrl(thumbSrc,20)} decoding="async" alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span style={{opacity:0.3,display:"flex"}}><IconBox size={12}/></span>}
                        </div>
                        <span style={{fontSize:11.5,color:invItem?textS:"#F59E0B",flex:1,minWidth:0,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{invItem?invItem.name:`⚠ ${p.invId} not in IMS`}</span>
                        <span onClick={()=>setPrint({invId:null})} style={{cursor:"pointer",color:textS,fontSize:11,textDecoration:"underline"}}>Unlink</span>
                      </div>
                    ) : (
                      <div>
                        <SmoothInput value={linkQ} onChange={e=>setZonePrintSearch(prev=>({...prev,[p.id]:e.target.value}))} placeholder="Link to an inventory item (optional)" style={{...S.input,fontSize:11.5,padding:"3px 8px",width:"100%",marginBottom:0}} />
                        {linkQ.trim() && (()=>{
                          const tokens=linkQ.toLowerCase().trim().split(/\s+/).filter(Boolean);
                          const matches=(imsInventory||[]).filter(it=>tokens.every(t=>(it.name+" "+(it.subCat||it.subcategory||"")+" "+(it.cat||"")).toLowerCase().includes(t))).slice(0,40);
                          return <div style={{position:"absolute",top:"100%",left:0,right:0,zIndex:50,background:cardBg,border:`1px solid ${border}`,borderRadius:8,marginTop:2,boxShadow:"0 4px 16px rgba(0,0,0,0.2)",maxHeight:260,overflowY:"auto"}}>
                            {matches.length===0&&<div style={{padding:"8px 10px",fontSize:11.5,color:textS}}>No matches</div>}
                            {matches.map(it=>{
                              const src=it.img||it.photoUrls?.[0];
                              return <div key={it.id} onClick={()=>{
                                const toFt=(v,u)=>(Number(v)||0)*({Feet:1,Inches:1/12,Cm:1/30.48,Metre:3.28084}[u]||1);
                                const patch={invId:it.id};
                                if(!p.areaW&&!p.areaD){if(it.printW)patch.areaW=toFt(it.printW,it.printUnit);if(it.printL)patch.areaD=toFt(it.printL,it.printUnit);}
                                setPrint(patch);
                                setZonePrintSearch(prev=>({...prev,[p.id]:""}));
                              }} style={{padding:"8px 10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                                <div style={{width:32,height:32,borderRadius:6,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                                  {src?<img src={thumbUrl(src,32)} decoding="async" alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span style={{opacity:0.3,display:"flex"}}><IconBox size={15}/></span>}
                                </div>
                                <div style={{flex:1,minWidth:0}}>
                                  <div style={{overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap",fontWeight:500}}>{it.name}</div>
                                  <div style={{fontSize:11,color:textS,marginTop:2}}>{(it.subCat||it.subcategory)?(it.subCat||it.subcategory)+" › ":""}{it.cat}{it.printW?" · print area on file":""}</div>
                                </div>
                              </div>;
                            })}
                          </div>;
                        })()}
                      </div>
                    )}
                      </div>
                    </div>{/* /optional-fields grid */}
                  </div>;
                })}
              </div>
              );
            })()}
          </div>}</PanelSlot>

          {/* Zone structure — always visible, costs hidden behind toggle */}
          {/* No `zoneConfig[k] &&` guard: a zone that has never been touched has no config entry, and
              requiring one meant clicking Truss or Platform highlighted the tile and then rendered
              nothing at all. The form now opens blank on an empty object and the setters below
              create the entry on the first keystroke — calcStructCost already returns all-zero for
              an untouched config, and every field reads through `|| {}`. */}
          {(()=>{ const structPanel=(sec)=>{
            const zm=zoneMeta[k],zc=zoneConfig[k]||{},st=withPrintFlat(scaleStruct(calcStructCost(k,pxZc(zc),structRates,structDiscountFor(zc,aVenue))),k);
            const dl={L:"Depth",W:"Width",H:"Height",S:"Size"};
            const sZ=u=>{setActiveZones([]);setZoneConfig(p=>({...p,[k]:{...p[k],...u}}));};
            const sD=(d,v)=>{setActiveZones([]);setZoneConfig(p=>{const cur=p[k]||{};const dims={...(cur.dims||{}),[d]:parseFloat(v)||0};
              // 3 dims filled ⇒ Box, exactly 2 ⇒ Single U — keep the toggle + pricing in sync with the dims.
              const n=[dims.W||dims.S,dims.L,dims.H].filter(x=>(Number(x)||0)>0).length;const trT=n>=3?"box":n===2?"singleU":cur.trT;
              return {...p,[k]:{...cur,dims,trT}};});};
            // Typing a floor dimension no longer silently picks a PLATFORM HEIGHT for you — it used
            // to write a default height in here the moment ANY dimension was typed, which is how a
            // height ended up "chosen" (and billed) without either HEIGHT button ever being pressed.
            // plH now only ever comes from actually pressing one — see the segmented control below.
            //
            // CARPET is the opposite call, on purpose: the team reliably types floor dimensions and
            // then moves on without ever touching the Carpet dropdown, so a floor that's plainly
            // being measured for carpet was quietly pricing none at all. The moment a real floor
            // dimension is entered, default cpT to Carpet Old — but only while cpT is still unset, so
            // an explicit "— None —" pick (or any other material) is never overwritten.
            const sFD=(d,v)=>{setActiveZones([]);setZoneConfig(p=>{const cur=p[k]||{};
              const nextDims={...(cur.floorDims||{}),[d]:parseFloat(v)||0};
              const cleared=!(Number(nextDims.W)>0)||!(Number(nextDims.L)>0);
              return {...p,[k]:{...cur,cpT:cleared?CARPET_OFF:(cur.cpT||defaultCarpetMatId(imsCarpetMaterials)),floorDims:nextDims}};});};
            const fd=zc.floorDims||{};
            // The Fabric Palette's own "Use for" tagging (masking 🧱) says which colour(s) masking
            // is in play for this function — shown as a hint next to the default rate (unchanged).
            // Same resolver Deal Check's own auto-fill (DCTrussTab/StudioModals) already uses.
            const activeFabricPaletteStr=activeFnIdx===0?(clientPalette||"Custom"):(extraFunctions[activeFnIdx-1]?.palette||"Custom");
            const maskingColours=anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"masking");
            // The actual colour PICKER, though, offers every colour IMS has configured in its own
            // Masking fabric stock (Admin → Settings → Fabric Stock & Pricing) — not narrowed to
            // whatever this function's Fabric Palette happens to tag. Same stock source the Fabric
            // Palette control's own colour picker reads (fabricColourInfo, above), scoped to masking.
            const maskingColourOptions=azSort([...new Set((structRates?.trussInv?.maskingStock||[]).map(s=>String(s?.colour||"").trim()).filter(Boolean))]);
            return(<div className="ui-reveal-soft" style={{background:isDark?"#12121F":"#F9F9F6",borderRadius:10,padding:"10px 14px",marginBottom:10,border:`1px solid ${border}`}}>
              {/* The "Zone Structure" header row is gone. Its label named a panel you had already
                  opened, and its Truss + Platform + Carpet breakdown and roll-up restated what the
                  truss and floor cards below print on their own headers. Same reason the "Includes"
                  chip row went earlier. */}
              {/* ── TRUSS (with masking nested inside it) → then the floor card ── */}
              
              {/* trussInv/venueTruss dropped — that was the old Fixed-Venue pillar/beam config discount
                  preview (zoneTrussStandingDiscountDetail), now replaced for the guest by the flat 25%
                  st (scaleStruct(calcStructCost(...))) above already reflects; Deal Check's own
                  DCTrussTab still shows that detailed breakdown for its own purposes, unaffected. */}
              {sec==="truss"&&<TrussStack S={S} customCeilingField={customCeilingField} k={k} zc={zc} zm={zm} st={st} sZ={sZ} sD={sD} fmt={fmt} showCosts={showCosts}
                isDark={isDark} border={border} textP={textP} textS={textS} accent={accent}
                customMaskingField={customMaskingField} maskOpts={maskingOptions(imsMaskingRates)} trussRates={imsTrussRates} structRates={structRates} scale={zoneScaleVal(k)} guestDiscPct={structDiscountFor(zc,aVenue)?.truss?25:0} guestFabricDiscPct={structDiscountFor(zc,aVenue)?.truss?25:0} maskingColours={maskingColours} fabricPaletteColours={{liza:anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"liza"),curtain:anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"curtain")}} maskingColourOptions={maskingColourOptions} guestPriceMultiplier={guestPriceMultiplier} fabricChipRepeat={activeRepeatBacked&&repeatCatFor(zc,"truss")} trussRepeat={(activeRepeatBacked&&repeatCatFor(zc,"truss"))||!!structDiscountFor(zc,aVenue)?.truss} trussReserved={trussReserved} stockDateLabel={stockDateLabel} stockShortOf={(ri) => trussStockShort?.[`${activeFnIdx || 0}|${k}|${ri}`]} stockAltsOf={(ri) => trussShortAlternatives?.[`${activeFnIdx || 0}|${k}|${ri}`]} />}
              {/* ── PLATFORM + CARPET → then floor dims ── */}
              {sec==="platform"&&<FloorStack structRates={structRates} S={S} zc={zc} zm={zm} st={st} sZ={sZ} sFD={sFD} fd={fd} fmt={fmt} showCosts={showCosts}
                isDark={isDark} border={border} accent={accent} textP={textP} textS={textS} imsCarpetMaterials={imsCarpetMaterials} imsPlatformRates={imsPlatformRates} imsCarpetMaterialsPriced={imsCarpetMaterialsPriced} imsPlatformRatesPriced={imsPlatformRatesPriced} imsInventory={imsInventory} scale={zoneScaleVal(k)} openAvailModal={openAvailModal} zoneKey={k} onCarpetAll={applyCarpetToAll} carpetShortOf={carpetShortOf} carpetRemainingOf={carpetRemainingOf} carpetReuse={carpetReuseNow()} guestPriceMultiplier={guestPriceMultiplier} guestDiscPct={structDiscountFor(zc,aVenue)?.platform?25:0}  carpetNewShare={structRates?.carpetNewShare} />}
            </div>);
          };
          return <>
            <PanelSlot open={showCosts&&!isCollapsed(k)&&zoneSection[k]==="truss"}>{showCosts&&!isCollapsed(k)&&zoneSection[k]==="truss"&&structPanel("truss")}</PanelSlot>
            <PanelSlot open={showCosts&&!isCollapsed(k)&&zoneSection[k]==="platform"}>{showCosts&&!isCollapsed(k)&&zoneSection[k]==="platform"&&structPanel("platform")}</PanelSlot>
          </>; })()}
          </Fragment>

          {/* §26.13 — Production/Buying custom items in this zone */}
          {!isCollapsed(k) && dcCustomItems.filter(ci => ci.fnIdx === (activeFnIdx||0) && ci.zoneKey === k).length > 0 && (
            <div style={{marginTop:10,marginBottom:4}}>
              {dcCustomItems.filter(ci => ci.fnIdx === (activeFnIdx||0) && ci.zoneKey === k).map(ci => {
                const isP = ci.type === "production";
                const ciColor = isP ? "#A855F7" : "#F59E0B";
                const ciIcon = isP ? <IconFactory size={16}/> : <IconCart size={16}/>;
                const unitCost = ci.manualPrice || ci.refPrice || 0;
                return (
                  <div key={ci.id} style={{padding:"10px 14px",borderRadius:10,border:`1px solid ${ciColor}30`,background:isDark?`${ciColor}08`:`${ciColor}06`,marginBottom:6,display:"flex",alignItems:"center",gap:10}}>
                    <span style={{display:"flex"}}>{ciIcon}</span>
                    <div style={{flex:1}}>
                      <div style={{fontSize:12.5,fontWeight:600,color:textP}}>{ci.subCat || ci.name || "Custom"} <span style={{fontSize:11,padding:"1px 6px",borderRadius:4,background:`${ciColor}15`,color:ciColor,fontWeight:700}}>{isP?"PRODUCTION":"BUYING"}</span></div>
                      <div style={{fontSize:11.5,color:textS,marginTop:2}}>× {ci.qty}{ci.dims.l?` · ${ci.dims.w}W × ${ci.dims.l}D × ${ci.dims.h}H ft`:""}{ci.notes?` · ${ci.notes}`:""}</div>
                    </div>
                    <div style={{textAlign:"right"}}>
                      <div style={{fontSize:13,fontWeight:700,color:ciColor}}>₹{Math.round(unitCost * (Number(ci.qty)||1)).toLocaleString("en-IN")}</div>
                      {ci.qty > 1 && <div style={{fontSize:11,color:textS}}>₹{Math.round(unitCost).toLocaleString("en-IN")} × {ci.qty}</div>}
                    </div>
                    <button onClick={()=>setDcCustomItems(prev=>prev.filter(x=>x.id!==ci.id))} style={{padding:"4px 8px",borderRadius:6,border:`1px solid #E11D4820`,background:"#E11D4810",color:"#E11D48",fontSize:12,cursor:"pointer",fontWeight:600}}>✕</button>
                  </div>
                );
              })}
            </div>
          )}
          {/* ═══ CLIENT NOTES per element — a chip until opened (or if a note exists); its own component so opening it does not re-render Build ═══ */}
          <ClientNoteField note={elNotes[k]} onChange={v=>setElNotes(p=>({...p,[k]:v}))} isDark={isDark} border={border} textP={textP} textS={textS}/>

        </div>}
      </div>);
    })}

    </div>{/* end of the function-switch veil wrapper */}

    {/* ═══ + ADD CUSTOM ZONE ═══ Two things through one picker:
        - A zone TYPE gives you a second Stage / Entry Passage / … that behaves exactly like the
          original (photo strip, elements, truss, platform, pricing) AND starts from that zone's own
          tagged photo pool — that is what sourceType buys. Naming is automatic, "Stage (2)".
        - "Other" is for a zone the list does not cover (Gajra Counter, Artist Stage). It has no
          source type, so it starts with an empty photo strip of its own (nothing seeded from a
          standard zone) — but it's the same full card either way: photo gallery, elements, truss,
          platform, pricing, notes, all of it (see the main zone-cards loop above).
        The name box only appears for Other. Showing it always was the earlier design and it read as
        a second, competing way to add a zone. ═══ */}
    {(()=>{
      const OTHER = "__other__";
      const isOther = newCzSrc === OTHER;
      const srcLabel = (newCzSrc && !isOther) ? (zoneLabelsD[newCzSrc]?.label || newCzSrc) : "";
      // Second copy is "(2)" — the seed zone itself is the implicit (1).
      const autoName = srcLabel ? `${srcLabel} (${customZones.filter(cz=>cz.sourceType===newCzSrc).length+2})` : "";
      const otherName = newCzOtherName.trim();
      const canAdd = isOther ? !!otherName : !!newCzSrc;
      const addZone = () => {
        if (!canAdd) return;
        const id = "cz_"+Date.now();
        const name = isOther ? otherName : autoName;
        // Other → no sourceType, so it starts with no inherited photos/elements/pricing — its own
        // photo strip fills up only from what gets tagged into it from here on (see areaNamesFor /
        // CUSTOM_ZONE_TAG_PREFIX). It still renders in the same main zone-cards list as everything
        // else, full card included.
        setCustomZones(p=>[...p, isOther ? {id,name,icon:""} : {id,name,sourceType:newCzSrc,icon:zoneLabelsD[newCzSrc]?.icon||""}]);
        setEnabledEls(p=>({...p,[id]:true}));
        setNewCzSrc(""); setNewCzOtherName("");
        showMsg(`✓ ${name} added`,"green");
        setTimeout(()=>document.getElementById(`zone-${id}`)?.scrollIntoView({behavior:"smooth",block:"center"}),80);
      };
      return <div style={{borderRadius:14,border:`1.5px dashed ${accent}88`,background:isDark?"rgba(201,169,110,0.04)":"#FFFCF4",padding:"12px 14px",marginBottom:14,display:"flex",alignItems:"center",gap:10,flexWrap:"wrap"}}>
        <div style={{width:220,flexShrink:0}}>
          <ThemedSelect ariaLabel="Zone to add" value={newCzSrc} onChange={v=>{setNewCzSrc(v); if(v!==OTHER) setNewCzOtherName("");}}
            options={[...zoneKeys.map(zk=>({value:zk,label:zoneLabelsD[zk]?.label||zk})),{value:OTHER,label:"Other — type a name…"}]}
            placeholder="Choose a zone…" accent={accent} isDark={isDark} textP={textP} textM={textS}
            triggerStyle={{...S.select,padding:"9px 12px",borderRadius:10,fontSize:12.5,fontWeight:600}}/>
        </div>
        {isOther&&<SmoothInput autoFocus value={newCzOtherName} onChange={e=>setNewCzOtherName(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")addZone();}}
          placeholder="e.g. Gajra Counter, Artist Stage" style={{...S.input,flex:1,marginBottom:0,fontSize:12.5,minWidth:0}}/>}
        <button onClick={addZone}
          title={isOther?(otherName?`Adds "${otherName}" — a named zone with no photos or pricing of its own`:"Type a name first"):(newCzSrc?`Adds "${autoName}" — same photos, elements and pricing as ${srcLabel}`:"Choose a zone first")}
          style={{...S.btn(canAdd),padding:"8px 16px",fontSize:11.5,opacity:canAdd?1:0.5,whiteSpace:"nowrap",flexShrink:0}}>
          {isOther?(otherName?`+ Add ${otherName}`:"+ Add Zone"):(newCzSrc?`+ Add ${autoName}`:"+ Add Zone")}
        </button>
      </div>;
    })()}

    {/* ═══ BUILD PAGE TOTAL — detailed breakdown ═══ The genset selector needs to stay reachable
        (it's the one control here, not just a readout) regardless of the Live Estimate rail's
        state, so the panel itself no longer folds away with it. Its COSTS do — every ₹ figure
        (Decor, Transport, per-genset rate/cost, Grand Total) is the same numbers as the rail, so
        showing them with the rail closed would just be a second, unlabelled place pricing leaks
        to. Rail closed → this is a bare genset qty stepper; rail open → the full breakdown returns. */}
    {showCosts&&venue&&<div className="gs-banner" style={{background:"linear-gradient(135deg,#0F0F1A,#2d1b69)",borderRadius:16,padding:"20px 24px",color:"#fff",marginTop:24,position:"relative",overflow:"hidden",border:"1px solid rgba(201,169,110,0.28)",boxShadow:"0 18px 40px -22px rgba(21,18,42,0.7)"}}>
      <style>{`
.gs-banner > *:not(svg){position:relative;z-index:1}
.gs-step{transition:background-color .2s ease, color .2s ease, opacity .2s ease, scale .42s var(--ease-spring, ease)}
.gs-step:not(:disabled):active{scale:.9}
.gs-step:focus-visible{outline:2px solid #C9A96E;outline-offset:2px}
@media (hover: hover) and (pointer: fine){
  .gs-step:not(:disabled):hover{background:rgba(201,169,110,0.4) !important;color:#fff !important}
}
@media (prefers-reduced-motion: reduce){.gs-step{transition:none}.gs-step:not(:disabled):active{scale:1}}
`}</style>
      {/* the heading bars' waves, held still, under the content */}
      <svg aria-hidden="true" focusable="false" viewBox="0 0 400 64" preserveAspectRatio="none"
        style={{position:"absolute",left:0,right:0,bottom:0,width:"100%",height:70,pointerEvents:"none",WebkitMaskImage:"linear-gradient(90deg,transparent 0%,rgba(0,0,0,.5) 45%,#000 100%)",maskImage:"linear-gradient(90deg,transparent 0%,rgba(0,0,0,.5) 45%,#000 100%)"}}>
        <path d="M0 40 C66 29 134 29 200 40 C266 51 334 51 400 40 L400 64 L0 64 Z" fill="#C9A96E" fillOpacity=".16"/>
        <path d="M0 50 C66 40 134 40 200 50 C266 60 334 60 400 50 L400 64 L0 64 Z" fill="#7C5CD6" fillOpacity=".3"/>
        <path d="M0 32 C66 20 134 20 200 32 C266 44 334 44 400 32 L400 64 L0 64 Z" fill="#D69E8C" fillOpacity=".12"/>
      </svg>
      {rightRailOpen&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
        <span style={{fontSize:13,color:"#C7D2FE"}}><IconPlatform size={12}/> Decor (all zones)</span>
        <span style={{fontSize:14,fontWeight:600}}>{fmt(totalCost())}</span>
      </div>}
      {/* Trucks and genset are two different things bought from two different rates —
          transportCalc has always kept truckTotal and gensetCost apart, they were merely being
          summed here. Showing one figure meant a venue's genset charge was invisible. */}
      {rightRailOpen&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:10}}>
        <span style={{fontSize:13,color:"#C7D2FE"}}>Transport ({transportCalc.trucks} truck{transportCalc.trucks===1?"":"s"}{(transportCalc.breakdown||[]).some(b=>b.flat>0)?" + small prints":""})</span>
        <span style={{fontSize:14,fontWeight:600}}>{fmt(transportCalc.truckTotal)}</span>
      </div>}
      {/* Genset count is adjustable here rather than only in Event Info's custom-venue block,
          which is where the override lived and where nobody looks once a build is underway.
          Each size supplies its own venue default (IMS Admin → Transport & Power — whole units
          now, not one fractional number); stepping either one writes its own override, which the
          session snapshot persists per function. Setting it back to the venue's own number clears
          the override, so the row stops being pinned and follows the venue again. */}
      {/* One row per genset size, each with its own count — an event often needs a big unit AND a
          smaller one, so a single "which size" toggle could never express that. The rate and amount are
          the guest's (× the price-level dial, as transportCalc.gensetCost bills it): the raw rate here
          disagreed with the Live Estimate's Genset / Power by exactly that (owner report 2026-11-14:
          ₹18,000 here, ₹21,600 in the estimate and the total, at 1.2×). */}
      {[
        { kva: "125", count: transportCalc.gensets, rate: transportCalc.gensetRate,
          set: (n) => setCustomGensets(n === transportCalc.venueGensets ? null : n),
          note: customGensets !== null ? `venue default ${transportCalc.venueGensets}` : "" },
        { kva: "62", count: transportCalc.genset62, rate: transportCalc.gensetRate62,
          set: (n) => setGenset62(n === transportCalc.venueGenset62 ? null : n),
          note: genset62 !== null ? `venue default ${transportCalc.venueGenset62}` : "" },
      ].map((g, gi) => (
        <div key={g.kva} style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:10}}>
          <span style={{fontSize:13,fontWeight:600,color:"#E0E7FF",display:"inline-flex",alignItems:"center",gap:8}}>
            {/* a fixed label width so the - 0 + steppers of the two sizes line up in one column */}
            <span style={{display:"inline-block",minWidth:118}}>Genset {g.kva} KVA</span>
            <span style={{display:"inline-flex",alignItems:"center",gap:2,background:"rgba(255,255,255,0.1)",borderRadius:8,padding:2}}>
              {[["−",-1],["+",1]].map(([sym,d],i)=>(
                <Fragment key={sym}>
                  {i===1&&<span style={{minWidth:20,textAlign:"center",fontSize:14,fontWeight:700,color:"#fff"}}>{g.count}</span>}
                  <button className="gs-step" aria-label={d<0?`One fewer ${g.kva} KVA genset`:`One more ${g.kva} KVA genset`}
                    onClick={()=>g.set(Math.max(0,(Number(g.count)||0)+d))}
                    disabled={d<0&&(Number(g.count)||0)<=0}
                    title={d<0?`One fewer ${g.kva} KVA genset`:`One more ${g.kva} KVA genset`}
                    style={{width:20,height:20,minHeight:20,padding:0,lineHeight:1,borderRadius:6,border:"none",cursor:"pointer",
                      background:"rgba(255,255,255,0.16)",color:"#fff",fontSize:13,fontWeight:700,
                      opacity:(d<0&&(Number(g.count)||0)<=0)?0.35:1}}>{sym}</button>
                </Fragment>
              ))}
            </span>
            {rightRailOpen&&g.rate>0&&<span style={{fontSize:12.5,fontWeight:500,color:"#C7D2FE"}}>× {fmt(g.rate*(Number(guestPriceMultiplier)||1))}</span>}
            {g.note&&<span style={{fontSize:11,fontWeight:500,color:"#C7D2FE"}}>· {g.note}</span>}
          </span>
          {rightRailOpen&&<span style={{fontSize:14,fontWeight:600,opacity:(Number(g.count)||0)?1:0.45}}>{fmt((Number(g.count)||0)*g.rate*(Number(guestPriceMultiplier)||1))}</span>}
        </div>
      ))}
      {/* The Design and Management Fee is in the Grand Total below (and on the Live Estimate) but had no line of its own
          here, so the lines above never added up to the total (owner report 2026-11-14). */}
      {rightRailOpen&&<div style={{display:"flex",justifyContent:"space-between",marginBottom:10,paddingBottom:10,borderBottom:"1px solid rgba(255,255,255,0.1)"}}>
        <span style={{fontSize:13,color:"#C7D2FE"}}>Design and Management Fee</span>
        <span style={{fontSize:14,fontWeight:600}}>{fmt(agencyFeeAmt)}</span>
      </div>}
      {!rightRailOpen&&<div style={{borderBottom:"1px solid rgba(255,255,255,0.1)",marginBottom:10}}/>}
      {rightRailOpen&&<div style={{display:"flex",justifyContent:"space-between",alignItems:"center"}}>
        <span style={{fontSize:14,fontWeight:700,color:"#C9A96E"}}>Grand Total</span>
        {/* The page's OTHER grand total. Gated on pricingReady like the estimate tile — the same
            seed-default figure and the same tier chip derived from it, so fixing only one of the two
            would just move where you watch the price change. */}
        <div style={{textAlign:"right"}}>
          {pricingReady
            ? <>
                <div style={{fontSize:28,fontWeight:700}}>{fmt(shownTotal)}</div>
                <span style={{fontSize:11,padding:"3px 12px",borderRadius:8,background:cat.bg,color:cat.color,fontWeight:600}}>{cat.label}</span>
              </>
            : <>
                <div style={{width:150,height:26,borderRadius:8,marginLeft:"auto",background:isDark?"rgba(255,255,255,0.11)":"rgba(26,26,46,0.09)",animation:"pt-pulse 1.15s ease-in-out infinite"}}/>
                <span style={{fontSize:10,fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",color:textS}}>Loading rates…</span>
              </>}
        </div>
      </div>}
    </div>}

    {/* ── §23 Soft truss validation summary (warns but doesn't block nav) ── */}
    {(()=>{
      const invalidZones = [];
      Object.entries(zoneConfig||{}).forEach(([zk,zc])=>{
        if (!enabledEls[zk]) return;
        const tr = resolveTrussConfig(zc);
        if (tr.source === "invalid") {
          const label = zoneMeta[zk]?.label || (customZones.find(cz=>cz.id===zk)?.name) || zk;
          invalidZones.push({ zk, label, error: tr.error });
        }
      });
      if (invalidZones.length === 0) return null;
      return <div style={{marginTop:20,padding:"12px 16px",borderRadius:10,background:"rgba(220,38,38,0.06)",border:"1px solid rgba(220,38,38,0.25)"}}>
        <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:6}}>
          <span style={{fontSize:16}}>⚠️</span>
          <span style={{fontSize:13,fontWeight:700,color:"#B91C1C"}}>Truss dimensions incomplete in {invalidZones.length} zone{invalidZones.length>1?"s":""}</span>
        </div>
        <div style={{fontSize:11,color:"#7F1D1D",lineHeight:1.5}}>
          {invalidZones.map(z => <div key={z.zk}>• <strong>{z.label}</strong>: {z.error}</div>)}
        </div>
        <div style={{fontSize:10,color:"#A16207",marginTop:6,fontStyle:"italic"}}>You can continue, but the cost preview won't include truss for these zones until dimensions are fixed.</div>
      </div>;
    })()}

    {/* ═══ CORRECT PHOTO TAGS → save to master (full tagging, mirrors the Library editor) ═══ */}
    {correctPhoto && (()=>{
      const master = libItems.find(i=>i.id===correctPhoto.libId);
      const taxLabel=(key)=>({eventType:"Event type",venueType:"Venue type",areasElements:"Areas / zones",colorPalette:"Palette",categoryTier:"Category tier",tier:"Tier",designStyle:"Design style",timeSetting:"Time / setting"}[key]||key);
      const toggle=(key,val)=>setCorrectPhoto(p=>{const cur=p.tags?.[key]||[];const next=cur.includes(val)?cur.filter(x=>x!==val):[...cur,val];return {...p,tags:{...p.tags,[key]:next}};});
      const isNewMaster=!correctPhoto.libId;
      // The zone's live elements/structure (zoneElements / zoneConfig) belong to the zone's SELECTED
      // photo. The per-tile pencil can open this panel on any other tile, and reading the live state
      // there put the selected photo's elements and dims onto that other master on save. Only the
      // selected photo (or a brand-new master being created from it) owns them.
      const zk=correctPhoto.zoneKey;
      const selForZone=elSelectedPhoto[zk];
      const ownsLive=isNewMaster||(!!selForZone?.isLibrary&&selForZone.eventId===correctPhoto.libId);
      const zcLive=zoneConfig[zk]||{};
      const save=async ()=>{
        if(!isNewMaster && !master){showMsg("Photo not found","red");setCorrectPhoto(null);return;}
        const zk=correctPhoto.zoneKey;
        // baseQty is Scale By's own per-element bookkeeping (this zone's qty ÷ whatever scale was
        // live when this photo was corrected) — never the photo's real recipe quantity. Saving it
        // verbatim baked a stray scale ratio into the master; the next salesperson to pick this photo
        // fresh (scale back at 1) would have it silently resurface on their very first Scale edit,
        // multiplying against a base that had nothing to do with their build. Strip it at the source.
        // repeatOverride (like baseQty) is a deal-specific pricing choice, not part of the recipe —
        // saving it verbatim would let a Fresh/Repeat mark picked for THIS deal's zone (including the
        // repeatOverride:false this build now auto-stamps on anything added to an already-Repeat zone)
        // silently resurface against a completely different deal that later picks this photo (review
        // finding, 2026-11-13: without this, the new auto-stamp fix leaks into Library masters).
        // foc is the same class of leak: "this item happens to already be at THIS venue, left over
        // from THIS event" has nothing to do with the recipe and must never resurface as free for a
        // different client who later picks this same photo.
        const elems=JSON.parse(JSON.stringify((ownsLive?(zoneElements[zk]||master?.elements):(correctPhoto.draft?.elsDirty?correctPhoto.draft.elements:master?.elements))||[])).map(({baseQty:_drop,repeatOverride:_ro,kitPartRepeat:_kpr,foc:_fo,focAt:_fa,focBy:_fb,...e})=>e);
        // Save the FULL zone build spec — dimensions, truss, masking, plinth, carpet, prints,
        // materials, custom ceiling/masking items — everything the salesperson set on this zone, so
        // reselecting the photo restores it exactly. Deal-specific choices (repeat discount, quantity
        // scale) are dropped so the template doesn't force them onto future quotes.
        const liveCfg=ownsLive?zoneConfig[zk]:(correctPhoto.draft?.cfgDirty?correctPhoto.draft.cfg:undefined);
        const zoneCfgMap={...(master?.zoneConfigByType||{})};
        let libDims=master?.dims;
        if(liveCfg){
          const {repeat,repeatCats,scale,photoStash:_ps,...rest}=liveCfg; // photoStash: this deal's per-photo saved builds, never the master's
          // trussQtyBase/plQtyBase/each print's qtyBase are Scale By's own bookkeeping — same
          // reasoning as baseQty above: saving them verbatim bakes a stray scale ratio into the
          // master, which resurfaces on the next salesperson's very first Scale edit against a base
          // that has nothing to do with their build. The actual qty (trussQty/plQty/qty) stays — it's
          // the real number this master's truss/platform/print was built at.
          const stripRowBase=(row)=>{const{trussQtyBase:_tb,plQtyBase:_pb,...r}=row;return r;};
          if(rest.extraTrussRows)rest.extraTrussRows=rest.extraTrussRows.map(stripRowBase);
          if(rest.extraPlatformRows)rest.extraPlatformRows=rest.extraPlatformRows.map(stripRowBase);
          if(rest.prints)rest.prints=rest.prints.map(({qtyBase:_qb,...pr})=>pr);
          delete rest.trussQtyBase;
          delete rest.plQtyBase;
          zoneCfgMap[zk]=JSON.parse(JSON.stringify(withoutTrussFoc(rest))); // a truss FOC is this deal's, never the master's
          // Mirror the primary dims into the master's Library-shape dims too, so browse thumbnails,
          // the Library editor and buildZoneConfig's fallback all reflect the corrected measurements.
          const d=liveCfg.dims||{},fd=liveCfg.floorDims||{};
          // Extra rows (Build's "+ Add Truss" / "+ Add Platform") only ever lived in zoneConfigByType,
          // in zoneConfig's OWN shape (dims:{L,W,H} / floorDims:{L,W}) — never mirrored into this
          // legacy `dims` object at all. ManageLibrary.jsx's Truss/Platform editor reads exclusively
          // from THIS shape (dims.trussRows/platformRows, Library's own trussL/trussW/floorL/floorW
          // naming — see buildZoneConfig's mapTrussRow/mapPlatformRow for the inverse), so a second
          // truss added in Build saved correctly to zoneConfigByType (Build itself shows it fine on
          // reselect) but was invisible from the Library editor: it simply had nowhere to land here.
          const rowToLibTruss=(row)=>({id:row.id,trussL:row.dims?.L||0,trussW:row.dims?.W||0,trussH:row.dims?.H||0,
            trussQty:row.trussQty??1,trussFrontExt:row.trussFrontExt||0,trussFrontExtH:row.trussFrontExtH||0,
            mkOn:!!row.mkOn,mkT:row.mkT||"",mkWalls:row.mkWalls||{},
            trussMaterial:row.trussMaterial??null,drapeDensity:row.drapeDensity??null,
            customCeilingItemId:row.customCeilingItemId??null,customCeilingQty:row.customCeilingQty??null,customMaskingItemId:row.customMaskingItemId??null});
          const rowToLibPlatform=(row)=>({id:row.id,plH:row.plH||"",plHft:row.plHft??null,floorL:row.floorDims?.L||0,floorW:row.floorDims?.W||0});
          libDims={...(master?.dims||{}),
            trussL:d.L||0,trussW:d.W||0,trussH:d.H||0,floorL:fd.L||0,floorW:fd.W||0,
            plH:liveCfg.plH||master?.dims?.plH||"",plHft:liveCfg.plHft??master?.dims?.plHft??null,cpT:liveCfg.cpT??master?.dims?.cpT??null,
            mkT:liveCfg.mkT||master?.dims?.mkT||"",mkWalls:liveCfg.mkWalls||master?.dims?.mkWalls||{},
            trussFrontExt:liveCfg.trussFrontExt||0,trussFrontExtH:liveCfg.trussFrontExtH||0,
            trussMaterial:liveCfg.trussMaterial??master?.dims?.trussMaterial??null,
            drapeDensity:liveCfg.drapeDensity??master?.dims?.drapeDensity??null,
            customCeilingItemId:liveCfg.customCeilingItemId??null,customCeilingQty:liveCfg.customCeilingQty??null,customMaskingItemId:liveCfg.customMaskingItemId??null,
            trussRows:(liveCfg.extraTrussRows||[]).map(rowToLibTruss),
            platformRows:(liveCfg.extraPlatformRows||[]).map(rowToLibPlatform)};
        }
        // Keep the original verifier's credit — a later editor's correction updates tags/elements
        // but shouldn't steal the "verified by" attribution from whoever verified it first.
        const wasVerified=!!master?._verified;
        const stamp=wasVerified?{_lastEditedBy:authUser?.name||"—",_lastEditedAt:Date.now()}:{_verifiedBy:authUser?.name||"—",_verifiedAt:Date.now()};
        // A true custom ("Other") zone isn't in the taxonomy this chip editor offers below, so there
        // was no way to tag a photo as belonging to one — see the matching note on applyZoneUpload
        // (StudioApp.jsx) and on areaNamesFor above. This zone IS where the photo is being corrected
        // FOR, so include its id in the private customZoneIds channel, same as a fresh upload does —
        // by id, not name, so it can't collide with an unrelated deal's same-named zone.
        const czSrcThis = customZones.find(cz => cz.id === zk && !cz.sourceType);
        const tags = czSrcThis
          ? { ...correctPhoto.tags, customZoneIds: [...new Set([...(correctPhoto.tags?.customZoneIds || []), czSrcThis.id])] }
          : correctPhoto.tags;
        if(isNewMaster){
          // This photo wasn't a Library photo yet (fresh upload / event photo) — create one now.
          const newId="LIB"+Date.now().toString(36)+Math.random().toString(36).slice(2,5);
          const created={id:newId,url:correctPhoto.draftSrc,name:correctPhoto.name||"Untitled",tags,elements:elems,dims:libDims,zoneConfigByType:zoneCfgMap,addedAt:Date.now(),source:"build",_verified:true,...stamp,_correctedOn:"build"};
          // No mergeLibItems first — it writes libItemsRef, which saveLib diffs against to work out
          // what changed, so pre-merging made it compare `created` to itself and skip the write.
          // saveLib does the merge itself. Same bug as the Build photo upload in StudioApp.
          const res=await saveLib([created]);
          // saveLib swallows its own DB error (shows its own red toast) but used to leave it there —
          // callers kept going and showed their own "✅ saved" message regardless, so a failed write
          // looked identical to a successful one until the next refresh re-fetched the real (unsaved)
          // row. Bail out here instead: keep the modal open with the user's edits intact so they can
          // retry, and don't claim a save that didn't happen.
          if(!res?.ok) return;
          // Point this zone's selection at the new Library entry going forward (same src, now backed by a real row).
          setElSelectedPhoto(p=>({...p,[zk]:{...p[zk],isLibrary:true,eventId:newId}}));
          logVerificationEvent?.({photoId:newId,photoName:created.name,source:"build"});
          showMsg("✅ Saved as a new Library photo — thanks!","green");
        } else {
          const corrected={...master,name:correctPhoto.name||master.name,tags,elements:elems,dims:libDims,zoneConfigByType:zoneCfgMap,_verified:true,...stamp,_correctedOn:"build"};
          const res=await saveLib(libItems.map(i=>i.id===correctPhoto.libId?corrected:i));
          if(!res?.ok) return; // see comment above — don't claim success on a failed write
          // Only the first verification counts as a contribution — re-corrections of an already-
          // verified photo update _lastEditedBy above but don't log again.
          if(!wasVerified) logVerificationEvent?.({photoId:correctPhoto.libId,photoName:corrected.name,source:"build"});
          showMsg("✅ Correction saved to master — thanks!","green");
        }
        // The zone strips read a CACHED server query, not libItems, so the write alone changes
        // nothing on screen. Bumping matchGen invalidates every cached zone set and refetches —
        // the corrected photo leaves its old strip and appears in the newly tagged one, live.
        setMatchGen(g => g + 1);
        // Refetching is not enough on its own: the strip pins the SELECTED photo even when the zone
        // no longer returns it, and the photo being corrected is always this zone's selection. If its
        // new tags no longer cover this zone, release the selection so it can actually leave.
        // zoneElements / zoneConfig stay — the elements were built by hand and are not the photo's.
        {
          const czSrcZ = customZones.find(cz => cz.id === zk);
          // A true custom zone's own tag lives in customZoneIds, not areasElements — checked
          // directly by id rather than through areaNamesFor's marker (see areaNamesFor above).
          const stillInZone = (czSrcZ && !czSrcZ.sourceType)
            ? (tags?.customZoneIds || []).includes(czSrcZ.id)
            : (() => {
                const areas = areaNamesFor(czSrcZ?.sourceType || zk);
                const tagged = tags?.areasElements || [];
                return areas.length ? tagged.some(a => areas.includes(a)) : true;
              })();
          if (!stillInZone) {
            // Only release the selection when the photo being corrected IS the selected one — a
            // retag of some other tile must not empty this zone's pick.
            if (ownsLive) setElSelectedPhoto(p => { const n = { ...p }; delete n[zk]; return n; });
            // ── AND UNPIN IT, OR IT COMES STRAIGHT BACK ──
            // Releasing the selection and refetching is not enough. A zone's hand-picked GROUP is a
            // separate channel from its tags, and a group member is resolved from libById and floated
            // to the front whether or not the zone still returns it (see applyZoneGroupOrder). So a
            // photo retagged to another zone left the query, lost its selection — and then reappeared
            // first in the strip, pinned. That is the "it's still here" report.
            // Retagging a photo out of a zone is an explicit statement that it does not belong there,
            // which is exactly when stale curation should go. Only this photo is removed; the rest of
            // the zone's group is untouched.
            const area = groupAreaFor(czSrcZ?.sourceType || zk, czSrcZ?.label || zk);
            const savedIds = zoneGroups?.[area]?.[groupFn] || [];
            const pid = correctPhoto.libId || null;
            if (pid && savedIds.includes(pid) && writeZoneGroup) {
              writeZoneGroup(area, groupFn, savedIds.filter(id => id !== pid))
                .catch(() => showMsg("Photo retagged. Untick it in the grid to remove it here", "red"));
            }
            // The ticks on screen are rebuilt from the saved group next time the grid opens; clear the
            // live set too so it does not keep showing a tick for a photo that just left.
            setGrpSel(p => { const cur = p[zk]; if (!cur || !cur.has(pid)) return p; const n = new Set(cur); n.delete(pid); return { ...p, [zk]: n }; });
          }
        }
        setCorrectPhoto(null);
      };
      // Photo shown large on its own side, not as a 120×84 thumbnail glued to the Name field — tags
      // can't be fixed correctly from a photo too small to actually read, and opening the full
      // lightbox to go look first is what pinned it into Recently Viewed just to tag it. Two columns
      // (tags left, image right, per how this is used — reading down a tag list while glancing right
      // at the photo), capped at a moderate width rather than Manage's own full-screen version: this
      // is a quick in-the-moment fix from inside Build, not a dedicated tagging session.
      const bigSrc = master?.url||correctPhoto.draftSrc;
      // Same layout as Manage → Library's photo editor (big photo left, numbered tag cards in masonry
      // columns right, actions in the header row) so the two editors read as one tool. Only the
      // layout is shared — the save is still Build's own: it writes this zone's live elements and
      // structure into the master, which the Library editor does not.
      const chip=(label,on,onClick)=><span key={label} onClick={onClick} style={{padding:"6px 12px",borderRadius:9,fontSize:11.5,cursor:"pointer",fontWeight:on?700:500,background:on?accent:(isDark?"rgba(255,255,255,0.04)":"#fff"),color:on?"#fff":textS,border:`1px solid ${on?accent:border}`,transition:"background .13s ease, border-color .13s ease",whiteSpace:"nowrap"}}>{label}</span>;
      const row={display:"flex",flexWrap:"wrap",gap:6};
      const card=(n,icon,title,body,extra)=>(
        <div key={title} style={{breakInside:"avoid",background:isDark?"rgba(255,255,255,0.03)":"#fff",border:`1px solid ${border}`,borderRadius:14,padding:"14px 16px 16px",marginBottom:14,boxShadow:isDark?"none":"0 1px 2px rgba(26,26,46,0.04)"}}>
          <div style={{display:"flex",alignItems:"center",gap:8,marginBottom:12}}>
            <span style={{display:"inline-flex",color:accent}}>{icon}</span>
            <span style={{fontSize:12.5,fontWeight:700,color:textP}}>{n}. {title}</span>
            {extra}
          </div>
          {body}
        </div>
      );
      const TAX_ICON={tier:<IconStar size={14}/>,eventType:<IconCalendar size={14}/>,venueType:<IconWall size={14}/>,designStyle:<IconSparkle size={14}/>,timeSetting:<IconBulb size={14}/>,categoryTier:<IconStar size={14}/>,colorPalette:<IconFlower size={14}/>,areasElements:<IconBox size={14}/>};
      const cardLabel=(key)=>({eventType:"Event type",venueType:"Venue type",areasElements:"Areas & elements",colorPalette:"Palette",tier:"Tier",categoryTier:"Category tier (legacy)",designStyle:"Design style",timeSetting:"Time / setting"}[key]||key);
      return createPortal(<div onClick={()=>setCorrectPhoto(null)} style={{position:"fixed",inset:0,zIndex:9999,background:"rgba(0,0,0,0.62)",display:"flex",justifyContent:"center",alignItems:"flex-start",overflow:"auto",padding:16}}>
        <style>{`.bc-cols{column-count:3;column-gap:14px}.bc-cols > div{break-inside:avoid}@media (max-width:1250px){.bc-cols{column-count:2}}@media (max-width:760px){.bc-cols{column-count:1}}@media (max-width:900px){.bc-wrap{flex-direction:column !important;height:auto !important}.bc-photo{width:100% !important;border-right:none !important;max-height:40vh}}`}</style>
        <div className="bc-wrap" onClick={e=>e.stopPropagation()} style={{width:"96vw",maxWidth:"96vw",margin:"0 auto",background:cardBg,borderRadius:14,border:`1px solid ${border}`,height:"96vh",boxShadow:"0 12px 48px rgba(0,0,0,0.45)",display:"flex",overflow:"hidden"}}>
          {/* Left: the photo, fixed — the right side scrolls on its own. */}
          <div className="bc-photo" style={{width:"38%",flexShrink:0,padding:16,borderRight:`1px solid ${border}`,display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center"}}>
            {bigSrc
              ? <img src={fitUrl(bigSrc, 500, 70)} loading="lazy" decoding="async" alt="" style={{width:"100%",maxHeight:"100%",objectFit:"contain",borderRadius:10}} onError={e=>{e.target.style.display="none"}}/>
              : <div style={{fontSize:11,color:textS}}>No photo</div>}
          </div>
          <div style={{flex:1,minWidth:0,padding:16,overflowY:"auto"}}>
            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8,gap:8}}>
              <SmoothInput value={correctPhoto.name} onChange={e=>setCorrectPhoto(p=>({...p,name:e.target.value}))} style={{...S.input,fontSize:14,fontWeight:600,flex:1}}/>
              <div style={{display:"flex",gap:6,flexShrink:0}}>
                <button onClick={save} style={{...S.btn(true),fontSize:11,padding:"6px 12px",display:"inline-flex",alignItems:"center",gap:5}}><IconSave size={12}/> {isNewMaster?"Save to Library":"Save to master"}</button>
                <button onClick={()=>setCorrectPhoto(null)} style={{...S.btn(false),fontSize:11,padding:"6px 12px"}}>Close</button>
              </div>
            </div>
            <div style={{fontSize:11,color:textS,margin:"2px 0 12px",lineHeight:1.5}}>{isNewMaster?"This photo isn't in the shared Library yet — add tags and it becomes a reusable Library photo for everyone.":"Tags save to the shared library photo for everyone (future quotes)."} Your <b>element edits, zone dimensions and structure details</b> from the build card are saved too. Quotes already given keep their own numbers.</div>
            <div className="bc-cols">
              {card(1,<IconFactory size={14}/>,"Venue",(()=>{
                const curVenue=correctPhoto.tags?.venue||"";
                const setV=(val)=>setCorrectPhoto(p=>({...p,tags:{...p.tags,venue:val||""}}));
                return <>
                  <div style={row}>
                    {chip("Inhouse",corrVenueGrp==="inhouse",()=>setCorrVenueGrp("inhouse"))}
                    {chip("Outside",corrVenueGrp==="outside",()=>setCorrVenueGrp("outside"))}
                    {curVenue&&<span onClick={()=>setV("")} style={{padding:"6px 12px",borderRadius:9,fontSize:11.5,cursor:"pointer",color:textS,border:`1px dashed ${border}`}}>✕ {curVenue}</span>}
                  </div>
                  {corrVenueGrp==="inhouse"&&<div style={{...row,marginTop:6}}>
                    {azSort(leafInhouseVenues).map(vn=>chip(vn,curVenue===vn,()=>setV(curVenue===vn?"":vn)))}
                  </div>}
                  {corrVenueGrp==="outside"&&<div style={{...row,marginTop:6}}>
                    {[...customOutdoor].sort((a,b)=>String(a?.name).localeCompare(String(b?.name))).map(o=>chip(o.name+(o.empanelled?" ★":""),curVenue===o.name,()=>setV(curVenue===o.name?"":o.name)))}
                  </div>}
                </>;
              })())}
              {Object.keys(taxonomy).filter(key=>Array.isArray(taxonomy[key])).map((key,ki)=>{
                // "Areas & elements" reads the live zone list (liveAreaElementOptions), never the
                // separately-persisted taxonomy.areasElements copy — see taxonomy.test.js.
                const vals=key==="colorPalette"&&imsPaletteCatalogue.length>0?imsPaletteCatalogue.map(p=>p.name)
                  :key==="areasElements"?liveAreaElementOptions(zoneKeys,zoneLabelsD,customZones)
                  :taxonomy[key];
                const picked=(correctPhoto.tags?.[key]||[]).length;
                return card(ki+2,TAX_ICON[key]||<IconPalette size={14}/>,cardLabel(key),
                  <div style={row}>
                    {(vals||[]).map(v=>chip(v,(correctPhoto.tags?.[key]||[]).includes(v),()=>toggle(key,v)))}
                    {key==="colorPalette"&&setImsPaletteCatalogue&&<PaletteQuickAdd dense accent={accent} border={border} textS={textS}
                      onAdd={(name)=>{
                        const added=addPaletteInline(name,imsPaletteCatalogue,setImsPaletteCatalogue,savePaletteData);
                        if(!added)return;
                        const cur=correctPhoto.tags?.colorPalette||[];
                        if(!cur.includes(added))toggle("colorPalette",added);
                      }} />}
                  </div>,
                  picked>0?<span style={{marginLeft:"auto",fontSize:10,fontWeight:700,padding:"2px 8px",borderRadius:999,background:`${accent}1A`,color:accent}}>{picked}</span>:null);
              })}
            </div>
            {/* ── Zone Dimensions · Element Breakdown · Print ──
                For the zone's SELECTED photo these edit the live build state (zoneConfig / zoneElements)
                — the same state the build card edits, through the same TrussStack / FloorStack and
                applyQty — so card and panel never disagree. For any OTHER tile they edit a private
                draft seeded from that photo's own saved master (correctPhoto.draft), so correcting it
                can never touch the build or borrow the selected photo's elements. */}
            {(()=>{
              const cfgCur=ownsLive?zcLive:(correctPhoto.draft?.cfg||{});
              const els=ownsLive?(zoneElements[zk]||[]):(correctPhoto.draft?.elements||[]);
              // One write path per kind, pointed at the live zone or at the draft.
              const writeCfg=(fn)=>{if(ownsLive){setActiveZones([]);setZoneConfig(p=>({...p,[zk]:fn(p[zk]||{})}));}
                else setCorrectPhoto(p=>({...p,draft:{...p.draft,cfg:fn(p.draft?.cfg||{}),cfgDirty:true}}));};
              const writeEls=(fn)=>{if(ownsLive)setZoneElements(p=>({...p,[zk]:fn(p[zk]||[])}));
                else setCorrectPhoto(p=>({...p,draft:{...p.draft,elements:fn(p.draft?.elements||[]),elsDirty:true}}));};
              const zm=zoneMeta[zk],st=withPrintFlat(scaleStruct(calcStructCost(zk,ownsLive?pxZc(cfgCur):cfgCur,ownsLive?structRates:(structRatesBase||structRates),structDiscountFor(cfgCur,aVenue))),zk);
              const sZ=u=>writeCfg(cur=>({...cur,...u}));
              const sD=(d,v)=>writeCfg(cur=>{const dims={...(cur.dims||{}),[d]:parseFloat(v)||0};
                const n=[dims.W||dims.S,dims.L,dims.H].filter(x=>(Number(x)||0)>0).length;const trT=n>=3?"box":n===2?"singleU":cur.trT;
                return {...cur,dims,trT};});
              const sFD=(d,v)=>writeCfg(cur=>{
                const nextDims={...(cur.floorDims||{}),[d]:parseFloat(v)||0};
                const cleared=!(Number(nextDims.W)>0)||!(Number(nextDims.L)>0);
                return {...cur,cpT:cleared?CARPET_OFF:(cur.cpT||defaultCarpetMatId(imsCarpetMaterials)),floorDims:nextDims};
              });
              const fd=cfgCur.floorDims||{};
              const scaleFor=ownsLive?zoneScaleVal(zk):1;
              // Custom Ceiling / Masking pickers write straight to the LIVE zone (patchTrussRow), so a draft
              // must not offer them — they are set on the build card, against the selected photo.
              const noCustomField=()=>null;
              const secHead=(icon,label,color,right)=><div style={{display:"flex",alignItems:"center",gap:8,marginBottom:10}}>
                <span style={{display:"inline-flex",color}}>{icon}</span>
                <span style={{fontSize:13,fontWeight:700,color}}>{label}</span>
                {right&&<div style={{marginLeft:"auto",display:"flex",gap:6,alignItems:"center"}}>{right}</div>}
              </div>;
              const setQty=(idx,q)=>{
                const el=els[idx];
                const invItem=el.invId?(dealCheckData?.inventory||[]).find(i=>i.id===el.invId):(dealCheckData?.inventory||[]).find(i=>i.name===el.name);
                const allocTotal=normalizePaintAllocation(el,invItem?.baseColour||"Ivory").reduce((s,a)=>s+a.qty,0);
                if(allocTotal>0&&q<allocTotal){showMsg(`Can't go below ${allocTotal} - a paint split is set. Change it in the paint picker`,"red");return;}
                // Live: applyQty keeps Scale By's baseQty in step. Draft: a master has no scale, so qty is the qty.
                writeEls(list=>{const cur=[...list];if(!cur[idx])return list;cur[idx]=ownsLive?applyQty(zk,cur[idx],Math.max(0,q)):{...cur[idx],qty:Math.max(0,q)};return cur;});
              };
              const removeEl=(idx)=>writeEls(list=>list.filter((_,i)=>i!==idx));
              const q=(zoneElSearch[zk]||"").toLowerCase().trim();
              const addMatches=q?(()=>{
                const kitCoveredIds=new Set(els.filter(el=>el.invId).flatMap(el=>{const it=(imsInventory||[]).find(i=>i.id===el.invId);return it?[...kitDescendantIds(it,imsInventory,el.kitOverrides)]:[];}));
                // repeatOverride:false the moment this zone is already Repeat — a brand-new element
                // just added here has never been installed before, so it can't be reused/repeat
                // stock (same fix as the main zone card's own add-search above).
                // ownsLive + zcLive specifically (not cfgCur, which for a draft is the Library master's
                // own saved config with repeat/repeatCats already stripped at save time) — a draft add
                // here is editing a Library template, not a live deal's zone, so it has no "currently
                // Repeat" state of its own to inherit from, and must never pick one up (review finding,
                // 2026-11-13: cfgCur would almost always read false here anyway post-strip, but an
                // older, pre-strip master could still read true and wrongly bake Fresh into the recipe).
                const freshOv=ownsLive&&repeatCatFor(zcLive,"elements")?{repeatOverride:false}:{};
                // Already-in-zone patterns/mandi no longer hidden here either — same relax as the main
                // zone card's own add-search above (owner ask, 2026-11-16: a second row of the same
                // recipe/mandi at a different size/config, not just a different zone). Plain inventory
                // items stay gated to one row per zone, same as before.
                const inv=smartFilter((imsInventory||[]).filter(it=>!els.find(el=>el.invId===it.id)&&!kitCoveredIds.has(it.id)&&!isHiddenSubcat(it,rcSubcatFactors)),q,it=>[it.name,it.cat,it.subCat||it.subcategory]).slice(0,40).map(it=>({key:"inv:"+it.id,label:it.name,sub:(it.subCat||it.subcategory)?(it.subCat||it.subcategory)+" › "+(it.cat||""):(it.cat||""),src:it.img||it.photoUrls?.[0],make:()=>({name:it.name,qty:1,unit:it.unit,size:"",invId:it.id,addedAt:todayStr(),...freshOv})}));
                const pat=smartFilter(recipeOnlyPatterns||[],q,pt=>[pt.name]).map(pt=>({key:"pat:"+pt.id,label:pt.name,sub:"🌺 Flower recipe",make:()=>({name:pt.name,qty:1,unit:pt.unit,size:"",patternId:pt.id,...freshOv})}));
                const mandi=smartFilter((liveMandiCatalogue).filter(m=>isDirectMandiElement(m)),q,m=>[m.name]).map(m=>{const v=Array.isArray(m.colorVariants)?m.colorVariants:[];return {key:"mandi:"+m.id,label:m.name,sub:`🌸 Mandi · ${m.unit||"kg"}`,src:m.photoUrl,make:()=>({name:m.name,qty:1,unit:m.unit||"kg",size:"",mandiId:m.id,mandiVariantId:v.length===1?v[0].variantId:"",...freshOv})};});
                return [...inv,...pat,...mandi];
              })():[];
              const prints=cfgCur.prints||[];
              const setPrint=(pi,patch)=>writeCfg(cur=>({...cur,prints:(cur.prints||[]).map((x,i)=>i===pi?{...x,...patch}:x)}));
              const addPrint=()=>writeCfg(cur=>({...cur,prints:[...(cur.prints||[]),{id:"PR"+Date.now()+Math.floor(Math.random()*1000),material:(imsPrintMaterials||[])[0]?.id||"",areaW:0,areaD:0,qty:1,refImageUrl:"",invId:null}]}));
              const removePrint=(pi)=>writeCfg(cur=>({...cur,prints:(cur.prints||[]).filter((_,i)=>i!==pi)}));
              const sectionBox={marginTop:14,borderTop:`1px solid ${border}`,paddingTop:12};
              // Same resolver as the build card's own truss (see its comment) — this photo still
              // belongs to the active function, so its masking draws from the same palette.
              const activeFabricPaletteStr=activeFnIdx===0?(clientPalette||"Custom"):(extraFunctions[activeFnIdx-1]?.palette||"Custom");
              const maskingColours=anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"masking");
              const maskingColourOptions=azSort([...new Set((structRates?.trussInv?.maskingStock||[]).map(s=>String(s?.colour||"").trim()).filter(Boolean))]);
              return <>
                {!ownsLive&&<div style={{marginTop:14,padding:"8px 12px",borderRadius:9,background:"rgba(201,169,110,0.12)",border:"1px solid rgba(201,169,110,0.45)",fontSize:11.5,color:textP,lineHeight:1.5}}>
                  You're editing this photo's own saved details — not the zone's selected photo, so the build card stays as it is. Save to master writes these to this photo.
                </div>}
                <div style={sectionBox}>
                  {secHead(<IconRuler size={14}/>,"Zone Dimensions","#C9A96E")}
                  {/* trussReserved/stockDateLabel withheld (ownsLive=false): this card edits a
                      photo's own saved details, not necessarily this date's live build — the
                      stock-availability tip only makes sense against THIS date's real commitments,
                      so reusing the live zone's reservations against a photo that may be for a
                      different date entirely would be wrong. The tip still works off the raw
                      catalog count either way. */}
                  <TrussStack S={S} customCeilingField={ownsLive?customCeilingField:noCustomField} k={zk} zc={cfgCur} zm={zm} st={st} sZ={sZ} sD={sD} fmt={fmt} showCosts={showCosts}
                    isDark={isDark} border={border} textP={textP} textS={textS} accent={accent}
                    customMaskingField={ownsLive?customMaskingField:noCustomField} maskOpts={maskingOptions(imsMaskingRates)} trussRates={imsTrussRates} structRates={structRates} scale={scaleFor} guestDiscPct={structDiscountFor(cfgCur,aVenue)?.truss?25:0} guestFabricDiscPct={structDiscountFor(cfgCur,aVenue)?.truss?25:0} maskingColours={maskingColours} fabricPaletteColours={{liza:anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"liza"),curtain:anchorsForPaletteByMaterial(imsPaletteCatalogue,activeFabricPaletteStr,"curtain")}} maskingColourOptions={maskingColourOptions} guestPriceMultiplier={guestPriceMultiplier} fabricChipRepeat={(!ownsLive||activeRepeatBacked)&&repeatCatFor(cfgCur,"truss")} trussRepeat={((!ownsLive||activeRepeatBacked)&&repeatCatFor(cfgCur,"truss"))||!!structDiscountFor(cfgCur,aVenue)?.truss} trussReserved={ownsLive?trussReserved:undefined} stockDateLabel={ownsLive?stockDateLabel:""} />
                  <FloorStack structRates={structRates} S={S} zc={cfgCur} zm={zm} st={st} sZ={sZ} sFD={sFD} fd={fd} fmt={fmt} showCosts={showCosts}
                    isDark={isDark} border={border} accent={accent} textP={textP} textS={textS} imsCarpetMaterials={imsCarpetMaterials} imsPlatformRates={imsPlatformRates} imsCarpetMaterialsPriced={imsCarpetMaterialsPriced} imsPlatformRatesPriced={imsPlatformRatesPriced} scale={scaleFor} openAvailModal={ownsLive?openAvailModal:undefined} zoneKey={zk} guestPriceMultiplier={guestPriceMultiplier} guestDiscPct={structDiscountFor(cfgCur,aVenue)?.platform?25:0}  carpetNewShare={ownsLive?structRates?.carpetNewShare:null} />
                </div>
                <div style={sectionBox}>
                  {secHead(<IconClipboard size={14}/>,"Element Breakdown","#7C3AED",
                    <div className="ael-widget" style={{position:"relative"}}>
                      <SmoothInput value={zoneElSearch[zk]||""} onChange={e=>setZoneElSearch(p=>({...p,[zk]:e.target.value}))} placeholder="Add element..." aria-label="Add element" style={{...S.input,fontSize:12.5,fontWeight:500,padding:"7px 12px",width:250,maxWidth:"60vw",marginBottom:0,border:`1.5px solid ${accent}99`,borderRadius:9}}/>
                      {q&&<div className="ael-widget" style={{position:"absolute",top:"100%",right:0,zIndex:20,width:320,maxHeight:300,overflowY:"auto",marginTop:2,background:cardBg,border:`1px solid ${border}`,borderRadius:8,boxShadow:"0 4px 16px rgba(0,0,0,0.2)"}}>
                        {addMatches.length===0&&<div style={{padding:"8px 10px",fontSize:11.5,color:textS}}>No matches</div>}
                        {addMatches.map(m=><div key={m.key} onClick={()=>{writeEls(list=>[...list,m.make()]);setZoneElSearch(prev=>({...prev,[zk]:""}));}}
                          style={{padding:"7px 10px",fontSize:12,cursor:"pointer",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                          <div style={{width:36,height:36,borderRadius:6,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                            {m.src?<img src={thumbUrl(m.src,36)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span style={{opacity:0.3,display:"flex"}}><IconBox size={14}/></span>}
                          </div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontWeight:500,color:textP,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{m.label}</div>
                            <div style={{fontSize:11,color:textS,marginTop:1}}>{m.sub}</div>
                          </div>
                        </div>)}
                      </div>}
                    </div>)}
                  {els.length===0
                    ? <div style={{fontSize:12,color:textS,textAlign:"center",padding:"14px 0"}}>No elements added yet — search above to add one.</div>
                    : <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {els.map((el,idx)=>{
                        const it=el.invId?(imsInventory||[]).find(i=>i.id===el.invId):null;
                        const src=it?.img||it?.photoUrls?.[0];
                        return <div key={(el.invId||el.patternId||el.mandiId||el.name)+":"+idx} style={{display:"flex",alignItems:"center",gap:10,padding:"6px 8px",borderRadius:8,border:`1px solid ${border}`,background:isDark?"rgba(255,255,255,0.02)":"#fff"}}>
                          <div style={{width:32,height:32,borderRadius:6,overflow:"hidden",flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center"}}>
                            {src?<img src={thumbUrl(src,32)} alt="" style={{width:"100%",height:"100%",objectFit:"cover"}}/>:<span style={{opacity:0.3,display:"flex"}}><IconBox size={13}/></span>}
                          </div>
                          <div style={{flex:1,minWidth:0}}>
                            <div style={{fontSize:12.5,fontWeight:600,color:textP,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{el.name}{el.size?` · ${el.size}`:""}</div>
                            {el.unit&&<div style={{fontSize:10.5,color:textS}}>{el.unit}</div>}
                          </div>
                          <button onClick={()=>setQty(idx,(el.qty||0)-1)} style={{width:26,height:26,borderRadius:6,border:`1px solid ${border}`,background:cardBg,cursor:"pointer",fontSize:14,fontWeight:600,color:textS}}>−</button>
                          <NumField commitOn="pause" min={0} value={el.qty||0} onCommit={n=>setQty(idx,n)} style={{...S.input,width:56,fontSize:12,padding:"4px 6px",textAlign:"center",marginBottom:0}}/>
                          <button onClick={()=>setQty(idx,(el.qty||0)+1)} style={{width:26,height:26,borderRadius:6,border:`1px solid ${border}`,background:cardBg,cursor:"pointer",fontSize:14,fontWeight:600,color:textS}}>+</button>
                          <span onClick={()=>removeEl(idx)} title="Remove" style={{cursor:"pointer",color:"#E11D48",fontWeight:700,fontSize:14,padding:"0 4px"}}>×</span>
                        </div>;
                      })}
                      {showCosts&&<div style={{display:"flex",justifyContent:"flex-end",fontWeight:700,color:textP,fontSize:12.5}}>{fmt(calcElsCost(els,true,cfgCur,{checkAvailability:true,crossFnReusePool:crossFnPool(),zoneKey:zk},aVenue))}</div>}
                    </div>}
                  <div style={{fontSize:10.5,color:textS,marginTop:8}}>Kit components, sizes, paint allocation and floral options are edited on the build card's element list.</div>
                </div>
                <div style={sectionBox}>
                  {secHead(<IconPrinter size={14}/>,"Print","#0369A1",
                    <button onClick={addPrint} style={{padding:"4px 10px",borderRadius:8,border:"1px solid #0EA5E9",background:"rgba(14,165,233,0.14)",color:"#0EA5E9",fontSize:11.5,fontWeight:600,cursor:"pointer"}}>+ Add Print Row</button>)}
                  {prints.length===0
                    ? <div style={{fontSize:12,color:textS,textAlign:"center",padding:"8px 0"}}>No print rows.</div>
                    : <div style={{display:"flex",flexDirection:"column",gap:8}}>
                      {prints.map((p,pi)=>{
                        // imsPrintMaterialsPriced (migration 059) — a since-deleted print material
                        // still resolves its last known rate here instead of ₹0.
                        const mat=(imsPrintMaterialsPriced||[]).find(m=>m.id===p.material);
                        const matDeleted=mat?.catalogueDeleted&&!(imsPrintMaterials||[]).some(m=>m.id===p.material);
                        const sqft=(Number(p.areaW)||0)*(Number(p.areaD)||0);
                        const rate=mat?.ratePerSqft||0;
                        const pq=Math.max(1,Math.round(Number(p.qty)||1));
                        // Same Fixed-Venue/Repeat discount + guestPriceMultiplier fix as the build
                        // card's own Print row above — this draft view showed the raw, undiscounted
                        // figure too.
                        const printDiscPct = structDiscountFor(cfgCur,aVenue)?.print ? 25 : 0;
                        const pCostShown = guestPriceMultiplier * (printDiscPct > 0 ? Math.round(sqft * rate * pq * (1 - printDiscPct / 100)) : sqft * rate * pq);
                        return <div key={p.id||pi} style={{padding:"8px 10px",borderRadius:8,background:isDark?"rgba(14,165,233,0.06)":"rgba(14,165,233,0.05)",border:"1px solid rgba(14,165,233,0.25)"}}>
                          <div style={{display:"flex",alignItems:"center",gap:6,flexWrap:"wrap"}}>
                            <select value={p.material||""} onChange={e=>setPrint(pi,{material:e.target.value})} title={matDeleted?catalogueDeletedTitle({self:true,kind:"structural",name:mat.name,deletedAt:mat.catalogueDeletedAt,parts:[]},{rateText:`₹${mat.ratePerSqft}/sqft`}):undefined} style={{...S.select,fontSize:11.5,padding:"3px 6px",width:"auto"}}>
                              <option value="">Material…</option>
                              {matDeleted&&<option disabled value={mat.id}>⚠ {mat.name} (deleted, ₹{mat.ratePerSqft}/sqft)</option>}
                              {(imsPrintMaterials||[]).map(m=><option key={m.id} value={m.id}>{m.name} (₹{m.ratePerSqft}/sqft)</option>)}
                            </select>
                            <NumField commitOn="pause" min={0} value={p.areaW||""} onCommit={n=>setPrint(pi,{areaW:n})} placeholder="W ft" style={{...S.input,fontSize:11.5,padding:"3px 6px",width:56,marginBottom:0,textAlign:"center"}}/>
                            <span style={{fontSize:11.5,color:textS}}>×</span>
                            <NumField commitOn="pause" min={0} value={p.areaD||""} onCommit={n=>setPrint(pi,{areaD:n})} placeholder="D ft" style={{...S.input,fontSize:11.5,padding:"3px 6px",width:56,marginBottom:0,textAlign:"center"}}/>
                            <span style={{fontSize:11.5,color:textS}}>ft = {sqft?sqft.toFixed(1):0} sqft ×</span>
                            <NumField commitOn="pause" min={1} allowDecimal={false} value={p.qty??1} onCommit={rawQty=>{const nq=Math.max(1,Math.round(rawQty||1));const s=scaleFor;setPrint(pi,{qty:nq,qtyBase:s>1?nq/s:nq});}} style={{...S.input,fontSize:11.5,padding:"3px 6px",width:44,marginBottom:0,textAlign:"center"}}/>
                            {showCosts&&<span style={{fontSize:12,fontWeight:700,color:"#0EA5E9",marginLeft:"auto"}}>{rate>0?fmt(pCostShown):"— pick material"}</span>}
                            <span onClick={()=>removePrint(pi)} style={{cursor:"pointer",color:"#E11D48",fontWeight:700,fontSize:12.5,marginLeft:showCosts?0:"auto"}}>×</span>
                          </div>
                          <PrintRefPhoto value={p.refImageUrl} onChange={url=>setPrint(pi,{refImageUrl:url})} S={S} textS={textS} border={border} accent={accent} />
                        </div>;
                      })}
                    </div>}
                </div>
              </>;
            })()}
          </div>
        </div>
      </div>, document.body);
    })()}

    <div id="build-bottom-nav" style={{display:"flex",justifyContent:"space-between",marginTop:32,scrollMarginBottom:24}}><button onClick={()=>setStep(1)} style={S.btn(false)}>← Browse</button><button onClick={()=>setStep(3)} style={S.btn(true)}>Summary →</button></div>

    {/* Per-element stock availability modal now renders in StudioModals.jsx — shared with the
        Add Production/Buying Item modal, which also triggers openAvailModal via ctx. */}

    {/* ═══ FULL-SCREEN PHOTO LIGHTBOX — tap any zone photo; ‹ › or arrow keys walk the set ═══ */}
    <ExitHold value={lightbox}>{(lightbox, closing) => lightbox && (()=>{
      const items = lightbox.items || [];
      const cur = items[lightbox.idx] || {};
      const many = items.length > 1;
      const navBtn = (side) => ({
        position:"absolute", [side]:12, top:"50%", transform:"translateY(-50%)",
        width:46, height:46, borderRadius:"50%", border:"1px solid rgba(255,255,255,0.25)",
        background:"rgba(0,0,0,0.45)", color:"#fff", fontSize:24, lineHeight:1, cursor:"pointer",
        display:"flex", alignItems:"center", justifyContent:"center", userSelect:"none",
      });
      // Portaled to <body>. The lightbox is written inside the right column, but the collapsed
      // rail strip is a SIBLING of that column and comes after it in the DOM — so the rail's
      // vertical edge painted over the photo. z-index could not settle it: a position:fixed
      // overlay is still confined to the nearest ancestor that makes a stacking context, and it
      // then competes only with that ancestor, not with the rail outside it. Rendering at the
      // body removes the ancestor from the question altogether.
      return createPortal((
      <div className={closing?"ui-overlay-out":"ui-overlay-in"} inert={closing||undefined} onClick={()=>setLightbox(null)} style={{position:"fixed",inset:0,zIndex:10001,background:"rgba(0,0,0,0.9)",display:"flex",alignItems:"center",justifyContent:"center",padding:24,cursor:"zoom-out"}}>
        <span onClick={()=>setLightbox(null)} style={{position:"absolute",top:16,right:20,fontSize:30,lineHeight:1,color:"#fff",cursor:"pointer",fontWeight:300}}>×</span>
        {many&&<span title="Previous (←)" aria-label="Previous photo" onClick={e=>{e.stopPropagation();lightboxStep(-1);}} style={navBtn("left")}>{"‹"}</span>}
        {many&&<span title="Next (→)" aria-label="Next photo" onClick={e=>{e.stopPropagation();lightboxStep(1);}} style={navBtn("right")}>{"›"}</span>}
        {/* An item may carry `details` ([[label, value], …]) — shown in a panel beside the photo. */}
        <div onClick={e=>e.stopPropagation()} style={{display:"flex",flexWrap:"wrap",justifyContent:"center",alignItems:"stretch",gap:16,maxWidth:"94vw",maxHeight:"86vh",overflowY:"auto",cursor:"default"}}>
          <LightboxPhoto key={cur.src} src={cur.src} alt={cur.name||""} style={{maxWidth:cur.details?.length?"min(62vw,100%)":"88vw",maxHeight:"84vh",objectFit:"contain",borderRadius:8,boxShadow:"0 20px 60px rgba(0,0,0,0.6)"}}/>
          {cur.details?.length>0&&(
            <div style={{width:270,flexShrink:0,alignSelf:"center",background:"rgba(255,255,255,0.97)",color:"#1a1a2e",borderRadius:10,padding:"16px 18px",boxShadow:"0 20px 60px rgba(0,0,0,0.5)"}}>
              <div style={{fontSize:16,fontWeight:700,marginBottom:12,lineHeight:1.25}}>{cur.name}</div>
              {cur.details.map(([label,value])=>(
                <div key={label} style={{marginBottom:9}}>
                  <div style={{fontSize:10,fontWeight:600,letterSpacing:"0.06em",textTransform:"uppercase",color:"#8a8aa0"}}>{label}</div>
                  <div style={{fontSize:13,fontWeight:500,lineHeight:1.35}}>{value}</div>
                </div>
              ))}
            </div>
          )}
        </div>
        <div style={{position:"absolute",bottom:18,left:0,right:0,textAlign:"center",color:"#fff",fontSize:13,fontWeight:600,textShadow:"0 1px 4px rgba(0,0,0,0.8)"}}>
          {/* The caption carried the storage filename. Position is what a viewer actually wants here. */}
          {many&&<span style={{fontWeight:400,opacity:0.75}}>{lightbox.idx+1} / {items.length}</span>}
        </div>
      </div>), document.body);
    })()}</ExitHold>

    {/* ═══ MANDI VARIANT PICKER — same visual language as the Availability Checker: a grid of
        photo cards instead of a plain <select>, so picking a flower colour/variant looks and
        feels like picking a specific stock item. ═══ */}
    <ExitHold value={kitPicker}>{(kitPicker, closing) => kitPicker && (()=>{
      const {k,idx}=kitPicker;
      const el=(zoneElements[k]||[])[idx];
      const item=el?.invId?(imsInventory||[]).find(i=>i.id===el.invId):null;
      // Every kit of the sub-category (kitPool): this item's own first, then each other kit item's, by name.
      const pool=kitPool(item,imsInventory);
      // kits customised on other cards of this function (same item, or another kit of its sub-category) - owner ask 2026-12-09
      const customs=customKitsInBuild(zoneElements,item,imsInventory,enabledEls);
      if(!el||(pool.length<2&&!customs.length)) return null;
      const curKit=currentKit(el,item,id=>(imsInventory||[]).find(i=>i.id===id));
      const close=()=>setKitPicker(null);
      // Only the kit - the parts - is exchanged; the element stays its own item (owner ask 2026-11-11: picking Iron Console's kit on a
      // Wooden Console keeps the Wooden Console and loads Iron Console's parts into it). Never merged: the parts become the chosen
      // kit's (its own Kit 1 clears them back to the master). Deal Check's copy of the parts follows at once.
      const pick=(fromItem,kitId)=>{
        if(curKit&&curKit.item.id===fromItem.id&&curKit.kit.id===kitId){close();return;}
        const elems=[...(zoneElements[k]||[])]; if(!elems[idx]||elems[idx].invId!==el.invId){close();return;}
        const withKit=elementWithKit(elems[idx],item,kitId,fromItem);
        const next=withKitPartRepeatRemapped(withKit,elems[idx].kitOverrides??item.subItems,withKit.kitOverrides??item.subItems);
        elems[idx]=next;
        setZoneElements(p=>({...p,[k]:elems}));
        if(setDcKitEdits&&buildElCardKey){const ck=buildElCardKey(k,next.name||"",idx);const fi=activeFnIdx||0;const ov=Array.isArray(next.kitOverrides)?next.kitOverrides:null;setDcKitEdits(prev=>({...prev,[fi]:{...(prev?.[fi]||{}),[ck]:ov}}));persistDcKitEditsNow?.(fi,ck,ov);}
        if(fromItem.id!==item.id) showMsg?.(`${item.name}: ${fromItem.name}'s ${kitVariants(fromItem).find(x=>x.id===kitId)?.name||"kit"} loaded`,"green");
        close();
      };
      const ownSig=Array.isArray(el.kitOverrides)?JSON.stringify(normKitParts(el.kitOverrides)):"";
      const useCustom=(c)=>{
        if(c.sig===ownSig){close();return;}
        const elems=[...(zoneElements[k]||[])]; if(!elems[idx]||elems[idx].invId!==el.invId){close();return;}
        const next=withKitPartRepeatRemapped(elementWithParts(elems[idx],c.parts),elems[idx].kitOverrides??item.subItems,c.parts);
        elems[idx]=next;
        setZoneElements(p=>({...p,[k]:elems}));
        if(setDcKitEdits&&buildElCardKey){const ck=buildElCardKey(k,next.name||"",idx);const fi=activeFnIdx||0;const ov=Array.isArray(next.kitOverrides)?next.kitOverrides:null;setDcKitEdits(prev=>({...prev,[fi]:{...(prev?.[fi]||{}),[ck]:ov}}));persistDcKitEditsNow?.(fi,ck,ov);}
        showMsg?.(`${item.name}: customised kit loaded`,"green");
        close();
      };
      // "✎ Customise": the kit's parts editor right here in the modal (owner report 2026-12-09: it only scrolled to the card, nothing
      // opened to edit). Edits land on this card at once, as the card's own breakdown does (and in Deal Check's copy); the customised
      // kit is then offered under "Customised in this function" to every card with the same kit.
      const editing=!!kitPicker.edit;
      const customise=()=>setKitPicker(p=>p?{...p,edit:true}:p);
      const backToKits=()=>setKitPicker(p=>p?{...p,edit:false}:p);
      const setParts=(next)=>{
        const elems=[...(zoneElements[k]||[])]; if(!elems[idx]||elems[idx].invId!==el.invId) return;
        elems[idx]=markKitCustom(withKitPartRepeatRemapped({...elems[idx],kitOverrides:next},elems[idx].kitOverrides??item.subItems,next??item.subItems));
        setZoneElements(p=>({...p,[k]:elems}));
        if(setDcKitEdits&&buildElCardKey&&el.invId){const ck=buildElCardKey(k,el.name||"",idx);const fi=activeFnIdx||0;setDcKitEdits(prev=>({...prev,[fi]:{...(prev?.[fi]||{}),[ck]:Array.isArray(next)?next:null}}));persistDcKitEditsNow?.(fi,ck,Array.isArray(next)?next:null);}
      };
      const zoneNameOf=(zk)=>customZones.find(cz=>cz.id===zk)?.name||zoneLabelsD[zk]?.label||zk;
      const groups=[];pool.forEach(p=>{const g=groups[groups.length-1];if(g&&g.item.id===p.item.id)g.kits.push(p.kit);else groups.push({item:p.item,kits:[p.kit]});});
      const partOf=(c)=>{if(c.patternId)return {name:"Flowers",photo:"",flower:true};const it=(imsInventory||[]).find(i=>i.id===c.itemId);return {name:it?.name||"Item",photo:it?(it.img||(Array.isArray(it.photoUrls)&&it.photoUrls[0])||""):""};};
      return createPortal((
        <div className={closing?"ui-overlay-out":"ui-overlay-in"} inert={closing||undefined} onClick={close} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(10,10,20,0.75)",display:"flex",alignItems:"center",justifyContent:"center",padding:16}}>
          <div className={(closing?"ui-pop-out":"ui-spring-in")+" ui-press-scope"} role="dialog" aria-label={`Kits of ${item?.name||"this item"}`} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==="Escape")close();}} style={{width:"min(1100px,100%)",maxHeight:"92vh",background:isDark?"#15151f":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between",gap:10}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:14.5,fontWeight:700,color:textP}}>{editing?`✎ Customise kit - ${item?.name||"Kit"}`:`⇄ Exchange kit - ${item?.subCat||item?.name||"Kit"}`}</div>
                <div style={{fontSize:11.5,color:textS,marginTop:3}}>{editing
                  ? `Change qty, remove a part or add one below - it applies to this ${item?.name||"item"} at once. Every other card of this function with the same kit can then pick it under "Customised in this function".`
                  : `${pool.length} kits. ${item?.name} stays - only its parts are replaced by the chosen kit's${!curKit?" (including your own edits to them)":""}. Qty and the rest of the build stay as they are.`}</div>
              </div>
              <div style={{display:"flex",alignItems:"center",gap:8,flexShrink:0}}>
                {editing
                  ? <>
                      <button type="button" onClick={backToKits} style={{padding:"7px 12px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:12.5,fontWeight:600,cursor:"pointer",whiteSpace:"nowrap"}}>← Kits</button>
                      <button type="button" onClick={close} style={{padding:"7px 14px",borderRadius:8,border:"1px solid #4F46E5",background:"#4F46E5",color:"#fff",fontSize:12.5,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>Done</button>
                    </>
                  : <button type="button" onClick={customise} title="Edit this kit's parts here - the customised kit is then offered to every card of this function with the same kit"
                      style={{padding:"7px 12px",borderRadius:8,border:"1px solid #4F46E5",background:"#4F46E5",color:"#fff",fontSize:12.5,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>✎ Customise</button>}
                <button autoFocus onClick={close} aria-label="Close" style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:14.5,cursor:"pointer",flexShrink:0}}>✕</button>
              </div>
            </div>
            {editing?(
            <div style={{padding:"16px 22px",overflowY:"auto",flex:1}}>
              <KitComponentsEditor
                item={item}
                overrides={el.kitOverrides}
                onChange={setParts}
                imsInventory={imsInventory}
                deletedCatalogue={deletedCatalogue}
                flowerPatterns={sharedFloralSettings.flowerPatterns||recipeOnlyPatterns}
                qtyMultiplier={el.qty||1}
                rcSubcatFactors={rcSubcatFactors}
                rcFactorByKey={rcFactorByKey}
                mandiCatalogue={sharedFloralSettings.mandiCatalogue||[]} studioMarkup={Number(sharedFloralSettings.defaultStudioMarkup)||3} elSize={el.size}
                floralRatio={floralRatio} rcFloralModeByKey={rcFloralModeByKey} floralSettings={sharedFloralSettings||{}}
                textP={textP} textS={textS} border={border} cardBg={cardBg} accent={accent} isDark={isDark} fmt={fmt}
              />
            </div>
            ):(
            <div style={{padding:"14px 18px",overflowY:"auto",flex:1,display:"flex",flexDirection:"column",gap:16}}>
              {customs.length>0&&(
              <div>
                <div style={{fontSize:11,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.4,marginBottom:8}}>✎ Customised in this function</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(180px, 1fr))",gap:10}}>
                {customs.map((c,ci)=>{
                  const sel=c.sig===ownSig;
                  const where=[...new Set(c.uses.map(u=>zoneNameOf(u.k)))];
                  return (
                    <button type="button" key={c.sig} onClick={()=>useCustom(c)} aria-pressed={sel}
                      style={{textAlign:"left",cursor:"pointer",padding:12,borderRadius:10,border:sel?"2px solid #4F46E5":"1px solid rgba(79,70,229,0.35)",background:sel?"rgba(79,70,229,0.07)":isDark?"rgba(79,70,229,0.08)":"#F7F7FF",display:"flex",flexDirection:"column",gap:6,color:textP,font:"inherit"}}>
                      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6}}>
                        <span style={{fontSize:13,fontWeight:700}}>Custom kit {customs.length>1?ci+1:""}</span>
                        {sel&&<span style={{fontSize:10,fontWeight:700,color:"#4F46E5"}}>✓ In use</span>}
                      </div>
                      <div style={{fontSize:11,color:textS,lineHeight:1.35}}>{`Used in ${where.join(", ")}`}</div>
                      <div style={{display:"flex",flexDirection:"column",gap:6}}>
                        {c.parts.map((pt0,i)=>{const pt=partOf(pt0);return(
                          <span key={i} style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                            {pt.photo
                              ? <img src={thumbUrl(pt.photo,64)} loading="lazy" decoding="async" alt="" style={{width:32,height:32,borderRadius:6,objectFit:"cover",flexShrink:0,background:isDark?"#1a1a2e":"#eee"}}/>
                              : <span aria-hidden="true" style={{width:32,height:32,borderRadius:6,flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}}>{pt.flower?"🌸":"📦"}</span>}
                            <span style={{fontSize:11.5,color:textS,lineHeight:1.35,overflowWrap:"anywhere",minWidth:0}}>{pt.name} <b style={{color:textP}}>×{Number(pt0.qty)||1}</b></span>
                          </span>);})}
                      </div>
                    </button>
                  );
                })}
                </div>
              </div>
              )}
              {groups.map(g=>(
              <div key={g.item.id}>
                <div style={{fontSize:11,fontWeight:700,color:textS,textTransform:"uppercase",letterSpacing:0.4,marginBottom:8}}>{g.item.id===item.id?`${g.item.name}'s own kits`:`Kits from ${g.item.name}`}</div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(180px, 1fr))",gap:10}}>
              {g.kits.map(kit=>{
                const sel=!!curKit&&curKit.item.id===g.item.id&&curKit.kit.id===kit.id;
                const parts=(Array.isArray(kit.subItems)?kit.subItems:[]).filter(c=>c&&(c.itemId||c.patternId));
                return (
                  <button type="button" key={kit.id} onClick={()=>pick(g.item,kit.id)} aria-pressed={sel}
                    style={{textAlign:"left",cursor:"pointer",padding:12,borderRadius:10,border:sel?"2px solid #4F46E5":`1px solid ${border}`,background:sel?"rgba(79,70,229,0.07)":isDark?"rgba(255,255,255,0.03)":"#FAFAFA",display:"flex",flexDirection:"column",gap:6,color:textP,font:"inherit"}}>
                    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:6}}>
                      <span style={{fontSize:13,fontWeight:700}}>{kit.name}</span>
                      {sel?<span style={{fontSize:10,fontWeight:700,color:"#4F46E5"}}>✓ In use</span>:kit.id==="default"?<span style={{fontSize:10,color:textS}}>default</span>:null}
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:6}}>
                      {/* only the parts, each with its stock photo - the console they would go on stays this element's own */}
                      {parts.map((c,i)=>{const pt=partOf(c);return(
                        <span key={i} style={{display:"flex",alignItems:"center",gap:8,minWidth:0}}>
                          {pt.photo
                            ? <img src={thumbUrl(pt.photo,64)} loading="lazy" decoding="async" alt="" style={{width:32,height:32,borderRadius:6,objectFit:"cover",flexShrink:0,background:isDark?"#1a1a2e":"#eee"}}/>
                            : <span aria-hidden="true" style={{width:32,height:32,borderRadius:6,flexShrink:0,background:isDark?"#1a1a2e":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:14}}>{pt.flower?"🌸":"📦"}</span>}
                          {c._main
                            ? <span style={{fontSize:12,fontWeight:700,color:textP,lineHeight:1.35,overflowWrap:"anywhere",minWidth:0}}>{pt.name}</span>
                            : <span style={{fontSize:11.5,color:textS,lineHeight:1.35,overflowWrap:"anywhere",minWidth:0}}>{pt.name} <b style={{color:textP}}>×{Number(c.qty)||1}</b></span>}
                        </span>);})}
                    </div>
                  </button>
                );
              })}
                </div>
              </div>
              ))}
            </div>
            )}
          </div>
        </div>
      ), document.body);
    })()}</ExitHold>
    {/* "🌸 + Add flowers": every IMS Mandi flower except the greens, one per card, 2x the mandi rate in the flower's own unit.
        A flower with several colours opens its variant picker straight after, as Jaimala's card does. */}
    <ExitHold value={flowerPicker}>{(flowerPicker, closing) => flowerPicker && (()=>{
      const {k,idx}=flowerPicker;
      const mandiStatus=studioMandi?.status||"ok";
      const mandiCat=liveMandiCatalogue;
      const curEl=idx==null?null:(zoneElements[k]||[])[idx];
      const all=mandiCat.filter(isFlowerPickChoice).sort((a,b)=>String(a.name||"").localeCompare(String(b.name||"")));
      // IMS Mandi's own categories (all but the greens), as chips, A-Z, the count beside each
      const cats=[];const nByCat={};
      all.forEach(m=>{const c=String(m.flowerCat||"Other").trim()||"Other";if(!(c in nByCat)){nByCat[c]=0;cats.push(c);}nByCat[c]++;});
      cats.sort((a,b)=>a.localeCompare(b));
      const inCat=flowerPickCat&&nByCat[flowerPickCat]?all.filter(m=>(String(m.flowerCat||"Other").trim()||"Other")===flowerPickCat):all;
      const list=flowerPickQ.trim()?smartFilter(inCat,flowerPickQ,m=>[m.name,m.flowerCat]):inCat;
      const close=()=>{setFlowerPicker(null);setFlowerPickQ("");setFlowerPickCat("");};
      const pick=(m)=>{ close(); placeFlowerPick(k,idx,m); };
      return createPortal((
        <div className={closing?"ui-overlay-out":"ui-overlay-in"} inert={closing||undefined} onClick={close} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(10,10,20,0.75)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className={(closing?"ui-pop-out":"ui-spring-in")+" ui-press-scope"} onClick={e=>e.stopPropagation()} onKeyDown={e=>{if(e.key==="Escape"){e.stopPropagation();close();}}} role="dialog" aria-modal="true" aria-label="Choose a flower" style={{width:"min(720px,100%)",maxHeight:"84vh",background:isDark?"#15151f":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
              <div style={{fontSize:14.5,fontWeight:700,color:textP,flex:1,minWidth:0}}>🌸 {idx==null?"Which flower?":`Change flower${curEl?.name?` (now ${curEl.name})`:""}`}</div>
              <SmoothInput autoFocus value={flowerPickQ} onChange={e=>setFlowerPickQ(e.target.value)} placeholder="Search flowers…"
                style={{width:180,maxWidth:"40vw",padding:"6px 10px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:13,fontFamily:"inherit"}}/>
              <button onClick={close} aria-label="Close" style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:14.5,cursor:"pointer"}}>✕</button>
            </div>
            <div style={{padding:"6px 18px 0",fontSize:11.5,color:textS}}>Every flower in IMS Mandi except greens · booked in its own unit</div>
            {cats.length>1&&<div role="group" aria-label="Flower category" style={{padding:"10px 18px 0",display:"flex",flexWrap:"wrap",gap:6}}>
              {[["",`All ${all.length}`],...cats.map(c=>[c,`${c} ${nByCat[c]}`])].map(([c,label])=>{
                const on=(flowerPickCat&&nByCat[flowerPickCat]?flowerPickCat:"")===c;
                return <button type="button" key={c||"__all"} onClick={()=>setFlowerPickCat(c)} aria-pressed={on}
                  style={{fontSize:12,fontWeight:600,minHeight:32,padding:"6px 12px",borderRadius:999,cursor:"pointer",fontFamily:"inherit",whiteSpace:"nowrap",
                    border:on?"1px solid #DB2777":`1px solid ${border}`,background:on?"#DB2777":"transparent",color:on?"#fff":textP}}>{label}</button>;
              })}
            </div>}
            <div style={{padding:"12px 18px 16px",overflowY:"auto",flex:1}}>
              {list.length===0 && !all.length && mandiStatus==="loading" ? (
                /* still loading: card-shaped placeholders, so the picker reads as on its way, not empty */
                <div aria-busy="true" aria-label="Loading flowers" style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                  {Array.from({length:8}).map((_,i)=>(
                    <div key={i} className="animate-pulse motion-reduce:animate-none" style={{padding:10,borderRadius:10,border:`1px solid ${border}`,display:"flex",flexDirection:"column",gap:8}}>
                      <div style={{height:76,borderRadius:8,background:isDark?"rgba(255,255,255,0.08)":"#ECECEF"}}/>
                      <div style={{height:12,width:"70%",borderRadius:6,background:isDark?"rgba(255,255,255,0.08)":"#ECECEF"}}/>
                      <div style={{height:10,width:"45%",borderRadius:6,background:isDark?"rgba(255,255,255,0.06)":"#F2F2F4"}}/>
                    </div>
                  ))}
                </div>
              ) : list.length===0 && !all.length ? (
                /* nothing came back: say so, and let them try again (a failed read used to look like "no flowers yet") */
                <div style={{padding:30,textAlign:"center",color:textS,fontSize:13}}>
                  <div>{mandiStatus==="error"?"Couldn't load the flowers - check the connection.":"No flowers in IMS Mandi yet."}</div>
                  {loadStudioMandi&&<button type="button" onClick={()=>loadStudioMandi()} style={{marginTop:10,padding:"7px 14px",borderRadius:8,border:"1px solid #DB2777",background:"transparent",color:"#DB2777",fontWeight:600,fontSize:12.5,cursor:"pointer",fontFamily:"inherit"}}>Retry</button>}
                </div>
              ) : list.length===0 ? (
                <div style={{padding:30,textAlign:"center",color:textS,fontSize:13,fontStyle:"italic"}}>{`No flower matches "${flowerPickQ}".`}</div>
              ) : (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                  {list.map(m=>{
                    const isSel=curEl?.mandiId===m.id;
                    const nV=Array.isArray(m.colorVariants)?m.colorVariants.length:0;
                    // most flowers carry their photos on their colours (IMS Mandi), not on the flower itself
                    const ph=m.photoUrl||(Array.isArray(m.colorVariants)?m.colorVariants.find(v=>v?.photoUrl)?.photoUrl:"")||"";
                    return (
                      <button type="button" key={m.id} className="mv-card" onClick={()=>pick(m)} title={`${m.name} - ₹${flowerPickRateOf(m).toLocaleString("en-IN")} per ${m.unit||"bundle"}`}
                        style={{cursor:"pointer",padding:10,borderRadius:10,border:isSel?"2px solid #DB2777":`1px solid ${border}`,textAlign:"left",fontFamily:"inherit",
                          background:isSel?"rgba(219,39,119,0.07)":isDark?"rgba(255,255,255,0.03)":"#FAFAFA",display:"flex",flexDirection:"column",gap:6,position:"relative"}}>
                        {ph
                          ? <img src={fitUrl(ph,150)} loading="lazy" decoding="async" alt={m.name||""} title="Click to see the full photo"
                              onClick={e=>{
                                // the full photo (the card itself picks the flower) - every flower on this list with a photo, so ← → walk them
                                e.stopPropagation();
                                const photoOf=(x)=>x.photoUrl||(Array.isArray(x.colorVariants)?x.colorVariants.find(v=>v?.photoUrl)?.photoUrl:"")||"";
                                const withPhoto=list.filter(x=>photoOf(x));
                                setLightbox({idx:Math.max(0,withPhoto.findIndex(x=>x.id===m.id)),items:withPhoto.map(x=>({src:photoOf(x),name:x.name||"Flower",details:[
                                  ["Rate",`₹${flowerPickRateOf(x).toLocaleString("en-IN")} / ${x.unit||"bundle"}`],
                                  ...(Array.isArray(x.colorVariants)&&x.colorVariants.length>1?[["Colours",String(x.colorVariants.length)]]:[]),
                                ]}))});
                              }}
                              style={{width:"100%",height:70,objectFit:"cover",borderRadius:6,background:isDark?"#1a1a2e":"#eee",cursor:"zoom-in"}}/>
                          : <span style={{width:"100%",height:70,borderRadius:6,background:isDark?"rgba(255,255,255,0.05)":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:textS}}>🌸</span>}
                        <span style={{fontSize:13,fontWeight:600,color:textP,lineHeight:1.2}}>{m.name}</span>
                        <span style={{fontSize:12,color:isDark?"#F59E0B":"#B45309",fontWeight:600}}>₹{flowerPickRateOf(m).toLocaleString("en-IN")}/{m.unit||"bundle"}</span>
                        {(()=>{const per=Number(m.gattharSize)||0;const bits=[per>0&&m.unit!=="piece"?`${per} pcs/${m.unit||"bundle"}`:"",nV>1?`${nV} colours`:""].filter(Boolean);
                          return bits.length?<span style={{fontSize:10.5,color:textS}}>{bits.join(" · ")}</span>:null;})()}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ), document.body);
    })()}</ExitHold>
    <ExitHold value={mandiVariantPicker}>{(mandiVariantPicker, closing) => mandiVariantPicker && (()=>{
      const {k,idx,mandiId}=mandiVariantPicker;
      const mandiCat=liveMandiCatalogue;
      const parent=mandiCat.find(m=>m.id===mandiId);
      const variants=Array.isArray(parent?.colorVariants)?parent.colorVariants:[];
      const el=(zoneElements[k]||[])[idx];
      const pick=(variantId)=>{
        const elems=[...(zoneElements[k]||[])]; if(!elems[idx]) { setMandiVariantPicker(null); return; }
        elems[idx]={...elems[idx],mandiVariantId:variantId};
        setZoneElements(p=>({...p,[k]:elems}));
        setMandiVariantPicker(null);
      };
      return createPortal((
        <div className={closing?"ui-overlay-out":"ui-overlay-in"} inert={closing||undefined} onClick={()=>setMandiVariantPicker(null)} style={{position:"fixed",inset:0,zIndex:10000,background:"rgba(10,10,20,0.75)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className={(closing?"ui-pop-out":"ui-spring-in")+" ui-press-scope"} onClick={e=>e.stopPropagation()} style={{width:"min(640px,100%)",maxHeight:"82vh",background:isDark?"#15151f":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
              <div style={{fontSize:14.5,fontWeight:700,color:textP}}>🌸 Which {parent?.name||"flower"} variant?</div>
              <button onClick={()=>setMandiVariantPicker(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:textP,fontSize:14.5,cursor:"pointer"}}>✕</button>
            </div>
            <div style={{padding:"14px 18px",overflowY:"auto",flex:1}}>
              {variants.length===0 ? (
                <div style={{padding:30,textAlign:"center",color:textS,fontSize:13,fontStyle:"italic"}}>No variants set up for {parent?.name||"this flower"} in IMS Mandi yet.</div>
              ) : (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                  {variants.map(v=>{
                    const isSelected=el?.mandiVariantId===v.variantId;
                    return (
                      <div key={v.variantId} className="mv-card" onClick={()=>pick(v.variantId)}
                        style={{cursor:"pointer",padding:10,borderRadius:10,border:isSelected?"2px solid #9333EA":`1px solid ${border}`,
                          background:isSelected?"#9333EA12":isDark?"rgba(255,255,255,0.03)":"#FAFAFA",display:"flex",flexDirection:"column",gap:6,position:"relative"}}>
                        {isSelected&&<div style={{position:"absolute",top:-6,right:-6,width:22,height:22,borderRadius:"50%",background:"#9333EA",color:"#fff",fontSize:13,display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 2px 6px rgba(0,0,0,0.3)"}}>✓</div>}
                        {v.photoUrl ? (
                          <img src={fitUrl(v.photoUrl, 150)} loading="lazy" decoding="async" alt={v.name||""} title="Click to see the full photo" onClick={e=>{
                            e.stopPropagation();
                            const withPhoto=variants.filter(x=>x.photoUrl);
                            setLightbox({idx:Math.max(0,withPhoto.findIndex(x=>x.variantId===v.variantId)),items:withPhoto.map(x=>({src:x.photoUrl,name:x.name||"Unnamed",details:[
                              ["Flower",parent?.name||"—"],
                              ["Rate",`₹${mandiElUnitPrice(el,parent,x.currentPrice).toLocaleString("en-IN")} / ${parent?.unit||"unit"}`],
                              ["Colour / variant",x.name||"Unnamed"],
                            ]}))});
                          }} style={{width:"100%",height:50,objectFit:"cover",borderRadius:6,background:isDark?"#1a1a2e":"#eee",cursor:"zoom-in"}}/>
                        ) : (
                          <div style={{width:"100%",height:50,borderRadius:6,background:isDark?"rgba(255,255,255,0.05)":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:textS}}>🌸</div>
                        )}
                        <div style={{fontSize:13,fontWeight:600,color:textP,lineHeight:1.2}}>{v.name||"Unnamed"}</div>
                        {/* the rate the build bills: mandi price × (1 + the flower's Markup %), as getElPriceFromMandi */}
                        <div style={{fontSize:12,color:"#F59E0B",fontWeight:600}}>₹{mandiElUnitPrice(el,parent,v.currentPrice).toLocaleString("en-IN")}/{parent?.unit||"unit"}</div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ), document.body);
    })()}</ExitHold>
      </div>{/* /right column */}
      {PRICING_TILE&&pricingReady&&(
        <button type="button" className="bd-est-pill" aria-label={`Live estimate ${fmt(shownTotal)} - show the full estimate`}
          onClick={()=>{ setRightRailOpen(true, true); requestAnimationFrame(()=>document.querySelector(".bd-rail-r")?.scrollIntoView({behavior:"smooth",block:"start"})); }}
          style={{position:"fixed",left:16,bottom:16,zIndex:40,alignItems:"center",gap:8,minHeight:44,padding:"0 16px",borderRadius:22,border:`1px solid ${accent}66`,
            background:isDark?"rgba(20,20,34,0.94)":"rgba(255,253,247,0.96)",color:textP,boxShadow:"0 8px 24px -8px rgba(26,26,46,0.35)",cursor:"pointer",
            fontSize:13,fontWeight:700,fontVariantNumeric:"tabular-nums",backdropFilter:"blur(6px)",WebkitBackdropFilter:"blur(6px)",touchAction:"manipulation"}}>
          <span style={{fontSize:9.5,letterSpacing:1,textTransform:"uppercase",color:textS,fontWeight:700}}>Estimate</span>{fmt(shownTotal)}
        </button>
      )}
      {PRICING_TILE&&(rightRailOpen
        ? <div className="bd-rail bd-rail-r bd-rail-r-in" style={{width:RAIL_W,flexShrink:0,position:"sticky",top:RAIL_TOP,alignSelf:"flex-start"}}>{PRICING_TILE}{jumpToBottomBtn(true)}</div>
        : <>
            {/* the leaving copy of the rail: out of the layout (fixed, at the spot it was) so the tab beside it can already be in place */}
            {rightClosing&&rightRailRect.current&&<div className="bd-rail bd-rail-r bd-rail-ghost bd-rail-r-out" aria-hidden="true"
              style={{"--gx":rightRailRect.current.left+"px","--gy":rightRailRect.current.top+"px","--gw":rightRailRect.current.width+"px"}}>{PRICING_TILE}{jumpToBottomBtn(true)}</div>}
            <div className="bd-tab-in bd-right-tab" style={{flexShrink:0,position:"sticky",top:70,alignSelf:"flex-start",display:"flex",flexDirection:"column",alignItems:"center",gap:8}}>{railTab("right","Live estimate",<IconBolt size={14}/>)}{jumpToBottomBtn(false)}</div>
          </>)}
    </div>{/* /two-column shell */}
  </div>
  );
}
