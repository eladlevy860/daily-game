import type { GameMeta } from '../types';

export const oddMeta: GameMeta = {
  id: 'odd',
  name: 'Odd One Out',
  tagline: 'Everyone knows the secret word. Except one of you.',
  emoji: '🕵️',
  color: '#34d399',
  modes: ['live'],
  minPlayers: 3,
  maxPlayers: 6,
  minutes: 8,
  rules: [
    'Everyone sees a category and a grid of words. All but one player also see the SECRET word. That player is the odd one out.',
    'Take turns giving a short clue that proves you know the word, without making it obvious to the odd one out.',
    'Then everyone votes for who they think is the odd one out.',
    'Vote right: +1. If the group catches them, they can still steal +2 by guessing the word. Otherwise the crew gets +1 each.',
    'If the odd one out escapes, they get +3. A new odd one out every round.',
  ],
};
