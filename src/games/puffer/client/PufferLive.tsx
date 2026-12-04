import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Heart, Send } from 'lucide-react';
import { METER_MAX, type PufferView } from '@shared/games/puffer/logic';
import { TIER_COLORS, TIER_NAMES, TIER_POINTS } from '@shared/games/rare/logic';
import { Avatar } from '@/components/Avatar';
import { sfx } from '@/lib/sound';
import { useNow } from '@/lib/useNow';
import { Examples, TierGem } from '../../rare/client/Tier';
import type { LiveProps } from '../../types';

export default function PufferLive({ room, me, conn, act }: LiveProps) {
  const g = room.game as PufferView;
  const now = useNow(50, conn.clockOffset);
  const byId = useMemo(() => Object.fromEntries(room.players.map((p) => [p.id, p])), [room.players]);
  const name = (id?: string) => (!id ? '?' : id === me ? 'You' : (byId[id]?.name ?? '?'));

  const playing = g.phase === 'playing';
  const turnTotal = Math.max(1, g.turnEndsAt - g.turnStartedAt);
  const turnLeft = playing ? Math.max(0, g.turnEndsAt - now) : turnTotal;
  const danger = 1 - turnLeft / turnTotal; // 0 → 1 as the fuse burns
  const myTurn = playing && g.holder === me;
  const iPlay = g.players.includes(me) && !g.left.includes(me);

  // ---- sounds + splashes from events
  const lastEvent = useRef(g.events.at(-1)?.id ?? 0);
  const [splash, setSplash] = useState<{ id: number; text: string; color: string } | null>(null);
  useEffect(() => {
    for (const e of g.events) {
      if (e.id <= lastEvent.current) continue;
      if (e.type === 'answer') {
        const t = e.tier ?? 1;
        if (t >= 4) sfx.win();
        else sfx.click();
        if (t >= 3) setSplash({ id: e.id, text: `${TIER_NAMES[t]}! +${TIER_POINTS[t]}`, color: TIER_COLORS[t] });
      }
      if (e.type === 'life') {
        sfx.join();
        setSplash({ id: e.id, text: `${name(e.who)} +1 ❤️`, color: '#f43f5e' });
      }
      if (e.type === 'pop' || e.type === 'out') sfx.boom();
      if (e.type === 'end') sfx.win();
    }
    lastEvent.current = g.events.at(-1)?.id ?? lastEvent.current;
  }, [g.events]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!splash) return;
    const t = setTimeout(() => setSplash(null), 1400);
    return () => clearTimeout(t);
  }, [splash]);

  // ---- tick-tock that speeds up as the fuse burns down
  const tickStep = Math.floor(danger * 8);
  useEffect(() => {
    if (!playing) return;
    const t = setInterval(() => sfx.tick(), Math.max(110, 650 - tickStep * 70));
    return () => clearInterval(t);
  }, [playing, tickStep]);

  // countdown beeps
  const cd = g.phase === 'countdown' ? Math.ceil(Math.max(0, g.phaseEndsAt - now) / 1000) : 0;
  useEffect(() => {
    if (cd > 0) sfx.key();
  }, [cd]);

  // ---- input
  const [text, setText] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (myTurn) {
      setText('');
      inputRef.current?.focus();
    }
  }, [myTurn, g.passes]);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (text.trim()) act({ type: 'answer', text });
  };

  // ---- seats around the table
  const seats = g.players;
  const seatPos = (id: string) => {
    const i = seats.indexOf(id);
    const a = (i / seats.length) * Math.PI * 2 - Math.PI / 2;
    return { x: Math.cos(a), y: Math.sin(a) };
  };
  const hp = seatPos(g.holder);
  const pull = g.phase === 'playing' || g.phase === 'countdown' ? 30 : 0;
  const lastSaid = g.said.at(-1);

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_16rem]">
      <section className="card relative overflow-hidden p-3 sm:p-4">
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Prompt #{g.promptNo}</span>
          <span>
            {g.passes} passes · fuse {(turnTotal / 1000).toFixed(1)}s
          </span>
        </div>
        <motion.div key={g.prompt.id} initial={{ y: -12, opacity: 0, scale: 0.9 }} animate={{ y: 0, opacity: 1, scale: 1 }} className="mt-1 text-center font-display text-3xl sm:text-4xl">
          {g.prompt.emoji} {g.prompt.text}
        </motion.div>

        {/* table */}
        <div className="relative mx-auto mt-1 aspect-square w-full max-w-[24rem]">
          {seats.map((id) => {
            const { x, y } = seatPos(id);
            const out = !g.alive.includes(id);
            const holding = g.holder === id && (playing || g.phase === 'countdown');
            const lives = g.lives[id] ?? 0;
            return (
              <div key={id} className="absolute w-24 -translate-x-1/2 -translate-y-1/2 text-center" style={{ left: `${50 + 40 * x}%`, top: `${50 + 40 * y}%` }}>
                <motion.div
                  className="inline-block"
                  animate={holding ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                  transition={{ repeat: holding ? Infinity : 0, duration: Math.max(0.25, 0.8 - danger * 0.55) }}
                >
                  <Avatar profile={byId[id]} size="md" ring={holding} dim={out || !byId[id]?.connected} />
                </motion.div>
                <div className={`truncate text-xs font-semibold ${holding ? 'text-amber-300' : out ? 'text-slate-500 line-through' : ''}`}>{name(id)}</div>
                {out ? (
                  <div className="text-xs">💀</div>
                ) : (
                  <>
                    <div className="flex justify-center gap-px">
                      {Array.from({ length: g.maxLives }, (_, i) => (
                        <Heart key={i} className={`h-3 w-3 ${i < lives ? 'fill-rose-500 text-rose-500' : 'text-white/15'}`} />
                      ))}
                    </div>
                    <div className="mx-auto mt-0.5 h-1 w-14 overflow-hidden rounded-full bg-white/10" title="Rare answers fill this. Full = extra life">
                      <motion.div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-fuchsia-400" animate={{ width: `${Math.min(100, ((g.meter[id] ?? 0) / METER_MAX) * 100)}%` }} />
                    </div>
                  </>
                )}
              </div>
            );
          })}

          {/* centre: the puffer */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <AnimatePresence mode="wait">
              {g.phase === 'popped' || (g.phase === 'done' && g.popped) ? (
                <motion.div key={`boom${g.promptNo}`} initial={{ scale: 0.2 }} animate={{ scale: [0.2, 1.6, 1] }} exit={{ opacity: 0 }} className="w-56 text-center">
                  <div className="text-7xl">💥</div>
                  <div className="font-display text-xl text-rose-300">
                    {g.popped?.eliminated ? `${name(g.popped.who)} ${g.popped.who === me ? 'are' : 'is'} out!` : `${name(g.popped?.who)} lost a life!`}
                  </div>
                </motion.div>
              ) : g.phase === 'countdown' ? (
                <motion.div key={`cd${g.promptNo}`} initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} exit={{ opacity: 0 }} className="text-center">
                  <div className="text-6xl">🐡</div>
                  <motion.div key={cd} initial={{ scale: 1.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="font-display text-4xl text-amber-300">
                    {cd || 'Go!'}
                  </motion.div>
                  <div className="text-xs text-slate-400">{name(g.holder)} first</div>
                </motion.div>
              ) : g.phase === 'done' ? (
                <motion.div key="done" initial={{ scale: 0.5 }} animate={{ scale: 1 }} className="text-center">
                  <div className="text-6xl">🏆</div>
                  <div className="font-display text-xl">{name(g.alive[0])} wins!</div>
                </motion.div>
              ) : (
                <motion.div key="puffer" className="relative flex items-center justify-center" animate={{ x: hp.x * pull, y: hp.y * pull }} transition={{ type: 'spring', stiffness: 140, damping: 14 }}>
                  <FuseRing fraction={turnLeft / turnTotal} />
                  <motion.span
                    className="select-none"
                    style={{ fontSize: `${3.2 + danger * 2.6}rem`, lineHeight: 1, filter: danger > 0.75 ? 'drop-shadow(0 0 12px #f43f5e)' : undefined }}
                    animate={{ rotate: [-(4 + danger * 14), 4 + danger * 14] }}
                    transition={{ repeat: Infinity, repeatType: 'mirror', duration: Math.max(0.07, 0.45 - danger * 0.38) }}
                  >
                    🐡
                  </motion.span>
                  <span className="absolute -bottom-6 font-mono text-sm tabular-nums text-slate-300">{(turnLeft / 1000).toFixed(1)}</span>
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence>
              {splash && (
                <motion.div
                  key={splash.id}
                  initial={{ y: 0, opacity: 0, scale: 0.6 }}
                  animate={{ y: -70, opacity: 1, scale: 1.1 }}
                  exit={{ opacity: 0, y: -100 }}
                  className="pointer-events-none absolute left-1/2 top-0 -translate-x-1/2 whitespace-nowrap font-display text-2xl"
                  style={{ color: splash.color, textShadow: `0 0 16px ${splash.color}` }}
                >
                  {splash.text}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* turn / input */}
        <div className="mx-auto max-w-md space-y-2">
          {myTurn ? (
            <form onSubmit={submit} className="flex gap-2" key={conn.lastError?.at}>
              <input
                ref={inputRef}
                className={`input border-amber-400/70 ${conn.lastError ? 'animate-shake' : ''}`}
                placeholder={`${g.prompt.text}…`}
                value={text}
                maxLength={40}
                onChange={(e) => setText(e.target.value)}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
              />
              <button className="btn-primary bg-amber-500 text-ink-900 hover:bg-amber-400" disabled={!text.trim()}>
                <Send className="h-5 w-5" />
              </button>
            </form>
          ) : (
            <p className="text-center text-lg text-slate-300">
              {g.phase === 'playing'
                ? iPlay && !g.alive.includes(me)
                  ? `You're out. ${name(g.holder)} has the puffer…`
                  : `${name(g.holder)} has the puffer…`
                : g.phase === 'countdown'
                  ? 'Think of rare ones now!'
                  : ' '}
            </p>
          )}
          {g.popped && (g.phase === 'popped' || g.phase === 'done') && <Examples examples={g.popped.missed} title="Nobody said" />}
          {lastSaid && playing && (
            <motion.div key={g.said.length} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center justify-center gap-2 text-sm text-slate-400">
              <Avatar profile={byId[lastSaid.by]} size="xs" /> {name(lastSaid.by)}: <b className="text-slate-100">{lastSaid.text}</b>
              <TierGem tier={lastSaid.tier} size={9} />
            </motion.div>
          )}
        </div>
      </section>

      <aside className="space-y-4">
        <section className="card p-4">
          <h3 className="mb-2 font-display text-lg">Players</h3>
          <ol className="space-y-1.5">
            {[...g.players]
              .sort((a, b) => (g.lives[b] ?? 0) - (g.lives[a] ?? 0) || (g.score[b] ?? 0) - (g.score[a] ?? 0))
              .map((id) => (
                <li key={id} className="flex items-center gap-2">
                  <Avatar profile={byId[id]} size="xs" dim={!g.alive.includes(id)} />
                  <span className={`flex-1 truncate ${g.alive.includes(id) ? '' : 'text-slate-500 line-through'}`}>{name(id)}</span>
                  <span className="text-xs text-rose-300">{'❤️'.repeat(Math.min(g.lives[id] ?? 0, 5))}</span>
                  <span className="w-10 text-right font-display tabular-nums" title="rarity points">
                    {g.score[id] ?? 0}
                  </span>
                </li>
              ))}
          </ol>
        </section>
        <section className="card p-4">
          <h3 className="mb-2 font-display text-lg">Said so far</h3>
          {g.said.length === 0 ? (
            <p className="text-sm text-slate-500">Nothing yet</p>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {g.said.map((a, i) => (
                <motion.span
                  key={i}
                  initial={{ scale: 0.6, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/5 px-2 py-0.5 text-sm"
                  style={{ borderLeft: `3px solid ${byId[a.by]?.color ?? '#666'}` }}
                  title={`${name(a.by)} · ${TIER_NAMES[a.tier]}`}
                >
                  <TierGem tier={a.tier} size={7} /> {a.text}
                </motion.span>
              ))}
            </div>
          )}
        </section>
      </aside>
    </div>
  );
}

/** Circular fuse around the puffer: full at the start of a turn, empty when it pops. */
function FuseRing({ fraction }: { fraction: number }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  const color = f > 0.5 ? '#fbbf24' : f > 0.25 ? '#fb923c' : '#f43f5e';
  return (
    <svg className="absolute -rotate-90" width="132" height="132" viewBox="0 0 132 132">
      <circle cx="66" cy="66" r={r} fill="none" stroke="rgb(255 255 255 / 0.08)" strokeWidth="7" />
      <circle cx="66" cy="66" r={r} fill="none" stroke={color} strokeWidth="7" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - f)} />
    </svg>
  );
}
