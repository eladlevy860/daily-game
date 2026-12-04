// Dial In: a spectrum clue game. Positions are 0 (left end) … 100 (right end).

export const DIAL_REVEAL_MS = 9_000;
export const DIAL_SKIP_MS = 4_000;
export const DIAL_CLUE_MAX = 40;

/** distance → points: within 3 = 4 (bullseye), 8 = 3, 14 = 2, 20 = 1 */
export const DIAL_BANDS: readonly [number, number][] = [
  [3, 4],
  [8, 3],
  [14, 2],
  [20, 1],
];

export function dialPoints(guess: number | null, target: number): number {
  if (guess == null) return 0;
  const d = Math.abs(guess - target);
  for (const [w, p] of DIAL_BANDS) if (d <= w) return p;
  return 0;
}

export const clampPos = (v: unknown) => Math.min(100, Math.max(0, Math.round(Number(v))));

export interface DialSpectrum {
  left: string;
  right: string;
}

export interface DialOptions {
  laps: number; // 1..2: how many times everyone is the Tuner
  clueSeconds: number; // 30..120
  guessSeconds: number; // 15..60
}

export type DialAction = { type: 'clue'; text: string } | { type: 'guess'; value: number };

export interface DialRound {
  tuner: string;
  spectrum: DialSpectrum;
  target: number;
  /** null = the Tuner ran out of time (round skipped) */
  clue: string | null;
  guesses: Record<string, number | null>;
  points: Record<string, number>;
}

export interface DialView {
  phase: 'clue' | 'guess' | 'reveal' | 'done';
  round: number;
  rounds: number;
  endsAt: number;
  players: string[];
  left: string[];
  tuner: string;
  spectrum: DialSpectrum;
  /** the Tuner always; everyone at the reveal */
  target: number | null;
  clue: string | null;
  clueSeconds: number;
  guessSeconds: number;
  /** who has locked in (not where) */
  locked: string[];
  mine: number | null;
  last: DialRound | null;
  totals: Record<string, number>;
}
