import { describe, expect, it } from 'vitest';
import { answerKey, buildIndex, editDistance, findAnswer, normalize, sameAnswer } from '../../shared/fuzzy';

describe('fuzzy answers', () => {
  it('normalizes case, accents, punctuation and articles', () => {
    expect(normalize('  The Café-Crème! ')).toBe('cafe creme');
    expect(normalize('R&B')).toBe('r and b');
    expect(answerKey('Ice creams')).toBe(answerKey('ice-cream'));
    expect(answerKey('Cherries')).toBe('cherry');
    expect(answerKey('boxes')).toBe('box');
  });

  it('computes edit distance with transpositions', () => {
    expect(editDistance('banana', 'banana')).toBe(0);
    expect(editDistance('banana', 'bannaa')).toBe(1);
    expect(editDistance('kitten', 'sitting')).toBe(3);
    expect(editDistance('abc', 'xyz', 1)).toBe(2);
  });

  it('matches aliases, plurals and small typos but not different words', () => {
    const idx = buildIndex(['usa|united states|america', 'strawberry', 'kiwi|kiwifruit', 'pear', 'peach']);
    expect(findAnswer('United States', idx)).toBe(0);
    expect(findAnswer('strawbery', idx)).toBe(1);
    expect(findAnswer('Strawberries', idx)).toBe(1);
    expect(findAnswer('kiwis', idx)).toBe(2);
    expect(findAnswer('pear', idx)).toBe(3);
    expect(findAnswer('bear', idx)).toBe(-1); // short words need exact matches
    expect(findAnswer('peaches', idx)).toBe(4);
    expect(findAnswer('mango', idx)).toBe(-1);
  });

  it('detects repeats between typed answers', () => {
    expect(sameAnswer('Bananas', 'banana')).toBe(true);
    expect(sameAnswer('pineaple', 'pineapple')).toBe(true);
    expect(sameAnswer('cat', 'car')).toBe(false);
    expect(sameAnswer('lime', 'lemon')).toBe(false);
  });
});
