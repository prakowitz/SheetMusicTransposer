import { expect, test } from 'vitest';
import { keyChart, keyChartColumns, CONCERT_KEYS } from '../../src/pages/keychart';
import { INSTRUMENTS } from '../../src/music/instruments';

type Row = ReturnType<typeof keyChart>[number];
const cell = (r: Row, id: string) => r.cells.find(c => c.id === id)!.key;
const FIFTHS: Record<string, number> = {};
for (let f = -7; f <= 7; f++) FIFTHS[['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'][f + 7] + ' major'] = f;

test('concert B♭ row', () => {
  const r = keyChart().find(r => r.concert === 'B♭ major')!;
  expect(cell(r, 'tpt')).toBe('C major');
  expect(cell(r, 'asax')).toBe('G major');
  expect(cell(r, 'hn')).toBe('F major');
});
test('concert E row respells alto', () => expect(cell(keyChart().find(r => r.concert === 'E major')!, 'asax')).toBe('D♭ major'));
test('12 rows, no key past 6', () => {
  const c = keyChart();
  expect(c).toHaveLength(12);
  for (const r of c) for (const x of r.cells) expect(Math.abs(FIFTHS[x.key])).toBeLessThanOrEqual(6);
});
test('rows in the chart order, one cell per instrument', () => {
  const c = keyChart();
  expect(c.map(r => r.concert)).toEqual(['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'].map(k => k + ' major'));
  expect(CONCERT_KEYS).toHaveLength(12);
  for (const r of c) expect(r.cells.map(x => x.id)).toEqual(INSTRUMENTS.filter(i => i.id !== 'concert').map(i => i.id));
});
test('concert-pitch instruments read the concert key', () => {
  for (const r of keyChart()) { expect(cell(r, 'flute')).toBe(r.concert); expect(cell(r, 'tuba')).toBe(r.concert); }
});
test('columns group instruments that read the same keys', () => {
  const cols = keyChartColumns();
  expect(cols.map(c => c.ids.length).reduce((a, b) => a + b)).toBe(INSTRUMENTS.length - 1);
  const bb = cols.find(c => c.ids.includes('tpt'))!;
  expect(bb.ids).toEqual(expect.arrayContaining(['cl', 'tsax', 'bcl', 'cornet', 'ssax', 'btc']));
  expect(bb.keys).toHaveLength(12);
  expect(bb.keys[10]).toBe('C major');
  expect(cols.find(c => c.ids.includes('asax'))!.ids).toEqual(expect.arrayContaining(['bsax', 'acl', 'ebhn', 'ebcl']));
  expect(cols.find(c => c.ids.includes('hn'))!.ids).toContain('mello');
  expect(cols.find(c => c.ids.includes('flute'))!.ids).toContain('tuba');
  expect(cols).toHaveLength(4);
});
