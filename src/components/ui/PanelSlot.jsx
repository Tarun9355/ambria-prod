import { cloneElement, isValidElement } from "react";
import useExitHold from "./useExitHold.js";

// A panel that can LEAVE as gracefully as it arrives. Wrap one panel element:
//
//   <PanelSlot open={isOpen}>{isOpen && <div className="ui-reveal-soft">…</div>}</PanelSlot>
//
// While `open`, the child renders as given (its own ui-reveal-soft plays on arrival). When `open` turns false the LAST child is
// kept on screen for `ms` and given `ui-collapse-out` (index.css): it fades and, where the browser can animate height, shrinks away.
// So when one tile's panel is swapped for another, the old one eases out while the new one eases in - the page below moves by the
// DIFFERENCE, smoothly, instead of jumping up by the old panel and back down by the new one.
//
// Keep the child lazy (`isOpen && …`) so a closed panel costs nothing; the held copy is the one from the last open render, so it
// still shows what the person was looking at. It is inert while it leaves (pointer-events: none in the CSS).
// How long the leaving panel stays: as long as its animation. The height shrink (540ms, index.css) only runs on mouse / trackpad
// screens in a browser that can animate to height:auto. Everywhere else (touch tablets, a slow connection, reduced motion) there
// is no shrink, and a panel that only faded would leave a blank white hole at full height before vanishing - so it simply goes
// at once (0) and the next panel's own fade-in does the work.
// Cached for a second: every PanelSlot on the page asks on every render, and these media queries do not change that fast.
let cache = { t: 0, key: -1, v: 0 };
function exitMs(shrinkMs = 560) {
  const now = typeof performance !== "undefined" ? performance.now() : 0;
  if (cache.key === shrinkMs && now - cache.t < 1000) return cache.v;
  const v = computeExitMs(shrinkMs);
  cache = { t: now, key: shrinkMs, v };
  return v;
}
function computeExitMs(shrinkMs) {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return 0;
    if (document.documentElement.hasAttribute("data-lite")) return 0;   // slow connection (index.css :root[data-lite])
    const shrinks = window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.CSS && window.CSS.supports && window.CSS.supports("interpolate-size", "allow-keywords");
    return shrinks ? shrinkMs : 0;
  } catch { return 0; }
}

export default function PanelSlot({ open, ms, shrinkMs, children }) {
  const exitFor = ms === undefined ? exitMs(shrinkMs) : ms;
  const { held, closing } = useExitHold(open ? { c: children } : null, exitFor);
  if (!open && exitFor === 0) return null;
  const c = held ? held.c : null;
  if (!isValidElement(c)) return null;
  if (!closing) return c;
  const cls = String(c.props.className || "").replace(/\bui-reveal-soft\b/g, "").replace(/\s+/g, " ").trim();
  return cloneElement(c, { className: (cls ? cls + " " : "") + "ui-collapse-out", inert: true });
}
