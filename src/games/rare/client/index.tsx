import { lazy } from 'react';
import { rareMeta } from '@shared/games/rare/meta';
import type { RareLiveOptions } from '@shared/games/rare/logic';
import type { ClientGame } from '../../types';
import { RareProgressView, RareSummaryCard } from './Cards';

function Choice<T extends number>({ label, values, value, onChange, disabled, fmt }: { label: string; values: T[]; value: T; onChange: (v: T) => void; disabled: boolean; fmt?: (v: T) => string }) {
  return (
    <label className="flex items-center justify-between gap-2">
      <span>{label}</span>
      <span className="flex gap-1">
        {values.map((n) => (
          <button
            key={n}
            disabled={disabled}
            onClick={() => onChange(n)}
            className={`h-8 min-w-8 rounded-lg px-1.5 font-bold transition ${value === n ? 'bg-cyan-500 text-ink-900' : 'bg-white/5 hover:bg-white/10'} disabled:opacity-60`}
          >
            {fmt ? fmt(n) : n}
          </button>
        ))}
      </span>
    </label>
  );
}

function RareOptions({ options, onChange, disabled }: { options: RareLiveOptions; onChange: (o: RareLiveOptions) => void; disabled: boolean }) {
  return (
    <div className="space-y-3 text-sm">
      <Choice label="Prompts" values={[5, 7, 10]} value={options.prompts} disabled={disabled} onChange={(prompts) => onChange({ ...options, prompts })} />
      <Choice label="Seconds each" values={[15, 25, 40]} value={options.seconds} disabled={disabled} onChange={(seconds) => onChange({ ...options, seconds })} fmt={(v) => `${v}s`} />
    </div>
  );
}

export const rareClient: ClientGame = {
  meta: rareMeta,
  Play: lazy(() => import('./RareGame')),
  Summary: RareSummaryCard,
  Progress: RareProgressView,
  Live: lazy(() => import('./RareLive')),
  LobbyOptions: RareOptions,
};
