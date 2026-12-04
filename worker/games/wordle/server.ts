import { wordleMeta } from '../../../shared/games/wordle/meta';
import {
  MAX_GUESSES,
  WORD_LENGTH,
  scoreGuess,
  type WordleMove,
  type WordleSummary,
  type WordleView,
  type WordleProgress,
  type LetterState,
} from '../../../shared/games/wordle/logic';
import { dailyIndex, randInt } from '../../../shared/rng';
import type { PuzzleGame } from '../types';
import answers from './data/answers.json';
// Same file the client uses for instant "not in word list" feedback.
import guessList from '../../../shared/games/wordle/guesses.json';

const ANSWERS = answers as string[];
const VALID = new Set<string>(guessList as string[]);

interface Puzzle {
  answer: string;
}
interface State {
  guesses: string[];
  feedback: LetterState[][];
}

const solved = (s: State) => s.feedback.length > 0 && s.feedback.at(-1)!.every((x) => x === 'correct');

export const wordleServer: PuzzleGame<Puzzle, State, WordleMove, WordleView> = {
  meta: wordleMeta,
  generateDaily: ({ secret, day }) => ({ answer: ANSWERS[dailyIndex(ANSWERS.length, secret, 'wordle', day)] }),
  generateSolo: (rng) => ({ answer: ANSWERS[randInt(rng, ANSWERS.length)] }),
  initState: () => ({ guesses: [], feedback: [] }),
  move(p, s, m) {
    const guess = String(m?.guess ?? '').trim().toLowerCase();
    if (this.isDone(s)) return { error: 'Game over' };
    if (!new RegExp(`^[a-z]{${WORD_LENGTH}}$`).test(guess)) return { error: `Need ${WORD_LENGTH} letters` };
    if (!VALID.has(guess)) return { error: 'Not in word list' };
    return { state: { guesses: [...s.guesses, guess], feedback: [...s.feedback, scoreGuess(guess, p.answer)] } };
  },
  isDone: (s) => solved(s) || s.guesses.length >= MAX_GUESSES,
  view(p, s) {
    const done = this.isDone(s);
    return { guesses: s.guesses, feedback: s.feedback, done, solved: solved(s), ...(done ? { answer: p.answer } : {}) };
  },
  progress: (s): WordleProgress => ({ feedback: s.feedback, solved: solved(s) }),
  result(_p, s) {
    const ok = solved(s);
    const summary: WordleSummary = { feedback: s.feedback, guesses: s.guesses, solved: ok };
    return {
      qualified: ok,
      sortKey: [ok ? s.guesses.length : MAX_GUESSES + 1],
      display: ok ? `${s.guesses.length}/${MAX_GUESSES}` : `X/${MAX_GUESSES}`,
      summary,
    };
  },
};
