// Rare Answers in a live room: everyone answers the same prompt at once, then a reveal.
import { rareMeta } from '../../../shared/games/rare/meta';
import {
  LATE_GRACE_MS,
  groupScores,
  type RareLiveAction,
  type RareLiveOptions,
  type RareLiveRound,
  type RareLiveView,
  type Tier,
} from '../../../shared/games/rare/logic';
import { normalize } from '../../../shared/fuzzy';
import { shuffle } from '../../../shared/rng';
import type { LiveGame, LiveOutcome } from '../types';
import { PROMPTS, examples, matchAnswer, promptById, promptInfo } from './prompts';

export const REVEAL_MS = 9_000;
const START_DELAY_MS = 1_500;

interface Locked {
  text: string;
  canonical: string;
  tier: Tier;
}

export interface RareLiveState {
  players: string[];
  left: string[];
  promptIds: string[];
  seconds: number;
  index: number;
  phase: 'answering' | 'reveal' | 'done';
  endsAt: number;
  answers: Record<string, Locked>;
  history: RareLiveRound[];
  totals: Record<string, number>;
}

const active = (s: RareLiveState) => s.players.filter((p) => !s.left.includes(p));

function closeRound(s: RareLiveState, now: number) {
  const p = promptById(s.promptIds[s.index]);
  const scores = groupScores(
    active(s).map((id) => ({ id, canonical: s.answers[id]?.canonical ?? null, tier: s.answers[id]?.tier ?? 0 })),
  );
  const round: RareLiveRound = {
    prompt: promptInfo(p),
    answers: {},
    examples: examples(p, 3, Object.values(s.answers).map((a) => a.canonical)),
  };
  for (const g of scores) {
    const a = s.answers[g.id];
    round.answers[g.id] = { text: a?.text ?? '', canonical: a?.canonical ?? null, tier: a?.tier ?? 0, points: g.points, twist: g.twist };
    s.totals[g.id] = (s.totals[g.id] ?? 0) + g.points;
  }
  s.history = [...s.history, round];
  s.phase = 'reveal';
  s.endsAt = now + REVEAL_MS;
}

function nextRound(s: RareLiveState, now: number) {
  if (s.index + 1 >= s.promptIds.length || active(s).length === 0) {
    s.phase = 'done';
    return;
  }
  s.index += 1;
  s.answers = {};
  s.phase = 'answering';
  s.endsAt = now + s.seconds * 1000;
}

export const rareLive: LiveGame<RareLiveState, RareLiveAction, RareLiveOptions> = {
  meta: rareMeta,
  defaultOptions: { prompts: 7, seconds: 25 },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<RareLiveOptions>;
    const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || d)));
    return { prompts: clamp(o.prompts, 3, 10, 7), seconds: clamp(o.seconds, 10, 60, 25) };
  },

  init(players, options, ctx) {
    const pool = PROMPTS.filter((p) => !ctx.avoid?.includes(p.id));
    return {
      players: players.slice(),
      left: [],
      promptIds: shuffle(pool, ctx.rng).slice(0, options.prompts).map((p) => p.id),
      seconds: options.seconds,
      index: 0,
      phase: 'answering',
      endsAt: ctx.now + START_DELAY_MS + options.seconds * 1000,
      answers: {},
      history: [],
      totals: Object.fromEntries(players.map((p) => [p, 0])),
    };
  },

  action(prev, pid, a, ctx) {
    if (prev.phase !== 'answering') return { error: 'Wait for the next prompt' };
    if (!prev.players.includes(pid) || prev.left.includes(pid)) return { error: "You're spectating" };
    if (prev.answers[pid]) return { error: 'You already locked in' };
    if (ctx.now > prev.endsAt + LATE_GRACE_MS) return { error: "Time's up" };
    if (a?.type !== 'answer') return { error: 'Unknown action' };
    const text = String(a.text ?? '').trim().slice(0, 40);
    if (!normalize(text)) return { error: 'Type something!' };
    const m = matchAnswer(promptById(prev.promptIds[prev.index]), text);
    if (!m) return { error: 'Not on our list. Try another!' };
    const s: RareLiveState = structuredClone(prev);
    s.answers[pid] = { text, canonical: m.canonical, tier: m.tier };
    if (active(s).every((p) => s.answers[p])) closeRound(s, ctx.now);
    return s;
  },

  tick(prev, ctx) {
    const s: RareLiveState = structuredClone(prev);
    if (s.phase === 'answering' && ctx.now >= s.endsAt) closeRound(s, ctx.now);
    else if (s.phase === 'reveal' && ctx.now >= s.endsAt) nextRound(s, ctx.now);
    return s;
  },

  nextWake: (s) => (s.phase === 'done' ? null : s.endsAt),

  removePlayer(prev, pid, ctx) {
    const s: RareLiveState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    delete s.answers[pid];
    if (active(s).length === 0) s.phase = 'done';
    else if (s.phase === 'answering' && active(s).every((p) => s.answers[p])) closeRound(s, ctx.now);
    return s;
  },

  view(s, viewer): RareLiveView {
    const mine = s.answers[viewer];
    return {
      phase: s.phase,
      index: s.index,
      total: s.promptIds.length,
      seconds: s.seconds,
      prompt: promptInfo(promptById(s.promptIds[s.index])),
      endsAt: s.endsAt,
      players: s.players,
      left: s.left,
      locked: s.phase === 'answering' ? Object.keys(s.answers) : [],
      mine: s.phase === 'answering' && mine ? { text: mine.text, tier: mine.tier } : null,
      last: s.phase !== 'answering' ? (s.history.at(-1) ?? null) : null,
      history: s.history,
      totals: s.totals,
    };
  },

  outcome(s): LiveOutcome | null {
    if (s.phase !== 'done') return null;
    const byScore = new Map<number, string[]>();
    for (const p of s.players) byScore.set(s.totals[p] ?? 0, [...(byScore.get(s.totals[p] ?? 0) ?? []), p]);
    return {
      placements: [...byScore.entries()].sort((a, b) => b[0] - a[0]).map(([, ids]) => ids),
      display: Object.fromEntries(s.players.map((p) => [p, `${s.totals[p] ?? 0} pts`])),
      summary: { history: s.history, totals: s.totals },
    };
  },
};
