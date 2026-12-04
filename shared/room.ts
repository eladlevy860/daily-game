// Live room protocol (WebSocket /api/room/:code/ws). The RoomDO is the authority.
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ'; // no I / O
export const ROOM_CODE_RE = /^[A-Z]{4}$/;

export type RoomPhase = 'lobby' | 'playing' | 'results';

export interface RoomPlayer {
  id: string;
  name: string;
  avatar: string;
  color: string;
  ready: boolean;
  connected: boolean;
  /** seated in the current game (false = spectator / joined mid-game / left) */
  inGame: boolean;
}

export interface RoomResult {
  profileId: string;
  place: number | null;
  points: number;
  display: string;
}

export interface RoomView {
  code: string;
  gameId: string;
  phase: RoomPhase;
  hostId: string;
  players: RoomPlayer[];
  options: unknown;
  /** per-player view from the game engine (secrets redacted) */
  game: unknown;
  results: RoomResult[] | null;
  /** server clock, for client-side countdown sync */
  serverNow: number;
  seq: number;
}

export type RoomClientMsg =
  | { t: 'ready'; ready: boolean }
  | { t: 'options'; options: unknown }
  | { t: 'start' }
  | { t: 'action'; action: unknown }
  | { t: 'again' }
  | { t: 'leave' }
  | { t: 'kick'; id: string };

export type RoomServerMsg =
  | { t: 'room'; room: RoomView }
  | { t: 'error'; message: string }
  | { t: 'closed'; reason: string };

/** Open rooms listed on the hub so friends can jump in. */
export interface RoomListing {
  code: string;
  gameId: string;
  phase: RoomPhase;
  hostId: string;
  players: string[];
  updatedAt: number;
}

/** Close codes used by the room socket. */
export const ROOM_CLOSE = { notFound: 4404, kicked: 4403, left: 4000, expired: 4410 } as const;
