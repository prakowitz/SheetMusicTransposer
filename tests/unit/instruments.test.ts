import { expect, test } from 'vitest';
import { INSTRUMENTS, getInstrument, partInterval, detectInstrument } from '../../src/music/instruments';

test('trumpet to alto is up a perfect 5th', () => expect(partInterval(getInstrument('tpt'), getInstrument('asax'), 0)).toEqual({ steps: 4, semis: 7 }));
test('octave shift', () => expect(partInterval(getInstrument('tpt'), getInstrument('tuba'), -1)).toEqual({ steps: -8, semis: -14 }));
test('detect by name', () => {
  expect(detectInstrument('Trumpet in B♭ 1', null)?.id).toBe('tpt');
  expect(detectInstrument('Bass Clarinet', null)?.id).toBe('bcl');
  expect(detectInstrument('Bari Sax', null)?.id).toBe('bsax');
  expect(detectInstrument('Horn in F', null)?.id).toBe('hn');
  expect(detectInstrument('Alto Saxophone', null)?.id).toBe('asax');
});
test('detect abbreviations', () => {
  const ids: [string, string][] = [
    ['Tpt 2', 'tpt'], ['Bb Cl.', 'cl'], ['A. Sax', 'asax'], ['T. Sax', 'tsax'], ['Bari Sax', 'bsax'],
    ['Hn', 'hn'], ['Tbn', 'tbn'], ['Euph', 'euph'], ['Baritone', 'euph'], ['Baritone Saxophone', 'bsax'],
    ['Picc', 'picc'], ['Fl.', 'flute'], ['Ob.', 'oboe'], ['Bsn', 'bsn'], ['Glock', 'bells'], ['Bells', 'bells'],
    ['Xylo', 'xylo'], ['Alto Clarinet', 'acl'], ['E-flat Clarinet', 'ebcl'], ['Cornet', 'cornet'], ['Flugelhorn', 'flug'],
  ];
  for (const [n, id] of ids) expect(detectInstrument(n, null)?.id, n).toBe(id);
});
test('detect by transpose when name is unknown', () => expect(detectInstrument('Part 3', { steps: -5, semis: -9 })?.id).toBe('asax'));
test('unknown', () => expect(detectInstrument('Part 3', null)).toBeNull());
test('getInstrument throws on unknown id', () => expect(() => getInstrument('nope')).toThrow());
test('every instrument has a unique id and sane range', () => {
  expect(new Set(INSTRUMENTS.map(i => i.id)).size).toBe(INSTRUMENTS.length);
  expect(INSTRUMENTS.length).toBe(30);
  for (const i of INSTRUMENTS) if (i.range) expect(i.range.low).toBeLessThan(i.range.high);
});

test('horn-name disambiguation', () => {
  expect(detectInstrument('Baritone Horn', null)?.id).toBe('euph');
  expect(detectInstrument('Tenor Horn', null)?.id).toBe('ebhn');
  expect(detectInstrument('English Horn', null)).toBeNull();
  expect(detectInstrument('Horn in E♭', null)?.id).toBe('ebhn');
});
test('more name detection', () => {
  expect(detectInstrument('Clarinet in E♭', null)?.id).toBe('ebcl');
  expect(detectInstrument('Clarinet in Eb', null)?.id).toBe('ebcl');
  expect(detectInstrument('Contrabass Clarinet', null)?.id).toBe('cbcl');
  expect(detectInstrument('Contra-Alto Clarinet', null)?.id).toBe('cacl');
});
test('added rows have exact transposes', () => {
  const want: Record<string, [number, number]> = {
    acl: [-5, -9], cacl: [-12, -21], cbcl: [-15, -26], cornet: [-1, -2], flug: [-1, -2],
    mello: [-4, -7], ebhn: [-5, -9], timp: [0, 0], marimba: [0, 0],
  };
  for (const [id, [steps, semis]] of Object.entries(want)) expect(getInstrument(id).transpose, id).toEqual({ steps, semis });
});
