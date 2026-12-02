import { useState } from "react";
import { createPortal } from "react-dom";
import NumField from "../ui/NumField.jsx";
import { thumbUrl, fitUrl } from "../../lib/studio/thumb.js";
import { paletteSearch } from "./filterUI.jsx";

// Colour search inside the picker (owner ask 2026-12-02). Ranked, multi-word search first (paletteSearch: "pink baby" finds Baby Pink,
// exact / starts-with names come before the rest). When that finds nothing it forgives a typo or a skipped letter: each typed word
// must be a letter-subsequence of the name ("blpot" -> Blue Pottery) or one edit away from one of its words ("bisleri" -> Bisleri green).
const oneEdit = (a, b) => {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0; while (i < a.length && i < b.length && a[i] === b[i]) i++;
  if (a.length === b.length) return a.slice(i + 1) === b.slice(i + 1);
  return a.length > b.length ? a.slice(i + 1) === b.slice(i) : a.slice(i) === b.slice(i + 1);
};
const subseq = (t, s) => { let j = 0; for (let i = 0; i < s.length && j < t.length; i++) if (s[i] === t[j]) j++; return j === t.length; };
export function searchColours(opts, query) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return opts;
  const byName = new Map(opts.map((c) => [c.name, c]));
  let hit = paletteSearch(opts.map((c) => c.name), q);
  if (!hit.length) {
    const toks = q.split(/[^a-z0-9]+/).filter(Boolean);
    hit = opts.map((c) => c.name).filter((name) => {
      const n = name.toLowerCase(), words = n.split(/[^a-z0-9]+/).filter(Boolean);
      return toks.every((t) => (t.length >= 3 && subseq(t, n.replace(/[^a-z0-9]/g, ""))) || words.some((w) => oneEdit(t, w) || oneEdit(t, w.slice(0, t.length))));
    });
  }
  return hit.map((n) => byName.get(n));
}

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
// Where the colour picker opens, from its button's rect: as wide as is comfortable (300px, less on a phone), kept inside the screen, and
// flipped above the button when there is more room there. previewLeft: where the enlarged swatch fits beside the list (null = no room, none shown).
function placeMenu(r) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(300, vw - 16);
  const left = Math.max(8, Math.min(r.left, vw - width - 8));
  const below = vh - r.bottom - 10, above = r.top - 10;
  const flip = below < 240 && above > below;
  const maxHeight = Math.max(160, Math.min(380, flip ? above : below));
  const previewLeft = left + width + 8 + 140 <= vw ? left + width + 8 : (left - 8 - 140 >= 0 ? left - 8 - 140 : null);
  return flip ? { left, bottom: vh - r.top + 4, width, maxHeight, previewLeft } : { left, top: r.bottom + 4, width, maxHeight, previewLeft };
}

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
  const selStyle = { fontSize: 13, padding: "7px 9px", borderRadius: 8, border: `1px solid ${border}`, background: isDark ? "#1A1A2E" : "#fff", color: textP, width: "100%" };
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
          return <div key={i} style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", padding: "8px", borderRadius: 8, background: isDark ? "rgba(255,255,255,0.04)" : "#fff", border: `1px solid ${border}` }}>
            {/* which fabric: three pills on the row's own line (the app's chips-over-dropdowns rule) - a native <select> showed a tiny, unstyled list */}
            <div role="radiogroup" aria-label="Fabric" style={{ display: "flex", gap: 5, flex: "1 1 100%", flexWrap: "wrap" }}>
              {LOOSE_FABRIC_KINDS.map((x) => {
                const on = x.key === meta.key;
                return <button key={x.key} type="button" role="radio" aria-checked={on} onClick={() => { if (!on) updRow(i, { kind: x.key, colour: "" }); }}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6, height: 32, padding: "0 12px", borderRadius: 999, cursor: "pointer", fontSize: 13, fontWeight: on ? 700 : 500, fontFamily: "inherit",
                    border: `1px solid ${on ? accent : border}`, background: on ? `${accent}1F` : "transparent", color: on ? accent : textP }}>
                  <span aria-hidden="true" style={{ fontSize: 14, lineHeight: 1 }}>{x.emoji}</span>{x.label}
                </button>;
              })}
            </div>
            <div style={{ position: "relative", flex: "1 1 110px", minWidth: 110 }}>
              <button type="button" onClick={(e) => { setColourQ(""); setPreview(null); if (colourMenu === i) { setColourMenu(null); return; } setMenuPos(placeMenu(e.currentTarget.getBoundingClientRect())); setColourMenu(i); }}
                style={{ ...selStyle, display: "flex", alignItems: "center", gap: 5, cursor: "pointer", color: row.colour ? accent : textS, borderColor: row.colour ? accent : border }}>
                {(() => { const sel = opts.find((c) => c.name === row.colour); return sel?.photo
                  ? <img src={thumbUrl(sel.photo, 14)} loading="lazy" decoding="async" alt="" style={{ width: 14, height: 14, borderRadius: 3, objectFit: "cover", flexShrink: 0, border: `1px solid ${border}` }} /> : null; })()}
                <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", flex: 1, textAlign: "left" }}>{row.colour || "— Colour —"}</span>
                <span style={{ fontSize: 9, opacity: 0.6, flexShrink: 0 }}>▾</span>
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
            <NumField min={0} value={row.qty || ""} onCommit={(n) => updRow(i, { qty: n })} blankCommit placeholder="0"
              style={{ ...S.input, width: 56, flex: "0 0 56px", padding: "7px 4px", fontSize: 13, fontWeight: 600, textAlign: "center", borderRadius: 8 }} />
            <div style={{ display: "flex", alignItems: "center", gap: 7, marginLeft: "auto" }}>
              <span style={{ fontSize: 11.5, color: textS }}>{meta.unit}</span>
              {showCosts && (() => {
                // qty with no rate behind it is not a free item: say the rate is missing instead of a quiet ₹0 (IMS Admin → Fabric Stock sets it)
                const noRate = !free && (Number(row.qty) || 0) > 0 && !(rate > 0);
                return noRate
                  ? <span title={`No ${useNew ? "New" : "Old"}-stock rate for ${meta.label} is set (IMS Admin → Planning → Fabric Stock → ${meta.label} → ${useNew ? "New" : "Old"}-stock rental), so this bills ₹0`}
                      style={{ fontSize: 10, fontWeight: 700, color: "#B45309", background: "#FEF3C7", borderRadius: 5, padding: "1px 5px", whiteSpace: "nowrap" }}>⚠ rate not set</span>
                  : <span style={{ fontSize: 13, fontWeight: 600, color: textP, minWidth: 44, textAlign: "right" }}>{fmt(free ? 0 : rowCost)}</span>;
              })()}
              <button type="button" onClick={() => delRow(i)} title="Remove" aria-label="Remove this loose fabric row" style={{ cursor: "pointer", color: "#E11D48", fontSize: 15, fontWeight: 700, lineHeight: 1, background: "transparent", border: "none", padding: "6px" }}>✕</button>
            </div>
          </div>;
        })}
      </div>}
      <button type="button" onClick={addRow}
        style={{ fontSize: 10.5, fontWeight: 600, color: accent, background: "transparent", border: `1px dashed ${accent}80`, borderRadius: 6, padding: "4px 10px", cursor: "pointer" }}>+ Add loose fabric</button>
    </div>
  );
}
