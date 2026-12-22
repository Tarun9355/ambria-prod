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
// How long the leaving panel has to stay: as long as its animation. The height shrink (700ms, index.css) only runs on mouse /
// trackpad screens in a browser that can animate to height:auto; elsewhere it is the 380ms fade; with reduced motion, 100ms.
function exitMs() {
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return 140;
    if (document.documentElement.hasAttribute("data-lite")) return 260;   // slow connection: fade only (index.css :root[data-lite])
    const shrinks = window.matchMedia("(hover: hover) and (pointer: fine)").matches && window.CSS && window.CSS.supports && window.CSS.supports("interpolate-size", "allow-keywords");
    return shrinks ? 720 : 400;
  } catch { return 400; }
}

export default function PanelSlot({ open, ms, children }) {
  const { held, closing } = useExitHold(open ? { c: children } : null, ms || exitMs());
  const c = held ? held.c : null;
  if (!isValidElement(c)) return null;
  if (!closing) return c;
  const cls = String(c.props.className || "").replace(/\bui-reveal-soft\b/g, "").replace(/\s+/g, " ").trim();
  return cloneElement(c, { className: (cls ? cls + " " : "") + "ui-collapse-out", "aria-hidden": true });
}
