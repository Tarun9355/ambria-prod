// Owner report 2026-12-15: "truss masking 0 hai tab bhi price kyu" - the "Also in Truss & Masking" line under the truss cards
// named the zone's WHOLE fabric bill "Loose fabric", but that bill also carries the platform's own Liza (priced on the Platform row).
// The line now names the two apart, each with the amount it really is, and each can be taken off.
import { describe, it, expect, vi } from "vitest";
import { renderToString } from "react-dom/server";

vi.mock("../../../lib/supabase", () => ({ supabase: {}, default: {} }));
const { TrussStack } = await import("./StudioBuild.jsx");

const text = (html) => html.replace(/&amp;/g, "&").replace(/<!-- -->/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
const RATE = 1000; // Liza Rs / kg
const trussInv = { rates: { lizaKgRate: RATE, lizaKgRateNew: RATE } };
const base = (zc, st) => ({
  S: { input: {} }, k: "z1", zc, zm: {}, st, sZ: () => {}, sD: () => {}, fmt: (n) => `Rs${Math.round(n)}`, showCosts: true,
  isDark: false, border: "#ddd", textP: "#111", textS: "#666", accent: "#c90",
  maskOpts: [], trussRates: {}, structRates: { trussInv, rates: {}, fabricMultiplier: 1 }, trussInv, venueTruss: null,
});
// a raised 20 x 10 ft platform: (20 + 2 x 10) x 0.078 = 3.12 kg of Liza = Rs3120
const platform = { plH: "2ft", floorDims: { L: 10, W: 20 } };

describe("Also in Truss & Masking: loose fabric vs the platform's Liza", () => {
  it("loose fabric + platform Liza: two chips, the platform's Rs is not counted as loose fabric", () => {
    const zc = { ...platform, trussQty: 0, looseFabric: [{ kind: "masking", colour: "Ivory", qty: 5 }] };
    const t = text(renderToString(<TrussStack {...base(zc, { fabric: 3120 + 3750 })} />));
    expect(t).toContain("Also in Truss & Masking");
    expect(t).toContain("Platform Liza 3.12 kg · Rs3120");
    expect(t).toContain("Loose fabric · Rs3750");
  });
  it("platform alone: only the platform chip, no 'Loose fabric'", () => {
    const zc = { ...platform, trussQty: 0 };
    const t = text(renderToString(<TrussStack {...base(zc, { fabric: 3120 })} />));
    expect(t).toContain("Platform Liza 3.12 kg · Rs3120");
    expect(t).not.toContain("Loose fabric ·");
  });
  it("platform Liza is always on (owner ask 2026-12-15): an old saved plMaskOff still shows it, and it has no ✕", () => {
    const zc = { ...platform, plMaskOff: true, trussQty: 0, looseFabric: [{ kind: "masking", colour: "Ivory", qty: 5 }] };
    const html = renderToString(<TrussStack {...base(zc, { fabric: 3120 + 3750 })} />);
    expect(text(html)).toContain("Platform Liza 3.12 kg · Rs3120");
    expect(text(html)).toContain("Loose fabric · Rs3750");
    expect(html).not.toContain("Remove Platform Liza");
  });
});
