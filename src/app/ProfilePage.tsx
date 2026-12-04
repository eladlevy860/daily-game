import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Flame, Pencil, Trophy } from 'lucide-react';
import type { ProfileStats } from '@shared/protocol';
import { gameMeta } from '@shared/games';
import { api } from '@/lib/api';
import { useHub } from '@/lib/hub';
import { useSession } from '@/lib/store';
import { Avatar } from '@/components/Avatar';
import { toast } from '@/components/Toast';
import { ProfileForm } from './ProfilePicker';

export function ProfilePage({ id }: { id: string }) {
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [editing, setEditing] = useState(false);
  const me = useSession((s) => s.profileId);
  const champion = useHub((s) => s.summary?.champion?.profileId);

  useEffect(() => {
    setStats(null);
    api<ProfileStats>(`/profiles/${id}`)
      .then(setStats)
      .catch((e) => toast(e.message, 'error'));
  }, [id, editing]);

  if (!stats) return <div className="py-20 text-center text-slate-400">Loading…</div>;
  const { profile } = stats;

  if (editing)
    return (
      <ProfileForm
        initial={profile}
        onDone={(p) => {
          setEditing(false);
          if (p) void useHub.getState().fetch();
        }}
      />
    );

  return (
    <div className="space-y-4">
      <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card flex items-center gap-4 p-5">
        <Avatar profile={profile} size="xl" crown={champion === profile.id} />
        <div className="flex-1">
          <h1 className="font-display text-3xl">{profile.name}</h1>
          <div className="mt-1 flex flex-wrap gap-3 text-sm text-slate-300">
            <span>{stats.totalPoints} total points</span>
            <span className="flex items-center gap-1">
              <Trophy className="h-4 w-4 text-amber-300" /> {stats.weeksWon} week{stats.weeksWon === 1 ? '' : 's'} won
            </span>
          </div>
        </div>
        {me === profile.id && !profile.isGuest && (
          <button className="btn-ghost" onClick={() => setEditing(true)}>
            <Pencil className="h-4 w-4" /> Edit
          </button>
        )}
      </motion.section>

      <div className="grid gap-4 sm:grid-cols-2">
        {stats.games.map((g) => {
          const meta = gameMeta(g.gameId);
          const dist = Object.entries(g.distribution).sort(([a], [b]) => a.localeCompare(b));
          const max = Math.max(1, ...dist.map(([, n]) => n));
          return (
            <section key={g.gameId} className="card p-4">
              <h2 className="font-display text-xl">
                {meta?.emoji} {meta?.name}
              </h2>
              <div className="mt-3 grid grid-cols-4 gap-2 text-center">
                <Stat label="Played" value={g.played} />
                <Stat label="Wins" value={g.wins} />
                <Stat label="Streak" value={g.currentStreak} icon={<Flame className="h-4 w-4 text-orange-400" />} />
                <Stat label="Best" value={g.bestStreak} />
              </div>
              {dist.length > 0 && (
                <div className="mt-4 space-y-1">
                  {dist.map(([label, n]) => (
                    <div key={label} className="flex items-center gap-2 text-sm">
                      <span className="w-10 text-right text-slate-400">{label}</span>
                      <div className="h-5 flex-1">
                        <motion.div
                          className="flex h-full items-center justify-end rounded bg-indigo-500 px-1.5 text-xs font-bold"
                          initial={{ width: 0 }}
                          animate={{ width: `${Math.max(8, (n / max) * 100)}%` }}
                        >
                          {n}
                        </motion.div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          );
        })}
      </div>

      <section className="card p-4">
        <h2 className="mb-2 font-display text-xl">Recent games</h2>
        {stats.history.length === 0 ? (
          <p className="text-slate-400">No games yet.</p>
        ) : (
          <ul className="divide-y divide-white/5">
            {stats.history.map((h, i) => {
              const meta = gameMeta(h.gameId);
              return (
                <li key={i} className="flex items-center gap-3 py-2 text-sm">
                  <span className="w-24 text-slate-400">{h.day}</span>
                  <span className="flex-1">
                    {meta?.emoji} {meta?.name} <span className="text-xs uppercase text-slate-500">{h.mode}</span>
                  </span>
                  <span className="w-12 text-right">{h.display}</span>
                  <span className="w-16 text-right text-slate-400">{h.mode === 'solo' ? '' : h.place ? `#${h.place} · +${h.points}` : '+0'}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

function Stat({ label, value, icon }: { label: string; value: number; icon?: React.ReactNode }) {
  return (
    <div className="rounded-xl bg-black/20 p-2">
      <div className="flex items-center justify-center gap-1 font-display text-2xl">
        {icon}
        {value}
      </div>
      <div className="text-xs text-slate-400">{label}</div>
    </div>
  );
}
