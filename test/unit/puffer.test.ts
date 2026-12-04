import { describe, expect, it } from 'vitest';
import { pufferServer as P, type PufferState } from '../../worker/games/puffer/server';
import { mulberry32 } from '../../shared/rng';
import { FUSE_MAX_MS, INTERMISSION_MS } from '../../shared/games/puffer/logic';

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
/** run wake-ups until the current puffer explodes on whoever holds it */
function pop(s: PufferState): PufferState {
  const seq = s.eventSeq;
  for (let i = 0; i < 100; i++) {
    const w = P.nextWake(s);
    if (w == null || w > now + FUSE_MAX_MS + 1) break;
    now = Math.max(now, w);
    s = P.tick(s, ctx());
    if (s.events.some((e) => e.id > seq && e.type === 'boom')) return s;
  }
  throw new Error('no pop');
}
const nextPuffer = (s: PufferState) => advance(s, INTERMISSION_MS + 2000);

describe('Pass the Puffer engine', () => {
  it('hides the fuse length from every player view', () => {
    const s = P.init(['a', 'b', 'c'], P.defaultOptions, ctx());
    const v = JSON.stringify(P.view(s, 'a', now));
    expect(v).not.toContain(String(s.fuseMs));
    expect(v).not.toContain('fuseMs');
  });

  it('passes the puffer on valid answers and rejects repeats and out-of-turn answers', () => {
    let s = P.init(['a', 'b', 'c'], P.defaultOptions, ctx());
    const h = s.holder;
    const other = s.players.find((p) => p !== h)!;
    expect(P.action(s, other, { type: 'answer', text: 'x' }, ctx())).toEqual({ error: "It's not your turn" });
    s = ok(P.action(s, h, { type: 'answer', text: 'Banana' }, ctx()));
    expect(s.holder).not.toBe(h);
    expect(P.action(s, s.holder, { type: 'answer', text: 'bananas' }, ctx())).toEqual({ error: 'Already said!' });
  });

  it('2 players: a challenge alone rejects, and the puffer goes back to the answerer', () => {
    let s = P.init(['a', 'b'], P.defaultOptions, ctx());
    const h = s.holder;
    const o = h === 'a' ? 'b' : 'a';
    s = ok(P.action(s, h, { type: 'answer', text: 'zzqq nonsense' }, ctx()));
    expect(s.holder).toBe(o);
    s = ok(P.action(s, o, { type: 'challenge' }, ctx()));
    expect(s.challenge).toBeNull(); // resolved instantly: only voter is the challenger
    expect(s.answers[0].status).toBe('rejected');
    expect(s.holder).toBe(h);
    expect(s.runningSince).not.toBeNull(); // fuse resumed
  });

  it('majority vote decides; ties keep the answer; fuse pauses during the vote', () => {
    let s = P.init(['a', 'b', 'c', 'd'], P.defaultOptions, ctx());
    const h = s.holder;
    s = ok(P.action(s, h, { type: 'answer', text: 'something odd' }, ctx()));
    const [x, y, z] = s.players.filter((p) => p !== h);
    s = ok(P.action(s, x, { type: 'challenge' }, ctx())); // x: reject
    expect(s.runningSince).toBeNull();
    const before = s.burnedMs;
    now += 5000;
    s = P.tick(s, ctx());
    expect(s.burnedMs).toBe(before); // paused
    s = ok(P.action(s, y, { type: 'vote', accept: true }, ctx()));
    s = ok(P.action(s, z, { type: 'vote', accept: true }, ctx())); // 2 accept vs 1 reject
    expect(s.answers[0].status).toBe('ok');
    expect(s.challenge).toBeNull();

    // tie: 1 reject, 1 accept, 1 abstains (vote times out) -> answer stands
    const h2 = s.holder;
    s = ok(P.action(s, h2, { type: 'answer', text: 'another odd one' }, ctx()));
    const [p1, p2] = s.players.filter((p) => p !== h2);
    s = ok(P.action(s, p1, { type: 'challenge' }, ctx()));
    s = ok(P.action(s, p2, { type: 'vote', accept: true }, ctx()));
    s = advance(s, 10_001);
    expect(s.answers[1].status).toBe('ok');
  });

  it('2 players: whoever holds it pops; game ends after all rounds with 2/1 points per round', () => {
    let s = P.init(['a', 'b'], { rounds: 2, strict: false }, ctx());
    const firstHolder = s.holder;
    s = pop(s);
    expect(s.roundsLog).toHaveLength(1);
    expect(s.roundsLog[0].placements).toEqual([[firstHolder === 'a' ? 'b' : 'a'], [firstHolder]]);
    s = nextPuffer(s);
    expect(s.round).toBe(2);
    expect(s.alive.sort()).toEqual(['a', 'b']);
    s = pop(s);
    expect(s.phase).toBe('done');
    const total = s.totals.a + s.totals.b;
    expect(total).toBe(6); // (2 + 1) per round
    const out = P.outcome(s)!;
    expect(out.placements.flat().sort()).toEqual(['a', 'b']);
  });

  it('6 players: one round = 5 pops, points 6/5/4/3/2/1 by elimination order', () => {
    const six = ['a', 'b', 'c', 'd', 'e', 'f'];
    let s = P.init(six, { rounds: 1, strict: false }, ctx());
    const order: string[] = [];
    for (let i = 0; i < 5; i++) {
      order.push(s.holder);
      s = pop(s);
      if (i < 4) s = nextPuffer(s);
    }
    expect(s.phase).toBe('done');
    const winner = six.find((p) => !order.includes(p))!;
    expect(s.totals[winner]).toBe(6);
    expect(order.map((p) => s.totals[p])).toEqual([1, 2, 3, 4, 5]);
    expect(P.outcome(s)!.placements[0]).toEqual([winner]);
  });

  it('a player leaving mid-round is knocked out and play continues; last one left ends the game', () => {
    let s = P.init(['a', 'b', 'c'], { rounds: 3, strict: false }, ctx());
    const h = s.holder;
    s = P.removePlayer(s, h, ctx());
    expect(s.alive).not.toContain(h);
    expect(s.holder).not.toBe(h);
    expect(s.phase).toBe('playing');
    const [p1] = s.alive;
    s = P.removePlayer(s, p1, ctx());
    expect(s.phase).toBe('done');
  });

  it('strict mode rejects answers not in our list', () => {
    const s = P.init(['a', 'b'], { rounds: 1, strict: true }, ctx());
    expect(P.action(s, s.holder, { type: 'answer', text: 'qwzx' }, ctx())).toEqual({ error: 'Not in our list (strict mode)' });
  });
});
