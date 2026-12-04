import type { GameMeta } from '../types';

export const dialMeta: GameMeta = {
  id: 'dial',
  name: 'Dial In',
  tagline: 'One clue. Everyone tunes the dial. How close can you get?',
  emoji: '📻',
  color: '#fb7185',
  modes: ['live'],
  minPlayers: 2,
  maxPlayers: 6,
  minutes: 6,
  rules: [
    'Each round one player is the Tuner. They see a scale like Cold ↔ Hot and a secret target spot on the dial.',
    'The Tuner gives a clue that sits at that spot on the scale, e.g. "soup" for a bit past the middle of Cold ↔ Hot.',
    'Everyone else turns their own dial to where they think the target is and locks in.',
    'Bullseye 4 · close 3 · near 2 · in range 1. The Tuner scores the average of everyone’s points.',
    'Everybody takes a turn as the Tuner (once or twice, set by the host).',
  ],
};
