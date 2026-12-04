import { lazy } from 'react';
import { pufferMeta } from '@shared/games/puffer/meta';
import type { PufferOptions, PufferSpeed } from '@shared/games/puffer/logic';
import type { ClientGame } from '../../types';

const SPEED_LABEL: Record<PufferSpeed, string> = { chill: 'Chill', normal: 'Normal', fast: 'Fast' };

function PufferOptionsForm({ options, onChange, disabled }: { options: PufferOptions; onChange: (o: PufferOptions) => void; disabled: boolean }) {
  const btn = (on: boolean) => `h-8 min-w-8 rounded-lg px-2 font-bold transition ${on ? 'bg-amber-500 text-ink-900' : 'bg-white/5 hover:bg-white/10'} disabled:opacity-60`;
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-center justify-between gap-2">
        <span>Lives</span>
        <span className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} disabled={disabled} onClick={() => onChange({ ...options, lives: n })} className={btn(options.lives === n)}>
              {n}
            </button>
          ))}
        </span>
      </label>
      <label className="flex items-center justify-between gap-2">
        <span>
          Fuse
          <span className="block text-xs text-slate-500">gets shorter every pass</span>
        </span>
        <span className="flex gap-1">
          {(Object.keys(SPEED_LABEL) as PufferSpeed[]).map((s) => (
            <button key={s} disabled={disabled} onClick={() => onChange({ ...options, speed: s })} className={btn(options.speed === s)}>
              {SPEED_LABEL[s]}
            </button>
          ))}
        </span>
      </label>
    </div>
  );
}

export const pufferClient: ClientGame = {
  meta: pufferMeta,
  Live: lazy(() => import('./PufferLive')),
  LobbyOptions: PufferOptionsForm,
};
