import { useState, useRef, useEffect } from "react";
import { flushSync } from "react-dom";

// ═══ NUMERIC INPUT THAT ACTUALLY LETS YOU RETYPE IT ═══
// A plain controlled <input type="number"> re-renders its DOM value from whatever the last commit
// was on every keystroke. Two things break as a result: (1) clearing the field and typing a fresh
// number — onChange's own `parseInt(v)||0` fallback commits 0 the instant it's blank, the field
// re-renders showing "0" (or snaps back to a min), and the next keystroke lands after a digit that
// was never actually cleared; (2) typing a decimal at all — "2." parses to 2, which re-renders the
// DOM value back to "2" and erases the "." the user just typed, so "2.5" can never be finished.
// This keeps whatever the user is actively typing on screen (including "", "-", a trailing ".")
// until it blurs, and only resyncs to the real committed value then — exactly how every plain text
// field already behaves. onCommit still fires on every keystroke that parses to a real number, so
// existing guards (paint allocation, etc.) run exactly where they used to.
// commitOn="blur": nothing is committed while typing — the number is applied on Enter or when the box is left
// (Escape puts the old value back). Used for a quantity, where "4" and "40" on the way to "400" must never
// become the deal's quantity, and the box must never show a number the deal does not hold. Ctrl+Z then only
// steps through what is being typed, never through quantities that were already applied.
// commitOn="pause": as "keystroke", but the number is applied once typing pauses (PAUSE_MS after the last key), when the
// box is left, or if it goes away - not on every key. On a heavy page (Studio Build) each applied number re-renders the
// whole page, which made typing "24.5" stutter (perf, 2026-12-13); the same onCommit runs, with the same refusal
// handling, just once per pause instead of once per digit.
const PAUSE_MS = 250;
export default function NumField({ value, onCommit, min = 0, allowDecimal = true, commitOn = "keystroke", blankCommit = false, onFocus, onBlur, ...rest }) {
  const [text, setText] = useState(() => (value === null || value === undefined ? "" : String(value)));
  const editingRef = useRef(false);
  useEffect(() => { if (!editingRef.current) setText(value === null || value === undefined ? "" : String(value)); }, [value]);
  // commitOn="pause": the text waiting to be applied, and the latest props for a commit that lands after this render
  const pauseTimer = useRef(null);
  const pausePending = useRef(null);
  const live = useRef({});
  live.current = { onCommit, value, min, text, commitOn };
  const asText = (v) => (v === null || v === undefined ? "" : String(v));
  // apply the waiting text now; sync: re-render first, so the box can then show what the deal really holds
  const applyPaused = (sync) => {
    clearTimeout(pauseTimer.current);
    const raw = pausePending.current;
    pausePending.current = null;
    if (raw === null) return false;
    const n = parseFloat(raw);
    if (Number.isNaN(n)) return false;
    let refused = false;
    const run = () => { refused = live.current.onCommit(Math.max(live.current.min, n)) === false; };
    if (sync) flushSync(run); else run();
    if (refused) setText(asText(live.current.value)); // refused (e.g. more than is in stock): back to what the deal holds
    return true;
  };
  useEffect(() => () => {
    applyPaused(false);
    // commitOn="blur": the box can go away while it still has focus - on an iPad, tapping another step does not blur it -
    // and the number typed was dropped (review 2026-12-15). Apply it as leaving the box would.
    const { commitOn: mode, text: t, value: v, min: lo, onCommit: commit } = live.current;
    if (mode === "blur" && editingRef.current && !Number.isNaN(parseFloat(t))) {
      const n = Math.max(lo, parseFloat(t));
      if (n !== Number(v)) commit(n);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const re = allowDecimal ? /^-?\d*\.?\d*$/ : /^-?\d*$/;
  return (
    <input
      type="text"
      inputMode={allowDecimal ? "decimal" : "numeric"}
      value={text}
      onFocus={(e) => { editingRef.current = true; onFocus?.(e); }}
      onKeyDown={commitOn === "blur" ? (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.currentTarget.blur(); }
        else if (e.key === "Escape") { e.preventDefault(); setText(value === null || value === undefined ? "" : String(value)); editingRef.current = false; e.currentTarget.blur(); }
      } : undefined}
      onChange={(e) => {
        const raw = e.target.value;
        if (raw !== "" && raw !== "-" && !re.test(raw)) return; // reject a keystroke that isn't a valid numeric prefix
        const prevText = text;
        setText(raw);
        if (commitOn === "blur") return; // applied when the box is left
        if (commitOn === "pause") { // applied once typing pauses
          pausePending.current = raw;
          clearTimeout(pauseTimer.current);
          pauseTimer.current = setTimeout(() => applyPaused(false), PAUSE_MS);
          return;
        }
        const n = parseFloat(raw);
        // A commit handler may refuse the value by returning false (e.g. more carpet than is in
        // stock): the field goes back to what it showed, so the screen never holds an unsaved number.
        if (!Number.isNaN(n) && onCommit(Math.max(min, n)) === false) setText(prevText);
      }}
      onBlur={(e) => {
        const wasEditing = editingRef.current;
        editingRef.current = false;
        if (commitOn === "pause" && !(wasEditing && text === "" && blankCommit)) {
          // the number still waiting is applied now; then the box shows what the deal holds, as "keystroke" does on leaving
          applyPaused(true);
          setText(asText(live.current.value));
          onBlur?.(e);
          return;
        }
        if (commitOn === "pause") { clearTimeout(pauseTimer.current); pausePending.current = null; }
        // blankCommit: a field left empty on blur commits `min` instead of snapping back to
        // whatever it held before — lets a value actually be cleared via backspace rather than
        // the backspace getting silently undone the moment the field loses focus.
        // `value` is still the old prop here — the parent's state update lands on the next render.
        // Showing it flashed the previous number (a cleared box showed "1" for a moment, then went
        // blank), so after a commit the box keeps what was just committed and the effect above
        // resyncs once the new value arrives.
        if (wasEditing && text === "" && blankCommit) {
          onCommit(min);
          setText(min ? String(min) : "");
        } else if (commitOn === "blur" && wasEditing && !Number.isNaN(parseFloat(text))) {
          const n = Math.max(min, parseFloat(text));
          const refused = n !== Number(value) && onCommit(n) === false;
          setText(refused ? (value === null || value === undefined ? "" : String(value)) : String(n));
        } else {
          setText(value === null || value === undefined ? "" : String(value));
        }
        onBlur?.(e);
      }}
      {...rest}
    />
  );
}
