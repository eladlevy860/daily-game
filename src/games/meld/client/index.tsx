import { lazy } from 'react';
import { meldMeta } from '@shared/games/meld/meta';
import type { MeldLiveOptions } from '@shared/games/meld/logic';
import { Choice } from '@/components/Choice';
import type { ClientGame } from '../../types';
import { MELD_ACCENT, MeldProgressView, MeldSummaryCard } from './Cards';

function MeldOptions({ options, onChange, disabled }: { options: MeldLiveOptions; onChange: (o: MeldLiveOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <Choice label="Prompts" values={[5, 7, 10]} value={options.prompts} disabled={disabled} accent={MELD_ACCENT} onChange={(prompts) => onChange({ ...options, prompts })} />
      <Choice label="Seconds each" values={[15, 20, 30]} value={options.seconds} disabled={disabled} accent={MELD_ACCENT} onChange={(seconds) => onChange({ ...options, seconds })} fmt={(v) => `${v}s`} />
    </div>
  );
}

export const meldClient: ClientGame = {
  meta: meldMeta,
  Play: lazy(() => import('./MeldGame')),
  Summary: MeldSummaryCard,
  Progress: MeldProgressView,
  Live: lazy(() => import('./MeldLive')),
  LobbyOptions: MeldOptions,
};
