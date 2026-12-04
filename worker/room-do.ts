// RoomDO: one instance per live room code. Implemented in Phase 2 (lobby + live game engine host).
import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

export class RoomDO extends DurableObject<Env> {
  async fetch(): Promise<Response> {
    return new Response('Live rooms arrive in phase 2', { status: 501 });
  }
}
