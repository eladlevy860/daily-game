// Mind Meld daily: 5 prompts from the Rare Answers bank, untimed (matching friends is the game,
// so looking things up doesn't help). Score = friends who said the same; re-scored as friends finish.
import { meldMeta } from '../../../shared/games/meld/meta';
import {
  MELD_MAX_LEN,
  MELD_PROMPTS_PER_DAY,
  meldGroups,
  type MeldAnswer,
  type MeldMove,
  type MeldProgress,
  type MeldSummary,
  type MeldView,
} from '../../../shared/games/meld/logic';
import { PROMPTS_PER_GAME, type TierExamples } from '../../../shared/games/rare/logic';
import { normalize } from '../../../shared/fuzzy';
import { dailyPicks, shuffle } from '../../../shared/rng';
import type { PuzzleGame, PuzzleResult } from '../types';
import { PROMPTS, dailyPromptIds, examples, matchAnswer, promptById, promptInfo, type Prompt } from '../rare/prompts';

interface Puzzle {
  promptIds: string[];
}
export interface MeldState {
  /** copied at start so changes to the prompt bank never alter a game in progress */
  promptIds: string[];
  answers: MeldAnswer[];
}

/** Today's Mind Meld prompts: never the same as today's Rare Answers prompts. */
export function meldDailyIds(secret: string, day: string): string[] {
  const rare = new Set(dailyPromptIds(secret, day, PROMPTS_PER_GAME));
  return dailyPicks(PROMPTS.length, MELD_PROMPTS_PER_DAY + PROMPTS_PER_GAME, secret, 'meld', day)
    .map((i) => PROMPTS[i].id)
    .filter((id) => !rare.has(id))
    .slice(0, MELD_PROMPTS_PER_DAY);
}

/** What most people say (the two most common tiers), shown after the game. */
export function crowdFavourites(p: Prompt): TierExamples {
  return examples(p, 4)
    .filter((e) => e.tier <= 2)
    .reverse();
}

export function meldAnswer(p: Prompt, raw: unknown): { text: string; canonical: string | null } | null {
  const text = String(raw ?? '').trim().slice(0, MELD_MAX_LEN);
  if (!normalize(text)) return null;
  return { text, canonical: matchAnswer(p, text)?.canonical ?? null };
}

const total = (answers: MeldAnswer[]) => answers.reduce((a, x) => a + x.matchedWith.length, 0);

export const meldServer: PuzzleGame<Puzzle, MeldState, MeldMove, MeldView> = {
  meta: meldMeta,
  generateDaily: ({ secret, day }) => ({ promptIds: meldDailyIds(secret, day) }),
  generateSolo: (rng) => ({ promptIds: shuffle(PROMPTS, rng).slice(0, MELD_PROMPTS_PER_DAY).map((p) => p.id) }),
  initState: (p) => ({ promptIds: p.promptIds.slice(), answers: [] }),

  move(_p, s, m) {
    if (this.isDone(s)) return { error: 'Game over' };
    if (m?.type !== 'answer') return { error: 'Unknown move' };
    const promptId = s.promptIds[s.answers.length];
    const a = meldAnswer(promptById(promptId), m.text);
    if (!a) return { error: 'Type something!' };
    return { state: { ...s, answers: [...s.answers, { promptId, ...a, matchedWith: [] }] } };
  },

  isDone: (s) => s.answers.length >= s.promptIds.length,

  view(_p, s) {
    const done = this.isDone(s);
    return {
      total: s.promptIds.length,
      prompts: s.promptIds.map((id) => promptInfo(promptById(id))),
      answers: s.answers,
      done,
      ...(done ? { crowd: s.promptIds.map((id) => crowdFavourites(promptById(id))) } : {}),
    };
  },

  progress: (s): MeldProgress => ({ done: s.answers.length, total: s.promptIds.length }),

  result(_p, s) {
    return resultFor({ prompts: s.promptIds.map((id) => promptInfo(promptById(id))), answers: s.answers, total: total(s.answers) });
  },

  groupAdjust(results) {
    const sums = results.map((r) => ({ id: r.profileId, s: r.summary as MeldSummary }));
    const adjusted = new Map(sums.map(({ id, s }) => [id, { ...s, answers: s.answers.map((a) => ({ ...a, matchedWith: [] as string[] })) }]));
    const promptIds = new Set(sums.flatMap(({ s }) => s.answers.map((a) => a.promptId)));
    for (const pid of promptIds) {
      const entries = sums.flatMap(({ id, s }) => s.answers.filter((a) => a.promptId === pid).map((a) => ({ id, text: a.text, canonical: a.canonical })));
      const groups = meldGroups(entries);
      for (const [id, others] of Object.entries(groups)) adjusted.get(id)!.answers.find((a) => a.promptId === pid)!.matchedWith = others;
    }
    const out: Record<string, Omit<PuzzleResult, 'qualified'>> = {};
    for (const [id, s] of adjusted) {
      s.total = total(s.answers);
      const { sortKey, display, summary } = resultFor(s);
      out[id] = { sortKey, display, summary };
    }
    return out;
  },
};

function resultFor(s: MeldSummary): PuzzleResult {
  return { qualified: true, sortKey: [-s.total], display: `${s.total} match${s.total === 1 ? '' : 'es'}`, summary: s };
}
