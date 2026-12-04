// Mind Meld: everyone answers the same Rare Answers prompts; 1 point per friend who said the same.
// Answers don't need to be on our list (any answer can match a friend's), but list answers are
// canonicalised first so aliases match ("kiwifruit" = "kiwi").
import { normalize, sameAnswer } from '../../fuzzy';
import type { RarePromptInfo, TierExamples } from '../rare/logic';

export const MELD_PROMPTS_PER_DAY = 5;
export const MELD_MAX_LEN = 32;

export interface MeldEntry {
  id: string;
  /** what was typed ('' = no answer) */
  text: string;
  /** canonical answer when it is on our list */
  canonical: string | null;
}

/** Do two answers match? List answers compare canonically; anything else fuzzily. */
export function meldMatch(a: Pick<MeldEntry, 'text' | 'canonical'>, b: Pick<MeldEntry, 'text' | 'canonical'>): boolean {
  if (!normalize(a.text) || !normalize(b.text)) return false;
  if (a.canonical && b.canonical) return a.canonical === b.canonical;
  return sameAnswer(a.canonical ?? a.text, b.canonical ?? b.text) || sameAnswer(a.text, b.text);
}

/**
 * Group matching answers (transitively). Returns, per player id, the OTHER player ids in their
 * group. Empty answers never match.
 */
export function meldGroups(entries: readonly MeldEntry[]): Record<string, string[]> {
  const parent = entries.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < entries.length; i++)
    for (let j = i + 1; j < entries.length; j++) if (meldMatch(entries[i], entries[j])) parent[find(i)] = find(j);
  const out: Record<string, string[]> = {};
  entries.forEach((e, i) => {
    out[e.id] = normalize(e.text) ? entries.filter((_, j) => j !== i && find(j) === find(i)).map((o) => o.id) : [];
  });
  return out;
}

// ------------------------------------------------------------------ daily

export interface MeldAnswer {
  promptId: string;
  text: string;
  canonical: string | null;
  /** ids of friends who said the same (daily: grows as friends finish) */
  matchedWith: string[];
}

export type MeldMove = { type: 'answer'; text: string };

export interface MeldView {
  total: number;
  prompts: RarePromptInfo[];
  answers: MeldAnswer[];
  done: boolean;
  /** only once done: the crowd's favourite answers per prompt */
  crowd?: TierExamples[];
}

export interface MeldSummary {
  prompts: RarePromptInfo[];
  answers: MeldAnswer[];
  total: number;
}

/** Spoiler-free: how many prompts a friend has answered. */
export interface MeldProgress {
  done: number;
  total: number;
}

// ------------------------------------------------------------------ live room

export interface MeldLiveOptions {
  prompts: number; // 3..10
  seconds: number; // 10..60
}

export type MeldLiveAction = { type: 'answer'; text: string };

export interface MeldLiveRound {
  prompt: RarePromptInfo;
  answers: Record<string, { text: string; points: number; matchedWith: string[] }>;
  crowd: TierExamples;
  /** everyone (2+) gave the same answer */
  fullMeld: boolean;
}

export interface MeldLiveView {
  phase: 'answering' | 'reveal' | 'done';
  index: number;
  total: number;
  seconds: number;
  prompt: RarePromptInfo;
  endsAt: number;
  players: string[];
  left: string[];
  locked: string[];
  mine: string | null;
  last: MeldLiveRound | null;
  history: MeldLiveRound[];
  totals: Record<string, number>;
}
