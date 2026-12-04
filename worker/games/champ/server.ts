import { champMeta } from '../../../shared/games/champ/meta';
import {
  compareChampions,
  verdictRow,
  type Champion,
  type ChampMove,
  type ChampProgress,
  type ChampSummary,
  type ChampView,
} from '../../../shared/games/champ/logic';
import { dailyIndex, randInt } from '../../../shared/rng';
import type { PuzzleGame } from '../types';
import data from './data/champions.json';

export const CHAMPIONS = (data as { version: string; champions: Champion[] }).champions;
const BY_ID = new Map(CHAMPIONS.map((c) => [c.id, c]));
/** safety cap so a game always ends */
export const MAX_GUESSES = 30;

interface Puzzle {
  answer: string;
}
export interface ChampState {
  /** copied at start, so a roster update never changes a game in progress */
  answer: string;
  guesses: string[];
}

const solved = (s: ChampState) => s.guesses.at(-1) === s.answer;
const rows = (s: ChampState) => s.guesses.map((g) => verdictRow(compareChampions(BY_ID.get(g)!, BY_ID.get(s.answer)!)));

export const champServer: PuzzleGame<Puzzle, ChampState, ChampMove, ChampView> = {
  meta: champMeta,
  generateDaily: ({ secret, day }) => ({ answer: CHAMPIONS[dailyIndex(CHAMPIONS.length, secret, 'champ', day)].id }),
  generateSolo: (rng) => ({ answer: CHAMPIONS[randInt(rng, CHAMPIONS.length)].id }),
  initState: (p) => ({ answer: p.answer, guesses: [] }),
  move(_p, s, m) {
    if (this.isDone(s)) return { error: 'Game over' };
    const id = String(m?.guess ?? '');
    if (!BY_ID.has(id)) return { error: 'Pick a champion from the list' };
    if (s.guesses.includes(id)) return { error: 'Already guessed' };
    return { state: { ...s, guesses: [...s.guesses, id] } };
  },
  isDone: (s) => solved(s) || s.guesses.length >= MAX_GUESSES,
  view(_p, s) {
    const answer = BY_ID.get(s.answer)!;
    const done = this.isDone(s);
    return {
      guesses: s.guesses.map((g) => ({ champion: BY_ID.get(g)!, feedback: compareChampions(BY_ID.get(g)!, answer) })),
      done,
      solved: solved(s),
      ...(done ? { answer: { id: answer.id, name: answer.name } } : {}),
    };
  },
  progress: (s): ChampProgress => ({ rows: rows(s), solved: solved(s) }),
  result(_p, s) {
    const ok = solved(s);
    const r = rows(s);
    const summary: ChampSummary = {
      rows: s.guesses.map((g, i) => ({ id: g, name: BY_ID.get(g)!.name, verdicts: r[i] })),
      solved: ok,
    };
    return {
      qualified: ok,
      sortKey: [ok ? s.guesses.length : MAX_GUESSES + 1],
      display: ok ? `${s.guesses.length} ${s.guesses.length === 1 ? 'guess' : 'guesses'}` : 'X',
      summary,
    };
  },
};
