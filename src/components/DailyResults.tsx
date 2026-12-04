import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useEffect, useState } from 'react';
import { Lock } from 'lucide-react';
import type { DailyResults as Results, HubServerMsg } from '@shared/protocol';
import { api } from '@/lib/api';
import { useHubEvent, useProfiles } from '@/lib/hub';
import { useSession } from '@/lib/store';
import { clientGames } from '@/games/registry.client';
import { Avatar } from './Avatar';
import { formatSeconds } from '@shared/games/wordle/logic';

/** Everyone's results for today's daily. Locked (spoiler-free) until you finish. Live-updates. */
export function DailyResults({ gameId, refreshKey }: { gameId: string; refreshKey?: unknown }) {
  const [data, setData] = useState<Results | null>(null);
  const profiles = useProfiles();
  const me = useSession((s) => s.profileId);
  const Summary = clientGames[gameId]?.Summary;

  const load = useCallback(() => {
    api<Results>(`/play/${gameId}/results`).then(setData).catch(() => {});
  }, [gameId]);
  useEffect(load, [load, refreshKey]);
  useHubEvent(
    useCallback(
      (m: HubServerMsg) => {
        if (m.type === 'refresh' && (m.gameId === gameId || m.reason === 'profiles')) load();
      },
      [gameId, load],
    ),
  );

  if (!data) return null;
  if (data.locked)
    return (
      <div className="card flex items-center gap-3 p-4 text-slate-300">
        <Lock className="h-5 w-5 shrink-0 text-indigo-300" />
        <span>
          {data.finishedCount === 0
            ? 'Nobody has finished yet — be the first!'
            : `${data.finishedCount} finished. Finish yours to see how everyone did (no spoilers).`}
        </span>
      </div>
    );

  return (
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
      {data.playing.length > 0 && (
        <p className="mt-3 flex items-center gap-1 text-sm text-slate-400">
          Still playing:{' '}
          {data.playing.map((id) => (
            <Avatar key={id} profile={profiles[id]} size="xs" />
          ))}
        </p>
      )}
    </section>
  );
}
