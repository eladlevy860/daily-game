export const WORD_LENGTH = 5;
export const MAX_GUESSES = 6;

export type LetterState = 'correct' | 'present' | 'absent';

/** Standard Wordle colouring, including duplicate-letter handling. */
export function scoreGuess(guess: string, answer: string): LetterState[] {
  const res: LetterState[] = Array(guess.length).fill('absent');
  const remaining = new Map<string, number>();
  for (let i = 0; i < answer.length; i++) {
    if (guess[i] === answer[i]) res[i] = 'correct';
    else remaining.set(answer[i], (remaining.get(answer[i]) ?? 0) + 1);
  }
  for (let i = 0; i < guess.length; i++) {
    if (res[i] === 'correct') continue;
    const left = remaining.get(guess[i]) ?? 0;
    if (left > 0) {
      res[i] = 'present';
      remaining.set(guess[i], left - 1);
    }
  }
  return res;
}

export interface WordleMove {
  guess: string;
}

/** What the client sees. `answer` only appears once the game is over. */
export interface WordleView {
  guesses: string[];
  feedback: LetterState[][];
  done: boolean;
  solved: boolean;
  answer?: string;
}

/** Stored with results; shown to others only after they finish their own game. */
export interface WordleSummary {
  feedback: LetterState[][];
  guesses: string[];
  solved: boolean;
}

/** Live progress friends can see mid-game: colours only, never letters. */
export interface WordleProgress {
  feedback: LetterState[][];
  solved: boolean;
}

const EMOJI: Record<LetterState, string> = { correct: '🟩', present: '🟨', absent: '⬛' };

export function emojiGrid(feedback: LetterState[][]): string {
  return feedback.map((row) => row.map((s) => EMOJI[s]).join('')).join('\n');
}

export function shareText(opts: { day?: string; feedback: LetterState[][]; solved: boolean; seconds?: number }): string {
  const score = opts.solved ? `${opts.feedback.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`;
  const head = `Wordle ${opts.day ?? 'solo'} ${score}${opts.seconds != null ? ` ⏱️${formatSeconds(opts.seconds)}` : ''}`;
  return `${head}\n${emojiGrid(opts.feedback)}`;
}

export function formatSeconds(s: number): string {
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return m > 0 ? `${m}:${String(r).padStart(2, '0')}` : `${r}s`;
}
