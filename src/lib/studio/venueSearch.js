// Venue picker search (Studio → Event Info). Forgiving on purpose: a salesperson types "taj viv", "vivanta taj", "tivoli omnia"
// or "eavra" (a typo) and expects the venue, not an empty list.
//
//  - case, accents and punctuation are ignored ("Pushpanjali." finds "pushpanjali")
//  - every typed word has to match, in any order: a whole word, the start of a word, or any part of one
//  - a word of 4+ letters with ONE letter wrong, missing, extra or two letters swapped still matches ("eavra" -> Evara)
//  - the group a venue sits under ("Ambria Mehrauli", "Empanelled") counts too, a little less than the name itself
//  - best matches first: whole words, then word starts, then the rest; ties keep the list's own order

const norm = (s) => String(s ?? "")
  .normalize("NFD").replace(/[̀-ͯ]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9ऀ-ॿ]+/g, " ")
  .trim();

const words = (s) => norm(s).split(" ").filter(Boolean);

// true when a and b differ by at most one inserted, removed or changed letter, or two letters side by side swapped
function withinOne(a, b) {
  if (a === b) return true;
  const la = a.length, lb = b.length;
  if (Math.abs(la - lb) > 1) return false;
  if (la === lb) {
    const d = [];
    for (let k = 0; k < la && d.length < 3; k++) if (a[k] !== b[k]) d.push(k);
    if (d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]) return true;
  }
  let i = 0, j = 0, edits = 0;
  while (i < la && j < lb) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (la > lb) i++; else if (lb > la) j++; else { i++; j++; }
  }
  return edits + (la - i) + (lb - j) <= 1;
}

// how well one typed word matches one name's words: 0 best ... 3 typo, null = no match
function tokenScore(tok, nameWords) {
  let best = null;
  const take = (n) => { if (best === null || n < best) best = n; };
  for (const w of nameWords) {
    if (w === tok) return 0;
    if (w.startsWith(tok)) take(1);
    else if (w.includes(tok)) take(2);
    else if (tok.length >= 4 && (withinOne(tok, w) || withinOne(tok, w.slice(0, tok.length)))) take(3);
  }
  return best;
}

/**
 * @param {string} query what was typed
 * @param {{ value: string, label: string, group?: string }[]} options
 * @returns the matching options, best first (all of them, in order, when nothing is typed)
 */
export function searchVenues(query, options) {
  const list = Array.isArray(options) ? options : [];
  const toks = words(query);
  if (!toks.length) return list;
  const out = [];
  list.forEach((o, idx) => {
    const nameWords = words(o.label || o.value);
    const groupWords = words(o.group || "");
    let total = 0;
    for (const t of toks) {
      const inName = tokenScore(t, nameWords);
      const inGroup = groupWords.length ? tokenScore(t, groupWords) : null;
      const s = inName !== null ? inName : inGroup !== null ? inGroup + 2 : null;
      if (s === null) return;
      total += s;
    }
    if (norm(o.label || o.value).startsWith(norm(query))) total -= 1; // typed from the start of the name
    out.push({ o, total, idx });
  });
  return out.sort((a, b) => a.total - b.total || a.idx - b.idx).map((x) => x.o);
}

// the venue a typed name already is (same letters, any case or punctuation), so "add new" never makes a twin
export function sameVenueName(name, options) {
  const n = norm(name);
  if (!n) return null;
  return (Array.isArray(options) ? options : []).find((o) => norm(o.label || o.value) === n) || null;
}
