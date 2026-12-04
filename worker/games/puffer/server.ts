// Pass the Puffer: a hot-potato word game on the Rare Answers prompt bank.
// Everyone answers the same prompt in turn; each valid answer passes the puffer on and the fuse
// for the next turn gets shorter. Run out of time while holding it and you lose a life.
// Rarer answers fill your meter; a full meter is an extra life. Last player standing wins.
import { pufferMeta } from '../../../shared/games/puffer/meta';
import {
  COUNTDOWN_MS,
  MAX_LIVES,
  METER_GAIN,
  METER_MAX,
  POP_MS,
  SPEEDS,
  type PufferAction,
  type PufferEvent,
  type PufferOptions,
  type PufferSaid,
  type PufferSpeed,
  type PufferView,
} from '../../../shared/games/puffer/logic';
import { LATE_GRACE_MS, TIER_POINTS, type TierExamples } from '../../../shared/games/rare/logic';
import { normalize } from '../../../shared/fuzzy';
import { randInt, type Rng } from '../../../shared/rng';
import type { LiveCtx, LiveGame } from '../types';
import { PROMPTS, answerCount, examples, matchAnswer, promptById, promptInfo } from '../rare/prompts';

/** prompts need enough answers to go round the table many times */
const MIN_ANSWERS = 30;

export interface PufferState {
  players: string[];
  speed: PufferSpeed;
  maxLives: number;
  phase: 'countdown' | 'playing' | 'popped' | 'done';
  promptId: string;
  promptNo: number;
  used: string[];
  avoid: string[];
  lives: Record<string, number>;
  meter: Record<string, number>;
  score: Record<string, number>;
  out: string[];
  left: string[];
  holder: string;
  turnStartedAt: number;
  turnEndsAt: number;
  phaseEndsAt: number;
  passes: number;
  said: PufferSaid[];
  popped: { who: string; lostLife: boolean; eliminated: boolean; missed: TierExamples } | null;
  events: PufferEvent[];
  eventSeq: number;
}

const aliveOf = (s: PufferState) => s.players.filter((p) => !s.left.includes(p) && (s.lives[p] ?? 0) > 0);

function event(s: PufferState, e: Omit<PufferEvent, 'id'>) {
  s.eventSeq += 1;
  s.events = [...s.events, { id: s.eventSeq, ...e }].slice(-15);
}

function nextAlive(s: PufferState, from: string): string {
  const alive = aliveOf(s);
  const i = s.players.indexOf(from);
  for (let k = 1; k <= s.players.length; k++) {
    const p = s.players[(i + k) % s.players.length];
    if (alive.includes(p)) return p;
  }
  return alive[0] ?? from;
}

export const turnMs = (speed: PufferSpeed, passes: number) => {
  const sp = SPEEDS[speed];
  return Math.max(sp.min, sp.start - passes * sp.step);
};

function pickPrompt(s: PufferState, rng: Rng) {
  const ok = (p: (typeof PROMPTS)[number]) => answerCount(p) >= MIN_ANSWERS && !s.avoid.includes(p.id);
  let pool = PROMPTS.filter((p) => ok(p) && !s.used.includes(p.id));
  if (pool.length === 0) {
    s.used = [];
    pool = PROMPTS.filter(ok);
  }
  if (pool.length === 0) pool = PROMPTS;
  const p = pool[randInt(rng, pool.length)];
  s.promptId = p.id;
  s.used = [...s.used, p.id];
}

/** New prompt, short countdown, then `starter` gets the first turn. */
function newPrompt(s: PufferState, starter: string, ctx: LiveCtx) {
  pickPrompt(s, ctx.rng);
  s.promptNo += 1;
  s.phase = 'countdown';
  s.holder = aliveOf(s).includes(starter) ? starter : nextAlive(s, starter);
  s.passes = 0;
  s.said = [];
  s.phaseEndsAt = ctx.now + COUNTDOWN_MS;
  s.turnStartedAt = s.phaseEndsAt;
  s.turnEndsAt = s.phaseEndsAt + turnMs(s.speed, 0);
}

function startTurn(s: PufferState, holder: string, now: number) {
  s.holder = holder;
  s.turnStartedAt = now;
  s.turnEndsAt = now + turnMs(s.speed, s.passes);
}

function finish(s: PufferState) {
  s.phase = 'done';
  event(s, { type: 'end', who: aliveOf(s)[0] });
}

function pop(s: PufferState, ctx: LiveCtx) {
  const who = s.holder;
  s.lives[who] = Math.max(0, (s.lives[who] ?? 0) - 1);
  const eliminated = s.lives[who] === 0;
  if (eliminated) s.out = [...s.out, who];
  event(s, { type: eliminated ? 'out' : 'pop', who });
  s.popped = {
    who,
    lostLife: true,
    eliminated,
    missed: examples(promptById(s.promptId), 2, s.said.map((x) => x.canonical)).filter((e) => e.tier >= 3),
  };
  if (aliveOf(s).length <= 1) return finish(s);
  s.phase = 'popped';
  s.phaseEndsAt = ctx.now + POP_MS;
}

export const pufferServer: LiveGame<PufferState, PufferAction, PufferOptions> = {
  meta: pufferMeta,
  defaultOptions: { lives: 3, speed: 'normal' },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<PufferOptions>;
    return {
      lives: Math.min(MAX_LIVES, Math.max(1, Math.round(Number(o.lives) || 3))),
      speed: o.speed && o.speed in SPEEDS ? o.speed : 'normal',
    };
  },

  init(players, options, ctx) {
    const s: PufferState = {
      players: players.slice(),
      speed: options.speed,
      maxLives: Math.max(options.lives, Math.min(MAX_LIVES, options.lives + 2)),
      phase: 'countdown',
      promptId: '',
      promptNo: 0,
      used: [],
      avoid: ctx.avoid ?? [],
      lives: Object.fromEntries(players.map((p) => [p, options.lives])),
      meter: Object.fromEntries(players.map((p) => [p, 0])),
      score: Object.fromEntries(players.map((p) => [p, 0])),
      out: [],
      left: [],
      holder: players[0],
      turnStartedAt: 0,
      turnEndsAt: 0,
      phaseEndsAt: 0,
      passes: 0,
      said: [],
      popped: null,
      events: [],
      eventSeq: 0,
    };
    newPrompt(s, players[randInt(ctx.rng, players.length)], ctx);
    return s;
  },

  action(prev, pid, a, ctx) {
    if (prev.phase === 'done') return { error: 'Game over' };
    if (!prev.players.includes(pid) || prev.left.includes(pid)) return { error: "You're spectating" };
    if (a?.type !== 'answer') return { error: 'Unknown action' };
    if (prev.phase !== 'playing') return { error: 'Get ready…' };
    if (prev.holder !== pid) return { error: "It's not your turn" };
    if (ctx.now > prev.turnEndsAt + LATE_GRACE_MS) return { error: 'Too late!' };
    const text = String(a.text ?? '').trim().slice(0, 40);
    if (!normalize(text)) return { error: 'Type something!' };
    const prompt = promptById(prev.promptId);
    const m = matchAnswer(prompt, text);
    if (!m) return { error: 'Not on our list!' };
    if (prev.said.some((x) => x.canonical === m.canonical)) return { error: `"${m.canonical}" was already said!` };

    const s: PufferState = structuredClone(prev);
    const points = TIER_POINTS[m.tier];
    s.said = [...s.said, { text, canonical: m.canonical, tier: m.tier, by: pid, points }];
    s.score[pid] = (s.score[pid] ?? 0) + points;
    s.meter[pid] = (s.meter[pid] ?? 0) + METER_GAIN[m.tier];
    event(s, { type: 'answer', who: pid, text, tier: m.tier });
    if (s.meter[pid] >= METER_MAX) {
      if (s.lives[pid] < s.maxLives) {
        s.lives[pid] += 1;
        s.meter[pid] -= METER_MAX;
        event(s, { type: 'life', who: pid });
      } else s.meter[pid] = METER_MAX; // full: banks until a life is lost
    }
    s.passes += 1;
    if (s.said.length >= answerCount(prompt)) {
      // somebody emptied the list (!): fresh prompt, same fuse speed
      const passes = s.passes;
      newPrompt(s, nextAlive(s, pid), ctx);
      s.passes = passes;
      event(s, { type: 'newprompt' });
      return s;
    }
    startTurn(s, nextAlive(s, pid), ctx.now);
    return s;
  },

  tick(prev, ctx) {
    const s: PufferState = structuredClone(prev);
    if (s.phase === 'countdown' && ctx.now >= s.phaseEndsAt) {
      s.phase = 'playing';
      startTurn(s, s.holder, ctx.now);
    } else if (s.phase === 'playing' && ctx.now >= s.turnEndsAt + LATE_GRACE_MS) {
      pop(s, ctx);
    } else if (s.phase === 'popped' && ctx.now >= s.phaseEndsAt) {
      const who = s.popped?.who ?? s.holder;
      // a full meter saves you the next time: spend it now if the popped player is still in
      for (const p of aliveOf(s))
        if (s.meter[p] >= METER_MAX && s.lives[p] < s.maxLives) {
          s.lives[p] += 1;
          s.meter[p] -= METER_MAX;
          event(s, { type: 'life', who: p });
        }
      newPrompt(s, nextAlive(s, who), ctx);
    }
    return s;
  },

  nextWake(s) {
    if (s.phase === 'done') return null;
    if (s.phase === 'playing') return s.turnEndsAt + LATE_GRACE_MS;
    return s.phaseEndsAt;
  },

  removePlayer(prev, pid, ctx) {
    const s: PufferState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    const wasAlive = aliveOf(s).includes(pid);
    const following = nextAlive(s, pid);
    s.left = [...s.left, pid];
    if (wasAlive) s.out = [...s.out, pid];
    event(s, { type: 'left', who: pid });
    if (aliveOf(s).length <= 1) {
      finish(s);
      return s;
    }
    if (s.holder === pid) {
      if (s.phase === 'playing') startTurn(s, following, ctx.now);
      else s.holder = following;
    }
    return s;
  },

  view(s): PufferView {
    return {
      phase: s.phase,
      prompt: promptInfo(promptById(s.promptId)),
      promptNo: s.promptNo,
      players: s.players,
      alive: aliveOf(s),
      out: s.out,
      left: s.left,
      lives: s.lives,
      meter: s.meter,
      score: s.score,
      holder: s.holder,
      turnStartedAt: s.turnStartedAt,
      turnEndsAt: s.turnEndsAt,
      phaseEndsAt: s.phaseEndsAt,
      passes: s.passes,
      said: s.said,
      popped: s.popped,
      events: s.events,
      maxLives: s.maxLives,
    };
  },

  outcome(s) {
    if (s.phase !== 'done') return null;
    const alive = aliveOf(s);
    const placements = [alive, ...s.out.slice().reverse().map((p) => [p])].filter((g) => g.length > 0);
    // anyone not placed yet (shouldn't happen) goes last
    const placed = new Set(placements.flat());
    const rest = s.players.filter((p) => !placed.has(p));
    if (rest.length) placements.push(rest);
    return {
      placements,
      display: Object.fromEntries(s.players.map((p) => [p, `${alive.includes(p) ? '🏆 ' : ''}${s.score[p] ?? 0} rarity`])),
      summary: { score: s.score, out: s.out },
    };
  },
};
