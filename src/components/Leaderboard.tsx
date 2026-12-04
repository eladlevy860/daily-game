import { motion } from 'motion/react';
import { useState } from 'react';
import type { Leaderboards } from '@shared/protocol';
import { useHub, useProfiles } from '@/lib/hub';
import { Avatar } from './Avatar';

const TABS: { key: keyof Leaderboards; label: string }[] = [
  { key: 'day', label: 'Today' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: 'Month' },
];

export function Leaderboard() {
  const summary = useHub((s) => s.summary);
  const profiles = useProfiles();
  const [tab, setTab] = useState<keyof Leaderboards>('week');
  if (!summary) return null;
  const rows = summary.leaderboards[tab];
  const max = Math.max(1, ...rows.map((r) => r.points));
  return (
    <section className="card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-xl">Leaderboard</h2>
        <div className="flex rounded-lg bg-black/30 p-0.5 text-sm">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`rounded-md px-2.5 py-1 transition ${tab === t.key ? 'bg-indigo-500 text-white' : 'text-slate-400 hover:text-white'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>
      {rows.length === 0 ? (
        <p className="py-6 text-center text-slate-400">No points yet — play a daily to get on the board!</p>
      ) : (
        <ol className="space-y-2">
          {rows.map((r, i) => {
            const p = profiles[r.profileId];
            return (
              <motion.li
                key={r.profileId}
                layout
                initial={{ opacity: 0, x: -10 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.04 }}
                className="flex items-center gap-3"
              >
                <span className="w-6 text-center font-display text-lg text-slate-400">{['🥇', '🥈', '🥉'][i] ?? i + 1}</span>
                <Avatar profile={p} size="sm" crown={summary.champion?.profileId === r.profileId} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate font-semibold">{p?.name ?? '?'}</span>
                    <span className="font-display text-lg tabular-nums">{r.points}</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/5">
                    <motion.div
                      className="h-full rounded-full"
                      style={{ background: p?.color ?? '#6366f1' }}
                      initial={{ width: 0 }}
                      animate={{ width: `${(r.points / max) * 100}%` }}
                      transition={{ duration: 0.6, delay: 0.1 + i * 0.05 }}
                    />
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500">
                    {r.wins} win{r.wins === 1 ? '' : 's'} · {r.played} played
                  </div>
                </div>
              </motion.li>
            );
          })}
        </ol>
      )}
      <p className="mt-3 text-xs text-slate-500">
        Points per game = 1 + players you beat (ties split). Failing or not finishing = 0.
      </p>
    </section>
  );
}
