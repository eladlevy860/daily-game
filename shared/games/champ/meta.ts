import type { GameMeta } from '../types';

export const champMeta: GameMeta = {
  id: 'champ',
  name: 'Champion-dle',
  tagline: "Guess today's League of Legends champion from its traits.",
  emoji: '🏆',
  color: '#eab308',
  modes: ['daily', 'solo'],
  minPlayers: 1,
  maxPlayers: 6,
  minutes: 3,
  rules: [
    'Guess any champion. Each trait turns green (exact), orange (some overlap) or red (no match).',
    'Release year shows ↑ or ↓ when the answer is newer or older.',
    'Fewest guesses wins, then fastest time.',
  ],
};
