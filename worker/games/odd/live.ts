// Odd One Out: everyone but one player (the odd one out) sees the secret word in a grid of 16.
// Players take turns giving short clues, then vote. If the odd one out is caught, they can still
// steal points by guessing the word from the grid. A new odd one out every round.
// The secret word and the odd one out's identity never leave the server until the reveal.
import { oddMeta } from '../../../shared/games/odd/meta';
import {
  ODD_CLUE_MAX,
  ODD_GUESS_MS,
  ODD_INTRO_MS,
  ODD_POINTS,
  ODD_REVEAL_MS,
  ODD_VOTE_MS,
  type OddAction,
  type OddClue,
  type OddOptions,
  type OddPhase,
  type OddRound,
  type OddView,
} from '../../../shared/games/odd/logic';
import { LATE_GRACE_MS } from '../../../shared/games/rare/logic';
import { answerKey, normalize, sameAnswer } from '../../../shared/fuzzy';
import { randInt, shuffle, type Rng } from '../../../shared/rng';
import type { LiveCtx, LiveGame, LiveOutcome } from '../types';
import { clampInt, placementsByTotal } from '../placements';
import raw from './data/words.json';

export interface Category {
  id: string;
  name: string;
  emoji: string;
  words: string[];
}
export const CATEGORIES = raw as Category[];
const catById = (id: string) => CATEGORIES.find((c) => c.id === id) ?? CATEGORIES[0];

export interface OddState {
  players: string[];
  left: string[];
  rounds: number;
  clueLaps: number;
  clueSeconds: number;
  /** impostor rotation (shuffled seats) */
  rotation: string[];
  round: number;
  phase: OddPhase;
  endsAt: number;
  categoryId: string;
  word: string;
  impostor: string;
  /** clue givers in order (laps already expanded) */
  turnOrder: string[];
  turn: number;
  clues: OddClue[];
  votes: Record<string, string>;
  usedCategories: string[];
  history: OddRound[];
  totals: Record<string, number>;
}

const active = (s: OddState) => s.players.filter((p) => !s.left.includes(p));

/** Does a clue give the word away? ("pizza", "pizzas", "pizza oven", "p i z z a") */
export function revealsWord(clue: string, word: string): boolean {
  const c = answerKey(clue);
  const w = answerKey(word);
  if (!c || !w) return false;
  return (w.length >= 4 && c.includes(w)) || c === w || sameAnswer(clue, word) || normalize(clue).split(' ').some((part) => sameAnswer(part, word));
}

function startRound(s: OddState, ctx: LiveCtx) {
  const rng: Rng = ctx.rng;
  const alive = active(s);
  // next impostor in rotation who is still here
  let impostor = alive[0];
  for (let k = 0; k < s.rotation.length; k++) {
    const p = s.rotation[(s.round + k) % s.rotation.length];
    if (alive.includes(p)) {
      impostor = p;
      break;
    }
  }
  let pool = CATEGORIES.filter((c) => !s.usedCategories.includes(c.id));
  if (pool.length === 0) {
    s.usedCategories = [];
    pool = CATEGORIES;
  }
  const cat = pool[randInt(rng, pool.length)];
  s.usedCategories = [...s.usedCategories, cat.id];
  s.categoryId = cat.id;
  s.word = cat.words[randInt(rng, cat.words.length)];
  s.impostor = impostor;
  // clue order: seat order, starting with a random crew member (the odd one out never goes first)
  const crew = alive.filter((p) => p !== impostor);
  const first = crew[randInt(rng, crew.length)];
  const i = alive.indexOf(first);
  const lap = [...alive.slice(i), ...alive.slice(0, i)];
  s.turnOrder = Array.from({ length: s.clueLaps }, () => lap).flat();
  s.turn = 0;
  s.clues = [];
  s.votes = {};
  s.phase = 'intro';
  s.endsAt = ctx.now + ODD_INTRO_MS;
}

/** Skip turns of players who left; move to the vote after the last clue. */
function settleTurn(s: OddState, now: number) {
  while (s.turn < s.turnOrder.length && s.left.includes(s.turnOrder[s.turn])) s.turn++;
  if (s.turn >= s.turnOrder.length) {
    s.phase = 'vote';
    s.endsAt = now + ODD_VOTE_MS;
  } else {
    s.phase = 'clue';
    s.endsAt = now + s.clueSeconds * 1000;
  }
}

function giveClue(s: OddState, text: string | null, now: number) {
  s.clues = [...s.clues, { by: s.turnOrder[s.turn], text }];
  s.turn += 1;
  settleTurn(s, now);
}

function tally(s: OddState): string | null {
  const counts = new Map<string, number>();
  for (const t of Object.values(s.votes)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const max = Math.max(0, ...counts.values());
  const top = [...counts.entries()].filter(([, n]) => n === max).map(([p]) => p);
  return max > 0 && top.length === 1 ? top[0] : null;
}

function closeVote(s: OddState, now: number) {
  if (tally(s) === s.impostor) {
    s.phase = 'guess';
    s.endsAt = now + ODD_GUESS_MS;
  } else finishRound(s, now, null);
}

function finishRound(s: OddState, now: number, guess: string | null, fled = false) {
  const accused = tally(s);
  const caught = !fled && accused === s.impostor;
  const guessedRight = caught && guess != null && guess === s.word;
  const points: Record<string, number> = Object.fromEntries(s.players.map((p) => [p, 0]));
  if (!fled) {
    for (const [voter, target] of Object.entries(s.votes)) if (target === s.impostor && voter !== s.impostor) points[voter] += ODD_POINTS.rightVote;
    if (!caught) points[s.impostor] += ODD_POINTS.escaped;
    else if (guessedRight) points[s.impostor] += ODD_POINTS.stole;
    else for (const p of active(s)) if (p !== s.impostor) points[p] += ODD_POINTS.crewWin;
  }
  for (const [p, n] of Object.entries(points)) s.totals[p] = (s.totals[p] ?? 0) + n;
  const cat = catById(s.categoryId);
  s.history = [
    ...s.history,
    { category: cat.name, emoji: cat.emoji, word: s.word, impostor: s.impostor, clues: s.clues, votes: s.votes, accused, caught, guess, fled, points },
  ];
  s.phase = 'reveal';
  s.endsAt = now + ODD_REVEAL_MS;
}

function allVoted(s: OddState) {
  return active(s).every((p) => s.votes[p]);
}

export const oddLive: LiveGame<OddState, OddAction, OddOptions> = {
  meta: oddMeta,
  defaultOptions: { rounds: 5, clueLaps: 2, clueSeconds: 30 },
  sanitizeOptions(raw) {
    const o = (raw ?? {}) as Partial<OddOptions>;
    return { rounds: clampInt(o.rounds, 3, 8, 5), clueLaps: clampInt(o.clueLaps, 1, 2, 2), clueSeconds: clampInt(o.clueSeconds, 15, 60, 30) };
  },

  init(players, options, ctx) {
    const s: OddState = {
      players: players.slice(),
      left: [],
      rounds: options.rounds,
      clueLaps: options.clueLaps,
      clueSeconds: options.clueSeconds,
      rotation: shuffle(players, ctx.rng),
      round: 0,
      phase: 'intro',
      endsAt: 0,
      categoryId: '',
      word: '',
      impostor: '',
      turnOrder: [],
      turn: 0,
      clues: [],
      votes: {},
      usedCategories: [],
      history: [],
      totals: Object.fromEntries(players.map((p) => [p, 0])),
    };
    startRound(s, ctx);
    return s;
  },

  action(prev, pid, a, ctx) {
    if (!prev.players.includes(pid) || prev.left.includes(pid)) return { error: "You're spectating" };
    if (ctx.now > prev.endsAt + LATE_GRACE_MS) return { error: "Time's up" };
    const s: OddState = structuredClone(prev);
    if (a?.type === 'clue') {
      if (s.phase !== 'clue') return { error: 'Not the time for clues' };
      if (s.turnOrder[s.turn] !== pid) return { error: "It's not your turn" };
      const text = String(a.text ?? '').trim().replace(/\s+/g, ' ').slice(0, ODD_CLUE_MAX);
      if (!normalize(text)) return { error: 'Type a clue!' };
      if (text.split(' ').length > 3) return { error: 'Keep it short: 3 words max' };
      // only the crew knows the word; rejecting the odd one out's clue would tell them the word
      if (pid !== s.impostor && revealsWord(text, s.word)) return { error: "Don't say the word itself!" };
      giveClue(s, text, ctx.now);
      return s;
    }
    if (a?.type === 'vote') {
      if (s.phase !== 'vote') return { error: 'Voting has not started' };
      const target = String(a.target ?? '');
      if (target === pid) return { error: "You can't vote for yourself" };
      if (!active(s).includes(target)) return { error: 'Pick a player' };
      s.votes[pid] = target;
      if (allVoted(s)) closeVote(s, ctx.now);
      return s;
    }
    if (a?.type === 'guess') {
      if (s.phase !== 'guess') return { error: 'Not the time to guess' };
      if (pid !== s.impostor) return { error: 'Only the odd one out guesses' };
      const word = catById(s.categoryId).words.find((w) => w === a.word);
      if (!word) return { error: 'Pick a word from the grid' };
      finishRound(s, ctx.now, word);
      return s;
    }
    return { error: 'Unknown action' };
  },

  tick(prev, ctx) {
    const s: OddState = structuredClone(prev);
    if (ctx.now < s.endsAt) return s;
    switch (s.phase) {
      case 'intro':
        settleTurn(s, ctx.now);
        break;
      case 'clue':
        giveClue(s, null, ctx.now);
        break;
      case 'vote':
        closeVote(s, ctx.now);
        break;
      case 'guess':
        finishRound(s, ctx.now, null);
        break;
      case 'reveal':
        s.round += 1;
        if (s.round >= s.rounds || active(s).length < oddMeta.minPlayers) s.phase = 'done';
        else startRound(s, ctx);
        break;
    }
    return s;
  },

  nextWake: (s) => (s.phase === 'done' ? null : s.endsAt),

  removePlayer(prev, pid, ctx) {
    const s: OddState = structuredClone(prev);
    if (!s.players.includes(pid) || s.left.includes(pid) || s.phase === 'done') return s;
    s.left = [...s.left, pid];
    delete s.votes[pid];
    for (const [v, t] of Object.entries(s.votes)) if (t === pid) delete s.votes[v];
    const playing = s.phase !== 'reveal';
    if (playing && pid === s.impostor) {
      finishRound(s, ctx.now, null, true);
    } else if (active(s).length < oddMeta.minPlayers) {
      if (playing) finishRound(s, ctx.now, null, true);
      s.phase = 'done';
    } else if (s.phase === 'clue' && s.turnOrder[s.turn] === pid) {
      settleTurn(s, ctx.now);
    } else if (s.phase === 'vote' && allVoted(s)) {
      closeVote(s, ctx.now);
    }
    return s;
  },

  view(s, viewer): OddView {
    const seated = s.players.includes(viewer) && !s.left.includes(viewer);
    const role = !seated ? 'spectator' : viewer === s.impostor ? 'odd' : 'crew';
    const open = s.phase === 'reveal' || s.phase === 'done';
    const cat = catById(s.categoryId);
    return {
      phase: s.phase,
      round: s.round,
      rounds: s.rounds,
      endsAt: s.endsAt,
      players: s.players,
      left: s.left,
      category: cat.name,
      emoji: cat.emoji,
      words: cat.words,
      role,
      word: open || role === 'crew' ? s.word : null,
      impostor: open || s.phase === 'guess' || role === 'odd' ? s.impostor : null,
      clues: s.clues,
      turn: s.phase === 'clue' ? s.turnOrder[s.turn] : null,
      turnsLeft: Math.max(0, s.turnOrder.length - s.turn),
      clueSeconds: s.clueSeconds,
      voted: s.phase === 'vote' ? Object.keys(s.votes) : [],
      myVote: s.votes[viewer] ?? null,
      last: open ? (s.history.at(-1) ?? null) : null,
      history: s.history, // finished rounds only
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
