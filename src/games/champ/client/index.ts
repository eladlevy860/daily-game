import { lazy } from 'react';
import { champMeta } from '@shared/games/champ/meta';
import type { ClientGame } from '../../types';
import { ChampProgressView, ChampSummaryCard } from './Cards';

export const champClient: ClientGame = {
  meta: champMeta,
  Play: lazy(() => import('./ChampGame')),
  Summary: ChampSummaryCard,
  Progress: ChampProgressView,
};
