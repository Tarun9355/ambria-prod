// Owner report 2026-12-15: "truss masking 0 hai tab bhi price kyu" - the "Also in Truss & Masking" line named the zone's WHOLE fabric bill
// "Loose fabric", but that bill also carries the platform's own Liza. Owner ask 2026-12-16: "ye platform mai dikhaye na truss mai nhi" -
// the platform's Liza is totalled and shown with the Platform, and the Truss & Masking tile / its line leave it out.
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("../../../lib/supabase", () => ({ supabase: {}, default: {} }));
const { TrussStack, platformLizaGuestPrice } = await import("./StudioBuild.jsx");

const text = (html) => html.replace(/&amp;/g, "&").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const RATE = 1000; // Liza Rs / kg
const trussInv = { rates: { lizaKgRate: RATE, lizaKgRateNew: RATE } };
const structRates = { trussInv, rates: {}, fabricMultiplier: 1 };
const base = (zc, st) => ({
  S: { input: {} }, k: "z1", zc, zm: {}, st, sZ: () => {}, sD: () => {}, fmt: (n) => `Rs${Math.round(n)}`, showCosts: true,
  isDark: false, border: "#ddd", textP: "#111", textS: "#666", accent: "#c90",
  maskOpts: [], trussRates: {}, structRates, trussInv, venueTruss: null,
});
// a raised 20 x 10 ft platform: (20 + 2 x 10) x 0.078 = 3.12 kg of Liza = Rs3120
const platform = { plH: "2ft", floorDims: { L: 10, W: 20 } };

describe("platformLizaGuestPrice", () => {
  it("kg x the zone's Liza rate x the guest multiplier", () => {
    expect(platformLizaGuestPrice(platform, structRates, 99999)).toBe(3120);
    expect(platformLizaGuestPrice(platform, { ...structRates, fabricMultiplier: 2 }, 99999)).toBe(6240);
  });
  it("never more than the fabric bill it sits in; none without a platform or rates", () => {
    expect(platformLizaGuestPrice(platform, structRates, 2000)).toBe(2000);
    expect(platformLizaGuestPrice({}, structRates, 5000)).toBe(0);
    expect(platformLizaGuestPrice(platform, null, 5000)).toBe(0);
  });
  it("the venue scale applies like the rest of the bill", () => {
    expect(platformLizaGuestPrice(platform, structRates, 99999, 1.5)).toBe(4680);
  });
});

describe("Also in Truss & Masking: the platform's Liza is not listed or counted as loose fabric", () => {
  it("loose fabric + platform Liza: only the loose fabric's own amount", () => {
    const zc = { ...platform, trussQty: 0, looseFabric: [{ kind: "masking", colour: "Ivory", qty: 5 }] };
    const t = text(renderToString(<TrussStack {...base(zc, { fabric: 3120 + 3750 })} />));
    expect(t).toContain("Also in Truss & Masking");
    expect(t).toContain("Loose fabric · Rs3750");
    expect(t).not.toContain("Platform Liza");
  });
  it("platform alone: nothing is listed under the Truss & Masking tile", () => {
    const zc = { ...platform, trussQty: 0 };
    const t = text(renderToString(<TrussStack {...base(zc, { fabric: 3120 })} />));
    expect(t).not.toContain("Also in Truss & Masking");
  });
  it("Platform Liza is always on (owner ask 2026-12-15): an old saved plMaskOff changes nothing", () => {
    const zc = { ...platform, plMaskOff: true, trussQty: 0, looseFabric: [{ kind: "masking", colour: "Ivory", qty: 5 }] };
    const t = text(renderToString(<TrussStack {...base(zc, { fabric: 3120 + 3750 })} />));
    expect(t).toContain("Loose fabric · Rs3750");
    expect(platformLizaGuestPrice(zc, structRates, 99999)).toBe(3120);
  });
});
