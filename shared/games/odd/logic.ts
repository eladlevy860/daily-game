// Odd One Out: a hidden-role word game. Types shared by the engine (worker/games/odd/live.ts) and client.

export const ODD_INTRO_MS = 6_000;
export const ODD_VOTE_MS = 60_000;
export const ODD_GUESS_MS = 25_000;
export const ODD_REVEAL_MS = 10_000;
export const ODD_CLUE_MAX = 24;

export const ODD_POINTS = {
  /** crew member who voted for the odd one out */
  rightVote: 1,
  /** the odd one out was not caught */
  escaped: 3,
  /** caught, but guessed the word */
  stole: 2,
  /** caught and missed the word: every crew member */
  crewWin: 1,
} as const;

export interface OddOptions {
  rounds: number; // 3..8
  clueLaps: number; // 1..2
  clueSeconds: number; // 15..60
}

export type OddAction = { type: 'clue'; text: string } | { type: 'vote'; target: string } | { type: 'guess'; word: string };

export interface OddClue {
  by: string;
  /** null = ran out of time */
  text: string | null;
}

export interface OddRound {
  category: string;
  emoji: string;
  word: string;
  impostor: string;
  clues: OddClue[];
  votes: Record<string, string>;
  /** most-voted player (null on a tie) */
  accused: string | null;
  caught: boolean;
  guess: string | null;
  /** the odd one out left the room mid-round */
  fled: boolean;
  points: Record<string, number>;
}

export type OddPhase = 'intro' | 'clue' | 'vote' | 'guess' | 'reveal' | 'done';

export interface OddView {
  phase: OddPhase;
  round: number;
  rounds: number;
  endsAt: number;
  players: string[];
  left: string[];
  category: string;
  emoji: string;
  words: string[];
  /** the viewer's role this round */
  role: 'crew' | 'odd' | 'spectator';
  /** the secret word: crew only (everyone once revealed) */
  word: string | null;
  /** known to the odd one out themselves, and to everyone from the guess phase on */
  impostor: string | null;
  clues: OddClue[];
  /** whose turn it is to give a clue */
  turn: string | null;
  turnsLeft: number;
  clueSeconds: number;
  /** who has voted (during the vote; not for whom) */
  voted: string[];
  myVote: string | null;
  /** last finished round (reveal / done) */
  last: OddRound | null;
  history: OddRound[];
  totals: Record<string, number>;
}
