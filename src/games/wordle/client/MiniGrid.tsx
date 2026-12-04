import type { LetterState, WordleProgress, WordleSummary } from '@shared/games/wordle/logic';
import { MAX_GUESSES, WORD_LENGTH } from '@shared/games/wordle/logic';

const BG: Record<LetterState, string> = {
  correct: 'bg-tile-correct',
  present: 'bg-tile-present',
  absent: 'bg-tile-absent',
};

/** Someone's finished grid. Shows the words too (only ever rendered after you finished). */
export function WordleMiniGrid({ summary, hideLetters }: { summary: Pick<WordleSummary, 'feedback'> & { guesses?: string[] }; hideLetters?: boolean }) {
  return (
    <div className="inline-grid gap-0.5" style={{ gridTemplateRows: `repeat(${MAX_GUESSES}, 1fr)` }}>
      {Array.from({ length: MAX_GUESSES }, (_, r) => (
        <div key={r} className="flex gap-0.5">
          {Array.from({ length: WORD_LENGTH }, (_, c) => {
            const st = summary.feedback[r]?.[c];
            return (
              <span
                key={c}
                className={`flex h-5 w-5 items-center justify-center rounded-[3px] text-[10px] font-bold uppercase ${st ? BG[st] : 'bg-white/5'}`}
              >
                {hideLetters ? '' : (summary.guesses?.[r]?.[c] ?? '')}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}

/** A friend's in-progress board: colours only, never letters. */
export function WordleProgressGrid({ progress }: { progress: WordleProgress }) {
  const n = progress.feedback.length;
  return (
    <div className="flex flex-col items-center gap-1">
      <WordleMiniGrid summary={{ feedback: progress.feedback }} hideLetters />
      <span className="text-xs font-semibold text-slate-300">
        {progress.solved ? `solved in ${n}` : `${n}/${MAX_GUESSES} tries`}
      </span>
    </div>
  );
}
