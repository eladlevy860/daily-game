import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Lock, Send } from 'lucide-react';
import { DIAL_CLUE_MAX, DIAL_REVEAL_MS, type DialView } from '@shared/games/dial/logic';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import { useNow } from '@/lib/useNow';
import type { LiveProps } from '../../types';
import { Dial } from './Dial';

export default function DialLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as DialView;
  const now = useNow(200, conn.clockOffset);
  const byId = useMemo(() => Object.fromEntries(room.players.map((p) => [p.id, p])), [room.players]);
  const name = (id: string) => (id === me ? 'You' : (byId[id]?.name ?? '?'));
  const left = Math.max(0, g.endsAt - now);
  const secs = Math.ceil(left / 1000);
  const total = g.phase === 'clue' ? g.clueSeconds * 1000 : g.phase === 'guess' ? g.guessSeconds * 1000 : DIAL_REVEAL_MS;
  const seated = g.players.includes(me) && !g.left.includes(me);
  const iTune = g.tuner === me;
  const [pos, setPos] = useState(50);
  const [clue, setClue] = useState('');
  const clueRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPos(50);
    setClue('');
    if (g.phase === 'clue') {
      sfx.join();
      if (g.tuner === me) setTimeout(() => clueRef.current?.focus(), 50);
    }
  }, [g.round]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (g.phase === 'guess') sfx.click();
    if (g.phase === 'reveal' && g.last) {
      const mine = g.last.points[me] ?? 0;
      if (mine >= 3) sfx.win();
      else if (mine > 0) sfx.join();
      else sfx.lose();
    }
  }, [g.phase]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const myMove = (g.phase === 'clue' && iTune) || (g.phase === 'guess' && !iTune && g.mine == null && seated);
    if (myMove && secs > 0 && secs <= 5) sfx.tick();
  }, [secs]); // eslint-disable-line react-hooks/exhaustive-deps

  const lockedCount = g.locked.length;
  useEffect(() => {
    if (lockedCount > 0) sfx.key();
  }, [lockedCount]);

  const guessers = g.players.filter((p) => !g.left.includes(p) && p !== g.tuner);
  const ranked = [...g.players].sort((a, b) => (g.totals[b] ?? 0) - (g.totals[a] ?? 0));
  const last = g.phase === 'reveal' || g.phase === 'done' ? g.last : null;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card space-y-3 overflow-hidden p-4 sm:p-5">
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>
            Round {g.round + 1}/{g.rounds}
          </span>
          <span className="flex items-center gap-1.5">
            <Avatar profile={byId[g.tuner]} size="xs" /> {iTune ? 'You are' : `${name(g.tuner)} is`} the Tuner
          </span>
          <span className="font-mono tabular-nums">{g.phase === 'done' ? 'final' : `${secs}s`}</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
          <div className={`h-full rounded-full transition-[width] duration-200 ${secs <= 5 ? 'bg-rose-400' : 'bg-pink-400'}`} style={{ width: `${Math.min(100, (left / total) * 100)}%` }} />
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={`${g.round}-${g.phase === 'reveal'}`} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-3">
            {/* clue banner */}
            <div className="min-h-14 text-center">
              {g.clue ? (
                <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 260, damping: 14 }}>
                  <div className="text-xs uppercase tracking-wider text-slate-500">Clue</div>
                  <div className="font-display text-3xl text-pink-200">“{g.clue}”</div>
                </motion.div>
              ) : last ? (
                <div className="font-display text-2xl text-slate-400">{name(g.tuner)} ran out of time. Skipped!</div>
              ) : iTune ? (
                <div className="text-slate-300">
                  The target is in the <b className="text-rose-300">red zone</b>. Give a clue that sits right there on the scale.
                </div>
              ) : (
                <div className="text-slate-400">
                  <b className="text-slate-200">{name(g.tuner)}</b> is thinking of a clue…
                </div>
              )}
            </div>

            <Dial
              left={g.spectrum.left}
              right={g.spectrum.right}
              target={last ? last.target : g.target}
              value={last ? null : iTune ? null : g.mine ?? (g.phase === 'guess' && seated ? pos : null)}
              onChange={g.phase === 'guess' && seated && !iTune && g.mine == null ? setPos : undefined}
              needles={
                last
                  ? Object.entries(last.guesses)
                      .filter(([, v]) => v != null)
                      .map(([id, v]) => ({ id, value: v!, profile: byId[id] }))
                  : []
              }
            />

            {g.phase === 'clue' && iTune && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (clue.trim()) act({ type: 'clue', text: clue });
                }}
                className="flex gap-2"
                key={conn.lastError?.at}
              >
                <input
                  ref={clueRef}
                  className={`input ${conn.lastError ? 'animate-shake' : ''}`}
                  placeholder="Your clue (a word or a phrase)"
                  value={clue}
                  maxLength={DIAL_CLUE_MAX}
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  onChange={(e) => setClue(e.target.value)}
                />
                <button className="btn-primary bg-pink-600 shadow-pink-500/25 hover:bg-pink-500" disabled={!clue.trim()}>
                  <Send className="h-5 w-5" />
                </button>
              </form>
            )}

            {g.phase === 'guess' && seated && !iTune && (
              <div className="flex justify-center">
                {g.mine != null ? (
                  <span className="flex items-center gap-2 text-lg">
                    <Lock className="h-4 w-4 text-emerald-300" /> Locked in
                  </span>
                ) : (
                  <button
                    className="btn-primary bg-pink-600 px-8 text-lg shadow-pink-500/25 hover:bg-pink-500"
                    onClick={() => {
                      sfx.click();
                      act({ type: 'guess', value: pos });
                    }}
                  >
                    <Lock className="h-5 w-5" /> Lock in
                  </button>
                )}
              </div>
            )}
            {g.phase === 'guess' && iTune && <p className="text-center text-sm text-slate-400">Everyone is tuning in on your clue…</p>}

            {(g.phase === 'guess' || g.phase === 'clue') && (
              <div className="flex flex-wrap justify-center gap-3">
                {guessers.map((p) => {
                  const done = g.locked.includes(p);
                  return (
                    <div key={p} className="flex flex-col items-center gap-1">
                      <div className="relative">
                        <Avatar profile={byId[p]} size="md" dim={!done} />
                        {done && (
                          <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="absolute -bottom-1 -right-1 rounded-full bg-emerald-500 p-0.5">
                            <Check className="h-3 w-3 text-white" />
                          </motion.span>
                        )}
                      </div>
                      <span className="max-w-16 truncate text-xs text-slate-400">{name(p)}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {last && last.clue != null && (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {Object.entries(last.points)
                  .sort((a, b) => b[1] - a[1])
                  .map(([p, pts], i) => (
                    <motion.div
                      key={p}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.5 + i * 0.1 }}
                      className={`flex items-center gap-2 rounded-xl p-2 ${p === last.tuner ? 'bg-pink-500/15 ring-1 ring-pink-400/40' : 'bg-black/25'}`}
                    >
                      <Avatar profile={byId[p]} size="xs" />
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {name(p)}
                        {p === last.tuner && <span className="text-xs text-slate-400"> (Tuner)</span>}
                      </span>
                      <span className="font-display text-lg text-pink-200">+{pts}</span>
                    </motion.div>
                  ))}
              </div>
            )}
          </motion.div>
        </AnimatePresence>
      </section>

      <aside className="card p-4">
        <h3 className="mb-2 font-display text-lg">Scores</h3>
        <ol className="space-y-1.5">
          {ranked.map((id) => (
            <motion.li layout key={id} className="flex items-center gap-2">
              <Avatar profile={byId[id]} size="xs" dim={g.left.includes(id)} />
              <span className="flex-1 truncate">{name(id)}</span>
              <span className="font-display tabular-nums">{g.totals[id] ?? 0}</span>
            </motion.li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-500">Bullseye 4 · close 3 · near 2 · in range 1. The Tuner gets the average.</p>
      </aside>
    </div>
  );
}
