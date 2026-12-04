// GroupDO: the single source of truth for the friend group (one instance, named "main").
// SQLite-backed (required on the Workers Free plan). Holds profiles, play sessions (server-side
// game state, so answers never reach the client early), results, leaderboards and the hub socket.
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';
import { puzzleGames } from './games/registry.server';
import { ALL_GAMES } from '../shared/games';
import type { GameMode } from '../shared/games/types';
import { addDays, dayKey, monthStart, weekStart } from '../shared/day';
import { hash32, mulberry32 } from '../shared/rng';
import { rankAndScore } from '../shared/scoring';
import {
  MAX_PROFILES,
  type Champion,
  type DailyResults,
  type GameStats,
  type HubClientMsg,
  type HubServerMsg,
  type HubSummary,
  type LeaderboardRow,
  type PlayView,
  type ProgressRow,
  type Profile,
  type ProfileStats,
  type ResultRow,
} from '../shared/protocol';
import type { RoomListing } from '../shared/room';

export const GUEST_ID = 'guest';

const SCHEMA = `
CREATE TABLE IF NOT EXISTS profiles (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, avatar TEXT NOT NULL, color TEXT NOT NULL,
  is_guest INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY, mode TEXT NOT NULL, day TEXT NOT NULL, game_id TEXT NOT NULL,
  profile_id TEXT NOT NULL, seed INTEGER NOT NULL, started_at INTEGER NOT NULL,
  state TEXT NOT NULL, finished_at INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS sessions_daily ON sessions(day, game_id, profile_id) WHERE mode = 'daily';
CREATE INDEX IF NOT EXISTS sessions_profile ON sessions(profile_id, game_id, mode);
CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY, game_id TEXT NOT NULL, mode TEXT NOT NULL, day TEXT NOT NULL,
  room_code TEXT, player_count INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS results (
  match_id TEXT NOT NULL, profile_id TEXT NOT NULL, game_id TEXT NOT NULL, day TEXT NOT NULL,
  mode TEXT NOT NULL, qualified INTEGER NOT NULL, sort_key TEXT NOT NULL, elapsed_ms INTEGER NOT NULL,
  place INTEGER, points REAL NOT NULL DEFAULT 0, field INTEGER NOT NULL DEFAULT 1,
  display TEXT NOT NULL, summary TEXT NOT NULL, finished_at INTEGER NOT NULL,
  PRIMARY KEY (match_id, profile_id)
);
CREATE INDEX IF NOT EXISTS results_day ON results(day);
CREATE INDEX IF NOT EXISTS results_profile ON results(profile_id, game_id);
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS live_rooms (
  code TEXT PRIMARY KEY, game_id TEXT NOT NULL, phase TEXT NOT NULL, host_id TEXT NOT NULL,
  players TEXT NOT NULL, updated_at INTEGER NOT NULL
);
`;

type Row = Record<string, SqlStorageValue>;

interface SessionRow {
  id: string;
  mode: GameMode;
  day: string;
  game_id: string;
  profile_id: string;
  seed: number;
  started_at: number;
  state: string;
  finished_at: number | null;
}

interface SocketTag {
  profileId: string;
  activity: string | null;
}

/** Thrown inside the DO; status survives RPC by being encoded in the message ("409::text"). */
export class ApiError extends Error {
  constructor(status: number, message: string) {
    super(`${status}::${message}`);
  }
}

const shortId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 12);

export class GroupDO extends DurableObject<Env> {
  private sql: SqlStorage;
  /** test hook: override "now" */
  private nowOverride: number | null = null;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(SCHEMA);
    // Keep-alive pings are answered without waking the object (free while hibernated).
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  private now() {
    return this.nowOverride ?? Date.now();
  }
  private today() {
    return dayKey(this.now());
  }
  /** Tests only. */
  async setNow(ms: number | null) {
    this.nowOverride = ms;
  }

  private all<T = Row>(query: string, ...args: SqlStorageValue[]): T[] {
    return this.sql.exec(query, ...args).toArray() as T[];
  }
  private one<T = Row>(query: string, ...args: SqlStorageValue[]): T | null {
    return (this.all<T>(query, ...args)[0] ?? null) as T | null;
  }

  // ---------------------------------------------------------------- profiles

  private toProfile(r: Row): Profile {
    return {
      id: String(r.id),
      name: String(r.name),
      avatar: String(r.avatar),
      color: String(r.color),
      isGuest: !!r.is_guest,
    };
  }

  async listProfiles(): Promise<Profile[]> {
    return this.all('SELECT * FROM profiles WHERE archived = 0 ORDER BY is_guest, created_at').map((r) =>
      this.toProfile(r),
    );
  }

  private getProfile(id: string): Profile | null {
    const r = this.one('SELECT * FROM profiles WHERE id = ? AND archived = 0', id);
    return r ? this.toProfile(r) : null;
  }

  requireProfile(id: string | null | undefined): Profile {
    const p = id ? this.getProfile(id) : null;
    if (!p) throw new ApiError(401, 'Unknown profile — pick who you are again');
    return p;
  }

  async createProfile(input: { name: string; avatar: string; color: string; guest?: boolean }): Promise<Profile> {
    const name = String(input.name ?? '').trim().slice(0, 16);
    const avatar = [...String(input.avatar ?? '🙂')].slice(0, 2).join('') || '🙂';
    const color = /^#[0-9a-f]{6}$/i.test(input.color) ? input.color : '#8b5cf6';
    if (input.guest) {
      const existing = this.getProfile(GUEST_ID);
      if (existing) return existing;
      this.sql.exec(
        'INSERT INTO profiles (id, name, avatar, color, is_guest, created_at) VALUES (?, ?, ?, ?, 1, ?)',
        GUEST_ID,
        'Guest',
        '👤',
        '#64748b',
        this.now(),
      );
      this.broadcast({ type: 'refresh', reason: 'profiles' });
      return this.getProfile(GUEST_ID)!;
    }
    if (!name) throw new ApiError(400, 'Pick a name');
    const count = this.one<{ n: number }>('SELECT COUNT(*) AS n FROM profiles WHERE is_guest = 0 AND archived = 0')!.n;
    if (count >= MAX_PROFILES) throw new ApiError(409, `The group is full (${MAX_PROFILES} players)`);
    if (this.one('SELECT id FROM profiles WHERE lower(name) = lower(?) AND archived = 0', name))
      throw new ApiError(409, 'That name is taken');
    const id = shortId();
    this.sql.exec(
      'INSERT INTO profiles (id, name, avatar, color, is_guest, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      id,
      name,
      avatar,
      color,
      this.now(),
    );
    this.broadcast({ type: 'refresh', reason: 'profiles' });
    return this.getProfile(id)!;
  }

  async updateProfile(id: string, patch: { name?: string; avatar?: string; color?: string }): Promise<Profile> {
    const p = this.requireProfile(id);
    if (p.isGuest) throw new ApiError(400, 'The guest profile cannot be edited');
    const name = patch.name != null ? String(patch.name).trim().slice(0, 16) : p.name;
    if (!name) throw new ApiError(400, 'Pick a name');
    if (this.one('SELECT id FROM profiles WHERE lower(name) = lower(?) AND id != ? AND archived = 0', name, id))
      throw new ApiError(409, 'That name is taken');
    const avatar = patch.avatar ? [...patch.avatar].slice(0, 2).join('') : p.avatar;
    const color = patch.color && /^#[0-9a-f]{6}$/i.test(patch.color) ? patch.color : p.color;
    this.sql.exec('UPDATE profiles SET name = ?, avatar = ?, color = ? WHERE id = ?', name, avatar, color, id);
    this.broadcast({ type: 'refresh', reason: 'profiles' });
    return this.getProfile(id)!;
  }

  // ---------------------------------------------------------------- puzzle play (solo / daily)

  private game(gameId: string) {
    const g = puzzleGames[gameId];
    if (!g) throw new ApiError(404, 'Unknown game');
    return g;
  }

  private puzzleFor(s: SessionRow) {
    const g = this.game(s.game_id);
    return s.mode === 'daily'
      ? g.generateDaily({ secret: this.env.DAILY_SECRET, day: s.day })
      : g.generateSolo(mulberry32(s.seed));
  }

  private toPlayView(s: SessionRow): PlayView {
    const g = this.game(s.game_id);
    return {
      sessionId: s.id,
      gameId: s.game_id,
      mode: s.mode,
      day: s.day,
      startedAt: s.started_at,
      finishedAt: s.finished_at,
      view: g.view(this.puzzleFor(s), JSON.parse(s.state), { now: this.now() }),
    };
  }

  /** Start (or resume) a game. Daily: one session per player per day. Solo: resume unfinished or new. */
  async start(profileId: string, gameId: string, mode: GameMode, opts: { fresh?: boolean } = {}): Promise<PlayView> {
    this.requireProfile(profileId);
    const g = this.game(gameId);
    if (mode !== 'daily' && mode !== 'solo') throw new ApiError(400, 'Bad mode');
    if (!g.meta.modes.includes(mode)) throw new ApiError(400, `${g.meta.name} has no ${mode} mode`);
    const day = this.today();

    let s: SessionRow | null =
      mode === 'daily'
        ? this.one<SessionRow>(
            "SELECT * FROM sessions WHERE mode = 'daily' AND day = ? AND game_id = ? AND profile_id = ?",
            day,
            gameId,
            profileId,
          )
        : opts.fresh
          ? null
          : this.one<SessionRow>(
              "SELECT * FROM sessions WHERE mode = 'solo' AND game_id = ? AND profile_id = ? AND finished_at IS NULL ORDER BY started_at DESC LIMIT 1",
              gameId,
              profileId,
            );
    if (!s) {
      const seed = mode === 'daily' ? 0 : hash32(`${crypto.randomUUID()}|${this.now()}`);
      const row: SessionRow = {
        id: shortId(),
        mode,
        day,
        game_id: gameId,
        profile_id: profileId,
        seed,
        started_at: this.now(),
        state: '',
        finished_at: null,
      };
      row.state = JSON.stringify(g.initState(this.puzzleFor(row)));
      this.sql.exec(
        'INSERT INTO sessions (id, mode, day, game_id, profile_id, seed, started_at, state) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        row.id,
        row.mode,
        row.day,
        row.game_id,
        row.profile_id,
        row.seed,
        row.started_at,
        row.state,
      );
      s = row;
      if (mode === 'daily') this.broadcast({ type: 'refresh', reason: 'started', profileId, gameId });
    }
    return this.toPlayView(s);
  }

  async move(profileId: string, sessionId: string, move: unknown): Promise<PlayView & { error?: string }> {
    const s = this.one<SessionRow>('SELECT * FROM sessions WHERE id = ? AND profile_id = ?', sessionId, profileId);
    if (!s) throw new ApiError(404, 'No such game');
    if (s.finished_at) return this.toPlayView(s);
    if (s.mode === 'daily' && s.day !== this.today())
      throw new ApiError(410, "That daily puzzle has ended — today's is waiting!");
    const g = this.game(s.game_id);
    const puzzle = this.puzzleFor(s);
    const out = g.move(puzzle, JSON.parse(s.state), move, { now: this.now() });
    if ('error' in out) return { ...this.toPlayView(s), error: out.error };
    s.state = JSON.stringify(out.state);
    const done = g.isDone(out.state);
    if (s.mode === 'daily')
      this.broadcast({
        type: 'progress',
        gameId: s.game_id,
        day: s.day,
        row: { profileId: s.profile_id, progress: g.progress(out.state), done, startedAt: s.started_at },
      });
    if (done) {
      s.finished_at = this.now();
      this.sql.exec('UPDATE sessions SET state = ?, finished_at = ? WHERE id = ?', s.state, s.finished_at, s.id);
      this.recordPuzzleResult(s, g.result(puzzle, out.state));
    } else {
      this.sql.exec('UPDATE sessions SET state = ? WHERE id = ?', s.state, s.id);
    }
    return this.toPlayView(s);
  }

  private recordPuzzleResult(s: SessionRow, r: { qualified: boolean; sortKey: number[]; display: string; summary: unknown }) {
    const elapsed = Math.max(0, (s.finished_at ?? this.now()) - s.started_at);
    const matchId = s.mode === 'daily' ? `daily:${s.game_id}:${s.day}` : `solo:${s.id}`;
    this.sql.exec(
      'INSERT OR IGNORE INTO matches (id, game_id, mode, day, player_count, created_at) VALUES (?, ?, ?, ?, 0, ?)',
      matchId,
      s.game_id,
      s.mode,
      s.day,
      this.now(),
    );
    this.sql.exec(
      `INSERT OR REPLACE INTO results (match_id, profile_id, game_id, day, mode, qualified, sort_key, elapsed_ms,
         place, points, field, display, summary, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, 0, 1, ?, ?, ?)`,
      matchId,
      s.profile_id,
      s.game_id,
      s.day,
      s.mode,
      r.qualified ? 1 : 0,
      JSON.stringify([...r.sortKey, elapsed]),
      elapsed,
      r.display,
      JSON.stringify(r.summary),
      s.finished_at ?? this.now(),
    );
    if (s.mode === 'daily') {
      this.rescoreMatch(matchId);
      this.broadcast({ type: 'refresh', reason: 'finished', profileId: s.profile_id, gameId: s.game_id });
    } else {
      this.sql.exec(
        'UPDATE results SET place = ? WHERE match_id = ?',
        r.qualified ? 1 : null,
        matchId,
      );
    }
  }

  /** Re-rank everyone in a match (daily rankings change as more people finish). */
  private rescoreMatch(matchId: string) {
    const rows = this.all<{ profile_id: string; qualified: number; sort_key: string; elapsed_ms: number; summary: string; game_id: string }>(
      'SELECT profile_id, qualified, sort_key, elapsed_ms, summary, game_id FROM results WHERE match_id = ?',
      matchId,
    );
    // games whose scores depend on the others (Rare Answers: shared answers halve, unique ones get a bonus)
    const g = rows.length ? puzzleGames[rows[0].game_id] : undefined;
    if (g?.groupAdjust) {
      const adj = g.groupAdjust(rows.map((r) => ({ profileId: r.profile_id, summary: JSON.parse(r.summary) })));
      for (const r of rows) {
        const a = adj[r.profile_id];
        if (!a) continue;
        r.sort_key = JSON.stringify([...a.sortKey, Number(r.elapsed_ms)]);
        this.sql.exec(
          'UPDATE results SET sort_key = ?, display = ?, summary = ? WHERE match_id = ? AND profile_id = ?',
          r.sort_key,
          a.display,
          JSON.stringify(a.summary),
          matchId,
          r.profile_id,
        );
      }
    }
    const ranked = rankAndScore(
      rows.map((r) => ({ id: r.profile_id, qualified: !!r.qualified, sortKey: JSON.parse(r.sort_key) })),
    );
    for (const r of ranked)
      this.sql.exec(
        'UPDATE results SET place = ?, points = ?, field = ? WHERE match_id = ? AND profile_id = ?',
        r.place,
        r.points,
        rows.length,
        matchId,
        r.id,
      );
    this.sql.exec('UPDATE matches SET player_count = ? WHERE id = ?', rows.length, matchId);
  }

  /** Spoiler-free: you only see others' results after finishing your own. */
  async dailyResults(profileId: string, gameId: string, day?: string): Promise<DailyResults> {
    this.requireProfile(profileId);
    const d = day ?? this.today();
    const matchId = `daily:${gameId}:${d}`;
    const mine = this.one('SELECT 1 FROM results WHERE match_id = ? AND profile_id = ?', matchId, profileId);
    const sessions = this.all<SessionRow>(
      "SELECT * FROM sessions WHERE mode = 'daily' AND day = ? AND game_id = ? ORDER BY started_at",
      d,
      gameId,
    );
    const g = this.game(gameId);
    const progress: ProgressRow[] = sessions.map((s) => {
      const st = JSON.parse(s.state);
      return { profileId: s.profile_id, progress: g.progress(st), done: !!s.finished_at, startedAt: s.started_at };
    });
    const playing = sessions.filter((s) => !s.finished_at).map((s) => s.profile_id);
    if (!mine && d === this.today()) {
      const n = this.one<{ n: number }>('SELECT COUNT(*) AS n FROM results WHERE match_id = ?', matchId)!.n;
      return { locked: true, finishedCount: n, playing, progress };
    }
    const rows: ResultRow[] = this.all('SELECT * FROM results WHERE match_id = ? ORDER BY place IS NULL, place, finished_at', matchId).map(
      (r) => ({
        profileId: String(r.profile_id),
        qualified: !!r.qualified,
        place: r.place == null ? null : Number(r.place),
        points: Number(r.points),
        elapsedMs: Number(r.elapsed_ms),
        display: String(r.display),
        summary: JSON.parse(String(r.summary)),
        finishedAt: Number(r.finished_at),
      }),
    );
    return { locked: false, rows, playing, progress };
  }

  // ---------------------------------------------------------------- live matches (used by RoomDO)

  /** Record a finished live match. placements: groups of profile ids, best first. */
  async recordLiveMatch(input: {
    gameId: string;
    roomCode: string;
    results: { profileId: string; place: number | null; points: number; display: string; summary: unknown }[];
  }): Promise<void> {
    const id = `live:${shortId()}`;
    const day = this.today();
    const now = this.now();
    this.sql.exec(
      'INSERT INTO matches (id, game_id, mode, day, room_code, player_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      id,
      input.gameId,
      'live',
      day,
      input.roomCode,
      input.results.length,
      now,
    );
    for (const r of input.results) {
      if (!this.getProfile(r.profileId)) continue;
      this.sql.exec(
        `INSERT INTO results (match_id, profile_id, game_id, day, mode, qualified, sort_key, elapsed_ms, place, points,
           field, display, summary, finished_at) VALUES (?, ?, ?, ?, 'live', ?, '[]', 0, ?, ?, ?, ?, ?, ?)`,
        id,
        r.profileId,
        input.gameId,
        day,
        r.place != null ? 1 : 0,
        r.place,
        r.points,
        input.results.length,
        r.display,
        JSON.stringify(r.summary ?? null),
        now,
      );
    }
    this.broadcast({ type: 'refresh', reason: 'live-result', gameId: input.gameId });
  }

  /** RoomDO keeps the hub's list of open rooms up to date (null = closed / empty). */
  async roomUpdate(code: string, listing: RoomListing | null): Promise<void> {
    if (listing)
      this.sql.exec(
        'INSERT OR REPLACE INTO live_rooms (code, game_id, phase, host_id, players, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
        code,
        listing.gameId,
        listing.phase,
        listing.hostId,
        JSON.stringify(listing.players),
        listing.updatedAt,
      );
    else this.sql.exec('DELETE FROM live_rooms WHERE code = ?', code);
    this.broadcast({ type: 'refresh', reason: 'rooms' });
  }

  private openRooms(): RoomListing[] {
    this.sql.exec('DELETE FROM live_rooms WHERE updated_at < ?', this.now() - 3 * 60 * 60 * 1000);
    return this.all<{ code: string; game_id: string; phase: string; host_id: string; players: string; updated_at: number }>(
      'SELECT * FROM live_rooms ORDER BY updated_at DESC',
    ).map((r) => ({
      code: r.code,
      gameId: r.game_id,
      phase: r.phase as RoomListing['phase'],
      hostId: r.host_id,
      players: JSON.parse(r.players),
      updatedAt: r.updated_at,
    }));
  }

  // ---------------------------------------------------------------- leaderboards & stats

  private board(from: string, to: string): LeaderboardRow[] {
    return this.all<{ profile_id: string; points: number; wins: number; played: number }>(
      `SELECT r.profile_id, SUM(r.points) AS points,
              SUM(CASE WHEN r.place = 1 AND r.field >= 2 THEN 1 ELSE 0 END) AS wins, COUNT(*) AS played
         FROM results r JOIN profiles p ON p.id = r.profile_id
        WHERE r.mode != 'solo' AND p.is_guest = 0 AND p.archived = 0 AND r.day >= ? AND r.day <= ?
        GROUP BY r.profile_id ORDER BY points DESC, wins DESC`,
      from,
      to,
    ).map((r) => ({
      profileId: r.profile_id,
      points: Math.round(Number(r.points) * 100) / 100,
      wins: Number(r.wins),
      played: Number(r.played),
    }));
  }

  private championFor(day: string): Champion | null {
    const lastWeek = addDays(weekStart(day), -7);
    const top = this.board(lastWeek, addDays(lastWeek, 6))[0];
    return top && top.points > 0 ? { profileId: top.profileId, points: top.points, weekStart: lastWeek } : null;
  }

  /** Days in a row (ending today, or yesterday if not played yet today) with a daily result. */
  private streak(days: Set<string>, today: string): { current: number; best: number } {
    let cur = 0;
    let d = days.has(today) ? today : addDays(today, -1);
    while (days.has(d)) {
      cur++;
      d = addDays(d, -1);
    }
    let best = 0;
    let run = 0;
    let prev: string | null = null;
    for (const day of [...days].sort()) {
      run = prev && addDays(prev, 1) === day ? run + 1 : 1;
      best = Math.max(best, run);
      prev = day;
    }
    return { current: cur, best };
  }

  async hub(): Promise<HubSummary> {
    const day = this.today();
    const profiles = await this.listProfiles();
    const sessions = this.all<{ game_id: string; profile_id: string; finished_at: number | null }>(
      "SELECT game_id, profile_id, finished_at FROM sessions WHERE mode = 'daily' AND day = ?",
      day,
    );
    const games = ALL_GAMES.map((meta) => ({
      meta,
      finished: sessions.filter((s) => s.game_id === meta.id && s.finished_at).map((s) => s.profile_id),
      started: sessions.filter((s) => s.game_id === meta.id && !s.finished_at).map((s) => s.profile_id),
    }));
    const streaks: Record<string, number> = {};
    for (const p of profiles) {
      const days = new Set(
        this.all<{ day: string }>("SELECT DISTINCT day FROM results WHERE profile_id = ? AND mode = 'daily'", p.id).map(
          (r) => r.day,
        ),
      );
      streaks[p.id] = this.streak(days, day).current;
    }
    return {
      day,
      profiles,
      games,
      leaderboards: {
        day: this.board(day, day),
        week: this.board(weekStart(day), day),
        month: this.board(monthStart(day), day),
      },
      champion: this.championFor(day),
      streaks,
      rooms: this.openRooms(),
    };
  }

  async leaderboard(from: string, to: string): Promise<LeaderboardRow[]> {
    return this.board(from, to);
  }

  async stats(profileId: string): Promise<ProfileStats> {
    const profile = this.requireProfile(profileId);
    const today = this.today();
    const rows = this.all<{
      game_id: string;
      mode: GameMode;
      day: string;
      qualified: number;
      place: number | null;
      points: number;
      field: number;
      display: string;
      finished_at: number;
    }>('SELECT * FROM results WHERE profile_id = ? ORDER BY finished_at DESC', profileId);
    const games: GameStats[] = ALL_GAMES.map((meta) => {
      const mine = rows.filter((r) => r.game_id === meta.id);
      const dailyDays = new Set(mine.filter((r) => r.mode === 'daily').map((r) => r.day));
      const st = this.streak(dailyDays, today);
      const distribution: Record<string, number> = {};
      for (const r of mine) distribution[r.display] = (distribution[r.display] ?? 0) + 1;
      return {
        gameId: meta.id,
        played: mine.length,
        wins: mine.filter((r) => r.place === 1 && r.field >= 2).length,
        qualified: mine.filter((r) => r.qualified).length,
        points: Math.round(mine.filter((r) => r.mode !== 'solo').reduce((a, r) => a + Number(r.points), 0) * 100) / 100,
        currentStreak: st.current,
        bestStreak: st.best,
        distribution,
      };
    });
    // weeks won: check each past week that has results
    let weeksWon = 0;
    const firstDay = this.one<{ d: string }>('SELECT MIN(day) AS d FROM results')?.d;
    if (firstDay) {
      for (let ws = weekStart(firstDay); ws < weekStart(today); ws = addDays(ws, 7)) {
        const top = this.board(ws, addDays(ws, 6))[0];
        if (top && top.profileId === profileId && top.points > 0) weeksWon++;
      }
    }
    return {
      profile,
      totalPoints: Math.round(rows.filter((r) => r.mode !== 'solo').reduce((a, r) => a + Number(r.points), 0) * 100) / 100,
      weeksWon,
      games,
      history: rows.slice(0, 40).map((r) => ({
        day: r.day,
        gameId: r.game_id,
        mode: r.mode,
        display: r.display,
        place: r.place,
        points: Number(r.points),
      })),
    };
  }

  // ---------------------------------------------------------------- hub socket (hibernatable)

  async fetch(req: Request): Promise<Response> {
    const url = new URL(req.url);
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const profileId = url.searchParams.get('profile') ?? '';
    if (!this.getProfile(profileId)) return new Response('Unknown profile', { status: 401 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server, [profileId]);
    server.serializeAttachment({ profileId, activity: null } satisfies SocketTag);
    this.broadcastPresence();
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    if (typeof message !== 'string' || message.length > 500) return;
    let msg: HubClientMsg;
    try {
      msg = JSON.parse(message);
    } catch {
      return;
    }
    if (msg.type === 'activity') {
      const tag = ws.deserializeAttachment() as SocketTag;
      const activity = typeof msg.activity === 'string' ? msg.activity.slice(0, 40) : null;
      if (tag.activity === activity) return;
      ws.serializeAttachment({ ...tag, activity } satisfies SocketTag);
      this.broadcastPresence();
    }
  }

  async webSocketClose(ws: WebSocket) {
    try {
      ws.close();
    } catch {
      /* already closed */
    }
    this.broadcastPresence(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.broadcastPresence(ws);
  }

  private broadcastPresence(exclude?: WebSocket) {
    const seen = new Map<string, string | null>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const tag = ws.deserializeAttachment() as SocketTag | null;
      if (!tag) continue;
      if (!seen.has(tag.profileId) || tag.activity) seen.set(tag.profileId, tag.activity);
    }
    this.broadcast(
      { type: 'presence', online: [...seen].map(([profileId, activity]) => ({ profileId, activity })) },
      exclude,
    );
  }

  private broadcast(msg: HubServerMsg, exclude?: WebSocket) {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      try {
        ws.send(data);
      } catch {
        /* closing */
      }
    }
  }
}
