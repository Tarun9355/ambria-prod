// ═══════════════════════════════════════════════════════════════
// DEAL CHECK · FLORALS SUB-TAB — VERBATIM port of the reference
// `dcActiveTab === "florals"` body (ref ~14030–14657) plus the three
// floral modals it drives: 🎨 colour pick (dcColorModal), ⭐ colour
// preference (dcPrefModal), 🌸 artificial colour split (dcArtFlowerModal),
// and 🔄 swap (dcSwapModal). Modals are co-located here so the table
// buttons that open them work standalone. JSX/logic copied verbatim;
// inline styles preserved.
// ═══════════════════════════════════════════════════════════════
import { Fragment, useEffect, useRef, useState } from "react";
import { parseFlowerPalette, autoSplitArtificialByPalette } from "../../../../lib/studio/pricing";
import { thumbUrl, fitUrl } from "../../../../lib/studio/thumb.js";
import FnSectionHead from "../FnSectionHead";
import { computeFnFloralCost, effectiveColorPrefRows, mergeSwapRows } from "../../../../lib/studio/floralCost";
import { convertFlowerQty, piecesPerUnit } from "../../../../lib/ims/flowerHelpers";
import { freeKgOf } from "../../../../lib/studio/artStockFallback";

// ═══ THE FLORAL GROUND ═══
// Drop the artwork at src/assets/ambria-florals.(jpg|jpeg|png|webp) and this tab is drawn on it.
// import.meta.glob rather than a plain import, the same reason DealCheckOverlay and StudioSummary use
// it: a direct import of a file that is not there FAILS THE BUILD, so nobody could deploy until the
// asset existed. A glob resolves to {} and the tab simply renders on its plain ground.
//
// NOT named "*-bg.*" on purpose. StudioSummary globs `assets/*-bg.{png,jpg,jpeg,webp}` and reads the
// part before "-bg" as an EVENT TYPE for the deck renderer — a file called florals-bg.jpg would
// silently invent an event type called "florals". Same naming as ambria-estimate/ambria-panel.
const FLORAL_BG = Object.values(
  import.meta.glob("../../../../assets/ambria-florals.{jpg,jpeg,png,webp}", { eager: true, query: "?url", import: "default" })
)[0] || null;

export default function DCFloralsTab({ ctx }) {
  const [artFlowerSearch, setArtFlowerSearch] = useState(""); // search-by-name for the artificial flower colour picker (long list)
  const [zoomImg, setZoomImg] = useState(null); // tap a colour-variant photo to view it full size
  // The palette-driven artificial split is worked out while rendering, but StudioApp's state is set after the render
  // commits: setting it mid-render raised "Cannot update a component (StudioApp) while rendering a different
  // component" whenever this tab opened (review 2026-12-15). Same values, a moment later.
  const pendingArtSplitRef = useRef({});
  const {
    // chrome / theme
    border, textS, textP, isDark,
    // build / fn state
    activeFnIdx, dcShowAllFns, collectAllFunctionData, rcItems,
    // deal check data + pricing
    dealCheckData, floralRatio, resolveMandiFlower, imsField, imsInventory, dcInventoryCache, rcFloralModeByKey,
    // floral state
    dcFloralCalcOpen, setDcFloralCalcOpen,
    dcArtFlowerAlloc, setDcArtFlowerAlloc, dcArtFlowerAllocSrc, setDcArtFlowerAllocSrc, dcArtFlowerModal, setDcArtFlowerModal,
    dcFloralColorPrefs, setDcFloralColorPrefs,
    dcColorModal, setDcColorModal, dcPrefModal, setDcPrefModal,
    setFloralOverrides,
    // swap modal state
    dcSwapModal, setDcSwapModal, dcSwapSearch, setDcSwapSearch,
    dcSwapPicked, setDcSwapPicked, dcSwapMode, setDcSwapMode, dcSwapSplitQty, setDcSwapSplitQty,
    // IMS's own saved Floral data (the mandi list), read when Deal Check opens — for the dept head's colour changes
    dcEoActuals,
  } = ctx;

  // after every render: apply any split the render above queued (see pendingArtSplitRef)
  useEffect(() => {
    const pending = pendingArtSplitRef.current;
    const fis = Object.keys(pending);
    if (!fis.length) return;
    pendingArtSplitRef.current = {};
    setDcArtFlowerAlloc(prev => { const n = { ...prev }; fis.forEach(fi => { n[fi] = pending[fi].auto; }); return n; });
    setDcArtFlowerAllocSrc(prev => { const n = { ...prev }; fis.forEach(fi => { n[fi] = pending[fi].paletteSig; }); return n; });
  });

  return (
    <>
      {/* ═══ INTERACTION LAYER ═══
          The Studio tree is inline styles, which cannot express :hover — so the hover states live in
          one scoped sheet keyed off `.dcf-` classes, the same approach Browse and Event Info use.
          !important is required on the card shadow because an inline style otherwise wins.
          Cards lift by a single pixel. Any more and a column of them bounces as the pointer crosses
          it; this is meant to say "this is a distinct block", not to animate. */}
      <style>{`
.dcf-card{transition:transform .16s ease, box-shadow .16s ease, border-color .16s ease}
.dcf-card:hover{transform:translateY(-1px);
  box-shadow:0 2px 4px rgba(26,26,46,0.07), 0 16px 30px -18px rgba(26,26,46,0.45) !important}
.dcf-row{transition:background .14s ease}
/* A neutral ink wash, not a pink one. The cards are white now, and a pink hover on white put the
   tint straight back on the thing it was taken off. */
.dcf-row:hover{background:rgba(26,26,46,0.045)}
/* The row buttons (🎨 swap, 🧮 how, Split Colors) carry their own colour inline, so hover shifts
   brightness rather than repainting them — one rule serves every tint. */
.dcf-btn{transition:filter .14s ease, transform .14s ease}
.dcf-btn:hover{filter:brightness(0.94);transform:translateY(-1px)}
.dcf-btn:active{transform:translateY(0)}
      `}</style>
      {(() => {
                  // ═══ FLORALS TAB BODY (Tier 1.6 Phase 2 · Deploy 2 §7.9.13) ═══
                  // Per-function flower breakdown:
                  //   1. Real flower mandi list — aggregated across all elements in the function
                  //   2. Artificial filler cost — blend (1 - realPct/100) × element rate
                  //   3. Per-element breakdown — what each element contributes
                  //   4. Grand total
                  // One function's florals; "🗂️ All functions" lists every function's (owner 2026-12-22). Only the selected
                  // function stays editable (fnIdx !== activeFnIdx is read-only below), as before.
                  const renderFlFn = (fnIdx) => {
                  const fns = collectAllFunctionData ? collectAllFunctionData() : [];
                  const activeFn = fns[fnIdx];
                  if (!activeFn) return <div style={{padding:"50px 30px",textAlign:"center",color:"#1A1A2E",fontSize:13}}>No function selected.</div>;
                  const flowerPatterns = dealCheckData?.flowerPatterns || [];
                  const mandiCatalogue = dealCheckData?.mandiCatalogue || [];
                  const mandiMults = dealCheckData?.mandiPriceMultipliers || {};
                  const seasonMap = dealCheckData?.seasonMap || {};
                  const artRatePerKg = Number(dealCheckData?.artificialMixRatePerKg || 0);
                  const fnOverrides = activeFn.floralOverrides || { note: "", rows: [] };
                  // ═══ Shared floral cost engine (src/lib/studio/floralCost.js) ═══
                  // Used to be ~400 lines hand-rolled here AND a near-identical ~350 lines in
                  // StudioApp.jsx's calcFnFloralSourcingCost (the FUNCTIONS sidebar/Dept Income
                  // rollup) — two copies of "is this zone repeat, what's the real/artificial split,
                  // does a kit's sub-item carry its own florals" that drifted apart repeatedly.
                  // Confirmed live: Mehendi showed ₹1,887 on the sidebar and ₹298 here for the SAME
                  // function, because the sidebar's copy correctly detected this booking's automatic
                  // cross-function reuse cut (Mehendi shares its venue/day with Mata Ki Chowki) and
                  // this tab's copy didn't yet. Now both call the one function below, so a fix to how
                  // a floral element is costed only has one place to land.
                  const {
                    elementBreakdown, flowerAgg, uncosted, totalArtificial, fixedExtras,
                  } = computeFnFloralCost(activeFn, fns, {
                    flowerPatterns, mandiCatalogue, mandiMults, seasonMap, floralRatio, rcItems,
                    rcFloralModeByKey, resolveMandiFlower, imsInventory, dcInventoryCache,
                    colorPrefsForFn: dcFloralColorPrefs?.[fnIdx] || {},
                    colorPrefsByFnIdx: dcFloralColorPrefs,
                    artFlowerRatePerKg: Number(dealCheckData?.artificialFlowerRatePerKg ?? 50),
                    artFlowerBunchesPerKg: Number(dealCheckData?.artificialFlowerBunchesPerKg ?? 16) || 16,
                    artGreenRatePerKg: Number(dealCheckData?.artificialGreenRatePerKg ?? 40),
                    artGreenBunchesPerKg: Number(dealCheckData?.artificialGreenBunchesPerKg ?? 23) || 23,
                    reuseSeasons: dealCheckData?.floralReuseSeasons ?? null, // seasonal flower reuse % (IMS Admin → Mandi Prices)
                    // no stock limit here: Deal Check shows florals fully artificial, as if stock were enough (owner call 2026-12-12) -
                    // Build bills the short part real, and IMS buys it real
                  });
                  if (elementBreakdown.length === 0) {
                    return <div style={{padding:"50px 30px",textAlign:"center",color:"#1A1A2E",fontSize:13}}>No floral elements in this function.</div>;
                  }
                  const sortedAgg = Array.from(flowerAgg.values()).sort((a,b) => b.totalQty - a.totalQty);
                  // The mandi vendor sells in whole units (a bundle/kodi/piece can't be split), so
                  // what this booking is ACTUALLY billed/sourced for — same figure the FUNCTIONS
                  // sidebar and Dept Income show (calcFnFloralSourcingCost, StudioApp.jsx) — ceils
                  // each flower's own real quantity (sortedAgg's per-row f.totalQty, still exact and
                  // fractional) to the next whole purchasable unit before pricing it, rather than
                  // pricing the exact fractional need. The exact per-flower quantity is still shown
                  // (and still drives the "how" drill-down) — only the PRICE this total reflects
                  // rounds up to what actually gets bought.
                  // a swap shown on its own row is added back into its flower here, so this total is the buying total the sidebar shows
                  const realTotalCeiled = fixedExtras + Array.from(mergeSwapRows(flowerAgg).values()).reduce((s, f) => s + Math.ceil(f.totalQty) * f.unitPrice, 0);
                  const grandTotal = realTotalCeiled + totalArtificial;
                  const overallRealPct = grandTotal > 0 ? Math.round((realTotalCeiled / grandTotal) * 100) : 0;
                  // §26 — Total artificial bunches for this function (sum of realUnitsReplaced across all art lines)
                  const totalArtBunches = elementBreakdown.reduce((sum, eb) =>
                    sum + eb.artLines.reduce((s, al) => s + (al.realOnly ? 0 : al.realUnitsReplaced || 0), 0), 0);
                  // Convert bunches → actual kg using IMS rates
                  const _bpkF = Number(dealCheckData?.artificialFlowerBunchesPerKg ?? 16) || 16;
                  const _bpkG = Number(dealCheckData?.artificialGreenBunchesPerKg ?? 23) || 23;
                  const _artBunchesF = elementBreakdown.reduce((s,e)=>s+(e.artBunchesFlower||0),0);
                  const _artBunchesG = elementBreakdown.reduce((s,e)=>s+(e.artBunchesGreen||0),0);
                  const totalArtKg = Math.round(((_artBunchesF / _bpkF) + (_artBunchesG / _bpkG)) * 100) / 100;
                  // The Color Split only ever covers FLOWER bunches, never greens — "Artificial Flower
                  // Bunch" inventory items are flower colours (Maroon/White/Yellow/Pastel), greens have
                  // no colour variants to split between. Everything below that drives the split (the
                  // auto-default, the "unassigned" warning, the modal's own total) targets this, not
                  // totalArtKg (which still correctly includes greens for the ₹ cost rollup above).
                  const flowerOnlyKg = Math.round((_artBunchesF / _bpkF) * 100) / 100;
                  // §27 — Default the artificial Color Split to this function's own Flower Palette
                  // (Build's multi-select + ratio control), matching each palette colour against the
                  // actual "Artificial Flower Bunch" inventory items by name (same fuzzy matcher
                  // Fabric Palette's own auto-fill uses) and dividing flowerOnlyKg between them in the
                  // palette's own ratio — picking "Maroon 60 / White 40" in Build splits the bunches
                  // that way automatically instead of redoing the same split by hand every time.
                  //
                  // Re-derives whenever Build's OWN palette string has moved on since the split was
                  // last computed (dcArtFlowerAllocSrc[fnIdx] tracks exactly that), not just the first
                  // time ever — a salesperson changing the ratio (or the colours) in Build used to
                  // leave Deal Check silently stuck on whatever was computed/edited under the OLD
                  // palette, surviving every later reload. No palette at all (paletteSig "") never
                  // touches an existing manual pick — there's nothing to sync it to. Guarded on
                  // dcInventoryCache already holding items so a render that catches it still mid-fetch
                  // doesn't lock in a split computed against an empty item list.
                  const paletteSig = activeFn.fnFlowerPalette || "";
                  if (paletteSig && dcArtFlowerAllocSrc[fnIdx] !== paletteSig && flowerOnlyKg > 0 && (dcInventoryCache || []).length > 0) {
                    const fnPaletteColors = parseFlowerPalette(paletteSig);
                    if (fnPaletteColors.length > 0) {
                      const artItemsForSplit = dcInventoryCache
                        .filter(it => (imsField.subcategory(it) || "").toLowerCase().trim() === "artificial flower bunch")
                        .map(it => ({ id: it.id, name: it.name, _photo: imsField.photos(it)[0] || "" }));
                      const auto = autoSplitArtificialByPalette(flowerOnlyKg, fnPaletteColors, artItemsForSplit);
                      if (auto.length > 0) pendingArtSplitRef.current[fnIdx] = { auto, paletteSig };
                    }
                  }
                  const fnArtAlloc = dcArtFlowerAlloc[fnIdx] || [];
                  const fnArtAllocTotal = fnArtAlloc.reduce((s, a) => s + (Number(a.qty) || 0), 0);
                  // ── WHEN THE TWO COLLAPSIBLE BARS LINE UP ──
                  // Only when BOTH are folded. Bottom-anchoring them unconditionally lined the bars up
                  // beautifully while both were shut and looked broken the moment one opened: the tall
                  // column stretched its neighbour, whose bar then hung at the foot of a column that
                  // was mostly empty air. Folded, there is nothing below them to hold up, so dropping
                  // them to the foot costs nothing and buys the alignment.
                  const mandiListKey = `mandiList:${fnIdx}`;
                  const elementListKey = `elementList:${fnIdx}`;
                  const bothFolded = dcFloralCalcOpen[mandiListKey] === false && dcFloralCalcOpen[elementListKey] === false;
                  return (
                    // The artwork sits in a layer of its OWN rather than as a background on this
                    // column, for two reasons: a background-image on a container as tall as a
                    // four-function deal stretches the frame out of shape, and the cards below paint
                    // opaque grounds anyway — so the decoration is only ever seen in the padding and
                    // the gaps, which is exactly what a framed image wants. pointerEvents:none so it
                    // can never sit between a click and the table underneath it.
                    <div style={{position:"relative",
                      ...(FLORAL_BG ? {padding:16,borderRadius:16} : {})}}>
                      {/* A scrim over the artwork, in the same plum the headings use rather than grey —
                          grey over a warm pink reads as dirt, a darker version of the page's own hue
                          reads as depth. The artwork is a very pale wash, so with white cards on top
                          the whole tab came out washed out; this gives the ground something to be.
                          Two backgrounds on ONE element (gradient first, so it paints above the image)
                          rather than a second overlay div — one less node between a click and the
                          table, and it cannot get out of step with the image's own border radius. */}
                      {FLORAL_BG && <div aria-hidden="true" style={{position:"absolute",inset:0,borderRadius:16,pointerEvents:"none",
                        // FOUR LAYERS, TOP ONE FIRST — CSS paints background-image in the order listed,
                        // so this reads highlight → vignette → flat tint → artwork.
                        //  1. a soft light off the top edge, so the ground has a direction the light
                        //     comes from instead of being uniformly flat
                        //  2. a vignette: near-clear in the middle, deepening to the corners. This is
                        //     what actually creates the sense of depth — a flat scrim only ever makes
                        //     the image duller, never rounder
                        //  3. an even tint under both, carrying the overall darkness
                        //  4. the artwork itself
                        // All in the plum the headings use, not grey — grey over a warm pink reads as
                        // dirt, a darker version of the page's own hue reads as shadow.
                        backgroundImage:`radial-gradient(130% 80% at 50% 0%, rgba(255,255,255,0.34) 0%, rgba(255,255,255,0) 46%), `
                          + `radial-gradient(120% 110% at 50% 45%, rgba(74,42,58,0) 0%, rgba(74,42,58,0.30) 100%), `
                          + `linear-gradient(rgba(74,42,58,0.13),rgba(74,42,58,0.13)), url(${FLORAL_BG})`,
                        backgroundSize:"cover",backgroundPosition:"center",backgroundRepeat:"no-repeat",
                        // A lit top edge and a shadow pooling along the bottom, drawn INSIDE the layer
                        // so the ground sits in the page rather than floating on it.
                        boxShadow:"inset 0 1px 0 rgba(255,255,255,0.40), inset 0 -40px 70px -40px rgba(45,24,36,0.55)"}}/>}
                      {/* ── TWO COLUMNS ──
                          What you buy on the left (the split, the note to the purchase manager, and the
                          mandi list they shop from), what it is made of on the right (artificial
                          bunches and the per-element derivation). The mandi list is the working
                          document and the widest thing here, so it gets the room; the right column is
                          reference material read alongside it rather than scrolled past to reach it.
                          flexWrap, NOT a two-column grid: this overlay is opened on laptops and on
                          tablets, and inline styles cannot carry a media query. Wrapping gives the
                          same stacked layout below ~900px for free — the right column simply drops
                          under the left instead of crushing the table into an unreadable width. */}
                      {/* CAPPED, AND CENTRED. On a 1920 screen this tab had the full width of the
                          overlay to fill and filled it: the summary card stretched until its pill was
                          stranded a hand's width from the figures it describes, the note became a
                          very wide, very short letterbox, and the mandi table pushed Qty/Rate/Total so
                          far apart that reading across a row took real effort. None of this content
                          wants that much width — a table of eight flowers and a two-line note do not
                          get better past about 900px, they just get harder to scan.
                          The cap is on the ROW, so the two columns tighten together and stay a pair,
                          rather than the left one narrowing and leaving a hole beside it. */}
                      {/* Left-aligned, not centred. Centring split the leftover width into two margins
                          and pushed the whole tab inward, so the cards floated in the middle of the
                          ground with a band of artwork down each side.
                          No cap on the row any more either: the leftover it used to hold back is now
                          taken by the right column below, so the pair runs edge to edge and there is
                          no band of ground left over on either side. The left column keeps its own
                          900 cap, which is what actually stops the mandi table from over-stretching —
                          that was always the column's job, not the row's. */}
                      {/* stretch, not flex-start: it makes both columns the same height, which is what
                          lets the two collapsible bars — each pushed to the foot of its own column
                          with marginTop:auto — sit on one line however much content is above them.
                          Aligning them any other way would mean matching the height of the summary
                          plus the note against the height of the artificial card, which no amount of
                          padding will do reliably. */}
                      <div style={{position:"relative",zIndex:1,display:"flex",flexWrap:"wrap",alignItems:"stretch",gap:14}}>
                        <div style={{flex:"1 1 520px",minWidth:0,maxWidth:900,display:"flex",flexDirection:"column",gap:14}}>
                      {/* Header summary
                          The function name and date as an eyebrow, the total as the one large figure,
                          the real/artificial split as dotted legend entries, and the percentage as a
                          pill on the right.
                          The percentage was briefly a ring; the second reference shows a pill and the
                          pill is the better call anyway — a ring implies a target being filled, and
                          this number has no target. 100% real is not "complete", it is simply the
                          blend this deal happens to use.
                          grandTotal/overallRealPct now read the whole-unit-rounded real total
                          (realTotalCeiled, not the exact fractional totalReal) — see its own
                          comment above sortedAgg: same figure the FUNCTIONS sidebar/Dept Income
                          already bill, so this header can't disagree with them any more. */}
                      <div className="dcf-card" style={{padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:`1px solid rgba(236,72,153,0.30)`,boxShadow:"0 1px 2px rgba(236,72,153,0.05), 0 12px 26px -12px rgba(236,72,153,0.35)"}}>
                        <div style={{display:"flex",alignItems:"center",gap:14,flexWrap:"wrap"}}>
                          {/* Icon tile — the reference leads with one, and it gives the eyebrow and the
                              figure a left edge to sit against instead of floating on the card. */}
                          <div aria-hidden="true" style={{width:44,height:44,flexShrink:0,borderRadius:12,display:"flex",alignItems:"center",justifyContent:"center",fontSize:22,background:"rgba(236,72,153,0.10)",border:"1px solid rgba(236,72,153,0.30)"}}>🌸</div>
                          <div style={{minWidth:0,flex:"1 1 auto"}}>
                            <div style={{fontSize:12.5,color:"#1A1A2E",letterSpacing:0.7,textTransform:"uppercase",fontWeight:700}}>{activeFn.fnType || `Function ${fnIdx+1}`} · {activeFn.fnDate || "—"}</div>
                            {/* One baseline for the label, the figure and both legend entries, so the
                                row reads left to right as a sentence rather than as stacked blocks. */}
                            <div style={{display:"flex",alignItems:"baseline",gap:14,flexWrap:"wrap",marginTop:2}}>
                              {/* The headline is the real (mandi) flowers alone: the artificial flowers are our own stock and count
                                  under Inventory (Decor head's rule, QA RC-299, 2026-12-24) - shown beside it, not added in. */}
                              <span style={{fontSize:14,color:"#1A1A2E",fontWeight:600}}>Real flowers (mandi)</span>
                              <span style={{fontSize:26,fontWeight:700,color:"#1A1A2E",lineHeight:1.2,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(realTotalCeiled).toLocaleString("en-IN")}</span>
                              {totalArtificial >= 1 && <span title="Artificial flowers and greens from our own stock - counted under Inventory, not in Florals" style={{fontSize:12.5,color:"#BE185D",fontWeight:600,whiteSpace:"nowrap",display:"inline-flex",alignItems:"center",gap:6}}>
                                <span style={{width:7,height:7,borderRadius:"50%",background:"#EC4899",display:"inline-block"}}/>
                                Artificial ₹{Math.round(totalArtificial).toLocaleString("en-IN")} · under Inventory
                              </span>}
                            </div>
                          </div>
                          {/* The same sentence this always showed, set as a pill so it reads as a
                              standing fact about the deal rather than a line of running text. */}
                          <div style={{marginLeft:"auto",flexShrink:0,fontSize:12,fontWeight:600,color:"#1A1A2E",
                            padding:"7px 14px",borderRadius:999,background:"#FFFFFF",border:"1px solid rgba(236,72,153,0.22)",
                            boxShadow:"0 1px 2px rgba(236,72,153,0.06)",whiteSpace:"nowrap"}}>
                            {overallRealPct}% real / {100-overallRealPct}% artificial overall
                          </div>
                        </div>
                        {/* §26's colour-allocation strip USED to be repeated here as well as in the
                            Artificial Bunches card. Two strips, two "Split Colors" buttons, both
                            opening the same dcArtFlowerModal — and with the card now sitting in its
                            own column beside this header, the pair were on screen together. The card's
                            copy is the one kept: it is the richer of the two (its chips carry the
                            colour photo) and it sits with the kg and rate figures the split is made
                            against. Nothing is reachable only from here; the control, the modal and
                            the allocation are all unchanged. */}
                      </div>
                      {/* Tier 2.1 — 📝 Floral preference note (per function, inline always-visible textarea) */}
                      <div className="dcf-card" style={{padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:`1px solid rgba(192,132,252,0.32)`,boxShadow:"0 1px 2px rgba(147,51,234,0.04), 0 12px 26px -12px rgba(147,51,234,0.28)"}}>
                        <div style={{fontSize:12,color:"#9333EA",fontWeight:700,letterSpacing:0.6,textTransform:"uppercase",marginBottom:8,display:"flex",alignItems:"center",gap:6}}>
                          📝 Floral preference for {activeFn.fnType || `Function ${fnIdx+1}`}
                          {fnIdx !== activeFnIdx && <span style={{fontSize:10,padding:"1px 5px",borderRadius:3,background:"rgba(26, 26, 46,0.06)",color:"#1A1A2E",fontWeight:400,letterSpacing:0.3}}>read-only · switch pill to edit</span>}
                        </div>
                        {/* The pencil is a MARKER, not a control — the textarea has always been directly
                            editable and still is. It sits in the corner the reference puts it in, and is
                            pointer-events:none so it can never intercept a click meant for the field. */}
                        <div style={{position:"relative"}}>
                          <textarea
                            value={fnOverrides.note || ""}
                            placeholder="e.g. soft pastel tones, avoid bright reds, bride loves baby pink roses"
                            readOnly={fnIdx !== activeFnIdx}
                            onChange={e => {
                              if (fnIdx !== activeFnIdx) return;
                              const newNote = e.target.value;
                              setFloralOverrides(prev => ({ note: newNote, rows: Array.isArray(prev?.rows) ? prev.rows : [] }));
                            }}
                            rows={2}
                            style={{
                              width:"100%",
                              padding:"10px 34px 10px 12px",
                              fontSize:13,
                              color:"#1A1A2E",
                              // Was a dark fill (rgba(0,0,0,0.20)) left over from the overlay's dark
                              // era — on this light card it read as a hole punched in the sheet, and
                              // the placeholder was barely legible against it.
                              background:fnIdx===activeFnIdx?"#F6F5F8":"#F1F0F3",
                              border:`1px solid rgba(192,132,252,0.22)`,
                              borderRadius:9,
                              outline:"none",
                              resize:"vertical",
                              fontFamily:"inherit",
                              opacity:fnIdx===activeFnIdx?1:0.7,
                              boxSizing:"border-box"
                            }}
                          />
                          <span aria-hidden="true" style={{position:"absolute",top:10,right:11,fontSize:12,opacity:0.45,pointerEvents:"none"}}>✎</span>
                        </div>
                        <div style={{marginTop:6,fontSize:11.5,color:"#6B7280",fontStyle:"italic"}}>Purchase manager reads this when buying from mandi — colours, themes, must-haves/avoids.</div>
                      </div>
                      {/* Real flower mandi list */}
                      {sortedAgg.length > 0 && (
                        <div className="dcf-card" style={{marginTop:bothFolded?"auto":0,padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:`1px solid rgba(16,185,129,0.32)`,boxShadow:"0 1px 2px rgba(16,185,129,0.04), 0 12px 26px -12px rgba(16,185,129,0.30)"}}>
                          {/* ── COLLAPSIBLE ──
                              Eight flowers is a long block to scroll past when all you want is the
                              figure, so the header carries the Real Total and the list folds away
                              behind it. Nothing is lost when it is shut: the number that matters is
                              on the header, and the same total still sits at the foot of the table
                              when it is open.
                              Keyed into dcFloralCalcOpen, the map the per-flower "how" rows already
                              use — one piece of state for "what is expanded on this tab" rather than
                              a second one that could disagree with it. The key carries fnIdx so each
                              function remembers its own, and `!== false` means OPEN is the default:
                              this is the purchase manager's working document and it should not start
                              hidden. */}
                          {(() => {
                            const listKey = `mandiList:${fnIdx}`;
                            const listOpen = dcFloralCalcOpen[listKey] !== false;
                            return (
                              <button type="button" className="dcf-btn"
                                onClick={() => setDcFloralCalcOpen(p => ({ ...p, [listKey]: !listOpen }))}
                                aria-expanded={listOpen}
                                title={listOpen ? "Hide the flower list" : "Show the flower list"}
                                style={{width:"100%",display:"flex",alignItems:"center",gap:8,marginBottom:listOpen?10:0,
                                  padding:0,border:"none",background:"transparent",cursor:"pointer",textAlign:"left",font:"inherit"}}>
                                {/* 14, not 10. At 10 the chevron was the smallest thing on the tab and
                                    the only affordance saying the header is pressable — a control has
                                    to be visible before it can be found. */}
                                <span style={{fontSize:14,lineHeight:1,color:"#10B981",display:"inline-block",flexShrink:0,
                                  transform:listOpen?"rotate(90deg)":"none",transition:"transform 0.15s"}}>▸</span>
                                <span style={{fontSize:13,fontWeight:700,color:"#10B981",letterSpacing:0.6,textTransform:"uppercase"}}>🌹 Real Flower Mandi List ({sortedAgg.length} flower{sortedAgg.length===1?"":"s"})</span>
                                <span style={{marginLeft:"auto",fontSize:14,fontWeight:700,color:"#10B981",fontVariantNumeric:"tabular-nums"}}>₹{Math.round(realTotalCeiled).toLocaleString("en-IN")}</span>
                              </button>
                            );
                          })()}
                          {dcFloralCalcOpen[`mandiList:${fnIdx}`] !== false && (
                          <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                            {/* Column headers as quiet labels rather than body-weight text — the
                                reference sets them back so the flower names carry the row. */}
                            <thead><tr style={{borderBottom:`1px solid rgba(16,185,129,0.22)`}}>
                              <th style={{textAlign:"left",padding:"7px 4px",fontWeight:600,color:"#6B7280",letterSpacing:0.4}}>Flower</th>
                              <th style={{textAlign:"right",padding:"7px 4px",fontWeight:600,color:"#6B7280",letterSpacing:0.4}}>Qty</th>
                              <th style={{textAlign:"right",padding:"7px 4px",fontWeight:600,color:"#6B7280",letterSpacing:0.4}}>Rate</th>
                              <th style={{textAlign:"right",padding:"7px 4px",fontWeight:600,color:"#6B7280",letterSpacing:0.4}}>Total</th>
                              <th style={{width:140,textAlign:"center",padding:"7px 4px",fontWeight:600,color:"#6B7280",letterSpacing:0.4}}>Actions</th>
                            </tr></thead>
                            <tbody>
                              {sortedAgg.map(f => {
                                const fKey = `mandi:${f._aggKey||f.flowerId||f.name}`;
                                const open = !!dcFloralCalcOpen[fKey];
                                // Shows the Flower Palette default here too, not just an explicit
                                // pick — a salesperson should see (and be able to override) the
                                // colour reuse/pricing is actually assuming, even when they never
                                // opened the 🎨 picker for this flower themselves.
                                const rowPrefs = effectiveColorPrefRows(dcFloralColorPrefs[fnIdx], f.flowerId, activeFn, resolveMandiFlower(f.flowerId, mandiCatalogue)?.parent);
                                // The Floral dept head changed this flower's colour on IMS's mandi list (colorOverride on
                                // that function's logged rows, deptOps.Floral.mandiLinesByFn) — said here, the salesperson's
                                // own pick left as it is (owner ask 2026-11-20: "pehle ye color tha aur fir dept head ne ye kar diya").
                                const floralOps = dcEoActuals?.deptOps?.Floral || {};
                                const imsLines = [...(Array.isArray(floralOps.mandiLinesByFn?.[fnIdx]) ? floralOps.mandiLinesByFn[fnIdx] : []), ...(Array.isArray(floralOps.mandiLines) ? floralOps.mandiLines : [])];
                                const imsColour = imsLines.find(l => l && l.colorOverride && !l.dismissedFromPlan && String(l.name || "").trim().toLowerCase() === String(f.name || "").trim().toLowerCase())?.colorOverride || null;
                                return (
                                <Fragment key={f._aggKey||f.flowerId||f.name}>
                                <tr className="dcf-row" style={{borderBottom:open?"none":`1px solid ${border}33`}}>
                                  <td style={{padding:"8px 4px",color:"#1A1A2E"}}>
                                    {/* Row marker, matching the reference. Decorative — the flower is
                                        still named in text right beside it. */}
                                    <span aria-hidden="true" style={{width:6,height:6,borderRadius:"50%",background:"#10B981",display:"inline-block",marginRight:8,verticalAlign:"middle"}}/>
                                    {f.name}
                                    {f.realOnly && <span title="Real Only — always 100% regardless of element blend" style={{marginLeft:6,fontSize:11,color:"#F59E0B"}}>🔒</span>}
                                    {f._isSwapTarget && (
                                      <span title="Swapped in from another flower" style={{marginLeft:6,fontSize:11,padding:"1px 6px",borderRadius:8,background:"rgba(251,191,36,0.18)",color:"#B45309",fontWeight:600}}>
                                        🔄 swap
                                      </span>
                                    )}
                                    {rowPrefs.length > 0 && (
                                      <div style={{display:"flex",gap:3,marginTop:3,flexWrap:"wrap"}}>
                                        {rowPrefs.map((p,pi) => (
                                          <span key={p.variantId} style={{fontSize:10,padding:"1px 6px",borderRadius:6,fontWeight:600,
                                            background: pi===0?"rgba(192,132,252,0.20)":pi===1?"rgba(168,85,247,0.12)":"rgba(107,114,128,0.12)",
                                            color: pi===0?"#9333EA":pi===1?"#A855F7":"#9CA3AF"}}>
                                            {pi===0?`🎨 ${p.label} ₹${Math.round(p.rate)}`:pi===1?`2nd ${p.label}`:`3rd ${p.label}`}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                    {imsColour && (
                                      <div title={imsColour.at ? `Changed on IMS's mandi list, ${new Date(imsColour.at).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}` : "Changed on IMS's mandi list"}
                                        style={{marginTop:4,fontSize:11,padding:"2px 8px",borderRadius:6,display:"inline-block",background:"rgba(245,158,11,0.12)",color:"#92400E",fontWeight:500}}>
                                        🔁 {imsColour.fromLabel ? <>Was <span style={{textDecoration:"line-through"}}>{imsColour.fromLabel}</span> → </> : "Now "}<b>{imsColour.label}</b>{imsColour.by ? ` · changed by ${imsColour.by} (Floral)` : " · changed by the Floral dept"}
                                      </div>
                                    )}
                                  </td>
                                  {/* Qty/Total show the whole-unit PURCHASE quantity — the mandi vendor
                                      sells in whole bundles/kodis/pieces, not fractions of one, so this
                                      row prices what actually gets bought (same figure the FUNCTIONS
                                      sidebar/Dept Income show), not the exact fractional need. The
                                      exact need is still there on hover and in the "how" drill-down
                                      below. Cross-function flower reuse is a QUANTITY credit (see
                                      FLOWER_REUSE_RATE in floralCost.js), not a rate cut, applied BEFORE
                                      this rounding — so the strike-through compares the two WHOLE-UNIT
                                      purchase quantities, not the raw fractional ones (a small credit
                                      can round away to the same whole unit either side, in which case
                                      there is nothing to strike through: the credit didn't change what
                                      gets bought this time). */}
                                  {(() => {
                                    const qtyCeiled = Math.ceil(f.totalQty);
                                    const qtyFullCeiled = f.totalQtyFull != null ? Math.ceil(f.totalQtyFull) : null;
                                    const discounted = qtyFullCeiled != null && qtyFullCeiled > qtyCeiled;
                                    const needTitle = `Exact need: ${f.totalQty.toFixed(2)} ${f.unit}${discounted ? ` (before reuse credit: ${f.totalQtyFull.toFixed(2)} ${f.unit})` : ""} — rounded up to whole ${f.unit}s for purchase`;
                                    return (
                                      <>
                                        <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontVariantNumeric:"tabular-nums"}} title={needTitle}>
                                          {discounted && <span title="Qty before the repeat-zone discount" style={{textDecoration:"line-through",opacity:0.4,marginRight:6}}>{qtyFullCeiled}</span>}
                                          <span style={{color:discounted?"#10B981":undefined,fontWeight:discounted?700:400}}>{qtyCeiled} {f.unit}</span>
                                        </td>
                                        <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>₹{Math.round(f.unitPrice).toLocaleString("en-IN")}/{f.unit}</td>
                                        <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontVariantNumeric:"tabular-nums",fontWeight:600}}>
                                          {discounted && <span title="Cost before the repeat-zone discount" style={{textDecoration:"line-through",opacity:0.4,marginRight:6,fontWeight:400}}>₹{Math.round(qtyFullCeiled * f.unitPrice).toLocaleString("en-IN")}</span>}
                                          <span style={{color:discounted?"#10B981":undefined}}>₹{Math.round(qtyCeiled * f.unitPrice).toLocaleString("en-IN")}</span>
                                        </td>
                                      </>
                                    );
                                  })()}
                                  <td style={{padding:"6px 4px",textAlign:"right"}}>
                                    <div style={{display:"flex",gap:4,justifyContent:"flex-end",flexWrap:"wrap"}}>
                                      {fnIdx === activeFnIdx && (
                                        <>
                                          <button className="dcf-btn" onClick={()=>setDcPrefModal({ fnIdx, flowerId: f.flowerId, flowerName: f.name })}
                                            title="Pick colour + set preferences (top 3)"
                                            style={{fontSize:12,padding:"2px 6px",borderRadius:7,cursor:"pointer",
                                              border:rowPrefs.length>0?"1px solid #C084FC":"1px solid rgba(192,132,252,0.40)",
                                              background:rowPrefs.length>0?"rgba(192,132,252,0.20)":"rgba(192,132,252,0.06)",color:"#9333EA",fontWeight:500}}>
                                            🎨
                                          </button>
                                          <button className="dcf-btn" onClick={()=>setDcSwapModal({ fnIdx, parentId: f.flowerId, currentRow: f })}
                                            title="Swap flower"
                                            style={{fontSize:12,padding:"2px 6px",borderRadius:7,cursor:"pointer",
                                              border:"1px solid rgba(251,191,36,0.40)",
                                              background:"rgba(251,191,36,0.06)",color:"#B45309",fontWeight:500}}>
                                            🔄
                                          </button>
                                        </>
                                      )}
                                      <button className="dcf-btn" onClick={()=>setDcFloralCalcOpen(p=>({...p,[fKey]:!p[fKey]}))}
                                        style={{fontSize:12,padding:"2px 8px",borderRadius:7,cursor:"pointer",
                                          border:open?"1px solid #A78BFA":"1px solid rgba(167,139,250,0.40)",
                                          background:open?"rgba(124,58,237,0.20)":"rgba(124,58,237,0.08)",color:"#7C3AED",fontWeight:500}}>
                                        {open?"× hide":"🧮 how"}
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                                {open && (
                                  <tr style={{borderBottom:`1px solid ${border}33`}}>
                                    <td colSpan={5} style={{padding:"4px 4px 10px"}}>
                                      <div style={{padding:"10px 12px",background:"rgba(124,58,237,0.06)",border:"1px dashed rgba(167,139,250,0.35)",borderRadius:7}}>
                                        <div style={{fontSize:11,color:"#7C3AED",fontWeight:600,letterSpacing:0.4,textTransform:"uppercase",marginBottom:8}}>How {f.totalQty.toFixed(2)} {f.unit} of {f.name} derived</div>
                                        {(!f.contributors || f.contributors.length === 0) ? (
                                          <div style={{fontSize:12,color:"#1A1A2E",fontStyle:"italic"}}>No element contributors recorded.</div>
                                        ) : (
                                          <table style={{width:"100%",borderCollapse:"collapse",fontSize:12}}>
                                            <thead><tr style={{borderBottom:`1px solid ${border}`}}>
                                              <th style={{textAlign:"left",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>Element</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>El qty</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>×</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>per pattern</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>×</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>real %</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>−</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>reused</th>
                                              <th style={{textAlign:"right",padding:"3px 4px 5px",color:"#1A1A2E",fontWeight:500}}>= contrib</th>
                                            </tr></thead>
                                            <tbody>
                                              {f.contributors.map((c, ci) => (
                                                <tr key={ci}>
                                                  <td style={{padding:"4px 4px",color:"#1A1A2E"}}>{c.elName}<span style={{color:"#1A1A2E",fontSize:11,marginLeft:4,textTransform:"capitalize"}}>({c.zoneKey})</span></td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>{c.elQty}</td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>×</td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>{c.perPattern} {f.unit}</td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>×</td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>{Math.round(c.realFrac*100)}%</td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>−</td>
                                                  {/* Reused credit — a flat quantity subtracted (the seasonal reuse % of the EXACT same flower's own
                                                      quantity in the function it's reused from), not a multiplier any more: the
                                                      amount depends on what that other function actually had, so it varies per row
                                                      even within the same zone, unlike the old flat ×0.2/×0.7 cut. */}
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:c.reuseCredit>0?"#B45309":"#1A1A2E",fontVariantNumeric:"tabular-nums"}} title={c.repeatZone ? `Repeat zone — ${c.repeatLabel}` : "Not a repeat zone"}>
                                                    {c.reuseCredit > 0 ? `${c.reuseCredit.toFixed(2)} ${f.unit}` : "—"}
                                                  </td>
                                                  <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E",fontWeight:600,fontVariantNumeric:"tabular-nums"}}>{c.contribution.toFixed(2)} {f.unit}</td>
                                                </tr>
                                              ))}
                                              <tr style={{borderTop:`1px solid ${border}`}}>
                                                <td colSpan={8} style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>Sum (exact need):</td>
                                                <td style={{textAlign:"right",padding:"4px 4px",color:"#B45309",fontWeight:600,fontVariantNumeric:"tabular-nums"}}>{f.totalQty.toFixed(2)} {f.unit}</td>
                                              </tr>
                                              {/* The mandi vendor only sells whole units — this is the extra step
                                                  the row-level Qty/Total above already shows, spelled out here so
                                                  the jump from the exact need to what actually gets bought isn't
                                                  a mystery. */}
                                              <tr>
                                                <td colSpan={8} style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>⌈rounded up⌉ to whole {f.unit}s:</td>
                                                <td style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E",fontWeight:600,fontVariantNumeric:"tabular-nums"}}>{Math.ceil(f.totalQty)} {f.unit}</td>
                                              </tr>
                                              <tr>
                                                <td colSpan={8} style={{textAlign:"right",padding:"4px 4px",color:"#1A1A2E"}}>× ₹{Math.round(f.unitPrice)}/{f.unit} =</td>
                                                <td style={{textAlign:"right",padding:"4px 4px",color:"#10B981",fontWeight:600,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(Math.ceil(f.totalQty) * f.unitPrice).toLocaleString("en-IN")}</td>
                                              </tr>
                                            </tbody>
                                          </table>
                                        )}
                                        <div style={{marginTop:8,paddingTop:6,borderTop:`1px dashed ${border}`,fontSize:12,color:"#1A1A2E",fontStyle:"italic"}}>Σ(element qty × per-pattern recipe × real %) − reused, summed across all elements using this flower, then rounded up to a whole purchasable {f.unit}</div>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                                </Fragment>
                              );})}
                              <tr style={{borderTop:`1px solid rgba(16,185,129,0.22)`}}><td colSpan={3} style={{padding:"11px 4px 4px",textAlign:"right",color:"#1A1A2E",fontWeight:600}}>Real Total</td><td style={{padding:"11px 4px 4px",textAlign:"right",color:"#10B981",fontWeight:700,fontSize:14,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(realTotalCeiled).toLocaleString("en-IN")}</td><td></td></tr>
                            </tbody>
                          </table>
                          )}
                        </div>
                      )}
                        </div>{/* ── left column ends ── */}
                        {/* GROWS, and takes everything the left column does not. 500 is the floor, not
                            the width: the left column stops at 900, so whatever the screen has beyond
                            that lands here and these cards run out to the right edge instead of
                            leaving a strip of bare ground beside them.
                            It earns the room — the per-element table carries six columns (Element,
                            Qty, Real %, Real ₹, Artif ₹, Total) and at 400 every header wrapped onto
                            two lines, which cost more height than the width was worth. */}
                        <div style={{flex:"1 1 500px",minWidth:0,display:"flex",flexDirection:"column",gap:14}}>
                      {/* Artificial cost summary — Tier 1.9 bunch model */}
                      {(() => {
                        const totalArtBunchesFlower = elementBreakdown.reduce((s,e)=>s+(e.artBunchesFlower||0),0);
                        const totalArtBunchesGreen = elementBreakdown.reduce((s,e)=>s+(e.artBunchesGreen||0),0);
                        // *Full — same bunches pre repeat-zone-cut, display-only (see artBunchesFlowerFull
                        // above). Used to strike through the pre-discount figure next to the real one.
                        const totalArtBunchesFlowerFull = elementBreakdown.reduce((s,e)=>s+(e.artBunchesFlowerFull||0),0);
                        const totalArtBunchesGreenFull = elementBreakdown.reduce((s,e)=>s+(e.artBunchesGreenFull||0),0);
                        const bunchesPerKgFlower = Number(dealCheckData?.artificialFlowerBunchesPerKg ?? 16) || 16;
                        const bunchesPerKgGreen = Number(dealCheckData?.artificialGreenBunchesPerKg ?? 23) || 23;
                        const flowerKg = totalArtBunchesFlower / bunchesPerKgFlower;
                        const greenKg = totalArtBunchesGreen / bunchesPerKgGreen;
                        const flowerKgFull = totalArtBunchesFlowerFull / bunchesPerKgFlower;
                        const greenKgFull = totalArtBunchesGreenFull / bunchesPerKgGreen;
                        const flowerRate = Number(dealCheckData?.artificialFlowerRatePerKg ?? 50);
                        const greenRate = Number(dealCheckData?.artificialGreenRatePerKg ?? 40);
                        const flowerCost = flowerKg * flowerRate;
                        const greenCost = greenKg * greenRate;
                        const flowerCostFull = flowerKgFull * flowerRate;
                        const greenCostFull = greenKgFull * greenRate;
                        const flowerDiscounted = totalArtBunchesFlowerFull > totalArtBunchesFlower + 0.05;
                        const greenDiscounted = totalArtBunchesGreenFull > totalArtBunchesGreen + 0.05;
                        const missingRatios = elementBreakdown.reduce((acc,e)=>{
                          (e.artLines||[]).forEach(al=>{ if(!al.realOnly && al.missingRatio && al.realUnitsReplaced > 0) acc.add(al.name); });
                          return acc;
                        }, new Set());
                        // IMS Mandi "Mapping" flowers (real flower → a specific artificial inventory
                        // item) — aggregate across elements, keyed by the mapped item so the same
                        // substitute used by several elements rolls into one row.
                        const mappedAgg = {};
                        elementBreakdown.forEach(e => (e.artLines||[]).forEach(al => {
                          if (!al.isMapped) return;
                          const key = al.mappedName || al.name;
                          if (!mappedAgg[key]) mappedAgg[key] = { mappedName: al.mappedName, realFlowerName: al.name, unit: al.unit, qty: 0, cost: 0 };
                          mappedAgg[key].qty += al.realUnitsReplaced;
                          mappedAgg[key].cost += al.lineCost;
                        }));
                        const mappedList = Object.values(mappedAgg);
                        return (
                          <div className="dcf-card" style={{padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:`1px solid rgba(236,72,153,0.30)`,boxShadow:"0 1px 2px rgba(236,72,153,0.05), 0 12px 26px -12px rgba(236,72,153,0.35)"}}>
                            <div style={{fontSize:13,fontWeight:700,color:"#EC4899",letterSpacing:0.6,textTransform:"uppercase",marginBottom:8}}>🌺 Artificial Bunches</div>
                            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14,fontSize:13}}>
                              <div style={{padding:"8px 10px",borderRadius:7,background:"rgba(236,72,153,0.06)"}}>
                                <div style={{fontSize:12,color:"#EC4899",fontWeight:600,marginBottom:4}}>🌹 Flower bunches</div>
                                <div style={{color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>
                                  {flowerDiscounted && <span title="Bunches before the repeat-zone discount" style={{textDecoration:"line-through",opacity:0.4,marginRight:5}}>{totalArtBunchesFlowerFull.toFixed(1)} bunches</span>}
                                  <span title={flowerDiscounted ? "♻ Reused from an earlier function — see each flower's own row for the exact credit" : undefined} style={{color:flowerDiscounted?"#10B981":undefined,fontWeight:flowerDiscounted?700:undefined}}>{totalArtBunchesFlower.toFixed(1)} bunches</span> = <b>{flowerKg.toFixed(2)} kg</b>
                                </div>
                                <div style={{fontSize:11,color:"#1A1A2E",marginTop:2}}>
                                  × ₹{flowerRate}/kg = {flowerDiscounted && <span style={{textDecoration:"line-through",opacity:0.4,marginRight:4}}>₹{Math.round(flowerCostFull).toLocaleString("en-IN")}</span>}<span style={{color:"#EC4899",fontWeight:600}}>₹{Math.round(flowerCost).toLocaleString("en-IN")}</span>
                                </div>
                              </div>
                              <div style={{padding:"8px 10px",borderRadius:7,background:"rgba(16,185,129,0.06)"}}>
                                <div style={{fontSize:12,color:"#10B981",fontWeight:600,marginBottom:4}}>🌿 Green bunches</div>
                                <div style={{color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>
                                  {greenDiscounted && <span title="Bunches before the repeat-zone discount" style={{textDecoration:"line-through",opacity:0.4,marginRight:5}}>{totalArtBunchesGreenFull.toFixed(1)} bunches</span>}
                                  <span title={greenDiscounted ? "♻ Reused from an earlier function — see each flower's own row for the exact credit" : undefined} style={{color:greenDiscounted?"#10B981":undefined,fontWeight:greenDiscounted?700:undefined}}>{totalArtBunchesGreen.toFixed(1)} bunches</span> = <b>{greenKg.toFixed(2)} kg</b>
                                </div>
                                <div style={{fontSize:11,color:"#1A1A2E",marginTop:2}}>
                                  × ₹{greenRate}/kg = {greenDiscounted && <span style={{textDecoration:"line-through",opacity:0.4,marginRight:4}}>₹{Math.round(greenCostFull).toLocaleString("en-IN")}</span>}<span style={{color:"#10B981",fontWeight:600}}>₹{Math.round(greenCost).toLocaleString("en-IN")}</span>
                                </div>
                              </div>
                            </div>
                            {mappedList.length > 0 && (
                              <div style={{marginTop:10,padding:"8px 10px",borderRadius:7,background:"rgba(59,130,246,0.06)",border:"1px solid rgba(59,130,246,0.2)"}}>
                                <div style={{fontSize:12,color:"#3B82F6",fontWeight:600,marginBottom:4}}>🔗 Mapped substitutes</div>
                                {mappedList.map((m, mi) => (
                                  <div key={mi} style={{display:"flex",justifyContent:"space-between",fontSize:12,padding:"2px 0",color:"#1A1A2E"}}>
                                    <span>{m.realFlowerName} → {m.mappedName || "no item mapped"} × {m.qty.toFixed(1)} {m.unit}</span>
                                    <span style={{color:"#3B82F6",fontWeight:600}}>₹{Math.round(m.cost).toLocaleString("en-IN")}</span>
                                  </div>
                                ))}
                                {mappedList.some(m => !m.mappedName) && <div style={{fontSize:11,color:"#F59E0B",marginTop:2,fontStyle:"italic"}}>⚠ Some mapped flowers have no inventory item picked yet — set in IMS Mandi tab</div>}
                              </div>
                            )}
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:10,paddingTop:8,borderTop:`1px solid ${border}`}}>
                              <span style={{fontSize:13,color:"#1A1A2E",fontWeight:500}}>Total Artificial</span>
                              <span style={{color:"#EC4899",fontWeight:700,fontSize:15.5,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(totalArtificial).toLocaleString("en-IN")}</span>
                            </div>
                            {/* §26 — Artificial flower color split */}
                            <div style={{marginTop:8,paddingTop:8,borderTop:`1px dashed rgba(236,72,153,0.2)`,display:"flex",alignItems:"center",gap:8,flexWrap:"wrap"}}>
                              <span style={{fontSize:12,color:"#EC4899",fontWeight:700}}>🎨 Color Split</span>
                              {fnArtAlloc.length > 0 ? <>
                                {fnArtAlloc.map((a, ai) => <span key={ai} style={{fontSize:11,padding:"3px 8px",borderRadius:6,background:"rgba(236,72,153,0.15)",color:"#EC4899",fontWeight:600,display:"flex",alignItems:"center",gap:4}}>{a.photo&&<img src={a.photo} alt="" style={{width:14,height:14,borderRadius:3,objectFit:"cover"}}/>}{a.colour} {a.qty}kg</span>)}
                                {fnArtAllocTotal < flowerOnlyKg && <span style={{fontSize:11,color:"#F59E0B",fontWeight:600}}>{Math.round((flowerOnlyKg - fnArtAllocTotal) * 10) / 10}kg unassigned</span>}
                              </> : <span style={{fontSize:11,color:"#1A1A2E"}}>No split — any color</span>}
                              <button className="dcf-btn" onClick={() => setDcArtFlowerModal({ fnIdx, totalKg: flowerOnlyKg })} style={{fontSize:11,padding:"4px 12px",borderRadius:6,border:`1px solid rgba(236,72,153,0.3)`,background:"rgba(236,72,153,0.10)",color:"#EC4899",fontWeight:700,cursor:"pointer",marginLeft:"auto"}}>🌸 Split Colors</button>
                            </div>
                            {missingRatios.size > 0 && (
                              <div style={{fontSize:11,color:"#F59E0B",marginTop:6,fontStyle:"italic"}}>⚠ Missing Art Bunches/Unit (or mapped item cost) on: {Array.from(missingRatios).join(", ")} — set in IMS Mandi tab</div>
                            )}
                          </div>
                        );
                      })()}
                      {/* ═══ DIRECT FROM INVENTORY ═══
                          Recipe ingredients sourced from an IMS inventory item rather than from the
                          mandi — realLines carries invItem:true on exactly those (set where
                          fl.invItemId is handled). They are already inside the Real total; this does
                          not add a cost, it names one that had nowhere to be read.
                          They behave differently from every other flower here and that is worth
                          seeing: a physical rented piece is sourced the same way whatever the
                          real/artificial slider says, so it counts in FULL and never appears in the
                          artificial split above.
                          Aggregated by item across every element, so one stand used by six elements
                          is one row rather than six. */}
                      {(() => {
                        const invAgg = {};
                        elementBreakdown.forEach(e => (e.artLines || []).forEach(rl => {
                          if (!rl.invItem) return;
                          const key = rl.flowerId || rl.name;
                          if (!invAgg[key]) invAgg[key] = { name: rl.name, unit: rl.unit, unitPrice: rl.unitPrice, qty: 0, cost: 0 };
                          invAgg[key].qty += rl.qty || 0;
                          invAgg[key].cost += rl.lineCost || 0;
                        }));
                        const invList = Object.values(invAgg);
                        if (invList.length === 0) return null;
                        const invTotal = invList.reduce((s, r) => s + r.cost, 0);
                        return (
                          <div className="dcf-card" style={{marginTop:14,padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:"1px solid rgba(59,130,246,0.34)",boxShadow:"0 1px 2px rgba(59,130,246,0.05), 0 12px 26px -12px rgba(59,130,246,0.35)"}}>
                            <div style={{fontSize:13,fontWeight:700,color:"#3B82F6",letterSpacing:0.6,textTransform:"uppercase",marginBottom:8}}>📦 Direct from Inventory</div>
                            {invList.map((r, ri) => (
                              <div key={ri} style={{display:"flex",alignItems:"center",gap:8,fontSize:13,color:"#1A1A2E",padding:"3px 0"}}>
                                <span style={{fontWeight:600}}>{r.name}</span>
                                <span style={{opacity:0.7,fontVariantNumeric:"tabular-nums"}}>× {Math.round(r.qty * 100) / 100} {r.unit}</span>
                                {r.unitPrice > 0 && <span style={{opacity:0.7,fontSize:11.5}}>@ ₹{Math.round(r.unitPrice).toLocaleString("en-IN")}</span>}
                                <span style={{marginLeft:"auto",color:"#3B82F6",fontWeight:600,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(r.cost).toLocaleString("en-IN")}</span>
                              </div>
                            ))}
                            <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",marginTop:9,paddingTop:8,borderTop:`1px solid ${border}`}}>
                              <span style={{fontSize:13,color:"#1A1A2E",fontWeight:500}}>Total from Inventory</span>
                              <span style={{color:"#3B82F6",fontWeight:700,fontSize:15.5,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(invTotal).toLocaleString("en-IN")}</span>
                            </div>
                            {/* Said plainly, because the number above is ALREADY inside Artificial —
                                without this line the two totals look like they should add up and
                                do not. */}
                            <div style={{fontSize:11,color:"#1A1A2E",opacity:0.65,marginTop:6,fontStyle:"italic"}}>
                              Included in Total Artificial above — these are manufactured pieces charged in full, so the real/artificial blend does not scale them.
                            </div>
                          </div>
                        );
                      })()}
                      {/* Floral elements this tab could not price. They ARE costed — Inventory bills
                          them as plain rental — but not as flower recipes, so they never reach the
                          mandi list or the real/artificial split. Shown so the count above cannot
                          quietly disagree with the build. */}
                      {uncosted.length > 0 && (
                        <div className="dcf-card" style={{marginTop:14,padding:"14px 16px",borderRadius:14,border:"1px solid rgba(245,158,11,0.35)",background:"#FFFFFF",boxShadow:"0 1px 2px rgba(245,158,11,0.06), 0 12px 26px -12px rgba(245,158,11,0.4)"}}>
                          <div style={{fontSize:13,fontWeight:700,color:"#F59E0B",marginBottom:6}}>
                            ⚠ {uncosted.length} element{uncosted.length===1?"":"s"} not costed as florals
                          </div>
                          {uncosted.map((u,ui)=>(
                            <div key={ui} style={{display:"flex",alignItems:"center",gap:8,fontSize:13,color:"#1A1A2E",padding:"2px 0"}}>
                              <span style={{color:"#1A1A2E",fontWeight:600}}>{u.name}</span>
                              <span style={{opacity:0.7}}>{u.zoneKey} · ×{u.qty}</span>
                              <span style={{marginLeft:"auto",color:"#F59E0B"}}>{u.reason}</span>
                            </div>
                          ))}
                          <div style={{fontSize:12,color:"#1A1A2E",marginTop:6,fontStyle:"italic"}}>
                            Add these to the Rate Card under “florals” to price them from a flower recipe. Until then they bill as rental.
                          </div>
                        </div>
                      )}
                      {/* Per-element breakdown — merged by name (§26.19) */}
                      {(()=>{
                        // Merge same-name elements across zones
                        const merged = [];
                        const byName = {};
                        elementBreakdown.forEach((eb, ebi) => {
                          // Plain inventory props with no recipe live on the Inventory tab already —
                          // their cost is still folded into totalReal/totalArtificial above, just not
                          // shown again here as a "no pattern" row (there was never a pattern to have).
                          if (eb.isInvOnlyNoPattern) return;
                          // Grouped by the KIT's own name (eb.kitParent) when a kit is involved, so the
                          // SAME recipe/component showing up across several zones of the same kit still
                          // merges into one row (same reason plain same-named elements already merge
                          // across zones) — but DISPLAYED by its own name (the recipe's real name, e.g.
                          // "Chandelier Tree Floral Recipe", or the component's own name), never the
                          // kit's name. Showing "Tree" here read as if the kit itself were a flower
                          // (owner feedback, 2026-11-13: "why show it as tree, thats confusing" — the
                          // row IS the recipe, grouped under the kit only so repeats merge).
                          const groupName = eb.kitParent || eb.name;
                          if (!byName[groupName]) { byName[groupName] = { name: eb.name, zones: [], totalQty: 0, realPct: eb.realPct, realCost: 0, artCost: 0, total: 0, hasPattern: false, invCost: 0, entries: [] }; merged.push(byName[groupName]); }
                          const g = byName[groupName];
                          g.zones.push(eb.zoneKey);
                          g.totalQty += (eb.qty || 0);
                          g.realCost += (eb.realCost || 0);
                          // How much of this row's Real ₹ is a rented inventory piece rather than
                          // flowers. Carried so the Real column can say so — see the badge below.
                          g.invCost += (eb.artLines || []).reduce((s, rl) => s + (rl.invItem ? (rl.lineCost || 0) : 0), 0);
                          g.artCost += (eb.artCost || 0);
                          g.total += (eb.total || 0);
                          if (eb.hasPattern) g.hasPattern = true;
                          g.entries.push({ ...eb, _origIdx: ebi });
                        });
                        return (
                      <div className="dcf-card" style={{marginTop:bothFolded?"auto":0,padding:"14px 16px",borderRadius:14,background:"#FFFFFF",border:`1px solid ${border}`,boxShadow:"0 1px 2px rgba(26,26,46,0.04), 0 12px 26px -12px rgba(26,26,46,0.30)"}}>
                        {/* Folds behind its total, same as the mandi list. The figure on the header is
                            grandTotal — real plus artificial — because that is what this table's own
                            Total column adds up to, and a header showing a different number from the
                            rows it hides would be worse than showing none. */}
                        {(() => {
                          const elKey = `elementList:${fnIdx}`;
                          const elOpen = dcFloralCalcOpen[elKey] !== false;
                          return (
                            <button type="button" className="dcf-btn"
                              onClick={() => setDcFloralCalcOpen(p => ({ ...p, [elKey]: !elOpen }))}
                              aria-expanded={elOpen}
                              title={elOpen ? "Hide the element breakdown" : "Show the element breakdown"}
                              style={{width:"100%",display:"flex",alignItems:"center",gap:8,marginBottom:elOpen?10:0,
                                padding:0,border:"none",background:"transparent",cursor:"pointer",textAlign:"left",font:"inherit"}}>
                              <span style={{fontSize:14,lineHeight:1,color:"#1A1A2E",display:"inline-block",flexShrink:0,
                                transform:elOpen?"rotate(90deg)":"none",transition:"transform 0.15s"}}>▸</span>
                              <span style={{fontSize:13,fontWeight:700,color:"#1A1A2E",letterSpacing:0.6,textTransform:"uppercase"}}>📋 Per-Element Breakdown ({merged.length} element{merged.length===1?"":"s"}{merged.length !== elementBreakdown.length ? ` · ${elementBreakdown.length} rows` : ""})</span>
                              <span style={{marginLeft:"auto",fontSize:14,fontWeight:700,color:"#1A1A2E",fontVariantNumeric:"tabular-nums"}}>₹{Math.round(grandTotal).toLocaleString("en-IN")}</span>
                            </button>
                          );
                        })()}
                        {dcFloralCalcOpen[`elementList:${fnIdx}`] !== false && (
                        <table style={{width:"100%",borderCollapse:"collapse",fontSize:13}}>
                          <thead><tr style={{borderBottom:`1px solid ${border}`}}>
                            <th style={{textAlign:"left",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Element</th>
                            <th style={{textAlign:"right",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Qty</th>
                            <th style={{textAlign:"right",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Real %</th>
                            <th style={{textAlign:"right",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Real ₹</th>
                            <th style={{textAlign:"right",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Artif ₹</th>
                            <th style={{textAlign:"right",padding:"6px 4px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4}}>Total</th>
                            <th style={{width:60}}></th>
                          </tr></thead>
                          <tbody>
                            {merged.map((mg, mgi) => {
                              const eKey = `el:${mgi}`;
                              const open = !!dcFloralCalcOpen[eKey];
                              const zoneLabel = [...new Set(mg.zones)].join(", ");
                              return (
                              <Fragment key={mgi}>
                              <tr className="dcf-row" style={{borderBottom:open?"none":`1px solid ${border}33`}}>
                                <td style={{padding:"6px 4px",color:"#1A1A2E"}}>{mg.name}{!mg.hasPattern && <span title="No IMS pattern" style={{marginLeft:6,fontSize:11,color:"#F59E0B"}}>⚠</span>}{mg.zones.length > 1 && <div style={{fontSize:11,color:"#1A1A2E",marginTop:1}}>{zoneLabel}</div>}{mg.zones.length === 1 && <span style={{fontSize:11,color:"#1A1A2E",marginLeft:6}}>{zoneLabel}</span>}</td>
                                <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>{mg.totalQty}</td>
                                <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>{mg.realPct}%</td>
                                <td style={{padding:"6px 4px",color:"#10B981",textAlign:"right",fontVariantNumeric:"tabular-nums"}}>₹{Math.round(mg.realCost).toLocaleString("en-IN")}</td>
                                {/* No badge on this figure. Inventory pieces are named in their own
                                    "Direct from Inventory" section above and marked in the "how"
                                    panel, so the point was already made twice; a third mark on every
                                    affected row was noise in a column of numbers.
                                    mg.invCost is still computed — the tooltip is gone, not the fact. */}
                                <td style={{padding:"6px 4px",color:"#EC4899",textAlign:"right",fontVariantNumeric:"tabular-nums"}}
                                  title={mg.invCost > 0 ? `Includes ₹${Math.round(mg.invCost).toLocaleString("en-IN")} of inventory pieces, charged in full` : undefined}>
                                  ₹{Math.round(mg.artCost).toLocaleString("en-IN")}
                                </td>
                                <td style={{padding:"6px 4px",color:"#1A1A2E",textAlign:"right",fontWeight:700,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(mg.total).toLocaleString("en-IN")}</td>
                                <td style={{padding:"6px 4px",textAlign:"right"}}>
                                  <button className="dcf-btn" onClick={()=>setDcFloralCalcOpen(p=>({...p,[eKey]:!p[eKey]}))}
                                    style={{fontSize:12,padding:"2px 8px",borderRadius:7,cursor:"pointer",
                                      border:open?"1px solid #A78BFA":"1px solid rgba(167,139,250,0.40)",
                                      background:open?"rgba(124,58,237,0.20)":"rgba(124,58,237,0.08)",color:"#7C3AED",fontWeight:500}}>
                                    {open?"× hide":"🧮 how"}
                                  </button>
                                </td>
                              </tr>
                              {open && mg.entries.map((eb, si) => (
                                <tr key={`sub-${si}`} style={{borderBottom:si===mg.entries.length-1?`1px solid ${border}33`:"none"}}>
                                  <td colSpan={7} style={{padding:"4px 4px 10px"}}>
                                    <div style={{padding:"10px 12px",background:"rgba(124,58,237,0.06)",border:"1px dashed rgba(167,139,250,0.35)",borderRadius:7}}>
                                      <div style={{fontSize:11,color:"#7C3AED",fontWeight:600,letterSpacing:0.4,textTransform:"uppercase",marginBottom:8}}>How ₹{Math.round(eb.total).toLocaleString("en-IN")} for {eb.name} · {eb.zoneKey} × {eb.qty} derived</div>
                                      {eb.recipeName && <div style={{fontSize:11,color:textS,marginTop:-4,marginBottom:8}}>Recipe used: <b style={{color:textP}}>{eb.recipeName}</b>{eb.recipeSize && eb.recipeSize !== "flat" ? ` · ${eb.recipeSize[0].toUpperCase()}${eb.recipeSize.slice(1)} size` : ""} — per-pattern amounts below are in the mandi unit (kg, piece…), the recipe screen shows pieces</div>}
                                      {/* Stated once here since it applies to every flower in this element, but
                                          the actual amount reused varies per flower (the reuse % - 80% by default, set by season in IMS Admin → Mandi Prices - of THAT exact flower's
                                          own quantity in the function it's carried over from) — see each flower's
                                          own "reused" column below for the real figure, not a flat percentage. */}
                                      {eb.repeatZone && (
                                        <div style={{fontSize:11,color:"#B45309",fontWeight:500,marginBottom:8,padding:"4px 8px",background:"rgba(180,83,9,0.08)",borderRadius:6}}>
                                          ♻️ Repeat zone — {eb.repeatLabel}.
                                        </div>
                                      )}

                                      {/* Two full-width tables (real, then artificial) in the Per-Element
                                          table's own style — was two cramped half-width tables side by side,
                                          where numbers wrapped onto two lines (owner ask, 2026-11-20). The
                                          real table spells out its own working: per pattern × patterns ×
                                          real % = total qty, × rate = cost. */}
                                      {(() => { const TH = {padding:"6px 8px",fontWeight:600,color:"#1A1A2E",letterSpacing:0.4,whiteSpace:"nowrap",textAlign:"right"};
                                                const TD = {padding:"6px 8px",color:"#1A1A2E",textAlign:"right",whiteSpace:"nowrap",fontVariantNumeric:"tabular-nums"};
                                                const ROW = {borderBottom:`1px solid ${border}33`};
                                                const BOX = {background:"#FFFFFF",border:`1px solid ${border}`,borderRadius:10,overflowX:"auto"};
                                                const n3 = (v) => Number((Number(v) || 0).toFixed(3));
                                                const rs = (v) => `₹${Math.round(v || 0).toLocaleString("en-IN")}`;
                                        return (
                                      <div style={{display:"flex",flexDirection:"column",gap:12,fontSize:13}}>
                                        {/* Real side */}
                                        <div>
                                          <div style={{color:"#10B981",fontWeight:600,marginBottom:6}}>● Real flowers ({eb.realPct}% blend × {eb.qty} pattern{eb.qty===1?"":"s"}{(eb.realLines||[]).some(rl=>rl.realOnly&&!rl.invItem) ? " + 🔒 100% items":""})</div>
                                          {/* realLines is flowers only now — inventory ingredients are
                                              costed on the artificial side, so nothing needs filtering
                                              out of this table and its rows add up to its subtotal. */}
                                          {(()=>{ const mandiLines=(eb.realLines||[]);
                                                  const invLines=(eb.artLines||[]).filter(rl=>rl.invItem);
                                                  const invCost=invLines.reduce((s,rl)=>s+(rl.lineCost||0),0);
                                          return (
                                          (mandiLines.length === 0) ? (
                                            <div style={{color:"#1A1A2E",fontStyle:"italic"}}>
                                              {invLines.length > 0
                                                ? `No fresh flowers — ₹${Math.round(invCost).toLocaleString("en-IN")} of inventory pieces is costed as artificial.`
                                                : eb.hasPattern ? "Recipe has no flowers." : "No IMS pattern found — Real ₹0."}
                                            </div>
                                          ) : (
                                            <div style={BOX}>
                                            <table style={{width:"100%",borderCollapse:"collapse"}}>
                                              <thead><tr style={{borderBottom:`1px solid ${border}`}}>
                                                <th style={{...TH,textAlign:"left"}}>Flower</th>
                                                <th style={TH}>Per pattern</th>
                                                <th style={TH}>× Patterns</th>
                                                <th style={TH}>× Real</th>
                                                <th style={TH}>= Total qty</th>
                                                <th style={TH}>Rate</th>
                                                <th style={TH}>Cost</th>
                                              </tr></thead>
                                              <tbody>
                                                {mandiLines.map((rl, ri) => (
                                                  <Fragment key={ri}>
                                                  <tr style={ROW}>
                                                    <td style={{...TD,textAlign:"left",whiteSpace:"normal"}}>{rl.name}{rl.realOnly && <span title="Real Only — 100% always" style={{marginLeft:4,fontSize:11,color:"#F59E0B"}}>🔒</span>}</td>
                                                    <td style={TD} title={String(rl.perPattern)}>{n3(rl.perPattern)} {rl.unit}</td>
                                                    <td style={TD}>{eb.qty}</td>
                                                    <td style={{...TD,color:rl.realOnly?"#F59E0B":"#1A1A2E"}}>{rl.realOnly ? 100 : eb.realPct}%</td>
                                                    <td style={{...TD,fontWeight:600}}>
                                                      {rl.reuseCredit > 0 && <span title={`${rl.reuseCredit.toFixed(2)} ${rl.unit} reused from an earlier function`} style={{textDecoration:"line-through",opacity:0.4,marginRight:4,fontWeight:400}}>{rl.qtyFull.toFixed(2)}</span>}
                                                      {rl.qty.toFixed(2)} {rl.unit}
                                                    </td>
                                                    <td style={TD}>{rs(rl.unitPrice)}/{rl.unit}</td>
                                                    <td style={{...TD,color:"#10B981"}}>{rs(rl.lineCost)}</td>
                                                  </tr>
                                                  {rl.fromArtStock > 0 && <tr><td colSpan={7} style={{...TD,textAlign:"left",whiteSpace:"normal",fontSize:10.5,color:"#B45309",paddingTop:0}}>Includes {Number(rl.fromArtStock.toFixed(2))} {rl.unit} bought real because the artificial pieces are not in stock (the {eb.realPct}% above is the real share you set).</td></tr>}
                                                  </Fragment>
                                                ))}
                                                <tr>
                                                  <td colSpan={6} style={{...TD,fontWeight:600}}>Real subtotal</td>
                                                  <td style={{...TD,color:"#10B981",fontWeight:700}}>{rs(eb.realCost)}</td>
                                                </tr>
                                              </tbody>
                                            </table>
                                            </div>
                                          )); })()}
                                        </div>
                                        {/* Artificial side */}
                                        <div>
                                          <div style={{color:"#EC4899",fontWeight:600,marginBottom:6}}>● Artificial ({100-eb.realPct}% × {eb.qty} pattern{eb.qty===1?"":"s"})</div>
                                          {eb.artCost <= 0 ? (
                                            <div style={{color:"#1A1A2E",fontStyle:"italic"}}>{(!eb.artLines || eb.artLines.length === 0) ? "No artificial (100% real, no recipe, or bunches/unit not set on flowers)." : "Set Art Bunches/Unit on flowers in IMS Mandi tab."}</div>
                                          ) : (
                                            <div style={BOX}>
                                            <table style={{width:"100%",borderCollapse:"collapse"}}>
                                              {/* Step by step like the real table (owner ask 2026-11-21: "artificial wale mai bhi proper calculation
                                                  dikhao"): per pattern × patterns × artificial % = the real qty it replaces, which makes N bunches (or
                                                  N pieces of the mapped item), × the rate = cost. It was only "real replaced · bunches · cost", and a
                                                  mapped flower read "0.0 bunches" against a real cost. */}
                                              <thead><tr style={{borderBottom:`1px solid ${border}`}}>
                                                <th style={{...TH,textAlign:"left"}}>Flower</th>
                                                <th style={TH}>Per pattern</th>
                                                <th style={TH}>× Patterns</th>
                                                <th style={TH}>× Art</th>
                                                <th style={TH}>= Replaced</th>
                                                <th style={TH}>→ Makes</th>
                                                <th style={TH}>Rate</th>
                                                <th style={TH}>Cost</th>
                                              </tr></thead>
                                              <tbody>
                                                {/* invItem is checked BEFORE realOnly. Inventory lines
                                                    carry realOnly:true (they are never scaled by the
                                                    blend), and realOnly rows print "—" for cost — but
                                                    an inventory line DOES contribute to Art subtotal,
                                                    so printing "—" left the rows visibly short of the
                                                    total beneath them. It has no bunches and replaces
                                                    no real units, so those two columns stay blank. */}
                                                {(eb.artLines || []).map((al, ai) => {
                                                  const SUB = {display:"block",fontSize:10.5,color:textS,fontWeight:400};
                                                  const pp = al.perPattern != null ? `${n3(al.perPattern)} ${al.unit}` : "—";
                                                  const costCol = al.invItem?"#3B82F6":(al.realOnly?textS:(al.isGreen?"#10B981":"#EC4899"));
                                                  return (
                                                  <tr key={ai} style={ROW}>
                                                    {/* the mapped item's name under the flower (it wrapped the Makes column wide and squeezed the flower name onto two lines) */}
                                                    <td style={{...TD,textAlign:"left",whiteSpace:"normal",minWidth:140,color:al.invItem?"#3B82F6":(al.realOnly?textS:"#1A1A2E")}}>
                                                      <span style={{whiteSpace:"nowrap"}}>{al.name}<span style={{fontSize:11,marginLeft:4,color:al.invItem?"#3B82F6":(al.realOnly?"#F59E0B":(al.isGreen?"#10B981":(al.isMapped?"#7C3AED":"#EC4899")))}}>{al.invItem?"📦":(al.realOnly?"🔒":(al.isGreen?"🌿":(al.isMapped?"🔗":"🌹")))}</span></span>
                                                      {al.isMapped && al.mappedName && <span style={{display:"block",fontSize:10.5,color:"#7C3AED",lineHeight:1.35,marginTop:1}}>→ {al.mappedName}</span>}
                                                      {al.shortToReal > 0 && <span style={{display:"block",fontSize:10.5,color:"#B45309",lineHeight:1.35,marginTop:1}}>{al.isMapped ? `${Number((al.shortPcs||0).toFixed(1))} pc not in stock` : "Artificial stock short"} - {Number(al.shortToReal.toFixed(1))} {al.unit} bought as real {al.name} instead</span>}
                                                    </td>
                                                    <td style={TD}>{pp}</td>
                                                    <td style={TD}>{eb.qty}</td>
                                                    {/* an inventory piece is always costed here whole; a Real Only flower is never replaced */}
                                                    <td style={{...TD,color:(al.invItem||al.realOnly)?textS:"#1A1A2E"}} title={al.invItem ? "Inventory piece — counted whole, not split by the blend" : al.realOnly ? "Real Only — never replaced by artificial" : undefined}>{al.invItem ? "100%" : al.realOnly ? "—" : `${100-eb.realPct}%`}</td>
                                                    <td style={{...TD,fontWeight:600}}>
                                                      {al.invItem ? `${al.qty} ${al.unit}` : al.realOnly ? <span style={{fontSize:11,fontStyle:"italic",fontWeight:400,color:textS}}>skipped</span> : <>
                                                        {al.reuseCredit > 0.0001 && <span title={`${al.reuseCredit.toFixed(2)} ${al.unit} reused from an earlier function`} style={{textDecoration:"line-through",opacity:0.4,marginRight:4,fontWeight:400}}>{Number(al.realUnitsReplacedFull).toFixed(2)}</span>}
                                                        {al.realUnitsReplaced.toFixed(2)} {al.unit}
                                                      </>}
                                                    </td>
                                                    {/* what that real qty becomes: bunches (× bunches per unit), or pieces of the mapped item (× pieces per unit) */}
                                                    <td style={{...TD,color:al.missingRatio?"#F59E0B":"#1A1A2E"}}>
                                                      {al.invItem || al.realOnly ? <span style={{color:textS}}>—</span>
                                                        : al.isMapped ? <>{Number((al.mappedPcs||0).toFixed(2))} pc<span style={SUB}>× {al.pcsPerUnit} pc/{al.unit}</span></>
                                                        : al.missingRatio ? "⚠ ratio?"
                                                        : <>{al.bunches.toFixed(1)} bunch{Math.abs(al.bunches-1)<0.05?"":"es"}<span style={SUB}>× {al.bunchesPerUnit}/{al.unit}</span></>}
                                                    </td>
                                                    <td style={TD}>{al.invItem ? `${rs(al.unitPrice)}/${al.unit}` : al.realOnly ? <span style={{color:textS}}>—</span> : al.isMapped ? `₹${(Number(al.perBunch)||0).toLocaleString("en-IN",{maximumFractionDigits:2})}/pc` : `₹${(Number(al.perBunch)||0).toFixed(2)}/bunch`}</td>
                                                    <td style={{...TD,color:costCol}}>{al.realOnly && !al.invItem ? "—" : rs(al.lineCost)}</td>
                                                  </tr>
                                                  );
                                                })}
                                                <tr>
                                                  <td colSpan={7} style={{...TD,fontWeight:600}}>Art subtotal</td>
                                                  <td style={{...TD,color:"#EC4899",fontWeight:700}}>{rs(eb.artCost)}</td>
                                                </tr>
                                              </tbody>
                                            </table>
                                            </div>
                                          )}
                                          {eb.artCost > 0 && (
                                            <div style={{marginTop:5,fontSize:11,color:"#1A1A2E",fontStyle:"italic"}}>
                                              {eb.artBunchesFlower > 0 && <div>🌹 {eb.artBunchesFlower.toFixed(1)} flower bunches × ₹{eb.flowerPerBunchRate?.toFixed(2)}/bunch</div>}
                                              {eb.artBunchesGreen > 0 && <div>🌿 {eb.artBunchesGreen.toFixed(1)} green bunches × ₹{eb.greenPerBunchRate?.toFixed(2)}/bunch</div>}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                        ); })()}

                                      <div style={{marginTop:10,paddingTop:8,borderTop:`1px dashed ${border}`,display:"flex",justifyContent:"space-between",fontSize:13}}>
                                        <span style={{color:"#1A1A2E"}}>Total ({eb.zoneKey} × {eb.qty})</span>
                                        <span style={{color:"#B45309",fontWeight:700,fontVariantNumeric:"tabular-nums"}}>₹{Math.round(eb.total).toLocaleString("en-IN")}</span>
                                      </div>
                                    </div>
                                  </td>
                                </tr>
                              ))}
                              </Fragment>
                            );})}
                          </tbody>
                        </table>
                        )}
                      </div>
                        );
                      })()}
                        </div>{/* ── right column ends ── */}
                      </div>{/* content layer */}
                    </div>
                  );
                  };
                  const flFns = collectAllFunctionData ? collectAllFunctionData() : [];
                  if (!dcShowAllFns || flFns.length < 2) return renderFlFn(activeFnIdx || 0);
                  return (
                    <div style={{display:"flex",flexDirection:"column",gap:26}}>
                      {flFns.map((f, fi) => (
                        <section key={fi} aria-label={`Function ${fi + 1} florals`}>
                          <FnSectionHead fn={f} fi={fi} first={fi === 0} />
                          {renderFlFn(fi)}
                        </section>
                      ))}
                    </div>
                  );
      })()}
      {/* ═══ §26.12 / Tier 2.1 — 🎨 Colour pick modal (legacy single-pick) ═══ */}
      {dcColorModal && (() => {
        const mandiCat = dealCheckData?.mandiCatalogue || [];
        const parent = resolveMandiFlower(dcColorModal.parentId, mandiCat)?.parent;
        if (!parent) {
          return (
            <div onClick={()=>setDcColorModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
              <div onClick={e=>e.stopPropagation()} style={{padding:30,background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,color:"#1A1A2E",fontSize:13.5}}>Parent flower not found in mandi. <button className="dcf-btn" onClick={()=>setDcColorModal(null)} style={{marginLeft:10,padding:"4px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:13,cursor:"pointer"}}>Close</button></div>
            </div>
          );
        }
        const variants = Array.isArray(parent.colorVariants) ? parent.colorVariants : [];
        const currentVariantId = dcColorModal.currentRow?.variantPicked?.variantId || null;
        const applyVariant = (variant) => {
          // Update floralOverrides.rows: add or update the row for this parentId with colorVariant
          setFloralOverrides(prev => {
            const rows = Array.isArray(prev?.rows) ? [...prev.rows] : [];
            const idx = rows.findIndex(r => r?.flowerId === dcColorModal.parentId && !r?.swapTo);
            const newRow = idx >= 0 ? { ...rows[idx] } : { flowerId: dcColorModal.parentId, qty: dcColorModal.currentRow?.totalQty || 0 };
            if (variant) {
              newRow.colorVariant = {
                variantId: variant.variantId,
                label: variant.name || "",
                photoUrl: variant.photoUrl || null,
                rate: Number(variant.currentPrice) || 0
              };
            } else {
              delete newRow.colorVariant; // None / lowest
            }
            if (idx >= 0) rows[idx] = newRow; else rows.push(newRow);
            return { note: prev?.note || "", rows };
          });
          setDcColorModal(null);
        };
        return (
          <div onClick={()=>setDcColorModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
            <div onClick={e=>e.stopPropagation()} style={{width:"min(640px, 100%)",maxHeight:"82vh",background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
              <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div>
                  <div style={{fontSize:14.5,fontWeight:700,color:"#1A1A2E",letterSpacing:0.2}}>🎨 Pick colour for {parent.name}</div>
                  <div style={{fontSize:12,color:"#1A1A2E",letterSpacing:1,textTransform:"uppercase",marginTop:2}}>{variants.length} variant{variants.length===1?"":"s"} available · pick affects pricing only</div>
                </div>
                <button className="dcf-btn" onClick={()=>setDcColorModal(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer",lineHeight:1}}>✕</button>
              </div>
              <div style={{padding:"14px 18px",overflowY:"auto",display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(150px, 1fr))",gap:10}}>
                {/* None / lowest (default) */}
                <div onClick={()=>applyVariant(null)}
                  style={{cursor:"pointer",padding:12,borderRadius:10,border:currentVariantId===null?"2px solid #C084FC":`1px solid ${border}`,background:currentVariantId===null?"rgba(192,132,252,0.12)":"rgba(26, 26, 46,0.03)",display:"flex",flexDirection:"column",gap:6,minHeight:120}}>
                  <div style={{width:"100%",height:50,borderRadius:6,background:"rgba(26, 26, 46,0.05)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:"#1A1A2E"}}>📊</div>
                  <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E"}}>None / lowest</div>
                  <div style={{fontSize:11,color:"#1A1A2E"}}>Uses ₹{Math.round(parent.currentPrice||0).toLocaleString("en-IN")} (lowest variant)</div>
                </div>
                {variants.length === 0 ? (
                  <div style={{gridColumn:"2 / -1",padding:30,textAlign:"center",color:"#1A1A2E",fontSize:13,fontStyle:"italic"}}>No colour variants set up for this flower in IMS yet.</div>
                ) : variants.map(v => {
                  const isSelected = currentVariantId === v.variantId;
                  return (
                    <div key={v.variantId} onClick={()=>applyVariant(v)}
                      style={{cursor:"pointer",padding:12,borderRadius:10,border:isSelected?"2px solid #C084FC":`1px solid ${border}`,background:isSelected?"rgba(192,132,252,0.12)":"rgba(26, 26, 46,0.03)",display:"flex",flexDirection:"column",gap:6,minHeight:120}}>
                      {v.photoUrl ? (
                        <img src={fitUrl(v.photoUrl, 160)} decoding="async" alt={v.name||""} style={{width:"100%",height:50,objectFit:"cover",borderRadius:6,background:"#1A1A2E"}} />
                      ) : (
                        <div style={{width:"100%",height:50,borderRadius:6,background:"rgba(26, 26, 46,0.05)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:"#1A1A2E"}}>🌸</div>
                      )}
                      <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",lineHeight:1.2}}>{v.name || "Unnamed"}</div>
                      <div style={{fontSize:12,color:"#9333EA",fontWeight:600}}>₹{Math.round(Number(v.currentPrice)||0).toLocaleString("en-IN")}/{parent.unit||"unit"}</div>
                    </div>
                  );
                })}
              </div>
              <div style={{padding:"10px 18px",borderTop:`1px solid ${border}`,fontSize:12,color:"#1A1A2E",fontStyle:"italic"}}>Purchase manager may substitute on the day based on mandi availability — your pick is a preference, not a lock.</div>
            </div>
          </div>
        );
      })()}
      {/* ═══ §26.12 — ⭐ Flower Color Preference Modal (31 May 2026) ═══ */}
      {/* Salesperson ranks top 3 color preferences per flower for purchase manager */}
      {dcPrefModal && (() => {
        const mandiCat = dealCheckData?.mandiCatalogue || [];
        const parent = resolveMandiFlower(dcPrefModal.flowerId, mandiCat)?.parent;
        if (!parent) {
          return (
            <div onClick={()=>setDcPrefModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
              <div onClick={e=>e.stopPropagation()} style={{padding:30,background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,color:"#1A1A2E",fontSize:13.5}}>Flower not found in mandi. <button className="dcf-btn" onClick={()=>setDcPrefModal(null)} style={{marginLeft:10,padding:"4px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:13,cursor:"pointer"}}>Close</button></div>
            </div>
          );
        }
        const variants = Array.isArray(parent.colorVariants) ? parent.colorVariants : [];
        const { fnIdx, flowerId } = dcPrefModal;
        // Opens already showing the Flower Palette default (if any) ranked 1st, exactly as if it
        // had been picked — ticking a different colour on top of it, or unticking it, commits
        // whatever's left in here to state the same way an explicit pick always has.
        const modalFn = (collectAllFunctionData?.() || [])[fnIdx];
        const prefs = effectiveColorPrefRows(dcFloralColorPrefs[fnIdx], flowerId, modalFn, parent);
        const prefIds = new Set(prefs.map(p => p.variantId));
        const rankOf = (vid) => prefs.findIndex(p => p.variantId === vid);
        const togglePref = (v) => {
          const existing = rankOf(v.variantId);
          let next;
          if (existing >= 0) {
            next = prefs.filter(p => p.variantId !== v.variantId);
          } else {
            if (prefs.length >= 3) return; // max 3
            next = [...prefs, { variantId: v.variantId, label: v.name || "", photoUrl: v.photoUrl || null, rate: Number(v.currentPrice) || 0 }];
          }
          setDcFloralColorPrefs(prev => ({ ...prev, [fnIdx]: { ...(prev[fnIdx] || {}), [flowerId]: next } }));
        };
        const clearAll = () => {
          setDcFloralColorPrefs(prev => ({ ...prev, [fnIdx]: { ...(prev[fnIdx] || {}), [flowerId]: [] } }));
        };
        const rankLabels = ["1st choice", "2nd choice", "3rd choice"];
        const rankColors = ["#9333EA", "#A855F7", "#6B7280"];
        return (
          <div onClick={()=>setDcPrefModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
            <div onClick={e=>e.stopPropagation()} style={{width:"min(640px, 100%)",maxHeight:"82vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
              <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div>
                  <div style={{fontSize:14.5,fontWeight:700,color:"#1A1A2E"}}>🎨 Pick colours for {parent.name}</div>
                  <div style={{fontSize:12,color:"#1A1A2E",marginTop:2}}>Tap in order of preference (max 3). 1st choice = selected color + price.</div>
                </div>
                <button className="dcf-btn" onClick={()=>setDcPrefModal(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer"}}>✕</button>
              </div>
              {/* Current ranked preferences */}
              {prefs.length > 0 && (
                <div style={{padding:"10px 18px",borderBottom:`1px solid ${border}`,display:"flex",gap:8,flexWrap:"wrap",alignItems:"center"}}>
                  {prefs.map((p, i) => (
                    <div key={p.variantId} style={{display:"flex",alignItems:"center",gap:6,padding:"5px 10px",borderRadius:8,border:`1.5px solid ${rankColors[i]}`,background:`${rankColors[i]}15`}}>
                      <span style={{fontSize:13,fontWeight:700,color:rankColors[i]}}>{i+1}</span>
                      {p.photoUrl && <img src={thumbUrl(p.photoUrl, 20)} decoding="async" alt="" onClick={e=>{e.stopPropagation();setZoomImg(p.photoUrl);}} style={{width:20,height:20,borderRadius:4,objectFit:"cover",cursor:"zoom-in"}}/>}
                      <span style={{fontSize:13,fontWeight:600,color:"#1A1A2E"}}>{p.label}</span>
                      <span style={{fontSize:11,color:"#1A1A2E"}}>₹{Math.round(p.rate)}</span>
                      <button className="dcf-btn" onClick={()=>togglePref({variantId:p.variantId})} style={{fontSize:12,color:"#EF4444",background:"none",border:"none",cursor:"pointer",padding:0,lineHeight:1}}>✕</button>
                    </div>
                  ))}
                  <button className="dcf-btn" onClick={clearAll} style={{fontSize:11,color:"#1A1A2E",background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>Clear all</button>
                </div>
              )}
              {/* Variant grid */}
              <div style={{padding:"14px 18px",overflowY:"auto",flex:1}}>
                {variants.length === 0 ? (
                  <div style={{padding:30,textAlign:"center",color:"#1A1A2E",fontSize:13,fontStyle:"italic"}}>No colour variants set up for {parent.name} in IMS Mandi yet.</div>
                ) : (
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                    {variants.map(v => {
                      const rank = rankOf(v.variantId);
                      const isSelected = rank >= 0;
                      const isFull = prefs.length >= 3 && !isSelected;
                      return (
                        <div key={v.variantId} onClick={() => !isFull && togglePref(v)}
                          style={{cursor:isFull?"not-allowed":"pointer",padding:10,borderRadius:10,
                            border:isSelected?`2px solid ${rankColors[rank]}`:`1px solid ${border}`,
                            background:isSelected?`${rankColors[rank]}12`:isDark?"rgba(26, 26, 46,0.03)":"#FAFAFA",
                            opacity:isFull?0.4:1,display:"flex",flexDirection:"column",gap:6,position:"relative"}}>
                          {isSelected && (
                            <div style={{position:"absolute",top:-6,right:-6,width:22,height:22,borderRadius:"50%",background:rankColors[rank],color:"#1A1A2E",fontSize:13,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",boxShadow:"0 2px 6px rgba(0,0,0,0.3)"}}>{rank+1}</div>
                          )}
                          {v.photoUrl ? (
                            <img src={fitUrl(v.photoUrl, 160)} decoding="async" alt={v.name||""} onClick={e=>{e.stopPropagation();setZoomImg(v.photoUrl);}} style={{width:"100%",height:50,objectFit:"cover",borderRadius:6,background:isDark?"#1A1A2E":"#eee",cursor:"zoom-in"}} />
                          ) : (
                            <div style={{width:"100%",height:50,borderRadius:6,background:isDark?"rgba(26, 26, 46,0.05)":"#eee",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24,color:"#1A1A2E"}}>🌸</div>
                          )}
                          <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",lineHeight:1.2}}>{v.name || "Unnamed"}</div>
                          <div style={{fontSize:12,color:"#F59E0B",fontWeight:600}}>₹{Math.round(Number(v.currentPrice)||0).toLocaleString("en-IN")}/{parent.unit||"unit"}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              <div style={{padding:"12px 18px",borderTop:`1px solid ${border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <span style={{fontSize:12,color:"#1A1A2E"}}>{prefs.length}/3 selected{prefs.length>0?` · Costing: ₹${Math.round(prefs[0].rate)}/${parent.unit||"unit"}`:""}</span>
                <button className="dcf-btn" onClick={()=>setDcPrefModal(null)} style={{padding:"8px 20px",borderRadius:8,border:"none",background:"#9333EA",color:"#1A1A2E",fontSize:13.5,fontWeight:700,cursor:"pointer"}}>Done</button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* Click-to-enlarge — tap any colour-variant photo above to view it full size */}
      {zoomImg && (
        <div onClick={()=>setZoomImg(null)} style={{position:"fixed",inset:0,zIndex:9400,background:"rgba(0,0,0,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:24,cursor:"zoom-out"}}>
          <img src={zoomImg} alt="" onClick={e=>e.stopPropagation()} style={{maxWidth:"90vw",maxHeight:"90vh",borderRadius:8,objectFit:"contain",boxShadow:"0 20px 60px rgba(0,0,0,0.6)"}}/>
        </div>
      )}
      {/* ═══ §26 — 🌸 Artificial Flower Color Picker Modal (30 May 2026) ═══ */}
      {/* Salesperson splits total artificial Kg across colors from IMS inventory */}
      {dcArtFlowerModal && (() => {
        const { fnIdx, totalKg } = dcArtFlowerModal;
        // Exact sub-category match, not startsWith — "Artificial Flower" (44 generic props: pots,
        // Wisteria, Rajni chain…) is a DIFFERENT sub-cat from "Artificial Flower Bunch" (the 4
        // actual colour-bunch items this split is meant to allocate against) and used to leak in
        // here just because its name happens to start with the same words.
        const artItems = (dcInventoryCache || []).filter(it => {
          const sub = (imsField.subcategory(it) || "").toLowerCase().trim();
          return sub === "artificial flower bunch";
        }).map(it => {
          // Stock in KG, the unit this split is in: a Kg item its own qty, a piece item pieces x its "Kg per piece" (IMS Inventory).
          // A piece item with no Kg per piece: _stock Infinity (no cap - pieces are not kg, never a guess), _pcs kept for the label.
          const freeOwn = Math.max(0, (Number(it.qty)||0) - (Number(it.blocked)||0));
          const kg = freeKgOf(it, freeOwn);
          return { ...it, _photo: imsField.photos(it)[0] || "", _stock: kg === null ? Infinity : Math.round(kg * 100) / 100, _pcs: kg === null ? freeOwn : null };
        });
        const stockOf = (itemId) => { const it = artItems.find(x => x.id === itemId); return it ? it._stock : Infinity; };
        const draft = dcArtFlowerAlloc[fnIdx] || [];
        const allocated = draft.reduce((s, a) => s + (Number(a.qty) || 0), 0);
        const remaining = Math.round((totalKg - allocated) * 100) / 100;
        const updateDraft = (next) => setDcArtFlowerAlloc(prev => ({ ...prev, [fnIdx]: next }));
        const addItem = (it) => {
          if (draft.some(a => a.itemId === it.id)) return;
          if (remaining <= 0) return;
          const maxAdd = Math.min(remaining, it._stock || 0);
          if (maxAdd <= 0) return;
          updateDraft([...draft, { itemId: it.id, name: it.name, colour: it.name, qty: Math.min(1, maxAdd), photo: it._photo || "" }]);
        };
        const setQty = (idx, val) => {
          const raw = Math.max(0, Number(val) || 0);
          const othersTotal = draft.reduce((s, a, i) => i === idx ? s : s + (Number(a.qty) || 0), 0);
          const maxByTotal = Math.round((totalKg - othersTotal) * 100) / 100;
          const maxByStock = stockOf(draft[idx]?.itemId);
          const clamped = Math.min(raw, maxByTotal, maxByStock);
          updateDraft(draft.map((a, i) => i === idx ? { ...a, qty: clamped } : a));
        };
        const rowMax = (idx) => {
          const othersTotal = draft.reduce((s, a, i) => i === idx ? s : s + (Number(a.qty) || 0), 0);
          return Math.min(Math.round((totalKg - othersTotal) * 100) / 100, stockOf(draft[idx]?.itemId));
        };
        const removeItem = (idx) => updateDraft(draft.filter((_, i) => i !== idx));
        const usedIds = new Set(draft.map(a => a.itemId));
        const available = artItems.filter(it => !usedIds.has(it.id) && (!artFlowerSearch.trim() || (it.name || "").toLowerCase().includes(artFlowerSearch.toLowerCase())));
        return (
          <div onClick={() => setDcArtFlowerModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
            <div onClick={e => e.stopPropagation()} style={{width:"min(680px, 100%)",maxHeight:"85vh",background:isDark?"#0F0F1A":"#fff",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
              {/* Header */}
              <div style={{padding:"16px 20px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div>
                  <div style={{fontSize:15.5,fontWeight:700,color:"#1A1A2E"}}>🌸 Artificial Flower Color Split</div>
                  <div style={{fontSize:13,color:"#1A1A2E",marginTop:3}}>Total: <strong>{Math.round(totalKg * 10) / 10} kg</strong> · Allocated: <strong style={{color:remaining <= 0 ? "#10B981" : "#F59E0B"}}>{allocated} kg</strong> · Remaining: <strong>{remaining} kg</strong></div>
                </div>
                <button className="dcf-btn" onClick={() => setDcArtFlowerModal(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer"}}>✕</button>
              </div>
              {/* Current allocation */}
              <div style={{padding:"14px 20px",overflowY:"auto",flex:1}}>
                {draft.length > 0 && <div style={{marginBottom:16}}>
                  <div style={{fontSize:12,fontWeight:700,color:"#1A1A2E",letterSpacing:0.5,textTransform:"uppercase",marginBottom:8}}>Current Allocation</div>
                  {draft.map((a, idx) => <div key={a.itemId} style={{display:"flex",alignItems:"center",gap:10,padding:"8px 12px",borderRadius:10,background:"rgba(236,72,153,0.06)",border:"1px solid rgba(236,72,153,0.2)",marginBottom:6}}>
                    {a.photo ? <img src={thumbUrl(a.photo, 40)} decoding="async" alt="" style={{width:40,height:40,borderRadius:6,objectFit:"cover"}} /> : <div style={{width:40,height:40,borderRadius:6,background:"rgba(236,72,153,0.15)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:18}}>🌸</div>}
                    <div style={{flex:1}}>
                      <div style={{fontSize:13.5,fontWeight:600,color:"#1A1A2E"}}>{a.colour || a.name}</div>
                      <div style={{fontSize:11,color:"#1A1A2E"}}>{a.name}</div>
                    </div>
                    <input type="number" value={a.qty} min={0} max={rowMax(idx)} step={0.5} onChange={e => setQty(idx, e.target.value)} style={{width:60,padding:"5px 6px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,fontWeight:700,textAlign:"center"}} />
                    <span style={{fontSize:12,color:"#1A1A2E"}}>kg</span>
                    <button className="dcf-btn" onClick={() => removeItem(idx)} style={{padding:"4px 8px",borderRadius:4,border:"none",background:"rgba(239,68,68,0.15)",color:"#EF4444",fontSize:13,cursor:"pointer",fontWeight:700}}>✕</button>
                  </div>)}
                </div>}
                {remaining > 0 && draft.length > 0 && <div style={{padding:"6px 12px",borderRadius:6,background:"rgba(245,158,11,0.08)",border:"1px solid rgba(245,158,11,0.2)",fontSize:12,color:"#F59E0B",fontWeight:600,marginBottom:16,textAlign:"center"}}>{remaining} kg unassigned — add more colors or increase quantities</div>}
                {/* Available colors from IMS */}
                <div style={{fontSize:12,fontWeight:700,color:"#1A1A2E",letterSpacing:0.5,textTransform:"uppercase",marginBottom:8}}>Available Colors {available.length === 0 && artItems.length === 0 ? "(none in IMS yet)" : `(${available.length})`}</div>
                {artItems.length > 6 && (
                  <input value={artFlowerSearch} onChange={e => setArtFlowerSearch(e.target.value)} placeholder="🔍 Search flower colour by name…"
                    style={{width:"100%",padding:"7px 10px",borderRadius:8,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:13.5,marginBottom:10}} />
                )}
                {artItems.length === 0 ? (
                  <div style={{padding:"30px 20px",textAlign:"center",color:"#1A1A2E",fontSize:13,borderRadius:10,border:`1px dashed ${border}`}}>No artificial flower items in IMS inventory yet. Add items with subcategory "Artificial Flower Bunch" in IMS to see them here.</div>
                ) : available.length === 0 ? (
                  <div style={{padding:"16px 20px",textAlign:"center",color:"#1A1A2E",fontSize:13}}>{artFlowerSearch.trim() ? `No colours match "${artFlowerSearch}".` : "All available colors are already added above."}</div>
                ) : (
                  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(140px, 1fr))",gap:10}}>
                    {available.map(it => {
                      const hasStock = (it._stock || 0) > 0;
                      return (
                        <div key={it.id} onClick={() => hasStock && addItem(it)} style={{cursor:hasStock?"pointer":"not-allowed",padding:10,borderRadius:10,border:`1px solid ${border}`,background:isDark?"rgba(26, 26, 46,0.03)":"#FAFAFA",opacity:hasStock?1:0.4,display:"flex",flexDirection:"column",gap:6}}>
                          {it._photo ? <img src={fitUrl(it._photo, 160)} decoding="async" alt="" style={{width:"100%",height:60,objectFit:"cover",borderRadius:6}} /> : <div style={{width:"100%",height:60,borderRadius:6,background:"rgba(236,72,153,0.1)",display:"flex",alignItems:"center",justifyContent:"center",fontSize:24}}>🌸</div>}
                          <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",lineHeight:1.2}}>{it.name}</div>
                          <div style={{fontSize:11,color:"#1A1A2E"}}>{it._pcs !== null ? `${it._pcs} ${it.unit || "pcs"} stock · kg per piece not set` : `${it._stock || 0} kg stock`}</div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
              {/* Footer */}
              <div style={{padding:"12px 20px",borderTop:`1px solid ${border}`,display:"flex",justifyContent:"space-between",alignItems:"center"}}>
                <button className="dcf-btn" onClick={() => { updateDraft([]); }} style={{fontSize:13,color:"#1A1A2E",background:"none",border:"none",cursor:"pointer",textDecoration:"underline"}}>Clear all</button>
                <button className="dcf-btn" onClick={() => setDcArtFlowerModal(null)} style={{padding:"8px 20px",borderRadius:8,border:"none",background:"#EC4899",color:"#1A1A2E",fontSize:13.5,fontWeight:700,cursor:"pointer"}}>Done</button>
              </div>
            </div>
          </div>
        );
      })()}
      {/* ═══ Tier 2.1 — 🔄 Swap Modal (25 May 2026) ═══ */}
      {/* Lets sales replace one flower with another (same type only). Full = replace all qty, */}
      {/* Split = divert N units to swap target, original keeps the rest. Shows delta preview. */}
      {/* Local form state (dcSwapSearch / dcSwapPicked / dcSwapMode / dcSwapSplitQty) is lifted */}
      {/* to App scope and reset via useEffect on dcSwapModal change. */}
      {dcSwapModal && (() => {
        const mandiCat = dealCheckData?.mandiCatalogue || [];
        const fromParent = resolveMandiFlower(dcSwapModal.parentId, mandiCat)?.parent;
        if (!fromParent) {
          return (
            <div onClick={()=>setDcSwapModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
              <div onClick={e=>e.stopPropagation()} style={{padding:30,background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,color:"#1A1A2E",fontSize:13.5}}>Flower not found in mandi. <button className="dcf-btn" onClick={()=>setDcSwapModal(null)} style={{marginLeft:10,padding:"4px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:13,cursor:"pointer"}}>Close</button></div>
            </div>
          );
        }
        const fromType = fromParent.flowerType || (fromParent.isGreen ? "green" : "flower");
        // Strict filter: only same flowerType. Locked decision §20.3 + user confirmation (25 May).
        // flower↔flower, green↔green, real_only↔real_only.
        const candidates = mandiCat.filter(p => {
          if (p.id === fromParent.id) return false; // can't swap to self
          const t = p.flowerType || (p.isGreen ? "green" : "flower");
          return t === fromType;
        });
        const totalQty = dcSwapModal.currentRow?.totalQty || 0;
        const fromRate = dcSwapModal.currentRow?.unitPrice || fromParent.currentPrice || 0;
        const filtered = !dcSwapSearch.trim() ? candidates : candidates.filter(p =>
          (p.name||"").toLowerCase().includes(dcSwapSearch.toLowerCase()) ||
          (p.colorVariants||[]).some(v => (v.name||"").toLowerCase().includes(dcSwapSearch.toLowerCase()))
        );
        const swapQty = dcSwapMode === "full" ? totalQty : Math.min(dcSwapSplitQty, totalQty);
        const remainingOriginalQty = dcSwapMode === "full" ? 0 : Math.max(0, totalQty - swapQty);
        const targetRate = dcSwapPicked ? (Number(dcSwapPicked.currentPrice) || 0) : 0;
        const rowDeltaBefore = totalQty * fromRate;
        // The swapped qty in the NEW flower's unit (pieces ↔ bundles by each flower's pcs per unit) - the same conversion
        // the mandi list applies (lib/studio/floralCost), so the preview is what the list will show.
        const swapConv = dcSwapPicked ? convertFlowerQty(swapQty, fromParent, dcSwapPicked) : { qty: swapQty, converted: true, same: true };
        const targetQty = swapConv.qty;
        const rowDeltaAfter = (remainingOriginalQty * fromRate) + (targetQty * targetRate);
        const rowDelta = rowDeltaAfter - rowDeltaBefore;
        const confirmSwap = () => {
          if (!dcSwapPicked || swapQty <= 0) return;
          setFloralOverrides(prev => {
            const rows = Array.isArray(prev?.rows) ? [...prev.rows] : [];
            // A swap shown on its own row (swapped into a flower the list already had - lib/studio/floralCost): its 🔄 acts on
            // THAT swap, never on the flower's own row. Picking the flower it came from undoes the swap; any other flower
            // re-points the swap there.
            const splitFrom = dcSwapModal.currentRow?._swapSplit ? (dcSwapModal.currentRow._swapFrom || []) : null;
            if (splitFrom) {
              const mine = (r) => r?.swapTo && r.swapTo.toParentId === fromParent.id && splitFrom.includes(r.swapTo.fromParentId);
              return { note: prev?.note || "", rows: rows
                .filter(r => !(mine(r) && r.swapTo.fromParentId === dcSwapPicked.id))
                .map(r => mine(r) ? { ...r, flowerId: dcSwapPicked.id, swapTo: { ...r.swapTo, toParentId: dcSwapPicked.id, toName: dcSwapPicked.name, toRate: targetRate } } : r) };
            }
            // Swapping back to the flower an earlier FULL swap diverted away from undoes that row
            // instead of stacking a second counter-swap on top of it. Without this, a plain A→B
            // then B→A round trip left two swap rows in place — the swap-application loop above
            // processes them in order, so by the time the B→A row runs, B is already sitting in
            // flowerAgg as THIS SAME loop's own swap target; re-swapping it back to A still goes
            // through the identical "add swap target" branch, which always tags whatever it
            // creates _isSwapTarget — so even fully restoring the original flower kept showing the
            // 🔄 swap badge forever. Removing the original row instead means A ends up exactly
            // where it started: never diverted away from at all.
            const reversalIdx = dcSwapMode === "full"
              ? rows.findIndex(r => r?.swapTo && !r.swapTo.isSplit && r.swapTo.fromParentId === dcSwapPicked.id && r.swapTo.toParentId === fromParent.id)
              : -1;
            if (reversalIdx !== -1) {
              return { note: prev?.note || "", rows: rows.filter((_, i) => i !== reversalIdx) };
            }
            // Append a swap row — applied during aggregation
            rows.push({
              flowerId: dcSwapPicked.id,
              qty: swapQty,
              swapTo: {
                fromParentId: fromParent.id,
                fromName: fromParent.name,
                toParentId: dcSwapPicked.id,
                toName: dcSwapPicked.name,
                toRate: targetRate,
                qty: swapQty,
                isSplit: dcSwapMode === "split",
                fromOriginalQty: totalQty // for trace
              }
            });
            return { note: prev?.note || "", rows };
          });
          setDcSwapModal(null);
        };
        return (
          <div onClick={()=>setDcSwapModal(null)} style={{position:"fixed",inset:0,zIndex:9200,background:"rgba(10,10,20,0.85)",display:"flex",alignItems:"center",justifyContent:"center",padding:20}}>
            <div onClick={e=>e.stopPropagation()} style={{width:"min(820px, 100%)",maxHeight:"88vh",background:"#FFFFFF",borderRadius:14,border:`1px solid ${border}`,display:"flex",flexDirection:"column",overflow:"hidden"}}>
              <div style={{padding:"14px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",justifyContent:"space-between"}}>
                <div>
                  <div style={{fontSize:14.5,fontWeight:700,color:"#1A1A2E",letterSpacing:0.2}}>🔄 Swap {fromParent.name}</div>
                  <div style={{fontSize:12,color:"#1A1A2E",letterSpacing:1,textTransform:"uppercase",marginTop:2}}>{totalQty.toFixed(2)} {fromParent.unit||""} @ ₹{Math.round(fromRate)} · type-{fromType} · pick a replacement of same type</div>
                </div>
                <button className="dcf-btn" onClick={()=>setDcSwapModal(null)} style={{padding:"6px 10px",borderRadius:6,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:14.5,cursor:"pointer",lineHeight:1}}>✕</button>
              </div>
              <div style={{padding:"12px 18px",borderBottom:`1px solid ${border}`,display:"flex",gap:10,alignItems:"center"}}>
                <input
                  type="text"
                  value={dcSwapSearch}
                  onChange={e=>setDcSwapSearch(e.target.value)}
                  placeholder={"Search " + fromType + " flowers..."}
                  style={{flex:1,padding:"7px 10px",fontSize:13,color:"#1A1A2E",background:"rgba(0,0,0,0.20)",border:`1px solid ${border}`,borderRadius:6,outline:"none"}}
                />
                <div style={{display:"flex",background:"rgba(26, 26, 46,0.06)",borderRadius:8,padding:3}}>
                  {["full","split"].map(m => (
                    <button className="dcf-btn" key={m} onClick={()=>setDcSwapMode(m)} style={{padding:"5px 12px",borderRadius:5,border:"none",cursor:"pointer",fontSize:13,fontWeight:dcSwapMode===m?700:500,background:dcSwapMode===m?"rgba(251,191,36,0.20)":"transparent",color:dcSwapMode===m?"#B45309":textS,letterSpacing:0.3,textTransform:"capitalize"}}>{m}</button>
                  ))}
                </div>
              </div>
              {dcSwapMode === "split" && (
                <div style={{padding:"10px 18px",borderBottom:`1px solid ${border}`,display:"flex",alignItems:"center",gap:10}}>
                  <div style={{fontSize:13,color:"#1A1A2E"}}>Divert to swap:</div>
                  <input
                    type="number" min={0} max={totalQty} step={0.1}
                    value={dcSwapSplitQty}
                    onChange={e=>setDcSwapSplitQty(Math.max(0, Math.min(totalQty, Number(e.target.value)||0)))}
                    style={{width:90,padding:"5px 8px",fontSize:13,color:"#1A1A2E",background:"rgba(0,0,0,0.20)",border:`1px solid ${border}`,borderRadius:6,outline:"none",fontVariantNumeric:"tabular-nums"}}
                  />
                  <div style={{fontSize:13,color:"#1A1A2E"}}>{fromParent.unit||""}</div>
                  <div style={{fontSize:12,color:"#1A1A2E",marginLeft:"auto"}}>Keeps {remainingOriginalQty.toFixed(2)} {fromParent.unit||""} of original</div>
                </div>
              )}
              <div style={{padding:"14px 18px",overflowY:"auto",flex:1,display:"grid",gridTemplateColumns:"repeat(auto-fill, minmax(170px, 1fr))",gap:10}}>
                {filtered.length === 0 ? (
                  <div style={{gridColumn:"1 / -1",padding:30,textAlign:"center",color:"#1A1A2E",fontSize:13,fontStyle:"italic"}}>No matching {fromType} flowers in mandi.</div>
                ) : filtered.map(p => {
                  const isPicked = dcSwapPicked?.id === p.id;
                  const variantCount = (p.colorVariants||[]).length;
                  return (
                    <div key={p.id} onClick={()=>setDcSwapPicked(p)}
                      style={{cursor:"pointer",padding:12,borderRadius:10,border:isPicked?"2px solid #FBBF24":`1px solid ${border}`,background:isPicked?"rgba(251,191,36,0.10)":"rgba(26, 26, 46,0.03)",display:"flex",flexDirection:"column",gap:4}}>
                      <div style={{fontSize:13,fontWeight:600,color:"#1A1A2E",lineHeight:1.2}}>{p.name}</div>
                      <div style={{fontSize:11,color:"#1A1A2E"}}>{variantCount} colour{variantCount===1?"":"s"} · {p.unit||""}</div>
                      <div style={{fontSize:13,color:"#B45309",fontWeight:600,marginTop:2}}>₹{Math.round(Number(p.currentPrice)||0).toLocaleString("en-IN")}/{p.unit||"unit"}</div>
                    </div>
                  );
                })}
              </div>
              {/* Delta preview */}
              {dcSwapPicked && (
                <div style={{padding:"12px 18px",borderTop:`1px solid ${border}`,background:"rgba(251,191,36,0.04)"}}>
                  <div style={{fontSize:12,color:"#B45309",fontWeight:700,letterSpacing:0.5,textTransform:"uppercase",marginBottom:6}}>Preview · {dcSwapMode === "full" ? "Full replace" : "Split"}</div>
                  <div style={{fontSize:13,color:"#1A1A2E",lineHeight:1.7}}>
                    <div>Before: {totalQty.toFixed(2)} {fromParent.unit||""} {fromParent.name} × ₹{Math.round(fromRate)} = <span style={{color:"#1A1A2E",fontWeight:600}}>₹{Math.round(rowDeltaBefore).toLocaleString("en-IN")}</span></div>
                    {dcSwapMode === "full" ? (
                      <div>After: {targetQty.toFixed(2)} {dcSwapPicked.unit||""} {dcSwapPicked.name} × ₹{Math.round(targetRate)} = <span style={{color:"#1A1A2E",fontWeight:600}}>₹{Math.round(rowDeltaAfter).toLocaleString("en-IN")}</span></div>
                    ) : (
                      <>
                        <div>After (original): {remainingOriginalQty.toFixed(2)} {fromParent.unit||""} × ₹{Math.round(fromRate)} = ₹{Math.round(remainingOriginalQty * fromRate).toLocaleString("en-IN")}</div>
                        <div>After (swap): {targetQty.toFixed(2)} {dcSwapPicked.unit||""} {dcSwapPicked.name} × ₹{Math.round(targetRate)} = ₹{Math.round(targetQty * targetRate).toLocaleString("en-IN")}</div>
                        <div>Row total: <span style={{color:"#1A1A2E",fontWeight:600}}>₹{Math.round(rowDeltaAfter).toLocaleString("en-IN")}</span></div>
                      </>
                    )}
                    {!swapConv.same && (swapConv.converted
                      ? <div style={{fontSize:12,color:"#6B7280"}}>{swapQty.toFixed(2)} {fromParent.unit} {fromParent.name} = {targetQty.toFixed(2)} {dcSwapPicked.unit} {dcSwapPicked.name} (1 {fromParent.unit} = {piecesPerUnit(fromParent)} pcs, 1 {dcSwapPicked.unit} = {piecesPerUnit(dcSwapPicked)} pcs)</div>
                      : <div style={{fontSize:12,color:"#B45309",fontWeight:600}}>⚠ {fromParent.unit} → {dcSwapPicked.unit}: set "pcs per unit" for {piecesPerUnit(fromParent) > 0 ? dcSwapPicked.name : fromParent.name} in IMS → Mandi, else the qty is not converted</div>)}
                    <div style={{marginTop:5,paddingTop:5,borderTop:`1px dashed ${border}`}}>
                      Row delta: <span style={{color:rowDelta >= 0 ? "#10B981" : "#EF4444",fontWeight:700}}>{rowDelta >= 0 ? "+" : ""}₹{Math.round(rowDelta).toLocaleString("en-IN")}</span>
                    </div>
                  </div>
                </div>
              )}
              <div style={{padding:"10px 18px",borderTop:`1px solid ${border}`,display:"flex",gap:10,justifyContent:"flex-end"}}>
                <button className="dcf-btn" onClick={()=>setDcSwapModal(null)} style={{padding:"7px 14px",borderRadius:7,border:`1px solid ${border}`,background:"transparent",color:"#1A1A2E",fontSize:13,cursor:"pointer",fontWeight:500}}>Cancel</button>
                <button className="dcf-btn" onClick={confirmSwap} disabled={!dcSwapPicked || swapQty <= 0}
                  style={{padding:"7px 14px",borderRadius:7,border:"none",background:(!dcSwapPicked || swapQty<=0)?"rgba(251,191,36,0.20)":"#B45309",color:(!dcSwapPicked || swapQty<=0)?textS:"#0F0F1A",fontSize:13,cursor:(!dcSwapPicked || swapQty<=0)?"not-allowed":"pointer",fontWeight:700,letterSpacing:0.3}}>Confirm swap</button>
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
