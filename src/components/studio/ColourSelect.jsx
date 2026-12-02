import { useState } from "react";
import { createPortal } from "react-dom";
import { paletteSearch } from "./filterUI.jsx";
import { thumbUrl } from "../../lib/studio/thumb.js";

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

// Where the colour picker opens, from its button's rect: as wide as is comfortable (300px, less on a phone), kept inside the screen, and
// flipped above the button when there is more room there. previewLeft: where the enlarged swatch fits beside the list (null = no room, none shown).
export function placeMenu(r) {
  const vw = window.innerWidth, vh = window.innerHeight;
  const width = Math.min(300, vw - 16);
  const left = Math.max(8, Math.min(r.left, vw - width - 8));
  const below = vh - r.bottom - 10, above = r.top - 10;
  const flip = below < 240 && above > below;
  const maxHeight = Math.max(160, Math.min(380, flip ? above : below));
  const previewLeft = left + width + 8 + 140 <= vw ? left + width + 8 : (left - 8 - 140 >= 0 ? left - 8 - 140 : null);
  return flip ? { left, bottom: vh - r.top + 4, width, maxHeight, previewLeft } : { left, top: r.bottom + 4, width, maxHeight, previewLeft };
}

// A colour dropdown that is not the browser's: a pill button that opens a searchable list (swatch + name), placed on screen from the button.
// Replaces the plain <select> on Build's masking colour pickers (owner ask 2026-12-02). options: [{ name, photo }] (or plain names);
// value "" = nothing picked; emptyLabel is that first, clearing entry ("🎨 — Colour —", or "🎨 Default (Ivory)" for a wall).
export default function ColourSelect({ value = "", onChange, options = [], emptyLabel = "— Colour —", title, accent, border, textP, textS, isDark, small = false }) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState("");
  const opts = options.map((o) => (typeof o === "string" ? { name: o, photo: "" } : o));
  const sel = opts.find((o) => o.name === value);
  const list = searchColours(opts, q);
  const pick = (v) => { onChange(v); setOpen(false); };
  const fs = small ? 11 : 12;
  return (
    <>
      <button type="button" title={title} aria-haspopup="listbox" aria-expanded={open}
        onClick={(e) => { setQ(""); if (open) { setOpen(false); return; } setPos(placeMenu(e.currentTarget.getBoundingClientRect())); setOpen(true); }}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, maxWidth: "100%", padding: small ? "3px 9px" : "4px 10px", borderRadius: 999, cursor: "pointer", fontFamily: "inherit", lineHeight: 1.3, fontSize: fs, fontWeight: value ? 600 : 500,
          border: `1px solid ${value ? accent : border}`, background: isDark ? "#1A1A2E" : "#fff", color: value ? accent : textS }}>
        {sel?.photo && <img src={thumbUrl(sel.photo, 16)} alt="" style={{ width: 16, height: 16, borderRadius: 4, objectFit: "cover", flexShrink: 0, border: `1px solid ${border}` }} />}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{value || emptyLabel}</span>
        <span aria-hidden="true" style={{ fontSize: 9, opacity: 0.6, flexShrink: 0 }}>▾</span>
      </button>
      {open && pos && createPortal(<>
        <div style={{ position: "fixed", inset: 0, zIndex: 9998 }} onClick={() => setOpen(false)} />
        <div role="listbox" style={{ position: "fixed", zIndex: 9999, left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight, overflowY: "auto", background: isDark ? "#1A1A2E" : "#fff", border: `1px solid ${border}`, borderRadius: 12, boxShadow: "0 12px 32px rgba(0,0,0,0.22)", padding: 6 }}>
          <div style={{ position: "sticky", top: -6, zIndex: 1, margin: "-6px -6px 6px", padding: 8, background: isDark ? "#1A1A2E" : "#fff", borderBottom: `1px solid ${border}` }}>
            <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search colour…" aria-label="Search colour"
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                else if (e.key === "Enter") { e.preventDefault(); if (list[0]) pick(list[0].name); }
              }}
              style={{ width: "100%", height: 38, padding: "0 10px", fontSize: 16, borderRadius: 8, outline: "none", border: `1px solid ${border}`, background: isDark ? "#1A1A2E" : "#fff", color: textP }} />
          </div>
          {!q.trim() && <div role="option" aria-selected={!value} onClick={() => pick("")}
            style={{ padding: "9px 10px", borderRadius: 8, cursor: "pointer", fontSize: 13.5, color: value ? textS : accent, fontWeight: value ? 500 : 700 }}>{emptyLabel}</div>}
          {q.trim() && list.length === 0 && <div style={{ padding: "12px 10px", fontSize: 13.5, color: textS }}>No colour matches “{q.trim()}”</div>}
          {list.map((c) => (
            <div key={c.name} role="option" aria-selected={value === c.name} onClick={() => pick(c.name)}
              style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", minHeight: 40, borderRadius: 8, cursor: "pointer", fontSize: 14,
                background: value === c.name ? `${accent}18` : "transparent", color: value === c.name ? accent : textP, fontWeight: value === c.name ? 700 : 500 }}>
              {c.photo ? <img src={thumbUrl(c.photo, 28)} loading="lazy" decoding="async" alt="" style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover", flexShrink: 0, border: `1px solid ${border}` }} />
                : <span style={{ width: 28, height: 28, borderRadius: 6, flexShrink: 0, border: `1px dashed ${border}` }} />}
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{c.name}</span>
            </div>
          ))}
        </div>
      </>, document.body)}
    </>
  );
}
