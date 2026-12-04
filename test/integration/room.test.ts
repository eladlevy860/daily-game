import { describe, expect, it } from 'vitest';
import { SELF, env, runDurableObjectAlarm, runInDurableObject } from 'cloudflare:test';
import { BASE, api, login } from './helpers';
import type { RoomServerMsg, RoomView } from '../../shared/room';
import type { PufferView } from '../../shared/games/puffer/logic';
import { GAME_GRACE_MS } from '../../worker/room-do';
import { promptById } from '../../worker/games/rare/prompts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function connect(token: string, code: string, profile: string) {
  const res = await SELF.fetch(`${BASE}/api/room/${code}/ws?profile=${profile}&token=${token}`, {
    headers: { Upgrade: 'websocket' },
  });
  const ws = res.webSocket!;
  expect(ws).toBeTruthy();
  ws.accept();
  const msgs: RoomServerMsg[] = [];
  ws.addEventListener('message', (e) => {
    msgs.push(JSON.parse(e.data as string));
  });
  const rooms = () => msgs.filter((m): m is Extract<RoomServerMsg, { t: 'room' }> => m.t === 'room').map((m) => m.room);
  return {
    ws,
    msgs,
    room: () => rooms().at(-1),
    send: (m: unknown) => ws.send(JSON.stringify(m)),
    async until(pred: (r: RoomView) => boolean, what = 'condition'): Promise<RoomView> {
      for (let i = 0; i < 200; i++) {
        const r = rooms().at(-1);
        if (r && pred(r)) return r;
        await sleep(10);
      }
      throw new Error(`timed out waiting for ${what}; last=${JSON.stringify(rooms().at(-1))}`);
    },
    async error(): Promise<string> {
      for (let i = 0; i < 200; i++) {
        const e = msgs.find((m) => m.t === 'error');
        if (e && e.t === 'error') return e.message;
        await sleep(10);
      }
      throw new Error('no error message');
    },
  };
}

describe('live room: 3 players, disconnect + reconnect', () => {
  it('runs a lobby, starts Pass the Puffer, survives a refresh, knocks out a long disconnect, records results', async () => {
    const token = await login();
    const anon = api(token);
    const mk = async (name: string) => (await anon('/api/profiles', { body: { name, avatar: '🙂', color: '#123456' } })).data.id as string;
    const [a, b, c] = [await mk('Ann'), await mk('Ben'), await mk('Cat')];

    const created = await api(token, a)('/api/rooms', { body: { gameId: 'puffer' } });
    expect(created.status).toBe(200);
    const code: string = created.data.code;
    expect(code).toMatch(/^[A-Z]{4}$/);
    expect((await api(token, a)(`/api/room/${code}`)).data).toMatchObject({ exists: true, gameId: 'puffer' });

    const A = await connect(token, code, a);
    const B = await connect(token, code, b);
    const C = await connect(token, code, c);
    let r = await A.until((r) => r.players.filter((p) => p.connected).length === 3, '3 connected');
    expect(r.hostId).toBe(a);
    expect(r.phase).toBe('lobby');

    // hub lists the open room
    const hub = (await api(token, a)('/api/hub')).data;
    expect(hub.rooms.find((x: any) => x.code === code)?.players.sort()).toEqual([a, b, c].sort());

    // can't start until everyone is ready
    A.send({ t: 'start' });
    expect(await A.error()).toMatch(/Waiting for/);
    B.send({ t: 'ready', ready: true });
    C.send({ t: 'ready', ready: true });
    await A.until((r) => r.players.filter((p) => p.ready).length === 2, 'ready');
    A.send({ t: 'options', options: { lives: 1 } });
    A.send({ t: 'start' });
    r = await C.until((r) => r.phase === 'playing', 'playing');
    const g = r.game as PufferView;
    expect(g.players.sort()).toEqual([a, b, c].sort());
    expect(g.phase).toBe('countdown');
    // the answer list never reaches clients
    const firstPrompt = promptById(g.prompt.id);
    const anAnswer = firstPrompt.answers['1'][0].split('|')[0];
    expect(JSON.stringify(r)).not.toContain(firstPrompt.answers['6']?.[0]?.split('|')[0] ?? '@@none');

    // B "refreshes": socket drops, others see B offline, game keeps going
    B.ws.close(1000, 'refresh');
    await A.until((r) => r.players.find((p) => p.id === b)?.connected === false, 'B offline');
    const B2 = await connect(token, code, b);
    r = await B2.until((r) => r.phase === 'playing', 'B back in game');
    expect(r.players.find((p) => p.id === b)).toMatchObject({ connected: true, inGame: true });
    expect((r.game as PufferView).alive).toContain(b);
    await A.until((r) => r.players.find((p) => p.id === b)?.connected === true, 'B online again');

    // skip the 3-2-1 countdown, then the holder answers and the puffer moves on
    const roomStub: any = env.ROOM.get(env.ROOM.idFromName(code));
    await (runInDurableObject as any)(roomStub, async (inst: any) => {
      inst.state.game.phaseEndsAt = Date.now() - 1;
    });
    await runDurableObjectAlarm(roomStub);
    r = await A.until((r) => (r.game as PufferView).phase === 'playing', 'playing phase');
    const holder = (r.game as PufferView).holder;
    const sock = { [a]: A, [b]: B2, [c]: C }[holder]!;
    sock.msgs.length = 0; // forget older errors
    sock.send({ t: 'action', action: { type: 'answer', text: 'definitely not an answer zzz' } });
    expect(await sock.error()).toMatch(/Not on our list/);
    sock.send({ t: 'action', action: { type: 'answer', text: anAnswer } });
    r = await A.until((r) => (r.game as PufferView).said.length === 1, 'answer');
    expect((r.game as PufferView).holder).not.toBe(holder);

    // C disconnects for longer than the grace period -> knocked out of the round
    C.ws.close(1000, 'gone');
    await A.until((r) => r.players.find((p) => p.id === c)?.connected === false, 'C offline');
    const stub: any = env.ROOM.get(env.ROOM.idFromName(code));
    await (runInDurableObject as any)(stub, async (inst: any) => {
      inst.state.players.find((p: any) => p.id === c).disconnectedAt = Date.now() - GAME_GRACE_MS - 1000;
    });
    await runDurableObjectAlarm(stub);
    r = await A.until((r) => r.players.find((p) => p.id === c)?.inGame === false, 'C knocked out');

    // A leaves -> only B is left -> game over, results recorded on the scoreboard
    A.send({ t: 'leave' });
    r = await B2.until((r) => r.phase === 'results', 'results');
    expect(r.results?.length).toBe(3);
    expect(r.hostId).toBe(b); // host migrated
    const board = (await api(token, b)('/api/hub')).data.leaderboards.day;
    expect(board.map((x: any) => x.profileId).sort()).toEqual([a, b, c].sort());
    expect(board.reduce((s: number, x: any) => s + x.points, 0)).toBe(6); // 3 + 2 + 1
  });

  it('rejects unknown rooms and lets late joiners spectate', async () => {
    const token = await login();
    const anon = api(token);
    const mk = async (name: string) => (await anon('/api/profiles', { body: { name, avatar: '🙂', color: '#123456' } })).data.id as string;
    const [a, b, d] = [await mk('Dan'), await mk('Eve'), await mk('Fay')];

    const ghost = await SELF.fetch(`${BASE}/api/room/ZZZZ/ws?profile=${a}&token=${token}`, { headers: { Upgrade: 'websocket' } });
    const gws = ghost.webSocket!;
    const closed = new Promise<number>((res) => gws.addEventListener('close', (e) => res(e.code)));
    gws.accept();
    expect(await closed).toBe(4404);

    const { code } = (await api(token, a)('/api/rooms', { body: { gameId: 'puffer' } })).data;
    const A = await connect(token, code, a);
    const B = await connect(token, code, b);
    B.send({ t: 'ready', ready: true });
    await A.until((r) => r.players.some((p) => p.id === b && p.ready));
    A.send({ t: 'start' });
    await B.until((r) => r.phase === 'playing');
    const D = await connect(token, code, d);
    const r = await D.until((r) => r.players.some((p) => p.id === d));
    expect(r.players.find((p) => p.id === d)).toMatchObject({ inGame: false, connected: true });
    expect((r.game as PufferView).players).not.toContain(d);
  });
});
