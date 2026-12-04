import { describe, expect, it } from 'vitest';
import { api, login } from './helpers';
import { dayKey } from '../../shared/day';
import { guessDailyIds, questionById } from '../../worker/games/guess/questions';
import { meldDailyIds } from '../../worker/games/meld/server';

const SECRET = 'test-secret';

async function twoPlayers(tag: string) {
  const token = await login();
  const anon = api(token);
  const alice = (await anon('/api/profiles', { body: { name: `Alice ${tag}`, avatar: '🦊', color: '#ff0000' } })).data;
  const bob = (await anon('/api/profiles', { body: { name: `Bob ${tag}`, avatar: '🐸', color: '#00ff00' } })).data;
  return { alice, bob, A: api(token, alice.id), B: api(token, bob.id) };
}

describe('Phase 4 dailies through the Worker', () => {
  it('Guesstimate: no response before a guess contains that answer; friends see closeness only', async () => {
    const { alice, A, B } = await twoPlayers('g');
    const ids = guessDailyIds(SECRET, dayKey());
    const answerRe = (id: string) => new RegExp(`"(answer|a)":${questionById(id).a}[,}]`);

    const start = await A('/api/play/guess/start', { body: { mode: 'daily' } });
    expect(start.status).toBe(200);
    const sid = start.data.sessionId;
    for (let i = 0; i < ids.length; i++) {
      const served = await A('/api/play/guess/move', { body: { sessionId: sid, move: { type: 'serve' } } });
      for (const id of ids.slice(i)) expect(JSON.stringify(served.data)).not.toMatch(answerRe(id));
      // while Alice plays, Bob (locked out) sees her progress: points only
      const locked = await B('/api/play/guess/results');
      expect(locked.data.locked).toBe(true);
      for (const id of ids) expect(JSON.stringify(locked.data)).not.toMatch(answerRe(id));
      const guessed = await A('/api/play/guess/move', { body: { sessionId: sid, move: { type: 'answer', text: String(questionById(ids[i]).a) } } });
      expect(guessed.data.view.guesses[i]).toMatchObject({ points: 100, answer: questionById(ids[i]).a });
    }
    const res = await A('/api/play/guess/results');
    expect(res.data.locked).toBe(false);
    expect(res.data.rows[0]).toMatchObject({ profileId: alice.id, display: '500 pts', place: 1 });
  });

  it('Mind Meld: matches are scored as friends finish', async () => {
    const { alice, bob, A, B } = await twoPlayers('m');
    const ids = meldDailyIds(SECRET, dayKey());
    const play = async (P: typeof A, answers: string[]) => {
      const s = (await P('/api/play/meld/start', { body: { mode: 'daily' } })).data;
      for (const text of answers) await P('/api/play/meld/move', { body: { sessionId: s.sessionId, move: { type: 'answer', text } } });
    };
    await play(A, ['zebra', 'Pancakes', 'q3', 'q4', 'q5']);
    let res = await A('/api/play/meld/results');
    expect(res.data.rows[0]).toMatchObject({ profileId: alice.id, display: '0 matches' });
    // Bob can't see Alice's answers before finishing
    expect(JSON.stringify((await B('/api/play/meld/results')).data)).not.toContain('Pancakes');

    await play(B, ['zebras', 'pancake', 'x3', 'x4', 'x5']);
    res = await A('/api/play/meld/results');
    const byId = Object.fromEntries(res.data.rows.map((r: any) => [r.profileId, r]));
    expect(byId[alice.id].display).toBe('2 matches');
    expect(byId[bob.id].display).toBe('2 matches');
    const summary = byId[alice.id].summary;
    expect(summary.answers.map((a: any) => a.promptId)).toEqual(ids);
    expect(summary.answers[0].matchedWith).toEqual([bob.id]);
  });
});
