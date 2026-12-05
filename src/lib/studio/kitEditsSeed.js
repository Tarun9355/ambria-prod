// Kit swaps Deal Check's generate has just read out of Build (el.kitOverrides) for THIS client, on top of whatever kit edits the
// reconcile of the sold deal's stock would otherwise read.
//
// Why: runDealCheckGenerate seeds Build's swaps into Deal Check's in-memory dcKitEdits (setDcKitEdits) and, in the same breath,
// reconciles the deal's blocks. That reconcile reads kit edits from a committed mirror (dcStateRef - the render has not happened
// yet) or from the client row (fetchKitEdits - never held the swaps, they live in memory until Deal Check autosaves). So the
// first run counted every kit with its PLAIN default parts, the next run (one second later, seeded state committed) with the
// swapped ones, and the sold-deal change log read it as "Removed Cushion Pista Green / Added Cushion Ivory" and back, every time
// the deal was opened (Praveen, eo_mx7k1g3e, 4-5 Dec 2026: three sync pairs, none of them an edit by anyone).
//
// Same precedence as the seeding itself: a card that already has a real kit edit keeps it; only a card with none takes Build's.
export function mergeSeededKitEdits(base, seeded) {
  const b = base && typeof base === "object" && !Array.isArray(base) ? base : {};
  if (!seeded || typeof seeded !== "object") return b;
  let out = b;
  Object.entries(seeded).forEach(([fnIdx, byCard]) => {
    if (!byCard || typeof byCard !== "object") return;
    Object.entries(byCard).forEach(([cardKey, comps]) => {
      if (!Array.isArray(comps) || !comps.length) return;
      if (out[fnIdx]?.[cardKey]) return; // a real edit (non-empty/non-null) wins
      if (out === b) out = { ...b };
      out[fnIdx] = { ...(out[fnIdx] || {}), [cardKey]: comps };
    });
  });
  return out;
}
