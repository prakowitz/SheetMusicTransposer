import { test, expect } from 'vitest';
import { transposePart, TransposeOptions } from '../../src/musicxml/transpose';
import { extractPart } from '../../src/musicxml/parts';
import { load, I, notes, keys, text, clefs, harmonyRoots, notesInMeasure } from './helpers';

const opts: TransposeOptions = { from: I('tpt'), to: I('asax'), octaveShift: 0 };
const fluteToAlto: TransposeOptions = { from: I('flute'), to: I('asax'), octaveShift: 0 };
const serialize = (d: Document) => new XMLSerializer().serializeToString(d);
const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml');

test('trumpet → alto sax: notes up a 5th, key C → G, transpose element updated', async () => {
  const r = transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: 0 });
  expect(notes(r.doc).slice(0, 4)).toEqual(['B4', 'B4', 'C5', 'D5']);
  expect(keys(r.doc)).toEqual([1]);
  expect(text(r.doc, 'transpose diatonic')).toBe('-5');
  expect(text(r.doc, 'transpose chromatic')).toBe('-9');
  expect(r.doc.querySelector('transpose octave-change')).toBeNull();
  expect(text(r.doc, 'part-name')).toBe('E♭ Alto Sax (from Trumpet in B♭)');
  expect(r.respelledKeys).toEqual([]);
  expect(r.warnings).toEqual([]);
});

test('input is not mutated', async () => {
  const d = await load('trumpet-ode.musicxml');
  const before = serialize(d);
  const r = transposePart(d, opts);
  expect(serialize(d)).toBe(before);
  expect(r.doc).not.toBe(d);
});

test('mid-piece key change respells only that section', async () => {
  const r = transposePart(await load('key-change.musicxml'), { from: I('flute'), to: I('asax'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([0, -5]); // C major, then D♭ major (not C♯)
  expect(r.respelledKeys).toEqual([{ measure: '5', written: 'C♯ major', shown: 'D♭ major' }]);
  expect(notesInMeasure(r.doc, '6')).toContain('F5'); // G♯4 concert → E♯5, respelled F5 in D♭ major
  expect(notesInMeasure(r.doc, '1')).toEqual(['C5', 'E5', 'F5', 'A5']); // E♭ section: up a major 6th
  expect(notesInMeasure(r.doc, '5')).toEqual(['D♭5', 'E♭5', 'F5', 'G♭5']); // E F♯ G♯ A in D♭ spelling
  expect(r.doc.querySelector('measure[number="5"] key cancel')!.textContent).toBe('0'); // cancels the previous written key
});

test('chord symbols move', async () => {
  const r = transposePart(await load('key-change.musicxml'), fluteToAlto);
  expect(harmonyRoots(r.doc)[0]).toBe('C'); // concert E♭ → C
  expect(harmonyRoots(r.doc)[1]).toBe('F'); // concert A♭ → F
  expect(text(r.doc, 'harmony bass bass-step')).toBe('A'); // A♭/C → F/A
  expect(r.doc.querySelector('harmony bass bass-alter')).toBeNull();
  expect(r.doc.querySelector('harmony root root-alter')).toBeNull();
});

test('clef replaced when families differ, kept when same', async () => {
  const tp = await load('trombone-tenor.musicxml');
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('btc'), octaveShift: 0 }).doc)).toEqual(['G2', 'G2']);
  expect(clefs(transposePart(tp, { from: I('tbn'), to: I('euph'), octaveShift: 0 }).doc)).toEqual(['F4', 'C4']);
});

test('octave shift', async () => {
  expect(notes(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('asax'), octaveShift: -1 }).doc)[0]).toBe('B3');
});

test('unpitched and rests untouched', async () => {
  const perc = extractPart(await load('band-score.musicxml'), 'P4');
  const r = transposePart(perc, { from: I('flute'), to: I('tbn'), octaveShift: 0 });
  const steps = Array.from(r.doc.querySelectorAll('unpitched')).map(u => u.textContent!.replace(/\s/g, ''));
  expect(steps).toEqual(['E4', 'E4', 'E4']);
  expect(clefs(r.doc)).toEqual(['percussion2']); // a percussion clef is never turned into a pitched clef

  const tb = transposePart(await load('trombone-tenor.musicxml'), { from: I('tbn'), to: I('btc'), octaveShift: 0 });
  const rest = tb.doc.querySelector('rest')!;
  expect(rest.querySelector('display-step')!.textContent).toBe('D');
  expect(rest.querySelector('display-octave')!.textContent).toBe('4');
});

test('concert target removes transpose', async () => {
  expect(transposePart(await load('trumpet-ode.musicxml'), { from: I('tpt'), to: I('flute'), octaveShift: 0 }).doc.querySelector('transpose')).toBeNull();
});

test('transpose is inserted after the clef when the source had none', async () => {
  const r = transposePart(await load('key-change.musicxml'), fluteToAlto);
  const attrs = r.doc.querySelector('attributes')!;
  expect(Array.from(attrs.children).map(c => c.nodeName)).toEqual(['divisions', 'key', 'time', 'clef', 'transpose']);
  expect(r.doc.querySelectorAll('transpose').length).toBe(1);
});

test('transpose for a target an octave or more off uses octave-change', async () => {
  const r = transposePart(await load('key-change.musicxml'), { from: I('flute'), to: I('tsax'), octaveShift: 0 });
  expect(text(r.doc, 'transpose diatonic')).toBe('-1');
  expect(text(r.doc, 'transpose chromatic')).toBe('-2');
  expect(text(r.doc, 'transpose octave-change')).toBe('-1');
  expect(notesInMeasure(r.doc, '1')[0]).toBe('F5'); // concert E♭4 up a 9th
});

const inline = (attrs: string, body: string) => parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Flute</part-name></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions>${attrs}<clef><sign>G</sign><line>2</line></clef></attributes>${body}</measure></part>
</score-partwise>`);
const n = (step: string, oct: number, extra = '') => `<note><pitch><step>${step}</step><octave>${oct}</octave></pitch><duration>4</duration>${extra}</note>`;

test('non-traditional key warns and is left as written', async () => {
  const d = inline('<key><key-step>B</key-step><key-alter>-1</key-alter><key-step>E</key-step><key-alter>-1</key-alter><key-step>F</key-step><key-alter>1</key-alter></key>', n('C', 5));
  const r = transposePart(d, opts);
  expect(r.warnings[0]).toMatch(/Measure 1: unusual key signature/);
  expect(r.warnings).toEqual(['Measure 1: unusual key signature left as written — check this part.']);
  expect(Array.from(r.doc.querySelectorAll('key-step')).map(k => k.textContent)).toEqual(['B', 'E', 'F']);
  expect(notes(r.doc)).toEqual(['G5']); // last valid plan (from fifths 0): up a perfect 5th
});

test('a numbered key applies to its staff only', async () => {
  const d = inline('<staves>2</staves><key number="1"><fifths>0</fifths></key><key number="2"><fifths>4</fifths></key>',
    n('C', 5, '<staff>1</staff>') + '<backup><duration>4</duration></backup>' + n('E', 4, '<staff>2</staff>'));
  const r = transposePart(d, { from: I('flute'), to: I('asax'), octaveShift: 0 });
  expect(keys(r.doc)).toEqual([3, -5]);
  expect(notes(r.doc)).toEqual(['A5', 'D♭5']);
  expect(r.respelledKeys).toEqual([{ measure: '1', written: 'C♯ major', shown: 'D♭ major' }]);
});

test('minor mode is named as minor', async () => {
  const d = inline('<key><fifths>4</fifths><mode>minor</mode></key>', n('E', 4));
  const r = transposePart(d, fluteToAlto);
  expect(r.respelledKeys).toEqual([{ measure: '1', written: 'A♯ minor', shown: 'B♭ minor' }]);
});

test('part abbreviation and instrument name come from the target', async () => {
  const d = parse(`<score-partwise version="4.0">
  <part-list><score-part id="P1"><part-name>Trumpet in B♭</part-name><part-abbreviation>Tpt.</part-abbreviation>
    <part-abbreviation-display><display-text>Tpt.</display-text></part-abbreviation-display>
    <score-instrument id="P1-I1"><instrument-name>Trumpet in B♭</instrument-name></score-instrument></score-part></part-list>
  <part id="P1"><measure number="1"><attributes><divisions>1</divisions><key><fifths>0</fifths></key></attributes>${n('C', 5)}</measure></part>
</score-partwise>`);
  const r = transposePart(d, opts);
  expect(text(r.doc, 'part-abbreviation')).toBe('E♭ Alto Sax');
  expect(r.doc.querySelector('part-abbreviation-display')).toBeNull();
  expect(text(r.doc, 'score-instrument instrument-name')).toBe('E♭ Alto Sax');
  expect(serialize(r.doc)).not.toContain('Tpt.');
});

test('a quarter-tone note never throws: transposed where possible, with a warning', async () => {
  // B three-quarter-sharp up a perfect 5th is F with alter 2.5, which no accidental can show.
  const d = inline('<key><fifths>0</fifths></key>',
    '<note><pitch><step>B</step><alter>1.5</alter><octave>4</octave></pitch><duration>4</duration></note>' + n('C', 5));
  let r!: ReturnType<typeof transposePart>;
  expect(() => { r = transposePart(d, opts); }).not.toThrow();
  const p = r.doc.querySelector('note > pitch')!;
  expect(p.querySelector('step')!.textContent).toBe('G'); // F𝄪 + quarter tone = G quarter-sharp
  expect(p.querySelector('alter')!.textContent).toBe('0.5');
  expect(p.querySelector('octave')!.textContent).toBe('5');
  expect(notes(r.doc)[1]).toBe('G5');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone note rewritten — check this part.']);
});

test('a quarter-tone note that cannot be spelled at all is left as written, and says so', async () => {
  const d = inline('<key><fifths>0</fifths></key>', '<note><pitch><step>B</step><alter>1e400</alter><octave>4</octave></pitch><duration>4</duration></note>');
  let r!: ReturnType<typeof transposePart>;
  expect(() => { r = transposePart(d, opts); }).not.toThrow();
  expect(r.doc.querySelector('note > pitch > step')!.textContent).toBe('B');
  expect(r.doc.querySelector('note > pitch > alter')!.textContent).toBe('1e400');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone note left as written — check this part.']);
});

test('a quarter-tone chord symbol is rewritten with its own warning', async () => {
  const d = inline('<key><fifths>0</fifths></key>',
    '<harmony><root><root-step>B</root-step><root-alter>1.5</root-alter></root><kind>major</kind></harmony>' + n('C', 5));
  const r = transposePart(d, opts);
  expect(text(r.doc, 'root-step')).toBe('G');
  expect(text(r.doc, 'root-alter')).toBe('0.5');
  expect(r.warnings).toEqual(['Measure 1: quarter-tone chord symbol rewritten — check this part.']);
});

test('a quarter-tone note that letter arithmetic can spell just moves', async () => {
  const d = inline('<key><fifths>0</fifths></key>', '<note><pitch><step>C</step><alter>0.5</alter><octave>5</octave></pitch><duration>4</duration></note>');
  const r = transposePart(d, opts);
  const p = r.doc.querySelector('note > pitch')!;
  expect(p.querySelector('step')!.textContent).toBe('G');
  expect(p.querySelector('alter')!.textContent).toBe('0.5');
});

test('chord notes and grace notes are transposed', async () => {
  const d = inline('<key><fifths>0</fifths></key>',
    n('D', 5, '').replace('<pitch>', '<grace/><pitch>').replace('<duration>4</duration>', '') + n('C', 5) + n('E', 5).replace('<note>', '<note><chord/>'));
  expect(notes(transposePart(d, opts).doc)).toEqual(['A5', 'G5', 'B5']);
});
