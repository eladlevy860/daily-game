import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Check, Lock } from 'lucide-react';
import { withUnit, type GuessLiveView } from '@shared/games/guess/logic';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import { useNow } from '@/lib/useNow';
import type { LiveProps } from '../../types';
import { GuessInput } from './GuessInput';
import { NumberLine, PointsChip } from './Cards';

const REVEAL_SECONDS = 9;

export default function GuessLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as GuessLiveView;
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
      if (g.last.closest.includes(me)) sfx.win();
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

  const ranked = [...g.players].sort((a, b) => (g.totals[b] ?? 0) - (g.totals[a] ?? 0));
  const q = g.phase === 'answering' ? g.question : (g.last?.question ?? g.question);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card overflow-hidden p-4 sm:p-5">
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>
            Question {g.index + 1}/{g.total}
          </span>
          <span className="font-mono tabular-nums">{g.phase === 'answering' ? `${secs}s` : g.phase === 'reveal' ? `next in ${secs}s` : 'final'}</span>
        </div>
        <motion.div key={g.index} initial={{ y: -10, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="my-3 text-center">
          <div className="text-4xl">{q.emoji}</div>
          <div className="font-display text-2xl sm:text-3xl">{q.text}</div>
        </motion.div>
        <div className="mb-4 h-2 overflow-hidden rounded-full bg-white/10">
          <div
            className={`h-full rounded-full transition-[width] duration-100 ${g.phase !== 'answering' ? 'bg-slate-500' : secs <= 5 ? 'bg-rose-400' : 'bg-yellow-400'}`}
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
                  <Lock className="h-4 w-4 text-emerald-300" /> Locked in: <b>{withUnit(g.mine.value, g.question.unit)}</b>
                </div>
              ) : (
                <div className="mx-auto max-w-md">
                  <GuessInput
                    ref={inputRef}
                    value={text}
                    onChange={setText}
                    unit={g.question.unit}
                    onSubmit={() => act({ type: 'answer', text })}
                    shake={!!conn.lastError}
                    key={conn.lastError?.at}
                  />
                </div>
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
              <NumberLine
                answer={g.last.answer}
                unit={g.last.question.unit}
                marks={Object.entries(g.last.guesses).map(([id, x]) => ({ id, value: x.value, profile: byId[id], label: `${name(id)}: ${x.text}` }))}
              />
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(g.last.guesses)
                  .sort((a, b) => b[1].points - a[1].points)
                  .map(([id, x], i) => (
                    <motion.div
                      key={id}
                      initial={{ opacity: 0, scale: 0.85 }}
                      animate={{ opacity: 1, scale: 1 }}
                      transition={{ delay: 0.4 + i * 0.1 }}
                      className={`flex items-center gap-2 rounded-xl p-2.5 ${g.last!.closest.includes(id) ? 'bg-yellow-500/15 ring-1 ring-yellow-400/50' : 'bg-black/25'}`}
                    >
                      <Avatar profile={byId[id]} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className={`truncate font-semibold ${x.value != null ? '' : 'italic text-slate-500'}`}>
                          {x.value != null ? withUnit(x.value, g.last!.question.unit) : 'no answer'}
                          {g.last!.closest.includes(id) && ' 👑'}
                        </div>
                        <PointsChip points={x.points} />
                      </div>
                    </motion.div>
                  ))}
              </div>
            </motion.div>
          ) : null}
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
        <p className="mt-3 text-xs text-slate-500">Exact = 100 · 2× off ≈ 50 · 10× off = 0. 👑 = closest.</p>
      </aside>
    </div>
  );
}
