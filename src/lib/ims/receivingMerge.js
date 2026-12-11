// Site Receiving: one row per ITEM (owner ask 2026-12-11: "kit mai ho ya normally added ho, hai toh ek hi item na - usko sirf ek
// dikhao aur quantity puri hogi"). Planning and the trucks keep a kit's part as its own line per kit ("inv:<id>@<kit>") - each kit
// is loaded on its own - so the same pot in Pillar Console, in Wooden Console and added loose read as 2-3 identical rows on Site.
// Here they fold into one row by department + item: need and arriving add up, and on a truck the lines of that item add up too.
// Receipts stay saved per truck line (receiving.trucks[id].items[dept][key]) - Planning, challans and older receipts read them
// there - so a count typed on the merged row is split back over its lines (receiptSplit) and read back as their sum.
import { lineReceipt } from "./receiving";

// "inv:<id>@<kit>" -> "inv:<id>" (any other key as it is)
export function itemKeyOf(key) {
  const k = String(key ?? "");
  return k.startsWith("inv:") ? k.replace(/@.*$/, "") : k;
}

// need Map ("dept|key" -> need line) -> the same keyed by dept + item: qty summed, notes merged (a kit-part note dropped - the row
// is the item, not one kit's part), a piece size kept only while every line has the same one.
export function mergeNeedByItem(need) {
  const out = new Map();
  (need instanceof Map ? need : new Map()).forEach((n) => {
    const key = itemKeyOf(n.key);
    const id = n.dept + "|" + key;
    const notes = (n.notes || []).filter((t) => !/^Part of /.test(String(t)));
    const cur = out.get(id);
    if (!cur) { out.set(id, { ...n, key, qty: Number(n.qty) || 0, notes, lineKeys: [n.key] }); return; }
    cur.qty += Number(n.qty) || 0;
    if ((cur.perPiece || null) !== (n.perPiece || null)) cur.perPiece = null;
    if (!cur.photo && n.photo) cur.photo = n.photo;
    notes.forEach((t) => { if (!cur.notes.includes(t)) cur.notes.push(t); });
    cur.lineKeys.push(n.key);
  });
  return out;
}

// What has left on one truck line and is expected at the site (as the panel weighs a receipt)
export function lineGone(ln) {
  return Math.max(0, (Number(ln.planned) || 0) + (Number(ln.extra) || 0) - (Number(ln.loadingQty) || 0));
}

// Flat truck lines -> one per truck + department + item. parts: the original lines ({ key, gone }), in order, for the receipt.
export function mergeTruckLinesByItem(lines) {
  const out = [];
  const at = new Map();
  (lines || []).forEach((ln) => {
    const key = itemKeyOf(ln.key);
    const id = (ln.truck?.id ?? "") + "|" + ln.dept + "|" + key;
    const part = { key: ln.key, gone: lineGone(ln) };
    if (!at.has(id)) { at.set(id, out.length); out.push({ ...ln, key, parts: [part] }); return; }
    const cur = out[at.get(id)];
    for (const f of ["planned", "extra", "loadingQty", "arrivedQty", "customQty"]) {
      const v = (Number(cur[f]) || 0) + (Number(ln[f]) || 0);
      if (v || cur[f] != null || ln[f] != null) cur[f] = v;
    }
    if (!cur.photo && ln.photo) cur.photo = ln.photo;
    cur.parts.push(part);
  });
  return out;
}

// The receipt of a merged row: got = the sum (a line not counted yet counts what left on it), null when no line is counted;
// the first flag / note.
export function mergedReceipt(truckReceiving, dept, parts) {
  const rs = (parts || []).map((p) => ({ p, r: lineReceipt(truckReceiving, dept, p.key) }));
  const counted = rs.some(({ r }) => r.got != null);
  const got = counted ? rs.reduce((t, { p, r }) => t + (r.got != null ? Number(r.got) || 0 : p.gone), 0) : null;
  const flagged = rs.find(({ r }) => r.flag);
  const noted = rs.find(({ r }) => r.note);
  return { got, flag: flagged ? flagged.r.flag : null, note: noted ? noted.r.note : "" };
}

// A count typed on a merged row, split back over its lines: each line up to what left on it, in order, the rest on the last line.
// [{ key, got }]. null / undefined stays null on every line.
export function receiptSplit(parts, got) {
  const list = parts || [];
  if (got == null || got === "") return list.map((p) => ({ key: p.key, got: null }));
  let left = Math.max(0, Number(got) || 0);
  return list.map((p, i) => {
    const take = i === list.length - 1 ? left : Math.min(left, p.gone);
    left = Math.round((left - take) * 100) / 100;
    return { key: p.key, got: take };
  });
}
