// ═══ Guest rental challan ═══ (owner ask 2026-12-03: "ek button banao ... guest name phone number, date daalu fir niche challan
// wala format aayega usme user item name dalega fir next column mai uska qty fir uske next mai rental price")
// A challan typed by hand for a guest who rents items - not tied to any event, truck or Deal Check. Nothing is saved to the database:
// the form makes the PDF and that PDF is the record. Same page style as the truck challan (lib/ims/challanPdf).
import { loadPdfLibs, loadPdfLogosOnce } from "./deptBookPdf.js";
import { LOGO_BOX } from "../studio/brand.js";

const num = (v) => { const n = Number(String(v ?? "").replace(/,/g, "")); return Number.isFinite(n) && n > 0 ? n : 0; };

/** The lines that count: a name, or a qty/price, typed in. Each with its amount (qty × rental price). */
export function guestChallanLines(rows) {
  return (rows || [])
    .map((r) => ({ name: String(r?.name || "").trim(), qty: num(r?.qty), price: num(r?.price) }))
    .filter((r) => r.name || r.qty || r.price)
    .map((r) => ({ ...r, amount: r.qty * r.price }));
}

export const guestChallanTotal = (rows) => guestChallanLines(rows).reduce((s, r) => s + r.amount, 0);

/** What is still missing before the challan can be made ("" when ready). */
export function guestChallanProblem({ guest, phone, date, shift, venue, rows, driver, driverPhone, vehicle, senderPhone }) {
  if (!String(guest || "").trim()) return "Enter the guest's name";
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length !== 10) return "Enter a 10-digit phone number";
  if (!date) return "Pick the date";
  // shift: required since the challan holds stock (owner ask 2026-12-18) - Lunch / Dinner decide what else that day can have it
  if (shift !== undefined && !String(shift || "").trim()) return "Pick the shift (Morning / Lunch / Sundowner / Dinner)";
  // venue: required (owner ask 2026-12-15). Left undefined by an older caller = not asked for.
  if (venue !== undefined && !String(venue || "").trim()) return "Enter the venue";
  // truck details: required (owner ask 2026-12-15). Left undefined by an older caller = not asked for.
  if (driver !== undefined && !String(driver || "").trim()) return "Enter the driver's name";
  if (driverPhone !== undefined && String(driverPhone || "").replace(/\D/g, "").length !== 10) return "Enter the driver's 10-digit phone";
  if (vehicle !== undefined && !String(vehicle || "").trim()) return "Enter the vehicle no.";
  if (senderPhone !== undefined && String(senderPhone || "").replace(/\D/g, "").length !== 10) return "Enter the sender's 10-digit phone";
  const lines = guestChallanLines(rows);
  if (!lines.length) return "Add at least one item";
  if (lines.some((l) => !l.name)) return "Every line needs an item name";
  if (lines.some((l) => !l.qty)) return "Every line needs a qty";
  return "";
}

// "Rs." not "₹": jsPDF's built-in font has no rupee sign.
export const rs = (n) => "Rs. " + Math.round(Number(n) || 0).toLocaleString("en-IN");
const dateText = (d) => (d ? new Date(d + "T00:00:00").toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : "-");

export async function downloadGuestChallanPdf({ guest, phone, date, shift = "", venue = "", driver = "", driverPhone = "", vehicle = "", senderPhone = "", rows, userName = "" }) {
  const lines = guestChallanLines(rows);
  const [{ jsPDF }] = await loadPdfLibs();
  const pdf = new jsPDF({ unit: "pt", format: "a4" });
  const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 40;
  const cx = { sn: M + 6, name: M + 34, qty: W - M - 190, price: W - M - 100, amt: W - M - 6 };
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
  pdf.text("Ambria - Rental Challan", M, y); y += 22;
  pdf.setFillColor(238, 236, 253); pdf.rect(M, y - 10, W - M * 2, 26, "F");
  pdf.setFillColor(79, 70, 229); pdf.rect(M, y - 10, 3, 26, "F");
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(13); pdf.setTextColor(30, 27, 75);
  pdf.text(`Guest: ${String(guest || "").trim() || "-"}  |  ${dateText(date)}${String(shift || "").trim() ? ", " + String(shift).trim() : ""}`, M + 8, y + 5);
  y += 26;
  pdf.setTextColor(17); pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text(`Phone: ${String(phone || "").trim() || "______"}`, M, y);
  pdf.text(`Venue: ${String(venue || "").trim() || "______________"}`, M + 200, y); y += 26;
  pdf.setFontSize(9.5);
  row([["#", cx.sn], ["Item", cx.name], ["Qty", cx.qty, "right"], ["Rental price", cx.price, "right"], ["Amount", cx.amt, "right"]], { bold: true, fill: [243, 244, 246] });
  lines.forEach((l, i) => row([[i + 1, cx.sn], [l.name, cx.name], [l.qty, cx.qty, "right"], [rs(l.price), cx.price, "right"], [rs(l.amount), cx.amt, "right"]]));
  row([["Total", cx.name], [lines.reduce((s, l) => s + l.qty, 0), cx.qty, "right"], ["", cx.price], [rs(lines.reduce((s, l) => s + l.amount, 0)), cx.amt, "right"]], { bold: true, fill: [249, 250, 251] });
  // Truck (2026-12-15): driver, vehicle no. and the sender's phone - a blank line to fill by hand when not typed
  y += 18; room(40);
  pdf.setFont("helvetica", "bold"); pdf.setFontSize(10.5); pdf.text("Truck", M, y); y += 16;
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  const t = (v, blank) => String(v || "").trim() || blank;
  pdf.text(`Driver: ${t(driver, "______________")}`, M, y);
  pdf.text(`Driver phone: ${t(driverPhone, "____________")}`, M + 260, y); y += 16;
  pdf.text(`Vehicle no.: ${t(vehicle, "____________")}`, M, y);
  pdf.text(`Sender phone: ${t(senderPhone, "____________")}`, M + 260, y);
  y += 30; room(40);
  pdf.setFont("helvetica", "normal"); pdf.setFontSize(10);
  pdf.text("Given by: _______________      Received by (guest): _______________", M, y); y += 20;
  pdf.text("Returned on: ____________      Checked by: ____________", M, y);
  pdf.setFontSize(8); pdf.setTextColor(120);
  pdf.text(`Generated ${new Date().toLocaleString("en-IN")} - ${userName || "-"}`, M, H - 20);
  const safe = (t) => String(t || "").replace(/[\\/:*?"<>|]+/g, "-").trim();
  pdf.save(`Rental Challan - ${safe(guest) || "Guest"} - ${date || "no date"}.pdf`);
}
