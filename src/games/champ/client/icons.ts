import roster from '@shared/games/champ/roster.json';
import { externalUrl } from '@/lib/api';

export const ROSTER = (roster as { version: string; champions: { id: string; name: string }[] }).champions;
export const DD_VERSION = (roster as { version: string }).version;
export const iconUrl = (id: string) => externalUrl(`https://ddragon.leagueoflegends.com/cdn/${DD_VERSION}/img/champion/${id}.png`);
export const nameOf = (id: string) => ROSTER.find((c) => c.id === id)?.name ?? id;
