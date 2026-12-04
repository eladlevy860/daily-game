// Pass the Puffer: shared types (views sent to clients) and tuning.
// Prompts and rarity tiers come from the Rare Answers bank (server-only).
import type { RarePromptInfo, Tier, TierExamples } from '../rare/logic';

export type PufferSpeed = 'chill' | 'normal' | 'fast';

/** Fuse per turn: starts at `start` and loses `step` with every pass, down to `min`. */
export const SPEEDS: Record<PufferSpeed, { start: number; min: number; step: number }> = {
  chill: { start: 20_000, min: 8_000, step: 600 },
  normal: { start: 15_000, min: 6_000, step: 500 },
  fast: { start: 10_000, min: 4_000, step: 400 },
};

export const METER_MAX = 100;
/** meter gained per answer tier (0 = none … 6 = mythic). Two legendary answers ≈ one life. */
export const METER_GAIN = [0, 6, 12, 22, 35, 50, 75] as const;
export const MAX_LIVES = 5;
export const COUNTDOWN_MS = 3_000;
export const POP_MS = 5_500;

export interface PufferOptions {
  lives: number; // 1..5
  speed: PufferSpeed;
}

export interface PufferSaid {
  text: string;
  canonical: string;
  tier: Tier;
  by: string;
  points: number;
}

export interface PufferEvent {
  id: number;
  type: 'answer' | 'life' | 'pop' | 'out' | 'left' | 'end' | 'newprompt';
  who?: string;
  text?: string;
  tier?: Tier;
}

export interface PufferView {
  phase: 'countdown' | 'playing' | 'popped' | 'done';
  prompt: RarePromptInfo;
  /** prompts played so far (1-based for display) */
  promptNo: number;
  players: string[];
  alive: string[];
  /** elimination order, first out first */
  out: string[];
  left: string[];
  lives: Record<string, number>;
  meter: Record<string, number>;
  score: Record<string, number>;
  holder: string;
  /** current turn: started / ends (server time) */
  turnStartedAt: number;
  turnEndsAt: number;
  /** ends of countdown / popped phases */
  phaseEndsAt: number;
  passes: number;
  said: PufferSaid[];
  /** what happened at the last pop (shown during 'popped' and at the end) */
  popped: { who: string; lostLife: boolean; eliminated: boolean; missed: TierExamples } | null;
  events: PufferEvent[];
  maxLives: number;
}

export type PufferAction = { type: 'answer'; text: string };
