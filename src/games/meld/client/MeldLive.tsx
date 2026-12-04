import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Lock, Send } from 'lucide-react';
import { MELD_MAX_LEN, type MeldLiveRound, type MeldLiveView } from '@shared/games/meld/logic';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import { useNow } from '@/lib/useNow';
import type { LiveProps } from '../../types';
import { Crowd } from './Cards';

const REVEAL_SECONDS = 8;

/** Answers of one round grouped by match, biggest group first. */
function clusters(round: MeldLiveRound) {
  const seen = new Set<string>();
  const out: { ids: string[]; text: string }[] = [];
  const entries = Object.entries(round.answers).sort((a, b) => b[1].matchedWith.length - a[1].matchedWith.length);
  for (const [id, a] of entries) {
    if (seen.has(id)) continue;
    const ids = [id, ...a.matchedWith];
    ids.forEach((x) => seen.add(x));
    out.push({ ids, text: a.text });
  }
  return out;
}

export default function MeldLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as MeldLiveView;
  const now = useNow(100, conn.clockOffset);
  const byId = useMemo(() => Object.fromEntries(room.players.map((p) => [p.id, p])), [room.players]);
  const name = (id: string) => (id === me ? 'You' : (byId[id]?.name ?? '?'));
  const left = Math.max(0, g.endsAt - now);
  const secs = Math.ceil(left / 1000);
  const iPlay = g.players.includes(me) && !g.left.includes(me);
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (g.phase === 'answering') {
      setText('');
      setTimeout(() => inputRef.current?.focus(), 50);
      sfx.join();
    } else if (g.phase === 'reveal' && g.last) {
      if (g.last.fullMeld) sfx.win();
      else if ((g.last.answers[me]?.points ?? 0) > 0) sfx.join();
      else sfx.click();
    }
  }, [g.phase, g.index]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (g.phase === 'answering' && secs > 0 && secs <= 5) sfx.tick();
  }, [secs, g.phase]);

  const lockedCount = g.locked.length;
  useEffect(() => {
    if (lockedCount > 0) sfx.key();
  }, [lockedCount]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim()) act({ type: 'answer', text });
  };

  const ranked = [...g.players].sort((a, b) => (g.totals[b] ?? 0) - (g.totals[a] ?? 0));

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card overflow-hidden p-4 sm:p-5">
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>
            Prompt {g.index + 1}/{g.total}
          </span>
          <span className="font-mono tabular-nums">{g.phase === 'answering' ? `${secs}s` : g.phase === 'reveal' ? `next in ${secs}s` : 'final'}</span>
        </div>
        <motion.div key={g.index} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="my-3 text-center font-display text-3xl sm:text-4xl">
          <span className="mr-2">{g.prompt.emoji}</span>
          {g.prompt.text}
        </motion.div>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-100 ${g.phase !== 'answering' ? 'bg-slate-500' : secs <= 5 ? 'bg-rose-400' : 'bg-fuchsia-400'}`}
            style={{ width: `${Math.min(100, (left / ((g.phase === 'answering' ? g.seconds : REVEAL_SECONDS) * 1000)) * 100)}%` }}
          />
        </div>

        <AnimatePresence mode="wait">
          {g.phase === 'answering' ? (
            <motion.div key={`a${g.index}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-4">
              {!iPlay ? (
                <p className="text-center text-slate-400">You're watching this one. You'll join the next game.</p>
              ) : g.mine ? (
                <div className="flex items-center justify-center gap-2 text-lg">
                  <Lock className="h-4 w-4 text-emerald-300" /> Locked in: <b>{g.mine}</b>
                </div>
              ) : (
                <form onSubmit={submit} className="mx-auto flex max-w-md gap-2" key={conn.lastError?.at}>
                  <input
                    ref={inputRef}
                    className={`input ${conn.lastError ? 'animate-shake' : ''}`}
                    placeholder="What will the others say?"
                    value={text}
                    maxLength={MELD_MAX_LEN}
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => setText(e.target.value)}
                  />
                  <button className="btn-primary bg-fuchsia-600 shadow-fuchsia-500/25 hover:bg-fuchsia-500" disabled={!text.trim()}>
                    <Send className="h-5 w-5" />
                  </button>
                </form>
              )}
              <div className="flex flex-wrap justify-center gap-3">
                {g.players
                  .filter((p) => !g.left.includes(p))
                  .map((p) => {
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
            </motion.div>
          ) : g.last ? (
            <motion.div key={`r${g.index}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3">
              {g.last.fullMeld && (
                <motion.div
                  initial={{ scale: 0.3, rotate: -8, opacity: 0 }}
                  animate={{ scale: 1, rotate: 0, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 260, damping: 12 }}
                  className="text-center font-display text-4xl text-fuchsia-300"
                  style={{ textShadow: '0 0 24px #e879f9' }}
                >
                  MIND MELD! 🧠✨
                </motion.div>
              )}
              <div className="space-y-2">
                {clusters(g.last).map((c, i) => (
                  <motion.div
                    key={c.ids.join()}
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.15 }}
                    className={`flex items-center gap-3 rounded-xl p-2.5 ${c.ids.length > 1 ? 'bg-fuchsia-500/15 ring-1 ring-fuchsia-400/40' : 'bg-black/25'}`}
                  >
                    <span className="flex -space-x-2">
                      {c.ids.map((id) => (
                        <Avatar key={id} profile={byId[id]} size="sm" />
                      ))}
                    </span>
                    <span className={`min-w-0 flex-1 truncate font-semibold ${c.text ? '' : 'italic text-slate-500'}`}>{c.text || 'no answer'}</span>
                    {c.ids.length > 1 && <span className="font-display text-xl text-fuchsia-200">+{c.ids.length - 1} each</span>}
                  </motion.div>
                ))}
              </div>
              <Crowd crowd={g.last.crowd} />
            </motion.div>
          ) : null}
        </AnimatePresence>
      </section>

      <aside className="card p-4">
        <h3 className="mb-2 font-display text-lg">Matches</h3>
        <ol className="space-y-1.5">
          {ranked.map((id) => (
            <motion.li layout key={id} className="flex items-center gap-2">
              <Avatar profile={byId[id]} size="xs" dim={g.left.includes(id)} />
              <span className="flex-1 truncate">{name(id)}</span>
              <span className="font-display tabular-nums">{g.totals[id] ?? 0}</span>
            </motion.li>
          ))}
        </ol>
        <p className="mt-3 text-xs text-slate-500">1 point for every player who said the same thing as you.</p>
      </aside>
    </div>
  );
}
