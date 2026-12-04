import { lazy } from 'react';
import { pufferMeta } from '@shared/games/puffer/meta';
import type { PufferOptions } from '@shared/games/puffer/logic';
import type { ClientGame } from '../../types';

function PufferOptionsForm({ options, onChange, disabled }: { options: PufferOptions; onChange: (o: PufferOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-center justify-between gap-2">
        <span>Rounds</span>
        <span className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              disabled={disabled}
              onClick={() => onChange({ ...options, rounds: n })}
              className={`h-8 w-8 rounded-lg font-bold transition ${options.rounds === n ? 'bg-amber-500 text-ink-900' : 'bg-white/5 hover:bg-white/10'} disabled:opacity-60`}
            >
              {n}
            </button>
          ))}
        </span>
      </label>
      <label className="flex items-center justify-between gap-2">
        <span>
          Strict mode
          <span className="block text-xs text-slate-500">Only answers in our list count</span>
        </span>
        <input
          type="checkbox"
          className="h-5 w-5 accent-amber-500"
          disabled={disabled}
          checked={options.strict}
          onChange={(e) => onChange({ ...options, strict: e.target.checked })}
        />
      </label>
    </div>
  );
}

export const pufferClient: ClientGame = {
  meta: pufferMeta,
  Live: lazy(() => import('./PufferLive')),
  LobbyOptions: PufferOptionsForm,
};
