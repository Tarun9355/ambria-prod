// Pure pricing / truss / fabric / carpet / platform engine (faithful to the
// reference Studio app). VERBATIM copies of the module-scope functions — only
// `export` added (plus cross-file imports). NO React, NO component state.
//
// resolveMandiFlower already lives in the shared IMS flower helpers — import +
// re-export it here so callers can use it from the studio pricing namespace.
import { resolveMandiFlower } from "../ims/flowerHelpers.js";
import { CARPET_OFF, trussRateFor, maskingRateFor, trussBaseArea, carpetLaidDims } from "./taxonomy";
// trussRowCost prices a custom ceiling / masking panel off a real IMS inventory item, so it needs
// the same valuation the rest of the app uses rather than a second opinion on what an item costs.
import { priceForInvItem } from "../ims/helpers.js";
// builtBeamTotal resolves a beam segment's budget target against real stock — see buildTopology
// below for how it's used.
import { builtBeamTotal, PILLAR_BUDGET_FT, resolvePillarHeight, resolveBeamSegment, pillarCountForSpanRaw, materialHasSpanPadding } from "../ims/trussEngine.js";
import { platformAvgRatePerSqft, platformPiecesAndStandFor } from "../ims/platformEngine.js";
import { isTrussFoc, isPlatformFoc } from "./foc.js";
import { withFrontExtension } from "./trussFrontExtension.js";
import { normalizedTrussCounts, TRUSS_MATERIAL_KEYS } from "../ims/fixedVenues.js";
export { resolveMandiFlower, pillarCountForSpanRaw };

// One shared resolver for "is THIS pricing category of a zone repeat-discounted". Build's own
// per-zone ✨Fresh/♻️Repeat toggle (zc.repeat) sets the DEFAULT for every category at once;
// zc.repeatCats then lets each of the four Build chips — Elements, Truss & Masking, Platform,
// Print (the same ids ZONE_SECTIONS/sectionTile in StudioBuild.jsx use) — be independently
// overridden. Everything that costs a repeated part reads it through here — rent, and since RC-30
// crew (freshFnForManpower below), trucks and the florals' mandi quantity too — so a chip and the
// zone toggle always agree. Sparse by design: repeatCats only ever needs to hold the categories that were
// EXPLICITLY flipped away from the zone's own default, so "set the whole zone to Repeat, then turn
// Platform back to Fresh" is just `{ platform: false }` — the other three still track zc.repeat.
export function repeatCatFor(zc, cat) {
  const v = zc?.repeatCats?.[cat];
  return typeof v === "boolean" ? v : !!zc?.repeat;
}

// ── REPEAT REACHES CREW AND TRUCKS, CATEGORY BY CATEGORY (RC-30) ──
// A repeated category is already standing / already on site, so it needs no build labour and no
// truck — not only a lower rent. These used to read zc.repeat alone, so flipping just the Truss &
// Masking chip cut the truss rent but still crewed and trucked the truss. Both go through
// repeatCatFor now, so the zone toggle still means "everything" and each chip can override it.
// Print has no crew type of its own, so it has nothing to drop here — its own Repeat truck waiver
// lives in StudioApp.jsx's truck-calc functions instead (owner correction, 2026-11-13: print's
// transport is waived under Repeat too now, same as everything else).
export const REPEAT_CAT_LABELS = { elements: "Elements", truss: "Truss & Masking", platform: "Platform" };
// The categories of this zone that are on Repeat, in chip order — [] when none.
export function repeatCatsOn(zc) {
  return Object.keys(REPEAT_CAT_LABELS).filter((c) => repeatCatFor(zc, c));
}
// The function as the manpower engines should see it. Crew comes from two places: a zone's elements
// (Flowerists, Electricians, Labours, the tier-2 sub-category types) and its truss config (Truss
// Labour, Fabric Bangali). A zone with both on Repeat is switched off whole, as before; otherwise a
// repeated Elements chip empties that zone's element list and a repeated Truss & Masking chip drops
// its config, so only the repeated part stops being crewed. Platform has no crew type of its own.
// Shared by Deal Check's bottom bar and its Manpower tab, which must agree to the person.
export function freshFnForManpower(fn) {
  const zc = fn?.zoneConfig || {}, en = fn?.enabledEls || {}, ze = fn?.zoneElements || {};
  let nen = null, nze = null, nzc = null;
  Object.keys(en).forEach((zk) => {
    if (!en[zk]) return;
    const els = repeatCatFor(zc[zk], "elements"), truss = repeatCatFor(zc[zk], "truss");
    if (els && truss) { (nen = nen || { ...en })[zk] = false; return; }
    if (els) (nze = nze || { ...ze })[zk] = [];
    if (truss && zc[zk]) { nzc = nzc || { ...zc }; delete nzc[zk]; }
  });
  if (!nen && !nze && !nzc) return fn;
  return { ...fn, ...(nen ? { enabledEls: nen } : {}), ...(nze ? { zoneElements: nze } : {}), ...(nzc ? { zoneConfig: nzc } : {}) };
}

// ═══ AREAS ↔ ZONES SYNC HELPERS ═══
export const AZ_SYNC_SK = "ambria-areas-zones-synced-v1";
// Normalize a label/name for fuzzy matching. "Entry Passage" ≈ "Entry & Passage" both → "entrypassage".
export const normAZ = (s) => (s == null ? "" : String(s)).toLowerCase().replace(/[^a-z0-9]/g, "");
// Find an existing zone that corresponds to an area tag (matches by ID or label).
export const findZoneForArea = (areaName, zoneMeta) => {
  const n = normAZ(areaName); if (!n) return null;
  for (const [zid, zm] of Object.entries(zoneMeta || {})) {
    if (normAZ(zid) === n || normAZ(zm?.label) === n) return zid;
  }
  return null;
};
// Find an existing area tag that corresponds to a zone (matches by ID or label).
export const findAreaForZone = (zid, zm, areasArr) => {
  const zn = normAZ(zid), ln = normAZ(zm?.label);
  return (areasArr || []).find(a => { const an = normAZ(a); return an === zn || an === ln; }) || null;
};
// Generate a unique, URL-safe zone ID from a label. Avoids collisions with existing zones.
export const makeZoneId = (label, existingMeta) => {
  let base = normAZ(label).slice(0, 24) || "zone";
  if (!existingMeta || !existingMeta[base]) return base;
  let i = 2; while (existingMeta[`${base}_${i}`]) i++; return `${base}_${i}`;
};
// Default config for a zone auto-created from an area tag (no structural features).
export const defaultZoneFromArea = (label) => ({
  label: label || "New Zone",
  dimFields: [],
  defaultTruss: null,
  hasPlatform: false,
  hasCarpet: false,
  hasMasking: false,
  icon: "🏷️",
});

// ─── §23 Layer 0 — Truss Config Resolver (Studio side, deterministic) ────────
// Input:  zoneConfig entry { dims:{L,W,H}, trussType?: "u_only"|"half_box"|"full_box"|null }
// Output: { config, source, error?, spanFt?, warning? }
//   config:  "u_only" | "half_box" | "full_box" | null
//   source:  "none" | "invalid" | "auto-3dim" | "sales-pick" | "default-on-forget"
//   error:   set when source === "invalid" — blocks save
//   spanFt:  the floor dim that becomes the beam length (2-dim case only)
//   warning: true when source === "default-on-forget" (Deal Check shows banner)
// Reference: SPEC_MASTER §23.4 + §23.7 Layer 0 pseudo-code.
export const resolveTrussConfig = (zc) => {
  if (!zc) return { config: null, source: "none" };
  // a FOC truss is already standing at the venue: nothing to build, price, crew, truck or reserve (lib/studio/foc.js)
  if (isTrussFoc(zc)) return { config: null, source: "none" };
  const dims = zc.dims || {};
  // Treat 0 / null / undefined / "" as "blank"
  const isFilled = (v) => (typeof v === "number" ? v > 0 : (v != null && String(v).trim() !== "" && parseFloat(v) > 0));
  const L = parseFloat(dims.L) || 0;
  const W = parseFloat(dims.W) || 0;
  const H = parseFloat(dims.H) || 0;
  const hasL = isFilled(dims.L);
  const hasW = isFilled(dims.W);
  const hasH = isFilled(dims.H);

  // CASE 1 — All blank → no truss in zone (silent)
  if (!hasL && !hasW && !hasH) return { config: null, source: "none" };

  // CASE 2 — Height missing but L or W filled → validation error
  if (!hasH && (hasL || hasW)) {
    return { config: null, source: "invalid", error: "Truss Height is required" };
  }

  // CASE 3 — Only Height filled (no L or W) → validation error
  if (hasH && !hasL && !hasW) {
    return { config: null, source: "invalid", error: "Need Length or Width along with Height" };
  }

  // CASE 4 — All 3 filled → auto Full Box
  if (hasH && hasL && hasW) {
    return { config: "full_box", source: "auto-3dim" };
  }

  // CASE 5 — 2-dim truss (H + exactly one of L/W)
  const spanFt = hasL ? L : W;
  if (zc.trussType === "u_only" || zc.trussType === "half_box") {
    return { config: zc.trussType, source: "sales-pick", spanFt };
  }
  // Sales forgot to pick → default to Single U (u_only): a 2-dim zone is a top + 2 sides, the
  // standard/cheapest for 2 dims. Sales can still switch to Half Box.
  return { config: "u_only", source: "default-on-forget", spanFt, warning: true };
};

// ─── §23 Layer 1 — Topology Calculator (Studio side, deterministic) ──────────
// Input:  config + L/W/H + spanFt + optional backDepth + engineering settings
// Output: { pillars[], beams[], method, physicalL, physicalW, joints }
// Each pillar: { id, H }
// Each beam:   { side, lengthFt }
// Reference: SPEC_MASTER §23.7 Layer 1 + §23.4 (Method A vs B).
// 2 corners + N middle pillars when span > maxSpan. Exported (not just a buildTopology-local const)
// so a salesperson-facing hint can show "this needs N pillars" live, off the SAME live maxSpanFt a
// zone's own material actually uses, instead of a hand-maintained guess table that can drift from
// it (see StudioBuild.jsx's padding hint, which used to do exactly that — a hardcoded "sweet spot"
// list assuming a flat 1ft/pillar budget, silently wrong for Full Box's two independent axes and
// for any material whose maxSpanFt/pillarWidthFt isn't the Iron default).
// Pillar count must be based on the TRUE span, not the padded span sales types in (the team's own
// 1ft/pillar mental-math convention) — otherwise a true ~29ft span typed as 31ft could cross
// maxSpan and gain an unwanted extra middle pillar it doesn't actually need (owner decision,
// 2026-11-04). Solved directly for the smallest pillar count N where evenly splitting the budget
// (span − N×PILLAR_BUDGET_FT) across its N−1 gaps still fits within maxSpan per gap:
//   (span − N)/(N−1) ≤ maxSpan  ⇒  N ≥ (span + maxSpan)/(maxSpan + PILLAR_BUDGET_FT)
// A closed form, not an iterative re-estimate — an earlier version of this guessed a count, then
// re-estimated the true span from that guess and re-counted, which oscillates forever right at a
// threshold (e.g. a 33ft span flipping between 2 and 3 pillars depending on which iteration it
// stopped on) and can land on an unsafe under-count if the iteration cap happens to be odd.
export const pillarCountForSpan = (spanLen, maxSpan = 30) => Math.max(2, Math.ceil((spanLen + maxSpan) / (maxSpan + PILLAR_BUDGET_FT)));

// Smart dim tip (owner ask, 2026-11-04 — replaces the removed "+1ft/pillar" hint, which suggested
// the wrong direction once §23 Phase 7 landed). A typed span whose budget (span minus the team's
// own 1ft/pillar padding) needs a JOINT to build — not just a single piece short by a bit, which the
// engine already treats as clean — gets a tip suggesting the NEAREST typed value in each direction
// (down and up) whose budget lands EXACTLY on an in-stock beam size, e.g. "16ft needs a joint — try
// 14ft (12ft beam) or 17ft (15ft beam) instead."
// Two different questions, two different tolerances, both against the SAME resolveBeamSegment
// (trussEngine.js) the card's own cost preview builds from:
//   - Whether to show a tip AT ALL: resolveBeamSegment's own joints === 0 — which tolerates a single
//     piece up to its own MAX_GAP short of budget as clean, not just an exact match (0.5ft for a
//     padded material (Iron/Aluminium), 1ft for Pole, as of owner decision 2026-11-13 — see
//     resolveBeamSegment's own comment for why a true exact-match-only rule broke fractional
//     pillar-gap budgets). Requiring an exact match here flagged plenty of spans the engine was
//     already building cleanly — confirmed by this session's own regression pass, which caught the
//     mismatch before this shipped.
//   - What to SUGGEST: an exact (zero-gap) stock match only — the point of nudging the typed value is
//     landing flush on a stock size, not trading the gap it already has for a different one.
// piecesNeeded (default 1): how many of the SAME beam size this axis actually needs — a Full Box's
// two sides each reuse one segLens array for BOTH its front/back (or left/right) beams, so a size
// with only 1 unit in stock is NOT actually enough there, only in u_only/half_box's single-row axis.
// Returns null when there's nothing to suggest: no stock data, the span already needs 2+ pillar-gaps
// (a single "clean beam" isn't the shape being built once there's a middle pillar — each gap would
// need its own clean size, and pillar count itself could shift too, which this doesn't attempt), the
// pillars for this height can't be assembled from stock at all (no beam choice fixes that), or the
// typed value already builds clean (per the tolerant check above).
// flagGap (owner ask 2026-11-17, Pole): a single beam that is SHORT of the typed span - within the resolver's own tolerance, so
// it builds - still gets a tip ("uses a 15ft beam, 1ft short - try 15ft"). Pole's 1ft tolerance and its unpadded span made
// most sizes that tip on Iron go quiet on Pole. Off (default), nothing changes for any other caller.
export function nearestCleanSpans(typedSpan, H, { maxSpanFt = 30, trussInv, piecesNeeded = 1, material, reserved, flagGap = false } = {}) {
  const span = Number(typedSpan) || 0;
  if (span <= 0 || !trussInv?.beams) return null;
  if (resolvePillarHeight(Number(H) || 0, trussInv).shortage) return null;
  const padded = materialHasSpanPadding(material);
  const pad = padded ? PILLAR_BUDGET_FT : 0;
  const countFor = (s) => padded ? pillarCountForSpan(s, maxSpanFt) : pillarCountForSpanRaw(s, maxSpanFt);
  const pillarCount = countFor(span);
  if (pillarCount !== 2) return null; // 2+ gaps: see comment above
  const budget = span - pillarCount * pad;
  const toSpan = (b) => b + pillarCount * pad;
  // FREE stock, not the raw catalog count — `reserved` (optional; reservedTrussStockOnDate,
  // trussEngine.js) is how many of this size OTHER events already hold on this exact date, so a tip
  // never recommends a size that's actually spoken for elsewhere, and an "already clean" catalog
  // match that's fully booked out on this date still surfaces as a real shortage instead of going
  // quiet. Omitted (as every call site before this existed), it's the same raw catalog check as
  // before.
  const stockOf = (size) => Math.max(0, (Number(trussInv.beams[String(size)]?.stock) || 0) - (Number(reserved?.beams?.[String(size)]) || 0));

  // Already builds from one clean piece, so there's nothing to suggest — resolveBeamSegment's own
  // joints === 0 (the SAME resolver buildTopology/the card's own cost preview actually build from,
  // which tolerates a single piece up to its own MAX_GAP short of budget as clean, not just an exact
  // match — 0.5ft for a padded material, 1ft for Pole), AND
  // genuinely enough real stock for every copy this axis needs (a Full Box's front+back / left+right
  // beams reuse the same segment length, so 1 unit isn't enough there — see piecesNeeded). joints,
  // not pieces.length === 1 — two pieces of the SAME size still collapse into one pieces[] entry
  // (grouped by size) but are a real joint, so joints is the only reliable "exactly one physical
  // piece" check.
  const r = resolveBeamSegment(budget, trussInv);
  const cleanAlready = !r.shortage && r.joints === 0;
  const cleanSize = cleanAlready ? r.pieces[0]?.size : null;
  const cleanNeeded = cleanAlready ? piecesNeeded * (r.pieces[0]?.qty || 1) : 0;
  const gap = cleanAlready ? Math.round((budget - (Number(cleanSize) || 0)) * 100) / 100 : 0;
  const gapOnly = flagGap && cleanAlready && gap > 0 && stockOf(cleanSize) >= cleanNeeded; // builds, but on a shorter beam
  if (cleanAlready && stockOf(cleanSize) >= cleanNeeded && !gapOnly) return null; // clean, and genuinely enough free stock

  // Suggestions DO require an EXACT (zero-gap) stock match, with real FREE stock for every copy this
  // axis needs — the point of nudging the typed value is landing flush on a stock size, not trading
  // the gap it already has for a different one. Runs even for an already-clean size that's merely
  // short on FREE stock (cleanAlready above) — the typed value's own shape is fine, so a nearby size
  // with enough free stock is still worth suggesting, same as the "needs a joint" case.
  const MAX_SEARCH_FT = 6; // a bigger nudge stops being a "quick tip"
  let down = null;
  for (let k = 1; k <= MAX_SEARCH_FT; k++) {
    const b = budget - k;
    if (b <= 0) break;
    if (stockOf(b) >= piecesNeeded) { down = { span: toSpan(b), budget: b }; break; }
  }
  let up = null;
  for (let k = 1; k <= MAX_SEARCH_FT; k++) {
    const b = budget + k;
    const upSpan = toSpan(b);
    // Stop once a larger budget would itself need a middle pillar — this tip only ever compares
    // single-beam options at the SAME pillar count it started from.
    if (countFor(upSpan) !== pillarCount) break;
    if (stockOf(b) >= piecesNeeded) { up = { span: upSpan, budget: b }; break; }
  }
  if (!down && !up) {
    // Nothing within 6ft either direction. A "needs a joint" span with no alternative has nothing
    // more to say than before (null, same as always) — but an already-clean SHAPE that's just short
    // on free stock still deserves a message (even with no fix to offer), so the UI can at least say
    // why, rather than going silent on a span that looks fine but genuinely isn't buildable today.
    if (gapOnly) return { pillarCount, reason: "gap", size: cleanSize, gap, down: null, up: null };
    if (cleanAlready) return { pillarCount, reason: "stock", size: cleanSize, free: stockOf(cleanSize), needed: cleanNeeded, down: null, up: null };
    return null;
  }
  // size/free/needed describe the typed value's OWN (short-on-stock) match — only meaningful for
  // "stock"; a "joint" span never had a clean size to begin with. Included here too (not just the
  // no-alternative branch above) so a "stock" tip that DOES have a nearby fix still explains why the
  // typed value itself fell short, instead of the UI silently interpolating "undefined".
  if (gapOnly) return { pillarCount, reason: "gap", size: cleanSize, gap, down, up };
  return cleanAlready
    ? { pillarCount, reason: "stock", size: cleanSize, free: stockOf(cleanSize), needed: cleanNeeded, down, up }
    : { pillarCount, reason: "joint", down, up };
}

// Smart dim tip, HEIGHT axis — same intent as nearestCleanSpans (suggest a NEARBY typed value that
// lands flush on real stock) but against resolvePillarHeight's own model: a height is "clean" when
// it matches an in-stock PILLAR SIZE EXACTLY (joints: 0, no ground-spacer needed) — a pillar is one
// piece or it needs an extra ground-spacer joint, there's no "almost clean" middle ground the way a
// beam segment has its own gap tolerance (0.5ft/1ft, material-dependent).
// Picks DIRECTLY from the configured pillar-size list rather than walking foot-by-foot — a pillar
// size can be fractional (7.5ft), and the clean set here IS just that list, not a derived budget
// target, so a 1ft-step search could both waste steps and step past a valid fractional size.
// `piecesNeeded`: how many pillars this truss's own topology needs AT THIS HEIGHT — every pillar in
// one truss is the same height, so this is the structure's total pillar count (trussPillarCount,
// below), not just 1.
// Owner decision (2026-11-11): a working ground-spacer build (joints: 1) is a normal, accepted
// build, not nudged away from — only a genuine stock shortfall (the exact size needed, pillar or
// spacer beam, doesn't have enough FREE units on this date) or a height that can't be assembled from
// stock at all gets surfaced here.
export function nearestCleanHeights(typedH, { trussInv, piecesNeeded = 1, reserved } = {}) {
  const H = Number(typedH) || 0;
  if (H <= 0 || !trussInv?.pillars) return null;
  const sizes = Object.keys(trussInv.pillars).map(Number).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b);
  if (!sizes.length) return null;
  const pFree = (s) => Math.max(0, (Number(trussInv.pillars[String(s)]?.stock) || 0) - (Number(reserved?.pillars?.[String(s)]) || 0));
  const bFree = (s) => Math.max(0, (Number(trussInv.beams?.[String(s)]?.stock) || 0) - (Number(reserved?.beams?.[String(s)]) || 0));
  const freeOf = (type, size) => type === "pillar" ? pFree(size) : bFree(size);
  const build = resolvePillarHeight(H, trussInv);

  let reason, size = null, free = 0, needed = 0;
  if (build.shortage) {
    reason = "unbuildable";
  } else if (build.joints === 0) {
    size = H; needed = piecesNeeded; free = pFree(H);
    if (free >= needed) return null; // already clean, enough free stock
    reason = "stock";
  } else {
    // A two-spacer combo can repeat the SAME beam size twice (e.g. 14ft = a 10ft pillar + two 2ft
    // ground beams) — resolvePillarHeight returns that as two separate pieces entries of the same
    // size (trussEngine.js's own §23.3 R2 two-spacer branch), so checking each entry independently
    // asked for only piecesNeeded of that size when the real need is piecesNeeded × how many times
    // it's actually used — the same real stock IMS's own allocateTruss draws down from, just
    // undercounted here. Sum need PER size first, then compare each size's total need to its free
    // stock once.
    const neededByKey = new Map();
    (build.pieces || []).forEach((p) => {
      const key = `${p.type}:${p.size}`;
      neededByKey.set(key, (neededByKey.get(key) || 0) + piecesNeeded * (p.qty || 1));
    });
    let worst = null; // the piece whose shortfall is biggest — the one actually blocking this build
    neededByKey.forEach((n, key) => {
      const [type, sizeStr] = key.split(":");
      const f = freeOf(type, Number(sizeStr));
      if (f < n && (!worst || (f - n) < (worst.free - worst.needed))) worst = { size: Number(sizeStr), free: f, needed: n };
    });
    if (!worst) return null; // a working spacer build — left alone, not a tip
    reason = "stock";
    ({ size, free, needed } = worst);
  }

  const MAX_SEARCH_FT = 6;
  const ok = sizes.filter((s) => s !== H && pFree(s) >= piecesNeeded);
  const downCandidates = ok.filter((s) => s < H && H - s <= MAX_SEARCH_FT);
  const upCandidates = ok.filter((s) => s > H && s - H <= MAX_SEARCH_FT);
  const downSize = downCandidates.length ? downCandidates[downCandidates.length - 1] : null; // nearest below
  const upSize = upCandidates.length ? upCandidates[0] : null; // nearest above
  return {
    reason, build, size, free, needed,
    down: downSize != null ? { height: downSize, free: pFree(downSize) } : null,
    up: upSize != null ? { height: upSize, free: pFree(upSize) } : null,
  };
}

// How many pillars ONE truss structure actually needs at its own typed height — every pillar in a
// truss shares the same H, so this is what nearestCleanHeights' piecesNeeded should be (u_only: the
// span's own pillar count; half_box: that + 2 fixed back pillars; full_box: both axes' pillar counts
// combined, corners shared). `matInv` is the material-resolved view (trussInvForMaterial) so
// maxSpanFt/pillarWidthFt match whichever material this truss is actually built from.
export function trussPillarCount(zc, matInv) {
  const cfg = resolveTrussConfig(zc);
  if (!cfg?.config) return 0;
  const eng = matInv?.settings || {};
  const d = zc?.dims || {};
  const L = Number(d.L) || 0, W = Number(d.W) || 0, H = Number(d.H) || 0;
  const spanFt = cfg.spanFt || (cfg.config === "full_box" ? Math.max(L, W) : 0);
  const backDepth = zc?.trussBackDepth || eng.defaultBackDepthFt || 4;
  // trussInv passed as null — this only needs pillar COUNT, not the beam-resolved physical
  // footprint, so skipping it avoids resolving every beam segment just to read one number.
  const topo = buildTopology(cfg.config, L, W, H, spanFt, backDepth, eng, null, zc?.trussMaterial);
  return topo?.pillarCount || 0;
}

// §23 Phase 7 (2026-11-04, owner-confirmed worked examples) — three steps per axis: (1) budget =
// span − (pillarCount × PILLAR_BUDGET_FT, the team's own 1ft/pillar mental padding, subtracted back
// out); (2) split that budget evenly across the pillar-gaps and resolve it against real beam stock
// (builtBeamTotal) to get what actually gets built — may differ slightly from the budget, since
// only certain piece combinations are physically available; (3) physical footprint = that built
// total + (pillarCount × pillarWidth), EVERY pillar's real 9-inch width including middle ones.
// maskingL/W add a further 2×pillarWidth on top of the physical footprint (owner decision,
// 2026-11-04) — fabric is presumed to wrap past the two outer corner faces regardless of how many
// middle pillars exist. Confirmed against worked examples: 14ft entry → 13.5ft footprint; 20ft →
// 19.5ft; 48ft → 46.25ft/46'3" (real stock rounds the 45ft budget target down to 44ft built from
// 2×22ft pieces). Supersedes §23 Phase 6 (2026-11-03), which used the entered span as the beam
// total directly with no deduction at all — wrong: the team's padding and the engine's own
// subtraction both need to exist, just using two different numbers (1ft for the mental math, 0.75ft
// for the real footprint). `trussInv` (optional, 8th arg) is the real beam stock to resolve
// against; omitted, physical falls back to the theoretical budget target.
// `material` (optional, 9th arg) — Pole skips this whole padding convention (owner decision,
// 2026-11-05): a Pole zone's entered span is already the raw, true needed width, with no team
// mental-padding baked in. Omitted, or anything other than "pole", behaves exactly as before — see
// materialHasSpanPadding/pillarCountForSpanRaw (trussEngine.js).
export const buildTopology = (config, L, W, H, spanFt, backDepth, engSettings, trussInv, material) => {
  if (!config || !H || H <= 0) return null;
  const eng = engSettings || {};
  const maxSpan = eng.maxSpanFt || 30;
  const pillarWidth = eng.pillarWidthFt || 0.75;        // physical width — the real footprint/masking math, not the budget above
  const depth = backDepth || eng.defaultBackDepthFt || 4;
  const padded = materialHasSpanPadding(material);
  const padPerPillar = padded ? PILLAR_BUDGET_FT : 0;

  const pillarCountForThisSpan = (spanLen) => padded ? pillarCountForSpan(spanLen, maxSpan) : pillarCountForSpanRaw(spanLen, maxSpan);
  // Split total beam length into per-segment lengths (one per pillar-gap)
  const splitBeamSegments = (totalBeamLen, segments) => {
    if (segments <= 0 || totalBeamLen <= 0) return [];
    const segLen = totalBeamLen / segments;
    return Array.from({ length: segments }, () => segLen);
  };
  // One axis, start to finish: budget → segment lengths (what beams[].lengthFt reports, same
  // number every re-resolving consumer already calls resolveBeamSegment on) → stock-resolved
  // built total → physical footprint.
  const axisOf = (span, pillarCount) => {
    const budget = Math.max(0, span - pillarCount * padPerPillar);
    const segLens = splitBeamSegments(budget, pillarCount - 1);
    const { total: built, resolved } = builtBeamTotal(segLens, trussInv);
    const physical = built + pillarCount * pillarWidth;
    return { segLens, physical, resolved };
  };

  if (config === "u_only") {
    // Method A: inside-out.
    const method = "A";
    const totalPillars = pillarCountForThisSpan(spanFt);
    const axis = axisOf(spanFt, totalPillars);
    const pillars = Array.from({ length: totalPillars }, (_, i) => {
      const id = i === 0 ? "P-left" : i === totalPillars - 1 ? "P-right" : `P-mid${i}`;
      return { id, H };
    });
    const beams = axis.segLens.map((len, i) => ({ side: axis.segLens.length === 1 ? "top" : `top-${i+1}`, lengthFt: len }));
    return {
      config, method, pillars, beams,
      physicalL: axis.physical,
      physicalW: 0,                                       // 1-D: no depth
      maskingL: axis.physical + 2 * pillarWidth,
      maskingW: 0,
      pillarCount: pillars.length,
      beamCount: beams.length,
      stockResolved: axis.resolved,
    };
  }

  if (config === "half_box") {
    // Method A: inside-out — front beam follows the axis pipeline above; sides are full depth.
    const method = "A";
    const totalFrontPillars = pillarCountForThisSpan(spanFt);
    const axis = axisOf(spanFt, totalFrontPillars);
    // Front pillars: 2 corners + middle. Back pillars: 2 corners only (depth too small for mid).
    const frontPillars = Array.from({ length: totalFrontPillars }, (_, i) => {
      const id = i === 0 ? "P-frontL" : i === totalFrontPillars - 1 ? "P-frontR" : `P-frontMid${i}`;
      return { id, H };
    });
    const backPillars = [{ id: "P-backL", H }, { id: "P-backR", H }];
    const pillars = [...frontPillars, ...backPillars];
    const frontBeams = axis.segLens.map((len, i) => ({ side: axis.segLens.length === 1 ? "front" : `front-${i+1}`, lengthFt: len }));
    const beams = [
      ...frontBeams,
      { side: "left",  lengthFt: depth },
      { side: "right", lengthFt: depth },
      // back: SKIPPED per §23.4 Half Box definition
    ];
    return {
      config, method, pillars, beams,
      physicalL: axis.physical,
      // Depth (the side axis) is an engineering setting (trussBackDepth, 3-5ft), not something sales
      // pads — unchanged by §23 Phase 7, same as it's always been.
      physicalW: depth + 2 * pillarWidth,
      maskingL: axis.physical + 2 * pillarWidth,
      maskingW: depth + 2 * pillarWidth,
      pillarCount: pillars.length,
      frontPillarCount: frontPillars.length, // curtains only on front pillars
      beamCount: beams.length,
      stockResolved: axis.resolved,
    };
  }

  if (config === "full_box") {
    // Method B: outside-out — both L and W axes get mid-pillars, each running the budget → built →
    // physical pipeline independently (a full box's two sides are rarely the same length, and the
    // team pads each one by its own pillar count, not the other's). Corners are shared.
    const method = "B";
    const lAxisPillars = pillarCountForThisSpan(L);
    const wAxisPillars = pillarCountForThisSpan(W);
    const lMidCount = lAxisPillars - 2;
    const wMidCount = wAxisPillars - 2;
    const lAxis = axisOf(L, lAxisPillars);
    const wAxis = axisOf(W, wAxisPillars);
    const perimeterPillars = [
      { id: "P-NW", H }, { id: "P-NE", H },
      { id: "P-SW", H }, { id: "P-SE", H },
      ...Array.from({ length: lMidCount }, (_, i) => ({ id: `P-N-mid${i+1}`, H })),
      ...Array.from({ length: lMidCount }, (_, i) => ({ id: `P-S-mid${i+1}`, H })),
      ...Array.from({ length: wMidCount }, (_, i) => ({ id: `P-W-mid${i+1}`, H })),
      ...Array.from({ length: wMidCount }, (_, i) => ({ id: `P-E-mid${i+1}`, H })),
    ];
    const perimeterBeams = [
      ...lAxis.segLens.map((len, i) => ({ side: lAxis.segLens.length === 1 ? "front" : `front-${i+1}`, lengthFt: len })),
      ...lAxis.segLens.map((len, i) => ({ side: lAxis.segLens.length === 1 ? "back" : `back-${i+1}`, lengthFt: len })),
      ...wAxis.segLens.map((len, i) => ({ side: wAxis.segLens.length === 1 ? "left" : `left-${i+1}`, lengthFt: len })),
      ...wAxis.segLens.map((len, i) => ({ side: wAxis.segLens.length === 1 ? "right" : `right-${i+1}`, lengthFt: len })),
    ];

    // ── Cross-bracing (owner-reported gap, 2026-11-12) ─────────────────────────────────────────
    // Every N/S mid-pillar pair and every W/E mid-pillar pair used to stand with nothing tying them
    // to their opposite-side partner — just a post, not a structural member. Each mid-pillar pair now
    // gets its own beam line spanning the box's OTHER axis. An N/S line (i-th one) spans W, so it
    // needs an interior support at every one of W's OWN wMidCount mid-positions — literally the SAME
    // positions every OTHER N/S line's interior supports fall at, and the SAME positions every W/E
    // line crosses through (a W/E line spans L and needs lMidCount interior supports, at the N/S
    // mid-positions). So interior supports are built ONCE as a single lMidCount×wMidCount grid —
    // `interiorPillarAt(i,j)` memoizes each node — rather than once per cross-line; two lines meeting
    // at the same physical point share that one pillar instead of each building its own stacked on
    // top of the other (regression review, 2026-11-12: an earlier per-line version silently built 2
    // pillars at every grid node once BOTH axes had mid-pillars, over-reserving real stock and
    // over-billing curtains/Liza — see `interior: true` below, which keeps these out of curtain
    // billing). The 1×1 case (a single shared center post, e.g. a 60×60 box) falls out of this same
    // grid formula with no special-casing needed. Segment lengths are the real lAxis/wAxis.segLens
    // already resolved above — a cross line's span is BY DEFINITION the same span (W for N/S, L for
    // W/E) as the perimeter axis already computed, so reusing it instead of re-resolving a parallel
    // "crossAxis" keeps the two from ever silently disagreeing.
    const interiorGrid = {}; // key `${i}-${j}` (1-based) -> pillar object
    const interiorPillarAt = (i, j) => {
      const key = `${i}-${j}`;
      if (!interiorGrid[key]) {
        const id = (lMidCount === 1 && wMidCount === 1) ? "P-center" : `P-int-${i}-${j}`;
        interiorGrid[key] = { id, H, interior: true };
      }
      return interiorGrid[key];
    };
    const crossBeams = [];

    for (let i = 1; i <= lMidCount; i++) {
      const fromId = `P-N-mid${i}`, toId = `P-S-mid${i}`;
      const label = lMidCount === 1 ? "cross-NS" : `cross-NS${i}`;
      if (wMidCount <= 0) {
        crossBeams.push({ side: label, lengthFt: wAxis.segLens[0] ?? W, from: fromId, to: toId });
      } else {
        const midIds = Array.from({ length: wMidCount }, (_, k) => interiorPillarAt(i, k + 1).id);
        const chain = [fromId, ...midIds, toId];
        for (let s = 0; s < chain.length - 1; s++) {
          crossBeams.push({ side: `${label}-${s+1}`, lengthFt: wAxis.segLens[s], from: chain[s], to: chain[s+1] });
        }
      }
    }
    for (let j = 1; j <= wMidCount; j++) {
      const fromId = `P-W-mid${j}`, toId = `P-E-mid${j}`;
      const label = wMidCount === 1 ? "cross-WE" : `cross-WE${j}`;
      if (lMidCount <= 0) {
        crossBeams.push({ side: label, lengthFt: lAxis.segLens[0] ?? L, from: fromId, to: toId });
      } else {
        const midIds = Array.from({ length: lMidCount }, (_, k) => interiorPillarAt(k + 1, j).id);
        const chain = [fromId, ...midIds, toId];
        for (let s = 0; s < chain.length - 1; s++) {
          crossBeams.push({ side: `${label}-${s+1}`, lengthFt: lAxis.segLens[s], from: chain[s], to: chain[s+1] });
        }
      }
    }

    const pillars = [...perimeterPillars, ...Object.values(interiorGrid)];
    const beams = [...perimeterBeams, ...crossBeams];
    return {
      config, method, pillars, beams,
      physicalL: lAxis.physical,
      physicalW: wAxis.physical,
      maskingL: lAxis.physical + 2 * pillarWidth,
      maskingW: wAxis.physical + 2 * pillarWidth,
      pillarCount: pillars.length,
      beamCount: beams.length,
      stockResolved: lAxis.resolved && wAxis.resolved,
    };
  }

  return null;
};

// ─── §23 Phase 2 — Per-Zone Truss Cost Preview ────────────────────────────────
// Runs Layer 0 + Layer 1, then computes rentals from IMS trussInv rates.
// Returns: { config, source, topology, costs, batta, smartFlag, warnings[] }
//   costs: { uEquivalent, boxEquivalent, actual, pillarCost, beamCost, battaCost }
//   batta: { rftRequired, rftWithBuffer, bufferPct }
//   smartFlag: "green" (auto-3dim, fits cleanly) | "yellow" (default-on-forget or half_box) | "red" (invalid)
// Inputs:
//   zc: zoneConfig entry { dims:{L,W,H}, trussType }
//   trussInv: { pillars, beams, rates: {pillarRftRate, beamRftRate, battaRftRate, lizaKgRate}, batta:{bufferPct}, settings }
// Resolve a material-specific view of the truss inventory (pillars/beams/rates/settings per material;
// liza + fabric factors stay SHARED at the top level = Iron). Iron reads the top-level object
// (back-compat with every existing consumer). Pole/Aluminium read trussInv.materials[mat] — the
// pillar/beam skeleton falls back to Iron until that material has any pillars configured, so an
// un-filled material never breaks pricing.
//
// batta (2026-11-01 owner ask — now per-material, no longer shared with Iron like liza still is)
// resolves INDEPENDENTLY of that pillars-configured check: a material's wrap fabric can be set up
// before, after, or without its own pillars/beams ever being filled in (see AdminSettingsTab.jsx's
// Truss & Batta Config panel, which edits this the same way), so gating it on `m.pillars` would
// silently drop a configured Pole/Aluminium batta pool back to Iron's whenever that material's
// skeleton happened to still be empty.
//
// Platforms are NOT resolved per truss-material here (confirmed bug closed 2026-11-05: platforms
// never actually populate trussInv.materials[x].platforms — every real platform row lives in the
// one flat trussInv.platforms array, distinguished only by its OWN material field, Wood/Iron, a
// completely different axis from truss material — see platformEngine.js's header comment). `...trussInv`
// already carries that one array through unchanged for every material.
export const trussInvForMaterial = (trussInv, material) => {
  if (!trussInv) return trussInv;
  const mat = String(material || "iron").toLowerCase();
  if (mat === "iron") return trussInv;
  const m = trussInv.materials && trussInv.materials[mat];
  const batta = m?.batta != null ? m.batta : trussInv.batta;
  // `material` (stamped here, read by resolveBeamSegment's own materialHasSpanPadding check — owner
  // decision, 2026-11-13: the resolver's old 1ft-short-still-counts-as-clean tolerance was always
  // material-agnostic; now only Pole keeps that full 1ft, since it has no span-padding cushion of
  // its own — Iron/Aluminium already get a full 1ft/pillar budget cushion before a beam is even
  // picked, so a SECOND ft of slack at the beam-resolution step on top of that was never meant to be
  // there, and is tightened to 0.5ft for them instead) — the "iron" case above (returns the raw,
  // un-stamped object, no new field) is fine left as-is: materialHasSpanPadding's own default
  // ("iron" when unset) already resolves the same way.
  if (!m || !m.pillars || Object.keys(m.pillars).length === 0) return { ...trussInv, batta, material: mat }; // skeleton not configured yet → Iron
  return {
    ...trussInv,                                                   // shared: liza, fabricFactors, fabricFreshMarkup, lizaStock, platforms…
    pillars: m.pillars || {},                                     // per-material skeleton
    beams: m.beams || {},
    rates: { ...(trussInv.rates || {}), ...(m.rates || {}) },     // per-material pillar/beam/batta rates
    settings: { ...(trussInv.settings || {}), ...(m.settings || {}) },
    batta,
    material: mat,
  };
};

export const calcZoneTrussPreview = (zc, trussInv) => {
  // snapRowDimsForProduction is a no-op now (owner decision, 2026-11-04 — see its own comment);
  // this reassignment is a harmless passthrough, kept for the same one-line-re-enable reason
  // trussRowCost's own copy of this line is.
  zc = trussInv ? (snapRowDimsForProduction(zc, trussInv) || zc) : zc;
  trussInv = trussInvForMaterial(trussInv, zc?.trussMaterial); // material-aware pillars/beams/rates
  const layer0 = resolveTrussConfig(zc);
  if (!layer0) return null;
  const out = { ...layer0, topology: null, costs: null, batta: null, smartFlag: "green", warnings: [] };
  if (layer0.source === "none") return out;
  if (layer0.source === "invalid") { out.smartFlag = "red"; out.warnings.push(layer0.error); return out; }

  if (!trussInv) { out.warnings.push("IMS truss inventory not loaded — cost preview unavailable"); return out; }
  const eng = trussInv.settings || {};
  const rates = trussInv.rates || {};
  const bufferPct = trussInv.batta?.bufferPct ?? 10;

  const L = parseFloat(zc.dims?.L) || 0;
  const W = parseFloat(zc.dims?.W) || 0;
  const H = parseFloat(zc.dims?.H) || 0;
  const spanFt = layer0.spanFt || (layer0.source === "auto-3dim" ? Math.max(L, W) : 0);
  const backDepth = zc.trussBackDepth || eng.defaultBackDepthFt || 4;
  const topology = withFrontExtension(buildTopology(layer0.config, L, W, H, spanFt, backDepth, eng, trussInv, zc?.trussMaterial), zc, H);
  if (!topology) { out.warnings.push("Topology failed — check dimensions"); return out; }
  // FRONT EXTENSION (owner report 2026-12-04: missing from IMS Planning) - its 2 pillars + 2 beams are real structure,
  // so every reader of this topology (Deal Check's Tenting pull list, the Truss tab, Dept Ops' truss plan, the book,
  // batta, crew count) sees them. The client quote (trussRowCost) already charged it. See trussFrontExtension.js.
  out.topology = topology;

  // ── Cost math ────────────────────────────────────────────────────────────
  const pillarRftRate = rates.pillarRftRate || 0;
  const beamRftRate   = rates.beamRftRate   || 0;
  const battaRftRate  = rates.battaRftRate  || 0;

  // Per-config piece-RFT sums
  const sumPillarRft = (pillars) => pillars.reduce((s, p) => s + (p.H || 0), 0);
  const sumBeamRft   = (beams)   => beams.reduce((s, b) => s + (b.lengthFt || 0), 0);

  // ── ACTUAL config cost ─────────────────────────────
  const actualPillarRft = sumPillarRft(topology.pillars);
  const actualBeamRft   = sumBeamRft(topology.beams);
  const actualPillarCost = actualPillarRft * pillarRftRate;
  const actualBeamCost   = actualBeamRft   * beamRftRate;

  // ── BATTA — wraps every pillar + every beam ─────────
  const battaRftRaw      = actualPillarRft + actualBeamRft;
  const battaRftWithBuf  = battaRftRaw * (1 + bufferPct / 100);
  const battaCost        = battaRftWithBuf * battaRftRate;

  // ── U-EQUIVALENT (for cost comparison; same dims as actual config) ───
  // Topology if treated as U-only (2 pillars + 1 top beam, span = max(L,W) for 3-dim, else spanFt)
  const uSpan = layer0.config === "u_only" ? spanFt
              : layer0.config === "half_box" ? spanFt
              : Math.max(L, W);
  const uTopo = buildTopology("u_only", L, W, H, uSpan, backDepth, eng, undefined, zc?.trussMaterial);
  const uPillarRft = uTopo ? sumPillarRft(uTopo.pillars) : 0;
  const uBeamRft   = uTopo ? sumBeamRft(uTopo.beams)   : 0;
  const uEquivalent = uPillarRft * pillarRftRate + uBeamRft * beamRftRate;

  // ── BOX-EQUIVALENT (full perimeter) ─────────────────
  // For 2-dim cases, use a conservative box: span x backDepth
  const boxL = (L > 0 ? L : spanFt);
  const boxW = (W > 0 ? W : (layer0.config === "half_box" ? backDepth : backDepth));
  const boxTopo = buildTopology("full_box", boxL, boxW, H, Math.max(boxL, boxW), backDepth, eng, undefined, zc?.trussMaterial);
  const boxPillarRft = boxTopo ? sumPillarRft(boxTopo.pillars) : 0;
  const boxBeamRft   = boxTopo ? sumBeamRft(boxTopo.beams)   : 0;
  const boxEquivalent = boxPillarRft * pillarRftRate + boxBeamRft * beamRftRate;

  // ── ACTUAL by config (hybrid pricing for half_box per §23.4) ───
  let actualTrussOnly;
  if (layer0.config === "u_only")        actualTrussOnly = actualPillarCost + actualBeamCost;
  else if (layer0.config === "full_box") actualTrussOnly = actualPillarCost + actualBeamCost;
  else /* half_box */ {
    // Hybrid: actual structure cost, OR (U + Box) / 2 per spec for explainability
    if ((eng.hybridPricingMethod || "simple_avg") === "simple_avg") {
      actualTrussOnly = (uEquivalent + boxEquivalent) / 2;
    } else {
      actualTrussOnly = actualPillarCost + actualBeamCost;
    }
  }

  const totalActual = actualTrussOnly + battaCost;

  // Explicit 0 Truss Qty — a dims-only placeholder (trussRowCost, the OTHER truss pricing model,
  // already returns ₹0 for it — see its own comment). Deal Check's Truss tab and dcCostRollup both
  // price truss/pillar/beam/batta off THIS function's `costs` instead (a separate, RFT-based model —
  // see zoneTrussStandingDiscountDetail's "two genuinely different pricing models" comment), so
  // without this a 0-qty row billed ₹0 on Build but kept charging real pillar/beam/batta money in
  // Deal Check. `pillarRft`/`beamRft` (and `topology`, above) stay real — calcZoneFabric still needs
  // them for the Liza wrap-kg calculation, which must keep computing off the dims either way.
  const qtyIsZero = zc?.trussQty === 0;
  out.costs = {
    uEquivalent: Math.round(uEquivalent),
    boxEquivalent: Math.round(boxEquivalent),
    actual: qtyIsZero ? 0 : Math.round(totalActual),
    pillarCost: qtyIsZero ? 0 : Math.round(actualPillarCost),
    beamCost: qtyIsZero ? 0 : Math.round(actualBeamCost),
    battaCost: qtyIsZero ? 0 : Math.round(battaCost),
    pillarRft: actualPillarRft,
    beamRft: actualBeamRft,
  };
  out.batta = {
    rftRequired: Math.round(battaRftRaw),
    rftWithBuffer: Math.round(battaRftWithBuf),
    bufferPct,
  };

  // ── Smart flag ─────────────────────────────────────
  if (layer0.source === "default-on-forget") {
    out.smartFlag = "yellow";
    out.warnings.push("Truss type not picked — defaulted to Half Box");
  } else if (layer0.config === "half_box") {
    out.smartFlag = "yellow";
  } else {
    out.smartFlag = "green";
  }

  // Rate-missing warning
  if (pillarRftRate === 0 || beamRftRate === 0) {
    out.warnings.push("Pillar/beam rental rates not set in IMS — costs shown as ₹0");
  }

  return out;
};

// calcZoneTrussPreview's topology/costs/batta describe ONE truss unit, qty-independent BY DESIGN —
// zoneTrussStandingDiscountDetail used to rely on that same per-unit shape for its own Fixed-Venue
// standing discount, but needed fixing too (see its own comment): the venue's standing pillar/beam
// allocation is a per-structure fact, but what it's being CAPPED against has to be this zone's TRUE
// total need across every truss unit, so it scales through here as well now. Every consumer that
// needs the actual INSTALLED steel quantity/cost — Deal Check's Truss tab, its cost rollup + Tenting
// department pull-list, IMS Dept Ops' own Truss plan, and the Truss Labour manpower count — must
// scale through here, the same way calcZoneFabric already scales its own fabric/liza/curtain/pillar
// counts by `Math.max(1, zc.trussQty || 1)`. Without this, raising a row's Truss Qty in Build (which
// DOES scale correctly there — trussRowCost's own `truss *= Math.max(1, row.trussQty || 1)`) silently
// stopped reaching any of those screens: they kept pricing/listing/counting as if only one truss
// existed, confirmed live (2026-11-12) — a salesperson bumping Truss Qty to 3 saw no change in Deal
// Check's Truss tab, its total, IMS Planning's pull quantities, or crew sizing.
// qtyIsZero's own zeroing (pv.costs.actual/pillarCost/beamCost/battaCost already 0 — see
// calcZoneTrussPreview's own comment) passes through unaffected: 0 × any qty is still 0. topology's
// pillars/beams arrays are deliberately left untouched when trussQty is 0 (calcZoneFabric still needs
// the per-unit dims-based topology for its own Liza wrap-kg math regardless of qty) — every CALLER
// that turns topology into a physical pull-list already gates that read on `row.trussQty !== 0`
// first (see DealCheckOverlay.jsx's own Tenting push), same as before this existed.
export function scaleTrussPreview(pv, trussQty) {
  if (!pv) return pv;
  const qty = Math.max(1, Number(trussQty) || 1);
  if (qty === 1) return pv;
  const repeatPieces = (arr) => { const out = []; for (let i = 0; i < qty; i++) out.push(...(arr || [])); return out; };
  return {
    ...pv,
    // pillarCount/beamCount/frontPillarCount are cached scalars buildTopology stores ALONGSIDE the
    // pillars/beams arrays (not re-derived from .length by every reader) — StudioApp.jsx's own Truss
    // Labour manpower count and DCManpowerTab.jsx/manpowerCount.js all read .pillarCount directly, so
    // these have to be rescaled too or they'd silently stay at the one-truss figure even once the
    // arrays above were fixed.
    topology: pv.topology ? {
      ...pv.topology,
      pillars: repeatPieces(pv.topology.pillars),
      beams: repeatPieces(pv.topology.beams),
      pillarCount: (pv.topology.pillarCount || 0) * qty,
      beamCount: (pv.topology.beamCount || 0) * qty,
      frontPillarCount: (pv.topology.frontPillarCount || 0) * qty,
    } : pv.topology,
    costs: pv.costs ? {
      ...pv.costs,
      actual: pv.costs.actual * qty,
      pillarCost: pv.costs.pillarCost * qty,
      beamCost: pv.costs.beamCost * qty,
      battaCost: pv.costs.battaCost * qty,
      pillarRft: pv.costs.pillarRft * qty,
      beamRft: pv.costs.beamRft * qty,
      uEquivalent: pv.costs.uEquivalent * qty,
      boxEquivalent: pv.costs.boxEquivalent * qty,
    } : pv.costs,
    batta: pv.batta ? { ...pv.batta, rftRequired: pv.batta.rftRequired * qty, rftWithBuffer: pv.batta.rftWithBuffer * qty } : pv.batta,
  };
}

// ─── Deal Check Truss tab — "use minimum joints" dimension snap — DISABLED (owner decision,
// 2026-11-04) ─────────────────────────────────────────────────────────────────────────────────
// Used to auto-shrink an entered span by up to 5ft to whichever nearby size needed fewer beam
// joints, from the 2026-10-20/22 owner asks. Turned off now that the sales team pads every entered
// width/depth themselves (§23 Phase 7, buildTopology above) — trusting their own number completely
// means it must never get silently resized out from under them before pricing/production read it.
// Kept as an exported passthrough rather than removed, since every one of its many call sites
// (DCTrussTab.jsx, StudioApp.jsx, StudioBuild.jsx, calcZoneTrussPreview/trussRowCost below) expects
// a function that takes a row and (possibly) returns an adjusted clone — if this ever needs
// re-enabling, the actual snapping logic (pickCleanSpan, reusing resolveBeamSegment the same way
// IMS's own stock allocation does) is in git history on this line up to and including commit
// 6081798a, the last one before it was disabled.
export function snapRowDimsForProduction(row) {
  return row;
}

// Fixed-venue standing discount for ONE zone's truss — bridges two genuinely different pricing
// models. The zone's actually-BILLED truss cost (trussRowCost, below) is a flat ₹/sqft-by-shape
// formula with no concept of individual pillars/beams. The venue's own standing pillar/beam counts
// (Admin → Settings → Fixed Venues) and their discount % only make sense against the DETAILED
// pillar/beam RFT model (calcZoneTrussPreview, above) — the one the Deal Check Truss tab shows.
// So this uses the detailed model PURELY to work out a ₹ savings figure (how many RFT of this
// zone's pillar/beam need would be built from standing stock, capped at what's registered, at the
// configured %), which callers then subtract from whichever total they actually charge — the
// area-based one (calcStructCost) or the detailed one (dcCostRollup's own accumulator) — so both
// end up net of the same real rupee amount even though their pre-discount baselines were never the
// same number to begin with.
//
// Capped PER ZONE independently, not pooled across every zone/function sharing this venue — the
// same simplification transport's carryover discount uses elsewhere for a different reason; doing
// real cross-zone/cross-function pooling here would need the same booking-wide ordering machinery,
// and a single main structure is the overwhelmingly common case.
// Detailed version — pillar/beam split out separately, for a caller (Deal Check's own Truss tab)
// that shows Pillars/Beams/Batta as their own line items and needs each one individually netted so
// the lines still sum to the discounted total sitting next to them.
export function zoneTrussStandingDiscountDetail(zc, trussInv, venueTruss) {
  if (!venueTruss) return { pillar: 0, beam: 0, total: 0 };
  // Explicit 0 qty — dims-only placeholder, no truss actually billed (trussRowCost returns ₹0 for
  // it) — so there is nothing standing-pillar-reuse could discount off of. calcZoneTrussPreview's
  // own topology is qty-independent (it describes ONE truss unit regardless of trussQty), so without
  // this guard a 0-qty row would still report real pillars/beams here and get a discount against a
  // cost that was never charged.
  if (zc?.trussQty === 0) return { pillar: 0, beam: 0, total: 0 };
  // Scaled by trussQty — the venue's own standing pillar/beam count is a fixed physical fact
  // (unaffected by how many trusses THIS zone needs), but the NEED it's being capped against must be
  // the zone's true total across every truss unit, not just one, or a Truss Qty above 1 under-credited
  // this discount as if only the first unit's RFT existed to discount against.
  const preview = scaleTrussPreview(calcZoneTrussPreview(zc, trussInv), zc?.trussQty);
  if (!preview?.costs) return { pillar: 0, beam: 0, total: 0 };
  // A venue's standing pillars/beams are tracked per material (Iron/Pole/Aluminium) — only the
  // slice matching THIS zone's own truss material is actually what's bolted in place for it.
  // Defaults to Iron, same field/default calcZoneTrussPreview just above already resolved its own
  // cost against (zc?.trussMaterial, via its own internal trussInvForMaterial call) — resolving the
  // SAME way here, not just picking the right standing-count bucket, matters just as much: a
  // Pole/Aluminium zone's rate can genuinely differ from Iron's, and preview.costs.pillarRft/beamRft
  // were already priced at that resolved material's rate, so the discount has to be valued the same
  // way or it nets a Pole-costed RFT figure against an Iron ₹/RFT rate.
  const material = TRUSS_MATERIAL_KEYS.includes(String(zc?.trussMaterial || "").toLowerCase())
    ? String(zc.trussMaterial).toLowerCase() : "iron";
  const matInv = trussInvForMaterial(trussInv, material);
  const pillarRftRate = matInv?.rates?.pillarRftRate || 0;
  const beamRftRate = matInv?.rates?.beamRftRate || 0;
  const pillarsForMaterial = normalizedTrussCounts(venueTruss.pillars)[material] || {};
  const beamsForMaterial = normalizedTrussCounts(venueTruss.beams)[material] || {};
  const standingRft = (bySize) => Object.entries(bySize || {}).reduce((s, [sz, cnt]) => s + (Number(sz) || 0) * (Number(cnt) || 0), 0);
  const standingPillarRft = standingRft(pillarsForMaterial);
  const standingBeamRft = standingRft(beamsForMaterial);
  const pillarPct = Number(venueTruss.pillarDiscountPct) || 0;
  const beamPct = Number(venueTruss.beamDiscountPct) || 0;
  const usedPillarRft = Math.min(preview.costs.pillarRft || 0, standingPillarRft);
  const usedBeamRft = Math.min(preview.costs.beamRft || 0, standingBeamRft);
  const pillar = Math.round(usedPillarRft * pillarRftRate * pillarPct / 100);
  const beam = Math.round(usedBeamRft * beamRftRate * beamPct / 100);
  // What the standing stock itself costs (before its %), and the %: trussDiscountedCosts needs them to
  // keep this discount and a Repeat zone's from stacking.
  return { pillar, beam, total: pillar + beam, pillarStandingCost: usedPillarRft * pillarRftRate, beamStandingCost: usedBeamRft * beamRftRate, pillarPct, beamPct };
}

// A truss at a Fixed Venue can carry two discounts at once: the venue's standing pillars/beams (their
// own % off, on the part that stands) and a ♻ Repeat zone (a flat repeatPct% off the whole rig). They do
// not stack — each part takes only the BIGGER of the two. The standing part therefore goes at
// max(its %, repeatPct) and everything else at repeatPct. With only one of them this is exactly what it
// always was (standing alone: cost − standing %; Repeat alone: cost × (1 − repeatPct)).
// `costs` is calcZoneTrussPreview's costs ({ pillarCost, beamCost, battaCost, actual }), `detail` is
// zoneTrussStandingDiscountDetail's. `actual` is not always pillar + beam + batta (a half box is priced
// as a hybrid), so it is scaled the same way rather than re-added.
// repeatPct was 30 (vs. the client's own 25% guest-facing truss discount, GUEST_STRUCT_DISCOUNT_PCT
// in StudioApp.jsx) until owner correction, 2026-11-13: both call sites (DCTrussTab.jsx, this file's
// own DealCheckOverlay.jsx caller) pass no 4th argument, so this default IS the live number Deal
// Check's own pillar/beam/batta cost math has always used — now unified to 25% everywhere, same as
// elements (dcRentalCost), platform, and print's own Deal-Check-side discount.
export function trussDiscountedCosts(costs, detail, isRepeat, repeatPct = 25) {
  const r = isRepeat ? repeatPct / 100 : 0;
  const c = costs || {};
  const d = detail || {};
  const extraP = Math.min(Number(c.pillarCost) || 0, Number(d.pillarStandingCost) || 0) * Math.max(0, (Number(d.pillarPct) || 0) / 100 - r);
  const extraB = Math.min(Number(c.beamCost) || 0, Number(d.beamStandingCost) || 0) * Math.max(0, (Number(d.beamPct) || 0) / 100 - r);
  const part = (v, extra) => Math.max(0, Math.round((Number(v) || 0) * (1 - r) - extra));
  return {
    pillarCost: part(c.pillarCost, extraP),
    beamCost: part(c.beamCost, extraB),
    battaCost: Math.max(0, Math.round((Number(c.battaCost) || 0) * (1 - r))),
    actual: part(c.actual, extraP + extraB),
  };
}
export function zoneTrussStandingDiscount(zc, trussInv, venueTruss) {
  return zoneTrussStandingDiscountDetail(zc, trussInv, venueTruss).total;
}

// Fixed-venue standing PLATFORM sqft discount — same "min(needed, standing) × discount%" rule as
// the truss pillar/beam discount above, against a flat sqft pool (no material split: Platform's own
// guest-facing rate already blends Wood+Iron into one pool — platformAvgRatePerSqft, owner decision
// 2026-11-05 — so its standing count follows the same one-pool model, unlike Truss). Pooled per
// FUNCTION, not per zone, matching how Platform's own internal cost (dcCostRollup) is already pooled
// across every zone of one function for the same blended-rate reason.
export function platformStandingDiscount(sqftNeeded, rate, venueTruss) {
  if (!venueTruss || !(sqftNeeded > 0) || !(rate > 0)) return 0;
  const standingSqft = Number(venueTruss.platformSqft) || 0;
  // Clamped to 100 — the admin % input has no hard ceiling (HTML max= doesn't stop a typed value),
  // and an unclamped >100% would discount for MORE than the sqft ever cost, which the caller's own
  // Math.max(0, cost - discount) can't catch since it clamps the final price, not this raw amount.
  const pct = Math.min(100, Math.max(0, Number(venueTruss.platformDiscountPct) || 0));
  if (standingSqft <= 0 || pct <= 0) return 0;
  const used = Math.min(sqftNeeded, standingSqft);
  return Math.round(used * rate * pct / 100);
}

//   Full Box → CEILING DRAPE MODEL: kg = ceiling area × fabricFactors.kgPerSqft[density]
//     Density comes from selected photo's library tag (libItem.dims.drapeDensity = "minimum|moderate|dense")
// Curtains: count = pillarCount × curtainsPerPillar (default 4)
// Returns: {maskingPieces, lizaKg, lizaModel, curtainPieces, physL, physW, pillarCount, density}
// ── PLATFORM LIZA ── (owner ask 2026-12-13, corrected 2026-12-15) every platform is dressed in Liza by default on its three
// open sides - the front (Width) and both sides (Depth); the back stands against the stage. 0.078 kg of Liza per running foot for
// a raised platform (1ft-3ft, whatever the exact height) and a third of that (0.026 kg) for 4 inch. × the platform's Qty, kg to
// 2 decimals like the rest of the Liza. FOC platforms and ones with no size count nothing. (It was Wall Masking pieces at first;
// the owner corrected it: the platform takes Liza, and 0.078 / 0.026 are kg.) Read by calcZoneFabric for the zone's own row
// (row 0 carries plH / floorDims / extraPlatformRows), so it is billed, held, coloured from the Fabric Palette, loaded and shown
// everywhere the truss's Liza already is. Always on (owner ask 2026-12-15: "on off ni hona chaiye"): a platform always takes its Liza,
// and the old on/off field zc.plMaskOff, still on some saved zones, is ignored. _noPlatLiza is only for a reader's own copy of the
// zone that wants the truss's figure alone (Build's truss Fabric card) - never saved.
export const PLATFORM_LIZA_KG_PER_RFT = 0.078;
export const platformFabricRft = (row) => {
  const fd = row?.floorDims || {};
  const L = Number(fd.L) || 0, W = Number(fd.W) || 0;
  return L > 0 && W > 0 ? W + 2 * L : 0;
};
export const platformLizaKgOfRow = (row) => {
  if (!row?.plH || isPlatformFoc(row)) return 0;
  const rft = platformFabricRft(row);
  if (!(rft > 0)) return 0;
  const perRft = row.plH === "4in" ? PLATFORM_LIZA_KG_PER_RFT / 3 : PLATFORM_LIZA_KG_PER_RFT;
  const qty = Math.max(1, Math.round(Number(row.plQty) || 1));
  return Math.round(rft * perRft * qty * 100) / 100;
};
export const platformLizaKg = (zc) => {
  if (!zc || zc._noPlatLiza === true) return 0;
  const rows = [{ plH: zc.plH, floorDims: zc.floorDims, plQty: zc.plQty, platformFoc: zc.platformFoc }, ...(Array.isArray(zc.extraPlatformRows) ? zc.extraPlatformRows : [])];
  return Math.round(rows.reduce((s, row) => s + platformLizaKgOfRow(row), 0) * 100) / 100;
};

export const calcZoneFabric = (zc, trussInv, drapeDensity) => {
  const preview = calcZoneTrussPreview(zc, trussInv);
  // the platform's own Liza (above) - never scaled by trussQty or switched off by the truss's "No fabric" / Liza icon
  const platLiza = platformLizaKg(zc);
  if (!preview || !preview.topology) {
    // no truss (or a FOC one): only the platform's Liza, if any
    return { maskingPieces: 0, lizaKg: platLiza, platLizaKg: platLiza, lizaWrapKg: 0, lizaCeilingKg: 0, lizaModel: "none", curtainPieces: 0, physL: 0, physW: 0, pillarCount: 0, density: drapeDensity||"moderate" };
  }
  const topo = preview.topology;
  const mkWalls = zc.mkWalls || {};
  // Wall masking RFT — uses MASKING outer dims: the true physical footprint (built beams + every
  // pillar's own width, §23 Phase 7) plus a further 2×pillarWidth on top (owner decision,
  // 2026-11-04 — fabric is presumed to wrap past the two outer corner faces). Different from
  // physicalL/W, which is the footprint alone with no extra wrap added.
  const maskL = topo.maskingL ?? topo.physicalL ?? 0;
  const maskW = topo.maskingW ?? topo.physicalW ?? 0;
  // Full Box ONLY: buildTopology's own internal axis labels run front/back beams off dims.L and
  // left/right beams off dims.W — the OPPOSITE of what the Build wall picker's own "L = Depth,
  // W = Width" labels mean to a salesperson (owner report 2026-11-24: masking a full box's
  // left/right walls, entered as 8×12, was costing out as 24×12 — the Width field's value instead
  // of the Depth field's). A back wall mirrors the front opening's own span (the WIDTH); left/right
  // are the connecting side walls (the DEPTH) — so for full_box, back reads the W-axis value and
  // left/right read the L-axis value, swapped from buildTopology's own beam-naming convention.
  // Half Box/U truss are untouched: a half_box's "back" already correctly mirrors its single front
  // span (maskingL, whichever of L/W the salesperson actually typed it into — a 2-dim truss only
  // ever fills one), and its left/right already correctly use the fixed trussBackDepth setting
  // (maskingW, a wholly different field for that config, never dims.W). trussRowCost's own masking
  // ₹ cost calc (pricing.js, trussRowCost, the `wallSqft` block) already applies this exact same
  // per-config mapping — this brings the FABRIC PIECE count in line with it.
  const isFullBox = preview.config === "full_box";
  const backRft = isFullBox ? maskW : maskL;
  const sideRft = isFullBox ? maskL : maskW;
  // Wall Masking FABRIC pieces only for a wall that is masked (masking switched on) in fabric - its own material (Build's
  // per-wall pick, zc.mkWallMat) else the truss's (zc.mkT). An Acrylic / Flex / Vinyl wall or a custom printed panel is not
  // fabric stock: counting it turned "Acrylic 300 sqft" into "Wall Masking Ivory x3" in Deal Check (RC-79), and masking
  // switched off still listed "Wall Masking required" in the Fabric book (PDF-16).
  const wallIsFabric = (w) => {
    if (!zc.mkOn || !mkWalls[w]) return false;
    const ov = (zc.mkWallMat || {})[w];
    const key = ov?.matKey || (ov?.customItemId ? null : zc.mkT);
    return /fabric/i.test(String(key || ""));
  };
  let rft = 0;
  if (wallIsFabric("back")  && backRft > 0) rft += backRft;
  if (wallIsFabric("left")  && sideRft > 0) rft += sideRft;
  if (wallIsFabric("right") && sideRft > 0) rft += sideRft;
  const maskingPieces = rft > 0 ? Math.ceil(rft / 13) : 0;

  // Liza kg — depends on truss config (Tarun lock 26 May):
  //   U Truss + Half Box → WRAP only (top is open, no ceiling drape)
  //   Full Box → WRAP + CEILING DRAPE (both summed). kgPerRftWrap factor is identical across
  //   all 3 truss types — density factor applies only to the ceiling component of Full Box.
  const factors = trussInv?.fabricFactors || { kgPerRftWrap:0.3, kgPerSqftDense:0.08, kgPerSqftModerate:0.05, kgPerSqftMinimum:0.03 };
  const config = preview.config;       // u_only | half_box | full_box
  let lizaKg = 0;
  let lizaWrapKg = 0;
  let lizaCeilingKg = 0;
  let lizaModel = "none";
  let density = drapeDensity || "moderate";
  if (config === "u_only" || config === "half_box" || config === "full_box") {
    // ── Wrap component (all 3 types) ──
    const pillarRft = (preview.costs?.pillarRft) || 0;
    const beamRft   = (preview.costs?.beamRft)   || 0;
    // less the front extension's own pieces: its wrap is added in the FRONT EXTENSION block below
    const wrapRft   = pillarRft + beamRft - (topo.extRft || 0);
    lizaWrapKg = Math.ceil(wrapRft * (factors.kgPerRftWrap || 0.3) * 100) / 100;
    lizaModel = "wrap";
  }
  // A Custom Ceiling (an inventory panel, zc.customCeilingItemId) replaces the fabric ceiling drape,
  // so no ceiling Liza is needed — only the wrap. Without this the guest paid for both.
  if (config === "full_box" && !zc.customCeilingItemId) {
    // ── Ceiling drape component (Full Box only) ──
    // The size the salesperson typed (Build's L × W), not the built pillar-to-pillar footprint (owner ask 2026-12-04: the
    // kg-per-sqft factors were set against the typed size - 24 × 10 dense = 6.4 kg - while the built 23.5 × 9.5 gave 5.96).
    // Falls back to the built footprint only when a side was not typed.
    const typedL = Number(zc.dims?.L) || 0, typedW = Number(zc.dims?.W) || 0;
    const area = (typedL > 0 && typedW > 0)
      ? typedL * typedW
      : (topo.physicalL > 0 ? topo.physicalL : 0) * (topo.physicalW > 0 ? topo.physicalW : 0);
    const dKey = density === "dense" ? "kgPerSqftDense" : density === "minimum" ? "kgPerSqftMinimum" : "kgPerSqftModerate";
    lizaCeilingKg = Math.ceil(area * (factors[dKey] || 0.05) * 100) / 100;
    lizaModel = "wrap+ceiling";
  }
  lizaKg = Math.round((lizaWrapKg + lizaCeilingKg) * 100) / 100;

  // Velvet curtains — one set per pillar. Tarun lock (2026-10-16): a U truss gets 2 curtains per
  // pillar (it has no back/side walls to help frame the opening, so fewer panels already read as
  // "dressed"); Half Box and Full Box both get 4 per pillar, same as before.
  // Half Box: curtains only on front pillars (back pillars are against wall)
  const curtainsPerPillar = zc.curtainsPerPillar || (config === "u_only" ? 2 : 4);
  // the front extension's 2 pillars are added back below (extPillars), so they are left out here
  const pillarCount = (topo.pillarCount || (topo.pillars||[]).length || 0) - ((topo.pillars || []).filter(p => p?.ext).length);
  // Interior cross-bracing pillars (full_box, 2026-11-12 — `interior: true`, buildTopology above)
  // stand in the middle of the floor, not framing an opening — they don't get a curtain set like a
  // perimeter pillar does. frontPillarCount (half_box) already excludes back pillars the same way,
  // for the same reason (nothing to drape).
  const curtainPillarCount = topo.frontPillarCount
    || (Array.isArray(topo.pillars) ? topo.pillars.filter(p => !p?.interior && !p?.ext).length : pillarCount);
  const curtainPieces = curtainPillarCount * curtainsPerPillar;
  // FRONT EXTENSION (box only, rare): each side is a Single-U wing = 1 beam (extLen) + 1 NEW outer
  // pillar at height extH. The box's front-corner pillar is SHARED, so we don't re-count it (the
  // "−1 pillar per side" rule). Adds liza wrap fabric + the 2 new pillars to material counts.
  const extLen = Number(zc.trussFrontExt) || 0;
  let extPillars = 0, extCurtains = 0, extMaskingPieces = 0;
  if (extLen > 0) {
    const extH = Number(zc.trussFrontExtH) || (zc.dims?.H) || 0;
    const extWrapRft = (2 * extLen) + (2 * extH); // 2 side beams + 2 new pillars (shared excluded)
    const extWrapKg = Math.ceil(extWrapRft * (factors.kgPerRftWrap || 0.3) * 100) / 100;
    lizaWrapKg = Math.round((lizaWrapKg + extWrapKg) * 100) / 100;
    lizaKg = Math.round((lizaKg + extWrapKg) * 100) / 100;
    extPillars = 2; // 1 new pillar per side
    // Curtains: each of the 2 new pillars gets a curtain set (shared pillars already counted).
    extCurtains = extPillars * curtainsPerPillar;
    // Wall masking: when masking is on, each wing gets a masked wall (extLen wide → 13ft panels).
    if (zc.mkOn && /fabric/i.test(String(zc.mkT || ""))) extMaskingPieces = 2 * Math.max(1, Math.ceil(extLen / 13));
  }
  // Multiple identical trusses in one zone → all physical counts (fabric pieces, liza, curtains,
  // pillars) scale by quantity. Per-truss dimensions (maskL/W, physL/W) stay as a single truss.
  const qty = Math.max(1, zc.trussQty || 1);
  // "No fabric" on this truss (Build → Fabric card): a bare frame, no Liza/curtains/masking pieces
  // at all. Zeroed here, at the quantity source, so pricing (calcZoneFabricCost), Deal Check's
  // allocation panel and the truck count all follow without each needing its own check.
  const fab = zc.noFabric ? 0 : 1;
  // Build's Fabric card icons switch each drape part off on its own (zc.fabLiza / zc.fabCurtain,
  // default on): every reader — guest price, Deal Check's allocation, the truck count — follows.
  const lz = zc.fabLiza === false ? 0 : 1, ct = zc.fabCurtain === false ? 0 : 1;
  return {
    maskingPieces: (maskingPieces + extMaskingPieces) * qty * fab,
    maskL,             // §23 Phase 2.9e — outer footprint used for masking RFT
    maskW,
    // the running feet of the walls actually masked in fabric, for ONE truss (Deal Check's "RFT ÷ 13" note) - before
    // trussQty / No-fabric; maskingPieces above is the answer
    maskRft: Math.round(rft * 100) / 100,
    maskExtPieces: extMaskingPieces * fab, // the front extension's own wall pieces, per truss (added on top of maskRft ÷ 13)
    maskQty: qty,                          // × this many trusses
    lizaKg: Math.round((lizaKg * qty * fab * lz + platLiza) * 100) / 100, // total (wrap + ceiling + the platform's)
    platLizaKg: platLiza,                                                  // the platform's share of lizaKg (platformLizaKg)
    lizaWrapKg: Math.round(lizaWrapKg * qty * fab * lz * 100) / 100,    // wrap component (always present for any truss)
    lizaCeilingKg: Math.round(lizaCeilingKg * qty * fab * lz * 100) / 100, // ceiling component (Full Box only, else 0)
    lizaModel: fab && lz ? lizaModel : "none", // "none" | "wrap" | "wrap+ceiling"
    curtainPieces: (curtainPieces + extCurtains) * qty * fab * ct,
    curtainPillarCount: (curtainPillarCount + extPillars) * qty,
    physL: topo.physicalL,
    physW: topo.physicalW,
    pillarCount: (pillarCount + extPillars) * qty,
    density
  };
};

// Cost calc for a single fabric allocation (one colour) given stock split.
// Returns: {reusedQty, freshQty, reusedCost, freshCost, total, shortQty}
// Two owned grades per colour, stored on the SAME row: OLD stock in `qtyField` (e.g. stockKg) and NEW
// stock in `qtyField+"New"` (e.g. stockKgNew). Consumption order: owned OLD first (depreciating,
// cheaper) → owned NEW (premium rate) → anything beyond that.
// Owner ask (2026-10-15): there is no third "fresh purchase" tier any more. A separate purchase-price
// × markup% for going short was never actually billed to the client (Deal Check tracked it purely as
// an internal margin hit) AND was redundant with the New-stock rate, which already IS what Ambria
// charges for "had to source this some other way" — the same rate a salesperson now explicitly opts
// into via the per-truss Old/New fabric toggle (see calcZoneFabricCost). So anything beyond owned
// Old+New stock simply bills at the New rate too — one premium tier, not two. purchasePrice/
// freshMarkupPct are kept as parameters for call-site compatibility but no longer used.
export const calcFabricAllocCost = (qty, colour, stockArray, qtyField, rentalRate, purchasePrice, freshMarkupPct, rentalRateNew) => {
  if (!qty || qty <= 0) return { reusedQty:0, reusedOldQty:0, reusedNewQty:0, freshQty:0, reusedCost:0, freshCost:0, total:0, shortQty:0 };
  const newField = qtyField + "New";
  const rows = (stockArray||[]).filter(s => s && s.colour === colour);
  const oldAvail = rows.reduce((s,r)=>s+(Number(r[qtyField])||0),0);
  const newAvail = rows.reduce((s,r)=>s+(Number(r[newField])||0),0);
  const oldRate = Number(rentalRate)||0;
  const newRate = (rentalRateNew === undefined || rentalRateNew === null || rentalRateNew === "") ? oldRate : (Number(rentalRateNew)||0);
  const reusedOldQty = Math.min(qty, oldAvail);
  let rem = qty - reusedOldQty;
  const reusedNewQty = Math.min(rem, newAvail);
  rem -= reusedNewQty;
  const freshQty = Math.max(0, rem);
  const reusedCost = reusedOldQty * oldRate + reusedNewQty * newRate;
  const freshCost  = freshQty  * newRate;
  return {
    reusedQty: reusedOldQty + reusedNewQty,
    reusedOldQty,
    reusedNewQty,
    freshQty,
    reusedCost: Math.round(reusedCost),
    freshCost:  Math.round(freshCost),
    total: Math.round(reusedCost + freshCost),
    shortQty: freshQty
  };
};

// Cost rollup across all colours in an allocation array. Returns totals + per-colour breakdown.
export const calcFabricAllocationTotal = (allocation, stockArray, qtyField, rentalRate, purchasePrice, freshMarkupPct, rentalRateNew) => {
  const allocs = Array.isArray(allocation) ? allocation : [];
  let total = 0, reusedCost = 0, freshCost = 0, totalShort = 0, reusedOldQty = 0, reusedNewQty = 0;
  const perColour = allocs.map(a => {
    const c = calcFabricAllocCost(a.qty, a.colour, stockArray, qtyField, rentalRate, purchasePrice, freshMarkupPct, rentalRateNew);
    total      += c.total;
    reusedCost += c.reusedCost;
    freshCost  += c.freshCost;
    totalShort += c.shortQty;
    reusedOldQty += c.reusedOldQty || 0;
    reusedNewQty += c.reusedNewQty || 0;
    return { colour: a.colour, qty: a.qty, ...c };
  });
  return { total, reusedCost, freshCost, totalShort, reusedOldQty, reusedNewQty, perColour };
};

// §23 Phase 2.9f (26 May 2026) — Auto-fill fabric allocation from function palette + IMS stock.
// Strategy: fuzzy-match palette anchor colour names against IMS stock-array colours.
// If matches found → pick the highest-stock matched colour, allocate full qty to it.
// If an anchor was picked but none fuzzy-matches stock → allocate to the anchor's own name (shows
// as a real shortfall, e.g. "Ivory — 0 in stock", not a silent substitution).
// If no anchor at all → fall back to highest-stock colour overall (largest pool).
// Returns: [{qty, colour}] allocation array, or [] if no stock at all.
export const fuzzyColourMatch = (anchorName, stockColourName) => {
  if (!anchorName || !stockColourName) return false;
  const a = String(anchorName).toLowerCase().trim();
  const b = String(stockColourName).toLowerCase().trim();
  if (a === b) return true;
  // substring either direction (handles "Mocha" vs "Mocha Brown")
  if (a.includes(b) || b.includes(a)) return true;
  return false;
};
// Resolve the anchor colours to fuzzy-match against for a given Fabric Palette. Build's own Fabric
// Palette control (StudioBuild.jsx) now lists real fabric-stock colour names directly, and lets a
// salesperson pick more than one (stored as a comma-joined string, e.g. "Rose Gold, Ivory" — the same
// compound-string convention "White & Gold" already used, which StudioSummary.jsx's own client-facing
// swatches already split on this exact regex). Older deals can still carry a named Palette Catalogue
// entry (pObj.anchorColours) or a single legacy value — both keep working. Splitting the fallback
// string (rather than using it as one whole anchor, as this used to) means EVERY colour picked
// becomes its own anchor, so autoFillFabricAllocation can match any of them, not just the first.
// A name with no matching fabric colour configured at all (e.g. "Baby Pink" with no pink Liza/
// Masking/Curtain stock) still correctly falls through to the real "highest stock overall" fallback —
// this doesn't invent a match that isn't there, it just stops throwing away the matches that are free.
// Only the colours ticked (owner ask 2026-12-07: "jo select krenge wahi uthana, preset se nahi"): a name that is also a Palette
// Catalogue preset ("Ivory & Navy Blue") is NOT swapped for the preset's anchor colours (that preset also held Magenta, which the
// Setup Book printed while Build showed Ivory and Navy Blue). paletteCatalogue is kept in the signature, unused.
// (defined below, after parseFabricPalette)
// ═══ Fabric Palette per-material tagging (owner ask, 2026-10-17) ═══
// Picking "White, Maroon" in Build used to mean "try both against EVERY fabric (Liza/Masking/
// Curtain) and let each one's own stock decide" — fine until a salesperson actually wants Maroon
// reserved for Curtains specifically while Liza stays White, even though both colours happen to
// exist in both stocks. A colour can now carry an optional material tag, encoded the same
// compound-string way as the plain colour list — "White:LM, Maroon:C" — so parsing an untagged
// legacy string (or a bare name within a new one) still means "every material", unchanged.
export const FABRIC_MATERIAL_CODES = { liza: "L", masking: "M", curtain: "C" };
const FABRIC_MATERIALS = ["liza", "masking", "curtain"];
// "White:LM, Maroon:C" → [{name:"White",materials:["liza","masking"]},{name:"Maroon",materials:["curtain"]}].
// A bare name (no colon) comes back with materials: null, meaning "every material" — today's
// behaviour, and what every pre-existing saved deal's plain comma/"&"/"/" list still parses to.
export const parseFabricPalette = (raw) => {
  const s = String(raw || "").trim();
  if (!s || /^custom$/i.test(s)) return [];
  return s.split(/[,&/]+/).map((p) => p.trim()).filter(Boolean).map((p) => {
    const [name, codes] = p.split(":").map((x) => x.trim());
    if (!name) return null;
    if (!codes) return { name, materials: null };
    const up = codes.toUpperCase();
    const materials = FABRIC_MATERIALS.filter((m) => up.includes(FABRIC_MATERIAL_CODES[m]));
    return { name, materials: materials.length ? materials : null };
  }).filter(Boolean);
};
// eslint-disable-next-line no-unused-vars
export const anchorsForPalette = (paletteCatalogue, paletteName) => parseFabricPalette(paletteName).map((c) => c.name);
// Inverse of parseFabricPalette — all 3 materials (or untagged/null) serializes back to a bare
// name, so a colour nobody has narrowed down keeps reading exactly as it always did.
export const stringifyFabricPalette = (colors) => {
  const list = (colors || []).filter((c) => c && c.name);
  if (list.length === 0) return "Custom";
  return list.map((c) => {
    if (!c.materials || c.materials.length === 0 || c.materials.length >= FABRIC_MATERIALS.length) return c.name;
    const codes = c.materials.map((m) => FABRIC_MATERIAL_CODES[m]).filter(Boolean).join("");
    return codes ? `${c.name}:${codes}` : c.name;
  }).join(", ");
};
// Material-aware anchorsForPalette — only the colours tagged for THIS material (or untagged,
// meaning "every material") become anchors for it, so autoFillFabricAllocation for Masking never
// gets handed a colour the salesperson explicitly reserved for Curtains only. A named Palette
// Catalogue preset (pObj.anchorColours) has no per-material concept and keeps applying everywhere,
// same as anchorsForPalette.
// eslint-disable-next-line no-unused-vars
export const anchorsForPaletteByMaterial = (paletteCatalogue, paletteName, material) => {
  return parseFabricPalette(paletteName).filter((c) => !c.materials || c.materials.includes(material)).map((c) => c.name);
};
// An anchor is a colour name, or { name, pct } when the salesperson set a ratio between colours (Build's Fabric card,
// zc.lizaColour "Ivory:60, Gold:40" - owner ask 2026-11-14).
const anchorName = (a) => (a && typeof a === "object" ? String(a.name || "") : String(a || ""));
export const autoFillFabricAllocation = (totalQty, paletteAnchors, stockArray, qtyField) => {
  if (!totalQty || totalQty <= 0) return [];
  const stocks = Array.isArray(stockArray) ? stockArray.filter(s => s && s.colour) : [];
  if (stocks.length === 0) return []; // No colours configured at all
  const anchors = Array.isArray(paletteAnchors) ? paletteAnchors : [];
  // 1. Each anchor's stock colour: the highest-stock IMS colour fuzzy-matching it (one entry per distinct colour, in palette order).
  const matched = [];
  // An exact name wins first: "Orange" is Orange, never "Rust Orange" just because that one has more stock (browser QA
  // 2026-12-12 - Orange's Old stock was never used up). Only with no exact name does the loose match pick the highest stock.
  const nameKey = (v) => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const a of anchors) {
    let best = null;
    const exact = stocks.filter((s) => nameKey(s.colour) === nameKey(anchorName(a)));
    for (const s of (exact.length ? exact : stocks)) {
      if (fuzzyColourMatch(anchorName(a), s.colour)) {
        const stockVal = Number(s[qtyField]) || 0;
        if (!best || stockVal > best.stockVal) best = { colour: s.colour, stockVal, pct: a && typeof a === "object" ? Number(a.pct) || 0 : null };
      }
    }
    if (best && !matched.some((m) => m.colour === best.colour)) matched.push(best);
  }
  // A ratio set between the colours: each its share of the whole units (largest remainder), over the colours that have stock.
  if (matched.length > 1 && matched.every((m) => m.pct !== null) && matched.some((m) => m.pct > 0)) {
    const total = Math.max(0, Math.round(Number(totalQty) || 0));
    const sumPct = matched.reduce((t, m) => t + m.pct, 0);
    const raw = matched.map((m) => total * m.pct / sumPct);
    const share = raw.map(Math.floor);
    let left = total - share.reduce((t, v) => t + v, 0);
    raw.map((r, i) => [r - share[i], i]).sort((x, y) => y[0] - x[0]).forEach(([, i]) => { if (left > 0) { share[i] += 1; left -= 1; } });
    return matched.map((m, i) => ({ qty: share[i], colour: m.colour })).filter((a) => a.qty > 0);
  }
  // Several palette colours share the fabric evenly (owner ask 2026-11-11: a "Black, Maroon" palette put every row in Maroon,
  // the one with more stock, and Black never reached Planning). Whole units; what does not divide goes to the colours with the
  // most stock first. One colour takes it all, as before. A palette colour this fabric has no stock row for takes no share.
  if (matched.length === 1) return [{ qty: totalQty, colour: matched[0].colour }];
  if (matched.length) {
    const total = Math.max(0, Math.round(Number(totalQty) || 0));
    const n = matched.length;
    const base = Math.floor(total / n);
    let extra = total - base * n;
    const share = new Map(matched.map((m) => [m.colour, base]));
    [...matched].sort((x, y) => y.stockVal - x.stockVal).forEach((m) => { if (extra > 0) { share.set(m.colour, share.get(m.colour) + 1); extra -= 1; } });
    return matched.map((m) => ({ qty: share.get(m.colour), colour: m.colour })).filter((a) => a.qty > 0);
  }
  // 2. An explicit colour WAS picked (anchors non-empty) but nothing in stock matches it — surface
  // the shortfall against the colour actually wanted (e.g. "Ivory") rather than silently
  // substituting a completely different colour that happens to have stock (e.g. "Black") and
  // reporting it as fine. The old behaviour here made Ivory requirements quietly disappear into
  // whatever colour had the most stock, with no sign anywhere that a substitution had happened.
  if (anchors.length > 0) {
    return [{ qty: totalQty, colour: anchorName(anchors[0]) }];
  }
  // 3. No colour preference at all — fall back to whatever has the most stock.
  const bestOverall = stocks.reduce((best, s) => {
    const v = Number(s[qtyField]) || 0;
    return (!best || v > best.stockVal) ? { colour: s.colour, stockVal: v } : best;
  }, null);
  if (bestOverall) {
    return [{ qty: totalQty, colour: bestOverall.colour }];
  }
  return [];
};

// The colour(s) a truss row's fabric of one material really goes in. A colour saved on the row (picked by hand in Deal Check) is kept - but only while it still
// agrees with the function's Fabric Palette: a saved allocation naming a colour that none of the palette's anchors for this material allows is a leftover from
// an earlier palette (Build's Fabric Palette was changed since) and is ignored, so the palette decides. With no palette picked (no anchors), a saved allocation
// stands as it always did. `existing` is row[allocField].
// The colour(s) a truss row's fabric of one material is meant to go in: for Wall Masking, the ONE colour the salesperson picked on the
// truss in Build (zc.mkColour, "🎨 Colour") when there is one - it was read only by Build itself, so Deal Check, Planning and the Setup
// Book split the masking over the Fabric Palette's colours instead (owner report 2026-11-13: "masking in pdf incorrect"). Else the
// palette's anchors for that material, as before. Liza and velvet curtains have their own pick on the Fabric card's icon menu
// (zc.lizaColour / zc.curtainColour, owner ask 2026-11-14), read the same way. Liza / curtains can be split over several colours
// with a ratio ("Ivory:60, Gold:40", the Flower Palette's format - parseFlowerPalette); those come back as { name, pct } anchors.
const PICKED_COLOUR_FIELD = { masking: "mkColour", liza: "lizaColour", curtain: "curtainColour" };
export const fabricAnchorsForRow = (row, material, paletteAnchors) => {
  const field = PICKED_COLOUR_FIELD[material];
  const picked = field ? String(row?.[field] || "").trim() : "";
  if (!picked) return Array.isArray(paletteAnchors) ? paletteAnchors : [];
  if (material === "masking") return [picked];
  const list = parseFlowerPalette(picked);
  return list.length > 1 ? list.map((c) => ({ name: c.name, pct: c.pct })) : list.map((c) => c.name);
};

export const resolveFabricAllocation = (existing, totalQty, paletteAnchors, stockArray, qtyField) => {
  const anchors = Array.isArray(paletteAnchors) ? paletteAnchors : [];
  // A ratio picked between colours decides the split itself - an allocation saved earlier (Deal Check) is not kept over it.
  const ratioSet = anchors.some((a) => a && typeof a === "object");
  if (!ratioSet && Array.isArray(existing) && existing.length > 0) {
    const agrees = anchors.length === 0 || existing.every((a) => anchors.some((an) => fuzzyColourMatch(anchorName(an), a?.colour)));
    if (agrees) return existing;
  }
  return autoFillFabricAllocation(totalQty, anchors, stockArray, qtyField);
};

// ═══ Direct-add mandi elements (owner ask, 2026-10-17) ═══ A raw mandi commodity is normally only
// ever priced through a recipe/blend — never added to a build as its own element. "Loose Petals"
// was the one named exception (by the kg, variant picked afterward on the card). Generalized here:
// any mandi item the Mandi Prices admin has given a markup (its selling price over cost when
// billed directly, e.g. straight sale of a raw flower) becomes directly addable the same way,
// instead of staying a single hardcoded name forever. Loose Petals keeps working unconditionally
// even if it's never given a markup (billed at bare mandi cost, same as always).
export const isDirectMandiElement = (m) => {
  const name = String(m?.name || "").trim().toLowerCase();
  return name === "loose petals" || Number(m?.markup) > 0;
};

// ═══ Build's "🌸 + Add flowers" (owner ask 2026-11-18) ═══
// A card for ONE loose mandi flower, picked from every flower in IMS Mandi except the greens, booked in that flower's own unit
// (bundle / kg …) and billed at twice the mandi rate. Marked on the element as `flowerPick: true` (it is otherwise a plain
// el.mandiId element - same Deal Check / IMS floral flow as Jaimala or Loose Petals).
export const FLOWER_PICK_RATE_MULTIPLIER = 2;
// By IMS Mandi CATEGORY only (owner, 2026-11-18: "greens chhodke sab"): "Greens" and "Premium greens" are left out, every other
// category - Imported / local / Cut / Ladi / Loose flowers, drysticks, Jaimala … - is in, whatever a flower's own type says.
export const isGreenMandi = (m) => /\bgreen(s|ery)?\b/i.test(String(m?.flowerCat || ""));
// Jaimala (its own category) and every item already addable on its own at its own markup (isDirectMandiElement - Jaimala,
// Loose Petals …) stay out too (owner, 2026-11-18): they have their own entry in "+ Add element" and must not show at 2x as well.
// "Other" (IMS Mandi's catch-all - floral foam, wire, banana tree…) stays out too (owner ask 2026-11-18).
export const isFlowerPickChoice = (m) => !!m?.id && !isGreenMandi(m) && !/\bjaimala\b/i.test(String(m?.flowerCat || "")) && !/^\s*other\s*$/i.test(String(m?.flowerCat || "")) && !isDirectMandiElement(m);
// What one unit of a mandi element bills at: a picked flower 2x the mandi rate; any other direct mandi item its own Markup %.
// base: the chosen variant's price, else the flower's (getElPriceFromMandi).
export const mandiElUnitPrice = (el, parent, base) => {
  const b = Number(base) || 0;
  if (el?.flowerPick) return Math.round(b * FLOWER_PICK_RATE_MULTIPLIER);
  return Math.round(b * (1 + (Number(parent?.markup) || 0) / 100));
};
// The rate a flower card will bill when picked: a one-colour flower is given that colour (placeFlowerPick), so its price.
export const flowerPickRateOf = (m) => {
  const v = Array.isArray(m?.colorVariants) && m.colorVariants.length === 1 ? m.colorVariants[0] : null;
  return mandiElUnitPrice({ flowerPick: true }, m, (v || m)?.currentPrice);
};

// ═══ Flower Palette colour-ratio (owner ask, 2026-10-17) ═══
// Build's Flower Palette control now allows picking MORE than one colour, with a ratio between
// them — unlike Fabric Palette (which just widens the set of anchors autoFillFabricAllocation can
// match, no split), the artificial-bunch cost genuinely needs to be DIVIDED between colours, so a
// ratio has to travel with the selection. Stored the same "compound string" way Fabric Palette
// already established (StudioSummary.jsx's own client-facing swatches split "White & Gold" on
// this exact regex) — extended with an optional ":pct" per colour. A single colour is still
// stored bare ("Maroon"), so every existing saved deal keeps reading exactly as before.
//
// parseFlowerPalette: "Maroon:60, White:40" → [{name:"Maroon",pct:60},{name:"White",pct:40}].
// A bare name (no colon) or a plain legacy string both come back as a single 100% entry. Ratios
// are always normalized to sum to 100 — a partial/garbled or all-missing ratio falls back to an
// even split across however many colours are named, rather than silently dropping one.
export const parseFlowerPalette = (raw) => {
  const parts = String(raw || "").split(",").map((p) => p.trim()).filter(Boolean);
  const parsed = parts.map((p) => {
    const [name, pctStr] = p.split(":").map((x) => x.trim());
    return { name, pct: pctStr !== undefined && pctStr !== "" ? Number(pctStr) || 0 : null };
  }).filter((p) => p.name);
  if (parsed.length === 0) return [];
  const allGiven = parsed.every((p) => p.pct !== null);
  const totalGiven = parsed.reduce((s, p) => s + (p.pct || 0), 0);
  if (allGiven && totalGiven > 0) {
    return parsed.map((p) => ({ name: p.name, pct: Math.round((p.pct / totalGiven) * 1000) / 10 }));
  }
  const evenPct = Math.round((100 / parsed.length) * 10) / 10;
  return parsed.map((p, i) => ({ name: p.name, pct: i === parsed.length - 1 ? Math.round((100 - evenPct * (parsed.length - 1)) * 10) / 10 : evenPct }));
};
// Serializes back to the compound string Build's control stores in clientFlowerPalette /
// extraFunctions[i].flowerPalette — the inverse of parseFlowerPalette above.
export const stringifyFlowerPalette = (colors) => {
  const list = (colors || []).filter((c) => c && c.name);
  if (list.length === 0) return "";
  if (list.length === 1) return list[0].name;
  return list.map((c) => `${c.name}:${c.pct}`).join(", ");
};
// Deal Check's artificial-bunch "Color Split" default. Fuzzy-matches each Flower Palette colour
// (reusing fuzzyColourMatch above, the same matcher Fabric Palette's own auto-fill relies on)
// against the names of IMS inventory items in the "Artificial Flower Bunch" sub-category, and
// divides totalKg between whichever item matched each colour, in the palette's own ratio. A
// colour with no matching inventory item (e.g. "Pastel" with no such item stocked) just gets no
// row — never guesses a substitute, same "don't invent a match that isn't there" rule
// anchorsForPalette documents for fabric. artItems = [{id, name}, …]; returns the same
// {itemId, name, colour, qty, photo} shape the manual "Split Colors" picker already builds.
// The stock item a palette colour goes to: an exact name first (case and spaces ignored), else the first fuzzy match - so "White"
// is White, not "Off-White" listed above it (review 2026-12-11: White read as Off-White's empty stock). Shared by Deal Check's
// colour split, the artificial-stock billing and Build's palette strike (lib/studio/artStockFallback.js), so all three agree.
export const bestColourItem = (colourName, items) => {
  const list = Array.isArray(items) ? items : [];
  const key = (v) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  const k = key(colourName);
  if (!k) return null;
  return list.find((it) => key(it?.name) === k) || list.find((it) => fuzzyColourMatch(colourName, it?.name)) || null;
};
export const autoSplitArtificialByPalette = (totalKg, paletteColors, artItems) => {
  const items = Array.isArray(artItems) ? artItems : [];
  const colors = Array.isArray(paletteColors) ? paletteColors : [];
  if (!(totalKg > 0) || colors.length === 0 || items.length === 0) return [];
  const rows = [];
  colors.forEach((c) => {
    const match = bestColourItem(c.name, items);
    if (!match) return;
    const qty = Math.round(totalKg * (c.pct / 100) * 100) / 100;
    if (qty <= 0) return;
    rows.push({ itemId: match.id, name: match.name, colour: match.name, qty, photo: match._photo || "" });
  });
  return rows;
};

// ═══ Fabric rental cost (Ops handoff 05 Jun 2026; simplified 2026-10-15) ═══
// Total fabric rental cost for a zone — Liza + Wall Masking + Velvet Curtains. Batta is separate
// (already in truss structure cost) — fabric is an additional, distinct cost.
// Owner ask (2026-10-15): no more auto-detected stock-availability shortfall for pricing purposes —
// there was never a way for a salesperson to actually SEE or choose which fabric grade they were
// being billed for, so it just silently picked whichever colour had the most stock. Now a flat,
// explicit choice per truss row: zCfg.useNewFabric (default false = Old stock rate). Whichever the
// salesperson ticks is what's billed, full qty, no stock-quantity check at all — the same formula
// Build and Deal Check's zone rollup both read, so neither can disagree with the other.
// paletteAnchors is kept as a parameter for call-site compatibility but no longer used (colour/stock
// matching is now Deal Check's own per-colour allocation panel's concern, not pricing's).
// What the GUEST pays for drape fabric (Liza / velvet / wall panels), as a multiple of its rental
// cost above. Set live in IMS Admin → Truss & Masking Rates → Liza / Velvet (settings key
// `fabricMultiplier`, carried in structRates); 3× until an admin sets it. Applied only on the
// guest-price side (calcStructCost and Build's Fabric card) — Deal Check reads calcZoneFabricCost
// directly as Ambria's own cost, unscaled.
export const GUEST_FABRIC_MULTIPLIER = 3;
export const guestFabricMultiplier = (rates) => {
  const v = rates?.fabricMultiplier;
  if (v === undefined || v === null || v === "") return GUEST_FABRIC_MULTIPLIER;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : GUEST_FABRIC_MULTIPLIER;
};
// Deal Check's own per-truss "x N" on each fabric line (row.dcFabricMult = {masking, liza, curtain}),
// Ambria's cost side only - blank/missing = 1. Never read by the guest price.
export const dcFabricMultOf = (row, part) => {
  const v = row?.dcFabricMult?.[part];
  if (v === undefined || v === null || v === "") return 1;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 1;
};
// Loose Liza / Masking / Curtain (Build's "Loose fabric" rows on the Fabric card, 2026-11-02 owner
// ask): a colour + exact qty the salesperson adds by hand, independent of this truss's own geometry
// (an extra loose drape elsewhere, say) — NOT scaled by trussQty/noFabric/fabLiza/fabCurtain, which
// only govern the automatic per-truss wrap/ceiling/curtain counts calcZoneFabric derives. Kept as its
// own explicit-colour list (zCfg.looseFabric: [{kind,colour,qty}]) rather than folded into calcZoneFabric's
// own totals, so a caller that needs the colour (DealCheckOverlay's fabricPlan) can bill it to the
// colour the salesperson actually picked instead of losing it to the Fabric Palette's auto-match.
// Two independent lists, both billed: looseFabric (the truss card's Fabric group) and elLooseFabric (the Elements panel's own
// "Loose fabric" editor) - owner ask 2026-12-02: the two editors must NOT mirror each other.
export const looseFabricRows = (zCfg) => [
  ...(Array.isArray(zCfg?.looseFabric) ? zCfg.looseFabric : []),
  ...(Array.isArray(zCfg?.elLooseFabric) ? zCfg.elLooseFabric : []),
];
export const looseFabricQty = (zCfg) => {
  // the kit's cloth is in the kit's own rate (owner pick 2026-12-04), so it never adds to the fabric bill
  const rows = looseFabricRows(zCfg).filter((r) => !r?.inKit);
  const sum = (kind) => rows.filter((r) => r?.kind === kind).reduce((s, r) => s + (Number(r.qty) || 0), 0);
  return { liza: sum("liza"), masking: sum("masking"), curtain: sum("curtain") };
};
// mults (optional): { masking, liza, curtain } - Deal Check passes the row's own dcFabricMult; the
// guest price (calcStructCost, Build) never does, so it is always 1x there.
// One fabric kind's own ₹/unit at a given tier — New falls back to Old whenever the admin has left
// the New rate blank (same rule calcZoneFabricCost's own addFab always applied inline; pulled out so
// the Buying tab's "≈ ₹ at the Old/New rate" informational line reads off the exact same number Deal
// Check actually bills, instead of a second copy of this fallback logic drifting from it).
const FABRIC_RATE_KEYS = { liza: ["lizaKgRate", "lizaKgRateNew"], masking: ["maskingPieceRate", "maskingPieceRateNew"], curtain: ["curtainPieceRate", "curtainPieceRateNew"] };
export const fabricRentalRate = (rates, kind, tier) => {
  const keys = FABRIC_RATE_KEYS[kind];
  if (!keys) return 0;
  const [oldKey, newKey] = keys;
  const oldRate = Number(rates?.[oldKey]) || 0;
  if (tier !== "new") return oldRate;
  const newRaw = rates?.[newKey];
  return (newRaw === undefined || newRaw === null || newRaw === "") ? oldRate : (Number(newRaw) || 0);
};

// newShare (optional, lib/studio/fabricOldFirst.js fabricNewOverflow's row entry): an Old-tier row past the colour's Old stock on its
// date - { liza, masking, curtain } is the qty past it, oldQty the qty that stays at Old. That part bills at the New rate (owner ask
// 2026-12-09: Old stock first, then New). Without it, the whole row bills at its one tier's rate, as always.
export const fabricNewPart = (newShare, kind, totalQty) => {
  const over = Number(newShare?.[kind]) || 0;
  if (!(over > 0) || !(totalQty > 0)) return 0;
  const oldQty = Number(newShare?.oldQty?.[kind]);
  const past = Number.isFinite(oldQty) ? Math.max(0, totalQty - oldQty) : over;
  return Math.min(over, past, totalQty);
};
export const calcZoneFabricCost = (zCfg, trussInv, paletteAnchors, density, mults, newShare) => {
  if (!zCfg || !trussInv) return 0;
  // FOC truss - its drape, masking and loose fabric are already up at the venue; a platform's own Liza is still billed
  // (calcZoneFabric gives only that for a FOC truss)
  const trussFoc = isTrussFoc(zCfg);
  const fab = calcZoneFabric(zCfg, trussInv, density || "moderate");
  const loose = trussFoc ? { liza: 0, masking: 0, curtain: 0 } : looseFabricQty(zCfg);
  const rates = trussInv.rates || {};
  const tier = zCfg.useNewFabric ? "new" : "old";
  let cost = 0;
  const addFab = (totalQty, kind) => {
    if (!totalQty || totalQty <= 0) return;
    const m = dcFabricMultOf({ dcFabricMult: mults }, kind);
    const atNew = tier === "old" ? fabricNewPart(newShare, kind, totalQty) : 0;
    cost += ((totalQty - atNew) * fabricRentalRate(rates, kind, tier) + atNew * fabricRentalRate(rates, kind, "new")) * m;
  };
  addFab(fab.maskingPieces + loose.masking, "masking");
  addFab(fab.lizaKg        + loose.liza,    "liza");
  addFab(fab.curtainPieces + loose.curtain, "curtain");
  return cost;
};

// What the platform's own Liza (platformLizaKg) adds to a zone's fabric bill, at the zone's Old / New tier and - when the colour's Old
// stock runs out on the date (newShare, "<zone>|0") - with the part past it at the New rate: the whole row's fabric minus the row
// without the platform's Liza. So the truss's own figure (_noPlatLiza) + this = the bill, and a platform with no truss leaves nothing
// on the Truss & Masking tile (owner report 2026-12-24: empty truss showing Rs1,375 - 3.74 kg platform Liza billed at the New rate).
export const platformLizaFabricCost = (zc, trussInv, density, newShare) => {
  if (!zc || !trussInv || !(platformLizaKg(zc) > 0)) return 0;
  const d = density || zc.drapeDensity || "moderate";
  return Math.max(0, calcZoneFabricCost(zc, trussInv, [], d, undefined, newShare) - calcZoneFabricCost({ ...zc, _noPlatLiza: true }, trussInv, [], d, undefined, newShare));
};

// Guest Repeat discount on the drape fabric, per part. Fabric is consumed, so the truss's Repeat
// chip never touches it (calcStructCost); instead each Fabric-card icon carries its own Repeat flag
// (row.fabLizaRep / row.fabCurtainRep), and only that part's share of the guest price (× mult, the
// IMS guest multiplier) comes off at `pct`. Wall-masking pieces are not a part and stay full price.
// Owner ask (2026-11-14): marking the zone's Truss & Masking chip Repeat marks Liza and curtains Repeat
// too, the way masking follows it (maskingRepeatOn): a flag left untouched follows `trussRepeat`, true
// is Repeat regardless, false is an explicit "not Repeat" even with the chip on.
export const fabricPartRepeatOn = (row, repKey, trussRepeat) => !!row && row[repKey] !== false && (row[repKey] === true || !!trussRepeat);
export const fabricRepeatDiscount = (row, trussInv, density, mult, pct, trussRepeat = false, newShare) => {
  const lizaRep = fabricPartRepeatOn(row, "fabLizaRep", trussRepeat);
  const curtainRep = fabricPartRepeatOn(row, "fabCurtainRep", trussRepeat);
  if (!row || !trussInv || row.noFabric || !(lizaRep || curtainRep)) return 0;
  const whole = calcZoneFabricCost(row, trussInv, [], density, undefined, newShare);
  let off = 0;
  if (lizaRep && row.fabLiza !== false) off += whole - calcZoneFabricCost({ ...row, fabLiza: false }, trussInv, [], density, undefined, newShare);
  if (curtainRep && row.fabCurtain !== false) off += whole - calcZoneFabricCost({ ...row, fabCurtain: false }, trussInv, [], density, undefined, newShare);
  return Math.round(off * (Number(mult) || 0) * (Number(pct) || 0) / 100);
};

// ── Wall masking: Repeat, per truss, like the fabric parts ──
// row.mkRep: true = the salesperson marked the masking Repeat, false = marked it NOT Repeat, undefined = not
// touched, in which case the masking follows the zone's Truss & Masking Repeat chip — which is how masking
// has always been discounted, so a deal built before this button keeps its price. Either way the discount only
// reaches the guest when the client-discount toggle is on (the caller passes a pct of 0 / skips it otherwise).
export const maskingRepeatOn = (row, trussRepeat) => !!row && row.mkRep !== false && (row.mkRep === true || !!trussRepeat);

// One fabric kind ("masking" | "liza" | "curtain") of one truss row: on Repeat or not - its own button in Build's Fabric card
// (mkRep / fabLizaRep / fabCurtainRep), else following the zone's Truss & Masking chip. What IMS Planning and Deal Check's fabric
// plan read, so a part taken off Repeat in Build is planned as new fabric there too (owner report 2026-12-03: masking removed
// from Repeat in Build still showed Repeat in IMS Planning).
export const fabricKindRepeatOn = (row, kind, trussRepeat) => (kind === "masking" ? maskingRepeatOn(row, trussRepeat)
  : kind === "liza" ? fabricPartRepeatOn(row, "fabLizaRep", trussRepeat)
  : kind === "curtain" ? fabricPartRepeatOn(row, "fabCurtainRep", trussRepeat)
  : !!trussRepeat);

// One truss row's masking price after the guest Repeat discount (pct %, rounded to the rupee like the
// other structural lines). Not Repeat → the price unchanged.
export const maskingGuestCost = (masking, row, trussRepeat, pct) => {
  const m = Number(masking) || 0;
  return maskingRepeatOn(row, trussRepeat) ? Math.round(m * (1 - (Number(pct) || 0) / 100)) : m;
};

// A zone's total masking after the discount: rows[i] is the truss row (the zone's own fields, then each extra
// truss), maskingByRow[i] its undiscounted masking price. calcStructCost sums it; the Masking card shows one row.
export const maskingAfterRepeat = (rows, maskingByRow, trussRepeat, pct) =>
  (rows || []).reduce((s, row, i) => s + maskingGuestCost((maskingByRow || [])[i], row, trussRepeat, pct), 0);

// ─── IMS field accessor shim (used by carpet cost) ───────────────────────────
const imsField = {
  category:    (i) => i?.category || i?.cat || "",
  subcategory: (i) => i?.subcategory || i?.subCat || "",
  rentalCost:  (i) => Number(i?.rentalCost ?? i?.price ?? 0) || 0,
  qtyOwned:    (i) => Number(i?.qtyOwned ?? i?.qty ?? 0) || 0,
  photos:      (i) => Array.isArray(i?.photoUrls) && i.photoUrls.length ? i.photoUrls : (i?.img ? [i.img] : []),
  dims:        (i) => i?.dims_LxWxH || null,
  sizeText:    (i) => i?.size || (() => { const d=i?.dims_LxWxH; return d ? [d.l,d.w,d.h].filter(Boolean).join(" × ")+(d.unit?" "+d.unit:"") : ""; })(),
};

// §26.18 — Carpet cost for a zone (salesperson picks a specific carpet item).
// Mirrors fabric: reused (owned sqft × rental rate) + fresh (shortfall sqft × purchase × markup%).
// Carpet sqft = zone floor area (L×W). rentalRate = item rental (₹/sqft); purchaseRate = item.cost (₹/sqft).
export const calcZoneCarpet = (zc, carpetItem, markupPct) => {
  const out = { needed: 0, reused: 0, fresh: 0, reusedCost: 0, freshCost: 0, cost: 0, rentalRate: 0, purchaseRate: 0 };
  if (!zc || !zc.cpT || zc.cpT === CARPET_OFF || !carpetItem || isPlatformFoc(zc)) return out;
  // No truss-dims (zc.dims) fallback — Carpet must never silently size itself off the truss's own
  // footprint; see StudioApp.jsx's calcStructCost for the full reasoning.
  const fd = zc.floorDims || {};
  // the 10 ft roll x Qty (taxonomy.carpetLaidDims) - the sqft the bill, the stock plan and the card's own "needed" use
  const needed = Math.round(carpetLaidDims(fd).area * Math.max(1, Math.round(Number(zc.plQty) || 1)));
  if (needed <= 0) return out;
  const owned = imsField.qtyOwned(carpetItem);
  const reused = Math.min(needed, owned);
  const fresh = Math.max(0, needed - owned);
  const rentalRate = imsField.rentalCost(carpetItem);
  const purchaseRate = Number(carpetItem.cost ?? carpetItem.purchaseCost ?? 0) || 0;
  const reusedCost = reused * rentalRate;
  const freshCost = fresh * purchaseRate * ((Number(markupPct) || 0) / 100);
  return { needed, reused, fresh, reusedCost, freshCost, cost: reusedCost + freshCost, rentalRate, purchaseRate };
};

// Returns total free for an item on a given date (inventory minus all-deal blocks for that date).
// Mirrors IMS getAvailableQty. blocksForDate is { [imsId]: totalBlockedQty }.
export function getStudioAvailable(item, blocksForDate) {
  if (!item) return 0;
  const blocked = (blocksForDate || {})[item.id] || 0;
  return Math.max(0, (Number(item.qty) || 0) - (Number(item.blocked) || 0) - blocked);
}

// ═══ PLATFORM (Deploy 2 §7.9 addendum, re-based onto Platform Config 2026-11-01) ═══
// Platform used to be tracked as two generic inventory items (TEN-00008 Platform Fatta / TEN-00009
// Platform Stand, a geometric fatta+stand tiling of the L×W footprint) — owner call: no longer
// tracked via those items at all (they're being deleted); platform now costs off Platform Config's
// own stock-weighted ₹/sqft, BLENDED across all configured rows regardless of material
// (platformAvgRatePerSqft with no material arg, lib/ims/platformEngine.js) — a zone's TRUSS material
// (iron/pole/aluminium) has nothing to do with which PLATFORM material (Wood/Iron) it draws from,
// and there's no per-booking signal for the latter, so every zone bills at the same blended rate
// (confirmed bug closed 2026-11-05: this used to key the rate off the zone's truss material, which
// meant a Pole/Aluminium zone's platform rate wouldn't resolve to any real stock bucket at all).
// Same one-aggregate-sqft-pool model the rest of this session's platform booking work uses (see
// that file's own header comment for why sqft, not discrete pieces). This only computes sqft/cost
// per zone row for DISPLAY — live per-zone stock availability isn't shown here any more (it was
// previously computed against the two retired items' real-time blocks); the authoritative stock
// check now happens once, date-aware and across every event sharing that date, at the moment a deal
// is actually marked Sold (scanTrussStockShortage, StudioApp.jsx) and in IMS's own Structure
// Planning dashboard — showing a second, necessarily-simpler live number here risked disagreeing
// with that real one.
// fns = collectAllFunctionData() output; dealCheckData = {trussInv, ...}.
export function buildPlatformPlan(fns, dealCheckData) {
  if (!Array.isArray(fns) || !dealCheckData) return null;
  const trussInv = dealCheckData.trussInv;
  const rate = platformAvgRatePerSqft(trussInv); // blended across all Wood + Iron stock — see comment above
  const perZone = {};
  fns.forEach((fn, fnIdx) => {
    if (!fn || !fn.zoneConfig || !fn.enabledEls) return;
    const enabledKeys = Object.keys(fn.enabledEls).filter(k => fn.enabledEls[k]);
    enabledKeys.forEach(zoneKey => {
      const zc = fn.zoneConfig[zoneKey];
      if (!zc) return;
      // Each zone can carry more than one platform footprint (row 0 = the zone's own scalar
      // plH/floorDims, plus any zc.extraPlatformRows added via "+ Add Platform") — one entry per row.
      const rows = [{ plH: zc.plH, floorDims: zc.floorDims || {}, plQty: zc.plQty, platformFoc: zc.platformFoc },
        ...(zc.extraPlatformRows || [])];
      rows.forEach((row, rowIdx) => {
        if (!row.plH || isPlatformFoc(row)) return; // FOC: already laid at the venue - nothing to supply
        const fd = row.floorDims || {};
        const L = Number(fd.L) || 0, W = Number(fd.W) || 0;
        if (L <= 0 || W <= 0) return;
        // How many identical footprints this row represents (Build's own Platform Qty field).
        const qty = Math.max(1, Math.round(Number(row.plQty) || 1));
        const sqft = L * W * qty;
        // Row 0 keeps the original 2-segment key (every existing single-lookup consumer targets this
        // exact key); extra rows get a 3rd segment so they don't collide.
        const key = rowIdx > 0 ? `${fnIdx}|${zoneKey}|${rowIdx}` : `${fnIdx}|${zoneKey}`;
        // Deck boards + stands this row actually resolves to (owner ask, 2026-12-03) — display only,
        // same real tiling solve the pull list/riser reservation already use, never a second guess.
        const { pieces, standCount } = platformPiecesAndStandFor(L, W, qty, row.plH, trussInv);
        perZone[key] = { fnIdx, zoneKey, rowIdx, plH: row.plH, L, W, qty, sqft, rate, cost: Math.round(sqft * rate), pieces, standCount };
      });
    });
  });
  return { perZone };
}


// A truss row's custom ceiling panel (an IMS item picked in Build's Custom Ceiling picker, row.customCeilingItemId): its
// rental (× its sub-category's scaling factor) × how many - the count picked with it (row.customCeilingQty, owner ask
// 2026-10-31), else one per truss in the row, one when the row's Truss Qty is 0. The same count Deal Check and the IMS
// book use. 0 with no ceiling picked or the item not found.
function customCeilingCharge(row, rates) {
  if (!row?.customCeilingItemId) return 0;
  const ceilingItem = (rates?.imsInventory || []).find((i) => i.id === row.customCeilingItemId);
  if (!ceilingItem) return 0;
  const ceilingQty = Number(row.customCeilingQty) > 0 ? Number(row.customCeilingQty) : Math.max(1, row.trussQty || 1);
  return priceForInvItem(ceilingItem, rates?.rcFactorByKey, rates?.imsInventory) * ceilingQty;
}

// ═══ ONE TRUSS STRUCTURE'S COST ═══
// Moved out of StudioApp so the zone editor can price each truss card individually. It cannot
// import it from there: StudioApp imports StudioBuild, and the other direction would be a cycle.
// Two copies of a truss formula is how a card ends up disagreeing with the bill.
// One truss structure's own truss+masking cost. `row` is zc-shaped for row 0 ({dims, trT,
// trussType, trussQty, trussFrontExt, trussFrontExtH, trussBackDepth, mkOn, mkT, mkWalls, mkS}) or
// one entry of zc.extraTrussRows (same shape).
// `rates` bundles the live IMS Admin → Settings rates: { printMaterials, trussRates, maskingRates }.
export function trussRowCost(row, rates) {
  if (isTrussFoc(row)) return { truss: 0, masking: 0, ceiling: 0 }; // FOC - left at the venue, billed nothing (lib/studio/foc.js)
  // Explicit 0 (not just unset/falsy, which still means the normal single-truss default via the
  // Math.max(1, …) floors below) — a placeholder row: dims kept only to drive the Liza/Masking/
  // Curtain FABRIC demand (calcZoneFabric/calcZoneFabricCost, a separate calc untouched by this —
  // it still floors qty to 1), for a backdrop that uses no actual rental truss/masking structure
  // (e.g. a client-owned or pre-existing frame). No structure, no masking panel, no custom ceiling
  // item — zero billed cost for this row. `ceiling` included explicitly (not just truss/masking) —
  // Build's own Fabric card does `fabricCost + ceilingShown` (StudioBuild.jsx), and an undefined
  // `rowCost.ceiling` silently poisoned that sum to NaN, which fmt() then quietly displayed as "₹0" —
  // a real, non-zero Liza/curtain figure made invisible by one missing key on a 0-qty row, the exact
  // case the dims-only/no-truss-billed design is meant to still bill fabric for.
  // Truss Qty 0 = no truss structure billed (dims only) - but a custom ceiling picked on the row is its own panel with its
  // own count, so it is still charged (it priced ₹0 here while Deal Check and the IMS book both carried it: owner ask
  // 2026-10-31). Same count rule as below: the picker's count, else one.
  if (row.trussQty === 0) {
    const ceiling = customCeilingCharge(row, rates);
    return { truss: ceiling, masking: 0, ceiling };
  }
  // snapRowDimsForProduction is now a no-op (owner decision, 2026-11-04 — see its own comment) —
  // this reassignment is a harmless passthrough, kept so re-enabling the snap later is a one-line
  // change in that function alone, not a second edit here.
  row = rates?.trussInv ? snapRowDimsForProduction(row, rates.trussInv) : row;
  const d = row.dims || {};
  let truss = 0, masking = 0;
  // A Box truss needs all 3 dims. With only 2 dims filled it's physically a Single U, so price it at
  // the Single U rate even if the toggle still reads Box (stale from a 3-dim state or an older
  // saved zone) — "2 dims ⇒ Single U, 3 dims ⇒ Box".
  // Area + mode come from trussBaseArea so the Build card's cost caption is derived from the same
  // rule this charges on, rather than a second copy of it that can drift.
  const _base = trussBaseArea(row);
  const _trMode = _base.mode;
  const box = trussRateFor("box", row.trussMaterial, row.drapeDensity, rates?.trussRates, _base.area);
  const singleU = trussRateFor("singleU", row.trussMaterial, row.drapeDensity, rates?.trussRates, _base.area);
  // Custom ceiling — the salesperson picked a specific IMS inventory item (a printed ceiling panel)
  // instead of the fabric ceiling drape, so the ceiling portion of the Box rate doesn't apply and
  // that item's own rental (× its sub-category's scaling factor) is charged instead. Single U has
  // no ceiling concept (open-top structure), so its rate is never reduced this way.
  const hasCustomCeiling = !!row.customCeilingItemId;
  // "No fabric" (row.noFabric): the bare-frame rate from IMS Admin → Truss & Masking Rates'
  // "Without fabric" column. It already carries no drape, so there's no ceiling portion to take off.
  const boxRate = row.noFabric ? box.noFabricRate : hasCustomCeiling ? Math.max(0, box.rate - box.ceilingRate) : box.rate;
  const singleURate = row.noFabric ? singleU.noFabricRate : singleU.rate;
  if (_trMode === "box") {
    truss = _base.area * boxRate;
    // Optional FRONT EXTENSION (box only, rare): a Single U truss on EACH front side, priced at the
    // Single U rate = extension length × extension height. Its own height (can differ from the box).
    // The shared box-corner pillar saves material/fabric, NOT cost — so the rupee cost is the full
    // Single U area for both sides.
    const ext = Number(row.trussFrontExt) || 0;
    if (ext > 0) { const extH = Number(row.trussFrontExtH) || (d.H || 0); truss += 2 * ext * extH * singleURate; }
  }
  else if (_trMode === "singleU") { truss = _base.area * singleURate; }
  // Multiple identical trusses in one row (e.g. 3× Single U) — cost scales by quantity.
  truss *= Math.max(1, row.trussQty || 1);
  // `ceiling` is the custom ceiling panel's share of `truss` (already included in it), returned on
  // its own so Build's Fabric card can show it next to the drape it replaces.
  const ceiling = hasCustomCeiling ? customCeilingCharge(row, rates) : 0;
  truss += ceiling;
  // Custom masking — same idea as custom ceiling: a specific IMS inventory item (e.g. a printed
  // wall panel) replaces the flat sqft × material-rate masking cost for this row's masked walls.
  // Per-wall override: row.mkWallMat = {back:{matKey}|{customItemId}, left:..., right:...} lets
  // Back/Left/Right each pick their OWN material instead of sharing one for the whole truss. Only
  // engaged once at least one wall actually carries an override — with none set, this prices
  // IDENTICALLY to before (same two branches, untouched), so every truss saved before this existed
  // keeps its exact number. Once engaged, each wall prices independently: a flat-rate material by
  // its own sqft × rate, a custom item as one flat instance (matching how a whole-truss custom item
  // has always priced — a discrete panel, not something that scales with area).
  const wallMat = row.mkWallMat || {};
  const hasWallOverride = ["back", "left", "right"].some((w) => wallMat[w] && (wallMat[w].matKey || wallMat[w].customItemId));
  if (row.customMaskingItemId && !hasWallOverride) {
    const maskItem = (rates?.imsInventory || []).find((i) => i.id === row.customMaskingItemId);
    masking = maskItem ? priceForInvItem(maskItem, rates?.rcFactorByKey, rates?.imsInventory) * Math.max(1, row.trussQty || 1) : 0;
  } else if (row.mkOn && (row.mkT || hasWallOverride)) {
    const h = d.H || 0;
    const dL = d.L || d.S || 0, dW = d.W || d.S || 0;
    if (row.mkWalls) {
      const _trCfg = resolveTrussConfig({ dims: row.dims, trussType: row.trussType });
      const _cfg = _trCfg?.config || (row.trT === "box" ? "full_box" : "half_box");
      const _spanL = _trCfg?.spanFt || dL || dW;
      const _backDepth = row.trussBackDepth || 4;
      const wallSqft = {}; // wallId → sqft, for whichever walls are actually masked
      if (_cfg === "full_box") {
        if (row.mkWalls.back) wallSqft.back = dW * h;   // back wall spans the WIDTH
        if (row.mkWalls.left) wallSqft.left = dL * h;   // side walls span the DEPTH
        if (row.mkWalls.right) wallSqft.right = dL * h;
      } else if (_cfg === "half_box") {
        if (row.mkWalls.back) wallSqft.back = _spanL * h;
        if (row.mkWalls.left) wallSqft.left = _backDepth * h;
        if (row.mkWalls.right) wallSqft.right = _backDepth * h;
      } else if (_cfg === "u_only") {
        if (row.mkWalls.back) wallSqft.back = _spanL * h;
      }
      if (hasWallOverride) {
        // Each wall prices with ITS OWN material — its own override if set, else the truss's
        // shared mkT/customMaskingItemId (so a partially-customised truss, e.g. only Left
        // overridden, still prices Back/Right the normal shared way). A custom item is one flat
        // instance per wall (matches how a whole-truss custom item has always priced — a discrete
        // panel, not something that scales with area); a flat-rate material is its own sqft × rate.
        Object.entries(wallSqft).forEach(([wallId, sqft]) => {
          const ov = wallMat[wallId];
          const customId = ov?.customItemId || (!ov?.matKey ? row.customMaskingItemId : null);
          const matKey = ov?.matKey || (!ov?.customItemId ? row.mkT : null);
          if (customId) {
            const maskItem = (rates?.imsInventory || []).find((i) => i.id === customId);
            masking += maskItem ? priceForInvItem(maskItem, rates?.rcFactorByKey, rates?.imsInventory) : 0;
          } else if (matKey) {
            masking += sqft * maskingRateFor(matKey, rates?.maskingRates);
          }
        });
      } else {
        const w = Object.values(wallSqft).reduce((s, v) => s + v, 0);
        masking = w * maskingRateFor(row.mkT, rates?.maskingRates);
      }
    } else {
      const s = row.mkS || 1;
      let w = 0;
      if (row.trT === "box") { const dd = [dL, dW].sort((a, b) => b - a); if (s >= 1) w += dd[0] * h; if (s >= 2) w += dd[1] * h; if (s >= 3) w += dd[0] * h; }
      else { w = dW * h * s; }
      masking = w * maskingRateFor(row.mkT, rates?.maskingRates);
    }
    masking *= Math.max(1, row.trussQty || 1);
  }
  return { truss, masking, ceiling };
}
