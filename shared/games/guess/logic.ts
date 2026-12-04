// Guesstimate: numeric questions scored by closeness on a log scale.
// The questions with their answers live server-side (worker/games/guess/data/questions.json).

export const GUESS_PER_DAY = 5;
export const GUESS_ANSWER_MS = 30_000;
export const GUESS_LATE_GRACE_MS = 1_500;
export const GUESS_MAX_POINTS = 100;

export interface GuessQuestionInfo {
  id: string;
  emoji: string;
  text: string;
  /** unit the answer is given in ("m", "km", "people"...; '' for plain counts) */
  unit: string;
}

/** How far off a guess is, in powers of ten (0 = exact, 1 = 10× off). */
export function logError(guess: number, answer: number): number {
  if (!(guess > 0) || !(answer > 0)) return Infinity;
  return Math.abs(Math.log10(guess / answer));
}

/**
 * 100 for exact, falling smoothly to 0 at 10× off:
 * 10% off ≈ 92, 1.5× ≈ 68, 2× ≈ 49, 3× ≈ 27, 5× ≈ 9.
 */
export function guessPoints(guess: number | null, answer: number): number {
  if (guess == null) return 0;
  const x = Math.min(1, logError(guess, answer));
  return Math.round(GUESS_MAX_POINTS * (1 - x) ** 2);
}

export type Closeness = 'bullseye' | 'close' | 'warm' | 'cold' | 'miss';
export function closeness(points: number): Closeness {
  return points >= 97 ? 'bullseye' : points >= 75 ? 'close' : points >= 40 ? 'warm' : points > 0 ? 'cold' : 'miss';
}
export const CLOSENESS_COLORS: Record<Closeness, string> = {
  bullseye: '#f43f5e',
  close: '#fb923c',
  warm: '#facc15',
  cold: '#38bdf8',
  miss: '#475569',
};
export const CLOSENESS_LABEL: Record<Closeness, string> = {
  bullseye: 'Bullseye!',
  close: 'So close',
  warm: 'Warm',
  cold: 'Cold',
  miss: 'Way off',
};

const MULTIPLIERS: [RegExp, number][] = [
  [/^(quintillion)$/, 1e18],
  [/^(quadrillion)$/, 1e15],
  [/^(t|tn|trillion|trillions)$/, 1e12],
  [/^(b|bn|bil|billion|billions)$/, 1e9],
  [/^(m|mn|mil|mill|million|millions)$/, 1e6],
  [/^(k|thousand|thousands)$/, 1e3],
  [/^(hundred|hundreds)$/, 1e2],
  [/^(dozen)$/, 12],
];

/**
 * Parse a typed number: "8,849", "8849.5", "2.5k", "1.5 million", "3 bn", "4.3e19", "20 quadrillion".
 * A trailing unit equal to the question's unit is ignored ("8849 m" on a metres question).
 * Returns null when it isn't a positive number.
 */
export function parseGuess(input: string, unit = ''): number | null {
  let s = String(input ?? '')
    .toLowerCase()
    .trim()
    .replace(/[’'_]/g, '')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/(\d) (?=\d{3}\b)/g, '$1')
    .replace(/,/g, '.')
    .replace(/^about |^around |^~|^≈/, '')
    .trim();
  const u = unit.toLowerCase().trim();
  if (u && s.endsWith(u) && /[\d\s.]$/.test(s.slice(0, -u.length))) s = s.slice(0, -u.length).trim();
  if (s.endsWith('%')) s = s.slice(0, -1).trim();
  const m = /^(\d+(?:\.\d+)?|\.\d+)(?:e([+-]?\d+))?\s*([a-z]+(?:\s+[a-z]+)?)?$/.exec(s);
  if (!m) return null;
  let n = Number(m[1]) * (m[2] ? 10 ** Number(m[2]) : 1);
  if (m[3]) {
    for (const word of m[3].split(/\s+/)) {
      const mult = MULTIPLIERS.find(([re]) => re.test(word));
      if (!mult) return null;
      n *= mult[1];
    }
  }
  return Number.isFinite(n) && n > 0 ? n : null;
}

const BIG: [number, string][] = [
  [1e18, 'quintillion'],
  [1e15, 'quadrillion'],
  [1e12, 'trillion'],
  [1e9, 'billion'],
  [1e6, 'million'],
];

/** "8,849" · "1.5 million" · "0.44" · "8.07 × 10^67" */
export function formatNumber(n: number): string {
  if (!Number.isFinite(n)) return '?';
  if (n >= 1e21) {
    const e = Math.floor(Math.log10(n));
    return `${(n / 10 ** e).toFixed(2).replace(/\.?0+$/, '')} × 10^${e}`;
  }
  for (const [v, w] of BIG)
    if (n >= v) {
      const x = n / v;
      return `${x >= 100 ? Math.round(x) : Number(x.toPrecision(3))} ${w}`;
    }
  if (n >= 1000) return Math.round(n).toLocaleString('en-US');
  if (n >= 10) return String(Number(n.toPrecision(4)));
  return String(Number(n.toPrecision(3)));
}

export const withUnit = (n: number, unit: string) => (unit ? `${formatNumber(n)} ${unit}` : formatNumber(n));

export interface GuessEntry {
  questionId: string;
  /** what was typed ('' = no answer) */
  text: string;
  value: number | null;
  points: number;
  ms: number;
}

// ------------------------------------------------------------------ daily / solo

export type GuessMove = { type: 'serve' } | { type: 'answer'; text: string } | { type: 'timeout' };

export interface GuessView {
  total: number;
  /** your answered questions, each with its answer (revealed as soon as you've guessed) */
  guesses: (GuessEntry & { answer: number; question: GuessQuestionInfo })[];
  current: { index: number; question: GuessQuestionInfo; servedAt: number; endsAt: number } | null;
  serverNow: number;
  done: boolean;
}

export interface GuessSummary {
  questions: (GuessQuestionInfo & { answer: number })[];
  guesses: GuessEntry[];
  total: number;
}

/** Friends see this while you play: points per question (no numbers, no answers). */
export interface GuessProgress {
  done: number;
  total: number;
  points: number[];
}

export function guessShareText(opts: { day?: string; points: number[]; total: number }): string {
  const sq: Record<Closeness, string> = { bullseye: '🎯', close: '🟧', warm: '🟨', cold: '🟦', miss: '⬛' };
  return `📏 Guesstimate${opts.day ? ` ${opts.day}` : ''}: ${opts.total}/${opts.points.length * GUESS_MAX_POINTS}\n${opts.points.map((p) => sq[closeness(p)]).join('')}`;
}

// ------------------------------------------------------------------ live room

export interface GuessLiveOptions {
  questions: number; // 3..10
  seconds: number; // 15..60
}

export type GuessLiveAction = { type: 'answer'; text: string };

export interface GuessLiveRound {
  question: GuessQuestionInfo;
  answer: number;
  guesses: Record<string, { text: string; value: number | null; points: number }>;
  /** ids of the closest player(s) */
  closest: string[];
}

export interface GuessLiveView {
  phase: 'answering' | 'reveal' | 'done';
  index: number;
  total: number;
  seconds: number;
  question: GuessQuestionInfo;
  endsAt: number;
  players: string[];
  left: string[];
  locked: string[];
  mine: { text: string; value: number } | null;
  last: GuessLiveRound | null;
  history: GuessLiveRound[];
  totals: Record<string, number>;
}
