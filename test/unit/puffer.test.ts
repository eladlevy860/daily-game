import { describe, expect, it } from 'vitest';
import { pufferServer as P, turnMs, type PufferState } from '../../worker/games/puffer/server';
import { promptById } from '../../worker/games/rare/prompts';
import { mulberry32 } from '../../shared/rng';
import { COUNTDOWN_MS, METER_MAX, POP_MS, SPEEDS } from '../../shared/games/puffer/logic';

let now = 1_000_000;
const ctx = () => ({ now, rng: mulberry32(now) });
const ok = (r: PufferState | { error: string }): PufferState => {
  if ('error' in r) throw new Error(r.error);
  return r;
};
/** advance time, running every engine wake-up that falls due */
function advance(s: PufferState, ms: number): PufferState {
  const end = now + ms;
  for (let i = 0; i < 1000; i++) {
    const w = P.nextWake(s);
    if (w == null || w > end) break;
    now = Math.max(now, w);
    s = P.tick(s, ctx());
  }
  now = end;
  return s;
}
/** an unused answer of the given tier for the current prompt */
function answerOf(s: PufferState, tier: number): string {
  const p = promptById(s.promptId);
  const used = new Set(s.said.map((x) => x.canonical));
  for (let t = tier; t >= 1; t--) {
    const a = (p.answers[String(t)] ?? []).map((x) => x.split('|')[0]).find((x) => !used.has(x));
    if (a) return a;
  }
  throw new Error('no answer left');
}
const start = (players: string[], lives = 3) => advance(P.init(players, { lives, speed: 'normal' }, ctx()), COUNTDOWN_MS);

describe('Pass the Puffer', () => {
  it('starts with a countdown, then the holder gets a visible fuse', () => {
    let s = P.init(['a', 'b', 'c'], { lives: 3, speed: 'normal' }, ctx());
    expect(s.phase).toBe('countdown');
    s = advance(s, COUNTDOWN_MS);
    expect(s.phase).toBe('playing');
    expect(s.turnEndsAt - s.turnStartedAt).toBe(SPEEDS.normal.start);
  });

  it('rejects wrong turns, unknown answers and repeats; valid answers pass it on with a shorter fuse', () => {
    let s = start(['a', 'b', 'c']);
    const h = s.holder;
    const other = ['a', 'b', 'c'].find((p) => p !== h)!;
    expect(P.action(s, other, { type: 'answer', text: answerOf(s, 1) }, ctx())).toEqual({ error: "It's not your turn" });
    expect(P.action(s, h, { type: 'answer', text: 'zzqqxx not a thing' }, ctx())).toEqual({ error: 'Not on our list!' });
    const first = answerOf(s, 1);
    s = ok(P.action(s, h, { type: 'answer', text: first.toUpperCase() + 's' }, ctx())); // case + plural forgiven
    expect(s.holder).not.toBe(h);
    expect(s.said).toHaveLength(1);
    expect(s.turnEndsAt - s.turnStartedAt).toBe(turnMs('normal', 1));
    expect(turnMs('normal', 1)).toBeLessThan(turnMs('normal', 0));
    expect(P.action(s, s.holder, { type: 'answer', text: first }, ctx())).toMatchObject({ error: expect.stringMatching(/already said/) });
  });

  it('pops on the holder when the fuse runs out: a life lost, new prompt after the pause', () => {
    let s = start(['a', 'b', 'c']);
    const h = s.holder;
    const prompt = s.promptId;
    s = advance(s, SPEEDS.normal.start + 2000);
    expect(s.phase).toBe('popped');
    expect(s.lives[h]).toBe(2);
    expect(s.events.some((e) => e.type === 'pop' && e.who === h)).toBe(true);
    // rare answers nobody said are revealed at the pop
    expect(s.popped?.missed.length).toBeGreaterThan(0);
    s = advance(s, POP_MS + COUNTDOWN_MS);
    expect(s.phase).toBe('playing');
    expect(s.promptId).not.toBe(prompt);
    expect(s.holder).not.toBe(h);
  });

  it('rare answers fill the meter; a full meter is an extra life', () => {
    let s = start(['a', 'b'], 2);
    let gained = false;
    for (let i = 0; i < 8 && !gained; i++) {
      s = ok(P.action(s, s.holder, { type: 'answer', text: answerOf(s, 6) }, ctx()));
      gained = s.events.some((e) => e.type === 'life');
    }
    expect(gained).toBe(true);
    const who = s.events.find((e) => e.type === 'life')!.who!;
    expect(s.lives[who]).toBe(3);
    expect(s.meter[who]).toBeLessThan(METER_MAX);
    expect(s.score[who]).toBeGreaterThan(0);
  });

  it('last player standing wins; placements follow elimination order', () => {
    let s = start(['a', 'b', 'c'], 1);
    const first = s.holder;
    s = advance(s, SPEEDS.normal.start + 2000); // first holder is out
    expect(s.out).toEqual([first]);
    s = advance(s, POP_MS + COUNTDOWN_MS);
    const second = s.holder;
    s = advance(s, SPEEDS.normal.start + 2000);
    expect(s.phase).toBe('done');
    const o = P.outcome(s)!;
    const winner = ['a', 'b', 'c'].find((p) => p !== first && p !== second)!;
    expect(o.placements).toEqual([[winner], [second], [first]]);
    expect(o.display[winner]).toMatch(/🏆/);
  });

  it('a player leaving mid-turn passes the puffer on; the view never contains the answer list', () => {
    let s = start(['a', 'b', 'c']);
    const h = s.holder;
    s = P.removePlayer(s, h, ctx());
    expect(s.holder).not.toBe(h);
    expect(s.out).toContain(h);
    const view = JSON.stringify(P.view(s, 'a', now));
    const p = promptById(s.promptId);
    for (const t of ['4', '5', '6']) for (const a of p.answers[t] ?? []) expect(view).not.toContain(`"${a.split('|')[0]}"`);
  });

  it('sanitizes options', () => {
    expect(P.sanitizeOptions({ lives: 99, speed: 'warp' }, 3)).toEqual({ lives: 5, speed: 'normal' });
    expect(P.sanitizeOptions(null, 3)).toEqual({ lives: 3, speed: 'normal' });
  });
});
