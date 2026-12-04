// Server-side game registry. Adding a game: create worker/games/<id>/server.ts and add one line here.
import type { LiveGame, PuzzleGame } from './types';
import { wordleServer } from './wordle/server';
import { pufferServer } from './puffer/server';

/** solo / daily games */
export const puzzleGames: Record<string, PuzzleGame> = {
  [wordleServer.meta.id]: wordleServer,
};

/** live room games */
export const liveGames: Record<string, LiveGame> = {
  [pufferServer.meta.id]: pufferServer,
};
