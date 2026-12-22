import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import useExitHold from "../ui/useExitHold";

// A drop-in for a native <select> on Studio's Event Info (Event type, Shift). The browser's own list is
// a grey OS widget with a blue highlight that ignores the page's gold-on-ink theme; this one keeps the
// field's look, opens a themed list in a portal (so a card's overflow can never clip it, flips above
// the field when there is no room below), and is fully keyboard driven:
//   Enter / Space / ArrowDown opens, arrows / Home / End move, Enter picks, Esc closes, Tab leaves,
//   and typing a letter jumps to the next option that starts with it (like the native list).
//
//   options  ["Wedding", ...] or [{ value, label }]       value  the picked value ("" = none)
//   onChange(value)                                        placeholder  what the closed field shows with no value
//   triggerStyle  the same style object a native select used (S.select), so the field does not change shape

export const optionList = (options) => (options || []).map((o) => (typeof o === "string" ? { value: o, label: o } : { value: o.value, label: o.label ?? String(o.value) }));

// Where typing `typed` lands, starting after `from` and wrapping round. -1 when nothing starts with it.
export function typeaheadIndex(opts, typed, from) {
  const t = String(typed || "").toLowerCase();
  if (!t || !opts.length) return -1;
  const n = opts.length;
  // the same letter pressed again cycles through the options sharing it; a longer word keeps the current one
  const sameLetter = t.length > 1 && [...t].every((c) => c === t[0]);
  const needle = sameLetter ? t[0] : t;
  const start = sameLetter || t.length === 1 ? from + 1 : Math.max(from, 0);
  for (let i = 0; i < n; i++) {
    const idx = (start + i) % n;
    if (opts[idx].label.toLowerCase().startsWith(needle)) return idx;
  }
  return -1;
}

export default function ThemedSelect({ value, onChange, options, placeholder = "Select", triggerStyle, accent = "#C9A96E", isDark = false, textP, textM, ariaLabel, disabled = false, zIndex = 5000 }) {
  const uid = useId();
  const opts = useMemo(() => optionList(options), [options]);
  const selIdx = opts.findIndex((o) => o.value === value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [box, setBox] = useState(null); // where the field is on screen
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const typed = useRef({ s: "", t: 0 });

  const ink = textP || (isDark ? "#E8EBF2" : "#14141F");
  const muted = textM || (isDark ? "#A6ADC0" : "#5A6076");
  const gold = isDark ? "#D9BE86" : "#8A6A2F";
  const bg = isDark ? "#1C1C2E" : "#FFFFFF";
  const line = isDark ? "rgba(201,169,110,0.35)" : "rgba(201,169,110,0.55)";
  const wash = isDark ? "rgba(201,169,110,0.16)" : "#FBF4E6";

  const measure = useCallback(() => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setBox({ left: r.left, width: r.width, top: r.top, bottom: r.bottom });
  }, []);

  const openList = () => { if (disabled) return; measure(); setActive(selIdx >= 0 ? selIdx : 0); setOpen(true); };
  const close = useCallback(() => setOpen(false), []);
  const choose = (i) => {
    const o = opts[i];
    if (o) onChange(o.value);
    setOpen(false);
    btnRef.current?.focus();
  };

  useLayoutEffect(() => { if (open) measure(); }, [open, measure]);
  useEffect(() => {
    if (!open) return undefined;
    const onDown = (e) => { if (btnRef.current?.contains(e.target) || panelRef.current?.contains(e.target)) return; close(); };
    const onMove = (e) => { if (e?.target && panelRef.current?.contains?.(e.target)) return; measure(); };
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

  const onKeyDown = (e) => {
    if (disabled) return;
    const k = e.key;
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (!open) { openList(); return; }
      setActive((a) => (k === "ArrowDown" ? Math.min(opts.length - 1, a + 1) : Math.max(0, a - 1)));
    } else if (k === "Home" && open) { e.preventDefault(); setActive(0); }
    else if (k === "End" && open) { e.preventDefault(); setActive(opts.length - 1); }
    else if (k === "Enter" || k === " ") { e.preventDefault(); if (open) choose(active); else openList(); }
    else if (k === "Escape") { if (open) { e.preventDefault(); e.stopPropagation(); close(); } }
    else if (k === "Tab") { if (open) close(); }
    else if (k.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed.current = { s: now - typed.current.t < 700 ? typed.current.s + k : k, t: now };
      const from = open ? active : selIdx;
      const hit = typeaheadIndex(opts, typed.current.s, from);
      if (hit >= 0) { if (open) setActive(hit); else onChange(opts[hit].value); }
    }
  };

  // keep the panel through its exit so it fades instead of vanishing
  const { held, closing } = useExitHold(open && box ? box : null, 220);
  const b = held;
  const roomBelow = b ? window.innerHeight - b.bottom - 12 : 300;
  const roomAbove = b ? b.top - 12 : 0;
  const flip = b ? roomBelow < 240 && roomAbove > roomBelow : false;
  const maxH = Math.max(160, Math.min(340, flip ? roomAbove : roomBelow));
  const pos = b ? (flip ? { bottom: window.innerHeight - b.top + 6 } : { top: b.bottom + 6 }) : {};
  const listId = uid + "-list";
  const label = selIdx >= 0 ? opts[selIdx].label : "";

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        aria-activedescendant={open ? `${uid}-row-${active}` : undefined}
        disabled={disabled}
        className="ts-trigger"
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
        style={{ ...triggerStyle, width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, textAlign: "left", cursor: disabled ? "not-allowed" : "pointer", fontFamily: "inherit", boxShadow: open ? `0 0 0 1px ${accent}, 0 0 0 4px ${accent}33` : undefined }}
      >
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: label ? (triggerStyle?.color || ink) : muted }}>{label || placeholder}</span>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" fill="none" style={{ flexShrink: 0, color: open ? gold : muted, transform: open ? "rotate(180deg)" : "none", transition: "transform .28s var(--ease-out, ease), color .2s ease" }}>
          <path d="M2.5 4.5 6 8l3.5-3.5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </button>
      {b && createPortal(
        <div
          ref={panelRef}
          id={listId}
          role="listbox"
          aria-label={ariaLabel}
          className={closing ? "ui-drop-out" : "ui-drop-in"}
          inert={closing || undefined}
          style={{ position: "fixed", left: b.left, width: b.width, ...pos, maxHeight: maxH, overflowY: "auto", overscrollBehavior: "contain", zIndex, background: bg, border: `1px solid ${line}`, borderRadius: 12, padding: 5, transformOrigin: flip ? "24px 100%" : "24px 0", boxShadow: isDark ? "0 2px 4px rgba(0,0,0,0.5), 0 18px 40px -10px rgba(0,0,0,0.75)" : "0 2px 4px rgba(26,26,46,0.08), 0 18px 40px -12px rgba(26,26,46,0.32)", scrollbarWidth: "thin", scrollbarColor: `${accent}88 transparent` }}
        >
          {opts.map((o, i) => {
            const picked = i === selIdx;
            const hot = i === active;
            return (
              <div
                key={o.value + "|" + i}
                id={`${uid}-row-${i}`}
                data-row={i}
                role="option"
                aria-selected={picked}
                className="ts-row"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(i)}
                onMouseEnter={() => setActive(i)}
                style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, padding: "9px 12px 9px 14px", borderRadius: 8, cursor: "pointer", fontSize: 13, color: picked ? gold : ink, fontWeight: picked ? 700 : 500, background: hot ? wash : "transparent", transition: "background-color .14s ease, color .14s ease" }}
              >
                <span aria-hidden="true" style={{ position: "absolute", left: 4, top: 9, bottom: 9, width: 3, borderRadius: 2, background: accent, opacity: picked ? 1 : 0, transition: "opacity .2s ease" }} />
                <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{o.label}</span>
                {picked && (
                  <svg aria-hidden="true" width="13" height="13" viewBox="0 0 13 13" fill="none" style={{ flexShrink: 0, color: accent }}>
                    <path d="M2.5 6.8 5.3 9.5 10.5 3.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                )}
              </div>
            );
          })}
        </div>,
        document.body
      )}
    </>
  );
}
