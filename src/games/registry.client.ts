// Client-side game registry. Adding a game: create src/games/<id>/client/ and add one line here.
import type { ClientGame } from './types';
import { wordleClient } from './wordle/client';
import { pufferClient } from './puffer/client';
import { rareClient } from './rare/client';
import { champClient } from './champ/client';
import { meldClient } from './meld/client';
import { guessClient } from './guess/client';
import { oddClient } from './odd/client';
import { dialClient } from './dial/client';

export const clientGames: Record<string, ClientGame> = {
  [wordleClient.meta.id]: wordleClient,
  [rareClient.meta.id]: rareClient,
  [champClient.meta.id]: champClient,
  [meldClient.meta.id]: meldClient,
  [guessClient.meta.id]: guessClient,
  [pufferClient.meta.id]: pufferClient,
  [oddClient.meta.id]: oddClient,
  [dialClient.meta.id]: dialClient,
};
