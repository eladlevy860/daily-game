// "Daily" boundaries: midnight in Asia/Jerusalem. Day keys are 'YYYY-MM-DD' strings.
export const GROUP_TZ = 'Asia/Jerusalem';

const fmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: GROUP_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function dayKey(at: Date | number = Date.now()): string {
  return fmt.format(typeof at === 'number' ? new Date(at) : at); // en-CA formats as YYYY-MM-DD
}

const EPOCH = Date.UTC(2024, 0, 1);

/** Whole days since 2024-01-01 (calendar arithmetic, timezone-free). */
export function dayNumber(key: string): number {
  const [y, m, d] = key.split('-').map(Number);
  return Math.round((Date.UTC(y, m - 1, d) - EPOCH) / 86_400_000);
}

export function fromDayNumber(n: number): string {
  return new Date(EPOCH + n * 86_400_000).toISOString().slice(0, 10);
}

export function addDays(key: string, n: number): string {
  return fromDayNumber(dayNumber(key) + n);
}

/** Weeks run Sunday..Saturday (the Israeli week). */
export function weekStart(key: string): string {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = Sunday
  return addDays(key, -dow);
}

export function monthKey(key: string): string {
  return key.slice(0, 7);
}

export function monthStart(key: string): string {
  return `${monthKey(key)}-01`;
}

const timeFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: GROUP_TZ,
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

/** Milliseconds until the next Jerusalem midnight (approximate on DST-change days). */
export function msUntilNextDay(now: number = Date.now()): number {
  const [h, m, s] = timeFmt.format(new Date(now)).split(':').map(Number);
  return Math.max(0, (86_400 - (h * 3600 + m * 60 + s)) * 1000 - (now % 1000));
}
