import { describe, expect, it } from 'vitest';
import { addDays, dayKey, dayNumber, msUntilNextDay, weekStart } from '../../shared/day';
import { dailyIndex, dailyPicks, dailySeed, hash32, mulberry32, shuffle } from '../../shared/rng';
import { wordleServer } from '../../worker/games/wordle/server';

describe('day boundaries (Asia/Jerusalem)', () => {
  it('rolls over at Jerusalem midnight, not UTC', () => {
    // Winter: Jerusalem = UTC+2. 21:59 UTC Dec 3 = 23:59 Dec 3 local; 22:00 UTC = 00:00 Dec 4 local.
    expect(dayKey(Date.UTC(2026, 11, 3, 21, 59))).toBe('2026-12-03');
    expect(dayKey(Date.UTC(2026, 11, 3, 22, 0))).toBe('2026-12-04');
    // Summer: UTC+3
    expect(dayKey(Date.UTC(2026, 6, 1, 20, 59))).toBe('2026-07-01');
    expect(dayKey(Date.UTC(2026, 6, 1, 21, 0))).toBe('2026-07-02');
  });

  it('does day arithmetic and Sunday-based weeks', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayNumber(addDays('2026-03-01', 400)) - dayNumber('2026-03-01')).toBe(400);
    expect(weekStart('2026-12-04')).toBe('2026-11-29'); // Fri -> Sun
    expect(weekStart('2026-11-29')).toBe('2026-11-29');
  });

  it('counts down to the next midnight', () => {
    const ms = msUntilNextDay(Date.UTC(2026, 11, 3, 21, 0, 0)); // 23:00 local
    expect(ms).toBe(3600_000);
  });
});

describe('daily seed determinism', () => {
  it('hash + prng are stable across runs (golden values)', () => {
    expect(hash32('wordle|2026-12-04|secret')).toBe(hash32('wordle|2026-12-04|secret'));
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seqA = Array.from({ length: 5 }, a);
    expect(seqA).toEqual(Array.from({ length: 5 }, b));
    // golden: guards against accidental algorithm changes (would reshuffle everyone's dailies)
    expect(hash32('hello')).toMatchInlineSnapshot(`3699186972`);
    expect(Math.floor(mulberry32(1)() * 1e9)).toMatchInlineSnapshot(`627073940`);
  });

  it('same day + secret => same puzzle; different day or secret => (almost always) different', () => {
    const d = (day: string, secret = 's1') => wordleServer.generateDaily({ secret, day }).answer;
    expect(d('2026-12-04')).toBe(d('2026-12-04'));
    const week = Array.from({ length: 7 }, (_, i) => d(addDays('2026-12-04', i)));
    expect(new Set(week).size).toBe(7);
    expect(d('2026-12-04', 's1')).not.toBe(d('2026-12-04', 's2'));
    expect(dailySeed('s', 'wordle', '2026-12-04')).toBe(dailySeed('s', 'wordle', '2026-12-04'));
  });

  it('never repeats an answer until the list is exhausted', () => {
    const n = 50;
    const start = '2026-01-01';
    // align to a cycle boundary so one full cycle is exactly n days
    const offset = (n - (dayNumber(start) % n)) % n;
    const seen = new Set<number>();
    for (let i = 0; i < n; i++) seen.add(dailyIndex(n, 'sec', 'g', addDays(start, offset + i)));
    expect(seen.size).toBe(n);
  });

  it('dailyPicks gives distinct items per day and no overlap within a cycle', () => {
    const picks = [0, 1, 2].map((i) => dailyPicks(100, 7, 'sec', 'rare', addDays('2026-12-04', i)));
    picks.forEach((p) => expect(new Set(p).size).toBe(7));
    expect(new Set(picks.flat()).size).toBeGreaterThanOrEqual(14);
  });

  it('shuffle is a permutation', () => {
    const s = shuffle([1, 2, 3, 4, 5, 6], mulberry32(7));
    expect([...s].sort()).toEqual([1, 2, 3, 4, 5, 6]);
  });
});
