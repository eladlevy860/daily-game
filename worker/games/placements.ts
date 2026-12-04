// Helpers shared by live game engines.

/** Groups of player ids by total score, best first (ties share a group). */
export function placementsByTotal(players: readonly string[], totals: Record<string, number>): string[][] {
  const byScore = new Map<number, string[]>();
  for (const p of players) byScore.set(totals[p] ?? 0, [...(byScore.get(totals[p] ?? 0) ?? []), p]);
  return [...byScore.entries()].sort((a, b) => b[0] - a[0]).map(([, ids]) => ids);
}

export const clampInt = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || d)));
