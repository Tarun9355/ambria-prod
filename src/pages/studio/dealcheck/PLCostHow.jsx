// The "how" panel under one Project cost breakdown line (Deal Check → P&L). What it says comes from
// lib/studio/plCostHow; this only lays it out. Inline styles, like the rest of DealCheckOverlay, with
// the same colour tokens (lib/studio/dcTokens) so the panel sits in the card without a second palette.
import { TILE_BG, TILE_BORDER, INK, INK_2, INK_3, GOOD, BAD } from "../../../lib/studio/dcTokens";
import ReceiptFiles, { ReceiptThumb, filesBesideThumb } from "../../../components/shared/ReceiptFiles";

const NUM = { fontVariantNumeric: "tabular-nums" };

// One item of the list. When the list has Ops bill photos it lines up in three columns - the bill's photo (or "No bill"), what it was
// for, the amount - so photos never push the rows out of line (owner 2026-12-28: "allignment sab aese clusterred lagra hai ... hover
// lagao"); the row highlights under the pointer and the photo previews large on hover.
function ItemRow({ it, fmt, thumbs, card }) {
  const rest = filesBesideThumb(it.receipts);
  return (
    <div className={"transition-colors duration-150 " + (card ? "bg-white hover:bg-indigo-50/50" : "hover:bg-white")}
      style={{ display: "grid", gridTemplateColumns: thumbs ? "40px minmax(0,1fr) auto" : "minmax(0,1fr) auto", columnGap: 10, alignItems: "center",
        padding: card ? "6px 9px" : "5px 6px", borderRadius: 8, fontSize: 12, ...(card ? { border: `1px solid ${TILE_BORDER}` } : {}) }}>
      {thumbs && <ReceiptThumb files={it.receipts} bill={!!it.bill} />}
      <span style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 2 }}>
        <span style={{ color: card ? INK_2 : INK, overflowWrap: "anywhere", lineHeight: 1.35 }}>
          {it.label}
          {it.note && <span style={{ color: INK_3 }}> · {it.note}</span>}
        </span>
        {it.sub && <span style={{ fontSize: 10.5, color: INK_3, lineHeight: 1.3 }}>{it.sub}</span>}
        {rest.length > 0 && <ReceiptFiles files={rest} size="sm" className="mt-1" />}
      </span>
      <span style={{ flexShrink: 0, fontWeight: card ? 650 : 600, color: INK, ...NUM }}>{fmt(it.amount)}</span>
    </div>
  );
}

export default function PLCostHow({ how, fmt }) {
  const thumbs = how.items.some((it) => it.receipts?.length);
  const sign = (n) => (Math.round(n) === 0 ? null : (n > 0 ? "+" : "−") + fmt(Math.abs(n)));
  // Manpower: Actual in two sub-columns, IMS Planning's own staff and vendor crew (owner 2026-12-30)
  // plus "Ops extra", the Casual Labour Ops paid beyond a department's crew, when there is any
  const split = !!how.splitActual;
  const opsCol = split && how.depts.some((r) => r.actualOps > 0);
  const subs = opsCol ? 3 : 2;
  const GRID_CLS = !split ? "dc2-howgrid" : opsCol ? "dc2-howgrid6" : "dc2-howgrid5";
  const COLS = !split ? "minmax(0,1fr) 84px 84px 72px" : opsCol ? "minmax(0,1fr) 84px 80px 84px 80px 72px" : "minmax(0,1fr) 84px 80px 84px 72px";
  const sub = (v, strong) => <span style={{ textAlign: "right", color: INK, fontWeight: strong ? 700 : 600, ...NUM }}>{fmt(v || 0)}</span>;
  const actualCells = (r, strong) => split ? (r.actual == null && !strong ? <span style={{ gridColumn: `span ${subs}`, textAlign: "right", color: INK_3, fontWeight: 600 }}>—</span> : <>
    {sub(r.actualInHouse, strong)}{sub(r.actualVendor, strong)}{opsCol && sub(r.actualOps, strong)}
  </>) : <span style={{ textAlign: "right", color: r.actual > 0 ? INK : INK_3, fontWeight: 600, ...NUM }}>{r.actual > 0 ? fmt(r.actual) : "—"}</span>;
  return (
    <div className="dc2-howbox" style={{ padding: "10px 12px", borderRadius: 10, background: TILE_BG, border: `1px solid ${TILE_BORDER}`, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {how.lines.map((l, i) => <div key={i} style={{ fontSize: 12, lineHeight: 1.45, color: INK_2 }}>{l}</div>)}
      </div>

      {how.depts.length > 0 && (
        // scrolls sideways on a phone when the Manpower table has its Ops extra column (dc2-howgrid6 keeps a min width there)
        <div style={{ display: "flex", flexDirection: "column", gap: 1, overflowX: "auto" }}>
          {split && (
            <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px" }}>
              <span /><span />
              <span style={{ gridColumn: `3 / span ${subs}`, textAlign: "center", paddingBottom: 2, borderBottom: `1px solid ${TILE_BORDER}` }}>Actual</span>
            </div>
          )}
          <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px 3px" }}>
            <span>{split ? "Dept" : "Department"}</span>
            <span style={{ textAlign: "right" }}>Planned</span>
            {split ? <><span style={{ textAlign: "right" }} title="Our own staff - Labour Rates' In-house rate">In-house</span><span style={{ textAlign: "right" }} title="Vendor crew - the picked vendor's Labour Rates rate">Vendor</span>{opsCol && <span style={{ textAlign: "right" }} title="Casual Labour paid through Ops beyond the department's crew">Ops extra</span>}</> : <span style={{ textAlign: "right" }}>Actual</span>}
            <span style={{ textAlign: "right" }}>Δ</span>
          </div>
          {how.depts.map((r) => {
            const dl = r.delta ?? (r.actual - r.planned);
            const s = sign(dl);
            return (
              <div key={r.d} className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, alignItems: "baseline", padding: "4px 4px", fontSize: 12 }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontWeight: 600, color: INK }}>{r.d}</span>
                  {r.note && <span style={{ color: INK_3, fontSize: 10.5 }}>{r.note}</span>}
                </span>
                <span style={{ textAlign: "right", color: INK_2, ...NUM }}>{fmt(r.planned)}</span>
                {actualCells(r)}
                <span style={{ textAlign: "right", fontWeight: 600, color: s ? (dl > 0 ? BAD : GOOD) : INK_3, ...NUM }}>{s || "—"}</span>
              </div>
            );
          })}
          {how.deptTotal && (() => {
            // the departments summed: planned without add-ons, actual with them - the line's own Planned / Actual (owner 2026-12-29)
            const t = how.deptTotal;
            const s = sign(t.delta);
            return (
              <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, alignItems: "baseline", padding: "6px 4px 2px", marginTop: 2, borderTop: `1px solid ${TILE_BORDER}`, fontSize: 12, fontWeight: 700 }}>
                <span style={{ color: INK }}>Total</span>
                <span style={{ textAlign: "right", color: INK_2, ...NUM }}>{fmt(t.planned)}</span>
                {split ? actualCells(t, true) : <span style={{ textAlign: "right", color: INK, ...NUM }}>{fmt(t.actual)}</span>}
                <span style={{ textAlign: "right", color: s ? (t.delta > 0 ? BAD : GOOD) : INK_3, ...NUM }}>{s || "—"}</span>
              </div>
            );
          })()}
        </div>
      )}

      {how.items.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 3, paddingTop: 6, borderTop: `1px dashed ${TILE_BORDER}` }}>
          <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px" }}>{how.itemsTitle} ({how.items.length})</div>
          {how.compact ? how.items.map((it, i) => {
            // one plain row per bill under the department that logged it, which heads its group with the group's total (the On-site
            // expenses list, owner 2026-12-28: "dept wise dikha do")
            const head = it.group && (i === 0 || how.items[i - 1].group !== it.group);
            const groupTotal = head ? how.items.filter((x) => x.group === it.group).reduce((s, x) => s + x.amount, 0) : 0;
            return (
              <div key={i} style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                {head && (
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: i ? "8px 10px 1px" : "2px 10px 1px", fontSize: 11, fontWeight: 700, color: INK }}>
                    <span>{it.group}</span><span style={{ color: INK_2, ...NUM }}>{fmt(groupTotal)}</span>
                  </div>
                )}
                <ItemRow it={it} fmt={fmt} thumbs={thumbs} card />
              </div>
            );
          }) : how.items.map((it, i) => <ItemRow key={i} it={it} fmt={fmt} thumbs={thumbs} />)}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: how.compact ? "4px 10px 0" : "4px 6px 0", fontSize: 12, fontWeight: 700, color: INK }}>
            <span>{how.deptTotal ? "List total" : "Total"}</span><span style={NUM}>{fmt(how.itemsTotal)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
