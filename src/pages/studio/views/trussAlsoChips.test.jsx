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

// Owner report 2026-12-24: an empty truss showed Rs1,375 on Truss & Masking with "Old stock used up on this date - 3.74 kg Liza billed
// at the New rate". The 3.74 kg was the 16 x 16 platform's own Liza; its New-rate part stayed on the truss tile because only the
// Old-rate price moved to the Platform.
describe("platform Liza past the Old stock: the New-rate part moves with the platform", async () => {
  const { calcZoneFabricCost } = await import("../../../lib/studio/pricing.js");
  const inv = { rates: { lizaKgRate: 167, lizaKgRateNew: 314 } };
  const zc = { plH: "2ft", floorDims: { L: 16, W: 16 }, trussQty: 1 }; // (16 + 2 x 16) x 0.078 = 3.74 kg
  const sr = { trussInv: inv, rates: {}, fabricMultiplier: 2.5, fabricNewShare: { "z1|0": { liza: 3.74 } } };
  const bill = calcZoneFabricCost(zc, inv, [], "moderate", undefined, sr.fabricNewShare["z1|0"]) * 2.5;
  it("the whole bill is the platform's: nothing left on Truss & Masking", () => {
    expect(Math.round(bill)).toBe(Math.round(3.74 * 314 * 2.5)); // Rs2,936 - Old rate would be Rs1,561: the Rs1,375 gap
    expect(platformLizaGuestPrice(zc, sr, bill, 1, "z1")).toBeCloseTo(bill, 0);
    expect(Math.round(bill - platformLizaGuestPrice(zc, sr, bill, 1, "z1"))).toBe(0);
  });
  it("without the zone key (or no share) it is the plain Old-rate price, as before", () => {
    expect(platformLizaGuestPrice(zc, sr, 99999)).toBe(Math.round(3.74 * 167 * 2.5));
    expect(platformLizaGuestPrice(zc, { ...sr, fabricNewShare: {} }, 99999, 1, "z1")).toBe(Math.round(3.74 * 167 * 2.5));
  });
  it("truss Liza + platform Liza: the truss's own figure + the platform's = the bill", () => {
    const withTruss = { ...zc, trT: "Iron", dims: { L: 20, W: 10 }, d: { L: 20, W: 10 } };
    const share = { liza: 2 };
    const total = calcZoneFabricCost(withTruss, inv, [], "moderate", undefined, share) * 2.5;
    const trussOwn = calcZoneFabricCost({ ...withTruss, _noPlatLiza: true }, inv, [], "moderate", undefined, share) * 2.5;
    const plat = platformLizaGuestPrice(withTruss, { ...sr, fabricNewShare: { "z1|0": share } }, total, 1, "z1");
    expect(Math.abs(trussOwn + plat - total)).toBeLessThanOrEqual(1);
  });
});
