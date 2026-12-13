import { useState, useRef, useEffect } from "react";
import { flushSync } from "react-dom";

// ═══ A TEXT BOX THAT STAYS QUICK ON A HEAVY PAGE ═══
// Drop-in for <input> / <textarea> with the same props (value, onChange, onKeyDown, onBlur, ...).
// On Build every keystroke in a plain controlled box re-rendered the whole of Studio (every zone, element price and photo
// tile) before the letter could appear - 200-400 ms a key, so typing felt choppy (perf, 2026-12-13). Studio and Build are
// each one big component, so React cannot pause inside them: the only way to keep typing smooth is to not re-render them
// on every key.
// So the box shows what is typed at once (its own copy) and hands the text to the SAME onChange once typing pauses
// (`delay` ms after the last key) - the same handler, with an event whose target is this box, so it reads the same final
// text. Nothing about what is saved changes, only how often the page re-renders on the way there.
// The text is handed over at once, before anything else runs, when the box is left (onBlur), on Enter / Escape / Tab /
// arrows (before onKeyDown, so Enter-to-add reads the final text), and if the box goes away mid-typing.
// A value set from outside while typing (a list pick clearing the search) replaces the box's copy, as before.
function useSmooth({ value, onChange, onKeyDown, onBlur, delay }) {
  const str = value === null || value === undefined ? "" : String(value);
  const [local, setLocal] = useState(null); // null = show `value`; a string while this box holds its own text
  const [prev, setPrev] = useState(str);
  const el = useRef(null);
  const timer = useRef(null);
  const pending = useRef(false);
  const sent = useRef(new Set()); // texts typed since focus - their arrival in `value` is not "set from outside"
  const live = useRef({});
  live.current = { onChange, onKeyDown, onBlur };
  if (str !== prev) {
    setPrev(str);
    if (local !== null && str !== local && !sent.current.has(str)) setLocal(str);
  }
  // hand the box's current text to onChange now (e: the live event when there is one, else one aimed at this box)
  const flush = (e, sync) => {
    clearTimeout(timer.current);
    if (!pending.current) return;
    pending.current = false;
    const node = el.current;
    const evt = e && e.target === node ? e : { target: node, currentTarget: node, type: "change" };
    const fn = live.current.onChange;
    if (!fn || !node) return;
    if (sync) flushSync(() => fn(evt)); else fn(evt);
  };
  useEffect(() => () => flush(null, false), []); // eslint-disable-line react-hooks/exhaustive-deps
  return {
    ref: el,
    value: local !== null ? local : str,
    onChange: (e) => {
      const v = e.target.value;
      setLocal(v);
      sent.current.add(v);
      pending.current = true;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => flush(null, false), delay);
    },
    onKeyDown: (e) => {
      // a key that edits the text (a letter, Backspace, Delete) waits for the pause like typing does
      if (pending.current && e.key && e.key.length > 1 && e.key !== "Backspace" && e.key !== "Delete") flush(e, true);
      live.current.onKeyDown?.(e); // after flushSync this is the handler of the render that has the final text
    },
    onBlur: (e) => {
      flush(e, false);
      setLocal(null);
      sent.current.clear();
      live.current.onBlur?.(e);
    },
  };
}

export function SmoothInput({ value, onChange, onKeyDown, onBlur, delay = 250, ...rest }) {
  const s = useSmooth({ value, onChange, onKeyDown, onBlur, delay });
  return <input {...rest} ref={s.ref} value={s.value} onChange={s.onChange} onKeyDown={s.onKeyDown} onBlur={s.onBlur} />;
}

export function SmoothTextarea({ value, onChange, onKeyDown, onBlur, delay = 250, ...rest }) {
  const s = useSmooth({ value, onChange, onKeyDown, onBlur, delay });
  return <textarea {...rest} ref={s.ref} value={s.value} onChange={s.onChange} onKeyDown={s.onKeyDown} onBlur={s.onBlur} />;
}
