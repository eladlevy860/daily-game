// Worker entry: auth + a tiny JSON router in front of the Durable Objects.
// Static files (the React app) are served by Workers static assets before this runs.
import type { Env } from './env';
import { checkPasscode, issueToken, tokenFrom, verifyToken } from './auth';
import { addDays, dayKey } from '../shared/day';
import { ROOM_CODE_ALPHABET, ROOM_CODE_RE } from '../shared/room';
import { liveGames } from './games/registry.server';

export { GroupDO } from './group-do';
export { RoomDO } from './room-do';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

const err = (status: number, error: string) => json({ error }, status);

function toHttpError(e: unknown): Response {
  const msg = e instanceof Error ? e.message : String(e);
  const m = /(\d{3})::([\s\S]*)$/.exec(msg);
  if (m) return err(Number(m[1]), m[2]);
  console.error(e);
  return err(500, 'Something went wrong');
}

const group = (env: Env) => env.GROUP.get(env.GROUP.idFromName('main'));

async function body<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    return {} as T;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;
    if (!path.startsWith('/api/')) return env.ASSETS.fetch(req);

    try {
      if (path === '/api/login' && req.method === 'POST') {
        const { passcode } = await body<{ passcode?: string }>(req);
        if (!(await checkPasscode(env, String(passcode ?? '')))) return err(401, 'Wrong passcode');
        return json({ token: await issueToken(env) });
      }

      if (!(await verifyToken(env, tokenFrom(req)))) return err(401, 'Please enter the passcode');
      const g = group(env);
      const profileId = req.headers.get('X-Profile-Id') ?? url.searchParams.get('profile');

      if (path === '/api/hub/ws') return g.fetch(req);
      if (path === '/api/rooms' && req.method === 'POST') {
        const { gameId } = await body<{ gameId?: string }>(req);
        if (!gameId || !liveGames[gameId]) return err(400, 'That game has no live mode');
        if (!profileId) return err(401, 'Pick who you are first');
        for (let attempt = 0; attempt < 8; attempt++) {
          const code = Array.from(
            crypto.getRandomValues(new Uint8Array(4)),
            (b) => ROOM_CODE_ALPHABET[b % ROOM_CODE_ALPHABET.length],
          ).join('');
          const res = await env.ROOM.get(env.ROOM.idFromName(code)).create(code, gameId, profileId);
          if (res.ok) return json({ code });
          if (res.reason !== 'exists') return err(400, res.reason ?? 'Could not create room');
        }
        return err(503, 'Could not find a free room code, try again');
      }
      const room = /^\/api\/room\/([A-Za-z]{4})(\/ws)?$/.exec(path);
      if (room) {
        const code = room[1].toUpperCase();
        if (!ROOM_CODE_RE.test(code)) return err(400, 'Bad room code');
        const stub = env.ROOM.get(env.ROOM.idFromName(code));
        if (room[2]) return stub.fetch(req);
        return json(await stub.info());
      }

      if (path === '/api/profiles' && req.method === 'GET') return json(await g.listProfiles());
      if (path === '/api/profiles' && req.method === 'POST') return json(await g.createProfile(await body(req)));
      const pm = /^\/api\/profiles\/([\w-]+)$/.exec(path);
      if (pm && req.method === 'PATCH') {
        if (pm[1] !== profileId) return err(403, 'You can only edit your own profile');
        return json(await g.updateProfile(pm[1], await body(req)));
      }
      if (pm && req.method === 'GET') return json(await g.stats(pm[1]));

      if (path === '/api/hub' && req.method === 'GET') return json(await g.hub());

      if (path === '/api/leaderboard' && req.method === 'GET') {
        const to = url.searchParams.get('to') ?? dayKey();
        const from = url.searchParams.get('from') ?? addDays(to, -6);
        return json(await g.leaderboard(from, to));
      }

      const play = /^\/api\/play\/([\w-]+)\/(start|move|results)$/.exec(path);
      if (play) {
        const [, gameId, action] = play;
        if (!profileId) return err(401, 'Pick who you are first');
        if (action === 'start' && req.method === 'POST') {
          const b = await body<{ mode?: 'solo' | 'daily'; fresh?: boolean }>(req);
          return json(await g.start(profileId, gameId, b.mode ?? 'daily', { fresh: !!b.fresh }));
        }
        if (action === 'move' && req.method === 'POST') {
          const b = await body<{ sessionId?: string; move?: unknown }>(req);
          return json(await g.move(profileId, String(b.sessionId ?? ''), b.move));
        }
        if (action === 'results' && req.method === 'GET')
          return json(await g.dailyResults(profileId, gameId, url.searchParams.get('day') ?? undefined));
      }
      return err(404, 'Not found');
    } catch (e) {
      return toHttpError(e);
    }
  },
} satisfies ExportedHandler<Env>;
