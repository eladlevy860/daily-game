// Rare Answers prompt bank (server-only: the answer lists are the "answers").
// Shared by Rare Answers, Pass the Puffer and (later) Mind Meld.
import { buildIndex, findAnswer, type AnswerEntry } from '../../../shared/fuzzy';
import { dailyPicks } from '../../../shared/rng';
import type { RarePromptInfo, Tier, TierExamples } from '../../../shared/games/rare/logic';
import raw from './data/prompts.json';

export interface Prompt {
  id: string;
  prompt: string;
  emoji: string;
  /** tier ("1".."6") → answers ("canonical|alias|alias") */
  answers: Record<string, string[]>;
}

export const PROMPTS = raw as Prompt[];
const BY_ID = new Map(PROMPTS.map((p) => [p.id, p]));

interface Indexed {
  entries: AnswerEntry[];
  tiers: Tier[];
}
const cache = new Map<string, Indexed>();
function indexed(p: Prompt): Indexed {
  let ix = cache.get(p.id);
  if (!ix) {
    const flat: string[] = [];
    const tiers: Tier[] = [];
    for (const [t, list] of Object.entries(p.answers))
      for (const a of list) {
        flat.push(a);
        tiers.push(Number(t) as Tier);
      }
    ix = { entries: buildIndex(flat), tiers };
    cache.set(p.id, ix);
  }
  return ix;
}

export const promptById = (id: string): Prompt => BY_ID.get(id) ?? PROMPTS[0];
export const promptInfo = (p: Prompt): RarePromptInfo => ({ id: p.id, text: p.prompt, emoji: p.emoji });
export const answerCount = (p: Prompt) => indexed(p).entries.length;

export interface Match {
  canonical: string;
  tier: Tier;
}

/** Fuzzy-match a typed answer against a prompt (aliases, plurals, small typos). null = not on our list. */
export function matchAnswer(p: Prompt, text: string): Match | null {
  const ix = indexed(p);
  const i = findAnswer(text, ix.entries);
  return i < 0 ? null : { canonical: ix.entries[i].canonical, tier: ix.tiers[i] };
}

/** A few example answers per tier, rarest first ("you could have said…"). */
export function examples(p: Prompt, perTier = 3, exclude: string[] = []): TierExamples {
  const out: TierExamples = [];
  for (let t = 6; t >= 1; t--) {
    const list = (p.answers[String(t)] ?? [])
      .map((a) => a.split('|')[0])
      .filter((a) => !exclude.includes(a))
      .slice(0, perTier);
    if (list.length) out.push({ tier: t as Tier, answers: list });
  }
  return out;
}

/** Prompt ids used by today's Rare Answers daily (live games avoid them: no spoilers). */
export function dailyPromptIds(secret: string, day: string, count: number): string[] {
  return dailyPicks(PROMPTS.length, count, secret, 'rare', day).map((i) => PROMPTS[i].id);
}
