import { describe, it, expect } from "vitest";
import { calcZoneTrussPreview, calcZoneFabric } from "./pricing.js";

// Owner report 2026-12-04: "stage m truss side extension ims planning mai nahi include ho ri". Build's Front ext (ft/side) on a
// box truss = a Single-U wing on each front side: 1 new pillar + 1 beam per side (the box's corner pillar is shared).
const trussInv = {
  settings: {},
  rates: { pillarRftRate: 10, beamRftRate: 10, battaRftRate: 1 },
  pillars: [{ heightFt: 10, qty: 50 }, { heightFt: 12, qty: 50 }, { heightFt: 8, qty: 50 }],
  beams: [{ lengthFt: 10, qty: 50 }, { lengthFt: 8, qty: 50 }, { lengthFt: 5, qty: 50 }],
};
const box = { trT: "box", trussType: "full_box", dims: { L: 20, W: 10, H: 10 } };

describe("truss front extension reaches the structure plan", () => {
  it("adds 2 pillars (ext height) and 2 beams (ext length) to the topology", () => {
    const base = calcZoneTrussPreview(box, trussInv).topology;
    const ext = calcZoneTrussPreview({ ...box, trussFrontExt: 8, trussFrontExtH: 12 }, trussInv).topology;
    expect(ext.pillars.length).toBe(base.pillars.length + 2);
    expect(ext.beams.length).toBe(base.beams.length + 2);
    expect(ext.pillars.filter((p) => p.ext).map((p) => p.H)).toEqual([12, 12]);
    expect(ext.beams.filter((b) => b.ext).map((b) => b.lengthFt)).toEqual([8, 8]);
    expect(ext.pillarCount).toBe(base.pillarCount + 2);
  });
  it("extension height defaults to the truss height", () => {
    const ext = calcZoneTrussPreview({ ...box, trussFrontExt: 6 }, trussInv).topology;
    expect(ext.pillars.filter((p) => p.ext).map((p) => p.H)).toEqual([10, 10]);
  });
  it("its pillar / beam RFT is counted in the structure cost and batta", () => {
    const a = calcZoneTrussPreview(box, trussInv), b = calcZoneTrussPreview({ ...box, trussFrontExt: 8, trussFrontExtH: 12 }, trussInv);
    expect(b.costs.pillarRft - a.costs.pillarRft).toBe(24);
    expect(b.costs.beamRft - a.costs.beamRft).toBe(16);
    expect(b.batta.rftRequired).toBeGreaterThan(a.batta.rftRequired);
  });
  it("the fabric (Liza wrap, curtains, pillar count) is counted once, exactly as before", () => {
    const zc = { ...box, trussFrontExt: 8, trussFrontExtH: 12 };
    const f = calcZoneFabric(zc, trussInv);
    const base = calcZoneFabric(box, trussInv);
    // the extension's own adders (pricing.js FRONT EXTENSION block): wrap (2×8 + 2×12) × 0.3 kg, 2 pillars × 4 curtains
    expect(Math.round((f.lizaWrapKg - base.lizaWrapKg) * 100) / 100).toBe(12);
    expect(f.curtainPieces - base.curtainPieces).toBe(8);
    expect(f.pillarCount - base.pillarCount).toBe(2);
  });
});

describe("one helper, used by every engine that builds a truss topology", () => {
  it("withFrontExtension: nothing without an extension; never mutates the topology it is given", async () => {
    const { withFrontExtension } = await import("./trussFrontExtension.js");
    const t = { pillars: [{ H: 10 }], beams: [{ lengthFt: 20, side: "front" }], pillarCount: 1, beamCount: 1 };
    expect(withFrontExtension(t, {}, 10)).toBe(t);
    const out = withFrontExtension(t, { trussFrontExt: 5 }, 10);
    expect(out.pillars).toHaveLength(3);
    expect(t.pillars).toHaveLength(1);
    expect(out.extRft).toBe(30);
    expect(withFrontExtension(null, { trussFrontExt: 5 }, 10)).toBe(null);
  });
  it("IMS truss allocation (Structure Planning) and batta reservation add it too", async () => {
    const { readFileSync } = await import("node:fs");
    const te = readFileSync(new URL("../ims/trussEngine.js", import.meta.url), "utf8");
    const be = readFileSync(new URL("../ims/battaEngine.js", import.meta.url), "utf8");
    expect(te).toContain("scaleTopologyForQty(withFrontExtension(buildTopology(layer0.config, L, W, H, spanFt, backDepth, eng, matInv, mat), row, H), row.trussQty)");
    expect(be).toContain("withFrontExtension(buildTopology(layer0.config, L, W, H, spanFt, backDepth, eng, undefined, mat), row, H)");
  });
});
