import { rareMeta } from '../../../shared/games/rare/meta';
import {
  ANSWER_MS,
  LATE_GRACE_MS,
  PROMPTS_PER_GAME,
  TIER_POINTS,
  groupScores,
  type RareAnswer,
  type RareMove,
  type RareProgress,
  type RareSummary,
  type RareView,
} from '../../../shared/games/rare/logic';
import { normalize } from '../../../shared/fuzzy';
import { shuffle } from '../../../shared/rng';
import type { PuzzleGame, PuzzleResult } from '../types';
import { PROMPTS, dailyPromptIds, examples, matchAnswer, promptById, promptInfo } from './prompts';

interface Puzzle {
  promptIds: string[];
}
export interface RareState {
  /** copied from the puzzle at start, so adding prompts to the bank never changes a game in progress */
  promptIds: string[];
  answers: RareAnswer[];
  /** when the current prompt was shown (server time), null = waiting for the player to reveal it */
  servedAt: number | null;
}

const total = (s: RareState) => s.answers.reduce((a, x) => a + x.points, 0);

function record(s: RareState, text: string, now: number, match: ReturnType<typeof matchAnswer>): RareState {
  const tier = match?.tier ?? 0;
  const base = TIER_POINTS[tier];
  const a: RareAnswer = {
    promptId: s.promptIds[s.answers.length],
    text,
    canonical: match?.canonical ?? null,
    tier,
    ms: Math.min(ANSWER_MS, Math.max(0, now - (s.servedAt ?? now))),
    base,
    points: base,
    twist: null,
    sharedWith: 0,
  };
  return { ...s, answers: [...s.answers, a], servedAt: null };
}

export const rareServer: PuzzleGame<Puzzle, RareState, RareMove, RareView> = {
  meta: rareMeta,
  generateDaily: ({ secret, day }) => ({ promptIds: dailyPromptIds(secret, day, PROMPTS_PER_GAME) }),
  generateSolo: (rng) => ({ promptIds: shuffle(PROMPTS, rng).slice(0, PROMPTS_PER_GAME).map((p) => p.id) }),
  initState: (p) => ({ promptIds: p.promptIds.slice(), answers: [], servedAt: null }),

  move(_p, s, m, { now }) {
    if (this.isDone(s)) return { error: 'Game over' };
    const prompt = promptById(s.promptIds[s.answers.length]);
    if (m?.type === 'serve') {
      if (s.servedAt != null) return { state: s }; // already showing (e.g. after a refresh)
      return { state: { ...s, servedAt: now } };
    }
    if (s.servedAt == null) return { error: 'Reveal the prompt first' };
    const late = now > s.servedAt + ANSWER_MS + LATE_GRACE_MS;
    if (m?.type === 'timeout') {
      if (now < s.servedAt + ANSWER_MS - LATE_GRACE_MS) return { error: 'Time is not up yet' };
      return { state: record(s, '', now, null) };
    }
    if (m?.type === 'answer') {
      if (late) return { state: record(s, '', now, null) }; // too late: counts as no answer
      const text = String(m.text ?? '').trim().slice(0, 40);
      if (!normalize(text)) return { error: 'Type something!' };
      const match = matchAnswer(prompt, text);
      if (!match) return { error: 'Not on our list. Try another!' };
      return { state: record(s, text, now, match) };
    }
    return { error: 'Unknown move' };
  },

  isDone: (s) => s.answers.length >= s.promptIds.length,

  view(_p, s, { now }) {
    const done = this.isDone(s);
    const idx = s.answers.length;
    return {
      total: s.promptIds.length,
      answers: s.answers,
      current:
        !done && s.servedAt != null
          ? { index: idx, prompt: promptInfo(promptById(s.promptIds[idx])), servedAt: s.servedAt, endsAt: s.servedAt + ANSWER_MS }
          : null,
      serverNow: now,
      done,
      ...(done
        ? {
            reveal: s.promptIds.map((id, i) => {
              const p = promptById(id);
              return { prompt: promptInfo(p), examples: examples(p, 3, [s.answers[i]?.canonical ?? '']) };
            }),
          }
        : {}),
    };
  },

  progress: (s): RareProgress => ({
    done: s.answers.length,
    total: s.promptIds.length,
    points: s.answers.reduce((a, x) => a + x.base, 0),
    tiers: s.answers.map((a) => a.tier),
  }),

  result(_p, s): PuzzleResult {
    const summary: RareSummary = {
      prompts: s.promptIds.map((id) => promptInfo(promptById(id))),
      answers: s.answers,
      total: total(s),
    };
    return resultFor(summary);
  },

  groupAdjust(results) {
    const sums = results.map((r) => ({ id: r.profileId, s: r.summary as RareSummary }));
    // re-score prompt by prompt (players normally share the same prompts; match by prompt id anyway)
    const adjusted = new Map(sums.map(({ id, s }) => [id, { ...s, answers: s.answers.map((a) => ({ ...a })) }]));
    const promptIds = new Set(sums.flatMap(({ s }) => s.answers.map((a) => a.promptId)));
    for (const pid of promptIds) {
      const entries = sums.flatMap(({ id, s }) =>
        s.answers.filter((a) => a.promptId === pid).map((a) => ({ id, canonical: a.canonical, tier: a.tier })),
      );
      for (const g of groupScores(entries)) {
        const a = adjusted.get(g.id)!.answers.find((x) => x.promptId === pid)!;
        a.points = g.points;
        a.twist = g.twist;
        a.sharedWith = g.sharedWith;
      }
    }
    const out: Record<string, Omit<PuzzleResult, 'qualified'>> = {};
    for (const [id, s] of adjusted) {
      s.total = s.answers.reduce((a, x) => a + x.points, 0);
      const { sortKey, display, summary } = resultFor(s);
      out[id] = { sortKey, display, summary };
    }
    return out;
  },
};

function resultFor(s: RareSummary): PuzzleResult {
  const answerMs = s.answers.reduce((a, x) => a + x.ms, 0);
  return { qualified: true, sortKey: [-s.total, answerMs], display: `${s.total} pts`, summary: s };
}
