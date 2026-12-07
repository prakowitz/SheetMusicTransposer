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
const item = (measure: string, high = true) => ({ measure, name: 'X', high });
const many = (ms: string[], high = true) => ms.map(m => item(m, high));
const sax = () => I('asax');

test('summary first sentence and measures', () => {
  expect(summarizeRange([item('12'), item('31')], sax(), 100)).toBe('2 of 100 notes are above the usual E♭ Alto Sax range (about). Measures 12, 31.');
});
test('summary variants', () => {
  expect(summarizeRange([], sax(), 50)).toBe('');
  expect(summarizeRange([item('3', false)], sax(), 50)).toBe('1 of 50 notes is below the usual E♭ Alto Sax range (about). Measure 3.');
  expect(summarizeRange([item('3', false), item('7'), item('12'), item('12')], sax(), 100))
    .toBe('4 of 100 notes are outside the usual E♭ Alto Sax range (about). Measures 3, 7, 12.');
});
test('summary joins runs with an en dash', () => {
  const ms = ['1','2','3','4','5','6','7','8','9','10','12','31','32','33'];
  expect(summarizeRange(many(ms), sax(), 1000)).toContain('Measures 1–10, 12, 31–33.');
});
test('summary caps at 6 groups and counts measures', () => {
  const range = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, i) => String(a + i));
  const ms = [...range(1, 10), ...range(12, 55), ...range(57, 58), ...range(60, 66), '68', ...range(70, 75), '77', ...range(79, 86)];
  // 8 groups: first six shown; remaining 1 + 8 = 9 measures
  expect(summarizeRange(many(ms), sax(), 100000)).toContain('Measures 1–10, 12–55, 57–58, 60–66, 68, 70–75 and 9 more.');
});
test('exactly 6 groups shows all', () => {
  expect(summarizeRange(many(['1','3','5','7','9','11']), sax(), 1000)).toContain('Measures 1, 3, 5, 7, 9, 11.');
});
test('non-numeric measure numbers stand alone', () => {
  expect(summarizeRange(many(['1','2','X1','3']), sax(), 1000)).toContain('Measures 1–2, X1, 3.');
});
test('quarter rule', () => {
  const extra = 'This part goes far outside the usual E♭ Alto Sax range. Try another octave, or choose a different instrument.';
  expect(summarizeRange(many(['1','2','3','4','5']), sax(), 20)).not.toContain('far outside'); // exactly 25%
  expect(summarizeRange(many(['1','2','3','4','5']), sax(), 19)).toContain(extra);
});
test('the far-outside hint mentions the staff only when there is a Staff choice', () => {
  expect(summarizeRange(many(['1','2','3','4','5']), sax(), 19, true))
    .toContain('This part goes far outside the usual E♭ Alto Sax range. Try another octave or staff, or choose a different instrument.');
});

test('markOutOfRange colours only out-of-range notes, on a copy', async () => {
  const { markOutOfRange, RANGE_COLOR } = await import('../../src/musicxml/range');
  const d = alto(await load('trumpet-ode.musicxml'));
  const before = new XMLSerializer().serializeToString(d);
  const tuba = markOutOfRange(d, I('tuba')); // a trumpet tune written for alto sits far above the tuba
  expect(new XMLSerializer().serializeToString(d)).toBe(before);
  const pitched = Array.from(tuba.querySelectorAll('note')).filter(n => n.querySelector('pitch'));
  const coloured = pitched.filter(n => n.getAttribute('color') === RANGE_COLOR);
  expect(RANGE_COLOR).toBe('#C4122F');
  expect(coloured.length).toBe(outOfRange(d, I('tuba')).length);
  expect(coloured.length).toBeGreaterThan(0);
  expect(markOutOfRange(d, I('asax')).querySelector('note[color]')).toBeNull();
  expect(tuba.querySelector('note:not(:has(pitch))[color]')).toBeNull();
});
