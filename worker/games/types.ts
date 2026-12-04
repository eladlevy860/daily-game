import type { GameMeta } from '../../shared/games/types';
import type { Rng } from '../../shared/rng';

export interface PuzzleResult {
  /** solved / completed successfully */
  qualified: boolean;
  /** lower is better; elapsed time is appended automatically as the final tiebreak */
  sortKey: number[];
  /** short label like "4/6" or "X/6" */
  display: string;
  /** shown to other players once they have finished (grids, answers...) */
  summary: unknown;
}

/**
 * Server half of a solo/daily ("puzzle") game. P = puzzle (contains the answer, never sent),
 * S = player state (stored server-side), M = a move, V = what the client sees.
 */
export interface PuzzleGame<P = any, S = any, M = any, V = any> {
  meta: GameMeta;
  /** Deterministic: same seed => same puzzle. Daily seeds come from dailySeed(secret, id, day). */
  generateDaily(ctx: { secret: string; day: string }): P;
  generateSolo(rng: Rng): P;
  initState(puzzle: P): S;
  /** Apply a move; return an error string for invalid moves (state unchanged). ctx.now = server time. */
  move(puzzle: P, state: S, move: M, ctx: PlayCtx): { state: S } | { error: string };
  isDone(state: S): boolean;
  /** Client view. MUST NOT leak the answer unless isDone(state). */
  view(puzzle: P, state: S, ctx: PlayCtx): V;
  result(puzzle: P, state: S): PuzzleResult;
  /**
   * Spoiler-free live progress shown to friends WHILE they play (e.g. Wordle colours without
   * letters). Must never reveal the answer or anything that helps solve it.
   */
  progress(state: S): unknown;
  /**
   * Optional: scores that depend on the other players (e.g. Rare Answers halves shared answers).
   * Called with every finished player's stored result whenever the daily match is re-ranked;
   * returns the new result per player (same shape as result()).
   */
  groupAdjust?(results: { profileId: string; summary: unknown }[]): Record<string, Omit<PuzzleResult, 'qualified'>>;
}

export interface PlayCtx {
  now: number;
}

// ------------------------------------------------------------------ live (room) games

export interface LiveCtx {
  now: number;
  rng: Rng;
  /** content ids (prompts, questions) used by today's dailies: live games skip them (no spoilers) */
  avoid?: string[];
}

export interface LiveOutcome {
  /** groups of profile ids, best first (ties share a group) */
  placements: string[][];
  /** short label per player, e.g. "14 pts" */
  display: Record<string, string>;
  summary?: unknown;
}

/**
 * Server half of a live game: a pure, JSON-serialisable state machine hosted by RoomDO.
 * The room persists state after every call and wakes the engine with a DO alarm at nextWake().
 */
export interface LiveGame<S = any, A = any, O = any> {
  meta: GameMeta;
  defaultOptions: O;
  sanitizeOptions(raw: unknown, playerCount: number): O;
  init(players: string[], options: O, ctx: LiveCtx): S;
  action(state: S, playerId: string, action: A, ctx: LiveCtx): S | { error: string };
  /** Called when ctx.now >= nextWake(state). */
  tick(state: S, ctx: LiveCtx): S;
  nextWake(state: S): number | null;
  /** Player left or timed out: remove them from play. */
  removePlayer(state: S, playerId: string, ctx: LiveCtx): S;
  /** What one viewer may see (hidden fuse, unrevealed answers... stripped). */
  view(state: S, viewerId: string, now: number): unknown;
  /** Non-null once the game is over. */
  outcome(state: S): LiveOutcome | null;
}
