// Agent test for commit ac609dca: a Deal Check Production / Buying (custom) item carries fnIdx + byFn, so IMS Planning
// (DepartmentOpsTab.jsx) loads it on its function's DATE column instead of "Other".
//
// The Planning maths lives inside the DepartmentOpsTab component (not exported), so it is reproduced here line for line:
//   dateCols            DepartmentOpsTab.jsx:2107-2130
//   allFnMaps           DepartmentOpsTab.jsx:2136
//   scaleInts           DepartmentOpsTab.jsx:2139-2147
//   rowNeeds/needOfFn   DepartmentOpsTab.jsx:2148-2166
//   qtyOnDate           DepartmentOpsTab.jsx:2179-2180
//   otherQty            DepartmentOpsTab.jsx:2189-2194
//   rentalDiffers       DepartmentOpsTab.jsx:2197-2198
//   invShown (scoped)   DepartmentOpsTab.jsx:2199-2266 (qty / total / load parts)
//   mergeFabricChoiceRows gate + key  DepartmentOpsTab.jsx:1783-1798
// The snapshot line is built with the exact expression of DealCheckOverlay.jsx:2158-2161, and real library code is imported
// for everything that is exported (deptLoadList.blockedGroupedFor, loadByDate, siteFunctionScope, eventOrderFnRemoval).
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { loadOnDate, sumOnDate } from "../../lib/ims/loadByDate";
import { qtyMapsOfFn as qtyMapsLib, scopeLineToFn } from "../../lib/ims/siteFunctionScope";
import { blockedGroupedFor } from "../../lib/ims/deptLoadList";
import { removeFnFromEventOrderData } from "../../lib/studio/eventOrderFnRemoval";

// ── DealCheckOverlay.jsx:2152-2161 (one custom item -> one deptInv line) ──
const dcLine = (c) => {
  const amt = (c.manualPrice || c.refPrice || 0) * (Number(c.qty) || 1);
  if (amt <= 0) return null;
  return { name: c.subCat || c.name || c.cat || "Custom item", photo: c.photo || "", qty: Number(c.qty) || 1, unit: c.manualPrice || c.refPrice || 0, total: Math.round(amt), sub: c.subCat || "", imsId: c.refItemId || null, prodOrBuy: c.type === "buying" ? "buying" : "production",
    ...(c.fnIdx != null ? { fnIdx: c.fnIdx, byFn: { [c.fnIdx]: { qty: Number(c.qty) || 1, rentalQty: Number(c.qty) || 1, total: Math.round(amt) } } } : {}) };
};
// the pre-commit line (old snapshot shape)
const dcLineOld = (c) => { const l = dcLine({ ...c, fnIdx: null }); return l; };

// ── DepartmentOpsTab.jsx:1783-1798 (only the gate + key matter for custom lines) ──
const mergeRows = (rows, inventory) => {
  const invById = new Map((inventory || []).map((it) => [String(it.id), it]));
  const groups = new Map(); const out = [];
  rows.forEach((r) => {
    const item = r.invId != null ? invById.get(String(r.invId)) : null;
    if (r.isKit || !item || r.mappedPart || r.mappedFor || r.platformRiser || r.stockOnly) { out.push(r); return; }
    const k = String(r.invId) + "|" + (r.prodOrBuy || "") + "|" + (r.foc ? "foc" : "") + "|" + (r.qtyUnit || "") + "|" + (r.blockedOnly ? "bo" : "") + "|" + (r.isSwapped ? "sw:" + (r.swappedFrom || "") : "");
    const g = groups.get(k);
    if (!g) { const copy = { ...r, byFn: r.byFn ? { ...r.byFn } : null }; groups.set(k, copy); out.push(copy); return; }
    g.qty += r.qty; g.rentalQty += r.rentalQty; g.total += r.total;
    if (r.byFn) { g.byFn = g.byFn || {}; Object.entries(r.byFn).forEach(([fi, v]) => { const cur = g.byFn[fi]; g.byFn[fi] = cur ? { qty: cur.qty + v.qty, rentalQty: cur.rentalQty + v.rentalQty, total: cur.total + v.total } : { ...v }; }); }
  });
  return out;
};

// ── DepartmentOpsTab.jsx:2107-2266, reproduced ──
function planning(sel, inventory = []) {
  const mpFns = Array.isArray(sel?.functionsDetail) ? sel.functionsDetail : []; // lib/ims/deptCrew.js:147
  const qtyMapsOfFn = (fd) => qtyMapsLib(fd, inventory);
  const dateCols = (() => {
    const dates = new Set(); const chains = new Map();
    mpFns.forEach((fd, fi) => {
      const d = String(fd?.date || "").slice(0, 10);
      if (!d) return;
      dates.add(d);
      const vk = String(fd?.venue || "").trim().toLowerCase() || `fn:${fi}`;
      if (!chains.has(vk)) chains.set(vk, new Map());
      const days = chains.get(vk);
      if (!days.has(d)) days.set(d, []);
      days.get(d).push({ key: String(fd?.fnIdx ?? fi), maps: qtyMapsOfFn(fd) });
    });
    if (dates.size < 2) return [];
    const venueChains = [...chains.values()].map(days => [...days.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, maps]) => ({ date, maps })));
    const entries = venueChains.flat().flatMap(day => day.maps);
    return [...dates].sort().map(date => ({ date, venueChains, entries }));
  })();
  const allFnMaps = mpFns.map((fd, fi) => ({ key: String(fd?.fnIdx ?? fi), maps: qtyMapsOfFn(fd) }));
  const scaleInts = (list, target) => {
    const sum = list.reduce((a, x) => a + x.n, 0);
    if (!(sum > target) || sum <= 0) return list.map(x => ({ ...x }));
    const raw = list.map(x => ({ ...x, exact: (x.n * target) / sum }));
    const out = raw.map(x => ({ ...x, n: Math.floor(x.exact) }));
    let left = target - out.reduce((a, x) => a + x.n, 0);
    [...out].sort((a, b) => (b.exact - Math.floor(b.exact)) - (a.exact - Math.floor(a.exact))).forEach(x => { if (left > 0 && x.exact - Math.floor(x.exact) > 0) { x.n += 1; left -= 1; } });
    return out;
  };
  const rowNeeds = (it) => {
    const zoneOf = (m) => (it.prodOrBuy ? 0 : ((it.invId && m.maps.byId.get(String(it.invId))) || m.maps.byName.get(String(it.name || "").trim().toLowerCase()) || 0));
    const out = new Map();
    if (it.byFn) {
      const baseOf = (k) => Number(it.byFn[k]?.rentalQty ?? it.byFn[k]?.qty) || 0;
      const baseAll = Object.keys(it.byFn).reduce((sum, k) => sum + baseOf(k), 0);
      const unattributed = Math.max(0, (Number(it.rentalQty ?? it.qty) || 0) - baseAll);
      const extras = scaleInts(allFnMaps.map(m => ({ key: m.key, n: Math.max(0, zoneOf(m) - baseOf(m.key)) })), unattributed);
      allFnMaps.forEach(m => out.set(m.key, baseOf(m.key) + (extras.find(e => e.key === m.key)?.n || 0)));
    } else {
      const cap = Number(it.rentalQty ?? it.qty) || 0;
      scaleInts(allFnMaps.map(m => ({ key: m.key, n: zoneOf(m) })), cap).forEach(z => out.set(z.key, z.n));
    }
    return out;
  };
  const needOfFn = (it) => { const needs = rowNeeds(it); return (m) => needs.get(m.key) || 0; };
  const isTrussLine = (it) => String((it?.src || it)?.sub || "").trim().toLowerCase() === "truss structure";
  const qtyOnDate = (col, it) => (isTrussLine(it) ? sumOnDate : loadOnDate)(col.venueChains, col.date, needOfFn(it));
  const otherQty = (it) => {
    if (!dateCols.length) return 0;
    const need = needOfFn(it);
    const dated = dateCols[0].entries.reduce((sum, m) => sum + need(m), 0);
    return Math.max(0, (Number(it.rentalQty ?? it.qty) || 0) - dated);
  };
  const rentalDiffers = (it) => Number(it.rentalQty ?? it.qty) !== (Number(it.qty) || 0)
    || (dateCols.length > 0 && (otherQty(it) > 0 || dateCols.reduce((sum, c) => sum + qtyOnDate(c, it), 0) + otherQty(it) !== (Number(it.rentalQty ?? it.qty) || 0)));
  // the date -> qty view of All functions
  const columns = (it) => Object.fromEntries(dateCols.map(c => [c.date, qtyOnDate(c, it)]));
  // one-function view (invScoped), DepartmentOpsTab.jsx:2199-2265 - qty (load), rentalQty (need) and total only
  const scoped = (rows, invFn) => rows.map(it => {
    const q = rowNeeds(it).get(String(mpFns[invFn]?.fnIdx ?? invFn)) || 0;
    if (!q) return null;
    const fnRow = it.byFn && it.byFn[String(mpFns[invFn]?.fnIdx ?? invFn)];
    let kitPartsValue = 0;
    if (it.byFn) {
      const fnRental = fnRow ? (Number(fnRow.rentalQty ?? fnRow.qty) || 0) : 0;
      const extraQty = Math.max(0, q - fnRental);
      if (extraQty > 0) {
        const rws = Object.values(it.byFn);
        const unQty = (Number(it.rentalQty ?? it.qty) || 0) - rws.reduce((sum, r) => sum + (Number(r.rentalQty ?? r.qty) || 0), 0);
        const unTotal = (Number(it.total) || 0) - rws.reduce((sum, r) => sum + (Number(r.total) || 0), 0);
        const rate = unQty > 0 && unTotal > 0 ? unTotal / unQty : (fnRental > 0 ? (Number(fnRow.total) || 0) / fnRental : (Number(it.total) || 0) / Math.max(1, Number(it.rentalQty ?? it.qty) || 1));
        kitPartsValue = extraQty * rate;
      }
    }
    const total = it.byFn ? Math.round((Number(fnRow?.total) || 0) + kitPartsValue) : Math.round((Number(it.total) || 0) * ((Number(it.qty) || 0) > 0 ? q / Number(it.qty) : 1));
    let load = q;
    const fnKey = String(mpFns[invFn]?.fnIdx ?? invFn);
    const fnDate = String(mpFns[invFn]?.date || "").slice(0, 10);
    const dcol = dateCols.find(c => c.date === fnDate);
    if (dcol && !isTrussLine(it)) {
      const chain = dcol.venueChains.find(days => days.some(d => d.date === fnDate && d.maps.some(m => m.key === fnKey)));
      if (chain) {
        const needs = rowNeeds(it);
        const day = chain.find(d => d.date === fnDate);
        const top = day.maps.reduce((best, m) => ((needs.get(m.key) || 0) > (needs.get(best.key) || 0) ? m : best), day.maps[0]);
        load = top.key === fnKey ? Math.min(q, loadOnDate([chain], fnDate, needOfFn(it))) : 0;
      }
    }
    return { name: it.name, qty: load, rentalQty: q, total };
  }).filter(Boolean);
  return { mpFns, dateCols, rowNeeds, qtyOnDate, otherQty, rentalDiffers, columns, scoped };
}

// Deal Check snapshot -> Planning's grouped rows, through the real lib (deptLoadList.blockedGroupedFor)
const rowsOf = (sel, d = "Structure", inventory = []) => mergeRows(blockedGroupedFor(d, { sel, inventory, blocks: {}, catToDept: () => d }), inventory);

const fns2 = [
  { fnIdx: 0, type: "Haldi", date: "2027-01-19", venue: "Aura", elements: {} },
  { fnIdx: 1, type: "Wedding", date: "2027-01-21", venue: "Aura", elements: {} },
];
const prop = { id: "ci1", type: "production", cat: "Structure", subCat: "Custom Arch", qty: 3, manualPrice: 5000, refItemId: "I0000000001", zoneKey: "stage" };
const inventory = [{ id: "I0000000001", name: "Gold Arch", cat: "Structure" }];

describe("source guard: the reproduced line still matches DealCheckOverlay.jsx", () => {
  it("OK: DealCheckOverlay.jsx still pushes fnIdx + byFn on custom lines; DepartmentOpsTab rowNeeds still reads byFn", () => {
    const dc = readFileSync(new URL("../studio/dealcheck/DealCheckOverlay.jsx", import.meta.url), "utf8");
    expect(dc).toContain("...(c.fnIdx != null ? { fnIdx: c.fnIdx, byFn: { [c.fnIdx]: { qty: Number(c.qty) || 1, rentalQty: Number(c.qty) || 1, total: Math.round(amt) } } } : {})");
    const ops = readFileSync(new URL("./DepartmentOpsTab.jsx", import.meta.url), "utf8");
    expect(ops).toContain("const zoneOf = (m) => (it.prodOrBuy ? 0 :");
    expect(ops).toContain("const fnRow = it.byFn && it.byFn[String(mpFns[invFn]?.fnIdx ?? invFn)];");
    expect(ops).toContain("days.get(d).push({ key: String(fd?.fnIdx ?? fi), maps: qtyMapsOfFn(fd) });");
  });
});

describe("1. custom item in function 1 of 2 (different dates)", () => {
  const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 0 })] } };
  const rows = rowsOf(sel, "Structure", inventory);
  const P = planning(sel, inventory);
  it("OK: qty on function 1's date, nothing on function 2's date, Other = 0, Rental column not flagged", () => {
    expect(rows).toHaveLength(1);
    const it0 = rows[0];
    expect(it0.invId).toBe(null); // deptLoadList.js:173 - prodOrBuy lines are never keyed as the rented item
    expect(P.columns(it0)).toEqual({ "2027-01-19": 3, "2027-01-21": 0 });
    expect(P.otherQty(it0)).toBe(0);
    expect(P.rentalDiffers(it0)).toBe(false);
  });
  it("OK: added in function 2 -> function 2's date", () => {
    const s2 = { ...sel, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 1 })] } };
    const r = rowsOf(s2, "Structure", inventory)[0];
    expect(planning(s2, inventory).columns(r)).toEqual({ "2027-01-19": 0, "2027-01-21": 3 });
    expect(planning(s2, inventory).otherQty(r)).toBe(0);
  });
  it("OK: consecutive days at the same venue - a custom item on day 2 still loads in full (no standing credit from a day-1 need it never had)", () => {
    const fnsC = [{ ...fns2[0], date: "2027-01-20" }, fns2[1]].map((f, i) => ({ ...f, date: i === 0 ? "2027-01-20" : "2027-01-21" }));
    const s = { id: "e1", functionsDetail: fnsC, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 1 })] } };
    const r = rowsOf(s, "Structure", inventory)[0];
    expect(planning(s, inventory).columns(r)).toEqual({ "2027-01-20": 0, "2027-01-21": 3 });
  });
});

describe("3. two functions on the SAME date at the same venue", () => {
  const fnsSame = [
    { fnIdx: 0, type: "Haldi", date: "2027-01-19", venue: "Aura", elements: {} },
    { fnIdx: 1, type: "Mehendi", date: "2027-01-19", venue: "Aura", elements: {} },
    { fnIdx: 2, type: "Wedding", date: "2027-01-21", venue: "Aura", elements: {} },
  ];
  it("OK: a custom item of the 2nd same-day function loads its full qty on that date, Other 0", () => {
    const sel = { id: "e1", functionsDetail: fnsSame, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 1 })] } };
    const r = rowsOf(sel, "Structure", inventory)[0];
    const P = planning(sel, inventory);
    expect(P.columns(r)).toEqual({ "2027-01-19": 3, "2027-01-21": 0 });
    expect(P.otherQty(r)).toBe(0);
  });
  it("OK: the same custom item added in BOTH same-day functions = two lines, each loaded in full (3 + 3, not shared as max)", () => {
    const sel = { id: "e1", functionsDetail: fnsSame, deptInventory: { Structure: [dcLine({ ...prop, id: "a", fnIdx: 0 }), dcLine({ ...prop, id: "b", fnIdx: 1 })] } };
    const rs = rowsOf(sel, "Structure", inventory);
    const P = planning(sel, inventory);
    expect(rs).toHaveLength(2);
    expect(rs.reduce((s, r) => s + P.columns(r)["2027-01-19"], 0)).toBe(6);
  });
  it("OK: function-scoped view - the function holding it loads the full qty, its same-day sibling shows nothing", () => {
    const sel = { id: "e1", functionsDetail: fnsSame, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 1 })] } };
    const rs = rowsOf(sel, "Structure", inventory);
    const P = planning(sel, inventory);
    expect(P.scoped(rs, 1)).toEqual([{ name: "Custom Arch", qty: 3, rentalQty: 3, total: 15000 }]);
    expect(P.scoped(rs, 0)).toEqual([]);
  });
});

describe("4. same imsId as a custom item in two functions", () => {
  const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 0 }), dcLine({ ...prop, fnIdx: 1, qty: 2 })] } };
  it("OK: stays two lines (invId null on prodOrBuy -> mergeFabricChoiceRows never merges them), each with its own byFn", () => {
    const rs = rowsOf(sel, "Structure", inventory);
    expect(rs).toHaveLength(2);
    expect(rs.map(r => Object.keys(r.byFn))).toEqual([["0"], ["1"]]);
    const P = planning(sel, inventory);
    expect(P.columns(rs[0])).toEqual({ "2027-01-19": 3, "2027-01-21": 0 });
    expect(P.columns(rs[1])).toEqual({ "2027-01-19": 0, "2027-01-21": 2 });
  });
  it("OK: even if two such lines were merged (same key), the byFn union keeps both functions", () => {
    const a = { id: "a", invId: "I0000000001", name: "x", qty: 3, rentalQty: 3, total: 3, prodOrBuy: "production", byFn: { 0: { qty: 3, rentalQty: 3, total: 3 } } };
    const b = { ...a, id: "b", qty: 2, rentalQty: 2, total: 2, byFn: { 1: { qty: 2, rentalQty: 2, total: 2 } } };
    const m = mergeRows([a, b], inventory);
    expect(m).toHaveLength(1);
    expect(m[0].byFn).toEqual({ 0: { qty: 3, rentalQty: 3, total: 3 }, 1: { qty: 2, rentalQty: 2, total: 2 } });
  });
  it("OK: a rented line of the same item stays separate from the custom line (prodOrBuy in the key + invId null)", () => {
    const rented = { name: "Gold Arch", qty: 4, rentalQty: 4, unit: 100, total: 400, sub: "", imsId: "I0000000001", fnIdx: 0, byFn: { 0: { qty: 4, rentalQty: 4, total: 400 } } };
    const s = { ...sel, deptInventory: { Structure: [rented, dcLine({ ...prop, fnIdx: 0 })] } };
    const rs = rowsOf(s, "Structure", inventory);
    expect(rs).toHaveLength(2);
    expect(rs.find(r => r.prodOrBuy).qty).toBe(3);
    expect(rs.find(r => !r.prodOrBuy).qty).toBe(4);
  });
});

describe("5. function-scoped view (invScoped)", () => {
  const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 0 })] } };
  const rs = rowsOf(sel, "Structure", inventory);
  const P = planning(sel, inventory);
  it("OK: shows in its own function with qty 3 and the full ₹15000; hidden in the other", () => {
    expect(P.scoped(rs, 0)).toEqual([{ name: "Custom Arch", qty: 3, rentalQty: 3, total: 15000 }]);
    expect(P.scoped(rs, 1)).toEqual([]);
  });
  it("OK: a single-date booking (no date columns) - scoped view still puts it in its function only", () => {
    const one = [{ ...fns2[0] }, { ...fns2[1], date: "2027-01-19" }];
    const s = { ...sel, functionsDetail: one };
    const P1 = planning(s, inventory);
    expect(P1.dateCols).toEqual([]);
    expect(P1.scoped(rowsOf(s, "Structure", inventory), 0)).toHaveLength(1);
    expect(P1.scoped(rowsOf(s, "Structure", inventory), 1)).toHaveLength(0);
  });
});

describe("6. old snapshot (no fnIdx / byFn)", () => {
  const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLineOld(prop)] } };
  const r = rowsOf(sel, "Structure", inventory)[0];
  const P = planning(sel, inventory);
  it("OK: behaves as before - every date 0, all of it not tied to a date (shown in Total qty, there is no Other column), hidden in each function's scoped view", () => {
    expect(r.byFn).toBe(null);
    expect(r.fnIdx).toBe(null);
    expect(P.columns(r)).toEqual({ "2027-01-19": 0, "2027-01-21": 0 });
    expect(P.otherQty(r)).toBe(3);
    expect(P.rentalDiffers(r)).toBe(true);
    expect(P.scoped([r], 0)).toEqual([]);
    expect(P.scoped([r], 1)).toEqual([]);
  });
});

describe("2. index space: c.fnIdx vs functionsDetail[].fnIdx", () => {
  it("OK: a function whose fnIdx is not in functionsDetail yet (added after the sale, not Applied) falls back to Other - not lost, not on a wrong date", () => {
    const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 2 })] } };
    const r = rowsOf(sel, "Structure", inventory)[0];
    const P = planning(sel, inventory);
    expect(P.columns(r)).toEqual({ "2027-01-19": 0, "2027-01-21": 0 });
    expect(P.otherQty(r)).toBe(3);
    expect(P.rentalDiffers(r)).toBe(true);
  });
  it("OK: a function with no date -> Other (the line is still accounted for)", () => {
    const f3 = [...fns2, { fnIdx: 2, type: "Cocktail", date: "", venue: "Aura", elements: {} }];
    const sel = { id: "e1", functionsDetail: f3, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 2 })] } };
    const r = rowsOf(sel, "Structure", inventory)[0];
    expect(planning(sel, inventory).otherQty(r)).toBe(3);
  });
  it("FIXED (low): removing a function shifts deptInventory's byFn / fnIdx with functionsDetail - the custom item stays on its own function's date", () => {
    // Studio: 3 functions, the custom item belongs to B (fnIdx 1). The owner deletes A (idx 0).
    const f3 = [
      { fnIdx: 0, type: "Haldi", date: "2027-01-19", venue: "Aura", elements: {} },
      { fnIdx: 1, type: "Mehendi", date: "2027-01-20", venue: "Aura", elements: {} },
      { fnIdx: 2, type: "Wedding", date: "2027-01-22", venue: "Aura", elements: {} },
    ];
    const data = { functionsDetail: f3, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 1 })] } };
    const { next, changed } = removeFnFromEventOrderData(data, 0, { type: "Haldi", date: "2027-01-19" });
    expect(changed).toBe(true);
    expect(next.functionsDetail.map(f => [f.fnIdx, f.type])).toEqual([[0, "Mehendi"], [1, "Wedding"]]);
    expect(next.deptInventory.Structure[0].byFn).toEqual({ 0: { qty: 3, rentalQty: 3, total: 15000 } });
    expect(next.deptInventory.Structure[0].fnIdx).toBe(0);
    const sel = { id: "e1", ...next };
    const r = rowsOf(sel, "Structure", inventory)[0];
    expect(planning(sel, inventory).columns(r)).toEqual({ "2027-01-20": 3, "2027-01-22": 0 });
  });
  it("OK: functionsDetail out of order - the scoped view reads qty and total by the same fnIdx key", () => {
    // functionsDetail out of fnIdx order (no current writer sorts it, so latent): position 0 holds fnIdx 1, position 1 holds fnIdx 0
    const swapped = [{ ...fns2[1], fnIdx: 1 }, { ...fns2[0], fnIdx: 0 }];
    const sel = { id: "e1", functionsDetail: swapped, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 0 })] } };
    const rs = rowsOf(sel, "Structure", inventory);
    // invFn = 1 is the Haldi chip (fnIdx 0) -> qty 3 found; byFn[1] absent -> fnRow undefined -> whole qty priced as "kit parts" at
    // total/rentalQty = 5000 -> 15000. Right number, but by accident (calc is nulled). Cleaner: read it.byFn[String(mpFns[invFn]?.fnIdx ?? invFn)].
    expect(planning(sel, inventory).scoped(rs, 1)).toEqual([{ name: "Custom Arch", qty: 3, rentalQty: 3, total: 15000 }]);
  });
});

describe("7. other readers of the line's byFn / fnIdx", () => {
  const sel = { id: "e1", functionsDetail: fns2, deptInventory: { Structure: [dcLine({ ...prop, fnIdx: 0 })] } };
  const rs = rowsOf(sel, "Structure", inventory);
  it("OK: Site receiving / truck trips (scopeLineToFn) - now tied to its function only (was: unclaimed -> offered on every function's trips)", () => {
    const ctx = (fi) => ({ fd: fns2[fi], fi, inventory, blocks: {}, eventId: "e1" });
    expect(scopeLineToFn(rs[0], ctx(0))?.qty).toBe(3);
    expect(scopeLineToFn(rs[0], ctx(1))).toBe(null);
    // old snapshot: not claimed by any function (falls to the zone lists, prodOrBuy name is not in them)
    const old = rowsOf({ ...sel, deptInventory: { Structure: [dcLineOld(prop)] } }, "Structure", inventory)[0];
    expect(scopeLineToFn(old, ctx(0))).toBe(null);
    expect(scopeLineToFn(old, ctx(1))).toBe(null);
  });
  it("OK: department income (sum of line totals) is unchanged - byFn is not summed again", () => {
    const oldRows = rowsOf({ ...sel, deptInventory: { Structure: [dcLineOld(prop)] } }, "Structure", inventory);
    expect(rs.reduce((s, x) => s + x.total, 0)).toBe(15000);
    expect(oldRows.reduce((s, x) => s + x.total, 0)).toBe(15000);
  });
  it("OK: the columns of a whole event add up to the line exactly once (date + Other = rental qty)", () => {
    const P = planning(sel, inventory);
    const r = rs[0];
    expect(Object.values(P.columns(r)).reduce((a, b) => a + b, 0) + P.otherQty(r)).toBe(3);
  });
});
