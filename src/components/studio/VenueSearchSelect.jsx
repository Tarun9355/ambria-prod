import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { searchVenues, sameVenueName } from "../../lib/studio/venueSearch";

// The venue picker on Studio's Event Info: a field you can TYPE in to find a venue (see lib/studio/venueSearch.js for how
// forgiving the match is), instead of scrolling a native list of 100+ names. The list opens in a portal so the function
// card's own overflow can never clip it, and flips above the field when there is no room below.
//
//   groups   [{ label, items: [{ value, label, badge? }] }]   the venues, grouped as before
//   value    the picked venue's value ("" = none)             valueLabel  what the closed field shows for it
//   onPick(value)                                             a venue from the list
//   onOther(typedName)                                        the last row - "Others" / 'Add "xyz" as a new venue' - or omit for no such row
export default function VenueSearchSelect({ value, valueLabel, groups, onPick, onOther, otherLabel = "Others (type custom)", placeholder = "Select venue", inputStyle, accent = "#C9A96E", isDark = false, textP, textM, zIndex = 5000 }) {
  const uid = useId();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const [box, setBox] = useState(null); // where the field is on screen: { left, width, top, bottom }
  const fieldRef = useRef(null);
  const inputRef = useRef(null);
  const panelRef = useRef(null);

  const options = useMemo(() => (groups || []).flatMap((g) => (g.items || []).map((it) => ({ ...it, group: g.label }))), [groups]);
  const searching = q.trim().length > 0;
  const shown = useMemo(() => (searching ? searchVenues(q, options) : options), [searching, q, options]);
  const typedTwin = searching ? sameVenueName(q, options) : null; // what was typed is already a venue
  const rows = useMemo(() => {
    const r = shown.map((o) => ({ kind: "venue", key: "v:" + o.value, option: o }));
    if (onOther) r.push({ kind: "other", key: "other", text: searching && !typedTwin ? `Add "${q.trim()}" as a new venue` : otherLabel });
    return r;
  }, [shown, onOther, searching, typedTwin, q, otherLabel]);

  const bg = isDark ? "#1C1C2E" : "#FFFFFF";
  const ink = textP || (isDark ? "#E8EBF2" : "#14141F");
  const muted = textM || (isDark ? "#A6ADC0" : "#5A6076");
  const line = isDark ? "rgba(255,255,255,0.14)" : "rgba(26,26,46,0.14)";
  const hover = isDark ? "rgba(201,169,110,0.16)" : "#FBF4E6";

  const measure = useCallback(() => {
    const el = fieldRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setBox({ left: r.left, width: r.width, top: r.top, bottom: r.bottom });
  }, []);

  const close = useCallback(() => { setOpen(false); setQ(""); }, []);
  const openList = () => { measure(); setOpen(true); setActive(0); };

  useLayoutEffect(() => { if (open) measure(); }, [open, measure]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (fieldRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return; close(); };
    const onMove = () => measure();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    window.addEventListener("resize", onMove);
    window.addEventListener("scroll", onMove, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      window.removeEventListener("resize", onMove);
      window.removeEventListener("scroll", onMove, true);
    };
  }, [open, close, measure]);
  useEffect(() => { // keep the highlighted row in view while arrowing through a long list
    if (!open) return;
    panelRef.current?.querySelector(`[data-row="${active}"]`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, open]);

  const choose = (row) => {
    if (!row) return;
    if (row.kind === "other") onOther(typedTwin ? "" : q.trim());
    else onPick(row.option.value);
    close();
    inputRef.current?.blur();
  };
  const onKeyDown = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); if (!open) openList(); else setActive((a) => Math.min(rows.length - 1, a + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); if (open) setActive((a) => Math.max(0, a - 1)); }
    else if (e.key === "Enter") { if (open) { e.preventDefault(); choose(rows[active]); } }
    else if (e.key === "Escape") { if (open) { e.preventDefault(); close(); } }
    else if (e.key === "Tab") close();
  };

  const roomBelow = box ? window.innerHeight - box.bottom - 12 : 300;
  const roomAbove = box ? box.top - 12 : 0;
  const flip = box ? roomBelow < 220 && roomAbove > roomBelow : false;
  const maxH = Math.max(160, Math.min(320, flip ? roomAbove : roomBelow));
  const panelPos = box ? (flip ? { bottom: window.innerHeight - box.top + 4 } : { top: box.bottom + 4 }) : {};

  let lastGroup = null;
  const listId = uid + "-list";
  return (
    <div ref={fieldRef} style={{ position: "relative" }}>
      <input
        ref={inputRef}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && rows[active] ? `${uid}-row-${active}` : undefined}
        autoComplete="off"
        spellCheck={false}
        value={open ? q : (valueLabel ?? value ?? "")}
        placeholder={open ? (valueLabel || value || placeholder) : placeholder}
        onFocus={openList}
        onClick={() => { if (!open) openList(); }}
        onChange={(e) => { setQ(e.target.value); setActive(0); if (!open) openList(); }}
        onKeyDown={onKeyDown}
        style={{ ...inputStyle, width: "100%", paddingRight: 30, cursor: open ? "text" : "pointer", textOverflow: "ellipsis" }}
      />
      <span aria-hidden="true" style={{ position: "absolute", right: 11, top: "50%", transform: `translateY(-50%) rotate(${open ? 180 : 0}deg)`, pointerEvents: "none", color: muted, fontSize: 10, transition: "transform .15s" }}>▾</span>
      {open && box && createPortal(
        <div
          ref={panelRef}
          id={listId}
          role="listbox"
          style={{ position: "fixed", left: box.left, width: box.width, ...panelPos, maxHeight: maxH, overflowY: "auto", zIndex, background: bg, border: `1px solid ${line}`, borderRadius: 10, boxShadow: "0 12px 32px -8px rgba(0,0,0,0.35)", padding: 4 }}
        >
          {rows.length === 1 && rows[0].kind === "other" && searching && (
            <div style={{ padding: "10px 12px 6px", fontSize: 12, color: muted }}>No venue matches "{q.trim()}"</div>
          )}
          {rows.map((row, i) => {
            if (row.kind === "other") {
              return (
                <div key={row.key} id={`${uid}-row-${i}`} data-row={i} role="option" aria-selected={false}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => choose(row)} onMouseEnter={() => setActive(i)}
                  style={{ marginTop: 4, padding: "11px 12px", borderTop: `1px solid ${line}`, borderRadius: 8, cursor: "pointer", fontSize: 13, fontWeight: 600, color: accent === "#C9A96E" ? (isDark ? "#D9BE86" : "#8A6A2F") : accent, background: i === active ? hover : "transparent" }}>
                  ＋ {row.text}
                </div>
              );
            }
            const o = row.option;
            const header = !searching && o.group !== lastGroup ? o.group : null;
            lastGroup = o.group;
            const picked = o.value === value;
            return (
              <div key={row.key}>
                {header && <div style={{ padding: "8px 12px 4px", fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: muted }}>{header}</div>}
                <div id={`${uid}-row-${i}`} data-row={i} role="option" aria-selected={picked}
                  onMouseDown={(e) => e.preventDefault()} onClick={() => choose(row)} onMouseEnter={() => setActive(i)}
                  style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", borderRadius: 8, cursor: "pointer", fontSize: 13, color: ink, background: i === active ? hover : "transparent", fontWeight: picked ? 700 : 400 }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{o.label}{o.badge ? ` ${o.badge}` : ""}</span>
                  {searching && <span style={{ flexShrink: 0, fontSize: 10, color: muted }}>{o.group}</span>}
                  {picked && <span aria-hidden="true" style={{ color: accent }}>✓</span>}
                </div>
              </div>
            );
          })}
        </div>,
        document.body
      )}
    </div>
  );
}
