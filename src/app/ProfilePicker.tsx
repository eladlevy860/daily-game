import { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Plus, UserRound } from 'lucide-react';
import { MAX_PROFILES, type Profile } from '@shared/protocol';
import { api } from '@/lib/api';
import { useSession } from '@/lib/store';
import { sfx } from '@/lib/sound';
import { Avatar } from '@/components/Avatar';
import { toast } from '@/components/Toast';

export const AVATARS = ['🦊', '🐸', '🐼', '🐙', '🦄', '🐲', '🐯', '🐧', '🦉', '🐵', '👾', '🤖', '🧙', '🥷', '🦖', '🐝', '🍕', '🌵', '⚡', '🔥', '🎃', '👻', '💎', '🚀'];
export const COLORS = ['#f43f5e', '#f97316', '#eab308', '#22c55e', '#06b6d4', '#3b82f6', '#8b5cf6', '#ec4899', '#14b8a6', '#a3e635'];

export function ProfilePicker() {
  const [profiles, setProfiles] = useState<Profile[] | null>(null);
  const [creating, setCreating] = useState(false);
  const setProfile = useSession((s) => s.setProfile);
  const logout = useSession((s) => s.logout);

  useEffect(() => {
    api<Profile[]>('/profiles')
      .then(setProfiles)
      .catch((e) => toast(e.message, 'error'));
  }, []);

  const pick = (p: Profile) => {
    sfx.join();
    setProfile(p.id);
  };

  const players = profiles?.filter((p) => !p.isGuest) ?? [];
  const full = players.length >= MAX_PROFILES;

  return (
    <div className="flex min-h-dvh items-center justify-center p-6">
      <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="w-full max-w-xl text-center">
        <h1 className="font-display text-4xl">Who are you?</h1>
        <p className="mt-1 text-slate-400">Pick your player. This device will remember you.</p>
        {creating ? (
          <ProfileForm
            onDone={(p) => {
              if (p) pick(p);
              setCreating(false);
            }}
          />
        ) : (
          <>
            <div className="mt-8 grid grid-cols-3 gap-4 sm:grid-cols-4">
              {players.map((p, i) => (
                <motion.button
                  key={p.id}
                  initial={{ opacity: 0, scale: 0.6 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: i * 0.05, type: 'spring' }}
                  whileHover={{ scale: 1.06 }}
                  whileTap={{ scale: 0.95 }}
                  onClick={() => pick(p)}
                  className="flex flex-col items-center gap-2 rounded-2xl p-3 hover:bg-white/5"
                >
                  <Avatar profile={p} size="xl" />
                  <span className="font-semibold">{p.name}</span>
                </motion.button>
              ))}
              {!full && profiles && (
                <button
                  onClick={() => setCreating(true)}
                  className="flex flex-col items-center gap-2 rounded-2xl p-3 text-slate-400 hover:bg-white/5 hover:text-white"
                >
                  <span className="flex h-24 w-24 items-center justify-center rounded-full border-2 border-dashed border-white/20">
                    <Plus className="h-10 w-10" />
                  </span>
                  <span className="font-semibold">Add player</span>
                </button>
              )}
            </div>
            <div className="mt-8 flex justify-center gap-3">
              <button
                className="btn-ghost"
                onClick={async () => {
                  try {
                    pick(await api<Profile>('/profiles', { body: { guest: true } }));
                  } catch (e) {
                    toast((e as Error).message, 'error');
                  }
                }}
              >
                <UserRound className="h-4 w-4" /> Play as guest
              </button>
              <button className="btn-ghost text-slate-400" onClick={logout}>
                Lock
              </button>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              {players.length}/{MAX_PROFILES} players. Guests show up in today's rankings but not on the leaderboards.
            </p>
          </>
        )}
      </motion.div>
    </div>
  );
}

export function ProfileForm({ initial, onDone }: { initial?: Profile; onDone: (p: Profile | null) => void }) {
  const [name, setName] = useState(initial?.name ?? '');
  const [avatar, setAvatar] = useState(initial?.avatar ?? AVATARS[Math.floor(Math.random() * AVATARS.length)]);
  const [color, setColor] = useState(initial?.color ?? COLORS[Math.floor(Math.random() * COLORS.length)]);
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const p = initial
        ? await api<Profile>(`/profiles/${initial.id}`, { method: 'PATCH', body: { name, avatar, color } })
        : await api<Profile>('/profiles', { body: { name, avatar, color } });
      onDone(p);
    } catch (err) {
      toast((err as Error).message, 'error');
      sfx.error();
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="card mx-auto mt-6 max-w-md space-y-4 p-6 text-left">
      <div className="flex items-center gap-4">
        <Avatar profile={{ avatar, color, name }} size="lg" />
        <input className="input" placeholder="Your name" maxLength={16} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="grid grid-cols-8 gap-1.5">
        {AVATARS.map((a) => (
          <button
            type="button"
            key={a}
            onClick={() => setAvatar(a)}
            className={`rounded-lg p-1 text-2xl transition ${a === avatar ? 'bg-white/15 ring-2 ring-indigo-400' : 'hover:bg-white/5'}`}
          >
            {a}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {COLORS.map((c) => (
          <button
            type="button"
            key={c}
            onClick={() => setColor(c)}
            className={`h-8 w-8 rounded-full transition ${c === color ? 'scale-110 ring-2 ring-white' : ''}`}
            style={{ background: c }}
            aria-label={c}
          />
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={() => onDone(null)}>
          Cancel
        </button>
        <button className="btn-primary" disabled={!name.trim() || busy}>
          {initial ? 'Save' : "That's me"}
        </button>
      </div>
    </form>
  );
}
