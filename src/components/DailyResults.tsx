import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { Lock, Radio } from 'lucide-react';
import type { DailyResults as Results, HubServerMsg, ProgressRow } from '@shared/protocol';
import { api } from '@/lib/api';
import { useHubEvent, useProfiles } from '@/lib/hub';
import { useSession } from '@/lib/store';
import { clientGames } from '@/games/registry.client';
import { Avatar } from './Avatar';
import { formatSeconds } from '@shared/games/wordle/logic';

/**
 * Today's daily for one game:
 *  - live, spoiler-free progress of friends (always visible, pushed over the hub socket)
 *  - full results (answers, times, ranks, points) only once you've finished
 */
export function DailyResults({ gameId, refreshKey }: { gameId: string; refreshKey?: unknown }) {
  const [data, setData] = useState<Results | null>(null);
  const profiles = useProfiles();
  const me = useSession((s) => s.profileId);
  const { Summary, Progress } = clientGames[gameId] ?? {};

  const load = useCallback(() => {
    api<Results>(`/play/${gameId}/results`).then(setData).catch(() => {});
  }, [gameId]);
  useEffect(load, [load, refreshKey]);
  useHubEvent(
    useCallback(
      (m: HubServerMsg) => {
        if (m.type === 'progress' && m.gameId === gameId) {
          setData((d) => {
            if (!d) return d;
            const progress = d.progress.some((p) => p.profileId === m.row.profileId)
              ? d.progress.map((p) => (p.profileId === m.row.profileId ? m.row : p))
              : [...d.progress, m.row];
            return { ...d, progress };
          });
        } else if (m.type === 'refresh' && (m.gameId === gameId || m.reason === 'profiles')) load();
      },
      [gameId, load],
    ),
  );

  if (!data) return null;

  // friends' live boards: everyone while you're still playing; only unfinished ones afterwards
  const live: ProgressRow[] = data.progress.filter((p) => p.profileId !== me && (data.locked || !p.done));

  return (
    <div className="space-y-3">
      {live.length > 0 && Progress && (
        <section className="card p-4">
          <h3 className="mb-3 flex items-center gap-2 font-display text-xl">
            <Radio className="h-5 w-5 animate-pulse text-rose-400" /> Friends right now
          </h3>
          <div className="flex flex-wrap gap-3">
            <AnimatePresence>
              {live.map((p) => (
                <motion.div
                  key={p.profileId}
                  layout
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  className="flex flex-col items-center gap-1.5 rounded-xl bg-black/20 p-2.5"
                >
                  <div className="flex items-center gap-1.5 text-sm">
                    <Avatar profile={profiles[p.profileId]} size="xs" />
                    <span className="max-w-20 truncate font-semibold">{profiles[p.profileId]?.name ?? '?'}</span>
                  </div>
                  <motion.div key={JSON.stringify(p.progress)} initial={{ scale: 0.96 }} animate={{ scale: 1 }}>
                    <Progress progress={p.progress} />
                  </motion.div>
                  <span className="text-xs text-slate-400">{p.done ? '✅ done' : 'playing…'}</span>
                </motion.div>
              ))}
            </AnimatePresence>
          </div>
          {data.locked && (
            <p className="mt-2 text-xs text-slate-500">Progress only. Answers, times and ranks unlock when you finish.</p>
          )}
        </section>
      )}

      {data.locked ? (
        <div className="card flex items-center gap-3 p-4 text-slate-300">
          <Lock className="h-5 w-5 shrink-0 text-indigo-300" />
          <span>
            {data.finishedCount === 0
              ? 'Nobody has finished yet — be the first!'
              : `${data.finishedCount} finished. Finish yours to see how everyone did.`}
          </span>
        </div>
      ) : (
        <section className="card p-4">
          <h3 className="mb-3 font-display text-xl">Today's results</h3>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <AnimatePresence>
              {data.rows.map((r, i) => {
                const p = profiles[r.profileId];
                return (
                  <motion.div
                    key={r.profileId}
                    layout
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: i * 0.05 }}
                    className={`flex flex-col items-center gap-2 rounded-xl p-3 ${r.profileId === me ? 'bg-indigo-500/15 ring-1 ring-indigo-400/40' : 'bg-black/20'}`}
                  >
                    <div className="flex w-full items-center gap-2">
                      <span className="font-display text-lg">{r.place ? (['🥇', '🥈', '🥉'][r.place - 1] ?? `#${r.place}`) : '💀'}</span>
                      <Avatar profile={p} size="xs" />
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p?.name ?? '?'}</span>
                    </div>
                    {Summary && <Summary summary={r.summary} />}
                    <div className="flex w-full justify-between text-xs text-slate-400">
                      <span>
                        {r.display} · {formatSeconds(r.elapsedMs / 1000)}
                      </span>
                      <span className="font-semibold text-slate-200">+{r.points}</span>
                    </div>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>
        </section>
      )}
    </div>
  );
}
