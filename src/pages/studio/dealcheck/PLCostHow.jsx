// The "how" panel under one Project cost breakdown line (Deal Check → P&L). What it says comes from
// lib/studio/plCostHow; this only lays it out. Inline styles, like the rest of DealCheckOverlay, with
// the same colour tokens (lib/studio/dcTokens) so the panel sits in the card without a second palette.
import { TILE_BG, TILE_BORDER, INK, INK_2, INK_3, GOOD, BAD } from "../../../lib/studio/dcTokens";
import { Fragment, useEffect, useState } from "react";
import { createPortal } from "react-dom";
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

// One department's Inventory rental breakdown, under its row (owner 2026-12-31: "isme how button dedo jisme breakdown dikhega kahan se
// kya aara"): each group (the rental - Planned - then the add-ons, actual only) with its items, largest first; a long list shows its
// first few with "show all". The groups add up to the row's Planned / Actual (lib/studio/plCostHow rentalDeptBreakdown).
const FIRST = 6;
function DeptBreakdown({ groups, planned, actual, fmt, foot = { planned: "Inventory rental", actual: "all the groups above" } }) {
  const [all, setAll] = useState({});
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {groups.map((g) => {
        const open = all[g.key] || g.items.length <= FIRST + 1;
        const items = open ? g.items : g.items.slice(0, FIRST);
        return (
          <div key={g.key} style={{ display: "flex", flexDirection: "column", gap: 1 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "0 2px 2px" }}>
              <span style={{ fontSize: 11.5, fontWeight: 700, color: INK }}>{g.title}</span>
              {/* a group's own tag (Buying: "planned" / "actual"), else the rental's planned + actual / actual only */}
              <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: g.tag === "actual" || g.actualOnly ? "#6F63A8" : INK_3 }}>{g.tag || (g.actualOnly ? "actual only" : "planned + actual")}</span>
              <span style={{ marginLeft: "auto", fontSize: 11.5, fontWeight: 700, color: INK, ...NUM }}>{fmt(g.total)}</span>
            </div>
            {g.note && <div style={{ fontSize: 10.5, color: INK_3, padding: "0 2px 2px" }}>{g.note}</div>}
            {items.map((it, i) => (
              <div key={i} className="hover:bg-gray-50 transition-colors duration-150" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: 10, alignItems: "baseline", padding: "2px 2px 2px 10px", borderRadius: 6, fontSize: 11.5 }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ color: it.adjust ? INK_3 : INK_2, fontStyle: it.adjust ? "italic" : "normal", overflowWrap: "anywhere", lineHeight: 1.35 }}>{it.label}</span>
                  {it.sub && <span style={{ fontSize: 10, color: INK_3, lineHeight: 1.3, overflowWrap: "anywhere" }}>{it.sub}</span>}
                </span>
                <span style={{ color: it.adjust ? INK_3 : INK_2, fontWeight: 600, ...NUM }}>{it.amount < 0 ? "−" + fmt(-it.amount) : fmt(it.amount)}</span>
              </div>
            ))}
            {!open && (
              <button type="button" onClick={() => setAll((o) => ({ ...o, [g.key]: true }))}
                style={{ alignSelf: "flex-start", marginLeft: 10, padding: "2px 0", fontSize: 11, fontWeight: 600, color: "#6F63A8", background: "none", border: 0, cursor: "pointer" }}>
                show all {g.items.length}
              </button>
            )}
          </div>
        );
      })}
      <div style={{ display: "flex", flexWrap: "wrap", gap: "2px 14px", paddingTop: 6, borderTop: `1px dashed ${TILE_BORDER}`, fontSize: 10.5, color: INK_3 }}>
        <span>Planned {fmt(planned)} = {foot.planned}</span>
        {actual != null && <span>Actual {fmt(actual)} = {foot.actual}</span>}
      </div>
    </div>
  );
}

// One department's items added on trucks at dispatch, opened from its "added on trucks" button beside its "how" (owner 2026-12-31: "how ke
// side mai add on truck krke dena tha"); only on a department that has some ("ye tabhi aayega jab add on honge").
function TruckItems({ d, items, fmt }) {
  const total = items.reduce((s, i) => s + i.amount, 0);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "0 2px 2px" }}>
          <span style={{ fontSize: 11.5, fontWeight: 700, color: INK }}>Added on trucks at dispatch</span>
          <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: "#6F63A8" }}>actual only</span>
          <span style={{ marginLeft: "auto", fontSize: 11.5, fontWeight: 700, color: INK, ...NUM }}>{fmt(total)}</span>
        </div>
        {items.map((it, i) => (
          <div key={i} className="hover:bg-gray-50 transition-colors duration-150" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) auto", columnGap: 10, alignItems: "baseline", padding: "2px 2px 2px 10px", borderRadius: 6, fontSize: 11.5 }}>
            <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
              <span style={{ color: INK_2, overflowWrap: "anywhere", lineHeight: 1.35 }}>{it.label}</span>
              {it.sub && <span style={{ fontSize: 10, color: INK_3, lineHeight: 1.3, overflowWrap: "anywhere" }}>{it.sub}</span>}
            </span>
            <span style={{ color: INK_2, fontWeight: 600, ...NUM }}>{fmt(it.amount)}</span>
          </div>
        ))}
        <div style={{ paddingTop: 6, marginTop: 4, borderTop: `1px dashed ${TILE_BORDER}`, fontSize: 10.5, color: INK_3 }}>Items IMS ops put on a truck - not in the deal. Their rent is in {d}'s Actual; the client is not billed for them</div>
    </div>
  );
}

// The modal a department's "how" / "added on trucks" opens in, over Deal Check (its own modals sit at z-index 9100). Closes on ✕, Escape or a
// click outside; the body scrolls when the list is long.
function DeptModal({ title, sub, onClose, children }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return createPortal(
    <div onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9200, background: "rgba(10,10,20,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}
        style={{ width: "min(620px, 100%)", maxHeight: "84vh", background: "#fff", borderRadius: 14, border: `1px solid ${TILE_BORDER}`, boxShadow: "0 18px 50px rgba(20,20,40,0.25)", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ padding: "13px 16px", borderBottom: `1px solid ${TILE_BORDER}`, display: "flex", alignItems: "flex-start", gap: 12 }}>
          <div style={{ minWidth: 0, flex: "1 1 auto" }}>
            <div style={{ fontSize: 14.5, fontWeight: 700, color: INK, letterSpacing: -0.2 }}>{title}</div>
            {sub && <div style={{ fontSize: 11.5, color: INK_3, marginTop: 3, ...NUM }}>{sub}</div>}
          </div>
          <button type="button" onClick={onClose} aria-label="Close" autoFocus
            style={{ flexShrink: 0, width: 30, height: 30, borderRadius: 8, border: `1px solid ${TILE_BORDER}`, background: "transparent", color: INK, fontSize: 14, cursor: "pointer", lineHeight: 1 }}>✕</button>
        </div>
        <div style={{ padding: "12px 16px 14px", overflowY: "auto" }}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export default function PLCostHow({ how, fmt }) {
  // a department's "how" / "added on trucks" opens in a modal, not as a list under the row (owner 2026-12-31: "ye wale how ko click krke
  // modal khulega na ki list niche"): { d, kind: "how" | "trucks" } or null
  const [modal, setModal] = useState(null);
  const thumbs = how.items.some((it) => it.receipts?.length);
  const sign = (n) => (Math.round(n) === 0 ? null : (n > 0 ? "+" : "−") + fmt(Math.abs(n)));
  // Manpower: Actual in two sub-columns, IMS Planning's own staff and vendor crew (owner 2026-12-30)
  // (Vendor: the Casual Labour paid through Ops, ₹0 until Ops has a bill)
  const split = !!how.splitActual;
  const GRID_CLS = split ? "dc2-howgrid5" : "dc2-howgrid";
  const COLS = split ? "minmax(0,1fr) 84px 80px 84px 72px" : "minmax(0,1fr) 84px 84px 72px";
  const sub = (v, strong, title) => <span style={{ textAlign: "right", color: INK, fontWeight: strong ? 700 : 600, ...NUM }} title={title}>{fmt(v || 0)}</span>;
  const actualCells = (r, strong) => split ? (r.actual == null && !strong ? <span style={{ gridColumn: "span 2", textAlign: "right", color: INK_3, fontWeight: 600 }}>—</span> : <>
    {sub(r.actualInHouse, strong)}{sub(r.actualVendor, strong, strong ? undefined : r.vendorFromOps ? "Casual Labour paid through Ops" : "No Ops bill yet")}
  </>) : <span style={{ textAlign: "right", color: r.actual > 0 ? INK : INK_3, fontWeight: 600, ...NUM }}>{r.actual > 0 ? fmt(r.actual) : "—"}</span>;
  return (
    <div className="dc2-howbox" style={{ padding: "10px 12px", borderRadius: 10, background: TILE_BG, border: `1px solid ${TILE_BORDER}`, display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {how.lines.map((l, i) => <div key={i} style={{ fontSize: 12, lineHeight: 1.45, color: INK_2 }}>{l}</div>)}
      </div>

      {how.depts.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 1 }}>
          {split && (
            <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px" }}>
              <span /><span />
              <span style={{ gridColumn: "3 / span 2", textAlign: "center", paddingBottom: 2, borderBottom: `1px solid ${TILE_BORDER}` }}>Actual</span>
            </div>
          )}
          <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, fontSize: 9.5, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: INK_3, padding: "0 4px 3px" }}>
            <span>{split ? "Dept" : "Department"}</span>
            <span style={{ textAlign: "right" }}>Planned</span>
            {split ? <><span style={{ textAlign: "right" }} title="Our own staff - Labour Rates' In-house rate">In-house</span><span style={{ textAlign: "right" }} title="Casual Labour paid through Ops (₹0 until Ops has a bill)">Vendor</span></> : <span style={{ textAlign: "right" }}>Actual</span>}
            <span style={{ textAlign: "right" }}>Δ</span>
          </div>
          {how.depts.map((r) => {
            const dl = r.delta ?? (r.actual - r.planned);
            const s = sign(dl);
            return (
              <Fragment key={r.d}>
              <div className={GRID_CLS} style={{ display: "grid", gridTemplateColumns: COLS, gap: 8, alignItems: "baseline", padding: "4px 4px", fontSize: 12 }}>
                <span style={{ minWidth: 0, display: "flex", flexDirection: "column" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontWeight: 600, color: INK }}>{r.d}</span>
                    {r.breakdown && (
                      <button type="button" onClick={() => setModal({ d: r.d, kind: "how" })} aria-haspopup="dialog"
                        title={`Show the items behind ${r.d}'s figures`}
                        className="dc2-how" style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "1px 7px", borderRadius: 999, border: `1px solid ${modal?.d === r.d && modal.kind === "how" ? "#6F63A8" : TILE_BORDER}`, background: modal?.d === r.d && modal.kind === "how" ? "#EBE8F4" : "#fff", color: "#6F63A8", fontSize: 10.5, fontWeight: 600, cursor: "pointer", lineHeight: 1.4 }}>
                        <span aria-hidden="true" style={{ display: "inline-block", fontSize: 7.5, transform: "none", transition: "transform 0.16s ease" }}>▸</span>how
                      </button>
                    )}
                    {r.trucks?.length > 0 && (() => {
                      // items added on trucks at dispatch, beside "how" (owner 2026-12-31) - only when the department has some
                      const on = modal?.d === r.d && modal.kind === "trucks", n = r.trucks.length;
                      return (
                        <button type="button" onClick={() => setModal({ d: r.d, kind: "trucks" })} aria-haspopup="dialog"
                          title={`${n} item${n === 1 ? "" : "s"} IMS ops added on trucks for ${r.d}`}
                          className="dc2-how" style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "1px 7px", borderRadius: 999, border: `1px solid ${on ? "#6F63A8" : TILE_BORDER}`, background: on ? "#EBE8F4" : "#fff", color: "#6F63A8", fontSize: 10.5, fontWeight: 600, cursor: "pointer", lineHeight: 1.4, whiteSpace: "nowrap" }}>
                          <span aria-hidden="true" style={{ display: "inline-block", fontSize: 7.5, transform: on ? "rotate(90deg)" : "none", transition: "transform 0.16s ease" }}>▸</span>🚚 added on trucks · {n}
                        </button>
                      );
                    })()}
                  </span>
                  {r.note && <span style={{ color: INK_3, fontSize: 10.5 }}>{r.note}</span>}
                </span>
                <span style={{ textAlign: "right", color: INK_2, ...NUM }}>{fmt(r.planned)}</span>
                {actualCells(r)}
                <span style={{ textAlign: "right", fontWeight: 600, color: s ? (dl > 0 ? BAD : GOOD) : INK_3, ...NUM }}>{s || "—"}</span>
              </div>
              </Fragment>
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

      {modal && (() => {
        const r = how.depts.find((x) => x.d === modal.d);
        if (!r) return null;
        const close = () => setModal(null);
        if (modal.kind === "trucks") return (
          <DeptModal title={`${r.d} · added on trucks`} sub="Items IMS ops put on a truck at dispatch" onClose={close}>
            <TruckItems d={r.d} items={r.trucks || []} fmt={fmt} />
          </DeptModal>
        );
        const dl = r.delta ?? (r.actual - r.planned);
        return (
          <DeptModal title={`${r.d} · ${how.modal?.title || "Inventory rental"}`} sub={`Planned ${fmt(r.planned)} · Actual ${r.actual == null ? "—" : fmt(r.actual)}${sign(dl) ? ` · Δ ${sign(dl)}` : ""}`} onClose={close}>
            <DeptBreakdown groups={r.breakdown || []} planned={r.planned} actual={r.actual} fmt={fmt} foot={how.modal} />
          </DeptModal>
        );
      })()}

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
