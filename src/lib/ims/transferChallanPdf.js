// The transfer challan as a PDF (owner ask 2026-12-07: "disatch challan history mai print and donload ka button dedo") - one truck
// carrying dismantled stock from one event to another event's site (lib/ims/transferTrucks). Same page style as the guest / truck
// challans: the logo, the title, a From / To box, the truck, one line per item, signatures.
import { loadPdfLibs, loadPdfLogosOnce } from "./deptBookPdf.js";
import { LOGO_BOX } from "../studio/brand.js";

const whenOf = (eo) => {
  const fns = Array.isArray(eo?.functionsDetail) ? eo.functionsDetail : [];
  return fns.map((f) => [String(f?.date || "").slice(0, 10), f?.venue].filter(Boolean).join(" - ")).filter(Boolean).join(" + ") || [eo?.date, eo?.venue].filter(Boolean).join(" - ") || "-";
};
const stamp = (ms) => { try { return new Date(ms).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }); } catch { return ""; } };
export const transferChallanFileName = (truck, fromEo) => {
  const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
  return `Transfer Challan${truck?.serial ? " " + truck.serial : ""} - ${safe(fromEo?.clientName) || "Event"} to ${safe(truck?.toEventName) || "site"} - ${safe(truck?.vehicle) || "truck"}.pdf`;
};

export async function downloadTransferChallanPdf({ fromEo, toEo, truck, lines, userName = "" }) {
  const [{ jsPDF }] = await loadPdfLibs();
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
  const cx = { sn: M + 6, name: M + 34, dept: W - M - 170, qty: W - M - 6 };
  let y = M;
  const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
  const row = (cells, { bold = false, fill = null, h = 20 } = {}) => {
    room(h);
    if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 13, W - M * 2, h, "F"); }
    pdf.setDrawColor(221); pdf.line(M, y - 13 + h, W - M, y - 13 + h);
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left", maxWidth: align === "right" ? undefined : 300 }));
    y += h;
  };
  const logos = await loadPdfLogosOnce().catch(() => ({}));
  if (logos?.dark) {
    const lh = 34, lw = lh * LOGO_BOX.cw / LOGO_BOX.ch;
    pdf.addImage(logos.dark, "PNG", M, y - 6, lw, lh);
    y += lh + 18;
  }
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(16); pdf.setTextColor(79, 70, 229);
  pdf.text(`Ambria - Transfer Challan${truck?.serial ? " #" + truck.serial : ""}`, M, y); y += 22;
  const box = (label, eo, fallback) => {
    pdf.setFillColor(238, 236, 253); pdf.rect(M, y - 10, W - M * 2, 40, "F");
    pdf.setFillColor(79, 70, 229); pdf.rect(M, y - 10, 3, 40, "F");
    pdf.setFont("helvetica", "bold"); pdf.setFontSize(8); pdf.setTextColor(79, 70, 229);
    pdf.text(label, M + 8, y + 1);
    pdf.setFontSize(12); pdf.setTextColor(30, 27, 75);
    pdf.text(`${eo?.clientName || fallback || "-"}   ${eo ? whenOf(eo) : ""}`, M + 8, y + 18, { maxWidth: W - M * 2 - 16 });
    y += 46;
  };
  box("FROM (DISMANTLE)", fromEo);
  box("TO (SITE)", toEo, truck?.toEventName);
  pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text(`Vehicle: ${truck?.vehicle || "______"}   |   Driver: ${truck?.driver || "______"}   |   Phone: ${truck?.phone || "______"}`, M, y); y += 16;
  if (truck?.status === "dispatched") { pdf.text(`Dispatched by: ${truck.dispatchedBy || "-"}   -   ${stamp(truck.dispatchedAt)}`, M, y); y += 16; }
  y += 10;
  pdf.setFontSize(9.5);
  row([["#", cx.sn], ["Item", cx.name], ["Dept", cx.dept], ["Qty", cx.qty, "right"]], { bold: true, fill: [243, 244, 246] });
  (lines || []).forEach((l, i) => row([[i + 1, cx.sn], [l.name + (l.extra ? " (extra)" : ""), cx.name], [l.dept, cx.dept], [l.qty, cx.qty, "right"]]));
  row([["Total", cx.name], ["", cx.dept], [(lines || []).reduce((s, l) => s + (Number(l.qty) || 0), 0), cx.qty, "right"]], { bold: true, fill: [249, 250, 251] });
  y += 30; room(40);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text("Loaded by: _______________      Received by: _______________", M, y); y += 20;
  pdf.text("Date: ____________      Time: ____________", M, y);
  pdf.setFontSize(8); pdf.setTextColor(120);
  pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${userName || "-"}`, M, H - 20);
  pdf.save(transferChallanFileName(truck, fromEo));
}
