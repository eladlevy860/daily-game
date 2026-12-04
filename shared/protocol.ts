// Types shared by the client and the Worker API.
import type { GameMeta, GameMode } from './games/types';
import type { RoomListing } from './room';

export interface Profile {
  id: string;
  name: string;
  avatar: string; // emoji
  color: string; // hex
  isGuest: boolean;
}

export const MAX_PROFILES = 6;

export interface PlayView<V = unknown> {
  sessionId: string;
  gameId: string;
  mode: GameMode;
  day: string;
  startedAt: number;
  finishedAt: number | null;
  view: V;
}

export interface ResultRow {
  profileId: string;
  qualified: boolean;
  place: number | null;
  points: number;
  elapsedMs: number;
  /** short human label, e.g. "3/6" */
  display: string;
  summary: unknown;
  finishedAt: number;
}

/** Spoiler-free live progress of one player on today's daily (e.g. Wordle colours, no letters). */
export interface ProgressRow {
  profileId: string;
  progress: unknown;
  done: boolean;
  startedAt: number;
}

export type DailyResults =
  | { locked: true; finishedCount: number; playing: string[]; progress: ProgressRow[] }
  | { locked: false; rows: ResultRow[]; playing: string[]; progress: ProgressRow[] };

export interface LeaderboardRow {
  profileId: string;
  points: number;
  wins: number;
  played: number;
}

export interface Leaderboards {
  day: LeaderboardRow[];
  week: LeaderboardRow[];
  month: LeaderboardRow[];
}

export interface HubGameStatus {
  meta: GameMeta;
  /** profiles that finished today's daily */
  finished: string[];
  /** profiles that started but have not finished */
  started: string[];
}

export interface Champion {
  profileId: string;
  points: number;
  weekStart: string;
}

export interface HubSummary {
  day: string;
  profiles: Profile[];
  games: HubGameStatus[];
  leaderboards: Leaderboards;
  /** champion of LAST week (Sun–Sat), shown with a crown this week */
  champion: Champion | null;
  /** current daily-play streak (days in a row with at least one daily game), per profile */
  streaks: Record<string, number>;
  /** live rooms with people in them, so friends can jump in */
  rooms: RoomListing[];
}

export interface GameStats {
  gameId: string;
  played: number;
  wins: number;
  qualified: number;
  points: number;
  currentStreak: number;
  bestStreak: number;
  /** e.g. Wordle guess distribution: display label -> count */
  distribution: Record<string, number>;
}

export interface ProfileStats {
  profile: Profile;
  totalPoints: number;
  weeksWon: number;
  games: GameStats[];
  history: { day: string; gameId: string; mode: GameMode; display: string; place: number | null; points: number }[];
}

/** Server -> client messages on the hub socket. */
export type HubServerMsg =
  | { type: 'presence'; online: { profileId: string; activity: string | null }[] }
  | { type: 'refresh'; reason: string; profileId?: string; gameId?: string }
  | { type: 'progress'; gameId: string; day: string; row: ProgressRow };

/** Client -> server messages on the hub socket. */
export type HubClientMsg = { type: 'activity'; activity: string | null };
