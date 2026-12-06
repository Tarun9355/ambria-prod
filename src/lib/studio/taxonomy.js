import { isPlatformFoc } from "./foc.js";
// Event taxonomy + zone definitions (faithful to the reference Studio app).
// VERBATIM copies of the module-scope constants/helpers — only `export` added.
//
// NOTE on requested names that do not exist as module-scope in the reference:
//   - zoneKeys / zoneLabelsD : component-scope useMemo values (derive from zoneMeta
//     React state) — NOT pure, so cannot be extracted. The pure module-scope
//     analogues are ZONE_LABELS + EL_KEYS + ZONE_META + ZONE_PRESETS (included below).
//   - ZONE_DEFAULTS / SHIFT_LABELS : no such module-scope constant exists in the
//     reference. The shift constants that DO exist (CLIENT_SHIFTS_DD / SHIFT_LETTER)
//     are included verbatim below.

// ── Client shift dropdown (Commit 3 — pill display) ──
export const CLIENT_SHIFTS_DD = ["Morning","Lunch","Sundowner","Night"];
// A saved shift as the dropdown's option: one of the four as it is (any case), an older / LMS name as the one it means
// (Dinner / Late night → Night, Evening → Sundowner, Brunch → Lunch - the same buckets lib/ims/shiftWindows ranks by), anything else
// as itself, so a deal with a shift never reads "Select shift".
export const shiftForDropdown = (v) => {
  const t = String(v || "").trim();
  if (!t) return "";
  const k = t.toLowerCase().replace(/[^a-z]/g, "");
  const hit = CLIENT_SHIFTS_DD.find((s) => s.toLowerCase() === k);
  if (hit) return hit;
  return { dinner: "Night", latenight: "Night", evening: "Sundowner", brunch: "Lunch" }[k] || t;
};
export const SHIFT_LETTER = { Morning: "M", Lunch: "L", Sundowner: "S", Night: "N" }; // Commit 3 — pill display

export const FUNCTIONS=["Wedding","Reception","Sangeet","Cocktail","Haldi","Mehendi","Engagement","Anniversary"];
// Commit 3 taxonomy — length-safe fallback. Returns fallback when taxonomy list is missing OR empty array.
// Fixes the silent-bug where taxOr(taxonomy.eventType, FUNCTIONS) gives [] instead of FUNCTIONS when admin clears taxonomy.
export const taxOr = (arr, fb) => (Array.isArray(arr) && arr.length > 0) ? arr : fb;
// Concatenates lists in order, dropping case-insensitive repeats (first spelling wins).
export const mergeUniqueCI = (...lists) => {
  const seen = new Set(), out = [];
  for (const list of lists) for (const v of (list || [])) {
    const k = String(v || "").trim().toLowerCase();
    if (k && !seen.has(k)) { seen.add(k); out.push(v); }
  }
  return out;
};
export const MOODS=[
  {id:"royal",label:"Royal & Grand",emoji:"👑",colors:["#8B0000","#FFD700","#4A0E2B"]},
  {id:"modern",label:"Modern Minimal",emoji:"◻️",colors:["#1a1a2e","#e0e0e0","#fff"]},
  {id:"boho",label:"Boho Rustic",emoji:"🌿",colors:["#8B7355","#D4A574","#2D5016"]},
  {id:"traditional",label:"Traditional",emoji:"🪔",colors:["#B8860B","#DC143C","#FF8C00"]},
  {id:"fairytale",label:"Fairy Tale",emoji:"✨",colors:["#FFB6C1","#E6E6FA","#F0F8FF"]},
  {id:"luxe",label:"Luxe Opulent",emoji:"💎",colors:["#2C1810","#C9A96E","#1a1a2e"]},
  {id:"garden",label:"Garden Natural",emoji:"🌺",colors:["#228B22","#FFE4E1","#F5F5DC"]},
  {id:"minimalist",label:"Clean & White",emoji:"🤍",colors:["#fff","#f5f5f0","#d4d4d4"]},
];
export const PALETTES=[
  {id:"pastel",label:"Pastels",bg:"linear-gradient(135deg,#FFB6C1,#E6E6FA,#B0E0E6)"},
  {id:"red",label:"Royal Red",bg:"linear-gradient(135deg,#8B0000,#DC143C,#FF6347)"},
  {id:"gold",label:"Gold & Ivory",bg:"linear-gradient(135deg,#B8860B,#FFD700,#FFFFF0)"},
  {id:"white",label:"All White",bg:"linear-gradient(135deg,#FFFFF0,#FFF5EE,#F0F0F0)"},
  {id:"green",label:"Sage & Green",bg:"linear-gradient(135deg,#2E8B57,#98FB98,#F0FFF0)"},
  {id:"jewel",label:"Jewel Tones",bg:"linear-gradient(135deg,#4B0082,#006400,#8B0000)"},
  {id:"earth",label:"Earth Tones",bg:"linear-gradient(135deg,#8B7355,#D2B48C,#F5DEB3)"},
  {id:"blush",label:"Blush & Mauve",bg:"linear-gradient(135deg,#DDA0DD,#FFB6C1,#FFF0F5)"},
];
// ═══ MASTER ITEM CATALOG — single source of truth for all pricing ═══
// ═══ ZONE LABELS (replaces old ELEMENTS/ITEM_CATALOG/ZONE_ITEMS) ═══
export const ZONE_LABELS={
  stage:{label:"Stage",icon:"🎭"},
  entry:{label:"Entry & Passage",icon:"🚪"},
  lounge:{label:"Lounge",icon:"🛋️"},
  bar:{label:"Bar / Counter",icon:"🍸"},
  photobooth:{label:"Photo Op / Booth",icon:"📸"},
  vedi:{label:"Vedi / Mandap",icon:"🔥"},
  lighting:{label:"Lighting",icon:"💡"},
  ceiling:{label:"Ceiling",icon:"☁️"},
  tableDecor:{label:"Centre Pieces / Table Decor",icon:"🍽️"},
};
export const EL_KEYS=Object.keys(ZONE_LABELS);
export const TIERS=["simple","enhanced","premium"];
export const CATEGORIES=["Silver","Gold","Platinum"];
export const SPACES=["Indoor","Outdoor","Semi-Outdoor","Both"];
// The stored venue type "Both" means indoor + outdoor, but sitting next to the "All" pill (which
// clears the filter) it read as a second way of saying "no preference". Display only — the value
// saved on photos and videos is still "Both", so no tag migration and nothing to re-tag. Sort by
// this label too, so the combination lands between Indoor and Outdoor instead of ahead of both.
export const venueTypeLabel = (v) => (v === "Both" ? "Indoor + Outdoor" : v);

// ═══ TIER → CATEGORY MAPPING ═══
export const TIER_TO_CAT = { simple: "Silver", enhanced: "Gold", premium: "Platinum" };

// ══ ZONE PRICING ENGINE (from IMS Pricing Spec March 27 discussion) ══
export const ZONE_META = {
  stage:     {label:"Stage",        dimFields:["L","W","H"], defaultTruss:"box",     hasPlatform:true,  hasCarpet:true,  hasMasking:true},
  entry:     {label:"Entry & Passage", dimFields:["L","W","H"], defaultTruss:"singleU", hasPlatform:false, hasCarpet:true,  hasMasking:true},
  lounge:    {label:"Lounge",       dimFields:["L","W","H"], defaultTruss:"box",     hasPlatform:true,  hasCarpet:true,  hasMasking:true},
  bar:       {label:"Bar / Counter",dimFields:["L","W","H"], defaultTruss:null,      hasPlatform:true,  hasCarpet:true,  hasMasking:false},
  vedi:      {label:"Vedi / Mandap",dimFields:["L","W","H"], defaultTruss:"box",     hasPlatform:true,  hasCarpet:true,  hasMasking:true},
  photobooth:{label:"Photo Op",     dimFields:["L","W","H"], defaultTruss:"singleU", hasPlatform:false, hasCarpet:false, hasMasking:true},
  tableDecor: {label:"Table Decor",   dimFields:[],            defaultTruss:null,      hasPlatform:false, hasCarpet:false, hasMasking:false},
};
export const BASE_RATES={truss:{box:50,singleU:30},masking:{fabric:20,acrylic:100,flex:45,vinyl:90},platform:{"4in":30,"1ft":45},arch:{"2d":60,"3d":100},pillar:2000,glass:{"2d":120,"3d":180}};
// MASK_OPTS removed — it was a second, frozen copy of the masking list (with 2024 seed rates baked
// into `r`) that drifted from whatever the admin had actually set. Use maskingOptions(imsMaskingRates).
// Platform heights. The set is FIXED, so rows can't be added or removed — only their rate edited,
// exactly like truss and masking. Editable live from IMS Admin → Settings → 🪵 Platform Rates.
// (Until 2026-11-01 the "4in" key also zeroed a fatta/stand stand-count geometry calc — that
// calc is retired along with the Fatta/Stand inventory items it billed; see pricing.js's
// buildPlatformPlan. The height set itself stays fixed for now regardless.)
//
// PLAT_OPTS stays as the fallback shape and the source of the labels. Do NOT read `.r` from it for
// pricing or display — use platformOptions()/platformRateFor() so an admin's edit is honoured.
// Leaving a second hardcoded copy readable is how MASK_OPTS drifted from the admin's real rates.
export const PLAT_OPTS=[{id:"4in",l:"4 inch",r:30},{id:"1ft",l:"1ft–3ft",r:45}];
export const DEFAULT_PLATFORM_RATES = PLAT_OPTS.map((o) => ({ key: o.id, name: o.l, ratePerSqft: o.r }));

/** ₹/sqft for a platform height, from the admin's saved list, falling back to the seed rates. */
export function platformRateFor(key, platformRates) {
  const list = (Array.isArray(platformRates) && platformRates.length) ? platformRates : DEFAULT_PLATFORM_RATES;
  const row = list.find((r) => r.key === key) || DEFAULT_PLATFORM_RATES.find((r) => r.key === key);
  return Number(row?.ratePerSqft) || 0;
}

/**
 * The heights a salesperson can pick, in PLAT_OPTS shape ({id,l,r}) so call sites are unchanged.
 * Derived from the admin's saved list, so added/renamed/removed heights show up in Studio.
 *
 * Until 2026-11-01 the `4in` KEY also carried behaviour (zeroed a fatta/stand stand-count geometry
 * calc, now retired — see pricing.js's buildPlatformPlan). The panel still never lets the key
 * itself be renamed, only the label, so a deal priced against "4 inch" keeps resolving correctly
 * even after it's relabeled.
 *
 * A deleted height stays resolvable in platformRateFor above on purpose — a zone saved against it
 * keeps pricing at the seeded rate instead of silently dropping to ₹0. Deleting removes it from
 * the menu going forward; it does not rewrite priced history.
 *
 * Since migration 059, a deleted height's snapshot (deleted_catalogue, merged into `platformRates`
 * by withDeletedRates before this ever runs) carries its last admin-set rate forward instead of the
 * hardcoded seed above — only the two originally-seeded heights ("4in"/"1ft") still fall back to
 * DEFAULT_PLATFORM_RATES when no snapshot exists at all (e.g. deleted before 059 ever ran).
 */
export function platformOptions(platformRates) {
  const list = (Array.isArray(platformRates) && platformRates.length) ? platformRates : DEFAULT_PLATFORM_RATES;
  return list.map((r) => ({ id: r.key, l: r.name, r: Number(r.ratePerSqft) || 0 }));
}
export const ARCH_OPTS=[{id:"2d",l:"2D (Flat)",r:60},{id:"3d",l:"3D (Built-out)",r:100}];
export const GLASS_OPTS=[{id:"2d",l:"2D (Flat)",r:120},{id:"3d",l:"3D (Built-out)",r:180}];

// A venue's genset need used to be one fractional number (e.g. 0.5), multiplied straight against the
// 125 KVA rate — "half a 125 KVA genset" isn't a real, rentable thing, and it's why cost sheets showed
// nonsense like "0.5 units × ₹28,000". Venues now carry the actual whole-unit counts directly:
// genset125 (count of 125 KVA units) + genset62 (count of the smaller 62 KVA units).
//
// This only derives counts for a venue that hasn't been migrated to the new fields yet — 1 → one
// 125 KVA unit, 0.5 → one 62 KVA unit (the two values the old field was ever actually set to in
// practice), generalising to any 0.5 step in between (1.5 → one of each, 2 → two 125s, …). Once a
// venue is saved through the new per-type inputs it carries genset125/genset62 directly and this
// fallback never runs for it again.
export function resolveVenueGensets(v) {
  if (v && (typeof v.genset125 === "number" || typeof v.genset62 === "number")) {
    return { genset125: Number(v.genset125) || 0, genset62: Number(v.genset62) || 0 };
  }
  const legacy = typeof v?.gensets === "number" ? v.gensets : 1; // unset venues defaulted to 1 genset
  return { genset125: Math.floor(legacy), genset62: (legacy % 1 >= 0.5) ? 1 : 0 };
}

// Truss and masking rates used to be the fixed numbers in BASE_RATES above. They're now editable
// live from IMS Admin → Settings → 🏗️ Truss & Masking Rates — unlike Print Materials (a free-form
// list), truss shape/material and masking material are a FIXED small set tied to the geometry/
// pricing formulas elsewhere (box vs single-U truss math, per-wall masking area math), so the
// settings arrays are keyed by stable fields (not a free-form id) and rows can't be added/removed,
// only their rate edited. `settings.trussRates`/`settings.maskingRates` missing or not yet
// customized falls back to these same defaults, so nothing changes price until an admin edits one.
export const TRUSS_SHAPES=[{key:"box",label:"Box Truss"},{key:"singleU",label:"Single U Truss"}];
export const TRUSS_MATERIALS=[{key:"pole",label:"Pole"},{key:"aluminium",label:"Aluminium"},{key:"iron",label:"Iron"}];
export const DRAPE_DENSITIES=[{key:"minimum",label:"Minimum"},{key:"moderate",label:"Moderate"},{key:"dense",label:"Dense"}];
// One rate row per (shape × material × density) — 9 per shape, 18 total. `ceilingRatePerSqft` is
// the portion of `ratePerSqft` attributable to the ceiling drape specifically — when a zone picks a
// Custom Ceiling inventory item instead (see `customCeilingItemId` on a truss row), that portion is
// subtracted from the truss rate rather than charging for fabric drape AND a printed ceiling both.
// All 18 rows seed at the shape's old flat rate with ceilingRatePerSqft: 0, so pricing is identical
// to before this model existed until an admin actually customizes a specific cell.
export const DEFAULT_TRUSS_RATES = TRUSS_SHAPES.flatMap((shape) => TRUSS_MATERIALS.flatMap((material) => DRAPE_DENSITIES.map((density) => ({
  shape: shape.key, material: material.key, density: density.key,
  ratePerSqft: shape.key === "box" ? 50 : 30, ceilingRatePerSqft: 0,
}))));
export const DEFAULT_MASKING_RATES=[{key:"fabric",name:"Fabric",ratePerSqft:20},{key:"acrylic",name:"Acrylic",ratePerSqft:100},{key:"flex",name:"Flex",ratePerSqft:45},{key:"vinyl",name:"Vinyl",ratePerSqft:90}];

// Rate-list row -> object translation (migration 043: print_materials/carpet_materials/
// platform_rates/masking_rates/truss_rates TABLES replacing the printMaterials/carpetMaterials/
// platformRates/maskingRates/trussRates settings keys). The four free-form lists share the same
// {id-or-key, name, ratePerSqft} shape; truss_rates is the fixed (shape,material,density) grid with
// no name field. These give back the exact array shape every *RateFor/*Options function above
// already expects — no pricing/lookup logic anywhere changed.
export function assemblePrintMaterialsFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({ id: r.id, name: r.name, ratePerSqft: Number(r.rate_per_sqft) || 0 }));
}
export function assembleCarpetMaterialsFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({ id: r.id, name: r.name, ratePerSqft: Number(r.rate_per_sqft) || 0 }));
}
export function assemblePlatformRatesFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({ key: r.key, name: r.name, ratePerSqft: Number(r.rate_per_sqft) || 0 }));
}
export function assembleMaskingRatesFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({ key: r.key, name: r.name, ratePerSqft: Number(r.rate_per_sqft) || 0 }));
}
export function assembleTrussRatesFromRows(rows) {
  return (Array.isArray(rows) ? rows : []).map((r) => ({
    shape: r.shape, material: r.material, density: r.density,
    ratePerSqft: Number(r.rate_per_sqft) || 0, ceilingRatePerSqft: Number(r.ceiling_rate_per_sqft) || 0,
    ...(r.oversize_threshold_sqft != null ? { oversizeThresholdSqft: Number(r.oversize_threshold_sqft) } : {}),
    ...(r.oversize_rate_per_sqft != null ? { oversizeRatePerSqft: Number(r.oversize_rate_per_sqft) } : {}),
  }));
}
// `material`/`density` default to "iron"/"moderate" when a row hasn't set them yet (e.g. zones or
// tagged photos saved before this model existed) — Iron is the house-standard default truss material.
// `area` (sqft) is optional — omitting it (existing callers that have no figure to pass yet)
// reproduces the exact prior behavior, always the base rate.
export function trussRateFor(shape, material, density, trussRates, area) {
  const list = (Array.isArray(trussRates) && trussRates.length) ? trussRates : DEFAULT_TRUSS_RATES;
  const mat = material || "iron", den = density || "moderate";
  const row = list.find((r) => r.shape === shape && r.material === mat && r.density === den)
    || DEFAULT_TRUSS_RATES.find((r) => r.shape === shape && r.material === mat && r.density === den);
  const baseRate = Number(row?.ratePerSqft) || 0;
  // Oversize rate: once the structure being priced crosses an admin-set sqft threshold, only the
  // sqft ABOVE that threshold bills at a (usually lower, bulk) rate — e.g. Iron truss at ₹20/sqft
  // for the first 1850 sqft, ₹15/sqft for whatever's over that. Tiered, not a cliff: a 2000 sqft
  // truss with a 1850 threshold is 1850×₹20 + 150×₹15, never the whole 2000 at ₹15 (that used to
  // let a truss just over the line price LOWER overall than one just under it).
  // Expressed as a single blended ₹/sqft (`rate`) so area × rate still gives the right total for
  // every existing caller — `overApplies`/`overThreshold`/`overRateNum` are exposed alongside it
  // purely so a caption can explain the two tiers instead of showing one odd decimal rate.
  const overThreshold = Number(row?.oversizeThresholdSqft) || 0;
  const overRateRaw = row?.oversizeRatePerSqft;
  const hasOverRate = overRateRaw != null && overRateRaw !== "";
  const overRateNum = hasOverRate ? (Number(overRateRaw) || 0) : baseRate;
  const areaNum = Number(area) || 0;
  const overApplies = overThreshold > 0 && hasOverRate && areaNum > overThreshold;
  const rate = overApplies
    ? ((overThreshold * baseRate + (areaNum - overThreshold) * overRateNum) / areaNum)
    : baseRate;
  // noFabricRate — the bare-frame rate for a truss with "No fabric" on. Until an admin fills the
  // "Without fabric" column it falls back to the (possibly oversize-blended) normal rate, so no
  // deal changes price on its own.
  const nf = row?.noFabricRatePerSqft;
  const noFabricRate = (nf === undefined || nf === null || nf === "") ? rate : (Number(nf) || 0);
  return { rate, ceilingRate: Number(row?.ceilingRatePerSqft) || 0, noFabricRate, overApplies, overThreshold, baseRate, overRate: overRateNum };
}
// The two dimensions a truss is charged on, and their area. Shared by trussRowCost (the pricing
// authority) and the Build card's "how did this number happen" caption, so the caption can never
// describe a different sum from the one being charged.
//
// A Box needs all three dims; with only two filled it is physically a Single U and is priced as
// one, whatever the toggle still says. A Box charges its two LARGEST dims — the footprint plus
// height, never the smallest face.
export function trussBaseArea(row = {}) {
  const d = row.dims || {};
  const filled = [d.L, (d.W || d.S), d.H].filter((x) => (Number(x) || 0) > 0).length;
  const mode = (row.trT === "box" && filled < 3) ? "singleU" : row.trT;
  if (mode === "box") {
    const v = [d.L || 0, d.W || d.S || 0, d.H || 0].sort((a, b) => b - a);
    return { mode, a: v[0], b: v[1], area: v[0] * v[1] };
  }
  if (mode === "singleU") {
    const a = d.W || d.S || d.L || 0, b = d.H || 0;
    return { mode, a, b, area: a * b };
  }
  return { mode, a: 0, b: 0, area: 0 };
}

export function maskingRateFor(key, maskingRates) {
  const list = (Array.isArray(maskingRates) && maskingRates.length) ? maskingRates : DEFAULT_MASKING_RATES;
  const row = list.find((r) => r.key === key) || DEFAULT_MASKING_RATES.find((r) => r.key === key);
  // The per-type multiplier column was removed (owner ask, 2026-10-20): a type bills its own
  // ₹/sqft and nothing else. A `multiplier` still stored on an old row is ignored.
  return Number(row?.ratePerSqft) || 0;
}
// The masking types a salesperson can PICK, in `MASK_OPTS` shape ({id, l, r}) so every existing
// call site reads the same. Derived from the admin's saved list rather than a hardcoded array —
// the four pickers (Build ×2, StudioModals ×2, ManageLibrary ×2) each carried their own literal
// copy, so a type deleted in IMS Admin would have stayed pickable in Studio, and MASK_OPTS' `r`
// showed its 2024 seed rate rather than whatever the admin had since set.
//
// The DELETED types stay resolvable in maskingRateFor above on purpose: a zone saved against
// "acrylic" before it was deleted keeps pricing at the default rate instead of silently dropping
// to ₹0. Deleting removes a type from the menu going forward; it does not rewrite priced history.
export function maskingOptions(maskingRates) {
  const list = (Array.isArray(maskingRates) && maskingRates.length) ? maskingRates : DEFAULT_MASKING_RATES;
  return list.map((r) => ({ id: r.key, l: r.name, r: Number(r.ratePerSqft) || 0 }));
}

// Sentinel `cpT` value meaning "salesperson explicitly turned carpet off". Any OTHER falsy value
// (null/undefined/"", from every zone-creation path that doesn't set cpT at all, or a floor
// nobody has touched yet) means "not decided yet" — and now prices as Carpet Old by default (see
// carpetPricingFor), on the theory that a floor almost always gets one and the team reliably never
// touches this dropdown. Pick "— None —" explicitly to opt a specific floor out.
export const CARPET_OFF = "__off__";

/**
 * One platform footprint's platform + carpet cost.
 *
 * `row` is `{plH, floorDims, cpT}` — either the zone's own floor or one entry of
 * zc.extraPlatformRows. Each footprint carries its OWN carpet material, since different platforms
 * in the same zone can be finished differently.
 *
 * Lives here rather than in StudioApp because the zone editor needs it too: each floor card shows
 * what THAT footprint costs, and the cost engine sums the same function over every row. Two copies
 * of a pricing formula is how a card ends up disagreeing with the bill.
 */
// Carpet New is purchased outright in fixed 1500 sqft rolls — Ambria pays for the WHOLE roll the
// guest's actual need falls into (150 sqft needed still bills a full 1500; 1600 needed bills
// 3000), and can only ever order in multiples of 1500. Carpet Old/Flex/any other material is
// existing reusable stock with no such purchase step, so this only applies to a material whose
// name literally contains "new" (as resolved by carpetPricingFor's own label, not the cpT id —
// a zone can hold a legacy "new" enum OR a carpetMaterials row id, carpetPricingFor already
// reconciles both into one label). Owner ask, 2026-10-17.
const CARPET_NEW_ROLL_SQFT = 1500;
// Carpet comes in 10 ft wide rolls and is laid along the floor's LONGER side; the strip is folded, never cut lengthwise
// (owner ask 2026-11-18). So the shorter side is billed up to the next 10 ft: 24 x 6 -> 24 x 10 = 240 sqft, 24 x 12 and
// 24 x 16 -> 24 x 20 = 480 sqft, 24 x 20 stays 480. Every carpet material. The platform under it keeps its real size.
// One helper for the bill (platformRowCost) and for stock / IMS / manpower (carpetPrefs.floorSqftOf), so they agree.
export const CARPET_ROLL_WIDTH_FT = 10;
export function carpetLaidDims(fd) {
  const L = Number(fd?.L) || Number(fd?.S) || 0;
  const W = Number(fd?.W) || Number(fd?.S) || 0;
  if (!(L > 0 && W > 0)) return { long: 0, short: 0, shortBilled: 0, area: 0 };
  const long = Math.max(L, W), short = Math.min(L, W);
  const shortBilled = Math.ceil(short / CARPET_ROLL_WIDTH_FT - 1e-9) * CARPET_ROLL_WIDTH_FT;
  return { long, short, shortBilled, area: long * shortBilled };
}
export function billedCarpetSqft(rawSqft, carpetLabel) {
  if (!(rawSqft > 0)) return rawSqft;
  return /new/i.test(carpetLabel || "") ? Math.ceil(rawSqft / CARPET_NEW_ROLL_SQFT) * CARPET_NEW_ROLL_SQFT : rawSqft;
}
// A picked stock carpet's own IMS rental per sqft (row.cpInvId, Build's 📦) — Ambria's COST for
// it — else the material's rate. Not the guest price: the guest is always billed the material
// (carpetPricingFor, e.g. Carpet Old ₹7) — owner, 2026-10-20: "₹4 is just rental, we charge ₹7".
export function carpetRateForRow(row, carpetMaterials, inventory) {
  const item = row?.cpInvId ? (inventory || []).find((i) => i.id === row.cpInvId) : null;
  const itemRate = item ? (Number(item.rentalCost ?? item.price ?? 0) || 0) : 0;
  if (itemRate > 0) return { rate: itemRate, label: item.name || "Carpet", fromItem: true };
  const cp = carpetPricingFor(row?.cpT, carpetMaterials);
  return { ...cp, fromItem: false };
}
// Carpet New rolls shared across a FUNCTION's floors (owner ask 2026-11-18): a 1500 sqft roll opened by one floor is used up
// by the next floors before another roll is bought. Floors are taken in the function's zone order (zoneOrder, then baseOrder,
// then the rest), each zone's own floor then its extra platform floors; only switched-on zones. The floor that OPENS a roll
// is billed the whole roll (1500 x rate, more rolls if it needs more); a floor that fits in what is left bills nothing.
// Returns { "<zoneKey>|<rowIdx>": { need, billed, leftBefore, leftAfter } } for Carpet New floors only - platformRowCost
// reads it through rates.carpetNewShare, every other carpet is unchanged.
export function carpetNewShares({ zoneConfig = {}, enabledEls = {}, zoneOrder = [], baseOrder = [], carpetMaterials } = {}) {
  const all = Object.keys(zoneConfig || {});
  const keys = all.filter((k) => zoneConfig[k] && enabledEls?.[k]);
  const rank = (k) => {
    const i = (zoneOrder || []).indexOf(k); if (i >= 0) return i - 1e6;
    const j = (baseOrder || []).indexOf(k); if (j >= 0) return j;
    return 1e6 + all.indexOf(k);
  };
  keys.sort((a, b) => rank(a) - rank(b));
  const out = {};
  const leftBy = {}; // per material - a roll of one Carpet New material never covers a floor of another
  keys.forEach((zk) => {
    const zc = zoneConfig[zk];
    [zc, ...(Array.isArray(zc.extraPlatformRows) ? zc.extraPlatformRows : [])].forEach((row, ri) => {
      if (!row || row.cpT === CARPET_OFF || isPlatformFoc(row)) return; // a FOC floor's carpet is already down - opens no roll
      const label = carpetPricingFor(row.cpT, carpetMaterials).label || "";
      if (!/new/i.test(label)) return;
      const mk = String(row.cpT || label).toLowerCase();
      const qty = Math.max(1, Math.round(Number(row.plQty) || 1));
      const need = carpetLaidDims(row.floorDims || {}).area * qty;
      if (!(need > 0)) return;
      const leftBefore = leftBy[mk] || 0;
      let billed = 0;
      let left = leftBefore;
      if (need <= left) left -= need;
      else {
        const extra = need - left;
        billed = Math.ceil(extra / CARPET_NEW_ROLL_SQFT - 1e-9) * CARPET_NEW_ROLL_SQFT;
        left = billed - extra;
      }
      leftBy[mk] = left;
      out[`${zk}|${ri}`] = { need, billed, leftBefore, leftAfter: left };
    });
  });
  return out;
}
// shareKey: "<zoneKey>|<rowIdx>" of this floor in its function - with rates.carpetNewShare (carpetNewShares) a Carpet New
// floor bills its share of the function's rolls instead of whole rolls of its own.
export function platformRowCost(row, rates, shareKey) {
  // FOC (lib/studio/foc.js): platform and carpet already laid at the venue - nothing billed
  if (isPlatformFoc(row)) return { platform: 0, carpet: 0 };
  const fd = row?.floorDims || {};
  const a = (fd.L || fd.S || 0) * (fd.W || (fd.S || 0));
  // How many identical footprints this one row represents — defaults to 1 (every row created
  // before this field existed, and every row where nobody has touched it). Mirrors Truss Qty's own
  // `|| 1` convention so an untouched row prices exactly as it always did.
  const qty = Math.max(1, Math.round(Number(row?.plQty) || 1));
  // platformRateFor, not a hard-coded rate — it is admin-editable, and this is the line that
  // actually charges for it.
  const platform = (row?.plH ? a * platformRateFor(row.plH, rates?.platformRates) : 0) * qty;
  let carpet = 0;
  if (row?.cpT !== CARPET_OFF) {
    // Guest price: the material's rate, whichever physical carpet is picked.
    const cp = carpetPricingFor(row?.cpT, rates?.carpetMaterials);
    // the 10 ft roll rule (carpetLaidDims), then Carpet New's whole 1500 sqft rolls on top
    const share = shareKey && rates?.carpetNewShare ? rates.carpetNewShare[shareKey] : null;
    carpet = (share ? share.billed : billedCarpetSqft(carpetLaidDims(fd).area * qty, cp.label)) * cp.rate;
  }
  return { platform, carpet };
}

// Carpet used to be a fixed Old/New rate baked in here, then briefly piggybacked on IMS Admin →
// Settings → 🖨️ Print Materials (a real print-job material catalogue — the wrong master for a
// floor covering). It's now priced live from its own IMS Admin → Settings → 🟫 Carpet Materials
// list — `cpT` on a zone holds a carpetMaterials row id, not an enum, so editing a material's rate
// there (or adding new floor-covering options) updates every zone instantly instead of requiring a
// code change. `{rate, label}` together so pricing and display (StudioApp's structItems line,
// StudioSummary's breakdown) read off the same lookup.
export function carpetPricingFor(cpT, carpetMaterials) {
  if (cpT === CARPET_OFF) return { rate: 0, label: "" };
  const list = carpetMaterials || [];
  // Unset (nobody has picked a material yet) defaults to Carpet Old — see the comment on
  // CARPET_OFF above. Only the explicit sentinel above still prices at ₹0.
  const effectiveId = cpT || defaultCarpetMatId(list);
  if (!effectiveId) return { rate: 0, label: "" };
  let mat = list.find((m) => m.id === effectiveId);
  if (!mat && (cpT === "old" || cpT === "new")) {
    // Zones saved before this switch stored cpT as the literal "old"/"new" enum — map by name once.
    const want = cpT === "old" ? "carpet old" : "carpet new";
    mat = list.find((m) => String(m.name || "").trim().toLowerCase() === want);
  }
  if (mat) return { rate: Number(mat.ratePerSqft) || 0, label: mat.name, catalogueDeleted: !!mat.catalogueDeleted, catalogueDeletedAt: mat.catalogueDeletedAt || null };
  const fallbackRate = cpT === "old" ? 7 : cpT === "new" ? 15 : 0;
  return { rate: fallbackRate, label: cpT === "old" ? "Old" : cpT === "new" ? "New" : cpT };
}
// Only Carpet Old is a physical carpet taken from stock, so only it gets the ranked preferences
// (1st-3rd choice) and Planning's "which carpet goes down" decision. Carpet New is bought fresh and
// Flex (or any other material) is not a stock carpet either - owner, 2026-10-31. Pass the label
// carpetPricingFor resolves, so a legacy "old" enum and a materials-row id both work.
export const carpetTakesStockPick = (label) => /old/i.test(label || "");
// Whatever a floor's carpet should default to — "Carpet Old" by name if that material exists, else
// any material with "carpet" in its name, else none (no default available). Two consumers: (1)
// carpetPricingFor itself, for a floor whose cpT was never explicitly set; (2) sFD/setFd
// (StudioBuild.jsx) writes this into cpT the moment real floor dimensions are typed, so the
// dropdown itself shows the chosen material rather than sitting on an untouched "— None —" that
// happens to price the same. Either way, "— None —" stays fully explicit and overridable — it
// writes CARPET_OFF, which is the one value this never overrides.
export function defaultCarpetMatId(carpetMaterials) {
  const list = carpetMaterials || [];
  // Skip a deleted material (migration 059's snapshot, merged in by withDeletedRates) — a floor
  // nobody explicitly set should never silently default onto a material IMS no longer offers.
  const exact = list.find((m) => !m.catalogueDeleted && String(m.name || "").trim().toLowerCase() === "carpet old");
  if (exact) return exact.id;
  const anyCarpet = list.find((m) => !m.catalogueDeleted && String(m.name || "").toLowerCase().includes("carpet"));
  return anyCarpet ? anyCarpet.id : null;
}
export const ZONE_PRESETS={
  stage:  {small:{L:16,W:10,H:10,tr:"box",mk:"fabric",ms:1,pl:"4in",cp:"new"},medium:{L:24,W:15,H:12,tr:"box",mk:"fabric",ms:1,pl:"1ft",cp:"new",archT:"2d",archQty:2,archW:6,archH:8,pillarQty:4}},
  entry:  {small:{L:20,W:8,H:10,tr:"singleU",mk:"fabric",ms:1,cp:"old"},medium:{L:40,W:12,H:14,tr:"singleU",mk:"fabric",ms:1,cp:"new",archT:"3d",archQty:1,archW:10,archH:12,pillarQty:8}},
  lounge: {small:{L:16,W:10,H:10,tr:"box",mk:"fabric",ms:1,pl:"4in",cp:"new"},medium:{L:25,W:15,H:12,tr:"box",mk:"fabric",ms:1,pl:"1ft",cp:"new",archT:"2d",archQty:1,archW:8,archH:10}},
  bar:    {small:{L:8,W:4,H:0,pl:"4in",cp:"new"},medium:{L:12,W:5,H:0,pl:"4in",cp:"new"}},
  vedi:   {small:{L:10,W:10,H:10,tr:"box",mk:"fabric",ms:1,pl:"4in",cp:"new"},medium:{L:14,W:14,H:12,tr:"box",mk:"fabric",ms:1,pl:"1ft",cp:"new",archT:"3d",archQty:1,archW:12,archH:10,pillarQty:4}},
  photobooth:{small:{L:0,W:8,H:8,tr:"singleU",mk:"fabric",ms:1},medium:{L:0,W:12,H:10,tr:"singleU",mk:"flex",ms:1,archT:"2d",archQty:1,archW:10,archH:8}},
  tableDecor:{small:{},medium:{}},
};

export const DEFAULT_TAX={
  eventType:["Wedding","Reception","Sangeet","Mehendi","Haldi","Engagement","Cocktail","Ring Ceremony","Anniversary","Birthday","Corporate"],
  venueType:["Indoor","Outdoor","Semi-Outdoor","Both"],
  areasElements:["Stage","Entry Passage","Centre Lounge","Side Lounge","Vedi","Centre Pieces","Open Lounges","Photobooth","Installations","Props"],
  colorPalette:["White & Green","Red & Gold","Pastels","Blue & White","Pink & Gold","Multi-color","Burgundy & Gold","Yellow & Orange","white & black","Navy Blue & silver","All ivory"],
  tier:["Silver","Gold","Platinum"],
  categoryTier:["Simple","Enhanced"],
  designStyle:["Traditional","Contemporary","Minimalist","Royal/Grand","Rustic","Floral-heavy","Vintage","Tropical","Fusion","Boho","Garden Inspired"],
  timeSetting:["Day","Night","Twilight"]
};
export const TAX_LABELS={eventType:"Event type",venueType:"Venue type",areasElements:"Areas & elements",colorPalette:"Color palette",tier:"Tier",categoryTier:"Category tier (legacy)",designStyle:"Design style",timeSetting:"Time / setting"};

// ONE shared source for the "Areas & elements" chip options, used by every tag editor/filter that
// offers this category (ManageLibrary's filter rail, its tag editor, Build's photo-correction
// modal, and PhotoTagFields — Build's "Review Upload -> zone" modal). taxonomy.areasElements is a
// separately-persisted copy that only gets best-effort synced with Manage -> Zone Types on a
// rename, so a zone added/renamed/removed any other way silently fell out of step with it — this
// was reported live (an uploaded-photo tag editor still showing factory-default zone names after
// the real zone list had moved on) and fixed by routing every one of those four call sites through
// this single function instead of each keeping its own copy of the same expression. Do NOT read
// taxonomy.areasElements directly in a new tag editor/filter — call this instead, so there is only
// one place left to get wrong. Covered by taxonomy.test.js.
export const liveAreaElementOptions = (zoneKeys, zoneLabelsD, customZones) =>
  [...new Set([
    ...(zoneKeys || []).map((zk) => zoneLabelsD?.[zk]?.label || zk),
    ...(customZones || []).map((cz) => cz.name),
  ])];

// A library photo counts as tagged / "Needs review" (vs truly Untagged) ONLY when it actually
// carries real tags or detected elements. We deliberately do NOT key off the `_aiTagged` stamp:
// the bulk tagger stamps it on every image it *attempts*, including failures/empties (e.g. when
// API credits run out) — so the stamp says "tried", not "tagged". The single `areasElements` zone
// that FOLDER IMPORT seeds (from the subfolder name) also doesn't count on its own. Result:
// empty/failed photos correctly read as Untagged and get re-tagged, while genuinely-tagged photos
// (even ones tagged before the stamp existed, or manually) are recognised and never re-tagged.
export const libPhotoIsTagged = (img) =>
  (img?.elements || []).length > 0
  || Object.entries(img?.tags || {}).some(([k, v]) => k !== "areasElements" && Array.isArray(v) && v.length > 0);
export const TAX_KEYS=Object.keys(DEFAULT_TAX);
export const DEFAULT_TAX_KEYS=new Set(Object.keys(DEFAULT_TAX));
export const TIER_MAP_TPL_TO_LIB={Silver:"Simple",Gold:"Enhanced"};
export const TIER_MAP_LIB_TO_TPL={Simple:"Silver",Enhanced:"Gold"};
// Build-page zone key → photo-tag area name(s). Arrays so each build zone can match any of
// its synonym chips in the live taxonomy (e.g. a Lounge card matches Centre/Side/Open Lounges).
// A photo counts as "in this zone" if its areasElements include ANY of these names.
export const ZONE_TYPE_TO_AREA={
  stage:["Stage","Entertainment Stage"],
  entry:["Entry Passage","Entry & Passage"],
  lounge:["Lounge","Centre Lounge","Side Lounge","Open Lounges"],
  bar:["Bar / Counter"],
  vedi:["Vedi"],
  photobooth:["Photobooth"],
  lighting:["Lighting"],
  ceiling:["Ceiling","Installations"],
  tableDecor:["Table Decor","Centre Pieces"],
};

// ═══ HELPERS ═══
export const getCat=t=>{if(t>=600000)return{label:"Platinum",bg:"#EDE9FE",color:"#7C3AED"};if(t>=350000)return{label:"Gold",bg:"#FFFBEB",color:"#D97706"};return{label:"Silver",bg:"#ECFDF5",color:"#059669"}};
export const autoGrad=m=>({"royal":"linear-gradient(135deg,#4A0E2B,#8B0000,#FFD700)","modern":"linear-gradient(135deg,#2C3E50,#E8E8E0,#BDC3C7)","boho":"linear-gradient(135deg,#8B7355,#D4A574,#2D5016)","traditional":"linear-gradient(135deg,#B8860B,#DC143C,#FFD700)","fairytale":"linear-gradient(135deg,#FFB6C1,#E6E6FA,#87CEEB)","luxe":"linear-gradient(135deg,#1a1a2e,#4B0082,#C9A96E)","garden":"linear-gradient(135deg,#FFD700,#FFA500,#228B22)","minimalist":"linear-gradient(135deg,#F5F5F0,#E8E8E0,#D4D4C8)"}[m]||"linear-gradient(135deg,#B8860B,#DC143C,#FFD700)");
export const matchVisual=(ek,tier,moods)=>{const mc={royal:{simple:["#5C1A1A","#8B4513"],enhanced:["#6B0F2E","#B8860B"],premium:["#4A0E2B","#FFD700","#8B0000"]},modern:{simple:["#3a3a4e","#7a7a8e"],enhanced:["#2C3E50","#BDC3C7"],premium:["#1a1a2e","#E0E0E0","#6366F1"]},boho:{simple:["#6B5B3A","#8B7355"],enhanced:["#5B4A2A","#C4A86A"],premium:["#3D2B1F","#D4A574","#2D5016"]},traditional:{simple:["#8B6914","#CD853F"],enhanced:["#8B4513","#DAA520"],premium:["#B8860B","#DC143C","#FF8C00"]},fairytale:{simple:["#DDA0DD","#FFB6C1"],enhanced:["#C8A2C8","#E6E6FA"],premium:["#FFB6C1","#E6E6FA","#87CEEB"]},luxe:{simple:["#2C1810","#5C4033"],enhanced:["#1a1a2e","#8B7355"],premium:["#0D0D1A","#C9A96E","#4B0082"]},garden:{simple:["#2E7D32","#A5D6A7"],enhanced:["#1B5E20","#81C784"],premium:["#0D4A0D","#66BB6A","#FFE4E1"]},minimalist:{simple:["#E0E0E0","#F5F5F5"],enhanced:["#D0D0D0","#FAFAFA"],premium:["#BDBDBD","#FFFFFF","#F0F0F0"]}};const m=moods[0]||"traditional";const c=(mc[m]||mc.traditional)[tier]||mc.traditional.simple;return`linear-gradient(135deg,${c.join(",")})`};
