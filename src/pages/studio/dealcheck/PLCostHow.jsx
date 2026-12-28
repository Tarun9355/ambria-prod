// The "how" panel under one Project cost breakdown line (Deal Check → P&L). What it says comes from
// lib/studio/plCostHow; this only lays it out. Inline styles, like the rest of DealCheckOverlay, with
// the same colour tokens (lib/studio/dcTokens) so the panel sits in the card without a second palette.
import { TILE_BG, TILE_BORDER, CARD_BG, INK, INK_2, INK_3, GOOD, BAD } from "../../../lib/studio/dcTokens";
import ReceiptFiles from "../../../components/shared/ReceiptFiles";

const NUM = { fontVariantNumeric: "tabular-nums" };

export default function PLCostHow({ how, fmt }) {
  const sign = (n) => (Math.round(n) === 0 ? null : (n > 0 ? "+" : "−") + fmt(Math.abs(n)));
  return (
    <div className="dc2-howbox" style={{ padding: "10px 12px", borderRadius: 10, background: TILE_BG, border: `1px solid ${TILE_BORDER}`, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {how.lines.map((l, i) => <div key={i} style={{ fontSize: 12, lineHeight: 1.45, color: INK_2 }}>{l}</div>)}
      </div>

      {how.depts.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <div className="dc2-howgrid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 84px 84px 72px", gap: 8, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px 3px" }}>
            <span>Department</span><span style={{ textAlign: "right" }}>Planned</span><span style={{ textAlign: "right" }}>Actual</span><span style={{ textAlign: "right" }}>Δ</span>
          </div>
          {how.depts.map((r) => {
            const dl = r.delta ?? (r.actual - r.planned);
            const s = sign(dl);
            return (
              <div key={r.d} className="dc2-howgrid" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) 84px 84px 72px", gap: 8, alignItems: "baseline", padding: "4px 4px", fontSize: 12 }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ fontWeight: 600, color: INK }}>{r.d}</span>
                  {r.note && <span style={{ color: INK_3, fontSize: 10.5 }}>{r.note}</span>}
                </span>
                <span style={{ textAlign: "right", color: INK_2, ...NUM }}>{fmt(r.planned)}</span>
                <span style={{ textAlign: "right", color: r.actual > 0 ? INK : INK_3, fontWeight: 600, ...NUM }}>{r.actual > 0 ? fmt(r.actual) : "—"}</span>
                <span style={{ textAlign: "right", fontWeight: 600, color: s ? (dl > 0 ? BAD : GOOD) : INK_3, ...NUM }}>{s || "—"}</span>
              </div>
            );
          })}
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
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, padding: "6px 9px", borderRadius: 8, background: CARD_BG, border: `1px solid ${TILE_BORDER}`, fontSize: 12 }}>
                  <span style={{ color: INK_2, minWidth: 0, overflowWrap: "anywhere", display: "flex", flexDirection: "column", gap: 5 }}>
                    <span>
                      {it.label}
                      {it.note && <span style={{ color: INK_3 }}> · {it.note}</span>}
                    </span>
                    <ReceiptFiles files={it.receipts} />
                  </span>
                  <span style={{ flexShrink: 0, fontWeight: 650, color: INK, ...NUM }}>{fmt(it.amount)}</span>
                </div>
              </div>
            );
          }) : how.items.map((it, i) => (
            <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "3px 4px", fontSize: 12 }}>
              <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                <span style={{ color: INK, overflowWrap: "anywhere" }}>{it.label}</span>
                {it.sub && <span style={{ fontSize: 10.5, color: INK_3 }}>{it.sub}</span>}
                <ReceiptFiles files={it.receipts} className="mt-1" />
              </span>
              <span style={{ flexShrink: 0, fontWeight: 600, color: INK, ...NUM }}>{fmt(it.amount)}</span>
            </div>
          ))}
          <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: how.compact ? "4px 10px 0" : "4px 4px 0", fontSize: 12, fontWeight: 700, color: INK }}>
            <span>Total</span><span style={NUM}>{fmt(how.itemsTotal)}</span>
          </div>
        </div>
      )}
    </div>
  );
}
