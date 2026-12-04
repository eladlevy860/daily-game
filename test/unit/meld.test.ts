import { describe, expect, it } from 'vitest';
import { meldServer as M, meldDailyIds, type MeldState } from '../../worker/games/meld/server';
import { meldLive as L, type MeldLiveState } from '../../worker/games/meld/live';
import { dailyPromptIds } from '../../worker/games/rare/prompts';
import { dailyAvoidIds } from '../../worker/games/daily-avoid';
import { MELD_PROMPTS_PER_DAY, meldGroups, meldMatch, type MeldSummary } from '../../shared/games/meld/logic';
import { PROMPTS_PER_GAME } from '../../shared/games/rare/logic';
import { mulberry32 } from '../../shared/rng';

const SECRET = 'test-secret';
const DAY = '2026-12-04';

describe('Mind Meld matching', () => {
  it('matches list answers canonically and free answers fuzzily', () => {
    expect(meldMatch({ text: 'kiwifruit', canonical: 'kiwi' }, { text: 'Kiwis', canonical: 'kiwi' })).toBe(true);
    expect(meldMatch({ text: 'apple', canonical: 'apple' }, { text: 'banana', canonical: 'banana' })).toBe(false);
    expect(meldMatch({ text: 'Grandmas pie', canonical: null }, { text: 'grandma’s pies', canonical: null })).toBe(true);
    expect(meldMatch({ text: '', canonical: null }, { text: '', canonical: null })).toBe(false);
  });

  it('groups transitively; each player gets the OTHER ids in their group', () => {
    const g = meldGroups([
      { id: 'a', text: 'apple', canonical: 'apple' },
      { id: 'b', text: 'apples', canonical: 'apple' },
      { id: 'c', text: 'apple', canonical: 'apple' },
      { id: 'd', text: 'pear', canonical: 'pear' },
      { id: 'e', text: '', canonical: null },
    ]);
    expect(g.a.sort()).toEqual(['b', 'c']);
    expect(g.d).toEqual([]);
    expect(g.e).toEqual([]);
  });
});

describe('Mind Meld daily', () => {
  it('is deterministic and never reuses today’s Rare Answers prompts', () => {
    for (const day of ['2026-12-04', '2026-12-05', '2027-01-01', '2027-03-15']) {
      const ids = meldDailyIds(SECRET, day);
      expect(ids).toHaveLength(MELD_PROMPTS_PER_DAY);
      expect(new Set(ids).size).toBe(MELD_PROMPTS_PER_DAY);
      expect(ids).toEqual(meldDailyIds(SECRET, day));
      const rare = dailyPromptIds(SECRET, day, PROMPTS_PER_GAME);
      expect(ids.some((id) => rare.includes(id))).toBe(false);
      expect(dailyAvoidIds(SECRET, day)).toEqual(expect.arrayContaining([...ids, ...rare]));
    }
  });

  it('accepts any non-empty answer, canonicalises list answers, and progress has no text', () => {
    const p = M.generateDaily({ secret: SECRET, day: DAY });
    let s: MeldState = M.initState(p);
    expect(M.move(p, s, { type: 'answer', text: '   ' }, { now: 0 })).toEqual({ error: 'Type something!' });
    for (let i = 0; i < MELD_PROMPTS_PER_DAY; i++) {
      const r = M.move(p, s, { type: 'answer', text: `zzanswer${i}` }, { now: 0 });
      if ('error' in r) throw new Error(r.error);
      s = r.state;
      expect(JSON.stringify(M.progress(s))).not.toContain('zzanswer');
    }
    expect(M.isDone(s)).toBe(true);
    expect(M.view(p, s, { now: 0 }).crowd).toHaveLength(MELD_PROMPTS_PER_DAY);
    expect(M.result(p, s)).toMatchObject({ qualified: true, display: '0 matches' });
  });

  it('groupAdjust scores 1 per friend with the same answer (idempotent)', () => {
    const ids = meldDailyIds(SECRET, DAY);
    const mk = (texts: string[]): MeldSummary => ({
      prompts: [],
      total: 0,
      answers: texts.map((text, i) => ({ promptId: ids[i], text, canonical: null, matchedWith: [] })),
    });
    const out = M.groupAdjust!([
      { profileId: 'a', summary: mk(['dog', 'red', 'x1']) },
      { profileId: 'b', summary: mk(['dogs', 'red', 'x2']) },
      { profileId: 'c', summary: mk(['dog', 'blue', 'x3']) },
    ]);
    expect(out.a.display).toBe('3 matches'); // dog×2 + red×1
    expect(out.b.display).toBe('3 matches');
    expect(out.c.display).toBe('2 matches');
    expect(out.a.sortKey[0]).toBeLessThan(out.c.sortKey[0]);
    const again = M.groupAdjust!(Object.entries(out).map(([profileId, r]) => ({ profileId, summary: r.summary })));
    expect(again.a.display).toBe('3 matches');
    expect((again.c.summary as MeldSummary).answers[0].matchedWith.sort()).toEqual(['a', 'b']);
  });
});

describe('Mind Meld live', () => {
  let now = 7_000_000;
  const ctx = () => ({ now, rng: mulberry32(now) });
  const ok = (r: MeldLiveState | { error: string }) => {
    if ('error' in r) throw new Error(r.error);
    return r;
  };

  it('hides answers until everyone locks in, then scores matches and flags a full meld', () => {
    const avoid = dailyAvoidIds(SECRET, DAY);
    let s = L.init(['a', 'b', 'c'], { prompts: 3, seconds: 20 }, { ...ctx(), avoid });
    expect(s.promptIds.some((id) => avoid.includes(id))).toBe(false);
    s = ok(L.action(s, 'a', { type: 'answer', text: 'secretthing' }, ctx()));
    expect(JSON.stringify(L.view(s, 'b', now))).not.toContain('secretthing');
    expect((L.view(s, 'a', now) as any).mine).toBe('secretthing');
    s = ok(L.action(s, 'b', { type: 'answer', text: 'secretthings' }, ctx()));
    s = ok(L.action(s, 'c', { type: 'answer', text: 'other' }, ctx()));
    expect(s.phase).toBe('reveal');
    expect(s.totals).toEqual({ a: 1, b: 1, c: 0 });
    expect(s.history[0].fullMeld).toBe(false);

    now = s.endsAt;
    s = L.tick(s, ctx());
    expect(s.phase).toBe('answering');
    for (const p of ['a', 'b', 'c']) s = ok(L.action(s, p, { type: 'answer', text: 'same' }, ctx()));
    expect(s.history[1].fullMeld).toBe(true);
    expect(s.totals).toEqual({ a: 3, b: 3, c: 2 });
  });

  it('a timeout scores silent players 0; leaving players are dropped; outcome ranks by matches', () => {
    let s = L.init(['a', 'b', 'c'], { prompts: 3, seconds: 20 }, ctx());
    s = ok(L.action(s, 'a', { type: 'answer', text: 'cat' }, ctx()));
    s = ok(L.action(s, 'b', { type: 'answer', text: 'cat' }, ctx()));
    now = s.endsAt;
    s = L.tick(s, ctx());
    expect(s.phase).toBe('reveal');
    expect(s.history[0].answers.c).toMatchObject({ text: '', points: 0 });
    s = L.removePlayer(s, 'c', ctx());
    while (s.phase !== 'done') {
      now = L.nextWake(s)!;
      s = L.tick(s, ctx());
    }
    const o = L.outcome(s)!;
    expect(o.placements).toEqual([['a', 'b'], ['c']]);
    expect(o.display.a).toBe('1 match');
  });
});
