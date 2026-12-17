// Matching a venue name typed in LMS ("Ambria Exotica Aura", "Aura Lawn", "kaara", "Evara farm") to one of Studio's own venues
// ("Aura", "Kaara Farm", "Evara Farms"). Studio's Event Info used to take only an exact, case-blind match and put anything else
// under "Others" with the LMS text as a custom name (retest EI-21, 2026-12-17), so the venue's own settings (gensets, truss,
// fixed-venue stock) never applied to such a deal.

// lower case, "&" as "and", anything that isn't a letter or digit as a space, a plural "farms" as "farm"
export function venueNorm(s) {
  return String(s || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => (w.length > 3 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w))
    .join(" ");
}

// Words too common to name a venue on their own: a venue called just "Grand" must not catch "Hotel Grand Mercure".
const GENERIC = new Set(["the", "grand", "hotel", "farm", "lawn", "banquet", "resort", "palace", "club", "home", "house", "garden", "hall", "test"]);

const hasWords = (text, words) => (" " + text + " ").includes(" " + words + " ");
const meaningful = (n) => n.length >= 4 && n.split(" ").some((w) => !GENERIC.has(w));

// The one venue in `names` that `candidate` names, or null. In order:
//   1. same name once case, spacing, punctuation and a plural s are ignored ("Evara farm" = "Evara Farms");
//   2. the LMS text holds a venue's whole name as words ("Ambria Exotica Aura" holds "Aura") - the longest such name wins,
//      and two different names of that same length are a tie, so nothing is picked;
//   3. the LMS text is the start of exactly one venue's name ("kaara" → "Kaara Farm", "Roseate" → "Roseate Aerocity").
// Names that are only common words (GENERIC) or under 4 letters never match by 2 or 3.
export function matchVenueName(candidate, names) {
  const c = venueNorm(candidate);
  if (!c) return null;
  const list = (names || []).filter(Boolean).map((name) => ({ name, n: venueNorm(name) })).filter((v) => v.n);
  const exact = list.find((v) => v.n === c);
  if (exact) return exact.name;
  const inText = list.filter((v) => meaningful(v.n) && hasWords(c, v.n));
  if (inText.length) {
    const longest = Math.max(...inText.map((v) => v.n.length));
    const top = [...new Set(inText.filter((v) => v.n.length === longest).map((v) => v.n))];
    if (top.length === 1) return inText.find((v) => v.n === top[0]).name;
    return null;
  }
  if (meaningful(c)) {
    const starts = [...new Map(list.filter((v) => v.n.startsWith(c + " ")).map((v) => [v.n, v])).values()];
    if (starts.length === 1) return starts[0].name;
  }
  return null;
}
