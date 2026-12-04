// Dial In: each round one player (the Tuner) sees a secret target on a spectrum and gives a clue;
// everyone else sets their own dial. Points by distance; the Tuner gets the average.
import { dialMeta } from '../../../shared/games/dial/meta';
import {
  DIAL_CLUE_MAX,
  DIAL_REVEAL_MS,
  DIAL_SKIP_MS,
  clampPos,
  dialPoints,
  type DialAction,
  type DialOptions,
  type DialRound,
  type DialSpectrum,
  type DialView,
} from '../../../shared/games/dial/logic';
import { LATE_GRACE_MS } from '../../../shared/games/rare/logic';
import { normalize } from '../../../shared/fuzzy';
import { randInt, shuffle, type Rng } from '../../../shared/rng';
import type { LiveCtx, LiveGame, LiveOutcome } from '../types';
import { clampInt, placementsByTotal } from '../placements';
import raw from './data/spectrums.json';

export const SPECTRUMS = raw as DialSpectrum[];

export interface DialState {
  players: string[];
  left: string[];
  clueSeconds: number;
  guessSeconds: number;
  /** Tuner order, laps expanded */
  order: string[];
  turn: number;
  phase: DialView['phase'];
  endsAt: number;
  spectrum: number;
  target: number;
  clue: string | null;
  guesses: Record<string, number>;
  used: number[];
  history: DialRound[];
  totals: Record<string, number>;
}

const active = (s: DialState) => s.players.filter((p) => !s.left.includes(p));
const guessers = (s: DialState) => active(s).filter((p) => p !== s.order[s.turn]);

/** Start the next Tuner's round (skipping players who left), or end the game. */
function startRound(s: DialState, now: number, rng: Rng) {
  while (s.turn < s.order.length && s.left.includes(s.order[s.turn])) s.turn++;
  if (s.turn >= s.order.length || active(s).length < dialMeta.minPlayers) {
    s.phase = 'done';
    return;
  }
  let pool = SPECTRUMS.map((_, i) => i).filter((i) => !s.used.includes(i));
  if (pool.length === 0) {
    s.used = [];
    pool = SPECTRUMS.map((_, i) => i);
  }
  s.spectrum = pool[randInt(rng, pool.length)];
  s.used = [...s.used, s.spectrum];
  s.target = 2 + randInt(rng, 97); // 2..98
  s.clue = null;
  s.guesses = {};
  s.phase = 'clue';
  s.endsAt = now + s.clueSeconds * 1000;
}

function closeRound(s: DialState, now: number) {
  const tuner = s.order[s.turn];
  const points: Record<string, number> = {};
  const guesses: Record<string, number | null> = {};
  const gs = guessers(s);
  for (const p of gs) {
    guesses[p] = s.guesses[p] ?? null;
    points[p] = s.clue == null ? 0 : dialPoints(guesses[p], s.target);
  }
  points[tuner] = s.clue == null || gs.length === 0 ? 0 : Math.round(gs.reduce((a, p) => a + points[p], 0) / gs.length);
  for (const [p, n] of Object.entries(points)) s.totals[p] = (s.totals[p] ?? 0) + n;
  s.history = [...s.history, { tuner, spectrum: SPECTRUMS[s.spectrum], target: s.target, clue: s.clue, guesses, points }];
  s.phase = 'reveal';
  s.endsAt = now + (s.clue == null ? DIAL_SKIP_MS : DIAL_REVEAL_MS);
}

export const dialLive: LiveGame<DialState, DialAction, DialOptions> = {
  meta: dialMeta,
  defaultOptions: { laps: 1, clueSeconds: 60, guessSeconds: 30 },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<DialOptions>;
    return { laps: clampInt(o.laps, 1, 2, 1), clueSeconds: clampInt(o.clueSeconds, 30, 120, 60), guessSeconds: clampInt(o.guessSeconds, 15, 60, 30) };
  },

  init(players, options, ctx: LiveCtx) {
    const lap = shuffle(players, ctx.rng);
    const s: DialState = {
      players: players.slice(),
      left: [],
      clueSeconds: options.clueSeconds,
      guessSeconds: options.guessSeconds,
      order: Array.from({ length: options.laps }, () => lap).flat(),
      turn: 0,
      phase: 'clue',
      endsAt: 0,
      spectrum: 0,
      target: 50,
      clue: null,
      guesses: {},
      used: [],
      history: [],
      totals: Object.fromEntries(players.map((p) => [p, 0])),
    };
    startRound(s, ctx.now, ctx.rng);
    return s;
  },

  action(prev, pid, a, ctx) {
    if (!prev.players.includes(pid) || prev.left.includes(pid)) return { error: "You're spectating" };
    if (ctx.now > prev.endsAt + LATE_GRACE_MS) return { error: "Time's up" };
    const tuner = prev.order[prev.turn];
    const s: DialState = structuredClone(prev);
    if (a?.type === 'clue') {
      if (s.phase !== 'clue') return { error: 'Not the time for a clue' };
      if (pid !== tuner) return { error: 'Only the Tuner gives the clue' };
      const text = String(a.text ?? '').trim().replace(/\s+/g, ' ').slice(0, DIAL_CLUE_MAX);
      if (!normalize(text)) return { error: 'Type a clue!' };
      if (/^\s*\d+(\.\d+)?\s*(%|percent)?\s*$/i.test(text)) return { error: 'No numbers! Give a word or a phrase' };
      s.clue = text;
      s.phase = 'guess';
      s.endsAt = ctx.now + s.guessSeconds * 1000;
      return s;
    }
    if (a?.type === 'guess') {
      if (s.phase !== 'guess') return { error: 'Wait for the clue' };
      if (pid === tuner) return { error: "You're the Tuner this round" };
      if (s.guesses[pid] != null) return { error: 'You already locked in' };
      if (!Number.isFinite(Number(a.value))) return { error: 'Turn the dial first' };
      s.guesses[pid] = clampPos(a.value);
      if (guessers(s).every((p) => s.guesses[p] != null)) closeRound(s, ctx.now);
      return s;
    }
    return { error: 'Unknown action' };
  },

  tick(prev, ctx) {
    const s: DialState = structuredClone(prev);
    if (ctx.now < s.endsAt) return s;
    if (s.phase === 'clue' || s.phase === 'guess') closeRound(s, ctx.now);
    else if (s.phase === 'reveal') {
      s.turn += 1;
      startRound(s, ctx.now, ctx.rng);
    }
    return s;
  },

  nextWake: (s) => (s.phase === 'done' ? null : s.endsAt),

  removePlayer(prev, pid, ctx) {
    const s: DialState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    delete s.guesses[pid];
    if (active(s).length < dialMeta.minPlayers) {
      s.phase = 'done';
    } else if ((s.phase === 'clue' || s.phase === 'guess') && s.order[s.turn] === pid) {
      // the Tuner left: drop this round and move on
      s.turn += 1;
      startRound(s, ctx.now, ctx.rng);
    } else if (s.phase === 'guess' && guessers(s).every((p) => s.guesses[p] != null)) {
      closeRound(s, ctx.now);
    }
    return s;
  },

  view(s, viewer): DialView {
    const tuner = s.order[s.turn] ?? s.order[s.order.length - 1];
    const open = s.phase === 'reveal' || s.phase === 'done';
    return {
      phase: s.phase,
      round: Math.min(s.turn, s.order.length - 1),
      rounds: s.order.length,
      endsAt: s.endsAt,
      players: s.players,
      left: s.left,
      tuner,
      spectrum: SPECTRUMS[s.spectrum],
      target: open || viewer === tuner ? s.target : null,
      clue: s.clue,
      clueSeconds: s.clueSeconds,
      guessSeconds: s.guessSeconds,
      locked: s.phase === 'guess' ? Object.keys(s.guesses) : [],
      mine: s.guesses[viewer] ?? null,
      last: open ? (s.history.at(-1) ?? null) : null,
      totals: s.totals,
    };
  },

  outcome(s): LiveOutcome | null {
    if (s.phase !== 'done') return null;
    return {
      placements: placementsByTotal(s.players, s.totals),
      display: Object.fromEntries(s.players.map((p) => [p, `${s.totals[p] ?? 0} pts`])),
      summary: { history: s.history, totals: s.totals },
    };
  },
};
