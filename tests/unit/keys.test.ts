import { expect, test } from 'vitest';
import { planForKey, keyName } from '../../src/music/keys';

test('concert E to alto sax respells C# major to Db major', () => {
  expect(planForKey({ steps: 5, semis: 9 }, 4)).toEqual({ interval: { steps: 6, semis: 9 }, fifths: -5, respelled: true });
});
test('trumpet C major to alto G major, no respell', () =>
  expect(planForKey({ steps: 4, semis: 7 }, 0)).toEqual({ interval: { steps: 4, semis: 7 }, fifths: 1, respelled: false }));
test('6 flats stays', () => expect(planForKey({ steps: 0, semis: 0 }, -6).fifths).toBe(-6));
test('respells downward past six flats', () => {
  const r = planForKey({ steps: 0, semis: 0 }, -7);
  expect(r).toEqual({ interval: { steps: -1, semis: 0 }, fifths: 5, respelled: true });
});
test('keyName', () => {
  expect(keyName(-2)).toBe('B♭ major');
  expect(keyName(-2, 'minor')).toBe('G minor');
  expect(keyName(6)).toBe('F♯ major');
});
test('keyName past seven sharps or flats (theoretical keys)', () => {
  expect(keyName(9)).toBe('D♯ major');
  expect(keyName(-8)).toBe('F♭ major');
  expect(keyName(14)).toBe('C𝄪 major');
  expect(keyName(7)).toBe('C♯ major');
  expect(keyName(-7)).toBe('C♭ major');
  expect(keyName(9, 'minor')).toBe('B♯ minor');
});
