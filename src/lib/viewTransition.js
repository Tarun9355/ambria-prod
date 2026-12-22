import { flushSync } from "react-dom";

// Run a state update as a View Transition: the browser takes a picture of the page, the update is applied, and the old picture
// cross-fades into the live new page on the compositor. For a change that re-lays-out the page in ONE frame (the Live Estimate rail
// taking its width back from the build column, which re-wraps every tile) that dissolve is the smooth version - animating the
// width itself would re-lay-out the whole build on every frame.
//
// Falls back to a plain, immediate update where it cannot help: no browser support (Firefox, older Safari), reduced motion, the slow-
// connection "lite" mode, or anything throwing. `cls` is put on <html> for the duration so index.css can time this one transition
// without touching any other.
export function withViewTransition(update, cls = "vt-soft") {
  if (typeof document === "undefined" || typeof document.startViewTransition !== "function") { update(); return; }
  try {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.hasAttribute("data-lite")) { update(); return; }
  } catch { update(); return; }
  const root = document.documentElement;
  root.classList.add(cls);
  const done = () => root.classList.remove(cls);
  try {
    const vt = document.startViewTransition(() => { flushSync(update); });
    vt.finished.then(done, done);
    if (vt.ready && vt.ready.catch) vt.ready.catch(() => {});   // a transition skipped by a newer one rejects 'ready' - not an error
  } catch {
    done();
    update();
  }
}
