import type { MeldProgress, MeldSummary } from '@shared/games/meld/logic';
import type { TierExamples } from '@shared/games/rare/logic';
import { Avatar } from '@/components/Avatar';
import { useProfiles } from '@/lib/hub';

export const MELD_ACCENT = '#e879f9';

/** Small stack of avatars for "who said the same". */
export function MatchAvatars({ ids, size = 'xs' }: { ids: string[]; size?: 'xs' | 'sm' }) {
  const profiles = useProfiles();
  if (ids.length === 0) return null;
  return (
    <span className="flex -space-x-1.5">
      {ids.map((id) => (
        <Avatar key={id} profile={profiles[id]} size={size} />
      ))}
    </span>
  );
}

/** Someone's finished daily (only shown once you finished yours). */
export function MeldSummaryCard({ summary }: { summary: MeldSummary }) {
  return (
    <ol className="w-full space-y-1 text-xs">
      {summary.answers.map((a, i) => (
        <li key={a.promptId} className="flex items-center gap-1.5" title={summary.prompts[i]?.text}>
          <span className="w-4 text-center">{summary.prompts[i]?.emoji}</span>
          <span className={`min-w-0 flex-1 truncate ${a.matchedWith.length ? 'font-semibold text-fuchsia-200' : 'text-slate-400'}`}>{a.text || '—'}</span>
          <MatchAvatars ids={a.matchedWith} />
        </li>
      ))}
    </ol>
  );
}

/** A friend mid-game: how far they are. No answers. */
export function MeldProgressView({ progress }: { progress: MeldProgress }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex gap-1.5">
        {Array.from({ length: progress.total }, (_, i) => (
          <span key={i} className="h-3 w-3 rounded-full" style={{ background: i < progress.done ? MELD_ACCENT : 'rgba(255,255,255,0.1)' }} />
        ))}
      </div>
      <span className="text-xs font-semibold text-slate-300">{progress.done >= progress.total ? 'done' : `${progress.done}/${progress.total} answered`}</span>
    </div>
  );
}

/** "Most people say…" */
export function Crowd({ crowd, title = 'Most people say' }: { crowd: TierExamples; title?: string }) {
  const list = crowd.flatMap((t) => t.answers).slice(0, 6);
  if (list.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1 text-xs text-slate-400">
      <span>{title}:</span>
      {list.map((a) => (
        <span key={a} className="rounded-md bg-white/5 px-1.5 py-0.5 text-slate-300">
          {a}
        </span>
      ))}
    </div>
  );
}
