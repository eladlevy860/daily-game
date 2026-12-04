// Pass the Puffer: shared types (views sent to clients) and timing constants.

export const CHALLENGE_WINDOW_MS = 6_000; // how long the last answer can be challenged
export const VOTE_MS = 10_000; // how long a challenge vote stays open
export const INTERMISSION_MS = 3_500; // pause after a pop before the next puffer
export const FUSE_MIN_MS = 10_000;
export const FUSE_MAX_MS = 30_000;

export interface PufferOptions {
  rounds: number; // 1..5
  /** unknown answers (not in our list) are rejected instead of being left to challenges */
  strict: boolean;
}

export interface PufferAnswer {
  text: string;
  by: string;
  /** found in our category list (hint for challengers) */
  known: boolean;
  status: 'ok' | 'rejected';
}

export interface PufferEvent {
  id: number;
  type: 'answer' | 'challenge' | 'upheld' | 'rejected' | 'boom' | 'left' | 'round' | 'end';
  who?: string;
  text?: string;
}

export interface PufferView {
  phase: 'playing' | 'intermission' | 'done';
  round: number;
  rounds: number;
  category: { name: string; emoji: string };
  players: string[];
  alive: string[];
  /** elimination order this round */
  out: string[];
  holder: string;
  /** ms the current puffer has burned (NOT the fuse length — that stays secret) */
  burned: number;
  paused: boolean;
  answers: PufferAnswer[];
  /** last answer can be challenged until (server time), or null */
  challengeUntil: number | null;
  challenge: {
    answer: PufferAnswer;
    challenger: string;
    voters: string[];
    /** who has voted (not how, until resolved) */
    voted: string[];
    endsAt: number;
  } | null;
  totals: Record<string, number>;
  roundsLog: { round: number; category: string; placements: string[][] }[];
  intermissionUntil: number | null;
  events: PufferEvent[];
  left: string[];
}

export type PufferAction =
  | { type: 'answer'; text: string }
  | { type: 'challenge' }
  | { type: 'vote'; accept: boolean };
