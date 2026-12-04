// Server-side game registry. Adding a game: create worker/games/<id>/server.ts and add one line here.
import type { LiveGame, PuzzleGame } from './types';
import { wordleServer } from './wordle/server';
import { pufferServer } from './puffer/server';
import { rareServer } from './rare/server';
import { rareLive } from './rare/live';
import { champServer } from './champ/server';
import { meldServer } from './meld/server';
import { meldLive } from './meld/live';
import { guessServer } from './guess/server';
import { guessLive } from './guess/live';
import { oddLive } from './odd/live';
import { dialLive } from './dial/live';

/** solo / daily games */
export const puzzleGames: Record<string, PuzzleGame> = {
  [wordleServer.meta.id]: wordleServer,
  [rareServer.meta.id]: rareServer,
  [champServer.meta.id]: champServer,
  [meldServer.meta.id]: meldServer,
  [guessServer.meta.id]: guessServer,
};

/** live room games */
export const liveGames: Record<string, LiveGame> = {
  [pufferServer.meta.id]: pufferServer,
  [rareLive.meta.id]: rareLive,
  [meldLive.meta.id]: meldLive,
  [guessLive.meta.id]: guessLive,
  [oddLive.meta.id]: oddLive,
  [dialLive.meta.id]: dialLive,
};
