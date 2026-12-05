import { useState } from "react";
import { loadPdfLibs, isStaleChunk, reloadForUpdate } from "../../lib/ims/deptBookPdf";
import { loadExcelJS, downloadWorkbook, styleHeader } from "../../lib/excel";
import { buildManpowerPlan } from "../../lib/ims/manpowerPlanExport";

// Same glyph as DepartmentOpsTab.jsx's own IconDownload (a document you take away) — kept as its
// own tiny copy here rather than a shared export, matching how that file already keeps its small
// icon consts local rather than centralized.
const IconDownload = ({ s = 14 }) => (
  <svg width={s} height={s} viewBox="0 0 16 16" fill="none" aria-hidden="true">
    <path d="M9.2 1.8H4.4a1.4 1.4 0 0 0-1.4 1.4v9.6a1.4 1.4 0 0 0 1.4 1.4h7.2a1.4 1.4 0 0 0 1.4-1.4V5.6L9.2 1.8Z" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M9 2v3.4h3.6" stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round" />
    <path d="M8 7.6v4m0 0L6.4 10M8 11.6 9.6 10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const fmtMonth = ({ y, m }) => new Date(y, m, 1).toLocaleDateString("en-IN", { month: "long", year: "numeric" });

// ═══ "📊 Export Manpower Plan" — owner ask 2026-12-01 ═══
// Every sold event already carries a day-wise crew schedule once Deal Check has synced it
// (manpowerPlanExport.js's own header comment explains why this is pure aggregation, not a new
// manpower calculation). This button turns that into a month-ahead booking sheet, one section per
// department THIS LOGIN CAN SEE (deptOptions) — never the other departments, matching how the
// department tabs themselves are already restricted (owner's own call: a Furniture head gets
// Furniture's plan, not the whole event's, same as every other view in Dept Ops).
export default function ManpowerPlanExportButton({ eventOrders, pickMonth, deptOptions, settings, inventory, flowerPatterns, venueFilter, authUser, disabled, compact = false }) {
  const [busy, setBusy] = useState(null); // "xlsx" | "pdf" | null
  const [menuOpen, setMenuOpen] = useState(false);
  // The live one-line summary, computed only when the menu opens — NOT read during ordinary render
  // (QA agent catch, 2026-12-01: this was being computed unconditionally for the button's own
  // `title` tooltip, which reruns on EVERY Dept Ops redraw — a keystroke, a realtime update, any of
  // it — rebuilding all 7 departments' crew for every sold event in the month each time, ~340ms on
  // an admin login. Nothing on this page needs that number until someone actually opens the menu).
  const [summary, setSummary] = useState("");
  const monthLabel = fmtMonth(pickMonth);

  // Built fresh per click (not memoized) — this is a single on-demand export over ~50 events ×
  // however many departments the login can see, pure-function work with no UI to keep in sync, so
  // there's nothing to gain from caching it across renders and a real risk of serving a stale month
  // if pickMonth/venueFilter moved since the last render that would have rebuilt it.
  const plans = () => deptOptions.map((dept) => ({
    dept,
    plan: buildManpowerPlan({ orders: eventOrders, pickMonth, dept, settings, inventory, flowerPatterns, venueFilter }),
  }));

  const toggleMenu = () => {
    setMenuOpen((wasOpen) => {
      const willOpen = !wasOpen;
      if (willOpen) setSummary(summaryLine(plans()));
      return willOpen;
    });
  };

  const summaryLine = (all) => {
    const totalCrewDays = all.reduce((s, { plan }) => s + Object.values(plan.typeTotals).reduce((a, b) => a + b, 0), 0);
    const skippedCount = new Set(all.flatMap(({ plan }) => plan.skipped.map((s) => s.id))).size;
    return `${monthLabel} · ${totalCrewDays} crew-day${totalCrewDays === 1 ? "" : "s"} across ${deptOptions.length} dept${deptOptions.length === 1 ? "" : "s"}`
      + (skippedCount ? ` · ${skippedCount} sold event${skippedCount === 1 ? "" : "s"} without a day-wise plan` : "");
  };

  const fileStem = `Ambria_Manpower_Plan_${pickMonth.y}-${String(pickMonth.m + 1).padStart(2, "0")}`;

  const exportExcel = async () => {
    setBusy("xlsx"); setMenuOpen(false);
    try {
      const all = plans();
      const ExcelJS = await loadExcelJS();
      const wb = new ExcelJS.Workbook();
      wb.creator = "Ambria IMS";

      const s1 = wb.addWorksheet("Summary");
      s1.columns = [
        { header: "Department", key: "dept", width: 16 }, { header: "Crew type", key: "type", width: 20 },
        { header: "Month total (crew-days)", key: "total", width: 22 },
        { header: "Peak day", key: "peakDate", width: 14 }, { header: "Peak day count", key: "peakCount", width: 15 },
      ];
      all.forEach(({ dept, plan }) => Object.entries(plan.typeTotals).forEach(([type, total]) => {
        s1.addRow({ dept, type, total, peakDate: plan.peak[type]?.date || "", peakCount: plan.peak[type]?.count || 0 });
      }));
      if (!s1.rowCount || s1.rowCount < 2) s1.addRow({ dept: "No day-wise crew in this range yet." });
      styleHeader(s1);

      // One sheet per department — date rows (every day this department needs ANY crew), crew-type
      // columns, a day total on the right. Same shape the PDF export below uses, so a head cross-
      // checking the two formats never has to re-learn a different layout.
      all.forEach(({ dept, plan }) => {
        const ws = wb.addWorksheet(dept.slice(0, 31));
        const types = Object.keys(plan.typeTotals);
        // addRow with an array, not an object keyed "a" — no ws.columns are defined on this early-
        // return path, so a keyed row silently writes nothing (QA agent catch, 2026-12-01).
        if (!types.length) { ws.addRow(["No day-wise crew for this department in this range."]); return; }
        ws.columns = [{ header: "Date", key: "date", width: 13 }, ...types.map((t) => ({ header: t, key: t, width: 16 })), { header: "Day total", key: "total", width: 11 }];
        Object.keys(plan.days).sort().forEach((date) => {
          const row = { date };
          let total = 0;
          types.forEach((t) => { const c = plan.days[date][t] || 0; if (c) row[t] = c; total += c; });
          row.total = total;
          ws.addRow(row);
        });
        styleHeader(ws);
        ws.views = [{ state: "frozen", ySplit: 1 }];
        if (plan.skipped.length) {
          ws.addRow({});
          const hdr = ws.addRow({ date: "Sold, no day-wise plan yet — run Sync planning:" });
          hdr.font = { italic: true, color: { argb: "FF9A3412" } };
          plan.skipped.forEach((sk) => ws.addRow({ date: sk.client }));
        }
      });

      await downloadWorkbook(wb, `${fileStem}.xlsx`);
    } catch (e) {
      alert(`Could not make the manpower plan export.\n\n${e?.message || e}`);
    } finally {
      setBusy(null);
    }
  };

  const exportPdf = async () => {
    setBusy("pdf"); setMenuOpen(false);
    try {
      const all = plans();
      const [{ jsPDF }] = await loadPdfLibs();
      // Landscape: several crew-type columns per department read more naturally wide than tall,
      // same reasoning the department book's own multi-column tables already follow.
      const pdf = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
      const W = pdf.internal.pageSize.getWidth(), H = pdf.internal.pageSize.getHeight(), M = 36;
      let y = M;
      const room = (h) => { if (y + h > H - M) { pdf.addPage(); y = M; } };
      // Plain jsPDF text, not the html2canvas department-book route — this is a table of figures,
      // same reasoning as downloadActualsPdf's own comment just above it in DepartmentOpsTab.jsx.
      const row = (cells, { bold = false, fill = null, h = 15 } = {}) => {
        room(h);
        if (fill) { pdf.setFillColor(...fill); pdf.rect(M, y - 11, W - M * 2, h, "F"); }
        pdf.setFont("helvetica", bold ? "bold" : "normal");
        cells.forEach(([t, x, align]) => pdf.text(String(t ?? ""), x, y, { align: align || "left" }));
        y += h;
      };

      pdf.setFont("helvetica", "bold"); pdf.setFontSize(15);
      pdf.text(`Monthly Manpower Requirement — ${monthLabel}`, M, y); y += 18;

      all.forEach(({ dept, plan }) => {
        const types = Object.keys(plan.typeTotals);
        y += 8; room(24);
        pdf.setFont("helvetica", "bold"); pdf.setFontSize(11.5);
        pdf.text(dept, M, y); y += 15;
        if (!types.length) {
          pdf.setFont("helvetica", "italic"); pdf.setFontSize(9); pdf.setTextColor(120);
          room(13); pdf.text("No day-wise crew for this department in this range.", M, y); y += 13; pdf.setTextColor(0);
          return;
        }
        pdf.setFontSize(9);
        const colW = Math.min(100, (W - M * 2 - 70) / (types.length + 1));
        const cx = { date: M };
        types.forEach((t, i) => { cx[t] = M + 70 + i * colW; });
        cx.total = M + 70 + types.length * colW;
        row([["Date", cx.date], ...types.map((t) => [t, cx[t]]), ["Total", cx.total]], { bold: true, fill: [229, 231, 235] });
        Object.keys(plan.days).sort().forEach((date, i) => {
          const dayTotal = types.reduce((s, t) => s + (plan.days[date][t] || 0), 0);
          const isPeak = types.some((t) => plan.peak[t]?.date === date);
          row([[date, cx.date], ...types.map((t) => [plan.days[date][t] || "–", cx[t]]), [dayTotal, cx.total]],
            { fill: isPeak ? [254, 243, 199] : (i % 2 ? [249, 250, 251] : null) });
        });
        if (plan.skipped.length) {
          y += 3; room(13);
          pdf.setFont("helvetica", "italic"); pdf.setFontSize(8); pdf.setTextColor(154, 52, 18);
          pdf.text(`Sold, no day-wise plan yet (run Sync planning): ${plan.skipped.map((s) => s.client).join(", ")}`, M, y, { maxWidth: W - M * 2 });
          y += 13; pdf.setTextColor(0);
        }
      });

      pdf.setFont("helvetica", "normal"); pdf.setFontSize(8); pdf.setTextColor(120);
      pdf.text(`Generated ${new Date().toLocaleString("en-IN")} — ${authUser?.name || "-"}`, M, H - 16);
      pdf.save(`${fileStem}.pdf`);
    } catch (err) {
      if (isStaleChunk(err)) { reloadForUpdate(); return; }
      alert(`Could not make the manpower plan PDF.\n\n${err?.message || err}`);
    } finally {
      setBusy(null);
    }
  };

  // Cheap and static — never triggers the aggregation. The live figure only shows once the menu is
  // actually open (`summary` state, set in toggleMenu above).
  const buttonTitle = busy ? "Building…" : `Every sold event's crew need for ${monthLabel}, by department`;

  return (
    <div className="relative shrink-0">
      <button type="button" onClick={toggleMenu} disabled={disabled || !!busy} title={buttonTitle}
        className={(compact ? "gap-1 px-2.5 py-1 text-xs" : "gap-1.5 px-3 py-1.5 text-sm") + " hidden sm:inline-flex shrink-0 items-center ml-1 rounded-lg font-semibold whitespace-nowrap border border-gray-200 bg-white text-gray-700 hover:text-gray-900 hover:bg-gray-50 hover:-translate-y-0.5 hover:shadow-[0_1px_2px_rgba(16,24,40,0.06),0_4px_10px_-6px_rgba(16,24,40,0.2)] disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:translate-y-0 disabled:hover:bg-white disabled:hover:text-gray-700 disabled:hover:shadow-none transition-all duration-150"}>
        {busy
          ? <span aria-hidden="true" className="w-3.5 h-3.5 rounded-full border-2 border-gray-300 border-t-blue-600 animate-spin" />
          : <IconDownload s={compact ? 12 : 14} />}
        <span>{busy === "xlsx" ? "Building Excel…" : busy === "pdf" ? "Building PDF…" : "Export Manpower Plan"}</span>
      </button>
      {menuOpen && !busy && (
        <>
          {/* Click-outside backdrop — transparent, just closes the menu. */}
          <div className="fixed inset-0 z-10" onMouseDown={() => setMenuOpen(false)} />
          <div className={(compact ? "left-0" : "right-0") + " absolute top-full mt-1 z-20 w-64 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 bg-white shadow-lg py-1"}>
            <div className="px-3 py-2 text-[11px] text-gray-500 border-b border-gray-100 leading-snug">{summary}</div>
            <button type="button" onClick={exportExcel} className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">📊 Excel (.xlsx)</button>
            <button type="button" onClick={exportPdf} className="w-full text-left px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">📄 PDF</button>
          </div>
        </>
      )}
    </div>
  );
}
