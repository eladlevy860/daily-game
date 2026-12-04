import { motion } from 'motion/react';
import { Link } from 'wouter';
import { Calendar, Dumbbell, Flame, Users } from 'lucide-react';
import { useHub, useProfiles } from '@/lib/hub';
import { useSession } from '@/lib/store';
import { Avatar } from '@/components/Avatar';
import { Countdown } from '@/components/Countdown';
import { Leaderboard } from '@/components/Leaderboard';
import { clientGames } from '@/games/registry.client';

export function HubPage() {
  const summary = useHub((s) => s.summary);
  const online = useHub((s) => s.online);
  const profiles = useProfiles();
  const me = useSession((s) => s.profileId);
  if (!summary) return <div className="py-20 text-center text-slate-400">Loading…</div>;

  const champ = summary.champion ? profiles[summary.champion.profileId] : null;
  const myStreak = me ? summary.streaks[me] ?? 0 : 0;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card flex flex-wrap items-center gap-4 p-4">
          <div className="flex-1">
            <div className="text-sm text-slate-400">Today · {summary.day}</div>
            <div className="font-display text-2xl">
              {myStreak > 0 ? (
                <span className="inline-flex items-center gap-1">
                  <Flame className="h-6 w-6 text-orange-400" /> {myStreak}-day streak
                </span>
              ) : (
                "Today's games"
              )}
            </div>
          </div>
          <div className="text-right text-sm text-slate-400">
            New dailies in
            <div className="text-lg text-white">
              <Countdown onRollover={() => void useHub.getState().fetch()} />
            </div>
          </div>
        </motion.section>

        {champ && (
          <motion.section
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            className="card flex items-center gap-4 bg-gradient-to-r from-amber-500/20 to-transparent p-4"
          >
            <Avatar profile={champ} size="lg" crown />
            <div>
              <div className="text-xs uppercase tracking-wider text-amber-300">Champion of the week</div>
              <div className="font-display text-2xl">{champ.name}</div>
              <div className="text-sm text-slate-400">
                {summary.champion!.points} points (week of {summary.champion!.weekStart})
              </div>
            </div>
          </motion.section>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          {summary.games.map((g, i) => {
            const mineDone = me && g.finished.includes(me);
            const client = clientGames[g.meta.id];
            return (
              <motion.section
                key={g.meta.id}
                initial={{ opacity: 0, y: 16 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.05 * i }}
                className="card relative overflow-hidden p-4"
                style={{ backgroundImage: `linear-gradient(135deg, ${g.meta.color}22, transparent 55%)` }}
              >
                <div className="flex items-center gap-2">
                  <span className="text-3xl">{g.meta.emoji}</span>
                  <div>
                    <h3 className="font-display text-xl">{g.meta.name}</h3>
                    <p className="text-sm text-slate-400">{g.meta.tagline}</p>
                  </div>
                </div>
                {g.meta.modes.includes('daily') && (
                  <div className="mt-3 flex min-h-8 flex-wrap items-center gap-1.5">
                    {summary.profiles
                      .filter((p) => g.finished.includes(p.id) || g.started.includes(p.id))
                      .map((p) => (
                        <span key={p.id} className="relative" title={`${p.name}: ${g.finished.includes(p.id) ? 'finished' : 'playing'}`}>
                          <Avatar profile={p} size="sm" dim={!g.finished.includes(p.id)} />
                          {g.finished.includes(p.id) && <span className="absolute -bottom-1 -right-1 text-xs">✅</span>}
                        </span>
                      ))}
                    {g.finished.length + g.started.length === 0 && <span className="text-sm text-slate-500">Nobody has played yet today</span>}
                  </div>
                )}
                <div className="mt-3 flex flex-wrap gap-2">
                  {g.meta.modes.includes('daily') && client?.Play && (
                    <Link href={`/play/${g.meta.id}/daily`} className={mineDone ? 'btn-ghost' : 'btn-primary'}>
                      <Calendar className="h-4 w-4" /> {mineDone ? 'See results' : 'Daily challenge'}
                    </Link>
                  )}
                  {g.meta.modes.includes('solo') && client?.Play && (
                    <Link href={`/play/${g.meta.id}/solo`} className="btn-ghost">
                      <Dumbbell className="h-4 w-4" /> Solo
                    </Link>
                  )}
                  {g.meta.modes.includes('live') && (
                    <span className="btn-ghost opacity-50" title="Coming in phase 2">
                      <Users className="h-4 w-4" /> Live room
                    </span>
                  )}
                </div>
              </motion.section>
            );
          })}
        </div>
      </div>

      <aside className="space-y-4">
        <section className="card p-4">
          <h2 className="mb-3 font-display text-xl">The group</h2>
          <ul className="space-y-2">
            {summary.profiles.map((p) => {
              const on = online.find((o) => o.profileId === p.id);
              return (
                <li key={p.id}>
                  <Link href={`/profile/${p.id}`} className="flex items-center gap-3 rounded-lg p-1 hover:bg-white/5">
                    <span className="relative">
                      <Avatar profile={p} size="sm" crown={summary.champion?.profileId === p.id} />
                      <span
                        className={`absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full border-2 border-ink-800 ${on ? 'bg-emerald-400' : 'bg-slate-600'}`}
                      />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-semibold">
                        {p.name} {p.isGuest && <span className="text-xs text-slate-500">(guest)</span>}
                      </div>
                      <div className="truncate text-xs text-slate-400">{on ? (on.activity ? `Playing ${on.activity}` : 'Online') : 'Offline'}</div>
                    </div>
                    {(summary.streaks[p.id] ?? 0) > 0 && (
                      <span className="flex items-center text-sm text-orange-300">
                        <Flame className="h-4 w-4" />
                        {summary.streaks[p.id]}
                      </span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
        <Leaderboard />
      </aside>
    </div>
  );
}
