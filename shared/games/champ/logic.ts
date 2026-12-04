// Champion-dle: attribute comparison (pure) and the types sent to clients.

export interface Champion {
  id: string;
  name: string;
  gender: string;
  positions: string[];
  species: string[];
  resource: string;
  range: string;
  regions: string[];
  year: number;
}

export type Verdict = 'correct' | 'partial' | 'wrong';
export type YearHint = 'higher' | 'lower' | null;

export const ATTRS = ['gender', 'positions', 'species', 'resource', 'range', 'regions', 'year'] as const;
export type Attr = (typeof ATTRS)[number];
export const ATTR_LABEL: Record<Attr, string> = {
  gender: 'Gender',
  positions: 'Position',
  species: 'Species',
  resource: 'Resource',
  range: 'Range',
  regions: 'Region',
  year: 'Release',
};

export interface Feedback {
  verdicts: Record<Attr, Verdict>;
  /** the answer was released later (higher) / earlier (lower) */
  year: YearHint;
}

function compareList(g: string[], a: string[]): Verdict {
  const gs = new Set(g);
  const as = new Set(a);
  if (gs.size === as.size && [...gs].every((x) => as.has(x))) return 'correct';
  return [...gs].some((x) => as.has(x)) ? 'partial' : 'wrong';
}

export function compareChampions(guess: Champion, answer: Champion): Feedback {
  return {
    verdicts: {
      gender: guess.gender === answer.gender ? 'correct' : 'wrong',
      positions: compareList(guess.positions, answer.positions),
      species: compareList(guess.species, answer.species),
      resource: guess.resource === answer.resource ? 'correct' : 'wrong',
      range: guess.range === answer.range ? 'correct' : 'wrong',
      regions: compareList(guess.regions, answer.regions),
      year: guess.year === answer.year ? 'correct' : 'wrong',
    },
    year: guess.year === answer.year ? null : answer.year > guess.year ? 'higher' : 'lower',
  };
}

export interface ChampMove {
  guess: string; // champion id
}

export interface GuessRow {
  champion: Champion;
  feedback: Feedback;
}

export interface ChampView {
  guesses: GuessRow[];
  done: boolean;
  solved: boolean;
  /** only once done */
  answer?: { id: string; name: string };
}

/** Friends see this while you play: verdict colours per guess, never names. */
export interface ChampProgress {
  rows: Verdict[][];
  solved: boolean;
}

export interface ChampSummary {
  rows: { id: string; name: string; verdicts: Verdict[] }[];
  solved: boolean;
}

const EMOJI: Record<Verdict, string> = { correct: '🟩', partial: '🟧', wrong: '🟥' };
export const verdictRow = (f: Feedback): Verdict[] => ATTRS.map((a) => f.verdicts[a]);

export function champShareText(opts: { day?: string; rows: Verdict[][]; solved: boolean }): string {
  const n = opts.rows.length;
  return `🏆 Champion-dle ${opts.day ?? 'solo'}: ${opts.solved ? `${n} ${n === 1 ? 'guess' : 'guesses'}` : 'gave up'}\n${opts.rows
    .slice(-8)
    .map((r) => r.map((v) => EMOJI[v]).join(''))
    .join('\n')}`;
}
