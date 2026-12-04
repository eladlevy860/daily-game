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
  /** Apply a move; return an error string for invalid moves (state unchanged). */
  move(puzzle: P, state: S, move: M): { state: S } | { error: string };
  isDone(state: S): boolean;
  /** Client view. MUST NOT leak the answer unless isDone(state). */
  view(puzzle: P, state: S): V;
  result(puzzle: P, state: S): PuzzleResult;
  /**
   * Spoiler-free live progress shown to friends WHILE they play (e.g. Wordle colours without
   * letters). Must never reveal the answer or anything that helps solve it.
   */
  progress(state: S): unknown;
}
