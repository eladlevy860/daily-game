import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowDown, ArrowUp, RotateCcw, Search, Share2 } from 'lucide-react';
import { ATTRS, ATTR_LABEL, champShareText, verdictRow, type Attr, type ChampView, type GuessRow, type Verdict } from '@shared/games/champ/logic';
import { formatSeconds } from '@shared/games/wordle/logic';
import { normalize } from '@shared/fuzzy';
import type { PlayView } from '@shared/protocol';
import { api } from '@/lib/api';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { toast } from '@/components/Toast';
import { Confetti } from '@/components/Confetti';
import { DailyResults } from '@/components/DailyResults';
import { useActivity } from '@/lib/hub';
import type { PlayProps } from '../../types';
import { ROSTER, iconUrl } from './icons';
import { VERDICT_BG } from './Cards';

const FLIP_MS = 220;
const SOUND: Record<Verdict, 'correct' | 'present' | 'absent'> = { correct: 'correct', partial: 'present', wrong: 'absent' };
const SEARCH = ROSTER.map((c) => ({ ...c, key: normalize(c.name).replace(/ /g, '') }));

export default function ChampGame({ mode }: PlayProps) {
  const [play, setPlay] = useState<PlayView<ChampView> | null>(null);
  const [query, setQuery] = useState('');
  const [sel, setSel] = useState(0);
  const [busy, setBusy] = useState(false);
  const [fresh, setFresh] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const [now, setNow] = useState(Date.now());
  const input = useRef<HTMLInputElement>(null);
  useActivity(mode === 'daily' ? 'Daily Champion-dle' : 'Solo Champion-dle');

  const start = useCallback(
    (newGame = false) => {
      setPlay(null);
      setQuery('');
      setFresh(null);
      setCelebrate(false);
      api<PlayView<ChampView>>('/play/champ/start', { body: { mode, fresh: newGame } })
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

  const guessed = useMemo(() => new Set(view?.guesses.map((g) => g.champion.id)), [view]);
  const matches = useMemo(() => {
    const q = normalize(query).replace(/ /g, '');
    if (!q) return [];
    const open = SEARCH.filter((c) => !guessed.has(c.id));
    return [...open.filter((c) => c.key.startsWith(q)), ...open.filter((c) => !c.key.startsWith(q) && c.key.includes(q))].slice(0, 8);
  }, [query, guessed]);
  useEffect(() => setSel(0), [query]);

  const guess = async (id: string) => {
    if (!play || busy || done) return;
    setBusy(true);
    setQuery('');
    try {
      const res = await api<PlayView<ChampView> & { error?: string }>('/play/champ/move', {
        body: { sessionId: play.sessionId, move: { guess: id } },
      });
      if (res.error) {
        toast(res.error, 'error');
        sfx.error();
        return;
      }
      setFresh(id);
      setPlay(res);
      const last = res.view.guesses.at(-1)!;
      verdictRow(last.feedback).forEach((v, i) => setTimeout(() => sfx.tile(SOUND[v], i), (i + 1) * FLIP_MS));
      if (res.view.done)
        setTimeout(
          () => {
            if (res.view.solved) {
              sfx.win();
              setCelebrate(true);
              toast(res.view.guesses.length === 1 ? 'First try?! 🤯' : `Got it in ${res.view.guesses.length}!`, 'success');
            } else {
              sfx.lose();
              toast(`It was ${res.view.answer?.name}`);
            }
          },
          (ATTRS.length + 1) * FLIP_MS + 200,
        );
    } catch (e) {
      toast((e as Error).message, 'error');
      sfx.error();
    } finally {
      setBusy(false);
      input.current?.focus();
    }
  };

  if (!play || !view) return <div className="py-20 text-center text-slate-400">Loading…</div>;

  const elapsed = Math.max(0, ((play.finishedAt ?? now) - play.startedAt) / 1000);
  const rows = [...view.guesses].reverse();
  const share = async () => {
    const ok = await copyText(
      champShareText({ day: mode === 'daily' ? play.day : undefined, rows: view.guesses.map((g) => verdictRow(g.feedback)), solved: view.solved }),
    );
    toast(ok ? 'Copied — paste it in Discord!' : 'Could not copy', ok ? 'success' : 'error');
  };

  return (
    <div className="mx-auto flex max-w-3xl flex-col items-center gap-4">
      {celebrate && <Confetti />}
      <div className="flex w-full items-center justify-between text-sm text-slate-400">
        <span>{mode === 'daily' ? `Daily · ${play.day}` : 'Solo practice'}</span>
        <span>
          {view.guesses.length} {view.guesses.length === 1 ? 'guess' : 'guesses'} · <span className="font-mono tabular-nums">⏱ {formatSeconds(elapsed)}</span>
        </span>
      </div>

      {done ? (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: ((ATTRS.length + 1) * FLIP_MS) / 1000 }}
          className="card flex w-full flex-col items-center gap-3 p-4 sm:flex-row"
        >
          {view.answer && <img src={iconUrl(view.answer.id)} alt="" className="h-20 w-20 rounded-2xl ring-4 ring-emerald-400/70" />}
          <div className="flex-1 text-center sm:text-left">
            <div className="font-display text-2xl">
              {view.solved ? `${view.answer?.name} in ${view.guesses.length} ${view.guesses.length === 1 ? 'guess' : 'guesses'}!` : `It was ${view.answer?.name}`}
            </div>
            <div className="text-slate-400">{formatSeconds(elapsed)}</div>
          </div>
          <div className="flex gap-2">
            <button className="btn-primary" onClick={share}>
              <Share2 className="h-4 w-4" /> Share
            </button>
            {mode === 'solo' && (
              <button className="btn-ghost" onClick={() => start(true)}>
                <RotateCcw className="h-4 w-4" /> New champion
              </button>
            )}
          </div>
        </motion.div>
      ) : (
        <div className="relative w-full max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" />
          <input
            ref={input}
            autoFocus
            value={query}
            disabled={busy}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'ArrowDown') setSel((s) => Math.min(s + 1, matches.length - 1));
              else if (e.key === 'ArrowUp') setSel((s) => Math.max(s - 1, 0));
              else if (e.key === 'Enter' && matches[sel]) void guess(matches[sel].id);
              else if (e.key === 'Escape') setQuery('');
              else return;
              e.preventDefault();
            }}
            placeholder={view.guesses.length ? 'Next champion…' : 'Type a champion…'}
            className="w-full rounded-2xl border border-white/10 bg-ink-800 py-3 pl-11 pr-4 text-lg outline-none focus:border-amber-400/60"
            autoComplete="off"
            spellCheck={false}
          />
          {matches.length > 0 && (
            <ul className="absolute z-20 mt-1 max-h-80 w-full overflow-auto rounded-2xl border border-white/10 bg-ink-900 p-1 shadow-2xl">
              {matches.map((c, i) => (
                <li key={c.id}>
                  <button
                    onMouseEnter={() => setSel(i)}
                    onClick={() => void guess(c.id)}
                    className={`flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left ${i === sel ? 'bg-white/10' : ''}`}
                  >
                    <img src={iconUrl(c.id)} alt="" className="h-9 w-9 rounded-lg" loading="lazy" />
                    <span className="font-semibold">{c.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {rows.length > 0 ? (
        <div className="w-full overflow-x-auto pb-2">
          <div className="mx-auto w-max space-y-1.5">
            <div className="flex gap-1.5 text-center text-[11px] font-semibold uppercase tracking-wide text-slate-400">
              <span className="w-16">Champ</span>
              {ATTRS.map((a) => (
                <span key={a} className="w-[4.6rem]">
                  {ATTR_LABEL[a]}
                </span>
              ))}
            </div>
            <AnimatePresence initial={false}>
              {rows.map((g) => (
                <Row key={g.champion.id} row={g} animate={g.champion.id === fresh} />
              ))}
            </AnimatePresence>
          </div>
        </div>
      ) : (
        <Legend />
      )}

      {mode === 'daily' && (
        <div className="w-full">
          <DailyResults gameId="champ" refreshKey={done} />
        </div>
      )}
    </div>
  );
}

function cellText(row: GuessRow, a: Attr): string {
  const v = row.champion[a];
  return Array.isArray(v) ? v.join(', ') : String(v);
}

function Row({ row, animate }: { row: GuessRow; animate: boolean }) {
  return (
    <motion.div layout initial={animate ? { opacity: 0, y: -12 } : false} animate={{ opacity: 1, y: 0 }} className="flex gap-1.5" style={{ perspective: 600 }}>
      <div className="relative h-16 w-16 shrink-0" title={row.champion.name}>
        <img src={iconUrl(row.champion.id)} alt={row.champion.name} className="h-16 w-16 rounded-xl" />
        <span className="absolute inset-x-0 bottom-0 truncate rounded-b-xl bg-black/70 px-0.5 text-center text-[10px] font-semibold">{row.champion.name}</span>
      </div>
      {ATTRS.map((a, i) => {
        const v = row.feedback.verdicts[a];
        const year = a === 'year' ? row.feedback.year : null;
        return (
          <motion.div
            key={a}
            initial={animate ? { rotateX: 90, opacity: 0 } : false}
            animate={{ rotateX: 0, opacity: 1 }}
            transition={{ delay: animate ? ((i + 1) * FLIP_MS) / 1000 : 0, duration: 0.3 }}
            className={`relative flex h-16 w-[4.6rem] flex-col items-center justify-center overflow-hidden rounded-xl px-1 text-center text-[11px] font-semibold leading-tight shadow-inner ${VERDICT_BG[v]}`}
          >
            {year && (
              <span className="absolute inset-0 flex items-center justify-center text-black/25">
                {year === 'higher' ? <ArrowUp className="h-12 w-12" strokeWidth={3} /> : <ArrowDown className="h-12 w-12" strokeWidth={3} />}
              </span>
            )}
            <span className={`relative line-clamp-4 ${a === 'year' ? 'text-base' : ''}`}>{cellText(row, a)}</span>
          </motion.div>
        );
      })}
    </motion.div>
  );
}

function Legend() {
  return (
    <div className="card w-full max-w-md space-y-2 p-4 text-sm text-slate-300">
      <p>Guess any champion and compare its traits with today's answer:</p>
      <div className="flex flex-wrap gap-3">
        <span className="flex items-center gap-1.5">
          <span className={`h-4 w-4 rounded ${VERDICT_BG.correct}`} /> exact
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-4 w-4 rounded ${VERDICT_BG.partial}`} /> some overlap
        </span>
        <span className="flex items-center gap-1.5">
          <span className={`h-4 w-4 rounded ${VERDICT_BG.wrong}`} /> no match
        </span>
        <span className="flex items-center gap-1.5">
          <ArrowUp className="h-4 w-4" /> released later
        </span>
      </div>
    </div>
  );
}
