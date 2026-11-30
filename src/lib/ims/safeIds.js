// Small collision-safe id + date + number helpers shared by Production, Purchase and Vendors.
//
// Why this file exists: those three modules each minted ids by `length+1` or `Date.now()`, which
// silently overwrite rows when two users click at the same millisecond, or when a delete frees a
// number for the next add to reuse. This centralises the fixes so a later audit can grep one name.

// Short, URL-safe unique suffix. Prefers crypto.randomUUID (every evergreen browser has it) and
// falls back to Date.now+Math.random for a dev env without `crypto`.
function uidSuffix() {
  try {
    if (globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 12).toUpperCase();
    }
  } catch { /* fall through */ }
  return (Date.now().toString(36) + Math.random().toString(36).slice(2, 8)).toUpperCase();
}

// Prefixed collision-safe id, e.g. safeUid("PR") → "PR_6F0A7B...".
export function safeUid(prefix) {
  return `${prefix}_${uidSuffix()}`;
}

// Monotonic, human-readable PO number: PO-YYYY-NNN based on the highest N already in `existing`.
// Scans ALL rows (manual + fabric + production PRs), not just current-year, since poNumber is a
// user-visible label the sales team scans by eye, and overlapping numbers across years would read
// wrong. If two users click at the same ms the back-write loses one row — but the row's PR `id` is
// still a unique uid, so no row is overwritten, only its poNumber label would collide (very rare).
export function mintPoNumber(year, existing) {
  const re = /^PO-\d{4}-(\d+)/;
  const maxN = (existing || []).reduce((m, p) => {
    const match = re.exec(String(p?.poNumber || ""));
    return match ? Math.max(m, parseInt(match[1], 10) || 0) : m;
  }, 0);
  return `PO-${year}-${String(maxN + 1).padStart(3, "0")}`;
}

// Business-local YYYY-MM-DD. The app runs in Delhi (IST) — browser local time is the business day.
// `new Date().toISOString().split("T")[0]` is UTC and rolls the date over 05:30 before IST midnight.
export function todayLocal(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// Number parse with a fallback that doesn't silently mask "0", "3.5", empty string or NaN as 1.
// Returns `fallback` for empty / NaN / Infinity / negative, otherwise the parsed number.
export function safeNum(v, fallback = 0) {
  if (v === "" || v == null) return fallback;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

// Integer version — rounds down, same guards.
export function safeInt(v, fallback = 0) {
  const n = safeNum(v, fallback);
  return Math.floor(n);
}

// Normalise a vendor key for dedup: trim, lowercase, collapse whitespace, strip punctuation on the
// name; digits-only on the phone. "ABC Traders", "abc traders ", "ABC-Traders" all collapse to the
// same key, so findVendor can match them to one row.
export function vendorKey({ name = "", contact = "", mobile = "" } = {}) {
  const n = String(name).trim().toLowerCase().replace(/\s+/g, " ").replace(/[^\p{L}\p{N} ]/gu, "").trim();
  const ph = String(contact || mobile || "").replace(/\D+/g, "");
  return `${n}|${ph}`;
}

// Find an existing vendor whose normalised key matches. `vendors` is the live list from props.
export function findVendorMatch(vendors, { name, contact, mobile } = {}) {
  if (!name && !contact && !mobile) return null;
  const want = vendorKey({ name, contact, mobile });
  if (want === "|") return null;
  return (vendors || []).find((v) => vendorKey({ name: v.name, contact: v.contact, mobile: v.mobile }) === want) || null;
}

// Match an inventory row by normalised name + category for top-up on PO receive. Items received
// from a PO for the same SKU should increment stock on the existing row, not create a new "I" row
// every time (stock fragments silently otherwise).
export function findInventoryMatch(inventory, { name, cat } = {}) {
  if (!name) return null;
  const nName = String(name).trim().toLowerCase().replace(/\s+/g, " ");
  const nCat = String(cat || "").trim().toLowerCase();
  return (inventory || []).find((i) => {
    const iName = String(i?.name || "").trim().toLowerCase().replace(/\s+/g, " ");
    const iCat = String(i?.cat || "").trim().toLowerCase();
    return iName === nName && (!nCat || iCat === nCat);
  }) || null;
}
