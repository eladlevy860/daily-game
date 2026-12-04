import { describe, expect, it } from 'vitest';
import { guessServer as G, type GuessState } from '../../worker/games/guess/server';
import { guessLive as L, type GuessLiveState } from '../../worker/games/guess/live';
import { QUESTIONS, guessDailyIds, questionById } from '../../worker/games/guess/questions';
import { dailyAvoidIds } from '../../worker/games/daily-avoid';
import { GUESS_ANSWER_MS, GUESS_PER_DAY, closeness, formatNumber, guessPoints, parseGuess } from '../../shared/games/guess/logic';
import { mulberry32 } from '../../shared/rng';

const SECRET = 'test-secret';
const DAY = '2026-12-04';

describe('number parsing', () => {
  it.each([
    ['8849', '', 8849],
    ['8,849', '', 8849],
    ['8 849 m', 'm', 8849],
    ['8849m', 'm', 8849],
    ['2.5k', '', 2500],
    ['1.5 million', '', 1.5e6],
    ['3 bn', '', 3e9],
    ['2m', '', 2e6],
    ['4.3e19', '', 4.3e19],
    ['20 quadrillion', '', 2e16],
    ['about 70', '°C', 70],
    ['71%', '%', 71],
    ['0.44 km²', 'km²', 0.44],
    ['8 billion people', 'people', 8e9],
    ['1,000,000', '', 1e6],
  ])('%s (%s) → %d', (input, unit, want) => {
    expect(parseGuess(input, unit)).toBeCloseTo(want, 6);
  });

  it.each(['', 'abc', '-5', '0', '12 bananas', '1e999'])('rejects %s', (input) => {
    expect(parseGuess(input)).toBeNull();
  });

  it('formats numbers readably', () => {
    expect(formatNumber(8849)).toBe('8,849');
    expect(formatNumber(1.5e6)).toBe('1.5 million');
    expect(formatNumber(8.07e67)).toBe('8.07 × 10^67');
    expect(formatNumber(0.44)).toBe('0.44');
    expect(formatNumber(42.195)).toBe('42.2');
  });
});

describe('log-scale scoring', () => {
  it('is 100 when exact, symmetric in ratio, and 0 from 10× off', () => {
    expect(guessPoints(100, 100)).toBe(100);
    expect(guessPoints(200, 100)).toBe(guessPoints(50, 100));
    expect(guessPoints(2e6, 1e6)).toBe(guessPoints(20, 10));
    expect(guessPoints(200, 100)).toBe(49);
    expect(guessPoints(110, 100)).toBe(92);
    expect(guessPoints(1000, 100)).toBe(0);
    expect(guessPoints(1e9, 100)).toBe(0);
    expect(guessPoints(null, 100)).toBe(0);
    expect(closeness(100)).toBe('bullseye');
    expect(closeness(0)).toBe('miss');
  });
});

describe('question bank', () => {
  it('has unique ids and positive answers', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(140);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    for (const q of QUESTIONS) {
      expect(q.a, q.id).toBeGreaterThan(0);
      expect(q.q.length, q.id).toBeGreaterThan(10);
    }
  });

  it('daily picks are deterministic, distinct, differ by day and are avoided by live rooms', () => {
    const a = guessDailyIds(SECRET, DAY);
    expect(a).toEqual(guessDailyIds(SECRET, DAY));
    expect(new Set(a).size).toBe(GUESS_PER_DAY);
    expect(a).not.toEqual(guessDailyIds(SECRET, '2026-12-05'));
    expect(dailyAvoidIds(SECRET, DAY)).toEqual(expect.arrayContaining(a));
  });
});

describe('Guesstimate daily/solo engine', () => {
  const t0 = 3_000_000;
  const puzzle = G.generateDaily({ secret: SECRET, day: DAY });
  const play = (s: GuessState, move: any, now: number) => {
    const r = G.move(puzzle, s, move, { now });
    if ('error' in r) throw new Error(r.error);
    return r.state;
  };

  it('never leaks an unanswered question’s answer; reveals each once guessed', () => {
    let s = G.initState(puzzle);
    let now = t0;
    expect(G.view(puzzle, s, { now }).current).toBeNull();
    for (let i = 0; i < GUESS_PER_DAY; i++) {
      s = play(s, { type: 'serve' }, (now += 100));
      const q = questionById(s.questionIds[i]);
      const v = G.view(puzzle, s, { now });
      // the current and all future answers are absent
      for (const id of s.questionIds.slice(i)) expect(JSON.stringify(v)).not.toMatch(new RegExp(`"(answer|a)":${questionById(id).a}[,}]`));
      expect(JSON.stringify(G.progress(s))).not.toContain(String(q.a));
      s = play(s, { type: 'answer', text: String(q.a * 2) }, (now += 2000));
      expect(G.view(puzzle, s, { now }).guesses[i]).toMatchObject({ answer: q.a, points: 49, ms: 2000 });
    }
    expect(G.isDone(s)).toBe(true);
    expect(G.result(puzzle, s)).toMatchObject({ qualified: true, display: `${49 * GUESS_PER_DAY} pts` });
  });

  it('times guesses on the server: late = 0 points; bad numbers can be retried', () => {
    let s = play(G.initState(puzzle), { type: 'serve' }, t0);
    expect(G.move(puzzle, s, { type: 'answer', text: 'lots' }, { now: t0 + 1000 })).toEqual({
      error: 'Type a positive number (e.g. 1200, 3.5k, 2 million)',
    });
    expect(G.move(puzzle, s, { type: 'timeout' }, { now: t0 + 1000 })).toEqual({ error: 'Time is not up yet' });
    s = play(s, { type: 'answer', text: String(questionById(s.questionIds[0]).a) }, t0 + GUESS_ANSWER_MS + 5000);
    expect(s.guesses[0]).toMatchObject({ value: null, points: 0, text: '' });
  });
});

describe('Guesstimate live engine', () => {
  let now = 4_000_000;
  const ctx = () => ({ now, rng: mulberry32(now) });
  const ok = (r: GuessLiveState | { error: string }) => {
    if ('error' in r) throw new Error(r.error);
    return r;
  };

  it('hides the answer and others’ guesses until the reveal; crowns the closest', () => {
    const avoid = dailyAvoidIds(SECRET, DAY);
    let s = L.init(['a', 'b', 'c'], { questions: 3, seconds: 30 }, { ...ctx(), avoid });
    expect(s.questionIds.some((id) => avoid.includes(id))).toBe(false);
    const ans = questionById(s.questionIds[0]).a;
    s = ok(L.action(s, 'a', { type: 'answer', text: String(ans * 1.1) }, ctx()));
    const vb = JSON.stringify(L.view(s, 'b', now));
    expect(vb).not.toContain(String(ans * 1.1));
    expect(vb).not.toMatch(new RegExp(`"answer":${ans}[,}]`));
    s = ok(L.action(s, 'b', { type: 'answer', text: String(ans * 3) }, ctx()));
    expect(s.phase).toBe('answering');
    now = s.endsAt; // c never answers
    s = L.tick(s, ctx());
    expect(s.phase).toBe('reveal');
    expect(s.history[0]).toMatchObject({ answer: ans, closest: ['a'] });
    expect(s.totals).toEqual({ a: 92, b: 27, c: 0 });
    expect((L.view(s, 'c', now) as any).last.answer).toBe(ans);
  });

  it('nobody is crowned when every guess scores 0', () => {
    let s = L.init(['a', 'b'], { questions: 3, seconds: 30 }, ctx());
    const ans = questionById(s.questionIds[0]).a;
    s = ok(L.action(s, 'a', { type: 'answer', text: String(ans * 50) }, ctx()));
    s = ok(L.action(s, 'b', { type: 'answer', text: String(ans * 100) }, ctx()));
    expect(s.history[0].closest).toEqual([]);
  });

  it('plays to the end and ranks by points', () => {
    let s = L.init(['a', 'b'], { questions: 3, seconds: 30 }, ctx());
    while (s.phase !== 'done') {
      if (s.phase === 'answering') {
        const ans = questionById(s.questionIds[s.index]).a;
        s = ok(L.action(s, 'a', { type: 'answer', text: String(ans) }, ctx()));
        s = ok(L.action(s, 'b', { type: 'answer', text: String(ans * 2) }, ctx()));
      }
      now = L.nextWake(s)!;
      s = L.tick(s, ctx());
    }
    const o = L.outcome(s)!;
    expect(o.placements).toEqual([['a'], ['b']]);
    expect(s.history.every((r) => r.closest.length === 1 && r.closest[0] === 'a')).toBe(true);
    expect(o.display.a).toBe('300 pts');
  });
});
