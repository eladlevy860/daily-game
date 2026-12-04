import type { GameMeta } from '../types';

export const pufferMeta: GameMeta = {
  id: 'puffer',
  name: 'Pass the Puffer',
  tagline: 'Name one, pass it on. Do not be holding it when it pops.',
  emoji: '🐡',
  color: '#f59e0b',
  modes: ['live'],
  minPlayers: 2,
  maxPlayers: 6,
  minutes: 4,
  rules: [
    'A category appears. On your turn, type something that fits. That passes the puffer on.',
    'No repeats. Typos and plurals are forgiven.',
    "The fuse is hidden and random. If it pops while you're holding it, you're out of the round.",
    'Doubt an answer? Hit Challenge within 6 seconds. Everyone else votes: majority decides, a tie keeps it. A rejected answer sends the puffer back.',
    'Last one standing wins the round. Each round: 1 point + 1 per player you outlasted.',
  ],
};
