import { useState, useRef, useLayoutEffect, Fragment } from "react";
import { createPortal } from "react-dom";
import { IconBox, IconRepeat, IconSparkle } from "../icons.jsx";
import { isHiddenSubcat } from "../../lib/rateCard";
import { studioUnitLabel, matchFlowerPattern, floralPatternUnitRates, kitFloralCompDelta } from "../../lib/ims/flowerHelpers";
import { kitTotalFromInventory, itemDimsText, priceForInvItem } from "../../lib/ims/helpers";
import { withDeletedInventory, catalogueDeletedTitle } from "../../lib/studio/deletedCatalogue";
import ItemHoverThumb from "./ItemHoverThumb";
import { thumbUrl } from "../../lib/studio/thumb.js";
import { itemTakesChoices, partChoices, applyPartChoicePicks, ELEMENT_PREF_LABELS, ELEMENT_PREF_MAX } from "../../lib/studio/elementPrefs.js";
import { matchKit } from "../../lib/studio/kitVariants.js";

// The "× Kits = total" figure, editable — local draft state so a user can clear the field and
// retype a multi-digit total without React's controlled-input value snapping back mid-edit, and so
// it commits once (on blur/Enter) instead of on every keystroke (typing "5" over a selected "6"
// commits once; backspacing "6" then typing "5" would otherwise briefly commit "" then "5", or on an
// uncommitted empty string, nothing at all until a real digit follows). Defined at module scope
// (not nested in KitComponentsEditor) so it keeps its own draft state across the parent's re-renders
// instead of remounting on every one of them.
function TotalQtyInput({ qtyMultiplier, computedTotal, onCommit, border, cardBg, textP }) {
  const [draft, setDraft] = useState(null); // null = not actively editing, show computedTotal
  const commit = () => {
    if (draft !== null) {
      const v = parseFloat(draft);
      if (isFinite(v) && v >= 0) onCommit(v);
    }
    setDraft(null);
  };
  return (
    <input type="number" min="0" step="any" value={draft !== null ? draft : String(computedTotal)}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      title="Total across every kit in this row - edit this directly to set an exact total without having to change the per-kit qty above"
      style={{ width: 46, padding: "1px 4px", borderRadius: 5, border: `1px solid ${border}`, background: cardBg, color: textP, fontSize: 11.5, textAlign: "center" }} />
  );
}

// Shared "expand a kit element to its components, with editable per-instance counts" block —
// used by Library's Element Breakdown (ManageLibrary.jsx) and the Build page (StudioBuild.jsx) so
// a kit shows the same count-customizable breakdown Deal Check already has (DealCheckOverlay.jsx's
// "📦 Kit — blocks these together" block), scoped down to quantity editing only.
//
// `overrides` (el.kitOverrides), when set, replaces the kit's own global `item.subItems` recipe for
// THIS element instance only — every other place that kit is used (its own Edit screen, other
// photos/zones) is unaffected. `onChange(nextOverrides)` persists the edit onto the element;
// `onChange(undefined)` resets back to the kit's live default recipe.
//
// `onCheckAvailability(cItem, onPick, opts)`, when given, renders a 📦 icon on each real
// (non-recipe) component that opens the caller's own per-date stock-availability modal — same
// feature a top-level element already has (Build's own 📦), just reused here to swap a KIT
// component to an available alternative instead of picking the top-level element. `opts` carries
// `splitQty` (this component's own per-kit qty) and `onSplit` (replaces this one component row
// with one row per picked item, qty divided the same way a top-level element's split does) — the
// caller forwards both straight into its own openAvailModal call so a kit component gets the exact
// same "swap to ONE item" / "split across 2+ items" choice a top-level element already has, instead
// of being swap-only. Omit the prop (as Library does — it has no client/event-date context to check
// availability against) and the icon simply never renders; nothing else about the component changes.
//
// `onTogglePartRepeat(itemId)`, when given (Build only), puts a ♻ Repeat / ✨ Fresh chip on each real part: `partRepeat` is
// el.kitPartRepeat ({ itemId: true|false }) and `kitRepeat` the kit's own resolved Repeat, which a part with no entry follows.
export default function KitComponentsEditor({ item, overrides, onChange, partRepeat, kitRepeat = false, onTogglePartRepeat, partRepeatMuted = false, imsInventory, flowerPatterns, qtyMultiplier = 1, dealAwareness, shortParts, onCheckAvailability, onCheckChoices, rcSubcatFactors, rcFactorByKey, mandiCatalogue = [], studioMarkup = 3, elSize, floralRatio = 0, rcFloralModeByKey = {}, floralSettings = null, targetUnitPrice, textP, textS, border, cardBg, accent, isDark, fmt, deletedCatalogue = null }) {
  // rcFactorByKey = { subcatLower: scaling_factor } — the pricing multiplier map (priceForInvItem needs
  // this, NOT the rcSubcatFactors array which is for isHiddenSubcat). Fall back to {} so pricing is 1×.
  const _factorMap = (rcFactorByKey && typeof rcFactorByKey === "object" && !Array.isArray(rcFactorByKey)) ? rcFactorByKey : {};
  // Migration 059: a merged (live + deleted-catalogue-snapshot) inventory list, for PRICE LOOKUPS
  // ONLY — never for the add-component search box below, which must stay live-only (a deleted item
  // must never become newly addable to a kit).
  const invForPricing = deletedCatalogue ? withDeletedInventory(imsInventory, deletedCatalogue.inventoryById) : (imsInventory || []);
  // LIVE ONLY (owner decision, 2026-11-12: a deleted flower pattern is gone everywhere, reversing
  // this lookup's own former deleted-catalogue-snapshot fallback) — a recipe add-on whose pattern
  // was deleted from the Flower Patterns library now renders as "(recipe missing)" below and prices
  // at ₹0, same as any other unresolvable patternId, instead of still showing its last-known name/
  // rate with a "⚠ deleted" chip. Inventory items (invForPricing above) keep their own fallback.
  const patternLookup = (id) => {
    if (!id) return null;
    return (flowerPatterns || []).find((p) => p.id === id) || null;
  };
  // Hover-to-zoom on a component thumbnail — same fixed-position enlarged-preview pattern as the
  // Element Breakdown's own thumbnail (ManageLibrary.jsx's elHoverImg), kept local to this component
  // since every caller renders its own independent instance.
  const [hoverImg, setHoverImg] = useState(null); // { idx, top, bottom, left }
  const [addSearch, setAddSearch] = useState("");
  // The add-a-part results open DOWN under the box, or UP when there is no room below inside whatever clips them (owner report 2027-01-01:
  // at the foot of the Customise kit modal the list was cut off by the modal's edge, one result showing). Measured before paint on each search.
  const addBoxRef = useRef(null);
  const [addDrop, setAddDrop] = useState({ up: false, max: 220 });
  const addOpen = !!addSearch.trim();
  useLayoutEffect(() => {
    const box = addBoxRef.current;
    if (!addOpen || !box || typeof window === "undefined") return;
    const r = box.getBoundingClientRect();
    let top = 0, bottom = window.innerHeight;
    for (let n = box.parentElement; n && n !== document.body; n = n.parentElement) {
      const cs = window.getComputedStyle(n);
      if (/(auto|scroll|hidden|clip)/.test(`${cs.overflowY} ${cs.overflowX}`)) { const b = n.getBoundingClientRect(); top = Math.max(top, b.top); bottom = Math.min(bottom, b.bottom); }
    }
    const below = bottom - r.bottom - 8, above = r.top - top - 8;
    const up = below < 180 && above > below;
    const max = Math.round(Math.max(120, Math.min(220, up ? above : below)));
    setAddDrop((d) => (d.up === up && d.max === max ? d : { up, max }));
  }, [addOpen, addSearch]);
  // Two taps (review 2026-12-15): one stray tap on "reset to default" wiped every kit edit with no undo.
  const [confirmReset, setConfirmReset] = useState(false);
  if (!item) return null;
  // A component is either {itemId, qty} (a physical inventory item) or {patternId, qty} (a flower-
  // recipe add-on, qty in the recipe's own unit — priced separately via getElPriceFromInventory,
  // contributes ₹0 to the rental total below).
  const comps = Array.isArray(overrides) ? overrides : (Array.isArray(item.subItems) ? item.subItems.map(s => (s.patternId ? { patternId: s.patternId, qty: Number(s.qty) || 1, realPct: s.realPct, size: s.size } : { itemId: s.itemId, qty: Number(s.qty) || 1 })) : []);
  const isEdited = Array.isArray(overrides);
  // Rounds to 2dp for display only — the underlying qty (below) can be fractional once a user
  // edits the "× Kits" total directly, so the per-kit figure that produced it doesn't land on a
  // clean whole number (e.g. 5 total ÷ 2 kits = 2.5 per kit).
  // Deliberately NOT rounded at commit time (storing the raw `total / qtyMultiplier` division) —
  // rounding HERE first, then multiplying back up by the kit count everywhere this qty is read,
  // compounds a NEW error of its own (up to kits × 5e-7) that can exceed walkKitUnits' own 6dp
  // tolerance and overshoot the typed total (regression review, 2026-11-15: 5÷3 kits stored
  // commit-rounded as 1.666667, walked back out as 5.000001 — enough to read as "not short" when it
  // should be, or vice versa). walkKitUnits (lib/ims/helpers.js) is the single place that rounds,
  // and only needs the raw division to fully bound the ordinary (t/m)*m floating-point noise.
  const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
  // a parts list that is exactly a kit picked in Exchange Kit is named, not called "edited" (lib/studio/kitVariants.js)
  const pickedKit = isEdited ? matchKit(overrides, item, imsInventory) : null;
  const kitBase = Number(item.kitBase) || 0;
  // Kit's own sub-category scaling factor — the same multiplier priceForInvItem applies to the whole
  // kit rental, so per-component "rental × multiplier" and the footer total reflect the real charge.
  const _fKey = String(item.subCat || item.subcategory || "").trim().toLowerCase();
  const _fRaw = _fKey ? _factorMap[_fKey] : undefined;
  const kitFactor = (typeof _fRaw === "number" && isFinite(_fRaw) && _fRaw > 0) ? _fRaw : 1;
  // Recipe (flower) Studio rate for a pattern at the element's size = real mandi cost × markup. Lets a
  // kit that includes a flower recipe show its flower cost here, priced the same way getElPriceFromInventory does.
  const sizeKey = (v) => { const s = String(v || "B").toUpperCase(); return (s === "S" || s === "SMALL") ? "small" : (s === "B" || s === "BIG" || s === "LARGE") ? "big" : "medium"; };
  const _szKey = sizeKey(elSize);
  // A component may carry its own size; with none it inherits the element's, which is what every
  // existing component does — so this changes no stored kit's price.
  const szKeyFor = (o) => sizeKey(o?.size || elSize);
  // "Has sizes" is read off the data (more than one size defined) rather than a `mode` flag, which
  // nothing else in the codebase sets.
  const patHasSizes = (pat) => !!(pat && pat.sizes && Object.keys(pat.sizes).length > 1);
  // Full artificial-rate settings (art flower/green ₹/kg, bunches/kg, markup) so artRate here matches
  // getElPriceFromInventory's blend byte-for-byte; falls back to just the markup when not provided.
  const _floralSettings = { ...(floralSettings || {}), defaultStudioMarkup: Number(studioMarkup) || (floralSettings?.defaultStudioMarkup) || 3 };
  const recipeRateFor = (pat, subKey, override) => {
    if (!pat) return 0;
    // Recipe Studio rate blended real/artificial by the global ratio — same as a standalone recipe
    // element (getElPrice). A sub-category floral_mode of real/artificial pins it to 100/0; else it
    // follows the deal's floralRatio. `extra` (pot/base) is added once, un-blended.
    const rates = floralPatternUnitRates(pat, szKeyFor(override), mandiCatalogue, _floralSettings, invForPricing);
    if (!rates) return 0;
    const sk = String(subKey || pat.sub || "").trim().toLowerCase();
    const subMode = sk ? rcFloralModeByKey[sk] : undefined;
    const modeDefault = subMode === "real" ? 100 : subMode === "artificial" ? 0 : Math.max(0, Math.min(100, 100 - (Number(floralRatio) || 0)));
    const realPct = (typeof override?.realPct === "number" && override.realPct >= 0 && override.realPct <= 100) ? override.realPct : modeDefault;
    return Math.round(realPct / 100 * rates.realRate + (100 - realPct) / 100 * rates.artRate) + rates.extra;
  };
  // The % a recipe row falls back to when it has no explicit override — the placeholder in its box.
  const recipeModeDefault = (pat, subKey) => {
    const sk = String(subKey || pat?.sub || "").trim().toLowerCase();
    const subMode = sk ? rcFloralModeByKey[sk] : undefined;
    return subMode === "real" ? 100 : subMode === "artificial" ? 0 : Math.max(0, Math.min(100, 100 - (Number(floralRatio) || 0)));
  };
  // A PLAIN component (an ordinary {itemId,qty} entry, not a patternId add-on) can itself be a
  // floral item (e.g. a pot/planter whose own sub-category carries a flower recipe) — same as a
  // standalone floral element getElPriceFromInventory prices. Unlike a patternId add-on (always
  // priced separately, on top), this component's OWN rental already gets counted by
  // kitTotalFromInventory/priceForInvItem at a flat rate; `blendedUnit` recomputes it the real
  // way (recipe blend + extra + its own rental) so `subOverride.realPct` — this instance's own
  // override, defaulting to the sub-category's mode or the deal's global floralRatio — actually
  // changes its price, exactly like the element card's Ratio ⇄ % toggle does.
  const compFloralInfo = (cItem, override) => {
    if (!cItem) return null;
    const pat = matchFlowerPattern(cItem, flowerPatterns || []);
    if (!pat) return null;
    const rates = floralPatternUnitRates(pat, szKeyFor(override), mandiCatalogue, _floralSettings, invForPricing);
    if (!rates) return null;
    const sk = String(cItem.subCat || cItem.subcategory || pat.sub || "").trim().toLowerCase();
    const subMode = sk ? rcFloralModeByKey[sk] : undefined;
    const modeDefault = subMode === "real" ? 100 : subMode === "artificial" ? 0 : Math.max(0, Math.min(100, 100 - (Number(floralRatio) || 0)));
    const realPct = (typeof override?.realPct === "number" && override.realPct >= 0 && override.realPct <= 100) ? override.realPct : modeDefault;
    const flatRental = priceForInvItem(cItem, _factorMap, invForPricing, Array.isArray(override?.subOverrides) ? override.subOverrides : undefined);
    const blendedUnit = Math.round(realPct / 100 * rates.realRate + (100 - realPct) / 100 * rates.artRate) + rates.extra + flatRental;
    return { pattern: pat, realPct, modeDefault, blendedUnit, flatRental, patternSMB: patHasSizes(pat) };
  };
  // Delta between the blended price and the flat rental kitTotalFromInventory already counted for
  // any floral-matched plain component — folded into `flowerTotal` (below) rather than double-
  // counting, and a true no-op for the vast majority of components that aren't floral.
  // Now from the shared helper, which getElPriceFromInventory also uses — this footer and the price
  // actually charged had drifted apart precisely because each computed it on its own.
  const floralCompDelta = kitFloralCompDelta({
    comps, inventory: invForPricing, flowerPatterns, mandiCatalogue,
    floralSettings: _floralSettings, rcFloralModeByKey, floralRatio, elSize, rcFactorByKey: _factorMap,
  });
  // Rental part, marked up by the kit's factor (matches priceForInvItem / getElPriceFromInventory).
  const rentalMarked = priceForInvItem(item, _factorMap, invForPricing, isEdited ? comps : undefined);
  const kitBaseMarked = Math.round(kitBase * kitFactor);        // the console's OWN charge (base × its factor)
  const itemsMarked = Math.max(0, rentalMarked - kitBaseMarked); // Σ components at their own multipliers
  // Flower recipe part = explicit patternId add-ons + a recipe matched to the kit's OWN sub-category
  // (same two sources getElPriceFromInventory sums), each at the recipe's Studio rate.
  const subCatPattern = matchFlowerPattern(item, flowerPatterns || []);
  const subCatRecipe = subCatPattern ? recipeRateFor(subCatPattern, item.subCat || item.subcategory) : 0;
  const flowerTotal = subCatRecipe + comps.reduce((s, c) => { if (!c.patternId) return s; const pat = patternLookup(c.patternId); return s + recipeRateFor(pat, pat?.sub, c) * (Number(c.qty) || 0); }, 0) + floralCompDelta;
  const partsTotal = rentalMarked + flowerTotal;
  // This breakdown and the kit's own actual billed rate (the badge next to the element's name)
  // used to be two entirely independent calculations — this one never applied the guest-price dial,
  // Category Multipliers (date-aware pricing), or the Repeat/Fixed-Venue standing-item discount, all
  // of which the real charge (getElPriceFromInventory → getElPrice's guestPriceMultiplier ×
  // dateCategoryMultiplierFor, folded on top of repeatAdjustedLineCost) does apply — so a kit's
  // component-by-component total never matched its own header price, and users had no way to tell
  // which number was real. `scale` closes that generically instead of re-deriving every current (and
  // future) discount mechanism a second time in here: the caller already computed the true, fully-
  // adjusted per-unit rate for this exact element (targetUnitPrice) — scaling this breakdown's own
  // raw total onto that one number makes it reconcile exactly, whatever combination of discounts
  // produced it. undefined (Library/ManageLibrary, StudioModals — no deal/date context to price
  // against) leaves scale at 1, i.e. today's unscaled behavior, unchanged.
  const scale = (typeof targetUnitPrice === "number" && targetUnitPrice >= 0 && partsTotal > 0) ? targetUnitPrice / partsTotal : 1;
  const setComps = (next) => onChange(next);
  // #A5B4FC is ~2:1 on the light kit background — fine in dark mode, unreadable in light.
  const indigo = isDark ? "#A5B4FC" : "#4F46E5";
  // Ratio / 100% share one selected-state. `border` is never "none": an inactive pill has to
  // look clickable. Active is a tint, not a solid fill — these sit inside a dense row.
  const floralPill = (on) => ({
    padding: "2px 8px", borderRadius: 999, cursor: "pointer", fontSize: 11, fontWeight: on ? 700 : 500,
    border: `1px solid ${on ? "#EC4899" : border}`,
    background: on ? (isDark ? "rgba(236,72,153,0.22)" : "rgba(236,72,153,0.12)") : "transparent",
    color: on ? (isDark ? "#F9A8D4" : "#BE185D") : textS,
    transition: "all 0.15s",
  });
  // One template for every row in this kit. There is no qty column — each item's stepper sits in
  // the name cell beside it. The multiplier column only exists when there IS a multiplier, and every
  // row in the kit agrees about that, so the columns stay aligned.
  const rowGrid = {
    display: "grid",
    // last column = the remove x button (28px since it became a real tap-size button; at 16px it hung out of the panel)
    gridTemplateColumns: `22px minmax(0,1fr) ${qtyMultiplier > 1 ? "92px " : ""}86px 28px`,
    alignItems: "center", gap: 6, fontSize: 12,
  };
  // A part's middle column: name (and its icons) on top with the per-kit stepper and the Repeat chip held to the right, so every
  // row's stepper lines up under the one above; a flower part's size / ratio controls get their own line under the name.
  const kitMidCol = { display: "flex", flexDirection: "column", gap: 4, minWidth: 0 };
  const kitTopLine = { display: "flex", alignItems: "center", gap: 8, minWidth: 0, flexWrap: "wrap", rowGap: 4 };
  const kitCtrlGroup = { display: "flex", alignItems: "center", gap: 6, flexShrink: 0, marginLeft: "auto" };
  const kitSubLine = { display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", rowGap: 4 };
  const repeatSpacer = onTogglePartRepeat ? <span aria-hidden="true" style={{ width: 24, flexShrink: 0 }} /> : null;
  // ── Category-appropriate controls, shared by both row types ──
  const setComp = (ci, patch) => setComps(comps.map((x, i) => (i === ci ? { ...x, ...patch } : x)));
  const sizeBtn = (on) => ({
    padding: "1px 6px", borderRadius: 5, border: "none", fontSize: 11, cursor: "pointer",
    fontWeight: on ? 700 : 400, background: on ? "rgba(0,0,0,0.06)" : "transparent", color: on ? textP : textS,
  });
  // S/M/B — only where the recipe actually defines more than one size.
  const sizeControls = (c, ci, pat) => patHasSizes(pat) ? (
    <span style={{ display: "flex", alignItems: "center", gap: 1, flexShrink: 0 }} title="Recipe size">
      {["S", "M", "B"].map((z) => (
        <button key={z} onClick={() => setComp(ci, { size: z })} style={sizeBtn((c.size || elSize || "B").toUpperCase() === z)}>{z}</button>
      ))}
    </span>
  ) : null;
  // Ratio ⇄ % plus a manual box — the same pair the element card carries.
  const ratioControls = (c, ci, placeholderPct) => (
    <span style={{ display: "flex", alignItems: "center", gap: 3, flexShrink: 0 }}>
      🌸
      <button onClick={() => setComp(ci, { realPct: typeof c.realPct === "number" ? undefined : 100 })}
        title={typeof c.realPct === "number" ? "Priced at " + c.realPct + "% of the recipe's Studio rate — tap to go back to this sub-category's default ratio" : "Using this sub-category's default real/artificial ratio — tap to price at 100% of the recipe's Studio rate"}
        style={floralPill(typeof c.realPct === "number")}>{typeof c.realPct === "number" ? `${c.realPct}%` : "Ratio"}</button>
      <input type="number" min="0" max="100" value={c.realPct ?? ""} placeholder={String(placeholderPct)}
        onChange={(e) => { const v = e.target.value; setComp(ci, { realPct: v === "" ? undefined : Math.max(0, Math.min(100, parseFloat(v) || 0)) }); }}
        title="Manually set the exact % real — overrides Ratio/100%"
        style={{ width: 42, padding: "2px 6px", borderRadius: 6, border: `1px solid ${border}`, background: cardBg, color: textP, fontSize: 11, textAlign: "center" }} />
    </span>
  );
  const resetKit = () => { setConfirmReset(false); onChange(undefined); };
  // Real buttons, big enough to tap on a tablet (they were 15x21px spans, with the remove x a few px from +).
  const kitStepBtn = { width: 28, height: 28, display: "inline-flex", alignItems: "center", justifyContent: "center", border: `1px solid ${border}`, borderRadius: 6, background: cardBg, color: textS, fontSize: 15, lineHeight: 1, cursor: "pointer", padding: 0, userSelect: "none", touchAction: "manipulation" };
  const kitRemoveBtn = { ...kitStepBtn, color: "#EF4444", border: "1px solid rgba(239,68,68,0.35)" };
  return (
    <div style={{ marginTop: 5, marginBottom: 4, marginLeft: 10, padding: "6px 8px", borderRadius: 7, borderLeft: "2px solid rgba(99,102,241,0.45)", background: isDark ? "rgba(99,102,241,0.06)" : "rgba(99,102,241,0.05)", border: `1px solid rgba(99,102,241,0.25)` }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 4 }}>
        <span style={{ fontSize: 11.5, fontWeight: 700, color: indigo, letterSpacing: 0.3, display: "inline-flex", alignItems: "center", gap: 6 }}><IconBox size={12}/>Kit — includes:{isEdited && (pickedKit
          ? <span style={{ marginLeft: 5 }}>· {pickedKit.label}</span>
          : <span style={{ color: "#F59E0B", marginLeft: 5 }}>· edited</span>)}</span>
        {isEdited && (confirmReset
          ? <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: textS }}>
              Undo all kit edits?
              <button type="button" onClick={resetKit} style={{ fontSize: 11, fontWeight: 700, color: "#fff", background: "#EF4444", border: "none", borderRadius: 6, padding: "5px 10px", cursor: "pointer" }}>Reset</button>
              <button type="button" onClick={() => setConfirmReset(false)} style={{ fontSize: 11, color: textS, background: "transparent", border: `1px solid ${border}`, borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>Keep</button>
            </span>
          : <button type="button" onClick={() => setConfirmReset(true)} style={{ fontSize: 11, color: textS, cursor: "pointer", textDecoration: "underline", background: "none", border: "none", padding: "6px 4px" }}>reset to default</button>)}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
        {/* Column header. No qty column: each stepper sits with its item, and its tooltip says
            the figure is per kit. The next figure is × the element's qty. */}
        <div style={{ ...rowGrid, fontSize: 10, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: textS, opacity: 0.75 }}>
          <span/><span/>
          {qtyMultiplier > 1 && <span style={{ textAlign: "right" }}>× Kits</span>}
          <span style={{ textAlign: "right" }}>Amount</span>
          <span/>
        </div>
        {kitBase > 0 && (
          <div style={rowGrid}>
            <span style={{ width: 22, height: 22, borderRadius: 4, background: isDark ? "rgba(99,102,241,0.14)" : "rgba(99,102,241,0.10)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}><IconBox size={12}/></span>
            <span style={{ color: textP, fontWeight: 600, gridColumn: "2 / -3", minWidth: 0, whiteSpace: "normal", overflowWrap: "break-word" }}>{item.name}</span>
            <span style={{ color: textS, whiteSpace: "nowrap", opacity: 0.85, textAlign: "right" }} title="the kit/console's own charge (× its sub-category multiplier), on top of the add-on items"><b style={{ color: indigo }}>₹{Math.round(kitBaseMarked * scale).toLocaleString("en-IN")}</b></span>
          </div>
        )}
        {comps.map((c, ci) => {
          if (c.patternId) {
            // patternLookup is live-only (owner decision, 2026-11-12: a deleted flower pattern is
            // gone everywhere) — a recipe add-on since deleted from the Flower Patterns library
            // renders below as "(recipe missing)" at ₹0, same as any other unresolvable patternId.
            // patDeleted/the "⚠ deleted" chip are now permanently unreachable (patternLookup never
            // returns a catalogueDeleted-flagged pattern), kept rather than stripped out since the
            // inventory-item side just below still does use its own deleted-catalogue fallback.
            const pat = patternLookup(c.patternId);
            const patDeleted = !!pat?.catalogueDeleted;
            const patQty = Number(c.qty) || 0;
            const sizeOpts = pat?.sizes ? Object.keys(pat.sizes) : [];
            const hasSizes = sizeOpts.length > 1;
            const szLabel = (sk) => sk === "small" ? "S" : (sk === "big" || sk === "large") ? "B" : "M";
            return (
              <div key={ci} style={rowGrid}>
                <span style={{ width: 22, height: 22, borderRadius: 4, background: isDark ? "rgba(236,72,153,0.12)" : "rgba(236,72,153,0.08)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}>🌸</span>
                <div style={kitMidCol}>
                <div style={kitTopLine}>
                <span style={{ color: pat ? textP : "#EF4444", fontWeight: 600, flex: "1 1 0", minWidth: 96, whiteSpace: "normal", overflowWrap: "break-word" }}>{pat ? pat.name : `⚠ ${c.patternId} (recipe missing)`}</span>
                {patDeleted && <span title={catalogueDeletedTitle({ self: true, kind: "recipe", name: pat.name, deletedAt: pat.catalogueDeletedAt, parts: [] })} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 3, fontWeight: 700, whiteSpace: "nowrap", background: "rgba(239,68,68,0.15)", color: "#EF4444" }}>⚠ deleted</span>}
                <div style={kitCtrlGroup}>
                <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }} title="per kit">
                  <button type="button" onClick={() => setComps(comps.map((x, i) => i === ci ? { ...x, qty: Math.max(0, patQty - 1) } : x))} aria-label={"One less per kit"} style={kitStepBtn}>−</button>
                  <span style={{ color: textP, minWidth: 20, textAlign: "center" }}>{round2(patQty)}{studioUnitLabel(pat?.unit)}</span>
                  <button type="button" onClick={() => setComps(comps.map((x, i) => i === ci ? { ...x, qty: patQty + 1 } : x))} aria-label={"One more per kit"} style={kitStepBtn}>+</button>
                </div>
                {repeatSpacer}
                </div>
                </div>
                {(pat || patHasSizes(pat)) && <div style={kitSubLine}>{sizeControls(c, ci, pat)}{pat && ratioControls(c, ci, recipeModeDefault(pat, pat?.sub))}</div>}
                </div>
                {qtyMultiplier > 1 && (
                  <span style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "flex-end", fontSize: 11.5, color: textS, whiteSpace: "nowrap" }}>
                    × {round2(qtyMultiplier)} =
                    <TotalQtyInput qtyMultiplier={qtyMultiplier} computedTotal={round2(patQty * qtyMultiplier)}
                      onCommit={(v) => setComp(ci, { qty: v / qtyMultiplier })}
                      border={border} cardBg={cardBg} textP={textP} />
                  </span>
                )}
                {(() => { const rr = recipeRateFor(pat, pat?.sub, c); return <span style={{ color: textS, whiteSpace: "nowrap", opacity: 0.85, textAlign: "right" }} title="recipe Studio rate (all-in)"><b style={{ color: "#EC4899" }}>🌸 ₹{Math.round(rr * patQty * scale).toLocaleString("en-IN")}</b></span>; })()}
                <button type="button" onClick={() => setComps(comps.filter((_, i) => i !== ci))} aria-label="Remove component" title="Remove component" style={kitRemoveBtn}>×</button>
              </div>
            );
          }
          // Live first; when the live list misses, try the deleted-catalogue snapshot (migration
          // 059) before concluding "not in IMS" — a since-deleted part still shows its real
          // last-known name/rate, flagged with a small "⚠ deleted" chip, instead of the generic
          // "{itemId} not in IMS" ₹0 placeholder.
          const liveCItem = (imsInventory || []).find(i => i.id === c.itemId);
          const cItem = liveCItem || (deletedCatalogue ? deletedCatalogue.inventoryById.get(c.itemId) : null) || null;
          const cItemDeleted = !liveCItem && !!cItem;
          const cItemIsKit = cItem && Array.isArray(cItem.subItems) && cItem.subItems.length > 0;
          const qtyEach = Number(c.qty) || 0;
          const cSrc = cItem?.img || cItem?.photoUrls?.[0];
          const cFloral = cItem ? compFloralInfo(cItem, c) : null;
          // Floral-matched component prices via the recipe blend (real/artificial ratio); everything
          // else keeps the plain rental × own sub-cat multiplier, honoring this instance's sub-kit edits.
          const cRate = cFloral ? cFloral.blendedUnit : (cItem ? priceForInvItem(cItem, _factorMap, invForPricing, Array.isArray(c.subOverrides) ? c.subOverrides : undefined) : 0);
          return (
            <Fragment key={ci}>
              <div style={rowGrid}>
                <div style={{ position: "relative", flexShrink: 0 }}
                  onMouseEnter={(e) => {
                    if (!cSrc) return;
                    const r = e.currentTarget.getBoundingClientRect();
                    const POP = 164;
                    const openUp = window.innerHeight - r.bottom < POP + 8 && r.top > POP + 8;
                    setHoverImg({ idx: ci, openUp, top: openUp ? undefined : r.bottom + 4, bottom: openUp ? window.innerHeight - r.top + 4 : undefined, left: Math.min(r.left, window.innerWidth - 168) });
                  }}
                  onMouseLeave={() => setHoverImg(null)}>
                  {cSrc ? <img src={thumbUrl(cSrc, 22)} decoding="async" alt="" style={{ width: 22, height: 22, borderRadius: 4, objectFit: "cover", cursor: "zoom-in" }} /> : <span style={{ width: 22, height: 22, borderRadius: 4, background: isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12 }}><IconBox size={11}/></span>}
                  {/* Portal to <body> — this editor renders inside Build's .el-row card, whose
                      :hover state applies a CSS transform to lift the row. A transformed ancestor
                      hijacks position:fixed descendants (they position relative to IT, not the
                      viewport), so without the portal this popup silently renders in the wrong
                      place — hovering never visibly showed anything. */}
                  {hoverImg?.idx === ci && cSrc && createPortal(
                    <div style={{ position: "fixed", top: hoverImg.top, bottom: hoverImg.bottom, left: hoverImg.left, zIndex: 10000, width: 160, height: 160, borderRadius: 8, overflow: "hidden", border: `2px solid ${border}`, boxShadow: "0 8px 24px rgba(0,0,0,0.4)", pointerEvents: "none" }}>
                      <img src={thumbUrl(cSrc, 160)} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    </div>,
                    document.body
                  )}
                </div>
                <div style={kitMidCol}>
                <div style={kitTopLine}>
                <span style={{ color: cItem ? textP : "#EF4444", fontWeight: 600, flex: "1 1 0", minWidth: 96, whiteSpace: "normal", overflowWrap: "break-word", display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap" }}>
                  <span style={{ whiteSpace: "normal", overflowWrap: "break-word" }}>{cItem ? cItem.name : `⚠ ${c.itemId} not in IMS`}</span>
                  {cItemDeleted && <span title={catalogueDeletedTitle({ self: true, kind: "inventory", name: cItem.name, deletedAt: cItem.catalogueDeletedAt, parts: [] }, { rateText: cRate > 0 ? `₹${Math.round(cRate).toLocaleString("en-IN")}` : undefined })} style={{ fontSize: 10, padding: "1px 6px", borderRadius: 3, fontWeight: 700, whiteSpace: "nowrap", background: "rgba(239,68,68,0.15)", color: "#EF4444" }}>⚠ deleted</span>}
                  {/* This part short on the event date (shortParts - Build's kitPartShorts for the whole kit row, so the
                      figure is the row's total for the part, across every kit of the row). Red when production can't cover it. */}
                  {(() => {
                    const sp = cItem && Array.isArray(shortParts) ? shortParts.find((p) => p.id === cItem.id) : null;
                    if (!sp) return null;
                    return <span title={`${sp.short} of ${sp.need} not free for this date${sp.canMake ? " - production can make the rest" : " - can't be made, swap it with the box icon"}`}
                      style={{ fontSize: 10, padding: "1px 6px", borderRadius: 3, fontWeight: 700, whiteSpace: "nowrap",
                        background: sp.canMake ? "rgba(245,158,11,0.15)" : "rgba(239,68,68,0.15)", color: sp.canMake ? "#B45309" : "#EF4444" }}>⚠ {sp.short} short</span>;
                  })()}
                  {cItemIsKit && <span style={{ color: indigo, fontWeight: 700, display: "flex" }}><IconBox size={11}/></span>}
                  {cItem && onCheckChoices && itemTakesChoices(cItem) && (
                    // An overlay or a cushion cover inside the kit: the stock icon names up to three designs in order of preference (Planning decides which one is used),
                    // exactly as it does on an element of its own.
                    <span onClick={() => onCheckChoices(cItem, c, (picks) => setComps(comps.map((x, i) => (i === ci ? applyPartChoicePicks(x, picks) : x))), { need: round2(qtyEach * qtyMultiplier) })}
                      title={`Check what is free and name ${ELEMENT_PREF_MAX} designs for this part in order of preference - Planning decides which one is used`} style={{ cursor: "pointer", fontSize: 12, opacity: 0.5, padding: "0 1px", lineHeight: 1 }}><IconBox size={12}/></span>
                  )}
                  {cItem && onCheckAvailability && !(onCheckChoices && itemTakesChoices(cItem)) && (
                    <span onClick={() => onCheckAvailability(cItem, (picked) => { if (picked) setComps(comps.map((x, i) => i === ci ? { ...x, itemId: picked.id } : x)); }, {
                        splitQty: qtyEach,
                        // The real total this component needs across every kit in this row — qtyEach
                        // above is deliberately its PER-KIT qty (Split divides THAT, writing each
                        // result back as a new row's own per-kit qty), so it understates what the
                        // picker should actually compare a candidate's free stock against (regression
                        // review, 2026-11-15: a candidate with less than the full per-kit × kit-count
                        // free read as green here even when Build's own kitPartShortfalls would flag
                        // it short the moment it was picked).
                        need: round2(qtyEach * qtyMultiplier),
                        // Replaces THIS ONE component row with one row per picked item — the split's
                        // own overrides (realPct/subOverrides/size) don't carry over to the new rows,
                        // same as a fresh top-level split: each is a genuinely different item, so
                        // there's nothing to inherit.
                        onSplit: (alloc) => setComps([...comps.slice(0, ci), ...alloc.map(a => ({ itemId: a.imsId, qty: a.qty })), ...comps.slice(ci + 1)]),
                      })}
                      title="Check stock availability & swap/split this component" style={{ cursor: "pointer", fontSize: 12, opacity: 0.5, padding: "0 1px", lineHeight: 1 }}><IconBox size={12}/></span>
                  )}
                </span>
                <div style={kitCtrlGroup}>
                <div style={{ display: "flex", alignItems: "center", gap: 2, flexShrink: 0 }} title="per kit">
                  <button type="button" onClick={() => setComps(comps.map((x, i) => i === ci ? { ...x, qty: Math.max(0, qtyEach - 1) } : x))} aria-label={"One less per kit"} style={kitStepBtn}>−</button>
                  <span style={{ color: textP, minWidth: 20, textAlign: "center" }}>×{round2(qtyEach)}</span>
                  <button type="button" onClick={() => setComps(comps.map((x, i) => i === ci ? { ...x, qty: qtyEach + 1 } : x))} aria-label={"One more per kit"} style={kitStepBtn}>+</button>
                </div>
                {cItem && onTogglePartRepeat && (() => {
                  // This part's own Repeat / Fresh (owner ask 2026-12-18): with no entry it follows the kit; a tap sets it the other way,
                  // a second tap hands it back to the kit.
                  const own = partRepeat && typeof partRepeat[c.itemId] === "boolean" ? partRepeat[c.itemId] : undefined;
                  const rep = typeof own === "boolean" ? own : !!kitRepeat;
                  const manual = typeof own === "boolean";
                  const label = rep ? "Repeat (discounted, already at the venue)" : "Fresh (full price, loaded new)";
                  return (
                    <button type="button" onClick={() => onTogglePartRepeat(c.itemId)} aria-pressed={rep}
                      aria-label={`${cItem.name}: ${rep ? "Repeat" : "Fresh"}`}
                      title={partRepeatMuted ? `No effect while the kit is FOC - ${label}` : manual
                        ? `Set for just this part: ${label}. Tap to follow the kit again (${kitRepeat ? "Repeat" : "Fresh"}).`
                        : `Following the kit: ${label}. Tap to set this part ${rep ? "Fresh" : "Repeat"} on its own.`}
                      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", width: 24, height: 24, borderRadius: 6, flexShrink: 0, cursor: "pointer", padding: 0,
                        color: rep ? "#059669" : textS, background: rep ? "#05966918" : "transparent",
                        border: manual ? `1px solid ${rep ? "#059669" : textS}88` : "1px solid transparent",
                        opacity: partRepeatMuted ? 0.3 : (manual ? 1 : 0.55) }}>
                      {rep ? <IconRepeat size={12}/> : <IconSparkle size={12}/>}
                    </button>
                  );
                })()}
                {!cItem && repeatSpacer}
                </div>
                </div>
                {cFloral && <div style={kitSubLine}>{sizeControls(c, ci, cFloral.pattern)}{ratioControls(c, ci, cFloral.modeDefault)}</div>}
                </div>
                {qtyMultiplier > 1 && (
                  <span style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "flex-end", fontSize: 11.5, color: textS, whiteSpace: "nowrap" }}>
                    × {round2(qtyMultiplier)} =
                    <TotalQtyInput qtyMultiplier={qtyMultiplier} computedTotal={round2(qtyEach * qtyMultiplier)}
                      onCommit={(v) => setComp(ci, { qty: v / qtyMultiplier })}
                      border={border} cardBg={cardBg} textP={textP} />
                  </span>
                )}
                {cItem ? (() => { const marked = Math.round(cRate * scale); return <span style={{ color: textS, whiteSpace: "nowrap", opacity: 0.85, textAlign: "right" }} title="client price (rental + margin, all-in)"><b style={{ color: indigo }}>₹{Math.round(marked * qtyEach).toLocaleString("en-IN")}</b></span>; })() : <span/>}
                <button type="button" onClick={() => setComps(comps.filter((_, i) => i !== ci))} aria-label="Remove component" title="Remove component" style={kitRemoveBtn}>×</button>
              </div>
              {/* The part's named designs, in order - the 1st is the one priced and held. Tapping them reopens the picker. */}
              {cItem && onCheckChoices && partChoices(c).length >= 2 && (
                <div role="button" tabIndex={0} onClick={() => onCheckChoices(cItem, c, (picks) => setComps(comps.map((x, i) => (i === ci ? applyPartChoicePicks(x, picks) : x))), { need: round2(qtyEach * qtyMultiplier) })}
                  title="Choices in order - Planning decides which one is used. Tap to change." style={{ display: "flex", flexDirection: "column", gap: 3, margin: "2px 0 4px 28px", cursor: "pointer" }}>
                  {partChoices(c).length < ELEMENT_PREF_MAX && <span style={{ fontSize: 10.5, fontWeight: 600, color: "#EF4444" }}>● {partChoices(c).length} of {ELEMENT_PREF_MAX} picked — pick all {ELEMENT_PREF_MAX}</span>}
                  {partChoices(c).map((ch, i) => {
                    const it = (imsInventory || []).find((x) => x.id === ch.id);
                    const ph = it ? (it.img || (Array.isArray(it.photoUrls) && it.photoUrls[0]) || "") : "";
                    return (
                      <span key={ch.id} title={`${ELEMENT_PREF_LABELS[i]}: ${ch.name}`} style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0, fontSize: 11.5, padding: "3px 8px", borderRadius: 7, border: `1px solid ${i === 0 ? "#059669" : border}`, background: i === 0 ? "rgba(5,150,105,0.07)" : "transparent", color: i === 0 ? "#059669" : textP, fontWeight: i === 0 ? 700 : 500 }}>
                        <b style={{ flexShrink: 0, width: 16, height: 16, borderRadius: 8, background: i === 0 ? "#059669" : "rgba(0,0,0,0.08)", color: i === 0 ? "#fff" : textS, fontSize: 10, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{i + 1}</b>
                        {ph ? <img src={thumbUrl(ph, 48)} loading="lazy" decoding="async" alt="" style={{ width: 24, height: 24, borderRadius: 5, objectFit: "cover", flexShrink: 0 }} /> : null}
                        <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.3 }}>{ch.name}</span>
                      </span>
                    );
                  })}
                </div>
              )}
              {/* An overlay / cushion cover part with no alternative designs named: no preference yet - in red; tapping it opens the same picker. */}
              {cItem && onCheckChoices && itemTakesChoices(cItem) && partChoices(c).length < 2 && (
                <div style={{ margin: "2px 0 4px 28px" }}>
                  <span role="button" tabIndex={0} onClick={() => onCheckChoices(cItem, c, (picks) => setComps(comps.map((x, i) => (i === ci ? applyPartChoicePicks(x, picks) : x))), { need: round2(qtyEach * qtyMultiplier) })}
                    title={`No alternative designs named - tap to pick ${ELEMENT_PREF_MAX} in order of preference. Planning decides which one is used.`}
                    style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11, fontWeight: 700, color: "#EF4444", background: "rgba(239,68,68,0.08)", border: "1px solid rgba(239,68,68,0.35)", borderRadius: 6, padding: "2px 8px", cursor: "pointer" }}>● Not selected preference</span>
                </div>
              )}
              {/* Kit-inside-a-kit → fully editable, PER THIS PARENT INSTANCE. Edits are stored in this
                  component's `subOverrides`, so the master sub-kit and every other kit/photo using it
                  stay untouched. Recursively renders this same editor for the nested kit.
                  qtyMultiplier carries through as qtyEach × this level's own qtyMultiplier — how
                  many of THIS nested kit actually exist (its own per-parent-kit count, scaled by
                  however many of the parent kit there are) — not a hardcoded 1. That hardcoded 1 was
                  the bug: bumping this kit's own qty stepper above never updated the "× Kits"/total
                  columns shown for ITS OWN components, because the nested editor had no way to know
                  more than one of it now existed. Compounds correctly through any further nesting
                  depth since each level multiplies the one above it. */}
              {cItemIsKit && (
                <div style={{ marginLeft: 20, paddingLeft: 6, borderLeft: `2px solid rgba(99,102,241,0.25)` }}>
                  <KitComponentsEditor
                    item={cItem}
                    overrides={Array.isArray(c.subOverrides) ? c.subOverrides : undefined}
                    onChange={(nextSub) => setComps(comps.map((x, i) => {
                      if (i !== ci) return x;
                      if (nextSub === undefined) { const { subOverrides, ...rest } = x; return rest; } // reset → back to master sub-kit
                      return { ...x, subOverrides: nextSub };
                    }))}
                    imsInventory={imsInventory}
                    flowerPatterns={flowerPatterns}
                    deletedCatalogue={deletedCatalogue}
                    qtyMultiplier={qtyEach * qtyMultiplier}
                    onCheckAvailability={onCheckAvailability}
                    shortParts={shortParts}
                    onCheckChoices={onCheckChoices && ((ci, pt, save, o) => onCheckChoices(ci, pt, save, { ...(o || {}), nested: true }))}
                    rcSubcatFactors={rcSubcatFactors}
                    rcFactorByKey={rcFactorByKey}
                    mandiCatalogue={mandiCatalogue}
                    studioMarkup={studioMarkup}
                    elSize={elSize} floralRatio={floralRatio} rcFloralModeByKey={rcFloralModeByKey} floralSettings={floralSettings}
                    textP={textP} textS={textS} border={border} cardBg={cardBg} accent={accent} isDark={isDark} fmt={fmt}
                  />
                </div>
              )}
            </Fragment>
          );
        })}
        {subCatRecipe > 0 && subCatPattern && (
          <div style={rowGrid}>
            <span style={{ width: 22, height: 22, borderRadius: 4, background: isDark ? "rgba(236,72,153,0.12)" : "rgba(236,72,153,0.08)", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 12, flexShrink: 0 }}>🌸</span>
            <span style={{ color: textP, fontWeight: 600, gridColumn: "2 / -3", minWidth: 0, whiteSpace: "normal", overflowWrap: "break-word" }}>{subCatPattern.name} <span style={{ color: "#EC4899", fontSize: 11, fontStyle: "italic" }}>· recipe (this kit's sub-category)</span></span>
            <span style={{ color: textS, whiteSpace: "nowrap", opacity: 0.85, textAlign: "right" }} title="recipe Studio rate (all-in)"><b style={{ color: "#EC4899" }}>🌸 ₹{Math.round(subCatRecipe * scale).toLocaleString("en-IN")}</b></span>
          </div>
        )}
      </div>
      <div ref={addBoxRef} style={{ marginTop: 4, position: "relative" }}>
        <input value={addSearch} onChange={(e) => setAddSearch(e.target.value)} placeholder="Search by name or sub-category to add…"
          style={{ width: "100%", fontSize: 11, padding: "3px 7px", borderRadius: 6, border: `1px solid ${border}`, background: "transparent", color: textP }} />
        {addSearch.trim() && (() => {
          const tokens = addSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
          const matches = (imsInventory || []).filter((x) => x.id !== item.id && !comps.some((c) => c.itemId === x.id) && !isHiddenSubcat(x, rcSubcatFactors) && tokens.every((t) => (x.name + " " + (x.subCat || x.subcategory || "") + " " + (x.cat || x.category || "")).toLowerCase().includes(t))).slice(0, 40);
          // Flower recipes (patterns) are addable to a kit too — add them to the same results so the box
          // searches BOTH physical items and recipes. Picked → a {patternId, qty} component (priced as a recipe).
          const patMatches = (flowerPatterns || []).filter((p) => p && p.id && p.name && !comps.some((c) => c.patternId === p.id) && tokens.every((t) => (p.name + " " + (p.sub || "")).toLowerCase().includes(t))).slice(0, 20);
          return (
            <div style={{ position: "absolute", zIndex: 50, ...(addDrop.up ? { bottom: "100%", marginBottom: 2 } : { top: "100%", marginTop: 2 }), left: 0, right: 0, background: cardBg, border: `1px solid ${border}`, borderRadius: 8, maxHeight: addDrop.max, overflowY: "auto", boxShadow: "0 8px 24px rgba(0,0,0,0.35)" }}>
              {matches.length === 0 && patMatches.length === 0 && <div style={{ padding: "6px 8px", fontSize: 11.5, color: textS }}>No matches</div>}
              {matches.map((x) => {
                const src = x.img || x.photoUrls?.[0];
                const remaining = dealAwareness?.getRemaining ? dealAwareness.getRemaining(x.id) : null;
                const isBlocked = remaining != null && remaining <= 0;
                return (
                  <div key={x.id} onClick={() => { if (isBlocked) return; setComps(comps.some((c) => c.itemId === x.id) ? comps : [...comps, { itemId: x.id, qty: 1 }]); setAddSearch(""); }}
                    style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", cursor: isBlocked ? "not-allowed" : "pointer", borderBottom: `1px solid ${border}`, opacity: isBlocked ? 0.45 : 1 }}>
                    <ItemHoverThumb src={src} size={22} rounded={4} name={x.name} sub={(x.subCat || x.subcategory) ? (x.subCat || x.subcategory) + " › " + (x.cat || x.category || "") : (x.cat || x.category || "")} dims={itemDimsText(x)} border={border} cardBg={cardBg} textP={textP} textS={textS} emptyBg={isDark ? "rgba(255,255,255,0.06)" : "rgba(0,0,0,0.05)"} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 12, color: textP, display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.name}</span>
                        {isBlocked && <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 3, background: "rgba(239,68,68,0.15)", color: "#EF4444", fontWeight: 700, flexShrink: 0 }}>fully used in this event</span>}
                        {!isBlocked && remaining != null && <span style={{ fontSize: 10, padding: "2px 6px", borderRadius: 3, background: "rgba(245,158,11,0.15)", color: "#F59E0B", fontWeight: 700, flexShrink: 0 }}>{remaining} left for this event</span>}
                      </div>
                      <div style={{ fontSize: 11, color: textS }}>{(x.subCat || x.subcategory) ? (x.subCat || x.subcategory) + " › " : ""}{x.cat || x.category || ""}{itemDimsText(x) ? ` · ${itemDimsText(x)}` : ""}</div>
                    </div>
                  </div>
                );
              })}
              {patMatches.map((p) => (
                <div key={"pat-" + p.id} onClick={() => { setComps([...comps, { patternId: p.id, qty: 1 }]); setAddSearch(""); }}
                  style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", cursor: "pointer", borderBottom: `1px solid ${border}` }}>
                  <div style={{ width: 22, height: 22, borderRadius: 4, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(236,72,153,0.15)", flexShrink: 0, fontSize: 12.5 }}>🌸</div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12, color: textP, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.name}</div>
                    <div style={{ fontSize: 11, color: "#EC4899" }}>flower recipe{p.sub ? ` · ${p.sub}` : ""} — no rental, priced separately</div>
                  </div>
                </div>
              ))}
            </div>
          );
        })()}
      </div>
      {(() => {
        // Scaled once here rather than re-deriving inline three times — see `scale`'s own comment
        // above for why this makes the footer (and every row above it) reconcile exactly to the
        // kit's real, fully-adjusted billed rate instead of a raw, discount-blind sum.
        const itemsDisp = Math.round(itemsMarked * scale);
        const kitBaseDisp = Math.round(kitBaseMarked * scale);
        const flowerDisp = Math.round(flowerTotal * scale);
        const partsDisp = Math.round(partsTotal * scale);
        return (
          <div style={{ marginTop: 5, paddingTop: 5, borderTop: `1px solid rgba(99,102,241,0.2)`, display: "flex", justifyContent: "space-between", fontSize: 11.5 }}>
            <span style={{ color: textS }}>Kit total = addon ₹{itemsDisp.toLocaleString("en-IN")}{kitBaseDisp > 0 ? ` + main ₹${kitBaseDisp.toLocaleString("en-IN")}` : ""}{flowerDisp > 0 ? ` + recipe ₹${flowerDisp.toLocaleString("en-IN")}` : ""} = ₹{partsDisp.toLocaleString("en-IN")}{qtyMultiplier > 1 ? ` × ${qtyMultiplier}` : ""}</span>
            <span style={{ color: indigo, fontWeight: 700 }}>{fmt ? fmt(Math.round(partsDisp * qtyMultiplier)) : `₹${Math.round(partsDisp * qtyMultiplier).toLocaleString("en-IN")}`}</span>
          </div>
        );
      })()}
    </div>
  );
}
