import type { GameMeta } from '../types';

export const wordleMeta: GameMeta = {
  id: 'wordle',
  name: 'Wordle',
  tagline: 'Guess the five-letter word in six tries.',
  emoji: '🟩',
  color: '#22c55e',
  modes: ['solo', 'daily'],
  minPlayers: 1,
  maxPlayers: 6,
  minutes: 3,
  rules: [
    'Guess the 5-letter word in 6 tries.',
    '🟩 right letter, right spot · 🟨 in the word, wrong spot · ⬛ not in the word.',
    'Daily: everyone gets the same word. Ranked by fewest guesses, then time.',
  ],
};
