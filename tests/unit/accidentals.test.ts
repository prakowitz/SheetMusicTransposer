import { test, expect } from 'vitest';
import { transposePart } from '../../src/musicxml/transpose';
import { respellAccidentals } from '../../src/musicxml/accidentals';
import { load, I, alto, accidentalsInMeasure, cautionaryInMeasure, notesInMeasure } from './helpers';

const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

test('fixture pitches after trumpet → alto (up a perfect 5th, G major)', async () => {
  const d = alto(await load('accidentals.musicxml'));
  expect(notesInMeasure(d, '1')).toEqual(['G♯5', 'G5']);
  expect(notesInMeasure(d, '3')).toEqual(['C♯5', 'C♯5']);
  expect(notesInMeasure(d, '4')).toEqual(['G5']);
  expect(notesInMeasure(d, '5')).toEqual(['B♯4']);
});

test('chord notes on one staff share state', async () =>
  expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '1')).toEqual(['sharp', 'natural'])); // G♯5 then G5 in G major

test('tie across barline: no repeat, next untied note still marked', async () =>
  expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '3')).toEqual([null, 'sharp']));

test('note tied from the previous bar keeps its sharp there', async () =>
  expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '2')).toEqual(['sharp']));

test('cautionary kept with new value', async () =>
  expect(cautionaryInMeasure(alto(await load('accidentals.musicxml')), '4')).toEqual(['natural']));

test('E♯4 becomes B♯4 with a sharp', async () =>
  expect(accidentalsInMeasure(alto(await load('accidentals.musicxml')), '5')).toContain('sharp')); // E♯4 → B♯4 in G major

test('key signature notes get no accidental', async () =>
  expect(accidentalsInMeasure(alto(await load('trumpet-ode.musicxml')), '1').every(a => a === null)).toBe(true));

test('accidental element placed after type/dot and before stem', async () => {
  const d = alto(await load('accidentals.musicxml'));
  const accs = Array.from(d.querySelectorAll('note > accidental'));
  expect(accs.length).toBeGreaterThan(0);
  for (const a of accs) {
    const after: string[] = [];
    for (let s = a.nextElementSibling; s; s = s.nextElementSibling) after.push(s.nodeName);
    expect(after).not.toContain('type');
    expect(after).not.toContain('dot');
    const before: string[] = [];
    for (let s = a.previousElementSibling; s; s = s.previousElementSibling) before.push(s.nodeName);
    expect(before).not.toContain('stem');
  }
});

// Inline scores for respellAccidentals on its own.
const score = (attrs: string, body: string) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>X</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions>${attrs}</attributes>${body}</measure></part>
</score-partwise>`);
const note = (step: string, alter: number, oct: number, extra = '', inner = '') =>
  `<note>${inner}<pitch><step>${step}</step>${alter ? `<alter>${alter}</alter>` : ''}<octave>${oct}</octave></pitch><duration>1</duration><voice>1</voice><type>quarter</type>${extra}</note>`;
const accs = (d: Document) => accidentalsInMeasure(d, '1');

test('a mid-measure key change is read where it happens', () => {
  const d = score('<key><fifths>0</fifths></key>',
    note('F', 1, 4) + '<attributes><key><fifths>1</fifths></key></attributes>' + note('F', 1, 5) + note('B', -1, 4));
  respellAccidentals(d);
  expect(accs(d)).toEqual(['sharp', null, 'flat']);
});

test('numbered keys apply per staff, and state is per staff', () => {
  const d = score('<staves>2</staves><key number="1"><fifths>0</fifths></key><key number="2"><fifths>-2</fifths></key>',
    note('B', -1, 4, '<staff>1</staff>') + note('B', -1, 4, '<staff>2</staff>') + note('E', 0, 3, '<staff>2</staff>') + note('B', -1, 4, '<staff>1</staff>'));
  respellAccidentals(d);
  expect(accs(d)).toEqual(['flat', null, 'natural', null]);
});

test('grace and chord notes count, double accidentals spelled out', () => {
  const d = score('<key><fifths>0</fifths></key>',
    note('D', 2, 5, '', '<grace/>') + note('D', 0, 5) + note('F', 0, 5, '', '<chord/>') + note('B', -2, 4) + note('B', -2, 4));
  respellAccidentals(d);
  expect(accs(d)).toEqual(['double-sharp', 'natural', null, 'flat-flat', null]);
});

test('a necessary accidental drops cautionary parentheses', () => {
  const d = score('<key><fifths>0</fifths></key>', note('F', 1, 4, '<accidental parentheses="yes">natural</accidental>'));
  respellAccidentals(d);
  expect(accs(d)).toEqual(['sharp']);
  expect(cautionaryInMeasure(d, '1')).toEqual([]);
});

test('a stale accidental is removed', () => {
  const d = score('<key><fifths>1</fifths></key>', note('F', 1, 4, '<accidental>sharp</accidental>'));
  respellAccidentals(d);
  expect(accs(d)).toEqual([null]);
});

test('non-traditional key is read from key-step/key-alter', () => {
  const d = score('<key><key-step>F</key-step><key-alter>1</key-alter></key>', note('F', 1, 4) + note('C', 1, 4));
  respellAccidentals(d);
  expect(accs(d)).toEqual([null, 'sharp']);
});

test('quarter-tone alters get quarter-tone accidentals', () => {
  const d = score('<key><fifths>0</fifths></key>', note('C', 0.5, 5) + note('D', -0.5, 5));
  respellAccidentals(d);
  expect(accs(d)).toEqual(['quarter-sharp', 'quarter-flat']);
});

test('state resets at the barline', async () => {
  const r = transposePart(await load('accidentals.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: 0 });
  expect(accidentalsInMeasure(r.doc, '4')).toEqual(['natural']); // cautionary only, G is in G major
});

// Two-bar inline score: bar 1 and bar 2 bodies.
const twoBars = (attrs: string, b1: string, b2: string) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>X</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions>${attrs}</attributes>${b1}</measure><measure number="2">${b2}</measure></part>
</score-partwise>`);
const tieStart = '<tie type="start"/>';
const tieStop = '<tie type="stop"/>';
const tieInNote = (step: string, alter: number, oct: number, stop: string) =>
  note(step, alter, oct).replace('<duration>1</duration>', `<duration>1</duration>${stop}`);

test('a natural after a tied-over sharp is kept (as a courtesy) and then remembered', () => {
  const d = twoBars('<key><fifths>0</fifths></key>',
    note('F', 1, 4).replace('<duration>1</duration>', `<duration>1</duration>${tieStart}`),
    tieInNote('F', 1, 4, tieStop) + note('F', 0, 4) + note('F', 0, 4));
  respellAccidentals(d);
  expect(accidentalsInMeasure(d, '2')).toEqual([null, 'natural', null]);
  expect(cautionaryInMeasure(d, '2')).toEqual(['natural']);
});

test('a later note with a non-key alter after a tie-in still gets a full accidental', () => {
  const d = twoBars('<key><fifths>0</fifths></key>',
    note('F', 1, 4).replace('<duration>1</duration>', `<duration>1</duration>${tieStart}`),
    tieInNote('F', 1, 4, tieStop) + note('F', -1, 4));
  respellAccidentals(d);
  expect(accidentalsInMeasure(d, '2')).toEqual([null, 'flat']);
  expect(cautionaryInMeasure(d, '2')).toEqual([]);
});

test('<notations><tied type="stop"/> alone counts as a tie-in', () => {
  const d = twoBars('<key><fifths>0</fifths></key>',
    note('F', 1, 4, '<notations><tied type="start"/></notations>'),
    note('F', 1, 4, '<accidental>sharp</accidental><notations><tied type="stop"/></notations>') + note('F', 1, 4));
  respellAccidentals(d);
  expect(accidentalsInMeasure(d, '2')).toEqual([null, 'sharp']);
});

test('a source natural after last bar\'s sharp is kept as cautionary', () => {
  const d = twoBars('<key><fifths>0</fifths></key>', note('F', 1, 4), note('F', 0, 4, '<accidental>natural</accidental>'));
  respellAccidentals(d);
  expect(accidentalsInMeasure(d, '2')).toEqual(['natural']);
  expect(cautionaryInMeasure(d, '2')).toEqual(['natural']);
});

test('a source natural with nothing to cancel in the previous bar is removed', () => {
  const d = twoBars('<key><fifths>0</fifths></key>', note('G', 1, 4), note('F', 0, 4, '<accidental>natural</accidental>'));
  respellAccidentals(d);
  expect(accidentalsInMeasure(d, '2')).toEqual([null]);
});
