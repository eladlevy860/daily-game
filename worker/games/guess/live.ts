// Guesstimate in a live room: everyone guesses the same question at once, then the reveal.
import { guessMeta } from '../../../shared/games/guess/meta';
import {
  GUESS_LATE_GRACE_MS,
  guessPoints,
  logError,
  parseGuess,
  type GuessLiveAction,
  type GuessLiveOptions,
  type GuessLiveRound,
  type GuessLiveView,
} from '../../../shared/games/guess/logic';
import { shuffle } from '../../../shared/rng';
import type { LiveGame, LiveOutcome } from '../types';
import { clampInt, placementsByTotal } from '../placements';
import { QUESTIONS, questionById, questionInfo } from './questions';

export const GUESS_REVEAL_MS = 9_000;
const START_DELAY_MS = 1_500;

export interface GuessLiveState {
  players: string[];
  left: string[];
  questionIds: string[];
  seconds: number;
  index: number;
  phase: 'answering' | 'reveal' | 'done';
  endsAt: number;
  guesses: Record<string, { text: string; value: number }>;
  history: GuessLiveRound[];
  totals: Record<string, number>;
}

const active = (s: GuessLiveState) => s.players.filter((p) => !s.left.includes(p));

function closeRound(s: GuessLiveState, now: number) {
  const q = questionById(s.questionIds[s.index]);
  const round: GuessLiveRound = { question: questionInfo(q), answer: q.a, guesses: {}, closest: [] };
  let best = Infinity;
  for (const id of active(s)) {
    const g = s.guesses[id];
    const points = guessPoints(g?.value ?? null, q.a);
    round.guesses[id] = { text: g?.text ?? '', value: g?.value ?? null, points };
    s.totals[id] = (s.totals[id] ?? 0) + points;
    if (g) best = Math.min(best, logError(g.value, q.a));
  }
  // crown the closest guess(es), but only when they actually scored
  round.closest = best < 1
    ? Object.entries(round.guesses)
        .filter(([, g]) => g.value != null && Math.abs(logError(g.value, q.a) - best) < 1e-12)
        .map(([id]) => id)
    : [];
  s.history = [...s.history, round];
  s.phase = 'reveal';
  s.endsAt = now + GUESS_REVEAL_MS;
}

function nextRound(s: GuessLiveState, now: number) {
  if (s.index + 1 >= s.questionIds.length || active(s).length === 0) {
    s.phase = 'done';
    return;
  }
  s.index += 1;
  s.guesses = {};
  s.phase = 'answering';
  s.endsAt = now + s.seconds * 1000;
}

export const guessLive: LiveGame<GuessLiveState, GuessLiveAction, GuessLiveOptions> = {
  meta: guessMeta,
  defaultOptions: { questions: 7, seconds: 30 },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<GuessLiveOptions>;
    return { questions: clampInt(o.questions, 3, 10, 7), seconds: clampInt(o.seconds, 15, 60, 30) };
  },

  init(players, options, ctx) {
    const pool = QUESTIONS.filter((q) => !ctx.avoid?.includes(q.id));
    return {
      players: players.slice(),
      left: [],
      questionIds: shuffle(pool, ctx.rng).slice(0, options.questions).map((q) => q.id),
      seconds: options.seconds,
      index: 0,
      phase: 'answering',
      endsAt: ctx.now + START_DELAY_MS + options.seconds * 1000,
      guesses: {},
      history: [],
      totals: Object.fromEntries(players.map((p) => [p, 0])),
    };
  },

  action(prev, pid, a, ctx) {
    if (prev.phase !== 'answering') return { error: 'Wait for the next question' };
    if (!prev.players.includes(pid) || prev.left.includes(pid)) return { error: "You're spectating" };
    if (prev.guesses[pid]) return { error: 'You already locked in' };
    if (ctx.now > prev.endsAt + GUESS_LATE_GRACE_MS) return { error: "Time's up" };
    if (a?.type !== 'answer') return { error: 'Unknown action' };
    const text = String(a.text ?? '').trim().slice(0, 32);
    const value = parseGuess(text, questionById(prev.questionIds[prev.index]).unit);
    if (value == null) return { error: 'Type a positive number (e.g. 1200, 3.5k, 2 million)' };
    const s: GuessLiveState = structuredClone(prev);
    s.guesses[pid] = { text, value };
    if (active(s).every((p) => s.guesses[p])) closeRound(s, ctx.now);
    return s;
  },

  tick(prev, ctx) {
    const s: GuessLiveState = structuredClone(prev);
    if (s.phase === 'answering' && ctx.now >= s.endsAt) closeRound(s, ctx.now);
    else if (s.phase === 'reveal' && ctx.now >= s.endsAt) nextRound(s, ctx.now);
    return s;
  },

  nextWake: (s) => (s.phase === 'done' ? null : s.endsAt),

  removePlayer(prev, pid, ctx) {
    const s: GuessLiveState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    delete s.guesses[pid];
    if (active(s).length === 0) s.phase = 'done';
    else if (s.phase === 'answering' && active(s).every((p) => s.guesses[p])) closeRound(s, ctx.now);
    return s;
  },

  view(s, viewer): GuessLiveView {
    return {
      phase: s.phase,
      index: s.index,
      total: s.questionIds.length,
      seconds: s.seconds,
      question: questionInfo(questionById(s.questionIds[s.index])),
      endsAt: s.endsAt,
      players: s.players,
      left: s.left,
      locked: s.phase === 'answering' ? Object.keys(s.guesses) : [],
      mine: s.phase === 'answering' ? (s.guesses[viewer] ?? null) : null,
      last: s.phase !== 'answering' ? (s.history.at(-1) ?? null) : null,
      history: s.history,
      totals: s.totals,
    };
  },

  outcome(s): LiveOutcome | null {
    if (s.phase !== 'done') return null;
    return {
      placements: placementsByTotal(s.players, s.totals),
      display: Object.fromEntries(s.players.map((p) => [p, `${s.totals[p] ?? 0} pts`])),
      summary: { history: s.history, totals: s.totals },
    };
  },
};
