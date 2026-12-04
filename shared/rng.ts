// Deterministic, dependency-free hashing + PRNG. Same inputs => same outputs on every runtime.
import { dayNumber } from './day';

/** cyrb53 string hash, folded to an unsigned 32-bit int. */
export function hash32(str: string, seed = 0): number {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h1 ^ h2) >>> 0;
}

/** mulberry32: fast 32-bit PRNG returning floats in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Rng = () => number;

export function randInt(rng: Rng, maxExclusive: number): number {
  return Math.floor(rng() * maxExclusive);
}

/** Fisher–Yates shuffle (returns a new array). */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Seed for a game's daily puzzle. The secret keeps answers unguessable from public code. */
export function dailySeed(secret: string, gameId: string, day: string): number {
  return hash32(`${gameId}|${day}|${secret}`);
}

/**
 * Index of today's item in a list of `n`, without repeats: each block of `n` consecutive days
 * walks a fresh secret-seeded permutation of the list.
 */
export function dailyIndex(n: number, secret: string, gameId: string, day: string): number {
  const dn = dayNumber(day);
  const cycle = Math.floor(dn / n);
  const perm = shuffle(
    Array.from({ length: n }, (_, i) => i),
    mulberry32(hash32(`${gameId}|cycle:${cycle}|${secret}`)),
  );
  return perm[((dn % n) + n) % n];
}

/** Pick `count` distinct items for a day (e.g. 7 prompts), non-repeating across days. */
export function dailyPicks(n: number, count: number, secret: string, gameId: string, day: string): number[] {
  const dn = dayNumber(day);
  const perDay = Math.min(count, n);
  const daysPerCycle = Math.max(1, Math.floor(n / perDay));
  const cycle = Math.floor(dn / daysPerCycle);
  const perm = shuffle(
    Array.from({ length: n }, (_, i) => i),
    mulberry32(hash32(`${gameId}|cycle:${cycle}|${secret}`)),
  );
  const offset = (((dn % daysPerCycle) + daysPerCycle) % daysPerCycle) * perDay;
  return perm.slice(offset, offset + perDay);
}
