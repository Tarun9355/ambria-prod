// Labour Rates (owner 2026-12-28): what we pay per dihari in each department - our own in-house labour, and each outside vendor.
// Kept in the settings row `labourRates` = { inHouse: { [dept]: rate }, vendors: [{ id, name, rates: { [dept]: rate } }] }.
// A blank rate is "not set" (the key is left out), never 0; 0 is a real rate. Pure, so the panel and anything reading the rates
// later share one set of rules.

export const emptyLabourRates = () => ({ inHouse: {}, vendors: [] });

const cleanRates = (r) => {
  const out = {};
  if (r && typeof r === "object") Object.entries(r).forEach(([d, v]) => { const n = Number(v); if (v !== "" && v != null && Number.isFinite(n) && n >= 0) out[d] = n; });
  return out;
};

// whatever is stored (missing, half-written, an old shape) -> the full shape
export function labourRatesOf(raw) {
  const r = raw && typeof raw === "object" ? raw : {};
  const vendors = (Array.isArray(r.vendors) ? r.vendors : [])
    .filter((v) => v && typeof v === "object" && String(v.name || "").trim())
    .map((v, i) => ({ id: String(v.id || `v${i}`), name: String(v.name).trim(), rates: cleanRates(v.rates) }));
  return { inHouse: cleanRates(r.inHouse), vendors };
}

const withRate = (rates, dept, value) => {
  const next = { ...rates };
  const n = Number(value);
  if (value === "" || value == null || !Number.isFinite(n) || n < 0) delete next[dept]; else next[dept] = n;
  return next;
};

export const setInHouseRate = (data, dept, value) => ({ ...data, inHouse: withRate(data.inHouse, dept, value) });
export const setVendorRate = (data, id, dept, value) => ({ ...data, vendors: data.vendors.map((v) => (v.id === id ? { ...v, rates: withRate(v.rates, dept, value) } : v)) });

const nameTaken = (data, name, exceptId) => data.vendors.some((v) => v.id !== exceptId && v.name.toLowerCase() === name.toLowerCase());
const newId = (data) => { let id; do { id = "v" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5); } while (data.vendors.some((v) => v.id === id)); return id; };

// { next } on success, { error } with a reason to show
export function addVendor(data, name) {
  const clean = String(name || "").trim().replace(/\s+/g, " ");
  if (!clean) return { error: "Type the vendor's name" };
  if (/^in-?house/i.test(clean)) return { error: "In-house labour has its own table" };
  if (nameTaken(data, clean)) return { error: `${clean} is already in the list` };
  return { next: { ...data, vendors: [...data.vendors, { id: newId(data), name: clean, rates: {} }] } };
}

export function renameVendor(data, id, name) {
  const clean = String(name || "").trim().replace(/\s+/g, " ");
  if (!clean) return { error: "Type the vendor's name" };
  if (/^in-?house/i.test(clean)) return { error: "In-house labour has its own table" };
  if (nameTaken(data, clean, id)) return { error: `${clean} is already in the list` };
  return { next: { ...data, vendors: data.vendors.map((v) => (v.id === id ? { ...v, name: clean } : v)) } };
}

export const removeVendor = (data, id) => ({ ...data, vendors: data.vendors.filter((v) => v.id !== id) });
