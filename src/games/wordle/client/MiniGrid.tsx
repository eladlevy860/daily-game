import type { LetterState, WordleSummary } from '@shared/games/wordle/logic';
import { MAX_GUESSES, WORD_LENGTH } from '@shared/games/wordle/logic';

const BG: Record<LetterState, string> = {
  correct: 'bg-tile-correct',
  present: 'bg-tile-present',
  absent: 'bg-tile-absent',
};

/** Someone's finished grid. Shows the words too (only ever rendered after you finished). */
export function WordleMiniGrid({ summary }: { summary: WordleSummary }) {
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
                {summary.guesses[r]?.[c] ?? ''}
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
