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
};
