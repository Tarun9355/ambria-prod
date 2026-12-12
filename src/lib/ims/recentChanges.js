// What changed on a sold event in the last 48 hours (owner ask 2026-11-15): a warning on its Planning calendar chip, and inside the
// event a list of what changed, where, by whom - so ops notice a change before they set up from an old plan.
//
// Two sources, both already written by the app:
//   - the inventory a deal holds: Studio logs every change to a sold deal's blocked items as an amend_requests row per department
//     (status "logged", requestedAt / requestedBy, items [{ name, change: added | removed | changed | swapped, from, to, fromName }]);
//   - Dept Ops edits (actuals, manpower, truss, carpets, trucks, ...): event_orders.deptOps[dept].changes[section] = { at, by },
//     stamped by stampDeptChanges on every save there.

export const CHANGE_WINDOW_MS = 48 * 60 * 60 * 1000;

// Dept Ops save keys → the block (tile) they belong to, with its name. Unknown keys count as the plan in general.
const KEY_SECTION = {
  expenses: "actuals", mandiLines: "actuals", realMandi: "actuals", discount: "actuals",
  mandiLinesByFn: "actuals", mandiLinesByFnMeta: "actuals", mandiLinesArchived: "actuals", // the Mandi list, one tab per function
  mp: "mp", mpOverrides: "mp", mpExtra: "mp", mpDay: "mp", mpWin: "mp", mpWinCount: "mp", mpWinBasis: "mp", mpWinSplit: "mp",
  trussPlan: "truss", trussFabric: "truss",
  carpetChoice: "carpet",
  itemChoice: "fabreq", shortAlloc: "inv",
  dispatch: "truck", loaded: "truck",
  dismantlePlan: "dism", dismantleSites: "dism",
  movements: "route", // logged on site after the event - the On-site view's Dismantle & routing block
};
// blocks that live on the On-site view, not Planning
export const ONSITE_SECTIONS = new Set(["route", "rcv", "oscrew"]);
export const SECTION_LABEL = {
  inv: "Inventory blocked", actuals: "Actuals", mp: "Manpower plan", truss: "Truss plan", carpet: "Carpet plan",
  truck: "Truck planning", dism: "Dismantle plan", fabreq: "Fabric plan", route: "Dismantle & routing", plan: "Plan",
};
// An inventory-log row written by Studio for something other than the held inventory (lib/studio/buildChangeLog): its own label.
export const SOURCE_LABEL = { build: "Build change", palette: "Palette changed" };
// keys a save carries that are bookkeeping, not a change anyone made to the plan
const NOT_A_CHANGE = new Set(["updatedAt", "updatedBy", "changes", "seen", "mpSeen", "changesSeen"]);

export const sectionOfKey = (k) => KEY_SECTION[k] || "plan";

// ── WHAT A DEPT OPS SAVE CHANGED ── (Kanishk's gaps list, 2026-12-12: the entry said "Truss plan updated" and nothing else)
// The values that differ between the block before the save and the patch, as short "where: old → new" parts - the first 3,
// then "+N more". Kept small on purpose: it is stored on the event order (one per block, the newest), not a history.
const SKIP_LEAF = new Set(["at", "by", "updatedAt", "updatedBy", "changes", "seen", "mpSeen", "changesSeen", "photo", "img", "photoUrls"]);
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const KEY_WORD = {
  mpDay: "Manpower", mpWin: "Shifts", mpWinCount: "Shift count", mpOverrides: "Manpower", mpExtra: "Extra manpower", expenses: "Expense",
  trussPlan: "Truss", trussFabric: "Truss fabric", carpetChoice: "Carpet", itemChoice: "Design", dispatch: "Dispatch", discount: "Discount",
  dismantlePlan: "Dismantle", dismantleSites: "Dismantle site", movements: "Routing", shortAlloc: "Short items",
  label: "label", amount: "amount", vehicle: "vehicle", driver: "driver", phone: "phone", name: "",
};
const pathWord = (seg) => {
  const s = String(seg);
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (d) return `${Number(d[3])} ${MONTHS[Number(d[2]) - 1] || d[2]}`;
  if (/^\d+$/.test(s)) return `#${Number(s) + 1}`;
  if (s in KEY_WORD) return KEY_WORD[s];
  if (/^[a-z]+_[a-z0-9]{6,}$/i.test(s) || /^[a-z]{1,3}\d{6,}/i.test(s)) return ""; // a generated id says nothing to a person
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
};
const leafText = (v) => {
  if (v === undefined || v === null || v === "") return "—";
  if (typeof v === "boolean") return v ? "yes" : "no";
  if (Array.isArray(v)) return v.length ? v.map((x) => (x && typeof x === "object" ? (x.name || x.label || "…") : String(x))).join(", ") : "—";
  if (typeof v === "object") return v.name || v.label || "…";
  const s = String(v);
  return s.length > 28 ? s.slice(0, 25) + "…" : s;
};
function diffLeaves(a, b, path, out) {
  if (out.length > 20) return;
  if (JSON.stringify(a ?? null) === JSON.stringify(b ?? null)) return;
  const isObj = (x) => x && typeof x === "object" && !Array.isArray(x);
  const scalarArr = (x) => Array.isArray(x) && x.every((y) => y === null || typeof y !== "object");
  // a row that is new or gone is one part ("+ Carpet 10 Dec: Red Velvet"), not every field of it
  // a decided row (carpet, design) says which function and date it is for - better than its generated key
  const rowLabel = (x, y) => { const r = (isObj(y) && (y.fnType || y.date)) ? y : x; return isObj(r) ? [r.fnType, r.date ? pathWord(r.date) : ""].filter(Boolean).join(" ") : ""; };
  if ((a === undefined || a === null) && isObj(b)) { out.push({ path, from: "—", to: leafText(b), row: rowLabel(a, b) }); return; }
  if (isObj(a) && (b === undefined || b === null)) { out.push({ path, from: leafText(a), to: "removed", row: rowLabel(a, b) }); return; }
  if (isObj(a) && isObj(b)) {
    // a picked thing (carpet, design) that names itself: one part, its name old → new
    if ((a.name || b.name) && a.name !== b.name) { out.push({ path, from: leafText(a), to: leafText(b), row: rowLabel(a, b) }); return; }
    new Set([...Object.keys(a), ...Object.keys(b)]).forEach((k) => { if (!SKIP_LEAF.has(k)) diffLeaves(a[k], b[k], [...path, k], out); });
    return;
  }
  if (Array.isArray(a) && Array.isArray(b) && !scalarArr(a) && !scalarArr(b)) {
    if (a.length !== b.length) { out.push({ path, from: `${a.length} rows`, to: `${b.length} rows` }); return; }
    a.forEach((x, i) => diffLeaves(x, b[i], [...path, i], out));
    return;
  }
  out.push({ path, from: leafText(a), to: leafText(b) });
}
export function describeDeptChange(prevOps, patch, keys) {
  const parts = [];
  (keys || Object.keys(patch || {})).forEach((k) => { if (!NOT_A_CHANGE.has(k)) diffLeaves(prevOps?.[k], patch?.[k], [k], parts); });
  if (!parts.length) return "";
  const one = (p) => {
    const where = (p.row ? [pathWord(p.path[0]), p.row] : p.path.map(pathWord)).filter(Boolean).join(" ");
    return `${where}${where ? ": " : ""}${p.from} → ${p.to}`;
  };
  const shown = parts.slice(0, 3).map(one).join(" · ");
  return parts.length > 3 ? `${shown} · +${parts.length - 3} more` : shown;
}

// The department's `changes` after a save of `patch`: each block the patch touches stamped with when and by whom, and - when the
// block as it was is passed (prevOps) - what changed in it (`what`, describeDeptChange).
export function stampDeptChanges(prevChanges, patch, at, by, prevOps) {
  const out = { ...(prevChanges && typeof prevChanges === "object" ? prevChanges : {}) };
  const bySection = {};
  Object.keys(patch || {}).forEach((k) => {
    if (NOT_A_CHANGE.has(k)) return;
    (bySection[sectionOfKey(k)] = bySection[sectionOfKey(k)] || []).push(k);
  });
  Object.entries(bySection).forEach(([section, keys]) => {
    const what = prevOps ? describeDeptChange(prevOps, patch, keys) : "";
    out[section] = { at, by: by || "—", ...(what ? { what } : {}) };
  });
  return out;
}

const sign = { added: "+", removed: "−" };
// "+2 Round Table, −1 Chair, Ivory Couch → Beige Couch" - the first few, then "+3 more"
export function itemsSummary(items, max = 3) {
  const list = (Array.isArray(items) ? items : []).filter(Boolean);
  const one = (it) => {
    const name = String(it.name || "Item").trim();
    if (it.change === "swapped") return `${String(it.fromName || "item").trim()} → ${name}`;
    if (it.change === "changed" || it.change === "qty_changed") return `${name} ${it.from ?? "?"} → ${it.to ?? "?"}`;
    // Not a qty change on this deal's own Build - a global recipe it uses changed elsewhere (owner
    // ask 2026-12-01). No qty/sign makes sense here, so it gets its own words instead of silently
    // falling through to "Item" with no "+"/"-" and no indication anything is different.
    if (it.change === "recipe_changed") return `${name} recipe`;
    if (it.change === "mandi_changed") return `${name} mandi price/settings`;
    if (it.change === "setting" || it.change === "palette_changed") return `${name}: ${it.from ?? "—"} → ${it.to ?? "—"}`;
    const q = Number(it.qty ?? (it.change === "removed" ? it.from : it.to)) || 0;
    return `${sign[it.change] || ""}${q ? q + " " : ""}${name}`;
  };
  const shown = list.slice(0, max).map(one);
  return shown.join(", ") + (list.length > max ? ` +${list.length - max} more` : "");
}

// What a logged inventory change says, whatever order its items came in: "Fabric → Iron, −4 Takhat, −8 Buffee" and
// "−8 Buffee, −4 Takhat, Fabric → Iron" are the same change (owner report 2026-11-15: they showed as two entries).
export function changeSignature(items) {
  const one = (it) => [it.change || "", String(it.fromName || "").trim().toLowerCase(), String(it.name || "").trim().toLowerCase(),
    it.from ?? "", it.to ?? "", it.qty ?? "", it.fn || "", (Array.isArray(it.zones) ? it.zones : []).join(",")].join("|");
  return (Array.isArray(items) ? items : []).filter(Boolean).map(one).sort().join(" ; ");
}

// Studio logs the same change again and again (one sold deal showed the same switch 7 times): one entry per change per
// department, the newest, with `times` = how often it was logged. rows: amend_requests rows, newest first.
export function dedupeChangeLogs(rows) {
  const seen = new Map();
  const out = [];
  (rows || []).forEach((r) => {
    if (!r) return;
    const k = `${r.department || ""}|${changeSignature(r.items)}`;
    const first = seen.get(k);
    if (first) { first.times += 1; return; }
    const row = { ...r, times: 1 };
    seen.set(k, row);
    out.push(row);
  });
  return out;
}

// Every change to `eo` within `windowMs` of `now`, newest first: { at, by, dept, section, label, text, times }. The same change
// logged again and again (Studio re-logs a sold deal's inventory on every reconcile - one event showed 99 lines, most repeats) is
// one line: the newest, with how many times it was logged.
// userKey: a department head's, to leave out what they have already seen (unseenChanges) BEFORE repeats are counted - a change
// logged again after their download is one new line, not "x9" with the nine they already saw.
export function eventChanges(eo, amendRequests, now = Date.now(), windowMs = CHANGE_WINDOW_MS, userKey = "") {
  if (!eo) return [];
  const since = now - windowMs;
  const out = [];
  (amendRequests || []).forEach((r) => {
    if (!r || r.eventOrderId !== eo.id || r.status !== "logged") return;
    const at = Number(r.requestedAt) || 0;
    if (at < since || at > now + 60000) return;
    // names: the items as they stand now (added / changed / swapped in) - the rows to light up when the line is opened
    const names = (Array.isArray(r.items) ? r.items : []).filter((it) => it && it.change !== "removed").map((it) => String(it.name || "").trim()).filter(Boolean);
    out.push({ at, by: r.requestedBy || "—", dept: r.department || "", section: "inv", label: SOURCE_LABEL[r.source] || SECTION_LABEL.inv, text: itemsSummary(r.items), names, items: Array.isArray(r.items) ? r.items : [], sig: changeSignature(r.items) });
  });
  Object.entries(eo.deptOps || {}).forEach(([dept, ops]) => {
    Object.entries((ops && ops.changes) || {}).forEach(([section, c]) => {
      const at = Number(c?.at) || 0;
      if (at < since || at > now + 60000) return;
      out.push({ at, by: c.by || "—", dept, section, label: SECTION_LABEL[section] || SECTION_LABEL.plan, text: String(c.what || "") });
    });
  });
  const fresh = unseenChanges(out, eo, userKey);
  fresh.sort((a, b) => b.at - a.at);
  const seen = new Map();
  const merged = [];
  fresh.forEach((c) => {
    const k = `${c.dept}|${c.section}|${c.sig ?? c.text}`;
    const first = seen.get(k);
    if (first) { first.times += 1; return; }
    const line = { ...c, times: 1 };
    seen.set(k, line);
    merged.push(line);
  });
  return merged;
}

// A department head has seen a department's changes once they download its PDF (owner ask 2026-11-15): everything changed up to
// then leaves their list and their calendar mark; anything after shows again. Kept per person on the event,
// deptOps[dept].changesSeen = { [userKey]: at }. Others (an admin) pass no userKey and see every change.
export function unseenChanges(list, eo, userKey) {
  if (!userKey) return list;
  return (list || []).filter((c) => !(Number(eo?.deptOps?.[c.dept]?.changesSeen?.[userKey]) >= c.at));
}

// "just now", "25 min ago", "3 hrs ago", "30 hrs ago", "3 days ago" - hours right up to 48, not "yesterday": inside a 48-hour
// list "yesterday" read as older than the list claims (owner report 2026-11-15). "hrs", not "h": the Hindi screen reads words one
// by one, and a lone "h" would turn every "H 12 ft" into hours
export function agoText(at, now = Date.now()) {
  const m = Math.max(0, Math.round((now - at) / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h <= 48) return `${h} ${h === 1 ? "hr" : "hrs"} ago`;
  return `${Math.round(h / 24)} days ago`;
}
