import { describe, expect, it } from 'vitest';
import { SELF } from 'cloudflare:test';
import { BASE, api, login } from './helpers';
import { dayKey } from '../../shared/day';
import { wordleServer } from '../../worker/games/wordle/server';

describe('auth', () => {
  it('rejects a wrong passcode and unauthenticated calls', async () => {
    const r = await SELF.fetch(`${BASE}/api/login`, { method: 'POST', body: JSON.stringify({ passcode: 'nope' }) });
    expect(r.status).toBe(401);
    const r2 = await SELF.fetch(`${BASE}/api/hub`);
    expect(r2.status).toBe(401);
  });
});

describe('wordle daily challenge (2 players)', () => {
  it('is spoiler-free until you finish, then ranks everyone', async () => {
    const token = await login();
    const anon = api(token);
    const alice = (await anon('/api/profiles', { body: { name: 'Alice', avatar: '🦊', color: '#ff0000' } })).data;
    const bob = (await anon('/api/profiles', { body: { name: 'Bob', avatar: '🐸', color: '#00ff00' } })).data;
    const A = api(token, alice.id);
    const B = api(token, bob.id);
    const answer = wordleServer.generateDaily({ secret: 'test-secret', day: dayKey() }).answer;
    const wrong = answer === 'adieu' ? 'stone' : 'adieu';

    // Alice starts: response must not contain the answer
    const start = await A('/api/play/wordle/start', { body: { mode: 'daily' } });
    expect(start.status).toBe(200);
    expect(JSON.stringify(start.data)).not.toContain(answer);

    // invalid word is rejected without using a guess
    const bad = await A('/api/play/wordle/move', { body: { sessionId: start.data.sessionId, move: { guess: 'qqqqq' } } });
    expect(bad.data.error).toBe('Not in word list');
    expect(bad.data.view.guesses).toHaveLength(0);

    const g1 = await A('/api/play/wordle/move', { body: { sessionId: start.data.sessionId, move: { guess: wrong } } });
    expect(JSON.stringify(g1.data)).not.toContain(answer);
    await A('/api/play/wordle/move', { body: { sessionId: start.data.sessionId, move: { guess: answer } } });

    // Bob hasn't finished: results are locked for him, but he sees Alice's progress as colours only
    const locked = await B('/api/play/wordle/results');
    expect(locked.data).toMatchObject({ locked: true, finishedCount: 1 });
    const aliceProgress = locked.data.progress.find((p: any) => p.profileId === alice.id);
    expect(aliceProgress).toMatchObject({ done: true, progress: { solved: true } });
    expect(aliceProgress.progress.feedback).toHaveLength(2);
    expect(JSON.stringify(locked.data)).not.toContain(wrong);
    expect(JSON.stringify(locked.data)).not.toContain(answer);

    // Bob plays in one guess
    const bs = await B('/api/play/wordle/start', { body: { mode: 'daily' } });
    const fin = await B('/api/play/wordle/move', { body: { sessionId: bs.data.sessionId, move: { guess: answer } } });
    expect(fin.data.view).toMatchObject({ done: true, solved: true, answer });

    // restarting the daily resumes the same finished session (no replay)
    const again = await B('/api/play/wordle/start', { body: { mode: 'daily' } });
    expect(again.data.sessionId).toBe(bs.data.sessionId);

    const res = await A('/api/play/wordle/results');
    expect(res.data.locked).toBe(false);
    const rows = res.data.rows;
    expect(rows.map((r: any) => [r.profileId, r.place, r.points, r.display])).toEqual([
      [bob.id, 1, 2, '1/6'],
      [alice.id, 2, 1, '2/6'],
    ]);

    const hub = (await A('/api/hub')).data;
    expect(hub.games.find((g: any) => g.meta.id === 'wordle').finished.sort()).toEqual([alice.id, bob.id].sort());
    expect(hub.leaderboards.week[0]).toMatchObject({ profileId: bob.id, points: 2, wins: 1 });
    expect(hub.streaks[alice.id]).toBe(1);

    const stats = (await A(`/api/profiles/${alice.id}`)).data;
    expect(stats.games.find((g: any) => g.gameId === 'wordle')).toMatchObject({ played: 1, points: 1, currentStreak: 1 });
  });

  it('enforces the 6-profile limit and a single guest slot', async () => {
    const token = await login();
    const anon = api(token);
    const existing = (await anon<any[]>('/api/profiles')).data.filter((p) => !p.isGuest).length;
    for (let i = existing; i < 6; i++)
      expect((await anon('/api/profiles', { body: { name: `P${i}`, avatar: '😀', color: '#123456' } })).status).toBe(200);
    expect((await anon('/api/profiles', { body: { name: 'Seventh', avatar: '😀', color: '#123456' } })).status).toBe(409);
    const g1 = (await anon('/api/profiles', { body: { guest: true } })).data;
    const g2 = (await anon('/api/profiles', { body: { guest: true } })).data;
    expect(g1.id).toBe('guest');
    expect(g2.id).toBe('guest');
  });
});
