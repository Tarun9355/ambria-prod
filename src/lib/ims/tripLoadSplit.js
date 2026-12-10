// One box per item on a truck trip (owner ask 2026-12-10: "extra ka box hata do, jitna type karein utna bhejo, extra niche likho").
// What is typed goes on the trip: up to what the item still needs (maxHere - across every trip of every truck) is its normal load,
// anything above that its extra (overload). A retired row (grandfathered platform sqft, or a piece size dropped from the plan) can
// only ever go down and never carries extra.
//
// typed: the box's value ("" = cleared). Returns { normal, extra } as the trip stores them: "" for nothing.

const r2 = (n) => Math.round(n * 100) / 100;

export function splitTripLoad(typed, maxHere, retired = false) {
  if (typed === "" || typed == null) return { normal: "", extra: "" };
  const n = Number(typed);
  const v = Number.isFinite(n) ? Math.max(0, n) : 0;
  const cap = Math.max(0, Number(maxHere) || 0);
  const normal = r2(Math.min(cap, v));
  const extra = retired ? 0 : r2(v - normal);
  return { normal: normal > 0 ? normal : "", extra: extra > 0 ? extra : "" };
}

// What the box shows: the trip's normal load plus its extra (a retired row: just its load).
export function tripLoadShown(onThis, extraHere, retired = false) {
  const t = r2((Number(onThis) || 0) + (retired ? 0 : Number(extraHere) || 0));
  return t > 0 ? t : "";
}
