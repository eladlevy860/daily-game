import type { GroupDO } from './group-do';
import type { RoomDO } from './room-do';

export interface Env {
  ASSETS: Fetcher;
  GROUP: DurableObjectNamespace<GroupDO>;
  ROOM: DurableObjectNamespace<RoomDO>;
  /** shared group passcode (secret) */
  PASSCODE: string;
  /** salt for daily puzzles + token signing (secret) */
  DAILY_SECRET: string;
}
