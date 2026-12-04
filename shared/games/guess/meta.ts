import type { GameMeta } from '../types';

export const guessMeta: GameMeta = {
  id: 'guess',
  name: 'Guesstimate',
  tagline: 'How tall? How many? Get closer than your friends.',
  emoji: '📏',
  color: '#facc15',
  modes: ['daily', 'solo', 'live'],
  minPlayers: 1,
  maxPlayers: 6,
  minutes: 3,
  rules: [
    'Each question has a number for an answer, like "How tall is Mount Everest?". Type your best guess.',
    'The closer you get, the more points: exact = 100, 2× off ≈ 50, 10× off = 0.',
    'Closeness counts in ratios, so guessing 2 million for 1 million is as close as 20 for 10.',
    'You can type 2.5k, 3 million, 1.2bn or 4e19.',
  ],
};
