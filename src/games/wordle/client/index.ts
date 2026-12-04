import { lazy } from 'react';
import { wordleMeta } from '@shared/games/wordle/meta';
import type { ClientGame } from '../../types';
import { WordleMiniGrid, WordleProgressGrid } from './MiniGrid';

export const wordleClient: ClientGame = {
  meta: wordleMeta,
  Play: lazy(() => import('./WordleGame')),
  Summary: WordleMiniGrid,
  Progress: WordleProgressGrid,
};
