import { describe, expect, it } from 'vitest';
import { pointsFromPlacementGroups, rankAndScore } from '../../shared/scoring';

const pts = (out: ReturnType<typeof rankAndScore>) => Object.fromEntries(out.map((o) => [o.id, o.points]));
const places = (out: ReturnType<typeof rankAndScore>) => Object.fromEntries(out.map((o) => [o.id, o.place]));

describe('head-to-head scoring', () => {
  it('2 players: winner 2, loser 1', () => {
    const out = rankAndScore([
      { id: 'a', qualified: true, sortKey: [4, 60_000] },
      { id: 'b', qualified: true, sortKey: [3, 90_000] },
    ]);
    expect(pts(out)).toEqual({ b: 2, a: 1 });
    expect(places(out)).toEqual({ b: 1, a: 2 });
  });

  it('2 players: a failure scores 0, the solver still gets 2', () => {
    const out = rankAndScore([
      { id: 'a', qualified: false, sortKey: [7, 1] },
      { id: 'b', qualified: true, sortKey: [6, 1] },
    ]);
    expect(pts(out)).toEqual({ b: 2, a: 0 });
    expect(places(out)).toEqual({ b: 1, a: null });
  });

  it('6 players: 6/5/4/3/2/1, time breaks guess ties', () => {
    const out = rankAndScore([
      { id: 'a', qualified: true, sortKey: [3, 50_000] },
      { id: 'b', qualified: true, sortKey: [3, 40_000] },
      { id: 'c', qualified: true, sortKey: [4, 10_000] },
      { id: 'd', qualified: true, sortKey: [5, 10_000] },
      { id: 'e', qualified: true, sortKey: [6, 10_000] },
      { id: 'f', qualified: true, sortKey: [6, 20_000] },
    ]);
    expect(pts(out)).toEqual({ b: 6, a: 5, c: 4, d: 3, e: 2, f: 1 });
  });

  it('6 players with exact ties and failures: ties split, failures get 0', () => {
    const out = rankAndScore([
      { id: 'a', qualified: true, sortKey: [3] },
      { id: 'b', qualified: true, sortKey: [3] },
      { id: 'c', qualified: true, sortKey: [4] },
      { id: 'd', qualified: true, sortKey: [5] },
      { id: 'e', qualified: false, sortKey: [7] },
      { id: 'f', qualified: false, sortKey: [7] },
    ]);
    expect(pts(out)).toEqual({ a: 5.5, b: 5.5, c: 4, d: 3, e: 0, f: 0 });
    expect(places(out)).toEqual({ a: 1, b: 1, c: 3, d: 4, e: null, f: null });
    // total points are conserved for qualified players
    expect(out.reduce((s, o) => s + o.points, 0)).toBe(6 + 5 + 4 + 3);
  });

  it('live elimination groups (winner first)', () => {
    const out = pointsFromPlacementGroups([['w'], ['x'], ['y', 'z']]);
    expect(pts(out)).toEqual({ w: 4, x: 3, y: 1.5, z: 1.5 });
  });
});
