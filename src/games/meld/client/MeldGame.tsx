import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Send, Share2 } from 'lucide-react';
import { MELD_MAX_LEN, type MeldView } from '@shared/games/meld/logic';
import { sfx } from '@/lib/sound';
import { copyText } from '@/lib/share';
import { useActivity } from '@/lib/hub';
import { usePuzzle } from '@/lib/usePuzzle';
import { toast } from '@/components/Toast';
import { Confetti } from '@/components/Confetti';
import { DailyResults } from '@/components/DailyResults';
import type { PlayProps } from '../../types';
import { Crowd, MELD_ACCENT } from './Cards';

export default function MeldGame({ mode }: PlayProps) {
  const { play, view, busy, shake, send } = usePuzzle<MeldView>('meld', mode);
  const [text, setText] = useState('');
  const [celebrate, setCelebrate] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  useActivity('Daily Mind Meld');

  const idx = view?.answers.length ?? 0;
  useEffect(() => {
    inputRef.current?.focus();
  }, [idx]);

  if (!play || !view) return <div className="py-20 text-center text-slate-400">Loading…</div>;
  const prompt = view.prompts[idx];

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    // clear right away so fast typists can start the next answer; restore it if the move fails
    const typed = text;
    setText('');
    const res = await send({ type: 'answer', text: typed });
    if (!res || res.error) setText((t) => t || typed);
    else {
      sfx.join();
      if (res.view.done) {
        sfx.win();
        setTimeout(() => setCelebrate(true), 200);
      }
    }
  };

  const share = async () => {
    const ok = await copyText(`🧠 Mind Meld ${play.day}: locked in! Can you read my mind?`);
    toast(ok ? 'Copied — paste it in Discord!' : 'Could not copy', ok ? 'success' : 'error');
  };

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-4">
      {celebrate && <Confetti />}
      <div className="flex items-center justify-between text-sm text-slate-400">
        <span>Daily · {play.day}</span>
        <span>
          {Math.min(idx + 1, view.total)}/{view.total}
        </span>
      </div>

      {/* answered prompts */}
      <ol className="flex flex-wrap justify-center gap-2">
        {view.prompts.map((p, i) => {
          const a = view.answers[i];
          return (
            <li
              key={p.id}
              className={`flex max-w-40 items-center gap-1.5 rounded-lg px-2 py-1 text-sm ${i === idx && !view.done ? 'bg-white/10 ring-2' : 'bg-black/20'}`}
              style={i === idx && !view.done ? { ['--tw-ring-color' as string]: `${MELD_ACCENT}99` } : undefined}
            >
              <span>{p.emoji}</span>
              <span className={`truncate ${a ? 'font-semibold text-fuchsia-200' : 'text-slate-500'}`}>{a ? a.text : i + 1}</span>
            </li>
          );
        })}
      </ol>

      {!view.done && prompt && (
        <section className="card p-5">
          <div className="space-y-4">
            <AnimatePresence mode="wait">
              <motion.div
                key={prompt.id}
                initial={{ opacity: 0, x: 30 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -30 }}
                transition={{ duration: 0.15 }}
                className="text-center font-display text-3xl sm:text-4xl"
              >
                <span className="mr-2">{prompt.emoji}</span>
                {prompt.text}
              </motion.div>
            </AnimatePresence>
            <form onSubmit={submit} className={`flex gap-2 ${shake ? 'animate-shake' : ''}`} key={shake}>
              <input
                ref={inputRef}
                className="input"
                placeholder="What will your friends say?"
                value={text}
                maxLength={MELD_MAX_LEN}
                autoFocus
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(e) => setText(e.target.value)}
              />
              <button className="btn-primary bg-fuchsia-600 shadow-fuchsia-500/25 hover:bg-fuchsia-500" disabled={busy || !text.trim()}>
                <Send className="h-5 w-5" />
              </button>
            </form>
            <p className="text-center text-xs text-slate-500">No timer. Think about what the group would say: 1 point per friend who says the same.</p>
          </div>
        </section>
      )}

      {view.done && (
        <motion.section initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="card space-y-3 p-4">
          <div className="text-center">
            <div className="font-display text-3xl">Locked in! 🧠</div>
            <div className="text-sm text-slate-400">Your matches show up below as friends finish.</div>
          </div>
          <ol className="space-y-2">
            {view.prompts.map((p, i) => (
              <li key={p.id} className="rounded-xl bg-black/20 p-2.5">
                <div className="flex items-center gap-2 text-sm text-slate-300">
                  <span>{p.emoji}</span>
                  <span className="flex-1 truncate">{p.text}</span>
                  <span className="font-semibold text-fuchsia-200">{view.answers[i]?.text}</span>
                </div>
                {view.crowd?.[i] && (
                  <div className="mt-1">
                    <Crowd crowd={view.crowd[i]} />
                  </div>
                )}
              </li>
            ))}
          </ol>
          <div className="flex justify-center">
            <button className="btn-primary" onClick={share}>
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
        </motion.section>
      )}

      <DailyResults gameId="meld" refreshKey={view.done} />
    </div>
  );
}
