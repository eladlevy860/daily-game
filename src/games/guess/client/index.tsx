import { lazy } from 'react';
import { guessMeta } from '@shared/games/guess/meta';
import type { GuessLiveOptions } from '@shared/games/guess/logic';
import { Choice } from '@/components/Choice';
import type { ClientGame } from '../../types';
import { GUESS_ACCENT, GuessProgressView, GuessSummaryCard } from './Cards';

function GuessOptions({ options, onChange, disabled }: { options: GuessLiveOptions; onChange: (o: GuessLiveOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <Choice label="Questions" values={[5, 7, 10]} value={options.questions} disabled={disabled} accent={GUESS_ACCENT} onChange={(questions) => onChange({ ...options, questions })} />
      <Choice label="Seconds each" values={[20, 30, 45]} value={options.seconds} disabled={disabled} accent={GUESS_ACCENT} onChange={(seconds) => onChange({ ...options, seconds })} fmt={(v) => `${v}s`} />
    </div>
  );
}

export const guessClient: ClientGame = {
  meta: guessMeta,
  Play: lazy(() => import('./GuessGame')),
  Summary: GuessSummaryCard,
  Progress: GuessProgressView,
  Live: lazy(() => import('./GuessLive')),
  LobbyOptions: GuessOptions,
};
