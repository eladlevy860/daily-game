import { describe, expect, it } from 'vitest';
import { scoreGuess, shareText } from '../../shared/games/wordle/logic';
import { wordleServer } from '../../worker/games/wordle/server';
import answers from '../../worker/games/wordle/data/answers.json';
import guesses from '../../shared/games/wordle/guesses.json';

const C = { now: 0 };

describe('wordle feedback', () => {
  it('colours exact, present and absent letters', () => {
    expect(scoreGuess('crane', 'crate')).toEqual(['correct', 'correct', 'correct', 'absent', 'correct']);
    expect(scoreGuess('trace', 'crate')).toEqual(['present', 'correct', 'correct', 'present', 'correct']);
  });

  it('handles duplicate letters like the real game', () => {
    // only one E in answer: first E present, second absent
    expect(scoreGuess('geese', 'those')).toEqual(['absent', 'absent', 'absent', 'correct', 'correct']);
    expect(scoreGuess('eerie', 'lever')).toEqual(['present', 'correct', 'present', 'absent', 'absent']);
    expect(scoreGuess('speed', 'abide')).toEqual(['absent', 'absent', 'present', 'absent', 'present']);
  });

  it('every answer is a valid guess', () => {
    const g = new Set(guesses as string[]);
    expect((answers as string[]).every((a) => g.has(a))).toBe(true);
    expect((answers as string[]).length).toBeGreaterThan(1000);
  });

  it('server hides the answer until the game is over', () => {
    const p = { answer: 'crate' };
    let s = wordleServer.initState(p);
    const r1 = wordleServer.move(p, s, { guess: 'adieu' }, C);
    if ('error' in r1) throw new Error(r1.error);
    s = r1.state;
    expect(wordleServer.view(p, s, C).answer).toBeUndefined();
    expect(JSON.stringify(wordleServer.view(p, s, C))).not.toContain('crate');
    expect(wordleServer.move(p, s, { guess: 'zzzzz' }, C)).toEqual({ error: 'Not in word list' });
    const r2 = wordleServer.move(p, s, { guess: 'crate' }, C);
    if ('error' in r2) throw new Error(r2.error);
    const v = wordleServer.view(p, r2.state, C);
    expect(v).toMatchObject({ done: true, solved: true, answer: 'crate' });
    expect(wordleServer.result(p, r2.state)).toMatchObject({ qualified: true, sortKey: [2], display: '2/6' });
  });

  it('builds a Discord share string', () => {
    const t = shareText({ day: '2026-12-04', feedback: [scoreGuess('adieu', 'crate'), scoreGuess('crate', 'crate')], solved: true, seconds: 75 });
    expect(t).toBe('Wordle 2026-12-04 2/6 ⏱️1:15\n🟨⬛⬛🟨⬛\n🟩🟩🟩🟩🟩');
  });
});
