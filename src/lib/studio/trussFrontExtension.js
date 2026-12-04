// ═══ Truss FRONT EXTENSION as real structure ═══
// Build's "Front ext (ft/side)" (zc.trussFrontExt, height zc.trussFrontExtH, else the truss height): a Single-U wing on
// each front side = 1 NEW pillar + 1 beam per side (the box's corner pillar is shared). Priced and draped already
// (pricing.js trussRowCost / calcZoneFabric); owner report 2026-12-04: it never reached IMS Planning - the pull list,
// the truss stock allocation, batta. ONE place adds it to a topology, so every engine that builds one agrees.
// Pieces are tagged `ext` (beams on side "ext"): fabric math leaves them out (it adds the extension's own drape) and
// the truss drawing, which draws by side, does not draw them.
export function withFrontExtension(topology, row, trussH) {
  if (!topology) return topology;
  const extLen = Number(row?.trussFrontExt) || 0;
  if (!(extLen > 0)) return topology;
  const extH = Number(row?.trussFrontExtH) || Number(trussH) || 0;
  return {
    ...topology,
    pillars: [...(topology.pillars || []), { id: "ext-left", H: extH, ext: true }, { id: "ext-right", H: extH, ext: true }],
    beams: [...(topology.beams || []), { id: "ext-left", side: "ext", lengthFt: extLen, ext: true }, { id: "ext-right", side: "ext", lengthFt: extLen, ext: true }],
    pillarCount: (topology.pillarCount || 0) + 2,
    beamCount: (topology.beamCount || 0) + 2,
    extRft: 2 * extLen + 2 * extH,
  };
}
