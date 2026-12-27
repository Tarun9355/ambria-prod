// Copy a build → which function type each copied function lands as (owner 2026-12-27: "usme ek check lagana ki function type
// same na ho jisme vo new copy krenge verna confusion hogi"). A copy that becomes a NEW function must not carry a type this deal
// already has, or that another copy in the same go is landing as - two "Wedding" pills on one deal is the confusion.
//
//   picks       - { [srcIdx]: { type?: string } }  what is ticked, and the type typed for it (if asked)
//   srcTypes    - { [srcIdx]: string }             each ticked function's own type in the deal it comes from
//   takenTypes  - [string]                         this deal's function types right now
//   own         - copying from this same deal: every copy is a new function and always asks for its type
//   claimedIdx  - the one pick that loads into the function open here (same type) - not a new function, never asked
//
// Returns { [srcIdx]: { ask, type, error } }: ask = show the type field; type = the type the new function gets; error = why it
// can't go yet ("" when fine). Picks are taken in source order, so the first of two same-type copies keeps its type and the
// second is asked.
export const typeKey = (t) => String(t || "").trim().toLowerCase();

export function copyPickTypes({ picks = {}, srcTypes = {}, takenTypes = [], own = false, claimedIdx = null } = {}) {
  const taken = new Set(takenTypes.map(typeKey).filter(Boolean));
  const idxs = Object.keys(picks).map(Number).sort((a, b) => a - b);
  const out = {};
  const seenSrc = new Set();
  idxs.forEach((i) => {
    if (i === claimedIdx) { out[i] = { ask: false, type: srcTypes[i] || "", error: "" }; return; }
    const src = typeKey(srcTypes[i]);
    const ask = own || !src || taken.has(src) || seenSrc.has(src);
    // why it is asked, said when nothing is picked yet: the clash itself, not just "pick one"
    const why = own || !src ? "Pick a function type" : taken.has(src) ? `This deal already has a ${String(srcTypes[i]).trim()} - pick another type` : `Another copy is already ${String(srcTypes[i]).trim()} - pick another type`;
    if (!ask) seenSrc.add(src);
    out[i] = { ask, type: ask ? String(picks[i]?.type || "").trim() : String(srcTypes[i] || "").trim(), error: "", why };
  });
  // the types the new functions will carry, to catch two copies typed the same
  const count = {};
  idxs.forEach((i) => { if (i !== claimedIdx) { const k = typeKey(out[i].type); if (k) count[k] = (count[k] || 0) + 1; } });
  idxs.forEach((i) => {
    if (i === claimedIdx) return;
    const r = out[i], k = typeKey(r.type);
    if (!k) r.error = r.why || "Pick a function type";
    else if (taken.has(k)) r.error = `This deal already has a ${r.type} - pick another type`;
    else if (count[k] > 1) r.error = `Two copies can't both be ${r.type}`;
    delete r.why;
  });
  return out;
}
