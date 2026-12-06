import { test, expect } from 'vitest';
import { load, I, alto } from './helpers';
import { outOfRange, bestOctaveShift, summarizeRange } from '../../src/musicxml/range';

test('trumpet ode fits alto', async () => expect(outOfRange(alto(await load('trumpet-ode.musicxml')), I('asax'))).toEqual([]));
test('trumpet ode for tuba needs octaves down', async () => expect(bestOctaveShift(await load('trumpet-ode.musicxml'), I('tpt'), I('tuba'))).toBeLessThan(0));
test('no range means no complaints and shift 0', async () => {
  const d = await load('trumpet-ode.musicxml');
  expect(outOfRange(d, I('concert'))).toEqual([]);
  expect(bestOctaveShift(d, I('tpt'), I('concert'))).toBe(0);
});
test('summary names measures', () => expect(summarizeRange([{ measure: '12', name: 'G6', high: true }, { measure: '31', name: 'A6', high: true }], I('asax'))).toBe('2 notes are above the usual E♭ Alto Sax range (about), in measures 12 and 31.'));
test('summary variants', () => {
  expect(summarizeRange([], I('asax'))).toBe('');
  expect(summarizeRange([{ measure: '3', name: 'C2', high: false }], I('asax'))).toBe('1 note is below the usual E♭ Alto Sax range (about), in measure 3.');
  expect(summarizeRange([{ measure: '3', name: 'C2', high: false }, { measure: '7', name: 'C8', high: true }, { measure: '12', name: 'C8', high: true }, { measure: '12', name: 'D8', high: true }], I('asax')))
    .toBe('4 notes are outside the usual E♭ Alto Sax range (about), in measures 3, 7 and 12.');
});
