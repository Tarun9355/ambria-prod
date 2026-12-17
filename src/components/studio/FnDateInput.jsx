import { useState, useRef, useEffect } from "react";
import { isPastFunction, localToday } from "../../lib/studio/pastFunctionLock";

const PAST_DATE_NOTE = "Past dates can't be picked - choose today or a later date.";

// A function's Event Date box (no back dates - owner ask 2026-12-15). What is typed stays in this box until the box is left:
// the browser's date box sends a value on every key - years like 0002 / 0202 on the way to 2027, and while the day or month
// is typed the OLD year is still in it, so "2027-06-10" passes by on the way to a past 2025 date. Writing those into the deal
// collapsed the card mid-typing and saved part-typed dates (review 2026-12-15). So: a date picked from the calendar (no key
// pressed) is applied at once; typed dates are checked when the box is left (or goes away) - a past or unfinished date is
// refused and the box goes back to the saved date.
const isWholeDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 2000;
const TYPING_MS = 400; // a change this soon after a key press came from the keyboard, not the calendar
export default function FnDateInput({ value, locked, onCommit, onRefuse, style }) {
  const [draft, setDraft] = useState(null); // null: not being edited
  const lastKeyAt = useRef(0);
  const live = useRef({});
  live.current = { draft, value, onCommit };
  // The box can go away while it still has focus (an iPad tap on Continue does not blur it): apply a whole, valid date then.
  useEffect(() => () => {
    const { draft: d, value: v, onCommit: commit } = live.current;
    if (d !== null && d !== v && isWholeDate(d) && !isPastFunction(d)) commit(d);
  }, []);
  if (locked) {
    return <input type="date" value={value} readOnly aria-readonly="true" title="This function is over - its date can't be changed" style={{ ...style, opacity: 0.6, cursor: "not-allowed" }} />;
  }
  return (
    <input type="date" min={localToday()} value={draft ?? value} style={style}
      onFocus={() => setDraft(value)}
      onKeyDown={(e) => { lastKeyAt.current = Date.now(); if (e.key === "Enter") e.currentTarget.blur(); }}
      onChange={(e) => {
        const v = e.target.value;
        setDraft(v);
        const typed = Date.now() - lastKeyAt.current < TYPING_MS;
        if (!typed && isWholeDate(v) && !isPastFunction(v) && v !== value) onCommit(v);
      }}
      onBlur={() => {
        const v = draft;
        setDraft(null);
        if (v === null || v === value) return;
        // The box reads "" while any part of it is unfinished, so "" on blur is a part-typed date, not a request to clear it:
        // the saved date stays (the date is required anyway).
        if (v === "") return;
        if (!isWholeDate(v)) { onRefuse("That date isn't complete - pick it from the calendar."); return; }
        if (isPastFunction(v)) { onRefuse(PAST_DATE_NOTE); return; }
        onCommit(v);
      }} />
  );
}
