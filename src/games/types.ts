import type { ComponentType, LazyExoticComponent } from 'react';
import type { GameMeta } from '@shared/games/types';
import type { RoomConn } from '@/lib/room';
import type { RoomView } from '@shared/room';

export interface PlayProps {
  mode: 'solo' | 'daily';
}

export interface LiveProps {
  room: RoomView;
  me: string;
  conn: RoomConn;
  /** send a game action to the server */
  act: (action: unknown) => void;
}

/** Client half of a game module. */
export interface ClientGame {
  meta: GameMeta;
  /** solo + daily play screen */
  Play?: LazyExoticComponent<ComponentType<PlayProps>>;
  /** compact rendering of someone's finished result (grid, answers...) for side-by-side reveals */
  Summary?: ComponentType<{ summary: any }>;
  /** spoiler-free live progress of a friend mid-game (e.g. Wordle colours, no letters) */
  Progress?: ComponentType<{ progress: any }>;
  /** live room game screen (lobby/results are handled by the room page) */
  Live?: LazyExoticComponent<ComponentType<LiveProps>>;
  /** host-only lobby settings for this game */
  LobbyOptions?: ComponentType<{ options: any; onChange: (o: any) => void; disabled: boolean }>;
}
