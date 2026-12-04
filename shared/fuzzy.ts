// Forgiving answer matching for typed answers (Pass the Puffer, Rare Answers, Mind Meld...).
// normalize → exact/alias match → singular/plural → small typo tolerance (Damerau-Levenshtein).

export function normalize(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // accents
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(the|a|an) /, '')
    .replace(/\s+/g, ' ');
}

/** Very small English singulariser, applied per word: "cherries" → "cherry", "boxes" → "box". */
export function singular(word: string): string {
  return word
    .split(' ')
    .map((w) => {
      if (w.length <= 3) return w;
      if (w.endsWith('ies') && w.length > 4) return `${w.slice(0, -3)}y`;
      if (/(ches|shes|sses|xes|zes|oes)$/.test(w)) return w.slice(0, -2);
      if (w.endsWith('s') && !/(ss|us)$/.test(w)) return w.slice(0, -1);
      return w;
    })
    .join(' ');
}

/** Comparable key: normalized, singular, spaces removed ("ice-cream" == "icecream" == "ice creams"). */
export function answerKey(input: string): string {
  return singular(normalize(input)).replace(/ /g, '');
}

/** Plain + singular keys (the singulariser is naive, so we keep both: "kiwis"/"kiwi", "basis"). */
export function answerKeys(input: string): string[] {
  const n = normalize(input);
  return [...new Set([n.replace(/ /g, ''), singular(n).replace(/ /g, '')])].filter(Boolean);
}

/** Optimal string alignment distance (Damerau-Levenshtein with adjacent transpositions). */
export function editDistance(a: string, b: string, max = Infinity): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  const prev2 = new Array(b.length + 1).fill(0);
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, prev2[j - 2] + 1);
      cur[j] = v;
      rowMin = Math.min(rowMin, v);
    }
    if (rowMin > max) return max + 1;
    for (let j = 0; j <= b.length; j++) prev2[j] = prev[j];
    prev = cur;
  }
  return prev[b.length];
}

/** Typos allowed for a key of this length. */
export function tolerance(len: number): number {
  return len <= 4 ? 0 : len <= 8 ? 1 : 2;
}

/**
 * An answer list entry. In JSON data files aliases are written with "|":
 *   "usa|united states|america" → canonical "usa", aliases ["united states", "america"]
 */
export interface AnswerEntry {
  canonical: string;
  keys: string[];
}

export function parseEntry(raw: string): AnswerEntry {
  const names = raw.split('|').map((s) => s.trim()).filter(Boolean);
  return { canonical: names[0], keys: [...new Set(names.flatMap(answerKeys))] };
}

export function buildIndex(raw: readonly string[]): AnswerEntry[] {
  return raw.map(parseEntry);
}

/** Best matching entry for a typed answer, or -1. Exact key matches win over typo matches. */
export function findAnswer(input: string, entries: readonly AnswerEntry[]): number {
  const ks = answerKeys(input);
  if (ks.length === 0) return -1;
  for (let i = 0; i < entries.length; i++) if (ks.some((k) => entries[i].keys.includes(k))) return i;
  const k = answerKey(input);
  const tol = tolerance(k.length);
  if (tol === 0) return -1;
  let best = -1;
  let bestD = tol + 1;
  for (let i = 0; i < entries.length; i++)
    for (const key of entries[i].keys) {
      if (Math.min(key.length, k.length) <= 4) continue;
      const d = editDistance(k, key, tol);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
  return best;
}

/** Do two free-typed answers mean the same thing? (used for "no repeats" and group matching) */
export function sameAnswer(a: string, b: string): boolean {
  const ka = answerKey(a);
  const kb = answerKey(b);
  if (!ka || !kb) return false;
  const kbs = answerKeys(b);
  if (answerKeys(a).some((k) => kbs.includes(k))) return true;
  const tol = Math.min(tolerance(ka.length), tolerance(kb.length));
  return tol > 0 && editDistance(ka, kb, tol) <= tol;
}
