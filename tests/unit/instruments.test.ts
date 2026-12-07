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

// I-1: the file's own <transpose> and the key named in the part name win over a loose name match.
import { detectInstrumentWithReason } from '../../src/music/instruments';
const BB = { steps: -1, semis: -2 };
const BCL = { steps: -8, semis: -14 };
const F = { steps: -4, semis: -7 };

test('a key in the name that is not the instrument key asks the user', () => {
  for (const n of ['Trumpet in C', 'C Trumpet', 'Clarinet in A', 'A Clarinet', 'Horn in D', 'Trumpet in D 1']) {
    expect(detectInstrument(n, null), n).toBeNull();
  }
  // Matching keys (and "in C" on a C instrument) are fine.
  expect(detectInstrument('Flute in C', null)?.id).toBe('flute');
  expect(detectInstrument('Bb Trumpet', null)?.id).toBe('tpt');
  expect(detectInstrument('F Horn', null)?.id).toBe('hn');
  expect(detectInstrument('Eb Alto Sax', null)?.id).toBe('asax');
  expect(detectInstrument('B♭ Clarinet 2', null)?.id).toBe('cl');
  expect(detectInstrument('Clarinet in B♭', null)?.id).toBe('cl');
  expect(detectInstrument('Piccolo in C', null)?.id).toBe('picc');
});

test('piccolo and flute patterns do not catch other instruments', () => {
  for (const n of ['Piccolo Trumpet', 'Alto Flute', 'Bass Flute', 'Piccolo Trumpet in B♭']) expect(detectInstrument(n, null), n).toBeNull();
  expect(detectInstrument('Piccolo', null)?.id).toBe('picc');
  expect(detectInstrument('Flute 1', null)?.id).toBe('flute');
  expect(detectInstrument('Fl. 2', null)?.id).toBe('flute');
});

test('B. Cl. and Bs. Cl. are bass clarinet', () => {
  expect(detectInstrument('B. Cl.', null)?.id).toBe('bcl');
  expect(detectInstrument('Bs. Cl.', null)?.id).toBe('bcl');
  expect(detectInstrument('B. Cl.', BCL)?.id).toBe('bcl');
  expect(detectInstrument('Bs. Cl.', BCL)?.id).toBe('bcl');
  expect(detectInstrument('Bb Cl.', null)?.id).toBe('cl');
});

test('with a transpose, a name match counts only if its transposition agrees', () => {
  expect(detectInstrument('Trumpet in C', { steps: 0, semis: 0 })?.id).toBe('concert');
  expect(detectInstrument('Clarinet', BCL)?.id).toBe('bcl');
  expect(detectInstrument('Horn in D', F)?.id).toBe('hn');
  expect(detectInstrument('Alto Flute', null)).toBeNull();
  expect(detectInstrument('Alto Flute', { steps: -3, semis: -5 })).toBeNull();
  expect(detectInstrument('Trumpet', BB)?.id).toBe('tpt');
  expect(detectInstrument('Cornet', BB)?.id).toBe('cornet');
});

test('detectInstrumentWithReason flags a name and transposition that disagree', () => {
  expect(detectInstrumentWithReason('Trumpet', BB)).toEqual({ instrument: detectInstrument('Trumpet', BB), mismatch: false });
  expect(detectInstrumentWithReason('Trumpet', null).mismatch).toBe(false);
  expect(detectInstrumentWithReason('Part 3', BB).mismatch).toBe(false);
  const bad = detectInstrumentWithReason('Alto Saxophone', BB);
  expect(bad.mismatch).toBe(true);
  expect(bad.instrument?.id).toBe('cl'); // the file's own transposition wins
  expect(detectInstrumentWithReason('Clarinet in A', BB).mismatch).toBe(true);
  expect(detectInstrumentWithReason('Trumpet in C', { steps: 0, semis: 0 }).mismatch).toBe(false);
});

test('piano and other keyboards are concert pitch', () => {
  for (const n of ['Piano', 'Pno.', 'Piano 1', 'Keyboard', 'Organ', 'Harpsichord', 'C Score']) {
    expect(detectInstrument(n, null)?.id, n).toBe('concert');
    expect(detectInstrument(n, { steps: 0, semis: 0 })?.id, n).toBe('concert');
  }
  const bad = detectInstrumentWithReason('Piano', BB);
  expect(bad.mismatch).toBe(true);
  expect(bad.instrument?.id).toBe('cl'); // the file's own transposition wins
});

test('keyboard percussion and concert drums are not concert pitch', () => {
  expect(detectInstrument('Keyboard Percussion', null)?.id).not.toBe('concert');
  expect(detectInstrument('Concert Bass Drum', null)?.id).not.toBe('concert');
  for (const n of ['Concert Pitch', 'C Score']) expect(detectInstrument(n, null)?.id, n).toBe('concert');
});

test('mallet instruments named with "keyboard" are not concert pitch; keyboards and pianoforte are', () => {
  for (const n of ['Bells/Keyboard', 'Keyboard (Bells)', 'Mallet Keyboard', 'Keyboard Glockenspiel', 'Xylophone/Keyboard', 'Vibraphone (Keyboard)', 'Marimba Keyboard'])
    expect(detectInstrument(n, null)?.id, n).not.toBe('concert');
  expect(detectInstrument('Bells/Keyboard', null)?.id).toBe('bells');
  for (const n of ['Keyboards', 'Pianoforte']) expect(detectInstrument(n, null)?.id, n).toBe('concert');
});
