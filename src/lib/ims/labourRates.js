// Labour Rates (owner 2026-12-28): one table per crew type (Carpenters, Painters, Labours ... - the types in Dihari Timings).
// Each table's first row is our own In-house labour, then that type's vendors, each with its ₹ per dihari ("jese carpenter hai
// toh ek table banegi usme pehla column mai inhouse labor hoga aur niche fir baaki carpenter vendor ke naam saare").
// Ambria Ops lists vendors by department, not by trade, so a vendor lands in a table by its name ("Akib Carpentar Vendor FD"
// -> Carpenters); each table can add a vendor by hand and remove a wrong one.
// Kept in the settings row `labourRates` = { types: { [type]: {
//   inHouse?: rate,
//   rates:   { [key]: rate },     key = "ops:<Ops vendor id>" or "own:<id>" (a vendor typed in that Ops doesn't have)
//   names:   { [key]: name },     the name a rate was saved under, so it still shows if Ops' list doesn't load
//   added:   [key],               vendors added to this table by hand
//   removed: [key],               vendors taken out of this table (the name match put them here wrongly)
// } } }
// A blank rate is "not set" (left out), never 0; 0 is a real rate. Pure, so the panel and anything reading the rates later share
// one set of rules.

export const emptyLabourRates = () => ({ types: {} });

const cleanName = (s) => String(s || "").trim().replace(/\s+/g, " ");
const nameKey = (s) => cleanName(s).toLowerCase();
const isRate = (v) => v !== "" && v != null && Number.isFinite(Number(v)) && Number(v) >= 0;
const strList = (a) => [...new Set((Array.isArray(a) ? a : []).filter((x) => typeof x === "string" && x))];

const cleanType = (t) => {
  const r = t && typeof t === "object" ? t : {};
  const rates = {};
  if (r.rates && typeof r.rates === "object") Object.entries(r.rates).forEach(([k, v]) => { if (isRate(v)) rates[k] = Number(v); });
  const names = {};
  if (r.names && typeof r.names === "object") Object.entries(r.names).forEach(([k, v]) => { if (cleanName(v)) names[k] = cleanName(v); });
  const out = { rates, names, added: strList(r.added), removed: strList(r.removed) };
  if (isRate(r.inHouse)) out.inHouse = Number(r.inHouse);
  return out;
};

// The settings row the rates live in. Localhost (vite dev) keeps its own row, labourRatesDev, so test rates typed there never
// price the live site's deals - both run on the one database (owner 2026-12-30: "main pe clear rahega localhost pe dummy data").
// Tests and the built site read labourRates.
export const LABOUR_RATES_KEY = import.meta.env?.MODE === "development" ? "labourRatesDev" : "labourRates";
export const labourRatesIn = (settings) => settings?.[LABOUR_RATES_KEY];

// whatever is stored (missing, half-written, an older shape) -> { types: { [type]: full entry } }
export function labourRatesOf(raw) {
  let v = raw;
  if (typeof v === "string") { try { v = JSON.parse(v); } catch { v = null; } } // a settings value can come back as JSON text
  const r = v && typeof v === "object" ? v : {};
  const types = {};
  if (r.types && typeof r.types === "object") Object.entries(r.types).forEach(([t, v]) => { types[t] = cleanType(v); });
  return { types };
}

const entryOf = (data, type) => data.types[type] || cleanType(null);
const withEntry = (data, type, fn) => ({ ...data, types: { ...data.types, [type]: fn(entryOf(data, type)) } });

// the crew types to show: Dihari Timings' types, without the old "In-house Labour" type (in-house is a row in every table now)
export const crewTypesOf = (dihariSchemes) => Object.keys(dihariSchemes && typeof dihariSchemes === "object" ? dihariSchemes : {})
  .filter((t) => cleanName(t) && !/^in-?house/i.test(cleanName(t)));

// Ops' per-department vendor lists ({ [dept]: [{ id, name }] }) -> one entry per vendor, A-Z
export function mergeOpsVendors(byDept) {
  const map = new Map();
  Object.entries(byDept || {}).forEach(([dept, list]) => (Array.isArray(list) ? list : []).forEach((v) => {
    const name = cleanName(v?.name);
    if (!name) return;
    const key = v.id != null && v.id !== "" ? `ops:${v.id}` : `ops:name:${nameKey(name)}`;
    const cur = map.get(key) || { key, name, depts: [] };
    if (!cur.depts.includes(dept)) cur.depts.push(dept);
    map.set(key, cur);
  }));
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

// ── which table a vendor's name puts it in ──
// A trade word wins (a "carpenter labour thekedar" is a carpenter); a plain labour contractor ("Labour", "Thekedar", "Dehari")
// goes to Labours. A crew type added later in Dihari Timings matches its own name ("Welders" -> "weld...").
const TRADE_WORDS = {
  carpenters: /carpent/i,
  painters: /paint/i,
  welders: /weld/i,
  electricians: /\blight|electric/i,
  flowerists: /florist|flower/i,
  "fabric bangali": /bang[a]?li|bengali/i,
  "truss labour": /truss/i,
  drivers: /driver/i,
  supervisors: /supervis/i,
};
const LABOUR_WORDS = /labou?r|thekedar|tekhedar|dehari|dihari/i;
const isLaboursType = (t) => /^labou?rs?$/i.test(cleanName(t));
const tradeRe = (t) => {
  const k = nameKey(t);
  if (TRADE_WORDS[k]) return TRADE_WORDS[k];
  const stem = k.replace(/(ers|ists|s)$/, "").replace(/[^a-z0-9 ]/g, "").trim();
  return stem.length >= 4 ? new RegExp(stem.replace(/\s+/g, "\\s*"), "i") : null;
};
export function autoTypeFor(name, types) {
  const trade = types.filter((t) => !isLaboursType(t)).find((t) => { const re = tradeRe(t); return re && re.test(name); });
  if (trade) return trade;
  const labours = types.find(isLaboursType);
  return labours && LABOUR_WORDS.test(name) ? labours : null;
}

// a table's vendor rows: name matches + added by hand + anything with a saved rate, minus removed; A-Z
// [{ key, name, rate (number | undefined), auto, fromOps }]
export function typeRows(data, type, opsVendors, types) {
  const e = entryOf(data, type);
  const removed = new Set(e.removed);
  const byKey = new Map(opsVendors.map((o) => [o.key, o]));
  const keys = new Set();
  const auto = new Set();
  opsVendors.forEach((o) => { if (autoTypeFor(o.name, types) === type) { keys.add(o.key); auto.add(o.key); } });
  e.added.forEach((k) => keys.add(k));
  Object.keys(e.rates).forEach((k) => keys.add(k));
  return [...keys].filter((k) => !removed.has(k)).map((k) => ({
    key: k, name: byKey.get(k)?.name || e.names[k] || "", rate: e.rates[k], auto: auto.has(k), fromOps: k.startsWith("ops:"),
  })).filter((r) => r.name).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

const putRate = (obj, key, value) => { const next = { ...obj }; if (isRate(value)) next[key] = Number(value); else delete next[key]; return next; };

export const setInHouseRate = (data, type, value) => withEntry(data, type, (e) => {
  const next = { ...e };
  if (isRate(value)) next.inHouse = Number(value); else delete next.inHouse;
  return next;
});

export const setVendorRate = (data, type, key, name, value) => withEntry(data, type, (e) => ({
  ...e,
  rates: putRate(e.rates, key, value),
  names: isRate(value) && cleanName(name) ? { ...e.names, [key]: cleanName(name) } : e.names,
}));

const newOwnKey = () => "own:" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// add a vendor to one table: a name in Ops' list joins as that Ops vendor, any other name as a vendor typed in here.
// { next } on success, { error } with a reason to show.
export function addToType(data, type, name, opsVendors, types) {
  const clean = cleanName(name);
  if (!clean) return { error: "Type or pick a vendor's name" };
  if (/^in-?house/i.test(clean)) return { error: "In-house labour is already the first row" };
  const rows = typeRows(data, type, opsVendors, types);
  if (rows.some((r) => nameKey(r.name) === nameKey(clean))) return { error: `${clean} is already in ${type}` };
  const ops = opsVendors.find((o) => nameKey(o.name) === nameKey(clean));
  const e = entryOf(data, type);
  const ownMatch = !ops && Object.entries(e.names).find(([k, n]) => k.startsWith("own:") && nameKey(n) === nameKey(clean));
  const key = ops ? ops.key : ownMatch ? ownMatch[0] : newOwnKey();
  return { next: withEntry(data, type, (x) => ({
    ...x,
    added: x.added.includes(key) ? x.added : [...x.added, key],
    removed: x.removed.filter((k) => k !== key),
    names: { ...x.names, [key]: ops ? ops.name : clean },
  })) };
}

// take a vendor out of one table (and its rate there); a name match won't bring it back
export const removeFromType = (data, type, key) => withEntry(data, type, (e) => {
  const rates = { ...e.rates }; delete rates[key];
  const names = { ...e.names }; delete names[key];
  return {
    ...e, rates, names,
    added: e.added.filter((k) => k !== key),
    removed: key.startsWith("ops:") && !e.removed.includes(key) ? [...e.removed, key] : e.removed,
  };
});

// Small tables together, big ones together ("saare chote tables ek sath bade wale ek sath", owner 2026-12-28) - the panel lays
// each group out in its own grid, so a row never pairs a 4-line table with a 12-line one. Two groups (up to SMALL_TABLE vendors / more), not a sort by exact size, so a
// table doesn't jump to a new place each time a vendor is added or removed; within a group Dihari Timings' order stays.
export const SMALL_TABLE = 5;
export const groupTypesBySize = (data, opsVendors, types) => {
  const small = (t) => typeRows(data, t, opsVendors, types).length <= SMALL_TABLE;
  return { small: types.filter(small), big: types.filter((t) => !small(t)) };
};

// Ops vendors that sit in no table (no trade word in their name, never added) - listed under the tables so none is missed
export const unplacedOpsVendors = (data, opsVendors, types) => {
  const placed = new Set();
  types.forEach((t) => typeRows(data, t, opsVendors, types).forEach((r) => placed.add(r.key)));
  return opsVendors.filter((o) => !placed.has(o.key));
};

// The rate Labour Rates sets for one side of a split shift (owner 2026-12-30: "unka rate aayega hmare jo new table banaya hai uske
// according"): side "inHouse" -> that crew type's In-house rate; side "vendor" -> the picked vendor's rate in that type's table, found
// by its Ops id, else by the name it was saved / typed under. null = not set, so the caller keeps its own rate (Dihari Timings).
export function labourRateFor(data, type, side, split = {}) {
  if (side === "inHouse") {
    const e = data?.types?.[type];
    return e && isRate(e.inHouse) ? Number(e.inHouse) : null;
  }
  return vendorRateFrom(data, type, split)?.rate ?? null;
}

// One table's rate for the split's vendor: by Ops id, then by name.
function vendorRateIn(e, id, nk) {
  const rates = e?.rates || {};
  if (id != null && id !== "" && isRate(rates[`ops:${id}`])) return Number(rates[`ops:${id}`]);
  if (!nk) return null;
  if (isRate(rates[`ops:name:${nk}`])) return Number(rates[`ops:name:${nk}`]);
  const hit = Object.entries(e?.names || {}).find(([k, n]) => nameKey(n) === nk && isRate(rates[k]));
  return hit ? Number(rates[hit[0]]) : null;
}

/**
 * The vendor side's rate and the table it came from. The shift's own crew type first; a vendor not in that table takes
 * their rate from another table they are in (owner 2026-12-30, fallback: Pintu Florist picked on a Labours shift is
 * priced at the Florists rate), the first such table in the page's order. null when no table has them.
 */
export function vendorRateFrom(data, type, split = {}) {
  const id = split?.vendorId;
  const nk = nameKey(split?.vendorName);
  const types = data?.types || {};
  const own = types[type] ? vendorRateIn(types[type], id, nk) : null;
  if (own != null) return { rate: own, type, fallback: false };
  for (const [t, e] of Object.entries(types)) {
    if (t === type) continue;
    const r = vendorRateIn(e, id, nk);
    if (r != null) return { rate: r, type: t, fallback: true };
  }
  return null;
}
