// ═══════════════════════════════════════════════════════════════
// STUDIO TOP-LEVEL MODALS — faithful rebuild.
// The deal-builder views set modal state (paintPickerTarget, fabricPickerTarget,
// dcCustomModal, videoModal, zoneUploadReview, previewImg) but nothing renders
// them. These blocks live at the END of AmbriStudioInner's return in the
// reference (App_latest.jsx). Transcribed VERBATIM here and driven off `ctx`.
// ═══════════════════════════════════════════════════════════════
import { customSplitStatus, splitQtyValue } from "../../lib/studio/splitQty.js";
import { Fragment, useState, useCallback, useRef, useLayoutEffect } from "react";
import NumField from "../../components/ui/NumField.jsx";
import { IconBox, IconRuler, IconCrown, IconPalette, IconFlower, IconFactory } from "../../components/icons.jsx";
import AllocationPicker from "../../components/studio/AllocationPicker.jsx";
import CustomItemModal from "../../components/studio/CustomItemModal.jsx";
import VideoPlayerModal from "../../components/studio/VideoPlayerModal.jsx";
import KitComponentsEditor from "../../components/shared/KitComponentsEditor.jsx";
import ItemHoverThumb from "../../components/shared/ItemHoverThumb.jsx";
import ClickablePhoto from "../../components/shared/ClickablePhoto.jsx";
import InventoryItemPickerModal from "../../components/shared/InventoryItemPickerModal.jsx";
import PhotoTagFields from "../../components/studio/PhotoTagFields.jsx";
import { getCat, carpetPricingFor, defaultCarpetMatId, CARPET_OFF, trussRateFor, maskingRateFor, maskingOptions, TRUSS_MATERIALS } from "../../lib/studio/taxonomy";
import { calcZoneFabric, resolveFabricAllocation, fabricAnchorsForRow, anchorsForPaletteByMaterial } from "../../lib/studio/pricing";
import { qtyUsedElsewhereInBuild } from "../../lib/studio/dealAvailability";
import { isHiddenSubcat } from "../../lib/rateCard";
import { itemDimsText, priceForInvItem, kitDescendantIds } from "../../lib/ims/helpers";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { AVAIL_THUMB } from "../../lib/studio/prefetchImages.js";
import { reuseAwareAvail } from "../../lib/studio/carpetReuse.js";
import { SkRows } from "../../components/studio/Skeleton.jsx";
import { maxRepaintCostInSubcat } from "../../lib/studio/paint.js";
import { swatchHexFor } from "../../lib/studio/colours.js";

// Short codes for the availability picker's per-venue idle-slack breakdown — substring match
// (case-insensitive) rather than an exact one, so "Ambria Restro"/"Restro"/a future venue-group
// rename all still resolve, instead of only ever matching one exact spelling of each venue name.
const VENUE_SHORT_CODES = [
  { code: "AP", match: "pushpanjali" },
  { code: "AE", match: "exotica" },
  { code: "MKT", match: "manaktala" },
  { code: "AR", match: "restro" },
];
const venueShortCode = (name) => {
  const n = String(name || "").toLowerCase();
  return VENUE_SHORT_CODES.find((v) => n.includes(v.match))?.code || name;
};

// A short item's qty, changed right in a stock gate (owner ask 2026-12-03: "quantity change bhi summary page mai hi ho jaye modal ke through").
// Set writes it on that function's build (StudioApp setGateItemQty) and the gate re-checks.
function GateQtyFix({ need, onSet, textP, textS, border, isDark }) {
  const [v, setV] = useState(String(need ?? ""));
  const n = Math.round(Number(v) * 100) / 100; // decimals for rft / sqft items, as Build's qty box allows
  const ok = v !== "" && Number.isFinite(n) && n >= 0 && n !== (Number(need) || 0);
  return (
    <span style={{display:"inline-flex",alignItems:"center",gap:5,flexShrink:0}}>
      <span style={{fontSize:11,color:textS,fontWeight:600}}>Qty</span>
      <input type="number" min={0} step="any" inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && ok) onSet(n); }}
        aria-label="New quantity" style={{width:56,padding:"5px 6px",borderRadius:7,border:`1px solid ${border}`,background:isDark?"rgba(255,255,255,0.04)":"#fff",color:textP,fontSize:12,fontWeight:600,fontFamily:"inherit",textAlign:"center"}} />
      <button type="button" disabled={!ok} onClick={() => onSet(n)} title={ok ? `Set the qty to ${n} on this build` : "Type a different qty"}
        style={{padding:"6px 10px",borderRadius:7,border:`1px solid ${ok ? "#EF4444" : border}`,background:"transparent",color:ok ? "#EF4444" : textS,fontSize:11.5,fontWeight:700,cursor:ok ? "pointer" : "not-allowed",fontFamily:"inherit"}}>Set</button>
    </span>
  );
}

export default function StudioModals({ ctx }) {
  const {
    // dcCustomModal
    dcCustomModal, setDcCustomModal, dcCustomItems, setDcCustomItems,
    dealCheckData, studioFloralData, rcItems, isDark, border, textP, textS,
    elSelectedPhoto,
    // videoModal
    videoModal, setVideoModal, videoPlaying, setVideoPlaying, videoOverlay, setVideoOverlay,
    showMsg, pickAndLoad, fmt, getFullCost, sourceVideo, sourceEvent, fnSnapHasData, askConfirm,
    // zoneUploadReview
    zoneUploadReview, setZoneUploadReview, closeZoneUploadReview, zoneLabelsD, accent, cardBg, S,
    // Zone list for the review modal's target picker — the upload starts page-level now.
    zoneKeys, enabledEls, customZones,
    // Full taxonomy tag set for the upload-review modal — same fields the Manage → Library editor
    // offers, so a photo uploaded from Build is tagged once here instead of being corrected later.
    taxonomy, TAX_LABELS, leafInhouseVenues, allInhouseVenues, allOutdoorDB, accentText,
    rcIsSMB, calcElsCost, zurElSearch, setZurElSearch, applyZoneUpload,
    // Element Breakdown + Print — same IMS-inventory-driven pricing/search the Library editor and
    // Build's zone editor use, so the upload-review modal reflects the same live system instead of
    // its own smaller Rate-Card-only copy.
    getElPriceFromInventory, getElPriceFromPattern, recipeOnlyPatterns, imsPrintMaterials, imsCarpetMaterials,
    imsTrussRates, imsMaskingRates,
    // previewImg
    previewImg, setPreviewImg,
    // element gallery (zone photo viewer — grid + full-screen)
    elGallery, setElGallery, galleryIdx, setGalleryIdx, setElSelectedPhoto, calcPhotoCost,
    showCosts, elInspo, zoneAiFilling, setZoneAiFilling, aiTagImage, elNotes, setElNotes,
    // paintPickerTarget
    paintPickerTarget, setPaintPickerTarget, zoneElements, setZoneElements,
    imsDefaultPaintCost, activeFnIdx, clientPalette, extraFunctions,
    normalizePaintAllocation, imsColourCatalogue, imsPaletteCatalogue, setImsPaletteCatalogue, savePaletteData,
    isSubcatPaintable, PAINT_TOKENS_FALLBACK,
    // live soft-blocking (used by the zone-upload-review "+ Add element" and kit-component searches)
    collectAllFunctionData, activeFnMeta, activeBlocksForDate, getStudioAvailable, freeOnActiveDate, clientDate, rcSubcatFactors, rcFactorByKey, rcFloralModeByKey, floralRatio,
    // per-element / per-reference stock availability picker — shared by Build's own 📦 icon and
    // the Add Production/Buying Item modal above
    availModal, setAvailModal, openAvailModal, saveAvailPick, saveAvailSplit,
    // Pre-Sold gate (markSold's scanOutOfStockElements, StudioApp.jsx) — a hard block, not a
    // warning, so closing it just cancels the Sold confirm rather than letting it proceed.
    oosGateModal, setOosGateModal, oosGateReason, setOosGateReason, openOosFix, oosGatePushAnywayRef, isAdmin,
    // Pre-Sold gate #2 (markSold's scanTrussStockShortage, StudioApp.jsx) — truss/platform/batta
    // stock instead of a tagged inventory item. Same hard-block treatment, no per-item fix button.
    trussStockGateModal, setTrussStockGateModal,
    carpetPrefGateModal, setCarpetPrefGateModal, openCarpetFix,
    setGateItemQty, swapFromLedgerGate, applyTrussAltFromGate, trussShortAlternatives,
    ledgerStockGateModal, setLedgerStockGateModal,
    // fabricPickerTarget
    fabricPickerTarget, setFabricPickerTarget, fnBuilds, setFnBuilds,
    zoneConfig, setZoneConfig, libItems,
    // premiaGate (👑 Sr. Designer / Platinum gate)
    premiaGate, setPremiaGate, premiaConfig,
    imsInventory,
  } = ctx;
  // Availability modal's "🔀 Split" mode — UI-only, so it stays local rather than riding on the
  // shared availModal ctx object. Keyed to which element the modal is open for, so leftover
  // selections from a previous element (or a previous open of the same one) never carry over.
  const [availSplit, setAvailSplit] = useState(null); // { key: "zoneKey:idx", ids: string[] } | null
  // Live soft-blocking for the zone-upload-review modal — same logic as Build's own zone editor
  // (StudioBuild.jsx's remainingForItem). The staged elements here haven't been written into
  // zoneElements[elKey] yet, so exclude that zone key entirely.
  const zurRemainingForItem = (itemId, elIdx) => {
    const it = (imsInventory || []).find(i => i.id === itemId);
    if (!it || !collectAllFunctionData) return null;
    const fns = collectAllFunctionData();
    const zoneKey = zoneUploadReview?.elKey;
    const exclude = elIdx == null ? { fnIdx: activeFnIdx, zoneKey } : { fnIdx: activeFnIdx, zoneKey, elIdx };
    const usedElsewhere = qtyUsedElsewhereInBuild(itemId, fns, imsInventory, exclude, activeFnMeta?.date || clientDate, activeFnMeta?.venue || fns?.[0]?.fnVenue);
    if (usedElsewhere <= 0) return null;
    // freeOnActiveDate (Fixed Venue day/night sharing + own-hold netting + Fixed-Venue lock, all
    // already folded in — StudioApp.jsx) in preference to the flat getStudioAvailable, same as every
    // StudioBuild.jsx call site already does (round 3 regression review, 2026-11-15, LOW finding —
    // this was the one remaining place still showing a shared item as fully blocked while Build's own
    // canvas showed it free). getStudioAvailable kept as the fallback for the one caller that has no
    // freeOnActiveDate at all.
    const otherEventsAvail = freeOnActiveDate ? freeOnActiveDate(it).free : getStudioAvailable(it, activeBlocksForDate);
    return Math.max(0, otherEventsAvail - usedElsewhere);
  };
  const [zurHoveredElIdx, setZurHoveredElIdx] = useState(null);
  const [zurElHoverImg, setZurElHoverImg] = useState(null);
  const [zurPrintSearch, setZurPrintSearch] = useState({}); // per-print-row "link to inventory item" search text, keyed by print row id
  // Custom Ceiling / Custom Masking picker — { kind: "ceiling"|"masking", ri: null (row 0) | index into dims.trussRows }
  const [zurCustomPicker, setZurCustomPicker] = useState(null);
  // Same guard as Browse's own Customize/Exact Look buttons — this video modal's are the other
  // entry point to pickAndLoad, and skip it entirely without this. See guardedPickAndLoadFromVideo
  // in StudioBrowse.jsx for the full reasoning: loadEvent replaces enabledEls wholesale rather than
  // merging, so customizing off a new reference while the active function already has a build going
  // silently switches its zones off with no confirmation.
  //
  // Reads its inputs through a ref (synced every render below), not a closure over the live values
  // directly, and is itself wrapped in useCallback with an EMPTY dep array — so its own reference
  // never changes. That's what lets VideoPlayerModal.jsx (this function's only caller) be wrapped in
  // React.memo effectively: a memoized component's props must have stable identity across the
  // renders it should SKIP, and a plain arrow function recreated every render would defeat that
  // regardless of how the rest of memoization is set up. See VideoPlayerModal.jsx's own comment for
  // why this mattered (reported YouTube playback lag).
  const guardedPickAndLoadDepsRef = useRef({});
  useLayoutEffect(() => {
    guardedPickAndLoadDepsRef.current = { isFnSwitching: ctx.isFnSwitching, elSelectedPhoto, zoneElements, enabledEls, sourceVideo, sourceEvent, fnSnapHasData, pickAndLoad, askConfirm, showMsg };
  });
  const guardedPickAndLoad = useCallback((ev, targetStep, videoUrl, onLoaded) => {
    const d = guardedPickAndLoadDepsRef.current;
    // ── NOTHING WHILE A FUNCTION IS STILL LOADING ── (BUG-21)
    // The comment above claimed parity with Browse's card buttons, and the body delivered only half
    // of it: the overwrite confirm was here, this check was not. So the popup — the OTHER way into
    // pickAndLoad — was the one path that could fire mid-switch.
    // It has to come FIRST, before the confirm below, and for the reason the confirm cannot cover:
    // that confirm asks "does this function already hold work?" of the LIVE state, and mid-switch
    // that state has been cleared while the incoming one has not landed. The test answers no, the
    // confirm never appears, the load goes through, and the rolling autosave then writes the
    // near-empty build over the session it came from. Refusing is the only safe answer, because
    // mid-switch there is genuinely nothing to judge.
    if (d.isFnSwitching) {
      d.showMsg("Still loading this function — try again in a moment", "red");
      return;
    }
    const liveSnap = { elSelectedPhoto: d.elSelectedPhoto, zoneElements: d.zoneElements, enabledEls: d.enabledEls, sourceVideo: d.sourceVideo, sourceEvent: d.sourceEvent };
    const proceed = () => { d.pickAndLoad(ev, targetStep, videoUrl); if (onLoaded) onLoaded(); };
    if (d.fnSnapHasData(liveSnap)) {
      d.askConfirm(
        "Switch reference and start customizing this instead?",
        proceed,
        { note: "The zones you already turned on for this function will be switched off — their picks aren't deleted from the library, but this build stops using them.", yesLabel: "Switch anyway" }
      );
      return;
    }
    proceed();
  }, []);

  return (<>
      {/* ═══ §26.13 — 🏭/🛒 Production/Buying Custom Item Modal (31 May 2026) ═══ */}
      {dcCustomModal && <CustomItemModal
        config={dcCustomModal}
        customItems={dcCustomItems}
        setCustomItems={setDcCustomItems}
        imsInventory={imsInventory || []}
        isDark={isDark}
        border={border}
        textP={textP}
        textS={textS}
        onClose={() => setDcCustomModal(null)}
        zonePhoto={elSelectedPhoto[dcCustomModal.zoneKey]?.src || ""}
      />}

      {/* ── Per-element / per-reference stock availability modal — image + free count only, pick
          one to book. Only Build's own 📦 icons open this now — the Add Production/Buying Item
          modal above used to share it as an alternate "browse by availability" route to the same
          reference-item state, but that only made sense when the item was chosen via category/
          sub-category dropdowns; its own name search replaced the need for it (see
          CustomItemModal.jsx's redesign note). zIndex still sits above CustomItemModal's (9200)
          for whenever the two happen to be open at once.
          "🔀 Split" is a second mode on the same picker — instead of swapping the element to one
          different item, it divides its qty across 2+ chosen items (e.g. 18 booked as one arch
          design that isn't free splits into 9 of one design + 9 of another that are). Only offered
          for the direct zoneElements path (not the onPick swap used by kit components) and only
          once the element actually has 2+ units to split. ── */}
      {availModal && (() => {
        const modalKey = `${availModal.zoneKey}:${availModal.idx}`;
        const original = !availModal.onPick ? (zoneElements[availModal.zoneKey] || [])[availModal.idx] : null;
        // Two sources for "how many units are we dividing". Build's zoneElements path reads the
        // element it is about to replace; a caller that owns its own storage — Deal Check, whose
        // quantity lives on the card, not in zoneElements — declares it as opts.splitQty.
        // Rounded to 2dp — origQty can be a kit component's per-kit qty now (directly edited via its
        // "× Kits = total" column), and this figure is both displayed verbatim in several spots below
        // and used as the Split math's own input, so ordinary floating-point noise must not leak in.
        const origQty = Math.round(((Number(original?.qty) || Number(availModal.splitQty) || 0)) * 100) / 100;
        // Two separate questions, kept separate on purpose.
        // CAPABLE — is there anywhere to commit a split? The zoneElements path, or an explicit
        // onSplit. This used to be tested as `!onPick`, which stood in for "a real zone element"
        // and only held while CustomItemModal was the sole onPick caller; Deal Check must pass
        // onPick or its pick lands in Build's state, and splits perfectly well. A kit-component
        // swap supplies neither and is still declined outright.
        const splitCapable = (!availModal.onPick || !!availModal.onSplit) && !availModal.multi;
        // Multi-select (carpet preferences): tap up to `max` items; the order tapped is their rank. One Save writes them all.
        const multi = availModal.multi || null;
        // What is being chosen: a carpet for a floor (sqft) by default; an overlay or a cushion cover for an element (pieces) when the caller says so.
        const mNoun = multi?.noun || "carpet";
        const mNeedNoun = multi?.needNoun || "floor";
        const mUnit = availModal.unitLabel || "sqft";
        // Ids that are not in the list that loaded (a carpet since deleted, or filed under another sub-category) are not selectable ghosts: they
        // would count toward the cap and then silently vanish on Save. While the list is still loading the ids are kept as they are.
        const multiIds = multi ? (availModal.multiIds || []).filter(id => availModal.loading || (availModal.items || []).some(x => x.id === id)) : [];
        const MULTI_RANK = ["1st", "2nd", "3rd", "4th", "5th"];
        const toggleMulti = (it) => setAvailModal(m => {
          const ids = (m.multiIds || []).filter(id => (m.items || []).some(x => x.id === id));
          if (ids.includes(it.id)) return { ...m, multiIds: ids.filter(x => x !== it.id), multiNote: "" };
          if (ids.length >= m.multi.max) return { ...m, multiNote: `Up to ${m.multi.max} — tap a selected one to remove it first` };
          return { ...m, multiIds: [...ids, it.id], multiNote: "" };
        });
        // What is saved with each pick is how much of that carpet this floor can actually use on this date: the free stock plus what is already
        // laid at this venue for another event. (Saving the raw free figure made a reusable carpet look short everywhere after the pick.)
        const multiPicks = () => multiIds.map(id => (availModal.items || []).find(x => x.id === id)).filter(Boolean).map(x => ({ id: x.id, name: x.name, free: reuseAwareAvail(x.free, x.reuse?.qty || 0, x.total, 0).avail }));
        // Saving is only possible with a loaded list and at least one carpet in it — never while loading or after a failed load, which would
        // have saved an empty list and cleared the floor's carpets.
        const multiPickList = multi ? multiPicks() : [];
        // Every preference has to be named - all 3, not 1 or 2 (owner ask 2026-12-02: "3 preferences select krni padenge, har jagah").
        // Only when fewer than 3 in the list can be picked at all (short / out of stock and can't be made) is that smaller number enough,
        // or the picker could never be saved.
        const multiShortOf = (it) => {
          const need = multi?.need || 0;
          return need > 0 ? Math.ceil(reuseAwareAvail(it.free, it.reuse?.qty || 0, it.total, need).short) : 0;
        };
        const multiPickable = multi ? (availModal.items || []).filter(it => multiIds.includes(it.id) || (!(it.free <= 0 && it.canMake === false) && multiShortOf(it) === 0)).length : 0;
        const multiRequired = multi ? Math.max(1, Math.min(multi.max, multiPickable)) : 0;
        const canSaveMulti = !availModal.loading && multiPickList.length >= multiRequired;
        // ELIGIBLE — is there more than one unit to divide?
        // Split is now shown whenever it is CAPABLE, and merely disabled when a single unit means
        // there is nothing to divide. Hiding it on qty 1 read as the feature being missing or
        // broken rather than as not applying here — asked about twice before this note existed.
        const splitEligible = splitCapable && origQty >= 2;
        const inSplit = splitEligible && availSplit?.key === modalKey;
        // Hoisted out of the per-candidate map below (it used to be computed again inside it) so the
        // header can show the same "you need X" figure the red/green comparison itself uses — owner
        // report, 2026-11-15: the picker showed each candidate's free stock but never said what this
        // row actually needs, so there was nothing to compare that number against.
        const needQty = Number(availModal.need) || origQty;
        const singleRowCompare = !multi && !inSplit && (!availModal.onPick || availModal.strictAvail);
        const splitIds = inSplit ? availSplit.ids : [];
        const toggleSplitId = (id) => setAvailSplit(s => {
          const ids = s?.key === modalKey ? s.ids : [];
          return { key: modalKey, ids: ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id], qty: s?.key === modalKey ? s.qty : undefined };
        });
        // Live preview of the split — same whole+fraction math as allocateSplit (see StudioApp.jsx),
        // so what's shown here is exactly what Save will produce. origQty can be fractional now (a
        // kit component's per-kit qty, directly edited via its "× Kits = total" column) — any
        // leftover fraction lands on the first part alone, same as allocateSplit, so the parts always
        // sum back to the exact origQty instead of a whole-number floor+remainder silently rounding
        // it up (regression review, 2026-11-15: 2.5 split 2 ways used to preview "2 · 1" while Save
        // actually wrote [1.5, 1]).
        // Own qty per picked item (owner ask 2026-12-10). Until one is typed, each item shows its even share; typing one keeps the
        // others as they were shown. Save needs them to add up to the element's qty (lib/studio/splitQty).
        const evenShare = (() => {
          const n = splitIds.length;
          if (!inSplit || n < 1) return {};
          const whole = Math.floor(origQty), frac = origQty - whole, base = Math.floor(whole / n), rem = whole - base * n;
          return Object.fromEntries(splitIds.map((id, i) => [id, Math.round((base + (i < rem ? 1 : 0) + (i === 0 ? frac : 0)) * 100) / 100]));
        })();
        // Once a qty has been typed, an item picked after that starts at what is still to place (8 as 7 + 1, then a third item
        // starts at 0, not an even share that would overshoot) - QA 2026-12-10.
        const typedQty = availSplit?.qty || null;
        const typedLeft = typedQty ? Math.max(0, Math.round((origQty - splitIds.filter(id => typedQty[id] !== undefined).reduce((t, id) => t + (splitQtyValue(typedQty[id]) || 0), 0)) * 100) / 100) : 0;
        const splitQtyOf = (id) => (typedQty ? (typedQty[id] !== undefined ? typedQty[id] : typedLeft) : evenShare[id]);
        const splitQtyMap = Object.fromEntries(splitIds.map(id => [id, splitQtyOf(id)]));
        const splitStatus = customSplitStatus(origQty, splitIds, splitQtyMap);
        const setSplitQty = (id, v) => setAvailSplit(s => (s?.key === modalKey ? { ...s, qty: { ...splitQtyMap, [id]: v } } : s));
        const closeModal = () => { setAvailModal(null); setAvailSplit(null); };
        // The photo viewer's ‹ › walk the photos of every card in this picker, each with its own details.
        const availDetailsFor = (x) => {
          const used = x.usedIn || [];
          return [
            ["Sub-category", availModal.subcat || "—"],
            ["Free on the event date", `${x.free} of ${x.total ?? x.free} ${availModal.unitLabel || x.unit || "pc"}`],
            ...(x.ownStanding > 0 ? [["Already standing here", `${x.ownStanding}${x.ownVenueName ? ` (${x.ownVenueName})` : ""}`]] : []),
            ...(x.venueSlack?.length ? [["Held by other fixed venues", x.venueSlack.map(s=>`${s.slack} at ${venueShortCode(s.name)}`).join(", ")]] : []),
            ...(x.dims ? [["Size", x.dims]] : []),
            ...(used.length ? [["In use for this guest", used.join(", ")]] : []),
            ...(availModal.hidePrice ? [] : [["Rate", fmt(Math.round(x.price))]]),
          ];
        };
        const availPhotoSet = (availModal.items || []).filter(x => x.photo).map(x => ({ id: x.id, src: x.photo, name: x.name, details: availDetailsFor(x) }));
        return (
        <div className="ui-overlay-in" onClick={closeModal} style={{position:"fixed",inset:0,zIndex:9300,background:"rgba(0,0,0,0.6)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div className="ui-pop-in" onClick={e=>e.stopPropagation()} style={{background:isDark?"#12121F":"#fff",borderRadius:16,border:`1px solid ${border}`,width:"min(900px,95vw)",maxHeight:"85vh",display:"flex",flexDirection:"column",overflow:"hidden",boxShadow:"0 20px 60px rgba(0,0,0,0.4)"}}>
            <div style={{padding:"16px 20px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"flex-start",justifyContent:"space-between",gap:12}}>
              <div>
                <div style={{fontSize:16,fontWeight:700,color:textP}}><IconBox size={14}/> Availability — {availModal.elName}</div>
                <div style={{fontSize:11,color:textS,marginTop:2,letterSpacing:0.3}}>
                  {multi
                    ? <>{availModal.subcat||"—"} · free on {availModal.date||"event date"} · tap {multiRequired} — the order you tap is the order of choice</>
                    : inSplit
                    ? `Splitting ${origQty} × ${availModal.elName} — pick 2 or more items below`
                    : <>{availModal.subcat||"—"} · free on {availModal.date||"event date"} · tap to pick</>}
                </div>
                {/* Owner-reported confusion, 2026-11-15: this picker showed every candidate's free
                    stock but never said what THIS row actually needs, so there was nothing to
                    compare the free numbers against. Shown wherever the red/green comparison itself
                    applies (singleRowCompare) — Split/multi-select already state their own needed
                    figure elsewhere (origQty-per-share, multi.need). */}
                {singleRowCompare && needQty > 0 ? (
                  // Merged with the "already holds" explanation below (same number — showing both as
                  // separate lines read as two different figures, regression review, 2026-11-15).
                  <div style={{fontSize:12.5,color:textP,marginTop:4,fontWeight:700}}>Needed for this build: <span style={{color:accent}}>{needQty}</span> {availModal.unitLabel || "pc"}
                    <span style={{fontSize:10.5,color:textS,fontWeight:400,opacity:0.8}}> — already held by this card, so the counts below exclude it (you're not competing with your own pick)</span>
                  </div>
                ) : (!inSplit && origQty > 0 && (
                  // Number(availModal.need) || origQty, not bare origQty — a kit component's own
                  // origQty/splitQty is deliberately its PER-KIT qty (what Split divides), which
                  // understated what this row really holds across every kit in it (round 3
                  // regression review, 2026-11-15, finding F4).
                  <div style={{fontSize:10.5,color:textS,marginTop:3,opacity:0.8}}>This card already holds {Number(availModal.need) || origQty} — the counts below exclude that (you're not competing with your own pick), so the current item can show its full pool.</div>
                ))}
                {/* Caller-supplied context (e.g. Deal Check's carpet card: "1200 sqft needed") — the
                    modal covers whatever showed this figure behind it, so it's restated here rather
                    than making the caller remember it. Opt-in (opts.neededLabel); most callers (a
                    plain qty swap) have nothing extra to say beyond the subtitle above. */}
                {inSplit && splitIds.length > 0 && (
                  <div style={{marginTop:8,padding:"8px 10px",borderRadius:10,border:`1px solid ${border}`,maxWidth:640}}>
                    <div style={{fontSize:11,fontWeight:700,color:textP,marginBottom:6}}>
                      Qty for each item <span style={{fontWeight:400,color:textS}}>· must add up to {origQty}</span>
                      <span style={{marginLeft:8,fontWeight:700,color:splitStatus.valid?"#059669":"#B91C1C",fontVariantNumeric:"tabular-nums"}}><span aria-live="polite">{splitStatus.sum} / {origQty}</span></span>
                    </div>
                    <div style={{display:"flex",flexDirection:"column",gap:4}}>
                      {splitIds.map(id => {
                        const it = (availModal.items || []).find(x => x.id === id);
                        const q = splitQtyValue(splitQtyMap[id]);
                        // a kit part's split qty is per kit (or in kits) - the stock it needs is that times what one unit takes
                        const perUnit = origQty > 0 ? (Number(availModal.need) || origQty) / origQty : 1;
                        const over = it && q != null && Number(it.free) < q * perUnit;
                        // a pick with a different unit is saved as 1 (saveAvailSplit), whatever is typed
                        const unitDiffers = !!(original && it && (it.unit || original.unit) !== original.unit);
                        return (
                          <label key={id} style={{display:"flex",alignItems:"center",flexWrap:"wrap",columnGap:8,rowGap:2,fontSize:12,color:textP}}>
                            <input type="number" inputMode="decimal" min="0" step="1" value={splitQtyMap[id] ?? ""}
                              onChange={e => setSplitQty(id, e.target.value)}
                              aria-label={`Qty of ${it?.name || "item"}`} aria-invalid={q == null}
                              onWheel={e => e.currentTarget.blur()}
                              style={{width:68,minHeight:38,padding:"4px 8px",borderRadius:7,border:`1px solid ${q == null ? "#EF4444" : border}`,fontSize:13,fontWeight:700,textAlign:"right",fontVariantNumeric:"tabular-nums"}} />
                            <span style={{flex:"1 1 120px",minWidth:0,overflowWrap:"anywhere"}}>{it?.name || id}</span>
                            {it ? <span style={{fontSize:10.5,fontWeight:600,color:over?"#B91C1C":textS,whiteSpace:"nowrap"}}>{it.free} free{over ? " · short" : ""}</span> : null}
                            {unitDiffers ? <span style={{fontSize:10.5,fontWeight:600,color:"#B45309",whiteSpace:"nowrap"}}>different unit ({it.unit}): saved as 1</span> : null}
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
                {availModal.neededLabel && (
                  <div style={{fontSize:11,color:accent,marginTop:3,fontWeight:600}}>{availModal.neededLabel}</div>
                )}
                {/* Who else has this item on the date - the client, the salesperson who sold it and the venue - so a short item says
                    whose event took the stock (StudioApp holdersOnDate). This deal's own reservation is never listed. */}
                {Array.isArray(availModal.heldBy) && availModal.heldBy.length > 0 && (() => {
                  // Owner ask 2026-12-10: the banner has to add up - "10 total, 2 booked" next to a red 7 read as wrong. The sum line
                  // says total - booked = free, and every hold (the day before / after too) gets its own row with date, function, shift.
                  const fmtDay = (d) => { const t = d ? new Date(d + "T00:00:00") : null; return t && !isNaN(t) ? t.toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : (d || "this date"); };
                  const sel = (availModal.items || []).find(x => x.id === availModal.selectedId);
                  const unit = availModal.unitLabel || sel?.unit || "pc";
                  const booked = availModal.heldBy.reduce((s, h) => s + (Number(h.qty) || 0), 0);
                  const total = Number(sel?.total);
                  const free = Number(sel?.free);
                  const known = sel && Number.isFinite(total) && Number.isFinite(free);
                  const otherQty = known ? Math.max(0, total - free - booked) : 0;
                  const short = known && singleRowCompare && needQty > 0 ? Math.max(0, needQty - free) : 0;
                  return (
                    <div style={{marginTop:8,padding:"10px 12px",borderRadius:10,background:"rgba(239,68,68,0.06)",border:"1px solid rgba(239,68,68,0.25)",maxWidth:640}}>
                      <div style={{fontSize:12,fontWeight:800,color:"#B91C1C"}}>
                        Why {availModal.elName} {known ? `has only ${Math.max(0, free)} free` : "is short"} on {fmtDay(availModal.date)}
                      </div>
                      {known && (
                        <div style={{fontSize:11.5,color:textP,marginTop:3,fontVariantNumeric:"tabular-nums"}}>
                          {total} total − {booked} booked{otherQty > 0 ? ` − ${otherQty} kept at fixed venue / blocked in IMS` : ""} = <b>{Math.max(0, free)} free</b>
                          {short > 0 ? <span style={{color:"#B91C1C",fontWeight:700}}> · you need {needQty}, short by {short}</span> : null}
                        </div>
                      )}
                      <div style={{display:"flex",flexDirection:"column",gap:6,marginTop:8,maxHeight:190,overflowY:"auto"}}>
                        {availModal.heldBy.map((h, i) => {
                          const near = h.rel === "before" || h.rel === "after";
                          return (
                            <div key={i} style={{display:"flex",alignItems:"flex-start",gap:10,padding:"6px 8px",borderRadius:8,background:"rgba(255,255,255,0.7)",border:"1px solid rgba(239,68,68,0.15)"}}>
                              <div style={{minWidth:44,textAlign:"center",fontSize:13,fontWeight:800,color:"#B91C1C",fontVariantNumeric:"tabular-nums"}}>{h.qty}<div style={{fontSize:9,fontWeight:600,color:textS}}>{unit}</div></div>
                              <div style={{flex:1,minWidth:0,fontSize:11.5,color:textP,lineHeight:1.45,overflowWrap:"anywhere"}}>
                                <div>
                                  <b>{h.client}</b>
                                  {h.cancelled ? <span style={{color:"#B91C1C",fontWeight:700}}> (cancelled, not released)</span> : null}
                                  {h.salesperson ? <span style={{color:textS}}> · sold by {h.salesperson}</span> : null}
                                </div>
                                <div style={{color:textS}}>
                                  <b style={{color:textP}}>{fmtDay(h.date)}</b>
                                  {h.times ? <> · {h.times}</> : null}
                                  {h.venue ? <> · {h.venue}</> : null}
                                </div>
                                {near ? (
                                  <div style={{marginTop:2,fontSize:10.5,fontWeight:600,color:"#B45309"}}>
                                    {h.rel === "before" ? "Day before" : "Day after"} at {h.venue ? `${h.venue}, ` : ""}another venue: it can't be moved in time for your function, so it counts here
                                  </div>
                                ) : null}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()}
              </div>
              <div style={{display:"flex",alignItems:"center",gap:10,flexShrink:0}}>
                {/* Paint — hands off to the element's existing paint-allocation picker (the same one
                    the 🎨 pill on Build's element row opens). Closes this picker first rather than
                    stacking two dialogs. Only for a Build element (Deal Check's callers pass onPick
                    and have no zone element to paint) and only when this sub-category is paintable —
                    the same rule the Build row uses, with the same keyword fallback when IMS
                    inventory hasn't loaded yet. */}
                {(() => {
                  if (availModal.onPick || availModal.zoneKey == null || availModal.idx == null) return null;
                  const sub = availModal.subcat;
                  // The CURRENT item's own "Paintable" checkbox (IMS Inventory → edit item) is
                  // authoritative when set — a sub-category can mix paintable and non-paintable
                  // items (e.g. a fibre vs. a plastic variant of "the same" pot), and this button
                  // is about THIS element's assigned item specifically, not "does anything in this
                  // subcat take paint". Only an item with no explicit flag (legacy data) falls back
                  // to the broader subcat-wide/keyword heuristic — same fallback order IMS's own
                  // Inventory form uses when displaying an item with paintable left unset.
                  const curItem = availModal.selectedId ? (imsInventory || []).find(i => i.id === availModal.selectedId) : null;
                  // unset = OFF since 2026-10-31 (IMS shows it unticked); only an item with no inventory record falls back
                  const itemPaintable = curItem ? curItem.paintable === true : null;
                  const chk = isSubcatPaintable ? isSubcatPaintable(sub, dealCheckData?.inventory || []) : null;
                  const subPaintable = (chk === null || chk === undefined)
                    ? (PAINT_TOKENS_FALLBACK || []).some(t => String(sub || "").toLowerCase().includes(t))
                    : chk;
                  const paintable = itemPaintable !== null ? itemPaintable : subPaintable;
                  // Always shown, so it never looks missing — dimmed (like Split) when this
                  // item/sub-category can't be painted, with the reason on hover.
                  return (
                    <button disabled={!paintable}
                      onClick={() => { if (!paintable) return; const t = { zoneKey: availModal.zoneKey, elIdx: availModal.idx }; closeModal(); setPaintPickerTarget(t); }}
                      title={paintable ? "Allocate paint colours for this element" : itemPaintable === false ? `"${curItem?.name || availModal.elName}" is marked not paintable in IMS` : `"${sub || "This sub-category"}" isn't paintable — no item in it has a paint cost set in IMS`}
                      style={{padding:"5px 11px",borderRadius:7,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:11,fontWeight:700,whiteSpace:"nowrap",display:"inline-flex",alignItems:"center",gap:5,
                        opacity:paintable?1:0.42,cursor:paintable?"pointer":"not-allowed"}}>
                      <IconPalette size={12}/> Paint
                    </button>
                  );
                })()}
                {splitCapable && (
                  <button
                    disabled={!splitEligible}
                    onClick={() => { if (!splitEligible) return; setAvailSplit(inSplit ? null : { key: modalKey, ids: [] }); }}
                    title={!splitEligible
                      ? `Splitting needs 2 or more units — this one is ${origQty || 1}. Raise its qty in Build to divide it across items.`
                      : inSplit ? "Back to picking a single replacement item" : `Divide this element's ${origQty} across 2 or more items instead of swapping to just one`}
                    style={{padding:"5px 11px",borderRadius:7,border:`1px solid ${inSplit?accent:border}`,background:inSplit?`${accent}18`:"transparent",color:inSplit?accent:textS,fontSize:11,fontWeight:700,whiteSpace:"nowrap",
                      // Reads as unavailable rather than as broken: dimmed, not-allowed, and the
                      // title says why and what to do about it.
                      opacity:splitEligible?1:0.42,cursor:splitEligible?"pointer":"not-allowed"}}
                  >🔀 {inSplit ? "Cancel split" : "Split"}</button>
                )}
                {/* Save sits up here, by the close (owner ask 2026-12-02) - "Save to all" stays at the foot. Split keeps its own
                    "Save Split" at the foot. */}
                {multi
                  ? <button onClick={()=>{if(!canSaveMulti)return;multi.onSave&&multi.onSave(multiPickList, availModal.items);closeModal();}} disabled={!canSaveMulti}
                      title={canSaveMulti ? undefined : availModal.loading ? "Still loading…" : `Pick ${multiRequired} — ${multiPickList.length} picked so far`}
                      style={{padding:"6px 16px",borderRadius:8,border:"none",background:canSaveMulti?"#059669":"#6B7280",color:"#fff",fontSize:12,fontWeight:700,cursor:canSaveMulti?"pointer":"default",whiteSpace:"nowrap"}}>Save{multiPickList.length?` (${multiPickList.length})`:""}</button>
                  : !inSplit && <button onClick={()=>{saveAvailPick();setAvailSplit(null);}} style={{padding:"6px 16px",borderRadius:8,border:"none",background:"#059669",color:"#fff",fontSize:12,fontWeight:700,cursor:"pointer",whiteSpace:"nowrap"}}>Save</button>}
                <span onClick={closeModal} style={{cursor:"pointer",fontSize:22,color:textS,lineHeight:1}}>×</span>
              </div>
            </div>
            <div style={{padding:16,overflowY:"auto",flex:1}}>
              {availModal.loading ? (
                <SkRows n={6} label="Loading availability" />
              ) : availModal.loadError ? (
                <div role="alert" style={{padding:"40px 16px",textAlign:"center",fontSize:13,color:"#B91C1C"}}>
                  Couldn't load availability for "{availModal.subcat||"this sub-category"}". Close this and open it again.
                  <div style={{marginTop:6,fontSize:11,color:textS,overflowWrap:"anywhere"}}>{availModal.loadError}</div>
                </div>
              ) : (availModal.items.length===0 ? (
                <div style={{padding:"48px 0",textAlign:"center",color:textS,fontSize:13}}>No inventory found in "{availModal.subcat||"this sub-category"}".</div>
              ) : (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(150px,1fr))",gap:12}}>
                  {availModal.items.map(it=>{
                    const sel = multi ? multiIds.includes(it.id) : inSplit ? splitIds.includes(it.id) : availModal.selectedId===it.id;
                    // Red means "free is less than what THIS row needs", not just "nothing at
                    // all" — a candidate with 6 free for a row needing 10 used to read fully green
                    // (only free<=0 turned it red), so picking it came back as "4 out of stock" the
                    // instant Build re-priced the row, directly contradicting what the picker had
                    // just shown (owner-reported, 2026-11-15). needQty (not origQty) is the real
                    // total this candidate must cover — origQty is also what Split divides, and for
                    // a kit component that's deliberately its PER-KIT qty, not per-kit × kit-count;
                    // availModal.need carries the separate real total for that case (StudioApp.jsx's
                    // openAvailModal), falling back to origQty everywhere else, where the two already
                    // agree. Scoped to the one path where needQty reliably means "the whole amount
                    // this candidate must cover": the plain Build zoneElements swap (no onPick, not a
                    // split, not multi/carpet), or an onPick caller that explicitly opts in via
                    // strictAvail once it both passes the real need AND properly excludes its own
                    // row from its candidates' free count (Deal Check's card swap, a kit component
                    // swap — both via opts.availFn). Split divides origQty across 2+ items, so each
                    // candidate only needs a SHARE of it, not all of it (regression review,
                    // 2026-11-15: this previously made every item with less than the full qty free
                    // unpickable, breaking Split for exactly the shortage case it exists for). Multi/
                    // carpet mode already makes its own comparison (needSqft/shortBy below). None of
                    // this affects `unpickable` below, which still uses the unconditional old rule —
                    // see its own note.
                    // needQty/singleRowCompare are hoisted above (outside this map) so the header can
                    // show the same figure.
                    const out = (singleRowCompare && needQty > 0) ? it.free < needQty : it.free<=0;
                    // Deliberately NOT `out && canMake===false` — unpickable must stay keyed to the
                    // unconditional "is there truly zero free" read even where `out` above is now
                    // the stricter need-based one, so a candidate Build would actually accept in
                    // full (e.g. covered by its own cross-function same-day/next-day reuse credit,
                    // which this picker doesn't model) never gets greyed out and inert over a
                    // shortfall that isn't real (regression review, 2026-11-15). Out of stock AND
                    // can't be made in production (IMS Inventory's "Can be made" checkbox, default
                    // on) is genuinely unpickable, not a shortfall Build can price at cost%.
                    const unpickable = it.free<=0 && it.canMake === false;
                    // Multi-select with a size (carpet preferences): free is already for THIS date (other events' holds are off it),
                    // so a carpet with less free than the floor needs is short — marked, and it cannot be added. One already
                    // chosen stays removable.
                    const needSqft = multi ? (multi.need || 0) : 0;
                    // Same venue, same date: a carpet already laid for another event stays down, so what is held there counts as usable here.
                    const reuse = multi ? it.reuse : null;
                    const reuseNote = reuse ? [...(reuse.siblings || []), ...(reuse.who || [])] : [];
                    const shortBy = needSqft > 0 ? Math.ceil(reuseAwareAvail(it.free, reuse?.qty || 0, it.total, needSqft).short) : 0;
                    const blockedShort = shortBy > 0 && !sel;
                    // Another event's hold at this venue adds to what can be used, so it is always worth showing; another function of the same deal
                    // adds nothing, so it is only a pointer and never sits beside a SHORT.
                    const reuseShown = reuseNote.length > 0 && ((reuse?.qty || 0) > 0 || shortBy === 0);
                    // Already placed somewhere else for this same guest (another zone/function of
                    // the deal) — picking it here would be a swap of that piece, so flag it orange.
                    const usedIn = it.usedIn || [];
                    const swap = usedIn.length > 0;
                    const SWAP = "#F97316";
                    return (
                      <div key={it.id} className="ui-hover-grow" onClick={()=>{ if (!sel && (unpickable || blockedShort)) return; /* a picked one always un-picks (owner ask 2026-12-03: a kit part's choice could not be deselected - its stock read 0) */ multi ? toggleMulti(it) : inSplit ? toggleSplitId(it.id) : setAvailModal(m=>({...m,selectedId: sel?null:it.id})); }}
                        title={sel && multi ? "Tap to remove this choice" : blockedShort ? `Short for this date — only ${it.free} ${mUnit} free, this ${mNeedNoun} needs ${needSqft}` : unpickable ? "Out of stock and can't be made in production — pick a different item" : (singleRowCompare && out) ? `Only ${it.free} free — this needs ${needQty}, the rest prices at the production cost% rate` : swap ? `Already used for this guest: ${usedIn.join(" · ")}` : it.venueSlack?.length ? `Allocated to other Fixed Venues (not counted as free): ${it.venueSlack.map(s=>`${s.slack} ${s.name}`).join(" · ")}` : undefined}
                        style={{cursor:(!sel&&(unpickable||blockedShort))?"not-allowed":"pointer",borderRadius:12,overflow:"hidden",border:`2px solid ${sel?"#059669":(swap||reuseShown)?SWAP:border}`,background:isDark?"#0F0F1A":"#FAFAFA",position:"relative",opacity:(!sel&&(unpickable||blockedShort))?0.55:1}}>
                        {sel&&<span style={{position:"absolute",top:6,left:6,zIndex:2,fontSize:multi?10.5:9,fontWeight:700,padding:"2px 7px",borderRadius:6,background:"#059669",color:"#fff"}}>{multi?`${MULTI_RANK[multiIds.indexOf(it.id)]||multiIds.indexOf(it.id)+1} choice`:"✓"}</span>}
                        <div title="Free on the event date" style={{position:"absolute",top:6,right:6,zIndex:2,fontSize:12,fontWeight:800,minWidth:22,textAlign:"center",padding:"2px 7px",borderRadius:8,background:out?"rgba(239,68,68,0.92)":"rgba(16,185,129,0.92)",color:"#fff"}}>{it.free}</div>
                        {it.photo ? <ClickablePhoto src={it.photo} thumbSize={AVAIL_THUMB} name={it.name}
                          style={{width:"100%",height:120,objectFit:"cover",display:"block",opacity:out?0.5:1}}
                          set={availPhotoSet} startIndex={availPhotoSet.findIndex(x => x.id === it.id)}/> : <div style={{width:"100%",height:120,display:"flex",alignItems:"center",justifyContent:"center",fontSize:30,background:isDark?"#1a1a2e":"#eee"}}><IconBox size={22}/></div>}
                        <div style={{padding:"8px 10px"}}>
                          <div style={{fontSize:11,fontWeight:600,color:textP,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>{it.name}</div>
                          {/* Can this item be repainted (owner ask 2026-11-14)? Same rule as Build's paint pill: ticked
                              "can be painted" in IMS and a repaint rate (its own, else its sub-category's highest). */}
                          {(() => {
                            const inv = (imsInventory || []).find(x => String(x.id) === String(it.id));
                            if (!inv || inv.paintable !== true) return null;
                            const rate = Number(inv.paintCost) > 0 ? Number(inv.paintCost) : maxRepaintCostInSubcat(inv.subCat || inv.subcategory || "", imsInventory || [], 0);
                            if (!(rate > 0)) return null;
                            const base = inv.baseColour || "Ivory";
                            return (
                              <div title={`Can be painted — ships ${base}; repaint ₹${rate.toLocaleString("en-IN")} per piece per colour`}
                                style={{display:"inline-flex",alignItems:"center",gap:3,marginTop:2,padding:"1px 6px",borderRadius:999,fontSize:9,fontWeight:700,color:"#BE185D",background:isDark?"rgba(236,72,153,0.15)":"#FDF2F8",border:"1px solid #F9A8D4",whiteSpace:"nowrap",maxWidth:"100%",overflow:"hidden",textOverflow:"ellipsis"}}>
                                🎨 Paintable · {base} · ₹{rate.toLocaleString("en-IN")}
                              </div>
                            );
                          })()}
                          {unpickable && <div style={{fontSize:8.5,marginTop:1,color:"#EF4444",fontWeight:700}}>Out of stock — can't be made</div>}
                          {shortBy > 0 && <div style={{fontSize:9.5,marginTop:2,color:"#EF4444",fontWeight:800}}>SHORT {shortBy} {mUnit} · needs {needSqft}{sel ? " · tap to remove" : ""}</div>}
                          {reuseShown && <div style={{fontSize:9,marginTop:2,color:SWAP,fontWeight:700}} title="Already laid at this venue on this date for another event — it stays down, so it can be reused here">⇄ In use at this venue today: {reuseNote.join(", ")}{reuse?.qty > 0 ? ` · ${Math.round(reuse.qty)} ${mUnit} laid` : ""} — reusable</div>}
                          {/* The corner badge is deliberately a bare number (no room for a unit in a
                              22px-wide tag) — this line spells it out. availModal.unitLabel is a
                              caller override (Deal Check's carpet picker passes "sqft") for when the
                              raw inventory unit field doesn't say what this qty actually means here —
                              a carpet's own `unit` is often a generic "Piece" (how it's counted on
                              the shelf) even though every carpet cost calc in this app (calcZoneCarpet,
                              the split editor's own "sqft avail") treats its qty as total sqft
                              already, so "Piece" was mislabeling the exact same 42 as a count of rugs
                              instead of the sqft that number has always meant. */}
                          <div style={{fontSize:9.5,marginTop:2,color:out?"#EF4444":"#059669",fontWeight:600}}>{it.total ?? it.free} {availModal.unitLabel || it.unit || "pc"} total</div>
                          {/* Needed qty restated on every card (not just the header) so each one's free
                              count has something to be compared against without hovering for the
                              tooltip — owner report, 2026-11-15. */}
                          {singleRowCompare && needQty > 0 && (
                            <div style={{fontSize:9.5,marginTop:1,color:out?"#EF4444":textS,fontWeight:700}}>needs {needQty}</div>
                          )}
                          {/* This venue's OWN standing stock — already folded into the green free
                              badge above (availableAtVenue's own-venue skip), with nothing saying so
                              until now. Without this line, a venue's own fixed-standing units looked
                              like they'd vanished, the exact opposite of what's actually happening. */}
                          {it.ownStanding > 0 && (
                            <div style={{fontSize:8.5,marginTop:1,color:"#059669",fontWeight:600}}>✓ {it.ownStanding} already standing here{it.ownVenueName ? ` (${it.ownVenueName})` : ""}</div>
                          )}
                          {/* Stock allocated to OTHER Fixed Venues — excluded from the free badge (see
                              openAvailModal in StudioApp.jsx), listed here so it's visible rather than
                              silently vanishing from the count. */}
                          {it.venueSlack?.length > 0 && (
                            <div style={{fontSize:8.5,marginTop:1,color:textS}}>{it.venueSlack.map(s=>`${s.slack} at ${venueShortCode(s.name)}`).join(", ")} (fixed venue)</div>
                          )}
                          {it.dims && <div style={{fontSize:9,color:textS,marginTop:2}}><IconRuler size={9}/> {it.dims}</div>}
                          {swap && (
                            <div style={{fontSize:8.5,marginTop:2,color:SWAP,fontWeight:700,overflow:"hidden",textOverflow:"ellipsis",whiteSpace:"nowrap"}}>⇄ In use: {usedIn.join(", ")}</div>
                          )}
                          {!availModal.hidePrice && <div style={{fontSize:11,fontWeight:700,color:swap?SWAP:accent,marginTop:2}}>{fmt(Math.round(it.price))}</div>}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
            <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
              <span style={{fontSize:10,color:textS}}>
                {multi
                  ? <><b style={{color:multiPickList.length>=multiRequired?"#059669":"#B45309"}}>{multiIds.length} of {multiRequired} selected{multiPickList.length<multiRequired?` — pick all ${multiRequired} to save`:""}</b>{multiRequired < multi.max ? ` (only ${multiRequired} can be picked on this date)` : ""}{multi.need > 0 ? ` — ${(/^[aeiou]/i.test(mNoun) ? "an " : "a ") + mNoun} with less free on this date than the ${multi.need} ${mUnit} this ${mNeedNoun} needs is marked short and cannot be picked.${mNoun === "carpet" ? " Orange = already laid at this venue today, so it can be reused" : " Each choice must be able to supply the whole quantity"}` : ""}{availModal.pickHint ? ` — ${availModal.pickHint}` : ""}{availModal.multiNote && <b style={{color:"#B45309",marginLeft:6}}>{availModal.multiNote}</b>}</>
                  : inSplit
                  ? (splitIds.length >= 2
                    ? (splitStatus.valid ? `${splitIds.length} items · ${splitIds.map(id => splitQtyMap[id]).join(" + ")} = ${origQty}` : <b style={{color:"#B91C1C"}}>{splitStatus.left > 0 ? `${splitStatus.left} still to place` : `${-splitStatus.left} too many`}: the split must add up to {origQty}</b>)
                    : "Select 2 or more items to split into")
                  : (availModal.onPick ? (availModal.pickHint || "Pick an item to swap to.") : (availModal.selectedId ? "This item will be booked in Deal Check for this element." : "Pick an item to book it — or clear the current pin."))}
              </span>
              <div style={{display:"flex",gap:8}}>
                <button onClick={closeModal} style={{padding:"8px 16px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:600,cursor:"pointer"}}>Cancel</button>
                {multi
                  ? <>
                    {multi.onSaveAll && <button onClick={()=>{if(!canSaveMulti)return;multi.onSaveAll(multiPickList, availModal.items);closeModal();}} disabled={!canSaveMulti}
                      title={canSaveMulti?(multi.saveAllTitle||`Use these ${multiPickList.length} on every carpeted floor of this function — stock decides which ones show short`):availModal.loading?"Still loading…":`Pick ${multiRequired} first`}
                      style={{padding:"8px 14px",borderRadius:8,border:"1px solid #059669",background:"transparent",color:canSaveMulti?"#059669":"#9CA3AF",fontSize:12,fontWeight:700,cursor:canSaveMulti?"pointer":"not-allowed"}}>Save to all</button>}
                  </>
                  : inSplit
                  ? <button onClick={()=>{if(!splitStatus.valid)return;saveAvailSplit(splitIds, splitQtyMap);setAvailSplit(null);}} disabled={!splitStatus.valid} style={{padding:"8px 18px",borderRadius:8,border:"none",background:!splitStatus.valid?"#6B7280":"#059669",color:"#fff",fontSize:12,fontWeight:700,cursor:!splitStatus.valid?"default":"pointer"}}>Save Split{splitIds.length>=2?` (${splitIds.length})`:""}</button>
                  : <>
                    {/* Carpet only (the caller passes onPickAll): the same pick on every carpeted floor
                        of this function, as far as the stock goes — floors past it show short in Build. */}
                    {availModal.onPickAll && (()=>{const pick=(availModal.items||[]).find(i=>i.id===availModal.selectedId);return(
                      <button onClick={()=>{if(!pick)return;availModal.onPickAll(pick);closeModal();setAvailSplit(null);}} disabled={!pick}
                        title={pick?`Use ${pick.name} on every carpeted floor — ${pick.free} sqft free; floors beyond that are marked short`:"Pick a carpet first"}
                        style={{padding:"8px 14px",borderRadius:8,border:"1px solid #059669",background:"transparent",color:pick?"#059669":"#9CA3AF",fontSize:12,fontWeight:700,cursor:pick?"pointer":"not-allowed"}}>Save to all</button>);})()}
                  </>}
              </div>
            </div>
          </div>
        </div>
        );
      })()}

      {/* Pre-Sold gate — scanOutOfStockElements (StudioApp.jsx) scans the whole build and opens this
          when anything is both short and can't be made in production (canFulfillShortfall,
          lib/rateCard.js). Four call sites, same array/modal, different wording via oosGateReason:
          markSold and applyBookedChanges open it in place of their usual confirm dialog (deliberately
          no "Sold anyway" — closing it just cancels the confirm, same as a missing name/date/venue
          does above it); runDealCheckGenerate's own sold-deal reconcile (its auto-fill fires every
          time Deal Check runs, but only POPS THIS MODAL when it's visibly open — an unseen background
          run, e.g. woken by a plain Build edit, toasts instead; see autoFillDecision,
          lib/studio/dealCheckAutoFill.js) opens it with no confirm dialog pending at all — it just
          refuses that one write into the real `blocks` table and leaves whatever was already reserved
          as-is;
          DealCheckOverlay.jsx's explicit "📤 push to IMS" button (syncToOps) opens it the same way,
          defense-in-depth on a push that is display-only to begin with (no `blocks` write of its own).
          The 📦 button opens the availability picker right here (openOosFix, StudioApp.jsx) —
          switching to the flagged element's own function tab first if it isn't the active one —
          instead of the old "Go fix" that only switched tabs and left the salesperson to hunt the
          element down by hand. */}
      {oosGateModal && oosGateModal.length > 0 && (() => {
        // Wording branches on WHY the gate fired (oosGateReason, set alongside oosGateModal at each
        // of its four call sites — markSold/applyBookedChanges/runDealCheckGenerate, StudioApp.jsx,
        // and syncToOps, DealCheckOverlay.jsx) without reshaping oosGateModal itself — it's still
        // read elsewhere as a bare array via .length/.flatMap.
        const headline = oosGateReason === "dealCheckAutoSync" ? "Items out of stock — stock not updated"
          : oosGateReason === "syncToOps" ? "Can't push to IMS — items out of stock"
          : "Can't confirm — items out of stock";
        const body = oosGateReason === "dealCheckAutoSync"
          ? "These items are out of stock for this date and can't be made in production. The last change to this build couldn't be reserved — pick an alternative below, or the reserved stock stays at whatever was already confirmed until this is fixed."
          : oosGateReason === "syncToOps"
          ? "These items are out of stock for this date and can't be made in production. Pick an alternative below for each one before pushing this department breakdown to IMS Dept Ops."
          : "These items are out of stock for this date and can't be made in production. Pick an alternative below for each one before this deal can be marked Sold.";
        // A booked deal's change that could not be reserved (owner ask 2026-11-17): no Close and no click-outside - it stays
        // until every row is fixed (each Fix re-checks; the last one closes it). Sold / push-to-IMS keep their Close: closing
        // those only cancels that one action.
        // Unlocked again (owner ask 2026-11-18): a booked deal's gate now lists only shortages NEW since it was last shown (StudioApp),
        // and some of those (stock held at Fixed Venues) are not the salesperson's to fix - a gate with no way out stranded them.
        const locked = false;
        return (
      <div onClick={locked ? undefined : () => { if (oosGatePushAnywayRef) oosGatePushAnywayRef.current = null; setOosGateModal(null); setOosGateReason(null); }} style={{position:"fixed",inset:0,zIndex:9400,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div onClick={e => e.stopPropagation()} style={{width:"min(520px, 100%)",maxHeight:"80vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"18px 20px",borderBottom:`1px solid ${border}`}}>
              <div style={{fontSize:16,fontWeight:700,color:"#EF4444",display:"flex",alignItems:"center",gap:8}}><IconBox size={16}/> {headline}</div>
              <div style={{fontSize:12.5,color:textS,marginTop:6,lineHeight:1.5}}>{body}</div>
            </div>
            <div style={{padding:"4px 20px",overflowY:"auto",flex:1}}>
              {/* One row per thing that is short: the item itself, and each short part of a kit on its own row, whose Fix opens the
                  picker on that part (Pearl Mala), not on the kit around it (the Console). */}
              {(() => { const rows = oosGateModal.flatMap((f) => { const parts = Array.isArray(f.shortParts) ? f.shortParts : []; const out = [...(f.itemOut || !parts.length ? [f] : []), ...parts.map((p) => ({ ...f, partId: p.id, partName: p.name, partNeed: p.need }))]; return out; }); return rows.map((f, i) => (
                <div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:i<rows.length-1?`1px solid ${border}`:"none"}}>
                  {/* What is short, by name (owner ask): the item itself, or for a kit the part(s) inside it that are short - with
                      a small line saying which function and date it is short on, so a real shortage (another event that day) is told
                      apart at a glance. Fix still opens the right element. */}
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:600,color:textP,whiteSpace:"normal"}}>
                      {f.partId ? f.partName : f.name}
                      {/* Qty needed — a kit part's own need (partNeed) or the plain item's el.qty
                          (need) — so it's clear how much is short, not just that something is
                          (owner ask, 2026-11-15). */}
                      {(() => { const raw = Number(f.partId ? f.partNeed : f.need) || 0; const n = Math.round(raw * 100) / 100; return n > 0 ? <span style={{color:"#EF4444",fontWeight:700}}> — need {n}</span> : null; })()}
                    </div>
                    {f.partId && <div style={{fontSize:11,color:textS,marginTop:2}}>in {f.name}</div>}
                    {/* WHERE it is short (owner ask 2026-11-17): on a multi-function deal the function (its number and name), its
                        date and the zone - Fix opens it there, but the salesperson has to know which build this row is about */}
                    <div style={{fontSize:11.5,color:textP,marginTop:3,display:"flex",flexWrap:"wrap",gap:"2px 6px",alignItems:"center"}}>
                      <span style={{fontWeight:700,color:accent||"#7C3AED"}}>{(extraFunctions||[]).length > 0 && typeof f.fnIdx === "number" ? `Function ${f.fnIdx + 1}${f.fnLabel && f.fnLabel !== `Function ${f.fnIdx + 1}` ? `: ${f.fnLabel}` : ""}` : (f.fnLabel || "")}</span>
                      {f.fnDate && <span style={{color:textS}}>· {new Date(f.fnDate + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}
                      {f.zoneLabel && <span style={{color:textS}}>· {f.zoneLabel}</span>}
                    </div>
                  </div>
                  <span style={{display:"inline-flex",alignItems:"center",gap:8,flexWrap:"wrap",justifyContent:"flex-end"}}>
                  {!f.partId && setGateItemQty && <GateQtyFix key={`${f.fnIdx}|${f.zoneKey}|${f.idx}|${f.need}`} need={f.need} onSet={(n) => setGateItemQty(f, "oos", n)} textP={textP} textS={textS} border={border} isDark={isDark} />}
                  <button onClick={() => openOosFix(f)} title={f.partId ? `Pick an alternative for ${f.partName} inside ${f.name}` : "Pick an alternative item"} style={{padding:"6px 12px",borderRadius:7,border:"none",background:"#EF4444",color:"#fff",fontSize:11.5,fontWeight:700,cursor:"pointer",flexShrink:0,display:"inline-flex",alignItems:"center",gap:5}}><IconBox size={12}/> Fix</button></span>
                </div>
              )); })()}
            </div>
            <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,textAlign:"right"}}>
              {locked
                ? <div style={{fontSize:11.5,fontWeight:600,color:"#EF4444",textAlign:"left"}}>Fix every item above to continue — this closes by itself once the last one is fixed.</div>
                : <div style={{display:"flex",justifyContent:"flex-end",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                    {/* Admin only (owner ask 2026-12-10): push the breakdown to IMS as it is, these items included as normal lines.
                        It only writes the IMS Dept Ops display snapshot - it never reserves stock, so the clash with the other deals stays. */}
                    {oosGateReason === "syncToOps" && isAdmin && oosGatePushAnywayRef?.current && (
                      <button onClick={async () => { const n = oosGateModal.length; if (!window.confirm(`${n} item${n === 1 ? " is" : "s are"} out of stock for this date. Push to IMS anyway? They will show in IMS as normal items.`)) return; const push = oosGatePushAnywayRef.current; oosGatePushAnywayRef.current = null; setOosGateModal(null); setOosGateReason(null); await push(); }} style={{padding:"8px 16px",minHeight:36,borderRadius:8,border:"1px solid #EF4444",background:"transparent",color:"#EF4444",fontSize:12,fontWeight:700,cursor:"pointer"}}>Push anyway (admin)</button>
                    )}
                    <button onClick={() => { if (oosGatePushAnywayRef) oosGatePushAnywayRef.current = null; setOosGateModal(null); setOosGateReason(null); }} style={{padding:"8px 16px",minHeight:36,borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:600,cursor:"pointer"}}>Close</button>
                  </div>}
            </div>
          </div>
        </div>
        );
      })()}

      {/* Pre-Sold gate #2 — markSold/applyBookedChanges (StudioApp.jsx) scan the whole build's
          truss/platform/batta demand against each date's REAL stock pool (scanTrussStockShortage)
          and open this instead of the usual confirm dialog when selling this deal would push a
          date's pillars/beams, platform sqft, or batta RFT past what's actually in stock for that
          material. No per-row fix button, unlike the OOS gate above — resolving this means picking a
          smaller/different-material truss or platform, or a department head sourcing more stock, not
          swapping one inventory item for another. Closing it just cancels the confirm. */}
      {trussStockGateModal && trussStockGateModal.length > 0 && (
        <div onClick={() => setTrussStockGateModal(null)} style={{position:"fixed",inset:0,zIndex:9400,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div onClick={e => e.stopPropagation()} style={{width:"min(520px, 100%)",maxHeight:"80vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"18px 20px",borderBottom:`1px solid ${border}`}}>
              <div style={{fontSize:16,fontWeight:700,color:"#EF4444",display:"flex",alignItems:"center",gap:8}}>🏗️ Can't confirm — truss/platform/batta stock short</div>
              <div style={{fontSize:12.5,color:textS,marginTop:6,lineHeight:1.5}}>Confirming this booking would put one of these dates over the real stock available. Reduce the size/qty, pick a different material, or check with a department head about sourcing more before this deal can be marked Sold.</div>
            </div>
            <div style={{padding:"4px 20px",overflowY:"auto",flex:1}}>
              {trussStockGateModal.map((f, i) => (
                <div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:i<trussStockGateModal.length-1?`1px solid ${border}`:"none"}}>
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:600,color:textP,whiteSpace:"normal"}}>
                      {f.emoji} {/^\d{4}-\d{2}-\d{2}$/.test(f.date || "") ? new Date(f.date + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" }) : f.date} — <span style={{color:"#EF4444"}}>short {f.detail}</span>
                    </div>
                    {/* which function / zone / truss of this deal uses it (owner ask 2026-11-17) - the one to change */}
                    {Array.isArray(f.where) && f.where.length > 0 && (
                      <div style={{marginTop:4,display:"flex",flexDirection:"column",gap:2}}>
                        {f.where.map((w) => <div key={w} style={{fontSize:11.5,fontWeight:600,color:accent||"#7C3AED"}}>→ {w}</div>)}
                      </div>
                    )}
                    {/* what fits in stock, per short truss - a tap changes that truss right here (owner ask 2026-12-03: fix it from the gate) */}
                    {(() => {
                      const keys = [...new Set((Array.isArray(f.rows) ? f.rows : []).map((r) => r.key))].filter((k) => (trussShortAlternatives?.[k] || []).length);
                      if (!keys.length || !applyTrussAltFromGate) return null;
                      return keys.map((k) => {
                        const wi = keys.length === (f.where || []).length ? (f.where || [])[keys.indexOf(k)] : "";
                        return (
                          <div key={k} style={{display:"flex",flexWrap:"wrap",alignItems:"center",gap:6,marginTop:6,fontSize:11.5}}>
                            <span style={{fontWeight:700,color:textS}}>Fits in stock{wi ? ` (${wi})` : ""}:</span>
                            {trussShortAlternatives[k].map((a) => (
                              <button key={a.label} type="button" onClick={() => applyTrussAltFromGate(k, a)}
                                title={a.type === "dim" ? `Set ${a.label} on this truss - it then needs nothing that is short` : `Switch this truss to ${a.label}`}
                                style={{fontSize:11,fontWeight:700,color:"#047857",background:"#ECFDF5",border:"1px solid #6EE7B7",borderRadius:999,padding:"3px 10px",cursor:"pointer",fontFamily:"inherit"}}>{a.label}</button>
                            ))}
                          </div>
                        );
                      });
                    })()}
                  </div>
                </div>
              ))}
            </div>
            <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,textAlign:"right"}}>
              <button onClick={() => setTrussStockGateModal(null)} style={{padding:"8px 16px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:600,cursor:"pointer"}}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Sold gate #4 (owner ask 2026-12-03) — a Carpet Old floor with 1 or 2 carpet preferences: the deal can't be booked until
          all 3 are picked (no carpet at all is fine). Each row's Fix opens that floor's carpet picker. Closing it just cancels the confirm. */}
      {carpetPrefGateModal && carpetPrefGateModal.length > 0 && (
        <div onClick={() => setCarpetPrefGateModal(null)} style={{position:"fixed",inset:0,zIndex:9400,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()} style={{width:"min(520px, 100%)",maxHeight:"80vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"18px 20px",borderBottom:`1px solid ${border}`}}>
              <div style={{fontSize:16,fontWeight:700,color:"#EF4444"}}>⚠ Pick at least 3 carpets</div>
              <div style={{fontSize:12.5,color:textS,marginTop:6,lineHeight:1.5}}>Each floor below needs 3 carpet choices (1st, 2nd and 3rd preference) before this deal can be booked. Tap <b>Fix</b> to open its carpet picker, add the missing carpets, then Save.</div>
            </div>
            <div style={{padding:"4px 20px",overflowY:"auto",flex:1}}>
              {carpetPrefGateModal.map((f, i) => (
                <div key={`${f.fnIdx}|${f.zoneKey}|${f.ri}`} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:i<carpetPrefGateModal.length-1?`1px solid ${border}`:"none"}}>
                  <div style={{minWidth:0}}>
                    <div style={{fontSize:13,fontWeight:600,color:textP}}>{f.zoneLabel}{f.ri > 0 ? ` · Platform ${f.ri + 1}` : ""} <span style={{color:"#EF4444",fontWeight:700}}>— {f.count} of 3 picked</span></div>
                    <div style={{fontSize:11.5,color:textS,marginTop:3,display:"flex",flexWrap:"wrap",gap:"2px 6px"}}>
                      <span style={{fontWeight:700,color:accent||"#7C3AED"}}>{(extraFunctions||[]).length > 0 ? `Function ${(f.fnIdx||0) + 1}${f.fnType ? `: ${f.fnType}` : ""}` : (f.fnType || "")}</span>
                      {f.fnDate && <span>· {new Date(f.fnDate + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "short" })}</span>}
                      {f.carpetLabel && <span>· {f.carpetLabel}</span>}
                    </div>
                    {/* what is there and what is missing (owner ask 2026-12-03: "isme batao na kya fix krna hai") */}
                    {Array.isArray(f.picked) && f.picked.length > 0 && <div style={{fontSize:11.5,color:textS,marginTop:4,lineHeight:1.45}}>Picked: <span style={{color:textP,fontWeight:600}}>{f.picked.join(", ")}</span></div>}
                    <div style={{fontSize:11.5,color:"#EF4444",fontWeight:600,marginTop:2}}>Add {3 - f.count} more carpet{3 - f.count === 1 ? "" : "s"}</div>
                  </div>
                  <button onClick={() => openCarpetFix(f)} title="Open this floor's carpet picker" style={{padding:"6px 12px",borderRadius:7,border:"none",background:"#EF4444",color:"#fff",fontSize:11.5,fontWeight:700,cursor:"pointer",flexShrink:0}}>Fix</button>
                </div>
              ))}
            </div>
            <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,textAlign:"right"}}>
              <button onClick={() => setCarpetPrefGateModal(null)} style={{padding:"8px 16px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:600,cursor:"pointer"}}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Pre-Sold gate #3 (Phase 4, 2026-11-14 inventory-blocks audit) — markSold/applyBookedChanges
          scan the whole build's real stock LEDGER need (ledgerPreflightShortfalls, every same-day/
          same-venue function's need summed/maxed the same way the real `blocks` reservation will be,
          not the pricing-side cross-function reuse credit) against each date's real stock pool, and
          open this instead of the usual confirm dialog when confirming would reserve more than
          apply_block_ops will actually grant. Same plain-list treatment as the truss gate above — no
          per-row fix button, since resolving this means reducing qty, swapping the item, or sourcing
          more, not picking an alternative for one specific row. Closing it just cancels the confirm. */}
      {ledgerStockGateModal && ledgerStockGateModal.length > 0 && (
        <div onClick={() => setLedgerStockGateModal(null)} style={{position:"fixed",inset:0,zIndex:9400,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
          <div onClick={e => e.stopPropagation()} style={{width:"min(520px, 100%)",maxHeight:"80vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
            <div style={{padding:"18px 20px",borderBottom:`1px solid ${border}`}}>
              <div style={{fontSize:16,fontWeight:700,color:"#EF4444",display:"flex",alignItems:"center",gap:8}}>🔗 Can't confirm — stock already committed elsewhere</div>
              <div style={{fontSize:12.5,color:textS,marginTop:6,lineHeight:1.5}}>These items look available on their own card, but together with another function or booking on the same date, confirming would reserve more than is really in stock. Reduce the qty, swap the item, or check with a department head about sourcing more before this deal can be marked Sold.</div>
            </div>
            <div style={{padding:"4px 20px",overflowY:"auto",flex:1}}>
              {ledgerStockGateModal.map((f, i) => (
                <div key={i} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 0",borderBottom:i<ledgerStockGateModal.length-1?`1px solid ${border}`:"none"}}>
                  <div style={{minWidth:0,flex:1}}>
                    <div style={{fontSize:13,fontWeight:600,color:textP,whiteSpace:"normal"}}>{f.emoji} {f.date} — {f.detail}</div>
                    {/* where this deal uses it - lower the qty or swap the item right here (owner ask 2026-12-03) */}
                    {(Array.isArray(f.els) ? f.els : []).map((e) => (
                      <div key={`${e.fnIdx}|${e.zoneKey}|${e.idx}`} style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap",marginTop:6}}>
                        <span style={{fontSize:11.5,fontWeight:600,color:accent||"#7C3AED"}}>→ {(extraFunctions||[]).length > 0 ? `Function ${(e.fnIdx||0) + 1}: ${e.fnLabel}` : e.fnLabel} · {e.zoneLabel} <span style={{color:textS}}>({e.need})</span></span>
                        <span style={{display:"inline-flex",alignItems:"center",gap:8}}>
                          {setGateItemQty && <GateQtyFix key={`${e.fnIdx}|${e.zoneKey}|${e.idx}|${e.need}`} need={e.need} onSet={(n) => setGateItemQty(e, "ledger", n)} textP={textP} textS={textS} border={border} isDark={isDark} />}
                          {swapFromLedgerGate && <button type="button" onClick={() => swapFromLedgerGate(e)} title="Pick a different item" style={{padding:"6px 10px",borderRadius:7,border:"none",background:"#EF4444",color:"#fff",fontSize:11.5,fontWeight:700,cursor:"pointer",display:"inline-flex",alignItems:"center",gap:5,fontFamily:"inherit"}}><IconBox size={12}/> Swap</button>}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
            <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,textAlign:"right"}}>
              <button onClick={() => setLedgerStockGateModal(null)} style={{padding:"8px 16px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:textS,fontSize:12,fontWeight:600,cursor:"pointer"}}>Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Extracted to its own memoized component — see VideoPlayerModal.jsx's header comment for
          why (reported YouTube playback lag: this file re-renders on every realtime/autosave tick,
          and this block used to redo all of its work — regex matches, URL rebuilding, full subtree
          reconciliation — on every single one of them while a video was actually playing). */}
      <VideoPlayerModal videoModal={videoModal} setVideoModal={setVideoModal} videoPlaying={videoPlaying} setVideoPlaying={setVideoPlaying} videoOverlay={videoOverlay} setVideoOverlay={setVideoOverlay} showMsg={showMsg} guardedPickAndLoad={guardedPickAndLoad} />

      {zurCustomPicker && (
        <InventoryItemPickerModal
          title={zurCustomPicker.kind === "ceiling" ? "Custom Ceiling — Fabric › Ceiling" : "Custom Masking — Fabric › Printed Walls"}
          icon={zurCustomPicker.kind === "ceiling" ? "🎬" : "🖼️"}
          accent="#7C3AED"
          imsInventory={imsInventory}
          categoryMatch="fabric"
          subcatMatch={zurCustomPicker.kind === "ceiling" ? "ceiling" : "printed wall"}
          rcFactorByKey={rcFactorByKey}
          onSelect={(item) => {
            const field = zurCustomPicker.kind === "ceiling" ? "customCeilingItemId" : "customMaskingItemId";
            if (zurCustomPicker.ri == null) {
              setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), [field]: item.id } });
            } else {
              const rows = [...((zoneUploadReview.dims || {}).trussRows || [])];
              rows[zurCustomPicker.ri] = { ...rows[zurCustomPicker.ri], [field]: item.id };
              setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), trussRows: rows } });
            }
            setZurCustomPicker(null);
          }}
          onClose={() => setZurCustomPicker(null)}
          isDark={isDark} border={border} textP={textP} textS={textS} cardBg={cardBg}
        />
      )}
      {/* Zone Upload Review Modal */}
      {zoneUploadReview&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.85)",zIndex:200,display:"flex",alignItems:"center",justifyContent:"center",padding:20}} onClick={()=>closeZoneUploadReview()}>
        <div style={{background:cardBg,borderRadius:16,maxWidth:700,width:"100%",maxHeight:"90vh",overflow:"hidden",display:"flex",flexDirection:"column"}} onClick={e=>e.stopPropagation()}>
          <div style={{padding:"16px 20px",borderBottom:`1px solid ${border}`,display:"flex",justifyContent:"space-between",alignItems:"center",background:accent+"08"}}>
            <div style={{display:"flex",alignItems:"center",gap:10,minWidth:0}}>
              <div style={{fontSize:16,fontWeight:700,color:accent,whiteSpace:"nowrap"}}>📷 Review Upload →</div>
              {/* The upload now starts from the reference banner, which has no zone of its own, so it
                  arrives pointed at the first switched-on zone. Retarget it here rather than making
                  people cancel and re-upload from somewhere else. */}
              <select value={zoneUploadReview.elKey||""} onChange={e=>setZoneUploadReview({...zoneUploadReview,elKey:e.target.value})}
                title="Which zone this photo applies to"
                style={{...S.select,width:"auto",fontSize:13,fontWeight:700,padding:"4px 8px",color:accent}}>
                {[...(zoneKeys||[]), ...((customZones||[]).map(cz=>cz.id))]
                  .filter(k=>enabledEls?.[k]||k===zoneUploadReview.elKey)
                  .map(k=><option key={k} value={k}>{(customZones||[]).find(cz=>cz.id===k)?.name||zoneLabelsD[k]?.label||k}</option>)}
              </select>
            </div>
            <button onClick={()=>closeZoneUploadReview()} style={{background:"transparent",border:"none",color:textS,fontSize:18,cursor:"pointer",fontWeight:700}}>✕</button>
          </div>
          <div style={{flex:1,overflowY:"auto",padding:"16px 20px"}}>
            <div style={{display:"flex",gap:16,marginBottom:16}}>
              <img src={zoneUploadReview.url} alt="" style={{width:180,height:120,objectFit:"cover",borderRadius:10,flexShrink:0}}/>
              <div style={{flex:1}}>
                <div style={{fontSize:10,fontWeight:700,color:textS,marginBottom:3}}>Name</div>
                <input defaultValue={zoneUploadReview.name} onBlur={e=>setZoneUploadReview(p=>({...p,name:e.target.value}))} key="zur-name" style={{...S.input,fontSize:13,fontWeight:600,marginBottom:8}}/>
              </div>
            </div>
            {/* ── TAGS ── The same set Manage → Library offers, via one shared component. This modal
                used to render the AI's tags as read-only chips, so a photo uploaded mid-build went
                into the library with no way to set its event type, tier, palette, style, time or
                areas until someone reopened it from Manage. */}
            <div style={{marginBottom:16,padding:12,background:isDark?"#0F0F1A":"#F9FAFB",borderRadius:10,border:`1px solid ${border}`}}>
              <div style={{fontSize:12,fontWeight:700,color:accent,marginBottom:8}}>{"🏷️"} Tags</div>
              {/* A custom ("Other") zone isn't part of this taxonomy — it's a per-deal zone someone
                  typed a name for, so there's no chip here that could ever point a photo at it. The
                  zone picked above already says exactly where this photo belongs, so it's tagged
                  there automatically on Save — privately, by this exact zone's own id, never by its
                  name, so it can never surface in an unrelated deal's zone that happens to share the
                  same name. Areas & elements below still works normally on top of it, for a photo
                  that should ALSO show under a standard zone. */}
              {(() => {
                const customTarget = (customZones||[]).find(cz => cz.id === zoneUploadReview.elKey && !cz.sourceType);
                return customTarget && <div style={{display:"flex",alignItems:"center",gap:6,marginBottom:10,padding:"6px 10px",borderRadius:8,background:"rgba(16,185,129,0.1)",border:"1px solid rgba(16,185,129,0.25)"}}>
                  <span style={{fontSize:12}}>📍</span>
                  <span style={{fontSize:11,color:"#059669",fontWeight:600}}>Tagged privately to your custom zone "{customTarget.name}" — only this zone sees it, even if another deal has one with the same name.</span>
                </div>;
              })()}
              <PhotoTagFields
                tags={zoneUploadReview.tags||{}}
                onChange={(next)=>setZoneUploadReview(p=>({...p,tags:next}))}
                taxonomy={taxonomy} imsPaletteCatalogue={imsPaletteCatalogue} setImsPaletteCatalogue={setImsPaletteCatalogue} savePaletteData={savePaletteData}
                leafInhouseVenues={leafInhouseVenues} allInhouseVenues={allInhouseVenues} allOutdoorDB={allOutdoorDB}
                zoneKeys={zoneKeys} zoneLabelsD={zoneLabelsD} customZones={customZones}
                getTaxLabel={(k)=>(TAX_LABELS||{})[k]||k}
                S={S} accent={accent} accentText={accentText} border={border} textS={textS} textP={textP} dense
              />
            </div>
            {/* ── Zone Dimensions (full parity with Build's zone editor) ── */}
            <div style={{marginBottom:16,padding:12,background:isDark?"#0F0F1A":"#F9FAFB",borderRadius:10,border:`1px solid ${border}`}}>
              <div style={{ fontSize: 12, fontWeight: 700, color: accent, marginBottom: 8 }}>📐 Zone Dimensions</div>
              {(() => {
                const d = zoneUploadReview.dims || {};
                const isBox = !!(d.trussL && d.trussW && d.trussH);
                const setD = (patch) => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), ...patch } });
                const cell = { fontSize: 9, color: textS, marginBottom: 2 };
                const inp = { ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 };
                return <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: 6, marginBottom: 8 }}>
                  <div><div style={cell}>Truss Depth (ft)</div><input type="number" value={d.trussL || ""} onChange={e => setD({ trussL: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                  <div><div style={cell}>Truss Width (ft)</div><input type="number" value={d.trussW || ""} onChange={e => setD({ trussW: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                  <div><div style={cell}>Truss Height (ft)</div><input type="number" value={d.trussH || ""} onChange={e => setD({ trussH: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                  <div><div style={cell}>Truss Qty</div><NumField value={d.trussQty || ""} min={1} allowDecimal={false} placeholder="1" onCommit={(n) => setD({ trussQty: Math.max(1, Math.round(n)) })} style={inp} /></div>
                  {!!(d.trussW && d.trussH) &&<div><div style={cell} title="Box front extended both sides — priced as 2× Single U truss">Front ext (ft/side)</div><input type="number" min={0} step="0.5" value={d.trussFrontExt || ""} placeholder="0" onChange={e => setD({ trussFrontExt: Math.max(0, parseFloat(e.target.value) || 0) })} style={inp} /></div>}
                  {!!(d.trussW && d.trussH) &&(Number(d.trussFrontExt) || 0) > 0 && <div><div style={cell}>Ext height (ft)</div><input type="number" min={0} step="0.5" value={d.trussFrontExtH || ""} placeholder={String(d.trussH || 0)} onChange={e => setD({ trussFrontExtH: Math.max(0, parseFloat(e.target.value) || 0) })} style={inp} /></div>}
                </div>;
              })()}
              {(zoneUploadReview.dims?.trussW && zoneUploadReview.dims?.trussH) && (() => {
                const d = zoneUploadReview.dims || {};
                const isFullBox = !!(d.trussL && d.trussW && d.trussH);
                const missing = false;
                return (
                  <>
                    <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:6, flexWrap:"wrap" }}>
                      <span style={{ fontSize:9, color:textS }}>Truss Type:</span>
                      {TRUSS_MATERIALS.map(m => {
                        const sel = (d.trussMaterial || "iron") === m.key;
                        return <span key={m.key} onClick={()=>setZoneUploadReview({...zoneUploadReview, dims:{...(zoneUploadReview.dims||{}), trussMaterial: m.key}})}
                          style={{ padding:"2px 7px", borderRadius:5, fontSize:9, fontWeight:sel?700:400, cursor:"pointer", border:`1px solid ${sel?accent:border}`, background: sel?`${accent}22`:"transparent", color: sel?accent:textS }}>{m.label}</span>;
                      })}
                      {isFullBox && (() => {
                        const ceilingItem = d.customCeilingItemId ? (imsInventory || []).find(i => i.id === d.customCeilingItemId) : null;
                        if (ceilingItem) return <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"2px 7px", borderRadius:5, fontSize:9, background:"rgba(124,58,237,0.12)", color:"#7C3AED", fontWeight:600, marginLeft:4 }}>
                          🎬 {ceilingItem.name}
                          <span onClick={()=>setZoneUploadReview({...zoneUploadReview, dims:{...(zoneUploadReview.dims||{}), customCeilingItemId: null}})} style={{ cursor:"pointer", color:"#E11D48", fontWeight:700 }}>×</span>
                        </span>;
                        return <button onClick={()=>setZurCustomPicker({ kind:"ceiling", ri:null })} style={{ padding:"2px 7px", borderRadius:5, fontSize:9, border:`1px dashed ${border}`, background:"transparent", color:textS, cursor:"pointer", marginLeft:4 }}>🎬 Custom Ceiling</button>;
                      })()}
                    </div>
                    <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6, flexWrap:"wrap", padding:"5px 8px", borderRadius:6, background: missing?(isDark?"rgba(239,68,68,0.10)":"#FEF2F2"):"transparent" }}>
                      <span style={{ fontSize:9, fontWeight:600, color: missing?"#B91C1C":textS }}>🧣 Density{missing?" * Required":!isFullBox?" (optional)":""}:</span>
                      {[{v:"minimum",l:"Minimum"},{v:"moderate",l:"Moderate"},{v:"dense",l:"Dense"}].map(o => {
                        const sel = (d.drapeDensity || "moderate") === o.v;
                        return <span key={o.v} onClick={()=>setZoneUploadReview({...zoneUploadReview, dims:{...(zoneUploadReview.dims||{}), drapeDensity: o.v}})}
                          style={{ padding:"3px 8px", borderRadius:5, fontSize:9, fontWeight:sel?700:500, cursor:"pointer", border:`1px solid ${sel?"#EC4899":border}`, background: sel?"rgba(236,72,153,0.12)":"transparent", color: sel?"#9D174D":textS }}>{o.l}</span>;
                      })}
                    </div>
                  </>
                );
              })()}
              {(zoneUploadReview.dims?.trussW || zoneUploadReview.dims?.trussH) && (() => {
                const dL=zoneUploadReview.dims?.trussL||0, dW=zoneUploadReview.dims?.trussW||0, dH=zoneUploadReview.dims?.trussH||0;
                const isBoxW=dL&&dW&&dH;
                const mw=zoneUploadReview.dims?.mkWalls||{};
                const mkT=zoneUploadReview.dims?.mkT||"";
                const toggleW=(wall)=>setZoneUploadReview({...zoneUploadReview,dims:{...(zoneUploadReview.dims||{}),mkWalls:{...mw,[wall]:!mw[wall]}}});
                const setMkT=(t)=>setZoneUploadReview({...zoneUploadReview,dims:{...(zoneUploadReview.dims||{}),mkT:t}});
                // A U truss (open on the sides, only 2 of 3 dims filled) only has a back panel to
                // mask — no left/right walls exist to hang fabric on.
                const walls=isBoxW?[
                  {id:"back",label:"Back wall",dim:`${dW}×${dH} ft`},
                  {id:"left",label:"Left wall",dim:`${dL}×${dH} ft`},
                  {id:"right",label:"Right wall",dim:`${dL}×${dH} ft`}
                ]:[
                  {id:"back",label:"Back wall",dim:`${dW}×${dH} ft`}
                ];
                return <div>
                  <div style={{ fontSize: 9, color: textS, marginBottom: 4 }}>{"🧱"} Masking</div>
                  <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap:"wrap", alignItems:"center" }}>
                    {maskingOptions(imsMaskingRates).map(o=>{
                      const sel=mkT===o.id;
                      return <span key={o.id} onClick={()=>setMkT(sel?"":o.id)} style={{padding:"4px 8px",borderRadius:6,fontSize:9,cursor:"pointer",border:`1px solid ${sel?accent:border}`,background:sel?`${accent}22`:"transparent",color:sel?accent:textS,fontWeight:sel?600:400}}>{o.l} ₹{maskingRateFor(o.id,imsMaskingRates)}</span>;
                    })}
                    {(() => {
                      const maskItem = zoneUploadReview.dims?.customMaskingItemId ? (imsInventory || []).find(i => i.id === zoneUploadReview.dims.customMaskingItemId) : null;
                      if (maskItem) return <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"3px 8px", borderRadius:6, fontSize:9, background:"rgba(124,58,237,0.12)", color:"#7C3AED", fontWeight:600 }}>
                        🖼️ {maskItem.name}
                        <span onClick={()=>setZoneUploadReview({...zoneUploadReview, dims:{...(zoneUploadReview.dims||{}), customMaskingItemId: null}})} style={{ cursor:"pointer", color:"#E11D48", fontWeight:700 }}>×</span>
                      </span>;
                      return <button onClick={()=>setZurCustomPicker({ kind:"masking", ri:null })} style={{ padding:"3px 8px", borderRadius:6, fontSize:9, border:`1px dashed ${border}`, background:"transparent", color:textS, cursor:"pointer" }}>🖼️ Custom Masking</button>;
                    })()}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {walls.map(w=>{const on=mw[w.id];return <div key={w.id} onClick={()=>toggleW(w.id)} style={{flex:1,minWidth:80,padding:"6px 8px",borderRadius:8,cursor:"pointer",border:`1.5px solid ${on?accent:border}`,background:on?`${accent}18`:"transparent",textAlign:"center"}}>
                      <div style={{fontSize:10,fontWeight:600,color:on?accent:textS}}>{on?"✓ ":""}{w.label}</div>
                      <div style={{fontSize:9,color:on?accent:textS}}>{w.dim}</div>
                    </div>;})}
                  </div>
                </div>;
              })()}
              <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
                <button onClick={() => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), trussRows: [...((zoneUploadReview.dims || {}).trussRows || []), { id: "TR" + Date.now() + Math.floor(Math.random() * 1000), trussL: 0, trussW: 0, trussH: 0, trussQty: 1, trussFrontExt: 0, trussFrontExtH: 0, mkOn: false, mkT: "", mkWalls: {} }] } })}
                  style={{ fontSize: 10, fontWeight: 600, color: "#7C3AED", background: "transparent", border: `1px dashed #7C3AED80`, borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>+ Add Truss</button>
              </div>
              {((zoneUploadReview.dims || {}).trussRows || []).map((row, ri) => {
                const setRow = (patch) => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), trussRows: (zoneUploadReview.dims.trussRows || []).map((x, i) => (i === ri ? { ...x, ...patch } : x)) } });
                const removeRow = () => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), trussRows: (zoneUploadReview.dims.trussRows || []).filter((_, i) => i !== ri) } });
                const rIsBox = !!(row.trussL && row.trussW && row.trussH);
                const cell = { fontSize: 9, color: textS, marginBottom: 2 };
                const inp = { ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 };
                const mw = row.mkWalls || {};
                const rMissing = false;
                // A U truss (only 2 of 3 dims filled) is open on the sides — only its back can be
                // masked, not left/right.
                const walls = rIsBox
                  ? [{ id: "back", label: "Back wall", dim: `${row.trussW}×${row.trussH} ft` }, { id: "left", label: "Left wall", dim: `${row.trussL}×${row.trussH} ft` }, { id: "right", label: "Right wall", dim: `${row.trussL}×${row.trussH} ft` }]
                  : [{ id: "back", label: "Back wall", dim: `${row.trussW || 0}×${row.trussH || 0} ft` }];
                return (
                  <div key={row.id} style={{ marginBottom: 10, padding: 10, borderRadius: 8, background: isDark ? "rgba(124,58,237,0.06)" : "rgba(124,58,237,0.04)", border: "1px solid rgba(124,58,237,0.25)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: "#7C3AED" }}>Truss #{ri + 2}</span>
                      <span onClick={removeRow} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12 }}>×</span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(92px, 1fr))", gap: 6, marginBottom: 8 }}>
                      <div><div style={cell}>Truss Depth (ft)</div><input type="number" value={row.trussL || ""} onChange={e => setRow({ trussL: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                      <div><div style={cell}>Truss Width (ft)</div><input type="number" value={row.trussW || ""} onChange={e => setRow({ trussW: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                      <div><div style={cell}>Truss Height (ft)</div><input type="number" value={row.trussH || ""} onChange={e => setRow({ trussH: parseFloat(e.target.value) || 0 })} style={inp} placeholder="—" /></div>
                      <div><div style={cell}>Truss Qty</div><NumField value={row.trussQty || ""} min={1} allowDecimal={false} placeholder="1" onCommit={(n) => setRow({ trussQty: Math.max(1, Math.round(n)) })} style={inp} /></div>
                      {!!(row.trussW && row.trussH) &&<div><div style={cell} title="Box front extended both sides — priced as 2× Single U truss">Front ext (ft/side)</div><input type="number" min={0} step="0.5" value={row.trussFrontExt || ""} placeholder="0" onChange={e => setRow({ trussFrontExt: Math.max(0, parseFloat(e.target.value) || 0) })} style={inp} /></div>}
                      {!!(row.trussW && row.trussH) &&(Number(row.trussFrontExt) || 0) > 0 && <div><div style={cell}>Ext height (ft)</div><input type="number" min={0} step="0.5" value={row.trussFrontExtH || ""} placeholder={String(row.trussH || 0)} onChange={e => setRow({ trussFrontExtH: Math.max(0, parseFloat(e.target.value) || 0) })} style={inp} /></div>}
                    </div>
                    {(row.trussW || row.trussH) && (
                      <div style={{ display:"flex", alignItems:"center", gap:6, marginBottom:6, flexWrap:"wrap" }}>
                        <span style={{ fontSize:9, color:textS }}>Material:</span>
                        {TRUSS_MATERIALS.map(m => {
                          const sel = (row.trussMaterial || "iron") === m.key;
                          return <span key={m.key} onClick={()=>setRow({trussMaterial:m.key})} style={{ padding:"2px 7px", borderRadius:5, fontSize:9, fontWeight:sel?700:400, cursor:"pointer", border:`1px solid ${sel?"#7C3AED":border}`, background: sel?"#7C3AED22":"transparent", color: sel?"#7C3AED":textS }}>{m.label}</span>;
                        })}
                        {rIsBox && (() => {
                          const ceilingItem = row.customCeilingItemId ? (imsInventory || []).find(i => i.id === row.customCeilingItemId) : null;
                          if (ceilingItem) return <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"2px 7px", borderRadius:5, fontSize:9, background:"rgba(124,58,237,0.12)", color:"#7C3AED", fontWeight:600, marginLeft:4 }}>
                            🎬 {ceilingItem.name}
                            <span onClick={()=>setRow({customCeilingItemId:null})} style={{ cursor:"pointer", color:"#E11D48", fontWeight:700 }}>×</span>
                          </span>;
                          return <button onClick={()=>setZurCustomPicker({ kind:"ceiling", ri })} style={{ padding:"2px 7px", borderRadius:5, fontSize:9, border:`1px dashed ${border}`, background:"transparent", color:textS, cursor:"pointer", marginLeft:4 }}>🎬 Custom Ceiling</button>;
                        })()}
                      </div>
                    )}
                    {rIsBox && (
                      <div style={{ display:"flex", alignItems:"center", gap:8, marginBottom:6, flexWrap:"wrap", padding:"5px 8px", borderRadius:6, background: rMissing?(isDark?"rgba(239,68,68,0.10)":"#FEF2F2"):"transparent" }}>
                        <span style={{ fontSize:9, fontWeight:600, color: rMissing?"#B91C1C":textS }}>🧣 Density{rMissing?" * Required":""}:</span>
                        {[{v:"minimum",l:"Minimum"},{v:"moderate",l:"Moderate"},{v:"dense",l:"Dense"}].map(o => {
                          const sel = (row.drapeDensity || "moderate") === o.v;
                          return <span key={o.v} onClick={()=>setRow({drapeDensity:o.v})} style={{ padding:"3px 8px", borderRadius:5, fontSize:9, fontWeight:sel?700:500, cursor:"pointer", border:`1px solid ${sel?"#EC4899":border}`, background: sel?"rgba(236,72,153,0.12)":"transparent", color: sel?"#9D174D":textS }}>{o.l}</span>;
                        })}
                      </div>
                    )}
                    {(row.trussW || row.trussH) && (
                      <div>
                        <div style={{ fontSize: 9, color: textS, marginBottom: 4 }}>{"🧱"} Masking</div>
                        <div style={{ display: "flex", gap: 6, marginBottom: 6, flexWrap: "wrap", alignItems:"center" }}>
                          {maskingOptions(imsMaskingRates).map(o => {
                            const sel = row.mkT === o.id;
                            return <span key={o.id} onClick={() => setRow({ mkT: sel ? "" : o.id, mkOn: !sel })} style={{ padding: "4px 8px", borderRadius: 6, fontSize: 9, cursor: "pointer", border: `1px solid ${sel ? "#7C3AED" : border}`, background: sel ? "#7C3AED22" : "transparent", color: sel ? "#7C3AED" : textS, fontWeight: sel ? 600 : 400 }}>{o.l} ₹{maskingRateFor(o.id,imsMaskingRates)}</span>;
                          })}
                          {(() => {
                            const maskItem = row.customMaskingItemId ? (imsInventory || []).find(i => i.id === row.customMaskingItemId) : null;
                            if (maskItem) return <span style={{ display:"inline-flex", alignItems:"center", gap:4, padding:"3px 8px", borderRadius:6, fontSize:9, background:"rgba(124,58,237,0.12)", color:"#7C3AED", fontWeight:600 }}>
                              🖼️ {maskItem.name}
                              <span onClick={()=>setRow({customMaskingItemId:null})} style={{ cursor:"pointer", color:"#E11D48", fontWeight:700 }}>×</span>
                            </span>;
                            return <button onClick={()=>setZurCustomPicker({ kind:"masking", ri })} style={{ padding:"3px 8px", borderRadius:6, fontSize:9, border:`1px dashed ${border}`, background:"transparent", color:textS, cursor:"pointer" }}>🖼️ Custom Masking</button>;
                          })()}
                        </div>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          {walls.map(w => { const on = mw[w.id]; return <div key={w.id} onClick={() => setRow({ mkWalls: { ...mw, [w.id]: !mw[w.id] } })} style={{ flex:1, minWidth:80, padding: "6px 8px", borderRadius: 8, cursor: "pointer", border: `1.5px solid ${on ? "#7C3AED" : border}`, background: on ? "#7C3AED18" : "transparent", textAlign:"center" }}>
                            <div style={{fontSize:10,fontWeight:600,color:on?"#7C3AED":textS}}>{on ? "✓ " : ""}{w.label}</div>
                            <div style={{fontSize:9,color:on?"#7C3AED":textS}}>{w.dim}</div>
                          </div>; })}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                {/* Same "default cpT to Carpet Old the moment a real floor dimension is typed" as
                    Build's sFD — only while cpT is still unset, so an explicit pick is never
                    overwritten. See the comment on Build's sFD (StudioBuild.jsx). */}
                <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Floor Depth (ft)</div><input type="number" value={zoneUploadReview.dims?.floorL || ""} onChange={e => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), cpT: zoneUploadReview.dims?.cpT || defaultCarpetMatId(imsCarpetMaterials), floorL: parseFloat(e.target.value) || 0 } })} style={{ ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 }} placeholder="—" /></div>
                <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Floor Width (ft)</div><input type="number" value={zoneUploadReview.dims?.floorW || ""} onChange={e => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), cpT: zoneUploadReview.dims?.cpT || defaultCarpetMatId(imsCarpetMaterials), floorW: parseFloat(e.target.value) || 0 } })} style={{ ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 }} placeholder="—" /></div>
                <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Platform</div>
                  <div style={{ display: "flex", gap: 4 }}>
                    {[{v:"",l:"None"},{v:"4in",l:"4\""},{v:"1ft",l:"Raised"}].map(o=>{
                      const sel=(zoneUploadReview.dims?.plH||"")=== o.v;
                      return <span key={o.v} onClick={()=>setZoneUploadReview({...zoneUploadReview,dims:{...(zoneUploadReview.dims||{}),plH:o.v}})} style={{flex:1,padding:"6px 0",borderRadius:6,fontSize:10,fontWeight:sel?600:400,textAlign:"center",cursor:"pointer",border:`1px solid ${sel?accent:border}`,background:sel?`${accent}18`:"transparent",color:sel?accent:textS}}>{o.l}</span>;
                    })}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 4 }}>
                <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                  <span style={{ fontSize: 9, color: textS }}>🟫 Carpet</span>
                  <select value={zoneUploadReview.dims?.cpT||""} onChange={e=>setZoneUploadReview({...zoneUploadReview,dims:{...(zoneUploadReview.dims||{}),cpT:e.target.value}})} style={{fontSize:10,padding:"3px 6px",borderRadius:6,border:`1px solid ${border}`,background:"#fff",color:"#111827"}}>
                    <option value={CARPET_OFF} style={{color:"#111827",background:"#fff"}}>— None —</option>
                    {(imsCarpetMaterials||[]).map(m=><option key={m.id} value={m.id} style={{color:"#111827",background:"#fff"}}>{m.name} · ₹{m.ratePerSqft}/sqft</option>)}
                  </select>
                </div>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", margin: "6px 0" }}>
                <button onClick={() => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), platformRows: [...((zoneUploadReview.dims || {}).platformRows || []), { id: "PL" + Date.now() + Math.floor(Math.random() * 1000), plH: "", floorL: 0, floorW: 0 }] } })}
                  style={{ fontSize: 10, fontWeight: 600, color: "#059669", background: "transparent", border: "1px dashed #05966980", borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>+ Add Platform</button>
              </div>
              {((zoneUploadReview.dims || {}).platformRows || []).map((row, ri) => {
                const setRow = (patch) => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), platformRows: (zoneUploadReview.dims.platformRows || []).map((x, i) => (i === ri ? { ...x, ...patch } : x)) } });
                const removeRow = () => setZoneUploadReview({ ...zoneUploadReview, dims: { ...(zoneUploadReview.dims || {}), platformRows: (zoneUploadReview.dims.platformRows || []).filter((_, i) => i !== ri) } });
                return (
                  <div key={row.id} style={{ marginBottom: 8, padding: 10, borderRadius: 8, background: isDark ? "rgba(5,150,105,0.06)" : "rgba(5,150,105,0.04)", border: "1px solid rgba(5,150,105,0.25)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                      <span style={{ fontSize: 10, fontWeight: 700, color: "#059669" }}>Platform #{ri + 2}</span>
                      <span onClick={removeRow} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12 }}>×</span>
                    </div>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 6 }}>
                      <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Floor Depth (ft)</div><input type="number" value={row.floorL || ""} onChange={e => setRow({ cpT: row.cpT || defaultCarpetMatId(imsCarpetMaterials), floorL: parseFloat(e.target.value) || 0 })} style={{ ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 }} placeholder="—" /></div>
                      <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Floor Width (ft)</div><input type="number" value={row.floorW || ""} onChange={e => setRow({ cpT: row.cpT || defaultCarpetMatId(imsCarpetMaterials), floorW: parseFloat(e.target.value) || 0 })} style={{ ...S.input, fontSize: 13, padding: "6px 8px", textAlign: "center", fontWeight: 600 }} placeholder="—" /></div>
                      <div><div style={{ fontSize: 9, color: textS, marginBottom: 2 }}>Platform</div>
                        <div style={{ display: "flex", gap: 4 }}>
                          {[{v:"",l:"None"},{v:"4in",l:"4\""},{v:"1ft",l:"Raised"}].map(o=>{
                            const sel=(row.plH||"")=== o.v;
                            return <span key={o.v} onClick={()=>setRow({plH:o.v})} style={{flex:1,padding:"6px 0",borderRadius:6,fontSize:10,fontWeight:sel?600:400,textAlign:"center",cursor:"pointer",border:`1px solid ${sel?"#059669":border}`,background:sel?"#05966918":"transparent",color:sel?"#059669":textS}}>{o.l}</span>;
                          })}
                        </div>
                      </div>
                    </div>
                    <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 6 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:6 }}>
                        <span style={{ fontSize: 9, color: textS }}>🟫 Carpet</span>
                        <select value={row.cpT||""} onChange={e=>setRow({cpT:e.target.value})} style={{fontSize:10,padding:"3px 6px",borderRadius:6,border:`1px solid ${border}`,background:"#fff",color:"#111827"}}>
                          <option value={CARPET_OFF} style={{color:"#111827",background:"#fff"}}>— None —</option>
                          {(imsCarpetMaterials||[]).map(m=><option key={m.id} value={m.id} style={{color:"#111827",background:"#fff"}}>{m.name} · ₹{m.ratePerSqft}/sqft</option>)}
                        </select>
                      </div>
                    </div>
                  </div>
                );
              })}
              {(((zoneUploadReview.dims||{}).trussRows||[]).length > 0 || ((zoneUploadReview.dims||{}).platformRows||[]).length > 0) && (
                <div style={{ fontSize: 9, color: "#F59E0B", background: isDark?"rgba(245,158,11,0.08)":"rgba(245,158,11,0.06)", border: "1px solid rgba(245,158,11,0.3)", borderRadius: 6, padding: "5px 8px", marginBottom: 8 }}>
                  ⚠ Extra truss/platform rows price correctly here and in Build — Deal Check doesn't reflect them yet (coming soon).
                </div>
              )}
              <div style={{ display: "flex", gap: 12, marginTop: 6, fontSize: 10, color: textS }}>
                <span>{(zoneUploadReview.dims?.trussL && zoneUploadReview.dims?.trussW && zoneUploadReview.dims?.trussH) ? <span style={{ color: "#C9A96E", fontWeight: 600 }}>{"🔩"} Box Truss</span> : (zoneUploadReview.dims?.trussW && zoneUploadReview.dims?.trussH) ? <span style={{ color: "#7C3AED", fontWeight: 600 }}>{"🔩"} Single U</span> : "Fill truss dims"}</span>
                {(zoneUploadReview.dims?.floorL && zoneUploadReview.dims?.floorW) ? <span>{"🧹"} Floor: {zoneUploadReview.dims.floorL}×{zoneUploadReview.dims.floorW} = {zoneUploadReview.dims.floorL * zoneUploadReview.dims.floorW} sqft</span> : null}
                {zoneUploadReview.dims?.plH ? <span style={{ color: "#059669", fontWeight: 600 }}>{"🔨"} {zoneUploadReview.dims.plH === "4in" ? "4 inch" : "1ft-3ft raise"}</span> : null}
              </div>
              {/* ── Zone Structure Cost — sums the primary row + any extra Truss/Platform rows ── */}
              {(() => {
                const d=zoneUploadReview.dims||{};
                const trussRowCalc=(row)=>{
                  const dL=row.trussL||0, dW=row.trussW||0, dH=row.trussH||0;
                  const isBox=dL&&dW&&dH;
                  const isSingleU=!isBox&&dW&&dH;
                  const trussSqft=isBox?(()=>{const s=[dL,dW,dH].sort((a,b)=>b-a);return s[0]*s[1];})():(isSingleU?dW*dH:0);
                  const _tr=isBox?trussRateFor("box",row.trussMaterial,row.drapeDensity,imsTrussRates,trussSqft):trussRateFor("singleU",row.trussMaterial,row.drapeDensity,imsTrussRates,trussSqft);
                  const ceilingItem = row.customCeilingItemId ? (imsInventory||[]).find(i=>i.id===row.customCeilingItemId) : null;
                  const trussRate=(isBox&&ceilingItem)?Math.max(0,_tr.rate-_tr.ceilingRate):_tr.rate;
                  const qty=Math.max(1,Number(row.trussQty)||1);
                  let trussCost=trussSqft*trussRate*qty;
                  if(ceilingItem) trussCost += priceForInvItem(ceilingItem, rcFactorByKey, imsInventory) * qty;
                  const mw=row.mkWalls||{};const mkT=row.mkT||"";
                  const mkRate=maskingRateFor(mkT,imsMaskingRates);
                  let maskSqft=0;const maskWalls=[];
                  // U truss has no left/right walls to mask — only its back panel (dW×dH) counts.
                  if(isBox){
                    if(mw.back){const a=dW*dH;maskSqft+=a;maskWalls.push({label:"Back",dim:`${dW}×${dH}`,sqft:a});}
                    if(mw.left){const a=dL*dH;maskSqft+=a;maskWalls.push({label:"Left",dim:`${dL}×${dH}`,sqft:a});}
                    if(mw.right){const a=dL*dH;maskSqft+=a;maskWalls.push({label:"Right",dim:`${dL}×${dH}`,sqft:a});}
                  } else if(isSingleU){
                    if(mw.back){const a=dW*dH;maskSqft+=a;maskWalls.push({label:"Back",dim:`${dW}×${dH}`,sqft:a});}
                  }
                  const maskItem = row.customMaskingItemId ? (imsInventory||[]).find(i=>i.id===row.customMaskingItemId) : null;
                  const maskCost = maskItem ? priceForInvItem(maskItem, rcFactorByKey, imsInventory) * qty : maskSqft*mkRate*qty;
                  return {isBox,trussSqft,trussRate,trussCost,mkT:maskItem?`custom: ${maskItem.name}`:mkT,mkRate,maskSqft,maskWalls,maskCost,ceilingItem,maskItem};
                };
                const platformRowCalc=(row)=>{
                  const fL=row.floorL||0, fW=row.floorW||0;
                  const flSqft=fL*fW;
                  const plRate=row.plH==="4in"?30:row.plH==="1ft"?45:0;
                  const plCost=flSqft*plRate;
                  const cp=carpetPricingFor(row.cpT, imsCarpetMaterials);
                  const cpRate=row.cpT===CARPET_OFF?0:cp.rate;const cpCost=flSqft*cpRate;
                  return {fL,fW,flSqft,plH:row.plH,plRate,plCost,cpRate,cpCost,cpLabel:cp.label};
                };
                const trussRows=[{trussL:d.trussL,trussW:d.trussW,trussH:d.trussH,trussQty:d.trussQty,mkT:d.mkT,mkWalls:d.mkWalls,trussMaterial:d.trussMaterial,drapeDensity:d.drapeDensity,customCeilingItemId:d.customCeilingItemId,customCeilingQty:d.customCeilingQty??null,customMaskingItemId:d.customMaskingItemId}, ...(d.trussRows||[])];
                const platformRows=[{floorL:d.floorL,floorW:d.floorW,plH:d.plH,cpT:d.cpT}, ...(d.platformRows||[])];
                const trussResults=trussRows.map(trussRowCalc);
                const platformResults=platformRows.map(platformRowCalc);
                const structTotal=trussResults.reduce((s,r)=>s+r.trussCost+r.maskCost,0)+platformResults.reduce((s,r)=>s+r.plCost+r.cpCost,0);
                const anyTruss=trussResults.some(r=>r.trussSqft>0), anyFloor=platformResults.some(r=>r.flSqft>0);
                if(!anyTruss&&!anyFloor)return null;
                return <div style={{marginTop:14,borderTop:`1px solid ${border}`,paddingTop:12}}>
                  <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                    <div style={{fontSize:12,fontWeight:600,color:accent}}>{"🏗️"} Zone Structure Cost</div>
                    <div style={{fontSize:13,fontWeight:600,color:accent}}>{fmt(structTotal)}</div>
                  </div>
                  {trussResults.map((r,ri)=> r.trussSqft>0 && <div key={"tr"+ri} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",fontSize:11,borderBottom:`0.5px solid ${border}`}}>
                    <div><span style={{fontWeight:600}}>{ri>0?`Truss #${ri+1} — `:""}{r.isBox?"Box Truss":"Single U"}</span><br/><span style={{fontSize:10,color:textS}}>{r.trussSqft} sqft × ₹{r.trussRate}{r.ceilingItem?` + custom ceiling: ${r.ceilingItem.name}`:""}</span></div>
                    <span style={{fontWeight:600}}>{fmt(r.trussCost)}</span>
                  </div>)}
                  {trussResults.map((r,ri)=> r.maskCost>0 && <div key={"mk"+ri} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",fontSize:11,borderBottom:`0.5px solid ${border}`}}>
                    <div><span style={{fontWeight:600}}>{ri>0?`Truss #${ri+1} — `:""}{r.maskItem?`Custom Masking: ${r.maskItem.name}`:`${r.mkT.charAt(0).toUpperCase()+r.mkT.slice(1)} Masking`}</span><br/><span style={{fontSize:10,color:textS}}>{r.maskItem?`${r.maskWalls.map(w=>w.label).join(" + ")||"walls"} — flat item rate`:`${r.maskWalls.map(w=>`${w.label} ${w.dim}=${w.sqft}`).join(" + ")} = ${r.maskSqft} sqft × ₹${r.mkRate}`}</span></div>
                    <span style={{fontWeight:600}}>{fmt(r.maskCost)}</span>
                  </div>)}
                  {platformResults.map((r,ri)=> r.plCost>0 && <div key={"pl"+ri} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",fontSize:11,borderBottom:`0.5px solid ${border}`}}>
                    <div><span style={{fontWeight:600}}>{ri>0?`Platform #${ri+1} — `:""}Platform ({r.plH==="4in"?"4 inch":"1ft-3ft"})</span><br/><span style={{fontSize:10,color:textS}}>{r.fL}×{r.fW} = {r.flSqft} sqft × ₹{r.plRate}</span></div>
                    <span style={{fontWeight:600}}>{fmt(r.plCost)}</span>
                  </div>)}
                  {platformResults.map((r,ri)=> r.cpCost>0 && <div key={"cp"+ri} style={{display:"flex",justifyContent:"space-between",padding:"5px 0",fontSize:11}}>
                    <div><span style={{fontWeight:600}}>{ri>0?`Platform #${ri+1} — `:""}Carpet ({r.cpLabel})</span><br/><span style={{fontSize:10,color:textS}}>{r.fL}×{r.fW} = {r.flSqft} sqft × ₹{r.cpRate}</span></div>
                    <span style={{fontWeight:600}}>{fmt(r.cpCost)}</span>
                  </div>)}
                </div>;
              })()}
            </div>
            {/* ── Element Breakdown Card — same IMS-inventory-driven search/pricing as Library/Build ── */}
            <div style={{marginBottom:12}}>
              <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginBottom:8}}>
                <div style={{fontSize:12,fontWeight:700,color:"#7C3AED"}}>📋 Element Breakdown ({(zoneUploadReview.elements||[]).length} items)</div>
                <div style={{ display: "flex", gap: 6 }}>
                  {libItems.filter(i => (i.elements || []).length > 0).length > 0 && (
                    <select onChange={e => { if (!e.target.value) return; const src = libItems.find(i => i.id === e.target.value); if (src) setZoneUploadReview({ ...zoneUploadReview, elements: JSON.parse(JSON.stringify(src.elements)) }); e.target.value = ""; }} style={{ ...S.select, fontSize: 10, padding: "3px 6px", width: "auto" }}>
                      <option value="">Copy from...</option>
                      {libItems.filter(i => (i.elements || []).length > 0).map(i => <option key={i.id} value={i.id}>{i.name} ({i.elements.length} items)</option>)}
                    </select>
                  )}
                  <div style={{position:"relative"}}>
                    <input value={zurElSearch} onChange={e=>setZurElSearch(e.target.value)} placeholder="+ Add element..." style={{...S.input,fontSize:10,padding:"3px 8px",width:160,marginBottom:0}} onFocus={()=>setZurElSearch("")}/>
                    {zurElSearch.length>=1&&(()=>{
                      const tokens = zurElSearch.toLowerCase().trim().split(/\s+/).filter(Boolean);
                      const matchesTokens = (haystack) => tokens.every(t => haystack.includes(t));
                      const kitCoveredIds = new Set((zoneUploadReview.elements || []).filter(el => el.invId).flatMap(el => {
                        const it = (imsInventory || []).find(i => i.id === el.invId);
                        return it ? [...kitDescendantIds(it, imsInventory, el.kitOverrides)] : [];
                      }));
                      const invMatches = (imsInventory || []).filter(it => !(zoneUploadReview.elements || []).find(el => el.invId === it.id) && !kitCoveredIds.has(it.id) && !isHiddenSubcat(it, rcSubcatFactors) && matchesTokens([it.name, it.cat, it.subCat || it.subcategory].filter(Boolean).join(" ").toLowerCase()));
                      const patMatches = (recipeOnlyPatterns || []).filter(pt => !(zoneUploadReview.elements || []).find(el => el.patternId === pt.id) && matchesTokens(pt.name.toLowerCase()));
                      const matches = [...invMatches.map(it => ({ kind: "inv", it })), ...patMatches.map(pt => ({ kind: "pat", pt }))];
                      return matches.length > 0 ? <div style={{ position: "absolute", top: "100%", right: 0, zIndex: 50, background: cardBg, border: `1px solid ${border}`, borderRadius: 8, marginTop: 2, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", maxHeight: 340, overflowY: "auto", width: 320 }}>
                        {matches.map(m => {
                          if (m.kind === "pat") { const pt = m.pt; return <div key={"pat:" + pt.id}
                            onClick={() => {
                              if (!(zoneUploadReview.elements || []).find(el => el.patternId === pt.id)) {
                                setZoneUploadReview({ ...zoneUploadReview, elements: [...(zoneUploadReview.elements || []), { name: pt.name, qty: 1, unit: pt.unit, size: "", patternId: pt.id }] });
                              }
                              setZurElSearch("");
                            }}
                            style={{ padding: "8px 10px", fontSize: 11, cursor: "pointer", borderBottom: `1px solid ${border}`, display: "flex", alignItems: "center", gap: 10 }}>
                            <div style={{ width: 56, height: 56, borderRadius: 8, overflow: "hidden", flexShrink: 0, background: isDark ? "#1a1a2e" : "#eee", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              <span style={{ fontSize: 22, opacity: 0.5 }}>🌺</span>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 500, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{pt.name}</span>
                                <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(236,72,153,0.15)", color: "#EC4899", fontWeight: 700, flexShrink: 0 }}>🌺 RECIPE</span>
                              </div>
                              <div style={{ fontSize: 9, color: textS, marginTop: 2 }}>{pt.sub ? pt.sub + " › " : ""}Flower recipe — no inventory item</div>
                            </div>
                          </div>; }
                          const it = m.it; const isKit = Array.isArray(it.subItems) && it.subItems.length > 0; const src = it.img || it.photoUrls?.[0];
                          const remaining = zurRemainingForItem(it.id); const isBlocked = remaining != null && remaining <= 0;
                          return <div key={"inv:" + it.id}
                            onClick={() => {
                              if (isBlocked) return;
                              if (!(zoneUploadReview.elements || []).find(el => el.invId === it.id)) {
                                setZoneUploadReview({ ...zoneUploadReview, elements: [...(zoneUploadReview.elements || []), { name: it.name, qty: 1, unit: it.unit, size: "", invId: it.id }] });
                              }
                              setZurElSearch("");
                            }}
                            style={{ padding: "8px 10px", fontSize: 11, cursor: isBlocked ? "not-allowed" : "pointer", borderBottom: `1px solid ${border}`, display: "flex", alignItems: "center", gap: 10, opacity: isBlocked ? 0.45 : 1 }}>
                            <ItemHoverThumb src={src} size={56} name={it.name} sub={(it.subCat || it.subcategory) ? (it.subCat || it.subcategory) + " › " + (it.cat || "") : it.cat} dims={itemDimsText(it)} border={border} cardBg={cardBg} textP={textP} textS={textS} emptyBg={isDark ? "#1a1a2e" : "#eee"} />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 500, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{it.name}</span>
                                {isKit && <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(99,102,241,0.15)", color: "#6366F1", fontWeight: 700, flexShrink: 0 }}>📦 KIT</span>}
                                {isBlocked && <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(239,68,68,0.15)", color: "#EF4444", fontWeight: 700, flexShrink: 0 }}>🚫 fully used in this event</span>}
                                {!isBlocked && remaining != null && <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(245,158,11,0.15)", color: "#F59E0B", fontWeight: 700, flexShrink: 0 }}>{remaining} left for this event</span>}
                              </div>
                              <div style={{ fontSize: 9, color: textS, marginTop: 2 }}>{(it.subCat || it.subcategory) ? (it.subCat || it.subcategory) + " › " : ""}{it.cat}{itemDimsText(it) ? ` · 📐 ${itemDimsText(it)}` : ""}</div>
                            </div>
                          </div>;
                        })}
                      </div> : <div style={{ position: "absolute", top: "100%", right: 0, zIndex: 50, background: cardBg, border: `1px solid ${border}`, borderRadius: 8, marginTop: 2, padding: "8px 10px", fontSize: 10, color: textS, width: 320 }}>No matches</div>;
                    })()}
                  </div>
                </div>
              </div>
              {(zoneUploadReview.elements||[]).length===0?<div style={{fontSize:11,color:textS,padding:12,textAlign:"center"}}>No elements detected — search and add above or re-run AI</div>:
              <div style={{ fontSize: 10 }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 60px 55px 50px 70px 24px", gap: "4px 5px", alignItems: "center", padding: "0 4px" }}>
                  <div style={{ fontWeight: 600, color: textS, fontSize: 9 }}>ELEMENT</div>
                  <div style={{ fontWeight: 600, color: textS, fontSize: 9 }}>QTY</div>
                  <div style={{ fontWeight: 600, color: textS, fontSize: 9 }}>SIZE</div>
                  <div style={{ fontWeight: 600, color: textS, fontSize: 9 }}>UNIT</div>
                  <div style={{ fontWeight: 600, color: textS, fontSize: 9, textAlign: "right" }}>COST</div>
                  <div></div>
                </div>
                {(zoneUploadReview.elements || []).map((el, idx) => {
                  const rowStyle = { display: "grid", gridTemplateColumns: "1fr 60px 55px 50px 70px 24px", gap: "4px 5px", alignItems: "center", padding: "3px 4px", borderRadius: 6, background: zurHoveredElIdx === idx ? (isDark ? "rgba(255,255,255,0.08)" : "rgba(0,0,0,0.05)") : "transparent" };
                  const rowHover = { onMouseEnter: () => setZurHoveredElIdx(idx), onMouseLeave: () => setZurHoveredElIdx(null) };
                  if (el.invId) {
                    const invItem = (imsInventory || []).find(i => i.id === el.invId);
                    const isKit = !!(invItem && Array.isArray(invItem.subItems) && invItem.subItems.length > 0);
                    const { lineCost, isFloralBlend: floralBlendRaw, floralLocked, realPct, patternSMB } = getElPriceFromInventory(el);
                    const isFloralBlend = floralBlendRaw && !floralLocked; // an "Art" sub-category inventory piece is always 100% artificial - no Ratio / % (owner call 2026-12-06)
                    const thumbSrc = invItem?.img || invItem?.photoUrls?.[0];
                    return (
                      <div key={idx} style={rowStyle} {...rowHover}>
                        <div style={{ fontSize: 11, fontWeight: 500, color: invItem ? textP : "#F59E0B", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <div style={{ width: 20, height: 20, borderRadius: 4, overflow: "hidden", flexShrink: 0, background: isDark ? "#1a1a2e" : "#eee", display: "flex", alignItems: "center", justifyContent: "center", cursor: thumbSrc ? "zoom-in" : "default" }}
                            onMouseEnter={(e) => {
                              if (!thumbSrc) return;
                              const r = e.currentTarget.getBoundingClientRect();
                              const POP = 164;
                              const openUp = window.innerHeight - r.bottom < POP + 8 && r.top > POP + 8;
                              setZurElHoverImg({ idx, openUp, top: openUp ? undefined : r.bottom + 4, bottom: openUp ? window.innerHeight - r.top + 4 : undefined, left: Math.min(r.left, window.innerWidth - 168) });
                            }}
                            onMouseLeave={() => setZurElHoverImg(null)}>
                            {thumbSrc ? <img src={thumbUrl(thumbSrc,20)} decoding="async" alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 10, opacity: 0.3 }}>📦</span>}
                          </div>
                          {zurElHoverImg?.idx === idx && thumbSrc && (
                            <div style={{ position: "fixed", top: zurElHoverImg.top, bottom: zurElHoverImg.bottom, left: zurElHoverImg.left, zIndex: 10000, width: 160, height: 160, borderRadius: 8, overflow: "hidden", border: `2px solid ${border}`, boxShadow: "0 8px 24px rgba(0,0,0,0.4)", pointerEvents: "none" }}>
                              <img src={thumbUrl(thumbSrc,160)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                            </div>
                          )}
                          <span>{invItem?.name || el.name}</span>
                          {isKit && <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(99,102,241,0.15)", color: "#6366F1", fontWeight: 700 }}>📦 KIT</span>}
                          {!invItem && <span title="This inventory item no longer exists" style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(245,158,11,0.15)", color: "#F59E0B", fontWeight: 700 }}>⚠ DELETED</span>}
                          {el.lowConfidence && <span title={`AI matched this by a ${el.matchScore ?? "?"}% keyword overlap, not an exact/near-exact name — please verify it's the right item`} style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(239,68,68,0.15)", color: "#EF4444", fontWeight: 700 }}>❓ VERIFY</span>}
                          {el.matchMethod && !el.lowConfidence && <span title={el.matchMethod === "exact" ? "AI matched this by an exact name match" : el.matchMethod === "substring" ? "AI matched this by a name substring match" : `AI matched this by a ${el.matchScore}% keyword overlap`} style={{ fontSize: 8, opacity: 0.4, cursor: "help" }}>ⓘ</span>}
                          {isFloralBlend && <span style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 9, fontWeight: 700 }}>🌸<button onClick={() => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: undefined }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Use this sub-category's default real/artificial ratio" style={{ padding: "1px 6px", borderRadius: 3, border: "none", cursor: "pointer", background: typeof el.realPct !== "number" ? "#EC4899" : "rgba(236,72,153,0.12)", color: typeof el.realPct !== "number" ? "#fff" : "#EC4899" }}>🌐 Ratio</button><button onClick={() => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: 100 }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Price this element at 100% the recipe's Studio rate, overriding the sub-category's default" style={{ padding: "1px 6px", borderRadius: 3, border: "none", cursor: "pointer", background: el.realPct === 100 ? "#EC4899" : "rgba(236,72,153,0.12)", color: el.realPct === 100 ? "#fff" : "#EC4899" }}>🎯 100%</button><input type="number" min="0" max="100" value={el.realPct ?? ""} placeholder={String(realPct ?? "")} onChange={(e) => { const v = e.target.value; const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: v === "" ? undefined : Math.max(0, Math.min(100, parseFloat(v) || 0)) }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Manually set the exact % real — overrides Ratio/100%" style={{ width: 42, padding: "1px 4px", borderRadius: 3, border: `1px solid ${border}`, background: cardBg, color: textP, fontSize: 9, textAlign: "center" }} /></span>}
                        </div>
                        <input type="number" value={el.qty || ""} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], qty: parseFloat(e.target.value) || 0 }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.input, fontSize: 11, padding: "3px 5px", textAlign: "center" }} placeholder="0" />
                        {patternSMB ? (
                          <select value={el.size || "B"} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], size: e.target.value }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.select, fontSize: 10, padding: "2px 3px" }}>
                            {["S", "M", "B"].map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        ) : <div style={{ fontSize: 10, color: textS, textAlign: "center" }}>—</div>}
                        <div style={{ fontSize: 10, color: textS }}>{invItem?.unit || el.unit}</div>
                        <div style={{ fontSize: 11, fontWeight: 500, textAlign: "right", color: lineCost > 0 ? textP : textS }}>{lineCost > 0 ? fmt(lineCost) : invItem ? "₹0" : "—"}</div>
                        <span onClick={() => { const elems = (zoneUploadReview.elements || []).filter((_, i) => i !== idx); setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12, textAlign: "center" }}>×</span>
                        {isKit && (
                          <div style={{ gridColumn: "1 / -1" }}>
                            <KitComponentsEditor
                              item={invItem}
                              overrides={el.kitOverrides}
                              onChange={(next) => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], kitOverrides: next }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }}
                              imsInventory={imsInventory}
                              flowerPatterns={(dealCheckData||studioFloralData)?.flowerPatterns||recipeOnlyPatterns}
                              qtyMultiplier={el.qty || 1}
                              dealAwareness={{ getRemaining: (itemId) => zurRemainingForItem(itemId, idx) }}
                              rcSubcatFactors={rcSubcatFactors}
                              rcFactorByKey={rcFactorByKey}
                              mandiCatalogue={(dealCheckData||studioFloralData)?.mandiCatalogue || []} studioMarkup={Number((dealCheckData||studioFloralData)?.defaultStudioMarkup) || 3} elSize={el.size}
                              floralRatio={floralRatio} rcFloralModeByKey={rcFloralModeByKey} floralSettings={(dealCheckData||studioFloralData) || {}}
                              textP={textP} textS={textS} border={border} cardBg={cardBg} accent={accent} isDark={isDark} fmt={fmt}
                            />
                          </div>
                        )}
                      </div>
                    );
                  }
                  if (el.patternId) {
                    const { lineCost, isFloralBlend: floralBlendRaw, floralLocked, realPct, patternSMB } = getElPriceFromPattern(el);
                    const isFloralBlend = floralBlendRaw && !floralLocked; // a recipe of only inventory pieces / real-only flowers - no Ratio / %
                    const livePattern = (recipeOnlyPatterns || []).find(p => p.id === el.patternId);
                    const patternExists = !!livePattern;
                    return (
                      <div key={idx} style={rowStyle} {...rowHover}>
                        <div style={{ fontSize: 11, fontWeight: 500, color: textP, display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                          <div style={{ width: 20, height: 20, borderRadius: 4, overflow: "hidden", flexShrink: 0, background: isDark ? "#1a1a2e" : "#eee", display: "flex", alignItems: "center", justifyContent: "center" }}>
                            <span style={{ fontSize: 11, opacity: 0.5 }}>🌺</span>
                          </div>
                          {el.name}
                          <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(236,72,153,0.15)", color: "#EC4899", fontWeight: 700 }}>🌺 RECIPE</span>
                          {!patternExists && <span title="This flower recipe no longer exists" style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(245,158,11,0.15)", color: "#F59E0B", fontWeight: 700 }}>⚠ DELETED</span>}
                          {el.lowConfidence && <span title={`AI matched this by a ${el.matchScore ?? "?"}% keyword overlap, not an exact/near-exact name — please verify it's the right recipe`} style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(239,68,68,0.15)", color: "#EF4444", fontWeight: 700 }}>❓ VERIFY</span>}
                          {el.matchMethod && !el.lowConfidence && <span title={el.matchMethod === "exact" ? "AI matched this by an exact name match" : el.matchMethod === "substring" ? "AI matched this by a name substring match" : `AI matched this by a ${el.matchScore}% keyword overlap`} style={{ fontSize: 8, opacity: 0.4, cursor: "help" }}>ⓘ</span>}
                          {isFloralBlend && <span style={{ display: "flex", alignItems: "center", gap: 2, fontSize: 9, fontWeight: 700 }}>🌸<button onClick={() => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: undefined }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Use this sub-category's default real/artificial ratio" style={{ padding: "1px 6px", borderRadius: 3, border: "none", cursor: "pointer", background: typeof el.realPct !== "number" ? "#EC4899" : "rgba(236,72,153,0.12)", color: typeof el.realPct !== "number" ? "#fff" : "#EC4899" }}>🌐 Ratio</button><button onClick={() => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: 100 }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Price this element at 100% the recipe's Studio rate, overriding the sub-category's default" style={{ padding: "1px 6px", borderRadius: 3, border: "none", cursor: "pointer", background: el.realPct === 100 ? "#EC4899" : "rgba(236,72,153,0.12)", color: el.realPct === 100 ? "#fff" : "#EC4899" }}>🎯 100%</button><input type="number" min="0" max="100" value={el.realPct ?? ""} placeholder={String(realPct ?? "")} onChange={(e) => { const v = e.target.value; const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], realPct: v === "" ? undefined : Math.max(0, Math.min(100, parseFloat(v) || 0)) }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} title="Manually set the exact % real — overrides Ratio/100%" style={{ width: 42, padding: "1px 4px", borderRadius: 3, border: `1px solid ${border}`, background: cardBg, color: textP, fontSize: 9, textAlign: "center" }} /></span>}
                        </div>
                        <input type="number" value={el.qty || ""} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], qty: parseFloat(e.target.value) || 0 }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.input, fontSize: 11, padding: "3px 5px", textAlign: "center" }} placeholder="0" />
                        {patternSMB ? (
                          <select value={el.size || "B"} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], size: e.target.value }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.select, fontSize: 10, padding: "2px 3px" }}>
                            {["S", "M", "B"].map(s => <option key={s} value={s}>{s}</option>)}
                          </select>
                        ) : <div style={{ fontSize: 10, color: textS, textAlign: "center" }}>—</div>}
                        <div style={{ fontSize: 10, color: textS }}>{livePattern?.unit || el.unit}</div>
                        <div style={{ fontSize: 11, fontWeight: 500, textAlign: "right", color: lineCost > 0 ? textP : textS }}>{lineCost > 0 ? fmt(lineCost) : "₹0"}</div>
                        <span onClick={() => { const elems = (zoneUploadReview.elements || []).filter((_, i) => i !== idx); setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12, textAlign: "center" }}>×</span>
                      </div>
                    );
                  }
                  const rc = rcItems.find(i => i.name === el.name);
                  const sizes = rcIsSMB(rc) ? ["S","M","B"] : null;
                  const isTrussSqft = rc && rc.unit === "truss_sqft";
                  let unitPrice=0;
                  if(rc){const sz=(el.size||"").toUpperCase();if(rcIsSMB(rc)){if(sz==="S")unitPrice=rc.inhouseS||0;else if(sz==="B")unitPrice=rc.inhouseB||0;else unitPrice=rc.inhouseM||0;}else{unitPrice=rc.inhouseFlat||0;}}
                  const lineCost=(el.qty||0)*unitPrice;
                  return (
                  <div key={idx} style={rowStyle} {...rowHover}>
                    <div style={{ fontSize: 11, fontWeight: 500, color: rc ? textP : "#F59E0B", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>{el.name}{(el.new || !rc) && <span style={{ fontSize: 7, padding: "1px 4px", borderRadius: 3, background: "rgba(245,158,11,0.15)", color: "#F59E0B", fontWeight: 700 }}>NEW</span>}</div>
                    {isTrussSqft ? (
                      <div title="Area-based — uses zone truss/floor sqft" style={{ fontSize: 11, fontWeight: 600, color: textS, padding: "3px 5px", borderRadius: 4, background: isDark?"rgba(59,130,246,0.08)":"rgba(59,130,246,0.06)", textAlign: "center" }}>area</div>
                    ) : (
                      <input type="number" value={el.qty || ""} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], qty: parseFloat(e.target.value) || 0 }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.input, fontSize: 11, padding: "3px 5px", textAlign: "center" }} placeholder="0" />
                    )}
                    {sizes ? (
                      <select value={el.size || sizes[0]} onChange={e => { const elems = [...(zoneUploadReview.elements || [])]; elems[idx] = { ...elems[idx], size: e.target.value }; setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ ...S.select, fontSize: 10, padding: "2px 3px" }}>
                        {sizes.map(s => <option key={s} value={s}>{s}</option>)}
                      </select>
                    ) : <div style={{ fontSize: 10, color: textS, textAlign: "center" }}>—</div>}
                    <div style={{ fontSize: 10, color: textS }}>{rc?.unit || el.unit}</div>
                    <div style={{ fontSize: 11, fontWeight: 500, textAlign: "right", color: (isTrussSqft ? unitPrice : lineCost) > 0 ? textP : textS }}>{isTrussSqft ? (unitPrice > 0 ? `₹${unitPrice.toLocaleString("en-IN")}/sqft` : "—") : (lineCost > 0 ? fmt(lineCost) : rc ? "₹0" : "—")}</div>
                    <span onClick={() => { const elems = (zoneUploadReview.elements || []).filter((_, i) => i !== idx); setZoneUploadReview({ ...zoneUploadReview, elements: elems }); }} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12, textAlign: "center" }}>×</span>
                  </div>
                  );})}
              </div>}
              {(zoneUploadReview.elements||[]).length>0&&<div style={{display:"flex",justifyContent:"space-between",paddingTop:8,borderTop:`1px solid ${border}`,marginTop:6}}>
                <div style={{fontSize:11,fontWeight:700,color:textP}}>Element Total</div>
                <div style={{fontSize:13,fontWeight:700,color:accent}}>{fmt(calcElsCost(zoneUploadReview.elements,false))}</div>
              </div>}
              <div style={{ marginTop: 8, fontSize: 10, color: textS }}>Manually-added elements come from IMS inventory (📦 KIT items price as one line at the kit's own rate). Items tagged <span style={{color:"#F59E0B",fontWeight:600}}>NEW</span> were AI-detected but have no matching IMS inventory item — add the item to Inventory, or remove. Items tagged <span style={{color:"#EF4444",fontWeight:600}}>❓ VERIFY</span> were matched by a weak keyword guess, not an exact name — double-check they're the right item.</div>
            </div>
            {/* ── Print — a print job (Flex/Vinyl/Sunboard etc.); linking it to an inventory element
                 is optional, not required, since a print isn't always for something already in
                 Inventory (e.g. a custom banner/backdrop graphic). ── */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#0EA5E9" }}>🖨️ Print</div>
                <button onClick={() => {
                  const entry = { id: "PR" + Date.now() + Math.floor(Math.random() * 1000), material: (imsPrintMaterials || [])[0]?.id || "", areaW: 0, areaD: 0, qty: 1, refImageUrl: "", invId: null };
                  setZoneUploadReview({ ...zoneUploadReview, prints: [...(zoneUploadReview.prints || []), entry] });
                }} style={{ padding: "4px 10px", borderRadius: 8, border: "1px solid #0EA5E9", background: "rgba(14,165,233,0.14)", color: "#0EA5E9", fontSize: 10, fontWeight: 600, cursor: "pointer" }}>+ Add Print Row</button>
              </div>
              {(() => {
                // Opens with one ready-to-edit blank row instead of a "no prints" empty state — purely
                // visual (not written to zoneUploadReview.prints) until the user actually edits it.
                const rows = (zoneUploadReview.prints || []).length === 0
                  ? [{ id: "__phantom__", material: (imsPrintMaterials || [])[0]?.id || "", areaW: 0, areaD: 0, qty: 1, refImageUrl: "", invId: null }]
                  : zoneUploadReview.prints;
                return (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {rows.map((p, pi) => {
                    const isPhantom = p.id === "__phantom__";
                    const invItem = p.invId ? (imsInventory || []).find(i => i.id === p.invId) : null;
                    const thumbSrc = invItem?.img || invItem?.photoUrls?.[0];
                    const mat = (imsPrintMaterials || []).find(m => m.id === p.material);
                    const sqft = (Number(p.areaW) || 0) * (Number(p.areaD) || 0);
                    const rate = mat?.ratePerSqft || 0;
                    const qty = Math.max(1, Math.round(Number(p.qty) || 1));
                    const cost = sqft * rate * qty;
                    const setPrint = (patch) => {
                      if (isPhantom) { setZoneUploadReview({ ...zoneUploadReview, prints: [{ ...p, ...patch, id: "PR" + Date.now() + Math.floor(Math.random() * 1000) }] }); return; }
                      setZoneUploadReview({ ...zoneUploadReview, prints: zoneUploadReview.prints.map((x, i) => (i === pi ? { ...x, ...patch } : x)) });
                    };
                    const linkQ = zurPrintSearch[p.id] || "";
                    return (
                      <div key={p.id} style={{ padding: "8px 10px", borderRadius: 8, background: isDark ? "rgba(14,165,233,0.06)" : "rgba(14,165,233,0.05)", border: "1px solid rgba(14,165,233,0.25)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          <select value={p.material || ""} onChange={e => setPrint({ material: e.target.value })} style={{ ...S.select, fontSize: 10, padding: "3px 6px", width: "auto" }}>
                            <option value="">Material…</option>
                            {(imsPrintMaterials || []).map(m => <option key={m.id} value={m.id}>{m.name} (₹{m.ratePerSqft}/sqft)</option>)}
                          </select>
                          <input type="number" min="0" step="0.1" value={p.areaW || ""} onChange={e => setPrint({ areaW: parseFloat(e.target.value) || 0 })} placeholder="W ft" style={{ ...S.input, fontSize: 10, padding: "3px 6px", width: 56, marginBottom: 0, textAlign: "center" }} />
                          <span style={{ fontSize: 10, color: textS }}>×</span>
                          <input type="number" min="0" step="0.1" value={p.areaD || ""} onChange={e => setPrint({ areaD: parseFloat(e.target.value) || 0 })} placeholder="D ft" style={{ ...S.input, fontSize: 10, padding: "3px 6px", width: 56, marginBottom: 0, textAlign: "center" }} />
                          <span style={{ fontSize: 10, color: textS }}>ft = {sqft ? sqft.toFixed(1) : 0} sqft</span>
                          <span style={{ fontSize: 10, color: textS }}>×</span>
                          <input type="number" min="1" step="1" value={p.qty ?? 1} onChange={e => setPrint({ qty: Math.max(1, Math.round(parseFloat(e.target.value) || 1)) })} title="Qty — how many copies of this same print" style={{ ...S.input, fontSize: 10, padding: "3px 6px", width: 40, marginBottom: 0, textAlign: "center" }} />
                          <span style={{ fontSize: 11, fontWeight: 700, color: "#0EA5E9", marginLeft: "auto" }}>{rate > 0 ? fmt(cost) : "— pick material"}</span>
                          {!isPhantom && <span onClick={() => setZoneUploadReview({ ...zoneUploadReview, prints: zoneUploadReview.prints.filter((_, i) => i !== pi) })} style={{ cursor: "pointer", color: "#E11D48", fontWeight: 700, fontSize: 12 }}>×</span>}
                        </div>
                        <input value={p.refImageUrl || ""} onChange={e => setPrint({ refImageUrl: e.target.value })} placeholder="Reference image URL (optional)" style={{ ...S.input, fontSize: 10, padding: "3px 8px", marginTop: 6, marginBottom: 0, width: "100%" }} />
                        {p.refImageUrl && <img src={p.refImageUrl} alt="" style={{ marginTop: 6, width: "100%", maxHeight: 100, objectFit: "cover", borderRadius: 6 }} onError={e => { e.target.style.display = "none"; }} />}
                        {/* Optional link to an inventory element — for cross-reference only, never required */}
                        {p.invId ? (
                          <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
                            <div style={{ width: 20, height: 20, borderRadius: 4, overflow: "hidden", flexShrink: 0, background: isDark ? "#1a1a2e" : "#eee", display: "flex", alignItems: "center", justifyContent: "center" }}>
                              {thumbSrc ? <img src={thumbSrc} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 10, opacity: 0.3 }}>📦</span>}
                            </div>
                            <span style={{ fontSize: 10, color: invItem ? textS : "#F59E0B", flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>🔗 {invItem ? invItem.name : `⚠ ${p.invId} not in IMS`}</span>
                            <span onClick={() => setPrint({ invId: null })} style={{ cursor: "pointer", color: textS, fontSize: 9, textDecoration: "underline" }}>Unlink</span>
                          </div>
                        ) : (
                          <div style={{ position: "relative", marginTop: 6 }}>
                            <input value={linkQ} onChange={e => setZurPrintSearch(prev => ({ ...prev, [p.id]: e.target.value }))} placeholder="🔗 Link to an inventory item (optional)" style={{ ...S.input, fontSize: 10, padding: "3px 8px", width: "100%", marginBottom: 0 }} />
                            {linkQ.trim() && (() => {
                              const tokens = linkQ.toLowerCase().trim().split(/\s+/).filter(Boolean);
                              const matches = (imsInventory || []).filter(it => tokens.every(t => (it.name + " " + (it.subCat || it.subcategory || "") + " " + (it.cat || "")).toLowerCase().includes(t))).slice(0, 40);
                              return (
                                <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 50, background: cardBg, border: `1px solid ${border}`, borderRadius: 8, marginTop: 2, boxShadow: "0 4px 16px rgba(0,0,0,0.2)", maxHeight: 260, overflowY: "auto" }}>
                                  {matches.length === 0 && <div style={{ padding: "8px 10px", fontSize: 10, color: textS }}>No matches</div>}
                                  {matches.map(it => {
                                    const src = it.img || it.photoUrls?.[0];
                                    return (
                                      <div key={it.id} onClick={() => {
                                        const toFt = (v, u) => (Number(v) || 0) * ({ Feet: 1, Inches: 1 / 12, Cm: 1 / 30.48, Metre: 3.28084 }[u] || 1);
                                        const patch = { invId: it.id };
                                        if (!p.areaW && !p.areaD) { if (it.printW) patch.areaW = toFt(it.printW, it.printUnit); if (it.printL) patch.areaD = toFt(it.printL, it.printUnit); }
                                        setPrint(patch);
                                        setZurPrintSearch(prev => ({ ...prev, [p.id]: "" }));
                                      }} style={{ padding: "8px 10px", fontSize: 11, cursor: "pointer", borderBottom: `1px solid ${border}`, display: "flex", alignItems: "center", gap: 10 }}>
                                        <div style={{ width: 32, height: 32, borderRadius: 6, overflow: "hidden", flexShrink: 0, background: isDark ? "#1a1a2e" : "#eee", display: "flex", alignItems: "center", justifyContent: "center" }}>
                                          {src ? <img src={src} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <span style={{ fontSize: 15, opacity: 0.3 }}>📦</span>}
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                          <div style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 500 }}>{it.name}</div>
                                          <div style={{ fontSize: 9, color: textS, marginTop: 2 }}>{(it.subCat || it.subcategory) ? (it.subCat || it.subcategory) + " › " : ""}{it.cat}{it.printW ? " · print area on file" : ""}</div>
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            })()}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  {(zoneUploadReview.prints || []).length > 0 && <div style={{ display: "flex", justifyContent: "space-between", fontSize: 11, fontWeight: 700, paddingTop: 4 }}>
                    <span style={{ color: textP }}>Print Total</span>
                    <span style={{ color: "#0EA5E9" }}>{fmt((zoneUploadReview.prints || []).reduce((sum, p) => { const m = (imsPrintMaterials || []).find(x => x.id === p.material); const s = (Number(p.areaW) || 0) * (Number(p.areaD) || 0); const q = Math.max(1, Math.round(Number(p.qty) || 1)); return sum + s * (m?.ratePerSqft || 0) * q; }, 0))}</span>
                  </div>}
                </div>
                );
              })()}
            </div>
          </div>
          <div style={{padding:"14px 20px",borderTop:`1px solid ${border}`,display:"flex",gap:10,justifyContent:"flex-end"}}>
            <button onClick={()=>closeZoneUploadReview()} style={S.btn(false)}>Cancel</button>
            <button onClick={applyZoneUpload} style={{...S.btn(true),padding:"10px 24px",fontSize:13}}>✓ Apply to {(customZones||[]).find(cz=>cz.id===zoneUploadReview.elKey)?.name||zoneLabelsD[zoneUploadReview.elKey]?.label||"Zone"}</button>
          </div>
        </div>
      </div>}

      {/* Photo preview */}
      {previewImg&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.9)",zIndex:100001,display:"flex",alignItems:"center",justifyContent:"center",cursor:"pointer"}} onClick={()=>setPreviewImg(null)}><img src={previewImg} alt="" style={{maxWidth:"90vw",maxHeight:"85vh",objectFit:"contain",borderRadius:12}}/></div>}

      {/* ═══ Element gallery — zone photo viewer (grid + full-screen single) ═══ */}
      {elGallery&&(
        <div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.95)",zIndex:200,display:"flex",flexDirection:"column",overflow:"hidden"}} onClick={()=>{setElGallery(null);setGalleryIdx(null);}}>
          <div style={{padding:"16px 24px",display:"flex",justifyContent:"space-between",alignItems:"center",flexShrink:0}} onClick={e=>e.stopPropagation()}>
            <div>
              <div style={{fontSize:20,fontWeight:700,color:"#fff"}}>{zoneLabelsD[elGallery.elKey]?.icon} {elGallery.title}</div>
              <div style={{fontSize:12,color:"#9CA3AF",marginTop:2}}>{elGallery.photos.length} photos · Tap to select · Selected photo sets pricing</div>
            </div>
            <button onClick={()=>{setElGallery(null);setGalleryIdx(null);}} style={{background:"rgba(255,255,255,0.1)",border:"none",color:"#fff",width:40,height:40,borderRadius:"50%",cursor:"pointer",fontSize:20,fontWeight:700}}>✕</button>
          </div>
          <div style={{flex:1,overflowY:"auto",padding:"0 24px 24px"}} onClick={e=>e.stopPropagation()}>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(280px,1fr))",gap:16}}>
              {elGallery.photos.map((ph,i)=>{
                const isSelected = elSelectedPhoto[elGallery.elKey]?.src === ph.src;
                let photoElCost = calcPhotoCost(elGallery.elKey, ph);
                const catInfo = getCat(getFullCost(ph));
                return (
                <div key={i} style={{borderRadius:14,overflow:"hidden",background:isSelected?"#0D2818":"#1A1A2E",border:isSelected?"3px solid #059669":"3px solid transparent",cursor:"pointer",transition:"all 0.15s"}}
                  onClick={()=>setGalleryIdx(i)}>
                  <div style={{position:"relative"}}>
                    <img src={fitUrl(ph.src,420)} decoding="async" alt={ph.eventName||ph.title||""} loading="lazy" style={{width:"100%",height:220,objectFit:"cover",display:"block"}} onError={e=>{e.target.style.display="none"}}/>
                    {showCosts&&<div style={{position:"absolute",top:12,left:12,background:isSelected?"#059669":"rgba(0,0,0,0.7)",color:"#fff",padding:"5px 12px",borderRadius:8,fontSize:14,fontWeight:700}}>{fmt(photoElCost)}</div>}
                    {isSelected&&<div style={{position:"absolute",top:12,right:12,background:"#059669",color:"#fff",width:32,height:32,borderRadius:"50%",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18,fontWeight:700}}>✓</div>}
                    {ph.category&&<div style={{position:"absolute",bottom:12,left:12,display:"flex",gap:6}}>
                      <span style={{fontSize:11,padding:"3px 10px",borderRadius:8,background:catInfo.bg,color:catInfo.color,fontWeight:600}}>{ph.category}</span>
                      <span style={{fontSize:11,padding:"3px 10px",borderRadius:8,background:"rgba(0,0,0,0.6)",color:"#fff"}}>{ph.fn} · {ph.space}</span>
                    </div>}
                    {ph.isWebResult&&<div style={{position:"absolute",bottom:12,left:12,display:"flex",gap:6}}>
                      <span style={{fontSize:11,padding:"3px 10px",borderRadius:8,background:"rgba(201,169,110,0.9)",color:"#0F0F1A",fontWeight:700}}>{"🌐"} {ph.source||"Web"}</span>
                    </div>}
                  </div>
                  <div style={{padding:"12px 16px"}}>
                    {/* title only — eventName on a library photo is its storage filename, which is a
                        20-character id and reads as a bug rather than a name. */}
                    <div style={{fontSize:14,fontWeight:600,color:"#fff",marginBottom:4}}>{ph.title||"Inspiration"}</div>
                    {ph.desc&&<div style={{fontSize:11,color:"#9CA3AF",lineHeight:1.5,marginBottom:6}}>{ph.desc}</div>}
                    {ph.tags?.length>0&&<div style={{display:"flex",gap:4,marginTop:6,flexWrap:"wrap"}}>{ph.tags.slice(0,4).map((t,j)=><span key={j} style={{fontSize:9,padding:"2px 8px",borderRadius:6,background:"rgba(201,169,110,0.15)",color:"#C9A96E"}}>{t}</span>)}</div>}
                  </div>
                </div>);
              })}
            </div>
            {elInspo[elGallery.elKey]?.length>0&&(<>
              <div style={{fontSize:14,fontWeight:600,color:"#C9A96E",marginTop:24,marginBottom:12}}>✨ Web Inspiration</div>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill,minmax(240px,1fr))",gap:14}}>
                {elInspo[elGallery.elKey].map((card,ci)=>(
                  <div key={card.id||ci} style={{borderRadius:12,overflow:"hidden",background:"#1A1A2E"}}>
                    <div style={{background:card.blobUrl?`url(${card.blobUrl}) center/cover no-repeat`:card.gradient,height:120,position:"relative",overflow:"hidden"}}>
                      <span style={{position:"absolute",bottom:6,left:6,fontSize:10,padding:"2px 8px",borderRadius:6,background:"rgba(0,0,0,0.5)",color:"#fff",zIndex:2}}>{card.source}</span>
                    </div>
                    <div style={{padding:"10px 14px"}}>
                      <div style={{fontSize:13,fontWeight:700,color:"#fff",marginBottom:4}}>{card.title}</div>
                      <div style={{fontSize:11,color:"#9CA3AF",lineHeight:1.5,marginBottom:8}}>{card.desc}</div>
                      {card.img&&<button disabled={zoneAiFilling[elGallery.elKey]} onClick={async()=>{
                        setZoneAiFilling(p=>({...p,[elGallery.elKey]:true}));
                        try{const result=await Promise.race([aiTagImage(card.img),new Promise((_,r)=>setTimeout(()=>r(new Error("timeout")),25000))]);
                          if(result?.elements?.length){setZoneElements(p=>({...p,[elGallery.elKey]:result.elements}));setElSelectedPhoto(p=>({...p,[elGallery.elKey]:{src:card.img,eventName:card.title}}));showMsg(`✓ ${result.elements.length} elements extracted`,"green");setElGallery(null);}
                          else{showMsg("Couldn't extract — try another","red");}}catch{showMsg("Failed — try another","red");}
                        setZoneAiFilling(p=>({...p,[elGallery.elKey]:false}));
                      }} style={{width:"100%",padding:"8px 10px",borderRadius:8,border:"none",cursor:"pointer",fontSize:12,fontWeight:700,background:"linear-gradient(135deg,#C9A96E,#A67C3D)",color:"#0F0F1A"}}>
                        {zoneAiFilling[elGallery.elKey]?"🔄 Extracting...":"✨ Use This Look → Auto Price"}
                      </button>}
                    </div>
                  </div>
                ))}
              </div>
            </>)}
          </div>
          {galleryIdx!==null&&elGallery.photos[galleryIdx]&&(()=>{
            const ph=elGallery.photos[galleryIdx];const total=elGallery.photos.length;
            const isSelected=elSelectedPhoto[elGallery.elKey]?.src===ph.src;
            let photoElCost=calcPhotoCost(elGallery.elKey, ph);
            const goPrev=()=>setGalleryIdx(p=>p>0?p-1:total-1);
            const goNext=()=>setGalleryIdx(p=>p<total-1?p+1:0);
            return(<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.97)",zIndex:300,display:"flex",alignItems:"center",justifyContent:"center"}} onClick={()=>{setElGallery(null);setGalleryIdx(null);}}>
              <button onClick={()=>{setElGallery(null);setGalleryIdx(null);}} style={{position:"absolute",top:16,right:16,background:"rgba(255,255,255,0.08)",border:"none",color:"rgba(255,255,255,0.5)",width:36,height:36,borderRadius:"50%",cursor:"pointer",fontSize:16,fontWeight:700,zIndex:310}}>✕</button>
              <button onClick={e=>{e.stopPropagation();goPrev();}} style={{position:"absolute",left:12,top:"50%",transform:"translateY(-50%)",width:44,height:44,borderRadius:"50%",background:"rgba(255,255,255,0.06)",border:"none",color:"rgba(255,255,255,0.6)",fontSize:20,cursor:"pointer",zIndex:310,display:"flex",alignItems:"center",justifyContent:"center"}}>{"◀"}</button>
              <button onClick={e=>{e.stopPropagation();goNext();}} style={{position:"absolute",right:12,top:"50%",transform:"translateY(-50%)",width:44,height:44,borderRadius:"50%",background:"rgba(255,255,255,0.06)",border:"none",color:"rgba(255,255,255,0.6)",fontSize:20,cursor:"pointer",zIndex:310,display:"flex",alignItems:"center",justifyContent:"center"}}>{"▶"}</button>
              <div onClick={e=>e.stopPropagation()} style={{position:"relative",maxWidth:"92vw",maxHeight:"92vh"}}>
                <img src={ph.src} alt="" style={{maxWidth:"92vw",maxHeight:"92vh",objectFit:"contain",borderRadius:10,display:"block"}} onError={e=>{e.target.style.display="none"}}/>
                {showCosts&&<div style={{position:"absolute",bottom:16,right:16,background:"rgba(0,0,0,0.65)",backdropFilter:"blur(8px)",padding:"6px 14px",borderRadius:10}}>
                  <div style={{fontSize:16,fontWeight:700,color:"#C9A96E"}}>{fmt(photoElCost)}</div>
                </div>}
                {isSelected&&<div style={{position:"absolute",top:16,left:16,background:"#059669",color:"#fff",padding:"4px 12px",borderRadius:8,fontSize:11,fontWeight:600}}>{"✓"} Selected</div>}
                {ph.isWebResult&&<div style={{position:"absolute",bottom:16,left:16,right:16,display:"flex",gap:10,alignItems:"center"}}>
                  <div style={{flex:1}}>
                    <div style={{fontSize:14,fontWeight:700,color:"#fff",textShadow:"0 1px 4px rgba(0,0,0,0.7)",marginBottom:2}}>{ph.title||ph.eventName}</div>
                    {ph.desc&&<div style={{fontSize:11,color:"rgba(255,255,255,0.7)",textShadow:"0 1px 4px rgba(0,0,0,0.7)",maxWidth:400}}>{ph.desc}</div>}
                    {ph.source&&<span style={{fontSize:9,padding:"2px 8px",borderRadius:6,background:"rgba(0,0,0,0.5)",color:"rgba(255,255,255,0.8)",marginTop:4,display:"inline-block"}}>{ph.source}</span>}
                  </div>
                  <button disabled={zoneAiFilling[elGallery.elKey]} onClick={async(e)=>{
                    e.stopPropagation();
                    setZoneAiFilling(p=>({...p,[elGallery.elKey]:true}));
                    try{const result=await Promise.race([aiTagImage(ph.src),new Promise((_,r)=>setTimeout(()=>r(new Error("timeout")),25000))]);
                      if(result?.elements?.length){setZoneElements(p=>({...p,[elGallery.elKey]:result.elements}));setElSelectedPhoto(p=>({...p,[elGallery.elKey]:{src:ph.src,eventName:ph.title||ph.eventName}}));showMsg(`✓ ${result.elements.length} elements extracted`,"green");setElGallery(null);setGalleryIdx(null);}
                      else{showMsg("Couldn't extract — try another","red");}}catch{showMsg("Failed — try another","red");}
                    setZoneAiFilling(p=>({...p,[elGallery.elKey]:false}));
                  }} style={{padding:"12px 24px",borderRadius:12,border:"none",cursor:"pointer",fontSize:14,fontWeight:700,background:"linear-gradient(135deg,#C9A96E,#A67C3D)",color:"#0F0F1A",whiteSpace:"nowrap",opacity:zoneAiFilling[elGallery.elKey]?0.6:1}}>
                    {zoneAiFilling[elGallery.elKey]?"🔄 Extracting...":"✨ Use This Look"}
                  </button>
                </div>}
              </div>
              <div style={{position:"absolute",bottom:16,left:"50%",transform:"translateX(-50%)",fontSize:11,color:"rgba(255,255,255,0.3)",zIndex:310}}>{galleryIdx+1} / {total}</div>
            </div>);
          })()}
          <div style={{flexShrink:0,padding:"14px 24px",background:"#12121F",borderTop:"1px solid rgba(255,255,255,0.06)"}} onClick={e=>e.stopPropagation()}>
            <div style={{display:"flex",gap:12,alignItems:"center"}}>
              <div style={{flex:1}}>
                <div style={{fontSize:10,color:"#C9A96E",marginBottom:4,fontWeight:600}}>📝 Client Notes for {zoneLabelsD[elGallery.elKey]?.label}</div>
                <input value={elNotes[elGallery.elKey]||""} onChange={e=>setElNotes(p=>({...p,[elGallery.elKey]:e.target.value}))}
                  placeholder={`e.g. "No couch on stage", "Add more roses", "Keep it minimal"...`}
                  style={{width:"100%",padding:"10px 14px",borderRadius:10,border:"1px solid rgba(255,255,255,0.1)",background:"#0F0F1A",color:"#fff",fontSize:13,outline:"none",boxSizing:"border-box"}}/>
              </div>
              <button onClick={()=>{setElGallery(null);setGalleryIdx(null);}} style={{padding:"10px 24px",borderRadius:10,border:"none",background:"#C9A96E",color:"#0F0F1A",fontSize:13,fontWeight:700,cursor:"pointer"}}>Done ✓</button>
            </div>
          </div>
        </div>
      )}

      {/* §23 Phase 2.9d — Paint Allocation Picker (replaces single-colour ColourPicker for elements) */}
      {paintPickerTarget && (() => {
        const {zoneKey, elIdx} = paintPickerTarget;
        const el = (zoneElements[zoneKey] || [])[elIdx];
        if (!el) return null;
        // Look up by invId (stable across renames) when the element has one; name-match is only a
        // fallback for legacy elements tagged before invId-based lookup existed.
        const invItem = el.invId
          ? (imsInventory || []).find(i => i.id === el.invId)
          : (imsInventory || []).find(i => i.name === el.name);
        const baseColour = invItem?.baseColour || "Ivory";
        // Same rate the bill charges (lib/studio/paint.js paintLinesFor): the item's own paint cost, else the highest
        // in its sub-category, else the IMS default — `paintCost ?? default` showed +₹0 for an item with a 0 cost.
        const paintCost = Number(invItem?.paintCost) > 0 ? Number(invItem.paintCost)
          : maxRepaintCostInSubcat(invItem?.subCat || invItem?.subcategory || "", imsInventory || [], imsDefaultPaintCost ?? 400);
        // Pick active function's palette
        const activePalette = activeFnIdx === 0 ? clientPalette : (extraFunctions[activeFnIdx - 1]?.palette || "Custom");
        // Initial allocation from current state (normalized from legacy paintOverride if needed)
        const initialAllocation = normalizePaintAllocation(el, baseColour);
        return (
          <AllocationPicker
            isDark={isDark} accent={accent}
            open={true}
            onClose={() => setPaintPickerTarget(null)}
            elName={el.name}
            totalQty={Number(el.qty) || 0}
            baseColour={baseColour}
            paintCost={paintCost}
            initialAllocation={initialAllocation}
            colourCatalogue={imsColourCatalogue}
            paletteCatalogue={imsPaletteCatalogue}
            palette={activePalette}
            onSave={(allocs) => {
              const elems = [...(zoneElements[zoneKey] || [])];
              const next = {...elems[elIdx]};
              // Drop legacy single-colour field — paintAllocation is now authoritative
              delete next.paintOverride;
              if (Array.isArray(allocs) && allocs.length > 0) {
                next.paintAllocation = allocs;
              } else {
                delete next.paintAllocation;
              }
              elems[elIdx] = next;
              setZoneElements(p => ({...p, [zoneKey]: elems}));
              setPaintPickerTarget(null);
            }}
          />
        );
      })()}

      {/* §23 Phase 2.9f — Fabric AllocationPicker (Masking / Liza / Curtains, one at a time) */}
      {fabricPickerTarget && (() => {
        const { fnIdx, zoneKey, fabricType, rowIdx = 0 } = fabricPickerTarget;
        const trussInvLocal = dealCheckData?.trussInv;
        if (!trussInvLocal) { setFabricPickerTarget(null); return null; }
        // Read the relevant fn's data (active fn from flat state, others from fnBuilds)
        const isActiveFn = fnIdx === activeFnIdx;
        const fnZC  = isActiveFn ? zoneConfig : (fnBuilds[fnIdx]?.zoneConfig || {});
        const fnEsp = isActiveFn ? elSelectedPhoto : (fnBuilds[fnIdx]?.elSelectedPhoto || {});
        const zCfg = fnZC[zoneKey] || {};
        // Row 0 = the zone's own scalar fields; extra rows live on zCfg.extraTrussRows[rowIdx-1].
        const row = rowIdx === 0 ? zCfg : ((zCfg.extraTrussRows || [])[rowIdx - 1] || {});
        const photoUrl = fnEsp[zoneKey];
        let density = "moderate";
        if (photoUrl) {
          const li = libItems.find(l => l.url === photoUrl);
          if (li?.dims?.drapeDensity) density = li.dims.drapeDensity;
        }
        const fab = calcZoneFabric(row, trussInvLocal, density);
        const fnPalette = isActiveFn ? clientPalette : (extraFunctions[fnIdx-1]?.palette || "Custom");
        // Pick the right config for this fabric type
        const cfg = fabricType === "masking" ? {
          totalQty: fab.maskingPieces, unitLabel:"pc", elName:"Wall Masking",
          stockArr: trussInvLocal.maskingStock, qtyField:"stockPieces", allocField:"maskingAllocation"
        } : fabricType === "liza" ? {
          totalQty: Math.ceil(fab.lizaKg), unitLabel:"kg", elName:"Liza Fabric",
          stockArr: trussInvLocal.lizaStock, qtyField:"stockKg", allocField:"lizaAllocation"
        } : {
          totalQty: fab.curtainPieces, unitLabel:"pc", elName:"Velvet Curtains",
          stockArr: trussInvLocal.curtainStock, qtyField:"stockPieces", allocField:"curtainAllocation"
        };
        // fabricType is "masking"/"liza"/"curtain" — the exact material keys a Fabric Palette
        // colour can be tagged with (StudioBuild.jsx) — only colours meant for THIS material
        // auto-fill this picker, matching DCTrussTab's own FabricRow resolveAlloc.
        const anchors = fabricAnchorsForRow(row, fabricType, anchorsForPaletteByMaterial(imsPaletteCatalogue, fnPalette, fabricType));
        const existingAlloc = row[cfg.allocField];
        const initial = resolveFabricAllocation(existingAlloc, cfg.totalQty, anchors, cfg.stockArr, cfg.qtyField);
        // The picker's colour list — one entry per colour this fabric's stock actually offers (not
        // switched off via "In Build"), each colour from the Colour Catalogue when it has a matching
        // entry there, else a stand-in built from the stock row itself. Fabric colours are no longer
        // limited to the Colour Catalogue (AdminSettingsTab.jsx, owner report 2026-12-04 — a stock
        // colour with no catalogue counterpart was silently dropped from this picker, so once removed
        // from an allocation it could never be picked again).
        const normColourName = (s) => String(s || "").trim().replace(/\s+/g, " ").toLowerCase();
        const catalogueByName = new Map((imsColourCatalogue || []).map(c => [normColourName(c.name), c]));
        const stockColourRows = new Map();
        (cfg.stockArr || []).forEach((s) => {
          if (s.hideInBuild) return;
          const raw = String(s.colour || "").trim();
          const key = normColourName(raw);
          if (!key || stockColourRows.has(key)) return;
          stockColourRows.set(key, { raw, photo: s.photo || "" });
        });
        const filteredCat = [...stockColourRows.entries()].map(([key, { raw, photo }]) =>
          catalogueByName.get(key) || { name: raw, hex: swatchHexFor(raw, imsColourCatalogue), isNeutral: false, ...(photo ? { refImages: [photo] } : {}) });
        // Write allocation to the correct row — row 0 sits directly on the zone, extra rows sit on
        // zoneConfig[zoneKey].extraTrussRows[rowIdx-1].
        const patchZone = (zoneObj, nextAlloc) => {
          if (rowIdx === 0) {
            const updated = { ...zoneObj };
            if (nextAlloc) updated[cfg.allocField] = nextAlloc; else delete updated[cfg.allocField];
            return updated;
          }
          const rows = [...(zoneObj.extraTrussRows || [])];
          const target = { ...(rows[rowIdx - 1] || {}) };
          if (nextAlloc) target[cfg.allocField] = nextAlloc; else delete target[cfg.allocField];
          rows[rowIdx - 1] = target;
          return { ...zoneObj, extraTrussRows: rows };
        };
        return (
          <AllocationPicker
            isDark={isDark} accent={accent}
            open={true}
            onClose={() => setFabricPickerTarget(null)}
            elName={cfg.elName}
            totalQty={cfg.totalQty}
            baseColour={""}
            paintCost={0}
            initialAllocation={initial}
            colourCatalogue={filteredCat}
            paletteCatalogue={imsPaletteCatalogue}
            palette={fnPalette}
            onSave={(allocs) => {
              const cleaned = (Array.isArray(allocs) ? allocs : []).filter(a => (Number(a.qty)||0) > 0 && a.colour);
              const nextAlloc = cleaned.length > 0 ? cleaned : null;
              if (isActiveFn) {
                setZoneConfig(prev => ({ ...prev, [zoneKey]: patchZone(prev[zoneKey] || {}, nextAlloc) }));
              } else {
                setFnBuilds(prev => {
                  const snap = prev[fnIdx] || {};
                  const curZc = snap.zoneConfig || {};
                  const curZone = curZc[zoneKey] || {};
                  return { ...prev, [fnIdx]: { ...snap, zoneConfig: { ...curZc, [zoneKey]: patchZone(curZone, nextAlloc) } } };
                });
              }
              setFabricPickerTarget(null);
            }}
          />
        );
      })()}

      {/* AMBRIA PREMIA gate — a sales moment, not a dead end. The old version just said "can't be
          customized" and stopped there (no CTA at all if ctaUrl wasn't set), which reads as a wall.
          The point this needs to make: a Platinum look isn't one designer clicking through Studio —
          it's Design, Floral and Production sitting down together and building it as a team, the
          same way we'd do it for the client's own event. The department-icon row makes that
          concrete instead of asserting it in prose alone, and the CTA now always has somewhere
          real to go (falls back to a sales@ambria.in mailto if no ctaUrl is configured). */}
      {premiaGate&&<div style={{position:"fixed",inset:0,background:"rgba(0,0,0,0.6)",backdropFilter:"blur(2px)",zIndex:9999,display:"flex",alignItems:"center",justifyContent:"center",padding:20}} onClick={()=>setPremiaGate(null)}>
        <div onClick={e=>e.stopPropagation()} style={{background:isDark?"#17172A":"#fff",borderRadius:16,maxWidth:460,width:"100%",overflow:"hidden",border:`1px solid ${border}`,boxShadow:"0 24px 70px rgba(0,0,0,0.55)"}}>
          <div style={{background:"linear-gradient(135deg,#2B2566,#191345)",padding:"26px 28px 22px",position:"relative"}}>
            <div style={{position:"absolute",top:-30,right:-20,width:120,height:120,borderRadius:"50%",background:"rgba(255,255,255,0.05)"}}/>
            <div style={{display:"inline-flex",alignItems:"center",gap:6,background:"rgba(255,255,255,0.12)",color:"#E8E4FF",fontSize:10,fontWeight:700,padding:"4px 10px",borderRadius:20,letterSpacing:"0.06em",marginBottom:14}}>
              <IconCrown size={12}/>{premiaConfig.badge}
            </div>
            <div style={{fontSize:21,fontWeight:700,color:"#fff",letterSpacing:"-0.01em"}}>{premiaConfig.title}</div>
            <div style={{fontSize:12.5,color:"#B8B2E0",marginTop:4}}>{premiaConfig.subtitle}</div>
          </div>
          <div style={{padding:"20px 28px 6px",whiteSpace:"pre-wrap",fontSize:13,lineHeight:1.7,color:isDark?"#E5E5E5":"#2a2a3e"}}>
            {premiaConfig.body}
          </div>
          {/* Made concrete, not just claimed — the four leads a Platinum build actually pulls in. */}
          <div style={{display:"flex",gap:8,padding:"16px 28px 4px",flexWrap:"wrap"}}>
            {[
              { Icon: IconPalette, label: "Design" },
              { Icon: IconFlower, label: "Floral" },
              { Icon: IconFactory, label: "Production" },
            ].map(({ Icon, label }) => (
              <div key={label} style={{display:"flex",alignItems:"center",gap:6,padding:"6px 11px",borderRadius:20,background:isDark?"rgba(124,58,237,0.14)":"rgba(124,58,237,0.08)",border:`1px solid ${isDark?"rgba(124,58,237,0.3)":"rgba(124,58,237,0.18)"}`}}>
                <span style={{color:"#7C3AED",display:"flex"}}><Icon size={12}/></span>
                <span style={{fontSize:11,fontWeight:600,color:isDark?"#D8CFFF":"#4C1D95"}}>{label}</span>
              </div>
            ))}
          </div>
          <div style={{padding:"18px 28px 24px",display:"flex",gap:10,justifyContent:"flex-end",flexWrap:"wrap",marginTop:8,borderTop:`1px solid ${border}`,paddingTop:18}}>
            <button onClick={()=>setPremiaGate(null)} style={{background:"transparent",border:`1px solid ${border}`,color:isDark?"#E5E5E5":"#1a1a2e",padding:"9px 18px",borderRadius:8,fontSize:12,fontWeight:600,cursor:"pointer"}}>{premiaConfig.closeLabel||"Maybe later"}</button>
            <a href={premiaConfig.ctaUrl||"mailto:sales@ambria.in?subject=Ambria%20Premia%20-%20Design%20Session%20Request"} target="_blank" rel="noopener noreferrer" onClick={()=>setPremiaGate(null)} style={{display:"inline-flex",alignItems:"center",gap:6,background:"linear-gradient(135deg,#3B3282,#26215C)",border:"1px solid #26215C",color:"#EEEDFE",padding:"9px 18px",borderRadius:8,fontSize:12,fontWeight:600,cursor:"pointer",textDecoration:"none"}}><IconCrown size={12}/>{premiaConfig.ctaLabel||"Book a Design Session"}</a>
          </div>
        </div>
      </div>}
  </>);
}
