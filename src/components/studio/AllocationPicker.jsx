import { useState, useEffect, useRef } from "react";
import { paintColoursOf, joinPaintColours, paintCoatsOf } from "../../lib/studio/paint.js";

// AllocationPicker — replaces ColourPicker for paintable elements.
// User allocates units of an element across colours. Base colour = "no override" (the unallocated remainder).
export default function AllocationPicker({ open, onClose, elName, totalQty, baseColour, paintCost, initialAllocation,
                            colourCatalogue, paletteCatalogue, palette, onSave, isDark = false, accent = "#C9A96E" }) {
  // Lazy initializer — runs once, at mount, not on every re-render. Both callers (StudioModals.jsx)
  // only ever render this component at all while its own target state (paintPickerTarget/
  // fabricPickerTarget) is set, and unmount it on close — so a fresh mount is exactly "the modal
  // just opened" and a stale `draft` here can't happen by construction. This used to instead be a
  // useEffect keyed on [open, initialAllocation] — but `initialAllocation` is recomputed as a brand
  // new array on every parent render (open is a hardcoded `true` literal, never actually toggling),
  // so that effect re-ran on every single render while the modal was open and clobbered whatever
  // colour the user had just clicked back to the last-saved allocation a moment later.
  const [draft, setDraft] = useState(() => (Array.isArray(initialAllocation) ? initialAllocation.map(a => ({...a})) : []));
  // Multi-colour pieces (owner ask 2026-11-14): the row whose pieces get one more colour from the next swatch click —
  // null = a swatch click starts a new row, as before. Each colour on a piece is charged (paintCoatsOf).
  const [addTo, setAddTo] = useState(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef(null);
  const close = () => { if (closing) return; setClosing(true); closeTimer.current = setTimeout(onClose, 220); };
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;
  const catalogue = Array.isArray(colourCatalogue) ? colourCatalogue : [];
  const palettes = Array.isArray(paletteCatalogue) ? paletteCatalogue : [];
  const pObj = palettes.find(p => p.name === palette);
  const anchors = pObj?.anchorColours || [];
  const anchorSet = new Set(anchors);
  const allocated = draft.reduce((s, a) => s + (Number(a.qty)||0), 0);
  const remaining = totalQty - allocated;
  const canSave = remaining >= 0;
  const addColour = (cname) => {
    if (addTo !== null) {
      setDraft(prev => {
        const row = prev[addTo];
        if (!row) return prev;
        const colour = joinPaintColours([...paintColoursOf(row.colour), cname]);
        // the same combination already has a row of its own: one row for it, its pieces added together
        const twin = prev.findIndex((a, i) => i !== addTo && a.colour === colour);
        if (twin >= 0) return prev.map((a, i) => i === twin ? { ...a, qty: (Number(a.qty)||0) + (Number(row.qty)||0) } : a).filter((_, i) => i !== addTo);
        return prev.map((a, i) => i === addTo ? { ...a, colour } : a);
      });
      setAddTo(null);
      return;
    }
    if (draft.some(a => a.colour === cname)) return; // already added
    if (remaining <= 0) return; // no qty left
    // Owner ask: picking a colour moves the WHOLE remaining base-colour qty to it, not just 1 —
    // the common case is repainting the entire item one colour, and starting at 1 made that a
    // tedious click-up-to-N every time. Still fully adjustable afterward via the qty stepper, so a
    // genuine split across colours just means turning this one back down.
    setDraft(prev => [...prev, { qty: remaining, colour: cname }]);
  };
  const updateQty = (idx, nextQty) => {
    setDraft(prev => {
      const raw = Math.max(0, Number(nextQty)||0);
      // Sum of all OTHER rows' qty
      const othersTotal = prev.reduce((s, a, i) => i === idx ? s : s + (Number(a.qty)||0), 0);
      // Max this row can grow to = totalQty - othersTotal
      const maxForRow = Math.max(0, totalQty - othersTotal);
      const clamped = Math.min(raw, maxForRow);
      return prev.map((a, i) => i === idx ? {...a, qty: clamped} : a);
    });
  };
  const removeAlloc = (idx) => {
    setDraft(prev => prev.filter((_, i) => i !== idx));
    setAddTo(null);
  };
  // Take one colour off a multi-colour row (the row stays, with the colours left).
  const removeColourFrom = (idx, cname) => {
    setDraft(prev => prev.map((a, i) => i === idx ? { ...a, colour: joinPaintColours(paintColoursOf(a.colour).filter(c => c !== cname)) } : a));
  };
  const groupedColours = (() => {
    // adding to a row: hide the colours that row already has; a new row: hide the colours that are a row already
    const used = new Set(addTo !== null && draft[addTo] ? paintColoursOf(draft[addTo].colour) : draft.map(d => d.colour));
    const available = catalogue.filter(c => !used.has(c.name));
    return {
      anchors: available.filter(c => anchorSet.has(c.name)),
      neutrals: available.filter(c => !anchorSet.has(c.name) && c.isNeutral),
      other: available.filter(c => !anchorSet.has(c.name) && !c.isNeutral),
    };
  })();
  // The Colour Catalogue's own reference photo (IMS Admin → Library → Palettes), when one is
  // uploaded — what the colour actually looks like on fabric/flowers, a closer match than a flat
  // hex square for a paint colour someone is choosing against a real finished piece.
  const swatchOff = remaining <= 0 && addTo === null;
  const ink = isDark ? "#E8EBF2" : "#14141F";
  const muted = isDark ? "#A6ADC0" : "#5A6076";
  const gold = isDark ? "#D9BE86" : "#8A6A2F";
  const hair = isDark ? "rgba(255,255,255,0.12)" : "rgba(26,26,46,0.12)";
  const wash = isDark ? "rgba(201,169,110,0.12)" : "#FBF4E6";
  const card = isDark ? "#16162A" : "#fff";
  const ground = isDark ? "#0F0F1A" : "#FFFEFB";
  const groundArt = isDark
    ? "radial-gradient(60% 30% at 100% 0%, rgba(201,169,110,0.10), transparent 70%), radial-gradient(55% 35% at 0% 100%, rgba(124,92,214,0.12), transparent 70%)"
    : "radial-gradient(60% 30% at 100% 0%, rgba(201,169,110,0.18), transparent 70%), radial-gradient(55% 35% at 0% 100%, rgba(124,92,214,0.09), transparent 70%), radial-gradient(40% 24% at 95% 100%, rgba(214,158,140,0.12), transparent 70%)";
  const headFill = isDark ? "linear-gradient(180deg,#17142B,#100E1F)" : "linear-gradient(180deg,#221C42 0%,#15122A 100%)";
  const eyebrow = { fontSize: 10, fontWeight: 700, color: muted, letterSpacing: 1.1, textTransform: "uppercase", marginBottom: 8 };
  const state = remaining < 0 ? "over" : remaining === 0 ? "done" : "open";
  const stateStyle = {
    over: { bg: isDark ? "rgba(220,38,38,0.16)" : "#FEE2E2", fg: isDark ? "#FCA5A5" : "#991B1B", bar: "#DC2626" },
    done: { bg: isDark ? "rgba(16,185,129,0.16)" : "#D1FAE5", fg: isDark ? "#6EE7B7" : "#065F46", bar: "#059669" },
    open: { bg: isDark ? "rgba(245,158,11,0.14)" : "#FEF3C7", fg: isDark ? "#FCD34D" : "#92400E", bar: accent },
  }[state];
  const pct = totalQty > 0 ? Math.max(0, Math.min(100, Math.round((allocated / totalQty) * 100))) : 0;
  const thumb = (cObj, size = 18) => cObj?.refImages?.[0]
    ? <img src={cObj.refImages[0]} alt="" style={{ width: size, height: size, borderRadius: 5, border: "1px solid rgba(0,0,0,0.15)", objectFit: "cover", flexShrink: 0 }} />
    : <span style={{ width: size, height: size, borderRadius: 5, border: "1px solid rgba(0,0,0,0.15)", background: cObj?.hex || "#ccc", flexShrink: 0 }} />;
  const Swatch = ({ c, disabled }) => (
    <button type="button" className="alp-sw" onClick={() => !disabled && addColour(c.name)} disabled={disabled} title={c.name}
      style={{ display: "flex", alignItems: "center", gap: 7, padding: "6px 11px", borderRadius: 999, border: `1px solid ${hair}`, background: card, color: ink, cursor: disabled ? "not-allowed" : "pointer", fontSize: 12, fontWeight: 500, fontFamily: "inherit", opacity: disabled ? 0.4 : 1 }}>
      {thumb(c, 16)}
      <span>{c.name}</span>
    </button>
  );
  const Group = ({ label, star, list }) => list.length === 0 ? null : (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 10.5, fontWeight: 600, color: muted, marginBottom: 6, display: "flex", alignItems: "center", gap: 5 }}>
        {star && <svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill={accent}><path d="M12 2.5l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5L2.5 9.4l6.6-.9z" /></svg>}
        {label}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
        {list.map(c => <Swatch key={c.name} c={c} disabled={swatchOff} />)}
      </div>
    </div>
  );
  const stepBtn = (off) => ({ width: 28, height: 28, minHeight: 28, borderRadius: 9, border: `1px solid ${hair}`, background: off ? "transparent" : card, fontSize: 15, fontWeight: 700, color: gold, cursor: off ? "not-allowed" : "pointer", opacity: off ? 0.4 : 1, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", fontFamily: "inherit" });
  const css = `
.alp-sw,.alp-step,.alp-x,.alp-btn,.alp-plus{transition:border-color .2s ease, background-color .2s ease, color .2s ease, box-shadow .22s ease, scale .42s var(--ease-spring, ease)}
.alp-sw:not(:disabled):active,.alp-step:not(:disabled):active,.alp-x:active,.alp-btn:not(:disabled):active,.alp-plus:active{scale:.95}
.alp-sw:focus-visible,.alp-step:focus-visible,.alp-x:focus-visible,.alp-btn:focus-visible,.alp-plus:focus-visible,.alp-qty:focus-visible{outline:2px solid ${accent};outline-offset:2px}
.alp-qty{transition:border-color .2s ease, box-shadow .22s ease}
.alp-qty:focus{border-color:${accent} !important;box-shadow:0 0 0 3px ${accent}33;outline:none}
.alp-bar{transition:width .42s var(--ease-out, ease), background-color .3s ease}
.alp-scroll{overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin;scrollbar-color:${accent}88 transparent}
@media (hover: hover) and (pointer: fine){
  .alp-sw:not(:disabled):hover{border-color:${accent} !important;background:${wash} !important}
  .alp-step:not(:disabled):hover{border-color:${accent} !important;background:${wash} !important}
  .alp-x:hover{background:rgba(255,255,255,0.14) !important;border-color:rgba(255,255,255,0.4) !important;color:#fff !important}
  .alp-del:hover{background:rgba(225,29,72,0.1) !important;border-color:rgba(225,29,72,0.35) !important}
  .alp-plus:hover{background:${wash} !important;border-style:solid !important}
  .alp-btn:not(:disabled):hover{filter:brightness(1.06)}
}
@media (prefers-reduced-motion: reduce){
  .alp-sw,.alp-step,.alp-x,.alp-btn,.alp-plus,.alp-qty,.alp-bar{transition:none}
  .alp-sw:not(:disabled):active,.alp-step:not(:disabled):active,.alp-x:active,.alp-btn:not(:disabled):active,.alp-plus:active{scale:1}
}`;
  const baseObj = catalogue.find(c => c.name === baseColour);
  return (
    <div className={closing ? "ui-overlay-out" : "ui-overlay-in"} inert={closing || undefined} onClick={close}
      style={{ position: "fixed", inset: 0, background: "rgba(10,10,20,0.72)", zIndex: 10000, display: "flex", alignItems: "center", justifyContent: "center", padding: 20 }}>
      <style>{css}</style>
      <div role="dialog" aria-modal="true" aria-label="Paint allocation" className={(closing ? "ui-pop-out" : "ui-spring-in") + " ui-press-scope"} onClick={e => e.stopPropagation()}
        style={{ backgroundColor: ground, backgroundImage: groundArt, borderRadius: 18, border: `1px solid ${accent}55`, maxWidth: 600, width: "100%", maxHeight: "88vh", display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 30px 80px -20px rgba(0,0,0,0.7)" }}>
        {/* ink head with the heading bars' waves, held still */}
        <div style={{ background: headFill, borderBottom: `1px solid ${accent}38`, padding: "16px 20px", display: "flex", alignItems: "center", gap: 12, flexShrink: 0, position: "relative", overflow: "hidden" }}>
          <svg aria-hidden="true" focusable="false" viewBox="0 0 400 64" preserveAspectRatio="none"
            style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none", WebkitMaskImage: "linear-gradient(90deg,transparent 0%,transparent 30%,rgba(0,0,0,.55) 62%,#000 100%)", maskImage: "linear-gradient(90deg,transparent 0%,transparent 30%,rgba(0,0,0,.55) 62%,#000 100%)" }}>
            <path d="M0 40 C66 29 134 29 200 40 C266 51 334 51 400 40 L400 64 L0 64 Z" fill={accent} fillOpacity=".18" />
            <path d="M0 50 C66 40 134 40 200 50 C266 60 334 60 400 50 L400 64 L0 64 Z" fill="#7C5CD6" fillOpacity=".28" />
            <path d="M0 32 C66 20 134 20 200 32 C266 44 334 44 400 32 L400 64 L0 64 Z" fill="#D69E8C" fillOpacity=".15" />
          </svg>
          <div style={{ position: "relative", zIndex: 1, minWidth: 0, flex: 1 }}>
            <div style={{ fontFamily: "'Playfair Display',Georgia,serif", fontSize: 17, fontWeight: 600, color: "#F5F1E7", letterSpacing: 0.1 }}>Paint Allocation</div>
            <div style={{ fontSize: 11, color: "rgba(245,241,231,0.7)", marginTop: 4, display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "center" }}>
              <strong style={{ color: "#F5F1E7", fontWeight: 600 }}>{elName}</strong>
              <span>· qty <strong style={{ color: "#F5F1E7" }}>{totalQty}</strong></span>
              {palette && palette !== "Custom" && <span style={{ padding: "1px 8px", borderRadius: 999, background: "rgba(201,169,110,0.18)", border: `1px solid ${accent}66`, color: accent, fontWeight: 600 }}>{palette}</span>}
            </div>
          </div>
          <button type="button" className="alp-x" onClick={close} aria-label="Close"
            style={{ position: "relative", zIndex: 1, width: 32, height: 32, borderRadius: 10, border: "1px solid rgba(255,255,255,0.2)", background: "transparent", color: "rgba(245,241,231,0.85)", cursor: "pointer", fontSize: 14, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0, padding: 0 }}>✕</button>
        </div>
        <div className="alp-scroll" style={{ padding: "16px 20px 6px", flex: 1, minHeight: 0 }}>
          {/* Allocation rows */}
          <div style={{ marginBottom: 14 }}>
            <div style={eyebrow}>Current Allocation</div>
            {/* Base row — always present, represents "no override / paint base" */}
            <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 10, padding: "10px 12px 10px 16px", borderRadius: 12, background: wash, border: `1px solid ${accent}77`, marginBottom: 8, overflow: "hidden" }}>
              <span aria-hidden="true" style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 3, background: accent }} />
              {thumb(baseObj, 20)}
              <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: ink }}>Base — {baseColour || "Ivory"}</span>
              <span style={{ fontSize: 12, fontWeight: 700, color: ink }}>×{remaining < 0 ? 0 : remaining}</span>
              <span style={{ fontSize: 10.5, color: muted, minWidth: 54, textAlign: "right" }}>no charge</span>
            </div>
            {draft.map((a, idx) => {
              const parts = paintColoursOf(a.colour);
              const coats = paintCoatsOf(a.colour, baseColour);
              const picking = addTo === idx;
              return (
                <div key={`${idx}-${a.colour}`} className="ui-reveal-soft" style={{ display: "flex", alignItems: "center", gap: 8, padding: "9px 12px", borderRadius: 12, background: card, border: picking ? `2px solid ${accent}` : `1px solid ${accent}55`, marginBottom: 8, flexWrap: "wrap" }}>
                  <span style={{ flex: "1 1 160px", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, minWidth: 0 }}>
                    {parts.map((pc, pi) => {
                      const cObj = catalogue.find(c => c.name === pc);
                      return (
                        <span key={pc} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 600, color: ink }}>
                          {pi > 0 && <span style={{ color: gold, fontWeight: 700 }}>+</span>}
                          {thumb(cObj, 18)}
                          {pc}
                          {parts.length > 1 && <button type="button" onClick={() => removeColourFrom(idx, pc)} title={`Take ${pc} off these pieces`} aria-label={`Remove ${pc}`}
                            style={{ background: "none", border: "none", color: muted, cursor: "pointer", fontSize: 13, padding: 0, lineHeight: 1, minHeight: 0 }}>×</button>}
                        </span>
                      );
                    })}
                    <button type="button" className="alp-plus" aria-pressed={picking} onClick={() => setAddTo(picking ? null : idx)} title="Paint these same pieces in one more colour (each colour is charged)"
                      style={{ padding: "3px 10px", minHeight: 0, borderRadius: 999, border: `1px dashed ${accent}99`, background: picking ? wash : "transparent", fontSize: 11, fontWeight: 700, color: gold, cursor: "pointer", fontFamily: "inherit" }}>
                      {picking ? "Pick below…" : "+ colour"}
                    </button>
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <button type="button" className="alp-step" aria-label="One fewer" onClick={() => updateQty(idx, a.qty - 1)} disabled={a.qty <= 0} style={stepBtn(a.qty <= 0)}>−</button>
                    <input className="alp-qty" type="number" min="0" max={a.qty + remaining} value={a.qty} onChange={e => updateQty(idx, e.target.value)} aria-label="Pieces in this colour"
                      style={{ width: 46, height: 28, boxSizing: "border-box", padding: "0 4px", borderRadius: 9, border: `1px solid ${hair}`, background: isDark ? "#12121F" : "#fff", fontSize: 13, fontWeight: 700, textAlign: "center", color: ink, fontFamily: "inherit" }} />
                    <button type="button" className="alp-step" aria-label="One more" onClick={() => updateQty(idx, a.qty + 1)} disabled={remaining <= 0} style={stepBtn(remaining <= 0)}>+</button>
                  </span>
                  <span style={{ fontSize: 12, fontWeight: 700, color: ink, minWidth: 64, textAlign: "right" }} title={coats > 1 ? `${coats} colours × ₹${Number(paintCost||0).toLocaleString("en-IN")} per piece` : undefined}>+₹{(paintCost*a.qty*coats).toLocaleString("en-IN")}</span>
                  <button type="button" className="alp-x alp-del" onClick={() => removeAlloc(idx)} aria-label="Remove this colour" title="Remove"
                    style={{ width: 28, height: 28, minHeight: 28, borderRadius: 9, border: "1px solid transparent", background: "transparent", color: "#E11D48", cursor: "pointer", fontSize: 12, fontWeight: 700, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>✕</button>
                </div>
              );
            })}
          </div>
          {/* Validation badge — clamping in updateQty makes over-allocation impossible, but kept defensive */}
          <div role="status" style={{ padding: "9px 12px", borderRadius: 12, marginBottom: 16, fontSize: 12, fontWeight: 600, background: stateStyle.bg, color: stateStyle.fg }}>
            <div>
              {remaining < 0 ? `⚠ Over-allocated by ${-remaining}. (Shouldn't happen — please report this.)` :
               remaining === 0 ? `✓ All ${totalQty} units allocated.` :
               `${remaining} of ${totalQty} units still on base colour.`}
            </div>
            <div aria-hidden="true" style={{ height: 4, borderRadius: 999, background: "rgba(0,0,0,0.1)", marginTop: 7, overflow: "hidden" }}>
              <div className="alp-bar" style={{ height: "100%", width: `${pct}%`, borderRadius: 999, background: stateStyle.bar }} />
            </div>
          </div>
          {/* Picker — group by palette/compatible/other */}
          {(groupedColours.anchors.length + groupedColours.neutrals.length + groupedColours.other.length) > 0 && (
            <div style={{ marginBottom: 10 }}>
              {addTo !== null && draft[addTo]
                ? <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "8px 12px", borderRadius: 10, background: wash, border: `1px solid ${accent}66`, marginBottom: 10, fontSize: 12, fontWeight: 600, color: gold }}>
                    <span>Pick one more colour for the {draft[addTo].qty} piece{draft[addTo].qty === 1 ? "" : "s"} in {draft[addTo].colour}</span>
                    <button type="button" onClick={() => setAddTo(null)} style={{ background: "none", border: "none", color: gold, cursor: "pointer", fontSize: 12, fontWeight: 700, textDecoration: "underline", fontFamily: "inherit", minHeight: 0 }}>Cancel</button>
                  </div>
                : <div style={eyebrow}>+ Add Colour to Allocation{draft.length > 0 && <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 500, color: muted }}> · more than one colour on a piece? use + colour on its row</span>}</div>}
              <Group label="Matches Palette" star list={groupedColours.anchors} />
              <Group label="Compatible (neutrals)" list={groupedColours.neutrals} />
              <Group label="Other Colours" list={groupedColours.other} />
            </div>
          )}
        </div>
        {/* Actions */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "flex-end", gap: 10, borderTop: `1px solid ${hair}`, padding: "13px 20px", flexShrink: 0, background: isDark ? "rgba(15,15,26,0.82)" : "rgba(255,254,251,0.82)" }}>
          <button type="button" className="alp-btn" onClick={close}
            style={{ padding: "9px 18px", borderRadius: 10, border: `1px solid ${hair}`, background: "transparent", fontSize: 12.5, fontWeight: 600, cursor: "pointer", color: muted, fontFamily: "inherit" }}>Cancel</button>
          <button type="button" className="alp-btn" onClick={() => canSave && onSave(draft.filter(a => a.qty > 0))} disabled={!canSave}
            style={{ padding: "9px 20px", borderRadius: 10, border: "none", background: canSave ? accent : hair, fontSize: 12.5, fontWeight: 700, color: canSave ? "#1a1a2e" : muted, cursor: canSave ? "pointer" : "not-allowed", fontFamily: "inherit" }}>
            Save Allocation
          </button>
        </div>
      </div>
    </div>
  );
}
