import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Gavel, Send, ThumbsDown, ThumbsUp } from 'lucide-react';
import { CHALLENGE_WINDOW_MS, VOTE_MS, type PufferView } from '@shared/games/puffer/logic';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import type { LiveProps } from '../../types';

/** Re-render every `ms` while mounted. */
function useNow(ms: number, offset: number) {
  const [now, setNow] = useState(() => Date.now() + offset);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now() + offset), ms);
    return () => clearInterval(t);
  }, [ms, offset]);
  return now;
}

export default function PufferLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as PufferView;
  const now = useNow(100, conn.clockOffset);
  const byId = useMemo(() => Object.fromEntries(room.players.map((p) => [p.id, p])), [room.players]);
  const name = (id?: string) => (id ? (byId[id]?.name ?? '?') : '?');

  // local estimate of how long this puffer has burned (the fuse length itself is secret)
  const receivedAt = useRef({ at: Date.now() + conn.clockOffset, burned: g.burned });
  useEffect(() => {
    receivedAt.current = { at: room.serverNow, burned: g.burned };
  }, [room.serverNow, g.burned]);
  const burned = g.paused || g.phase !== 'playing' ? g.burned : receivedAt.current.burned + (now - receivedAt.current.at);
  const swell = Math.min(1, burned / 28_000);

  const myTurn = g.phase === 'playing' && g.holder === me && !g.challenge;
  const iPlay = g.players.includes(me) && !g.left.includes(me);
  const last = g.answers.length ? g.answers[g.answers.length - 1] : null;
  const canChallenge = iPlay && !!last && last.by !== me && last.status === 'ok' && !!g.challengeUntil && now < g.challengeUntil && !g.challenge;
  const iCanVote = !!g.challenge && g.challenge.voters.includes(me) && !g.challenge.voted.includes(me);

  // sounds from events
  const lastEvent = useRef(g.events.at(-1)?.id ?? 0);
  const [boomFor, setBoomFor] = useState<string | null>(null);
  useEffect(() => {
    for (const e of g.events) {
      if (e.id <= lastEvent.current) continue;
      if (e.type === 'answer') sfx.click();
      if (e.type === 'challenge') sfx.error();
      if (e.type === 'rejected') sfx.lose();
      if (e.type === 'upheld') sfx.join();
      if (e.type === 'boom') {
        sfx.boom();
        setBoomFor(e.who ?? null);
        setTimeout(() => setBoomFor(null), 2200);
      }
      if (e.type === 'round') sfx.win();
    }
    lastEvent.current = g.events.at(-1)?.id ?? lastEvent.current;
  }, [g.events]);

  // tick-tock that speeds up as the puffer swells (no hint of the real fuse length)
  useEffect(() => {
    if (g.phase !== 'playing' || g.paused) return;
    const interval = Math.max(180, 900 - swell * 700);
    const t = setInterval(() => sfx.tick(), interval);
    return () => clearInterval(t);
  }, [g.phase, g.paused, Math.round(swell * 10)]); // eslint-disable-line react-hooks/exhaustive-deps

  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (myTurn) inputRef.current?.focus();
  }, [myTurn]);
  // clear the box once our answer went through
  const myAnswers = g.answers.filter((a) => a.by === me).length;
  useEffect(() => setText(''), [myAnswers]);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim()) return;
    act({ type: 'answer', text });
  };

  // seat players around the puffer
  const seats = g.players;
  const R = 42; // % of container

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card relative overflow-hidden p-4">
        <div className="flex items-center justify-between text-sm text-slate-400">
          <span>
            Round {g.round}/{g.rounds}
          </span>
          <span>{g.paused && g.challenge ? '⏸ fuse paused for the vote' : ''}</span>
        </div>
        <motion.div
          key={g.category.name}
          initial={{ y: -10, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          className="mt-1 text-center font-display text-3xl sm:text-4xl"
        >
          {g.category.emoji} {g.category.name}
        </motion.div>

        {/* table */}
        <div className="relative mx-auto mt-2 aspect-square w-full max-w-[26rem]">
          {seats.map((id, i) => {
            const angle = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
            const x = 50 + R * Math.cos(angle);
            const y = 50 + R * Math.sin(angle);
            const out = !g.alive.includes(id);
            const holding = g.holder === id && g.phase === 'playing';
            return (
              <div key={id} className="absolute -translate-x-1/2 -translate-y-1/2 text-center" style={{ left: `${x}%`, top: `${y}%` }}>
                <motion.div animate={holding ? { scale: [1, 1.12, 1] } : { scale: 1 }} transition={{ repeat: holding ? Infinity : 0, duration: 0.8 }}>
                  <Avatar profile={byId[id]} size="md" ring={holding} dim={out || !byId[id]?.connected} />
                </motion.div>
                <div className={`mt-1 max-w-20 truncate text-xs font-semibold ${holding ? 'text-amber-300' : out ? 'text-slate-500 line-through' : ''}`}>
                  {id === me ? 'You' : name(id)}
                </div>
                {out && <div className="text-xs">💥</div>}
              </div>
            );
          })}

          {/* the puffer */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <AnimatePresence mode="wait">
              {boomFor ? (
                <motion.div
                  key="boom"
                  initial={{ scale: 0.3, opacity: 1 }}
                  animate={{ scale: [0.3, 2.2, 1.8], opacity: [1, 1, 0.9] }}
                  exit={{ opacity: 0 }}
                  className="text-center text-7xl"
                >
                  💥
                  <div className="text-base font-bold text-rose-300">{boomFor === me ? 'You popped!' : `${name(boomFor)} popped!`}</div>
                </motion.div>
              ) : g.phase === 'intermission' ? (
                <motion.div key="wait" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="text-center text-slate-300">
                  <div className="text-5xl">🐡</div>
                  <div className="text-sm">Next puffer…</div>
                </motion.div>
              ) : (
                <motion.div
                  key="puffer"
                  className="select-none text-center"
                  style={{ fontSize: `${4 + swell * 3.5}rem`, lineHeight: 1 }}
                  animate={{
                    rotate: [-(3 + swell * 10), 3 + swell * 10],
                    x: holderOffset(seats, g.holder, swell),
                    y: holderOffsetY(seats, g.holder, swell),
                  }}
                  transition={{
                    rotate: { repeat: Infinity, repeatType: 'mirror', duration: Math.max(0.08, 0.5 - swell * 0.4) },
                    x: { type: 'spring', stiffness: 120, damping: 14 },
                    y: { type: 'spring', stiffness: 120, damping: 14 },
                  }}
                >
                  🐡
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* turn / input */}
        <div className="mx-auto max-w-md">
          {myTurn ? (
            <form onSubmit={submit} className="flex gap-2">
              <motion.input
                ref={inputRef}
                key={conn.lastError?.at}
                animate={conn.lastError ? { x: [0, -8, 8, -5, 5, 0] } : {}}
                className="input border-amber-400/60"
                placeholder={`Name ${g.category.name.toLowerCase()}…`}
                value={text}
                maxLength={40}
                onChange={(e) => setText(e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
              />
              <button className="btn-primary bg-amber-500 hover:bg-amber-400" disabled={!text.trim()}>
                <Send className="h-5 w-5" />
              </button>
            </form>
          ) : (
            <p className="text-center text-lg text-slate-300">
              {g.phase !== 'playing'
                ? ' '
                : g.challenge
                  ? 'Vote in progress…'
                  : iPlay && !g.alive.includes(me)
                    ? `You're out this round. ${name(g.holder)} has the puffer.`
                    : `${name(g.holder)} has the puffer…`}
            </p>
          )}
        </div>

        {/* last answer + challenge */}
        <AnimatePresence>
          {last && g.phase === 'playing' && !g.challenge && (
            <motion.div
              key={g.answers.length}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="mx-auto mt-3 flex max-w-md items-center gap-2 rounded-xl bg-black/25 p-2"
            >
              <Avatar profile={byId[last.by]} size="xs" />
              <span className={`flex-1 truncate font-semibold ${last.status === 'rejected' ? 'line-through text-slate-500' : ''}`}>
                {last.text}
              </span>
              <span
                title={last.known ? 'In our list' : 'Not in our list. Challenge it if you doubt it!'}
                className={`rounded-md px-1.5 text-xs font-bold ${last.known ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'}`}
              >
                {last.known ? '✓ list' : '? unknown'}
              </span>
              {canChallenge && (
                <button className="btn bg-rose-500 px-3 py-1.5 text-sm text-white hover:bg-rose-400" onClick={() => act({ type: 'challenge' })}>
                  <Gavel className="h-4 w-4" /> Challenge
                  <Countdown until={g.challengeUntil!} total={CHALLENGE_WINDOW_MS} now={now} />
                </button>
              )}
            </motion.div>
          )}
        </AnimatePresence>

        {g.challenge && (
          <motion.div initial={{ scale: 0.9, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="mx-auto mt-3 max-w-md rounded-2xl bg-rose-500/15 p-4 ring-1 ring-rose-400/40">
            <div className="text-center">
              <Gavel className="mx-auto h-6 w-6 text-rose-300" />
              <div className="mt-1">
                <b>{name(g.challenge.challenger)}</b> challenges <b>{name(g.challenge.answer.by)}</b>'s answer
              </div>
              <div className="my-2 font-display text-2xl">“{g.challenge.answer.text}”</div>
              <div className="text-xs text-slate-400">
                {g.challenge.answer.known ? 'It IS in our list.' : "It's not in our list."} Majority decides, a tie keeps it.
              </div>
            </div>
            {iCanVote ? (
              <div className="mt-3 flex justify-center gap-2">
                <button className="btn bg-emerald-500 text-white hover:bg-emerald-400" onClick={() => act({ type: 'vote', accept: true })}>
                  <ThumbsUp className="h-4 w-4" /> Counts
                </button>
                <button className="btn bg-rose-500 text-white hover:bg-rose-400" onClick={() => act({ type: 'vote', accept: false })}>
                  <ThumbsDown className="h-4 w-4" /> Doesn't count
                </button>
              </div>
            ) : (
              <p className="mt-3 text-center text-sm text-slate-300">
                Votes: {g.challenge.voted.length}/{g.challenge.voters.length}
              </p>
            )}
            <div className="mt-2">
              <Countdown until={g.challenge.endsAt} total={VOTE_MS} now={now} bar />
            </div>
          </motion.div>
        )}
      </section>

      <aside className="space-y-4">
        <section className="card p-4">
          <h3 className="mb-2 font-display text-lg">Scores</h3>
          <ol className="space-y-1.5">
            {[...g.players]
              .sort((a, b) => (g.totals[b] ?? 0) - (g.totals[a] ?? 0))
              .map((id) => (
                <li key={id} className="flex items-center gap-2">
                  <Avatar profile={byId[id]} size="xs" dim={g.left.includes(id)} />
                  <span className="flex-1 truncate">{name(id)}</span>
                  <span className="font-display tabular-nums">{g.totals[id] ?? 0}</span>
                </li>
              ))}
          </ol>
        </section>
        <section className="card p-4">
          <h3 className="mb-2 font-display text-lg">Said so far</h3>
          {g.answers.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing yet</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {g.answers.map((a, i) => (
                <span
                  key={i}
                  className={`rounded-lg px-2 py-0.5 text-sm ${a.status === 'rejected' ? 'bg-rose-500/10 text-slate-500 line-through' : 'bg-white/5'}`}
                  style={{ borderLeft: `3px solid ${byId[a.by]?.color ?? '#666'}` }}
                >
                  {a.text}
                </span>
              ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

function Countdown({ until, total, now, bar }: { until: number; total: number; now: number; bar?: boolean }) {
  const left = Math.max(0, until - now);
  if (bar)
    return (
      <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full bg-rose-400 transition-[width] duration-100" style={{ width: `${(left / total) * 100}%` }} />
      </div>
    );
  return <span className="tabular-nums opacity-80">{Math.ceil(left / 1000)}</span>;
}

/** nudge the puffer toward whoever holds it */
function holderOffset(seats: string[], holder: string, swell: number) {
  const i = seats.indexOf(holder);
  if (i < 0) return 0;
  return Math.cos((i / seats.length) * Math.PI * 2 - Math.PI / 2) * (40 - swell * 15);
}
function holderOffsetY(seats: string[], holder: string, swell: number) {
  const i = seats.indexOf(holder);
  if (i < 0) return 0;
  return Math.sin((i / seats.length) * Math.PI * 2 - Math.PI / 2) * (40 - swell * 15);
}
