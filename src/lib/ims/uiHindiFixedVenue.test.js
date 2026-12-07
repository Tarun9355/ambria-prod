// The Site page's "📌 Fixed at your venue" card in Hindi (owner report 2026-12-07: "फ़िक्सेड अट यौर वेन्यू", "61 आइटम्स", "हेर")
import { describe, it, expect } from "vitest";
import { uiHindi } from "./uiHindi.js";

describe("Fixed at your venue in Hindi", () => {
  it("the title, counts and units read as Hindi, not sounded out", () => {
    expect(uiHindi("📌 Fixed at your venue")).toBe("📌 आपके वेन्यू पर फिक्स");
    expect(uiHindi("📌 Fixed at your venues")).toBe("📌 आपके वेन्यू पर फिक्स");
    expect(uiHindi("61 items · 1 venue")).toBe("61 आइटम · 1 वेन्यू");
    expect(uiHindi("61 items · 2 venues")).toBe("61 आइटम · 2 वेन्यू");
    expect(uiHindi(" here")).toBe(" यहाँ");
    expect(uiHindi("Pieces")).toBe("पीस");
  });
});
