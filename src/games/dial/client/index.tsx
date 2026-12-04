import { lazy } from 'react';
import { dialMeta } from '@shared/games/dial/meta';
import type { DialOptions } from '@shared/games/dial/logic';
import { Choice } from '@/components/Choice';
import type { ClientGame } from '../../types';

const ACCENT = '#fb7185';

function DialOptionsForm({ options, onChange, disabled }: { options: DialOptions; onChange: (o: DialOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <Choice label="Turns as Tuner" hint="per player" values={[1, 2]} value={options.laps} disabled={disabled} accent={ACCENT} onChange={(laps) => onChange({ ...options, laps })} />
      <Choice label="Time for the clue" values={[45, 60, 90]} value={options.clueSeconds} disabled={disabled} accent={ACCENT} onChange={(clueSeconds) => onChange({ ...options, clueSeconds })} fmt={(v) => `${v}s`} />
      <Choice label="Time to tune" values={[20, 30, 45]} value={options.guessSeconds} disabled={disabled} accent={ACCENT} onChange={(guessSeconds) => onChange({ ...options, guessSeconds })} fmt={(v) => `${v}s`} />
    </div>
  );
}

export const dialClient: ClientGame = {
  meta: dialMeta,
  Live: lazy(() => import('./DialLive')),
  LobbyOptions: DialOptionsForm,
};
