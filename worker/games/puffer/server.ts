import { pufferMeta } from '../../../shared/games/puffer/meta';
import {
  CHALLENGE_WINDOW_MS,
  FUSE_MAX_MS,
  FUSE_MIN_MS,
  INTERMISSION_MS,
  VOTE_MS,
  type PufferAction,
  type PufferAnswer,
  type PufferEvent,
  type PufferOptions,
  type PufferView,
} from '../../../shared/games/puffer/logic';
import { buildIndex, findAnswer, normalize, sameAnswer, type AnswerEntry } from '../../../shared/fuzzy';
import { pointsFromPlacementGroups } from '../../../shared/scoring';
import { randInt, type Rng } from '../../../shared/rng';
import type { LiveCtx, LiveGame } from '../types';
import rawCategories from './data/categories.json';

interface Category {
  id: string;
  name: string;
  emoji: string;
  items: string[];
}
const CATEGORIES = rawCategories as Category[];
const indexCache = new Map<string, AnswerEntry[]>();
const indexFor = (c: Category) => {
  let idx = indexCache.get(c.id);
  if (!idx) indexCache.set(c.id, (idx = buildIndex(c.items)));
  return idx;
};

export interface PufferState {
  players: string[];
  rounds: number;
  strict: boolean;
  round: number;
  phase: 'playing' | 'intermission' | 'done';
  categoryId: string;
  usedCategories: string[];
  alive: string[];
  out: string[];
  holder: string;
  /** hidden fuse length of the current puffer */
  fuseMs: number;
  /** ms burned before the current running segment */
  burnedMs: number;
  /** when the current running segment started; null while paused */
  runningSince: number | null;
  answers: PufferAnswer[];
  lastAnswerIdx: number | null;
  challengeUntil: number | null;
  challenge: {
    answerIdx: number;
    challenger: string;
    voters: string[];
    votes: Record<string, boolean>; // true = accept the answer
    endsAt: number;
  } | null;
  intermissionUntil: number | null;
  /** what happens after the intermission */
  next: 'puffer' | 'round' | null;
  /** player who starts the next puffer */
  nextStarter: string | null;
  totals: Record<string, number>;
  roundsLog: { round: number; category: string; placements: string[][] }[];
  left: string[];
  events: PufferEvent[];
  eventSeq: number;
}

const active = (s: PufferState) => s.players.filter((p) => !s.left.includes(p));
const category = (s: PufferState) => CATEGORIES.find((c) => c.id === s.categoryId) ?? CATEGORIES[0];

function event(s: PufferState, e: Omit<PufferEvent, 'id'>) {
  s.eventSeq += 1;
  s.events = [...s.events, { id: s.eventSeq, ...e }].slice(-12);
}

function nextAlive(s: PufferState, from: string): string {
  const order = s.players;
  const i = order.indexOf(from);
  for (let k = 1; k <= order.length; k++) {
    const p = order[(i + k) % order.length];
    if (s.alive.includes(p)) return p;
  }
  return from;
}

function pickCategory(s: PufferState, rng: Rng) {
  let pool = CATEGORIES.filter((c) => !s.usedCategories.includes(c.id));
  if (pool.length === 0) {
    s.usedCategories = [];
    pool = CATEGORIES;
  }
  const c = pool[randInt(rng, pool.length)];
  s.categoryId = c.id;
  s.usedCategories = [...s.usedCategories, c.id];
}

function burned(s: PufferState, now: number) {
  return s.burnedMs + (s.runningSince != null ? now - s.runningSince : 0);
}

function startPuffer(s: PufferState, starter: string, ctx: LiveCtx) {
  pickCategory(s, ctx.rng);
  s.phase = 'playing';
  s.holder = s.alive.includes(starter) ? starter : nextAlive(s, starter);
  s.fuseMs = FUSE_MIN_MS + randInt(ctx.rng, FUSE_MAX_MS - FUSE_MIN_MS);
  s.burnedMs = 0;
  s.runningSince = ctx.now;
  s.answers = [];
  s.lastAnswerIdx = null;
  s.challengeUntil = null;
  s.challenge = null;
  s.intermissionUntil = null;
  s.next = null;
}

function finishRound(s: PufferState, ctx: LiveCtx) {
  // winner(s) first, then latest-eliminated ... first-eliminated
  const placements = [s.alive.slice(), ...s.out.slice().reverse().map((p) => [p])].filter((g) => g.length > 0);
  for (const r of pointsFromPlacementGroups(placements)) s.totals[r.id] = (s.totals[r.id] ?? 0) + r.points;
  s.roundsLog = [...s.roundsLog, { round: s.round, category: category(s).name, placements }];
  event(s, { type: 'round', who: s.alive[0] });
  if (s.round >= s.rounds || active(s).length < 2) {
    s.phase = 'done';
    s.runningSince = null;
    s.intermissionUntil = null;
    event(s, { type: 'end' });
    return;
  }
  s.phase = 'intermission';
  s.runningSince = null;
  s.intermissionUntil = ctx.now + INTERMISSION_MS + 1500;
  s.next = 'round';
  // rotate who starts each round
  const act = active(s);
  s.nextStarter = act[s.round % act.length];
}

/** Remove a player from the current round (popped or left) and continue the game. */
function eliminate(s: PufferState, p: string, ctx: LiveCtx, why: 'boom' | 'left') {
  if (!s.alive.includes(p)) return;
  const following = nextAlive(s, p);
  s.alive = s.alive.filter((x) => x !== p);
  s.out = [...s.out, p];
  event(s, { type: why, who: p });
  if (s.alive.length <= 1) return finishRound(s, ctx);
  if (why === 'boom') {
    s.phase = 'intermission';
    s.burnedMs = burned(s, ctx.now);
    s.runningSince = null;
    s.challenge = null;
    s.challengeUntil = null;
    s.intermissionUntil = ctx.now + INTERMISSION_MS;
    s.next = 'puffer';
    s.nextStarter = following;
  } else if (s.holder === p) {
    s.holder = following;
  }
}

function resolveChallenge(s: PufferState, ctx: LiveCtx) {
  const c = s.challenge;
  if (!c) return;
  const votes = Object.values(c.votes);
  const rejects = votes.filter((v) => !v).length;
  const accepts = votes.length - rejects;
  const ans = s.answers[c.answerIdx];
  s.challenge = null;
  s.challengeUntil = null;
  if (rejects > accepts) {
    s.answers = s.answers.map((a, i) => (i === c.answerIdx ? { ...a, status: 'rejected' } : a));
    event(s, { type: 'rejected', who: ans.by, text: ans.text });
    // the puffer goes back to whoever gave the bad answer
    if (s.alive.includes(ans.by)) s.holder = ans.by;
  } else {
    event(s, { type: 'upheld', who: ans.by, text: ans.text });
  }
  if (s.phase === 'playing') s.runningSince = ctx.now; // fuse resumes
}

export const pufferServer: LiveGame<PufferState, PufferAction, PufferOptions> = {
  meta: pufferMeta,
  defaultOptions: { rounds: 3, strict: false },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<PufferOptions>;
    return {
      rounds: Math.min(5, Math.max(1, Math.round(Number(o.rounds) || 3))),
      strict: !!o.strict,
    };
  },

  init(players, options, ctx) {
    const s: PufferState = {
      players: players.slice(),
      rounds: options.rounds,
      strict: options.strict,
      round: 1,
      phase: 'playing',
      categoryId: '',
      usedCategories: [],
      alive: players.slice(),
      out: [],
      holder: players[0],
      fuseMs: 0,
      burnedMs: 0,
      runningSince: null,
      answers: [],
      lastAnswerIdx: null,
      challengeUntil: null,
      challenge: null,
      intermissionUntil: null,
      next: null,
      nextStarter: null,
      totals: Object.fromEntries(players.map((p) => [p, 0])),
      roundsLog: [],
      left: [],
      events: [],
      eventSeq: 0,
    };
    startPuffer(s, players[randInt(ctx.rng, players.length)], ctx);
    return s;
  },

  action(prev, pid, a, ctx) {
    const s: PufferState = structuredClone(prev);
    if (s.phase === 'done') return { error: 'Game over' };
    if (s.left.includes(pid) || !s.players.includes(pid)) return { error: "You're spectating" };

    if (a?.type === 'answer') {
      if (s.phase !== 'playing') return { error: 'Wait for the next puffer' };
      if (s.holder !== pid) return { error: "It's not your turn" };
      if (s.challenge) return { error: 'Wait for the vote' };
      const text = String(a.text ?? '').trim().slice(0, 40);
      if (!normalize(text)) return { error: 'Type something!' };
      if (s.answers.some((x) => x.status === 'ok' && sameAnswer(x.text, text))) return { error: 'Already said!' };
      const known = findAnswer(text, indexFor(category(s))) >= 0;
      if (s.strict && !known) return { error: 'Not in our list (strict mode)' };
      s.answers = [...s.answers, { text, by: pid, known, status: 'ok' }];
      s.lastAnswerIdx = s.answers.length - 1;
      s.challengeUntil = ctx.now + CHALLENGE_WINDOW_MS;
      s.holder = nextAlive(s, pid);
      event(s, { type: 'answer', who: pid, text });
      return s;
    }

    if (a?.type === 'challenge') {
      if (s.phase !== 'playing') return { error: 'Nothing to challenge' };
      if (s.challenge) return { error: 'A vote is already running' };
      const idx = s.lastAnswerIdx;
      if (idx == null || s.challengeUntil == null || ctx.now > s.challengeUntil) return { error: 'Too late to challenge' };
      const ans = s.answers[idx];
      if (ans.by === pid) return { error: "You can't challenge yourself" };
      s.burnedMs = burned(s, ctx.now);
      s.runningSince = null; // fuse pauses during the vote
      const voters = active(s).filter((p) => p !== ans.by);
      s.challenge = { answerIdx: idx, challenger: pid, voters, votes: { [pid]: false }, endsAt: ctx.now + VOTE_MS };
      s.challengeUntil = null;
      event(s, { type: 'challenge', who: pid, text: ans.text });
      if (voters.every((v) => v in s.challenge!.votes)) resolveChallenge(s, ctx);
      return s;
    }

    if (a?.type === 'vote') {
      const c = s.challenge;
      if (!c) return { error: 'No vote running' };
      if (!c.voters.includes(pid)) return { error: "You can't vote on your own answer" };
      if (pid in c.votes) return { error: 'Already voted' };
      c.votes[pid] = !!a.accept;
      if (c.voters.every((v) => v in c.votes)) resolveChallenge(s, ctx);
      return s;
    }
    return { error: 'Unknown action' };
  },

  tick(prev, ctx) {
    const s: PufferState = structuredClone(prev);
    if (s.challenge && ctx.now >= s.challenge.endsAt) resolveChallenge(s, ctx);
    if (s.challengeUntil != null && ctx.now > s.challengeUntil) s.challengeUntil = null;
    if (s.phase === 'playing' && !s.challenge && s.runningSince != null && burned(s, ctx.now) >= s.fuseMs)
      eliminate(s, s.holder, ctx, 'boom');
    if (s.phase === 'intermission' && s.intermissionUntil != null && ctx.now >= s.intermissionUntil) {
      if (s.next === 'round') {
        s.round += 1;
        s.alive = active(s);
        s.out = [];
      }
      startPuffer(s, s.nextStarter ?? s.alive[0], ctx);
    }
    return s;
  },

  nextWake(s) {
    if (s.phase === 'done') return null;
    const t: number[] = [];
    if (s.challenge) t.push(s.challenge.endsAt);
    if (s.challengeUntil != null) t.push(s.challengeUntil + 1);
    if (s.phase === 'playing' && !s.challenge && s.runningSince != null)
      t.push(s.runningSince + (s.fuseMs - s.burnedMs));
    if (s.phase === 'intermission' && s.intermissionUntil != null) t.push(s.intermissionUntil);
    return t.length ? Math.min(...t) : null;
  },

  removePlayer(prev, pid, ctx) {
    const s: PufferState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    if (s.challenge) {
      s.challenge.voters = s.challenge.voters.filter((v) => v !== pid);
      delete s.challenge.votes[pid];
      if (s.challenge.voters.every((v) => v in s.challenge!.votes)) resolveChallenge(s, ctx);
    }
    if (s.alive.includes(pid)) eliminate(s, pid, ctx, 'left');
    else event(s, { type: 'left', who: pid });
    if ((s.phase as string) !== 'done' && active(s).length < 2) {
      if (s.phase === 'playing') finishRound(s, ctx);
      s.phase = 'done';
      s.runningSince = null;
      s.intermissionUntil = null;
    }
    return s;
  },

  view(s, _viewer, now): PufferView {
    const c = category(s);
    const ch = s.challenge;
    return {
      phase: s.phase,
      round: s.round,
      rounds: s.rounds,
      category: { name: c.name, emoji: c.emoji },
      players: s.players,
      alive: s.alive,
      out: s.out,
      holder: s.holder,
      burned: burned(s, now),
      paused: s.runningSince == null,
      answers: s.answers,
      challengeUntil: s.challengeUntil,
      challenge: ch
        ? { answer: s.answers[ch.answerIdx], challenger: ch.challenger, voters: ch.voters, voted: Object.keys(ch.votes), endsAt: ch.endsAt }
        : null,
      totals: s.totals,
      roundsLog: s.roundsLog,
      intermissionUntil: s.intermissionUntil,
      events: s.events,
      left: s.left,
    };
  },

  outcome(s) {
    if (s.phase !== 'done') return null;
    const byScore = new Map<number, string[]>();
    for (const p of s.players) {
      const t = Math.round((s.totals[p] ?? 0) * 100) / 100;
      byScore.set(t, [...(byScore.get(t) ?? []), p]);
    }
    const placements = [...byScore.entries()].sort((a, b) => b[0] - a[0]).map(([, ids]) => ids);
    return {
      placements,
      display: Object.fromEntries(s.players.map((p) => [p, `${Math.round((s.totals[p] ?? 0) * 100) / 100} pts`])),
      summary: { roundsLog: s.roundsLog, totals: s.totals },
    };
  },
};
