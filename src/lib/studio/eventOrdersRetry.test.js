import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// Owner report 2026-12-03 (video): Sold → "Event orders failed to load — reload the page". One failed read at page open blocked
// every booking for the rest of the session. Now it retries, and Sold / Apply changes load it again before refusing.
const app = readFileSync(new URL("../../pages/studio/StudioApp.jsx", import.meta.url), "utf8");

describe("event_orders load retries instead of failing for the session", () => {
  it("tries 4 times, a second caller shares the run going", () => {
    expect(app).toContain("for (const wait of [0, 2000, 5000, 10000]) {");
    expect(app).toContain("if (eoRetryRef.current) return eoRetryRef.current;");
  });
  it("page open uses it", () => {
    expect(app).toContain("(async () => { if (!cancelled) await reloadEventOrders(); })(),");
  });
  it("Sold and Apply changes load it again before the check refuses", () => {
    expect(app.split("await ensureEoLoaded();\n      if (blockIfEoNotLoaded())").length - 1 + app.split("await ensureEoLoaded();\r\n      if (blockIfEoNotLoaded())").length - 1).toBe(2);
  });
  it("a refusal starts another try and says so", () => {
    expect(app).toContain("else { reloadEventOrders(); showMsg?.(\"Slow internet - try again in a few seconds, or reload."); // plain wording, owner 2026-12-27
  });
});
