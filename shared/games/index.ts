// Public list of all games (metadata only — safe for the client bundle).
// Adding a game: add its meta here, plus its server module and client module registries.
import type { GameMeta } from './types';
import { wordleMeta } from './wordle/meta';
import { pufferMeta } from './puffer/meta';
import { rareMeta } from './rare/meta';
import { champMeta } from './champ/meta';
import { meldMeta } from './meld/meta';
import { guessMeta } from './guess/meta';
import { oddMeta } from './odd/meta';
import { dialMeta } from './dial/meta';

export const ALL_GAMES: GameMeta[] = [wordleMeta, rareMeta, champMeta, meldMeta, guessMeta, pufferMeta, oddMeta, dialMeta];

export const gameMeta = (id: string): GameMeta | undefined => ALL_GAMES.find((g) => g.id === id);
