import type { GameMeta } from '../types';

export const meldMeta: GameMeta = {
  id: 'meld',
  name: 'Mind Meld',
  tagline: 'Think alike. Say what your friends will say.',
  emoji: '🧠',
  color: '#e879f9',
  modes: ['daily', 'live'],
  minPlayers: 2,
  maxPlayers: 6,
  minutes: 3,
  rules: [
    'Everyone gets the same prompts, like "Name a fruit". Give ONE answer each.',
    'You score 1 point for every friend who gave the same answer as you.',
    'Go for the obvious answer your friends are most likely to pick, not a clever one.',
    'Plurals, small typos and common aliases still count as a match.',
  ],
};
