// Site -> Receiving search (owner ask 2026-12-10): one box that finds a row by anything the supervisor might type - the item's
// name, its department, the truck number or the driver, a note, or what state it is in ("short", "not loaded", "flag").
//
//  - every word typed has to match (in any order): "liza red" finds "Liza - Red", "lalu bow" finds LALU's Bow Tie lines;
//  - case, spaces and punctuation don't matter: "dl1lan", "DL 1 LAN" and "dl-1lan1814" all find truck DL1LAN1814;
//  - a few plain words for the row's state: short, not loaded / missing, loaded, flag / flagged, arrived / received, transfer.

const norm = (s) => String(s ?? "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const squash = (s) => norm(s).replace(/ /g, "");

// words for the row's state, matched like any other text
export function statusWords({ short = false, missing = false, flagged = false, arrived = false, transfer = false } = {}) {
  return [
    short ? "short" : "",
    missing ? "not loaded missing no truck" : "loaded",
    flagged ? "flag flagged issue" : "",
    arrived ? "arrived received confirmed" : "",
    transfer ? "transfer coming from another site" : "",
  ].filter(Boolean).join(" ");
}

// The query split into words; [] for an empty query (everything matches).
export function searchTerms(q) {
  const n = norm(q);
  return n ? n.split(" ") : [];
}

// Does a row with these texts match every word of the query? fields: any strings / numbers / nulls.
export function rowMatches(terms, fields) {
  if (!terms || !terms.length) return true;
  const text = norm((fields || []).filter((f) => f != null && f !== "").join(" "));
  const tight = text.replace(/ /g, "");
  // "not loaded" typed as two words should still match the phrase; each word alone is enough
  return terms.every((t) => text.includes(t) || tight.includes(squash(t)));
}

// The whole query squashed (for a truck number typed with spaces, "dl 1 lan 1814"): matches when the words alone don't
export function rowMatchesQuery(q, fields) {
  const terms = searchTerms(q);
  if (!terms.length) return true;
  if (rowMatches(terms, fields)) return true;
  const sq = squash(q);
  if (sq.length < 3) return false;
  return norm((fields || []).filter((f) => f != null && f !== "").join(" ")).replace(/ /g, "").includes(sq);
}
