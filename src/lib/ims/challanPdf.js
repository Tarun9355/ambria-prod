// ═══ One trip's challan, straight from what is saved on the trip ═══ (owner ask 2026-12-02: "Open challan daba ke yahi download kardo")
// Planning → 📜 Challan History downloads a trip's challan right there, without opening Dept Ops. It reads the trip's own saved load
// keys (every department's loads / spares / items added from inventory / essentials) the same way the Site page's truck manifest does
// (lib/ims/eventTrucks labelForLoadKey) - so it needs no department's Deal Check snapshot and works for any past trip. Same page layout
// as Dept Ops' "Download PDF" (Item / Dept / Qty, the essentials, the sign-off lines). What it cannot add is Dept Ops' own per-line notes
// (a "can be made" split, a Fabric / carpet design chosen in Planning) - those still come with Dept Ops' own button.
import { tripsOf, tripFnOf, labelForLoadKey } from "./eventTrucks.js";
import { loadPdfLibs, loadPdfLogosOnce } from "./deptBookPdf.js";
import { LOGO_BOX } from "../studio/brand.js";

// Who sends the truck (owner ask 2026-12-15) - the line under Vehicle / Driver / Phone on every truck challan. Blank = a line to fill by hand.
export const truckSenderText = (truck, sep = "  |  ") => `Sender: ${String(truck?.senderName || "").trim() || "______"}${sep}Sender phone: ${String(truck?.senderPhone || "").trim() || "______"}`;

/** Every line on one trip, across every department: [{ dept, name, qty, extra, unit }] (loads and spares of one key are one line). */
export function challanLinesOfTrip(trip, inventory, trussInv) {
  const byKey = new Map();
  const add = (dept, key, q, x) => {
    const n = Number(q) || 0, e = Number(x) || 0;
    if (n <= 0 && e <= 0) return;
    const k = dept + "|" + key;
    const cur = byKey.get(k);
    if (cur) { cur.qty += n; cur.extra += e; return; }
    const lbl = labelForLoadKey(key, inventory, trussInv);
    // photo: Challan History's View shows each item's photo (owner ask 2026-12-02); the PDF itself prints none
    byKey.set(k, { dept, name: lbl.label, qty: n, extra: e, unit: String(key).startsWith("plat:") ? "pc" : "", photo: lbl.photo || "" });
  };
  Object.entries(trip?.loads || {}).forEach(([d, m]) => Object.entries(m || {}).forEach(([k, q]) => add(d, k, q, 0)));
  Object.entries(trip?.extra || {}).forEach(([d, m]) => Object.entries(m || {}).forEach(([k, x]) => add(d, k, 0, x)));
  const out = [...byKey.values()];
  // items added straight from a department's own inventory (not in the deal)
  Object.entries(trip?.custom || {}).forEach(([d, list]) => (Array.isArray(list) ? list : []).forEach((c) => {
    if (!(Number(c?.qty) > 0)) return;
    const inv = c.invId != null ? (inventory || []).find((i) => String(i.id) === String(c.invId)) : null;
    const photo = c.photo || c.img || inv?.img || (Array.isArray(inv?.photoUrls) && inv.photoUrls[0]) || "";
    out.push({ dept: d, name: c.name || "", qty: Number(c.qty), extra: 0, unit: "", added: true, photo });
  }));
  return out;
}

/** Essentials put on this trip: [{ dept, name, qty }] (trip.tools[dept][name] = qty). */
export const challanToolsOfTrip = (trip) => Object.entries(trip?.tools || {}).flatMap(([d, m]) => Object.entries(m || {}).filter(([, q]) => Number(q) > 0).map(([name, q]) => ({ dept: d, name, qty: Number(q) })));

const dateVenueLine = (eo) => {
  const fns = Array.isArray(eo?.functionsDetail) && eo.functionsDetail.length ? eo.functionsDetail : [{ date: eo?.date, venue: eo?.venue }];
  const seen = new Set();
  return fns.map((f) => [String(f?.date || "").slice(0, 10), f?.venue].filter(Boolean).join(" · ")).filter((s) => s && !seen.has(s) && seen.add(s)).join(" + ");
};
const fnLabel = (fd, i) => [fd?.type || `Function ${i + 1}`, fd?.venue, String(fd?.date || "").slice(0, 10)].filter(Boolean).join(" · ");
const qtyText = (l) => `${l.qty}${l.unit ? ` ${l.unit}` : ""}${l.extra ? ` + ${l.extra} extra` : ""}`;

/** The trip's event line and destination, as the challan prints them: { event: "date · venue", goesTo: "Wedding · Exotica · date" | "" }.
 *  Shared with Challan History's read-only View, so the screen and the PDF can never say different things. */
export function challanHeadOfTrip(eo, trip) {
  const fi = tripFnOf(trip);
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  const event = (fi != null && fns[fi]) ? [String(fns[fi].date || "").slice(0, 10), fns[fi].venue].filter(Boolean).join(" · ") : (dateVenueLine(eo) || "-");
  return { event, goesTo: fi != null && fns[fi] ? fnLabel(fns[fi], fi) : "" };
}

/** Build and save the challan PDF for one trip. truckNo / tripNo: the numbers Dept Ops shows (creation order). */
export async function downloadTripChallanPdf({ eo, truck, tripId, truckNo, tripNo, inventory, trussInv, userName = "" }) {
  const trip = tripsOf(truck).find((t) => t.id === tripId);
  if (!eo || !truck || !trip) throw new Error("This trip is no longer on the event.");
  const [{ jsPDF }] = await loadPdfLibs();
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
  const cx = { name: M + 6, dept: M + 300, qty: W - M - 6 };
  let y = M;
  const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  const row = (cells, { bold = false, fill = null, h = 20 } = {}) => {
    room(h);
    if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 13, W - M * 2, h, "F"); }
    pdf.setDrawColor(221); pdf.line(M, y - 13 + h, W - M, y - 13 + h);
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left", maxWidth: align === "right" ? undefined : 280 }));
    y += h;
  };
  const header = () => row([["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
  const logos = await loadPdfLogosOnce().catch(() => ({}));
  if (logos?.dark) {
    const lh = 34, lw = lh * LOGO_BOX.cw / LOGO_BOX.ch;
    pdf.addImage(logos.dark, "PNG", M, y - 6, lw, lh);
    y += lh + 18;
  }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.setTextColor(79, 70, 229);
  pdf.text(`Ambria - Combined Challan - Truck ${truckNo} - Trip ${tripNo}`, M, y); y += 22;
  pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  // THIS trip's own function's date/venue only, not every function the event has (QA report,
  // 2026-12-02: a multi-function event showed its OTHER, unrelated dates next to a trip that only
  // ever went to one of them). No single function on the trip keeps the full summary.
  const { event: eventWhen, goesTo } = challanHeadOfTrip(eo, trip);
  // Event line gets its own highlighted band — the single most important thing to confirm before
  // loading/unloading, same treatment Dept Ops' and the Site page's own combined challans use
  // (owner ask, 2026-12-02).
  room(28);
  pdf.setFillColor(238, 236, 253); pdf.rect(M, y - 10, W - M * 2, 26, "F");
  pdf.setFillColor(79, 70, 229); pdf.rect(M, y - 10, 3, 26, "F");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.setTextColor(30, 27, 75);
  pdf.text(`Event: ${eo.clientName || "-"}  |  ${eventWhen}`, M + 8, y + 5);
  y += 26;
  pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text(`Vehicle: ${truck.vehicle || "______"}  |  Driver: ${truck.driver || "______"}  |  Phone: ${truck.phone || "______"}`, M, y); y += 16;
  pdf.text(truckSenderText(truck), M, y); y += 16;
  if (goesTo) { pdf.setFont("helvetica", "bold"); pdf.text(`Goes to: ${goesTo}`, M, y); pdf.setFont("helvetica", "normal"); y += 16; }
  y += 10;
  pdf.setFontSize(9.5);
  pdf.setFont("helvetica", "bold"); pdf.text("Inventory on this trip — every department", M, y); y += 16;
  header();
  const lines = challanLinesOfTrip(trip, inventory, trussInv);
  if (lines.length) lines.forEach((l) => row([[l.name + (l.added ? " (added, not in Build)" : ""), cx.name], [l.dept, cx.dept], [qtyText(l), cx.qty, "right"]]));
  else row([["No items assigned to this trip", cx.name]]);
  const tools = challanToolsOfTrip(trip);
  if (tools.length) {
    y += 12; room(36);
    pdf.setFont("helvetica", "bold"); pdf.text("Essentials / tools on this trip", M, y); y += 16;
    header();
    tools.forEach((t) => row([[t.name, cx.name], [t.dept, cx.dept], [t.qty, cx.qty, "right"]]));
  }
  y += 30; room(40);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text("Dispatched by: _______________      Received by: _______________", M, y); y += 20;
  pdf.text("Date: ____________      Time: ____________", M, y);
  pdf.setFontSize(8); pdf.setTextColor(120);
  pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${userName || "-"} - from Challan History`, M, H - 20);
  const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
  pdf.save(`Challan - Combined - Truck ${truckNo} - Trip ${tripNo} - ${safe(eo.clientName || "Event")} - ${safe(dateVenueLine(eo).split(" · ")[0] || "no date")}.pdf`);
}
