import type { GameMeta } from '../types';

export const pufferMeta: GameMeta = {
  id: 'puffer',
  name: 'Pass the Puffer',
  tagline: 'Answer fast, pass the puffer, dig deep for rare answers.',
  emoji: '🐡',
  color: '#f59e0b',
  modes: ['live'],
  minPlayers: 2,
  maxPlayers: 6,
  minutes: 5,
  rules: [
    'Everyone gets the same prompt. On your turn, type an answer to pass the puffer on.',
    'The fuse gets shorter with every pass. If it runs out while you hold the puffer, you lose a life.',
    'Answers must be on our list: no repeats, typos and plurals are fine. A wrong answer costs time, not a life.',
    'Rarer answers fill your 🫧 meter faster. Fill it up to earn an extra life.',
    'Lose all your lives and you are out. The last player standing wins.',
  ],
};
