// Rare Answers: shared constants, tiers, the group twist and the types sent to clients.
// The answer lists themselves live server-side (worker/games/rare/data/prompts.json).

export const PROMPTS_PER_GAME = 7;
export const ANSWER_MS = 25_000;
/** network slack: answers this late after the deadline still count */
export const LATE_GRACE_MS = 1_500;

/** tier 1 = most common … 6 = rarest; 0 = not on our list / no answer */
export type Tier = 0 | 1 | 2 | 3 | 4 | 5 | 6;
export const TIER_POINTS = [0, 10, 20, 35, 55, 80, 120] as const;
export const TIER_NAMES = ['Miss', 'Common', 'Uncommon', 'Rare', 'Epic', 'Legendary', 'Mythic'] as const;
/** gem colours per tier (also used by Pass the Puffer) */
export const TIER_COLORS = ['#475569', '#94a3b8', '#4ade80', '#38bdf8', '#a78bfa', '#fb923c', '#f43f5e'] as const;

export type Twist = 'shared' | 'unique' | null;

export interface GroupEntry {
  id: string;
  /** canonical answer (null = no valid answer) */
  canonical: string | null;
  tier: Tier;
}

export interface GroupScore {
  id: string;
  base: number;
  points: number;
  twist: Twist;
  /** how many OTHER players gave the same answer */
  sharedWith: number;
}

/**
 * The group twist, for one prompt:
 *  - someone else gave the same (canonical) answer → half points
 *  - nobody else did, and at least 2 players gave a valid answer → +25% unique bonus
 */
export function groupScores(entries: readonly GroupEntry[]): GroupScore[] {
  const valid = entries.filter((e) => e.canonical && e.tier > 0);
  return entries.map((e) => {
    const base = TIER_POINTS[e.tier] ?? 0;
    if (!e.canonical || e.tier === 0) return { id: e.id, base: 0, points: 0, twist: null, sharedWith: 0 };
    const sharedWith = valid.filter((o) => o.id !== e.id && o.canonical === e.canonical).length;
    if (sharedWith > 0) return { id: e.id, base, points: Math.round(base * 0.5), twist: 'shared', sharedWith };
    if (valid.length >= 2) return { id: e.id, base, points: Math.round(base * 1.25), twist: 'unique', sharedWith };
    return { id: e.id, base, points: base, twist: null, sharedWith };
  });
}

export interface RarePromptInfo {
  id: string;
  text: string;
  emoji: string;
}

/** Examples per tier shown once a prompt is over ("you could have said…"). */
export type TierExamples = { tier: Tier; answers: string[] }[];

export interface RareAnswer {
  promptId: string;
  /** what the player typed ('' = ran out of time) */
  text: string;
  canonical: string | null;
  tier: Tier;
  /** ms from the prompt being shown to the answer */
  ms: number;
  base: number;
  /** after the group twist (daily: changes as friends finish) */
  points: number;
  twist: Twist;
  sharedWith: number;
}

// ------------------------------------------------------------------ daily / solo

export type RareMove = { type: 'serve' } | { type: 'answer'; text: string } | { type: 'timeout' };

export interface RareView {
  total: number;
  /** answers so far (your own; tiers revealed instantly) */
  answers: RareAnswer[];
  /** the prompt on screen right now, if one has been served */
  current: { index: number; prompt: RarePromptInfo; servedAt: number; endsAt: number } | null;
  serverNow: number;
  done: boolean;
  /** only once done: every prompt with examples per tier */
  reveal?: { prompt: RarePromptInfo; examples: TierExamples }[];
}

export interface RareSummary {
  prompts: RarePromptInfo[];
  answers: RareAnswer[];
  total: number;
}

/** Friends see this while you play: how far you are, tier gems and base points. No answers. */
export interface RareProgress {
  done: number;
  total: number;
  points: number;
  tiers: Tier[];
}

export function rareShareText(opts: { day?: string; answers: RareAnswer[]; total: number }): string {
  const gems = ['⬛', '⚪', '🟢', '🔵', '🟣', '🟠', '🔴'];
  return `💎 Rare Answers ${opts.day ?? 'solo'}: ${opts.total} pts\n${opts.answers.map((a) => gems[a.tier]).join('')}`;
}

// ------------------------------------------------------------------ live room

export interface RareLiveOptions {
  prompts: number; // 3..10
  seconds: number; // 10..60
}

export type RareLiveAction = { type: 'answer'; text: string };

export interface RareLiveRound {
  prompt: RarePromptInfo;
  answers: Record<string, { text: string; canonical: string | null; tier: Tier; points: number; twist: Twist }>;
  examples: TierExamples;
}

export interface RareLiveView {
  phase: 'answering' | 'reveal' | 'done';
  index: number;
  total: number;
  seconds: number;
  prompt: RarePromptInfo;
  endsAt: number;
  players: string[];
  left: string[];
  /** who has locked in an answer for the current prompt (not what) */
  locked: string[];
  /** the viewer's own locked answer */
  mine: { text: string; tier: Tier } | null;
  /** last finished prompt (shown during reveal and at the end) */
  last: RareLiveRound | null;
  history: RareLiveRound[];
  totals: Record<string, number>;
}
