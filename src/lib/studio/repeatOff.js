// ── A ♻ REPEAT WITH NOTHING STANDING BEFORE IT IS PRICED AS FRESH ──
// Owner report 2026-12-17 (PANKAJ MALHAN, Emerald Green 18 Dec): a zone marked Repeat on a function with no setup at its venue
// just before it (no earlier function of the deal there, no other event there the same or previous day - lib/repeatGuard) still
// billed the 25% Repeat discount and skipped crew / trucks, while IMS loads every piece of it new ("REPEAT · LOADED").
// These copies switch Repeat off for PRICING only - the saved build keeps what the salesperson chose, so a Repeat that becomes
// backed later (another event booked there the day before) prices as Repeat again without anyone re-ticking it.

const offCache = new WeakMap();

// A truss row's own Repeat buttons (pricing.js maskingRepeatOn / fabricPartRepeatOn): masking, Liza, velvet curtain.
const PART_REP_KEYS = ["mkRep", "fabLizaRep", "fabCurtainRep"];
const partRepOff = (row) => {
  if (!row || typeof row !== "object" || !PART_REP_KEYS.some((k) => row[k] === true)) return row;
  const out = { ...row };
  PART_REP_KEYS.forEach((k) => { if (out[k] === true) out[k] = false; });
  return out;
};

// The zone config with every Repeat flag off: the zone toggle, each category chip, and each truss row's masking / fabric
// Repeat buttons (the zone's own and every extraTrussRows entry). Same object back when nothing is on.
export function repeatOffZc(zc) {
  if (!zc || typeof zc !== "object") return zc;
  const cats = zc.repeatCats && typeof zc.repeatCats === "object" ? zc.repeatCats : null;
  const anyCat = cats ? Object.values(cats).some((v) => v === true) : false;
  const rows = Array.isArray(zc.extraTrussRows) ? zc.extraTrussRows : null;
  const rowsOff = rows ? rows.map(partRepOff) : null;
  const rowsChanged = rows ? rowsOff.some((r, i) => r !== rows[i]) : false;
  const selfOff = partRepOff(zc);
  if (!zc.repeat && !anyCat && !rowsChanged && selfOff === zc) return zc;
  const out = { ...selfOff, repeat: false };
  if (cats) out.repeatCats = Object.fromEntries(Object.keys(cats).map((k) => [k, false]));
  if (rowsChanged) out.extraTrussRows = rowsOff;
  return out;
}

// A kit part set ♻ Repeat on its own (el.kitPartRepeat).
const partRepeatOn = (el) => !!(el && el.kitPartRepeat && typeof el.kitPartRepeat === "object" && Object.values(el.kitPartRepeat).some((v) => v === true));

// An element whose own chip (or one of its kit parts' own chips) says Repeat, read as Fresh. Same object back otherwise.
// A part's Repeat is removed, not turned to Fresh: the zone and the kit are Fresh here anyway, and a part left marked "Fresh"
// would stay Fresh (billed full, loaded) inside the kit when the zone is set to Repeat again later, without anyone choosing that.
export function repeatOffEl(el) {
  const own = !!el && el.repeatOverride === true;
  const parts = partRepeatOn(el);
  if (!own && !parts) return el;
  const out = { ...el };
  if (own) out.repeatOverride = false;
  if (parts) {
    const kept = Object.fromEntries(Object.entries(el.kitPartRepeat).filter(([, v]) => v !== true));
    if (Object.keys(kept).length) out.kitPartRepeat = kept; else delete out.kitPartRepeat;
  }
  return out;
}

// A whole function snapshot (collectAllFunctionData's shape) with Repeat off everywhere. Cached per snapshot, so callers that
// cache by object identity (calcFunctionCost) keep hitting their cache.
export function repeatOffFn(fnData) {
  if (!fnData || typeof fnData !== "object") return fnData;
  const hit = offCache.get(fnData);
  if (hit) return hit;
  const zc = fnData.zoneConfig || {};
  const ze = fnData.zoneElements || {};
  let changed = false;
  const zoneConfig = {};
  Object.entries(zc).forEach(([k, v]) => { const n = repeatOffZc(v); if (n !== v) changed = true; zoneConfig[k] = n; });
  const zoneElements = {};
  Object.entries(ze).forEach(([k, els]) => {
    if (!Array.isArray(els)) { zoneElements[k] = els; return; }
    const n = els.map(repeatOffEl);
    if (n.some((e, i) => e !== els[i])) { changed = true; zoneElements[k] = n; } else zoneElements[k] = els;
  });
  const out = changed ? { ...fnData, zoneConfig, zoneElements } : fnData;
  offCache.set(fnData, out);
  return out;
}

// Whether anything on this zone (toggle, a chip, an element's own chip or a kit part's) is set to Repeat.
export function zoneHasRepeat(zc, els) {
  if (repeatOffZc(zc) !== zc) return true;
  return Array.isArray(els) && els.some((e) => e && (e.repeatOverride === true || partRepeatOn(e)));
}
