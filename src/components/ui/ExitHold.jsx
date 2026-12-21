import { useEffect, useRef, useState } from "react";

// Keeps a conditionally-mounted surface (a modal, a lightbox) on screen for `ms` after its state goes
// back to null, so it can play an exit animation instead of vanishing mid-frame.
//
//   <ExitHold value={lightbox}>{(lightbox, closing) => lightbox && <div className={closing ? "ui-overlay-out" : "ui-overlay-in"}>…</div>}</ExitHold>
//
// `children(held, closing)` is called every render. While `value` is set, `held` is `value` and `closing` is
// false. After it clears, `held` stays the LAST value for `ms` with `closing` true (the caller adds its exit
// class, and pointer-events are off in that class so a second tap cannot fire the action twice), then `held`
// is null and the caller renders nothing - exactly as before. Re-opening during the exit just shows the new value.
// `ms` must match the exit animation in index.css (130ms) plus a frame.
export default function ExitHold({ value, ms = 140, children }) {
  const last = useRef(value);
  const [gone, setGone] = useState(!value);
  useEffect(() => {
    if (value) { setGone(false); return undefined; }
    const t = setTimeout(() => setGone(true), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  if (value) last.current = value;
  const closing = !value && !gone && last.current != null;
  return children(value || (closing ? last.current : null), closing);
}
