// Mind Meld in a live room: everyone answers the same prompt at once, then the groups are revealed.
import { meldMeta } from '../../../shared/games/meld/meta';
import { meldGroups, type MeldLiveAction, type MeldLiveOptions, type MeldLiveRound, type MeldLiveView } from '../../../shared/games/meld/logic';
import { LATE_GRACE_MS } from '../../../shared/games/rare/logic';
import { shuffle } from '../../../shared/rng';
import type { LiveGame, LiveOutcome } from '../types';
import { placementsByTotal } from '../placements';
import { PROMPTS, promptById, promptInfo } from '../rare/prompts';
import { crowdFavourites, meldAnswer } from './server';

export const MELD_REVEAL_MS = 8_000;
const START_DELAY_MS = 1_500;

export interface MeldLiveState {
  players: string[];
  left: string[];
  promptIds: string[];
  seconds: number;
  index: number;
  phase: 'answering' | 'reveal' | 'done';
  endsAt: number;
  answers: Record<string, { text: string; canonical: string | null }>;
  history: MeldLiveRound[];
  totals: Record<string, number>;
}

const active = (s: MeldLiveState) => s.players.filter((p) => !s.left.includes(p));

function closeRound(s: MeldLiveState, now: number) {
  const p = promptById(s.promptIds[s.index]);
  const ids = active(s);
  const groups = meldGroups(ids.map((id) => ({ id, text: s.answers[id]?.text ?? '', canonical: s.answers[id]?.canonical ?? null })));
  const round: MeldLiveRound = { prompt: promptInfo(p), answers: {}, crowd: crowdFavourites(p), fullMeld: false };
  for (const id of ids) {
    const matchedWith = groups[id] ?? [];
    round.answers[id] = { text: s.answers[id]?.text ?? '', points: matchedWith.length, matchedWith };
    s.totals[id] = (s.totals[id] ?? 0) + matchedWith.length;
  }
  round.fullMeld = ids.length >= 2 && ids.every((id) => (groups[id]?.length ?? 0) === ids.length - 1);
  s.history = [...s.history, round];
  s.phase = 'reveal';
  s.endsAt = now + MELD_REVEAL_MS;
}

function nextRound(s: MeldLiveState, now: number) {
  if (s.index + 1 >= s.promptIds.length || active(s).length === 0) {
    s.phase = 'done';
    return;
  }
  s.index += 1;
  s.answers = {};
  s.phase = 'answering';
  s.endsAt = now + s.seconds * 1000;
}

export const meldLive: LiveGame<MeldLiveState, MeldLiveAction, MeldLiveOptions> = {
  meta: meldMeta,
  defaultOptions: { prompts: 7, seconds: 20 },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<MeldLiveOptions>;
    const clamp = (v: unknown, lo: number, hi: number, d: number) => Math.min(hi, Math.max(lo, Math.round(Number(v) || d)));
    return { prompts: clamp(o.prompts, 3, 10, 7), seconds: clamp(o.seconds, 10, 60, 20) };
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
    const ans = meldAnswer(promptById(prev.promptIds[prev.index]), a.text);
    if (!ans) return { error: 'Type something!' };
    const s: MeldLiveState = structuredClone(prev);
    s.answers[pid] = ans;
    if (active(s).every((p) => s.answers[p])) closeRound(s, ctx.now);
    return s;
  },

  tick(prev, ctx) {
    const s: MeldLiveState = structuredClone(prev);
    if (s.phase === 'answering' && ctx.now >= s.endsAt) closeRound(s, ctx.now);
    else if (s.phase === 'reveal' && ctx.now >= s.endsAt) nextRound(s, ctx.now);
    return s;
  },

  nextWake: (s) => (s.phase === 'done' ? null : s.endsAt),

  removePlayer(prev, pid, ctx) {
    const s: MeldLiveState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    delete s.answers[pid];
    if (active(s).length === 0) s.phase = 'done';
    else if (s.phase === 'answering' && active(s).every((p) => s.answers[p])) closeRound(s, ctx.now);
    return s;
  },

  view(s, viewer): MeldLiveView {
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
      mine: s.phase === 'answering' ? (s.answers[viewer]?.text ?? null) : null,
      last: s.phase !== 'answering' ? (s.history.at(-1) ?? null) : null,
      history: s.history,
      totals: s.totals,
    };
  },

  outcome(s): LiveOutcome | null {
    if (s.phase !== 'done') return null;
    return {
      placements: placementsByTotal(s.players, s.totals),
      display: Object.fromEntries(s.players.map((p) => [p, `${s.totals[p] ?? 0} match${s.totals[p] === 1 ? '' : 'es'}`])),
      summary: { history: s.history, totals: s.totals },
    };
  },
};

