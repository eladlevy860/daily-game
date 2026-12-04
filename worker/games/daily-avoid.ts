// Content used by today's dailies. Live rooms skip these ids so a room never spoils a daily.
import { PROMPTS_PER_GAME } from '../../shared/games/rare/logic';
import { dailyPromptIds } from './rare/prompts';
import { meldDailyIds } from './meld/server';
import { guessDailyIds } from './guess/questions';

export function dailyAvoidIds(secret: string, day: string): string[] {
  return [...dailyPromptIds(secret, day, PROMPTS_PER_GAME), ...meldDailyIds(secret, day), ...guessDailyIds(secret, day)];
}
