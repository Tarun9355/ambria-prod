import { memo, useRef, useState } from "react";
import { SmoothTextarea } from "../ui/SmoothInput.jsx";
import { IconNote } from "../icons.jsx";

// The per-zone "client note" on Build: a small "Add note" chip that opens a text box (shown in the PPT). It is its OWN component with its
// own open/closed state, on purpose: the chip used to flip a flag held by StudioBuild, so every click re-rendered the whole Build page
// (every zone, element and photo) before the box could appear - that was the lag. Now a click re-renders only this, and the page is
// touched only when the note text itself is committed (SmoothTextarea hands it over once typing pauses). The swap fades (opacity only):
// animating the height here made the browser re-lay-out the whole page on every frame.
function ClientNoteField({ note, onChange, isDark, border, textP, textS }) {
  const [open, setOpen] = useState(false);
  const cb = useRef(onChange);
  cb.current = onChange; // the latest handler, without making a new one a reason to re-render
  const has = !!note;
  const show = open || has;
  if (!show) {
    return (
      <div className="ui-overlay-in" style={{ marginTop: 10 }}>
        <span className="note-chip" role="button" tabIndex={0} onClick={() => setOpen(true)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setOpen(true); } }}
          title="Add a client note (shows in the PPT)"
          style={{ display: "inline-flex", alignItems: "center", gap: 5, cursor: "pointer", fontSize: 12, fontWeight: 600, color: textS, padding: "4px 10px", borderRadius: 8, border: `1px dashed ${border}` }}>
          <IconNote size={11} /> Add note
        </span>
      </div>
    );
  }
  return (
    <div className="ui-overlay-in" style={{ marginTop: 10, background: has ? (isDark ? "rgba(201,169,110,0.06)" : "#FFFDF7") : "transparent", borderRadius: 10, padding: "10px 12px", border: `1px solid ${has ? textP + "40" : border}` }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <span style={{ display: "flex", color: textS }}><IconNote size={12} /></span>
        <span style={{ fontSize: 12, fontWeight: 600, color: has ? textP : textS }}>Client Notes</span>
        {has && <span style={{ fontSize: 11, padding: "1px 6px", borderRadius: 4, background: isDark ? "rgba(255,255,255,0.06)" : "#F0F0F0", color: textS }}>Will appear in PPT</span>}
        {!has && <span onClick={() => setOpen(false)} title="Close" style={{ marginLeft: "auto", cursor: "pointer", color: textS, fontSize: 14, lineHeight: 1 }}>×</span>}
      </div>
      <SmoothTextarea autoFocus={open && !has} value={note || ""} onChange={(e) => cb.current(e.target.value)}
        placeholder={`e.g. "Remove couch from stage", "Use only white roses", "Client wants minimal lighting"...`}
        style={{ width: "100%", padding: "8px 12px", borderRadius: 8, border: `1px solid ${border}`, background: isDark ? "#12121F" : "#fff", color: textP, fontSize: 12.5, outline: "none", resize: "vertical", minHeight: 36, maxHeight: 100, boxSizing: "border-box", fontFamily: "inherit" }} />
    </div>
  );
}

// Re-render only when something the note actually shows changes (onChange is read through a ref).
export default memo(ClientNoteField, (a, b) => a.note === b.note && a.isDark === b.isDark && a.border === b.border && a.textP === b.textP && a.textS === b.textS);
