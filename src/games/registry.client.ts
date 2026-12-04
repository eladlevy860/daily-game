// Client-side game registry. Adding a game: create src/games/<id>/client/ and add one line here.
import type { ClientGame } from './types';
import { wordleClient } from './wordle/client';
import { pufferClient } from './puffer/client';

export const clientGames: Record<string, ClientGame> = {
  [wordleClient.meta.id]: wordleClient,
  [pufferClient.meta.id]: pufferClient,
};
