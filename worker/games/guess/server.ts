// Guesstimate daily/solo: 5 numeric questions, 30 s each (timed on the server, like Rare Answers).
import { guessMeta } from '../../../shared/games/guess/meta';
import {
  GUESS_ANSWER_MS,
  GUESS_LATE_GRACE_MS,
  GUESS_PER_DAY,
  guessPoints,
  parseGuess,
  type GuessEntry,
  type GuessMove,
  type GuessProgress,
  type GuessSummary,
  type GuessView,
} from '../../../shared/games/guess/logic';
import { shuffle } from '../../../shared/rng';
import type { PuzzleGame, PuzzleResult } from '../types';
import { QUESTIONS, guessDailyIds, questionById, questionInfo } from './questions';

interface Puzzle {
  questionIds: string[];
}
export interface GuessState {
  /** copied at start so changes to the bank never alter a game in progress */
  questionIds: string[];
  guesses: GuessEntry[];
  servedAt: number | null;
}

function record(s: GuessState, text: string, value: number | null, now: number): GuessState {
  const q = questionById(s.questionIds[s.guesses.length]);
  const g: GuessEntry = {
    questionId: q.id,
    text,
    value,
    points: guessPoints(value, q.a),
    ms: Math.min(GUESS_ANSWER_MS, Math.max(0, now - (s.servedAt ?? now))),
  };
  return { ...s, guesses: [...s.guesses, g], servedAt: null };
}

const total = (gs: GuessEntry[]) => gs.reduce((a, g) => a + g.points, 0);

export const guessServer: PuzzleGame<Puzzle, GuessState, GuessMove, GuessView> = {
  meta: guessMeta,
  generateDaily: ({ secret, day }) => ({ questionIds: guessDailyIds(secret, day) }),
  generateSolo: (rng) => ({ questionIds: shuffle(QUESTIONS, rng).slice(0, GUESS_PER_DAY).map((q) => q.id) }),
  initState: (p) => ({ questionIds: p.questionIds.slice(), guesses: [], servedAt: null }),

  move(_p, s, m, { now }) {
    if (this.isDone(s)) return { error: 'Game over' };
    if (m?.type === 'serve') return { state: s.servedAt != null ? s : { ...s, servedAt: now } };
    if (s.servedAt == null) return { error: 'Reveal the question first' };
    if (m?.type === 'timeout') {
      if (now < s.servedAt + GUESS_ANSWER_MS - GUESS_LATE_GRACE_MS) return { error: 'Time is not up yet' };
      return { state: record(s, '', null, now) };
    }
    if (m?.type === 'answer') {
      if (now > s.servedAt + GUESS_ANSWER_MS + GUESS_LATE_GRACE_MS) return { state: record(s, '', null, now) };
      const text = String(m.text ?? '').trim().slice(0, 32);
      const value = parseGuess(text, questionById(s.questionIds[s.guesses.length]).unit);
      if (value == null) return { error: 'Type a positive number (e.g. 1200, 3.5k, 2 million)' };
      return { state: record(s, text, value, now) };
    }
    return { error: 'Unknown move' };
  },

  isDone: (s) => s.guesses.length >= s.questionIds.length,

  view(_p, s, { now }) {
    const done = this.isDone(s);
    const idx = s.guesses.length;
    return {
      total: s.questionIds.length,
      // answers to questions you've already answered are revealed right away
      guesses: s.guesses.map((g) => {
        const q = questionById(g.questionId);
        return { ...g, answer: q.a, question: questionInfo(q) };
      }),
      current:
        !done && s.servedAt != null
          ? { index: idx, question: questionInfo(questionById(s.questionIds[idx])), servedAt: s.servedAt, endsAt: s.servedAt + GUESS_ANSWER_MS }
          : null,
      serverNow: now,
      done,
    };
  },

  progress: (s): GuessProgress => ({ done: s.guesses.length, total: s.questionIds.length, points: s.guesses.map((g) => g.points) }),

  result(_p, s): PuzzleResult {
    const summary: GuessSummary = {
      questions: s.questionIds.map((id) => {
        const q = questionById(id);
        return { ...questionInfo(q), answer: q.a };
      }),
      guesses: s.guesses,
      total: total(s.guesses),
    };
    return { qualified: true, sortKey: [-summary.total, s.guesses.reduce((a, g) => a + g.ms, 0)], display: `${summary.total} pts`, summary };
  },
};
