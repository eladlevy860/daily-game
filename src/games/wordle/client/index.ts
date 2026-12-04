import { lazy } from 'react';
import { wordleMeta } from '@shared/games/wordle/meta';
import type { ClientGame } from '../../types';
import { WordleMiniGrid } from './MiniGrid';

export const wordleClient: ClientGame = {
  meta: wordleMeta,
  Play: lazy(() => import('./WordleGame')),
  Summary: WordleMiniGrid,
};
