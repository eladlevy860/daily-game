import { motion } from 'motion/react';
import { CLOSENESS_COLORS, CLOSENESS_LABEL, closeness, formatNumber, withUnit, type GuessProgress, type GuessSummary } from '@shared/games/guess/logic';
import type { Profile } from '@shared/protocol';
import { Avatar } from '@/components/Avatar';

export const GUESS_ACCENT = '#facc15';

export function PointsChip({ points }: { points: number }) {
  const c = closeness(points);
  return (
    <span
      className="rounded-md px-1.5 py-0.5 text-xs font-bold"
      style={{
        background: `${CLOSENESS_COLORS[c]}26`,
        color: CLOSENESS_COLORS[c],
      }}
    >
      {CLOSENESS_LABEL[c]} · +{points}
    </span>
  );
}

/**
 * A log-scale ruler from answer/10 to answer×10 with the answer in the middle and markers for the
 * guesses. Guesses further off sit at the edges.
 */
export function NumberLine({
  answer,
  unit,
  marks,
}: {
  answer: number;
  unit: string;
  marks: {
    id: string;
    value: number | null;
    profile?: Pick<Profile, 'avatar' | 'color' | 'name'>;
    label?: string;
  }[];
}) {
  const pos = (v: number) => Math.min(1, Math.max(0, (Math.log10(v / answer) + 1) / 2));
  const shown = marks.filter((m) => m.value != null);
  // stack markers that would overlap
  const rows: number[] = [];
  const placed = shown
    .map((m) => ({ ...m, x: pos(m.value!) }))
    .sort((a, b) => a.x - b.x)
    .map((m) => {
      let row = 0;
      while (rows[row] != null && m.x - rows[row] < 0.09) row++;
      rows[row] = m.x;
      return { ...m, row };
    });
  const height = 28 + Math.max(1, rows.length) * 30;
  return (
    <div className="px-4">
      <div className="relative w-full select-none" style={{ height: height + 28 }}>
        {/* closeness bands */}
        <div className="absolute inset-x-0 top-0 flex h-full justify-center" style={{ height }}>
          {/* half-widths match the closeness thresholds: pos = (log10(guess/answer) + 1) / 2 */}
          {[
            [0.5, `${CLOSENESS_COLORS.cold}14`],
            [0.184, `${CLOSENESS_COLORS.warm}1f`],
            [0.067, `${CLOSENESS_COLORS.close}33`],
            [0.008, `${CLOSENESS_COLORS.bullseye}aa`],
          ].map(([w, bg]) => (
            <div
              key={String(w)}
              className="absolute top-0 h-full rounded-md"
              style={{
                left: `${50 - Number(w) * 100}%`,
                width: `${Number(w) * 200}%`,
                background: String(bg),
              }}
            />
          ))}
        </div>
        <div className="absolute inset-x-0 h-0.5 bg-white/20" style={{ top: height - 2 }} />
        {placed.map((m, i) => (
          <motion.div
            key={m.id}
            initial={{ left: '50%', opacity: 0, y: -10 }}
            animate={{ left: `${m.x * 100}%`, opacity: 1, y: 0 }}
            transition={{
              delay: 0.2 + i * 0.12,
              type: 'spring',
              stiffness: 120,
              damping: 16,
            }}
            className="absolute -translate-x-1/2"
            style={{ top: height - 30 - m.row * 30 }}
            title={m.label}
          >
            {m.profile ? <Avatar profile={m.profile} size="xs" /> : <span className="block h-4 w-4 rounded-full bg-slate-200" />}
          </motion.div>
        ))}
        <div className="absolute -translate-x-1/2 text-center" style={{ left: '50%', top: height - 6 }}>
          <div className="mx-auto h-3 w-0.5 bg-rose-400" />
          <div className="whitespace-nowrap font-display text-sm text-rose-200">{withUnit(answer, unit)}</div>
        </div>
        <span className="absolute left-0 text-[10px] text-slate-500" style={{ top: height + 4 }}>
          ÷10
        </span>
        <span className="absolute right-0 text-[10px] text-slate-500" style={{ top: height + 4 }}>
          ×10
        </span>
      </div>
    </div>
  );
}

/** Someone's finished game (only shown once you finished yours). */
export function GuessSummaryCard({ summary }: { summary: GuessSummary }) {
  return (
    <ol className="w-full space-y-0.5 text-xs">
      {summary.guesses.map((g, i) => {
        const q = summary.questions[i];
        const c = closeness(g.points);
        return (
          <li key={g.questionId} className="flex items-center gap-1.5" title={`${q?.text} → ${q ? withUnit(q.answer, q.unit) : ''}`}>
            <span className="w-4 text-center">{q?.emoji}</span>
            <span className={`min-w-0 flex-1 truncate ${g.value != null ? '' : 'italic text-slate-500'}`}>{g.value != null ? formatNumber(g.value) : '—'}</span>
            <span className="w-7 text-right font-semibold tabular-nums" style={{ color: CLOSENESS_COLORS[c] }}>
              {g.points}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/** A friend mid-game: closeness per question and points, never the numbers. */
export function GuessProgressView({ progress }: { progress: GuessProgress }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="flex gap-1.5">
        {Array.from({ length: progress.total }, (_, i) => (
          <span
            key={i}
            className="h-3 w-3 rounded-sm"
            style={{
              background: i < progress.points.length ? CLOSENESS_COLORS[closeness(progress.points[i])] : 'rgba(255,255,255,0.1)',
            }}
          />
        ))}
      </div>
      <span className="text-xs font-semibold text-slate-300">
        {progress.done >= progress.total ? 'done' : `question ${progress.done + 1}/${progress.total}`} · {progress.points.reduce((a, b) => a + b, 0)} pts
      </span>
    </div>
  );
}
