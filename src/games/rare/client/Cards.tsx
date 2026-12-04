import type { RareProgress, RareSummary } from '@shared/games/rare/logic';
import { TIER_COLORS } from '@shared/games/rare/logic';
import { TierGem, TwistTag } from './Tier';

/** Someone's finished game (only shown once you finished yours). */
export function RareSummaryCard({ summary }: { summary: RareSummary }) {
  return (
    <ol className="w-full space-y-0.5 text-xs">
      {summary.answers.map((a, i) => (
        <li key={a.promptId} className="flex items-center gap-1.5" title={summary.prompts[i]?.text}>
          <span className="w-4 text-center">{summary.prompts[i]?.emoji}</span>
          <TierGem tier={a.tier} size={8} />
          <span className={`min-w-0 flex-1 truncate ${a.text ? '' : 'italic text-slate-500'}`}>{a.text || '—'}</span>
          <TwistTag twist={a.twist} sharedWith={a.sharedWith} />
          <span className="w-7 text-right font-semibold tabular-nums" style={{ color: TIER_COLORS[a.tier] }}>
            {a.points}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** A friend mid-game: tier gems and points, never the answers. */
export function RareProgressView({ progress }: { progress: RareProgress }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex gap-1.5">
        {Array.from({ length: progress.total }, (_, i) =>
          i < progress.tiers.length ? <TierGem key={i} tier={progress.tiers[i]} size={11} /> : <span key={i} className="h-[11px] w-[11px] rotate-45 rounded-[3px] bg-white/10" />,
        )}
      </div>
      <span className="text-xs font-semibold text-slate-300">
        {progress.done >= progress.total ? 'done' : `prompt ${progress.done + 1}/${progress.total}`} · {progress.points} pts
      </span>
    </div>
  );
}
