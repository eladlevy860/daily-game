import { describe, expect, it } from 'vitest';
import { rareServer as R, type RareState } from '../../worker/games/rare/server';
import { rareLive as L, type RareLiveState } from '../../worker/games/rare/live';
import { PROMPTS, dailyPromptIds, matchAnswer, promptById } from '../../worker/games/rare/prompts';
import { ANSWER_MS, PROMPTS_PER_GAME, TIER_POINTS, groupScores, type RareSummary } from '../../shared/games/rare/logic';
import { mulberry32 } from '../../shared/rng';

const SECRET = 'test-secret';
const first = (id: string, tier: number) => promptById(id).answers[String(tier)]?.[0]?.split('|')[0];

describe('prompt bank', () => {
  it('every prompt is well formed and every listed answer matches itself at its own tier', () => {
    expect(PROMPTS.length).toBeGreaterThanOrEqual(100);
    for (const p of PROMPTS) {
      expect(p.answers['1']?.length, p.id).toBeGreaterThan(0);
      for (const [t, list] of Object.entries(p.answers))
        for (const raw of list)
          for (const alias of raw.split('|')) expect(matchAnswer(p, alias), `${p.id}: ${alias}`).toMatchObject({ canonical: raw.split('|')[0], tier: Number(t) });
    }
  });

  it('daily prompts are deterministic, distinct, and differ by day', () => {
    const a = dailyPromptIds(SECRET, '2026-12-04', PROMPTS_PER_GAME);
    expect(a).toEqual(dailyPromptIds(SECRET, '2026-12-04', PROMPTS_PER_GAME));
    expect(new Set(a).size).toBe(PROMPTS_PER_GAME);
    expect(a).not.toEqual(dailyPromptIds(SECRET, '2026-12-05', PROMPTS_PER_GAME));
    expect(a).not.toEqual(dailyPromptIds('other-secret', '2026-12-04', PROMPTS_PER_GAME));
  });
});

describe('group twist scoring', () => {
  it('2 players: same answer halves both, different answers both get +25%', () => {
    expect(groupScores([{ id: 'a', canonical: 'apple', tier: 1 }, { id: 'b', canonical: 'apple', tier: 1 }]).map((x) => x.points)).toEqual([5, 5]);
    const diff = groupScores([{ id: 'a', canonical: 'durian', tier: 5 }, { id: 'b', canonical: 'apple', tier: 1 }]);
    expect(diff.map((x) => [x.points, x.twist])).toEqual([[100, 'unique'], [13, 'unique']]);
  });

  it('alone (or the only valid answer) = base points; misses = 0', () => {
    expect(groupScores([{ id: 'a', canonical: 'kiwi', tier: 3 }])[0]).toMatchObject({ points: 35, twist: null });
    expect(groupScores([{ id: 'a', canonical: 'kiwi', tier: 3 }, { id: 'b', canonical: null, tier: 0 }]).map((x) => x.points)).toEqual([35, 0]);
  });

  it('6 players: a 3-way share, a pair and a unique answer', () => {
    const s = groupScores([
      { id: '1', canonical: 'apple', tier: 1 },
      { id: '2', canonical: 'apple', tier: 1 },
      { id: '3', canonical: 'apple', tier: 1 },
      { id: '4', canonical: 'mango', tier: 2 },
      { id: '5', canonical: 'mango', tier: 2 },
      { id: '6', canonical: 'salak', tier: 6 },
    ]);
    expect(s.map((x) => x.points)).toEqual([5, 5, 5, 10, 10, 150]);
    expect(s[0].sharedWith).toBe(2);
    expect(s[5].twist).toBe('unique');
    expect(TIER_POINTS[6]).toBe(120);
  });
});

describe('Rare Answers daily/solo engine', () => {
  const t0 = 5_000_000;
  const puzzle = R.generateDaily({ secret: SECRET, day: '2026-12-04' });
  const play = (s: RareState, move: any, now: number) => {
    const r = R.move(puzzle, s, move, { now });
    if ('error' in r) throw new Error(r.error);
    return r.state;
  };

  it('is deterministic per day and starts hidden', () => {
    expect(R.generateDaily({ secret: SECRET, day: '2026-12-04' })).toEqual(puzzle);
    const s = R.initState(puzzle);
    const v = R.view(puzzle, s, { now: t0 });
    expect(v.current).toBeNull(); // the prompt isn't shown (or timed) until you ask for it
    expect(v.total).toBe(PROMPTS_PER_GAME);
  });

  it('times answers on the server: late answers score 0, unknown ones can be retried', () => {
    let s = R.initState(puzzle);
    s = play(s, { type: 'serve' }, t0);
    const id = s.promptIds[0];
    expect(R.move(puzzle, s, { type: 'answer', text: 'qqq zzz' }, { now: t0 + 1000 })).toEqual({ error: 'Not on our list. Try another!' });
    expect(R.move(puzzle, s, { type: 'timeout' }, { now: t0 + 1000 })).toEqual({ error: 'Time is not up yet' });
    s = play(s, { type: 'answer', text: first(id, 2) ?? first(id, 1) }, t0 + 3000);
    expect(s.answers[0].tier).toBeGreaterThan(0);
    expect(s.answers[0].ms).toBe(3000);
    // prompt 2: answer way too late
    s = play(s, { type: 'serve' }, t0 + 10_000);
    s = play(s, { type: 'answer', text: first(s.promptIds[1], 1) }, t0 + 10_000 + ANSWER_MS + 5000);
    expect(s.answers[1]).toMatchObject({ tier: 0, points: 0, text: '' });
  });

  it('never shows the answer list before the end; progress has no answers', () => {
    let s = R.initState(puzzle);
    let now = t0;
    for (let i = 0; i < PROMPTS_PER_GAME; i++) {
      s = play(s, { type: 'serve' }, (now += 100));
      const p = promptById(s.promptIds[i]);
      const view = JSON.stringify(R.view(puzzle, s, { now }));
      for (const t of ['3', '4', '5', '6']) for (const a of p.answers[t] ?? []) expect(view).not.toContain(`"${a.split('|')[0]}"`);
      const text = first(p.id, 4) ?? first(p.id, 1)!;
      s = play(s, { type: 'answer', text }, (now += 2000));
      const prog = JSON.stringify(R.progress(s));
      expect(prog).not.toContain(text);
    }
    expect(R.isDone(s)).toBe(true);
    const v = R.view(puzzle, s, { now });
    expect(v.reveal).toHaveLength(PROMPTS_PER_GAME); // now the examples are revealed
    expect(R.progress(s)).toMatchObject({ done: PROMPTS_PER_GAME, total: PROMPTS_PER_GAME });
  });

  it('groupAdjust re-scores everyone as friends finish (shared halves, unique +25%)', () => {
    const id = puzzle.promptIds[0];
    const mk = (canonical: string | null, tier: number): RareSummary => ({
      prompts: [],
      total: TIER_POINTS[tier],
      answers: [{ promptId: id, text: canonical ?? '', canonical, tier: tier as any, ms: 1000, base: TIER_POINTS[tier], points: TIER_POINTS[tier], twist: null, sharedWith: 0 }],
    });
    const out = R.groupAdjust!([
      { profileId: 'a', summary: mk('apple', 1) },
      { profileId: 'b', summary: mk('apple', 1) },
      { profileId: 'c', summary: mk('salak', 6) },
    ]);
    expect(out.a.display).toBe('5 pts');
    expect(out.c.display).toBe('150 pts');
    expect(out.c.sortKey[0]).toBeLessThan(out.a.sortKey[0]); // lower is better
    // idempotent: re-adjusting the adjusted summaries gives the same result
    const again = R.groupAdjust!(Object.entries(out).map(([profileId, r]) => ({ profileId, summary: r.summary })));
    expect(again.c.display).toBe('150 pts');
  });
});

describe('Rare Answers live engine', () => {
  let now = 9_000_000;
  const ctx = () => ({ now, rng: mulberry32(now) });
  const ok = (r: RareLiveState | { error: string }) => {
    if ('error' in r) throw new Error(r.error);
    return r;
  };

  it('hides answers until everyone locks in, then reveals with the twist; avoids daily prompts', () => {
    const avoid = dailyPromptIds(SECRET, '2026-12-04', PROMPTS_PER_GAME);
    let s = L.init(['a', 'b', 'c'], { prompts: 3, seconds: 20 }, { ...ctx(), avoid });
    expect(s.promptIds.some((id) => avoid.includes(id))).toBe(false);
    const id = s.promptIds[0];
    const common = first(id, 1)!;
    s = ok(L.action(s, 'a', { type: 'answer', text: common }, ctx()));
    expect(L.action(s, 'a', { type: 'answer', text: common }, ctx())).toEqual({ error: 'You already locked in' });
    const vb = L.view(s, 'b', now) as any;
    expect(vb.locked).toEqual(['a']);
    expect(JSON.stringify(vb)).not.toContain(common);
    expect((L.view(s, 'a', now) as any).mine.text).toBe(common);
    s = ok(L.action(s, 'b', { type: 'answer', text: common }, ctx()));
    s = ok(L.action(s, 'c', { type: 'answer', text: first(id, 6) ?? first(id, 5)! }, ctx()));
    expect(s.phase).toBe('reveal');
    const round = s.history[0];
    expect(round.answers.a.twist).toBe('shared');
    expect(round.answers.c.twist).toBe('unique');
    expect(s.totals.c).toBeGreaterThan(s.totals.a);
  });

  it('runs on timers to the end and ranks by total', () => {
    let s = L.init(['a', 'b'], { prompts: 3, seconds: 10 }, ctx());
    for (let i = 0; i < 20 && s.phase !== 'done'; i++) {
      if (s.phase === 'answering' && s.index === 0) s = ok(L.action(s, 'a', { type: 'answer', text: first(s.promptIds[0], 1)! }, ctx()));
      now = L.nextWake(s)!;
      s = L.tick(s, ctx());
    }
    expect(s.phase).toBe('done');
    expect(s.history).toHaveLength(3);
    expect(L.outcome(s)!.placements[0]).toEqual(['a']);
  });
});
