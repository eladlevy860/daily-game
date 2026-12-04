import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'motion/react';
import { Delete, RotateCcw, Share2 } from 'lucide-react';
import {
  MAX_GUESSES,
  WORD_LENGTH,
  formatSeconds,
  shareText,
  type LetterState,
  type WordleView,
} from '@shared/games/wordle/logic';
import type { PlayView } from '@shared/protocol';
import guessList from '@shared/games/wordle/guesses.json';
import { api } from '@/lib/api';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { toast } from '@/components/Toast';
import { Confetti } from '@/components/Confetti';
import { DailyResults } from '@/components/DailyResults';
import { useActivity } from '@/lib/hub';
import type { PlayProps } from '../../types';

const VALID = new Set<string>(guessList as string[]);
const ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const RANK: Record<LetterState, number> = { absent: 1, present: 2, correct: 3 };
const TILE: Record<LetterState, string> = {
  correct: 'bg-tile-correct border-tile-correct',
  present: 'bg-tile-present border-tile-present',
  absent: 'bg-tile-absent border-tile-absent',
};
const KEY: Record<LetterState, string> = {
  correct: 'bg-tile-correct',
  present: 'bg-tile-present',
  absent: 'bg-ink-950/70 text-slate-500',
};
const FLIP_MS = 300;

export default function WordleGame({ mode }: PlayProps) {
  const [play, setPlay] = useState<PlayView<WordleView> | null>(null);
  const [current, setCurrent] = useState('');
  const [busy, setBusy] = useState(false);
  const [shake, setShake] = useState(0);
  const [revealRow, setRevealRow] = useState(-1);
  const [celebrate, setCelebrate] = useState(false);
  const [now, setNow] = useState(Date.now());
  useActivity(mode === 'daily' ? 'Daily Wordle' : 'Solo Wordle');

  const start = useCallback(
    (fresh = false) => {
      setPlay(null);
      setCurrent('');
      setRevealRow(-1);
      setCelebrate(false);
      api<PlayView<WordleView>>('/play/wordle/start', { body: { mode, fresh } })
        .then(setPlay)
        .catch((e) => toast(e.message, 'error'));
    },
    [mode],
  );
  useEffect(() => start(), [start]);

  const view = play?.view;
  const done = !!view?.done;

  useEffect(() => {
    if (!play || done) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [play, done]);

  const keyStates = useMemo(() => {
    const m: Record<string, LetterState> = {};
    view?.guesses.forEach((g, r) =>
      [...g].forEach((ch, i) => {
        const s = view.feedback[r][i];
        if (!m[ch] || RANK[s] > RANK[m[ch]]) m[ch] = s;
      }),
    );
    return m;
  }, [view]);

  const fail = (msg: string) => {
    toast(msg, 'error');
    sfx.error();
    setShake((n) => n + 1);
  };

  const submit = useCallback(async () => {
    if (!play || busy || done) return;
    if (current.length < WORD_LENGTH) return fail('Not enough letters');
    if (!VALID.has(current)) return fail('Not in word list');
    setBusy(true);
    try {
      const res = await api<PlayView<WordleView> & { error?: string }>('/play/wordle/move', {
        body: { sessionId: play.sessionId, move: { guess: current } },
      });
      if (res.error) {
        fail(res.error);
        return;
      }
      const row = res.view.guesses.length - 1;
      setRevealRow(row);
      setPlay(res);
      setCurrent('');
      res.view.feedback[row]?.forEach((s, i) => setTimeout(() => sfx.tile(s, i), i * FLIP_MS + FLIP_MS / 2));
      if (res.view.done) {
        setTimeout(
          () => {
            if (res.view.solved) {
              sfx.win();
              setCelebrate(true);
              toast(['Genius!', 'Magnificent!', 'Impressive!', 'Splendid!', 'Great!', 'Phew!'][row] ?? 'Nice!', 'success');
            } else {
              sfx.lose();
              toast(`The word was ${res.view.answer?.toUpperCase()}`);
            }
          },
          WORD_LENGTH * FLIP_MS + 200,
        );
      }
    } catch (e) {
      fail((e as Error).message);
    } finally {
      setBusy(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play, busy, done, current]);

  const press = useCallback(
    (key: string) => {
      if (done || busy) return;
      if (key === 'enter') return void submit();
      if (key === 'back') {
        sfx.del();
        return setCurrent((c) => c.slice(0, -1));
      }
      if (/^[a-z]$/.test(key)) {
        setCurrent((c) => {
          if (c.length >= WORD_LENGTH) return c;
          sfx.key();
          return c + key;
        });
      }
    },
    [done, busy, submit],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
      if (e.key === 'Enter') press('enter');
      else if (e.key === 'Backspace') press('back');
      else if (/^[a-zA-Z]$/.test(e.key)) press(e.key.toLowerCase());
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [press]);

  if (!play || !view) return <div className="py-20 text-center text-slate-400">Loading…</div>;

  const elapsed = Math.max(0, ((play.finishedAt ?? now) - play.startedAt) / 1000);
  const share = async () => {
    const ok = await copyText(
      shareText({ day: mode === 'daily' ? play.day : undefined, feedback: view.feedback, solved: view.solved, seconds: elapsed }),
    );
    toast(ok ? 'Copied — paste it in Discord!' : 'Could not copy', ok ? 'success' : 'error');
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col items-center gap-4">
      {celebrate && <Confetti />}
      <div className="flex w-full items-center justify-between text-sm text-slate-400">
        <span>{mode === 'daily' ? `Daily · ${play.day}` : 'Solo practice'}</span>
        <span className="font-mono tabular-nums">⏱ {formatSeconds(elapsed)}</span>
      </div>

      {/* Board */}
      <div className="grid gap-1.5" style={{ perspective: 800 }}>
        {Array.from({ length: MAX_GUESSES }, (_, r) => {
          const guess = view.guesses[r];
          const isCurrent = r === view.guesses.length && !done;
          const letters = guess ?? (isCurrent ? current : '');
          return (
            <motion.div
              key={r === view.guesses.length ? `cur-${shake}` : r}
              className={`flex gap-1.5 ${isCurrent && shake ? 'animate-shake' : ''}`}
              animate={view.solved && r === view.guesses.length - 1 && revealRow === r ? { y: [0, -10, 0] } : {}}
              transition={{ delay: (WORD_LENGTH * FLIP_MS) / 1000, duration: 0.4 }}
            >
              {Array.from({ length: WORD_LENGTH }, (_, c) => {
                const st = guess ? view.feedback[r][c] : undefined;
                const ch = letters[c] ?? '';
                const animateFlip = st && revealRow === r;
                return (
                  <div
                    key={c}
                    className={`flex h-14 w-14 items-center justify-center rounded-lg border-2 font-display text-3xl uppercase sm:h-16 sm:w-16 ${
                      st ? TILE[st] : ch ? 'border-slate-400 bg-ink-800 animate-pop' : 'border-white/10 bg-ink-800/40'
                    } ${animateFlip ? 'animate-flip' : ''}`}
                    style={animateFlip ? { animationDelay: `${c * FLIP_MS}ms` } : undefined}
                  >
                    {ch}
                  </div>
                );
              })}
            </motion.div>
          );
        })}
      </div>

      {done ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: (WORD_LENGTH * FLIP_MS) / 1000 }}
          className="card flex w-full flex-col items-center gap-3 p-4"
        >
          <div className="text-center">
            <div className="font-display text-2xl">
              {view.solved ? `Solved in ${view.guesses.length}/${MAX_GUESSES}` : 'Out of guesses'}
            </div>
            <div className="text-slate-400">
              The word was <span className="font-bold uppercase tracking-widest text-white">{view.answer}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={share}>
              <Share2 className="h-4 w-4" /> Share result
            </button>
            {mode === 'solo' && (
              <button className="btn-ghost" onClick={() => start(true)}>
                <RotateCcw className="h-4 w-4" /> New word
              </button>
            )}
          </div>
        </motion.div>
      ) : (
        <Keyboard states={keyStates} onKey={press} busy={busy} />
      )}

      {mode === 'daily' && (
        <div className="w-full">
          <DailyResults gameId="wordle" refreshKey={done} />
        </div>
      )}
    </div>
  );
}

function Keyboard({ states, onKey, busy }: { states: Record<string, LetterState>; onKey: (k: string) => void; busy: boolean }) {
  return (
    <div className="flex w-full flex-col gap-1.5 select-none">
      {ROWS.map((row, i) => (
        <div key={row} className="flex justify-center gap-1.5">
          {i === 2 && (
            <Key wide onClick={() => onKey('enter')} disabled={busy}>
              Enter
            </Key>
          )}
          {[...row].map((k) => (
            <Key key={k} state={states[k]} onClick={() => onKey(k)}>
              {k}
            </Key>
          ))}
          {i === 2 && (
            <Key wide onClick={() => onKey('back')} label="Backspace">
              <Delete className="h-5 w-5" />
            </Key>
          )}
        </div>
      ))}
    </div>
  );
}

function Key({
  children,
  state,
  wide,
  onClick,
  disabled,
  label,
}: {
  children: React.ReactNode;
  state?: LetterState;
  wide?: boolean;
  onClick: () => void;
  disabled?: boolean;
  label?: string;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <button
      ref={ref}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        onClick();
        ref.current?.blur();
      }}
      className={`flex h-14 items-center justify-center rounded-lg font-bold uppercase transition active:scale-90 ${
        wide ? 'min-w-[3.5rem] flex-[1.5] px-2 text-xs' : 'flex-1 text-base sm:max-w-[2.75rem]'
      } ${state ? KEY[state] : 'bg-[#4d4d78] hover:bg-[#5c5c8c]'}`}
    >
      {children}
    </button>
  );
}
