import { useState } from "react";
import { createPortal } from "react-dom";
import NumField from "../ui/NumField.jsx";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { searchColours, placeMenu } from "./ColourSelect.jsx";

export { searchColours }; // the search lives in ColourSelect.jsx; re-exported for its tests


// Loose Liza / Masking / Curtain added by hand, by colour + qty (zc.looseFabric: [{ kind, colour, qty }]). One editor for both
// places it is offered: a truss's Fabric card (zone.looseFabric), and (owner ask 2026-11-17) the zone's Elements panel beside "+ Add element"
// (zone.elLooseFabric - a separate list since 2026-12-02, so the two never mirror each other; both are billed).
// rateKey/rateKeyNew are the rates calcZoneFabricCost bills these rows at (pricing.js looseFabricQty), so the ₹ here is
// the ₹ billed.
export const LOOSE_FABRIC_KINDS = [
  { key: "liza", label: "Liza", emoji: "🧣", unit: "kg", stockKey: "lizaStock", rateKey: "lizaKgRate", rateKeyNew: "lizaKgRateNew" },
  { key: "masking", label: "Masking", emoji: "🧱", unit: "pcs", stockKey: "maskingStock", rateKey: "maskingPieceRate", rateKeyNew: "maskingPieceRateNew" },
  { key: "curtain", label: "Curtain", emoji: "🎀", unit: "pcs", stockKey: "curtainStock", rateKey: "curtainPieceRate", rateKeyNew: "curtainPieceRateNew" },
];

// rows / onChange(nextRows): the zone's looseFabric list. useNew: billed at the New fabric rate. free: a FOC truss - shown ₹0.
// caption: the small text after the "Loose fabric" heading.

export default function LooseFabricEditor({ rows: rowsIn, onChange, fabricInv, useNew = false, free = false, caption, showCosts, fmt, S, accent, border, textP, textS, isDark }) {
  const [colourMenu, setColourMenu] = useState(null); // which row's colour picker is open (its index)
  const [menuPos, setMenuPos] = useState(null); // where the open picker sits (fixed, from the button): { left, top|bottom, width, maxHeight }
  const [colourQ, setColourQ] = useState(""); // the search box in the open colour picker
  const [preview, setPreview] = useState(null); // { src, name } of the colour swatch hovered - the enlarge-on-hover
  const rows = Array.isArray(rowsIn) ? rowsIn : [];
  const rates = fabricInv?.rates || {};
  const addRow = () => onChange([...rows, { kind: "liza", colour: "", qty: 0 }]);
  const updRow = (i, patch) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const delRow = (i) => onChange(rows.filter((_, j) => j !== i));
  // Each colour with its reference photo (IMS Admin → Planning → Fabric Stock), so the picker shows what the fabric looks like.
  const colourOpts = (stockKey) => {
    const seen = new Map();
    (fabricInv?.[stockKey] || []).forEach((r) => {
      const c = String(r?.colour || "").trim();
      if (!c) return;
      const k = c.toLowerCase();
      if (!seen.has(k)) seen.set(k, { name: c, photo: r.photo || "" });
      else if (!seen.get(k).photo && r.photo) seen.get(k).photo = r.photo;
    });
    return [...seen.values()].sort((a, b) => a.name.localeCompare(b.name));
  };
  const selStyle = { fontSize: 12.5, padding: "6px 10px", borderRadius: 9, border: `1px solid ${border}`, background: isDark ? "#1A1A2E" : "#fff", color: textP, width: "100%" };
  return (
    <div>
      <div style={{ fontSize: 9, fontWeight: 700, color: textS, textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 6 }}>
        Loose fabric <span style={{ fontWeight: 500, letterSpacing: 0, textTransform: "none", opacity: 0.8 }}>· {caption || `same ${useNew ? "New" : "Old"} rate as above`}</span>
      </div>
      {rows.length > 0 && <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 6 }}>
        {rows.map((row, i) => {
          const meta = LOOSE_FABRIC_KINDS.find((x) => x.key === row.kind) || LOOSE_FABRIC_KINDS[0];
          const opts = colourOpts(meta.stockKey);
          const rawRate = useNew ? rates[meta.rateKeyNew] : rates[meta.rateKey];
          const rate = Number((rawRate === undefined || rawRate === null || rawRate === "") ? rates[meta.rateKey] : rawRate) || 0;
          const rowCost = (Number(row.qty) || 0) * rate;
          // flex + wrap, not a fixed grid: on a narrow screen the colour button drops to its own line instead of being crushed
          return <div key={i} className="lfe-wrap"><div className="lfe-row" style={{ boxSizing: "border-box", padding: "7px 10px", borderRadius: 12, background: isDark ? "rgba(255,255,255,0.04)" : "#fff", border: `1px solid ${border}` }}>
            {/* which fabric: three pills on the row's own line (the app's chips-over-dropdowns rule) - a native <select> showed a tiny, unstyled list */}
            <div role="radiogroup" aria-label="Fabric" className="lfe-kind" style={{ display: "inline-flex", maxWidth: "100%", gap: 2, padding: 3, borderRadius: 999, justifySelf: "start", background: isDark ? "rgba(255,255,255,0.06)" : "rgba(26,26,46,0.05)" }}>
              {LOOSE_FABRIC_KINDS.map((x) => {
                const on = x.key === meta.key;
                return <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) updRow(i, { kind: x.key, colour: "" }); }}
                  style={{ display: "inline-flex", alignItems: "center", gap: 5, height: 28, padding: "0 11px", borderRadius: 999, cursor: "pointer", fontSize: 12, fontWeight: on ? 700 : 500, fontFamily: "inherit", whiteSpace: "nowrap",
                    border: `1px solid ${on ? accent : "transparent"}`, background: on ? (isDark ? "rgba(201,169,110,0.2)" : "#fff") : "transparent", color: on ? accent : textS,
                    boxShadow: on ? "0 1px 3px rgba(26,26,46,0.12)" : "none", transition: "background-color .2s ease, color .2s ease, border-color .2s ease, box-shadow .2s ease, scale .42s var(--ease-spring, ease)" }}>
                  <span aria-hidden="true" style={{ fontSize: 13, lineHeight: 1 }}>{x.emoji}</span>{x.label}
                </button>;
              })}
            </div>
            <div className="lfe-colour" style={{ position: "relative", minWidth: 0 }}>
              <button type="button" onClick={(e) => { setColourQ(""); setPreview(null); if (colourMenu === i) { setColourMenu(null); return; } setMenuPos(placeMenu(e.currentTarget.getBoundingClientRect())); setColourMenu(i); }}
                style={{ ...selStyle, display: "flex", alignItems: "center", gap: 5, cursor: "pointer", color: row.colour ? accent : textS, borderColor: row.colour ? accent : border }}>
                {(() => { const sel = opts.find((c) => c.name === row.colour); return sel?.photo
                  ? <img src={thumbUrl(sel.photo, 14)} loading="lazy" decoding="async" alt="" style={{ width: 14, height: 14, borderRadius: 3, objectFit: "cover", flexShrink: 0, border: `1px solid ${border}` }} /> : null; })()}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, textAlign: "left" }}>{row.colour || "— Colour —"}</span>
                <svg aria-hidden="true" width="10" height="10" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, opacity: 0.6 }}><path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
              </button>
              {colourMenu === i && menuPos && createPortal(<>
                <div style={{ position: "fixed", inset: 0, zIndex: 9998 }} onClick={() => { setColourMenu(null); setPreview(null); }} />
                <div role="listbox" style={{ position: "fixed", zIndex: 9999, left: menuPos.left, top: menuPos.top, bottom: menuPos.bottom, width: menuPos.width, maxHeight: menuPos.maxHeight, overflowY: "auto", background: isDark ? "#1A1A2E" : "#fff", border: `1px solid ${border}`, borderRadius: 12, boxShadow: "0 12px 32px rgba(0,0,0,0.22)", padding: 6 }}>
                  <div style={{ position: "sticky", top: -6, zIndex: 1, margin: "-6px -6px 6px", padding: 8, background: isDark ? "#1A1A2E" : "#fff", borderBottom: `1px solid ${border}` }}>
                    <input autoFocus value={colourQ} onChange={(e) => { setColourQ(e.target.value); setPreview(null); }} placeholder="Search colour…" aria-label="Search colour"
                      onKeyDown={(e) => {
                        if (e.key === "Escape") { setColourMenu(null); setPreview(null); }
                        else if (e.key === "Enter") { e.preventDefault(); const first = searchColours(opts, colourQ)[0]; if (first) { updRow(i, { colour: first.name }); setColourMenu(null); setPreview(null); } }
                      }}
                      style={{ ...selStyle, height: 38, padding: "0 10px", fontSize: 16, borderRadius: 8, outline: "none" }} />
                  </div>
                  {!colourQ.trim() && <div onClick={() => { updRow(i, { colour: "" }); setColourMenu(null); setPreview(null); }}
                    style={{ padding: "9px 10px", borderRadius: 8, cursor: "pointer", fontSize: 13.5, color: textS }}>— Colour —</div>}
                  {colourQ.trim() && searchColours(opts, colourQ).length === 0 && <div style={{ padding: "12px 10px", fontSize: 13.5, color: textS }}>No colour matches “{colourQ.trim()}”</div>}
                  {searchColours(opts, colourQ).map((c) => (
                    <div key={c.name} role="option" aria-selected={row.colour === c.name} onClick={() => { updRow(i, { colour: c.name }); setColourMenu(null); setPreview(null); }}
                      onMouseEnter={() => c.photo && menuPos.previewLeft != null && setPreview({ src: c.photo, name: c.name })} onMouseLeave={() => setPreview(null)}
                      style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", minHeight: 40, borderRadius: 8, cursor: "pointer", fontSize: 14,
                        background: row.colour === c.name ? `${accent}18` : "transparent", color: row.colour === c.name ? accent : textP, fontWeight: row.colour === c.name ? 700 : 500 }}>
                      {c.photo ? <img src={thumbUrl(c.photo, 28)} loading="lazy" decoding="async" alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover", flexShrink: 0, border: `1px solid ${border}` }} />
                        : <span style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0, border: `1px dashed ${border}` }} />}
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
                    </div>
                  ))}
                </div>
                {/* the hovered colour, bigger - beside the list when the screen has room (a sibling of the scrolling list, or its overflow would clip it) */}
                {preview && menuPos.previewLeft != null && <div style={{ position: "fixed", top: menuPos.top ?? undefined, bottom: menuPos.bottom ?? undefined, left: menuPos.previewLeft, zIndex: 9999, width: 140, height: 140, borderRadius: 10, overflow: "hidden", border: `1px solid ${border}`, boxShadow: "0 8px 24px rgba(0,0,0,0.25)", background: isDark ? "#111" : "#fff" }}>
                  <img src={fitUrl(preview.src, 280)} alt={preview.name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </div>}
              </>, document.body)}
            </div>
            {/* applied as it is typed (no commitOn="blur"): the row's ₹ must follow the number on screen - a typed 10 that only counted after leaving the box showed ₹0 (owner report 2026-12-02) */}
            <span className="lfe-qty" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <NumField min={0} value={row.qty || ""} onCommit={(n) => updRow(i, { qty: n })} blankCommit placeholder="0"
              style={{ ...S.input, width: 58, flex: "0 0 58px", padding: "6px 4px", fontSize: 12.5, fontWeight: 600, textAlign: "center", borderRadius: 9, marginBottom: 0 }} />
            <span style={{ fontSize: 11.5, color: textS }}>{meta.unit}</span>
            </span>
            <div className="lfe-price" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {showCosts && (() => {
                // qty with no rate behind it is not a free item: say the rate is missing instead of a quiet ₹0 (IMS Admin → Fabric Stock sets it)
                const noRate = !free && (Number(row.qty) || 0) > 0 && !(rate > 0);
                return noRate
                  ? <span title={`No ${useNew ? "New" : "Old"}-stock rate for ${meta.label} is set (IMS Admin → Planning → Fabric Stock → ${meta.label} → ${useNew ? "New" : "Old"}-stock rental), so this bills ₹0`}
                      style={{ fontSize: 10, fontWeight: 700, color: "#B45309", background: "#FEF3C7", borderRadius: 5, padding: "1px 5px", whiteSpace: "nowrap" }}>⚠ rate not set</span>
                  : <span style={{ fontSize: 13, fontWeight: 700, color: textP, minWidth: 48, textAlign: "right" }}>{fmt(free ? 0 : rowCost)}</span>;
              })()}
              <button type="button" className="lfe-del" onClick={() => delRow(i)} title="Remove" aria-label="Remove this loose fabric row" style={{ cursor: "pointer", color: "#E11D48", fontSize: 12, fontWeight: 700, lineHeight: 1, background: "transparent", border: "1px solid transparent", width: 28, height: 28, minHeight: 28, borderRadius: 8, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>✕</button>
            </div>
          </div></div>;
        })}
      </div>}
      <button type="button" className="lfe-add" onClick={addRow}
        style={{ fontSize: 11.5, fontWeight: 600, color: accent, background: "transparent", border: `1px dashed ${accent}80`, borderRadius: 9, padding: "6px 12px", cursor: "pointer", fontFamily: "inherit" }}>+ Add loose fabric</button>
      <style>{`
.lfe-wrap{container-type:inline-size}
.lfe-row{transition:border-color .2s ease, box-shadow .22s ease;display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"kind price" "colour qty";gap:8px 10px;align-items:center;width:100%}
.lfe-kind{grid-area:kind}
.lfe-price{grid-area:price;justify-self:end}
.lfe-colour{grid-area:colour}
.lfe-qty{grid-area:qty}
/* narrow (e.g. the Fabric card in a 4-up row): the three fabric pills need the whole line - beside the price they overflowed their cell
   and the price was drawn over "Curtain" (owner report 2026-12-27). Pills, then colour, then qty with the price on its right. */
@container (max-width: 419px){
  .lfe-row{grid-template-areas:"kind kind" "colour colour" "qty price"}
}
/* roomy: one line - kind, colour, qty, price; the price keeps its divider and the row hugs its content */
@container (min-width: 660px){
  .lfe-row{grid-template-columns:auto minmax(150px,280px) auto auto;grid-template-areas:"kind colour qty price";width:fit-content;max-width:100%}
  .lfe-price{padding-left:12px;margin-left:4px;border-left:1px solid ${border}}
}
.lfe-del{transition:background-color .2s ease, border-color .2s ease, scale .42s var(--ease-spring, ease)}
.lfe-add{transition:background-color .2s ease, border-color .2s ease, scale .42s var(--ease-spring, ease)}
.lfe-del:active,.lfe-add:active{scale:.94}
.lfe-del:focus-visible,.lfe-add:focus-visible{outline:2px solid ${accent};outline-offset:2px}
@media (hover: hover) and (pointer: fine){
  .lfe-row:hover{border-color:${accent}66 !important}
  .lfe-del:hover{background:rgba(225,29,72,0.1) !important;border-color:rgba(225,29,72,0.35) !important}
  .lfe-add:hover{background:${accent}14 !important;border-style:solid !important}
}
@media (prefers-reduced-motion: reduce){.lfe-row,.lfe-del,.lfe-add{transition:none}.lfe-del:active,.lfe-add:active{scale:1}}
`}</style>
    </div>
  );
}
