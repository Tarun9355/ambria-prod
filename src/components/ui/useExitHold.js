import { useEffect, useRef, useState } from "react";

// Keeps a conditionally-mounted surface on screen for `ms` after `value` goes back to null/false, so it can play an
// exit animation. Returns { held, closing }: while `value` is set, held is `value` and closing is false; after it
// clears, held stays the LAST value for `ms` with closing true, then held is null. Re-opening during the exit shows the
// new value at once. `ms` must match the exit animation in index.css plus a frame. components/ui/ExitHold is the
// render-prop form of the same thing.
export default function useExitHold(value, ms = 250) {
  const last = useRef(value);
  const [gone, setGone] = useState(!value);
  useEffect(() => {
    if (value) { setGone(false); return undefined; }
    const t = setTimeout(() => setGone(true), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  if (value) last.current = value;
  const closing = ms > 0 && !value && !gone && !!last.current;   // ms 0 = no exit animation: gone at once
  return { held: value || (closing ? last.current : null), closing };
}
