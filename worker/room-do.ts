// RoomDO: one instance per live room code. Hosts the lobby and any LiveGame engine.
// - Hibernatable WebSockets (free while idle); pings are auto-answered without waking the object.
// - All timers (game fuses, vote deadlines, reconnect grace, idle expiry) use ONE DO alarm.
// - State is persisted after every change, so hibernation / eviction never loses a game.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { liveGames } from './games/registry.server';
import type { LiveCtx, LiveGame } from './games/types';
import { hash32, mulberry32 } from '../shared/rng';
import { dayKey } from '../shared/day';
import { dailyPromptIds } from './games/rare/prompts';
import { PROMPTS_PER_GAME } from '../shared/games/rare/logic';
import { rankAndScore } from '../shared/scoring';
import {
  ROOM_CLOSE,
  type RoomClientMsg,
  type RoomListing,
  type RoomPhase,
  type RoomPlayer,
  type RoomResult,
  type RoomServerMsg,
  type RoomView,
} from '../shared/room';

/** Remove someone who dropped out of the LOBBY after this long. */
export const LOBBY_GRACE_MS = 30_000;
/** Knock someone out of a running GAME after this long disconnected (refreshing is fine). */
export const GAME_GRACE_MS = 60_000;
/** Delete an abandoned room (nobody connected) after this long without activity. */
export const IDLE_EXPIRE_MS = 2 * 60 * 60 * 1000;

interface Member extends RoomPlayer {
  disconnectedAt: number | null;
}

interface RoomState {
  code: string;
  gameId: string;
  createdAt: number;
  lastActive: number;
  hostId: string;
  phase: RoomPhase;
  players: Member[];
  options: unknown;
  game: unknown | null;
  results: RoomResult[] | null;
  seq: number;
  listingSig: string;
}

interface SocketTag {
  profileId: string;
}

export class RoomDO extends DurableObject<Env> {
  private state: RoomState | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
    ctx.blockConcurrencyWhile(async () => {
      this.state = (await ctx.storage.get<RoomState>('room')) ?? null;
    });
  }

  private get engine(): LiveGame {
    return liveGames[this.state!.gameId];
  }
  private group() {
    return this.env.GROUP.get(this.env.GROUP.idFromName('main'));
  }
  private ctxFor(now = Date.now()): LiveCtx {
    return {
      now,
      rng: mulberry32(hash32(`${this.state!.code}|${this.state!.seq}|${now}`)),
      // live games never use today's Rare Answers daily prompts (no spoilers)
      avoid: dailyPromptIds(this.env.DAILY_SECRET, dayKey(now), PROMPTS_PER_GAME),
    };
  }

  // ------------------------------------------------------------------ RPC from the Worker

  async create(code: string, gameId: string, hostId: string): Promise<{ ok: boolean; reason?: string }> {
    if (this.state && Date.now() - this.state.lastActive < IDLE_EXPIRE_MS) return { ok: false, reason: 'exists' };
    const engine = liveGames[gameId];
    if (!engine) return { ok: false, reason: 'Unknown game' };
    const profiles = await this.group().listProfiles();
    const host = profiles.find((p) => p.id === hostId);
    if (!host) return { ok: false, reason: 'Unknown profile' };
    const now = Date.now();
    this.state = {
      code,
      gameId,
      createdAt: now,
      lastActive: now,
      hostId,
      phase: 'lobby',
      players: [{ ...host, ready: false, connected: false, inGame: true, disconnectedAt: now }],
      options: engine.defaultOptions,
      game: null,
      results: null,
      seq: 0,
      listingSig: '',
    };
    await this.commit();
    return { ok: true };
  }

  async info(): Promise<{ exists: boolean; gameId?: string; phase?: RoomPhase; players?: number }> {
    if (!this.state) return { exists: false };
    return { exists: true, gameId: this.state.gameId, phase: this.state.phase, players: this.state.players.length };
  }

  // ------------------------------------------------------------------ sockets

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const profileId = new URL(req.url).searchParams.get('profile') ?? '';
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [profileId]);
    server.serializeAttachment({ profileId } satisfies SocketTag);

    const s = this.state;
    if (!s) {
      this.sendTo(server, { t: 'closed', reason: 'Room not found' });
      server.close(ROOM_CLOSE.notFound, 'Room not found');
      return new Response(null, { status: 101, webSocket: client });
    }
    const now = Date.now();
    let m = s.players.find((p) => p.id === profileId);
    if (m) {
      m.connected = true;
      m.disconnectedAt = null;
    } else {
      const profile = (await this.group().listProfiles()).find((p) => p.id === profileId);
      if (!profile) {
        this.sendTo(server, { t: 'closed', reason: 'Unknown player' });
        server.close(ROOM_CLOSE.notFound, 'Unknown player');
        return new Response(null, { status: 101, webSocket: client });
      }
      const seated = s.players.filter((p) => p.inGame).length;
      m = {
        ...profile,
        ready: false,
        connected: true,
        // joining mid-game = spectator until the next game
        inGame: s.phase === 'lobby' && seated < this.engine.meta.maxPlayers,
        disconnectedAt: null,
      };
      s.players.push(m);
    }
    if (!s.players.some((p) => p.id === s.hostId && p.connected)) s.hostId = profileId;
    s.lastActive = now;
    await this.commit();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer) {
    const s = this.state;
    if (!s || typeof raw !== 'string' || raw.length > 2000) return;
    const { profileId } = ws.deserializeAttachment() as SocketTag;
    const me = s.players.find((p) => p.id === profileId);
    if (!me) return;
    let msg: RoomClientMsg;
    try {
      msg = JSON.parse(raw);
    } catch {
      return;
    }
    const now = Date.now();
    s.lastActive = now;
    const isHost = s.hostId === profileId;
    const fail = (message: string) => this.sendTo(ws, { t: 'error', message });

    switch (msg.t) {
      case 'ready':
        if (s.phase !== 'lobby') return;
        me.ready = !!msg.ready;
        break;
      case 'options':
        if (!isHost || s.phase !== 'lobby') return fail('Only the host can change settings');
        s.options = this.engine.sanitizeOptions(msg.options, s.players.length);
        break;
      case 'start': {
        if (!isHost) return fail('Only the host can start');
        if (s.phase !== 'lobby') return;
        const seated = s.players.filter((p) => p.inGame && p.connected);
        const { minPlayers } = this.engine.meta;
        if (seated.length < minPlayers) return fail(`Need at least ${minPlayers} players`);
        const notReady = seated.filter((p) => p.id !== s.hostId && !p.ready);
        if (notReady.length) return fail(`Waiting for ${notReady.map((p) => p.name).join(', ')} to be ready`);
        for (const p of s.players) p.inGame = seated.includes(p);
        s.options = this.engine.sanitizeOptions(s.options, seated.length);
        s.game = this.engine.init(
          seated.map((p) => p.id),
          s.options,
          this.ctxFor(now),
        );
        s.results = null;
        s.phase = 'playing';
        break;
      }
      case 'action': {
        if (s.phase !== 'playing' || !s.game) return;
        const out = this.engine.action(s.game, profileId, msg.action, this.ctxFor(now));
        if (out && typeof out === 'object' && 'error' in out) return fail(String((out as { error: string }).error));
        s.game = out;
        await this.maybeFinish();
        break;
      }
      case 'again':
        if (!isHost || s.phase !== 'results') return;
        this.toLobby();
        break;
      case 'kick': {
        if (!isHost || msg.id === profileId) return;
        await this.removeMember(msg.id, ROOM_CLOSE.kicked, 'Removed by the host');
        break;
      }
      case 'leave':
        await this.removeMember(profileId, ROOM_CLOSE.left, 'You left the room');
        break;
      default:
        return;
    }
    await this.commit();
  }

  async webSocketClose(ws: WebSocket) {
    await this.dropSocket(ws);
  }
  async webSocketError(ws: WebSocket) {
    await this.dropSocket(ws);
  }

  private async dropSocket(ws: WebSocket) {
    const s = this.state;
    if (!s) return;
    const tag = ws.deserializeAttachment() as SocketTag | null;
    if (!tag) return;
    const stillOpen = this.ctx.getWebSockets(tag.profileId).some((w) => w !== ws && w.readyState === WebSocket.OPEN);
    const m = s.players.find((p) => p.id === tag.profileId);
    if (!m || stillOpen) return;
    m.connected = false;
    m.disconnectedAt = Date.now();
    m.ready = false;
    this.migrateHost();
    await this.commit();
  }

  // ------------------------------------------------------------------ alarm: timers + grace + expiry

  async alarm() {
    const s = this.state;
    if (!s) return;
    const now = Date.now();

    // abandoned room: nobody connected for a long time
    if (now - s.lastActive >= IDLE_EXPIRE_MS && !s.players.some((p) => p.connected)) {
      await this.group().roomUpdate(s.code, null);
      for (const ws of this.ctx.getWebSockets()) ws.close(ROOM_CLOSE.expired, 'Room expired');
      await this.ctx.storage.deleteAll();
      this.state = null;
      return;
    }

    // game timers
    if (s.phase === 'playing' && s.game) {
      for (let i = 0; i < 20; i++) {
        const wake = this.engine.nextWake(s.game);
        if (wake == null || wake > now) break;
        s.game = this.engine.tick(s.game, this.ctxFor(Math.max(wake, now - 0)));
      }
    }

    // reconnect grace
    for (const m of [...s.players]) {
      if (m.connected || m.disconnectedAt == null) continue;
      if (s.phase === 'lobby' && now - m.disconnectedAt >= LOBBY_GRACE_MS) {
        s.players = s.players.filter((p) => p !== m);
      } else if (s.phase === 'playing' && m.inGame && now - m.disconnectedAt >= GAME_GRACE_MS && s.game) {
        s.game = this.engine.removePlayer(s.game, m.id, this.ctxFor(now));
        m.inGame = false;
      }
    }
    this.migrateHost();
    await this.maybeFinish();
    await this.commit();
  }

  // ------------------------------------------------------------------ helpers

  private toLobby() {
    const s = this.state!;
    s.phase = 'lobby';
    s.game = null;
    let seats = this.engine.meta.maxPlayers;
    for (const p of s.players) {
      p.ready = false;
      p.inGame = p.connected && seats-- > 0;
    }
  }

  private migrateHost() {
    const s = this.state!;
    if (s.players.some((p) => p.id === s.hostId && p.connected)) return;
    const next = s.players.find((p) => p.connected && p.inGame) ?? s.players.find((p) => p.connected);
    if (next) s.hostId = next.id;
  }

  private async removeMember(id: string, code: number, reason: string) {
    const s = this.state!;
    const m = s.players.find((p) => p.id === id);
    if (!m) return;
    if (s.phase === 'playing' && s.game && m.inGame) s.game = this.engine.removePlayer(s.game, id, this.ctxFor());
    s.players = s.players.filter((p) => p.id !== id);
    for (const ws of this.ctx.getWebSockets(id)) {
      this.sendTo(ws, { t: 'closed', reason });
      ws.close(code, reason);
    }
    this.migrateHost();
    await this.maybeFinish();
  }

  /** Game over → score it, save it to the group's history, show results. */
  private async maybeFinish() {
    const s = this.state!;
    if (s.phase !== 'playing' || !s.game) return;
    const out = this.engine.outcome(s.game);
    if (!out) return;
    const ranked = rankAndScore(
      out.placements.flatMap((group, i) => group.map((id) => ({ id, qualified: true, sortKey: [i] }))),
    );
    s.results = ranked.map((r) => ({ profileId: r.id, place: r.place, points: r.points, display: out.display[r.id] ?? '' }));
    s.phase = 'results';
    await this.group().recordLiveMatch({
      gameId: s.gameId,
      roomCode: s.code,
      results: s.results.map((r) => ({ ...r, summary: out.summary ?? null })),
    });
  }

  private viewFor(profileId: string, now: number): RoomView {
    const s = this.state!;
    return {
      code: s.code,
      gameId: s.gameId,
      phase: s.phase,
      hostId: s.hostId,
      players: s.players.map(({ disconnectedAt: _d, ...p }) => p),
      options: s.options,
      game: s.game ? this.engine.view(s.game, profileId, now) : null,
      results: s.results,
      serverNow: now,
      seq: s.seq,
    };
  }

  private sendTo(ws: WebSocket, msg: RoomServerMsg) {
    try {
      ws.send(JSON.stringify(msg));
    } catch {
      /* closing */
    }
  }

  /** Persist, broadcast per-player views, reschedule the alarm, update the hub listing. */
  private async commit() {
    const s = this.state;
    if (!s) return;
    s.seq += 1;
    const now = Date.now();
    for (const ws of this.ctx.getWebSockets()) {
      const tag = ws.deserializeAttachment() as SocketTag | null;
      if (tag && s.players.some((p) => p.id === tag.profileId)) this.sendTo(ws, { t: 'room', room: this.viewFor(tag.profileId, now) });
    }

    const wakes: number[] = [s.lastActive + IDLE_EXPIRE_MS];
    if (s.phase === 'playing' && s.game) {
      const w = this.engine.nextWake(s.game);
      if (w != null) wakes.push(w);
    }
    for (const m of s.players) {
      if (m.connected || m.disconnectedAt == null) continue;
      if (s.phase === 'lobby') wakes.push(m.disconnectedAt + LOBBY_GRACE_MS);
      else if (s.phase === 'playing' && m.inGame) wakes.push(m.disconnectedAt + GAME_GRACE_MS);
    }
    await this.ctx.storage.setAlarm(Math.max(now + 50, Math.min(...wakes)));

    const listing: RoomListing = {
      code: s.code,
      gameId: s.gameId,
      phase: s.phase,
      hostId: s.hostId,
      players: s.players.filter((p) => p.connected).map((p) => p.id),
      updatedAt: now,
    };
    const sig = JSON.stringify([listing.phase, listing.hostId, listing.players]);
    if (sig !== s.listingSig) {
      s.listingSig = sig;
      await this.group().roomUpdate(s.code, listing.players.length ? listing : null);
    }
    await this.ctx.storage.put('room', s);
  }
}
