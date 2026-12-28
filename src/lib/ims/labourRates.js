// Labour Rates (owner 2026-12-28): what we pay per dihari in each department - our own in-house labour, and each vendor.
// The vendors are Ambria Ops' vendor list (the same names the Manpower split's "Vendor name" box offers: "jo vendors ki list yahan
// aati hai vo unn sabke liye ek ek table banegi"), plus any vendor added here by hand.
// Kept in the settings row `labourRates` = {
//   inHouse:   { [dept]: rate },
//   vendors:   [{ id, name, opsId?, rates: { [dept]: rate } }]   - rates saved for an Ops vendor (opsId) or a hand-added one
//   hiddenOps: [opsId]                                          - Ops vendors removed from this page (their rates are kept)
// }
// A blank rate is "not set" (the key is left out), never 0; 0 is a real rate. Pure, so the panel and anything reading the rates
// later share one set of rules.

export const emptyLabourRates = () => ({ inHouse: {}, vendors: [], hiddenOps: [] });

const cleanRates = (r) => {
  const out = {};
  if (r && typeof r === "object") Object.entries(r).forEach(([d, v]) => { const n = Number(v); if (v !== "" && v != null && Number.isFinite(n) && n >= 0) out[d] = n; });
  return out;
};
const cleanName = (s) => String(s || "").trim().replace(/\s+/g, " ");
const nameKey = (s) => cleanName(s).toLowerCase();

// whatever is stored (missing, half-written, an old shape) -> the full shape
export function labourRatesOf(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const vendors = (Array.isArray(r.vendors) ? r.vendors : [])
    .filter((v) => v && typeof v === "object" && cleanName(v.name))
    .map((v, i) => {
      const out = { id: String(v.id || `v${i}`), name: cleanName(v.name), rates: cleanRates(v.rates) };
      if (v.opsId != null && v.opsId !== "") out.opsId = String(v.opsId);
      return out;
    });
  const hiddenOps = [...new Set((Array.isArray(r.hiddenOps) ? r.hiddenOps : []).filter((x) => x != null && x !== "").map(String))];
  return { inHouse: cleanRates(r.inHouse), vendors, hiddenOps };
}

// Ops' per-department vendor lists ({ [dept]: [{ id, name }] }) -> one entry per vendor with every department Ops lists it under
export function mergeOpsVendors(byDept) {
  const map = new Map();
  Object.entries(byDept || {}).forEach(([dept, list]) => (Array.isArray(list) ? list : []).forEach((v) => {
    const name = cleanName(v?.name);
    if (!name) return;
    const opsId = v.id != null && v.id !== "" ? String(v.id) : `name:${nameKey(name)}`;
    const cur = map.get(opsId) || { opsId, name, depts: [] };
    if (!cur.depts.includes(dept)) cur.depts.push(dept);
    map.set(opsId, cur);
  }));
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

// The vendor tables to show, Ops vendors first (A-Z) then hand-added ones:
// [{ key, entryId (saved entry or null), opsId (or null), name, depts (Ops departments), rates, fromOps }]
export function vendorTables(data, opsVendors = []) {
  const hidden = new Set(data.hiddenOps);
  const used = new Set();
  const out = [];
  opsVendors.forEach((o) => {
    const entry = data.vendors.find((v) => v.opsId === o.opsId) || data.vendors.find((v) => !v.opsId && !used.has(v.id) && nameKey(v.name) === nameKey(o.name));
    if (entry) used.add(entry.id);
    if (hidden.has(o.opsId)) return;
    out.push({ key: `ops-${o.opsId}`, entryId: entry ? entry.id : null, opsId: o.opsId, name: o.name, depts: o.depts, rates: entry ? entry.rates : {}, fromOps: true });
  });
  // hand-added vendors, and Ops vendors no longer in Ops' list (or the list didn't load) that still carry rates
  data.vendors.forEach((v) => {
    if (used.has(v.id)) return;
    if (v.opsId && hidden.has(v.opsId)) return;
    if (v.opsId && !Object.keys(v.rates).length) return;
    out.push({ key: `own-${v.id}`, entryId: v.id, opsId: v.opsId || null, name: v.name, depts: [], rates: v.rates, fromOps: false });
  });
  return out;
}

const withRate = (rates, dept, value) => {
  const next = { ...rates };
  const n = Number(value);
  if (value === "" || value == null || !Number.isFinite(n) || n < 0) delete next[dept]; else next[dept] = n;
  return next;
};

export const setInHouseRate = (data, dept, value) => ({ ...data, inHouse: withRate(data.inHouse, dept, value) });
export const setVendorRate = (data, id, dept, value) => ({ ...data, vendors: data.vendors.map((v) => (v.id === id ? { ...v, rates: withRate(v.rates, dept, value) } : v)) });

const newId = (data) => { let id; do { id = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); } while (data.vendors.some((v) => v.id === id)); return id; };

// a rate typed into a table from vendorTables: an Ops vendor with nothing saved yet gets its saved entry here
export function setTableRate(data, table, dept, value) {
  const entry = table.entryId ? data.vendors.find((v) => v.id === table.entryId) : (table.opsId ? data.vendors.find((v) => v.opsId === table.opsId) : null);
  if (entry) {
    const next = setVendorRate(data, entry.id, dept, value);
    return table.opsId && !entry.opsId ? { ...next, vendors: next.vendors.map((v) => (v.id === entry.id ? { ...v, opsId: table.opsId } : v)) } : next;
  }
  if (!table.opsId) return data;
  const rates = withRate({}, dept, value);
  return { ...data, vendors: [...data.vendors, { id: newId(data), name: table.name, opsId: table.opsId, rates }] };
}

const nameTaken = (data, name, exceptId) => data.vendors.some((v) => v.id !== exceptId && !v.opsId && nameKey(v.name) === nameKey(name));

// an Ops vendor can't be deleted from Ops here - it is taken off this page; its rates stay so bringing it back restores them
export const hideOpsVendor = (data, opsId) => (data.hiddenOps.includes(opsId) ? data : { ...data, hiddenOps: [...data.hiddenOps, opsId] });
export const showOpsVendor = (data, opsId) => ({ ...data, hiddenOps: data.hiddenOps.filter((x) => x !== opsId) });

// { next } on success, { error } with a reason to show. An Ops vendor's name can't be added again; a removed one comes back.
export function addVendor(data, name, opsVendors = []) {
  const clean = cleanName(name);
  if (!clean) return { error: "Type the vendor's name" };
  if (/^in-?house/i.test(clean)) return { error: "In-house labour has its own table" };
  const ops = opsVendors.find((o) => nameKey(o.name) === nameKey(clean));
  if (ops) {
    if (data.hiddenOps.includes(ops.opsId)) return { next: showOpsVendor(data, ops.opsId), restored: ops.name };
    return { error: `${ops.name} is already in the list (from Ambria Ops)` };
  }
  if (nameTaken(data, clean)) return { error: `${clean} is already in the list` };
  return { next: { ...data, vendors: [...data.vendors, { id: newId(data), name: clean, rates: {} }] } };
}

// hand-added vendors only: an Ops vendor's name is Ops'
export function renameVendor(data, id, name, opsVendors = []) {
  const clean = cleanName(name);
  if (!clean) return { error: "Type the vendor's name" };
  if (/^in-?house/i.test(clean)) return { error: "In-house labour has its own table" };
  if (opsVendors.some((o) => nameKey(o.name) === nameKey(clean))) return { error: `${clean} is already in the list (from Ambria Ops)` };
  if (nameTaken(data, clean, id)) return { error: `${clean} is already in the list` };
  return { next: { ...data, vendors: data.vendors.map((v) => (v.id === id ? { ...v, name: clean } : v)) } };
}

export const removeVendor = (data, id) => ({ ...data, vendors: data.vendors.filter((v) => v.id !== id) });
