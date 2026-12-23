// "Lite" motion for a slow or metered connection: the page is busy decoding photos that are still arriving, so the
// motion that costs the most (a panel growing / shrinking its height, which re-lays-out the page every frame) is switched
// off and the rest shortened. Purely a visual dial - nothing waits on the network and no data is touched.
//
// Sets <html data-lite="1"> (index.css keys off it) when the browser reports Save-Data, or an effective connection of
// 3g or slower; it follows the connection if it changes. Browsers without the Network Information API (Safari, Firefox)
// simply stay on the full motion.
const SLOW = new Set(["slow-2g", "2g", "3g"]);

export function isLiteNetwork() {
  try {
    const c = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    return !!c && (c.saveData === true || SLOW.has(c.effectiveType));
  } catch {
    return false;
  }
}

export function installLiteMode() {
  if (typeof document === "undefined") return () => {};
  const apply = () => {
    const root = document.documentElement;
    if (isLiteNetwork()) root.setAttribute("data-lite", "1");
    else root.removeAttribute("data-lite");
  };
  apply();
  const c = typeof navigator !== "undefined" ? navigator.connection : null;
  if (c && c.addEventListener) {
    c.addEventListener("change", apply);
    return () => c.removeEventListener("change", apply);
  }
  return () => {};
}
