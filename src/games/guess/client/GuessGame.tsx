import { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowRight, RotateCcw, Share2, Timer } from 'lucide-react';
import {
  CLOSENESS_COLORS,
  CLOSENESS_LABEL,
  GUESS_ANSWER_MS,
  GUESS_MAX_POINTS,
  closeness,
  guessShareText,
  withUnit,
  type GuessView,
} from '@shared/games/guess/logic';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { useActivity, useProfiles } from '@/lib/hub';
import { useSession } from '@/lib/store';
import { useNow } from '@/lib/useNow';
import { usePuzzle } from '@/lib/usePuzzle';
import { toast } from '@/components/Toast';
import { Confetti } from '@/components/Confetti';
import { DailyResults } from '@/components/DailyResults';
import type { Profile } from '@shared/protocol';
import type { PlayProps } from '../../types';
import { GuessInput } from './GuessInput';
import { NumberLine, PointsChip } from './Cards';

export default function GuessGame({ mode }: PlayProps) {
  const { play, view, offset, busy, shake, start, send } = usePuzzle<GuessView>('guess', mode);
  const [text, setText] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const me = useSession((s) => s.profileId);
  const profiles = useProfiles();
  useActivity(mode === 'daily' ? 'Daily Guesstimate' : 'Solo Guesstimate');

  const cur = view?.current ?? null;
  const now = useNow(100, offset, !!cur);
  const left = cur ? Math.max(0, cur.endsAt - now) : 0;
  const secs = Math.ceil(left / 1000);

  const reveal = async () => {
    sfx.click();
    setText('');
    await send({ type: 'serve' });
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  const submit = async () => {
    if (!text.trim() || busy || !cur) return;
    const res = await send({ type: 'answer', text });
    if (res && !res.error) {
      const g = res.view.guesses.at(-1);
      const c = g ? closeness(g.points) : 'miss';
      if (c === 'bullseye' || c === 'close') sfx.win();
      else if (c === 'warm') sfx.join();
      else sfx.lose();
      if (res.view.done) setTimeout(() => setCelebrate(true), 300);
    }
  };

  const timedOut = useRef<number | null>(null);
  const timeout = useCallback(() => send({ type: 'timeout' }), [send]);
  useEffect(() => {
    if (!cur || left > 0 || busy || timedOut.current === cur.index) return;
    timedOut.current = cur.index;
    sfx.lose();
    void timeout();
  }, [cur, left, busy, timeout]);

  useEffect(() => {
    if (cur && secs > 0 && secs <= 5) sfx.tick();
  }, [secs, cur]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && view && !view.done && !view.current && !busy) void reveal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!play || !view) return <div className="py-20 text-center text-slate-400">Loading…</div>;

  const last = view.guesses.at(-1);
  const total = view.guesses.reduce((a, g) => a + g.points, 0);
  const share = async () => {
    const ok = await copyText(guessShareText({ day: mode === 'daily' ? play.day : undefined, points: view.guesses.map((g) => g.points), total }));
    toast(ok ? 'Copied — paste it in Discord!' : 'Could not copy', ok ? 'success' : 'error');
  };
  const myProfile = me ? profiles[me] : undefined;

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      {celebrate && total >= view.total * 60 && <Confetti />}
      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>{mode === 'daily' ? `Daily · ${play.day}` : 'Solo practice'}</span>
        <span className="font-display text-lg text-slate-200">{total} pts</span>
      </div>

      <div className="flex justify-center gap-2">
        {Array.from({ length: view.total }, (_, i) => {
          const g = view.guesses[i];
          const isCur = !g && i === view.guesses.length && !view.done;
          return (
            <div
              key={i}
              className={`flex h-8 w-8 items-center justify-center rounded-lg text-xs font-bold ${isCur ? 'bg-white/10 ring-2 ring-yellow-400/60' : 'bg-black/20'}`}
              style={g ? { background: `${CLOSENESS_COLORS[closeness(g.points)]}33`, color: CLOSENESS_COLORS[closeness(g.points)] } : undefined}
            >
              {g ? g.points : <span className="text-slate-500">{i + 1}</span>}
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
                  Question {cur.index + 1}/{view.total}
                </div>
                <div className="text-center text-5xl">{cur.question.emoji}</div>
                <div className="text-center font-display text-2xl sm:text-3xl">{cur.question.text}</div>
                <div className="flex items-center gap-2">
                  <Timer className={`h-4 w-4 ${secs <= 5 ? 'text-rose-400' : 'text-slate-400'}`} />
                  <div className="h-2 flex-1 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-[width] duration-100 ${secs <= 5 ? 'bg-rose-400' : 'bg-yellow-400'}`}
                      style={{ width: `${(left / GUESS_ANSWER_MS) * 100}%` }}
                    />
                  </div>
                  <span className={`w-6 text-right font-mono tabular-nums ${secs <= 5 ? 'text-rose-300' : ''}`}>{secs}</span>
                </div>
                <GuessInput ref={inputRef} value={text} onChange={setText} onSubmit={submit} unit={cur.question.unit} disabled={busy || left <= 0} shake={shake > 0} key={shake} />
              </motion.div>
            ) : (
              <motion.div key={`wait${view.guesses.length}`} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="flex flex-col items-center gap-4 py-2">
                {last ? (
                  <LastResult guess={last} profile={myProfile} />
                ) : (
                  <div className="space-y-2 text-center">
                    <div className="text-5xl">📏</div>
                    <p className="text-slate-300">
                      {view.total} questions, {GUESS_ANSWER_MS / 1000} seconds each. Nobody knows these exactly. Get as close as you can!
                    </p>
                  </div>
                )}
                <button className="btn-primary bg-yellow-500 text-lg text-ink-900 shadow-yellow-500/25 hover:bg-yellow-400" onClick={reveal} disabled={busy}>
                  {last ? 'Next question' : 'Show the first question'} <ArrowRight className="h-5 w-5" />
                </button>
                <span className="text-xs text-slate-500">The clock starts when the question appears.</span>
              </motion.div>
            )}
          </AnimatePresence>
        </section>
      )}

      {view.done && (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card space-y-3 p-4">
          <div className="text-center">
            <div className="font-display text-3xl">
              {total} <span className="text-lg text-slate-400">/ {view.total * GUESS_MAX_POINTS}</span>
            </div>
          </div>
          <ol className="space-y-2">
            {view.guesses.map((g) => {
              const q = g.question;
              return (
                <li key={g.questionId} className="rounded-xl bg-black/20 p-2.5">
                  <div className="flex items-start gap-2 text-sm">
                    <span>{q?.emoji}</span>
                    <span className="flex-1 text-slate-300">{q?.text}</span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-display text-rose-200">{withUnit(g.answer, q?.unit ?? '')}</span>
                    <span className="text-slate-500">·</span>
                    <span className={g.value != null ? '' : 'italic text-slate-500'}>you: {g.value != null ? withUnit(g.value, q?.unit ?? '') : 'no answer'}</span>
                    <PointsChip points={g.points} />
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
                <RotateCcw className="h-4 w-4" /> New questions
              </button>
            )}
          </div>
        </motion.section>
      )}

      {mode === 'daily' && <DailyResults gameId="guess" refreshKey={view.done} />}
    </div>
  );
}

function LastResult({ guess, profile }: { guess: GuessView['guesses'][number]; profile?: Profile }) {
  const c = closeness(guess.points);
  return (
    <motion.div initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 240, damping: 15 }} className="w-full space-y-2 text-center">
      <div className="font-display text-4xl" style={{ color: CLOSENESS_COLORS[c], textShadow: c === 'bullseye' ? `0 0 24px ${CLOSENESS_COLORS[c]}` : undefined }}>
        {guess.value == null ? "Time's up!" : CLOSENESS_LABEL[c]} +{guess.points}
      </div>
      <div className="text-sm text-slate-300">
        {guess.question.text} <b className="text-rose-200">{withUnit(guess.answer, guess.question.unit)}</b>
      </div>
      <NumberLine answer={guess.answer} unit={guess.question.unit} marks={[{ id: 'me', value: guess.value, profile, label: guess.text }]} />
    </motion.div>
  );
}
