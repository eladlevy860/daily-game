// Server-side game registry. Adding a game: create worker/games/<id>/server.ts and add one line here.
import type { PuzzleGame } from './types';
import { wordleServer } from './wordle/server';

export const puzzleGames: Record<string, PuzzleGame> = {
  [wordleServer.meta.id]: wordleServer,
};
