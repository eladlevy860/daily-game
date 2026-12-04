import type { ChampProgress, ChampSummary, Verdict } from '@shared/games/champ/logic';
import { iconUrl } from './icons';

export const VERDICT_BG: Record<Verdict, string> = {
  correct: 'bg-emerald-500',
  partial: 'bg-orange-500',
  wrong: 'bg-rose-600',
};

function Squares({ verdicts, size = 9 }: { verdicts: Verdict[]; size?: number }) {
  return (
    <div className="flex gap-0.5">
      {verdicts.map((v, i) => (
        <span key={i} className={`rounded-[2px] ${VERDICT_BG[v]}`} style={{ width: size, height: size }} />
      ))}
    </div>
  );
}

/** A friend mid-game: one row of coloured squares per guess, never champion names. */
export function ChampProgressView({ progress }: { progress: ChampProgress }) {
  const rows = progress.rows.slice(-6);
  const hidden = progress.rows.length - rows.length;
  return (
    <div className="flex flex-col items-center gap-0.5">
      {hidden > 0 && <span className="text-[10px] text-slate-500">+{hidden} more</span>}
      {rows.map((r, i) => (
        <Squares key={i} verdicts={r} />
      ))}
      {progress.rows.length === 0 && <span className="text-xs text-slate-500">no guesses yet</span>}
      <span className="mt-1 text-xs font-semibold text-slate-300">
        {progress.rows.length} {progress.rows.length === 1 ? 'guess' : 'guesses'}
        {progress.solved ? ' · solved' : ''}
      </span>
    </div>
  );
}

/** Someone's finished game (only shown once you finished yours). */
export function ChampSummaryCard({ summary }: { summary: ChampSummary }) {
  const rows = summary.rows.slice(-6);
  return (
    <ol className="space-y-0.5">
      {summary.rows.length > rows.length && <li className="text-center text-[10px] text-slate-500">+{summary.rows.length - rows.length} earlier</li>}
      {rows.map((r) => (
        <li key={r.id} className="flex items-center gap-1.5" title={r.name}>
          <img src={iconUrl(r.id)} alt="" className="h-4 w-4 rounded-sm" loading="lazy" />
          <Squares verdicts={r.verdicts} />
        </li>
      ))}
    </ol>
  );
}
