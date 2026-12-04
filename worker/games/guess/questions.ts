// Guesstimate question bank (server-only: it contains the answers).
import { dailyPicks } from '../../../shared/rng';
import { GUESS_PER_DAY, type GuessQuestionInfo } from '../../../shared/games/guess/logic';
import raw from './data/questions.json';

export interface Question {
  id: string;
  emoji: string;
  q: string;
  a: number;
  unit: string;
}

export const QUESTIONS = raw as Question[];
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));

export const questionById = (id: string): Question => BY_ID.get(id) ?? QUESTIONS[0];
export const questionInfo = (q: Question): GuessQuestionInfo => ({ id: q.id, emoji: q.emoji, text: q.q, unit: q.unit });

/** Question ids of today's Guesstimate daily (live rooms avoid them). */
export function guessDailyIds(secret: string, day: string): string[] {
  return dailyPicks(QUESTIONS.length, GUESS_PER_DAY, secret, 'guess', day).map((i) => QUESTIONS[i].id);
}
