// Head-to-head placement points, fair for any group size (2–6):
//   points = 1 + (number of players you beat); tied players split the points of the places they share.
//   Players who did not qualify (failed / did not finish) get 0 and rank below everyone who did.
//   2 players: 2 / 1      6 players: 6 / 5 / 4 / 3 / 2 / 1

export interface RankInput {
  id: string;
  /** false = failed or did not finish: 0 points, ranked last */
  qualified: boolean;
  /** Lexicographic, lower is better (e.g. [guesses, elapsedMs]). */
  sortKey: number[];
}

export interface RankOutput {
  id: string;
  /** 1-based; tied players share a place. null when not qualified. */
  place: number | null;
  points: number;
}

export function compareKeys(a: number[], b: number[]): number {
  const n = Math.max(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

export function rankAndScore(entries: readonly RankInput[]): RankOutput[] {
  const n = entries.length;
  const qualified = entries.filter((e) => e.qualified).sort((a, b) => compareKeys(a.sortKey, b.sortKey));
  const out: RankOutput[] = [];
  let i = 0;
  while (i < qualified.length) {
    let j = i;
    while (j + 1 < qualified.length && compareKeys(qualified[j + 1].sortKey, qualified[i].sortKey) === 0) j++;
    // positions i..j (0-based) share; position p is worth n - p points
    let total = 0;
    for (let p = i; p <= j; p++) total += n - p;
    const pts = Math.round((total / (j - i + 1)) * 100) / 100;
    for (let p = i; p <= j; p++) out.push({ id: qualified[p].id, place: i + 1, points: pts });
    i = j + 1;
  }
  for (const e of entries) if (!e.qualified) out.push({ id: e.id, place: null, points: 0 });
  return out;
}

/** Points for a full elimination order (live games): first element = winner. Ties via groups. */
export function pointsFromPlacementGroups(groups: string[][]): RankOutput[] {
  const entries: RankInput[] = [];
  groups.forEach((g, idx) => g.forEach((id) => entries.push({ id, qualified: true, sortKey: [idx] })));
  return rankAndScore(entries);
}
