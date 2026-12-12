// What a sold deal's Build change did, for IMS's "Changed in the last 48 hours" (Kanishk's gaps list, 2026-12-12).
//
// Studio already logs every change to the INVENTORY a sold deal holds (reconcileSoldInventoryBlocks → amend_requests). What it
// never logged: the lines with no inventory id (truss pieces, platform, fabric kg / pcs, masking, carpet sqft, batta, print...)
// and the zone setup itself (truss type, platform height, masking, carpet, palettes). Both reach IMS in one place - Deal Check's
// push of the department list and zone layout (persistDeptSnapshot) - so the change is read there, old push against new.
//
// Items use the amend_requests item shape ChangeLogEntry draws: { name, change, from, to, qty, fn, zones }.
//   list lines:  change "added" | "removed" | "qty_changed" (from / to = qty)
//   setup:       change "setting" (from / to = the old / new value as text)

import { legacyTrussPieceName } from "./trussLines";

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
// A line's name to compare by: case and spaces ignored, and a truss piece without its material - the 2026-12-12 rename
// ("Truss pillar 10ft" → "Iron Truss pillar 10ft") is not a change anyone made.
// A fabric line's Old / New split ("Liza Fabric (Old)" + "(New)") moves when ANOTHER deal books that colour - not this deal's
// change - so the two tiers are compared as one line.
const TIER = /\s*\((?:old|new)\)\s*$/i;
const lineKey = (name) => legacyTrussPieceName(String(name || "").trim()).replace(TIER, "").toLowerCase().replace(/\s+/g, " ");

// dept → Map(key → { name, qty }) of the lines with no inventory id (inventory items are logged by the reconcile already)
function linesByDept(inv) {
  const out = {};
  Object.entries(inv && typeof inv === "object" ? inv : {}).forEach(([dept, rows]) => {
    (Array.isArray(rows) ? rows : []).forEach((r) => {
      if (!r || r.invId || r.imsId || !String(r.name || "").trim()) return;
      const k = lineKey(r.name);
      const m = (out[dept] = out[dept] || new Map());
      const cur = m.get(k);
      m.set(k, { name: String(r.name).trim().replace(TIER, ""), qty: round2((cur?.qty || 0) + (Number(r.qty) || 0)) });
    });
  });
  return out;
}

// { dept: items[] } - the department list lines added, removed, or whose qty moved
export function listLineChanges(prevInv, nextInv) {
  const a = linesByDept(prevInv), b = linesByDept(nextInv);
  const out = {};
  new Set([...Object.keys(a), ...Object.keys(b)]).forEach((dept) => {
    const pm = a[dept] || new Map(), nm = b[dept] || new Map();
    const items = [];
    nm.forEach((n, k) => {
      const p = pm.get(k);
      if (!p) { if (n.qty) items.push({ name: n.name, change: "added", from: 0, to: n.qty, qty: n.qty }); return; }
      if (Math.abs(p.qty - n.qty) >= 0.01) items.push({ name: n.name, change: "qty_changed", from: p.qty, to: n.qty });
    });
    pm.forEach((p, k) => { if (!nm.has(k) && p.qty) items.push({ name: p.name, change: "removed", from: p.qty, to: 0, qty: p.qty }); });
    if (items.length) out[dept] = items;
  });
  return out;
}

// The zone setup fields a department works from: label + the department it is for.
const ZONE_FIELDS = [
  ["trT", "Truss type", "Tenting"], ["trussMaterial", "Truss material", "Tenting"], ["trussH", "Truss height", "Tenting"],
  ["plH", "Platform height", "Tenting"], ["plHft", "Platform height (ft)", "Tenting"], ["plQty", "Platform copies", "Tenting"],
  ["cpT", "Carpet", "Tenting"],
  ["mkOn", "Masking", "Fabric"], ["mkT", "Masking type", "Fabric"], ["mkS", "Masking size", "Fabric"], ["mkWalls", "Masking walls", "Fabric"],
  ["mkWallMat", "Masking wall material", "Fabric"], ["mkColour", "Masking colour", "Fabric"],
  ["useNewFabric", "New fabric", "Fabric"], ["fabLiza", "Liza fabric", "Fabric"], ["fabCurtain", "Velvet curtain", "Fabric"],
  ["looseFabric", "Loose fabric", "Fabric"],
];
const FN_FIELDS = [
  ["fabricPalette", "Fabric Palette", "Fabric"], ["flowerPalette", "Flower Palette", "Floral"], ["floralRatio", "Artificial share", "Floral"],
];

// A setting's value as a short text: "—" for nothing, yes / no, a list joined, an object as its "key: value" pairs - never more
// than 60 characters.
export function valueText(v, field) {
  if (v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length)) return "—";
  if (field === "floralRatio" && Number.isFinite(Number(v))) return `${Math.round(Number(v) * 100)}%`;
  let s;
  if (typeof v === "boolean") s = v ? "yes" : "no";
  else if (Array.isArray(v)) s = v.map((x) => (x && typeof x === "object" ? (x.name || x.label || x.colour || JSON.stringify(x)) : String(x))).join(", ");
  else if (typeof v === "object") {
    const parts = Object.entries(v).filter(([, x]) => x !== undefined && x !== null && x !== "" && x !== false)
      .map(([k, x]) => (x === true ? k : `${k}: ${typeof x === "object" ? (x.name || x.label || JSON.stringify(x)) : x}`));
    s = parts.length ? parts.join(", ") : "—";
  } else s = String(v);
  return s.length > 60 ? s.slice(0, 57) + "…" : s;
}
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)
  || (valueText(a) === "—" && valueText(b) === "—");

const prettyZone = (zk, names) => (names && names[zk]) || String(zk).replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const fnLabel = (f, i) => [f?.type || `Function ${i + 1}`, f?.date || ""].filter(Boolean).join(" · ");

// { dept: items[] } - the zone setup and function palettes that changed, one item per field, with the function and zone it is in.
// A zone that is new or gone is one "Zone" item (its elements are logged by the inventory reconcile).
export function setupChanges(prevFns, nextFns) {
  const out = {};
  const push = (dept, it) => { (out[dept] = out[dept] || []).push(it); };
  const prevList = Array.isArray(prevFns) ? prevFns : [];
  (Array.isArray(nextFns) ? nextFns : []).forEach((nf, i) => {
    const pf = prevList[i];
    if (!nf || !pf) return; // a function added / removed is logged by the inventory reconcile
    const fn = fnLabel(nf, i);
    FN_FIELDS.forEach(([k, label, dept]) => {
      if (!(k in nf) && !(k in pf)) return;
      if (!same(pf[k], nf[k])) push(dept, { name: label, change: "setting", from: valueText(pf[k], k), to: valueText(nf[k], k), fn, zones: [] });
    });
    // a zone's size drives its truss, platform and fabric
    const pd = pf.dims && typeof pf.dims === "object" ? pf.dims : {}, nd = nf.dims && typeof nf.dims === "object" ? nf.dims : {};
    const dimNames = { ...(pf.zoneNames || {}), ...(nf.zoneNames || {}) };
    Object.keys(nd).forEach((zk) => {
      if (!(zk in pd)) return;
      const t = (d) => ["L", "W", "H"].filter((x) => Number(d?.[x]) > 0).map((x) => `${x} ${Number(d[x])}`).join(" × ") || "—";
      if (t(pd[zk]) !== t(nd[zk])) push("Tenting", { name: "Zone size (ft)", change: "setting", from: t(pd[zk]), to: t(nd[zk]), fn, zones: [prettyZone(zk, dimNames)] });
    });
    const pz = pf.zones && typeof pf.zones === "object" ? pf.zones : null;
    const nz = nf.zones && typeof nf.zones === "object" ? nf.zones : null;
    if (!pz || !nz) return;
    const names = { ...(pf.zoneNames || {}), ...(nf.zoneNames || {}) };
    new Set([...Object.keys(pz), ...Object.keys(nz)]).forEach((zk) => {
      const a = pz[zk], b = nz[zk], zone = prettyZone(zk, names);
      if (!a || !b) return;
      const rowsOf = (z) => [z, ...(Array.isArray(z.extraTrussRows) ? z.extraTrussRows : []), ...(Array.isArray(z.extraPlatformRows) ? z.extraPlatformRows : [])];
      // the zone's own fields, then each extra truss / platform row's
      const ra = rowsOf(a), rb = rowsOf(b);
      const nRows = Math.max(ra.length, rb.length);
      for (let ri = 0; ri < nRows; ri++) {
        const x = ra[ri] || {}, y = rb[ri] || {};
        ZONE_FIELDS.forEach(([k, label, dept]) => {
          if (ri > 0 && !(k in x) && !(k in y)) return;
          if (same(x[k], y[k])) return;
          push(dept, { name: ri ? `${label} (row ${ri + 1})` : label, change: "setting", from: valueText(x[k], k), to: valueText(y[k], k), fn, zones: [zone] });
        });
      }
    });
  });
  return out;
}

// Both, merged per department.
export function buildChangesByDept({ prevInventory, nextInventory, prevFns, nextFns, listsComparable = true }) {
  const out = {};
  const add = (m) => Object.entries(m).forEach(([d, items]) => { out[d] = [...(out[d] || []), ...items]; });
  if (listsComparable) add(listLineChanges(prevInventory, nextInventory));
  add(setupChanges(prevFns, nextFns));
  return out;
}

// A palette in the catalogue changed (Manage → Library): the live orders whose functions use it by name, as
// [{ eo, dept, fn }] - Fabric for a Fabric Palette, Floral for a Flower Palette. Only events still to come.
export function ordersUsingPalette(eventOrders, paletteName, today) {
  const want = String(paletteName || "").trim().toLowerCase();
  if (!want) return [];
  const uses = (v) => String(v || "").split(",").map((s) => s.trim().toLowerCase()).includes(want);
  const out = [];
  (Array.isArray(eventOrders) ? eventOrders : []).forEach((eo) => {
    if (!eo || String(eo.status || "").toLowerCase() === "cancelled") return;
    (Array.isArray(eo.functionsDetail) ? eo.functionsDetail : []).forEach((f, i) => {
      if (!f || (today && f.date && f.date < today)) return;
      if (uses(f.fabricPalette)) out.push({ eo, dept: "Fabric", fn: fnLabel(f, i) });
      if (uses(f.flowerPalette)) out.push({ eo, dept: "Floral", fn: fnLabel(f, i) });
    });
  });
  return out;
}

// The catalogue before and after a save → the palettes whose colours changed: [{ name, from, to }] (a deleted palette: to "deleted").
export function changedPalettes(prev, next) {
  const key = (p) => String(p?.name || "").trim().toLowerCase();
  const colours = (p) => (Array.isArray(p?.anchorColours) ? p.anchorColours : []).map((c) => String(c?.name ?? c ?? "").trim()).filter(Boolean);
  const nm = new Map((Array.isArray(next) ? next : []).filter((p) => key(p)).map((p) => [key(p), p]));
  const out = [];
  (Array.isArray(prev) ? prev : []).forEach((p) => {
    if (!key(p)) return;
    const n = nm.get(key(p));
    const a = colours(p).join(", ") || "—";
    if (!n) { out.push({ name: p.name, from: a, to: "deleted" }); return; }
    const b = colours(n).join(", ") || "—";
    if (a !== b) out.push({ name: n.name, from: a, to: b });
  });
  return out;
}
