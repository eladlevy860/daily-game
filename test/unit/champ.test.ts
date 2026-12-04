import { describe, expect, it } from 'vitest';
import { compareChampions, type Champion } from '../../shared/games/champ/logic';
import { CHAMPIONS, champServer } from '../../worker/games/champ/server';
import roster from '../../shared/games/champ/roster.json';
import { mulberry32 } from '../../shared/rng';

const C = { now: 0 };
const by = (id: string) => CHAMPIONS.find((c) => c.id === id)!;

describe('champion data', () => {
  it('has a complete, consistent roster', () => {
    expect(CHAMPIONS.length).toBeGreaterThan(160);
    expect(roster.champions.map((c) => c.id)).toEqual(CHAMPIONS.map((c) => c.id));
    for (const c of CHAMPIONS) {
      expect(c.gender, c.id).toMatch(/^(Male|Female|Other)$/);
      expect(c.positions.length, c.id).toBeGreaterThan(0);
      expect(c.species.length, c.id).toBeGreaterThan(0);
      expect(c.regions.length, c.id).toBeGreaterThan(0);
      expect(c.range, c.id).toMatch(/^(Melee|Ranged)$/);
      expect(c.resource, c.id).toBeTruthy();
      expect(c.year, c.id).toBeGreaterThanOrEqual(2009);
    }
  });
  it('the public roster carries only names and ids', () => {
    expect(Object.keys(roster.champions[0]).sort()).toEqual(['id', 'name']);
  });
});

describe('champion comparison', () => {
  const base: Champion = { id: 'a', name: 'A', gender: 'Male', positions: ['Top', 'Middle'], species: ['Human'], resource: 'Mana', range: 'Melee', regions: ['Demacia'], year: 2015 };
  it('marks exact, partial and wrong', () => {
    const g: Champion = { ...base, id: 'b', positions: ['Top'], species: ['Yordle'], regions: ['Demacia'], year: 2012 };
    const f = compareChampions(g, base);
    expect(f.verdicts).toEqual({ gender: 'correct', positions: 'partial', species: 'wrong', resource: 'correct', range: 'correct', regions: 'correct', year: 'wrong' });
    expect(f.year).toBe('higher');
    expect(compareChampions({ ...g, year: 2020 }, base).year).toBe('lower');
    expect(compareChampions(base, base).year).toBeNull();
  });
  it('a superset is partial, not exact', () => {
    expect(compareChampions({ ...base, regions: ['Demacia', 'Noxus'] }, base).verdicts.regions).toBe('partial');
  });
});

describe('champion-dle server', () => {
  it('daily pick is deterministic per day and differs across days', () => {
    const a = champServer.generateDaily({ secret: 's', day: '2026-12-04' });
    expect(champServer.generateDaily({ secret: 's', day: '2026-12-04' })).toEqual(a);
    const days = Array.from({ length: 30 }, (_, i) => champServer.generateDaily({ secret: 's', day: `2026-11-${String(i + 1).padStart(2, '0')}` }).answer);
    expect(new Set(days).size).toBe(30); // walks a permutation: no repeats
    expect(champServer.generateSolo(mulberry32(1)).answer).toBeTruthy();
  });

  it('hides the answer and names until done, then ranks by guesses', () => {
    const p = { answer: 'Jinx' };
    let s = champServer.initState(p);
    for (const g of ['Garen', 'Lux']) {
      const r = champServer.move(p, s, { guess: g }, C);
      if ('error' in r) throw new Error(r.error);
      s = r.state;
    }
    expect(champServer.move(p, s, { guess: 'Lux' }, C)).toEqual({ error: 'Already guessed' });
    expect(champServer.move(p, s, { guess: 'Nobody' }, C)).toEqual({ error: 'Pick a champion from the list' });
    const v = champServer.view(p, s, C);
    expect(v.done).toBe(false);
    expect(v.answer).toBeUndefined();
    expect(JSON.stringify(v)).not.toContain('Jinx');
    const prog = champServer.progress!(s);
    expect(JSON.stringify(prog)).not.toMatch(/Garen|Lux|Jinx/);
    expect((prog as { rows: unknown[] }).rows).toHaveLength(2);

    const r = champServer.move(p, s, { guess: 'Jinx' }, C);
    if ('error' in r) throw new Error(r.error);
    expect(champServer.view(p, r.state, C)).toMatchObject({ done: true, solved: true, answer: { id: 'Jinx' } });
    expect(champServer.result(p, r.state)).toMatchObject({ qualified: true, sortKey: [3], display: '3 guesses' });
    const last = (champServer.progress!(r.state) as { rows: string[][] }).rows.at(-1)!;
    expect(last.every((x) => x === 'correct')).toBe(true);
  });

  it('keeps the answer from the start of the game', () => {
    const s = champServer.initState({ answer: 'Ahri' });
    const r = champServer.move({ answer: 'Garen' }, s, { guess: 'Ahri' }, C);
    if ('error' in r) throw new Error(r.error);
    expect(champServer.isDone(r.state)).toBe(true);
  });

  it('compares real champions sensibly', () => {
    expect(compareChampions(by('Garen'), by('Lux')).verdicts.regions).toBe('correct');
  });
});
