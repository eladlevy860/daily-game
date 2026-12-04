import { describe, expect, it } from 'vitest';
import { SPECTRUMS, dialLive as D, type DialState } from '../../worker/games/dial/live';
import { DIAL_REVEAL_MS, dialPoints, type DialView } from '../../shared/games/dial/logic';
import { mulberry32 } from '../../shared/rng';

let now = 6_000_000;
const ctx = () => ({ now, rng: mulberry32(now) });
const ok = (r: DialState | { error: string }): DialState => {
  if ('error' in r) throw new Error(r.error);
  return r;
};
const opts = { laps: 1, clueSeconds: 60, guessSeconds: 30 };
const tunerOf = (s: DialState) => s.order[s.turn];

describe('Dial In', () => {
  it('scores by distance bands', () => {
    expect(dialPoints(50, 50)).toBe(4);
    expect(dialPoints(53, 50)).toBe(4);
    expect(dialPoints(58, 50)).toBe(3);
    expect(dialPoints(36, 50)).toBe(2);
    expect(dialPoints(70, 50)).toBe(1);
    expect(dialPoints(71, 50)).toBe(0);
    expect(dialPoints(null, 50)).toBe(0);
    expect(SPECTRUMS.length).toBeGreaterThanOrEqual(60);
  });

  it('only the Tuner sees the target; guesses stay hidden until the reveal', () => {
    let s = D.init(['a', 'b', 'c'], opts, ctx());
    const t = tunerOf(s);
    const [g1, g2] = s.players.filter((p) => p !== t);
    expect((D.view(s, t, now) as DialView).target).toBe(s.target);
    expect((D.view(s, g1, now) as DialView).target).toBeNull();
    expect(D.action(s, g1, { type: 'clue', text: 'soup' }, ctx())).toEqual({ error: 'Only the Tuner gives the clue' });
    expect(D.action(s, t, { type: 'clue', text: '70' }, ctx())).toEqual({ error: 'No numbers! Give a word or a phrase' });
    s = ok(D.action(s, t, { type: 'clue', text: 'warm soup' }, ctx()));
    expect(s.phase).toBe('guess');
    expect(D.action(s, t, { type: 'guess', value: 10 }, ctx())).toEqual({ error: "You're the Tuner this round" });
    s = ok(D.action(s, g1, { type: 'guess', value: s.target }, ctx()));
    const v2 = D.view(s, g2, now) as DialView;
    expect(v2.target).toBeNull();
    expect(v2.locked).toEqual([g1]);
    expect(v2.mine).toBeNull();
    expect(v2.last).toBeNull(); // nobody's dial position is sent before the reveal
    s = ok(D.action(s, g2, { type: 'guess', value: s.target > 50 ? s.target - 10 : s.target + 10 }, ctx()));
    expect(s.phase).toBe('reveal');
    const r = s.history[0];
    expect(r.points[g1]).toBe(4);
    expect(r.points[g2]).toBe(2);
    expect(r.points[t]).toBe(3); // average of 4 and 2
    expect((D.view(s, g2, now) as DialView).target).toBe(s.target);
  });

  it('a missing clue skips the round with no points; every player tunes once per lap', () => {
    let s = D.init(['a', 'b', 'c'], opts, ctx());
    const tuners: string[] = [];
    while (s.phase !== 'done') {
      if (s.phase === 'clue') tuners.push(tunerOf(s));
      now = D.nextWake(s)!;
      s = D.tick(s, ctx());
    }
    expect(tuners.sort()).toEqual(['a', 'b', 'c']);
    expect(s.history.every((r) => r.clue == null && Object.values(r.points).every((p) => p === 0))).toBe(true);
    expect(D.outcome(s)!.placements).toEqual([['a', 'b', 'c']]);
  });

  it('two laps = two turns each; the Tuner leaving skips their round; <2 players ends', () => {
    let s = D.init(['a', 'b', 'c'], { ...opts, laps: 2 }, ctx());
    expect(s.order).toHaveLength(6);
    const t = tunerOf(s);
    s = D.removePlayer(s, t, ctx());
    expect(s.phase).toBe('clue');
    expect(tunerOf(s)).not.toBe(t);
    const t2 = tunerOf(s);
    s = ok(D.action(s, t2, { type: 'clue', text: 'meh' }, ctx()));
    const other = s.players.find((p) => p !== t && p !== t2)!;
    s = D.removePlayer(s, other, ctx());
    expect(s.phase).toBe('done');
    expect(D.outcome(s)).not.toBeNull();
  });

  it('a guesser timing out scores 0 and the reveal moves on', () => {
    let s = D.init(['a', 'b'], opts, ctx());
    s = ok(D.action(s, tunerOf(s), { type: 'clue', text: 'lukewarm' }, ctx()));
    now = s.endsAt;
    s = D.tick(s, ctx());
    expect(s.phase).toBe('reveal');
    expect(Object.values(s.history[0].points)).toEqual([0, 0]);
    expect(s.endsAt).toBe(now + DIAL_REVEAL_MS);
  });
});
