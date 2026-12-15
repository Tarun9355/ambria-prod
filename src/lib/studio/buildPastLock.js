// ═══ Build is view-only once a function is over ═══ (owner ask 2026-12-15: "restrict build page editing once the event is over,
// event hone ke baad kuch edit na ho build pe, manpower pe sirf")
// On a booked deal, a function whose date has passed (lib/studio/pastFunctionLock isPastFunction - the event day itself is still
// open) can no longer be changed from Build: no item added, removed or re-counted, no zone, size, fabric, photo, note, palette or
// price change. The crew plan still can - Deal Check → Manpower is its own screen and is not touched by this.
// (This replaces the 2026-11-17 rule "items can be added, never removed" for that function.)
//
// How: every ctx function Build changes the deal through is swapped for one that does nothing (and says why) - so a button,
// a picker, a menu or a modal Build opens all hit the same wall, whichever path they take. The input boxes are also greyed and
// typing into them is stopped (StudioBuild), so nothing looks editable.

/** The ctx functions that change the deal from Build. UI-only ones (search text, open/close, gallery, step) stay live. */
export const BUILD_LOCKED_KEYS = [
  // the build itself
  "setZoneElements", "setZoneConfig", "setEnabledEls", "toggleEl", "setZoneOrder", "setCustomZones",
  "selectElPhoto", "setElSelectedPhoto", "toggleMultiElPhoto", "setElNotes", "handleZoneUpload", "writeZoneGroup",
  "setFloralRatio", "applyFloralRatio", "setCustomGensets", "setGenset62", "copyBuildsFromClient", "setSourceVideo",
  // the function / deal around it
  "setExtraFunctions", "setClientPalette", "setClientFlowerPalette", "setClientLayoutUrl", "saveClientLedger",
  // Deal Check items edited from Build (custom items, kit parts)
  "setDcCustomItems", "setDcKitEdits", "persistDcKitEditsNow",
  // openers of pickers / modals that write straight into the deal
  "setDcCustomModal", "setPaintPickerTarget", "openAvailModal",
];

/**
 * ctx with every BUILD_LOCKED_KEYS function replaced by a no-op that calls onBlocked(key). The no-op returns a promise
 * resolving to false, so a caller doing `selectElPhoto(...).then(ok => ...)` just sees "not done". Keys ctx does not have
 * are left out (never added as undefined → function).
 */
export function lockBuildCtx(ctx, onBlocked) {
  const out = { ...ctx };
  BUILD_LOCKED_KEYS.forEach((k) => {
    if (typeof ctx?.[k] !== "function") return;
    out[k] = () => { onBlocked?.(k); return Promise.resolve(false); };
  });
  return out;
}

/** Called from a click / key / drop the user made (not an effect tidying data on load) - only then is the note shown. */
export function fromUserAction(ev = typeof window !== "undefined" ? window.event : undefined) {
  return !!ev && /^(click|dblclick|mousedown|mouseup|pointerdown|pointerup|touchend|keydown|keyup|input|change|drop|paste|submit)$/.test(String(ev.type || ""));
}

export const BUILD_PAST_LOCK_NOTE = "This function is over - Build is view-only. Crew can still be changed in Deal Check → Manpower.";
