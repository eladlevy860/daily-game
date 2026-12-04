import type { ComponentType, LazyExoticComponent } from 'react';
import type { GameMeta } from '@shared/games/types';

export interface PlayProps {
  mode: 'solo' | 'daily';
}

/** Client half of a game module. */
export interface ClientGame {
  meta: GameMeta;
  /** solo + daily play screen */
  Play?: LazyExoticComponent<ComponentType<PlayProps>>;
  /** compact rendering of someone's finished result (grid, answers...) for side-by-side reveals */
  Summary?: ComponentType<{ summary: any }>;
  /** spoiler-free live progress of a friend mid-game (e.g. Wordle colours, no letters) */
  Progress?: ComponentType<{ progress: any }>;
}
