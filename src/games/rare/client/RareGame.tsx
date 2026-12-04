import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, RotateCcw, Send, Share2, Timer } from 'lucide-react';
import { ANSWER_MS, TIER_COLORS, rareShareText, type RareView } from '@shared/games/rare/logic';
import type { PlayView } from '@shared/protocol';
import { api } from '@/lib/api';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { useActivity } from '@/lib/hub';
import { useNow } from '@/lib/useNow';
import { toast } from '@/components/Toast';
import { Confetti } from '@/components/Confetti';
import { DailyResults } from '@/components/DailyResults';
import type { PlayProps } from '../../types';
import { Examples, TierBadge, TierGem, TierSplash } from './Tier';

type Play = PlayView<RareView> & { error?: string };

export default function RareGame({ mode }: PlayProps) {
  const [play, setPlay] = useState<Play | null>(null);
  const [offset, setOffset] = useState(0); // server clock - local clock
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const [celebrate, setCelebrate] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useActivity(mode === 'daily' ? 'Daily Rare Answers' : 'Solo Rare Answers');

  const accept = useCallback((p: Play) => {
    setOffset(p.view.serverNow - Date.now());
    setPlay(p);
  }, []);

  const start = useCallback(
    (fresh = false) => {
      setPlay(null);
      setCelebrate(false);
      api<Play>('/play/rare/start', { body: { mode, fresh } })
        .then(accept)
        .catch((e) => toast(e.message, 'error'));
    },
    [mode, accept],
  );
  useEffect(() => start(), [start]);

  const view = play?.view;
  const cur = view?.current ?? null;
  const now = useNow(100, offset, !!cur);
  const left = cur ? Math.max(0, cur.endsAt - now) : 0;

  const send = useCallback(
    async (move: unknown): Promise<Play | null> => {
      if (!play) return null;
      setBusy(true);
      try {
        const res = await api<Play>('/play/rare/move', { body: { sessionId: play.sessionId, move } });
        if (res.error) {
          toast(res.error, 'error');
          sfx.error();
          setShake((n) => n + 1);
        }
        accept(res);
        return res;
      } catch (e) {
        toast((e as Error).message, 'error');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [play, accept],
  );

  const reveal = async () => {
    sfx.click();
    setText('');
    await send({ type: 'serve' });
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy || !cur) return;
    const res = await send({ type: 'answer', text });
    if (res && !res.error) {
      const a = res.view.answers.at(-1);
      if (a && a.tier >= 4) sfx.win();
      else if (a && a.tier > 0) sfx.join();
      else sfx.lose();
      if (res.view.done) setTimeout(() => setCelebrate(true), 300);
    }
  };

  // time's up: tell the server (it checks the clock itself)
  const timedOut = useRef<number | null>(null);
  useEffect(() => {
    if (!cur || left > 0 || busy || timedOut.current === cur.index) return;
    timedOut.current = cur.index;
    sfx.lose();
    void send({ type: 'timeout' });
  }, [cur, left, busy, send]);

  // tick-tock in the last 5 seconds
  const secs = Math.ceil(left / 1000);
  useEffect(() => {
    if (cur && secs > 0 && secs <= 5) sfx.tick();
  }, [secs, cur]);

  // Enter = next prompt when waiting
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && view && !view.done && !view.current && !busy) void reveal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!play || !view) return <div className="py-20 text-center text-slate-400">Loading…</div>;

  const last = view.answers.at(-1);
  const total = view.answers.reduce((a, x) => a + x.points, 0);
  const share = async () => {
    const ok = await copyText(rareShareText({ day: mode === 'daily' ? play.day : undefined, answers: view.answers, total }));
    toast(ok ? 'Copied — paste it in Discord!' : 'Could not copy', ok ? 'success' : 'error');
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      {celebrate && <Confetti />}
      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>{mode === 'daily' ? `Daily · ${play.day}` : 'Solo practice'}</span>
        <span className="font-display text-lg text-slate-200">{total} pts</span>
      </div>

      {/* progress gems */}
      <div className="flex justify-center gap-2">
        {Array.from({ length: view.total }, (_, i) => {
          const a = view.answers[i];
          const isCur = !a && i === view.answers.length && !view.done;
          return (
            <div key={i} className={`flex h-8 w-8 items-center justify-center rounded-lg ${isCur ? 'bg-white/10 ring-2 ring-cyan-400/60' : 'bg-black/20'}`}>
              {a ? <TierGem tier={a.tier} size={14} /> : <span className="text-xs text-slate-500">{i + 1}</span>}
            </div>
          );
        })}
      </div>

      {!view.done && (
        <section className="card relative overflow-hidden p-5">
          <AnimatePresence mode="wait">
            {cur ? (
              <motion.div key={`q${cur.index}`} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="space-y-4">
                <div className="text-center text-sm text-slate-400">
                  Prompt {cur.index + 1}/{view.total}
                </div>
                <div className="text-center font-display text-3xl sm:text-4xl">
                  <span className="mr-2">{cur.prompt.emoji}</span>
                  {cur.prompt.text}
                </div>
                <div className="flex items-center gap-2">
                  <Timer className={`h-4 w-4 ${secs <= 5 ? 'text-rose-400' : 'text-slate-400'}`} />
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-[width] duration-100 ${secs <= 5 ? 'bg-rose-400' : 'bg-cyan-400'}`}
                      style={{ width: `${(left / ANSWER_MS) * 100}%` }}
                    />
                  </div>
                  <span className={`w-6 text-right font-mono tabular-nums ${secs <= 5 ? 'text-rose-300' : ''}`}>{secs}</span>
                </div>
                <form onSubmit={submit} className={`flex gap-2 ${shake ? 'animate-shake' : ''}`} key={shake}>
                  <input
                    ref={inputRef}
                    className="input"
                    placeholder="Your rarest answer…"
                    value={text}
                    maxLength={40}
                    autoFocus
                    autoComplete="off"
                    autoCapitalize="off"
                    autoCorrect="off"
                    spellCheck={false}
                    onChange={(e) => setText(e.target.value)}
                    disabled={left <= 0}
                  />
                  <button className="btn-primary bg-cyan-600 hover:bg-cyan-500" disabled={busy || !text.trim() || left <= 0}>
                    <Send className="h-5 w-5" />
                  </button>
                </form>
                <p className="text-center text-xs text-slate-500">One answer per prompt. Not on our list? Try another before time runs out.</p>
              </motion.div>
            ) : (
              <motion.div key={`wait${view.answers.length}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4 py-2">
                {last ? (
                  last.tier > 0 ? (
                    <TierSplash tier={last.tier} text={last.text} />
                  ) : (
                    <div className="text-center">
                      <div className="font-display text-4xl text-slate-400">Time's up!</div>
                      <div className="text-slate-500">0 points</div>
                    </div>
                  )
                ) : (
                  <div className="space-y-2 text-center">
                    <div className="text-5xl">💎</div>
                    <p className="text-slate-300">
                      {view.total} prompts, {ANSWER_MS / 1000} seconds each. Think of answers nobody else would.
                    </p>
                  </div>
                )}
                <button className="btn-primary bg-cyan-600 text-lg hover:bg-cyan-500" onClick={reveal} disabled={busy}>
                  {last ? 'Next prompt' : 'Show the first prompt'} <ArrowRight className="h-5 w-5" />
                </button>
                <span className="text-xs text-slate-500">The clock starts when the prompt appears.</span>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {view.done && (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card space-y-3 p-4">
          <div className="text-center">
            <div className="font-display text-3xl">{total} points</div>
            <div className="text-sm text-slate-400">
              {mode === 'daily' ? 'Shared answers are halved and unique ones get +25% as friends finish.' : 'Nice digging!'}
            </div>
          </div>
          <ol className="space-y-2">
            {view.reveal?.map((r, i) => {
              const a = view.answers[i];
              return (
                <li key={r.prompt.id} className="rounded-xl bg-black/20 p-2.5">
                  <div className="flex items-center gap-2 text-sm">
                    <span>{r.prompt.emoji}</span>
                    <span className="flex-1 truncate text-slate-300">{r.prompt.text}</span>
                    <span className="font-display" style={{ color: TIER_COLORS[a?.tier ?? 0] }}>
                      +{a?.points ?? 0}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-2">
                    <span className={`font-semibold ${a?.text ? '' : 'italic text-slate-500'}`}>{a?.text || 'no answer'}</span>
                    {a && <TierBadge tier={a.tier} />}
                  </div>
                  <div className="mt-1">
                    <Examples examples={r.examples} />
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="flex justify-center gap-2">
            <button className="btn-primary" onClick={share}>
              <Share2 className="h-4 w-4" /> Share
            </button>
            {mode === 'solo' && (
              <button className="btn-ghost" onClick={() => start(true)}>
                <RotateCcw className="h-4 w-4" /> New prompts
              </button>
            )}
          </div>
        </motion.section>
      )}

      {mode === 'daily' && <DailyResults gameId="rare" refreshKey={view.done} />}
    </div>
  );
}
