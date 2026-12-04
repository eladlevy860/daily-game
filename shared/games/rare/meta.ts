import type { GameMeta } from '../types';

export const rareMeta: GameMeta = {
  id: 'rare',
  name: 'Rare Answers',
  tagline: 'Everyone says apple. Be the one who says durian.',
  emoji: '💎',
  color: '#22d3ee',
  modes: ['daily', 'solo', 'live'],
  minPlayers: 1,
  maxPlayers: 6,
  minutes: 4,
  rules: [
    'Each round shows a prompt like "Name a fruit". You have a few seconds to type ONE answer.',
    'Rarer answers score more: Common 10 · Uncommon 20 · Rare 35 · Epic 55 · Legendary 80 · Mythic 120.',
    "Not on our list? You can try again while the clock runs. Out of time = 0.",
    'Same answer as a friend: both get half. Nobody else said it: +25% unique bonus.',
  ],
};
