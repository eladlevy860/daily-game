export type GameMode = 'solo' | 'daily' | 'live';

export interface GameMeta {
  id: string;
  name: string;
  tagline: string;
  emoji: string;
  /** Tailwind-friendly hex accent */
  color: string;
  modes: GameMode[];
  minPlayers: number;
  maxPlayers: number;
  /** rough minutes per play */
  minutes: number;
  /** short how-to-play bullets (shown in lobbies) */
  rules?: string[];
}
