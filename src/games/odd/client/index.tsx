import { lazy } from 'react';
import { oddMeta } from '@shared/games/odd/meta';
import type { OddOptions } from '@shared/games/odd/logic';
import { Choice } from '@/components/Choice';
import type { ClientGame } from '../../types';

const ACCENT = '#34d399';

function OddOptionsForm({ options, onChange, disabled }: { options: OddOptions; onChange: (o: OddOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <Choice label="Rounds" hint="a new odd one out each round" values={[3, 5, 7]} value={options.rounds} disabled={disabled} accent={ACCENT} onChange={(rounds) => onChange({ ...options, rounds })} />
      <Choice label="Clues each" values={[1, 2]} value={options.clueLaps} disabled={disabled} accent={ACCENT} onChange={(clueLaps) => onChange({ ...options, clueLaps })} />
      <Choice label="Seconds per clue" values={[20, 30, 45]} value={options.clueSeconds} disabled={disabled} accent={ACCENT} onChange={(clueSeconds) => onChange({ ...options, clueSeconds })} fmt={(v) => `${v}s`} />
    </div>
  );
}

export const oddClient: ClientGame = {
  meta: oddMeta,
  Live: lazy(() => import('./OddLive')),
  LobbyOptions: OddOptionsForm,
};
