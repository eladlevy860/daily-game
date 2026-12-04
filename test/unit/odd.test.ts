import { describe, expect, it } from 'vitest';
import { CATEGORIES, oddLive as O, revealsWord, type OddState } from '../../worker/games/odd/live';
import { ODD_INTRO_MS, ODD_POINTS, type OddView } from '../../shared/games/odd/logic';
import { mulberry32 } from '../../shared/rng';

let now = 2_000_000;
const ctx = () => ({ now, rng: mulberry32(now) });
const ok = (r: OddState | { error: string }): OddState => {
  if ('error' in r) throw new Error(r.error);
  return r;
};
const view = (s: OddState, id: string) => O.view(s, id, now) as OddView;
const opts = { rounds: 3, clueLaps: 1, clueSeconds: 30 };

/** start a game and get past the intro */
function begin(players = ['a', 'b', 'c', 'd']): OddState {
  let s = O.init(players, opts, ctx());
  now += ODD_INTRO_MS;
  s = O.tick(s, ctx());
  expect(s.phase).toBe('clue');
  return s;
}
/** everyone gives a harmless clue in turn order */
function clues(s: OddState): OddState {
  let k = 0;
  while (s.phase === 'clue') s = ok(O.action(s, s.turnOrder[s.turn], { type: 'clue', text: `hint${k++}` }, ctx()));
  return s;
}
function voteAll(s: OddState, target: (voter: string) => string): OddState {
  for (const p of s.players.filter((x) => !s.left.includes(x))) s = ok(O.action(s, p, { type: 'vote', target: target(p) }, ctx()));
  return s;
}

describe('Odd One Out word bank', () => {
  it('has 16 distinct words per category', () => {
    expect(CATEGORIES.length).toBeGreaterThanOrEqual(30);
    for (const c of CATEGORIES) {
      expect(c.words, c.id).toHaveLength(16);
      expect(new Set(c.words.map((w) => w.toLowerCase())).size, c.id).toBe(16);
    }
  });

  it('spots clues that give the word away', () => {
    expect(revealsWord('pizza', 'pizza')).toBe(true);
    expect(revealsWord('Pizzas', 'pizza')).toBe(true);
    expect(revealsWord('pizza oven', 'pizza')).toBe(true);
    expect(revealsWord('italian', 'pizza')).toBe(false);
    expect(revealsWord('steam', 'tea')).toBe(false);
    expect(revealsWord('cold', 'ice cream')).toBe(false);
  });
});

describe('Odd One Out engine', () => {
  it('only the crew sees the word; the odd one out only knows their role; nobody else learns who', () => {
    const s = begin();
    const crew = s.players.filter((p) => p !== s.impostor);
    const iv = view(s, s.impostor);
    expect(iv).toMatchObject({ role: 'odd', word: null, impostor: s.impostor });
    expect(JSON.stringify(iv)).not.toContain(`"word":"${s.word}"`);
    for (const p of crew) {
      const v = view(s, p);
      expect(v).toMatchObject({ role: 'crew', word: s.word, impostor: null });
      expect(v.words).toContain(s.word);
    }
    // a spectator sees neither
    expect(view(s, 'zz')).toMatchObject({ role: 'spectator', word: null, impostor: null });
    // the odd one out never gives the first clue
    expect(s.turnOrder[0]).not.toBe(s.impostor);
  });

  it('enforces turn order and clue rules', () => {
    let s = begin();
    const first = s.turnOrder[0];
    const other = s.turnOrder[1];
    expect(O.action(s, other, { type: 'clue', text: 'hello' }, ctx())).toEqual({ error: "It's not your turn" });
    expect(O.action(s, first, { type: 'clue', text: s.word }, ctx())).toEqual({ error: "Don't say the word itself!" });
    expect(O.action(s, first, { type: 'clue', text: 'one two three four' }, ctx())).toEqual({ error: 'Keep it short: 3 words max' });
    s = ok(O.action(s, first, { type: 'clue', text: 'tasty' }, ctx()));
    expect(s.clues).toEqual([{ by: first, text: 'tasty' }]);
    // timeout skips a turn with no clue
    now = s.endsAt;
    s = O.tick(s, ctx());
    expect(s.clues[1]).toEqual({ by: other, text: null });
  });

  it('catching the odd one out: right voters +1, crew +1 if the guess misses', () => {
    let s = clues(begin());
    expect(s.phase).toBe('vote');
    const imp = s.impostor;
    const crew = s.players.filter((p) => p !== imp);
    expect(O.action(s, crew[0], { type: 'vote', target: crew[0] }, ctx())).toEqual({ error: "You can't vote for yourself" });
    // everyone (but the impostor) votes for the impostor
    s = voteAll(s, (v) => (v === imp ? crew[0] : imp));
    expect(s.phase).toBe('guess');
    expect(view(s, crew[1]).impostor).toBe(imp); // now public
    expect(view(s, imp).word).toBeNull(); // still secret for them
    expect(O.action(s, crew[0], { type: 'guess', word: s.word }, ctx())).toEqual({ error: 'Only the odd one out guesses' });
    const wrong = CATEGORIES.find((c) => c.id === s.categoryId)!.words.find((w) => w !== s.word)!;
    s = ok(O.action(s, imp, { type: 'guess', word: wrong }, ctx()));
    expect(s.phase).toBe('reveal');
    const r = s.history[0];
    expect(r).toMatchObject({ caught: true, accused: imp, guess: wrong });
    for (const p of crew) expect(r.points[p]).toBe(ODD_POINTS.rightVote + ODD_POINTS.crewWin);
    expect(r.points[imp]).toBe(0);
    expect(view(s, imp).word).toBe(s.word); // revealed to all
  });

  it('caught but guesses the word: the odd one out steals +2, crew gets only their vote point', () => {
    let s = clues(begin());
    const imp = s.impostor;
    const crew = s.players.filter((p) => p !== imp);
    s = voteAll(s, (v) => (v === imp ? crew[0] : imp));
    s = ok(O.action(s, imp, { type: 'guess', word: s.word }, ctx()));
    const r = s.history[0];
    expect(r.points[imp]).toBe(ODD_POINTS.stole);
    for (const p of crew) expect(r.points[p]).toBe(ODD_POINTS.rightVote);
  });

  it('a tie or a wrong accusation lets the odd one out escape with +3', () => {
    let s = clues(begin());
    const imp = s.impostor;
    const crew = s.players.filter((p) => p !== imp);
    // split the vote: crew[0] and crew[1] get 2 votes each → tie
    s = voteAll(s, (v) => (v === crew[0] ? crew[1] : v === crew[1] ? crew[0] : v === crew[2] ? crew[0] : crew[1]));
    expect(s.phase).toBe('reveal');
    expect(s.history[0]).toMatchObject({ accused: null, caught: false });
    expect(s.history[0].points[imp]).toBe(ODD_POINTS.escaped);
  });

  it('rotates the odd one out and ends after the set number of rounds', () => {
    let s = O.init(['a', 'b', 'c'], opts, ctx());
    const seen: string[] = [];
    while (s.phase !== 'done') {
      if (s.phase === 'intro') seen.push(s.impostor);
      now = O.nextWake(s)!;
      s = O.tick(s, ctx());
    }
    expect(seen).toHaveLength(3);
    expect(new Set(seen).size).toBe(3);
    const o = O.outcome(s)!;
    expect(o.placements.flat().sort()).toEqual(['a', 'b', 'c']);
  });

  it('handles players leaving: the odd one out fleeing ends the round; under 3 players ends the game', () => {
    let s = begin(['a', 'b', 'c', 'd']);
    s = O.removePlayer(s, s.impostor, ctx());
    expect(s.phase).toBe('reveal');
    expect(s.history[0]).toMatchObject({ fled: true });
    expect(Object.values(s.history[0].points).every((n) => n === 0)).toBe(true);
    now = s.endsAt;
    s = O.tick(s, ctx()); // next round with 3 players
    expect(s.phase).toBe('intro');
    const crewMember = s.players.find((p) => !s.left.includes(p) && p !== s.impostor)!;
    s = O.removePlayer(s, crewMember, ctx());
    expect(s.phase).toBe('done');
  });

  it('skips the clue turn of a player who leaves', () => {
    let s = begin(['a', 'b', 'c', 'd']);
    const giver = s.turnOrder[0];
    if (giver !== s.impostor) {
      s = O.removePlayer(s, giver, ctx());
      expect(s.phase).toBe('clue');
      expect(s.turnOrder[s.turn]).not.toBe(giver);
    }
  });
});
